"""Compara grupos fijos según la titularidad en el primer trimestre de 2026."""
import csv
import io
from collections import defaultdict
from datetime import date
from typing import List, Literal, Optional
from fastapi import HTTPException, Query

CORTE = date(2026, 3, 1)


def instalar(app, consultar):
    @app.get('/api/grupos/ambitos')
    def ambitos():
        return consultar("""WITH municipios AS MATERIALIZED (
                SELECT territorio FROM analisis.delitos_csv
                WHERE nivel='municipio' AND periodo=%s AND tipo='Total infracciones penales'
                AND habitantes>0 AND trimestral IS NOT NULL
            )
            SELECT DISTINCT c.id AS ccaa, c.nombre AS comunidad,
                            p.id AS provincia, p.nombre AS nombre
            FROM municipios d JOIN modelo.territorio t ON t.id=d.territorio
            JOIN modelo.territorio p ON p.id=t.superior AND p.nivel='provincia'
            JOIN modelo.territorio c ON c.id=p.superior AND c.nivel='ccaa'
            ORDER BY c.nombre,p.nombre""", (CORTE,))

    @app.get('/api/grupos')
    def grupos(nivel: Literal['municipio','ccaa']='municipio', psc: bool=False,
               ccaa: Optional[str]=Query(None,pattern='^C[0-9]{2}$'),
               provincia: Optional[str]=Query(None,pattern='^P[0-9]{2}$'),
               tipo: List[str]=Query(default=['Hurtos'], min_length=1, max_length=5)):
        if nivel!='municipio' and (ccaa or provincia):
            raise HTTPException(422,'El ámbito territorial solo se aplica a alcaldías')
        if len(set(tipo)) != len(tipo):
            raise HTTPException(422,'Tipologías repetidas')
        pub = consultar("""SELECT id,convert_from(contenido,'UTF8') AS csv FROM archivo.publicacion
                           WHERE fuente='gobiernos_muestra' AND edicion=20261 ORDER BY id DESC LIMIT 1""")
        if not pub:
            raise HTTPException(503,'Falta importar el corte político de 2026 T1')
        fuentes = {r['territorio']:r for r in csv.DictReader(io.StringIO(pub[0]['csv']),delimiter=';')}
        base = consultar("""SELECT d.territorio AS id,t.nombre,d.habitantes AS pob,g.partido_titular AS sigla
          FROM analisis.delitos_csv d JOIN modelo.territorio t ON t.id=d.territorio
          LEFT JOIN modelo.territorio p ON p.id=t.superior
          LEFT JOIN modelo.gobierno g ON g.territorio=d.territorio AND g.publicacion=%s
            AND g.vigencia @> daterange('2026-01-01','2026-04-01')
          WHERE d.nivel=%s AND d.periodo=%s AND d.tipo='Total infracciones penales'
            AND d.habitantes>0 AND d.trimestral IS NOT NULL
            AND (%s::text IS NULL OR p.superior=%s)
            AND (%s::text IS NULL OR p.id=%s)
          ORDER BY t.nombre""",(pub[0]['id'],nivel,CORTE,ccaa,ccaa,provincia,provincia))
        if not base:
            raise HTTPException(422,'No hay municipios para el ámbito elegido')
        miembros = {'PSOE':[], 'PP':[]}
        for r in base:
            ref = fuentes.get(r['id'],{}) if r['sigla'] else {}
            grupo = ref.get('grupo')
            if psc and grupo=='PSC':
                grupo='PSOE'
            r.update(grupo=grupo, fuente=ref.get('referencia'), valores={})
            if grupo in miembros:
                miembros[grupo].append(r['id'])
        ids = miembros['PSOE'] + miembros['PP']
        filas = consultar("""SELECT territorio,tipo,periodo,trimestral,habitantes FROM analisis.delitos_csv
          WHERE territorio=ANY(%s) AND tipo=ANY(%s) AND periodo >= '2023-03-01'
            AND trimestral IS NOT NULL AND habitantes>0""",(ids,tipo))
        valores = defaultdict(dict)
        for f in filas:
            valores[f['tipo'],f['periodo']][f['territorio']] = (f['trimestral'],f['habitantes'])
        cierres = [r['periodo'] for r in consultar("""SELECT DISTINCT periodo FROM modelo.delito_csv
                    WHERE periodo>='2023-03-01' ORDER BY periodo""")]
        series = []
        for t in tipo:
            for r in base:
                dato = valores[t,CORTE].get(r['id'])
                if dato:
                    r['valores'][t] = dato[0]
            for grupo, codigos in miembros.items():
                puntos = []
                for fecha in cierres:
                    datos = valores[t,fecha]
                    validos = [datos[c] for c in codigos if c in datos]
                    n = len(validos)
                    punto = dict(n=n, total=None, tasa=None, poblacion=None)
                    if n and n==len(codigos):
                        total = sum(v[0] for v in validos)
                        poblacion = sum(v[1] for v in validos)
                        punto.update(total=total,poblacion=poblacion,tasa=1000*total/poblacion)
                    puntos.append(punto)
                series.append(dict(tipo=t,grupo=grupo,n=len(codigos),puntos=puntos))
        return dict(corte=CORTE,periodos=cierres,territorios=base,series=series)
