# Histórico versionado y carga del INE

Los esquemas `archivo`, `modelo` y `analisis` conviven con `public`. La aplicación anterior (`app.legacy:app`) consulta `public.delitos_aux`. El nuevo proceso no escribe en `public`, no borra tablas y no sustituye el servicio. Los cambios posteriores en `public` no se sincronizan automáticamente.

## Modelo de la vista previa local

La [auditoría de tipologías](auditoria_tipologias.md) se aplicó en paralelo. Para consultar las series revisadas en DBeaver, abre **criminalidad → Schemas → analisis → Views → delitos_csv**. Las vistas sin el sufijo `_csv` conservan la primera normalización a efectos de contraste.

1. **Archivo.** `archivo.publicacion` guarda cada CSV de Interior como bytes con fuente `interior_csv`, nombre, edición y huella SHA-256. Las fechas desconocidas se dejan vacías. Hay 43 originales consecutivos desde 2016 T1 a 2026 T3, con 874.988 filas, incluidas las variaciones. La edición T1 de 2025 recupera 9.538 filas de marzo de 2025 ausentes en la importación antigua. Las diez tablas copiadas de `public` y los registros `interior_bd` se conservan aparte. Los disparadores protegen frente a cambios normales y no sustituyen un respaldo.
2. **Modelo.** `modelo.regla_csv` contiene las 43 reglas del [catálogo](tipologias.csv). Los intervalos son de edición del fichero, no de año observado. Las columnas de entrada son primera y última edición, etiqueta original, clase, serie propuesta y motivo. En el caso del indicador 7 se corrige la clase a subtotal porque incluye el 7.1. `modelo.delito_csv` enlaza publicación, fila (cabecera = 1), territorio, periodo, regla y acumulado. Las 580.241 observaciones proceden exclusivamente de CSV, sin duplicarlas con el histórico recuperado. Las 32 series se distinguen por su definición, incluso cuando coincide el texto original. `modelo.poblacion` conserva la fuente, el año y el sexo. Las tablas de gobierno e indicadores siguen disponibles.
3. **Análisis.** `analisis.serie_csv` elige el último acumulado de cada territorio, serie y cierre por edición de Interior (año × 10 + trimestre). En la misma edición prevalece la última versión distinta incorporada. La fecha de descarga es informativa. `analisis.delitos_csv` contiene 344.593 observaciones vigentes en la reconstrucción inicial, con el censo del año correspondiente. `analisis.revisiones_csv` permite rastrear cambios dentro de una misma serie. `analisis.revisar_csv` muestra los casos sin base compatible, negativos y con población pendiente.

El modelo activo se ejecuta en local con `uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8001`. Usa consultas de solo lectura y carga `backend/series_local.js` en local y en producción. En el mapa se eligen acumulados disponibles para cada definición. Evolución deja huecos en la gráfica si falta un trimestre compatible y el resumen usa los puntos válidos. Para 2015 elige **DELITOS Y FALTAS (EU)**. El total general posterior empieza en los comparativos de 2016. Una tipología de transición con solo datos anuales se consulta en el mapa.

## Identidad territorial y alias

En DBeaver, actualiza **criminalidad → Schemas → modelo → Tables → alias_territorio**. La instalación inicial registró 953 alias de Interior y 8.132 del INE. Son etiquetas por fuente, no un recuento de municipios. El nombre mostrado por la API sigue siendo el de `modelo.territorio`. El mapa usa geometrías del IGN con su propio nombre y los últimos cinco dígitos de NATCODE.

- **Con código municipal**, el prefijo INE de cinco dígitos tiene prioridad. Se conserva el cero inicial, se antepone `M` y se registra la etiqueta completa. Un código inexistente en el catálogo territorial impide la carga. El nombre que acompaña al código no se contrasta automáticamente.
- **Sin código**, el importador de Interior consulta `modelo.resolver_territorio` con la etiqueta completa, la fuente y el primer día del mes de cierre observado. Para el comparativo del año anterior usa la fecha de ese año. La clave normalizada ignora mayúsculas, diacríticos, espacios y puntuación. No hay búsqueda por similitud.
- Solo participan alias verificados. El inicio de vigencia es inclusivo y el final exclusivo. Una fecha vacía deja ese extremo abierto. Varias grafías del mismo territorio son válidas. Cero coincidencias o varios territorios distintos detienen la resolución. La vista de conflictos permite revisar solapamientos antes de importar.
- Los alias iniciales heredados se habilitaron tras cotejar los 43 balances. Esto confirma la continuidad de las asignaciones anteriores, sin certificar por separado cada equivalencia histórica. Los originales siguen en `archivo.publicacion`. Una modificación posterior de alias no reescribe los hechos ya cargados.

```sql
SELECT fuente, nombre_original, nombre_normalizado, metodo, verificado,
       vigente_desde, vigente_hasta, motivo
FROM modelo.alias_territorio
WHERE territorio_id = 'M31086'
ORDER BY fuente, nombre_original;

SELECT * FROM analisis.conflictos_alias;
SELECT modelo.resolver_territorio('interior', 'Municipio de Egüés', DATE '2021-03-01');
```

