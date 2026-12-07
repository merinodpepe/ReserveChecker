/*
 * Turno de noche · Pestaña Mossos: MossSqCleaner aislado en un iframe (mossos/index.html, con su propia CSP).
 * La página principal no se conecta a nada; solo el iframe puede hablar con Photon/Nominatim.
 * Los nombres y habitaciones del In House se le pasan por postMessage SOLO cuando el usuario pulsa el botón.
 */
(function () {
  'use strict';
  const { ui } = window.RC;
  let iframe = null;
  let cargado = false;

  function crearIframe() {
    if (iframe) return;
    iframe = document.createElement('iframe');
    iframe.src = 'mossos/index.html';
    iframe.title = 'Limpiador del txt de Mossos';
    iframe.className = 'mossos-iframe';
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.addEventListener('load', () => { cargado = true; });
    document.getElementById('mossos-marco').appendChild(iframe);
  }

  function render(T) {
    const ih = T.informes.inhouse;
    const b = document.getElementById('btn-mossos-inhouse');
    b.disabled = !ih;
    document.getElementById('mossos-estado').textContent = ih
      ? `${ui.plural(ih.filas.length, 'huésped', 'huéspedes')} en el In House. Se pasan solo habitación y nombre, y solo si pulsas el botón.`
      : 'Sube el Listado de Huéspedes Alojados para poder buscar «desti/.» por habitación.';
  }

  /** Se llama al abrir la pestaña: el iframe se crea la primera vez. */
  function mostrar() { crearIframe(); }

  function enlazar(T) {
    document.getElementById('btn-mossos-inhouse').addEventListener('click', () => {
      const ih = T.informes.inhouse;
      if (!ih) return;
      crearIframe();
      const datos = ih.filas.map((r) => ({ habitacion: r.habitacion, nombre: r.huesped, tokens: r.tokens }));
      const enviar = () => {
        const destino = location.protocol === 'file:' || location.origin === 'null' ? '*' : location.origin;
        iframe.contentWindow.postMessage({ tipo: 'turno-inhouse', huespedes: datos }, destino);
        ui.toast(`Pasados ${datos.length} huéspedes del In House a Mossos`);
      };
      if (cargado) enviar();
      else iframe.addEventListener('load', enviar, { once: true });
    });
  }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.mossos = { render, enlazar, mostrar };
})();
