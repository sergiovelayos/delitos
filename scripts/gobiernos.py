"""Instantánea política 2026 T1. Ejecutar contra las capas inicializadas."""
import csv
import hashlib
import io
import sys
from pathlib import Path
import psycopg2
from psycopg2.extras import execute_values
from importar_datos_ine import DB_CONFIG

ruta = Path(__file__).resolve().parents[1] / 'data/gobiernos/2026_T1.csv'
contenido = ruta.read_bytes()
filas = list(csv.DictReader(io.StringIO(contenido.decode()), delimiter=';'))
ids = [r['territorio'] for r in filas]
if len(ids) != len(set(ids)) or any(not r['referencia'].startswith('https://') or
        not r['grupo'] or int(r['desde_anio']) >= 2026 for r in filas):
    raise ValueError('Revisar identidades, grupos, fechas y fuentes')

with psycopg2.connect(**DB_CONFIG) as con, con.cursor() as cur:
    cur.execute("""SELECT id FROM modelo.territorio WHERE id=ANY(%s)
                   AND nivel IN ('municipio','ccaa')""", (ids,))
    faltan = set(ids) - {t[0] for t in cur}
    if faltan:
        raise ValueError(faltan)
    cur.execute("""INSERT INTO archivo.publicacion(fuente,edicion,nombre,contenido)
                   VALUES ('gobiernos_muestra',20261,%s,%s) ON CONFLICT DO NOTHING RETURNING id""",
                (ruta.name, contenido))
    nueva = cur.fetchone()
    if nueva:
        execute_values(cur, """INSERT INTO modelo.gobierno
            (territorio,institucion,vigencia,partido_titular,publicacion) VALUES %s""",
            [(r['territorio'],'alcaldia' if r['territorio'][0]=='M' else 'presidencia',
              '[2026-01-01,2026-04-01)', r['sigla'], nueva[0]) for r in filas])
    else:
        cur.execute("""SELECT id FROM archivo.publicacion WHERE fuente='gobiernos_muestra'
                       AND edicion=20261 AND huella=%s""", (hashlib.sha256(contenido).hexdigest(),))
        nueva = cur.fetchone()
    print('Publicación', nueva[0], 'territorios',len(ids))
    if sys.argv[1:] != ['--aplicar']:
        con.rollback()
        print('Simulación revertida')
