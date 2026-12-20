-- Solo lectura. Ejecutar por bloques en PostgreSQL. La edición es AAAAT.
-- 1. Localizar el cambio de definición entre el acumulado y su base.
-- Las primeras tres categorías cambian de perímetro. La 5.1 se audita aparte.
SELECT d.periodo, d.tipo, f.edicion AS cierre, b.edicion AS base,
       count(*) AS restas, count(*) FILTER (WHERE d.trimestral<0) AS negativas,
       count(*) FILTER (WHERE d.trimestral>=0) AS no_negativas
FROM analisis.delitos d
JOIN archivo.publicacion f ON f.id=d.publicacion
JOIN archivo.publicacion b ON b.id=d.base_publicacion
WHERE f.edicion>=20224 AND b.edicion<20224
  AND d.nivel IN ('pais','ccaa','provincia','municipio')
  AND d.tipo IN ('Delitos contra la libertad e indemnidad sexual',
                 'Resto de delitos contra la libertad sexual',
                 'Resto de infracciones penales','Agresión sexual con penetración')
GROUP BY 1,2,3,4 ORDER BY 1,2,3,4;

-- 2. Etiquetas originales sin las equivalencias del modelo.
SELECT fichero, periodo, tipologia_penal, total
FROM archivo.delitos
WHERE geografia='NACIONAL' AND periodo NOT LIKE 'Variación%'
  AND right(periodo,4) IN ('2016','2019','2021','2022')
  AND tipologia_penal ~ '^(5|I|TOTAL|Resto|11|7|1\.-DELITOS)'
ORDER BY periodo,fichero,tipologia_penal;

-- 3. Identidades dentro de la misma publicación. No sumar hijos con padres.
-- Se omite la copia de T1 2026 de la BD, también presente como CSV.
WITH bloques AS (
 SELECT f.edicion,d.territorio,d.periodo,d.publicacion,
   count(*) AS n,
   sum(acumulado) FILTER (WHERE tipo='Total Criminalidad') AS total,
   sum(acumulado) FILTER (WHERE tipo='Subtotal Criminalidad Convencional') AS convencional,
   sum(acumulado) FILTER (WHERE tipo='Subtotal Cibercriminalidad') AS ciber,
   sum(acumulado) FILTER (WHERE tipo IN ('Estafas informáticas','Otros ciberdelitos')) AS desglose_ciber,
   sum(acumulado) FILTER (WHERE tipo='Delitos contra la libertad e indemnidad sexual') AS sexual,
   sum(acumulado) FILTER (WHERE tipo IN ('Agresión sexual con penetración','Resto de delitos contra la libertad sexual')) AS desglose_sexual,
   sum(acumulado) FILTER (WHERE tipo='Robos con fuerza en domicilios') AS domicilios,
   sum(acumulado) FILTER (WHERE tipo LIKE 'Robos con fuerza en domicilios,%') AS robos,
   sum(acumulado) FILTER (WHERE tipo NOT IN ('Total Criminalidad','Subtotal Criminalidad Convencional',
        'Subtotal Cibercriminalidad','Estafas informáticas','Otros ciberdelitos',
        'Agresión sexual con penetración','Resto de delitos contra la libertad sexual',
        'Robos con fuerza en domicilios')) AS principales
 FROM modelo.delito d JOIN archivo.publicacion f ON f.id=d.publicacion
 WHERE f.edicion>=20171 AND NOT (f.edicion=20261 AND f.fuente='interior_bd')
 GROUP BY 1,2,3,4
)
SELECT edicion,periodo,territorio,publicacion,n,
       CASE WHEN edicion>=20184 THEN coalesce(convencional,total)-principales END AS diferencia
FROM bloques
WHERE n<>CASE WHEN edicion<20184 THEN 14 WHEN edicion<20224 THEN 15 ELSE 19 END
   OR sexual IS DISTINCT FROM desglose_sexual OR domicilios>robos
   OR (edicion>=20224 AND (total IS DISTINCT FROM convencional+ciber OR ciber IS DISTINCT FROM desglose_ciber))
   OR (edicion>=20184 AND coalesce(convencional,total) IS DISTINCT FROM principales)
ORDER BY 1,2,3;

-- 4. Comparar resultado manual y modelo paralelo sin cambiar los datos.
SELECT l.periodo,l.tipo,l.valor_acumulado AS legado_acum,l.valor AS legado_trim,
       d.acumulado,d.trimestral,d.publicacion,d.base_publicacion
FROM analisis.legado l LEFT JOIN analisis.delitos d USING (territorio,periodo,tipo)
WHERE l.territorio='ES' AND l.periodo IN ('2019-12-01','2021-12-01')
  AND l.tipo IN ('Subtotal Criminalidad Convencional','Resto de infracciones penales',
                 'Delitos contra la libertad e indemnidad sexual','Resto de delitos contra la libertad sexual')
ORDER BY 1,2;
