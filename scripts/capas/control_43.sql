-- Validación de referencia específica de la reconstrucción 2016 T1 – 2026 T3.
DO $$
BEGIN
    IF (SELECT count(*) FROM archivo.publicacion
        WHERE fuente='interior_csv' AND edicion<=20263 AND contenido IS NOT NULL)<>43
       OR EXISTS (
        SELECT y*10+t FROM generate_series(2016,2026) y CROSS JOIN generate_series(1,4) t
        WHERE y*10+t<=20263
        EXCEPT SELECT edicion FROM archivo.publicacion WHERE fuente='interior_csv'
    ) THEN RAISE EXCEPTION 'Inventario de CSV incompleto o repetido'; END IF;
    IF (SELECT count(*) FROM modelo.delito_csv)<>580241
       OR (SELECT count(DISTINCT tipo) FROM modelo.delito_csv)<>32
       OR (SELECT count(DISTINCT regla) FROM modelo.delito_csv)<>43
    THEN RAISE EXCEPTION 'Comprobar el inventario de cifras, versiones y reglas'; END IF;
    IF EXISTS (
        SELECT * FROM (VALUES
          ('2019-12-01'::date,'Resto de infracciones penales · anterior al desglose ciber',1202265,306333),
          ('2019-12-01','Resto de criminalidad convencional',985737,NULL),
          ('2021-12-01','Resto de infracciones penales · anterior al desglose ciber',1222476,326086),
          ('2021-12-01','Resto de criminalidad convencional',918627,NULL),
          ('2021-12-01','Delitos contra la libertad e indemnidad sexual · anterior al desglose ciber',17016,4397),
          ('2021-12-01','Delitos contra la libertad sexual · convencional',15388,NULL),
          ('2022-12-01','Agresión sexual con penetración · transición 2022 T4',2870,NULL),
          ('2022-12-01','Agresión sexual con penetración · serie revisada desde la edición 2023 T1',4270,982),
          ('2026-09-01','Total infracciones penales',1880909,663433)) v
        EXCEPT SELECT periodo,tipo,acumulado,trimestral FROM comprobacion WHERE territorio='ES'
    ) THEN RAISE EXCEPTION 'No se respetan los cortes metodológicos'; END IF;
    IF EXISTS (SELECT FROM comprobacion WHERE periodo IN ('2019-12-01','2021-12-01')
        AND tipo IN ('Resto de criminalidad convencional','Delitos contra la libertad sexual · convencional',
                     'Resto de delitos contra la libertad sexual · transición 2022 T4',
                     'Agresión sexual con penetración · transición 2022 T4')
        AND (trimestral IS NOT NULL OR tasa_trimestral IS NOT NULL OR base_publicacion IS NOT NULL))
    THEN RAISE EXCEPTION 'Se han mezclado versiones de clasificación'; END IF;
END $$;
