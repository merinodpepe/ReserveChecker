/*
 * Turno de noche · Pestaña «Cruce SiteMinder»: compara el summary de reservas de Ulysses con SiteMinder
 * (reservations_summary_report y reservations_room_stays_report) y enseña lo que no coincide.
 * Es un extra aparte: no cambia nada de «Reservas del día».
 */
(function () {
  'use strict';
  const { ui, format: f } = window.RC;
  const esc = ui.esc;
  const ORDEN = { rojo: 0, ambar: 1, gris: 2, verde: 3 };

  const botonCopiar = (texto, etiqueta, clase) => `<button type="button" class="loc ${clase || ''}" data-act="copiar" data-texto="${esc(texto)}" title="Copiar ${esc(etiqueta)}"><span>${esc(texto)}</span><span class="loc-icono" aria-hidden="true">⧉</span><span class="sr-only"> (copiar)</span></button>`;
  const botonRef = (ref, canal) => `<button type="button" class="loc loc-ref" data-act="copiar" data-texto="${esc(ref)}" title="Copiar la referencia del canal para buscarla en el email"><span class="ref-canal">${esc(canal || 'Canal')}</span><span>${esc(ref)}</span><span class="loc-icono" aria-hidden="true">⧉</span><span class="sr-only"> (copiar)</span></button>`;
  /** Copiar enlace + abrir en Ulysses (la reserva base; con varias habitaciones abre la primera línea si se conoce). */
  const enlace = (loc) => {
    const url = loc && window.RC.config.enlaceUlysses(loc);
    return url ? `<button type="button" class="loc loc-enlace" data-act="copiar" data-texto="${esc(url)}" title="Copiar el enlace de Ulysses"><span>Enlace</span><span class="loc-icono" aria-hidden="true">⧉</span></button>` : '';
  };
  const avisos = (lista) => (lista && lista.length
    ? `<ul class="alertas alertas-cruce">${lista.map((a) => `<li class="alerta alerta-${a.nivel}"><span class="alerta-texto">${ui.importes(esc(a.texto))}</span></li>`).join('')}</ul>` : '');
  const fechas = (a, b) => `${f.fechaCorta(a)} → ${f.fechaCorta(b) || '—'}`;

  const conPrecio = (x) => `${fechas(x.g.llegada, x.g.salida)} · ${f.precioTexto(x.g.total, x.g.canalId, x.e.total)}`;

  const modificada = (e) => (e.estado === 'modified' || e.modificadaEn
    ? [{ texto: `MODIFICADA${e.modificadaEn ? ` el ${f.fechaCorta(e.modificadaEn.slice(0, 10)).slice(0, 5)}` : ''}`, clase: 'ambar' }] : []);

  function fila(titulo, loc, ref, canal, sub, lista, chips, id) {
    const ok = !!id && !!window.RC.turno.estadoAlerta(id);
    return `<li class="cruce-fila">
      <div class="cruce-quien"><strong>${esc(titulo)}</strong> ${loc ? botonCopiar(loc, 'localizador') : ''} ${enlace(loc)} ${ref ? botonRef(ref, canal) : ''}
        ${(chips || []).map((c) => `<span class="chip chip-sm chip-${c.clase}" ${c.clase === 'noref' || c.clase === 'desayuno' ? 'title="Según la tarifa de SiteMinder"' : ''}>${esc(c.texto)}</span>`).join('')}</div>
      ${sub ? `<div class="cruce-sub">${ui.importes(esc(sub))}</div>` : ''}${ok ? '' : avisos(lista)}${id ? ui.botonSolucionado(id) : ''}</li>`;
  }
  function grupo(titulo, n, cuerpo, abierto) {
    return n ? `<details class="cruce-grupo"${abierto ? ' open' : ''}><summary>${titulo} <span class="cuenta">${n}</span></summary><ul class="cruce-lista">${cuerpo}</ul></details>` : '';
  }

  function render(T) {
    const cont = document.getElementById('tab-cruce');
    const c = T.calc.cruce;
    const hayResumen = T.hayInforme('summary') || T.hayInforme('estancia');
    const haySM = T.hayInforme('siteminder') || T.hayInforme('smrooms');
    if (!c || !c.hay) {
      const falta = [];
      if (!hayResumen) falta.push('el <strong>summary de reservas</strong> de Ulysses');
      if (!haySM) falta.push('el informe de SiteMinder (<strong>reservations_summary_report</strong> y/o <strong>reservations_room_stays_report</strong>)');
      cont.innerHTML = `
        <div class="tab-cab"><h2>Cruce con SiteMinder</h2></div>
        <p class="sub">Compara las reservas de Ulysses con las de SiteMinder para encontrar lo que no coincide: reservas que faltan en un lado, precio, fechas, habitaciones, personas, desayuno, cancelaciones…</p>
        <div class="vacio-tab"><p>${falta.length ? `Falta cargar ${falta.join(' y ')}.` : 'No hay reservas que cruzar.'}</p>
          <button type="button" class="btn btn-primario" data-act="abrir-carga">Cargar informes</button></div>`;
      return;
    }
    const R = c.resumen;
    const dif = c.items.filter((x) => x.nivel !== 'verde').sort((a, b) => ORDEN[a.nivel] - ORDEN[b.nivel]);
    const sinSummary = c.soloSM.slice().sort((a, b) => ORDEN[a.nivel] - ORDEN[b.nivel]);
    const sinSM = c.soloUlysses.slice().sort((a, b) => ORDEN[a.nivel] - ORDEN[b.nivel]);
    const ok = c.items.filter((x) => x.nivel === 'verde');
    const hint = [];
    if (!c.fuentes.rooms) hint.push('Sube también el informe de habitaciones de SiteMinder (room_stays) para comparar tipo de habitación, personas y desayuno.');
    if (!c.fuentes.sm) hint.push('Sube también el summary de SiteMinder (reservations_summary_report) para comparar precios y estados.');
    const nada = !dif.length && !R.soloSM && !R.soloUlysses;
    cont.innerHTML = `
      <div class="tab-cab">
        <h2>Cruce con SiteMinder <span class="cuenta">${ui.plural(c.items.length, 'reserva cruzada', 'reservas cruzadas')}</span></h2>
        <div class="tab-botones"><button type="button" class="btn btn-secundario btn-pequeno" data-act="abrir-carga">+ Añadir informes</button></div>
      </div>
      <p class="sub impr-no">Se compara el summary de Ulysses con SiteMinder. Rojo = casi seguro un fallo · ámbar = mirar · gris = normal. Pulsa una referencia para copiarla y buscarla en el email.</p>
      <div class="cruce-resumen">
        <span class="chip chip-ok">✓ Coinciden ${R.coinciden}</span>
        <span class="chip ${R.conDiferencias ? 'chip-ambar-cruce' : 'chip-gris'}">Con diferencias ${R.conDiferencias}</span>
        <span class="chip ${R.soloSM ? 'chip-ambar-cruce' : 'chip-gris'}">En SiteMinder y no en el summary ${R.soloSM}</span>
        <span class="chip ${R.soloUlysses ? 'chip-ambar-cruce' : 'chip-gris'}">En el summary y no en SiteMinder ${R.soloUlysses}</span>
      </div>
      ${hint.map((h) => `<p class="cruce-hint">${esc(h)}</p>`).join('')}
      ${nada ? '<p class="todo-ok">✓ Todo coincide con SiteMinder.</p>' : ''}
      ${grupo('Con diferencias', dif.length, dif.map((x) => fila(x.g.huesped, x.g.locBase, x.ref, x.e.canalSM, conPrecio(x), x.avisos, x.chips.concat(modificada(x.e)))).join(''), true)}
      ${grupo('En SiteMinder y no en el summary', sinSummary.length, sinSummary.map((x) => fila(x.e.titular, '', x.ref, x.e.canalSM, `${fechas(x.e.llegada, x.e.salida)}${x.e.total !== null ? ` · ${f.precioTexto(x.e.total, x.e.canalId)}` : ''}`, [{ nivel: x.nivel, texto: x.texto }], [x.cancelada ? { texto: 'CANCELADA', clase: 'gris' } : { texto: 'Activa en SiteMinder', clase: 'ambar' }].concat(x.cancelada ? [] : modificada(x.e)), x.nivel === 'rojo' ? `falta|${x.ref}` : '')).join(''), true)}
      ${grupo('En el summary y no en SiteMinder', sinSM.length, sinSM.map((x) => fila(x.g.huesped, x.g.locBase, '', '', `${fechas(x.g.llegada, x.g.salida)} · ${x.g.canal.etiqueta} · ${f.precioTexto(x.g.total, x.g.canalId)}`, [{ nivel: x.nivel, texto: x.texto }], [x.cancelada ? { texto: 'CANCELADA', clase: 'gris' } : { texto: 'Activa en Ulysses', clase: 'ambar' }])).join(''), sinSM.some((x) => x.nivel !== 'gris'))}
      ${grupo('Coinciden (con referencia para copiar)', ok.length, ok.map((x) => fila(x.g.huesped, x.g.locBase, x.ref, x.e.canalSM, conPrecio(x), null, x.chips.concat(modificada(x.e)))).join(''), false)}`;
  }

  function enlazar() {
    document.getElementById('tab-cruce').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'copiar') ui.copiar(b.dataset.texto, `Copiado: ${b.dataset.texto}`);
      else if (b.dataset.act === 'abrir-carga') window.RC.abrirCarga();
    });
  }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.cruce = { render, enlazar };
})();
