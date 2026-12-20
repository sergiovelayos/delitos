"""Prueba de integración contra la vista de desarrollo de T1 2026."""
import json
from math import isclose
from urllib.parse import urlencode
from urllib.request import urlopen


def consultar(nivel, psc):
    params = urlencode(dict(nivel=nivel, psc=int(psc), tipo=['Hurtos','Tráfico de drogas']), doseq=True)
    with urlopen('http://127.0.0.1:8012/api/grupos?' + params,timeout=30) as r:
        return json.load(r)


for nivel, universo in [('municipio',431),('ccaa',19)]:
    anterior = None
    for psc in [False, True]:
        datos = consultar(nivel,psc)
        base = datos['territorios']
        assert len({t['id'] for t in base}) == len(base) == universo
        assert len(datos['series']) == 4
        for s in datos['series']:
            filas = [t for t in base if t['grupo'] == s['grupo']]
            assert s['n'] == len(filas) > 0
            p = s['puntos'][datos['periodos'].index(datos['corte'])]
            assert p['total'] == sum(t['valores'][s['tipo']] for t in filas)
            assert p['poblacion'] == sum(t['pob'] for t in filas)
            assert isclose(p['tasa'], 1000*p['total']/p['poblacion'])
            for punto in s['puntos']:
                assert (punto['tasa'] is None) == (punto['n'] != s['n'])
        pp = [s for s in datos['series'] if s['grupo']=='PP']
        if anterior:
            assert pp == anterior
        anterior = pp
    print(nivel, 'OK')
