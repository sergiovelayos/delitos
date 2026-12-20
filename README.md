# 🗺️ Criminalidad España - Visualización Interactiva

Aplicación web para la visualización interactiva de datos de criminalidad en España con soporte multi-nivel (Nacional, CCAA, Provincias, Municipios).

**Lectura móvil.** En el mapa, elige infracciones o tasa por 1.000 habitantes. Toca un territorio o su barra para ver la ficha bajo el mapa. El mapa permanece visible al desplazarte en vertical salvo en pantallas de poca altura. En Evolución, cada serie tiene su propia tarjeta de resumen.

Las barras usan una escala común. Con 20 territorios o más se muestran los 10 valores más altos y los 10 más bajos. Con 10 a 19 se muestran 5 por extremo. Con menos de 10 se muestran todos una vez. La mediana incluye todos los territorios con valor válido, incluidos los ceros, sin ponderar por población.

[Comparar gobiernos](docs/gobiernos.md) · [Abrir muestra de T1 2026](https://delitos.hookponent.cc/?agrupar=gobierno)

**🌐 Demo en producción:** https://delitos.hookponent.cc

[Probar Evolución](docs/comparaciones.md#evolución-en-local) · [Actualizar los balances y el censo](#actualización-trimestral) · [Mapas locales](#mapas-locales)

El mapa representa delitos **acumulados desde enero** hasta el cierre seleccionado. **Evolución** permite cruzar hasta cinco ubicaciones con hasta cinco tipologías por **trimestres individuales**. Las dos vistas calculan tasas por 1.000 habitantes. Los periodos y las tipologías se leen de la API.

## Actualización trimestral

### Elegir el destino

El mapa admite una tipología por consulta. En Evolución, pulsa **Añadir tipología** y después **Comparar**. El color y el símbolo identifican la tipología y el trazo identifica la ubicación.

**Modelo activo de los 43 CSV.** Ejecuta `uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8001` para consultar [el mapa](http://127.0.0.1:8001/) y [Evolución](http://127.0.0.1:8001/comparativa.html) con las 32 series de `analisis.delitos_csv`. El arranque alternativo con `app.legacy:app` mantiene las consultas anteriores. Consulta los [cortes metodológicos](docs/auditoria_tipologias.md) antes de cruzar periodos.

**Actualización del modelo activo.** Sigue la [guía de las tres capas y del MCP del INE](docs/capas.md) para descargar el censo, incorporar balances, consultar revisiones y verificar el histórico. El comando de entrada es `python scripts/migrar_capas.py` y simula por defecto. Los CSV de 2026 ya incluyen T2 y T3. Para el siguiente cierre sigue el [procedimiento para nuevas ediciones](docs/capas.md#incorporar-el-siguiente-trimestre).

**Solo para el sistema anterior.** Los pasos siguientes describen el sistema anterior, que sigue consultando `public.delitos_aux`. La nueva carga es independiente. Ejecutar `actualizar_censo.py --aplicar` modifica el sistema anterior y no forma parte de la migración.

**Nombres de municipios en el modelo paralelo.** El código INE identifica el municipio. Si Interior solo aporta un nombre, se consultan los alias verificados de PostgreSQL por fuente y fecha. Consulta [cómo revisar equivalencias y conflictos en DBeaver](docs/capas.md#identidad-territorial-y-alias) antes de incorporar una etiqueta desconocida.

### 1. Identificar los cierres pendientes

Consulta [los periodos de producción](https://delitos.hookponent.cc/api/mapa/periodos) y trabaja primero sobre una copia de PostgreSQL. Conserva una copia de seguridad antes de modificar la base. Los CSV bajo `data/` son accesibles por HTTP. Guarda las copias de la base fuera de esa carpeta.

En la revisión, el último cierre era **2026-03-01**. Si sigue siendo así, procesa estos dos balances en orden. La fecha almacenada es el primer día del mes de cierre.

| Balance de Interior | Fichero en `data/import_balances_trimestrales/` | Cierres que revisar si incluye ambos años |
|---|---|---|
| Enero–junio | `balance_criminalidad_2026_T2.csv` | 2025-06-01 y 2026-06-01 |
| Enero–septiembre | `balance_criminalidad_2026_T3.csv` | 2025-09-01 y 2026-09-01 |

### 2. Preparar el censo por año

Descarga **dos conjuntos de datos** del [Censo anual de población del INE](https://www.ine.es/dyngs/INEbase/es/operacion.htm?c=Estadistica_C&cid=1254736176992&idp=1254735572981&menu=ultiDatos). En ambas tablas selecciona el mismo año, sexo **Total**, todos los territorios y el total nacional. Exporta CSV UTF-8 separado por punto y coma, con códigos INE y una fila por combinación. Conserva los ceros iniciales.

| Tabla del INE | Archivo en `data/poblacion/` para 2026 | Uso |
|---|---|---|
| [68065 · Municipios](https://www.ine.es/jaxiT3/Tabla.htm?t=68065) | `pob_municipios_2026.csv` | Cargar la población municipal y sumar todos los municipios por nivel |
| [67988 · Provincias y comunidades autónomas](https://www.ine.es/jaxiT3/Datos.htm?t=67988) | `pob_prov_ccaa_2026.csv` | Contrastar cada suma con el total oficial del territorio antes de guardar |

No sumes las dos fuentes entre sí. En 2026 los 8.132 municipios suman 49.618.622 habitantes. Las 52 cifras provinciales, las 19 autonómicas y el total nacional coinciden con la segunda descarga.

**Cada cierre utiliza el censo de su propio año**, incluso si aparece en el balance comparativo del año siguiente. Para 2025, el histórico municipal de 2021–2025 suma 49.128.297 personas. Marzo de 2026 mostraba esa misma cifra en la revisión. Incluye T1 en la corrección.

Ejecuta desde la raíz con el entorno activado y la base de pruebas configurada. El ejemplo de 2025 usa solo el histórico municipal disponible. Para contrastar también ese año, descarga la tabla 67988 de 2025 y añade `--territorios data/poblacion/pob_prov_ccaa_2025.csv`.

```bash
python scripts/actualizar_censo.py 2025 data/poblacion/pob21_25_municipios_spain.csv
python scripts/actualizar_censo.py 2026 data/poblacion/pob_municipios_2026.csv --territorios data/poblacion/pob_prov_ccaa_2026.csv
```

Por defecto solo se comprueba. El script valida el año, el total nacional, los códigos municipales y la cobertura de 52 provincias y 19 comunidades o ciudades autónomas. Si falla, revisa la descarga y los diccionarios antes de continuar. Si falta un año, deja pendientes sus tasas. La API puede mostrar 0 cuando falta población.

| Nivel | Identificador en `delitos_aux.geo` | Población del mismo año |
|---|---|---|
| Municipio | `28079 Madrid` | Total del código INE de cinco dígitos |
| Provincia | `Provincia 08 Barcelona` | Suma por `municipios.provincia_id` |
| Comunidad o ciudad autónoma | `CCAA 13 Madrid` | Suma por `municipios.comunidad_id` |
| España | `NACIONAL` | Suma municipal contrastada con el INE |

Se suman **todos** los municipios del censo, incluidos los que no figuran en Interior. La vista provincial reutiliza las CCAA uniprovinciales y Ceuta y Melilla. Una localidad o núcleo dentro de un municipio carece de identificador propio en este modelo. Para desglosarlo harían falta población, delitos y geometrías de esa misma unidad.

### 3. Preparar e integrar los balances

Descarga cada [balance del Ministerio del Interior](https://estadisticasdecriminalidad.ses.mir.es/publico/portalestadistico/balances) con todas las geografías y tipologías. Usa como muestra `balance_criminalidad_2026_T1.csv` (UTF-8 con BOM, delimitador `;`).

```text
Geografía;Tipología penal;Periodos:;Total
NACIONAL;III. TOTAL INFRACCIONES PENALES;enero-marzo 2026;595.240
```

**Paso externo pendiente de incorporar al repositorio.** El importador nuevo escribe en las tres capas. Para el sistema anterior sigue faltando el proceso que crea y alimenta `delitos_aux`. Copiar el CSV al directorio no actualiza la aplicación. Para la carga, usa el proceso de transformación de la base existente y comprueba estos puntos antes de confirmar la transacción.

1. Carga en una tabla temporal. Conserva los dos años, excluye `Variación %`, convierte los miles a enteros y revisa los valores ausentes sin convertirlos automáticamente en cero.
2. Asigna los identificadores geográficos existentes y las tipologías canónicas. Revisa nombres ambiguos en su provincia. Mapea `III. TOTAL INFRACCIONES PENALES` a `Total Criminalidad`. Sumar todas las categorías duplicaría subtotales.
3. Comprueba cobertura y unicidad por `(geo, tipo, periodo)`. El último balance prevalece para las claves que contiene. Revisa las ausencias antes de eliminar registros de periodos anteriores.
4. Guarda el dato oficial en `valor_acumulado`. Para cada año, territorio y tipo, T1 tiene `valor = valor_acumulado`. En T2–T4 resta el acumulado del trimestre inmediatamente anterior. Si falta la base de la resta o el resultado es negativo, revisa la serie.
5. Recalcula también el trimestre siguiente a cada corrección. Si cambia junio de 2025, cambia la diferencia de septiembre. Si cambia septiembre, revisa diciembre de 2025. Nunca restes diciembre al marzo siguiente.

### 4. Aplicar población y verificar antes de publicar

Tras integrar los balances, repite la simulación del paso 2. Para guardar, ejecuta en la base de destino verificada:

```bash
python scripts/actualizar_censo.py 2025 data/poblacion/pob21_25_municipios_spain.csv --aplicar
python scripts/actualizar_censo.py 2026 data/poblacion/pob_municipios_2026.csv --territorios data/poblacion/pob_prov_ccaa_2026.csv --aplicar
```

Cada ejecución actualiza o inserta el sexo Total en `poblacion` y corrige `delitos_aux.pob` en todos los cierres y tipologías del año en una transacción. No modifica Hombres ni Mujeres. Repite sin `--aplicar` y comprueba que quedan cero geografías con cambios.

La API calcula las tasas al consultar. El script no actualiza la columna histórica `delitos_aux.tasa`, que también usa `v_delitos_app`. Evita consumir esa columna para comparaciones y verifica las vistas dependientes antes de publicar.

Estas dos consultas deben devolver cero filas:

```sql
SELECT periodo, geo, tipo, count(*)
FROM delitos_aux
WHERE periodo >= DATE '2025-01-01' AND periodo < DATE '2027-01-01'
GROUP BY periodo, geo, tipo
HAVING count(*) > 1 OR count(pob) < count(*) OR min(pob) <= 0;

WITH serie AS (
  SELECT geo, tipo, periodo, valor, valor_acumulado,
         lag(periodo) OVER w AS anterior,
         lag(valor_acumulado) OVER w AS acumulado_previo
  FROM delitos_aux
  WHERE periodo >= DATE '2025-01-01' AND periodo < DATE '2027-01-01'
  WINDOW w AS (PARTITION BY geo, tipo, extract(year FROM periodo) ORDER BY periodo)
)
SELECT * FROM serie
WHERE valor IS NULL OR valor_acumulado IS NULL OR valor < 0
   OR CASE WHEN extract(month FROM periodo) = 3 THEN valor <> valor_acumulado
           ELSE anterior IS DISTINCT FROM periodo - interval '3 months'
             OR valor IS DISTINCT FROM valor_acumulado - acumulado_previo END;
```

Contrasta las infracciones nacionales con los tres CSV de 2026. Estas son las cifras de control para `Total Criminalidad` tras aplicar las revisiones de ambos años.

| Cierre | Acumulado 2025 | Trimestre 2025 | Acumulado 2026 | Trimestre 2026 |
|---|---:|---:|---:|---:|
| Marzo | 589.113 | 589.113 | 595.240 | 595.240 |
| Junio | 1.211.083 | 621.970 | 1.217.476 | 622.236 |
| Septiembre | 1.869.225 | 658.142 | 1.880.909 | 663.433 |

Revisa en la API los cuatro niveles y compara el mapa con Evolución. La tasa es el numerador correspondiente dividido por la población anual y multiplicado por 1.000. Una vez validada la copia, repite la carga en producción con respaldo y comprueba los nuevos cierres en `/api/mapa/periodos`.

## 🏗️ Arquitectura

### Backend - FastAPI + PostgreSQL

```
backend/
├── local.py             # Alias de arranque de desarrollo
├── series_local.js      # Selector de series y comparación múltiple
├── app/
│   ├── main.py          # Aplicación FastAPI principal
│   ├── database.py      # Conexión PostgreSQL
│   └── routes/
│       └── mapa.py      # Endpoints de datos geográficos
└── requirements.txt
```

**Endpoints principales:**
- `GET /api/mapa/periodos` - Lista de periodos disponibles
- `GET /api/mapa/tipologias` - Tipos de delitos disponibles
- `GET /api/mapa/delitos/agregado/{nivel}` - Datos agregados por nivel geográfico
- `GET /api/mapa/delitos/evolucion/{nivel}` - Evolución temporal para comparativas

### Frontend - Leaflet.js + Chart.js + HTML5 nativo

```
frontend/
├── index.html           # Página del mapa interactivo
├── comparativa.html     # Página de comparación con gráficos
└── static/
    ├── contexto-municipal.json  # Ríos y carreteras de Natural Earth
    └── js/
        ├── app.js           # Lógica del mapa
        └── comparativa.js   # Lógica de gráficos

data/
└── mapas/               # GeoJSON files (generados desde CNIG)
    ├── nacional.geojson
    ├── comunidades.geojson
    ├── provincias.geojson
    └── municipios.geojson

scripts/
├── capas/                 # SQL y normalización de originales
├── migrar_capas.py
├── ine_mcp.py
├── contexto_municipal.py
├── actualizar_censo.py
├── importar_datos_ine.py
├── generar_nacional.py
└── procesar_mapas.py
```

---

## 🚀 Instalación y Configuración

### Requisitos previos

- Python 3.8+
- PostgreSQL 13+
- Datos de criminalidad cargados en PostgreSQL

### 1. Clonar repositorio

```bash
git clone https://github.com/sergiovelayos/delitos.git
cd delitos
```

### 2. Configurar y ejecutar desde la raíz

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
# Si todavía no hay .env, copiar la plantilla y editar las variables PG_*
cp -n .env.example .env
```

**Ejecutar en local.** Con las [tres capas inicializadas](docs/capas.md#ejecutar-la-migración), ejecuta desde la raíz el siguiente comando.

```bash
uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8001
```

**Aplicación anterior.** Para arrancarla en el mismo puerto, detén antes la vista previa. Usa una base PostgreSQL con `delitos_aux` ya creada. Comprueba también `backend/.env` si existe. Para inicializar las tablas del INE en una base nueva, `python scripts/importar_datos_ine.py` ejecuta `backend/app/schemas/schema_ine.sql`, importa los diccionarios y carga el CSV fijo de 2021–2025. Revisa la salida por si hubiera errores. Para la actualización anual usa el paso 2 de la guía trimestral.

```bash
uvicorn app.legacy:app --app-dir backend --reload --port 8001
```

Abre [el mapa](http://localhost:8001/) o [Evolución](http://localhost:8001/comparativa.html). FastAPI sirve también `/static` y `/data` en el mismo origen.

## 🔧 Despliegue en Producción

[Actualizar GitHub, ensayar, desplegar y volver a la versión anterior](docs/despliegue.md).

El servicio `app.main:app` lee las capas versionadas. Antes de reiniciar, comprueba que la base de destino contiene `analisis.delitos_csv` y prueba el arranque en otro puerto. Una carga confirmada en la misma base de producción afecta a la web sin reiniciar el servicio. Usa una base separada para ensayar importaciones.

### Servicio systemd

Crear `/etc/systemd/system/criminalidad.service`:

```ini
[Unit]
Description=Criminalidad España - FastAPI Application
After=network.target postgresql.service

[Service]
Type=simple
User=tu_usuario
WorkingDirectory=/ruta/a/criminalidad_app/backend
Environment="PATH=/ruta/a/criminalidad_app/.venv/bin"
ExecStart=/ruta/a/criminalidad_app/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8001
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable criminalidad
sudo systemctl start criminalidad
```

### Cloudflare Tunnel (Recomendado)

Configuración en `/etc/cloudflared/config.yml`:

```yaml
tunnel: tu-tunnel-id
credentials-file: /ruta/a/credentials.json

ingress:
  - hostname: delitos.tudominio.com
    service: http://127.0.0.1:8001
  - service: http_status:404
```

---

## Mapas locales

### Navegar por el territorio

En **Mapa → Agrupar por → Territorio** la vista inicial muestra las comunidades autónomas. Haz doble toque o doble clic en una comunidad para mostrar sus provincias y en una provincia para ver los municipios con datos. Un toque muestra la ficha y ofrece el mismo recorrido mediante un botón inferior. Para volver, pulsa **Subir a nivel…**. Desde la vista nacional, **Ver comunidades** recupera el mapa inicial.

Se mantienen el periodo y la tipología. La leyenda y el ranking se calculan para el ámbito visible, y el indicador nacional mantiene España como referencia. Las comunidades uniprovinciales conservan el paso provincial. Ceuta y Melilla no tienen desglose municipal en la serie. Al agrupar por partido se usan los filtros propios de alcaldías y presidencias.

El mapa usa límites del IGN y un fondo azul sin teselas de CARTO. Leaflet 1.9.4 y Chart.js 4.4.1 se sirven desde `frontend/static/vendor/` con sus licencias. Los balances nuevos no requieren descargar mapas.

| Vista | Qué se muestra |
|---|---|
| Nacional | Contorno de España en un solo color y tasa nacional en la leyenda. |
| Comunidades y provincias | Límites del nivel elegido y cinco colores del amarillo al granate, sin detalle interior. |
| Municipios | Municipios con datos sobre fondo provincial. Los nombres se muestran sin pasar el ratón. Al ampliar aparecen más etiquetas, con prioridad para los municipios más poblados cuando se solapan. |

La leyenda recalcula los cortes con los quintiles de las tasas positivas de cada selección. El mismo color puede representar tasas distintas al cambiar filtros. Para comparar periodos, usa las cifras. El gris puede indicar una tasa cero o falta de datos. Consulta el panel del territorio para distinguirlos.

En municipios, entre los niveles de zoom 6 y 11 se muestran las carreteras principales en marrón y los ríos en azul. Son trazados simplificados de referencia regional. Los nombres se colocan sobre las geometrías municipales y pueden quedar desplazados respecto al núcleo urbano.

- `data/mapas/nacional.geojson` contiene el contorno disuelto de España.
- `comunidades.geojson` y `provincias.geojson` incluyen un recinto adicional sin adscripción autonómica.
- `GET /api/mapa/municipios.geojson?codigos=08019,28079` sirve solo los códigos seleccionados sobre un fondo provincial. El servidor indexa `municipios.geojson` en memoria por los últimos cinco dígitos de NATCODE. Revisa `sin_geometria` si aparecen códigos nuevos. Reinicia FastAPI después de sustituir geometrías.
- Despliega conjuntamente backend, frontend y mapas. Actualiza la versión de `app.js` en `index.html` al cambiar el JavaScript y purga la caché HTML si sigue apareciendo CARTO.

### Regenerar las referencias municipales

La aplicación sirve `frontend/static/contexto-municipal.json` (unos 110 KB) únicamente al consultar municipios. Para regenerarlo si cambia el contorno nacional o la fuente, descarga [carreteras](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_roads.zip) y [ríos](https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_rivers_lake_centerlines.zip) de Natural Earth a escala 1:10 millones. La copia inicial usa la versión 5.0.0 de ambos conjuntos. Extrae los dos ZIP en el mismo directorio y conserva los archivos auxiliares.

Desde la raíz, con `data/mapas/nacional.geojson` ya generado, sustituye la ruta de ejemplo por el directorio de extracción.

```bash
python -m pip install 'shapely>=2' 'pyshp>=3,<4'
python scripts/contexto_municipal.py /ruta/a/natural-earth
```

El script sobrescribe el JSON. Comprueba en el mapa municipal que aparecen ambas capas al acercarte a Barcelona y que desaparecen al cambiar a provincias y pulsar **Aplicar filtros**.

### Fuente oficial

**Centro de Descargas CNIG:** https://centrodedescargas.cnig.es/CentroDescargas/limites-municipales-provinciales-autonomicos

### Límites municipales, provinciales y autonómicos

Esta geometría responde a la interpretación de los títulos jurídicos inscritos en el Registro Central de Cartografía (RCC): actas de línea límite, resoluciones administrativas, sentencias judiciales. Algunos tramos de líneas pueden ser "provisionales" al carecer de título jurídico que avale su geometría. Estas geometrías tienen una incertidumbre de unos 40 m, consecuencia de las precisiones de las mediciones de la época del levantamiento, trazados sobre el mapa y la posterior digitalización, con excepción de aquellas líneas en las que se han desarrollado una serie de trabajos técnicos y administrativos que han permitido la inscripción de una geometría más precisa.

**Sistema de Referencia Geodésico:** ETRS89 en la península, Illes Balears, Ceuta y Melilla, y REGCAN95 en Canarias (ambos sistemas compatibles con WGS84).

**Formato original:** Shapefile (.shp) y GML.

**[Enlace descarga](https://centrodedescargas.cnig.es/CentroDescargas/detalleArchivo?sec=9000029#)**

### Licencia y reconocimiento

El uso de la información de los productos y servicios de datos geográficos definidos en la [Orden FOM/2807/2015](https://www.boe.es/boe/dias/2015/12/26/pdfs/BOE-A-2015-14129.pdf), así como sus derivados, conlleva la aceptación por el usuario de las condiciones generales de dicha orden, concretada en una [licencia de uso](http://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf), compatible con **CC-BY 4.0**.

**Atribución (obra derivada):** Obra derivada de BDLJE CC-BY 4.0 [ign.es](https://www.ign.es/)

### Archivos necesarios

El CNIG proporciona los datos separados por zona geográfica:

| Zona | Archivos | Incluye |
|------|----------|---------|
| **Península + Baleares** | `recintos_*_inspire_peninbal_etrs89.shp` | Península, Baleares, Ceuta, Melilla |
| **Canarias** | `recintos_*_inspire_canarias_regcan95.shp` | Las Palmas, Santa Cruz de Tenerife |

**Importante:** Para tener el mapa completo de España (52 provincias) es necesario descargar **ambas** zonas y combinarlas.

### Regenerar los mapas solo si cambian los límites

Extrae ambas zonas del CNIG en `data/mapas/shapefiles_cnig/`, conservando los archivos auxiliares de cada shapefile. Desde la raíz:

```bash
pip install geopandas pandas 'shapely>=2' 'pyshp>=2,<3'
python scripts/procesar_mapas.py --input-dir data/mapas/shapefiles_cnig --output-dir data/mapas
python scripts/generar_nacional.py
```

El segundo script une los recintos autonómicos originales antes de simplificar el contorno nacional para evitar grietas entre comunidades.

## Comparaciones por grupos

[Propuesta de modelo de datos y reglas de comparación](docs/comparaciones.md). Las tablas de dimensiones ya existen en el modelo paralelo. La comparación por gobierno utiliza una muestra provisional. Quedan pendientes otras dimensiones demográficas.

## 🔮 Roadmap

### Completado en v2.1
- [x] Gráficos de evolución temporal
- [x] Comparativas entre regiones

### Modelo analítico en producción

- [x] Archivo de balances originales, normalización por definición y consulta de revisiones en PostgreSQL.
- [x] Comparación de varias tipologías y ubicaciones con huecos para trimestres incompatibles.
- [x] Mapas sin CARTO, etiquetas municipales y referencias locales de carreteras y ríos.

### Próximas funcionalidades
- [ ] [Compartir una estadística mediante una URL con los filtros aplicados](docs/comparaciones.md#enlaces-a-estadísticas-con-filtros)
- [ ] [Filtrar municipios por puerto internacional y por días de lluvia, calor o frío extremos](docs/comparaciones.md#puertos-internacionales-y-clima)
- [ ] Exportación de datos (CSV/Excel)
- [ ] Búsqueda de municipios
- [ ] Soporte offline con Service Workers
- [ ] Mapa de calor (heatmap)
- [ ] Análisis de tendencias

---

## 🤝 Contribuir

1. Fork el proyecto
2. Crea una rama (`git checkout -b feature/nueva-funcionalidad`)
3. Commit tus cambios (`git commit -m 'Añadir nueva funcionalidad'`)
4. Push a la rama (`git push origin feature/nueva-funcionalidad`)
5. Abre un Pull Request

---

## 📝 Licencia

Este proyecto es de código abierto. Los datos de criminalidad son propiedad del Ministerio del Interior de España.

---

## 👤 Autor

**Sergio Velayos Fernández**

- LinkedIn: https://www.linkedin.com/in/sergiovelayos/
- GitHub: https://github.com/sergiovelayos

---

## 🙏 Agradecimientos

- Ministerio del Interior de España por los datos públicos
- IGN y CNIG por los límites administrativos
- Leaflet.js por la biblioteca de mapas
- Chart.js por la biblioteca de gráficos
- FastAPI por el framework backend
