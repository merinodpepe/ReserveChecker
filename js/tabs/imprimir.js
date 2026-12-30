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
    { id: 'salidas', nombre: 'Salidas', informe: 'salidas', listado: 'Listado de Salidas', crear: hojas.salidas, gira: true },
    { id: 'arrivals', nombre: 'Arrivals', informe: 'llegadas', listado: 'Listado de Llegadas', crear: hojas.arrivals, gira: true },
  ];

  // Vertical u horizontal: lo elegido en Salidas y Arrivals se recuerda en este ordenador.
  const CLAVE = 'turno.hojas';
  const ORIENTACIONES = ['vertical', 'horizontal'];
  let elegidas = {};
  try { elegidas = JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { /* sin almacenamiento */ }
  let ultimoT = null;

  function crear(def, l) {
    const hoja = def.crear(l);
    if (def.gira && ORIENTACIONES.includes(elegidas[def.id])) hoja.orientacion = elegidas[def.id];
    return hoja;
  }

  const botonesGiro = (def, hoja) => (def.gira ? `<span class="hoja-giro" role="group" aria-label="Orientación de ${esc(def.nombre)}">${ORIENTACIONES.map((o) => `
              <button type="button" data-hoja-girar="${def.id}" data-orientacion="${o}" aria-pressed="${hoja.orientacion === o}">${o === 'vertical' ? 'Vertical' : 'Horizontal'}</button>`).join('')}</span>` : '');

  function lote(T, def) {
    if (def.informe === 'llegadas') return T.llegadasDelTurno();
    if (def.informe === 'salidas') return T.salidasDelTurno();
    const l = T.informes[def.informe];
    return def.informe === 'servicios' && l ? Object.assign({}, l, { fecha: T.diaOperativo(), filas: l.filas.filter((r) => r.fecha === T.diaOperativo()) }) : l;
  }

  function render(T) {
    ultimoT = T;
    const cont = document.getElementById('tab-imprimir');
    // Las hojas son imágenes grandes: solo se pintan con la pestaña abierta.
    if (T.pestanaActiva() !== 'imprimir') { cont.innerHTML = ''; return; }

    const listas = HOJAS.map((def) => {
      const l = lote(T, def);
      return l && l.filas.length ? { def, hoja: crear(def, l) } : { def, hoja: null };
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
              ${botonesGiro(def, hoja)}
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

  // El PNG del navegador no dice su tamaño real: con esto Paint y Word saben que son 300 ppp, o sea, un A4 justo.
  const PPP_300 = new Uint8Array([0, 0, 0, 9, 112, 72, 89, 115, 0, 0, 46, 35, 0, 0, 46, 35, 1, 120, 165, 63, 118]);
  const FIN_CABECERA_PNG = 33;
  const conTamano = (blob) => new Blob([blob.slice(0, FIN_CABECERA_PNG), PPP_300, blob.slice(FIN_CABECERA_PNG)], { type: 'image/png' });

  function guardar(seccion) {
    const paginas = Array.from(seccion.querySelectorAll('canvas'));
    paginas.forEach((cv, i) => cv.toBlob((blob) => {
      const url = URL.createObjectURL(conTamano(blob));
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
      const giro = e.target.closest('[data-hoja-girar]');
      if (giro) {
        const { hojaGirar: id, orientacion } = giro.dataset;
        elegidas[id] = orientacion;
        try { localStorage.setItem(CLAVE, JSON.stringify(elegidas)); } catch (err) { /* sin almacenamiento */ }
        render(ultimoT);
        cont.querySelector(`[data-hoja-girar="${id}"][data-orientacion="${orientacion}"]`).focus();
      }
      const g = e.target.closest('[data-hoja-guardar]');
      if (g) guardar(g.closest('.hoja'));
    });
  }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.imprimir = { render, enlazar };
})();
