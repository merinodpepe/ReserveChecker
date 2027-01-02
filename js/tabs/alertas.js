/*
 * Turno de noche · Pestaña «Alertas»: lo que hay que mirar sí o sí, ordenado, con «Solucionado» y enlace a su sitio.
 */
(function () {
  'use strict';
  const { ui, format: f, config } = window.RC;
  const esc = ui.esc;

  const cuando = (a) => {
    if (!a.fecha) return '';
    const hoy = f.isoHoy();
    const verbo = a.sale ? 'Sale' : 'Llega';
    if (a.fecha === hoy) return `${verbo} hoy`;
    if (a.fecha === ui.sumarDias(hoy, 1)) return `${verbo} mañana`;
    return `${verbo} el ${f.fechaCorta(a.fecha).slice(0, 5)}`;
  };
  const copiar = (texto, etiqueta, clase) => `<button type="button" class="loc ${clase || ''}" data-act="copiar" data-texto="${esc(texto)}" title="Copiar ${esc(etiqueta)}"><span>${esc(clase === 'loc-enlace' ? 'Enlace' : texto)}</span> <span aria-hidden="true">⧉</span></button>`;

  function botones(T, id) {
    const estado = T.estadoAlerta(id);
    const boton = (valor, texto) => `<button type="button" class="btn btn-secundario btn-mini" data-act="gestionar-alerta" data-id="${esc(id)}" data-estado="${valor}">${texto}</button>`;
    if (estado === 'no-solucionable') return `<span class="sub">No solucionable ${boton('', 'Reabrir')}</span>`;
    return estado ? ui.botonSolucionado(id) : `<span class="al-enlaces">${ui.botonSolucionado(id)}${boton('no-solucionable', 'No solucionable')}</span>`;
  }

  function item(T, a, resuelta) {
    const url = a.loc && config.enlaceUlysses(a.loc);
    return `<li class="al-item${resuelta ? ' es-resuelta' : ''}">
      <div class="al-cab"><b class="al-tipo">${esc(a.titulo)}</b>${a.fecha ? `<span class="al-cuando">${esc(cuando(a))}</span>` : ''}</div>
      <p class="al-quien"><strong>${esc(a.quien || '(sin nombre)')}</strong>${a.hab ? ` · hab. ${esc(a.hab)}` : ''}</p>
      <p class="al-texto">${ui.importes(esc(a.texto))}</p>
      <div class="al-pie">
        ${botones(T, a.id)}
        <span class="al-enlaces">${a.loc ? copiar(a.loc, 'localizador') : ''}${url ? copiar(url, 'el enlace de Ulysses', 'loc-enlace') : ''}${a.ref ? copiar(a.ref, 'la referencia del canal', 'loc-ref') : ''}
        <button type="button" class="btn btn-secundario btn-mini" data-act="ir" data-tab="${a.tab}"${a.modo ? ` data-modo="${a.modo}"` : ''}${a.ancla ? ` data-ancla="${esc(a.ancla)}"` : ''}>Ir →</button></span>
      </div>
    </li>`;
  }

  function render(T) {
    const cont = document.getElementById('tab-alertas');
    const { lista, sinComprobar } = T.calc.alertas;
    const pendientes = lista.filter((a) => !T.estadoAlerta(a.id));
    const resueltas = lista.filter((a) => T.estadoAlerta(a.id));
    const hayDatos = ['summary', 'estancia', 'llegadas', 'salidas', 'inhouse', 'siteminder', 'smrooms'].some((id) => T.hayInforme(id));
    if (!hayDatos) {
      cont.innerHTML = ui.vacio('Alertas', 'Carga los informes y aquí sale lo que hay que mirar sí o sí.');
      return;
    }
    const haySM = T.hayInforme('siteminder') || T.hayInforme('smrooms');
    // Lo que no se ha podido comprobar se dice: que no salga nada no significa que esté bien.
    const falta = [];
    if (!haySM) falta.push('Sin informe de SiteMinder: no se comprueba si falta alguna reserva en Ulysses.');
    else if (!T.hayInforme('llegadas')) falta.push('Sin Listado de Llegadas: no se comprueba qué llegadas de SiteMinder faltan en Ulysses.');
    else if (sinComprobar.length) falta.push(`Sin Listado de Llegadas del ${sinComprobar.map((x) => f.fechaCorta(x).slice(0, 5)).join(', ')}: esas llegadas de SiteMinder no se comprueban.`);
    if (!T.hayInforme('salidas')) falta.push('Sin Listado de Salidas: faltan los pendientes de cobro de las salidas.');
    if (!T.hayInforme('inhouse')) falta.push('Sin Huéspedes Alojados: falta el room rack.');
    cont.innerHTML = `
      <div class="tab-cab"><h2>Alertas <span class="cuenta">${ui.plural(pendientes.length, 'pendiente', 'pendientes')}</span></h2></div>
      ${falta.length ? `<ul class="al-falta">${falta.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${pendientes.length ? `<ul class="al-lista">${pendientes.map((a) => item(T, a, false)).join('')}</ul>`
    : `<p class="todo-ok">✓ ${resueltas.length ? 'Todas gestionadas.' : 'Ninguna alerta con los informes subidos.'}</p>`}
      ${resueltas.length ? `<details class="al-resueltas"><summary>${ui.plural(resueltas.length, 'gestionada', 'gestionadas')}</summary><ul class="al-lista">${resueltas.map((a) => item(T, a, true)).join('')}</ul></details>` : ''}`;
  }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.alertas = { render, botones };
})();
