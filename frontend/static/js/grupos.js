'use strict';
const el = id => document.getElementById(id);
const color = {PSOE:'#bf2941', PP:'#1164b1'};
const fmt = n => n == null ? 'Sin datos' : n.toLocaleString('es-ES',{maximumFractionDigits:3});
const activos = () => [...el('tipos').querySelectorAll('input:checked')].map(i=>i.value);
const nombre = (p,psc) => p==='PSOE' && psc ? 'PSOE + PSC' : p;
const periodo = f => 'T'+Number(f.slice(5,7))/3+' '+f.slice(0,4);
const trazos = [[],[8,4],[2,3],[10,3,2,3],[4,6]];
let chart, mapa, capas, etiquetas, turno=0;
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
        const card=nodo('div','','card');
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
    el('buscar').value='';
    el('buscar').oninput=()=>{
        for(const fila of el('filas').rows)fila.hidden=!fila.cells[0].textContent.toLowerCase().includes(el('buscar').value.toLowerCase());
    };
}
function valor(r,t,m){
    const n=r?.valores[t];
    return n==null ? null : m==='total'?n:1000*n/r.pob;
}
function evolucion(d,tipos,m,psc){
    chart?.destroy();
    chart=new Chart(el('evolucion'),{type:'line',data:{labels:d.periodos.map(periodo),
        datasets:d.series.map(s=>({
            label:nombre(s.grupo,psc)+' · '+s.tipo,
            data:s.puntos.map(p=>p[m]),borderColor:color[s.grupo],backgroundColor:color[s.grupo],
            pointStyle:s.grupo==='PP'?'rectRot':'circle',pointRadius:3,borderWidth:2,
            borderDash:trazos[tipos.indexOf(s.tipo)],spanGaps:false
        }))},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
        scales:{y:{beginAtZero:true,title:{display:true,text:m==='total'?'Infracciones':'Por 1.000 hab.'}}},
        plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.dataset.label+' · '+fmt(c.raw)}}}}});
    let leyenda=el('series');
    if(!leyenda){
        leyenda=nodo('div','','leyenda');
        leyenda.id='series';
        el('evolucion').parentElement.before(leyenda);
    }
    leyenda.replaceChildren();
    tipos.forEach((t,i)=>{
        const item=nodo('span','');
        const linea=document.createElement('canvas');
        linea.width=48;linea.height=10;
        const ctx=linea.getContext('2d');
        ctx.setLineDash(trazos[i]);ctx.lineWidth=2;ctx.strokeStyle='#24384b';
        ctx.moveTo(0,5);ctx.lineTo(48,5);ctx.stroke();
        item.append(linea,' '+t);
        leyenda.append(item);
    });
    leyenda.prepend(nodo('span','● '+nombre('PSOE',psc)),nodo('span','◆ PP'));
    leyenda.children[0].style.color=color.PSOE;
    leyenda.children[1].style.color=color.PP;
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
    if(!mapa){
        mapa=L.map('map',{zoomSnap:0.25});
        mapa.attributionControl.addAttribution('BDLJE · IGN CC BY 4.0');
    }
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
    el('mapTipo').replaceChildren(...tipos.map(t=>new Option(t,t)));
    el('formas').textContent=geo.sin_geometria?.length?'Sin geometría · '+geo.sin_geometria.join(', '):'';
    function pintar(){
        if(etiquetas)mapa.off('moveend',etiquetas);
        if(capas)mapa.removeLayer(capas);
        capas=L.layerGroup().addTo(mapa);
        if(municipal)L.geoJSON(fondo,{interactive:false,style:{weight:1,color:'#bac5cc',fillColor:'#fafbfc',fillOpacity:1}}).addTo(capas);
        const t=el('mapTipo').value;
        const max=Math.max(0,...d.territorios.map(r=>valor(r,t,m)??0));
        el('leyenda').replaceChildren();
        for(const grupo of Object.keys(color)){
            const label=nodo('span','');
            label.style.color=color[grupo];
            const barra=nodo('span','');
            barra.style.cssText='display:inline-block;width:64px;height:10px;margin-left:6px;border-radius:4px;background:linear-gradient(to right,'+color[grupo]+'55,'+color[grupo]+')';
            label.append(nombre(grupo,psc),barra);
            el('leyenda').append(label);
        }
        el('leyenda').append('0 – '+fmt(max)+(m==='tasa'?' por 1.000 hab.':' infracciones'));
        const figuras=L.geoJSON(geo,{style:f=>{
            const r=buscar(f),v=valor(r,t,m);
            return {weight:1,color:v==null?'#98a9b5':color[r.grupo],fillColor:v==null?'#cdd5dc':color[r.grupo],
                fillOpacity:v==null?0.65:0.32+0.68*v/(max||1)};
        },onEachFeature:(f,layer)=>{
            const r=buscar(f);
            if(!r)return;
            const texto=r.nombre+' · '+(r.sigla||'Sin clasificar')+' · '+(color[r.grupo]?fmt(valor(r,t,m))+(m==='tasa'?' ‰':''):'Fuera de los grupos');
            layer.bindTooltip(nodo('span',texto)).bindPopup(nodo('div',texto));
        }}).addTo(capas);
        if(municipal && (ccaa || prov))rotular(figuras,buscar);
    }
    el('mapTipo').onchange=pintar;
    pintar();
}
async function cargar(){
    const token=++turno, tipos=activos(), nivel=el('nivel').value, municipal=nivel==='municipio';
    const psc=el('psc').checked, m=el('metrica').value;
    if(!tipos.length || tipos.length>5){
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
    const [geo,fondo]=await Promise.all([obtener(municipal?'/api/mapa/municipios.geojson?codigos='+ids.join(','):'/data/mapas/comunidades.geojson'),
        municipal?obtener('/data/mapas/provincias.geojson'):null]);
    if(token!==turno)return;
    const conocidos=d.territorios.filter(r=>r.sigla).length;
    const incluidos=d.territorios.filter(r=>color[r.grupo]).length;
    el('estado').textContent=(municipal?'Muestra parcial de municipios':'Comunidades y ciudades autónomas')+
        ' · '+conocidos+' de '+ids.length+' con partido identificado. '+incluidos+' en la comparación, '+
        (conocidos-incluidos)+' de otras siglas y '+(ids.length-conocidos)+' sin identificar.';
    const region=municipal && el('ccaa').value ? el('ccaa').selectedOptions[0].text : 'España';
    const provincia=municipal && el('provincia').value ? el('provincia').selectedOptions[0].text : '';
    el('ambito').textContent=provincia?'Provincia de '+provincia:region;
    if(!d.series[0].n || !d.series[1].n){
        el('estado').textContent+=' No hay muestra de ambos grupos. '+(!psc && d.territorios.some(r=>r.grupo==='PSC')?'Puedes incluir el PSC.':'');
    }
    params.set('metrica',m);
    history.replaceState(null,'','?'+params.toString());
    el('datos').hidden=false;
    tablero(d,tipos,m,psc);
    cartografia(d,tipos,m,psc,municipal,geo,fondo);
    evolucion(d,tipos,m,psc);
}
function fallo(e){el('estado').textContent=e.message;console.error(e);}
function seleccion(){
    el('seleccion').textContent='Tipologías · '+(activos().join(' / ')||'Selecciona hasta cinco');
    for(const input of el('tipos').querySelectorAll('input'))input.disabled=!input.checked && activos().length>=5;
}
el('filtros').onsubmit=e=>{e.preventDefault();cargar().catch(fallo);};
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
    const municipal=el('nivel').value==='municipio';
    el('ccaa').hidden=el('provincia').hidden=!municipal;
}
el('filtros').onchange=e=>{
    if(e.target.id==='ccaa'){
        provincias();
        el('psc').checked=el('ccaa').value==='C09';
    }else if(e.target.id==='provincia' && el('provincia').value){
        const region=ambitos.find(a=>a.provincia===el('provincia').value).ccaa;
        if(!el('ccaa').value)el('psc').checked=region==='C09';
    }
    nivelActual();
    seleccion();
    if(e.target.closest('#tipos')){
        turno++;
        el('estado').textContent='Pulsa Aplicar filtros para actualizar las tipologías. El mapa conserva la última selección aplicada.';
        return;
    }
    cargar().catch(fallo);
};
Promise.all([obtener('/api/mapa/tipologias'),obtener('/api/grupos/ambitos')]).then(([{catalogo},regiones])=>{
    ambitos=regiones;
    const regionesUnicas=new Map(ambitos.map(a=>[a.ccaa,etiqueta(a.comunidad)]));
    for(const [codigo,nombreRegion] of regionesUnicas)el('ccaa').add(new Option(nombreRegion,codigo));
    const q=new URLSearchParams(location.search);
    if(q.get('nivel')==='ccaa')el('nivel').value='ccaa';
    if(q.has('ccaa')){
        if(!regionesUnicas.has(q.get('ccaa')))throw Error('Comunidad no disponible.');
        el('ccaa').value=q.get('ccaa');
    }
    provincias();
    if(q.has('provincia')){
        el('provincia').value=q.get('provincia');
        if(!el('provincia').value)throw Error('Provincia no disponible en esa comunidad.');
    }
    nivelActual();
    el('psc').checked=q.has('psc') ? q.get('psc')==='true' : el('ccaa').value==='C09';
    if(q.get('metrica')==='total')el('metrica').value='total';
    const solicitados=q.has('tipo') ? q.getAll('tipo') : ['Hurtos'];
    for(const s of catalogo.filter(s=>s.periodos.includes('2026-03-01'))){
        const label=nodo('label',''),input=document.createElement('input');
        input.type='checkbox';input.value=s.tipo;input.checked=solicitados.includes(s.tipo);
        label.append(input,s.tipo);
        el('tipos').append(label);
    }
    seleccion();
    if(activos().length!==solicitados.length)throw Error('Hay tipologías no disponibles para T1 de 2026.');
    return cargar();
}).catch(fallo);
