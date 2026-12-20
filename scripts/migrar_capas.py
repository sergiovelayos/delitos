"""Inicialización y cargas incrementales. Sin --aplicar revierte toda la transacción."""
import argparse
import csv
import hashlib
import io
import json
from collections import Counter
from pathlib import Path

import psycopg2
from psycopg2 import sql
from psycopg2.extras import execute_values

from importar_datos_ine import DB_CONFIG
from capas.normalizar import normalizar
from capas.territorios import instalar_alias, registrar_codigos
from capas.series_csv import incorporar

ROOT = Path(__file__).resolve().parents[1]
SQL = ROOT / "scripts/capas"
TABLAS = ("delitos", "delitos_aux", "diccionario_municipios", "comunidades", "provincias",
          "municipios", "pob_municipios", "pob_provincias", "pob_ccaa", "poblacion")


def inicializar(cur):
    cur.execute("CREATE SCHEMA archivo")
    for tabla in TABLAS:
        cur.execute(sql.SQL("CREATE TABLE archivo.{0} AS TABLE public.{0}").format(sql.Identifier(tabla)))
        print("Copia", tabla, cur.rowcount)
    cur.execute((SQL / "esquema.sql").read_text())
    for tabla in (*TABLAS, "publicacion"):
        cur.execute(sql.SQL("""CREATE TRIGGER solo_anexar BEFORE UPDATE OR DELETE OR TRUNCATE
            ON archivo.{} FOR EACH STATEMENT EXECUTE FUNCTION archivo.inmutable()""").format(sql.Identifier(tabla)))
    for tabla in TABLAS:
        cur.execute(sql.SQL("""CREATE TRIGGER copia_cerrada BEFORE INSERT ON archivo.{}
            FOR EACH STATEMENT EXECUTE FUNCTION archivo.inmutable()""").format(sql.Identifier(tabla)))
    cur.execute((SQL / "historico.sql").read_text())


def registrar(cur, ruta, fuente, edicion, publicada=None, descargada=None):
    contenido = ruta.read_bytes()
    huella = hashlib.sha256(contenido).hexdigest()
    cur.execute("""SELECT id FROM archivo.publicacion
                   WHERE fuente=%s AND edicion=%s AND huella=%s""", (fuente, edicion, huella))
    if cur.fetchone():
        return None, []
    cur.execute("""INSERT INTO archivo.publicacion
        (fuente,edicion,nombre,contenido,publicada,descargada)
        VALUES (%s,%s,%s,%s,%s,%s) RETURNING id""",
        (fuente, edicion, ruta.name, contenido, publicada, descargada))
    filas = csv.DictReader(io.StringIO(contenido.decode("utf-8-sig")), delimiter=";")
    return cur.fetchone()[0], list(filas)


def importar_ine(cur, carpeta):
    meta = json.loads((carpeta/"manifest.json").read_text())
    for tabla in ("68065", "67988"):
        huella = hashlib.sha256((carpeta/(tabla+".csv")).read_bytes()).hexdigest()
        if huella != meta["archivos"][tabla]["sha256"]:
            raise ValueError(f"Se ha modificado la descarga {tabla}")
    periodos = meta["control_mcp"]["results"][0]["Data"]
    anios = {int(r["Anyo"]) for r in periodos if r["Valor"] is not None}
    censo(cur, carpeta/"68065.csv", carpeta/"67988.csv", anios, meta["descargada"])


