# Comparar gobiernos · T1 de 2026

[Vista de desarrollo](http://127.0.0.1:8012/?agrupar=gobierno) · [Datos del corte](../data/gobiernos/2026_T1.csv)

En el mapa, toca un territorio o su barra para consultar su ficha. Los resultados por partido y la cobertura aparecen debajo del mapa. Las barras comparan los territorios de ambos grupos para la tipología visible. La mediana da el mismo peso a cada territorio. La tasa por partido se calcula sobre la población conjunta del grupo.

## Ámbito de las alcaldías

En [Mapa](http://127.0.0.1:8001/?agrupar=gobierno) y [Evolución](http://127.0.0.1:8001/comparativa.html?agrupar=gobierno), selecciona **Agrupar por → Partido de gobierno**. Vuelve a **Territorio** para consultar las ubicaciones individuales. Los enlaces entre ambas vistas conservan la selección política. Los enlaces anteriores a `/grupos.html` redirigen al mapa.

En **Alcaldías** elige toda España, una comunidad o una provincia. El mapa se centra en la zona y los indicadores y la evolución se recalculan para ese conjunto. Los nombres se muestran al elegir una comunidad o provincia. El nivel **Presidencias autonómicas** compara presidencias y desactiva esos filtros.

- [Cataluña con PSC](http://127.0.0.1:8001/?agrupar=gobierno&ccaa=C09&psc=true). Al seleccionar Cataluña se incluye el PSC por defecto. Si desmarcas la casilla, el grupo PSOE queda sin muestra y no se imputa un cero.
- [Comunidad de Madrid](http://127.0.0.1:8001/?agrupar=gobierno&ccaa=C13).
- [Provincia de Barcelona](http://127.0.0.1:8001/?agrupar=gobierno&ccaa=C09&provincia=P08&psc=true).

La dirección conserva los filtros aplicados. En la sesión de desarrollo actual los puertos 8001 y 8012 sirven esta rama desde la misma base de pruebas.

## Alcance

La composición política es una reconstrucción provisional para enero–marzo de 2026. Se estudia el partido o candidatura de la alcaldía o presidencia, incluidas las presidencias en funciones. Ganar una elección no basta para atribuir un gobierno. La muestra no permite estimar efectos causales ni extrapolar las tasas a todos los municipios de España.

- **Municipios**. De los 431 que tienen total de Interior y censo en T1, 185 tienen asignación. Hay 79 del PP, 30 del PSOE, 35 del PSC y candidaturas agrupadas con él, 41 de otras listas y 246 pendientes. El sesgo hacia grandes ciudades y la mayor cobertura en Cataluña importan para interpretar las diferencias.
- **Autonomías**. Se incluyen 17 comunidades y las dos ciudades autónomas. Ceuta y Melilla figuran solo aquí. La presidencia de una comunidad no se hereda en sus municipios.
- **Grupos**. Se conserva la sigla de origen y se agrupan PSPV-PSOE, PSdeG-PSOE y PSE-EE con PSOE. El PSC y sus listas identificadas se incorporan únicamente al activar la casilla. Las siglas de candidaturas locales no prueban afiliación personal.

## Procedencia y límites

El [Registro de Alcaldes](https://mptmd.gob.es/portal/politica-territorial/local/sistema_de_informacion_local_-sil-/alcaldes_y_concejales) remitía a una aplicación en mantenimiento. La muestra municipal sigue pendiente de contraste completo con el registro del mandato 2023–2027.

1. [Política Electoral](https://www.politicaelectoral.com/es/espana/municipios/) aporta grandes ciudades, sigla y año de inicio. Se cotejaron los nombres con los municipios de Interior y se revisaron las equivalencias de Ibiza y Castellón. Se excluyeron los titulares iniciados en 2026 de esa extracción. Las filas de Murcia, Soria, El Ejido y Lugo usan referencias complementarias para el trimestre. Algeciras queda pendiente.
2. [Generalitat de Catalunya](https://analisi.transparenciacatalunya.cat/Sector-P-blic/Composici-dels-plens-d-ajuntaments-consells-comarc/nm3n-3vbj) aporta cargos de alcaldía con fecha anterior al trimestre. Se cruzaron los cinco primeros dígitos de CODI_10 con el código municipal. Se excluyeron de esta fuente las fechas vacías y los nombramientos posteriores al 1 de enero, incluido el relevo de Tortosa. Se conservó la sigla electoral original al incorporar las filas. Los registros actuales con fecha de inicio anterior son indicios de continuidad y no acreditan cada día del mandato.
3. [Senado](https://www.senado.es/web/conocersenado/biblioteca/dossieresareastematicas/detalle/index.html) y nombramientos del BOE anteriores al corte para las 17 presidencias. Para Ceuta y Melilla se utilizaron las fichas de Política Electoral.

Cada referencia en el CSV permite revisar una asignación. El año se refiere al mandato o al inicio de la titularidad que indica la fuente. La vigencia en la base delimita únicamente el trimestre estudiado. Se archiva el CSV elaborado, sin guardar una copia íntegra de las páginas externas, que pueden cambiar.

## Carga y revisión

Con una base de desarrollo que tenga las tres capas y las variables PG_* configuradas, ejecuta desde la raíz los siguientes comandos. El primero simula y el segundo guarda la versión.

```bash
python scripts/gobiernos.py
python scripts/gobiernos.py --aplicar
uvicorn app.main:app --app-dir backend --port 8012 --host 127.0.0.1
```

Para una revisión, actualiza el CSV completo, comprueba los códigos y las fuentes y repite la carga. Cada contenido distinto se archiva una sola vez. La API lee la última publicación de gobiernos_muestra para la edición 20261. Se conservan las anteriores.

```sql
SELECT g.institucion, g.partido_titular, count(*)
FROM modelo.gobierno g
WHERE g.publicacion = (SELECT max(id) FROM archivo.publicacion
  WHERE fuente='gobiernos_muestra' AND edicion=20261)
GROUP BY 1,2 ORDER BY 1,3 DESC;
```

## Medición

El mapa y las tarjetas corresponden a T1 2026. Se seleccionan hasta cinco series compatibles. Cada una tiene sus propios valores y se alterna en el mapa para evitar sumar subtotales con sus componentes. La intensidad se escala al máximo de los territorios de ambos grupos para esa serie.

Evolución comienza en 2023 T1 y mantiene fija la composición de los grupos de 2026 T1. Cada punto usa la suma de infracciones trimestrales dividida entre la suma de las poblaciones de ese año, multiplicada por 1.000. En valores absolutos se muestra la suma. El punto queda vacío si falta una observación de algún miembro o su denominador. La serie histórica describe esos territorios y no identifica al gobierno de cada trimestre.
