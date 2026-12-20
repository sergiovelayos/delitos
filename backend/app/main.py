"""API de lectura de los balances versionados."""
from contextlib import closing
from datetime import date
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Request

from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse

from app.grupos import instalar
from app.database import get_db_connection
from app.legacy import app as interfaz, frontend_path

app = FastAPI(title="Criminalidad · modelo analítico")
Nivel = Literal["ccaa", "provincia", "municipio", "nacional"]
TOTAL = "Total infracciones penales"


def pagina(nombre):
    html = (frontend_path / nombre).read_text(encoding="utf-8")
    html = html.replace('</head>', '<link rel="stylesheet" href="/static/grupos.css?v=3"></head>')
    scripts = '<script src="/series_local.js"></script><script src="/static/js/grupos.js?v=3"></script>'
    return HTMLResponse(html.replace("</body>", scripts + '</body>'),
                        headers={"Cache-Control": "no-store"})


@app.get("/")
@app.get("/index.html")
def inicio():
    return pagina("index.html")


@app.get("/comparativa.html")
def comparativa():
    return pagina("comparativa.html")


@app.get("/series_local.js")
def interfaz_series():
    return FileResponse(Path(__file__).resolve().parents[1] / "series_local.js",
                        headers={"Cache-Control": "no-store"})


def consultar(sql, parametros=()):
    with closing(get_db_connection()) as conn:
        conn.set_session(readonly=True)
        with conn.cursor() as cur:
            cur.execute(sql, parametros)
            return cur.fetchall()


@app.get("/api/mapa/periodos")
def periodos():
    filas = consultar("SELECT DISTINCT periodo FROM modelo.delito_csv ORDER BY periodo DESC")
    return {"periodos": [f["periodo"] for f in filas]}


@app.get("/api/mapa/tipologias")
def tipologias():
    filas = consultar("""
        SELECT d.tipo, min(r.clase) AS clase,
               array_agg(DISTINCT d.periodo ORDER BY d.periodo) AS periodos
        FROM modelo.delito_csv d JOIN modelo.regla_csv r ON r.id=d.regla
        WHERE d.territorio='ES'
        GROUP BY d.tipo ORDER BY d.tipo
    """)
    return {"tipologias": [f["tipo"] for f in filas], "catalogo": filas, "total": TOTAL}


# Interior incluye las provincias uniprovinciales en el nivel autonómico.
# Conservamos el código autonómico que el mapa ya sabe resolver.
NIVELES = {
    "nacional": "d.nivel='pais'",
    "ccaa": "d.nivel='ccaa'",
    "municipio": "d.nivel='municipio'",
    "provincia": """(d.nivel='provincia' OR d.territorio IN (
        SELECT superior FROM modelo.territorio WHERE nivel='provincia'
        GROUP BY superior HAVING count(*)=1))""",
}
ETIQUETA = """CASE d.nivel
    WHEN 'pais' THEN 'NACIONAL'
    WHEN 'ccaa' THEN 'CCAA '||t.codigo||' '||t.nombre
    WHEN 'provincia' THEN 'Provincia '||t.codigo||' '||t.nombre
    WHEN 'municipio' THEN t.codigo||' '||t.nombre END"""


@app.get("/api/mapa/delitos/agregado/{nivel}")
def mapa(nivel: Nivel, periodo: Optional[date] = None, tipologia: Optional[str] = None):
    if periodo is None:
        periodo = consultar("SELECT max(periodo) AS ultimo FROM modelo.delito_csv")[0]["ultimo"]
    datos = consultar(f"""
        SELECT {ETIQUETA} AS geo, d.acumulado AS total_delitos,
               1 AS num_tipologias, d.habitantes AS poblacion,
               round(d.tasa_acumulada, 2) AS tasa_por_mil
        FROM analisis.delitos_csv d JOIN modelo.territorio t ON t.id=d.territorio
        WHERE {NIVELES[nivel]} AND d.periodo=%s AND d.tipo=%s
          AND d.tasa_acumulada IS NOT NULL
        ORDER BY total_delitos DESC, geo
    """, (periodo, tipologia or TOTAL))
    return dict(nivel=nivel, periodo=periodo, tipologia=tipologia,
                total_registros=len(datos), datos=datos)


def codigo(geo):
    if geo == "NACIONAL":
        return "ES"
    partes = geo.split()
    if len(partes) >= 2 and partes[0] in ("CCAA", "Provincia"):
        return partes[0][0] + partes[1]
    if partes and len(partes[0]) == 5 and partes[0].isdigit():
        return "M" + partes[0]
    raise HTTPException(400, "Geografía sin código reconocido")


@app.get("/api/mapa/delitos/evolucion/{nivel}")
def evolucion(nivel: Nivel, geo1: str, geo2: Optional[str] = None, tipologia: Optional[str] = None):
    ids = [codigo(g) for g in (geo1, geo2) if g]
    # Evitar representar como ceros los trimestres pendientes de revisión.
    filas = consultar(f"""
        SELECT {ETIQUETA} AS geo, d.periodo, d.trimestral AS total_delitos,
               d.habitantes AS poblacion, round(d.tasa_trimestral, 2) AS tasa_por_mil
        FROM analisis.delitos_csv d JOIN modelo.territorio t ON t.id=d.territorio
        WHERE {NIVELES[nivel]} AND d.territorio=ANY(%s) AND d.tipo=%s
          AND d.tasa_trimestral IS NOT NULL
        ORDER BY geo, d.periodo
    """, (ids, tipologia or TOTAL))
    series = {}
    for fila in filas:
        series.setdefault(fila.pop("geo"), []).append(fila)
    return dict(nivel=nivel, tipologia=tipologia,
                datos=[dict(geo=g, evolucion=s) for g, s in series.items()])


# Reutiliza las páginas, los estáticos, /health y las geometrías de la aplicación.
instalar(app, consultar)


@app.get("/grupos.html")
def grupos_html(request: Request):
    # Mantener los enlaces compartidos antes de integrar los filtros.
    return RedirectResponse('/?' + request.url.include_query_params(agrupar='gobierno').query)


app.mount("/", interfaz)
