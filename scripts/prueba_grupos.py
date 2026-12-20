"""Prueba de integración contra la vista de desarrollo de T1 2026."""
import json
from math import isclose
from urllib.parse import urlencode
from urllib.request import urlopen


def consultar(nivel, psc, **ambito):
    params = urlencode(dict(nivel=nivel, psc=int(psc), **ambito, tipo=['Hurtos','Tráfico de drogas']), doseq=True)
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

for region, psc, total, socialista, popular in [('C09',True,70,35,2),('C13',False,37,5,18)]:
    datos = consultar('municipio',psc,ccaa=region)
    assert len(datos['territorios']) == total
    assert [s['n'] for s in datos['series'][:2]] == [socialista,popular]
    for s in datos['series']:
        filas = [r for r in datos['territorios'] if r['grupo']==s['grupo']]
        p = s['puntos'][datos['periodos'].index(datos['corte'])]
        assert p['total'] == sum(r['valores'][s['tipo']] for r in filas)
        assert p['poblacion'] == sum(r['pob'] for r in filas)
    print(region, 'OK')
barcelona = consultar('municipio',True,ccaa='C09',provincia='P08')
assert len(barcelona['territorios']) == 49
assert all(t['id'].startswith('M08') for t in barcelona['territorios'])
sin_psc = consultar('municipio',False,ccaa='C09')['series'][0]
assert sin_psc['n']==0 and all(p['tasa'] is None for p in sin_psc['puntos'])

with urlopen('http://127.0.0.1:8012/api/grupos/ambitos', timeout=10) as respuesta:
    ambitos = json.load(respuesta)
    assert len({a['provincia'] for a in ambitos}) == 50
    assert len({a['ccaa'] for a in ambitos}) == 17
    print('Ámbitos municipales OK')
