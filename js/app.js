/*
 * ReserveChecker · Pestaña «Reservas del día» del Turno de noche. Todo en memoria: nada se envía ni se guarda.
 * La carga de archivos, el tema y «Borrar datos» los lleva main.js; aquí llegan los lotes ya leídos.
 */
(function () {
  'use strict';
  const { config, format: f, parser, rules } = window.RC;
  const $ = (sel) => document.querySelector(sel);
  const esc = f.escapeHtml;

  // ---------------------------------------------------------------- estado (solo memoria)
  const FILTROS_INICIALES = {
    mes: 'todos', buscar: '', ocultarHoy: false, soloAlertas: false, canceladas: false,
    ocultarRevisadas: false, creacionDesde: '', creacionHasta: '', alerta: null,
  };
  const estado = {
    lotes: [],
    reservas: [],
    alertas: new Map(),
    revisadas: new Set(),
    hechos: new Set(),
    abiertos: new Set(),
    cerrados: new Set(),
    verTodo: true,
    filtros: Object.assign({}, FILTROS_INICIALES),
    vista: window.matchMedia('(min-width: 900px)').matches ? 'tabla' : 'tarjetas',
    tema: 'auto',
    hoy: f.isoHoy(),
  };

  // ---------------------------------------------------------------- utilidades
  function sumarDias(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  }
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const esActiva = (r) => rules.categoriaEstado(r) === 'activa';
  const esCancelada = (r) => rules.categoriaEstado(r) === 'cancelada';
  const alertasDe = (r) => estado.alertas.get(r.loc) || [];

  const toast = (msg) => window.RC.ui.toast(msg);

  function mostrarMensajes(lista, tipo) {
    const destino = estado.lotes.length ? $('#mensajes') : $('#errores-vacio');
    if (!lista.length) return;
    const html = lista.map((m) => `<p class="mensaje mensaje-${tipo}">${esc(m)}</p>`).join('');
    destino.insertAdjacentHTML('beforeend', html);
  }
  function limpiarMensajes() {
    $('#mensajes').innerHTML = '';
    $('#errores-vacio').innerHTML = '';
  }

  // ---------------------------------------------------------------- carga (desde main.js)
  /** Añade un lote ya leído (summary de reservas). Si un localizador se repite, gana el último. */
  function anadirLote(archivo, reservas, avisos) {
    limpiarMensajes();
    const antes = estado.reservas.length;
    estado.lotes.push({ archivo, reservas, avisos: avisos || [] });
    recalcular();
    render();
    mostrarMensajes((avisos || []).slice(0, 20).map((a) => `${archivo}: ${a}`), 'aviso');
    const repetidas = antes + reservas.length - estado.reservas.length;
    return { total: estado.reservas.length, repetidas };
  }

  function recalcular() {
    estado.reservas = parser.ordenar(parser.combinar(estado.lotes));
    estado.alertas = rules.evaluar(estado.reservas, { hoy: estado.hoy });
    const locs = new Set(estado.reservas.map((r) => r.loc));
    for (const s of [estado.revisadas, estado.hechos, estado.abiertos]) {
      for (const loc of s) if (!locs.has(loc)) s.delete(loc);
    }
    const meses = new Set(estado.reservas.map((r) => r.llegada.slice(0, 7)));
    if (estado.filtros.mes !== 'todos' && !meses.has(estado.filtros.mes)) estado.filtros.mes = 'todos';
  }

  function borrarTodo() {
    estado.lotes = [];
    estado.reservas = [];
    estado.alertas = new Map();
    estado.revisadas.clear();
    estado.hechos.clear();
    estado.abiertos.clear();
    estado.filtros = Object.assign({}, FILTROS_INICIALES);
    sincronizarControles();
    limpiarMensajes();
    render();
  }

  // ---------------------------------------------------------------- datos de ejemplo (ficticios)
  function datosEjemplo() {
    const h = estado.hoy;
    const d = (n) => f.fechaCorta(sumarDias(h, n));
    const cab = parser.COLUMNAS.map((c) => c.cabecera).join('\t');
    const filas = [
      ['WIL/00900001', d(1), d(2), 1, 1, 'EJEMPLO , ANA', 'SELF (DIRECTOS)', 'Twin', 'Sólo Alojamiento', '102', '1 / 0', '95.00', '95.00', '0.00', `${d(-1)} 22:15`, '', '', 'Reservada'],
      ['WIL/00900002', d(1), d(4), 1, 3, 'prueba garcía , luis', 'BOOKING.COM', 'Doble con Balcón', 'Alojamiento y Desayuno', '', '2 / 0', '412.50', '0.00', '412.50', `${d(-1)} 23:40`, '', '', 'Reservada'],
      ['WIL/00900003', d(3), d(5), 1, 2, 'Muestra , Carla', 'SELF (DIRECTOS)', 'Doble', 'Sólo Alojamiento', '', '2 / 1', '1,180.00', '500.00', '680.00', `${d(0)} 00:20`, '', '', 'Reservada'],
      ['WIL/00900004', d(33), d(36), 2, 6, 'Ficticia SL , Grupo', 'EXPEDIA TRAVEL', 'King', 'Sólo Alojamiento', '301', '4 / 0', '2,073.12', '0.00', '2,073.12', `${d(0)} 01:05`, '', '', 'Reservada'],
    ];
    const tsv = [cab].concat(filas.map((f2) => f2.join('\t'))).join('\n');
    const lote = parser.parseTexto(tsv, 'ejemplo (ficticio).tsv');
    anadirLote('ejemplo (ficticio).tsv', lote.reservas, []);
    avisarCambio();
    toast('Cargadas 4 reservas ficticias de ejemplo');
  }

  // ---------------------------------------------------------------- filtros
  function coincideBusqueda(r, q) {
    if (!q) return true;
    const k = f.clave(q);
    return r.claveTitular.includes(k) || f.clave(r.loc).includes(k) || r.habitaciones.some((h) => h.toLowerCase() === k);
  }

  /** opciones.ignorar: lista de filtros a no aplicar (para contadores de pestañas). */
  function pasaFiltros(r, ignorar) {
    const F = estado.filtros;
    const no = (k) => !(ignorar && ignorar.includes(k));
    if (!F.canceladas && esCancelada(r)) return false;
    if (no('mes') && F.mes !== 'todos' && r.llegada.slice(0, 7) !== F.mes) return false;
    if (F.ocultarHoy && r.llegada === estado.hoy) return false;
    if (F.soloAlertas && !alertasDe(r).length) return false;
    if (F.ocultarRevisadas && estado.revisadas.has(r.loc)) return false;
    if (F.creacionDesde && (!r.creacion || r.creacion < F.creacionDesde)) return false;
    if (F.creacionHasta && (!r.creacion || r.creacion > F.creacionHasta)) return false;
    if (!coincideBusqueda(r, F.buscar)) return false;
    if (no('alerta') && F.alerta) {
      if (F.alerta === 'desayuno') return esActiva(r) && r.desayuno;
      if (!alertasDe(r).some((a) => a.id === F.alerta)) return false;
    }
    return true;
  }
  const visibles = () => estado.reservas.filter((r) => pasaFiltros(r));

  // ---------------------------------------------------------------- render: piezas
  function chipCanal(r) {
    const c = r.canal;
    const titulo = c.nombre ? ` title="${esc(c.nombre)}"` : '';
    const texto = c.id === 'empresa' ? `<span class="canal-tipo">Empresa/Agencia</span> ${esc(c.etiqueta)}` : esc(c.etiqueta);
    return `<span class="chip canal canal-${esc(c.clase)}"${titulo}>${texto}</span>`;
  }

  function chipsExtra(r) {
    let h = '';
    if (r.desayuno) h += `<span class="chip chip-desayuno" title="Desayuno incluido para ${r.personas} personas"><span aria-hidden="true">🍳</span> ${r.personas}<span class="sr-only"> con desayuno</span></span>`;
    if (f.clave(r.periodoTarifa) === 'dia') h += '<span class="chip chip-gris">Tarifa Dia</span>';
    return h;
  }

  function chipEstado(r) {
    const cat = rules.categoriaEstado(r);
    if (cat === 'activa') return '';
    let h = `<span class="chip chip-estado chip-estado-${cat}">${esc(r.estado || 'Sin estado')}</span>`;
    if (f.clave(r.tipo) === f.clave('Revisión Pendiente')) h += '<span class="chip chip-gris">Revisión Pendiente</span>';
    return h;
  }

  function htmlFechas(r) {
    const n = r.noches;
    const noches = n === null ? '' : `<span class="noches${n <= 0 ? ' noches-mal' : ''}">${plural(n, 'noche', 'noches')}</span>`;
    const salida = r.salida ? f.etiquetaDia(r.salida) : '¿?';
    return `<span class="fechas"><span class="f-llegada">${f.etiquetaDia(r.llegada)}</span><span class="flecha" aria-label="hasta">→</span><span class="f-salida">${salida}</span></span>${noches}`;
  }

  function htmlHabitacion(r) {
    const necesita = !config.TIPOS_SIN_ASIGNACION_OBLIGATORIA.some((t) => f.clave(t) === f.clave(r.tipoHab));
    let numero;
    if (r.habitaciones.length) {
      numero = r.habitaciones.map((h) => `<span class="num-hab">${esc(h)}</span>`).join(' ');
    } else if (necesita && esActiva(r)) {
      numero = '<span class="sin-hab">SIN ASIGNAR</span>';
    } else {
      numero = '<span class="hab-libre" title="Las Dobles se asignan más tarde">sin nº</span>';
    }
    const varias = r.estancia > 1 ? `<span class="chip chip-ambar">${r.estancia} habitaciones</span>` : '';
    return `<span class="tipo-hab">${esc(r.tipoHab || '—')}</span> ${numero} ${varias}`;
  }

  function htmlPersonas(r) {
    const nin = r.ninos
      ? `<span class="pers-n"><b>${r.ninos}</b> ${r.ninos === 1 ? 'niño' : 'niños'}</span>`
      : '<span class="pers-n pers-cero">0 niños</span>';
    return `<span class="personas"><span class="pers-a"><b>${r.adultos}</b> ${r.adultos === 1 ? 'adulto' : 'adultos'}</span>${nin}</span>`;
  }

  function htmlPago(r) {
    const e = rules.etiquetaPago(r);
    if (!e) {
      return `<span class="pago-neutro"><span>Total ${f.moneda(r.total)}</span><span>Pagado ${r.pagado === null ? '—' : f.moneda(r.pagado)}</span></span>`;
    }
    if (e.texto === 'P.D') {
      return `<span class="chip pago pago-${e.nivel}" title="${esc(e.titulo)}">P.D</span> <span class="importe">${r.balance === null ? '—' : f.moneda(r.balance)}</span><span class="importe-sub">pendiente de ${f.moneda(r.total)}</span>`;
    }
    return `<span class="chip pago pago-${e.nivel}" title="${esc(e.titulo)}">${esc(e.texto)}</span> <span class="importe">${f.moneda(r.total)}</span>`;
  }

  function htmlAlertas(r) {
    const lista = alertasDe(r).filter((a) => a.id !== 'variasHab'); // ya se ve como etiqueta en Habitación
    if (!lista.length) return '';
    return `<ul class="alertas">${lista.map((a) => {
      const hecho = a.id === 'twin1'
        ? ` <label class="hecho"><input type="checkbox" data-accion="hecho" data-loc="${esc(r.loc)}"${estado.hechos.has(r.loc) ? ' checked' : ''}> Hecho</label>`
        : '';
      const tachada = a.id === 'twin1' && estado.hechos.has(r.loc) ? ' alerta-hecha' : '';
      return `<li class="alerta alerta-${a.nivel}${tachada}"><span class="alerta-texto">${esc(a.texto)}</span>${hecho}</li>`;
    }).join('')}</ul>`;
  }

  function htmlLocalizador(r) {
    return `<button type="button" class="loc" data-accion="copiar" data-loc="${esc(r.loc)}" title="Copiar localizador"><span>${esc(r.loc)}</span><span class="loc-icono" aria-hidden="true">⧉</span><span class="sr-only"> (copiar)</span></button>`;
  }

  // ---------------------------------------------------------------- cruce con SiteMinder (extra, no toca las alertas)
  let cruce = null;
  const baseLoc = (loc) => { const m = String(loc).match(/^([A-Z]{2,4}\/\d{5,})/); return m ? m[1] : String(loc); };
  const itemCruce = (r) => (cruce && cruce.hay ? cruce.porLoc.get(baseLoc(r.loc)) || null : null);

  function botonRef(ref, canal) {
    return `<button type="button" class="loc loc-ref" data-accion="copiar-ref" data-ref="${esc(ref)}" title="Copiar la referencia del canal para buscarla en el email"><span class="ref-canal">${esc(canal || 'Canal')}</span><span>${esc(ref)}</span><span class="loc-icono" aria-hidden="true">⧉</span><span class="sr-only"> (copiar)</span></button>`;
  }
  function htmlRefSM(r) {
    const it = itemCruce(r);
    return it ? botonRef(it.ref, it.e.canalSM) : '';
  }
  function htmlAvisosCruce(avisos) {
    return `<ul class="alertas alertas-cruce">${avisos.map((a) => `<li class="alerta alerta-${a.nivel}"><span class="alerta-texto">${esc(a.texto)}</span></li>`).join('')}</ul>`;
  }
  /** Chips (No ref, Des+) y avisos del cruce de una reserva. */
  function htmlCruce(r) {
    const it = itemCruce(r);
    if (!it) return '';
    const chips = it.chips.map((c) => `<span class="chip chip-sm chip-${c.clase}" title="Según la tarifa de SiteMinder">${esc(c.texto)}</span>`).join('');
    const ok = it.avisos.length ? '' : '<span class="chip chip-sm chip-ok" title="Coincide con SiteMinder">✓ SiteMinder</span>';
    return `<div class="cruce-reserva">${ok}${chips}${it.avisos.length ? htmlAvisosCruce(it.avisos.map((a) => ({ nivel: a.nivel, texto: `SiteMinder: ${a.texto}` }))) : ''}</div>`;
  }

  function renderCruce() {
    const cont = $('#cruce');
    if (!cont) return;
    if (!cruce || !cruce.hay) { cont.hidden = true; cont.innerHTML = ''; return; }
    cont.hidden = false;
    const R = cruce.resumen;
    const orden = { rojo: 0, ambar: 1, gris: 2, verde: 3 };
    const fila = (titulo, loc, ref, canal, sub, avisos) => `<li class="cruce-fila">
      <div class="cruce-quien"><strong>${esc(titulo)}</strong> ${loc ? `<button type="button" class="loc" data-accion="copiar" data-loc="${esc(loc)}" title="Copiar localizador"><span>${esc(loc)}</span><span class="loc-icono" aria-hidden="true">⧉</span></button>` : ''} ${ref ? botonRef(ref, canal) : ''}</div>
      ${sub ? `<div class="cruce-sub">${esc(sub)}</div>` : ''}${avisos && avisos.length ? htmlAvisosCruce(avisos) : ''}</li>`;
    const fechas = (a, b) => `${f.fechaCorta(a)} → ${f.fechaCorta(b) || '—'}`;
    const dif = cruce.items.filter((x) => x.nivel !== 'verde').sort((a, b) => orden[a.nivel] - orden[b.nivel]);
    const sinSummary = cruce.soloSM.slice().sort((a, b) => orden[a.nivel] - orden[b.nivel]);
    const sinSM = cruce.soloUlysses.slice().sort((a, b) => orden[a.nivel] - orden[b.nivel]);
    const ok = cruce.items.filter((x) => x.nivel === 'verde');
    const grupo = (titulo, n, cuerpo, abierto) => (n ? `<details class="cruce-grupo"${abierto ? ' open' : ''}><summary>${titulo} <span class="cuenta">${n}</span></summary><ul class="cruce-lista">${cuerpo}</ul></details>` : '');
    const hint = [];
    if (!cruce.fuentes.rooms) hint.push('Sube también el informe de habitaciones de SiteMinder (room_stays) para comparar tipo de habitación, personas y desayuno.');
    if (!cruce.fuentes.sm) hint.push('Sube también el summary de SiteMinder (reservations_summary_report) para comparar precios y estados.');
    cont.innerHTML = `
      <div class="panel-cabecera"><h2 id="cruce-titulo">Cruce con SiteMinder</h2>
        <div class="progreso">Extra para encontrar lo que no coincide · el resto de la pestaña no cambia</div></div>
      <div class="cruce-resumen">
        <span class="chip chip-ok">✓ Coinciden ${R.coinciden}</span>
        <span class="chip ${R.conDiferencias ? 'chip-ambar-cruce' : 'chip-gris'}">Con diferencias ${R.conDiferencias}</span>
        <span class="chip ${R.soloSM ? 'chip-ambar-cruce' : 'chip-gris'}">En SiteMinder y no en el summary ${R.soloSM}</span>
        <span class="chip ${R.soloUlysses ? 'chip-ambar-cruce' : 'chip-gris'}">En el summary y no en SiteMinder ${R.soloUlysses}</span>
      </div>
      ${hint.map((h) => `<p class="cruce-hint">${esc(h)}</p>`).join('')}
      ${grupo('Con diferencias', dif.length, dif.map((x) => fila(x.g.huesped, x.g.locBase, x.ref, x.e.canalSM, fechas(x.g.llegada, x.g.salida), x.avisos)).join(''), true)}
      ${grupo('En SiteMinder y no en el summary', sinSummary.length, sinSummary.map((x) => fila(x.e.titular, '', x.ref, x.e.canalSM, `${fechas(x.e.llegada, x.e.salida)}${x.e.total !== null ? ` · ${f.moneda(x.e.total)}` : ''}`, [{ nivel: x.nivel, texto: x.texto }])).join(''), true)}
      ${grupo('En el summary y no en SiteMinder', sinSM.length, sinSM.map((x) => fila(x.g.huesped, x.g.locBase, '', '', `${fechas(x.g.llegada, x.g.salida)} · ${x.g.canal.etiqueta}`, [{ nivel: x.nivel, texto: x.texto }])).join(''), sinSM.some((x) => x.nivel !== 'gris'))}
      ${grupo('Coinciden', ok.length, ok.map((x) => fila(x.g.huesped, x.g.locBase, x.ref, x.e.canalSM, fechas(x.g.llegada, x.g.salida), null)).join(''), false)}`;
  }

  function htmlRevisada(r) {
    const id = `rev-${r.loc.replace(/[^\w-]/g, '_')}`;
    return `<label class="revisada" for="${id}"><input type="checkbox" id="${id}" data-accion="revisada" data-loc="${esc(r.loc)}"${estado.revisadas.has(r.loc) ? ' checked' : ''}><span class="revisada-texto">Revisada</span></label>`;
  }

  function htmlDetalle(r) {
    const filas = [
      ['Localizador', esc(r.loc)],
      ['Creada', r.creacion ? `${f.fechaCorta(r.creacion)} ${esc(r.creacionHora)}` : '—'],
      ['Estado', esc(r.estado || '—') + (r.tipo ? ` · ${esc(r.tipo)}` : '')],
      ['Llegada → salida', `${f.fechaCorta(r.llegada)} → ${f.fechaCorta(r.salida) || '—'}`],
      ['Noches (PMS)', `${r.nochesHab} noches-habitación`],
      ['Precio noche/hab.', r.precioNoche !== null ? f.moneda(r.precioNoche) : '—'],
      ['Total · Pagado · Balance', `${f.moneda(r.total)} · ${r.pagado === null ? '—' : f.moneda(r.pagado)} · ${r.balance === null ? '—' : f.moneda(r.balance)}`],
      ['Pensión', esc(r.pension || '—')],
      ['Tarifa', esc(r.periodoTarifa || '—')],
      ['Booker', esc(r.booker || '—')],
      ['Ref. del canal (SiteMinder)', itemCruce(r) ? esc(`${itemCruce(r).e.canalSM} · ${itemCruce(r).ref}`) : '—'],
      ['Titular (PMS)', esc(r.titularOriginal || '—')],
      ['Archivo', esc(r.archivo)],
    ];
    return `<dl class="detalle">${filas.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  }

  const estaAbierto = (r) => (estado.verTodo ? !estado.cerrados.has(r.loc) : estado.abiertos.has(r.loc));

  function botonDetalle(r) {
    const abierto = estaAbierto(r);
    return `<button type="button" class="btn-detalle" data-accion="detalle" data-loc="${esc(r.loc)}" aria-expanded="${abierto}" aria-label="${abierto ? 'Ocultar' : 'Ver'} detalle de ${esc(r.loc)}">${abierto ? '▾' : '▸'}</button>`;
  }

  function clasesFila(r) {
    const c = [`estado-${rules.categoriaEstado(r)}`];
    const al = alertasDe(r);
    if (al.some((a) => a.nivel === 'rojo' && !(a.id === 'twin1' && estado.hechos.has(r.loc)))) c.push('con-rojo');
    else if (al.some((a) => a.nivel === 'ambar' || a.nivel === 'rojo')) c.push('con-ambar');
    if (al.some((a) => a.id === 'twin1') && !estado.hechos.has(r.loc)) c.push('destacar-twin');
    if (estado.revisadas.has(r.loc)) c.push('es-revisada');
    return c.join(' ');
  }

  // ---------------------------------------------------------------- render: lista
  function agrupar(lista) {
    const meses = [];
    let mes = null;
    let dia = null;
    for (const r of lista) {
      const km = r.llegada.slice(0, 7);
      if (!mes || mes.clave !== km) { mes = { clave: km, dias: [] }; meses.push(mes); dia = null; }
      if (!dia || dia.fecha !== r.llegada) { dia = { fecha: r.llegada, reservas: [] }; mes.dias.push(dia); }
      dia.reservas.push(r);
    }
    return meses;
  }

  function etiquetaRelativa(iso) {
    const n = f.diasEntre(estado.hoy, iso);
    if (n === 0) return '<span class="chip chip-hoy">Hoy</span>';
    if (n === 1) return '<span class="chip chip-gris">Mañana</span>';
    if (n < 0) return '<span class="chip chip-gris">Pasada</span>';
    return '';
  }

  function cabeceraDia(dia) {
    return `${f.etiquetaDia(dia.fecha)} ${etiquetaRelativa(dia.fecha)} <span class="cuenta">${plural(dia.reservas.length, 'llegada', 'llegadas')}</span>`;
  }

  function filaTabla(r) {
    const abierto = estaAbierto(r);
    let h = `<tr class="reserva ${clasesFila(r)}" data-fila="${esc(r.loc)}">
      <td class="c-rev">${htmlRevisada(r)}</td>
      <td class="c-titular"><span class="titular">${esc(r.titular || '(sin titular)')}</span>${chipEstado(r)}<span class="sub">${htmlLocalizador(r)}${htmlRefSM(r)}</span></td>
      <td class="c-fechas">${htmlFechas(r)}</td>
      <td class="c-hab">${htmlHabitacion(r)}</td>
      <td class="c-pers">${htmlPersonas(r)}</td>
      <td class="c-pago">${htmlPago(r)}</td>
      <td class="c-canal">${chipCanal(r)}${chipsExtra(r)}</td>
      <td class="c-alertas">${htmlAlertas(r)}${htmlCruce(r)}</td>
      <td class="c-det">${botonDetalle(r)}</td>
    </tr>`;
    if (abierto) h += `<tr class="fila-detalle ${clasesFila(r)}"><td></td><td colspan="8">${htmlDetalle(r)}</td></tr>`;
    return h;
  }

  function tarjeta(r) {
    const abierto = estaAbierto(r);
    return `<article class="tarjeta reserva ${clasesFila(r)}" data-fila="${esc(r.loc)}" aria-label="${esc(r.titular)} ${esc(r.loc)}">
      <header class="t-cab">
        <h4 class="titular">${esc(r.titular || '(sin titular)')}</h4>
        <div class="t-chips">${chipEstado(r)}${chipCanal(r)}${chipsExtra(r)}</div>
      </header>
      ${htmlAlertas(r)}${htmlCruce(r)}
      <div class="t-fechas">${htmlFechas(r)}</div>
      <div class="t-grid">
        <div><span class="t-label">Habitación</span>${htmlHabitacion(r)}</div>
        <div><span class="t-label">Personas</span>${htmlPersonas(r)}</div>
        <div class="t-pago"><span class="t-label">Pago</span>${htmlPago(r)}</div>
      </div>
      <footer class="t-pie">${htmlRevisada(r)}${htmlLocalizador(r)}${htmlRefSM(r)}${botonDetalle(r)}</footer>
      ${abierto ? htmlDetalle(r) : ''}
    </article>`;
  }

  function renderLista() {
    const lista = visibles();
    const cont = $('#lista');
    if (!lista.length) {
      cont.innerHTML = `<div class="sin-resultados"><p>No hay reservas con estos filtros.</p><button type="button" class="btn btn-secundario" data-accion="quitar-filtros">Quitar filtros</button></div>`;
      return lista;
    }
    const grupos = agrupar(lista);
    let h = '';
    if (estado.vista === 'tabla') {
      h += `<table class="tabla"><caption class="sr-only">Reservas ordenadas por llegada</caption>
        <thead><tr>
          <th scope="col" class="c-rev"><span class="sr-only">Revisada</span>✓</th>
          <th scope="col">Titular</th><th scope="col">Estancia</th><th scope="col">Habitación</th>
          <th scope="col">Personas</th><th scope="col">Pago</th><th scope="col">Canal</th>
          <th scope="col">Alertas</th><th scope="col" class="c-det"><span class="sr-only">Detalle</span></th>
        </tr></thead>`;
      for (const mes of grupos) {
        const n = mes.dias.reduce((s, d) => s + d.reservas.length, 0);
        h += `<tbody><tr class="fila-mes"><th colspan="9" scope="colgroup"><h2>${f.etiquetaMes(mes.clave)} <span class="cuenta">${plural(n, 'reserva', 'reservas')}</span></h2></th></tr>`;
        for (const dia of mes.dias) {
          h += `<tr class="fila-dia"><th colspan="9" scope="rowgroup"><h3>${cabeceraDia(dia)}</h3></th></tr>`;
          h += dia.reservas.map(filaTabla).join('');
        }
        h += '</tbody>';
      }
      h += '</table>';
    } else {
      for (const mes of grupos) {
        const n = mes.dias.reduce((s, d) => s + d.reservas.length, 0);
        h += `<section class="grupo-mes"><h2 class="cab-mes">${f.etiquetaMes(mes.clave)} <span class="cuenta">${plural(n, 'reserva', 'reservas')}</span></h2>`;
        for (const dia of mes.dias) {
          h += `<h3 class="cab-dia">${cabeceraDia(dia)}</h3><div class="tarjetas">${dia.reservas.map(tarjeta).join('')}</div>`;
        }
        h += '</section>';
      }
    }
    cont.innerHTML = h;
    return lista;
  }

  // ---------------------------------------------------------------- render: panel, meses, contadores
  function renderPanel() {
    const cuenta = new Map();
    let desayunos = 0;
    for (const r of estado.reservas) {
      for (const a of alertasDe(r)) {
        if (!cuenta.has(a.id)) cuenta.set(a.id, { n: 0, hechos: 0 });
        const c = cuenta.get(a.id);
        c.n++;
        if (a.id === 'twin1' && estado.hechos.has(r.loc)) c.hechos++;
      }
      if (esActiva(r) && r.desayuno) desayunos++;
    }
    const tipos = Object.values(rules.TIPOS).sort((a, b) => a.prioridad - b.prioridad);
    const F = estado.filtros;
    let h = '';
    let rojos = 0;
    for (const t of tipos) {
      const c = cuenta.get(t.id);
      if (!c) continue;
      const pendientes = c.n - c.hechos;
      if (t.nivel === 'rojo') rojos += pendientes;
      const extra = c.hechos ? `<span class="chip-sub">${c.hechos} hecho${c.hechos === 1 ? '' : 's'}</span>` : '';
      const resuelto = t.id === 'twin1' && pendientes === 0 ? ' resuelto' : '';
      h += `<button type="button" class="accion accion-${t.nivel}${resuelto}" data-alerta="${t.id}" aria-pressed="${F.alerta === t.id}">
        <span class="accion-num">${t.id === 'twin1' ? pendientes : c.n}</span><span class="accion-txt">${esc(t.titulo)}</span>${extra}</button>`;
    }
    if (desayunos) {
      h += `<button type="button" class="accion accion-neutra" data-alerta="desayuno" aria-pressed="${F.alerta === 'desayuno'}"><span class="accion-num">${desayunos}</span><span class="accion-txt"><span aria-hidden="true">🍳</span> Con desayuno</span></button>`;
    }
    if (!rojos) h = '<p class="todo-ok"><span aria-hidden="true">✓</span> Sin acciones rojas pendientes</p>' + h;
    $('#panel-chips').innerHTML = h;
    renderProgreso();
  }

  function renderProgreso() {
    const base = estado.reservas.filter((r) => !esCancelada(r));
    const hechas = base.filter((r) => estado.revisadas.has(r.loc)).length;
    const pct = base.length ? Math.round((hechas / base.length) * 100) : 0;
    $('#progreso').innerHTML = `<span class="progreso-txt">Revisadas <b>${hechas}</b> / ${base.length}</span>
      <span class="barra" role="progressbar" aria-label="Reservas revisadas" aria-valuemin="0" aria-valuemax="${base.length}" aria-valuenow="${hechas}"><span class="barra-relleno w-${Math.round(pct / 5) * 5}"></span></span>`;
  }

  function renderMeses() {
    const cuenta = new Map();
    for (const r of estado.reservas) {
      if (!pasaFiltros(r, ['mes'])) continue;
      const k = r.llegada.slice(0, 7);
      cuenta.set(k, (cuenta.get(k) || 0) + 1);
    }
    const total = Array.from(cuenta.values()).reduce((s, n) => s + n, 0);
    const meses = Array.from(new Set(estado.reservas.map((r) => r.llegada.slice(0, 7)))).sort();
    const F = estado.filtros;
    let h = `<button type="button" class="btn-mes" data-mes="todos" aria-pressed="${F.mes === 'todos'}">Todos <span class="cuenta">${total}</span></button>`;
    for (const m of meses) {
      h += `<button type="button" class="btn-mes" data-mes="${m}" aria-pressed="${F.mes === m}">${f.etiquetaMes(m)} <span class="cuenta">${cuenta.get(m) || 0}</span></button>`;
    }
    $('#meses').innerHTML = h;
  }

  function renderContadores(lista) {
    const conAlertas = lista.filter((r) => alertasDe(r).length).length;
    const rev = lista.filter((r) => estado.revisadas.has(r.loc)).length;
    const F = estado.filtros;
    let filtro = '';
    if (F.alerta) {
      const t = F.alerta === 'desayuno' ? { titulo: 'Con desayuno' } : rules.TIPOS[F.alerta];
      filtro = ` · Filtrando: <b>${esc(t.titulo)}</b> <button type="button" class="btn-link" data-accion="quitar-alerta">quitar</button>`;
    }
    $('#contadores').innerHTML = `Mostradas <b>${lista.length}</b> · Con alertas <b>${conAlertas}</b> · Revisadas <b>${rev}</b>${filtro}`;
  }

  function renderArchivos() {
    const filas = estado.lotes.reduce((s, l) => s + l.reservas.length, 0);
    $('#archivos').innerHTML = estado.lotes.map((l, i) =>
      `<span class="archivo"><span class="archivo-nombre" title="${esc(l.archivo)}">${esc(l.archivo)}</span> <span class="cuenta">${l.reservas.length}</span>` +
      `<button type="button" class="archivo-quitar" data-accion="quitar-archivo" data-indice="${i}" aria-label="Quitar ${esc(l.archivo)}">×</button></span>`
    ).join('') + `<span class="archivos-total">${plural(estado.reservas.length, 'reserva', 'reservas')}${filas !== estado.reservas.length ? ` (${filas - estado.reservas.length} repetidas)` : ''}</span>`;
  }

  /** Avisa a main.js de que cambió algo (contadores de la pestaña, nota para el jefe). */
  function avisarCambio() {
    document.dispatchEvent(new CustomEvent('rc:reservas-cambio'));
  }

  function render() {
    const hay = estado.lotes.length > 0;
    $('#vacio').hidden = hay;
    $('#contenido').hidden = !hay;
    $('#tab-reservas').classList.toggle('con-datos', hay);
    if (!hay) return;
    $('#vista-tabla').setAttribute('aria-pressed', String(estado.vista === 'tabla'));
    $('#vista-tarjetas').setAttribute('aria-pressed', String(estado.vista === 'tarjetas'));
    document.body.dataset.vista = estado.vista;
    renderArchivos();
    renderPanel();
    renderCruce();
    renderMeses();
    const lista = renderLista();
    renderContadores(lista);
  }

  /** Re-renderiza la lista intentando mantener el foco en el mismo control. */
  function renderConFoco() {
    const a = document.activeElement;
    const sel = a && a.dataset && a.dataset.loc && a.dataset.accion
      ? `[data-accion="${a.dataset.accion}"][data-loc="${CSS.escape(a.dataset.loc)}"]`
      : null;
    render();
    if (sel) {
      const nuevo = document.querySelector(sel);
      if (nuevo) nuevo.focus();
      else $('#lista').focus();
    }
  }

  // ---------------------------------------------------------------- acciones
  async function copiar(texto) {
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
      toast(`Copiado: ${texto}`);
    } catch (e) {
      toast('No se pudo copiar');
    }
  }

  function exportarCSV() {
    const lista = visibles();
    const num = (n) => (Number(n) || 0).toFixed(2).replace('.', ',');
    const campo = (v) => {
      const s = String(v === null || v === undefined ? '' : v);
      return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const cab = ['Localizador', 'Llegada', 'Salida', 'Noches', 'Titular', 'Canal', 'Booker', 'Tipo habitación', 'Habitación', 'Nº habitaciones',
      'Adultos', 'Niños', 'Pensión', 'Total', 'Pagado', 'Balance', 'Pago', 'Estado', 'Alertas', 'Revisada', 'Ref. canal', 'Cruce SiteMinder'];
    const filas = lista.map((r) => {
      const pago = rules.etiquetaPago(r);
      return [r.loc, f.fechaCorta(r.llegada), f.fechaCorta(r.salida), r.noches, r.titular, r.canal.etiqueta, r.booker, r.tipoHab, r.habitacion,
        r.estancia, r.adultos, r.ninos, r.pension, num(r.total), num(r.pagado), num(r.balance), pago ? pago.texto : '', r.estado,
        alertasDe(r).map((a) => a.texto).join(' | '), estado.revisadas.has(r.loc) ? 'Sí' : 'No',
        itemCruce(r) ? itemCruce(r).ref : '', itemCruce(r) ? (itemCruce(r).avisos.map((a) => a.texto).join(' | ') || 'Coincide') : ''];
    });
    const csv = '﻿' + [cab].concat(filas).map((fila) => fila.map(campo).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `reservas-revision-${estado.hoy}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exportadas ${plural(lista.length, 'reserva', 'reservas')}`);
  }

  function sincronizarControles() {
    const F = estado.filtros;
    $('#buscar').value = F.buscar;
    $('#f-ocultar-hoy').checked = F.ocultarHoy;
    $('#f-solo-alertas').checked = F.soloAlertas;
    $('#f-canceladas').checked = F.canceladas;
    $('#f-ocultar-revisadas').checked = F.ocultarRevisadas;
    $('#f-creacion-desde').value = F.creacionDesde;
    $('#f-creacion-hasta').value = F.creacionHasta;
  }

  // ---------------------------------------------------------------- eventos
  function enlazar() {
    const abrir = () => window.RC.abrirCarga();
    $('#btn-anadir').addEventListener('click', abrir);
    $('#dropzone').addEventListener('click', abrir);
    $('#dropzone').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); }
    });
    $('#btn-ejemplo').addEventListener('click', datosEjemplo);
    $('#btn-exportar').addEventListener('click', exportarCSV);
    $('#btn-imprimir').addEventListener('click', () => window.RC.ui.imprimir('reservas'));

    // Filtros
    let tBuscar = null;
    $('#buscar').addEventListener('input', (e) => {
      clearTimeout(tBuscar);
      tBuscar = setTimeout(() => { estado.filtros.buscar = e.target.value.trim(); render(); }, 120);
    });
    const interruptor = (id, clave) => $(id).addEventListener('change', (e) => { estado.filtros[clave] = e.target.checked; render(); });
    interruptor('#f-ocultar-hoy', 'ocultarHoy');
    interruptor('#f-solo-alertas', 'soloAlertas');
    interruptor('#f-canceladas', 'canceladas');
    interruptor('#f-ocultar-revisadas', 'ocultarRevisadas');
    $('#f-creacion-desde').addEventListener('change', (e) => { estado.filtros.creacionDesde = e.target.value; render(); });
    $('#f-creacion-hasta').addEventListener('change', (e) => { estado.filtros.creacionHasta = e.target.value; render(); });
    $('#btn-creacion-limpiar').addEventListener('click', () => {
      estado.filtros.creacionDesde = '';
      estado.filtros.creacionHasta = '';
      sincronizarControles();
      render();
    });
    $('#vista-tabla').addEventListener('click', () => { estado.vista = 'tabla'; render(); });
    $('#vista-tarjetas').addEventListener('click', () => { estado.vista = 'tarjetas'; render(); });

    $('#meses').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mes]');
      if (!b) return;
      estado.filtros.mes = b.dataset.mes;
      render();
      const nuevo = document.querySelector(`[data-mes="${b.dataset.mes}"]`);
      if (nuevo) nuevo.focus();
    });
    $('#panel-chips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-alerta]');
      if (!b) return;
      const id = b.dataset.alerta;
      estado.filtros.alerta = estado.filtros.alerta === id ? null : id;
      render();
      const nuevo = document.querySelector(`[data-alerta="${id}"]`);
      if (nuevo) nuevo.focus();
    });

    // Acciones dentro de la lista y contadores (delegación).
    $('#tab-reservas').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-accion]');
      if (!b) return;
      const loc = b.dataset.loc;
      switch (b.dataset.accion) {
        case 'copiar': copiar(loc); break;
        case 'copiar-ref': copiar(b.dataset.ref); break;
        case 'detalle':
          { const set = estado.verTodo ? estado.cerrados : estado.abiertos; if (set.has(loc)) set.delete(loc); else set.add(loc); }
          renderConFoco();
          break;
        case 'quitar-filtros':
          estado.filtros = Object.assign({}, FILTROS_INICIALES);
          sincronizarControles();
          render();
          break;
        case 'quitar-alerta':
          estado.filtros.alerta = null;
          render();
          break;
        case 'quitar-archivo':
          estado.lotes.splice(Number(b.dataset.indice), 1);
          recalcular();
          render();
          if (!estado.lotes.length) limpiarMensajes();
          avisarCambio();
          break;
        default:
      }
    });
    $('#lista').addEventListener('change', (e) => {
      const c = e.target;
      if (!c.dataset || !c.dataset.loc) return;
      const loc = c.dataset.loc;
      if (c.dataset.accion === 'revisada') {
        if (c.checked) estado.revisadas.add(loc); else estado.revisadas.delete(loc);
      } else if (c.dataset.accion === 'hecho') {
        if (c.checked) estado.hechos.add(loc); else estado.hechos.delete(loc);
      } else return;
      renderConFoco();
      avisarCambio();
    });

    // Atajo: "/" enfoca el buscador.
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && estado.lotes.length && !$('#tab-reservas').hidden) {
        e.preventDefault();
        $('#buscar').focus();
      }
    });

    // El turno cruza la medianoche: si cambia el día, se recalculan "hoy" y las alertas.
    setInterval(() => {
      const h = f.isoHoy();
      if (h !== estado.hoy) {
        estado.hoy = h;
        if (estado.lotes.length) { recalcular(); renderConFoco(); }
      }
    }, 60000);
  }

  /** Ficha con todo lo de la reserva, para apuntarla en la hoja sin abrir nada (la usa la Guía). */
  function htmlFicha(r) {
    const al = alertasDe(r).filter((a) => a.id !== 'variasHab' && !(a.id === 'twin1' && estado.hechos.has(r.loc)));
    const dato = (k, v) => `<span class="fi-dato"><span class="fi-k">${k}</span> ${v}</span>`;
    return `<div class="ficha">
      <div class="fi-cab"><b class="titular">${esc(r.titular || '(sin titular)')}</b>${chipEstado(r)}
        <button type="button" class="loc" data-act="copiar" data-texto="${esc(r.loc)}" title="Copiar localizador">${esc(r.loc)} <span aria-hidden="true">⧉</span></button>
        <span class="sub fi-creada">creada ${r.creacion ? `${f.fechaCorta(r.creacion)} ${esc(r.creacionHora)}` : '—'}</span></div>
      <div class="fi-datos">
        ${dato('Fechas', htmlFechas(r))}
        ${dato('Hab.', htmlHabitacion(r))}
        ${dato('Pers.', htmlPersonas(r))}
        ${dato('Pensión', esc(r.pension || '—'))}
        ${dato('Canal', chipCanal(r) + chipsExtra(r))}
        ${dato('Tarifa', esc(r.periodoTarifa || '—'))}
        ${dato('Pago', htmlPago(r))}
        ${dato('Total · Pagado · Balance', `${f.moneda(r.total)} · ${f.moneda(r.pagado)} · ${f.moneda(r.balance)}`)}
        ${r.booker && r.canal.id === 'empresa' ? dato('Booker', esc(r.booker)) : ''}
      </div>
      ${al.length ? `<ul class="alertas">${al.map((a) => `<li class="alerta alerta-${a.nivel}"><span class="alerta-texto">${esc(a.texto)}</span></li>`).join('')}</ul>` : ''}
    </div>`;
  }

  /** Reservas sin revisar, la más reciente primero (canceladas antiguas fuera). */
  function pendientes() {
    return estado.reservas
      .filter((r) => !estado.revisadas.has(r.loc) && (!esCancelada(r) || alertasDe(r).length))
      .sort((a, b) => `${b.creacion || ''} ${b.creacionHora || ''}`.localeCompare(`${a.creacion || ''} ${a.creacionHora || ''}`));
  }

  function marcarRevisada(loc, si) {
    if (si) estado.revisadas.add(loc); else estado.revisadas.delete(loc);
    render();
    avisarCambio();
  }

  /** Rojos pendientes (para el contador de la pestaña). */
  function contarRojos() {
    let n = 0;
    for (const r of estado.reservas) {
      for (const a of alertasDe(r)) if (a.nivel === 'rojo' && !(a.id === 'twin1' && estado.hechos.has(r.loc))) n++;
    }
    return n;
  }

  window.RC.reservasTab = {
    anadirLote,
    borrar: borrarTodo,
    render,
    contarRojos,
    htmlFicha,
    pendientes,
    marcarRevisada,
    setCruce: (c) => { cruce = c; render(); },
    reservas: () => estado.reservas,
    progreso: () => {
      const base = estado.reservas.filter((r) => !esCancelada(r));
      return { revisadas: base.filter((r) => estado.revisadas.has(r.loc)).length, total: base.length };
    },
  };

  enlazar();
  render();
})();
