"""Equivalencias explícitas de Interior. Un nombre nuevo detiene la carga."""
import re
from .territorios import resolver_interior


def tipologia(texto):
    nombre = re.sub(r"^(?:[0-9]+(?:\.[0-9]+)?|I{1,3})\.-?\s*", "", texto)
    if nombre.endswith("(EU)"):
        return nombre, "historica"
    equivalencias = {
        "TOTAL INFRACCIONES PENALES": ("Total Criminalidad", "total"),
        "CRIMINALIDAD CONVENCIONAL": ("Subtotal Criminalidad Convencional", "subtotal"),
        "CIBERCRIMINALIDAD (infracciones penales cometidas en/por medio ciber)": ("Subtotal Cibercriminalidad", "subtotal"),
        "Delitos contra la libertad sexual": ("Delitos contra la libertad e indemnidad sexual", "subtotal"),
        "Delitos contra la libertad e indemnidad sexual": ("Delitos contra la libertad e indemnidad sexual", "subtotal"),
        "Resto de delitos contra la libertad e indemnidad sexual": ("Resto de delitos contra la libertad sexual", "subcategoria"),
        "Resto de criminalidad convencional": ("Resto de infracciones penales", "detalle"),
        "DAÑOS": ("Daños", "detalle"), "HURTOS": ("Hurtos", "detalle"),
    }
    clase = "subcategoria" if re.match(r"^\d+\.\d+", texto) else "detalle"
    return equivalencias.get(nombre, (nombre, clase))


def normalizar(cur):
    from psycopg2.extras import execute_values
    cur.execute("""ALTER TABLE entrada ADD COLUMN fecha date;
        UPDATE entrada SET fecha=make_date(right(periodo,4)::int,
            CASE lower(split_part(replace(periodo,'--','-'),'-',2))
              WHEN 'marzo '||right(periodo,4) THEN 3
              WHEN 'junio '||right(periodo,4) THEN 6
              WHEN 'septiembre '||right(periodo,4) THEN 9
              WHEN 'diciembre '||right(periodo,4) THEN 12 END,1);
        ALTER TABLE entrada ALTER COLUMN fecha SET NOT NULL;
        SELECT DISTINCT geografia,fecha::text FROM entrada""")
    mapa = resolver_interior(cur, cur.fetchall())
    cur.execute("CREATE TEMP TABLE geos(nombre text, fecha date, codigo text, PRIMARY KEY(nombre,fecha)) ON COMMIT DROP")
    execute_values(cur, "INSERT INTO geos VALUES %s", [(n,f,t) for (n,f),t in mapa.items()], page_size=1000)
    cur.execute("SELECT DISTINCT tipologia_penal FROM entrada")
    tipos = [(n, *tipologia(n)) for n, in cur.fetchall()]
    cur.execute("CREATE TEMP TABLE tipos(original text PRIMARY KEY, nombre text, clase text) ON COMMIT DROP")
    execute_values(cur, "INSERT INTO tipos VALUES %s", tipos)
    cur.execute("""INSERT INTO modelo.tipologia SELECT DISTINCT nombre,clase FROM tipos
                   ON CONFLICT DO NOTHING""")
    cur.execute("""INSERT INTO modelo.delito
        SELECT e.publicacion,e.fila,g.codigo,
               e.fecha,
               t.nombre,replace(e.total,'.','')::int
        FROM entrada e JOIN geos g ON e.geografia=g.nombre AND e.fecha=g.fecha
        JOIN tipos t ON e.tipologia_penal=t.original""")
    print("Observaciones de criminalidad incorporadas:", cur.rowcount)
