-- Solo objetos nuevos en las capas paralelas. El histórico v1 permanece intacto.
CREATE TABLE modelo.regla_csv (
    id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    desde int NOT NULL,
    hasta int NOT NULL CHECK(hasta>=desde),
    etiqueta text NOT NULL,
    tipo text NOT NULL,
    clase text NOT NULL CHECK (clase IN ('total','subtotal','detalle','subcategoria','historica')),
    motivo text NOT NULL,
    UNIQUE (desde,hasta,etiqueta),
    UNIQUE (id,tipo)
);
CREATE TABLE modelo.delito_csv (
    publicacion bigint REFERENCES archivo.publicacion,
    fila int NOT NULL CHECK (fila>=2),
    territorio text NOT NULL REFERENCES modelo.territorio,
    periodo date NOT NULL CHECK (extract(day FROM periodo)=1 AND extract(month FROM periodo) IN (3,6,9,12)),
    regla int NOT NULL,
    tipo text NOT NULL,
    acumulado int NOT NULL,
    PRIMARY KEY (publicacion,fila),
    UNIQUE (publicacion,territorio,tipo,periodo),
    FOREIGN KEY (regla,tipo) REFERENCES modelo.regla_csv (id,tipo)
);
CREATE INDEX delito_csv_serie ON modelo.delito_csv(tipo,territorio,periodo);
CREATE TRIGGER solo_anexar BEFORE UPDATE OR DELETE OR TRUNCATE ON modelo.delito_csv
FOR EACH STATEMENT EXECUTE FUNCTION archivo.inmutable();
CREATE TRIGGER solo_anexar BEFORE UPDATE OR DELETE OR TRUNCATE ON modelo.regla_csv
FOR EACH STATEMENT EXECUTE FUNCTION archivo.inmutable();

CREATE VIEW analisis.revisiones_csv AS
SELECT d.*, r.etiqueta, r.clase, f.edicion, f.nombre AS fichero,
       lag(d.acumulado) OVER (PARTITION BY d.territorio,d.tipo,d.periodo
                             ORDER BY f.edicion,d.publicacion) AS anterior
FROM modelo.delito_csv d JOIN modelo.regla_csv r ON r.id=d.regla
JOIN archivo.publicacion f ON f.id=d.publicacion;

-- tipo es la serie metodológica aprobada. Su nombre distingue incluso las
-- versiones de 5.1 que tienen idéntico rótulo en el fichero de Interior.
CREATE FUNCTION analisis.serie_csv(hasta_edicion int, hasta_id bigint DEFAULT 9223372036854775807)
RETURNS TABLE (territorio text,tipo text,periodo date,publicacion bigint,fila int,
               acumulado int,base_publicacion bigint,trimestral int,estado text)
LANGUAGE sql STABLE AS $$
WITH vigente AS (
    SELECT DISTINCT ON (d.tipo,d.territorio,d.periodo) d.*
    FROM modelo.delito_csv d JOIN archivo.publicacion f ON f.id=d.publicacion
    WHERE f.edicion <= hasta_edicion AND f.id <= hasta_id
    ORDER BY d.tipo,d.territorio,d.periodo,f.edicion DESC,d.publicacion DESC
), pares AS (
    SELECT *,lag(periodo) OVER w AS previo,lag(acumulado) OVER w AS base,
           lag(publicacion) OVER w AS origen
    FROM vigente WINDOW w AS (PARTITION BY tipo,territorio ORDER BY periodo)
), calculo AS (
    SELECT *, CASE WHEN extract(month FROM periodo)=3 THEN acumulado
                   WHEN previo=periodo-interval '3 months' AND base>=0 THEN acumulado-base END AS diferencia
    FROM pares
)
SELECT territorio,tipo,periodo,publicacion,fila,acumulado,
       CASE WHEN extract(month FROM periodo)<>3 AND previo=periodo-interval '3 months' THEN origen END,
       CASE WHEN diferencia>=0 AND acumulado>=0 THEN diferencia END,
       CASE WHEN acumulado<0 OR diferencia<0 THEN 'revisar'
            WHEN diferencia IS NULL THEN 'sin_base_comparable' ELSE 'comparable' END
FROM calculo
$$;
CREATE VIEW analisis.delitos_csv AS
SELECT s.*, t.nivel, t.nombre, p.habitantes, p.publicacion AS censo,
       CASE WHEN habitantes>0 THEN round(1000.0*trimestral/habitantes,6) END AS tasa_trimestral,
       CASE WHEN acumulado>=0 AND habitantes>0 THEN round(1000.0*acumulado/habitantes,6) END AS tasa_acumulada
FROM analisis.serie_csv(2147483647) s JOIN modelo.territorio t ON t.id=s.territorio
LEFT JOIN analisis.poblacion p ON p.territorio=s.territorio
    AND p.anio=extract(year FROM periodo)::int AND p.sexo='Total';
CREATE VIEW analisis.revisar_csv AS
SELECT * FROM analisis.delitos_csv WHERE estado<>'comparable'
    OR (nivel NOT IN ('isla','exterior') AND coalesce(habitantes,0)=0);