**Ante una etiqueta nueva**, comprueba el código, la provincia y la fecha en la fuente. Inserta una fila en `modelo.alias_territorio` con `territorio_id`, `fuente`, `nombre_original`, `metodo` y `motivo`, además de los límites temporales conocidos. La clave se genera sola. La fila queda pendiente por defecto. Dentro de una transacción, marca `verificado` tras revisar la evidencia, consulta la vista de conflictos y prueba la función con la fecha afectada antes de confirmar. Si hay homónimos simultáneos, solicita un código o añade contexto de provincia al importador antes de resolverlos.

**Cambios de territorio.** Registra en `modelo.cambio_territorial` una relación por par origen y destino, fecha, fuente y tipo (`cambio_codigo`, `fusion`, `segregacion` o `limites`). Para una fusión se registra una fila por predecesor. La tabla está preparada para hechos documentados. No se han inferido eventos ni se redistribuyen cifras entre territorios.

La primera ejecución de `migrar_capas.py` instala [el catálogo](../scripts/capas/alias.sql) y coteja las asignaciones de los CSV ya cargados. Las siguientes conservan las ediciones realizadas en PostgreSQL. Incluye estas tablas en las copias de seguridad. Ejecuta [las pruebas de resolución](../scripts/capas/prueba_alias.sql) en DBeaver para comprobar vigencia, fuentes y ambigüedades. Los registros de prueba se revierten automáticamente.

## Carga de originales de Interior

Desde la raíz, con las dependencias del backend y las capas ya inicializadas, ejecuta primero la simulación. La opción de control fija la foto de los 43 ficheros y debe omitirse para ediciones posteriores.

```bash
python scripts/migrar_capas.py --solo-balances --control-43
python scripts/migrar_capas.py --solo-balances --control-43 --aplicar
```

Antes de importar una nueva edición, revisa su metodología y amplía el catálogo. Las reglas actuales terminan en 2026 T3. Añade intervalos de edición sin solapamientos, reutilizando el nombre de serie solo ante continuidad confirmada. Una etiqueta no validada o un cierre nacional incompleto detiene la transacción. No cambies a posteriori una clasificación archivada sin una nueva migración. El cargador omite huellas ya procesadas.

## Incorporar el siguiente trimestre

Para una base ya inicializada, usa como ejemplo 2026 T4, posterior a la reconstrucción de los 43 balances. Sustituye el año y el trimestre cuando corresponda.

