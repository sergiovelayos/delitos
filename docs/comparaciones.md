# Comparar grupos de territorios

El [modelo paralelo](capas.md) ya contiene el histórico y las tablas para dimensiones adicionales. La comparación de ubicaciones individuales está disponible en [producción](https://delitos.hookponent.cc/comparativa.html) y en local. La [comparación de gobiernos de T1 2026](gobiernos.md) está disponible en desarrollo. Los grupos personalizados siguen pendientes.

## Evolución en local

1. Abre [Evolución](http://127.0.0.1:8001/comparativa.html) con la [vista previa](capas.md#modelo-de-la-vista-previa-local) en marcha. Elige el nivel y la ubicación. **Añadir para comparar** permite seleccionar hasta cinco ubicaciones, incluso de niveles distintos.
2. Elige una tipología. Usa **Añadir tipología** para incorporar hasta cinco series distintas en total. Completa cada selector o elimínalo con **×**.
3. Selecciona la tasa por 1.000 habitantes o los valores absolutos, fija el intervalo y pulsa **Comparar**. Cada combinación genera una serie independiente. El color y el símbolo distinguen las tipologías y el trazo distingue las ubicaciones.
4. Comprueba las fechas del resumen de cada serie. El gráfico deja huecos en los trimestres sin datos comparables. Cada tarjeta muestra las fechas, el promedio y la mediana de los puntos válidos. La variación requiere al menos dos observaciones y se calcula entre la primera y la última disponibles. Si el valor inicial es cero, el cambio porcentual queda sin definir. Los intervalos efectivos pueden diferir.

### Prueba con la provincia de Barcelona

Selecciona **Provincias → Barcelona**, tasa por 1.000 habitantes y el intervalo de marzo de 2015 a septiembre de 2026. Añade estas dos series.

- Agresión sexual con penetración · clasificación anterior
- Agresión sexual con penetración · serie revisada desde la edición 2023 T1

Deben aparecer dos entradas de leyenda y dos tarjetas en el resumen vertical. Conserva la [separación de definiciones](auditoria_tipologias.md) al interpretar los resultados. El acumulado de transición de 2022 T4 se consulta en el mapa. No permite deducir por sí solo el trimestre individual.

Si aparece un error de carga después de actualizar la interfaz, recarga la página por completo y vuelve a seleccionar los filtros. Comprueba que se está ejecutando `app.main:app` y que el navegador ha recibido la versión de `comparativa.js` indicada en `comparativa.html`.

## Comparaciones por grupos pendientes

## Ejemplo de consulta

Para comparar hurtos entre municipios con alcaldía del PP y del PSOE, elige un trimestre y aplica a ambos grupos el mismo tramo de población, por ejemplo de 50.000 a menos de 100.000 residentes. Define el grupo por el partido de la alcaldía durante ese trimestre. Muestra en paralelo el número de municipios, los habitantes cubiertos, los hurtos y la tasa por 1.000 residentes.

Calcula cada tasa como `1.000 × suma de hurtos / suma de residentes`. Cuenta una vez cada municipio en el denominador. La media simple de tasas respondería a otra pregunta, la del municipio promedio. Si falta población o información de gobierno, muestra cuántos municipios quedan fuera y por qué. Un recuento de cero es un dato válido. Un dato ausente se excluye de ambos sumandos.

La comparación describe una asociación entre grupos. El tamaño, el turismo o la composición territorial pueden influir en el resultado. No permite atribuir causalidad a un partido. Conviene mostrar también el desglose por tramos de población y la lista de territorios incluidos.

## Modelo propuesto en PostgreSQL

| Tabla | Una fila representa | Reglas |
|---|---|---|
| `territorio` | Una unidad de un nivel territorial | ID interno, nivel, código INE como texto, nombre, superior y vigencia. Mantener separados provincia y comunidad incluso si coinciden sus límites. |
| `fuente` | Una edición de un fichero | Organismo, tabla, fecha de referencia, publicación y huella del archivo. Conservar las revisiones. |
| `delito_trimestral` | Territorio, trimestre y tipología | Guardar el acumulado oficial y su fuente. Derivar el trimestre al comparar cierres consecutivos del mismo año. Identificar totales y subtotales. |
| `poblacion_anual` | Territorio, año y sexo | Una cifra vigente por clave. Usar Total del año analizado para las tasas. Conciliar las dos fuentes del INE. |
| `gobierno` | Institución, territorio e intervalo de vigencia | Distinguir alcaldía, presidencia y composición de la coalición. Registrar fechas de inicio y fin, partido del titular y fuente. |
| `indicador` y `observacion` | Definición del indicador y valor por territorio y periodo | Documentar unidad, niveles, frecuencia, denominador y método de agregación. Mantener separadas población residente y flotante, nacionalidad y lugar de nacimiento. |

Mantener los ficheros originales y una sola versión vigente por clave para las consultas. Derivar tasas en vistas SQL compartidas por mapa, evolución y comparativas. Al cruzar dimensiones, comprobar que el resultado sigue teniendo una fila por territorio, trimestre y tipo. Para coaliciones usar filtros de pertenencia que eviten multiplicar filas.

## Reglas que debe aplicar la API

- **Nivel compatible.** Antes de consultar, comprobar el nivel y la cobertura temporal de cada filtro. Si inmigración solo existe por provincia y se han seleccionado municipios, bloquear el cálculo y ofrecer «Este indicador solo está disponible por provincia. Cambia a Provincias o quita el filtro». Al cambiar, volver a validar los dos grupos. No trasladar un porcentaje provincial a cada municipio.
- **Cobertura.** Al pasar a provincia utilizar el balance provincial oficial. Interior solo publica una selección de municipios. Sumarlos puede dejar fuera parte de la provincia.
- **Tiempo.** Usar el censo del año correspondiente. Para cambios de gobierno dentro de un trimestre, marcar el periodo como mixto y excluirlo por defecto de ambos grupos, informando del recuento. No imputar delitos a días concretos sin disponer de fechas.
- **Instituciones.** Una diputación, un gobierno autonómico y una alcaldía corresponden a cargos distintos. Si la institución elegida no existe en el territorio, marcarlo como no aplicable. Evitar clasificar una coalición dos veces.
- **Evolución.** Indicar si se actualiza la pertenencia a cada grupo trimestre a trimestre o se mantiene una selección fija de municipios. Para estudiar gobiernos, comenzar con grupos actualizados cada trimestre y mostrar las entradas y salidas.
- **Periodos acumulados.** Comparar inicialmente trimestres individuales. Para acumular varios trimestres con grupos cambiantes hay que definir la población expuesta y la duración antes de presentar tasas.

## Puertos internacionales y clima

Estas dimensiones municipales están pendientes de incorporar.

**Puerto internacional.** Distinguir entre tener instalaciones habilitadas para tráfico internacional y haber registrado tráfico internacional durante el periodo consultado. Permitir seleccionar pasajeros, mercancías o ambos. Si un puerto abarca varios municipios, identificar qué instalaciones se encuentran en cada uno y desde cuándo. Si el tráfico solo se conoce para el puerto completo, marcar el tráfico municipal como desconocido.

**Clima por municipio y trimestre.** Permitir ajustar tanto el umbral diario como el número de días. Por ejemplo, se podrían seleccionar municipios que cumplan alguna de estas condiciones en un trimestre concreto, en al menos uno de los seleccionados o en todos ellos.

- Más de 30 días con precipitación diaria de al menos 1 mm.
- Al menos 10 días con máxima igual o superior a 35 °C.
- Al menos 5 días con mínima igual o inferior a 0 °C.

Los umbrales son ilustrativos. Contar cada fecha local una sola vez por indicador. Para combinar calor y frío extremos, contar los días que cumplan cualquiera de las dos condiciones sin duplicarlos. Mostrar qué trimestres cumplen el filtro para distinguirlos del resto del periodo.

Documentar cómo se elige la estación representativa o cómo se combinan las observaciones para cada municipio. Mostrar los días con datos válidos por indicador. Si faltan días y eso impide decidir si se cumple el umbral, marcar el resultado como desconocido. Evitar sustituir observaciones municipales por medias provinciales.

## Enlaces a estadísticas con filtros

Propuesta pendiente. Al pulsar **Copiar enlace**, la aplicación generará una URL que abrirá directamente el mapa o gráfico con los filtros aplicados. Quien reciba el enlace podrá ver la estadística sin repetir la selección ni depender de la sesión de quien la compartió.

Ejemplo de formato propuesto para comparar la tasa de hurtos en Madrid y Barcelona entre el segundo y el tercer trimestre de 2026:

```text
/comparativa.html?geo=M28079&geo=M08019&serie=hurtos&desde=2026-T2&hasta=2026-T3&metrica=tasa
```

- Guardar la vista, el nivel geográfico, los territorios en orden, las series en orden con sus versiones metodológicas (repetir `serie` para cada una), el periodo y la métrica. Para el mapa, incluir el cierre del acumulado. Para futuros grupos, conservar los criterios comunes y los de cada grupo.
- Usar identificadores estables y fechas explícitas. Por defecto, mostrar las cifras vigentes para esos filtros. Si Interior revisa los datos, el resultado puede cambiar. Para reproducir cifras exactas habría que fijar también las versiones de los balances y del censo.
- Al abrir la URL, validar los filtros y ejecutar la consulta. Si alguna combinación ya no está disponible, indicar qué filtro requiere revisión y evitar sustituirlo en silencio.

## Plan de migración y adopción

1. Inventariar las dependencias de las tablas y vistas actuales. En la revisión, las tres tablas `pob_*` cubrían 2015–2024 y `poblacion` cubría 2021–2025. Conciliar los años solapados por código, año, definición estadística y fuente. Conservar los datos anteriores a 2021 con su procedencia.
2. Crear el nuevo modelo en paralelo y mapear las etiquetas de `delitos_aux.geo` a identificadores. Resolver las geografías ambiguas y las equivalencias uniprovinciales. Verificar los 279.072 registros observados en la revisión y las correcciones posteriores.
3. Construir vistas compatibles con la API y contrastar recuentos, acumulados y tasas por nivel y trimestre. Documentar diferencias intencionales por censos revisados. Migrar los lectores antes de retirar columnas o tablas antiguas.
4. Probar primero dos grupos por tamaño municipal con los datos disponibles. Incorporar después las vigencias de gobierno y, por último, los indicadores demográficos con controles de nivel y periodo.
