/*
 * Turno de noche · Pestaña Hojas para imprimir: Service, Service By date, Salidas y Arrivals.
 */
(function () {
  'use strict';
  const { hojas, pintar, ui } = window.RC;
  const esc = ui.esc;

  const HOJAS = [
    { id: 'service', nombre: 'Service', informe: 'servicios', listado: 'Listado de Servicios', crear: hojas.service },
    { id: 'servicebydate', nombre: 'Service By date', informe: 'serviciosfecha', listado: 'Listado de Servicios por Fecha', crear: hojas.serviceByDate },
    { id: 'salidas', nombre: 'Salidas', informe: 'salidas', listado: 'Listado de Salidas', crear: hojas.salidas },
    { id: 'arrivals', nombre: 'Arrivals', informe: 'llegadas', listado: 'Listado de Llegadas', crear: hojas.arrivals },
  ];
  let turno = 0;

  function lote(T, def) {
    return def.informe === 'llegadas' ? T.llegadasDelTurno() : T.informes[def.informe];
  }

  async function render(T) {
    const cont = document.getElementById('tab-imprimir');
    // Las hojas son imágenes grandes: solo se pintan con la pestaña abierta.
    if (T.pestanaActiva() !== 'imprimir') { cont.innerHTML = ''; return; }
    const mio = ++turno;
    await pintar.cargarFuentes();
    if (mio !== turno) return;

    const listas = HOJAS.map((def) => {
      const l = lote(T, def);
      return l && l.filas.length ? { def, hoja: def.crear(l) } : { def, hoja: null };
    });
    const hay = listas.some((x) => x.hoja);
    cont.innerHTML = `
      <div class="tab-cab">
        <div>
          <h2>Hojas para imprimir</h2>
          <p class="recordatorio">Salen de los CSV de Ulysses, ya recortadas y ajustadas al A4.</p>
        </div>
        <div class="tab-botones">
          <button type="button" class="btn btn-primario" data-hoja-imprimir="todas"${hay ? '' : ' disabled'}>Imprimir todas</button>
        </div>
      </div>
      <div class="hojas">${listas.map(({ def, hoja }) => `
        <section class="hoja${hoja ? '' : ' hoja-vacia'}" data-hoja="${def.id}">
          <div class="hoja-cab">
            <h3>${esc(def.nombre)}</h3>
            ${hoja ? `<span class="cuenta">${ui.plural(hoja.filas.length, 'fila', 'filas')}</span>
              <button type="button" class="btn btn-secundario btn-pequeno" data-hoja-imprimir="${def.id}">Imprimir</button>
              <button type="button" class="btn btn-secundario btn-pequeno" data-hoja-guardar="${def.id}">Guardar imagen</button>` : ''}
          </div>
          ${hoja ? hoja.avisos.map((a) => `<p class="mensaje mensaje-aviso">${esc(a)}</p>`).join('') + '<div class="hoja-paginas"></div>'
    : `<p class="hoja-falta">Falta el <b>${esc(def.listado)}</b>. <button type="button" class="btn btn-secundario btn-mini" data-act="abrir-carga">Cargar</button></p>`}
        </section>`).join('')}</div>`;

    for (const { def, hoja } of listas) {
      if (!hoja) continue;
      const destino = cont.querySelector(`[data-hoja="${def.id}"] .hoja-paginas`);
      for (const cv of pintar.pintar(hoja)) {
        cv.className = `hoja-pagina hoja-${hoja.orientacion}`;
        cv.setAttribute('role', 'img');
        cv.setAttribute('aria-label', hoja.titulo.join(' '));
        destino.appendChild(cv);
      }
    }
  }

  function guardar(seccion) {
    const paginas = Array.from(seccion.querySelectorAll('canvas'));
    paginas.forEach((cv, i) => cv.toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const nombre = cv.getAttribute('aria-label').replace(/[^\p{L}\d]+/gu, '-');
      a.download = `${nombre}${paginas.length > 1 ? `-${i + 1}` : ''}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png'));
  }

  function enlazar() {
    const cont = document.getElementById('tab-imprimir');
    cont.addEventListener('click', (e) => {
      const imp = e.target.closest('[data-hoja-imprimir]');
      if (imp) {
        const id = imp.dataset.hojaImprimir;
        for (const s of cont.querySelectorAll('.hoja')) s.classList.toggle('hoja-fuera', id !== 'todas' && s.dataset.hoja !== id);
        ui.imprimir('hojas');
        window.addEventListener('afterprint', () => { for (const s of cont.querySelectorAll('.hoja-fuera')) s.classList.remove('hoja-fuera'); }, { once: true });
      }
      const g = e.target.closest('[data-hoja-guardar]');
      if (g) guardar(g.closest('.hoja'));
    });
  }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.imprimir = { render, enlazar };
})();
