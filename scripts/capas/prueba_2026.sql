-- Pruebas sobre las ediciones disponibles en diciembre de 2026.
BEGIN;
\ir verificar.sql
\ir control_43.sql
DO $$
BEGIN
    IF EXISTS (
        SELECT * FROM (VALUES
            ('2025-03-01'::date,589113,589113,49128297),
            ('2025-06-01',1211083,621970,49128297),
            ('2025-09-01',1869225,658142,49128297),
            ('2025-12-01',2474156,604931,49128297),
            ('2026-03-01',595240,595240,49618622),
            ('2026-06-01',1217476,622236,49618622),
            ('2026-09-01',1880909,663433,49618622)) v
        EXCEPT SELECT periodo,acumulado,trimestral,habitantes FROM comprobacion
        WHERE territorio='ES' AND tipo='Total infracciones penales'
    ) THEN RAISE EXCEPTION 'Serie revisada incorrecta'; END IF;
    IF NOT EXISTS (SELECT FROM analisis.serie_csv(20261) WHERE territorio='ES'
        AND tipo='Total infracciones penales' AND periodo='2025-12-01' AND trimestral=603279)
    THEN RAISE EXCEPTION 'No se recupera el cierre anterior'; END IF;
    BEGIN
        UPDATE archivo.publicacion SET nombre='prueba' WHERE false;
        RAISE EXCEPTION 'Se permite modificar el archivo' USING ERRCODE='23514';
    EXCEPTION WHEN raise_exception THEN NULL;
    END;
    INSERT INTO modelo.indicador(codigo,definicion,unidad,frecuencia)
        VALUES ('prueba','Solo provincial','personas','anual');
    INSERT INTO modelo.cobertura VALUES ('prueba','provincia');
    BEGIN
        INSERT INTO modelo.observacion VALUES ('prueba','provincia','M28079',
            '[2026-01-01,2027-01-01)',(SELECT min(id) FROM archivo.publicacion),1);
        RAISE EXCEPTION 'Se admite una provincia como municipio';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
END $$;
ROLLBACK;
