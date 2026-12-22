/*
 * Turno de noche · Pestaña Llegadas de mañana (§6, §7): comparación SiteMinder ↔ Ulysses y arrivals.
 */
(function () {
  'use strict';
  const { format: f, ui } = window.RC;
  const esc = ui.esc;
  const vista = { modo: 'comparacion' };

  const fechaSM = (sm) => `${f.fechaCorta(sm.llegada).slice(0, 5)} → ${sm.salida ? f.fechaCorta(sm.salida).slice(0, 5) : '¿?'}`;

  function ladoSM(sm) {
    return `<div class="lado lado-sm"><span class="lado-titulo">SiteMinder</span>
      <b>${esc(sm.titular)}</b>${sm.nombres.length > 1 ? ` <span class="sub">(+${sm.nombres.length - 1})</span>` : ''}
      <span class="sub">${esc(sm.canalSM)}${sm.afiliado && sm.afiliado !== sm.canalSM ? ` · ${esc(sm.afiliado)}` : ''} · ${esc(sm.ref)} · ${fechaSM(sm)}</span>
      <span class="importe">${f.moneda(sm.total)}</span></div>`;
  }
  function ladoU(g) {
    const loc = g.fuente === 'llegadas' ? g.filas.map((r) => r.loc).join(', ') : g.locBase;
    const habs = g.fuente === 'llegadas' ? g.filas.map((r) => r.habitacion).filter(Boolean).join(', ') : '';
    return `<div class="lado lado-u"><span class="lado-titulo">Ulysses${g.fuente === 'summary' ? ' (summary)' : ''}</span>
      <b>${esc(g.huesped)}</b> ${ui.chipCanal(g.canal)}
      <span class="sub">${esc(loc)}${g.habitaciones > 1 ? ` · ${g.habitaciones} habitaciones` : ''}${habs ? ` · hab. ${esc(habs)}` : ''} · ${f.fechaCorta(g.llegada).slice(0, 5)} → ${g.salida ? f.fechaCorta(g.salida).slice(0, 5) : '¿?'}</span>
      <span class="importe">${f.moneda(g.total)}</span></div>`;
  }
  function precio(p) {
    if (!p) return '';
    let h = p.distinto
      ? `<span class="dif dif-rojo">Diferencia ${f.moneda(p.diferencia)}</span>`
      : '<span class="dif dif-ok">Precio igual</span>';
    if (p.hotelbeds) h += `<span class="dif dif-ambar" title="Factor ${p.hotelbeds.factor} (por confirmar)">× ${String(p.hotelbeds.factor).replace('.', ',')} = ${f.moneda(p.hotelbeds.conDescuento)} · ${esc(p.hotelbeds.aviso)}</span>`;
    return `<div class="precio">${h}</div>`;
  }
  function item(nivel, contenido, accion) {
    return `<li class="cmp-item cmp-${nivel}">${contenido}${accion ? `<p class="cmp-accion">${accion}</p>` : ''}</li>`;
  }
  function grupo(clase, titulo, items, abierto) {
    if (!items.length) return '';
    return `<details class="cmp-grupo cmp-grupo-${clase}"${abierto ? ' open' : ''}><summary><span class="cmp-num">${items.length}</span> ${titulo}</summary><ul class="cmp-lista">${items.join('')}</ul></details>`;
  }

  function renderComparacion(T) {
    if (!T.informes.siteminder.length) {
      return ui.vacio('Comparación SiteMinder ↔ Ulysses', 'Sube el <b>informe de reservas de SiteMinder</b> (llegada mañana–mañana, exportar CSV; ej. <code>reservations_summary_report (16).csv</code>) y el <b>Listado de Llegadas</b> de mañana (ej. <code>Listado de Llegadas - Wilson Barcelona - 21122026.csv</code>).');
    }
    const cmp = T.calc.comparacion;
    return cmp.fechas.map((d) => {
      const fuente = d.fuente === 'llegadas' ? 'Listado de Llegadas' : d.fuente === 'summary' ? 'summary de reservas (solo trae las creadas en el turno)' : null;
      let h = `<section class="bloque cmp-dia"><h3>Llegadas del ${esc(f.etiquetaDia(d.fecha))}${fuente ? ` <span class="sub">comparado con el ${fuente}</span>` : ''}</h3>`;
      if (!d.fuente) {
        h += `<div class="cmp-grupo cmp-grupo-gris cmp-abierto"><p><b>Sin listado de Ulysses para el ${esc(f.fechaCorta(d.fecha).slice(0, 5))}</b>: sube las llegadas de ese día.</p>
          <ul class="cmp-lista">${d.sinUlysses.map((sm) => item('gris', ladoSM(sm))).join('')}</ul></div></section>`;
        return h;
      }
      const reds = d.faltanEnUlysses.length + d.canceladas.filter((x) => x.activaEnUlysses).length + d.coinciden.concat(d.modificadas).filter((x) => x.precio.distinto).length;
      if (!reds && !d.faltanEnSiteMinder.length) h += '<p class="todo-ok">✓ Todo cuadra entre SiteMinder y Ulysses.</p>';
      h += grupo('rojo', 'En SiteMinder y no en Ulysses: posible reserva no volcada',
        d.faltanEnUlysses.map((x) => item('rojo', ladoSM(x.sm), 'Buscar el email y crear la reserva en Ulysses.')), true);
      h += grupo('ambar', 'En Ulysses y no en SiteMinder: reservas manuales, teléfono o sin canal',
        d.faltanEnSiteMinder.map((x) => item('ambar', ladoU(x.g), 'Comprobar que es una reserva manual correcta.')), true);
      h += grupo('rojo', 'Canceladas en SiteMinder que siguen activas en Ulysses',
        d.canceladas.filter((x) => x.activaEnUlysses).map((x) => item('rojo', `<div class="par">${ladoSM(x.sm)}${ladoU(x.g)}</div>`, 'Cancelar en Ulysses.')), true);
      h += grupo('gris', 'Canceladas en SiteMinder (ya no están en Ulysses)',
        d.canceladas.filter((x) => !x.activaEnUlysses).map((x) => item('gris', ladoSM(x.sm), 'Buscar el email de cancelación y llevar a facturas viejas.')), true);
      h += grupo('ambar', 'Modificadas en SiteMinder',
        d.modificadas.map((x) => item(x.nivel, `<div class="par">${ladoSM(x.sm)}${ladoU(x.g)}</div>${precio(x.precio)}`, 'Comprobar el cambio en el email.')), true);
      const difs = d.coinciden.filter((x) => x.precio.distinto);
      h += grupo('rojo', 'Coinciden pero con distinto precio', difs.map((x) => item('rojo', `<div class="par">${ladoSM(x.sm)}${ladoU(x.g)}</div>${precio(x.precio)}`)), true);
      h += grupo('verde', 'Coinciden', d.coinciden.filter((x) => !x.precio.distinto).map((x) => item('verde', `<div class="par">${ladoSM(x.sm)}${ladoU(x.g)}</div>${precio(x.precio)}`)), false);
      h += grupo('gris', 'En SiteMinder y no en el summary (sube el Listado de Llegadas de ese día para confirmar)',
        d.noEnSummary.map((x) => item('gris', ladoSM(x.sm))), false);
      return h + '</section>';
    }).join('');
  }

  /** Enlace al Overview de Ulysses y referencia del canal, solo para copiar. */
  function botonesCopia(r, refSM) {
    const url = window.RC.config.enlaceUlysses(r.loc);
    const ref = r.otaRef || refSM || '';
    return `<span class="enlaces-copia">${url ? `<button type="button" class="loc loc-enlace" data-act="copiar" data-texto="${esc(url)}" title="Copiar el enlace de la reserva en Ulysses (Overview)"><span>Enlace</span> <span aria-hidden="true">⧉</span></button>` : ''}${ref ? `<button type="button" class="loc loc-ref" data-act="copiar" data-texto="${esc(ref)}" title="Copiar la referencia del canal para buscarla en el email"><span>${esc(ref)}</span> <span aria-hidden="true">⧉</span></button>` : ''}</span>`;
  }

  /** «Ordenado» / «No encontrado»: qué papeles he colocado y cuáles no he encontrado. */
  function botonesPapel(T, loc) {
    const ord = T.marcas.ordenados.has(loc);
    const no = T.marcas.noEncontrados.has(loc);
    const l = esc(loc);
    return `<span class="botones-papel"><button type="button" class="btn-papel btn-papel-ok" data-act="papel" data-tipo="ordenado" data-loc="${l}" aria-pressed="${ord}">Ordenado</button><button type="button" class="btn-papel btn-papel-no" data-act="papel" data-tipo="noEncontrado" data-loc="${l}" aria-pressed="${no}">No encontrado</button></span>`;
  }

  /** Enlace a Facturación de Ulysses (para añadir el depósito), solo para copiar. */
  function botonFacturacion(r) {
    const url = window.RC.config.enlaceUlysses(r.loc, 'billing');
    return url ? ` <button type="button" class="loc loc-enlace" data-act="copiar" data-texto="${esc(url)}" title="Copiar el enlace de facturación de Ulysses para añadir el depósito"><span>Enlace facturación</span> <span aria-hidden="true">⧉</span></button>` : '';
  }

  function renderArrivals(T) {
    const lotes = Array.from(T.informes.llegadas.values());
    if (!lotes.length) {
      return ui.vacio('Arrivals', 'Sube el <b>Listado de Llegadas</b> de mañana (Ulysses → Informes → favoritos → Llegadas → exportar CSV). Ejemplo: <code>Listado de Llegadas - Wilson Barcelona - 21122026.csv</code>');
    }
    const an = T.calc.arrivals;
    const fechas = Array.from(new Set(an.map((a) => a.r.llegada))).sort();
    const ticks = an.filter((a) => T.marcas.ticks.has(a.r.loc)).length;
    const deps = an.filter((a) => a.deposito);
    const depHechos = deps.filter((a) => T.marcas.depositos.has(a.r.loc)).length;
    const pct = an.length ? Math.round((ticks / an.length) * 100) : 0;
    let h = `<div class="resumen-chips">
      <span class="progreso"><span class="progreso-txt">Tick <b>${ticks}</b> / ${an.length}</span>
      <span class="barra" role="progressbar" aria-label="Llegadas tickeadas" aria-valuemin="0" aria-valuemax="${an.length}" aria-valuenow="${ticks}"><span class="barra-relleno w-${Math.round(pct / 5) * 5}"></span></span></span>
      <span class="chip ${an.some((a) => a.especialSinAsignar) ? 'chip-rojo' : 'chip-verde'}">Especiales sin asignar <b>${an.filter((a) => a.especialSinAsignar).length}</b></span>
      <span class="chip ${an.some((a) => a.twin1) ? 'chip-rojo' : 'chip-verde'}">Twin con 1 persona <b>${an.filter((a) => a.twin1).length}</b></span>
      <span class="chip ${depHechos < deps.length ? 'chip-ambar' : 'chip-verde'}">Depósitos <b>${depHechos} / ${deps.length}</b></span>
      <span class="chip chip-noref">No ref <b>${an.filter((a) => a.noRef).length}</b></span>
      <span class="chip chip-des">Des+ <b>${an.filter((a) => a.desayuno).length}</b></span>
    </div>`;
    // Referencia del canal por reserva: la del listado o, si no, la de SiteMinder (comparación).
    const refSM = new Map();
    for (const d of (T.calc.comparacion && T.calc.comparacion.fechas) || []) {
      for (const i of d.coinciden.concat(d.modificadas)) if (i.g && i.sm && i.sm.ref) refSM.set(i.g.locBase, i.sm.ref);
    }
    const sinTipo = an.filter((a) => !a.r.producto).length;
    if (sinTipo) {
      h += `<p class="mensaje mensaje-aviso impr-no">${ui.plural(sinTipo, 'llegada', 'llegadas')} sin tipo de habitación: falta la columna en este listado${T.hayInforme('summary') ? ' y no salen en el summary' : '; sube el summary de reservas'}. En ellas no se avisa de especiales sin asignar ni de Twin con 1 persona: míralo en el PMS.</p>`;
    }
    for (const fecha of fechas) {
      const lista = an.filter((a) => a.r.llegada === fecha);
      h += `<section class="bloque impr-arrivals"><h3>Arrivals del ${esc(f.etiquetaDia(fecha))} <span class="cuenta">${ui.plural(lista.length, 'habitación', 'habitaciones')} · orden alfabético</span></h3>
      <div class="tabla-scroll"><table class="tabla tabla-turno tabla-arrivals">
        <thead><tr><th class="c-rev">✓</th><th>Titular</th><th>Tipo · hab.</th><th>Personas</th><th>Canal</th><th>Pago</th><th>Hora</th><th>Avisos</th><th>Papel</th></tr></thead>
        <tbody>${lista.map((a) => {
          const r = a.r;
          const tick = T.marcas.ticks.has(r.loc);
          const id = `tick-${ui.idSeguro(r.loc)}`;
          const hab = r.habitacion
            ? `<span class="num-hab">${esc(r.habitacion)}</span>`
            : a.especialSinAsignar ? '<span class="sin-hab">SIN ASIGNAR</span>' : '<span class="hab-libre">sin nº</span>';
          return `<tr class="${a.alertas.some((x) => x.nivel === 'rojo') ? 'con-rojo' : ''}${tick ? ' es-revisada' : ''}">
            <td class="c-rev"><label class="revisada" for="${id}"><input type="checkbox" id="${id}" data-act="tick" data-loc="${esc(r.loc)}"${tick ? ' checked' : ''}><span class="sr-only">Tick</span></label></td>
            <td><span class="titular">${esc(r.huesped)}</span><span class="sub"><button type="button" class="loc" data-act="copiar" data-texto="${esc(r.loc)}">${esc(r.loc)} <span aria-hidden="true">⧉</span></button>${botonesCopia(r, refSM.get(r.locBase))}</span></td>
            <td><span class="tipo-hab">${esc(r.productoNombre || '¿tipo?')}</span> ${hab}</td>
            <td>${ui.personas(r)}</td>
            <td>${ui.chipCanal(r.canal)}<span class="sub">${esc(r.tarifa.codigo || 'sin tarifa')} · ${f.moneda(r.total)}</span></td>
            <td class="c-fp">${ui.chipPago(a.pago, false, a.r.canal)} ${ui.chipNoRef(a.noRef)}${ui.chipDes(a.desayuno)}</td>
            <td>${esc(r.horaLlegada || '')}</td>
            <td class="c-alertas">${ui.listaAlertas(a.alertas)}</td>
            <td class="c-papel">${botonesPapel(T, r.loc)}</td>
          </tr>`;
        }).join('')}</tbody></table></div></section>`;
    }
    h += `<section class="bloque impr-no" aria-labelledby="dep-titulo"><h3 id="dep-titulo">Depósitos rápidos «crédito Booking» (§6)</h3>
      <p class="sub">No ref: en cuanto se ven. Flexibles: el día antes (todas las de mañana).</p>
      ${deps.length ? `<ul class="depositos">${deps.map((a) => {
        const id = `dep-${ui.idSeguro(a.r.loc)}`;
        const hecho = T.marcas.depositos.has(a.r.loc);
        return `<li class="${hecho ? 'es-revisada' : ''}"><label for="${id}"><input type="checkbox" id="${id}" data-act="deposito" data-loc="${esc(a.r.loc)}"${hecho ? ' checked' : ''}>
          <b>${esc(a.r.huesped)}</b> ${a.r.habitacion ? `· hab. ${esc(a.r.habitacion)}` : ''} · ${f.moneda(a.r.total)} <span class="chip ${a.deposito.cuando === 'ya' ? 'chip-rojo' : 'chip-ambar'}">${esc(a.deposito.texto)}</span></label>${botonFacturacion(a.r)}</li>`;
      }).join('')}</ul>` : '<p class="todo-ok">✓ Ninguna llegada necesita depósito.</p>'}</section>`;
    return h;
  }

  function render(T) {
    const cont = document.getElementById('tab-llegadas');
    const conDatos = T.informes.siteminder.length || T.informes.llegadas.size;
    if (!conDatos) {
      cont.innerHTML = ui.vacio('Llegadas de mañana', 'Sube el <b>Listado de Llegadas</b> de mañana y el <b>informe de reservas de SiteMinder</b> (mañana–mañana). Se comparan solos.');
      return;
    }
    cont.innerHTML = `
      <div class="tab-cab">
        <div class="vista" role="group" aria-label="Vista de llegadas">
          <button type="button" class="btn-seg" data-act="modo" data-modo="comparacion" aria-pressed="${vista.modo === 'comparacion'}">A · SiteMinder ↔ Ulysses</button>
          <button type="button" class="btn-seg" data-act="modo" data-modo="arrivals" aria-pressed="${vista.modo === 'arrivals'}">B · Arrivals</button>
        </div>
        <div class="tab-botones">${vista.modo === 'arrivals' && T.informes.llegadas.size ? '<button type="button" class="btn btn-secundario btn-pequeno" data-act="imprimir" data-variante="arrivals">Imprimir arrivals</button>' : ''}</div>
      </div>
      ${vista.modo === 'comparacion' ? renderComparacion(T) : renderArrivals(T)}`;
  }

  function enlazar(T) {
    const cont = document.getElementById('tab-llegadas');
    cont.addEventListener('click', (e) => {
      const p = e.target.closest('[data-act="papel"]');
      if (p) {
        const loc = p.dataset.loc;
        const [mio, otro] = p.dataset.tipo === 'ordenado' ? [T.marcas.ordenados, T.marcas.noEncontrados] : [T.marcas.noEncontrados, T.marcas.ordenados];
        if (mio.has(loc)) mio.delete(loc); else { mio.add(loc); otro.delete(loc); }
        T.cambioMarcas('llegadas', `[data-act="papel"][data-tipo="${p.dataset.tipo}"][data-loc="${CSS.escape(loc)}"]`);
        return;
      }
      const b = e.target.closest('[data-act="modo"]');
      if (!b) return;
      vista.modo = b.dataset.modo;
      render(T);
      const nuevo = cont.querySelector(`[data-modo="${b.dataset.modo}"]`);
      if (nuevo) nuevo.focus();
    });
    cont.addEventListener('change', (e) => {
      const c = e.target;
      const conjunto = c.dataset.act === 'tick' ? T.marcas.ticks : c.dataset.act === 'deposito' ? T.marcas.depositos : null;
      if (!conjunto) return;
      if (c.checked) conjunto.add(c.dataset.loc); else conjunto.delete(c.dataset.loc);
      T.cambioMarcas('llegadas', `[data-act="${c.dataset.act}"][data-loc="${CSS.escape(c.dataset.loc)}"]`);
    });
  }

  /** Para que la checklist pueda abrir directamente una de las dos vistas. */
  function modo(m) { vista.modo = m; }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.llegadas = { render, enlazar, modo };
})();
