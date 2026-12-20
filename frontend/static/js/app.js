// Configuración
const API_URL = window.location.origin;
const GEOJSON_PATH = '/data/mapas';

// Configuración fija
const NIVEL = 'ccaa';
let PERIODO = null; // Se carga dinámicamente desde la API (el más reciente)
const TIPOLOGIA = null; // Total criminalidad

// Variables globales
let map;
let capaActual;
let datosDelitos = {};
let umbralesToasa = null;

map = L.map('map', {zoomControl: false, minZoom: 3, maxZoom: 15, zoomSnap: 0.25});
map.fitBounds([[27.6, -18.2], [43.85, 4.4]], {padding: [12, 12]});
map.attributionControl.addAttribution('Obra derivada de BDLJE CC-BY 4.0 <a href="https://www.ign.es/">IGN</a>');

// Cargar periodos desde la API
async function cargarPeriodos() {
    try {
        console.log('Intentando cargar periodos...');
        const response = await fetch(`${API_URL}/api/mapa/periodos`);
        const data = await response.json();

        const select = document.getElementById('periodo');
        if (!select) {
            console.error('No se encontró el select de periodo');
            return;
        }

        select.innerHTML = '';

        data.periodos.forEach((periodo, index) => {
            const option = document.createElement('option');
            option.value = periodo;
            const fecha = new Date(periodo);
            option.textContent = fecha.toLocaleDateString('es-ES', {
                year: 'numeric',
                month: 'long'
            });
            // Seleccionar el primer periodo (más reciente)
            if (index === 0) {
                option.selected = true;
                PERIODO = periodo;
            }
            select.appendChild(option);
        });

        console.log('Periodos cargados:', data.periodos.length, '- Periodo actual:', PERIODO);

    } catch (error) {
        console.error('Error cargando periodos:', error);
        console.error('Stack:', error.stack);
    }
}

// Cargar tipologías desde la API
async function cargarTipologias() {
    try {
        console.log('Intentando cargar tipologías...');
        const response = await fetch(`${API_URL}/api/mapa/tipologias`);
        const data = await response.json();
        
        const select = document.getElementById('tipologia');
        if (!select) {
            console.error('No se encontró el select de tipologia');
            return;
        }
        
        select.innerHTML = '<option value="">Todos los delitos</option>';
        
        data.tipologias.forEach(tipologia => {
            const option = document.createElement('option');
            option.value = tipologia;
            option.textContent = tipologia;
            select.appendChild(option);
        });
        
        console.log('Tipologías cargadas:', data.tipologias.length);
        
    } catch (error) {
        console.error('Error cargando tipologías:', error);
        console.error('Stack:', error.stack);
    }
}

// Cargar datos de delitos
async function cargarDatos(nivel = 'ccaa', periodo = null, tipologia = null) {
    // Usar PERIODO global si no se especifica
    const periodoActual = periodo || PERIODO;
    try {
        let url = `${API_URL}/api/mapa/delitos/agregado/${nivel}?periodo=${periodoActual}`;
        if (tipologia) {
            url += `&tipologia=${encodeURIComponent(tipologia)}`;
        }
        
        console.log('Cargando datos desde:', url);
        const response = await fetch(url);
        if (!response.ok) throw new Error('No se pudieron cargar las tasas');
        const data = await response.json();

        // Crear mapa de datos
        const datosMap = {};
        data.datos.forEach(item => {
            const clave = item.geo.split(' ').slice(0, nivel === 'municipio' ? 1 : 2).join(' ');
            datosMap[clave] = item;
        });
        
        console.log('Datos cargados:', Object.keys(datosMap).length, 'registros');
        return datosMap;
    } catch (error) {
        throw error;
    }
}

// Calcular umbrales dinámicos
function calcularUmbrales(datos) {
    const tasas = Object.values(datos)
        .map(d => d.tasa_por_mil)
        .filter(t => t > 0)
        .sort((a, b) => a - b);
    
    const n = tasas.length;
    if (n === 0) return null;
    
    return {
        min: tasas[0],
        q1: tasas[Math.floor(n * 0.2)],
        q2: tasas[Math.floor(n * 0.4)],
        q3: tasas[Math.floor(n * 0.6)],
        q4: tasas[Math.floor(n * 0.8)],
        max: tasas[n - 1]
    };
}

