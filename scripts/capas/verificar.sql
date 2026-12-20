-- Ejecutar dentro de una transacción. Solo crea objetos temporales.
CREATE TEMP TABLE comprobacion ON COMMIT DROP AS SELECT * FROM analisis.delitos_csv;
DO $$
DECLARE n bigint;
BEGIN
    SELECT count(*) INTO n FROM archivo.delitos WHERE periodo NOT LIKE 'Variación%';
    IF n <> (SELECT count(*) FROM modelo.delito d JOIN archivo.publicacion f
             ON f.id=d.publicacion WHERE fuente='interior_bd') THEN
        RAISE EXCEPTION 'No se han conservado todas las cifras históricas';
    END IF;
    IF EXISTS (SELECT FROM analisis.legado l LEFT JOIN modelo.territorio t
               ON t.id=l.territorio WHERE t.id IS NULL) THEN
        RAISE EXCEPTION 'Territorio del histórico sin equivalencia';
    END IF;
    IF EXISTS (SELECT FROM comprobacion GROUP BY territorio,periodo,tipo HAVING count(*)>1) THEN
        RAISE EXCEPTION 'Duplicado en la serie';
    END IF;
    IF EXISTS (SELECT FROM comprobacion WHERE nivel IN ('pais','ccaa','provincia','municipio')
               AND coalesce(habitantes,0)<=0 AND periodo BETWEEN '2015-03-01' AND '2026-09-01') THEN
        RAISE EXCEPTION 'Falta una población histórica';
    END IF;
    IF EXISTS (SELECT FROM comprobacion WHERE periodo='2026-03-01' AND territorio='ES'
               AND tipo='Total infracciones penales' AND habitantes=49128297) THEN
        RAISE EXCEPTION 'Se arrastró el censo de 2025';
    END IF;
END $$;

DO $$
BEGIN
    IF EXISTS (
        SELECT FROM comprobacion a
        JOIN modelo.delito_csv b ON b.publicacion=a.base_publicacion AND b.territorio=a.territorio
             AND b.tipo=a.tipo AND b.periodo=a.periodo-interval '3 months'
        WHERE a.trimestral IS NOT NULL AND a.trimestral<>a.acumulado-b.acumulado
    ) THEN RAISE EXCEPTION 'Diferencia trimestral incorrecta'; END IF;
    IF EXISTS (
        SELECT FROM comprobacion a
        WHERE a.trimestral IS NOT NULL AND extract(month FROM a.periodo)<>3
        AND NOT EXISTS (
            SELECT FROM modelo.delito_csv b
            WHERE b.publicacion=a.base_publicacion AND b.territorio=a.territorio
              AND b.tipo=a.tipo AND b.periodo=a.periodo-interval '3 months')
    ) THEN RAISE EXCEPTION 'Trimestre sin base de la misma serie'; END IF;
    IF EXISTS (
        SELECT FROM modelo.delito_csv d JOIN modelo.regla_csv r ON r.id=d.regla
        JOIN archivo.publicacion f ON f.id=d.publicacion
        WHERE f.fuente<>'interior_csv' OR f.edicion NOT BETWEEN r.desde AND r.hasta
    ) THEN RAISE EXCEPTION 'Regla fuera de vigencia'; END IF;
END $$;
