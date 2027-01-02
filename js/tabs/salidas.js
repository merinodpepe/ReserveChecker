/*
 * Turno de noche · Pestaña Salidas (§4, §5, §10).
 */
(function () {
  'use strict';
  const { format: f, ui, config } = window.RC;
  const esc = ui.esc;

  function filaPintada(a) {
    const r = a.r;
    const cls = [a.credito ? `fila-credito fila-credito-${a.credito.clase}` : '', a.alertas.some((x) => x.nivel === 'rojo') ? 'con-rojo' : a.alertas.length ? 'con-ambar' : ''].join(' ');
    const importes = `<span class="imp"><span>Total ${ui.precio(r.total, r.canal.id)}</span><span>Folio ${f.moneda(r.folio)}</span>` +
      `<span class="${r.pendiente > 0.004 ? 'imp-pend' : 'imp-ok'}">Pendiente ${f.moneda(r.pendiente)}</span></span>`;
    const notas = a.notas.length ? `<p class="notas-utiles">${a.notas.map(esc).join(' · ')}</p>` : '';
    const pets = a.peticiones.length ? `<p class="peticiones">${a.peticiones.map((p) => `<span class="chip chip-gris">${esc(p)}</span>`).join('')}</p>` : '';
    return `<tr class="${cls}">
      <td class="c-hab-num"><span class="num-hab num-hab-grande">${esc(r.habitacion || '—')}</span></td>
      <td><span class="titular">${esc(r.huesped)}</span><span class="sub"><button type="button" class="loc" data-act="copiar" data-texto="${esc(r.loc)}" title="Copiar localizador">${esc(r.loc)} <span aria-hidden="true">⧉</span></button></span></td>
      <td>${esc(r.productoNombre)}<br>${ui.personas(r)}</td>
      <td>${esc(config.PENSIONES[r.pension] || r.pension)}${a.desayuno ? ' ' + ui.chipDes(true) : ''}<br><span class="sub">${ui.plural(r.noches || 0, 'noche', 'noches')}</span></td>
      <td>${ui.chipCanal(r.canal)}${r.otaRef ? `<span class="sub">${esc(r.otaRef)}</span>` : ''}</td>
      <td class="c-credito">${ui.chipCredito(a.credito)}</td>
      <td class="c-fp">${ui.chipPago(a.pago, false, a.r.canal)}${a.noRef ? ' ' + ui.chipNoRef(true) : a.noRef === null ? ' · Tarifa ?' : ''}</td>
      <td class="c-imp">${importes}</td>
      <td class="c-alertas">${ui.listaAlertas(a.alertas)}${pets}${notas}</td>
    </tr>`;
  }

  function filaCocina(a) {
    const r = a.r;
    return `<tr><td class="c-hab-num">${esc(r.habitacion)}</td><td>${esc(r.huesped)}</td><td>${r.adultos + r.juniors} ad.${r.ninos ? ` + ${r.ninos} niñ.` : ''}${r.infantes ? ` + ${r.infantes} inf.` : ''}</td><td>${esc(config.PENSIONES[r.pension] || r.pension)}</td></tr>`;
  }

  function render(T) {
    const cont = document.getElementById('tab-salidas');
    const lote = T.salidasDelTurno();
    if (!lote) {
      cont.innerHTML = ui.vacio('Salidas', `Sube el <b>Listado de Salidas</b> del <b>${f.fechaCorta(T.diaOperativo())}</b> (Ulysses → Informes → favoritos → Salidas → exportar CSV; ej. <code>Listado de Salidas - Wilson Barcelona - ${f.fechaCorta(T.diaOperativo()).replace(/\//g, '')}.csv</code>). Antes del cierre la fecha es <b>tomorrow</b>; después, <b>today</b>.`);
      return;
    }
    if (!lote.filas.length) { cont.innerHTML = ui.vacio('Salidas', 'No hay filas del ' + f.fechaCorta(T.diaOperativo()) + '. Revisa la fecha del listado.'); return; }
    const an = T.calc.salidas;
    const creditos = T.calc.creditos;
    const cuenta = {};
    for (const a of an) if (a.credito) cuenta[a.credito.id] = (cuenta[a.credito.id] || 0) + 1;
    const pend = an.filter((a) => a.r.pendiente > 0.004);
    const folios = an.filter((a) => a.folio.aviso);
    const chipsCredito = Object.entries(config.CREDITO).map(([id, c]) =>
      `<span class="chip credito credito-${c.clase}">${esc(c.etiqueta)} <b>${cuenta[id] || 0}</b></span>`).join('');
    const hechasFra = creditos.filter((c) => T.marcas.facturas.get(c.loc)).length;

    cont.innerHTML = `
      <div class="tab-cab">
        <div>
          <h2>Salidas del ${esc(lote.fecha ? f.etiquetaDia(lote.fecha) : '—')} <span class="cuenta">${ui.plural(an.length, 'habitación', 'habitaciones')}</span></h2>
          <p class="recordatorio">⏰ Antes del cierre la fecha es <b>tomorrow</b>; después, <b>today</b>.</p>
        </div>
        <div class="tab-botones">
          <button type="button" class="btn btn-secundario btn-pequeno" data-act="imprimir" data-variante="salidas-pintada">🖍 Copia pintada</button>
          <button type="button" class="btn btn-secundario btn-pequeno" data-act="imprimir" data-variante="salidas-cocina">🍳 Copia limpia para cocina</button>
          <button type="button" class="btn btn-secundario btn-pequeno" data-act="ir-ancla" data-ancla="creditos">Créditos a cerrar (${creditos.length})</button>
        </div>
      </div>
      <div class="resumen-chips">
        <span class="resumen-titulo">Crédito:</span>${chipsCredito}
        <span class="chip ${pend.length ? 'chip-rojo' : 'chip-verde'}">P.D sin cobrar <b>${pend.length}</b></span>
        <span class="chip ${folios.length ? 'chip-ambar' : 'chip-verde'}">Folios que no cuadran <b>${folios.length}</b></span>
      </div>
      <div class="impr-pintada">
        <h2 class="solo-impresion">Salidas ${esc(lote.fecha ? f.fechaCorta(lote.fecha) : '')} · copia pintada</h2>
        <div class="tabla-scroll">
        <table class="tabla tabla-turno tabla-salidas">
          <thead><tr><th>Hab.</th><th>Huésped</th><th>Tipo · personas</th><th>Pensión</th><th>Canal</th><th>Crédito</th><th>Pago</th><th>Importes</th><th>Alertas y notas</th></tr></thead>
          <tbody>${an.map(filaPintada).join('')}</tbody>
        </table>
        </div>
        <p class="leyenda">Tasa turística por confirmar: el folio se compara con total + ${f.moneda(config.TASA.porPersonaNoche)} × persona × noche (aviso ámbar, nunca exacto).</p>
      </div>
      <div class="impr-cocina solo-impresion">
        <h2>Salidas ${esc(lote.fecha ? f.fechaCorta(lote.fecha) : '')} · cocina</h2>
        <table class="tabla tabla-cocina"><thead><tr><th>Hab.</th><th>Nombre</th><th>Personas</th><th>Pensión</th></tr></thead>
        <tbody>${an.map(filaCocina).join('')}</tbody></table>
      </div>
      <section class="bloque impr-no" id="creditos" aria-labelledby="creditos-titulo">
        <h2 id="creditos-titulo">Créditos a cerrar tras el cierre (§10) <span class="cuenta">${hechasFra} / ${creditos.length} con factura</span></h2>
        ${creditos.length ? `<div class="tabla-scroll"><table class="tabla tabla-turno"><thead><tr><th>Hab.</th><th>Huésped</th><th>Canal</th><th>Importe</th><th>Nº de factura (FO…)</th></tr></thead><tbody>
          ${creditos.map((c) => {
            const fra = T.marcas.facturas.get(c.loc) || '';
            const error = window.RC.reglas.salidas.validarFactura(fra);
            return `<tr><td class="c-hab-num">${esc(c.habitacion)}</td><td>${esc(c.huesped)}</td><td>${ui.chipCredito(c.canal)}</td><td class="importe">${ui.precio(c.importe, c.canal && c.canal.id)}</td>
              <td><input type="text" class="input-fra" data-act="factura" data-loc="${esc(c.loc)}" value="${esc(fra)}" placeholder="FO…" autocomplete="off" spellcheck="false" aria-label="Factura de ${esc(c.huesped)}">
              <span class="fra-error" data-fra-error="${esc(c.loc)}">${error ? esc(error) : ''}</span></td></tr>`;
          }).join('')}</tbody></table></div>` : '<p class="todo-ok">✓ Ninguna salida a crédito.</p>'}
      </section>`;
  }

  function enlazar(T) {
    const cont = document.getElementById('tab-salidas');
    cont.addEventListener('input', (e) => {
      const i = e.target.closest('[data-act="factura"]');
      if (!i) return;
      const v = i.value.trim();
      if (v) T.marcas.facturas.set(i.dataset.loc, v); else T.marcas.facturas.delete(i.dataset.loc);
      const err = cont.querySelector(`[data-fra-error="${CSS.escape(i.dataset.loc)}"]`);
      if (err) err.textContent = window.RC.reglas.salidas.validarFactura(v) || '';
      T.cambioMarcas();
    });
  }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.salidas = { render, enlazar };
})();
