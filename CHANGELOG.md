# Changelog — Criminalidad España

Registro de cambios aplicados al proyecto.

---

## Publicación del modelo analítico hasta 2026 T3

- **Municipios.** Se centralizaron las equivalencias de Interior y los nombres codificados del INE en PostgreSQL. Se añadieron vigencias, control de ambigüedades y registro de cambios territoriales. El cotejo de las 580.241 observaciones de los 43 balances mantuvo todas las asignaciones.
- **Datos.** Se incorporaron 43 balances originales hasta 2026 T3 en [tres capas paralelas](docs/capas.md), con revisiones trazables y 32 series diferenciadas por definición. Se añadió la descarga del INE por MCP y la carga en PostgreSQL.
- **Evolución.** La aplicación cruza hasta cinco ubicaciones y cinco tipologías. Distingue las series por color, símbolo y trazo y conserva los huecos sin trimestre comparable. Se recuperó el campo geográfico para compatibilidad con versiones anteriores del gráfico.
- **Mapa.** Se sustituyeron las teselas de CARTO por límites locales del IGN y se reforzó el contraste. La vista municipal añade nombres y una capa local de carreteras y ríos de Natural Earth. El botón de filtros se habilita al finalizar la inicialización.
- **Mantenimiento.** Se excluyeron de Git los archivos auxiliares de macOS con prefijo `._`. Al cambiar los scripts compartidos, actualiza sus versiones en ambos HTML según corresponda y comprueba la [comparativa de Barcelona](docs/comparaciones.md#prueba-con-la-provincia-de-barcelona).

## [2026-03-18] Fix: Botón "Aplicar filtros" no visible en Android

**Problema:** El botón "Aplicar filtros" del panel de filtros del Mapa no era visible en navegadores Android, aunque sí funcionaba en navegador de escritorio y en iPhone.

**Causa:** En Android Chrome, `height: 100vh` incluye el espacio de la barra de dirección y la barra de navegación del sistema (gestos), haciendo que el sidebar se extienda más allá del área visible. El `.sidebar-footer` (que contiene el botón) quedaba cortado por debajo de la pantalla.

**Solución aplicada (`frontend/index.html`):**
- Se añadió `height: 100dvh` como complemento de `height: 100vh` en `.sidebar`. La unidad `dvh` (dynamic viewport height) se actualiza dinámicamente excluyendo el chrome del navegador.
- Se añadió `padding-bottom: env(safe-area-inset-bottom)` al `.sidebar-footer` para respetar la zona de gestos de navegación de Android (y el notch inferior de iPhone).

**Archivos modificados:** `frontend/index.html`

---

## [2026-03-18] Fix: Botón "Aplicar filtros" no visible en Android — página Evolución

**Problema:** Mismo problema que en Mapa: el botón del panel de filtros de la página Evolución no era visible en Android al desplegar el menú.

**Solución aplicada (`frontend/comparativa.html`):**
- Se añadió `height: 100dvh` en `.sidebar`.
- Se añadió `padding-bottom: max(16px, calc(16px + env(safe-area-inset-bottom)))` en `.sidebar-footer`.

**Archivos modificados:** `frontend/comparativa.html`
