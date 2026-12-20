-- Se instala una vez dentro de la transacción de migrar_capas.py.
CREATE FUNCTION modelo.clave_territorio(text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
    SELECT regexp_replace(upper(normalize($1, NFD)), '[^[:alnum:]]', '', 'g')
$$;

CREATE TABLE modelo.alias_territorio (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    territorio_id text NOT NULL REFERENCES modelo.territorio(id),
    fuente text NOT NULL CHECK (btrim(fuente) <> ''),
    nombre_original text NOT NULL,
    nombre_normalizado text GENERATED ALWAYS AS (modelo.clave_territorio(nombre_original)) STORED,
    vigente_desde date,
    vigente_hasta date,
    metodo text NOT NULL CHECK (metodo IN ('codigo_oficial','diccionario','manual','exacta')),
    verificado boolean NOT NULL DEFAULT false,
    motivo text NOT NULL CHECK (btrim(motivo) <> ''),
    registrado timestamptz NOT NULL DEFAULT now(),
    CHECK (nombre_normalizado <> ''),
    CHECK (vigente_desde IS NULL OR vigente_hasta IS NULL OR vigente_desde < vigente_hasta),
    UNIQUE NULLS NOT DISTINCT (fuente,nombre_original,territorio_id,vigente_desde,vigente_hasta)
);
CREATE INDEX alias_busqueda ON modelo.alias_territorio(fuente,nombre_normalizado);
CREATE VIEW analisis.conflictos_alias AS
SELECT a.fuente,a.nombre_normalizado,a.id AS alias_a,b.id AS alias_b,
       a.territorio_id AS territorio_a,b.territorio_id AS territorio_b,
       daterange(a.vigente_desde,a.vigente_hasta) * daterange(b.vigente_desde,b.vigente_hasta) AS solapamiento
FROM modelo.alias_territorio a JOIN modelo.alias_territorio b
ON a.fuente=b.fuente AND a.nombre_normalizado=b.nombre_normalizado
AND a.id<b.id AND a.territorio_id<>b.territorio_id
AND daterange(a.vigente_desde,a.vigente_hasta) && daterange(b.vigente_desde,b.vigente_hasta)
WHERE a.verificado AND b.verificado;

CREATE FUNCTION modelo.resolver_territorio(origen text, etiqueta text, fecha date)
RETURNS text LANGUAGE plpgsql STABLE STRICT AS $$
DECLARE candidatos text[];
BEGIN
    SELECT array_agg(DISTINCT territorio_id ORDER BY territorio_id) INTO candidatos
    FROM modelo.alias_territorio
    WHERE fuente=origen AND nombre_normalizado=modelo.clave_territorio(etiqueta)
      AND verificado AND daterange(vigente_desde,vigente_hasta) @> fecha;
    IF candidatos IS NULL THEN
        RAISE EXCEPTION 'Geografía desconocida o pendiente de verificar: % / % / %', origen,etiqueta,fecha;
    ELSIF cardinality(candidatos)>1 THEN
        RAISE EXCEPTION 'Geografía ambigua: % / % / % / %', origen,etiqueta,fecha,candidatos;
    END IF;
    RETURN candidatos[1];
END $$;

-- Los eventos describen relaciones históricas. Nunca redistribuyen cifras.
CREATE TABLE modelo.cambio_territorial (
    origen text REFERENCES modelo.territorio(id),
    destino text REFERENCES modelo.territorio(id),
    fecha date NOT NULL,
    tipo text CHECK (tipo IN ('cambio_codigo','fusion','segregacion','limites')),
    fuente text NOT NULL CHECK (btrim(fuente)<>''),
    CHECK (origen<>destino OR tipo='limites'),
    PRIMARY KEY (origen,destino,fecha,tipo)
);

INSERT INTO modelo.territorio
SELECT 'I'||modelo.clave_territorio(n),'isla',modelo.clave_territorio(n),n,p
FROM (VALUES ('Eivissa','P07'),('Formentera','P07'),('Mallorca','P07'),('Menorca','P07'),
 ('Fuerteventura','P35'),('Gran Canaria','P35'),('Lanzarote','P35'),('Gomera (La)','P38'),
 ('Hierro (El)','P38'),('Palma (La)','P38'),('Tenerife','P38')) AS i(n,p)
ON CONFLICT DO NOTHING;

INSERT INTO modelo.alias_territorio(territorio_id,fuente,nombre_original,metodo,verificado,motivo)
SELECT 'M'||cp_pk_tab_pob,'interior',geo_mun_unique,
       CASE WHEN geo_mun_unique ~ '^[0-9]{5} ' THEN 'codigo_oficial' ELSE 'diccionario' END,
       true,'archivo.diccionario_municipios' FROM archivo.diccionario_municipios
UNION ALL
SELECT id,'interior',CASE nivel WHEN 'provincia' THEN 'Provincia de ' WHEN 'isla' THEN 'Isla de ' ELSE '' END||nombre,
       'exacta',true,'Catálogo territorial inicial' FROM modelo.territorio WHERE nivel IN ('ccaa','provincia','isla');

INSERT INTO modelo.alias_territorio(territorio_id,fuente,nombre_original,metodo,verificado,motivo)
SELECT codigo,'interior',etiqueta,'manual',true,'Equivalencia histórica de Interior'
FROM (VALUES
 ('ES','NACIONAL'),('EXT','EXTRANJERA'),('EXT','EN EL EXTRANJERO'),('EXT','FUERA DE ESPAÑA'),
 ('C18','CIUDAD AUTÓNOMA DE CEUTA'),('C19','CIUDAD AUTÓNOMA DE MELILLA'),
 ('M12009','Municipio de Almazora/Almassora'),('M50067','Municipio de Calatayud'),
 ('M38023','Municipio de San Cristóbal de la Laguna'),('M12135','Municipio de Vila-Real'),
 ('M07054','Municipio de Santa Eulalia del Río'),('M46250','Municipio de València'),
 ('M31086','Municipio de Egüés'),('M07040','Municipio de Palma de Mallorca'),
 ('M36039','Municipio de O Porriño'),('M31086','Municipio de Egüés/Eguesibar'),
 ('M12009','Municipio de Almassora'),('M46013','Municipio de Alboraya'),
 ('M46013','Municipio de Alboraia/Alboraya'),('M31901','Municipio de Barañain'),
 ('M31086','Municipio de Valle de Egüés/Eguesibar'),('M28176','Municipo de Villanueva de la Cañada')
) AS m(codigo,etiqueta) ON CONFLICT DO NOTHING;
