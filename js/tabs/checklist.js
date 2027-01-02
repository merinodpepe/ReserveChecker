/*
 * Turno de noche · Pestaña «Guía del turno»: solo los pasos de la checklist que la web automatiza, en orden,
 * cada uno con lo raro que ha encontrado (rojo/ámbar) o «todo normal». Lo demás de la checklist no se muestra.
 */
(function () {
  'use strict';
  const { ui, checklistDatos: D, config, format: f } = window.RC;
  const esc = ui.esc;
  const NOMBRE_INFORME = { summary: 'Summary', salidas: 'Salidas', inhouse: 'In House', llegadas: 'Llegadas', siteminder: 'SiteMinder' };
  const MAX = 5;
  const MAX_MOVIL = 5; // fichas visibles en móvil antes de «Ver todas»
  let todasLasFichas = false;

  const hab = (r) => (r.habitacion ? `${r.habitacion}` : 'sin hab.');
  const aviso = (nivel, texto, id) => ({ nivel, texto, id });

  /** Primer paso sin marcar. */
  function pasoActual(T) {
    return D.todosLosPasos().find((p) => !T.marcas.checklist.has(p.id)) || null;
  }

  /** Lo raro de cada paso, sacado de los cálculos de las pestañas. */
  function avisosDe(p, T) {
    const c = T.calc;
    const out = [];
    let progreso = '';
    switch (p.id) {
      case 'g-reservas': {
        const rt = window.RC.reservasTab;
        if (rt) { const pr = rt.progreso(); progreso = `Revisadas ${pr.revisadas}/${pr.total}`; }
        break;
      }
      case 'g-cruce':
        if (c.cruce && c.cruce.hay) {
          for (const x of c.cruce.items) if (x.nivel !== 'verde') out.push(aviso(x.nivel, `Cruce SiteMinder · ${x.g.huesped} (${x.ref}): ${x.avisos[0].texto}`));
          for (const x of c.cruce.soloSM) if (x.nivel !== 'gris' && !T.alertaGestionada('falta', x.e.ref)) out.push(aviso(x.nivel, `Cruce SiteMinder · ${x.e.titular} (${x.ref}): ${x.texto}`, x.nivel === 'rojo' ? `falta|${x.e.ref}` : ''));
          for (const x of c.cruce.soloUlysses) if (x.nivel !== 'gris') out.push(aviso(x.nivel, `Cruce SiteMinder · ${x.g.huesped} (${x.g.locBase}): ${x.texto}`));
        }
        break;
      case 'g-salidas':
        for (const a of c.salidas || []) {
          for (const x of a.alertas) {
            if (x.id === 'pendiente' && !T.alertaGestionada('pendiente', a.r.loc)) out.push(aviso('rojo', `${hab(a.r)} · ${a.r.huesped}: ${x.texto}`));
            else if (x.id === 'folio' || x.id === 'folio0') out.push(aviso('ambar', `${hab(a.r)} · ${a.r.huesped}: ${x.texto}`));
          }
        }
        break;
      case 'g-roomrack': {
        const rr = c.roomrack || [];
        for (const a of rr) for (const x of a.avisos) {
          if ((x.nivel === 'rojo' || x.id === 'pagoDesconocido' || x.id === 'fechas') && !T.alertaGestionada(x.id === 'pendiente' ? 'pendiente' : 'otra|' + (x.id || 'roomrack'), a.r.loc)) out.push(aviso(x.nivel === 'rojo' ? 'rojo' : 'ambar', `${hab(a.r)} · ${a.r.huesped}: ${x.id === 'pagoDesconocido' ? 'forma de pago «?»' : x.texto}`));
        }
        if (rr.length) progreso = `Welcomes ${rr.filter((a) => T.marcas.welcome.has(a.r.loc)).length}/${rr.length}`;
        break;
      }
      case 'g-siteminder':
        for (const d of (c.comparacion && c.comparacion.fechas) || []) {
          const dia = f.etiquetaDia ? f.etiquetaDia(d.fecha) : d.fecha;
          d.faltanEnUlysses.filter((x) => !T.alertaGestionada('falta', x.sm.ref)).forEach((x) => out.push(aviso('rojo', `${dia}: ${x.sm.titular} (${x.sm.canalSM}, ${f.precioTexto(x.sm.total, x.sm.canalId)}) está en SiteMinder y no en Ulysses`, `falta|${x.sm.ref}`)));
          d.canceladas.filter((x) => x.activaEnUlysses && !T.alertaGestionada('cancelada', x.g.locBase)).forEach((x) => out.push(aviso('rojo', `${dia}: ${x.sm.titular} cancelada en SiteMinder pero activa en Ulysses`)));
          d.coinciden.concat(d.modificadas).filter((x) => x.precio.distinto && !T.alertaGestionada('precio', x.g.locBase)).forEach((x) => out.push(aviso('rojo', `${dia}: ${x.sm.titular} con precio distinto`)));
          if (d.faltanEnSiteMinder.length) out.push(aviso('ambar', `${dia}: ${ui.plural(d.faltanEnSiteMinder.length, 'reserva', 'reservas')} de Ulysses sin SiteMinder (manuales o sin canal)`));
          const mod = d.modificadas.filter((x) => !x.precio.distinto).length;
          if (mod) out.push(aviso('ambar', `${dia}: ${ui.plural(mod, 'modificación', 'modificaciones')}: mirar su email`));
        }
        break;
      case 'g-arrivals': {
        const an = c.arrivals || [];
        an.filter((a) => a.especialSinAsignar && !T.alertaGestionada('sinAsignar', a.r.loc)).forEach((a) => out.push(aviso('rojo', `${a.r.huesped}: ${a.r.productoNombre || a.r.producto} sin asignar`, `sinAsignar|${a.r.loc}`)));
        an.filter((a) => a.twin1 && !T.alertaGestionada('twin', a.r.loc)).forEach((a) => out.push(aviso('ambar', `${a.r.huesped}: Twin con 1 persona`)));
        const deps = an.filter((a) => a.deposito);
        const depPend = deps.filter((a) => !T.marcas.depositos.has(a.r.loc)).length;
        if (depPend) out.push(aviso('ambar', `${ui.plural(depPend, 'depósito', 'depósitos')} sin marcar`));
        if (an.length) progreso = `Tick ${an.filter((a) => T.marcas.ticks.has(a.r.loc)).length}/${an.length}`;
        break;
      }
      case 'g-creditos': {
        const cr = c.creditos || [];
        const sinFra = cr.filter((x) => !T.marcas.facturas.get(x.loc)).length;
        const malas = cr.filter((x) => window.RC.reglas.salidas.validarFactura(T.marcas.facturas.get(x.loc))).length;
        if (malas) out.push(aviso('rojo', `${ui.plural(malas, 'FRA', 'FRA')} que no empieza por FO`));
        if (cr.length) progreso = `FRA ${cr.length - sinFra}/${cr.length}`;
        break;
      }
      case 'g-nota':
        if (c.nota && c.nota.total) progreso = `${ui.plural(c.nota.total, 'pendiente', 'pendientes')}`;
        break;
      default:
    }
    out.sort((x, y) => (x.nivel === 'rojo' ? 0 : 1) - (y.nivel === 'rojo' ? 0 : 1));
    return { avisos: out, progreso };
  }

  /** §3: cada reserva sin revisar con todos sus datos, para apuntarla en la hoja. Al marcarla desaparece. */
  function fichasReservas(T) {
    const rt = window.RC.reservasTab;
    const lista = rt ? rt.pendientes() : [];
    if (!lista.length) return '<p class="guia-ok">✓ Todas revisadas</p>';
    const item = (r) => `<li class="ficha-item">
      <label class="fi-check"><input type="checkbox" data-act="reserva-revisada" data-loc="${esc(r.loc)}" aria-label="Revisada ${esc(r.titular)}"> Revisada</label>
      ${rt.htmlFicha(r)}
      ${rt.htmlHallada(r)}</li>`;
    // Las creadas desde el día anterior al turno van delante; las más antiguas, plegadas.
    const desde = T.dia ? ui.sumarDias(T.dia, -1) : '';
    const recientes = desde ? lista.filter((r) => (r.creacion || '') >= desde) : lista;
    const antiguas = desde ? lista.filter((r) => (r.creacion || '') < desde) : [];
    const mas = recientes.length > MAX_MOVIL
      ? `<button type="button" class="btn btn-secundario fichas-mas" data-act="ver-fichas" aria-expanded="${todasLasFichas}">${todasLasFichas ? 'Ver menos' : `Ver las ${recientes.length} (quedan ${recientes.length - MAX_MOVIL} más)`}</button>` : '';
    return `<ul class="fichas${todasLasFichas ? '' : ' fichas-cortas'}">${recientes.map(item).join('')}</ul>
      ${mas}
      ${antiguas.length ? `<details class="fichas-antiguas"><summary>${ui.plural(antiguas.length, 'reserva', 'reservas')} creada${antiguas.length === 1 ? '' : 's'} antes del ${esc(f.fechaCorta(desde))}</summary><ul class="fichas">${antiguas.map(item).join('')}</ul></details>` : ''}`;
  }

  function render(T) {
    const pasos = D.todosLosPasos();
    const hechos = pasos.filter((p) => T.marcas.checklist.has(p.id)).length;
    const pct = Math.round((hechos / pasos.length) * 100);
    const actual = pasoActual(T);
    document.getElementById('ck-progreso').innerHTML = `<span class="progreso-txt">Hechos <b>${hechos}</b> / ${pasos.length}</span>
      <span class="barra" role="progressbar" aria-label="Pasos hechos" aria-valuemin="0" aria-valuemax="${pasos.length}" aria-valuenow="${hechos}"><span class="barra-relleno w-${Math.round(pct / 5) * 5}"></span></span>`;

    document.getElementById('checklist').innerHTML = pasos.map((p) => {
      const hecho = T.marcas.checklist.has(p.id);
      const faltan = (p.informes || []).filter((id) => !T.hayInforme(id));
      const { avisos, progreso } = faltan.length ? { avisos: [], progreso: '' } : avisosDe(p, T);
      const rojos = avisos.filter((a) => a.nivel === 'rojo').length;
      let estado;
      if (faltan.length) estado = `<p class="guia-falta">Falta: ${faltan.map((id) => esc(NOMBRE_INFORME[id])).join(', ')} · <button type="button" class="btn-enlace" data-act="abrir-carga">cargar</button></p>`;
      else if (avisos.length) {
        const vis = avisos.slice(0, MAX);
        estado = `<ul class="guia-avisos">${vis.map((a) => `<li class="ga-${a.nivel}">${ui.importes(esc(a.texto))}${a.id ? ` ${ui.botonSolucionado(a.id)}` : ''}</li>`).join('')}${avisos.length > MAX ? `<li class="ga-mas">y ${avisos.length - MAX} más en la pestaña</li>` : ''}</ul>`;
      } else if (p.id === 'g-reservas') estado = fichasReservas(T);
      else estado = p.id === 'g-mossos' || p.id === 'g-nota' ? '' : '<p class="guia-ok">✓ Nada raro</p>';
      const clase = ['guia-paso', hecho ? 'hecho' : '', actual && actual.id === p.id ? 'actual' : '', rojos ? 'con-rojo' : avisos.length ? 'con-ambar' : ''].filter(Boolean).join(' ');
      return `<li class="${clase}" id="paso-${p.id}">
        <div class="guia-cab">
          <label><input type="checkbox" data-act="paso" data-id="${p.id}"${hecho ? ' checked' : ''} aria-label="Hecho: ${esc(p.titulo)}">
            <span class="guia-sec">${esc(p.seccion)}</span><span class="ck-texto">${esc(p.titulo)}</span></label>
          ${progreso ? `<span class="guia-prog">${esc(progreso)}</span>` : ''}
          <button type="button" class="btn ${actual && actual.id === p.id ? 'btn-primario' : 'btn-secundario'} btn-mini" data-act="ir" data-tab="${p.pestana}"${p.ancla ? ` data-ancla="${p.ancla}"` : ''}${p.modo ? ` data-modo="${p.modo}"` : ''}>Ir →</button>
        </div>
        ${p.nota && !hecho ? `<p class="ck-nota">⏰ ${esc(p.nota)}</p>` : ''}
        ${hecho ? '' : estado}
      </li>`;
    }).join('');
    renderProximoAviso();
  }

  function renderProximoAviso() {
    const ahora = new Date();
    const min = ahora.getHours() * 60 + ahora.getMinutes();
    let mejor = null;
    for (const a of config.AVISOS_HORA) {
      const [h, m] = a.hora.split(':').map(Number);
      const falta = (h * 60 + m - min + 1440) % 1440;
      if (!mejor || falta < mejor.falta) mejor = { a, falta };
    }
    const el = document.getElementById('proximo-aviso');
    if (!mejor || !el) return;
    const h = Math.floor(mejor.falta / 60);
    const m = mejor.falta % 60;
    el.textContent = `⏰ Próximo aviso: ${mejor.a.hora} · ${mejor.a.titulo} (en ${h ? `${h} h ` : ''}${m} min)`;
  }

  function enlazar(T) {
    document.getElementById('checklist').addEventListener('click', (e) => {
      const h = e.target.closest('[data-act="hallada"]');
      if (h) {
        window.RC.reservasTab.marcarHallada(h.dataset.loc, h.dataset.valor);
        const nuevo = document.querySelector(`#checklist [data-act="hallada"][data-loc="${CSS.escape(h.dataset.loc)}"][data-valor="${h.dataset.valor}"]`);
        if (nuevo) nuevo.focus({ preventScroll: true });
        return;
      }
      if (!e.target.closest('[data-act="ver-fichas"]')) return;
      todasLasFichas = !todasLasFichas;
      render(T);
    });
    document.getElementById('checklist').addEventListener('change', (e) => {
      const c = e.target;
      if (c.dataset.act === 'reserva-revisada') { window.RC.reservasTab.marcarRevisada(c.dataset.loc, c.checked); return; }
      if (c.dataset.act !== 'paso') return;
      if (c.checked) T.marcas.checklist.add(c.dataset.id); else T.marcas.checklist.delete(c.dataset.id);
      T.cambioMarcas('checklist', `[data-act="paso"][data-id="${c.dataset.id}"]`);
    });
  }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.checklist = { render, enlazar, pasoActual, renderProximoAviso };
})();
