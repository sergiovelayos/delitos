-- Prueba autónoma. Los datos de prueba se revierten incluso en modo autocommit.
DO $$
BEGIN
    IF EXISTS (SELECT FROM modelo.alias_territorio WHERE fuente IN ('test_alias','test_otra')) THEN
        RAISE EXCEPTION 'Fuentes de prueba ya ocupadas';
    END IF;
    IF EXISTS (SELECT FROM analisis.conflictos_alias) THEN
        RAISE EXCEPTION 'Existen alias verificados en conflicto';
    END IF;
    IF modelo.resolver_territorio('interior','Municipio de EGUES / Eguesibar','2021-03-01') <> 'M31086' THEN
        RAISE EXCEPTION 'Error de normalización';
    END IF;
    INSERT INTO modelo.alias_territorio
        (fuente,nombre_original,territorio_id,vigente_desde,vigente_hasta,metodo,verificado,motivo)
    VALUES ('test_alias','Tést-A','M08019',NULL,'2025-01-01','manual',true,'prueba'),
           ('test_alias','Test A','M28079','2025-01-01',NULL,'manual',true,'prueba'),
           ('test_alias','TestA','M08019',NULL,NULL,'manual',false,'prueba'),
           ('test_otra','Test A','M08019',NULL,NULL,'manual',true,'prueba');
    IF modelo.resolver_territorio('test_alias','testa','2024-12-31') <> 'M08019'
       OR modelo.resolver_territorio('test_alias','testa','2025-01-01') <> 'M28079'
       OR modelo.resolver_territorio('test_otra','testa','2025-01-01') <> 'M08019'
       OR EXISTS (SELECT FROM analisis.conflictos_alias WHERE fuente='test_alias') THEN
        RAISE EXCEPTION 'Error de vigencia, fuente o verificación';
    END IF;
    BEGIN
        PERFORM modelo.resolver_territorio('test_alias','desconocido','2026-03-01');
        RAISE EXCEPTION 'Se admitió un nombre desconocido';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE 'Geografía desconocida%' THEN RAISE; END IF;
    END;
    UPDATE modelo.alias_territorio SET verificado=true WHERE fuente='test_alias' AND NOT verificado;
    IF NOT EXISTS (SELECT FROM analisis.conflictos_alias WHERE fuente='test_alias') THEN
        RAISE EXCEPTION 'Conflicto no detectado';
    END IF;
    BEGIN
        PERFORM modelo.resolver_territorio('test_alias','testa','2025-01-01');
        RAISE EXCEPTION 'Se admitió una coincidencia ambigua';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE 'Geografía ambigua%' THEN RAISE; END IF;
    END;
    RAISE SQLSTATE 'Z0001' USING MESSAGE='Revertir datos de prueba';
EXCEPTION WHEN SQLSTATE 'Z0001' THEN
    RAISE NOTICE 'Pruebas de alias correctas';
END $$;
