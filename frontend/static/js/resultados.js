// La distribución usa un valor por territorio, incluidos los ceros observados.
const resultados = (() => {
    const ficha=document.getElementById('ficha');
    const panel=document.getElementById('stats-section');
    const referencia=document.getElementById('referencia');
    const formato=new Intl.NumberFormat('es-ES',{maximumFractionDigits:3});
    const fmt=n=>Number.isFinite(n)?formato.format(n):'—';
    let seleccion, unidad, mediana;
    function nodo(tag,texto,clase=''){
        const elem=document.createElement(tag);
        elem.className=clase;
        elem.textContent=texto;
        return elem;
    }
    function cifra(nombre,valor){
        const div=nodo('div','','cifra');
        div.append(nodo('span',nombre),nodo('strong',valor));
        return div;
    }
    function detalle(dato,ver=true){
        if(seleccion?.layer && seleccion.layer!==dato?.layer)seleccion.layer.setStyle({weight:1});
        seleccion=dato;
        ficha.hidden=!dato;
        ficha.replaceChildren();
        if(!dato)return;
        dato.layer?.setStyle({weight:3});
        dato.layer?.bringToFront();
        const cab=nodo('div','','cabecera');
        cab.append(nodo('h2',dato.nombre),nodo('span',dato.partido||'Selección','etiqueta-dato'));
        const cifras=nodo('div','','cifras');
        cifras.append(cifra('Infracciones',fmt(dato.total)),cifra('Por 1.000 hab.',fmt(dato.tasa)),cifra('Habitantes',fmt(dato.pob)));
        ficha.append(cab,cifras);
        if(Number.isFinite(dato.valor) && Number.isFinite(mediana)){
            const diferencia=dato.valor-mediana;
            const texto=diferencia===0?'Coincide con la mediana':fmt(Math.abs(diferencia))+
                (unidad==='tasa'?' por 1.000 hab.':' infracciones')+(diferencia>0?' por encima':' por debajo')+' de la mediana';
            ficha.append(nodo('p',texto,'nota-dato'));
        }else if(!Number.isFinite(dato.valor))ficha.append(nodo('p',dato.motivo||'Sin datos disponibles para esta selección.','nota-dato'));
        if(ver)window.scrollTo({top:0,behavior:'instant'});
    }
    function barra(d,max,clase){
        const fila=nodo(d.abrir?'button':'div','','barra '+clase);
        const pista=nodo('span','','pista');
        const tinta=nodo('span','','tinta');
        tinta.style.width=(max>0?100*d.valor/max:0)+'%';
        if(d.color)tinta.style.background=d.color;
        pista.append(tinta);
        fila.append(nodo('span',d.nombre+(d.partido?' · '+d.partido:'')),nodo('b',fmt(d.valor)),pista);
        if(d.abrir)fila.onclick=d.abrir;
        return fila;
    }
    function mostrar(filas,metrica,titulo,nacional){
        detalle(null);
        unidad=metrica;
        const medida=metrica==='tasa'?'Por 1.000 hab.':'Infracciones';
        referencia.replaceChildren(nodo('strong',titulo),nodo('span',medida));
        const datos=filas.filter(d=>Number.isFinite(d.valor)).sort((a,b)=>a.valor-b.valor||a.nombre.localeCompare(b.nombre,'es'));
        const n=datos.length;
        mediana=n?(datos[Math.floor((n-1)/2)].valor+datos[Math.floor(n/2)].valor)/2:null;
        panel.hidden=false;
        panel.replaceChildren();
        if(!n){panel.append(nodo('p','Sin territorios con datos para estos filtros.'));return;}
        if(n===1){panel.hidden=true;detalle(datos[0],false);return;}
        const cab=nodo('div','','cabecera');
        cab.append(nodo('h2','Distribución territorial'),nodo('span',n+' territorios','etiqueta-dato'));
        const cifras=nodo('div','','cifras');
        cifras.append(cifra('Mediana',fmt(mediana)),cifra('Promedio',fmt(datos.reduce((a,d)=>a+d.valor,0)/n)));
        if(Number.isFinite(nacional))cifras.append(cifra('España',fmt(nacional)));
        panel.append(cab,cifras);
        const max=datos[n-1].valor;
        const k=n>=20?10:5;
        function lista(titulo,items,clase){
            const lista=nodo('div','','lista-barras');
            lista.append(nodo('h3',titulo));
            for(const d of items)lista.append(barra(d,max,clase));
            panel.append(lista);
        }
        const centro=barra({nombre:'Mediana',valor:mediana},max,'central');
        if(n<10){
            lista('De mayor a menor',datos.reverse(),'alta');
            panel.append(centro);
        }else{
            lista(k+' valores más altos',datos.slice(-k).reverse(),'alta');
            panel.append(centro);
            lista(k+' valores más bajos',datos.slice(0,k).reverse(),'baja');
        }
        panel.append(nodo('p',medida+' · Misma escala para todas las barras. Cada territorio cuenta una vez. Se incluyen ceros y se excluyen datos ausentes.','nota-dato'));
    }
    return {mostrar,detalle,activo:layer=>seleccion?.layer===layer};
})();
