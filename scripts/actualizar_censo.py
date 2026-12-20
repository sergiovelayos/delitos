"""Aplicar el total municipal del INE a un año de delitos_aux."""
import argparse
import csv
import re
from collections import Counter
from pathlib import Path

from psycopg2.extras import execute_values

from importar_datos_ine import get_db_connection


def leer_censo(ruta, anio):
    totales = {}
    with ruta.open(encoding="utf-8-sig", newline="") as archivo:
        for fila in csv.DictReader(archivo, delimiter=";"):
            if fila["Periodo"] != str(anio) or fila["Sexo"] != "Total":
                continue
            municipio = fila["Municipios"].strip()
            codigo = municipio.split()[0] if municipio else "NACIONAL"
            if not municipio and fila["Total Nacional"] != "Total Nacional":
                raise ValueError(f"Resumen desconocido: {fila}")
            if municipio and not re.fullmatch(r"[0-9]{5}", codigo):
                raise ValueError(f"Código incorrecto: {municipio}")
            valor = int(fila["Total"].replace(".", ""))
            if codigo in totales or valor <= 0:
                raise ValueError(f"Total repetido o inválido: {codigo}")
            totales[codigo] = valor
    nacional = totales.pop("NACIONAL", None)
    if not totales or sum(totales.values()) != nacional:
        raise ValueError(f"Falta el censo completo de {anio} o no cuadra con el total nacional")
    print(anio, len(totales), "municipios,", nacional, "habitantes")
    return totales


def contrastar_territorios(ruta, anio, poblacion):
    esperados = {k: v for k, v in poblacion.items() if not k.isdigit()}
    vistos = set()
    with ruta.open(encoding="utf-8-sig", newline="") as archivo:
        for fila in csv.DictReader(archivo, delimiter=";"):
            if fila["Periodo"] != str(anio) or fila["Sexo"] != "Total":
                continue
            ca = fila["Comunidades y Ciudades Autónomas"].strip()
            prov = fila["Provincias"].strip()
            clave = "NACIONAL"
            if prov:
                clave = "Provincia " + prov.split()[0]
            elif ca:
                clave = "CCAA " + ca.split()[0]
            valor = int(fila["Total"].replace(".", ""))
            if clave in vistos or esperados.get(clave) != valor:
                raise ValueError(f"{clave} repetida o discrepancia: INE {valor}, suma {esperados.get(clave)}")
            vistos.add(clave)
    if vistos != esperados.keys():
        raise ValueError(f"Faltan totales de {anio}: {sorted(esperados.keys() - vistos)}")
    print("Coinciden 52 provincias, 19 comunidades y ciudades autónomas y el total nacional")


def actualizar(cur, anio, totales, aplicar, territorios=None):
    cur.execute("SELECT id, provincia_id, comunidad_id FROM municipios")
    diccionario = {codigo: (prov, ca) for codigo, prov, ca in cur}
    provincias, comunidades = Counter(), Counter()
    for codigo, valor in totales.items():
        prov, ca = diccionario.get(codigo, (None, None))
        if prov != codigo[:2] or not ca:
            raise ValueError(f"Revisar diccionario municipal: {codigo}")
        provincias[prov] += valor
        comunidades[ca] += valor
    if len(provincias) != 52 or len(comunidades) != 19:
        raise ValueError("Cobertura territorial incompleta")

    poblacion = dict(totales, NACIONAL=sum(totales.values()))
    poblacion.update({f"Provincia {k}": v for k, v in provincias.items()})
    poblacion.update({f"CCAA {k}": v for k, v in comunidades.items()})
    if territorios:
        contrastar_territorios(territorios, anio, poblacion)
    cur.execute("""
        SELECT geo, count(*), min(pob), max(pob), count(pob)
        FROM delitos_aux WHERE extract(year FROM periodo) = %s GROUP BY geo
    """, (anio,))
    cambios = []
    filas = 0
    for geo, n, minimo, maximo, con_pob in cur:
        partes = geo.split()
        clave = " ".join(partes[:2]) if partes[0] in ("CCAA", "Provincia") else partes[0]
        if clave not in poblacion:
            raise ValueError(f"Geografía sin censo de {anio}: {geo}")
        if minimo != poblacion[clave] or maximo != minimo or con_pob != n:
            cambios.append((geo, poblacion[clave]))
        filas += n
    print(f"{filas} filas de delitos, {len(cambios)} geografías con cambios de población")
    if not aplicar:
        return
    execute_values(cur, """
        INSERT INTO poblacion (municipio_id, anio, sexo, valor) VALUES %s
        ON CONFLICT (municipio_id, anio, sexo) DO UPDATE SET valor = excluded.valor
    """, [(k, anio, "Total", v) for k, v in totales.items()])
    if cambios:
        execute_values(cur, """
            UPDATE delitos_aux d SET pob = c.valor
            FROM (VALUES %s) AS c(geo, valor, anio)
            WHERE d.geo = c.geo AND extract(year FROM d.periodo) = c.anio
        """, [(geo, v, anio) for geo, v in cambios])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("anio", type=int)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--territorios", type=Path, help="CSV de la tabla 67988 del INE")
    parser.add_argument("--aplicar", action="store_true", help="Guardar en PostgreSQL")
    args = parser.parse_args()
    totales = leer_censo(args.csv, args.anio)
    conn = get_db_connection()
    if conn is None:
        raise SystemExit(1)
    try:
        with conn, conn.cursor() as cur:
            actualizar(cur, args.anio, totales, args.aplicar, args.territorios)
        print("Cambios guardados" if args.aplicar else "Simulación sin escritura")
    finally:
        conn.close()
