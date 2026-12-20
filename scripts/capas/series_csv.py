"""Normalización por versión metodológica y edición del balance original."""
import csv
import hashlib
import io
import re
from pathlib import Path

from .territorios import resolver_interior

BASE = Path(__file__).resolve().parents[2]
MESES = ('marzo', 'junio', 'septiembre', 'diciembre')
CABECERA = ['Geografía', 'Tipología penal', 'Periodos:', 'Total']


def catalogo(cur):
    cur.execute("SELECT to_regclass('modelo.regla_csv')")
    if not cur.fetchone()[0]:
        cur.execute(Path(__file__).with_suffix('.sql').read_text())
    reglas = {}
    with (BASE / 'docs/tipologias.csv').open(encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f, delimiter=';'):
            desde, hasta = int(r['Primera edición']), int(r['Última edición'])
            original, tipo = r['Etiqueta original'], r['Serie propuesta']
            clase = r['Clase actual']
            if original.startswith(('7. ', '7.-')):
                clase = 'subtotal'
            cur.execute("""INSERT INTO modelo.regla_csv(desde,hasta,etiqueta,tipo,clase,motivo)
                           VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING""",
                        (desde,hasta,original,tipo,clase,r['Motivo']))
            cur.execute("""SELECT id,tipo,clase FROM modelo.regla_csv
                           WHERE desde=%s AND hasta=%s AND etiqueta=%s""", (desde,hasta,original))
            identificador, guardado, nivel = cur.fetchone()
            if (guardado,nivel) != (tipo,clase):
                raise ValueError(f'La regla ya archivada requiere una migración explícita: {original}')
            for edicion in range(desde,hasta+1):
                if (edicion,original) in reglas:
                    raise ValueError(f'Reglas solapadas en {edicion}: {original}')
                reglas[edicion,original] = identificador, tipo
    return reglas


def preparar(cur, contenido, edicion, publicacion, reglas):
    anio, trimestre = divmod(edicion,10)
    mensual = MESES[trimestre-1]
    lector = csv.reader(io.StringIO(contenido.decode('utf-8-sig'), newline=''), delimiter=';')
    if next(lector) != CABECERA:
        raise ValueError(f'Cabecera inesperada en {edicion}')
    filas = list(lector)
    mapa = resolver_interior(cur, ((geo, f'{periodo[-4:]}-{trimestre*3:02d}-01')
                                   for geo, _, periodo, _ in filas if not periodo.startswith('Variación')))
    salida = io.StringIO()
    escritor = csv.writer(salida)
    claves = set()
    actual = set()
    for fila, (geo, etiqueta, periodo, total) in enumerate(filas,2):
        if periodo.startswith('Variación'):
            continue
        if not re.fullmatch('enero-+'+mensual+r' \d{4}', periodo.lower()) or int(periodo[-4:]) > anio:
            raise ValueError((edicion,fila,periodo))
        if not re.fullmatch(r'-?(?:\d+|\d{1,3}(?:\.\d{3})+)', total):
            raise ValueError((edicion,fila,total))
        if (edicion,etiqueta) not in reglas:
            raise ValueError(f'Tipología pendiente de revisión en {edicion}: {etiqueta}')
        regla, tipo = reglas[edicion,etiqueta]
        fecha = f'{periodo[-4:]}-{trimestre*3:02d}-01'
        codigo = mapa[geo,fecha]
        claves.add(etiqueta)
        if codigo=='ES' and int(periodo[-4:])==anio:
            actual.add(etiqueta)
        escritor.writerow([publicacion,fila,codigo,fecha,regla,tipo,int(total.replace('.',''))])
    esperadas = {texto for ed,texto in reglas if ed == edicion}
    if not actual or actual!=esperadas or claves!=esperadas:
        raise ValueError(f'Balance nacional incompleto en {edicion}: {esperadas-actual}')
    salida.seek(0)
    return salida


def incorporar(cur, rutas, publicada=None, descargada=None):
    reglas = catalogo(cur)
    cur.execute("""SELECT f.edicion,f.huella,f.id, count(d.fila)
                   FROM archivo.publicacion f LEFT JOIN modelo.delito_csv d ON f.id=d.publicacion
                   WHERE f.fuente='interior_csv' GROUP BY f.id""")
    existentes = {(ed,h):(pub,n) for ed,h,pub,n in cur}
    nuevos = filas = 0
    for ruta in rutas:
        m = re.fullmatch(r'balance_criminalidad_(\d{4})_T([1-4])\.csv',ruta.name)
        if not m:
            raise ValueError(ruta.name)
        edicion = int(''.join(m.groups()))
        contenido = ruta.read_bytes()
        digest = hashlib.sha256(contenido).hexdigest()
        pub, n = existentes.get((edicion,digest),(None,0))
        if n:
            continue
        if not pub:
            cur.execute("""INSERT INTO archivo.publicacion
                (fuente,edicion,nombre,contenido,publicada,descargada)
                VALUES ('interior_csv',%s,%s,%s,%s,%s) RETURNING id,huella""",
                (edicion,ruta.name,contenido,publicada,descargada))
            pub, huella = cur.fetchone()
            if huella!=digest:
                raise ValueError(f'Huella incorrecta en {ruta}')
            nuevos += 1
        salida = preparar(cur,contenido,edicion,pub,reglas)
        cur.copy_expert("""COPY modelo.delito_csv
            (publicacion,fila,territorio,periodo,regla,tipo,acumulado) FROM STDIN WITH (FORMAT CSV)""",salida)
        filas += cur.rowcount
    print(f'CSV nuevos: {nuevos}. Cifras incorporadas: {filas}')
    if filas:
        cur.execute("ANALYZE modelo.delito_csv")