// Obtener color según tasa
function getColor(tasa) {
    if (!umbralesToasa || tasa === 0) return '#d3d3d3';
    
    return tasa >= umbralesToasa.q4 ? '#650037' :
           tasa >= umbralesToasa.q3 ? '#c92344' :
           tasa >= umbralesToasa.q2 ? '#f5692c' :
           tasa >= umbralesToasa.q1 ? '#fdb044' :
                                      '#ffed8a';
}

// NATCODE contiene país, comunidad, provincia y código municipal INE.
function buscarDatosGeografia(props) {
    const id = props.NATCODE;
    if (!id) return datosDelitos.NACIONAL;
    const ccaa = datosDelitos['CCAA ' + id.slice(2, 4)];
    if (props.NATLEVNAME === 'Municipio') return datosDelitos[id.slice(-5)];
    return datosDelitos['Provincia ' + id.slice(4, 6)] || ccaa;
}

function style(feature) {
    const datos = buscarDatosGeografia(feature.properties);
    const tasa = datos ? datos.tasa_por_mil : 0;
    
    return {
        fillColor: datos && datos.geo === 'NACIONAL' ? '#12617a' : getColor(tasa),
        weight: 1,
        opacity: 1,
        color: '#39495b',
        fillOpacity: 1
    };
}

// Eventos de interacción
function highlightFeature(e) {
    const layer = e.target;
    layer.setStyle({
        weight: 3,
        color: '#666',
        fillOpacity: 0.9
    });
    layer.bringToFront();
    updateInfoPanel(layer.feature.properties);
}

function resetHighlight(e) {
    e.target.setStyle(style(e.target.feature));
    updateInfoPanel();
}

function updateInfoPanel(props) {
    const infoContent = document.getElementById('info-content');
    const infoPanel = document.querySelector('.info-panel');

    if (props) {
        const nombreGeoJSON = props.NAMEUNIT;

        // Usar la función centralizada de búsqueda
        const datos = buscarDatosGeografia(props);

        // Mostrar panel
        if (infoPanel) {
            infoPanel.style.display = 'block';
        }

        if (datos) {
            // Periodo como rango acumulado: "ene-sep 2025"
            const periodoSelect = document.getElementById('periodo');
            const periodoTexto = periodoSelect ? formatearPeriodo(periodoSelect.value) : '';

            // Tipo de delito seleccionado
            const tipologiaEl = document.getElementById('tipologia');
            const tipologiaTexto = tipologiaEl && tipologiaEl.value ? tipologiaEl.value : 'Todos los delitos';

            // Calcular nivel de criminalidad
            let nivelCriminalidad = '';
            let colorNivel = '';
            if (datos.geo !== 'NACIONAL' && umbralesToasa && datos.tasa_por_mil) {
                if (datos.tasa_por_mil >= umbralesToasa.q4) {
                    nivelCriminalidad = 'Muy alto';
                    colorNivel = '#650037';
                } else if (datos.tasa_por_mil >= umbralesToasa.q3) {
                    nivelCriminalidad = 'Alto';
                    colorNivel = '#c92344';
                } else if (datos.tasa_por_mil >= umbralesToasa.q2) {
                    nivelCriminalidad = 'Medio-alto';
                    colorNivel = '#f5692c';
                } else if (datos.tasa_por_mil >= umbralesToasa.q1) {
                    nivelCriminalidad = 'Medio';
                    colorNivel = '#fdb044';
                } else {
                    nivelCriminalidad = 'Bajo';
                    colorNivel = '#ffed8a';
                }
            }

            infoContent.innerHTML = `
                <h3>${nombreGeoJSON}</h3>
                <p style="font-size:11px;color:#94a3b8;margin-bottom:2px;text-transform:uppercase;letter-spacing:0.04em;">${tipologiaTexto}</p>
                <p style="font-size:12px;color:#64748b;margin-bottom:10px;font-weight:500;">${periodoTexto}</p>
                <p><strong>Total delitos:</strong> ${datos.total_delitos ? datos.total_delitos.toLocaleString('es-ES') : 'N/A'}</p>
                <p><strong>Población:</strong> ${datos.poblacion ? datos.poblacion.toLocaleString('es-ES') : 'N/A'}</p>
                <p><strong>Tasa por 1000 hab:</strong> ${datos.tasa_por_mil ? datos.tasa_por_mil.toFixed(2) : 'N/A'}</p>
                ${nivelCriminalidad ? `<p style="margin-top:8px;"><strong>Nivel:</strong> <span style="color:#243448;border-left:10px solid ${colorNivel};padding-left:5px;font-weight:bold;">${nivelCriminalidad}</span></p>` : ''}
            `;
        } else {
            // Mensaje adaptado al nivel geográfico
            const nivelActual = document.getElementById('nivel-geo') ? document.getElementById('nivel-geo').value : '';
            const msgSinDatos = nivelActual === 'municipio'
                ? 'No hay datos disponibles en poblaciones menores de 20.000 habitantes'
                : 'Sin datos disponibles';
            infoContent.innerHTML = `
                <h3>${nombreGeoJSON}</h3>
                <p style="color:#94a3b8;font-size:12px;line-height:1.5;">${msgSinDatos}</p>
            `;
        }
    } else {
        // Ocultar panel cuando no hay props
        if (infoPanel && window.innerWidth <= 768) {
            infoPanel.style.display = 'none';
        } else if (infoPanel) {
            infoContent.innerHTML = '<p>Pasa el cursor sobre una región</p>';
        }
    }
}

