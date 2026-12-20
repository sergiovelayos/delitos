'use strict';
const el = id => document.getElementById(id);
const color = {PSOE:'#bf2941', PP:'#1164b1'};
const fmt = n => n == null ? 'Sin datos' : n.toLocaleString('es-ES',{maximumFractionDigits:3});
const activos = () => [...el('tipos').querySelectorAll('input:checked')].map(i=>i.value);
const nombre = (p,psc) => p==='PSOE' && psc ? 'PSOE + PSC' : p;
const periodo = f => 'T'+Number(f.slice(5,7))/3+' '+f.slice(0,4);
const trazos = [[],[8,4],[2,3],[10,3,2,3],[4,6]];
let chart, mapa, capas, turno=0;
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
            const detalle=v.total==null ? v.n+' de '+s.n+' con datos' :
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
function cartografia(d,tipos,m,psc,municipal,geo,fondo){
    if(!mapa){
        mapa=L.map('map',{zoomSnap:0.25});
        mapa.attributionControl.addAttribution('BDLJE · IGN CC BY 4.0');
    }
    mapa.invalidateSize();
    mapa.fitBounds([[27.6,-18.2],[43.85,4.4]]);
    const filas=new Map(d.territorios.map(r=>[r.id,r]));
    const buscar=f=>filas.get(municipal?'M'+f.properties.NATCODE.slice(-5):'C'+f.properties.NATCODE.slice(2,4));
    el('mapTipo').replaceChildren(...tipos.map(t=>new Option(t,t)));
    el('formas').textContent=geo.sin_geometria?.length?'Sin geometría · '+geo.sin_geometria.join(', '):'';
    function pintar(){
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
        L.geoJSON(geo,{style:f=>{
            const r=buscar(f),v=valor(r,t,m);
            return {weight:1,color:v==null?'#98a9b5':color[r.grupo],fillColor:v==null?'#cdd5dc':color[r.grupo],
                fillOpacity:v==null?0.65:0.32+0.68*v/(max||1)};
        },onEachFeature:(f,layer)=>{
            const r=buscar(f);
            if(!r)return;
            const texto=r.nombre+' · '+(r.sigla||'Sin clasificar')+' · '+(color[r.grupo]?fmt(valor(r,t,m))+(m==='tasa'?' ‰':''):'Fuera de los grupos');
            layer.bindTooltip(nodo('span',texto)).bindPopup(nodo('div',texto));
        }}).addTo(capas);
    }
    el('mapTipo').onchange=pintar;
    pintar();
}
async function cargar(){
    const token=++turno, tipos=activos(), nivel=el('nivel').value, municipal=nivel==='municipio';
    const psc=el('psc').checked, m=el('metrica').value;
    el('datos').hidden=true;
    if(!tipos.length || tipos.length>5){
        el('estado').textContent='Elige entre una y cinco tipologías.';
        return;
    }
    el('estado').textContent='Cargando la muestra…';
    const params=new URLSearchParams({nivel,psc});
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
    el('datos').hidden=false;
    tablero(d,tipos,m,psc);
    evolucion(d,tipos,m,psc);
    cartografia(d,tipos,m,psc,municipal,geo,fondo);
}
function fallo(e){el('estado').textContent=e.message;console.error(e);}
function seleccion(){
    el('seleccion').textContent='Tipologías · '+(activos().join(' / ')||'Selecciona hasta cinco');
    for(const input of el('tipos').querySelectorAll('input'))input.disabled=!input.checked && activos().length>=5;
}
el('filtros').onsubmit=e=>{e.preventDefault();cargar().catch(fallo);};
el('filtros').onchange=()=>{
    turno++;
    seleccion();
    el('estado').textContent='Pulsa Aplicar filtros para actualizar la comparación.';
    el('datos').hidden=true;
};
obtener('/api/mapa/tipologias').then(({catalogo})=>{
    for(const s of catalogo.filter(s=>s.periodos.includes('2026-03-01'))){
        const label=nodo('label',''),input=document.createElement('input');
        input.type='checkbox';input.value=s.tipo;input.checked=s.tipo==='Hurtos';
        label.append(input,s.tipo);
        el('tipos').append(label);
    }
    seleccion();
    return cargar();
}).catch(fallo);
