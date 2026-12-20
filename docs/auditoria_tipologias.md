# Auditoría de tipologías de criminalidad hasta 2026 T3

**Estado posterior a la auditoría.** Las reglas se aplicaron en [las vistas de originales CSV](capas.md) y en la aplicación local. El diagnóstico de abajo corresponde a la primera normalización, conservada para reproducir los resultados. Se recuperaron los 43 CSV y se verificó que las 2.373 restas detectadas quedan sin valor trimestral en la definición nueva. La definición antigua conserva sus propios trimestres cuando tiene una base compatible.

**Dictamen original.** Restringir las equivalencias automáticas a diferencias de presentación. La etiqueta, la definición y la cobertura son propiedades distintas. El modelo paralelo mezcla algunas definiciones al elegir el último acumulado de cada categoría. Las cifras trimestrales de las series afectadas requieren revisión antes de utilizarlas. Este informe propone cambios, sin modificar la base ni la aplicación.

[Decisiones para las 40 etiquetas originales](tipologias.csv) · [Consultas de control de solo lectura para DBeaver](../scripts/capas/auditar_tipologias.sql)

## Alcance y fuentes

He contrastado los seis CSV locales, las 41 ediciones importadas de 2016 T1 a 2026 T1, la tabla manual conservada en `archivo.delitos_aux`, el [normalizador](../scripts/capas/normalizar.py) y la [vista analítica](../scripts/capas/esquema.sql). Para 2026 T2 y T3 se usan los originales del archivo nuevo. Los tres CSV históricos coinciden con la base al comparar los cuatro campos de todas las filas, incluidas las variaciones y la multiplicidad. Esta comprobación no acredita identidad binaria con un fichero antiguo. Los tres CSV de 2026 coinciden por SHA-256 con los bytes archivados.

| CSV | Filas sin cabecera | Geografías | Etiquetas | Años observados |
|---|---:|---:|---:|---|
| 2016 T1 | 5.304 | 221 | 8 | 2015 y 2016 |
| 2017 T4 | 13.566 | 323 | 14 | 2016 y 2017 |
| 2021 T4 | 22.005 | 489 | 15 | 2020 y 2021 |
| 2026 T1, T2 y T3 | 28.842 por fichero | 506 | 19 | 2025 y 2026 |

Una edición puede volver a publicar años anteriores bajo nuevas definiciones. Las fechas del catálogo corresponden a **ediciones**, por ejemplo 20224 significa la publicación del cuarto trimestre de 2022. El catálogo tiene 43 reglas para 40 textos porque 5.1 y 5.2 requieren cortes incluso con rótulos idénticos. «Unir formato» autoriza la misma etiqueta de presentación y exige revisar la cobertura para comparar. «Separar» identifica definiciones o etapas que se deben mantener independientes. La identidad estadística de cada versión debe determinarse antes de elegir el último dato.

## Cambios documentados