// El ámbito limita tanto las geometrías como las tasas y el ranking.
let vista = {nivel:'ccaa'};
let ultimoToque;
const selectorNivel = document.getElementById('nivel-geo');
const arriba = document.getElementById('nivel-superior');
const abajo = document.getElementById('nivel-inferior');
const ruta = document.getElementById('ruta-mapa');

function destino(props) {
    const id = props.NATCODE;
    if (vista.nivel === 'nacional') return {nivel:'ccaa'};
    if (!id || id.slice(2,4)==='20') return null;
    if (vista.nivel === 'ccaa') {
        return {nivel:'provincia', ccaa:id.slice(2,4), comunidad:props.NAMEUNIT};
    }
    if (vista.nivel === 'provincia' && !['51','52'].includes(id.slice(4,6))) {
        return {nivel:'municipio', provincia:id.slice(4,6), nombre:props.NAMEUNIT,
            ccaa:vista.ccaa, comunidad:vista.comunidad};
    }
    return null;
}

function limpiarSeleccion() {
    ultimoToque = null;
    abajo.hidden = true;
    abajo.onclick = null;
    document.body.classList.remove('territorio-seleccionado');
    updateInfoPanel();
}

function actualizarNavegacion() {
    limpiarSeleccion();
    const etiquetas = {nacional:'España',ccaa:'Comunidades autónomas',provincia:'Provincias',municipio:'Municipios'};
    const ambito = vista.nombre || vista.comunidad || 'España';
    const vacio = !Object.keys(datosDelitos).length;
    ruta.textContent = (vista.nivel==='nacional'?'España':ambito+' · '+etiquetas[vista.nivel]) +
        (vacio?' · Sin datos para estos filtros':'');
    const padre = {ccaa:{nivel:'nacional'},provincia:{nivel:'ccaa'},
        municipio:{nivel:'provincia',ccaa:vista.ccaa,comunidad:vista.comunidad}}[vista.nivel];
    arriba.textContent = padre ? '↑ Subir a nivel '+(padre.nivel==='nacional'?'nacional':padre.nivel==='ccaa'?'CCAA':'provincial') : '↓ Ver comunidades';
    arriba.onclick = () => navegar(padre || {nivel:'ccaa'});
    document.getElementById('navegacion-mapa').hidden = false;
}

function navegar(siguiente) {
    if (!siguiente || document.getElementById('btn-aplicar').disabled) return;
    selectorNivel.value = siguiente.nivel;
    aplicarFiltros(siguiente);
}

