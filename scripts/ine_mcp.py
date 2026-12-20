"""Cliente local de INE MCP. Conserva el CSV masivo sin transformaciones."""
import argparse
import asyncio
import csv
import hashlib
import io
import json
import os
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

import httpx
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

TABLAS = ("68065", "67988")


async def consultar(cliente, herramienta, solicitudes):
    resp = await cliente.call_tool("ine_select_multiple_" + herramienta,
                                  {"params": {"requests": solicitudes}})
    if resp.is_error:
        raise ValueError(resp.content[0].text)
    info = json.loads(resp.content[0].text)
    items = info.get("results_by_table", info.get("results", []))
    if len(items) != len(solicitudes) or any("error" in i for i in items):
        raise ValueError(items)
    return items


async def descargar(cliente, destino):
    grupos = await consultar(cliente, "table_groups", [{"table_id": t} for t in TABLAS])
    solicitudes = []
    for grupo in grupos:
        for variable in grupo["selected_variables"]:
            if variable["Nombre"] in ("Sexo", "Comunidad Autónoma y Provincia"):
                solicitudes.append({"table_id": grupo["table_id"], "group_id": str(variable["Id"]),
                                    "top_n": 100})
    valores = await consultar(cliente, "values", solicitudes)
    filtros = [f"{v['FK_Variable']}:{v['Id']}" for item in valores if item['table_id']=="67988"
               for v in item["selected_values"] if v["Nombre"] in ("Total Nacional", "Total")]
    if len(filtros) != 2:
        raise ValueError("Revisar las dimensiones del INE")
    control, = await consultar(cliente, "table_data", [{"table_id":"67988","tv":filtros,"nult":100}])
    serie, = control["results"]
    nacional = {str(r["Anyo"]): int(r["Valor"]) for r in serie["Data"] if r["Valor"] is not None}
    if not nacional:
        raise ValueError("El MCP no ha devuelto el control nacional")
    sello = datetime.now(timezone.utc)
    carpeta = destino / sello.strftime("%Y%m%dT%H%M%S%fZ")
    carpeta.mkdir(parents=True, exist_ok=False)
    manifiesto = {"descargada": sello.isoformat(), "control_mcp": control, "archivos": {}}
    async with httpx.AsyncClient(timeout=90, follow_redirects=True) as web:
        for tabla in TABLAS:
            url = f"https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/{tabla}.csv"
            resp = await web.get(url)
            resp.raise_for_status()
            contenido = resp.content
            (carpeta / (tabla+".csv")).write_bytes(contenido)
            lector = csv.DictReader(io.StringIO(contenido.decode("utf-8-sig")), delimiter=";")
            control_csv = {r["Periodo"]:int(r["Total"].replace(".","")) for r in lector
                           if r["Sexo"]=="Total" and not r.get("Municipios")
                           and not r.get("Provincias") and not r.get("Comunidades y Ciudades Autónomas")}
            if control_csv != nacional:
                raise ValueError(f"{tabla}: discrepancia con la serie nacional del MCP")
            manifiesto["archivos"][tabla] = {"url":url,"sha256":hashlib.sha256(contenido).hexdigest()}
    (carpeta/"manifest.json").write_text(json.dumps(manifiesto, ensure_ascii=False, indent=2))
    print(carpeta)


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    opciones = parser.add_mutually_exclusive_group(required=True)
    opciones.add_argument("--censo", type=Path, help="Carpeta raíz de descargas")
    opciones.add_argument("--variables", help="Identificador de tabla")
    opciones.add_argument("--valores", nargs=2, metavar=("TABLA","GRUPO"))
    opciones.add_argument("--datos", help="Identificador de tabla")
    parser.add_argument("--tv", action="append", default=[])
    parser.add_argument("--periodos", type=int, default=1)
    args = parser.parse_args()
    comando = os.getenv("INE_MCP_BIN") or shutil.which("ine-mcp") or str(Path(sys.executable).with_name("ine-mcp"))
    async with stdio_client(StdioServerParameters(command=comando)) as (r,w):
        async with ClientSession(r,w) as cliente:
            await cliente.initialize()
            if args.censo:
                return await descargar(cliente,args.censo)
            if args.variables:
                herramienta, solicitud = "table_groups", {"table_id":args.variables}
            elif args.valores:
                herramienta, solicitud = "values", {"table_id":args.valores[0],"group_id":args.valores[1],"top_n":300}
            else:
                herramienta, solicitud = "table_data", {"table_id":args.datos,"tv":args.tv,"nult":args.periodos}
            print(json.dumps(await consultar(cliente,herramienta,[solicitud]),ensure_ascii=False,indent=2))


if __name__ == "__main__":
    asyncio.run(main())
