'use strict';
window.Grupos=(()=>{
const esMapa=!!document.getElementById('map');
const el = id => document.getElementById(id);
const color = {PSOE:'#bf2941', PP:'#1164b1'};
const fmt = n => n == null ? 'Sin datos' : n.toLocaleString('es-ES',{maximumFractionDigits:3});
const activos = () => [...el('tipos').querySelectorAll('input:checked')].map(i=>i.value);
const nombre = (p,psc) => p==='PSOE' && psc ? 'PSOE + PSC' : p;

const trazos = [[],[8,4],[2,3],[10,3,2,3],[4,6]];
let mapa, capas, etiquetas, turno=0;
function nodo(tag, texto, clase='') {
    const n=document.createElement(tag);
    n.textContent=texto;
    n.className=clase;
    return n;
}
async function obtener(url){
    const r=await fetch(url);
    if(!r.ok) throw Error('No se pudo consultar la fuente. Revisa la carga de gobiernos.');
    return r.json();
}
function tablero(d,tipos,metrica,psc){
    el('resumen').replaceChildren();
    for(const grupo of Object.keys(color)){
        const series=d.series.filter(s=>s.grupo===grupo);
        const card=nodo('div','','resultado');
        card.style.setProperty('--party',color[grupo]);
        const personas=d.territorios.filter(t=>t.grupo===grupo).reduce((a,t)=>a+t.pob,0);
        card.append(nodo('strong',nombre(grupo,psc)),nodo('div',series[0].n+' territorios · '+fmt(personas)+' hab.','nota'));
        for(const s of series){
            const v=s.puntos[d.periodos.indexOf(d.corte)];
            const detalle=!s.n ? 'Sin territorios identificados' : v.total==null ? v.n+' de '+s.n+' con datos' :
                metrica==='total' ? fmt(v.tasa)+' por 1.000 hab.' : fmt(v.total)+' infracciones';
            card.append(nodo('div',s.tipo,'valor'),nodo('div',fmt(v[metrica])+(metrica==='tasa' && v.tasa!=null?' ‰':''),'dato'),nodo('small',detalle));
        }
        el('resumen').append(card);
    }
    if(esMapa)el('resumen').append(nodo('p',el('estado').textContent,'nota'));
    const tr=nodo('tr','');
    for(const titulo of ['Territorio','Titular','Grupo','Habitantes',...tipos,'Fuente'])tr.append(nodo('th',titulo));
    el('cabecera').replaceChildren(tr);
    el('filas').replaceChildren();
    for(const r of d.territorios){
        const fila=nodo('tr','');
        for(const dato of [r.nombre,r.sigla||'Sin clasificar',color[r.grupo]?nombre(r.grupo,psc):'Fuera',fmt(r.pob),
            ...tipos.map(t=>fmt(valor(r,t,metrica)))])fila.append(nodo('td',dato));
        const td=nodo('td','');
        if(r.fuente?.startsWith('https://')){
            const a=nodo('a','Consultar');
            a.href=r.fuente;
            a.target='_blank';
            a.rel='noopener noreferrer';
            td.append(a);
        }
        fila.append(td);
        el('filas').append(fila);
    }
    for(const fila of el('filas').rows){
        for(const celda of fila.cells)celda.dataset.label=tr.cells[celda.cellIndex].textContent;
    }
    el('buscar').value='';
    el('buscar').oninput=()=>{
        for(const fila of el('filas').rows)fila.hidden=!fila.cells[0].textContent.toLowerCase().includes(el('buscar').value.toLowerCase());
    };
}
function valor(r,t,m){
    const n=r?.valores[t];
    return n==null ? null : m==='total'?n:1000*n/r.pob;
}
function rotular(municipios, buscar) {
    const rotulos=L.layerGroup().addTo(capas);
    const centros=municipios.getLayers().map(layer=>({
        fila:buscar(layer.feature), centro:layer.getCenter()
    })).filter(r=>color[r.fila?.grupo]).sort((a,b)=>b.fila.pob-a.fila.pob);
    // Reservar el primer rótulo al grupo menos numeroso del ámbito.
    const pp=centros.filter(c=>c.fila.grupo==='PP').length;
    const minoritario=pp*2<centros.length?'PP':'PSOE';
    const primero=centros.findIndex(c=>c.fila.grupo===minoritario);
    if(primero>0)centros.unshift(...centros.splice(primero,1));
    const ctx=document.createElement('canvas').getContext('2d');
    ctx.font='bold 12px Arial';
    etiquetas=()=>{
        rotulos.clearLayers();
        const cajas=[];
        const limites=mapa.getBounds();
        for(const {fila,centro} of centros){
            if(!limites.contains(centro))continue;
            const texto=etiqueta(fila.nombre);
            const ancho=ctx.measureText(texto).width+14;
            const punto=mapa.latLngToContainerPoint(centro);
            const caja=L.bounds([punto.x-ancho/2-3,punto.y-24],[punto.x+ancho/2+3,punto.y+4]);
            if(cajas.some(c=>c.intersects(caja)))continue;
            cajas.push(caja);
            const marca=nodo('span',texto);
            marca.style.color=color[fila.grupo];
            const icon=L.divIcon({html:marca,className:'etiqueta',iconSize:[ancho,19],iconAnchor:[ancho/2,22]});
            L.marker(centro,{icon,interactive:false,keyboard:false}).addTo(rotulos);
        }
    };
    mapa.on('moveend',etiquetas);
    etiquetas();
}
function cartografia(d,tipos,m,psc,municipal,geo,fondo){
    mapa=map;
    if(capaActual)map.removeLayer(capaActual);
    limpiarSeleccion();
    el('leyenda').hidden=false;
    mapa.invalidateSize({animate:false});
    const ccaa=el('ccaa').value, prov=el('provincia').value;
    if(municipal && (ccaa || prov)){
        fondo={...fondo,features:fondo.features.filter(f=>{
            const id=f.properties.NATCODE;
            return prov ? 'P'+id.slice(4,6)===prov : 'C'+id.slice(2,4)===ccaa;
        })};
        const limites=L.geoJSON(fondo.features.length?fondo:geo).getBounds();
        mapa.fitBounds(limites,{animate:false,padding:[16,16]});
    }else mapa.fitBounds([[27.6,-18.2],[43.85,4.4]],{animate:false});
    const filas=new Map(d.territorios.map(r=>[r.id,r]));
    const buscar=f=>filas.get(municipal?'M'+f.properties.NATCODE.slice(-5):'C'+f.properties.NATCODE.slice(2,4));
    const previa=el('mapTipo').value || new URLSearchParams(location.search).get('visible');
    el('mapTipo').replaceChildren(...tipos.map(t=>new Option(t,t)));
    if(tipos.includes(previa))el('mapTipo').value=previa;
    el('formas').textContent=geo.sin_geometria?.length?'Sin geometría · '+geo.sin_geometria.join(', '):'';
    function pintar(){
        if(etiquetas)mapa.off('moveend',etiquetas);
        if(capas)mapa.removeLayer(capas);
        capas=L.layerGroup().addTo(mapa);
        if(municipal)L.geoJSON(fondo,{interactive:false,style:{weight:1,color:'#bac5cc',fillColor:'#fafbfc',fillOpacity:1}}).addTo(capas);
        const t=el('mapTipo').value;
        const max=Math.max(0,...d.territorios.map(r=>valor(r,t,m)??0));
        el('escalas').replaceChildren();
        for(const grupo of Object.keys(color)){
            const label=nodo('span','');
            label.style.color=color[grupo];
            const barra=nodo('span','');
            barra.style.cssText='display:inline-block;width:64px;height:10px;margin-left:6px;border-radius:4px;background:linear-gradient(to right,'+color[grupo]+'55,'+color[grupo]+')';
            const serie=d.series.find(s=>s.grupo===grupo && s.tipo===t);
            const dato=serie.puntos[d.periodos.indexOf(d.corte)][m];
            label.append(nombre(grupo,psc)+' ('+serie.n+')',barra);
            label.title=serie.n+' territorios';
            el('escalas').append(label,nodo('b',fmt(dato)+(dato!=null && m==='tasa'?' ‰':'')));

        }
        el('escalas').append(nodo('small','Escala · 0 – '+fmt(max)+(m==='tasa'?' por 1.000 hab.':' infracciones')));
        const porId=new Map();
        const ficha=r=>({nombre:r.nombre,partido:r.sigla||'Sin clasificar',pob:r.pob,
            total:r.valores[t],tasa:valor(r,t,'tasa'),valor:valor(r,t,m),color:color[r.grupo],
            layer:porId.get(r.id),motivo:color[r.grupo]?'Sin datos para esta tipología.':'Fuera de los grupos comparados.'});
        const figuras=L.geoJSON(geo,{style:f=>{
            const r=buscar(f),v=valor(r,t,m);
            return {weight:1,color:v==null?'#98a9b5':color[r.grupo],fillColor:v==null?'#cdd5dc':color[r.grupo],
                fillOpacity:v==null?0.65:0.32+0.68*v/(max||1)};
        },onEachFeature:(f,layer)=>{
            const r=buscar(f);
            if(!r)return;
            const texto=r.nombre+' · '+(r.sigla||'Sin clasificar')+' · '+(color[r.grupo]?fmt(valor(r,t,m))+(m==='tasa'?' ‰':''):'Fuera de los grupos');
            porId.set(r.id,layer);
            layer.bindTooltip(nodo('span',texto)).on('click',()=>resultados.detalle(ficha(r)));
        }}).addTo(capas);
        resultados.mostrar(d.territorios.filter(r=>color[r.grupo]).map(r=>({
            ...ficha(r),abrir:()=>resultados.detalle(ficha(r))
        })),m,el('ambito').textContent+' · '+t);
        if(municipal)rotular(figuras,buscar);
    }
    el('mapTipo').onchange=()=>{
        const filtros=new URLSearchParams(location.search);
        filtros.set('visible',el('mapTipo').value);
        enlaces('?'+filtros);
        pintar();
    };
    pintar();
}
async function cargar(){
    const token=++turno, tipos=activos(), nivel=el('nivel').value, municipal=nivel==='municipio';
    const psc=el('psc').checked, m=el('metrica').value==='tasa'?'tasa':'total';
    const inicio=el('periodo-inicial')?.value, fin=el('periodo-final')?.value;
    if(!esMapa && (!inicio || !fin || inicio>fin)){
        mostrarMensaje('Revisa el intervalo de fechas.');
        el('estado').textContent='El inicio debe ser anterior o igual al final.';
        return;
    }
    if(!tipos.length || tipos.length>5){
        if(!esMapa)mostrarMensaje('Selecciona al menos una tipología.');
        else if(capas){map.removeLayer(capas);el('leyenda').hidden=true;}
        el('detalle').hidden=true;
        if(esMapa){
            resultados.detalle(null);
            el('stats-section').hidden=true;
            el('resumen').replaceChildren();
            el('referencia').textContent='Elige una tipología';
        }
        el('estado').textContent='Elige entre una y cinco tipologías.';
        return;
    }
    el('estado').textContent='Cargando la muestra…';
    const params=new URLSearchParams({nivel,psc});
    if(municipal){
        for(const campo of ['ccaa','provincia']){
            if(el(campo).value)params.set(campo,el(campo).value);
        }
    }
    tipos.forEach(t=>params.append('tipo',t));
    const d=await obtener('/api/grupos?'+params);
    if(token!==turno)return;
    const ids=d.territorios.map(t=>t.id.slice(1));
    const [geo,fondo]=!esMapa?[]:await Promise.all([obtener(municipal?'/api/mapa/municipios.geojson?codigos='+ids.join(','):'/data/mapas/comunidades.geojson'),
        municipal?obtener('/data/mapas/provincias.geojson'):null]);
    if(token!==turno)return;
    const conocidos=d.territorios.filter(r=>r.sigla).length;
    const incluidos=d.territorios.filter(r=>color[r.grupo]).length;
    el('estado').textContent=(municipal?'Muestra parcial de municipios':'Comunidades y ciudades autónomas')+
        ' · '+conocidos+' de '+ids.length+' con partido identificado. '+incluidos+' en la comparación, '+
        (conocidos-incluidos)+' de otras siglas y '+(ids.length-conocidos)+' sin identificar.';
    const region=municipal && el('ccaa').value ? el('ccaa').selectedOptions[0].text : 'España';
    const provincia=municipal && el('provincia').value ? el('provincia').selectedOptions[0].text : '';
    const ambito=provincia?'Provincia de '+provincia:region;
    if(!d.series[0].n || !d.series[1].n){
        el('estado').textContent+=' No hay muestra de ambos grupos. '+(!psc && d.territorios.some(r=>r.grupo==='PSC')?'Puedes incluir el PSC.':'');
    }
    params.set('metrica',m);
    params.set('agrupar','gobierno');
    const fechas=new URLSearchParams(location.search);
    if(tipos.includes(fechas.get('visible')))params.set('visible',fechas.get('visible'));
    if(inicio || fechas.get('desde'))params.set('desde',inicio || fechas.get('desde'));
    if(fin || fechas.get('hasta'))params.set('hasta',fin || fechas.get('hasta'));
    enlaces('?'+params);
    tablero(d,tipos,m,psc);
    el('detalle').hidden=false;
    if(esMapa){
        el('ambito').textContent=ambito+' · T1 2026';
        cartografia(d,tipos,m,psc,municipal,geo,fondo);
    }else{
        document.querySelector('.chart-title').textContent=(municipal?'Alcaldías':'Presidencias')+' · '+ambito;
        document.querySelector('.chart-subtitle').textContent='Grupos fijos de T1 2026 · Los huecos indican cobertura incompleta.';
        const puntos=['circle','triangle','rect','rectRot','crossRot'];
        const lineas=d.series.map(s=>{
            const i=tipos.indexOf(s.tipo);
            return {
                etiqueta:nombre(s.grupo,psc)+' ('+s.n+') · '+s.tipo,
                color:color[s.grupo],trazo:trazos[i],punto:puntos[i],i,
                evolucion:s.puntos.map((v,j)=>({periodo:d.periodos[j],total_delitos:v.total,
                    poblacion:v.poblacion,tasa_por_mil:v.tasa}))
                    .filter(v=>v.total_delitos!=null && v.periodo>=inicio && v.periodo<=fin)
            };
        });
        window.mostrarSeriesGrupos(lineas,inicio,fin,el('metrica').value);
    }
}
function enlaces(busqueda){
    history.replaceState(null,'',location.pathname+busqueda);
    document.querySelectorAll('a.nav-btn').forEach(a=>a.search=busqueda);
}
function fallo(e){el('estado').textContent=e.message;console.error(e);}
function seleccion(){
    el('seleccion').textContent='Tipologías · '+(activos().join(' / ')||'Selecciona hasta cinco');
    for(const input of el('tipos').querySelectorAll('input'))input.disabled=!input.checked && activos().length>=5;
}

let ambitos=[];
function etiqueta(s){
    const partes=s.split(', ');
    return partes.length===2 ? partes[1]+' '+partes[0] : s;
}
function provincias(){
    const region=el('ccaa').value;
    const opciones=ambitos.filter(a=>!region || a.ccaa===region);
    opciones.sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
    el('provincia').replaceChildren(new Option('Todas las provincias',''),
        ...opciones.map(a=>new Option(a.nombre,a.provincia)));
}
function nivelActual(){
    el('territorial').hidden=el('nivel').value!=='municipio';
}
function activo(){return el('agrupar')?.value==='gobierno';}
function cambiar(){
    turno++;
    const usar=activo();
    document.body.classList.toggle('por-gobierno',usar);
    el('gobierno').hidden=!usar;
    el('detalle').hidden=true;
    if(esMapa){
        limpiarSeleccion();
        el('stats-section').hidden=true;
        el('resumen').replaceChildren();
    }
    if(!esMapa){
        const inicio=el('periodo-inicial');
        const fin=el('periodo-final');
        for(const campo of [inicio,fin]){
            if(usar)campo.dataset.anterior=campo.value;
            for(const opt of campo.options)opt.disabled=usar && opt.value<'2023-03-01';
            if(!usar)campo.value=campo.dataset.anterior;
            else if(campo.value<'2023-03-01')campo.value='2023-03-01';
        }
    }
    if(usar){
        el('dimension').dataset.configurado='1';
        nivelActual();
        cargar().catch(fallo);
    }else{
        enlaces('');
        if(esMapa){
            el('leyenda').hidden=true;
            if(etiquetas)map.off('moveend',etiquetas);
            if(capas)map.removeLayer(capas);
            map.fitBounds([[27.6,-18.2],[43.85,4.4]],{animate:false});
            aplicarFiltros();
        }else{
            document.querySelector('.chart-title').textContent='Evolución de la criminalidad en España';
            document.querySelector('.chart-subtitle').textContent='Serie trimestral · Balances Trimestrales del Ministerio del Interior';
            if(obtenerUbicacionesSeleccionadas().length)cargarEvolucion();
            else mostrarMensaje('Selecciona una ubicación y pulsa «Comparar»');
        }
    }
}
async function iniciar(){
    const sidebar=document.querySelector('.sidebar-body');
    el('nivel-geo').closest('.filter-section').classList.add('ubicaciones-originales');
    el('tipologia').parentElement.classList.add('controles-originales');
    if(esMapa)el('periodo').closest('.filter-section').classList.add('controles-originales');
    const area=nodo('div','');
    area.id='dimension';
    area.innerHTML=`
        <label for="agrupar">Agrupar por</label>
        <select id="agrupar"><option value="territorio">Territorio</option><option value="gobierno">Partido de gobierno</option></select>
        <div id="gobierno" hidden>
          <label for="nivel">Gobierno · T1 2026</label>
          <select id="nivel"><option value="municipio">Alcaldías</option><option value="ccaa">Presidencias autonómicas</option></select>
          <div id="territorial">
            <label for="ccaa">Comunidad autónoma</label><select id="ccaa"><option value="">Toda España</option></select>
            <label for="provincia">Provincia</label><select id="provincia"></select>
          </div>
          <label class="check"><input type="checkbox" id="psc"> Incluir PSC con PSOE</label>
          <details id="delitos"><summary id="seleccion">Tipologías</summary><div id="tipos"></div></details>
          ${esMapa?'<label for="metrica">Métrica</label><select id="metrica"><option value="tasa">Tasa por 1.000 hab.</option><option value="absoluto">Valores absolutos</option></select>':''}
          <div role="status" id="estado"></div>
        </div>`;
    sidebar.prepend(area);
    const detalle=nodo('div','');
    detalle.id='detalle';
    detalle.hidden=true;
    detalle.innerHTML=`
        <div class="filter-section-label">Resultados · T1 2026</div>
        <div id="resumen"></div><div id="formas"></div>
        <details><summary>Territorios y fuentes</summary>
          <input type="search" aria-label="Buscar territorio" id="buscar" placeholder="Buscar territorio">
          <div class="scroll"><table><thead id="cabecera"></thead><tbody id="filas"></tbody></table></div>
        </details>
        <p class="nota">PSOE incluye PSPV-PSOE, PSdeG-PSOE y PSE-EE. El partido corresponde al titular en T1 2026. La tasa divide los delitos del grupo por su población conjunta y multiplica por 1.000.</p>
        <p class="nota">Muestra provisional con mayor cobertura en grandes ciudades y Cataluña. No permite atribuir diferencias al gobierno.</p>`;
    el('fuentes').append(detalle);
    if(esMapa)el('resultados-gobierno').append(el('resumen'));
    if(esMapa){
        document.querySelector('.mapa-fijo').insertAdjacentHTML('beforeend',`<div id="leyenda" hidden>
            <strong id="ambito"></strong><select id="mapTipo" aria-label="Tipología del mapa"></select>
            <div id="escalas"></div><small>Gris · Fuera del grupo o sin datos</small></div>`);
    }
    const boton=el(esMapa?'btn-aplicar':'btn-comparar');
    boton.addEventListener('click',async e=>{
        if(!activo())return;
        e.stopImmediatePropagation();
        el('delitos').open=false;
        try{
            await cargar();
            if(innerWidth<=768 && activos().length){
                el('panel-filtros').classList.remove('open');
                el('menu-overlay').classList.remove('active');
            }
        }catch(error){fallo(error);}
    },true);
    const q=new URLSearchParams(location.search);
    const tipos=q.getAll('tipo');
    for(const tipo of JSON.parse(el('tipologia').dataset.compatibles)){
        const label=nodo('label','','check'),input=document.createElement('input');
        input.type='checkbox';input.value=tipo;input.checked=tipos.length?tipos.includes(tipo):tipo==='Hurtos';
        label.append(input,tipo);
        el('tipos').append(label);
    }
    seleccion();
    el('agrupar').onchange=()=>{
        if(activo() && !area.dataset.configurado){
            const elegidos=[...el('tipologia').parentElement.querySelectorAll('select')]
                .map(s=>s.selectedOptions[0]?.text).filter(Boolean);
            const checks=[...el('tipos').querySelectorAll('input')];
            if(checks.some(i=>elegidos.includes(i.value))){
                for(const i of checks)i.checked=elegidos.includes(i.value);
                seleccion();
            }
        }
        cambiar();
    };
    el('gobierno').onchange=e=>{
        if(e.target.id==='ccaa'){
            provincias();
            el('psc').checked=el('ccaa').value==='C09';
        }else if(e.target.id==='provincia' && !el('ccaa').value){
            el('psc').checked=ambitos.find(a=>a.provincia===el('provincia').value)?.ccaa==='C09';
        }
        nivelActual();
        seleccion();
        cargar().catch(fallo);
    };
    if(!esMapa)for(const id of ['periodo-inicial','periodo-final','metrica']){
        el(id).addEventListener('change',()=>{if(activo())cargar().catch(fallo);});
    }
    try{
        ambitos=await obtener('/api/grupos/ambitos');
        const comunidades=new Map(ambitos.map(a=>[a.ccaa,etiqueta(a.comunidad)]));
        for(const [codigo,n] of comunidades)el('ccaa').add(new Option(n,codigo));
        if(q.get('nivel')==='ccaa')el('nivel').value='ccaa';
        if(q.get('ccaa'))el('ccaa').value=q.get('ccaa');
        provincias();
        if(q.get('provincia'))el('provincia').value=q.get('provincia');
        el('psc').checked=q.has('psc')?q.get('psc')==='true':el('ccaa').value==='C09';
        if(q.get('agrupar')==='gobierno'){
            el('agrupar').value='gobierno';
            if(q.get('metrica')==='total')el('metrica').value='absoluto';
            if(!esMapa){
                if(q.get('desde'))el('periodo-inicial').value=q.get('desde');
                if(q.get('hasta'))el('periodo-final').value=q.get('hasta');
            }
            if((q.get('ccaa')&&!el('ccaa').value)||(q.get('provincia')&&!el('provincia').value)||
                (tipos.length && activos().length!==tipos.length)){
                el('gobierno').hidden=false;
                throw Error('Hay filtros no disponibles. Revisa la selección.');
            }
            cambiar();
        }
    }catch(error){fallo(error);}
}
return {iniciar};
})();