def censo(cur, municipal, territorial=None, anios=None, descargada=None):
    edicion = int(municipal.stem[-4:]) if territorial else 2025
    if anios:
        edicion = max(anios)
    pub, filas = registrar(cur, municipal, "ine_municipios", edicion, descargada=descargada)
    otro, agregados = registrar(cur, territorial, "ine_territorios", edicion, descargada=descargada) if territorial else (None, [])
    if not pub and not otro:
        return
    if territorial and not (pub and otro):
        # Una revisión puede cambiar solo uno de los dos ficheros.
        def releer(path):
            with path.open(encoding="utf-8-sig", newline="") as f:
                return list(csv.DictReader(f, delimiter=";"))
        filas = filas or releer(municipal)
        agregados = agregados or releer(territorial)
    cur.execute("SELECT id,superior FROM modelo.territorio")
    padres = dict(cur.fetchall())
    registrar_codigos(cur, "ine", (r["Municipios"] for r in filas if r["Municipios"] and r["Total"]))
    valores, nacional, sumas = {}, {}, Counter()
    for r in filas:
        anio, sexo = int(r["Periodo"]), r["Sexo"]
        if territorial and anio not in (anios or {edicion}):
            raise ValueError("Año municipal incorrecto")
        if not r["Total"] and (not territorial or anios):
            continue
        valor = int(r["Total"].replace(".", ""))
        if not r["Municipios"]:
            nacional[anio,sexo] = valor
            continue
        mun = "M"+r["Municipios"].split()[0]
        if (mun,anio,sexo) in valores or valor < 0 or (sexo == "Total" and valor == 0):
            raise ValueError((mun, anio, sexo))
        valores[mun,anio,sexo] = valor
        prov = padres[mun]
        for codigo in (prov, padres[prov], "ES"):
            sumas[codigo,anio,sexo] += valor
    if not nacional or (edicion,"Total") not in nacional:
        raise ValueError("Falta total nacional")
    for (anio,sexo), valor in nacional.items():
        if sumas["ES",anio,sexo] != valor:
            raise ValueError((anio,sexo,valor))
    if territorial:
        oficiales = {}
        for r in agregados:
            ca, prov = r["Comunidades y Ciudades Autónomas"], r["Provincias"]
            codigo = "P"+prov.split()[0] if prov else "C"+ca.split()[0] if ca else "ES"
            k = (codigo,int(r["Periodo"]),r["Sexo"])
            if k in oficiales:
                raise ValueError(k)
            oficiales[k] = int(r["Total"].replace(".", ""))
        if oficiales != dict(sumas) or len([k for k in oficiales if k[2]=="Total"]) != 72 * len(anios or {edicion}):
            raise ValueError("No coinciden los totales del INE")
    else:
        otro = pub
    for fuente, registros in ((pub,valores),(otro,sumas)):
        if fuente:
            execute_values(cur, "INSERT INTO modelo.poblacion VALUES %s",
                           [(fuente,*k,v) for k,v in registros.items()], page_size=2000)


def migrar(cur, args):
    cur.execute("SELECT pg_try_advisory_xact_lock(68190423)")
    if not cur.fetchone()[0]:
        raise RuntimeError("Ya hay una carga en curso")
    cur.execute("SELECT to_regnamespace('archivo') IS NOT NULL")
    existe = cur.fetchone()[0]
    if not existe:
        if args.solo_balances:
            raise ValueError("La carga exclusiva requiere las capas ya inicializadas")
        inicializar(cur)
    instalar_alias(cur)
    if not existe:
        # Reproducir la primera versión solo para las filas recuperadas de la BD.
        normalizar(cur)
    datos = ROOT / "data"
    rutas = ([args.balance] if args.balance else
             sorted((datos/"import_balances_trimestrales").glob("balance_criminalidad_*.csv")))
    if not rutas:
        raise ValueError("Faltan los balances originales")
    incorporar(cur, rutas, args.publicada, args.descargada)
    if not args.solo_balances:
        pob = datos/"poblacion"
        censo(cur, pob/"pob21_25_municipios_spain.csv")
        for ruta in sorted(pob.glob("pob_municipios_[0-9][0-9][0-9][0-9].csv")):
            censo(cur, ruta, pob/("pob_prov_ccaa_"+ruta.name[-8:]))
        if args.ine:
            importar_ine(cur, args.ine)
    if not existe:
        cur.execute("ANALYZE modelo.delito")
        cur.execute("ANALYZE modelo.poblacion")
    cur.execute((SQL / "verificar.sql").read_text())
    if args.control_43:
        cur.execute((SQL / "control_43.sql").read_text())
    cur.execute("SELECT count(*),min(periodo),max(periodo) FROM comprobacion")
    print("Serie vigente:", cur.fetchone())


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--aplicar", action="store_true")
    p.add_argument("--balance", type=Path)
    p.add_argument("--control-43", action="store_true", help="Validar la foto de 2016 T1 a 2026 T3")
    p.add_argument("--solo-balances", action="store_true", help="No cargar censos ni inicializar tablas")
    p.add_argument("--ine", type=Path, help="Descarga completa de ine_mcp.py")
    p.add_argument("--publicada")
    p.add_argument("--descargada")
    args = p.parse_args()
    if args.ine and args.solo_balances:
        p.error("--ine no es compatible con --solo-balances")
    if (args.publicada or args.descargada) and not args.balance:
        p.error("Las fechas requieren --balance")
    conn = psycopg2.connect(**DB_CONFIG)
    try:
        conn.set_session(isolation_level="REPEATABLE READ")
        with conn.cursor() as cur:
            migrar(cur, args)
        if args.aplicar:
            conn.commit()
            print("Capas guardadas")
        else:
            conn.rollback()
            print("Simulación revertida")
    finally:
        conn.close()
