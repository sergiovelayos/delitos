-- Instalación única. La transacción la controla migrar_capas.py.
CREATE SCHEMA modelo;
CREATE SCHEMA analisis;

CREATE TABLE archivo.publicacion (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fuente text NOT NULL,
    edicion int NOT NULL,
    nombre text NOT NULL,
    publicada date,
    descargada timestamptz,
    registrada timestamptz NOT NULL DEFAULT transaction_timestamp(),
    contenido bytea,
    huella text GENERATED ALWAYS AS (encode(sha256(contenido), 'hex')) STORED,
    UNIQUE NULLS NOT DISTINCT (fuente, edicion, huella)
);
CREATE FUNCTION archivo.inmutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Archivo de solo anexado. Registre una nueva versión.';
END $$;

CREATE TABLE modelo.territorio (
    id text PRIMARY KEY,
    nivel text NOT NULL CHECK (nivel IN ('pais','ccaa','provincia','municipio','isla','exterior')),
    codigo text NOT NULL,
    nombre text NOT NULL,
    superior text REFERENCES modelo.territorio,
    UNIQUE(nivel,codigo),
    UNIQUE(id,nivel)
);
INSERT INTO modelo.territorio VALUES ('ES','pais','ES','España',NULL),('EXT','exterior','EXT','Extranjero',NULL);
INSERT INTO modelo.territorio SELECT 'C'||id,'ccaa',id,nombre,'ES' FROM archivo.comunidades;
INSERT INTO modelo.territorio SELECT 'P'||id,'provincia',id,nombre,'C'||comunidad_id FROM archivo.provincias;
INSERT INTO modelo.territorio SELECT 'M'||id,'municipio',id,nombre,'P'||provincia_id FROM archivo.municipios;
-- Códigos históricos anteriores a la fusión de Cerdedo y Cotobade.
INSERT INTO modelo.territorio
SELECT DISTINCT 'M'||cod_mun,'municipio',cod_mun,nombre,'P'||left(cod_mun,2)
FROM archivo.pob_municipios WHERE cod_mun NOT IN (SELECT id FROM archivo.municipios);

CREATE TABLE modelo.tipologia (
    nombre text PRIMARY KEY,
    clase text NOT NULL CHECK (clase IN ('total','subtotal','detalle','subcategoria','historica'))
);
CREATE TABLE modelo.delito (
    publicacion bigint REFERENCES archivo.publicacion,
    fila bigint NOT NULL,
    territorio text REFERENCES modelo.territorio NOT NULL,
    periodo date NOT NULL CHECK (extract(day FROM periodo)=1 AND extract(month FROM periodo) IN (3,6,9,12)),
    tipo text REFERENCES modelo.tipologia NOT NULL,
    acumulado integer NOT NULL,
    PRIMARY KEY (publicacion,territorio,tipo,periodo),
    UNIQUE (publicacion,fila)
);
CREATE INDEX delito_serie ON modelo.delito (territorio,tipo,periodo,publicacion DESC);
CREATE TABLE modelo.poblacion (
    publicacion bigint REFERENCES archivo.publicacion,
    territorio text REFERENCES modelo.territorio,
    anio int,
    sexo text,
    habitantes int NOT NULL CHECK (habitantes >= 0),
    PRIMARY KEY (publicacion,territorio,anio,sexo)
);
CREATE INDEX poblacion_serie ON modelo.poblacion (territorio,anio,sexo,publicacion DESC);

-- Las administraciones y los datos demográficos tienen calendarios propios.
CREATE TABLE modelo.gobierno (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    territorio text NOT NULL REFERENCES modelo.territorio,
    institucion text NOT NULL,
    vigencia daterange NOT NULL CHECK (NOT isempty(vigencia)),
    partido_titular text NOT NULL,
    publicacion bigint NOT NULL REFERENCES archivo.publicacion,
    UNIQUE(territorio,institucion,vigencia,publicacion)
);
CREATE TABLE modelo.socio_gobierno (
    gobierno bigint REFERENCES modelo.gobierno,
    partido text,
    PRIMARY KEY (gobierno,partido)
);
CREATE TABLE modelo.indicador (
    codigo text PRIMARY KEY,
    definicion text NOT NULL,
    unidad text NOT NULL,
    frecuencia text NOT NULL,
    denominador text,
    agregacion text NOT NULL DEFAULT 'no_agregable'
);
CREATE TABLE modelo.cobertura (
    indicador text REFERENCES modelo.indicador,
    nivel text,
    PRIMARY KEY(indicador,nivel)
);
CREATE TABLE modelo.observacion (
    indicador text,
    nivel text NOT NULL,
    territorio text,
    periodo daterange CHECK (NOT isempty(periodo)),
    publicacion bigint REFERENCES archivo.publicacion,
    valor numeric NOT NULL,
    PRIMARY KEY (indicador,territorio,periodo,publicacion),
    FOREIGN KEY (indicador,nivel) REFERENCES modelo.cobertura,
    FOREIGN KEY (territorio,nivel) REFERENCES modelo.territorio(id,nivel)
);