1. Conserva el CSV original sin editar en `data/import_balances_trimestrales/`. Si es una revisión, conserva también el fichero anterior en un directorio de archivo aparte. Los ficheros auxiliares de macOS con prefijo `._` están excluidos de Git.
2. Contrasta las definiciones con la [auditoría](auditoria_tipologias.md). Actualiza [las reglas](tipologias.csv) para cubrir la nueva edición y comprueba también las etiquetas de los comparativos del año anterior.
3. Verifica que hay población del mismo año para las geografías consultadas. Si cambia el año, prepara antes las [dos tablas del INE](../README.md#2-preparar-el-censo-por-año) o la descarga por MCP. La opción `--solo-balances` omite los censos.
4. Simula la carga de ese fichero. Revisa el resultado antes de ejecutar el segundo comando. El control de 43 ediciones solo sirve para la reconstrucción inicial.

```bash
balance=data/import_balances_trimestrales/balance_criminalidad_2026_T4.csv
python scripts/migrar_capas.py --solo-balances --balance "$balance"
python scripts/migrar_capas.py --solo-balances --balance "$balance" --aplicar
```

5. Comprueba la edición en `archivo.publicacion`, los cambios en `analisis.revisiones_csv` y las incidencias en `analisis.revisar_csv`. Revisa en el mapa el acumulado desde enero y en [Evolución](comparaciones.md#evolución-en-local) el trimestre individual. Para T4 solo cabe restar septiembre a diciembre si ambos acumulados tienen la misma definición. Una revisión de septiembre también puede cambiar el trimestre derivado.
6. Recarga la vista local para renovar el catálogo y los periodos. La aplicación de producción lee estas mismas vistas. Al confirmar una carga en su base de datos se publican los nuevos datos sin reiniciar. La aplicación anterior sigue leyendo de `public`.

## Ejecutar la migración

Requiere PostgreSQL 15 o superior, las tablas de partida de esta aplicación y las dependencias de `backend/requirements.txt`. Desde la raíz, revisa las variables `PG_*` del entorno y de los archivos de configuración. Haz una copia de seguridad externa antes de la primera carga. En la primera ejecución se toma una instantánea consistente. Las siguientes ejecuciones anexan archivos nuevos. Una excepción revierte la transacción completa.

```bash
# Simular en la base de destino. Crea y revierte las capas si todavía no existen.
python scripts/migrar_capas.py

# Guardar los CSV de data/ y la descarga completa del INE del ejemplo
python scripts/migrar_capas.py --ine descargas_ine/20261220T102429343140Z --aplicar

# Cargar un balance concreto, sin tocar el original
python scripts/migrar_capas.py --balance data/import_balances_trimestrales/balance_criminalidad_2026_T3.csv --aplicar
```

Por defecto se leen los balances `balance_criminalidad_AAAA_TN.csv` y los censos locales. Con `--balance` se selecciona un balance concreto y se siguen comprobando los censos. Se pueden indicar `--publicada AAAA-MM-DD` y `--descargada` con fecha y hora ISO si se conocen en el momento de la primera carga. La misma huella para fuente y edición se omite. Usa siempre una carpeta distinta para una nueva descarga. Conserva los archivos fuera de la web si contienen información que no deba publicarse. El lector admite las variantes de los 43 balances revisados. Para formatos históricos diferentes, comprueba los encabezados y adapta el lector antes de cargar.

## INE por MCP

El servidor [es-ine/mcp](https://github.com/es-ine/mcp#run-locally) se ejecuta por entrada y salida estándar. Codex y el cliente de este proyecto pueden iniciarlo de forma independiente. Usa un entorno separado del backend. El entorno de Linux del volumen compartido no es ejecutable en macOS.

```bash
# Preparación en otra máquina con uv y el repositorio ine-mcp adyacente
export UV_PROJECT_ENVIRONMENT="$HOME/.local/share/criminalidad-ine"
uv sync --directory ../ine-mcp --frozen --no-dev
codex mcp add ine -- "$UV_PROJECT_ENVIRONMENT/bin/ine-mcp"
```

En este equipo ya está registrado. Si las herramientas no aparecen en una sesión existente de Codex, abre una sesión nueva. El cliente funciona también desde terminal:

```bash
INE_PY="$HOME/.local/share/criminalidad-ine/bin/python"
"$INE_PY" scripts/ine_mcp.py --variables 67988
"$INE_PY" scripts/ine_mcp.py --valores 67988 141227
"$INE_PY" scripts/ine_mcp.py --datos 67988 --tv 349:16473 --tv 18:451 --periodos 6

# Descarga y validación. La última línea es el directorio para --ine.
carpeta=$("$INE_PY" scripts/ine_mcp.py --censo descargas_ine) &&
python scripts/migrar_capas.py --ine "$carpeta" &&
python scripts/migrar_capas.py --ine "$carpeta" --aplicar
```

Para otro indicador, descubre sus dimensiones y valores con las dos primeras consultas. Construye cada filtro `--tv` con `FK_Variable:Id`. El servidor limita el tamaño de las respuestas. Para el censo completo el cliente obtiene del MCP las dimensiones y la serie nacional de control y descarga directamente del INE los CSV íntegros de [municipios](https://www.ine.es/jaxiT3/Tabla.htm?t=68065) y [provincias y CCAA](https://www.ine.es/jaxiT3/Datos.htm?t=67988). Guarda cada descarga en un directorio con fecha UTC, huellas y manifiesto. El importador comprueba las huellas y contrasta todas las sumas por año y sexo antes de confirmar. La consulta de otros indicadores devuelve JSON y requiere definir su unidad, cobertura y frecuencia antes de incorporarlos.

## Comprobar las revisiones

```sql
-- Qué se conocía hasta T1 de 2026 y qué cambió después
SELECT periodo, acumulado, trimestral FROM analisis.serie_csv(20261)
WHERE territorio='ES' AND tipo='Total infracciones penales' AND periodo >= DATE '2025-01-01'
ORDER BY periodo;

SELECT periodo, acumulado, trimestral, habitantes, tasa_trimestral
FROM analisis.delitos_csv WHERE territorio='ES' AND tipo='Total infracciones penales'
AND periodo >= DATE '2025-01-01' ORDER BY periodo;

SELECT periodo, edicion, anterior, acumulado, fichero FROM analisis.revisiones_csv
WHERE territorio='ES' AND tipo='Total infracciones penales' AND anterior <> acumulado
ORDER BY periodo, edicion;

SELECT nivel, count(*) FROM analisis.revisar_csv GROUP BY nivel;
```

Para reconstruir una reedición concreta se puede añadir un segundo argumento a `analisis.serie_csv` con el ID máximo de publicación. La función devuelve cifras de delitos. La vista de tasas usa siempre el censo vigente, con prioridad para los CSV del INE, después `poblacion` y finalmente las tablas antiguas. Entre CSV prevalece el último incorporado por clave. Un cierre ausente deja la diferencia sin calcular. Se conservan los acumulados originales. Las diferencias negativas se marcan para revisión y quedan sin valor trimestral ni tasa trimestral. Las islas y el extranjero se mantienen sin asignarles población provincial. Las categorías históricas con sufijo EU se mantienen separadas. No sumar subtotales con sus componentes.

La prueba `psql -v ON_ERROR_STOP=1 -f scripts/capas/prueba_2026.sql` requiere una conexión de psql configurada a la base de pruebas. Valida la edición inicial de diciembre de 2026, las versiones previas, la protección del archivo y las restricciones por nivel. Sus escrituras de prueba se revierten. Para ediciones futuras usa los controles generales incluidos en el cargador y revisa las diferencias antes de conectar la API.
