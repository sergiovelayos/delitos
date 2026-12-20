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
let medida = 'tasa';
const campo = d => medida==='tasa' ? d?.tasa_por_mil : d?.total_delitos;
const capasDato = new Map();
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
        .map(campo)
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
    const tasa = campo(datos) ?? 0;
    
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

}

function resetHighlight(e) {
    if(!resultados.activo(e.target)) e.target.setStyle(style(e.target.feature));
}

function fichaTerritorio(d,nombre,layer) {
    return {
        nombre:nombre || (d.geo==='NACIONAL'?'España':d.geo.replace(/^(?:(?:CCAA|Provincia) )?\d+ /,'')),
        total:d?.total_delitos, tasa:d?.tasa_por_mil, pob:d?.poblacion, valor:campo(d), layer,
        abrir:layer?()=>seleccionarTerritorio(layer):null
    };
}

function seleccionarTerritorio(layer) {
    limpiarSeleccion();
    const props=layer.feature.properties;
    const siguiente=destino(props);
    resultados.detalle(fichaTerritorio(buscarDatosGeografia(props),props.NAMEUNIT,layer));
    if(!siguiente || vista.nivel==='nacional')return;
    abajo.textContent=(siguiente.nivel==='provincia'?'Ver provincias':'Ver municipios')+' · '+props.NAMEUNIT;
    abajo.hidden=false;
    abajo.onclick=()=>navegar(siguiente);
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
    resultados.detalle(null);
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
    const dato=buscarDatosGeografia(props);
    if(dato)capasDato.set(dato,layer);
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
            seleccionarTerritorio(layer);
            if(siguiente)ultimoToque={layer,tiempo:ahora,punto:e.containerPoint};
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
    const unidad=medida==='total'?'Infracciones':'Tasa por 1.000 hab.';
    const registros=Object.values(datosDelitos);
    if (registros.length===1) {
        leyenda.textContent=campo(registros[0]).toLocaleString('es-ES')+' '+(medida==='total'?'infracciones':'por 1.000 hab.');
        return;
    }
    if (!umbralesToasa) {
        leyenda.textContent = 'Sin valores positivos';
        return;
    }
    const esMobile = window.innerWidth <= 768;
    
    leyenda.innerHTML = `
        <h4 id="legend-title" style="cursor: pointer; user-select: none; display: flex; justify-content: space-between; align-items: center;">
            <span>${unidad}</span>
            <span class="legend-toggle ${esMobile ? 'collapsed' : ''}">▼</span>
        </h4>
        <div class="legend-content ${esMobile ? 'collapsed' : ''}" id="legend-content">
            <div class="legend-item">
                <div class="legend-color" style="background: #ffed8a;"></div>
                <span>< ${umbralesToasa.q1.toLocaleString('es-ES')}</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #fdb044;"></div>
                <span>${umbralesToasa.q1.toLocaleString('es-ES')} - ${umbralesToasa.q2.toLocaleString('es-ES')}</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #f5692c;"></div>
                <span>${umbralesToasa.q2.toLocaleString('es-ES')} - ${umbralesToasa.q3.toLocaleString('es-ES')}</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #c92344;"></div>
                <span>${umbralesToasa.q3.toLocaleString('es-ES')} - ${umbralesToasa.q4.toLocaleString('es-ES')}</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #650037;"></div>
                <span>≥ ${umbralesToasa.q4.toLocaleString('es-ES')}</span>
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

// Obtiene la tasa nacional de referencia para el periodo/tipología actuales
async function cargarTasaNacional(periodo, tipologia) {
    try {
        var url = API_URL + '/api/mapa/delitos/agregado/nacional?periodo=' + periodo;
        if (tipologia) url += '&tipologia=' + encodeURIComponent(tipologia);
        var response = await fetch(url);
        var data = await response.json();
        if (data.datos && data.datos.length > 0) {
            return data.datos[0];
        }
        return null;
    } catch (e) {
        console.error('Error cargando tasa nacional:', e);
        return null;
    }
}

function actualizarEstadisticas(datos,nacional,periodo,tipo) {
    const filas=Object.values(datos).map(d=>fichaTerritorio(d,null,capasDato.get(d)));
    resultados.mostrar(filas,medida,formatearPeriodo(periodo)+' · '+(tipo||'Total infracciones penales'),campo(nacional));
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
    capasDato.clear();
    medida=document.getElementById('medida').value;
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

        const bounds=ccaa || provincia ? limites.getBounds() : [[27.6,-18.2],[43.85,4.4]];
        map.fitBounds(bounds,{animate:false,paddingTopLeft:[14,14],
            paddingBottomRight:[14,20]});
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
        if(!document.body.classList.contains('por-gobierno')){
            actualizarEstadisticas(datosDelitos,nacional,periodo,tipo);
            window.scrollTo(0,0);
        }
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

