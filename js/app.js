/*
 * ReserveChecker · Pestaña «Reservas del día» del Turno de noche. Todo en memoria: nada se envía (las marcas las guarda main.js en la pestaña).
 * La carga de archivos, el tema y «Borrar datos» los lleva main.js; aquí llegan los lotes ya leídos.
 */
(function () {
  'use strict';
  const { config, format: f, parser, rules } = window.RC;
  const $ = (sel) => document.querySelector(sel);
  const esc = f.escapeHtml;

  // ---------------------------------------------------------------- estado (en memoria)
  const FILTROS_INICIALES = {
    mes: 'todos', buscar: '', ocultarHoy: false, soloAlertas: false, canceladas: false,
    ocultarRevisadas: false, verSM: true, creacionDesde: '', creacionHasta: '', alerta: null,
  };
  const estado = {
    lotes: [],
    reservas: [],
    alertas: new Map(),
    revisadas: new Set(),
    halladas: new Map(), // loc → 'si' | 'no' (sin entrada = sin marcar)
    hechos: new Set(),
    abiertos: new Set(),
    cerrados: new Set(),
    inhouseAbierto: false,
    arriba: null, // localizador de la hoja que ahora está arriba del pilón (si se ha barajado)
    verTodo: false, // el detalle, plegado hasta que se pide
    diseno: 'pilon', // 'pilon' (por llegada, con el pilón al lado) | 'hora' (por hora de entrada) | 'llegada'
    sentido: 'nuevas', // cómo está la bandeja: 'nuevas' | 'antiguas' arriba
    separadas: new Set(), // las que ya se han sacado del pilón: no cuentan
    sinInhouse: true, // las In house no cuentan en el pilón
    ordenadas: new Set(), // ya puestas en el montón de su mes de llegada, en el orden en que se marcaron
    montones: 'ultima', // en cada montón queda encima la 'ultima' marcada o la 'primera'
    elegida: null, // la resaltada a la vez en la lista y en el pilón
    dia: null, // «Día del turno» (main.js): día de las llegadas que se separan
    pilonAbierto: false, // solo en pantallas estrechas
    filtros: Object.assign({}, FILTROS_INICIALES),
    vista: 'tiras', // 'tiras' (una reserva por fila) | 'tarjetas'
    tema: 'auto',
    hoy: f.isoHoy(),
  };

  // Solo se recuerda en este ordenador cómo se quiere ver la lista; de los huéspedes no se guarda nada.
  const PREFS = 'turno.reservas';
  const OPCIONES = { diseno: ['pilon', 'hora', 'llegada'], sentido: ['nuevas', 'antiguas'], vista: ['tiras', 'tarjetas'], montones: ['ultima', 'primera'] };
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) || '{}');
    // «vista» se guarda como «forma»: la «vista» antigua se grababa sola y no dice qué se eligió.
    const guardado = { diseno: p.diseno, sentido: p.sentido, vista: p.forma, montones: p.montones };
    for (const k of Object.keys(OPCIONES)) if (OPCIONES[k].includes(guardado[k])) estado[k] = guardado[k];
    if (p.sinInhouse === false) estado.sinInhouse = false;
  } catch (e) { /* sin almacenamiento */ }
  function preferir(clave, valor) {
    estado[clave] = valor;
    try {
      localStorage.setItem(PREFS, JSON.stringify({ diseno: estado.diseno, sentido: estado.sentido, forma: estado.vista, sinInhouse: estado.sinInhouse, montones: estado.montones }));
    } catch (e) { /* sin almacenamiento */ }
    render();
  }

  // ---------------------------------------------------------------- utilidades
  function sumarDias(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  }
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const esActiva = (r) => rules.categoriaEstado(r) === 'activa';
  const esCancelada = (r) => rules.categoriaEstado(r) === 'cancelada';
  const enCasa = (r) => f.clave(r.estado) === f.clave('EnCasa');
  const alertasDe = (r) => estado.alertas.get(r.loc) || [];

  /** Aviso rojo ya atendido: «Hecho» del Twin o «Solucionado» en la habitación sin asignar. */
  const hecha = (r, a) => (a.id === 'twin1' && estado.hechos.has(r.loc))
    || (a.id === 'sinHabitacion' && !!window.RC.turno?.alertaGestionada('sinAsignar', r.loc));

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
  function anadirLote(archivo, reservas, avisos, porEstancia = !!reservas[0]?.porEstancia) {
    limpiarMensajes();
    const antes = estado.reservas.length;
    estado.lotes.push({ archivo, reservas, avisos: avisos || [], porEstancia });
    recalcular();
    render();
    mostrarMensajes((avisos || []).slice(0, 20).map((a) => `${archivo}: ${a}`), 'aviso');
    const repetidas = antes + reservas.length - estado.reservas.length;
    return { total: estado.reservas.length, repetidas };
  }

  function recalcular() {
    estado.reservas = parser.ordenar(parser.combinar(estado.lotes));
    estado.alertas = rules.evaluar(estado.reservas, { hoy: estado.hoy });
    // Las marcas de reservas que ahora no están se conservan: pueden volver con el siguiente export.
    seguirMarcas();
    const meses = new Set(estado.reservas.map((r) => r.llegada.slice(0, 7)));
    if (estado.filtros.mes !== 'todos' && !meses.has(estado.filtros.mes)) estado.filtros.mes = 'todos';
  }

  /** El mismo localizador con o sin línea (summary por huésped o por estancia): la marca pasa al que esté cargado. */
  function seguirMarcas() {
    const locs = new Set(estado.reservas.map((r) => r.loc));
    const nuevos = (loc) => {
      if (locs.has(loc)) return [loc];
      const base = baseLoc(loc);
      const otros = estado.reservas.filter((r) => (loc === base ? baseLoc(r.loc) === base : r.loc === base)).map((r) => r.loc);
      return otros.length ? otros : [loc];
    };
    for (const k of ['revisadas', 'separadas', 'hechos', 'ordenadas']) estado[k] = new Set(Array.from(estado[k]).flatMap(nuevos));
    estado.halladas = new Map(Array.from(estado.halladas).flatMap(([loc, v]) => nuevos(loc).map((n) => [n, v])));
    if (estado.arriba) [estado.arriba] = nuevos(estado.arriba);
  }

  /** Quita los archivos de uno de los dos summary. */
  function quitarTipo(porEstancia) {
    estado.lotes = estado.lotes.filter((l) => esDeEstancia(l) !== porEstancia);
    recalcular();
    render();
    if (!estado.lotes.length) limpiarMensajes();
  }
  const esDeEstancia = (l) => l.porEstancia;

  function borrarTodo() {
    estado.lotes = [];
    estado.reservas = [];
    estado.alertas = new Map();
    estado.abiertos.clear();
    estado.elegida = null;
    estado.dia = null;
    estado.inhouseAbierto = false;
    estado.filtros = Object.assign({}, FILTROS_INICIALES);
    sincronizarControles();
    limpiarMensajes();
    render();
  }

  // ---------------------------------------------------------------- marcas hechas a mano (main.js las guarda en la pestaña)
  const marcas = () => ({
    revisadas: Array.from(estado.revisadas), halladas: Array.from(estado.halladas), separadas: Array.from(estado.separadas),
    hechos: Array.from(estado.hechos), ordenadas: Array.from(estado.ordenadas), arriba: estado.arriba,
  });
  function restaurarMarcas(m) {
    if (!m) return;
    estado.revisadas = new Set(m.revisadas);
    estado.halladas = new Map(m.halladas);
    estado.separadas = new Set(m.separadas);
    estado.hechos = new Set(m.hechos);
    estado.ordenadas = new Set(m.ordenadas);
    estado.arriba = m.arriba || null;
  }
  function borrarMarcas() {
    restaurarMarcas({});
    render();
  }

  // ---------------------------------------------------------------- datos de ejemplo (ficticios)
  function datosEjemplo() {
    const h = estado.hoy;
    const d = (n) => f.fechaCorta(sumarDias(h, n));
    const cab = parser.COLUMNAS.map((c) => (c.campo === 'titular' ? 'Cliente' : c.cabecera)).join('\t');
    const filas = [
      ['WIL/00900001', d(1), d(2), 1, 1, 'EJEMPLO , ANA', 'SELF (DIRECTOS)', 'Twin', 'Sólo Alojamiento', '102', '1 / 0', '95.00', '95.00', '0.00', `${d(-1)} 22:15`, '', '', 'Reservada', 'Individual Turistico', 'SELF (DIRECTOS)'],
      ['WIL/00900002', d(1), d(4), 1, 3, 'prueba garcía , luis', 'BOOKING.COM', 'Doble con Balcón', 'Alojamiento y Desayuno', '', '2 / 0', '412.50', '0.00', '412.50', `${d(-1)} 23:40`, '', '', 'Reservada', 'Empresa', 'SELF (DIRECTOS)'],
      ['WIL/00900003', d(3), d(5), 1, 2, 'Muestra , Carla', 'SELF (DIRECTOS)', 'Doble', 'Sólo Alojamiento', '', '2 / 1', '1,180.00', '500.00', '680.00', `${d(0)} 00:20`, '', '', 'Reservada', 'Individual Turistico', ''],
      ['WIL/00900004', d(33), d(36), 2, 6, 'Ficticia SL , Grupo', 'EXPEDIA TRAVEL', 'King', 'Sólo Alojamiento', '301', '4 / 0', '2,073.12', '0.00', '2,073.12', `${d(0)} 01:05`, '', '', 'Reservada', 'Individual Turistico', 'SELF (DIRECTOS)'],
    ];
    const tsv = [cab].concat(filas.map((f2) => f2.join('\t'))).join('\n');
    const lote = parser.parseTexto(tsv, 'ejemplo (ficticio).tsv');
    anadirLote('ejemplo (ficticio).tsv', lote.reservas, []);
    avisarCambio();
    toast('Cargadas 4 reservas ficticias de ejemplo');
  }

  // ---------------------------------------------------------------- filtros
  /** Las otras formas del nombre de una reserva, según el summary, las llegadas y SiteMinder. */
  function otrasFormas(r) {
    const it = itemCruce(r);
    const lle = llegadas.get(baseLoc(r.loc));
    return window.RC.reglas.nombres.deReserva({ nombre: r.titular, loc: r.loc }, { summary: estado.reservas, llegadas: lle ? [lle] : [], sm: it && it.e });
  }
  const htmlOtrosNombres = (r) => window.RC.ui.otrosNombres(otrasFormas(r).alternativas, (n) => `data-accion="copiar-ref" data-ref="${esc(n)}"`);

  function coincideBusqueda(r, q) {
    if (!q) return true;
    const k = f.clave(q);
    return r.claveTitular.includes(k) || f.clave(r.loc).includes(k) || r.habitaciones.some((h) => h.toLowerCase() === k)
      || window.RC.reglas.nombres.coincide(q, [r.titular].concat(otrasFormas(r).alternativas));
  }

  /** opciones.ignorar: lista de filtros a no aplicar (para contadores de pestañas). */
  function pasaFiltros(r, ignorar) {
    const F = estado.filtros;
    const no = (k) => !(ignorar && ignorar.includes(k));
    if (sinPapel(r.loc)) return false; // sin hoja en papel: al archivo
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
  /** Las que cuentan para la revisión: las marcadas «No hay papel» están archivadas. */
  const activas = () => estado.reservas.filter((r) => !sinPapel(r.loc));
  const visibles = () => estado.reservas.filter((r) => pasaFiltros(r));

  // ---------------------------------------------------------------- render: piezas
  /**
   * La forma de pago que se apunta: { texto, clase, titulo } o null si no se sabe.
   * En las directas, la de la columna del precio; en el resto, la que se deduce de Llegadas y del canal, como en Room rack.
   */
  function pagoApuntar(r) {
    const directa = r.canal.id === 'directo' ? rules.etiquetaPago(r) : null;
    if (directa) return { texto: directa.texto, clase: directa.texto === 'P.D' ? 'pd' : 'diners', titulo: directa.titulo };
    const l = filaConNotas(r);
    const p = window.RC.pagos.formaPago(Object.assign({}, l, { canal: r.canal, pendiente: r.balance }));
    if (p.texto === '?') return pagoSinNotas(r);
    const clases = { 'P.D': 'pd', BKT: 'bkt', DINERS: 'diners', CR: `cr${window.RC.ui.claseCR(r.canal)}` };
    return { texto: p.texto, clase: p.contradictorias ? 'duda' : clases[p.texto], titulo: p.motivos.join(' · ') };
  }

  /**
   * Sin notas de Ulysses. En Booking, la tarifa no reembolsable se cobra por adelantado (siempre ha coincidido con las notas);
   * la flexible suele pagarse en el hotel, pero no siempre. Expedia casi siempre es crédito. Lo probable lleva «?».
   */
  function pagoSinNotas(r) {
    if (r.canal.id === 'booking') {
      if (r.total > 0 && r.pagado !== null && r.pagado >= r.total - 0.01) return { texto: 'BKT', clase: 'bkt', titulo: 'Ya figura todo pagado en Ulysses' };
      const tarifa = reembolsoDe(r);
      if (tarifa.noRef === true) return { texto: 'BKT', clase: 'bkt', titulo: `No reembolsable según ${tarifa.fuente}: se paga por adelantado` };
      if (tarifa.noRef === false) return { texto: 'P.D ?', clase: 'pd probable', titulo: `Probable: tarifa flexible según ${tarifa.fuente}. Confírmalo` };
    }
    if (r.canal.id === 'expedia') return { texto: 'CR ?', clase: 'cr probable cr-expedia', titulo: 'Probable: Expedia casi siempre es crédito. Confírmalo' };
    return null;
  }

  /** Canal, discreto, y al lado la forma de pago en grande. Si no se sabe, se dice que falta: no se supone. */
  function chipCanal(r) {
    const c = r.canal;
    const titulo = c.nombre ? ` title="${esc(c.nombre)}"` : '';
    const texto = c.id === 'empresa' ? `<span class="canal-tipo">Empresa/Agencia</span> ${esc(c.etiqueta)}` : esc(c.etiqueta);
    const canal = `<span class="canal canal-txt"${titulo}><i class="canal-punto canal-${esc(c.clase)}" aria-hidden="true"></i>${texto}</span>`;
    const p = pagoApuntar(r);
    let pago = '';
    if (p) pago = `<b class="apuntar apuntar-${p.clase}" title="${esc(p.titulo)}">${esc(p.texto)}</b>`;
    else if (fueraDelListado(r)) {
      pago = '<b class="apuntar apuntar-falta" title="Llega después de la última fecha del listado de Llegadas">Fuera del listado: a mano</b>';
    } else if (!esCancelada(r)) {
      const pista = 'Ningún informe subido lo dice: míralo en la extranet o el email';
      pago = `<b class="apuntar apuntar-falta" title="${pista}">Pago ?</b>`;
    }
    return `<span class="canal-pago">${canal} ${pago}</span>`;
  }

  // Filas del listado de Llegadas por localizador base (las da main.js): traen el código de tarifa.
  let llegadas = new Map();
  // In House y Salidas de Ulysses también traen las notas y el tipo de pago.
  let otras = new Map();
  let hasta = null; // última fecha de un listado de Llegadas de varios días
  const fueraDelListado = (r) => !!hasta && r.llegada > hasta && !filaConNotas(r) && !esCancelada(r);
  const filaConNotas = (r) => llegadas.get(baseLoc(r.loc)) || otras.get(baseLoc(r.loc));
  function reembolsoDe(r) {
    const it = itemCruce(r);
    const pago = rules.etiquetaPago(r);
    return window.RC.pagos.reembolso({ pd: !!pago && pago.texto === 'P.D', tarifa: r.codigoTarifa, llegada: llegadas.get(baseLoc(r.loc)), canalId: r.canal.id, sm: it && it.e });
  }
  function chipReembolso(r) {
    const { noRef, fuente, choca } = reembolsoDe(r);
    if (noRef === null) return '<span class="chip chip-gris" title="Con los informes subidos no se puede saber">Reembolso: no se sabe</span>';
    return `<span class="chip ${noRef ? 'chip-noref' : 'chip-gris'}" title="Según ${esc(fuente)}">${noRef ? 'No reembolsable' : 'Reembolsable'}</span>`
      + (choca ? ' <span class="chip chip-ambar" title="Las de pago directo deberían ser reembolsables: compruébalo">Ojo: sale P.D</span>' : '');
  }

  function chipsExtra(r) {
    let h = chipReembolso(r);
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
    } else if (necesita && esActiva(r) && !hecha(r, { id: 'sinHabitacion' })) {
      numero = '<span class="sin-hab">SIN ASIGNAR</span>';
    } else {
      numero = '<span class="hab-libre" title="Sin número en el informe">sin nº</span>';
    }
    const n = Math.max(r.estancia, r.habitacionesReserva || 1);
    const varias = n > 1 ? `<span class="chip chip-ambar">${n} habitaciones</span>` : '';
    return `<span class="tipo-hab">${esc(r.tipoHab || '—')}</span> ${numero} ${varias}`;
  }

  function htmlPersonas(r) {
    const nin = r.ninos
      ? `<span class="pers-n"><b>${r.ninos}</b> ${r.ninos === 1 ? 'niño' : 'niños'}</span>`
      : '<span class="pers-n pers-cero">0 niños</span>';
    return `<span class="personas"><span class="pers-a"><b>${r.adultos}</b> ${r.adultos === 1 ? 'adulto' : 'adultos'}</span>${nin}</span>`;
  }

  const totalSM = (r) => { const it = itemCruce(r); return it ? it.e.total : null; };
  const htmlPrecio = (r) => window.RC.ui.precio(r.total, r.canal.id, totalSM(r));

  function htmlPago(r) {
    const e = rules.etiquetaPago(r);
    if (!e) {
      const hb = f.hotelbeds(r.total, r.canal.id, totalSM(r));
      if (hb) return `${htmlPrecio(r)}<span class="importe-sub">pagado ${r.pagado === null ? '—' : f.moneda(r.pagado)}</span>`;
      return `<span class="pago-neutro"><span>Total ${f.moneda(r.total)}</span><span>Pagado ${r.pagado === null ? '—' : f.moneda(r.pagado)}</span></span>`;
    }
    if (e.texto === 'P.D') {
      return `<span class="chip pago pago-${e.nivel}" title="${esc(e.titulo)}">P.D</span> <span class="importe">${r.balance === null ? '—' : f.moneda(r.balance)}</span><span class="importe-sub">pendiente de ${r.balance === r.total ? f.moneda(r.total) : htmlPrecio(r)}</span>`;
    }
    return `<span class="chip pago pago-${e.nivel}" title="${esc(e.titulo)}">${esc(e.texto)}</span> <span class="importe">${f.moneda(r.total)}</span>`; // Hotelbeds nunca es directa
  }

  /** Avisos menores (segmento, SELF): solo una chapa pequeña, sin colorear la fila. */
  function htmlMenores(r) {
    return alertasDe(r).filter((a) => a.menor)
      .map((a) => `<span class="chip chip-sm chip-ambar" title="${esc(a.texto)}">${a.id === 'facturarA' ? 'Poner SELF' : 'Poner segmento'}</span>`).join(' ');
  }

  function htmlAlertas(r) {
    const lista = alertasDe(r).filter((a) => a.id !== 'variasHab' && !a.menor); // ya se ve como etiqueta en Habitación
    if (!lista.length) return htmlMenores(r);
    return `${htmlMenores(r)}<ul class="alertas">${lista.map((a) => {
      const hecho = a.id === 'twin1'
        ? ` <label class="hecho"><input type="checkbox" data-accion="hecho" data-loc="${esc(r.loc)}"${estado.hechos.has(r.loc) ? ' checked' : ''}> Hecho</label>`
        : '';
      const tachada = hecha(r, a) ? ' alerta-hecha' : '';
      const solucionar = a.id === 'sinHabitacion' ? ` ${window.RC.ui.botonSolucionado(`sinAsignar|${r.loc}`)}` : '';
      return `<li class="alerta alerta-${a.nivel}${tachada}"><span class="alerta-texto">${esc(a.texto)}</span>${hecho}${solucionar}</li>`;
    }).join('')}</ul>`;
  }

  /** Botón para copiar el enlace de Ulysses + enlace para abrirlo en otra pestaña. */
  function htmlEnlace(r) {
    const url = window.RC.config.enlaceUlysses(r.loc);
    if (!url) return '';
    return `<span class="enlace-ulysses"><button type="button" class="loc loc-enlace" data-accion="copiar-enlace" data-url="${esc(url)}" title="Copiar el enlace de esta reserva en Ulysses"><span>Enlace</span><span class="loc-icono" aria-hidden="true">⧉</span><span class="sr-only"> (copiar enlace de Ulysses)</span></button>` +'</span>';
  }

  function htmlLocalizador(r) {
    return `<button type="button" class="loc" data-accion="copiar" data-loc="${esc(r.loc)}" title="Copiar localizador"><span>${esc(r.loc)}</span><span class="loc-icono" aria-hidden="true">⧉</span><span class="sr-only"> (copiar)</span></button>`;
  }

  // ---------------------------------------------------------------- cruce con SiteMinder (extra, no toca las alertas)
  let cruce = null;
  const baseLoc = (loc) => { const m = String(loc).match(/^([A-Z]{2,4}\/\d{5,})/); return m ? m[1] : String(loc); };
  const verSM = () => estado.filtros.verSM !== false;
  const itemCruce = (r) => (cruce && cruce.hay ? cruce.porLoc.get(baseLoc(r.loc)) || null : null);

  function botonRef(ref, canal) {
    return `<button type="button" class="loc loc-ref" data-accion="copiar-ref" data-ref="${esc(ref)}" title="Copiar la referencia del canal para buscarla en el email"><span class="ref-canal">${esc(canal || 'Canal')}</span><span>${esc(ref)}</span><span class="loc-icono" aria-hidden="true">⧉</span><span class="sr-only"> (copiar)</span></button>`;
  }
  /** La referencia del canal, de donde salga: SiteMinder, el summary (Localizador OTA o CM) o los listados de Ulysses. */
  function htmlRef(r) {
    const it = itemCruce(r);
    if (it) return botonRef(it.ref, it.e.canalSM);
    const l = filaConNotas(r);
    const ref = r.refOta || (l && l.otaRef) || r.refCm;
    if (ref) return botonRef(ref, r.canal.id === 'directo' ? 'Ref.' : r.canal.etiqueta);
    return r.canal.id === 'directo' || r.canal.id === 'sin' ? ''
      : '<span class="sin-ref" title="Sale al subir el informe de SiteMinder que la incluya">Ref. del canal: no sale en los informes</span>';
  }
  function htmlAvisosCruce(avisos) {
    return `<ul class="alertas alertas-cruce">${avisos.map((a) => `<li class="alerta alerta-${a.nivel}"><span class="alerta-texto">${window.RC.ui.importes(esc(a.texto))}</span></li>`).join('')}</ul>`;
  }
  /** Chips (No ref, Des+) y avisos del cruce de una reserva. */
  function htmlCruce(r) {
    const it = itemCruce(r);
    if (!it) return '';
    const chips = it.chips.filter((c) => c.clase !== 'noref').map((c) => `<span class="chip chip-sm chip-${c.clase}" title="Según la tarifa de SiteMinder">${esc(c.texto)}</span>`).join('');
    const ok = it.avisos.length ? '' : '<span class="chip chip-sm chip-ok" title="Coincide con SiteMinder">✓ SiteMinder</span>';
    return `<div class="cruce-reserva">${ok}${chips}${it.avisos.length ? htmlAvisosCruce(it.avisos.map((a) => ({ nivel: a.nivel, texto: `SiteMinder: ${a.texto}` }))) : ''}</div>`;
  }

  function htmlRevisada(r) {
    const id = `rev-${r.loc.replace(/[^\w-]/g, '_')}`;
    return `<label class="revisada" for="${id}"><input type="checkbox" id="${id}" data-accion="revisada" data-loc="${esc(r.loc)}"${estado.revisadas.has(r.loc) ? ' checked' : ''}><span class="revisada-texto">Revisada</span></label>`;
  }

  /** Marcador «la he encontrado o no», aparte de «Revisada». Pulsar el ya marcado lo quita. */
  function htmlHallada(r) {
    const id = `hal-${r.loc.replace(/[^\w-]/g, '_')}`;
    const valor = estado.halladas.get(r.loc);
    const boton = (v, signo, texto) => `<button type="button" class="hallada-${v}" id="${id}-${v}" data-accion="hallada" data-act="hallada" data-valor="${v}" data-loc="${esc(r.loc)}" aria-pressed="${valor === v}"><span aria-hidden="true">${signo}</span> <span class="hallada-texto">${texto}</span></button>`;
    return `<div class="hallada" role="group" aria-label="¿Está la hoja? ${esc(r.loc)}">${boton('si', '✓', 'Encontrada')}${boton('no', '✗', 'No hay papel')}</div>`;
  }

  function alternarHallada(loc, valor) {
    if (estado.halladas.get(loc) === valor) estado.halladas.delete(loc); else estado.halladas.set(loc, valor);
  }

  /**
   * Cuándo entró la reserva: «Booked At» de SiteMinder y, si no está, la creación en Ulysses (unos minutos después).
   * Sirve de orden aproximado de la bandeja de correo.
   */
  function entrada(r) {
    const it = itemCruce(r);
    if (it && it.e.reservadaEn) return { momento: it.e.reservadaEn, fuente: 'SiteMinder' };
    return { momento: r.creacion ? `${r.creacion} ${r.creacionHora || ''}`.trim() : '', fuente: 'Ulysses' };
  }

  function htmlEntrada(r) {
    const corto = (m) => `${m.slice(8, 10)}/${m.slice(5, 7)} <b>${m.slice(11, 16)}</b>`;
    const { momento, fuente } = entrada(r);
    const e = itemCruce(r) ? itemCruce(r).e : {};
    const partes = [];
    if (momento) partes.push(`Entró ${corto(momento)}${fuente === 'Ulysses' ? ' (Ulysses)' : ''}`);
    if (e.modificadaEn) partes.push(`modificada ${corto(e.modificadaEn)}`);
    if (e.canceladaEn) partes.push(`cancelada ${corto(e.canceladaEn)}`);
    return partes.length ? `<span class="entrada"><span aria-hidden="true">🕒</span> ${partes.join(' · ')}</span>` : '';
  }

  // Puesto de cada reserva en el pilón de papel: las del summary por hora de entrada.
  // La nº 1 es la más reciente, salvo que la bandeja se ponga con las antiguas arriba. Las separadas no cuentan, ni las In house
  // salvo que se desmarque «No contar In house».
  let pilon = new Map();
  let montones = []; // [{ mes: 'AAAA-MM', reservas }] por mes de llegada, cada una de arriba abajo
  let enMonton = new Map(); // loc → { n, total, mes }
  const mesCorto = (mes) => `${f.MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3)} ${mes.slice(2, 4)}`;

  // «No hay papel»: sale en los informes pero no existe la hoja, así que no cuenta en la bandeja ni en los montones.
  const sinPapel = (loc) => estado.halladas.get(loc) === 'no';

  function calcularMontones() {
    const porLoc = new Map(estado.reservas.map((r) => [r.loc, r]));
    const porMes = new Map();
    for (const loc of estado.ordenadas) {
      const r = porLoc.get(loc);
      if (!r || sinPapel(loc)) continue;
      const mes = r.llegada.slice(0, 7);
      if (!porMes.has(mes)) porMes.set(mes, []);
      porMes.get(mes).push(r);
    }
    montones = Array.from(porMes.keys()).sort().map((mes) => ({ mes, reservas: estado.montones === 'ultima' ? porMes.get(mes).reverse() : porMes.get(mes) }));
    enMonton = new Map(montones.flatMap((m) => m.reservas.map((r, i) => [r.loc, { n: i + 1, total: m.reservas.length, mes: m.mes }])));
  }

  function calcularPilon() {
    calcularMontones();
    const sentido = estado.sentido === 'nuevas' ? -1 : 1;
    const orden = estado.reservas.map((r) => ({ loc: r.loc, m: entrada(r).momento })).filter((x) => x.m)
      .sort((a, b) => a.m.localeCompare(b.m) * sentido);
    // Barajando: la marcada pasa a ser la 1 y las que iban antes se van al final, en el mismo orden.
    const i = orden.findIndex((x) => x.loc === estado.arriba);
    if (i > 0) orden.push(...orden.splice(0, i));
    const fuera = new Set(estado.sinInhouse ? estado.reservas.filter(enCasa).map((r) => r.loc) : []);
    const quedan = orden.filter((x) => !estado.separadas.has(x.loc) && !estado.ordenadas.has(x.loc) && !sinPapel(x.loc) && !fuera.has(x.loc));
    pilon = new Map(quedan.map((x, k) => [x.loc, { n: k + 1, total: quedan.length }]));
  }

  const ZONAS = ['principio', 'centro', 'final'];
  const zonaDe = (p) => ZONAS[Math.floor(((p.n - 1) * 3) / p.total)];
  const separable = (r) => !estado.ordenadas.has(r.loc) && (estado.separadas.has(r.loc) || (r.llegada === estado.dia && !esCancelada(r)));
  const botonSeparar = (r) => (separable(r)
    ? `<button type="button" class="puesto-separar" data-accion="separar" data-loc="${esc(r.loc)}" aria-pressed="${estado.separadas.has(r.loc)}" title="${estado.separadas.has(r.loc) ? 'Devolverla al pilón' : 'Ya la has sacado del pilón: deja de contar'}">${estado.separadas.has(r.loc) ? '✓ Separada' : 'Separar'}</button>` : '');
  const botonArriba = (r) => `<button type="button" class="puesto-arriba" data-accion="arriba" data-loc="${esc(r.loc)}" aria-pressed="${estado.arriba === r.loc}" title="Marcar que ahora tienes esta hoja arriba del todo">${estado.arriba === r.loc ? '⤒ Arriba' : '⤒ La tengo arriba'}</button>`;

  const botonOrdenada = (r) => {
    const si = estado.ordenadas.has(r.loc);
    if (!si && estado.separadas.has(r.loc)) return '';
    return `<button type="button" class="puesto-ordenada" data-accion="ordenada" data-loc="${esc(r.loc)}" aria-pressed="${si}" title="${si ? 'Devolverla a su sitio en la bandeja' : `Ya la has puesto en el montón de ${f.etiquetaMes(r.llegada.slice(0, 7))}`}">${si ? '✓' : '☐'} Ordenada</button>`;
  };

  function htmlPuesto(r) {
    const m = enMonton.get(r.loc);
    const p = pilon.get(r.loc);
    let sitio = '';
    if (m) sitio = `<span class="puesto-n"><b>${m.n}</b> de ${m.total}</span><span class="puesto-zona">montón ${mesCorto(m.mes)}</span>`;
    else if (p) sitio = `<span class="puesto-n"><b>${p.n}</b> de ${p.total}</span><span class="puesto-zona">${zonaDe(p)}</span><span class="puesto-mes">va a ${mesCorto(r.llegada.slice(0, 7))}</span>`;
    const h = sitio + botonOrdenada(r) + (p ? botonArriba(r) : '') + botonSeparar(r);
    return h ? `<div class="puesto" title="Puesto aproximado en el pilón de la bandeja">${h}</div>` : '';
  }

  /** Los montones por mes, debajo de la bandeja en el panel del pilón. */
  function htmlMontones() {
    if (!montones.length) return '';
    const grupos = montones.map((m) => `<li class="pilon-zona">${f.etiquetaMes(m.mes)} · ${plural(m.reservas.length, 'hoja', 'hojas')}</li>${m.reservas.map((r, i) => `<li class="pilon-hoja" data-hoja="${esc(r.loc)}">
        <button type="button" class="pilon-ir" data-accion="ir-reserva" data-loc="${esc(r.loc)}"><b class="pilon-n">${i + 1}</b>
          <span class="pilon-nombre">${esc(r.titular || r.loc)}</span>
          <span class="pilon-sub">llega ${f.fechaCorta(r.llegada).slice(0, 5)}</span></button>
        <div class="pilon-botones">${botonOrdenada(r)}</div></li>`).join('')}`).join('');
    const orden = estado.montones === 'ultima' ? 'la última marcada arriba' : 'la primera marcada arriba';
    return `<li class="pilon-montones"><b>Montones por mes</b> <button type="button" class="btn-link" data-accion="invertir-montones" title="Cambiar cuál queda arriba">${orden} ⇅</button></li>${grupos}`;
  }

  /** Panel lateral: el pilón de arriba abajo, con una tarjeta pequeña por hoja (no le afectan los filtros). */
  function htmlPilon() {
    const enPilon = estado.reservas.filter((r) => pilon.has(r.loc)).sort((a, b) => pilon.get(a.loc).n - pilon.get(b.loc).n);
    let zona = null;
    const items = enPilon.map((r) => {
      const p = pilon.get(r.loc);
      const titulo = zonaDe(p) === zona ? '' : `<li class="pilon-zona">${(zona = zonaDe(p))}</li>`;
      const marca = { si: '<span class="pilon-si">✓</span>', no: '<span class="pilon-no">✗</span>' }[estado.halladas.get(r.loc)] || '';
      const momento = entrada(r).momento;
      return `${titulo}<li class="pilon-hoja${estado.arriba === r.loc ? ' es-arriba' : ''}" data-hoja="${esc(r.loc)}">
        <button type="button" class="pilon-ir" data-accion="ir-reserva" data-loc="${esc(r.loc)}"><b class="pilon-n">${p.n}</b>
          <span class="pilon-nombre">${esc(r.titular || r.loc)}</span>
          <span class="pilon-sub">${momento.slice(8, 10)}/${momento.slice(5, 7)} ${momento.slice(11, 16)} · llega ${f.fechaCorta(r.llegada).slice(0, 5)}${enCasa(r) ? ' · In house' : ''}</span>${marca}</button>
        <div class="pilon-botones">${botonOrdenada(r)}${botonArriba(r)}${botonSeparar(r)}</div></li>`;
    }).join('');
    return `<aside class="pilon${estado.pilonAbierto ? ' abierto' : ''}" aria-label="Orden aproximado del pilón">
      <button type="button" class="pilon-cab" data-accion="abrir-pilon" aria-expanded="${estado.pilonAbierto}">Pilón · ${plural(enPilon.length, 'hoja', 'hojas')}${enMonton.size ? ` · ${plural(enMonton.size, 'ordenada', 'ordenadas')}` : ''}</button>
      <ol class="pilon-lista">${items}${htmlMontones()}</ol></aside>`;
  }

  /** Separar de golpe las que llegan el día del turno, o devolverlas. */
  function renderSeparar() {
    const faltan = estado.reservas.filter((r) => r.llegada === estado.dia && !esCancelada(r) && !estado.separadas.has(r.loc) && !estado.ordenadas.has(r.loc) && !sinPapel(r.loc)).length;
    let h = '';
    if (faltan) h += `<button type="button" class="btn btn-secundario btn-pequeno" data-accion="separar-todas">Separar las ${faltan} que llegan el ${f.fechaCorta(estado.dia).slice(0, 5)}</button>`;
    const fuera = activas().filter((r) => estado.separadas.has(r.loc)).length;
    if (fuera) h += `<span>${plural(fuera, 'separada', 'separadas')}, fuera del pilón</span> <button type="button" class="btn-link" data-accion="devolver-todas">deshacer</button>`;
    if (montones.length) h += `<span class="montones-resumen">Montones: ${montones.map((m) => `<b>${mesCorto(m.mes)}</b> ${m.reservas.length}`).join(' · ')}</span>`;
    $('#separar-barra').innerHTML = h;
  }

  function resaltar() {
    for (const el of document.querySelectorAll('#lista .elegida')) el.classList.remove('elegida');
    if (!estado.elegida) return;
    const sel = CSS.escape(estado.elegida);
    for (const el of document.querySelectorAll(`#lista [data-fila="${sel}"], #lista [data-hoja="${sel}"]`)) el.classList.add('elegida');
  }

  /** Resalta una reserva en los dos lados y lleva a la vista la del otro lado. */
  function elegir(loc, desde) {
    estado.elegida = loc;
    resaltar();
    const sel = CSS.escape(loc);
    if (desde === 'lista') {
      const hoja = document.querySelector(`#lista [data-hoja="${sel}"]`);
      const caja = hoja && hoja.closest('.pilon-lista');
      if (caja) caja.scrollTop += hoja.getBoundingClientRect().top - caja.getBoundingClientRect().top - caja.clientHeight / 3;
      return;
    }
    const tarjetaLista = document.querySelector(`#lista [data-fila="${sel}"]`);
    if (!tarjetaLista) { toast('Esa reserva no se ve con los filtros de ahora'); return; }
    const plegado = tarjetaLista.closest('details.inhouse');
    if (plegado) { plegado.open = true; estado.inhouseAbierto = true; }
    tarjetaLista.scrollIntoView({ block: 'center' });
  }

  function htmlDetalle(r) {
    const filas = [
      ['Localizador', esc(r.loc)],
      ['Creada', r.creacion ? `${f.fechaCorta(r.creacion)} ${esc(r.creacionHora)}` : '—'],
      ['Estado', esc(r.estado || '—') + (r.tipo ? ` · ${esc(r.tipo)}` : '')],
      ['Llegada → salida', `${f.fechaCorta(r.llegada)} → ${f.fechaCorta(r.salida) || '—'}`],
      ['Noches (PMS)', `${r.nochesHab} noches-habitación`],
      ['Precio noche/hab.', r.precioNoche !== null ? f.moneda(r.precioNoche) : '—'],
      ['Total · Pagado · Balance', `${htmlPrecio(r)} · ${r.pagado === null ? '—' : f.moneda(r.pagado)} · ${r.balance === null ? '—' : f.moneda(r.balance)}`],
      ['Pensión', esc(r.pension || '—')],
      ['Tarifa', esc(r.periodoTarifa || '—')],
      ['Booker', esc(r.booker || '—')],
      ...(r.segmento === null ? [] : [['Segmento', esc(r.segmento || '—')]]),
      ...(r.facturarA === null ? [] : [['Facturar a', esc(r.facturarA || '—')]]),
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
    const al = alertasDe(r).filter((a) => !a.menor);
    if (al.some((a) => a.nivel === 'rojo' && !hecha(r, a))) c.push('con-rojo');
    else if (al.some((a) => a.nivel === 'ambar' || (a.nivel === 'rojo' && a.id !== 'sinHabitacion'))) c.push('con-ambar');
    if (al.some((a) => a.id === 'twin1') && !estado.hechos.has(r.loc)) c.push('destacar-twin');
    if (estado.revisadas.has(r.loc)) c.push('es-revisada');
    return c.join(' ');
  }

  // ---------------------------------------------------------------- render: lista
  /** Ordenadas por hora de entrada y agrupadas por el día en que entraron; las que no tienen hora, al final. */
  function agruparPorEntrada(lista) {
    const puesto = (r) => (pilon.has(r.loc) ? pilon.get(r.loc).n : enMonton.has(r.loc) ? 1e7 : 2e7);
    const conHora = lista.slice().sort((a, b) => puesto(a) - puesto(b) || 0).map((r) => ({ r, m: entrada(r).momento }));
    const dias = [];
    for (const { r, m } of conHora) {
      const fecha = enMonton.has(r.loc) ? 'ordenadas' : estado.separadas.has(r.loc) ? 'separadas' : m.slice(0, 10);
      if (!dias.length || dias[dias.length - 1].fecha !== fecha) dias.push({ fecha, reservas: [] });
      dias[dias.length - 1].reservas.push(r);
    }
    return dias;
  }

  function cabeceraEntrada(dia) {
    let titulo = 'Sin hora de entrada';
    if (dia.fecha === 'separadas') titulo = 'Separadas';
    else if (dia.fecha === 'ordenadas') titulo = 'Ordenadas';
    else if (dia.fecha) titulo = `Entraron el ${f.etiquetaDia(dia.fecha)}`;
    return `${titulo} <span class="cuenta">${plural(dia.reservas.length, 'reserva', 'reservas')}</span>`;
  }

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

  // Los avisos de una reserva (Ulysses, SiteMinder y los pequeños), seguidos; vacío si no hay ninguno.
  const htmlAvisos = (r, clase) => {
    const h = `${htmlAlertas(r)}${verSM() ? htmlCruce(r) : ''}`;
    return h ? `<div class="${clase}">${h}</div>` : '';
  };

  /** Una reserva por fila, a todo lo ancho. Las columnas son fijas para que cuadren de una fila a otra. */
  function tira(r) {
    const abierto = estaAbierto(r);
    return `<article class="tarjeta tira reserva ${clasesFila(r)}" data-fila="${esc(r.loc)}" aria-label="${esc(r.titular)} ${esc(r.loc)}">
      <div class="ti-rev">${htmlRevisada(r)}</div>
      <div class="ti-titular">
        <h4 class="titular">${esc(r.titular || '(sin titular)')}</h4>
        ${htmlOtrosNombres(r)}
        <div class="t-chips">${chipEstado(r)}${chipCanal(r)}${chipsExtra(r)}</div>
        <div class="ti-enlaces">${htmlLocalizador(r)}${htmlEnlace(r)}${htmlRef(r)}</div>
      </div>
      <div class="ti-fechas">${htmlFechas(r)}${htmlEntrada(r)}</div>
      <div class="ti-hab"><span class="t-label">Habitación</span>${htmlHabitacion(r)}</div>
      <div class="ti-pers"><span class="t-label">Personas</span>${htmlPersonas(r)}</div>
      <div class="ti-pago"><span class="t-label">Pago</span>${htmlPago(r)}</div>
      <div class="ti-lado">${htmlPuesto(r)}<div class="ti-marcas">${htmlHallada(r)}${botonDetalle(r)}</div></div>
      ${htmlAvisos(r, 'ti-avisos')}
      ${abierto ? `<div class="ti-detalle">${htmlDetalle(r)}</div>` : ''}
    </article>`;
  }

  function tarjeta(r) {
    const abierto = estaAbierto(r);
    return `<article class="tarjeta reserva ${clasesFila(r)}" data-fila="${esc(r.loc)}" aria-label="${esc(r.titular)} ${esc(r.loc)}">
      <div class="t-arriba">
        <header class="t-cab">
          <h4 class="titular">${esc(r.titular || '(sin titular)')}</h4>
          ${htmlOtrosNombres(r)}
          <div class="t-chips">${chipEstado(r)}${chipCanal(r)}${chipsExtra(r)}</div>
        </header>
        <div class="t-lado">${htmlPuesto(r)}${htmlHallada(r)}</div>
      </div>
      ${htmlAvisos(r, 't-avisos')}
      <div class="t-fechas">${htmlFechas(r)}</div>
      ${htmlEntrada(r)}
      <div class="t-grid">
        <div><span class="t-label">Habitación</span>${htmlHabitacion(r)}</div>
        <div><span class="t-label">Personas</span>${htmlPersonas(r)}</div>
        <div class="t-pago"><span class="t-label">Pago</span>${htmlPago(r)}</div>
      </div>
      <footer class="t-pie">${htmlRevisada(r)}${htmlLocalizador(r)}${htmlEnlace(r)}${htmlRef(r)}${botonDetalle(r)}</footer>
      ${abierto ? htmlDetalle(r) : ''}
    </article>`;
  }

  /** Tabla o tarjetas de un conjunto de reservas. */
  function htmlGrupos(lista) {
    const porEntrada = estado.diseno === 'hora';
    const grupos = porEntrada ? [{ clave: null, dias: agruparPorEntrada(lista) }] : agrupar(lista);
    const cabecera = porEntrada ? cabeceraEntrada : cabeceraDia;
    let h = '';
    const enTiras = estado.vista === 'tiras';
    for (const mes of grupos) {
      const n = mes.dias.reduce((s, d) => s + d.reservas.length, 0);
      h += '<section class="grupo-mes">';
      if (!porEntrada) h += `<h2 class="cab-mes">${f.etiquetaMes(mes.clave)} <span class="cuenta">${plural(n, 'reserva', 'reservas')}</span></h2>`;
      for (const dia of mes.dias) {
        h += `<h3 class="cab-dia">${cabecera(dia)}</h3><div class="${enTiras ? 'tiras' : 'tarjetas'}">${dia.reservas.map(enTiras ? tira : tarjeta).join('')}</div>`;
      }
      h += '</section>';
    }
    return h;
  }

  function renderLista() {
    const lista = visibles();
    const cont = $('#lista');
    if (!lista.length) {
      cont.innerHTML = `<div class="sin-resultados"><p>No hay reservas con estos filtros.</p><button type="button" class="btn btn-secundario" data-accion="quitar-filtros">Quitar filtros</button></div>`;
      return lista;
    }
    const dentro = lista.filter(enCasa);
    const fuera = lista.filter((r) => !enCasa(r));
    let h = '';
    if (dentro.length) {
      // Plegadas en una sola tarjeta; al buscar o filtrar por una alerta se abre para que no se escondan.
      const abierta = estado.inhouseAbierto || !!estado.filtros.buscar || !!estado.filtros.alerta;
      h += `<details class="inhouse"${abierta ? ' open' : ''}><summary><b>In house</b> <span class="cuenta">${plural(dentro.length, 'reserva', 'reservas')}</span></summary>${htmlGrupos(dentro)}</details>`;
    }
    if (fuera.length) h += htmlGrupos(fuera);
    if (estado.diseno === 'pilon') {
      const antes = cont.querySelector('.pilon-lista');
      const scroll = antes ? antes.scrollTop : 0;
      cont.innerHTML = `<div class="con-pilon"><div class="col-lista">${h}</div>${htmlPilon()}</div>`;
      cont.querySelector('.pilon-lista').scrollTop = scroll;
      resaltar();
      return lista;
    }
    cont.innerHTML = h;
    resaltar();
    return lista;
  }

  // ---------------------------------------------------------------- render: panel, meses, contadores
  function renderPanel() {
    const cuenta = new Map();
    let desayunos = 0;
    for (const r of activas()) {
      for (const a of alertasDe(r)) {
        if (!cuenta.has(a.id)) cuenta.set(a.id, { n: 0, hechos: 0 });
        const c = cuenta.get(a.id);
        c.n++;
        if (hecha(r, a)) c.hechos++;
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
      const resuelto = ['twin1', 'sinHabitacion'].includes(t.id) && pendientes === 0 ? ' resuelto' : '';
      h += `<button type="button" class="accion accion-${t.nivel}${resuelto}" data-alerta="${t.id}" aria-pressed="${F.alerta === t.id}">
        <span class="accion-num">${['twin1', 'sinHabitacion'].includes(t.id) ? pendientes : c.n}</span><span class="accion-txt">${esc(t.titulo)}</span>${extra}</button>`;
    }
    if (desayunos) {
      h += `<button type="button" class="accion accion-neutra" data-alerta="desayuno" aria-pressed="${F.alerta === 'desayuno'}"><span class="accion-num">${desayunos}</span><span class="accion-txt"><span aria-hidden="true">🍳</span> Con desayuno</span></button>`;
    }
    if (!rojos) h = '<p class="todo-ok"><span aria-hidden="true">✓</span> Sin acciones rojas pendientes</p>' + h;
    $('#panel-chips').innerHTML = h;
    renderProgreso();
  }

  function renderProgreso() {
    const base = activas().filter((r) => !esCancelada(r));
    const hechas = base.filter((r) => estado.revisadas.has(r.loc)).length;
    const pct = base.length ? Math.round((hechas / base.length) * 100) : 0;
    $('#progreso').innerHTML = `<span class="progreso-txt">Revisadas <b>${hechas}</b> / ${base.length}</span>
      <span class="barra" role="progressbar" aria-label="Reservas revisadas" aria-valuemin="0" aria-valuemax="${base.length}" aria-valuenow="${hechas}"><span class="barra-relleno w-${Math.round(pct / 5) * 5}"></span></span>`;
  }

  function renderMeses() {
    const cuenta = new Map();
    for (const r of activas()) {
      if (!pasaFiltros(r, ['mes'])) continue;
      const k = r.llegada.slice(0, 7);
      cuenta.set(k, (cuenta.get(k) || 0) + 1);
    }
    const total = Array.from(cuenta.values()).reduce((s, n) => s + n, 0);
    const meses = Array.from(new Set(activas().map((r) => r.llegada.slice(0, 7)))).sort();
    const F = estado.filtros;
    let h = `<button type="button" class="btn-mes" data-mes="todos" aria-pressed="${F.mes === 'todos'}">Todos <span class="cuenta">${total}</span></button>`;
    for (const m of meses) {
      h += `<button type="button" class="btn-mes" data-mes="${m}" aria-pressed="${F.mes === m}">${f.etiquetaMes(m)} <span class="cuenta">${cuenta.get(m) || 0}</span></button>`;
    }
    $('#meses').innerHTML = h;
  }

  function htmlArriba() {
    const r = estado.reservas.find((x) => x.loc === estado.arriba && !estado.ordenadas.has(x.loc) && !sinPapel(x.loc));
    return r ? ` · Arriba del pilón: <b>${esc(r.titular || r.loc)}</b> <button type="button" class="btn-link" data-accion="quitar-arriba">volver al orden inicial</button>` : '';
  }

  /** Cuadra lo que trae el summary con las tarjetas que hay de verdad en pantalla, y dice cuáles no están y por qué. */
  function renderRecuento() {
    const enPantalla = new Set(Array.from(document.querySelectorAll('#lista [data-fila]'), (e) => e.dataset.fila));
    const archivadas = estado.reservas.length - activas().length;
    const fuera = activas().filter((r) => !enPantalla.has(r.loc));
    const canceladas = fuera.filter(esCancelada);
    const faltan = fuera.filter((r) => !esCancelada(r));
    const sinLeer = estado.lotes.flatMap((l) => l.avisos).filter((a) => a.includes('se ignora'));
    const plegadas = estado.reservas.filter((r) => enPantalla.has(r.loc) && enCasa(r)).length;
    const quien = (r) => `${esc(r.titular || r.loc)} (llega ${f.fechaCorta(r.llegada).slice(0, 5)})`;
    let h = `<p><b>${estado.reservas.length}</b> en el informe · <b>${enPantalla.size}</b> en pantalla`;
    if (plegadas) h += ` (${plegadas} dentro de «In house»)`;
    if (canceladas.length) h += ` · ${plural(canceladas.length, 'cancelada oculta', 'canceladas ocultas')}`;
    if (archivadas) h += ` · ${archivadas} en el archivo (sin papel)`;
    h += '</p>';
    const aMano = activas().filter(fueraDelListado).length;
    if (aMano) h += `<p>${aMano === 1 ? '1 llega' : `${aMano} llegan`} después del ${f.fechaCorta(hasta)}, fuera del listado de Llegadas: revisar a mano.</p>`;
    if (faltan.length) h += `<p class="recuento-ojo">⚠ No se ven ${faltan.length} por los filtros: ${faltan.map(quien).join(' · ')} <button type="button" class="btn-link" data-accion="quitar-filtros">Quitar filtros</button></p>`;
    if (sinLeer.length) h += `<p class="recuento-ojo">⚠ ${plural(sinLeer.length, 'fila del informe no se ha podido leer', 'filas del informe no se han podido leer')}: ${sinLeer.map(esc).join(' · ')}</p>`;
    $('#recuento').innerHTML = h;
  }

  /** Las marcadas «No hay papel», plegadas aparte para poder recuperarlas. */
  function renderArchivoPapel() {
    const caja = $('#archivo-papel');
    const lista = estado.reservas.filter((r) => sinPapel(r.loc));
    const abierta = !!caja.querySelector('details[open]');
    caja.innerHTML = lista.length ? `<details class="inhouse"${abierta ? ' open' : ''}><summary><b>Archivo: no hay papel</b> <span class="cuenta">${lista.length}</span></summary><ul class="archivo-lista">${lista.map((r) =>
      `<li><span><b>${esc(r.titular || r.loc)}</b> · ${esc(r.loc)} · llega ${f.fechaCorta(r.llegada).slice(0, 5)}</span>` +
      `<button type="button" class="btn btn-secundario btn-pequeno" data-accion="recuperar" data-loc="${esc(r.loc)}">Recuperar</button></li>`).join('')}</ul></details>` : '';
  }

  function renderContadores(lista) {
    renderRecuento();
    renderArchivoPapel();
    const conAlertas = lista.filter((r) => alertasDe(r).length).length;
    const rev = lista.filter((r) => estado.revisadas.has(r.loc)).length;
    const F = estado.filtros;
    let filtro = '';
    if (F.alerta) {
      const t = F.alerta === 'desayuno' ? { titulo: 'Con desayuno' } : rules.TIPOS[F.alerta];
      filtro = ` · Filtrando: <b>${esc(t.titulo)}</b> <button type="button" class="btn-link" data-accion="quitar-alerta">quitar</button>`;
    }
    $('#contadores').innerHTML = `Mostradas <b>${lista.length}</b> · Con alertas <b>${conAlertas}</b> · Revisadas <b>${rev}</b>${filtro}${htmlArriba()}`;
  }

  function renderArchivos() {
    const filas = estado.lotes.reduce((s, l) => s + l.reservas.length, 0);
    $('#archivos').innerHTML = estado.lotes.map((l, i) =>
      `<span class="archivo"><span class="archivo-nombre" title="${esc(l.archivo)}">${esc(l.archivo)}</span> <span class="cuenta">${esDeEstancia(l) ? 'estancia · ' : ''}${l.reservas.length}</span>` +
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
    $('#vista-tabla').setAttribute('aria-pressed', String(estado.vista === 'tiras'));
    $('#vista-tarjetas').setAttribute('aria-pressed', String(estado.vista === 'tarjetas'));
    document.body.dataset.vista = estado.vista;
    $('#diseno').value = estado.diseno;
    $('#sentido').value = estado.sentido;
    $('#sin-inhouse').setAttribute('aria-pressed', String(estado.sinInhouse));
    calcularPilon();
    renderSeparar();
    renderArchivos();
    renderPanel();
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
    const enPilon = a && a.closest && a.closest('.pilon') ? '.pilon ' : '';
    render();
    if (sel) {
      const nuevo = document.querySelector(enPilon + sel);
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
      'Adultos', 'Niños', 'Pensión', 'Total', 'Pagado', 'Balance', 'Pago', 'Estado', 'Alertas', 'Revisada', 'Ref. canal', 'Cruce SiteMinder', 'Enlace Ulysses'];
    const filas = lista.map((r) => {
      const pago = rules.etiquetaPago(r);
      return [r.loc, f.fechaCorta(r.llegada), f.fechaCorta(r.salida), r.noches, r.titular, r.canal.etiqueta, r.booker, r.tipoHab, r.habitacion,
        r.estancia, r.adultos, r.ninos, r.pension, num(r.total), num(r.pagado), num(r.balance), pago ? pago.texto : '', r.estado,
        alertasDe(r).map((a) => a.texto).join(' | '), estado.revisadas.has(r.loc) ? 'Sí' : 'No',
        itemCruce(r) ? itemCruce(r).ref : '', itemCruce(r) ? (itemCruce(r).avisos.map((a) => a.texto).join(' | ') || 'Coincide') : '',
        window.RC.config.enlaceUlysses(r.loc) || ''];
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
    $('#f-ver-sm').checked = F.verSM !== false;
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
    interruptor('#f-ver-sm', 'verSM');
    $('#f-creacion-desde').addEventListener('change', (e) => { estado.filtros.creacionDesde = e.target.value; render(); });
    $('#f-creacion-hasta').addEventListener('change', (e) => { estado.filtros.creacionHasta = e.target.value; render(); });
    $('#btn-creacion-limpiar').addEventListener('click', () => {
      estado.filtros.creacionDesde = '';
      estado.filtros.creacionHasta = '';
      sincronizarControles();
      render();
    });
    $('#diseno').addEventListener('change', (e) => preferir('diseno', e.target.value));
    $('#sentido').addEventListener('change', (e) => preferir('sentido', e.target.value));
    $('#sin-inhouse').addEventListener('click', () => preferir('sinInhouse', !estado.sinInhouse));
    $('#vista-tabla').addEventListener('click', () => preferir('vista', 'tiras'));
    $('#vista-tarjetas').addEventListener('click', () => preferir('vista', 'tarjetas'));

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
        case 'copiar-enlace': copiar(b.dataset.url); break;
        case 'detalle':
          { const set = estado.verTodo ? estado.cerrados : estado.abiertos; if (set.has(loc)) set.delete(loc); else set.add(loc); }
          renderConFoco();
          break;
        case 'arriba':
          estado.arriba = estado.arriba === loc ? null : loc;
          renderConFoco();
          break;
        case 'separar':
          if (estado.separadas.has(loc)) estado.separadas.delete(loc); else estado.separadas.add(loc);
          renderConFoco();
          break;
        case 'ordenada':
          if (estado.ordenadas.has(loc)) estado.ordenadas.delete(loc); else { estado.ordenadas.add(loc); estado.separadas.delete(loc); }
          renderConFoco();
          break;
        case 'invertir-montones':
          preferir('montones', estado.montones === 'ultima' ? 'primera' : 'ultima');
          break;
        case 'separar-todas':
          for (const r of estado.reservas) if (r.llegada === estado.dia && !esCancelada(r) && !estado.ordenadas.has(r.loc) && !sinPapel(r.loc)) estado.separadas.add(r.loc);
          render();
          break;
        case 'devolver-todas':
          estado.separadas.clear();
          render();
          break;
        case 'ir-reserva':
          // En móvil el pilón tapa la lista: se pliega para ver la reserva.
          if (window.matchMedia('(max-width: 900px)').matches) {
            estado.pilonAbierto = false;
            const panel = b.closest('.pilon');
            panel.classList.remove('abierto');
            panel.querySelector('.pilon-cab').setAttribute('aria-expanded', 'false');
          }
          elegir(loc, 'pilon');
          break;
        case 'abrir-pilon':
          estado.pilonAbierto = !estado.pilonAbierto;
          b.parentElement.classList.toggle('abierto', estado.pilonAbierto);
          b.setAttribute('aria-expanded', String(estado.pilonAbierto));
          break;
        case 'quitar-arriba':
          estado.arriba = null;
          render();
          break;
        case 'hallada':
          alternarHallada(loc, b.dataset.valor);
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
        case 'recuperar':
          marcarHallada(b.dataset.loc, 'no'); // volver a marcar lo quita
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
    $('#lista').addEventListener('click', (e) => {
      const fila = e.target.closest('[data-fila]');
      if (fila && !e.target.closest('button, input, label, a, summary, select')) elegir(fila.dataset.fila, 'lista');
    });

    // Recordar si las In house están abiertas. Imprimir incluye siempre las In house.
    $('#lista').addEventListener('click', (e) => {
      const s = e.target.closest('.inhouse > summary');
      if (s) estado.inhouseAbierto = !s.parentElement.open;
    });
    window.addEventListener('beforeprint', () => { const d = $('#lista .inhouse'); if (d) d.open = true; });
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
    const al = alertasDe(r).filter((a) => a.id !== 'variasHab' && !a.menor && !hecha(r, a));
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
        ${dato('Total · Pagado · Balance', `${htmlPrecio(r)} · ${f.moneda(r.pagado)} · ${f.moneda(r.balance)}`)}
        ${r.booker && r.canal.id === 'empresa' ? dato('Booker', esc(r.booker)) : ''}
      </div>
      ${htmlMenores(r)}
      ${al.length ? `<ul class="alertas">${al.map((a) => `<li class="alerta alerta-${a.nivel}"><span class="alerta-texto">${esc(a.texto)}</span>${a.id === 'sinHabitacion' ? ` ${window.RC.ui.botonSolucionado(`sinAsignar|${r.loc}`)}` : ''}</li>`).join('')}</ul>` : ''}
    </div>`;
  }

  /** Reservas sin revisar, la más reciente primero (canceladas antiguas fuera). */
  function pendientes() {
    return activas()
      .filter((r) => !estado.revisadas.has(r.loc) && (!esCancelada(r) || alertasDe(r).length))
      .sort((a, b) => `${b.creacion || ''} ${b.creacionHora || ''}`.localeCompare(`${a.creacion || ''} ${a.creacionHora || ''}`));
  }

  function marcarRevisada(loc, si) {
    if (si) estado.revisadas.add(loc); else estado.revisadas.delete(loc);
    render();
    avisarCambio();
  }

  function marcarHallada(loc, valor) {
    alternarHallada(loc, valor);
    render();
    avisarCambio();
  }

  /** Rojos pendientes (para el contador de la pestaña). */
  function contarRojos() {
    let n = 0;
    for (const r of activas()) {
      for (const a of alertasDe(r)) if (a.nivel === 'rojo' && !hecha(r, a)) n++;
    }
    return n;
  }

  window.RC.reservasTab = {
    anadirLote,
    quitarTipo,
    lotes: () => estado.lotes.map((l) => ({ archivo: l.archivo, porEstancia: esDeEstancia(l), n: l.reservas.length })),
    borrar: borrarTodo,
    marcas,
    restaurarMarcas,
    borrarMarcas,
    render,
    contarRojos,
    // Para la pestaña Alertas: los rojos de cada reserva y si es P.D con tarifa no reembolsable.
    graves: () => activas().map((r) => ({
      r,
      alertas: alertasDe(r).filter((a) => a.nivel === 'rojo' && !(a.id === 'twin1' && estado.hechos.has(r.loc))),
      choca: !esCancelada(r) && !!reembolsoDe(r).choca,
    })).filter((x) => x.alertas.length || x.choca),
    htmlFicha,
    pendientes,
    marcarRevisada,
    htmlHallada,
    marcarHallada,
    setCruce: (c) => { cruce = c; render(); },
    /** Tras cambiar nombres: vuelve a ordenar y a revisar los avisos. No pinta (lo hace setCruce). */
    reordenar: () => {
      estado.reservas = parser.ordenar(estado.reservas);
      estado.alertas = rules.evaluar(estado.reservas, { hoy: estado.hoy });
    },
    setDia: (d) => { estado.dia = d; },
    setLlegadas: (filas) => { llegadas = new Map(filas.map((x) => [baseLoc(x.loc), x])); },
    setHasta: (d) => { hasta = d; },
    setOtras: (filas) => { otras = new Map(filas.map((x) => [baseLoc(x.loc), x])); },
    reservas: () => estado.reservas,
    /** Dónde está la hoja de una reserva (localizador base) en el pilón: puesto, separada o In house. */
    sitio: (locBase) => {
      const suyas = estado.reservas.filter((r) => baseLoc(r.loc) === locBase);
      const r = suyas.find((x) => pilon.has(x.loc));
      if (r) return Object.assign({ zona: zonaDe(pilon.get(r.loc)) }, pilon.get(r.loc));
      const m = suyas.find((x) => enMonton.has(x.loc));
      if (m) return Object.assign({}, enMonton.get(m.loc));
      if (suyas.some((x) => estado.separadas.has(x.loc))) return { separada: true };
      if (suyas.length && suyas.every((x) => sinPapel(x.loc))) return { sinPapel: true };
      if (estado.sinInhouse && suyas.some(enCasa)) return { enCasa: true };
      return null;
    },
    progreso: () => {
      const base = activas().filter((r) => !esCancelada(r));
      return { revisadas: base.filter((r) => estado.revisadas.has(r.loc)).length, total: base.length };
    },
  };

  enlazar();
  render();
})();
