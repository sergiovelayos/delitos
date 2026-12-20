"""Recorta vías y ríos de Natural Earth a España. Requiere pyshp y shapely 2."""
import json
import sys
from pathlib import Path

import shapefile
from shapely import from_geojson, make_valid, prepare, to_geojson
from shapely.geometry import shape, MultiLineString

root = Path(__file__).resolve().parents[1]
espana = make_valid(from_geojson((root / 'data/mapas/nacional.geojson').read_text()))
prepare(espana)
capas = {}
for clave, fichero in [('carreteras', 'roads'), ('rios', 'rivers_lake_centerlines')]:
    # https://naturalearth.s3.amazonaws.com/10m_{cultural,physical}/ne_10m_{fichero}.zip
    lineas = []
    with shapefile.Reader(str(Path(sys.argv[1]) / f'ne_10m_{fichero}.shp')) as src:
        for fila in src.iterShapeRecords(bbox=espana.bounds):
            if clave == 'carreteras' and fila.record['type'] != 'Major Highway':
                continue
            geom = shape(fila.shape.__geo_interface__)
            if not espana.intersects(geom):
                continue
            corte = geom.intersection(espana).simplify(0.001)
            for parte in getattr(corte, 'geoms', [corte]):
                if parte.geom_type == 'LineString' and parte.length > 0.001:
                    lineas.append([[round(x, 5), round(y, 5)] for x, y in parte.coords])
    capas[clave] = json.loads(to_geojson(MultiLineString(lineas)))
    print(clave, len(lineas))
(root / 'frontend/static/contexto-municipal.json').write_text(json.dumps(capas, separators=(',', ':')) + '\n')