**2016 → 2017.** Interior atribuye la ampliación de indicadores a cambios de Eurostat y modifica la cobertura municipal. Mantendría separados los seis indicadores EU de los posteriores aunque sus nombres se parezcan. Daños queda como serie histórica. Hurtos cambia de mayúsculas y puntuación, sin que eso garantice una muestra municipal constante. Para marzo de 2016, la publicación de 2016 registra 31.154 robos en domicilios EU. La comparativa de 2017 contiene 31.329 en domicilios y 44.119 en el grupo amplio. La tabla manual conserva 44.119 en el grupo amplio y no ofrece la subserie 7.1. El modelo paralelo sí la conserva. [Interior, cambios de 2017](https://www.interior.gob.es/opencms/es/detalle/articulo/El-Ministerio-del-Interior-publica-el-segundo-balance-de-criminalidad-del-ano/).

**2018 T4.** Primera edición en el archivo con la partida residual general. Antes, los indicadores publicados no agotan el total. La falta de una categoría no equivale a cero. [Balance de 2018 T4](https://www.interior.gob.es/opencms/pdf/prensa/balances-e-informes/2018/informe-balance-2018-4-trimestre.pdf#page=1).

**2022 T3 → T4.** En el extracto tabular de PostgreSQL, el desglose convencional y ciber aparece en T4. El PDF nacional de T3 ya lo mostraba, con una advertencia de cobertura para Mossos y Ertzaintza. Para enero–septiembre de 2022, el PDF nacional presenta 13.455 delitos sexuales en el bloque convencional y el extracto de esa edición registra 14.674 con la etiqueta antigua. El total general de ambos es 1.734.625. No trasladar automáticamente la clasificación de una tabla de portada al detalle territorial ni al CSV. [Balance T3, p. 2](https://www.interior.gob.es/opencms/export/sites/default/.galleries/galeria-de-prensa/documentos-y-multimedia/balances-e-informes/2022/Balance-Trimestral-de-Criminalidad-Tercer-Trimestre-2022.pdf#page=2) y [metodología T4, pp. 5–6](https://www.interior.gob.es/opencms/export/sites/default/.galleries/galeria-de-prensa/documentos-y-multimedia/balances-e-informes/2022/Balance-de-Criminalidad-Cuarto-Trimestre-2022.pdf#page=5).

**2022 T4 → 2023.** El indicador 5.1 conserva su nombre. Interior indica en 2023 que el comparativo incorpora también abusos con penetración hasta octubre de 2022. Para todo 2022, 5.1 pasa de 2.870 en la edición 2022 T4 a 4.270 en 2023 T4. A la vez, 5.2 pasa de 14.519 a 13.097 y el grupo 5 pasa de 17.389 a 17.367. No se puede atribuir cada diferencia a una sola causa. Mantendría aislada la edición de transición y marcaría como revisadas las comparativas de 2023. Ya en T1 de 2023 el comparativo de marzo de 2022 pasa de 544 a 984, aunque la nota explícita se ha comprobado en T3 y T4. [T1 2023, p. 2](https://www.interior.gob.es/opencms/export/sites/default/.galleries/galeria-de-prensa/documentos-y-multimedia/balances-e-informes/2023/Balance-de-Criminalidad-Primer-Trimestre-2023.pdf#page=2), [T3 2023, p. 2](https://www.interior.gob.es/opencms/export/sites/default/.galleries/galeria-de-prensa/documentos-y-multimedia/balances-e-informes/2023/Balance-de-Criminalidad-Tercer-Trimestre-2023.pdf#page=2) y [T4 2023, p. 2](https://www.interior.gob.es/opencms/export/sites/default/.galleries/galeria-de-prensa/documentos-y-multimedia/balances-e-informes/2023/Balance-de-Criminalidad-Cuarto-Trimestre-2023.pdf#page=2).

**2026 T3.** El total nacional sigue separando el bloque convencional y el ciber. Los 1.500.980 y 379.929 hechos suman 1.880.909. La clasificación de los CSV de 2026 es estable en los tres cierres revisados. [Balance T3 2026, p. 4](https://www.interior.gob.es/opencms/export/sites/default/.galleries/galeria-de-prensa/documentos-y-multimedia/balances-e-informes/2026/Balance-de-Criminalidad-Tercer-Trimestre-2026.pdf#page=4).

## El mismo año bajo dos clasificaciones

Comparación nacional del cierre de 2021 publicado en [2021 T4, p. 2](https://www.interior.gob.es/opencms/pdf/prensa/balances-e-informes/2021/Balance-de-Criminalidad.-Cuarto-Trimestre-2021.pdf#page=2) y recuperado como comparativo en [2022 T4](https://www.interior.gob.es/opencms/export/sites/default/.galleries/galeria-de-prensa/documentos-y-multimedia/balances-e-informes/2022/Balance-de-Criminalidad-Cuarto-Trimestre-2022.pdf#page=2). Los importes se han verificado en los registros de Interior almacenados por edición.

| Concepto | Edición 2021 T4 | Edición 2022 T4 para 2021 |
|---|---:|---:|
| Total general | 1.957.719 | 1.957.719 |
| Convencional | Sin desglose | 1.652.242 |
| Ciber | Sin desglose | 305.477 |
| Grupo 5 | 17.016 | 15.388 |
| 5.1 | 2.143 | 2.143 |
| 5.2 | 14.873 | 13.245 |
| Partida residual | 1.222.476 | 918.627 |

En este ejemplo, 303.849 de diferencia en el residual más 1.628 en el grupo 5 suman exactamente los 305.477 del bloque ciber. La metodología excluye del grupo 5 convencional los hechos clasificados como ciberdelitos y los lleva al apartado 13. El residual 11 también excluye el bloque ciber.

### Qué falla en cada modelo

- **Manual.** En diciembre de 2021 el subtotal convencional se etiquetó con el total general de 1.957.719. También se sustituyó el grupo 5 por la versión nueva, pero se mantuvo septiembre con la antigua. La diferencia resultante es 2.769. Con dos acumulados de la clasificación anterior salen 17.016 − 12.619 = 4.397. En cambio, el residual manual de ese trimestre conserva correctamente la clasificación anterior.
- **Paralelo.** Recupera el subtotal convencional correcto, pero mi regla de equivalencia entre ambos residuales introdujo una resta incompatible. Para 2021 T4 calcula 918.627 − 896.390 = 22.237. En la serie anterior corresponden 1.222.476 − 896.390 = 326.086. El trimestre de la nueva definición debe quedar sin calcular mientras falte un septiembre compatible. El modelo también conserva el cruce incompatible de los grupos 5 y 5.2.

### Alcance del problema en el modelo paralelo

La primera consulta SQL localiza restas entre la edición 2022 T4 y una base anterior al cambio en los cuatro niveles de la aplicación. Cada caso es una combinación de territorio, indicador y trimestre. Los grupos se solapan y estas cantidades no representan delitos ni municipios únicos.

| Serie | T4 2019 | T4 2021 | Negativas | Cero o positivas |
|---|---:|---:|---:|---:|
| Grupo 5 | 316 | 475 | 81 | 710 |
| 5.2 | 316 | 475 | 111 | 680 |
| Residual | 316 | 475 | 213 | 578 |
| **Total** | **948** | **1.425** | **405** | **1.968** |

Para 5.1 hay otras 791 restas entre ediciones de distinto marco, todas no negativas. Se separan por prudencia, sin afirmar que todas cambien numéricamente. Por ejemplo, el total anual de 2021 para 5.1 coincide en ambas ediciones.

## Controles antes de cambiar la aplicación

1. Conservar por separado la etiqueta original, el indicador, su versión metodológica y su cobertura. Asignar la versión por edición y fuente, incluyendo los años comparativos. Una etiqueta desconocida debe quedar pendiente de revisión.
2. Elegir la última publicación **dentro de la misma definición**. Restar solo acumulados del mismo territorio, año, indicador y versión, con cierres consecutivos. Si falta la base, mostrar «Sin trimestre comparable». En el gráfico dejar un hueco. Mantener el acumulado oficial con su procedencia.
3. Separar el total general del subtotal convencional. Mantener 7.1 como hijo de 7 y marcar 7 como agregado con desglose. En el modelo actual figura como detalle. No sumar 5 con 5.1 y 5.2, ni 7 con 7.1. Para grupos municipales usar una muestra común o mostrar las entradas y salidas.
4. La tercera consulta contrasta 33.159 combinaciones de edición, periodo y territorio desde 2017, sin duplicar T1 de 2026. Se cumplen los controles del grupo 5, de 7.1 ≤ 7 y, cuando existen, de los bloques ciber y total. Desde 2018 T4 hay ocho descuadres entre las partidas principales y el agregado correspondiente. Uno nacional de 20 en junio de 2020 y siete municipales de una unidad en valor absoluto. Conservar el total oficial y examinar esos casos por separado.
5. Priorizar la recuperación de los CSV originales de 2022 T3, 2022 T4 y los cuatro trimestres de 2023 junto con las respectivas notas metodológicas. La evidencia disponible permite descartar las fusiones descritas. No certifica que cada indicador restante tenga una definición jurídica y una cobertura invariables durante toda la serie.