map.on('click', e => {
    if (!e.originalEvent.territorio && !document.body.classList.contains('por-gobierno')) limpiarSeleccion();
});

function onEachFeature(feature, layer) {
    const props = feature.properties;
    layer.on({
        mouseover: highlightFeature,
        mouseout: resetHighlight,
        click(e) {
            e.originalEvent.territorio = true;
            const siguiente = destino(props);
            const ahora = performance.now();
            if (siguiente && ultimoToque?.layer===layer && ahora-ultimoToque.tiempo<380 &&
                ultimoToque.punto.distanceTo(e.containerPoint)<32) {
                limpiarSeleccion();
                navegar(siguiente);
                return;
            }
            limpiarSeleccion();
            updateInfoPanel(props);
            document.body.classList.add('territorio-seleccionado');
            if (!siguiente) return;
            ultimoToque = {layer, tiempo:ahora, punto:e.containerPoint};
            abajo.textContent = siguiente.nivel==='ccaa' ? 'Ver comunidades' :
                (siguiente.nivel==='provincia'?'Ver provincias':'Ver municipios')+' · '+props.NAMEUNIT;
            abajo.hidden = vista.nivel==='nacional';
            abajo.onclick = () => navegar(siguiente);
        },
        dblclick(e) {
            // Algunos navegadores sintetizan dblclick sin un segundo click.
            if (!map.hasLayer(layer) || !destino(props)) return;
            L.DomEvent.stopPropagation(e.originalEvent);
            navegar(destino(props));
        }
    });
}
// Actualizar leyenda
function actualizarLeyenda() {
    const leyenda = document.querySelector('.legend');
    if (datosDelitos.NACIONAL) {
        leyenda.textContent = 'España · ' + datosDelitos.NACIONAL.tasa_por_mil.toFixed(2) + ' por 1.000 hab.';
        return;
    }
    const registros = Object.values(datosDelitos);
    if (registros.length === 1) {
        const unico = registros[0];
        leyenda.textContent = unico.geo.replace(/^(CCAA|Provincia) \d+ /, '') + ' · ' +
            unico.tasa_por_mil.toFixed(2) + ' por 1.000 hab.';
        return;
    }
    if (!umbralesToasa) {
        leyenda.textContent = 'Sin tasas disponibles';
        return;
    }
    const esMobile = window.innerWidth <= 768;
    
    leyenda.innerHTML = `
        <h4 id="legend-title" style="cursor: pointer; user-select: none; display: flex; justify-content: space-between; align-items: center;">
            <span>Tasa por 1000 hab.</span>
            <span class="legend-toggle ${esMobile ? 'collapsed' : ''}">▼</span>
        </h4>
        <div class="legend-content ${esMobile ? 'collapsed' : ''}" id="legend-content">
            <div class="legend-item">
                <div class="legend-color" style="background: #ffed8a;"></div>
                <span>< ${umbralesToasa.q1.toFixed(1)}</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #fdb044;"></div>
                <span>${umbralesToasa.q1.toFixed(1)} - ${umbralesToasa.q2.toFixed(1)}</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #f5692c;"></div>
                <span>${umbralesToasa.q2.toFixed(1)} - ${umbralesToasa.q3.toFixed(1)}</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #c92344;"></div>
                <span>${umbralesToasa.q3.toFixed(1)} - ${umbralesToasa.q4.toFixed(1)}</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #650037;"></div>
                <span>≥ ${umbralesToasa.q4.toFixed(1)}</span>
            </div>
        </div>
    `;
    
    if (document.getElementById('nivel-geo').value === 'municipio') {
        leyenda.querySelector('.legend-content').insertAdjacentHTML('beforeend',
            '<div style="font-size:11px;margin-top:8px">Al ampliar · zoom 6–11<br><b style="color:#906840">━</b> Vías principales<br><b style="color:#2286ba">━</b> Ríos principales</div>');
    }
    // Añadir evento de toggle
    setTimeout(() => {
        const legendTitle = document.getElementById('legend-title');
        if (legendTitle) {
            legendTitle.onclick = toggleLegend;
        }
    }, 10);
}

