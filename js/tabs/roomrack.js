/*
 * Turno de noche · Pestaña Room rack (§5): lo que hay que escribir en cada welcome.
 */
(function () {
  'use strict';
  const { format: f, ui } = window.RC;
  const esc = ui.esc;
  const filtros = { soloPendientes: false, soloAvisos: false, soloEntradas: false, entradasPrimero: false, soloGirar: false };
  const conCopias = new Set(); // en móvil, tarjetas con los botones de copiar desplegados

  const sm = (a, T) => (T.calc.cruce && T.calc.cruce.hay ? T.calc.cruce.porLoc.get(a.r.locBase) || null : null);
  const hayNoRef = (a, T) => a.r.canal.id === 'booking' ? a.noRef === true : a.noRef || (sm(a, T) || { chips: [] }).chips.some((c) => c.clase === 'noref');
  const hayDes = (a, T) => a.desayuno || (sm(a, T) || { chips: [] }).chips.some((c) => c.clase === 'desayuno');

  // Color del brillo: manda el canal, no la forma de pago (una P.D de Booking va en azul).
  const CANALES_BRILLO = { booking: 'Booking', hotelbeds: 'Hotelbeds', expedia: 'Expedia', directo: 'Directa', corteingles: 'Corte Inglés' };
  const claseCanal = (r) => `canal-brillo-${r.canal && CANALES_BRILLO[r.canal.id] ? r.canal.id : 'otro'}`;

  const diaCorto = (iso) => f.fechaCorta(iso).slice(0, 5);

  function rotuloRecencia(a) {
    if (a.nivel === null) return '';
    const texto = a.entroHoy ? `<span aria-hidden="true">★</span> Entró el ${esc(diaCorto(a.r.llegada))}`
      : `Lleva ${ui.plural(a.noches, 'noche', 'noches')} · entró el ${esc(diaCorto(a.r.llegada))}`;
    return `<p class="rack-entrada">${texto}</p>`;
  }

  /** Aviso de cabecera: cuántas y cuáles entraron el día en que empezó el turno. */
  function bloqueEntradas(an, T) {
    const dia = T.diaRoomRack();
    const entradas = an.filter((a) => a.entroHoy);
    const n = entradas.length;
    const habs = entradas.map((a) => {
      const rev = T.marcas.welcome.has(a.r.loc);
      return `<button type="button" class="entradas-hab ${claseCanal(a.r)}${rev ? ' es-revisada' : ''}" data-act="ir-hab" data-hab="${esc(a.r.habitacion)}" title="${esc(CANALES_BRILLO[a.r.canal && a.r.canal.id] || 'Otro canal')}${rev ? ' · welcome ya revisado' : ''}">${esc(a.r.habitacion || '—')}${rev ? ' ✓' : ''}</button>`;
    }).join('');
    const sinRevisar = entradas.filter((a) => !T.marcas.welcome.has(a.r.loc)).length;
    const interruptor = (id, texto, hay) => `<label class="switch"><input type="checkbox" data-act="filtro" data-filtro="${id}"${filtros[id] ? ' checked' : ''}${hay || filtros[id] ? '' : ' disabled'}> <span>${texto}</span></label>`;
    return `<section class="entradas${n ? '' : ' sin-entradas'}" aria-label="Entradas del día en que empezó el turno">
      <p class="entradas-titulo"><span aria-hidden="true">★</span> <b class="entradas-num">${n}</b> ${n === 1 ? 'habitación entró' : 'habitaciones entraron'} el <b>${esc(f.fechaCorta(dia))}</b>${n ? ` <span class="sub">revisa ${n === 1 ? 'esta' : 'estas'} primero · ${sinRevisar ? `${sinRevisar} sin revisar` : 'todas revisadas'}</span>` : ''}</p>
      ${n ? `<div class="entradas-habs">${habs}</div>` : ''}
      <div class="entradas-opciones">${interruptor('entradasPrimero', 'Las más recientes primero', an.some((a) => a.nivel !== null))}${interruptor('soloEntradas', 'Ver solo las del día', n)}
        <label class="entradas-dia">Día en que entraste al turno <input type="date" data-act="dia-inhouse" value="${esc(dia)}"></label></div>
      <p class="entradas-leyenda">Color:
        ${Object.entries(CANALES_BRILLO).concat([['otro', 'Empresa u otro']]).map(([id, t]) => `<span class="muestra-canal canal-brillo-${id}">${t}</span>`).join('')}</p>
      <p class="entradas-leyenda">Cuanto más brilla, más reciente:
        ${['entró ese día', '1 noche', '2', '3'].map((t, i) => `<span class="muestra reciente-${i}">${t}</span>`).join('')}
        <span class="muestra">4 o más</span></p>
    </section>`;
  }

  function tarjeta(a, T) {
    const r = a.r;
    const cr = sm(a, T);
    const url = window.RC.config.enlaceUlysses(r.loc);
    const urlPago = window.RC.config.enlaceUlysses(r.loc, 'billing');
    // Referencia del canal (la que se busca en el email): la de SiteMinder o, si no, la del Listado de Salidas.
    const sal = T.informes.salidas ? T.informes.salidas.filas.find((x) => x.locBase === r.locBase && x.otaRef) : null;
    const refCanal = cr ? { ref: cr.ref, canal: cr.e.canalSM } : sal ? { ref: sal.otaRef, canal: r.canal && r.canal.nombre } : null;
    const urlCreditos = a.girar ? window.RC.config.enlaceFacturaCreditos(r.loc) : null;
    const esPD = a.pago.texto.includes('P.D');
    const cerrada = T.marcas.cerradas.has(r.loc);
    // En «Solo girar» lo que apaga la tarjeta es haberla cerrado, no el welcome.
    const rev = T.marcas.welcome.has(r.loc);
    const apagada = filtros.soloGirar ? cerrada : rev;
    const id = `wel-${ui.idSeguro(r.loc)}`;
    const rojo = a.avisos.some((x) => x.nivel === 'rojo');
    const obs = r.obs ? `<p class="obs-interna"><span class="t-label">Observaciones</span>${esc(r.obs).replace(/\n/g, '<br>')}</p>` : '';
    const pets = a.peticiones.length ? `<p class="peticiones">${a.peticiones.map((p) => `<span class="chip chip-gris">${esc(p)}</span>`).join('')}</p>` : '';
    const enlaces = a.enlazadas.length
      ? `<p class="enlaces">Va con ${a.enlazadas.map((h) => `<button type="button" class="btn-link" data-act="ir-hab" data-hab="${esc(h)}">hab. ${esc(h)}</button>`).join(', ')}</p>` : '';
    const pend = a.pendiente && (a.pago.texto.includes('P.D'))
      ? `<span class="pend ${a.pendiente.valor > 0.004 ? 'pend-rojo' : 'pend-ok'}" title="Según ${esc(a.pendiente.fuente)}">Pendiente ${f.moneda(a.pendiente.valor)}</span>` : '';
    return `<article class="rack ${rojo ? 'con-rojo' : a.avisos.length ? 'con-ambar' : ''}${apagada ? ' es-revisada' : ''}${a.nivel === null ? '' : ` reciente reciente-${a.nivel} ${claseCanal(r)}`}" id="hab-${esc(r.habitacion)}" data-hab="${esc(r.habitacion)}">
      ${rotuloRecencia(a)}
      <header class="rack-cab">
        <span class="rack-num">${esc(r.habitacion || '—')}</span>
        <span class="rack-tipo">${esc(r.productoNombre)} · ${ui.personas(r)}</span>
        <span class="rack-salida rack-salida-${esc(a.salida.clase)}">${esc(a.salida.texto)}</span>
      </header>
      <h3 class="rack-nombre">${esc(r.huesped)}</h3>
      ${r.total > 0 ? `<p class="rack-precio">${ui.precio(r.total, r.canal.id, cr ? cr.e.total : null)}</p>` : ''}
      <div class="welcome" aria-label="Para el welcome">
        ${ui.chipPago(a.pago, true, r.canal)}
        ${r.tarifaBooking ? `<span class="wel ${a.noRef ? 'wel-noref' : a.noRef === null ? 'chip-ambar' : 'chip-gris'}" title="${esc(r.tarifaBooking.fuente)}">${a.noRef === null ? 'Tarifa ?' : a.noRef ? 'No ref' : 'General'}</span>` : hayNoRef(a, T) ? `<span class="wel wel-noref"${!a.noRef ? ' title="Según la tarifa de SiteMinder"' : ''}>No ref</span>` : ''}
        ${hayDes(a, T) ? `<span class="wel wel-des"${!a.desayuno ? ' title="Según la tarifa de SiteMinder"' : ''}>Des+</span>` : ''}
        ${a.girar ? `<span class="wel wel-girar${ui.claseCR(r.canal)}" title="Crédito: girar la reserva física">↻ Girar</span>` : ''}
        ${pend}
        ${esPD && urlPago ? `<button type="button" class="btn btn-primario btn-pequeno btn-pd" data-act="copiar" data-texto="${esc(urlPago)}" title="Copiar el enlace de facturación de Ulysses">Copiar enlace de facturación ⧉</button>` : ''}
      </div>
      <p class="rack-canal">${ui.chipCanal(r.canal)}${ui.chipCredito(a.credito)} <span class="sub">${f.fechaCorta(r.llegada).slice(0, 5)} → ${f.fechaCorta(r.salida).slice(0, 5)}</span></p>
      ${ui.listaAlertas(a.avisos)}${enlaces}${obs}${pets}
      ${a.girar ? `<label class="cerrar-girar"><input type="checkbox" id="cer-${ui.idSeguro(r.loc)}" data-act="cerrada" data-loc="${esc(r.loc)}"${cerrada ? ' checked' : ''}><span>${cerrada ? 'Cerrada ✓' : 'Marcar como cerrada'}</span></label>` : ''}
      <footer class="rack-pie"><label class="revisada" for="${id}"><input type="checkbox" id="${id}" data-act="welcome" data-loc="${esc(r.loc)}"${rev ? ' checked' : ''}><span class="revisada-texto">Welcome revisado</span></label>
      <button type="button" class="btn-link rack-mas" data-act="ver-copias" data-loc="${esc(r.loc)}" aria-expanded="${conCopias.has(r.loc)}">Copiar…</button>
      <span class="rack-enlaces">
        <button type="button" class="loc" data-act="copiar" data-texto="${esc(r.loc)}" title="Copiar el localizador completo">${esc(r.loc)} <span aria-hidden="true">⧉</span></button>
      ${url ? `<button type="button" class="loc loc-enlace" data-act="copiar" data-texto="${esc(url)}" title="Copiar el enlace de la reserva en Ulysses"><span>Enlace</span> <span aria-hidden="true">⧉</span></button>` : ''}
      ${urlPago ? `<button type="button" class="loc loc-enlace" data-act="copiar" data-texto="${esc(urlPago)}" title="Copiar el enlace de facturación de Ulysses"><span>Enlace facturación</span> <span aria-hidden="true">⧉</span></button>` : ''}
      ${urlCreditos ? `<button type="button" class="loc loc-enlace" data-act="copiar" data-texto="${esc(urlCreditos)}" title="Copiar el enlace de Factura Créditos de Ulysses"><span>Factura Créditos</span> <span aria-hidden="true">⧉</span></button>` : ''}
      ${refCanal ? `<button type="button" class="loc loc-ref" data-act="copiar" data-texto="${esc(refCanal.ref)}" title="Copiar la referencia del canal para buscarla en el email"><span class="ref-canal">${esc(refCanal.canal || 'Canal')}</span><span>${esc(refCanal.ref)}</span> <span aria-hidden="true">⧉</span></button>` : ''}</span></footer>
    </article>`;
  }

  /** Cabecera de «Solo girar»: las que hay que cerrar al hacer el cierre y cuántas faltan. */
  function bloqueGirar(girar, T) {
    const faltan = girar.filter((a) => !T.marcas.cerradas.has(a.r.loc)).length;
    return `<div class="girar-cab" role="status">
      <p><span aria-hidden="true">↻</span> ${faltan ? `Te ${faltan === 1 ? 'falta' : 'faltan'} <b>${faltan}</b> de ${girar.length} por cerrar` : girar.length ? `<b>Todas cerradas</b> (${girar.length})` : 'Hoy no hay ninguna para girar'} <span class="sub">salen el día siguiente al ${esc(f.fechaCorta(T.diaRoomRack()))}</span></p>
      <button type="button" class="btn btn-secundario btn-pequeno" data-act="solo-girar">Ver todas las habitaciones</button>
    </div>`;
  }

  function render(T) {
    const cont = document.getElementById('tab-roomrack');
    if (!T.informes.inhouse) {
      cont.innerHTML = ui.vacio('Room rack', `Sube el <b>Listado de Huéspedes Alojados</b> (In House) de Ulysses del <b>${f.fechaCorta(T.diaRoomRack())}</b> (ej. <code>Listado de Huespedes Alojados - Wilson Barcelona - ${f.fechaCorta(T.diaRoomRack()).replace(/\//g, '')}.csv</code>). Si subes también las <b>Salidas</b> o el <b>summary</b>, se añade el pendiente de cada P.D.`);
      return;
    }
    const an = T.calc.roomrack;
    const hechos = an.filter((a) => T.marcas.welcome.has(a.r.loc)).length;
    const pct = an.length ? Math.round((hechos / an.length) * 100) : 0;
    const cuenta = (t) => an.filter((a) => a.pago.texto === t).length;
    const girar = an.filter((a) => a.girar);
    const sinCerrar = girar.filter((a) => !T.marcas.cerradas.has(a.r.loc)).length;
    const solo = filtros.soloGirar;
    // En «Solo girar» salen todas las de girar, sin que los otros filtros escondan ninguna.
    const lista = solo ? girar : an.filter((a) => (!filtros.soloPendientes || !T.marcas.welcome.has(a.r.loc)) && (!filtros.soloAvisos || a.avisos.length) && (!filtros.soloEntradas || a.entroHoy));
    if (!solo && filtros.entradasPrimero) lista.sort((a, b) => (a.nivel === null ? 9 : a.nivel) - (b.nivel === null ? 9 : b.nivel)); // estable: a igual nivel, por habitación
    const fijas = window.RC.config.HABITACIONES_FIJAS || [];
    const llegadas = an.filter((a) => !fijas.includes(String(a.r.habitacion))).map((a) => a.r.llegada).filter(Boolean).sort();
    // El informe de SiteMinder debe llegar hasta la llegada más antigua del In House; si el que hay empieza después, se pide otro.
    const smLlegadas = (T.informes.smrooms || []).flatMap((l) => l.filas).map((x) => x.llegada).filter(Boolean).sort();
    const smCubre = smLlegadas.length && llegadas.length && smLlegadas[0] <= llegadas[0];
    const pideSM = llegadas.length && !smCubre
      ? `<p class="mensaje mensaje-aviso">Para ver el <b>No ref</b>, el <b>Des+</b> y la <b>referencia del canal</b> de todas: sube de SiteMinder el informe de habitaciones (<i>room stays</i>) con <b>Check-in desde ${esc(f.fechaCorta(llegadas[0]))}</b> hasta hoy.${smLlegadas.length ? ` El que tienes cargado empieza el ${esc(f.fechaCorta(smLlegadas[0]))}.` : ''}</p>` : '';
    const sinCruce = !T.informes.salidas && !(T.reservas().length);
    cont.innerHTML = `
      <div class="tab-cab">
        <div>
          <h2>Room rack <span class="cuenta">${ui.plural(an.length, 'habitación ocupada', 'habitaciones ocupadas')}</span></h2>
          <div class="progreso"><span class="progreso-txt">Welcomes revisados <b>${hechos}</b> / ${an.length}</span>
            <span class="barra" role="progressbar" aria-label="Welcomes revisados" aria-valuemin="0" aria-valuemax="${an.length}" aria-valuenow="${hechos}"><span class="barra-relleno w-${Math.round(pct / 5) * 5}"></span></span></div>
        </div>
        <div class="tab-botones"><button type="button" class="btn btn-pequeno btn-girar" data-act="solo-girar" aria-pressed="${solo}"${girar.length || solo ? '' : ' disabled'}>↻ Solo girar (${girar.length})${girar.length && !sinCerrar ? ' ✓' : ''}</button><button type="button" class="btn btn-secundario btn-pequeno" data-act="imprimir" data-variante="roomrack">Imprimir (una hoja)</button></div>
      </div>
      ${solo ? bloqueGirar(girar, T) : `
      ${bloqueEntradas(an, T)}
      <div class="resumen-chips">
        ${['BKT', 'P.D', 'P.D ?', 'DINERS', 'CR', '?'].map((t) => `<span class="fp fp-${{ BKT: 'bkt', 'P.D': 'pd', 'P.D ?': 'ambar', DINERS: 'diners', CR: 'cr', '?': 'gris' }[t]}">${t} <b>${cuenta(t)}</b></span>`).join('')}
        <span class="chip chip-noref">No ref <b>${an.filter((a) => hayNoRef(a, T)).length}</b></span>
        <span class="chip chip-des">Des+ <b>${an.filter((a) => hayDes(a, T)).length}</b></span>
        <label class="switch"><input type="checkbox" data-act="filtro" data-filtro="soloPendientes"${filtros.soloPendientes ? ' checked' : ''}> <span>Ocultar revisados</span></label>
        <label class="switch"><input type="checkbox" data-act="filtro" data-filtro="soloAvisos"${filtros.soloAvisos ? ' checked' : ''}> <span>Solo con avisos</span></label>
      </div>
      ${pideSM}
      ${sinCruce ? '<p class="mensaje mensaje-aviso">Sin Salidas ni summary cargados no se sabe el pendiente de las P.D ni si las web flexibles están pagadas.</p>' : ''}
      `}
      <div class="racks">${lista.map((a) => tarjeta(a, T)).join('') || '<p class="sin-resultados">No queda ninguna con estos filtros.</p>'}</div>`;
  }

  function enlazar(T) {
    const cont = document.getElementById('tab-roomrack');
    cont.addEventListener('change', (e) => {
      const c = e.target;
      if (c.dataset.act === 'welcome') {
        if (c.checked) T.marcas.welcome.add(c.dataset.loc); else T.marcas.welcome.delete(c.dataset.loc);
        T.cambioMarcas('roomrack', `[data-act="welcome"][data-loc="${CSS.escape(c.dataset.loc)}"]`);
      } else if (c.dataset.act === 'cerrada') {
        if (c.checked) T.marcas.cerradas.add(c.dataset.loc); else T.marcas.cerradas.delete(c.dataset.loc);
        T.cambioMarcas('roomrack', `[data-act="cerrada"][data-loc="${CSS.escape(c.dataset.loc)}"]`);
      } else if (c.dataset.act === 'dia-inhouse') {
        T.diaInHouse = c.value || null;
        T.refrescar();
      } else if (c.dataset.act === 'filtro') {
        filtros[c.dataset.filtro] = c.checked;
        render(T);
      }
    });
    cont.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="solo-girar"]')) {
        filtros.soloGirar = !filtros.soloGirar;
        render(T);
        cont.querySelector('.btn-girar').focus();
        return;
      }
      const mas = e.target.closest('[data-act="ver-copias"]');
      if (mas) {
        const abrir = mas.getAttribute('aria-expanded') !== 'true';
        mas.setAttribute('aria-expanded', String(abrir));
        if (abrir) conCopias.add(mas.dataset.loc); else conCopias.delete(mas.dataset.loc);
        return;
      }
      const b = e.target.closest('[data-act="ir-hab"]');
      if (!b) return;
      const destino = document.getElementById(`hab-${b.dataset.hab}`);
      if (!destino) return;
      destino.scrollIntoView({ behavior: 'smooth', block: 'center' });
      destino.classList.add('resaltar');
      setTimeout(() => destino.classList.remove('resaltar'), 1600);
    });
  }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.roomrack = { render, enlazar };
})();
