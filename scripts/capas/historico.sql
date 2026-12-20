INSERT INTO archivo.publicacion(fuente,edicion,nombre)
SELECT DISTINCT 'interior_bd',fichero,'delitos.fichero='||fichero FROM archivo.delitos ORDER BY fichero;
INSERT INTO archivo.publicacion(fuente,edicion,nombre)
VALUES ('padron_legado',0,'pob_municipios, pob_provincias, pob_ccaa'),
       ('poblacion',0,'poblacion');
INSERT INTO modelo.poblacion
SELECT f.id,h.territorio,h.anio,'Total',h.pob FROM archivo.publicacion f CROSS JOIN (
    SELECT 'M'||cod_mun AS territorio,anio,pob FROM archivo.pob_municipios
    UNION ALL SELECT 'P'||cpro,anio,pob FROM archivo.pob_provincias
    UNION ALL SELECT 'C'||codccaa,anio,pob FROM archivo.pob_ccaa
    UNION ALL SELECT 'ES',anio,sum(pob) FROM archivo.pob_ccaa GROUP BY anio
) h WHERE f.fuente='padron_legado';
INSERT INTO modelo.poblacion
SELECT f.id,'M'||municipio_id,anio,sexo,valor FROM archivo.poblacion
CROSS JOIN archivo.publicacion f WHERE f.fuente='poblacion';

CREATE TEMP TABLE entrada ON COMMIT DROP AS
SELECT f.id AS publicacion,d.id::bigint AS fila,geografia,tipologia_penal,periodo,total
FROM archivo.delitos d JOIN archivo.publicacion f ON f.edicion=d.fichero AND f.fuente='interior_bd'
WHERE periodo NOT LIKE 'Variación%';