// ── Formato de periodo trimestral ─────────────────────────────
// "2025-09-01" → "ene-sep 2025"
function formatearPeriodo(valorPeriodo) {
    if (!valorPeriodo) return '';
    var fecha = new Date(valorPeriodo);
    if (isNaN(fecha.getTime())) return valorPeriodo;
    var mes = fecha.getUTCMonth() + 1; // UTC para evitar desfases de zona horaria
    var anyo = fecha.getUTCFullYear();
    var rangos = { 3: 'ene-mar', 6: 'ene-jun', 9: 'ene-sep', 12: 'ene-dic' };
    return (rangos[mes] || fecha.toLocaleDateString('es-ES', { month: 'short' })) + ' ' + anyo;
}

// ── Estado de carga ────────────────────────────────────────────
function mostrarCargando() {
    var btn = document.getElementById('btn-aplicar');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="btn-spinner"></span>Procesando…';
    }
    var bar = document.getElementById('map-loading-bar');
    var overlay = document.getElementById('map-loading-overlay');
    if (bar) { bar.classList.remove('active'); void bar.offsetWidth; bar.classList.add('active'); }
    if (overlay) overlay.classList.add('active');
}

function ocultarCargando() {
    var btn = document.getElementById('btn-aplicar');
    if (btn) { btn.disabled = false; btn.textContent = 'Aplicar filtros'; }
    var bar = document.getElementById('map-loading-bar');
    var overlay = document.getElementById('map-loading-overlay');
    if (bar) bar.classList.remove('active');
    if (overlay) overlay.classList.remove('active');
}

// ── Helpers para estadísticas ──────────────────────────────────

// Convierte "CASTILLA Y LEÓN" → "Castilla Y León"
function toTitleCase(str) {
    return str.toLowerCase().replace(/(^|\s|-)([a-záéíóúüñ\w])/gi, function(m, pre, chr) {
        return pre + chr.toUpperCase();
    });
}

// Obtiene la tasa nacional de referencia para el periodo/tipología actuales
async function cargarTasaNacional(periodo, tipologia) {
    try {
        var url = API_URL + '/api/mapa/delitos/agregado/nacional?periodo=' + periodo;
        if (tipologia) url += '&tipologia=' + encodeURIComponent(tipologia);
        var response = await fetch(url);
        var data = await response.json();
        if (data.datos && data.datos.length > 0) {
            return data.datos[0].tasa_por_mil;
        }
        return null;
    } catch (e) {
        console.error('Error cargando tasa nacional:', e);
        return null;
    }
}

