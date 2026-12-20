"""Disolver los recintos originales antes de simplificar para evitar grietas."""
import json
from pathlib import Path

import shapefile
from shapely import set_precision, union_all
from shapely.geometry import mapping, shape

base = Path(__file__).resolve().parents[1] / 'data/mapas'
recintos = []
for zona in ('canarias', 'peninbal'):
    archivo, = (base / 'shapefiles_cnig').rglob(f'recintos_autonomicas_inspire_{zona}*.shp')
    with shapefile.Reader(str(archivo)) as reader:
        recintos.extend(shape(s.__geo_interface__) for s in reader.iterShapes())

espana = set_precision(union_all(recintos).simplify(0.005).buffer(0), 0.0001)
if espana.is_empty or not espana.is_valid:
    raise ValueError('Revisar recintos del CNIG')
feature = {'type': 'Feature', 'properties': {'NAMEUNIT': 'España'},
           'geometry': mapping(espana)}
(base / 'nacional.geojson').write_text(json.dumps(feature, separators=(',', ':')))