CREATE VIEW analisis.poblacion AS
SELECT DISTINCT ON (territorio,anio,sexo) territorio,anio,sexo,habitantes,publicacion
FROM modelo.poblacion p JOIN archivo.publicacion f ON f.id=p.publicacion
ORDER BY territorio,anio,sexo,
    CASE WHEN f.fuente LIKE 'ine_%' THEN 2 WHEN f.fuente='poblacion' THEN 1 ELSE 0 END DESC,
    publicacion DESC;

-- El orden de edición prevalece sobre el de carga. El id desempata reediciones.
CREATE OR REPLACE FUNCTION analisis.serie(hasta_edicion int, hasta_id bigint DEFAULT 9223372036854775807)
RETURNS TABLE (territorio text,tipo text,periodo date,publicacion bigint,acumulado int,
               base_publicacion bigint,trimestral int)
LANGUAGE sql STABLE AS $$
WITH vigente AS (
    SELECT DISTINCT ON (d.territorio,d.tipo,d.periodo) d.*
    FROM modelo.delito d JOIN archivo.publicacion f ON f.id=d.publicacion
    WHERE f.edicion <= hasta_edicion AND f.id <= hasta_id
    ORDER BY d.territorio,d.tipo,d.periodo,f.edicion DESC,d.publicacion DESC
), pares AS (
    SELECT *,lag(periodo) OVER w AS previo,lag(acumulado) OVER w AS base,
           lag(publicacion) OVER w AS origen
    FROM vigente WINDOW w AS (PARTITION BY territorio,tipo ORDER BY periodo)
)
SELECT territorio,tipo,periodo,publicacion,acumulado,
       CASE WHEN extract(month FROM periodo)<>3 AND previo=periodo-interval '3 months' THEN origen END,
       CASE WHEN extract(month FROM periodo)=3 THEN acumulado
            WHEN previo=periodo-interval '3 months' AND base>=0 THEN acumulado-base END
FROM pares
$$;
CREATE VIEW analisis.delitos AS
SELECT s.*, t.nivel, t.nombre, p.habitantes, p.publicacion AS censo,
       CASE WHEN trimestral>=0 AND acumulado>=0 AND habitantes>0
            THEN round(1000.0*trimestral/habitantes,6) END AS tasa_trimestral,
       CASE WHEN acumulado>=0 AND habitantes>0
            THEN round(1000.0*acumulado/habitantes,6) END AS tasa_acumulada
FROM analisis.serie(2147483647) s JOIN modelo.territorio t ON t.id=s.territorio
LEFT JOIN analisis.poblacion p ON p.territorio=s.territorio
    AND p.anio=extract(year FROM periodo)::int AND p.sexo='Total';
CREATE VIEW analisis.revisar AS
SELECT * FROM analisis.delitos WHERE trimestral IS NULL OR trimestral<0 OR acumulado<0
    OR (nivel NOT IN ('isla','exterior') AND coalesce(habitantes,0)=0);

CREATE VIEW analisis.legado AS
SELECT a.*, CASE WHEN geo='NACIONAL' THEN 'ES'
                 WHEN geo LIKE 'CCAA %' THEN 'C'||split_part(geo,' ',2)
                 WHEN geo LIKE 'Provincia %' THEN 'P'||split_part(geo,' ',2)
                 ELSE 'M'||left(geo,5) END AS territorio
FROM archivo.delitos_aux a;

CREATE TRIGGER cifras_versionadas BEFORE UPDATE OR DELETE OR TRUNCATE ON modelo.delito
FOR EACH STATEMENT EXECUTE FUNCTION archivo.inmutable();
CREATE TRIGGER censos_versionados BEFORE UPDATE OR DELETE OR TRUNCATE ON modelo.poblacion
FOR EACH STATEMENT EXECUTE FUNCTION archivo.inmutable();

CREATE VIEW analisis.revisiones AS
SELECT d.territorio,d.tipo,d.periodo,d.acumulado,d.publicacion,d.fila,
       f.edicion,f.fuente,f.nombre,f.publicada,f.descargada,f.registrada,
       lag(d.acumulado) OVER (PARTITION BY d.territorio,d.tipo,d.periodo
                             ORDER BY f.edicion,d.publicacion) AS anterior
FROM modelo.delito d JOIN archivo.publicacion f ON f.id=d.publicacion;
