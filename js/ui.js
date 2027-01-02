/*
 * Turno de noche · Piezas de interfaz compartidas por las pestañas (sin estado).
 */
(function () {
  'use strict';
  const { format: f } = window.RC;
  const esc = f.escapeHtml;
  const $ = (sel, raiz) => (raiz || document).querySelector(sel);

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('visible'), 2800);
  }

  /** «También puede estar como…»: las otras formas del nombre, para copiar. «atributos» decide quién atiende el clic. */
  function otrosNombres(alternativas, atributos) {
    if (!alternativas.length) return '';
    const boton = (n) => `<button type="button" class="loc loc-nombre" ${(atributos || ((t) => `data-act="copiar" data-texto="${esc(t)}"`))(n)} title="Copiar este nombre"><span>${esc(n)}</span> <span aria-hidden="true">⧉</span></button>`;
    return `<p class="otros-nombres"><span>También puede estar como:</span> ${alternativas.slice(0, 4).map(boton).join(' ')}</p>`;
  }

  async function copiar(texto, aviso) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(texto);
      } else {
        const ta = document.createElement('textarea');
        ta.value = texto;
        ta.setAttribute('readonly', '');
        ta.className = 'fuera';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toast(aviso || `Copiado: ${texto}`);
    } catch (e) {
      toast('No se pudo copiar');
    }
  }

  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  function sumarDias(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  }

  /** Color de crédito del canal (Expedia, HB, Corte Inglés) para «CR» y «Girar»; '' en el resto. */
  const claseCR = (canal) => (canal && ['expedia', 'hotelbeds', 'corteingles'].includes(canal.id) ? ` cr-${canal.id}` : '');

  /** Un precio, grande. En Hotelbeds salen los dos: el normal y con el 18 % quitado. */
  function precio(total, canalId, totalSM) {
    const grande = (n) => `<b class="precio-v">${f.moneda(n)}</b>`;
    const hb = f.hotelbeds(total, canalId, totalSM);
    return hb ? `<span class="precios">${grande(hb.normal)} <span class="precio-hb">−18 % ${grande(hb.rebajado)}</span></span>` : grande(total);
  }

  /** En un texto ya escapado, los importes en grande. */
  const importes = (html) => html.replace(/−?\d{1,3}(?:\.\d{3})*,\d{2} €/g, '<b class="precio-v">$&</b>');

  /** Chip grande de forma de pago (BKT / P.D / DINERS / CR / ?). */
  function chipPago(pago, grande, canal) {
    const titulo = pago.motivos.length ? pago.motivos.join(' · ') : (pago.pista || 'Sin señal de pago');
    return `<span class="fp fp-${esc(pago.nivel)}${pago.nivel === 'cr' ? claseCR(canal) : ''}${grande ? ' fp-grande' : ''}" title="${esc(titulo)}">${esc(pago.texto)}</span>`;
  }

  function chipCanal(canal) {
    const texto = canal.id === 'empresa' ? `<span class="canal-tipo">Empresa</span> ${esc(canal.etiqueta)}` : esc(canal.etiqueta);
    return `<span class="chip canal canal-${esc(canal.clase)}"${canal.nombre ? ` title="${esc(canal.nombre)}"` : ''}>${texto}</span>`;
  }

  function chipCredito(credito) {
    if (!credito) return '';
    return `<span class="chip credito credito-${esc(credito.clase)}">${esc(credito.etiqueta)}</span>`;
  }

  const chipNoRef = (si) => (si ? '<span class="chip chip-noref">No ref</span>' : '');
  const chipDes = (si) => (si ? '<span class="chip chip-des" title="Desayuno incluido">Des+</span>' : '');

  /** «✓ Solucionado» de un aviso importante; con el aviso ya solucionado, cómo deshacerlo. Lo gestiona main.js. */
  function botonSolucionado(id) {
    return window.RC.turno.estadoAlerta(id)
      ? `<span class="solucionado">✓ Solucionado <button type="button" class="btn-deshacer" data-act="reabrir" data-id="${esc(id)}">Deshacer</button></span>`
      : `<button type="button" class="btn-solucionado" data-act="solucionar" data-id="${esc(id)}">✓ Solucionado</button>`;
  }

  /** Lista de avisos/alertas [{nivel, texto}]. */
  function listaAlertas(lista) {
    if (!lista || !lista.length) return '';
    return `<ul class="alertas">${lista.map((a) => `<li class="alerta alerta-${esc(a.nivel)}"><span class="alerta-texto">${importes(esc(a.texto))}</span></li>`).join('')}</ul>`;
  }

  function personas(r) {
    const partes = [r.sinPersonas ? '<b>¿?</b> ad.' : `<b>${r.adultos}</b> ad.`];
    if (r.juniors) partes.push(`<b>${r.juniors}</b> jun.`);
    if (r.ninos) partes.push(`<b>${r.ninos}</b> niñ.`);
    if (r.infantes) partes.push(`<b>${r.infantes}</b> inf.`);
    return `<span class="personas-corto">${partes.join(' + ')}</span>`;
  }

  /** Mensaje de pestaña vacía con botón para cargar. */
  function vacio(titulo, texto) {
    return `<div class="tab-vacia"><h2>${esc(titulo)}</h2><p>${texto}</p>
      <button type="button" class="btn btn-primario" data-act="abrir-carga">Cargar informes</button></div>`;
  }

  /** Imprime con una variante (body[data-imprimir]) y la quita al terminar. */
  function imprimir(variante) {
    document.body.dataset.imprimir = variante || '';
    const quitar = () => { delete document.body.dataset.imprimir; window.removeEventListener('afterprint', quitar); };
    window.addEventListener('afterprint', quitar);
    window.print();
    setTimeout(quitar, 1500);
  }

  const idSeguro = (s) => String(s).replace(/[^\w-]/g, '_');

  window.RC.ui = {
    $, esc, toast, copiar, otrosNombres, plural, sumarDias, chipPago, claseCR, chipCanal, chipCredito, chipNoRef, chipDes, listaAlertas, botonSolucionado,
    precio, importes, personas, vacio, imprimir, idSeguro,
  };
})();
