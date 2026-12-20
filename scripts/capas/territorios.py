"""Resolución territorial por fuente y fecha de observación."""
import csv
import io
import re
from pathlib import Path

from psycopg2.extras import execute_values


def registrar_codigos(cur, fuente, nombres):
    """El prefijo INE es autoritativo. Una FK impide inventar municipios."""
    filas = []
    for nombre in sorted(set(nombres)):
        if not re.match(r'^[0-9]{5}(?:\s|$)', nombre):
            raise ValueError(f'Código INE inválido en {fuente}: {nombre}')
        filas.append(('M' + nombre[:5], fuente, nombre))
    if filas:
        execute_values(cur, """INSERT INTO modelo.alias_territorio
            (territorio_id,fuente,nombre_original,metodo,verificado,motivo)
            SELECT t,f,n,'codigo_oficial',true,'Código INE en origen'
            FROM (VALUES %s) AS v(t,f,n) ON CONFLICT DO NOTHING""", filas, page_size=1000)


def resolver_interior(cur, pares):
    resultado = {}
    sin_codigo = []
    for nombre, fecha in set(pares):
        if re.match(r'^[0-9]{5} ', nombre):
            resultado[nombre, fecha] = 'M' + nombre[:5]
        else:
            sin_codigo.append((nombre, fecha))
    registrar_codigos(cur, 'interior', (n for n, _ in resultado))
    if sin_codigo:
        filas = execute_values(cur, """SELECT n,f,modelo.resolver_territorio('interior',n,f::date)
            FROM (VALUES %s) AS datos(n,f)""", sorted(sin_codigo), page_size=1000, fetch=True)
        resultado.update({(n, f): t for n, f, t in filas})
    return resultado


def comprobar_historico(cur):
    """Cotejar publicación y fila sin volver a escribir hechos ni originales."""
    cur.execute("SELECT id,edicion FROM archivo.publicacion WHERE fuente='interior_csv' ORDER BY id")
    balances = cur.fetchall()
    total = 0
    for pub, edicion in balances:
        cur.execute('SELECT contenido FROM archivo.publicacion WHERE id=%s', (pub,))
        lector = csv.reader(io.StringIO(bytes(cur.fetchone()[0]).decode('utf-8-sig'), newline=''), delimiter=';')
        next(lector)
        claves = {i: (geo, f'{periodo[-4:]}-{edicion%10*3:02d}-01')
                  for i, (geo, _, periodo, _) in enumerate(lector, 2) if not periodo.startswith('Variación')}
        mapa = resolver_interior(cur, claves.values())
        cur.execute('SELECT fila,territorio FROM modelo.delito_csv WHERE publicacion=%s', (pub,))
        originales = dict(cur.fetchall())
        if claves.keys() != originales.keys():
            raise ValueError(f'Filas distintas en publicación {pub}')
        for i, clave in claves.items():
            if originales[i] != mapa[clave]:
                raise ValueError((pub, i, clave, originales[i], mapa[clave]))
        total += len(claves)
    print(f'Identidades comprobadas: {len(balances)} balances, {total} observaciones')


def instalar_alias(cur):
    cur.execute("SELECT to_regclass('modelo.alias_territorio')")
    if cur.fetchone()[0]:
        return
    cur.execute(Path(__file__).with_name('alias.sql').read_text())
    cur.execute("SELECT id FROM archivo.publicacion WHERE fuente='ine_municipios'")
    for (pub,) in cur.fetchall():
        cur.execute('SELECT contenido FROM archivo.publicacion WHERE id=%s', (pub,))
        lector = csv.DictReader(io.StringIO(bytes(cur.fetchone()[0]).decode('utf-8-sig')), delimiter=';')
        registrar_codigos(cur, 'ine', (r['Municipios'] for r in lector if r['Municipios'] and r['Total']))
    cur.execute("SELECT to_regclass('modelo.delito_csv')")
    if cur.fetchone()[0]:
        comprobar_historico(cur)