// Renderiza el bloque de estadísticas en el sidebar
function actualizarEstadisticas(datos, tasaNacional, nivel) {
    var section = document.getElementById('stats-section');
    if (!section) return;

    // Nivel nacional no tiene ranking con sentido
    if (nivel === 'nacional') {
        section.style.display = 'none';
        return;
    }

    var entries = Object.entries(datos)
        .map(function(kv) { return { nombre: toTitleCase(kv[1].geo.replace(/^(?:(?:CCAA|Provincia) )?\d+ /, '')), tasa: kv[1].tasa_por_mil }; })
        .filter(function(e) { return e.tasa > 0; })
        .sort(function(a, b) { return b.tasa - a.tasa; });

    if (entries.length === 0) { section.style.display = 'none'; return; }

    // Promedio simple de tasas del nivel seleccionado
    var promedio = entries.reduce(function(s, e) { return s + e.tasa; }, 0) / entries.length;

    var fmt = function(v) {
        return v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    document.getElementById('stat-promedio').textContent = fmt(promedio);
    document.getElementById('stat-nacional').textContent = tasaNacional !== null ? fmt(tasaNacional) : '—';

    function renderRanking(containerId, items) {
        var el = document.getElementById(containerId);
        if (!el) return;
        el.innerHTML = items.map(function(e, i) {
            return '<div class="ranking-item">' +
                '<span class="ranking-pos">' + (i + 1) + '</span>' +
                '<span class="ranking-dot" style="background:' + getColor(e.tasa) + ';"></span>' +
                '<span class="ranking-nombre">' + e.nombre + '</span>' +
                '<span class="ranking-valor">' + fmt(e.tasa) + '</span>' +
                '</div>';
        }).join('');
    }

    renderRanking('ranking-alto', entries.slice(0, 3));
    renderRanking('ranking-bajo', entries.slice().reverse().slice(0, 3));

    section.style.display = 'block';
}

// ── Toggle leyenda ──────────────────────────────────────────────

// Toggle leyenda
function toggleLegend() {
    const content = document.getElementById('legend-content');
    const toggle = document.querySelector('.legend-toggle');
    
    if (content && toggle) {
        content.classList.toggle('collapsed');
        toggle.classList.toggle('collapsed');
    }
}
// Los trazados generalizados sirven de orientación a escala regional.
function contextoMunicipal(grupo, municipios) {
    const nombres = L.layerGroup().addTo(grupo);
    const referencias = L.layerGroup();
    const candidatos = municipios.getLayers().map(layer => {
        const props = layer.feature.properties;
        const datos = buscarDatosGeografia(props);
        return {centro: layer.getCenter(), nombre: props.NAMEUNIT, habitantes: datos?.poblacion || 0};
    }).sort((a, b) => b.habitantes - a.habitantes);
    const pincel = document.createElement('canvas').getContext('2d');
    pincel.font = 'bold 12px Arial';
    function actualizar() {
        nombres.clearLayers();
        const zoom = map.getZoom();
        if (zoom >= 6 && zoom <= 11) grupo.addLayer(referencias);
        else grupo.removeLayer(referencias);
        const cajas = [];
        const vista = map.getBounds();
        for (const {centro, nombre, habitantes} of candidatos) {
            if (!vista.contains(centro) || (zoom < 7 && habitantes < 100000)) continue;
            const p = map.latLngToContainerPoint(centro);
            const ancho = pincel.measureText(nombre).width;
            const margen = ancho / 2 + (zoom < 7 ? 14 : 5);
            const caja = L.bounds([p.x - margen, p.y - 11], [p.x + margen, p.y + 11]);
            if (cajas.some(c => c.intersects(caja))) continue;
            cajas.push(caja);
            const texto = document.createElement('span');
            texto.textContent = nombre;
            const icon = L.divIcon({className: 'nombre-municipal', html: texto, iconSize: [ancho, 16]});
            L.marker(centro, {icon, interactive: false, keyboard: false}).addTo(nombres);
        }
    }
    map.on('moveend', actualizar);
    grupo.once('remove', () => map.off('moveend', actualizar));
    actualizar();
    fetch('/static/contexto-municipal.json').then(r => r.json()).then(datos => {
        if (!map.hasLayer(grupo)) return;
        for (const [clave, color] of [['carreteras', '#906840'], ['rios', '#2286ba']]) {
            L.geoJSON(datos[clave], {interactive: false, style: {color, weight: 1.6, opacity: 0.85},
                attribution: 'Natural Earth'}).addTo(referencias);
        }
    }).catch(error => console.warn('Sin referencias cartográficas', error));
}

async function geometria(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('No se pudo cargar la cartografía');
    return response.json();
}

async function cargarMapa(siguiente, datos) {
    const {nivel, ccaa, provincia} = siguiente;
    const archivos = {ccaa:'comunidades', provincia:'provincias', nacional:'nacional', municipio:'provincias'};
    const contorno = await geometria(GEOJSON_PATH+'/'+archivos[nivel]+'.geojson?v=3');
    if (ccaa || provincia) {
        contorno.features = contorno.features.filter(f=>{
            const id=f.properties.NATCODE;
            return (!ccaa || id.slice(2,4)===ccaa) && (!provincia || id.slice(4,6)===provincia);
        });
        if (!contorno.features.length) throw new Error('Límite territorial no disponible');
        if (nivel==='provincia') {
            const claves = new Set(['CCAA '+ccaa,...contorno.features.map(f=>'Provincia '+f.properties.NATCODE.slice(4,6))]);
            datos=Object.fromEntries(Object.entries(datos).filter(([id])=>claves.has(id)));
        } else {
            datos=Object.fromEntries(Object.entries(datos).filter(([id])=>id.startsWith(provincia)));
        }
    }
    let municipios;
    if (nivel==='municipio') {
        const ids=Object.keys(datos).sort();
        municipios=ids.length ? await geometria('/api/mapa/municipios.geojson?codigos='+ids.join(',')) :
            {type:'FeatureCollection',features:[]};
        if (municipios.sin_geometria?.length) console.warn('Sin geometría',municipios.sin_geometria);
    }
    if (document.body.classList.contains('por-gobierno')) return;
    const reencuadrar = vista.nivel!==nivel || vista.ccaa!==ccaa || vista.provincia!==provincia;
    vista=siguiente;
    // Reservar el doble toque a la jerarquía. El pellizco sigue disponible.
    if (nivel==='municipio') map.doubleClickZoom.enable();
    else map.doubleClickZoom.disable();
    datosDelitos=datos;
    umbralesToasa=calcularUmbrales(datos);
    actualizarLeyenda();
    actualizarNavegacion();
    if (capaActual) map.removeLayer(capaActual);
    const limites=L.geoJSON(contorno,nivel==='municipio' ? {
        interactive:false,style:{color:'#a0acaf',weight:1,fillColor:'#eef1ec',fillOpacity:1}
    } : {style,onEachFeature});
    capaActual=L.featureGroup([limites]).addTo(map);
    if (reencuadrar) {
        const movil=window.innerWidth<=768;
        const bounds=ccaa || provincia ? limites.getBounds() : [[27.6,-18.2],[43.85,4.4]];
        map.fitBounds(bounds,{animate:false,paddingTopLeft:[14,14],
            paddingBottomRight:[14,movil?112:85]});
    }
    if (municipios) {
        const figuras=L.geoJSON(municipios,{style,onEachFeature}).addTo(capaActual);
        contextoMunicipal(capaActual,figuras);
    }
}

async function aplicarFiltros(siguiente) {
    const nivel=selectorNivel.value;
    const destinoVista=siguiente || (vista.nivel===nivel?vista:{nivel});
    const periodo=document.getElementById('periodo').value;
    const tipo=document.getElementById('tipologia').value || null;
    mostrarCargando();
    try {
        const [datos,nacional]=await Promise.all([cargarDatos(nivel,periodo,tipo),cargarTasaNacional(periodo,tipo)]);
        await cargarMapa(destinoVista,datos);
        actualizarEstadisticas(datosDelitos,nacional,nivel);
        if (window.innerWidth<=768) {
            document.getElementById('panel-filtros')?.classList.remove('open');
            document.getElementById('menu-overlay')?.classList.remove('active');
        }
    } catch (error) {
        selectorNivel.value=vista.nivel;
        ruta.textContent='Error al cargar el mapa. Vuelve a intentarlo.';
        console.error(error);
    } finally {
        ocultarCargando();
    }
}

// Inicializar aplicación
async function init() {
    console.log('Inicializando aplicación...');
    // Cargar filtros
    await cargarPeriodos();
    await cargarTipologias();
    
    await aplicarFiltros();
    // Inicializar leyenda colapsada en móvil
    if (window.innerWidth <= 768) {
        setTimeout(() => {
            const content = document.getElementById('legend-content');
            const toggle = document.querySelector('.legend-toggle');
            if (content && toggle) {
                content.classList.add('collapsed');
                toggle.classList.add('collapsed');
            }
        }, 200);
    }
    
    // Event listener para botón aplicar
    const btnAplicar = document.getElementById('btn-aplicar');
    if (btnAplicar) {
        btnAplicar.disabled = false;
        btnAplicar.addEventListener('click', () => aplicarFiltros());
        console.log('Listener de aplicar filtros añadido');
    } else {
        console.error('No se encontró el botón aplicar filtros');
    }
    
    await window.Grupos?.iniciar();
    console.log('Aplicación inicializada');
}

// Ejecutar cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', function() {
    // Inicializar aplicación
    init();
    

});

