/*
 * Turno de noche · Pestaña Nota para el jefe de mañana.
 */
(function () {
  'use strict';
  const { ui } = window.RC;
  const esc = ui.esc;

  function render(T) {
    const cont = document.getElementById('tab-nota');
    const n = T.calc.nota;
    const activo = document.activeElement && document.activeElement.id === 'nota-obs';
    cont.innerHTML = `
      <div class="tab-cab">
        <h2>Nota para el jefe de mañana <span class="cuenta">${ui.plural(n.total, 'pendiente', 'pendientes')}</span></h2>
        <div class="tab-botones">
          <button type="button" class="btn btn-primario btn-pequeno" data-act="copiar-nota">Copiar</button>
          <button type="button" class="btn btn-secundario btn-pequeno" data-act="imprimir" data-variante="nota">Imprimir</button>
        </div>
      </div>
      <p class="sub impr-no">Se genera sola con lo pendiente de las otras pestañas. Las marcas (depósitos, checklist…) se actualizan al momento.</p>
      <div class="nota">
        ${n.secciones.length ? n.secciones.map((s) => `<section class="nota-sec"><h3>${esc(s.titulo)} <span class="cuenta">${s.lineas.length}</span></h3>
          <ul>${s.lineas.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>`).join('') : '<p class="todo-ok">✓ Sin pendientes.</p>'}
        <section class="nota-sec">
          <h3><label for="nota-obs">Observaciones</label></h3>
          <textarea id="nota-obs" rows="5" placeholder="Cashier Posting / Summary que no cuadra, incidencias, recados…">${esc(T.marcas.observaciones)}</textarea>
          <p class="nota-obs-impresa solo-impresion">${esc(T.marcas.observaciones).replace(/\n/g, '<br>')}</p>
        </section>
      </div>`;
    if (activo) {
      const t = cont.querySelector('#nota-obs');
      t.focus();
      t.setSelectionRange(t.value.length, t.value.length);
    }
  }

  function enlazar(T) {
    const cont = document.getElementById('tab-nota');
    cont.addEventListener('input', (e) => {
      if (e.target.id !== 'nota-obs') return;
      T.marcas.observaciones = e.target.value;
      T.recalcularNota();
    });
    cont.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="copiar-nota"]')) ui.copiar(T.calc.nota.texto, 'Nota copiada');
    });
  }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.nota = { render, enlazar };
})();
