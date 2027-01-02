/*
 * Turno de noche · Pestaña «Cancelaciones y modificaciones»: con qué reserva se grapa cada hoja y dónde está.
 */
(function () {
  'use strict';
  const RC = window.RC;
  const { format: f, ui } = RC;
  const esc = ui.esc;

  const vista = { buscar: '' };
  let grapadas = new Set(); // por referencia; main.js las guarda en la pestaña

  const dm = (iso) => (iso ? f.fechaCorta(iso).slice(0, 5) : '¿?');
  const momento = (m) => (m ? `${dm(m.slice(0, 10))}${m.length > 10 ? ` ${m.slice(11, 16)}` : ''}` : '');

  /** Dónde está la hoja de una reserva: pila de la bandeja (si entró hoy) o carpetero. */
  function donde(r) {
    if (!r.entrada) return { clase: 'nose', titulo: 'No sé cuándo entró', sub: 'Sube el informe de habitaciones de SiteMinder' };
    if (!r.hoy) {
      // Se archiva por día de llegada. Los informes solo traen la llegada de ahora, no la de antes de modificarla.
      return {
        clase: 'carpetero', titulo: r.llegada ? `Carpetero: ${f.etiquetaDia(r.llegada)}` : 'Carpetero',
        sub: r.estado === 'modified' ? 'Día de llegada. Si la cambiaron, puede estar en el día antiguo' : 'Día de llegada',
      };
    }
    const s = r.locBase ? RC.reservasTab.sitio(r.locBase) : null;
    if (s && s.mes) return { clase: 'pila', titulo: `Montón de ${f.etiquetaMes(s.mes)}: nº ${s.n} de ${s.total}`, sub: 'Ya la ordenaste por mes' };
    if (s && s.sinPapel) return { clase: 'nose', titulo: 'No hay papel', sub: 'La marcaste en Reservas del día' };
    if (s && s.separada) return { clase: 'pila', titulo: 'Separadas', sub: 'La sacaste del pilón' };
    if (s && s.enCasa) return { clase: 'pila', titulo: 'In house', sub: `Entró ${momento(r.entrada)}` };
    if (s && s.n) return { clase: 'pila', titulo: `Pila: nº ${s.n} de ${s.total}`, sub: `Hacia el ${s.zona} · entró ${momento(r.entrada)}` };
    return {
      clase: 'pila', titulo: 'Pila de hoy',
      sub: `Entró ${momento(r.entrada)}${RC.reservasTab.reservas().length ? ' · no sale en el summary' : ' · sube el summary para saber el puesto'}`,
    };
  }
  const htmlDonde = (r) => {
    const d = donde(r);
    return `<div class="pj-donde pj-${d.clase}"><b>${esc(d.titulo)}</b><span class="sub">${esc(d.sub)}</span></div>`;
  };

  function htmlReserva(r) {
    const ref = `<button type="button" class="loc" data-act="copiar" data-texto="${esc(r.ref)}" title="Copiar la referencia">${esc(r.ref)} <span aria-hidden="true">⧉</span></button>`;
    return `<b class="titular">${esc(r.nombres[0])}</b>${r.nombres.length > 1 ? ` <span class="sub">(+${r.nombres.length - 1})</span>` : ''}
      <span class="sub">${esc(r.canal)} · ${dm(r.llegada)} → ${dm(r.salida)}${r.total === null ? '' : ` · ${ui.precio(r.total, r.canalId)}`}</span>
      <span class="pj-ref">${ref}${r.locBase && r.locBase !== r.ref ? ` <span class="sub">${esc(r.locBase)}</span>` : ''}</span>`;
  }

  function htmlItem(it) {
    const hecha = grapadas.has(it.ref);
    const cuando = it.cuando ? ` ${momento(it.cuando)}` : '';
    const chip = it.tipo === 'cancelacion'
      ? `<span class="chip chip-sm chip-rojo">Cancelación${cuando}</span>`
      : `<span class="chip chip-sm chip-ambar">Modificación${cuando}</span>`;
    const otras = it.probables.map((p) => `<div class="pj-otra"><div class="pj-datos"><span class="pj-probable">Probable: rehecha como</span> ${htmlReserva(p)}</div>${htmlDonde(p)}</div>`).join('');
    return `<li class="pj-item${hecha ? ' es-revisada' : ''}">
      <label class="pj-ok"><input type="checkbox" data-act="grapada" data-ref="${esc(it.ref)}"${hecha ? ' checked' : ''}><span>Grapada</span></label>
      <div class="pj-fila"><div class="pj-datos">${chip} ${htmlReserva(it)}</div>${htmlDonde(it)}</div>
      ${otras}</li>`;
  }

  const texto = (it) => f.clave([it].concat(it.probables).map((r) => `${r.ref} ${r.locBase || ''} ${r.nombres.join(' ')}`).join(' '));

  function seccion(titulo, ayuda, items) {
    if (!items.length) return '';
    return `<section class="bloque"><h3>${titulo} <span class="cuenta">${items.length}</span></h3><p class="sub">${ayuda}</p><ul class="pj-lista">${items.map(htmlItem).join('')}</ul></section>`;
  }

  function renderLista(T) {
    const { items } = T.calc.parejas;
    const q = f.clave(vista.buscar);
    const lista = q ? items.filter((it) => texto(it).includes(q)) : items;
    if (!lista.length) return `<p class="todo-ok">${q ? 'Nada con esa búsqueda.' : '✓ No hay cancelaciones ni modificaciones en los informes subidos.'}</p>`;
    return seccion('Por referencia', 'Se grapa con la reserva de la misma referencia.', lista.filter((it) => !it.probables.length))
      + seccion('Rehechas con otra referencia (probable)', 'Mismo nombre y fechas parecidas: compruébalo antes de grapar.', lista.filter((it) => it.probables.length));
  }

  function render(T) {
    const cont = document.getElementById('tab-parejas');
    if (!T.informes.siteminder.length && !T.informes.smrooms.length && !T.reservas().length) {
      cont.innerHTML = ui.vacio('Cancelaciones y modificaciones', 'Sube los dos informes de <b>SiteMinder</b> (reservas y habitaciones) y el <b>summary de Ulysses</b> de hoy.');
      return;
    }
    const sinHoras = !T.informes.smrooms.length;
    cont.innerHTML = `<div class="tab-cab">
        <input type="search" id="pj-buscar" class="pj-buscar" placeholder="Nombre o referencia de la hoja" aria-label="Buscar" value="${esc(vista.buscar)}">
        <span class="sub">«Hoy» = entrado desde el ${dm(T.calc.parejas.desde)}. Las hojas de cancelación y modificación no cuentan en la pila.</span>
      </div>
      ${sinHoras ? '<p class="mensaje mensaje-aviso">Falta el informe de habitaciones de SiteMinder: sin él no sé cuándo entró ni se canceló cada una.</p>' : ''}
      <div id="pj-lista">${renderLista(T)}</div>`;
  }

  function enlazar(T) {
    const cont = document.getElementById('tab-parejas');
    cont.addEventListener('input', (e) => {
      if (e.target.id !== 'pj-buscar') return;
      vista.buscar = e.target.value.trim();
      document.getElementById('pj-lista').innerHTML = renderLista(T);
    });
    cont.addEventListener('change', (e) => {
      const c = e.target;
      if (c.dataset.act !== 'grapada') return;
      if (c.checked) grapadas.add(c.dataset.ref); else grapadas.delete(c.dataset.ref);
      c.closest('.pj-item').classList.toggle('es-revisada', c.checked);
    });
  }

  function borrar() { vista.buscar = ''; }
  const marcas = () => Array.from(grapadas);
  function restaurarMarcas(m) { grapadas = new Set(m); }

  RC.tabs = RC.tabs || {};
  RC.tabs.parejas = { render, enlazar, borrar, marcas, restaurarMarcas };
})();
