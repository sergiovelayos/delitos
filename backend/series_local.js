// Controles del modelo analítico. Se cargan después del JS compartido.
(() => {
    const selector = document.getElementById('tipologia');
    const periodo = document.getElementById('periodo');
    const nota = document.createElement('div');
    nota.id = 'nota-serie';
    nota.setAttribute('role', 'status');
    nota.style.cssText = 'font-size:12px;line-height:1.45;margin:8px 0;color:#305069;background:#edf5fb;border-left:3px solid #4285a6;padding:8px 10px';
    selector.after(nota);

    function trimestre(fecha) {
        return 'T' + Number(fecha.slice(5, 7)) / 3 + ' ' + fecha.slice(0, 4);
    }

    // Los intervalos son de observación. La etiqueta identifica la edición metodológica.
    window.cargarTipologias = async function () {
        const response = await fetch('/api/mapa/tipologias');
        if (!response.ok) {
            nota.textContent = 'No se pudo cargar el catálogo de series.';
            return;
        }
        const {catalogo, total} = await response.json();
        selector.dataset.compatibles = JSON.stringify(catalogo.filter(s=>s.periodos.includes('2026-03-01')).map(s=>s.tipo));
        const grupos = new Map();
        selector.replaceChildren(new Option(total, ''));
        for (const {tipo, clase} of catalogo) {
            if (tipo === total) continue;
            const grupo = tipo.includes(' · ') ? 'Series por definición' :
                clase === 'historica' ? 'Indicadores EU históricos' :
                clase === 'subtotal' ? 'Totales con desglose' : 'Otros indicadores';
            if (!grupos.has(grupo)) {
                const bloque = document.createElement('optgroup');
                bloque.label = grupo;
                grupos.set(grupo, bloque);
                selector.append(bloque);
            }
            grupos.get(grupo).append(new Option(tipo, tipo));
        }
        if (!periodo) {
            catalogoLocal = catalogo;
            actualizarTipos();
            return;
        }
        function actualizar() {
            const serie = catalogo.find(s => s.tipo === (selector.value || total));
            const fechas = serie.periodos;
            let info = serie.tipo + ' · ' + trimestre(fechas[0]) + ' – ' + trimestre(fechas.at(-1)) + '. ';
            if (periodo) {
                for (const opt of periodo.options) opt.disabled = !fechas.includes(opt.value);
                if (!fechas.includes(periodo.value)) {
                    periodo.value = fechas.at(-1);
                    info += 'Periodo ajustado al último cierre disponible. ';
                }
                info += 'Acumulado desde enero.';
            } else if (serie.tipo.includes('transición 2022 T4')) {
                info += 'Solo hay acumulados anuales. Consulta el mapa. No hay un septiembre comparable.';
            } else {
                info += 'Los huecos indican trimestres sin dato comparable.';
            }
            if (serie.tipo.includes(' · ')) info += ' Se mantiene separada de las demás definiciones.';
            if (serie.tipo === total) info += ' Para 2015 selecciona DELITOS Y FALTAS (EU).';
            nota.textContent = info;
        }
        selector.addEventListener('change', actualizar);
        actualizar();

    };

    if (periodo) return;

    // Conservar explícitamente los huecos al representar múltiples territorios.
    // El resumen original sigue recibiendo solo puntos válidos, sin imputar ceros.
    Chart.register({
        id: 'trimestresComparables',
        beforeInit(grafico) {
            const fechas = [...periodosDisponibles].reverse().filter(f =>
                f >= document.getElementById('periodo-inicial').value &&
                f <= document.getElementById('periodo-final').value);
            grafico.data.labels = fechas;
            for (const serie of grafico.data.datasets) {
                const porFecha = new Map(serie.data.map(p => [p.x, p]));
                serie.data = fechas.map(x => porFecha.get(x) || {x, y: null});
                serie.spanGaps = false;
            }
        }
    });
    const colores = ['#1559ad', '#bd480e', '#008166', '#843bb4', '#b41c59'];
    const puntos = ['circle', 'triangle', 'rect', 'rectRot', 'crossRot'];
    const simbolos = ['●', '▲', '■', '◆', '✕'];
    const trazos = [[], [9, 4], [2, 4], [10, 4, 2, 4], [5, 3]];
    let catalogoLocal = [];
    const tipos = [selector];
    const agregar = document.createElement('button');
    agregar.type = 'button';
    agregar.className = 'btn-add-ubicacion';
    agregar.textContent = '+ Añadir tipología';
    nota.before(agregar);
    selector.setAttribute('aria-label', 'Tipología 1');

    function actualizarTipos() {
        agregar.hidden = tipos.length >= colores.length;
        agregar.style.display = agregar.hidden ? 'none' : '';
        nota.textContent = 'Color y símbolo por tipología, trazo por ubicación. Los huecos indican trimestres sin datos comparables.';
        tipos.forEach((select, i) => {
            const serie = catalogoLocal.find(s => s.tipo === select.selectedOptions[0].text);
            if (serie) {
                const detalle = document.createElement('div');
                detalle.style.cssText = 'margin-top:5px;color:' + colores[i];
                detalle.textContent = simbolos[i] + ' ' + serie.tipo + ' · ' +
                    trimestre(serie.periodos[0]) + ' – ' + trimestre(serie.periodos.at(-1));
                if (serie.tipo.includes('transición 2022 T4')) detalle.textContent += '. Solo acumulados anuales en el mapa.';
                if (!select.value) detalle.textContent += '. Para 2015 selecciona DELITOS Y FALTAS (EU).';
                nota.append(detalle);
            }
            select.style.borderLeft = '5px solid ' + colores[i];
            select.setAttribute('aria-label', 'Tipología ' + (i + 1));
            for (const opt of select.options) {
                opt.disabled = opt.value === "pendiente" || tipos.some(t => t !== select && t.value === opt.value);
            }
        });
    }
    selector.addEventListener('change', actualizarTipos);
    agregar.onclick = () => {
        const extra = selector.cloneNode(true);
        extra.removeAttribute('id');
        extra.prepend(new Option('Selecciona una tipología', 'pendiente', true, true));
        const fila = document.createElement('div');
        fila.style.cssText = 'display:flex;gap:6px;margin:8px 0';
        extra.style.minWidth = '0';
        const quitar = document.createElement('button');
        quitar.type = 'button';
        quitar.textContent = '×';
        quitar.style.cssText = 'border:0;background:#f1f5f9;color:#334155;border-radius:6px;font-size:20px;cursor:pointer;width:34px';
        quitar.setAttribute('aria-label', 'Quitar tipología');
        quitar.onclick = () => {
            tipos.splice(tipos.indexOf(extra), 1);
            fila.remove();
            actualizarTipos();
        };
        extra.onchange = actualizarTipos;
        tipos.push(extra);
        fila.append(extra, quitar);
        agregar.before(fila);
        actualizarTipos();
        extra.focus();
    };
    agregar.style.display = "none";

    let solicitud = 0;
    window.cargarEvolucion = async function () {
        const turno = ++solicitud;
        const lugares = obtenerUbicacionesSeleccionadas();
        const inicio = document.getElementById('periodo-inicial').value;
        const fin = document.getElementById('periodo-final').value;
        const metrica = document.getElementById('metrica').value;
        if (tipos.some(t => t.value === 'pendiente')) return mostrarMensaje('Selecciona las tipologías pendientes o quítalas.');
        if (!lugares.length) return mostrarMensaje('Selecciona al menos una ubicación');
        if (inicio > fin) return mostrarMensaje('El periodo inicial debe ser anterior al final');
        mostrarMensaje('Cargando datos…');
        const consultas = tipos.flatMap((select, i) => lugares.map((lugar, j) => ({
            lugar, i, j, tipo: select.value, nombre: select.selectedOptions[0].text
        })));
        try {
            const datos = [];
            for (const {lugar, i, j, tipo, nombre} of consultas) {
                const params = new URLSearchParams({geo1: lugar.geo, tipologia: tipo});
                const res = await fetch('/api/mapa/delitos/evolucion/' + lugar.nivel + '?' + params);
                if (!res.ok) throw new Error(res.status);
                const {datos: filas} = await res.json();
                if (turno !== solicitud) return;
                const evolucion = (filas[0]?.evolucion || []).filter(p => p.periodo >= inicio && p.periodo <= fin);
                datos.push({geo: lugar.geo, evolucion, etiqueta: lugar.nombre + ' · ' + nombre,
                    color: colores[i], punto: puntos[i], trazo: trazos[j], i});
            }
            representar(datos, inicio, fin, metrica);
        } catch (error) {
            console.error(error);
            if (turno === solicitud) mostrarMensaje('Error al cargar los datos');
        }
    };

    function representar(datos, inicio, fin, metrica) {
        const visibles = datos.filter(s => s.evolucion.length);
        if (!visibles.length) return mostrarMensaje('Sin trimestres comparables en este intervalo. Consulta los acumulados en el mapa.');
        ocultarMensaje();
        dibujarGrafico(visibles, null, inicio, fin, metrica);
        const leyenda = document.getElementById('leyenda-grafico');
        leyenda.replaceChildren();
        for (const serie of datos) {
            const item = document.createElement('div');
            item.className = 'leyenda-item';
            const marca = document.createElement('span');
            marca.style.color = serie.color;
            marca.textContent = simbolos[serie.i];
            const linea = document.createElement('canvas');
            linea.width = 42;
            linea.height = 10;
            const ctx = linea.getContext('2d');
            ctx.strokeStyle = serie.color;
            ctx.lineWidth = 3;
            ctx.setLineDash(serie.trazo);
            ctx.moveTo(0, 5);
            ctx.lineTo(42, 5);
            ctx.stroke();
            item.append(linea, marca, serie.etiqueta + (serie.evolucion.length ? '' : ' (sin datos comparables)'));
            leyenda.append(item);
        }
    }
    window.mostrarSeriesGrupos = (datos, inicio, fin, metrica) => {
        ++solicitud;
        representar(datos, inicio, fin, metrica);
    };
})();
