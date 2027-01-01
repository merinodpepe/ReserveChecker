/*
 * Turno de noche · Arranque: pestañas, zona de carga común, detección de informes, avisos de hora,
 * tema, «Borrar datos» y «Borrar marcas».
 * Los informes viven solo en memoria: al recargar hay que volver a subirlos. Lo marcado a mano se guarda en la pestaña.
 */
(function () {
  'use strict';
  const RC = window.RC;
  const { format: f, ui, registro, reglas, config, comun } = RC;
  const $ = ui.$;
  const esc = ui.esc;

  const PESTANAS = ['checklist', 'alertas', 'listados', 'reservas', 'parejas', 'cruce', 'salidas', 'turno', 'roomrack', 'llegadas', 'imprimir', 'mossos', 'nota'];
  const NOMBRES_INFORME = {
    summary: 'Summary de reservas', llegadas: 'Llegadas', salidas: 'Salidas', inhouse: 'Huéspedes Alojados', siteminder: 'SiteMinder',
  };

  // ---------------------------------------------------------------- estado (solo memoria)
  const T = {
    informes: { llegadas: new Map(), salidas: null, inhouse: null, siteminder: [], smrooms: [], summary: [], servicios: null, serviciosfecha: null },
    marcas: null,
    dia: null,
    diaManual: false,
    diaInHouse: null, // «hoy» del In House si se cambia a mano; si no, el día en que se entró al turno
    calc: {},
    activa: 'checklist',
  };
  function marcasVacias() {
    return {
      checklist: new Set(), welcome: new Set(), ticks: new Set(), ordenados: new Set(), noEncontrados: new Set(), depositos: new Set(), alertas: new Set(), noSolucionables: new Set(), cerradas: new Set(), diario: new Map(), facturas: new Map(), observaciones: '', orden: {},
    };
  }
  T.marcas = marcasVacias();
  T.reservas = () => (RC.reservasTab ? RC.reservasTab.reservas() : []);
  T.pestanaActiva = () => T.activa;

  // ---------------------------------------------------------------- día del turno
  function diaPorDefecto() { return diaEntradaTurno(); }
  function deducirDia() { return T.diaManual && T.dia ? T.dia : diaPorDefecto(); }
  // La fecha que se prepara (llegadas/salidas) siempre es la siguiente a la de entrada.
  T.diaOperativo = () => ui.sumarDias(T.dia || diaPorDefecto(), 1);

  // ---------------------------------------------------------------- cálculo
  function todasLlegadas() {
    const filas = Array.from(T.informes.llegadas.values()).flatMap((l) => l.filas);
    return RC.informes.llegadas.completar(filas, T.reservas());
  }
  /**
   * Las de las pestañas que trabajan un día (comparar, Arrivals, depósitos, alertas): los listados de un día enteros
   * y, de un listado de varios días, solo el día posterior al cierre.
   */
  function llegadasDeUnDia() {
    const filas = Array.from(T.informes.llegadas.values()).filter((l) => l.fecha === T.diaOperativo()).flatMap((l) => l.filas);
    return RC.informes.llegadas.completar(filas, T.reservas());
  }
  /** Llegadas del día del turno (o el último listado de un día subido), completadas con el summary. */
  T.llegadasDelTurno = () => {
    const l = T.informes.llegadas.get(T.diaOperativo());
    return l ? Object.assign({}, l, { filas: RC.informes.llegadas.completar(l.filas, T.reservas()) }) : null;
  };
  /** Las filas de cada informe, para la ficha de una hoja que no aparece. */
  T.fuentesFicha = () => ({
    llegadas: (T.llegadasDelTurno() || { filas: [] }).filas, summary: T.reservas(),
    sm: siteminderCombinado(), rooms: habitacionesCombinado(), arrivals: T.calc.arrivals,
  });
  function siteminderCombinado() {
    return comun.fijarCanceladas(comun.combinarPorRef(T.informes.siteminder), T.informes.siteminder, habitacionesCombinado());
  }
  function habitacionesCombinado() {
    return comun.combinarPorRef(T.informes.smrooms);
  }

  /** Día en que se entró al turno: de madrugada (antes de las 9) es ayer; el resto, hoy. */
  const diaEntradaTurno = () => {
    const ahora = new Date();
    const hoy = f.isoHoy(ahora);
    return ahora.getHours() < 9 ? ui.sumarDias(hoy, -1) : hoy;
  };
  /** «Hoy» del In House del room rack (se hace antes del cierre): el día de entrada al turno, salvo que se cambie. */
  T.diaRoomRack = () => T.diaInHouse || T.dia || diaEntradaTurno();

  /** Donde un informe dice «Unknown» y otro sabe el nombre, se usa ese en todas las pestañas (y para ordenar). */
  function ponerNombresReales() {
    const filas = (id) => (T.informes[id] && T.informes[id].filas) || [];
    const deVarios = (lista) => Array.from(lista).flatMap((l) => l.filas);
    reglas.nombres.ponerReales({
      summary: T.reservas(),
      listados: deVarios(T.informes.llegadas.values()).concat(filas('salidas'), filas('inhouse'), filas('servicios')),
      sm: deVarios(T.informes.siteminder),
      rooms: deVarios(T.informes.smrooms),
    });
    if (RC.reservasTab && RC.reservasTab.reordenar) RC.reservasTab.reordenar();
  }

  T.salidasDelTurno = () => {
    const l = T.informes.salidas;
    return l ? Object.assign({}, l, { fecha: T.diaOperativo(), filas: l.filas.filter((r) => r.salida === T.diaOperativo()) }) : null;
  };

  /** Llegadas del turno y, para los días que solo salen en «booked on» / «modified on», las de cualquier listado subido. */
  function llegadasParaComparar(delDia, sm) {
    const completos = new Set(sm.filter((r) => !r.parcial).map((r) => r.llegada));
    const extra = new Set(sm.filter((r) => r.parcial && !completos.has(r.llegada)).map((r) => r.llegada));
    const yaEstan = new Set(delDia.map((r) => r.llegada));
    return delDia.concat(todasLlegadas().filter((r) => extra.has(r.llegada) && !yaEstan.has(r.llegada)));
  }

  function recalcular() {
    T.dia = deducirDia();
    comun.marcarParciales(T.informes.smrooms);
    comun.marcarParciales(T.informes.siteminder, T.informes.smrooms);
    ponerNombresReales();
    const salidas = T.salidasDelTurno()?.filas || [];
    const inhouse = T.informes.inhouse ? T.informes.inhouse.filas : [];
    const llegadas = llegadasDeUnDia();
    const summary = T.reservas();
    const fuentesTarifa = { rooms: habitacionesCombinado(), summary, salidas, llegadas: todasLlegadas() };
    const conTarifa = (r) => r.canal.id !== 'booking' ? r : { ...r, tarifaBooking: reglas.roomrack.tarifaBooking(r, inhouse.concat(salidas), fuentesTarifa) };
    T.calc.salidas = reglas.salidas.analizar(salidas.map(conTarifa), { inhouse });
    T.calc.creditos = reglas.salidas.creditosACerrar(T.calc.salidas);
    T.calc.roomrack = reglas.roomrack.analizar(inhouse, { ...fuentesTarifa, dia: T.diaRoomRack() });
    const smCombinado = siteminderCombinado();
    const paraComparar = llegadasParaComparar(llegadas, smCombinado);
    // Salidas y Llegadas traen la referencia del canal: sirve para casar reservas que el summary deja como «Unknown».
    const conRef = salidas.concat(todasLlegadas());
    T.calc.comparacion = reglas.llegadas.comparar(smCombinado, { llegadas: paraComparar, summary, salidas });
    const hoy = RC.informes.llegadas.completar(T.informes.llegadas.get(T.dia)?.filas || [], summary);
    T.calc.hoy = reglas.llegadas.arrivals(hoy.map(r => r.canal.id !== 'booking' ? r :
      { ...r, tarifaBooking: reglas.roomrack.tarifaBooking(r, hoy, fuentesTarifa) }), { summary });
    T.calc.arrivals = reglas.llegadas.arrivals(llegadas, { summary });
    const delTurno = T.llegadasDelTurno();
    T.calc.orden = delTurno ? reglas.orden.hojas({ llegadas: delTurno.filas, summary, sm: siteminderCombinado(), rooms: habitacionesCombinado(), dia: delTurno.fecha || T.diaOperativo() }) : [];
    T.calc.parejas = reglas.parejas.emparejarHojas(summary, { sm: siteminderCombinado(), rooms: habitacionesCombinado(), salidas: conRef, dia: T.diaOperativo() });
    const faltan = new Set(T.calc.comparacion.fechas.flatMap((d) => d.faltanEnUlysses.map((x) => x.sm.ref)));
    T.calc.cruce = reglas.cruce.cruzar(summary, { sm: siteminderCombinado(), rooms: habitacionesCombinado(), salidas: conRef, faltan });
    if (RC.reservasTab && RC.reservasTab.setDia) RC.reservasTab.setDia(T.diaOperativo());
    if (RC.reservasTab && RC.reservasTab.setLlegadas) RC.reservasTab.setLlegadas(todasLlegadas());
    if (RC.reservasTab && RC.reservasTab.setHasta) {
      RC.reservasTab.setHasta(Array.from(T.informes.llegadas.values()).filter((l) => l.rango).map((l) => l.rango.hasta).sort().pop() || null);
    }
    if (RC.reservasTab && RC.reservasTab.setOtras) RC.reservasTab.setOtras([].concat((T.informes.salidas && T.informes.salidas.filas) || [], (T.informes.inhouse && T.informes.inhouse.filas) || []));
    if (RC.reservasTab && RC.reservasTab.setCruce) RC.reservasTab.setCruce(T.calc.cruce);
    calcularAlertas(paraComparar, { salidas, inhouse, summary });
    recalcularNota();
  }

  function calcularAlertas(llegadas, o) {
    const sm = reglas.cruce.entradasSM(siteminderCombinado(), habitacionesCombinado());
    const juntas = reglas.alertas.reunir({
      comparacion: reglas.alertas.comparar(sm, { llegadas, summary: o.summary, salidas: o.salidas }),
      inhouse: o.inhouse,
      cruce: T.calc.cruce,
      salidas: T.calc.salidas,
      roomrack: T.calc.roomrack,
      arrivals: T.calc.arrivals,
      reservas: RC.reservasTab && RC.reservasTab.graves ? RC.reservasTab.graves() : [],
    });
    T.calc.alertas = { lista: reglas.alertas.ordenar(juntas.lista, T.diaOperativo()), sinComprobar: juntas.sinComprobar };
  }

  /** «Sin habitación»: el summary y Llegadas escriben el localizador con o sin línea; la marca vale para los dos. */
  function idsDe(id) {
    const [tipo, loc] = id.split('|');
    if (tipo !== 'sinAsignar') return [id];
    const base = loc.split('/').slice(0, 2).join('/');
    const marcadas = [...T.marcas.alertas, ...T.marcas.noSolucionables];
    return [id].concat(marcadas.filter((m) => m !== id && (m === `${tipo}|${base}` || (loc === base && m.startsWith(`${tipo}|${base}/`)))));
  }
  T.estadoAlerta = (id) => {
    const ids = idsDe(id);
    return ids.some((i) => T.marcas.noSolucionables.has(i)) ? 'no-solucionable' : ids.some((i) => T.marcas.alertas.has(i)) ? 'corregido' : '';
  };
  T.alertaGestionada = (tipo, loc) => !!T.estadoAlerta(tipo + '|' + loc);
  T.gestionarAlerta = (id, estado) => {
    for (const i of idsDe(id)) {
      T.marcas.alertas.delete(i);
      T.marcas.noSolucionables.delete(i);
    }
    if (estado === 'corregido') T.marcas.alertas.add(id);
    if (estado === 'no-solucionable') T.marcas.noSolucionables.add(id);
    recalcularNota();
    for (const tab of ['alertas', 'checklist', 'llegadas', 'cruce', 'nota']) renderTab(tab);
    if (RC.reservasTab) RC.reservasTab.render();
    guardarMarcas();
  };

  /** La comparación con SiteMinder sin lo que ya está marcado como solucionado. */
  function comparacionPendiente() {
    const c = T.calc.comparacion;
    if (!c) return c;
    const precioOk = (i) => (i.precio.distinto && T.alertaGestionada('precio', i.g.locBase) ? Object.assign({}, i, { precio: Object.assign({}, i.precio, { distinto: false }) }) : i);
    return Object.assign({}, c, { fechas: c.fechas.map((d) => Object.assign({}, d, {
      faltanEnUlysses: d.faltanEnUlysses.filter((i) => !T.alertaGestionada('falta', i.sm.ref)),
      canceladas: d.canceladas.filter((i) => !(i.activaEnUlysses && T.alertaGestionada('cancelada', i.g.locBase))),
      canceladasUlysses: d.canceladasUlysses.filter((i) => !T.alertaGestionada('cancelada', i.g.locBase)),
      coinciden: d.coinciden.map(precioOk), modificadas: d.modificadas.map(precioOk),
    })) });
  }

  function recalcularNota() {
    const pasos = RC.checklistDatos.todosLosPasos();
    const pendientes = pasos.filter((p) => !T.marcas.checklist.has(p.id));
    const faltan = Object.keys(NOMBRES_INFORME).filter((id) => !hayInforme(id)).map((id) => NOMBRES_INFORME[id]);
    T.calc.nota = reglas.nota.generar({
      fecha: T.dia, salidas: T.calc.salidas, roomrack: T.calc.roomrack, comparacion: comparacionPendiente(), arrivals: T.calc.arrivals.map((a) => Object.assign({}, a, { especialSinAsignar: a.especialSinAsignar && !T.alertaGestionada('sinAsignar', a.r.loc), twin1: a.twin1 && !T.alertaGestionada('twin', a.r.loc) })),
      depositosHechos: T.marcas.depositos,
      checklist: { total: pasos.length, hechos: pasos.length - pendientes.length, pendientes: pendientes.map((p) => `${p.seccion} · ${p.titulo}`) },
      faltan, observaciones: T.marcas.observaciones,
    });
    renderBadges();
  }
  T.recalcularNota = recalcularNota;
  T.refrescar = () => { recalcular(); renderTodo(); };

  T.hayInforme = (id) => hayInforme(id);
  function hayInforme(id) {
    if (id === 'summary' || id === 'estancia') return !!RC.reservasTab?.lotes().some((l) => l.porEstancia === (id === 'estancia'));
    if (id === 'llegadas') return T.informes.llegadas.size > 0;
    if (id === 'siteminder') return T.informes.siteminder.length > 0;
    if (id === 'smrooms') return T.informes.smrooms.length > 0;
    return !!T.informes[id];
  }

  // ---------------------------------------------------------------- marcas: sobreviven a recargar, hasta cerrar la pestaña
  // Solo localizadores, pasos, números de factura y las observaciones; de los informes no se guarda nada.
  const CLAVE_MARCAS = 'turno.marcas';
  const CONJUNTOS = ['checklist', 'welcome', 'ticks', 'ordenados', 'noEncontrados', 'depositos', 'alertas', 'noSolucionables', 'cerradas'];
  const avisosCerrados = new Set();

  function fotoMarcas() {
    const turno = {};
    for (const k of CONJUNTOS) turno[k] = Array.from(T.marcas[k]);
    turno.diario = Array.from(T.marcas.diario);
    turno.facturas = Array.from(T.marcas.facturas);
    turno.observaciones = T.marcas.observaciones;
    turno.orden = Object.assign({}, T.marcas.orden);
    return { turno, reservas: RC.reservasTab.marcas(), grapadas: RC.tabs.parejas.marcas(), dia: T.diaManual ? T.dia : null, diaVersion: 2, diaInHouse: T.diaInHouse, avisos: Array.from(avisosCerrados), columnasOriginales: RC.tabs.listados.foto() };
  }
  /** ¿Hay algo marcado a mano? (las fechas y los avisos cerrados no cuentan). */
  const hayMarcas = (foto) => Object.values(foto.turno).concat(Object.values(foto.reservas), [foto.grapadas]).some((v) => v && v.length);

  function guardarMarcas() {
    const foto = fotoMarcas();
    const hay = hayMarcas(foto);
    $('#btn-borrar-marcas').hidden = !hay;
    const hayColumnas = Object.keys(foto.columnasOriginales).length > 0;
    $('#btn-guardar-progreso').hidden = !hay && !hayColumnas;
    try {
      if (hay || hayColumnas || Object.keys(foto.turno.orden).length || foto.dia || foto.diaInHouse || foto.avisos.length) sessionStorage.setItem(CLAVE_MARCAS, JSON.stringify(Object.assign({ huellas: huellasPendientes }, foto)));
      else sessionStorage.removeItem(CLAVE_MARCAS);
    } catch (e) { /* sin almacenamiento */ }
  }

  function aplicarFoto(foto) {
    for (const k of CONJUNTOS) T.marcas[k] = new Set(foto.turno[k] || []);
    T.marcas.diario = new Map(foto.turno.diario || []);
    T.marcas.facturas = new Map(foto.turno.facturas);
    T.marcas.observaciones = foto.turno.observaciones || '';
    T.marcas.orden = Object.assign({}, foto.turno.orden);
    RC.reservasTab.restaurarMarcas(foto.reservas);
    RC.tabs.parejas.restaurarMarcas(foto.grapadas);
    if (foto.dia) { T.diaManual = true; T.dia = foto.diaVersion === 2 ? foto.dia : ui.sumarDias(foto.dia, -1); }
    T.diaInHouse = foto.diaInHouse || null;
    for (const a of foto.avisos) avisosCerrados.add(a);
    RC.tabs.listados.restaurar(foto.columnasOriginales);
  }

  function recuperarMarcas() {
    try {
      const foto = JSON.parse(sessionStorage.getItem(CLAVE_MARCAS));
      if (!foto) return false;
      aplicarFoto(foto);
      huellasPendientes = foto.huellas || {};
      return hayMarcas(foto);
    } catch (e) { return false; /* sin almacenamiento o dato ilegible */ }
  }

  // ---------------------------------------------------------------- archivo de progreso (para incógnito: la ventana se cierra y se pierde todo)
  /** Huellas del último archivo recuperado: con ellas se avisa de lo que ha cambiado, hasta dar «Entendido». */
  let huellasPendientes = {};

  const filasDeInformes = () => ({
    summary: T.reservas(),
    llegadas: Array.from(T.informes.llegadas.values()).flatMap((l) => l.filas),
    inhouse: T.informes.inhouse && T.informes.inhouse.filas,
    salidas: T.informes.salidas && T.informes.salidas.filas,
    siteminder: siteminderCombinado(),
    habitaciones: habitacionesCombinado(),
  });

  function guardarProgreso() {
    const foto = fotoMarcas();
    const huellas = Object.assign(RC.progreso.huellas(RC.progreso.claves(foto), filasDeInformes()), huellasPendientes);
    const ahora = new Date();
    const dos = (n) => String(n).padStart(2, '0');
    const url = URL.createObjectURL(new Blob([RC.progreso.escribir(foto, huellas, ahora)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `progreso-turno-${f.isoHoy(ahora)}-${dos(ahora.getHours())}${dos(ahora.getMinutes())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    ui.toast('Progreso guardado en Descargas');
  }

  function exportarDiagnostico() {
    const fuentes = Object.assign(filasDeInformes(), {
      servicios: T.informes.servicios?.filas, serviciosfecha: T.informes.serviciosfecha?.filas,
    });
    const datos = RC.diagnostico.generar({
      versionWeb: document.querySelector('script[src^="js/main.js?"]').getAttribute('src').split('?v=')[1],
      dia: T.dia, operativo: T.diaOperativo(), inhouse: T.diaRoomRack(), manual: T.diaManual,
      fuentes, cargas: cargasDiagnostico, summaryLotes: RC.reservasTab.lotes(), alertas: T.calc.alertas?.lista, sinComprobar: T.calc.alertas?.sinComprobar,
      rack: T.calc.roomrack, estadoAlerta: T.estadoAlerta, comparacion: T.calc.comparacion?.fechas,
      conteos: { arrivals: T.calc.arrivals?.length, salidas: T.calc.salidas?.length, roomrack: T.calc.roomrack?.length, orden: T.calc.orden?.length, cruces: T.calc.cruce?.items?.length },
    });
    const url = URL.createObjectURL(new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `diagnostico-turno-${T.dia}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    ui.toast('Diagnóstico sin nombres ni referencias reales guardado');
  }

  function recuperarProgreso(nombre, texto) {
    let d;
    try { d = RC.progreso.leer(texto); } catch (e) { mensajes([`"${nombre}": ${e.message}.`], 'error'); return; }
    aplicarFoto(RC.progreso.fusionar(fotoMarcas(), d.marcas));
    huellasPendientes = Object.assign({}, huellasPendientes, d.huellas);
    recalcular();
    renderTodo();
    guardarMarcas();
    const cuando = new Date(d.guardado);
    ui.toast(`Recuperado lo guardado el ${f.fechaCorta(f.isoHoy(cuando)).slice(0, 5)} a las ${cuando.toTimeString().slice(0, 5)}`);
  }

  /** Hojas de modificación o cancelación de hoy que pueden estar en la bandeja y no salen en el summary. */
  function renderBandeja() {
    const el = $('#aviso-bandeja');
    const { items, desde } = T.calc.parejas || { items: [] };
    const hoy = items.filter((it) => it.cuando && it.cuando.slice(0, 10) >= desde);
    const dm = (iso) => (iso ? f.fechaCorta(iso).slice(0, 5) : '¿?');
    el.hidden = !hoy.length;
    el.innerHTML = hoy.length ? `<p><strong>También en la bandeja: ${ui.plural(hoy.length, 'hoja de modificación o cancelación', 'hojas de modificación o cancelación')} de hoy.</strong></p>
      <ul>${hoy.map((it) => `<li>${it.tipo === 'cancelacion' ? 'Cancelada' : 'Modificada'} ${esc(it.cuando.slice(11, 16))} · <b>${esc(it.nombres[0])}</b> · ${esc(it.canal)} · llega ${dm(it.llegada)} → ${it.hoy ? 'la original también es de hoy (pila)' : `la original, en el carpetero (${dm(it.llegada)})`}</li>`).join('')}</ul>
      <button type="button" class="btn btn-secundario btn-mini" data-ir="parejas">Ver para grapar</button>` : '';
  }

  function renderCambios() {
    const el = $('#aviso-progreso');
    const lista = RC.progreso.cambios(huellasPendientes, filasDeInformes());
    el.hidden = !lista.length;
    el.innerHTML = lista.length ? `<p><strong>Desde que guardaste el progreso han cambiado: vuelve a mirarlas.</strong> Siguen marcadas.</p>
      <ul>${lista.map((c) => {
    const nombre = c.fila && (c.fila.huesped || c.fila.titular);
    return `<li>${nombre ? `${esc(nombre)} · ` : ''}<b>${esc(c.clave)}</b>: ${c.falta ? 'ya no sale en los informes' : `cambia ${esc(c.campos.join(', '))}`}</li>`;
  }).join('')}</ul>
      <button type="button" class="btn btn-secundario btn-mini" data-act="cambios-vistos">Entendido</button>` : '';
  }

  function borrarMarcas() {
    T.marcas = marcasVacias();
    huellasPendientes = {};
    RC.reservasTab.borrarMarcas();
    RC.tabs.parejas.restaurarMarcas([]);
    recalcular();
    renderTodo();
    guardarMarcas();
    ui.toast('Marcas borradas');
  }

  // ---------------------------------------------------------------- render
  function badge(nombre, n, nivel) {
    const el = document.querySelector(`[data-badge="${nombre}"]`);
    if (!el) return;
    el.textContent = n ? String(n) : '';
    el.className = `badge${n ? ` badge-${nivel}` : ''}`;
  }
  function renderBadges() {
    const c = T.calc;
    badge('alertas', c.alertas ? c.alertas.lista.filter((a) => !T.estadoAlerta(a.id)).length : 0, 'rojo');
    badge('reservas', RC.reservasTab ? RC.reservasTab.contarRojos() : 0, 'rojo');
    const cr = c.cruce && c.cruce.hay ? c.cruce.resumen : null;
    badge('parejas', c.parejas ? c.parejas.items.length : 0, 'ambar');
    const crRojos = cr ? cr.rojos - c.cruce.soloSM.filter((x) => x.nivel === 'rojo' && T.alertaGestionada('falta', x.e.ref)).length : 0;
    badge('cruce', cr ? (crRojos || cr.ambar) : 0, crRojos ? 'rojo' : 'ambar');
    const salR = (c.salidas || []).filter((a) => a.alertas.some((x) => x.nivel === 'rojo' && !T.alertaGestionada(x.id === 'pendiente' ? 'pendiente' : 'otra|' + (x.id || 'salidas'), a.r.loc))).length;
    const salA = (c.salidas || []).filter((a) => a.alertas.some((x) => x.nivel !== 'rojo')).length;
    badge('salidas', salR || salA, salR ? 'rojo' : 'ambar');
    const rrR = (c.roomrack || []).filter((a) => a.avisos.some((x) => x.nivel === 'rojo' && !T.alertaGestionada(x.id === 'pendiente' ? 'pendiente' : 'otra|' + (x.id || 'roomrack'), a.r.loc))).length;
    const rrPend = (c.roomrack || []).filter((a) => !T.marcas.welcome.has(a.r.loc)).length;
    badge('turno', RC.tabs.turno.pendientes(T), 'ambar');
    badge('roomrack', rrR || rrPend, rrR ? 'rojo' : 'gris');
    let lleR = 0;
    for (const d of (c.comparacion && c.comparacion.fechas) || []) {
      lleR += d.faltanEnUlysses.filter((x) => !T.alertaGestionada('falta', x.sm.ref)).length + d.canceladas.filter((x) => x.activaEnUlysses && !T.alertaGestionada('cancelada', x.g.locBase)).length + d.canceladasUlysses.filter((x) => !T.alertaGestionada('cancelada', x.g.locBase)).length
        + d.coinciden.concat(d.modificadas).filter((x) => x.precio.distinto && !T.alertaGestionada('precio', x.g.locBase)).length;
    }
    lleR += (c.arrivals || []).filter((a) => (a.especialSinAsignar && !T.alertaGestionada('sinAsignar', a.r.loc)) || (a.twin1 && !T.alertaGestionada('twin', a.r.loc))).length;
    badge('llegadas', lleR, 'rojo');
    badge('nota', c.nota ? c.nota.total : 0, 'gris');
  }

  function renderInformes() {
    const chips = [];
    const chip = (id, tab, texto, detalle, quitar) => chips.push(
      `<span class="inf inf-ok"><button type="button" class="inf-ir" data-act="ir" data-tab="${tab}" title="${esc(detalle)}"><span aria-hidden="true">✓</span> ${esc(texto)}</button>` +
      `<button type="button" class="inf-quitar" data-act="quitar-informe" data-informe="${quitar}" aria-label="Quitar ${esc(texto)}">×</button></span>`);
    const falta = (id, tab) => chips.push(`<span class="inf inf-falta"><button type="button" class="inf-ir" data-act="abrir-carga" title="Falta: ${esc(NOMBRES_INFORME[id])}">${esc(NOMBRES_INFORME[id])}: falta</button></span>`);
    const lotes = RC.reservasTab ? RC.reservasTab.lotes() : [];
    for (const [porEstancia, id, nombre] of [[false, 'summary', 'Summary'], [true, 'estancia', 'Summary estancia']]) {
      const suyos = lotes.filter((l) => l.porEstancia === porEstancia);
      if (suyos.length) chip(id, 'reservas', `${nombre} · ${suyos.reduce((s, l) => s + l.n, 0)}`, suyos.map((l) => l.archivo).join(', '), id);
      else if (!porEstancia) falta('summary', 'reservas');
      else chips.push('<span class="inf inf-falta"><button type="button" class="inf-ir" data-act="abrir-carga" title="Opcional: para cruzar cancelaciones y modificaciones">Summary estancia: opcional</button></span>');
    }
    if (T.informes.llegadas.size) {
      const varios = Array.from(T.informes.llegadas.values()).filter((l) => l.rango);
      if (varios.length) {
        const fechas = varios.map((l) => l.fecha).sort();
        chip('llegadas', 'llegadas', `Llegadas ${f.fechaCorta(fechas[0]).slice(0, 5)}–${f.fechaCorta(fechas[fechas.length - 1]).slice(0, 5)} · ${varios.reduce((s, l) => s + l.filas.length, 0)}`, varios[0].archivo, 'llegadas|rango');
      }
      for (const [fecha, l] of Array.from(T.informes.llegadas.entries()).sort()) {
        if (!l.rango) chip('llegadas', 'llegadas', `Llegadas ${f.fechaCorta(fecha).slice(0, 5)} · ${l.filas.length}`, l.archivo, `llegadas|${fecha}`);
      }
    } else falta('llegadas', 'llegadas');
    if (T.informes.salidas) chip('salidas', 'salidas', `Salidas ${T.informes.salidas.fecha ? f.fechaCorta(T.informes.salidas.fecha).slice(0, 5) : ''} · ${T.informes.salidas.filas.length}`, T.informes.salidas.archivo, 'salidas');
    else falta('salidas', 'salidas');
    if (T.informes.inhouse) chip('inhouse', 'roomrack', `In House · ${T.informes.inhouse.filas.length}`, T.informes.inhouse.archivo, 'inhouse');
    else falta('inhouse', 'roomrack');
    // Cada archivo de SiteMinder dice qué es: las llegadas de un día, o solo reservas nuevas / modificadas.
    const nombreSM = { reservadas: 'nuevas', modificadas: 'modificadas', canceladas: 'canceladas' };
    const resumenSM = (lotes, habitaciones) => {
      const grupos = new Map();
      for (const l of lotes) {
        const tipo = comun.tipoNovedades(l.filas, habitaciones);
        if (!grupos.has(tipo)) grupos.set(tipo, []);
        grupos.get(tipo).push(l);
      }
      return Array.from(grupos).sort((a, b) => a[0].localeCompare(b[0])).map(([tipo, suyos]) => {
        const filas = comun.combinarPorRef(suyos);
        const n = new Set(filas.map((r) => r.ref)).size;
        if (tipo) return `${nombreSM[tipo]} ${n}`;
        const dias = Array.from(new Set(filas.map((r) => r.llegada))).sort().map((x) => f.fechaCorta(x).slice(0, 5));
        return `llegadas ${dias.length > 2 ? `${dias[0]}–${dias[dias.length - 1]}` : dias.join(' y ')} · ${n}`;
      }).join(' + ');
    };
    const sm = T.informes.siteminder;
    if (sm.length) chip('siteminder', 'llegadas', `SiteMinder ${resumenSM(sm, T.informes.smrooms)}`, sm.map((l) => l.archivo).join(', '), 'siteminder');
    if (!sm.some((l) => !comun.tipoNovedades(l.filas, T.informes.smrooms))) falta('siteminder', 'llegadas');
    if (T.informes.smrooms.length) chip('smrooms', 'cruce', `SiteMinder habitaciones: ${resumenSM(T.informes.smrooms)}`, T.informes.smrooms.map((l) => l.archivo).join(', '), 'smrooms');
    if (T.informes.servicios) chip('servicios', 'imprimir', `Servicios · ${T.informes.servicios.filas.length}`, T.informes.servicios.archivo, 'servicios');
    if (T.informes.serviciosfecha) chip('serviciosfecha', 'imprimir', 'Servicios por Fecha', T.informes.serviciosfecha.archivo, 'serviciosfecha');
    const n = Object.keys(NOMBRES_INFORME).filter(hayInforme).length;
    $('#informes-lista').innerHTML = `<span class="inf-titulo">Informes <b>${n}</b>/5</span>${chips.join('')}`;
    $('#dia-turno').value = T.dia || '';
    $('#dia-operativo').textContent = f.fechaCorta(T.diaOperativo());
    const fechasAviso = [];
    const l = T.informes.salidas;
    if (l && l.filas.some((r) => r.salida !== T.diaOperativo())) fechasAviso.push('Salidas: hay filas de otra fecha. Solo se usan las del ' + f.fechaCorta(T.diaOperativo()) + '.');
    if (T.informes.llegadas.size && !T.llegadasDelTurno()) fechasAviso.push('Llegadas: no hay listado con filas del ' + f.fechaCorta(T.diaOperativo()) + '.');
    const ih = T.informes.inhouse;
    if (ih?.fecha && ih.fecha !== T.diaRoomRack()) fechasAviso.push('In House: la fecha del nombre del fichero no coincide con la fecha de trabajo. Compruébala.');
    const aviso = $('#aviso-fechas');
    aviso.hidden = !fechasAviso.length; aviso.textContent = fechasAviso.join(' ');
    actualizarFechasGuia();
    document.body.classList.toggle('sin-informes', n === 0 && !T.informes.servicios && !T.informes.serviciosfecha);
  }

  /** Columnas del summary que se ponen solo para exportar: cuáles faltan, o recordar quitarlas. */
  let columnasQuitadas = false;
  let llegadasRestauradas = false;
  function renderColumnas() {
    const el = $('#aviso-columnas');
    const reservas = T.reservas();
    const nombres = (lista) => lista.map((c) => `<b>${esc(c.nombre)}</b>`).join(', ').replace(/, (?=[^,]*$)/, ' y ');
    // Al summary por estancia no se le piden: solo sirve para cruzar.
    const porHuesped = reservas.filter((r) => !r.porEstancia);
    const faltan = porHuesped.length ? config.COLUMNAS_EXTRA.filter((c) => porHuesped.every((r) => r[c.campo] === null)) : [];
    // Solo cuenta como «añadidas» si vienen las que no salen nunca por defecto.
    const anadidas = porHuesped.some((r) => r.segmento !== null || r.facturarA !== null);
    let html = '';
    if (reservas.length && faltan.length) {
      html = `<p>El summary no trae ${nombres(faltan)}. Para revisarlo todo, añádelas en Ulysses, vuelve a exportar y súbelo.</p>`;
    } else if (reservas.length && anadidas && !columnasQuitadas) {
      html = `<p>Summary subido. <strong>Ahora quita en Ulysses</strong> las columnas ${nombres(config.COLUMNAS_EXTRA)}.</p>
        <button type="button" class="btn btn-secundario btn-mini" data-act="columnas-quitadas">Ya las he quitado</button>`;
    }
    if (T.informes.llegadas.size && !llegadasRestauradas) {
      html += `<p>Llegadas subidas. <strong>Si estás en Marta</strong>, quita también los cambios hechos en arrivals (están en el desplegable de abajo).</p>
        <button type="button" class="btn btn-secundario btn-mini" data-act="llegadas-restauradas">Ya está</button>`;
    }
    el.innerHTML = html;
    el.hidden = !html;
  }

  function renderTab(id) {
    if (id === 'reservas') return; // ReserveChecker se pinta solo
    const mod = RC.tabs[id];
    if (mod && mod.render) mod.render(T);
  }

  function renderTodo() {
    renderInformes();
    renderColumnas();
    renderCambios();
    renderBandeja();
    for (const id of PESTANAS) renderTab(id);
    renderBadges();
  }

  /** Tras cambiar una marca: recalcula la nota y repinta la pestaña manteniendo el foco. */
  T.cambioMarcas = function (tab, selectorFoco) {
    recalcularNota();
    if (tab) {
      renderTab(tab);
      if (selectorFoco) { const el = document.querySelector(selectorFoco); if (el) el.focus(); }
    }
    if (T.activa === 'nota' && tab !== 'nota') renderTab('nota');
  };

  // ---------------------------------------------------------------- pestañas
  function irA(id, opciones) {
    if (!PESTANAS.includes(id)) id = 'checklist';
    T.activa = id;
    for (const p of PESTANAS) {
      $(`#tab-${p}`).hidden = p !== id;
      const b = $(`#pt-${p}`);
      b.setAttribute('aria-selected', String(p === id));
      b.tabIndex = p === id ? 0 : -1;
    }
    if (opciones && opciones.modo && RC.tabs.llegadas) RC.tabs.llegadas.modo(opciones.modo);
    if (id === 'mossos') RC.tabs.mossos.mostrar();
    if (id === 'turno' || id === 'nota' || id === 'imprimir' || id === 'parejas' || (opciones && opciones.modo)) renderTab(id);
    if (history.replaceState) history.replaceState(null, '', `#${id}`);
    if (opciones && opciones.ancla) {
      const el = document.getElementById(opciones.ancla);
      if (el) { el.scrollIntoView({ block: 'start' }); return; }
    }
    window.scrollTo(0, 0);
  }
  T.irA = irA;

  function abrirDesplegable(id) {
    const el = document.getElementById(id);
    el.open = true;
    el.scrollIntoView({ block: 'start' });
  }

  // ---------------------------------------------------------------- carga de informes
  function decodificarTexto(buffer) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch (e) {
      return new TextDecoder('windows-1252').decode(buffer);
    }
  }

  let orden = 0;
  const cargasDiagnostico = [];
  const registroCarga = (c) => { cargasDiagnostico.push(c); if (cargasDiagnostico.length > 200) cargasDiagnostico.shift(); };
  /** Guarda un informe ya leído en su sitio. Devuelve texto para el resumen. */
  function guardar(inf) {
    orden++;
    switch (inf.id) {
      case 'summary': {
        T.informes.summary.push(inf.archivo);
        if (inf.porEstancia) inf.nombre = 'Summary por estancia';
        else columnasQuitadas = false;
        RC.reservasTab.anadirLote(inf.archivo, inf.filas, inf.avisos, inf.porEstancia);
        break;
      }
      case 'llegadas': llegadasRestauradas = false; guardarLlegadas(inf); break;
      case 'salidas': T.informes.salidas = Object.assign({ orden }, inf); break;
      case 'inhouse': T.informes.inhouse = Object.assign({ orden }, inf); break;
      case 'servicios': T.informes.servicios = Object.assign({ orden }, inf); break;
      case 'serviciosfecha': T.informes.serviciosfecha = Object.assign({ orden }, inf); break;
      case 'siteminder': T.informes.siteminder.push(Object.assign({ orden }, inf)); break;
      case 'smrooms': T.informes.smrooms.push(Object.assign({ orden }, inf)); break;
      default:
    }
    return `${inf.nombre} → ${ui.plural(inf.filas.length, 'fila', 'filas')}`;
  }

  /** Un listado de varios días se reparte en uno por día, para que nada de un día se mezcle con otro. */
  function guardarLlegadas(inf) {
    const dias = Array.from(new Set(inf.filas.map((r) => r.llegada).filter(Boolean))).sort();
    if (dias.length <= 1) {
      const fecha = dias[0] || inf.fecha;
      T.informes.llegadas.set(fecha || `?${orden}`, Object.assign({ orden }, inf, { fecha }));
      return;
    }
    const rango = { desde: dias[0], hasta: dias[dias.length - 1] };
    for (const [clave, l] of T.informes.llegadas) if (l.rango) T.informes.llegadas.delete(clave);
    for (const dia of dias) T.informes.llegadas.set(dia, Object.assign({ orden }, inf, { filas: inf.filas.filter((r) => r.llegada === dia), fecha: dia, rango }));
    const sinFecha = inf.filas.filter((r) => !r.llegada).length;
    const corta = (d) => f.fechaCorta(d).slice(0, 5);
    const avisos = [`trae varios días (${corta(rango.desde)} a ${corta(rango.hasta)}). Las pestañas de un día usan solo el del día posterior al cierre.`];
    if (sinFecha) avisos.push(`${ui.plural(sinFecha, 'fila', 'filas')} sin fecha de llegada válida: no se usan.`);
    inf.avisos = avisos.concat(inf.avisos);
  }

  /** Suma meses naturales, usando el último día si el mes de destino es más corto. */
  function sumarMeses(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const ultimo = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
    return new Date(Date.UTC(y, m + n - 1, Math.min(d, ultimo))).toISOString().slice(0, 10);
  }

  /** Fechas para exportar las Llegadas: desde el Día del turno hasta dos meses después. */
  T.rangoLlegadas = () => {
    const desde = T.diaOperativo();
    return { desde: f.fechaCorta(T.dia), hasta: f.fechaCorta(sumarMeses(desde, 2)) };
  };

  /** Fechas de descarga recomendadas, independientes de los informes cargados. */
  function actualizarFechasGuia() {
    const trabajo = deducirDia();
    const siguiente = ui.sumarDias(trabajo, 1);
    const fechas = {
      trabajo, siguiente, summaryDesde: trabajo, summaryHasta: siguiente,
      llegadasHasta: sumarMeses(siguiente, 2), serviciosHasta: sumarMeses(siguiente, 1),
    };
    for (const el of document.querySelectorAll('[data-fecha-guia]')) {
      const iso = fechas[el.dataset.fechaGuia];
      const corta = f.fechaCorta(iso);
      el.textContent = el.dataset.texto = !iso ? '?' : el.dataset.formatoFechaGuia === 'aaaammdd'
        ? iso.replace(/-/g, '') : el.dataset.formatoFechaGuia === 'ddmmaaaa' ? corta.replace(/\//g, '') : corta;
    }
  }

  function mensajes(lista, tipo) {
    if (!lista.length) return;
    $('#mensajes-globales').insertAdjacentHTML('beforeend', lista.map((m) => `<p class="mensaje mensaje-${tipo}">${esc(m)}</p>`).join(''));
  }

  /** archivos: [{ nombre, texto } | { nombre, buffer, xlsx: true }] */
  function procesar(archivos) {
    $('#mensajes-globales').innerHTML = '';
    const ok = [];
    const errores = [];
    const avisos = [];
    const destinos = new Set();
    for (const a of archivos) {
      try {
        const inf = a.xlsx ? registro.leerXlsx(a.buffer, a.nombre, window.XLSX) : registro.leerTexto(a.texto, a.nombre);
        ok.push(guardar(inf));
        registroCarga({ tipo: inf.id, tipoSummary: inf.id === "summary" ? (inf.porEstancia ? "estancia" : "huesped") : null, resultado: "ok", filas: inf.filas.length, avisos: inf.avisos.length, fecha: inf.fecha, ...inf.diagnostico });
        destinos.add(inf.pestana);
        if (inf.id !== 'summary') avisos.push(...inf.avisos.slice(0, 5).map((x) => `${a.nombre}: ${x}`));
      } catch (e) {
        registroCarga({ resultado: e instanceof registro.InformeNoReconocido ? "no-reconocido" : e instanceof RC.parser.ErrorImportacion ? "importacion" : "error" });
        errores.push(e instanceof registro.InformeNoReconocido || e instanceof RC.parser.ErrorImportacion
          ? e.message : `No se pudo leer "${a.nombre}": ${e.message}`);
        if (!(e instanceof registro.InformeNoReconocido || e instanceof RC.parser.ErrorImportacion)) console.error(e);
      }
    }
    recalcular();
    renderTodo();
    mensajes(errores, 'error');
    mensajes(avisos, 'aviso');
    if (ok.length) ui.toast(ok.length === 1 ? ok[0] : `${ok.length} informes cargados`);
    return destinos;
  }

  async function procesarArchivos(lista) {
    const archivos = [];
    const progresos = [];
    for (const archivo of Array.from(lista || [])) {
      const ext = String(archivo.name).toLowerCase().split('.').pop();
      if (ext === 'json') { progresos.push({ nombre: archivo.name, texto: decodificarTexto(await archivo.arrayBuffer()) }); continue; }
      if (!['tsv', 'csv', 'txt', 'xlsx', 'xls'].includes(ext)) {
        registroCarga({ resultado: "formato" });
        mensajes([`"${archivo.name}": formato no reconocido. Usa .csv, .tsv o .xlsx.`], 'error');
        continue;
      }
      const buffer = await archivo.arrayBuffer();
      if (ext === 'xlsx' || ext === 'xls') archivos.push({ nombre: archivo.name, buffer, xlsx: true });
      else archivos.push({ nombre: archivo.name, texto: decodificarTexto(buffer) });
    }
    if (archivos.length) procesar(archivos);
    for (const p of progresos) recuperarProgreso(p.nombre, p.texto);
  }

  function abrirCarga() { $('#input-archivos').click(); }
  RC.abrirCarga = abrirCarga;

  function cargarEjemplo() {
    if (!RC.ejemplo) return;
    procesar(RC.ejemplo.archivos.map((a) => ({ nombre: a.nombre, texto: a.texto })));
    const ejemplo = Array.from(T.informes.llegadas.values()).find((l) => l.fecha);
    if (ejemplo) { T.dia = ui.sumarDias(ejemplo.fecha, -1); T.diaManual = true; recalcular(); renderTodo(); guardarMarcas(); }
    ui.toast('Cargados los informes de ejemplo (datos ficticios)');
  }

  function quitarInforme(clave) {
    const [id, fecha] = clave.split('|');
    if (id === 'summary' || id === 'estancia') RC.reservasTab.quitarTipo(id === 'estancia');
    else if (id === 'llegadas' && fecha === 'rango') {
      for (const [clave, l] of T.informes.llegadas) if (l.rango) T.informes.llegadas.delete(clave);
    } else if (id === 'llegadas') T.informes.llegadas.delete(fecha);
    else if (id === 'siteminder') T.informes.siteminder = [];
    else if (id === 'smrooms') T.informes.smrooms = [];
    else T.informes[id] = null;
    recalcular();
    renderTodo();
  }

  function borrarTodo() {
    T.informes = { llegadas: new Map(), salidas: null, inhouse: null, siteminder: [], smrooms: [], summary: [], servicios: null, serviciosfecha: null };
    T.diaManual = false;
    T.diaInHouse = null;
    columnasQuitadas = false;
    llegadasRestauradas = false;
    RC.reservasTab.borrar();
    RC.tabs.parejas.borrar();
    $('#mensajes-globales').innerHTML = '';
    $('#input-archivos').value = '';
    recalcular();
    renderTodo();
    ui.toast(hayMarcas(fotoMarcas()) ? 'Informes borrados. Lo marcado se conserva' : 'Datos borrados de la memoria');
  }

  /** «Solucionado» se aplica al segundo clic (el primero pregunta durante 4 s); «Deshacer», al primero. Vale en toda la web. */
  function enlazarSolucionado() {
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act="solucionar"], [data-act="reabrir"]');
      if (!b) return;
      if (b.dataset.act === 'reabrir') { T.gestionarAlerta(b.dataset.id, ''); return; }
      if (b.classList.contains('armado')) { T.gestionarAlerta(b.dataset.id, 'corregido'); return; }
      const texto = b.textContent;
      b.textContent = '¿Seguro?';
      b.classList.add('armado');
      setTimeout(() => { b.textContent = texto; b.classList.remove('armado'); }, 4000);
    });
  }

  /** Botón que borra al segundo clic: el primero pide confirmación durante 4 s. */
  function conConfirmacion(boton, accion) {
    const b = $(boton);
    const texto = b.innerHTML;
    let armado = null;
    const desarmar = () => { clearTimeout(armado); armado = null; b.innerHTML = texto; b.classList.remove('armado'); };
    b.addEventListener('click', () => {
      if (armado) { desarmar(); accion(); return; }
      b.textContent = '¿Seguro? Otra vez';
      b.classList.add('armado');
      armado = setTimeout(desarmar, 4000);
    });
  }

  // ---------------------------------------------------------------- tema (se recuerda: no es un dato personal)
  const TEMAS = ['auto', 'oscuro', 'claro'];
  const ICONOS_TEMA = {
    auto: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2v16a8 8 0 0 1 0-16z"/></svg>',
    oscuro: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 14.5A9 9 0 0 1 9.5 3a9 9 0 1 0 11.5 11.5z"/></svg>',
    claro: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM4.2 5.6l1.4-1.4 2.8 2.8-1.4 1.4zM15.6 17l1.4-1.4 2.8 2.8-1.4 1.4zM4.2 18.4l2.8-2.8 1.4 1.4-2.8 2.8zM15.6 7l2.8-2.8 1.4 1.4-2.8 2.8z"/></svg>',
  };
  const NOMBRE_TEMA = { auto: 'automático', oscuro: 'oscuro', claro: 'claro' };
  let tema = 'auto';
  function aplicarTema(t, avisar) {
    tema = TEMAS.includes(t) ? t : 'auto';
    if (tema === 'auto') delete document.documentElement.dataset.tema;
    else document.documentElement.dataset.tema = tema;
    const b = $('#btn-tema');
    b.setAttribute('aria-label', `Tema: ${NOMBRE_TEMA[tema]}`);
    b.title = `Tema: ${NOMBRE_TEMA[tema]} (pulsa para cambiar)`;
    b.innerHTML = ICONOS_TEMA[tema];
    try { localStorage.setItem('turno.tema', tema); } catch (e) { /* sin almacenamiento */ }
    if (avisar) ui.toast(`Tema ${NOMBRE_TEMA[tema]}`);
  }

  // ---------------------------------------------------------------- avisos de hora (23:00 y 2:00)
  const notificados = new Set();
  function avisoActivo() {
    const ahora = new Date();
    const min = ahora.getHours() * 60 + ahora.getMinutes();
    for (const a of config.AVISOS_HORA) {
      const [h, m] = a.hora.split(':').map(Number);
      const desde = (min - (h * 60 + m) + 1440) % 1440;
      if (desde < a.minutos) {
        const clave = `${a.id}|${f.isoHoy(ahora)}`;
        if (!avisosCerrados.has(clave)) return { a, clave };
      }
    }
    return null;
  }
  function comprobarAvisos() {
    if (T.dia !== deducirDia()) { recalcular(); renderTodo(); }
    else actualizarFechasGuia();
    const act = avisoActivo();
    const el = $('#aviso-hora');
    if (!act) { el.hidden = true; el.innerHTML = ''; }
    else if (el.dataset.clave !== act.clave || el.hidden) {
      el.dataset.clave = act.clave;
      el.innerHTML = `<span class="aviso-hora-icono" aria-hidden="true">⏰</span><div><strong>${esc(act.a.hora)} · ${esc(act.a.titulo)}</strong><span>${esc(act.a.texto)}</span></div>
        <button type="button" class="btn btn-top" data-act="cerrar-aviso" data-clave="${esc(act.clave)}">Entendido</button>`;
      el.hidden = false;
      if (!notificados.has(act.clave) && 'Notification' in window && Notification.permission === 'granted') {
        notificados.add(act.clave);
        try { new Notification(`Turno de noche · ${act.a.titulo}`, { body: act.a.texto, tag: act.clave }); } catch (e) { /* móvil sin soporte */ }
      }
    }
    if (RC.tabs.checklist) RC.tabs.checklist.renderProximoAviso();
  }
  function botonNotificaciones() {
    const b = $('#btn-notificaciones');
    if (!('Notification' in window)) { b.hidden = true; return; }
    if (Notification.permission === 'granted') { b.textContent = '🔔 Avisos del navegador activados'; b.disabled = true; }
    else if (Notification.permission === 'denied') { b.textContent = 'Avisos bloqueados en el navegador'; b.disabled = true; }
  }

  // ---------------------------------------------------------------- eventos
  function medirTopbar() {
    const alto = $('.topbar').offsetHeight + $('.pestanas').offsetHeight;
    document.documentElement.style.setProperty('--alto-top', `${alto}px`);
    document.documentElement.style.setProperty('--alto-barra', `${$('.topbar').offsetHeight}px`);
  }

  function enlazar() {
    const input = $('#input-archivos');
    input.addEventListener('change', () => { procesarArchivos(input.files); input.value = ''; });
    $('#btn-cargar').addEventListener('click', abrirCarga);
    $('#btn-anadir-global').addEventListener('click', abrirCarga);
    $('#btn-ejemplo-turno').addEventListener('click', cargarEjemplo);
    enlazarSolucionado();
    conConfirmacion('#btn-borrar', borrarTodo);
    conConfirmacion('#btn-borrar-marcas', borrarMarcas);
    $('#btn-guardar-progreso').addEventListener('click', guardarProgreso);
    $('#btn-diagnostico').addEventListener('click', exportarDiagnostico);
    const inputProgreso = $('#input-progreso');
    $('#btn-recuperar-progreso').addEventListener('click', () => inputProgreso.click());
    inputProgreso.addEventListener('change', () => { $('#mensajes-globales').innerHTML = ''; procesarArchivos(inputProgreso.files); inputProgreso.value = ''; });
    $('#btn-tema').addEventListener('click', () => aplicarTema(TEMAS[(TEMAS.indexOf(tema) + 1) % TEMAS.length], true));
    const dz = $('#dropzone-global');
    dz.addEventListener('click', abrirCarga);
    dz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirCarga(); } });
    $('#dia-turno').addEventListener('change', (e) => {
      T.diaManual = !!e.target.value;
      T.dia = e.target.value || null;
      recalcular();
      renderTodo();
    });

    // Pestañas: clic y flechas
    $('#pestanas').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) irA(b.dataset.tab);
    });
    $('#pestanas').addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      let i = PESTANAS.indexOf(T.activa);
      if (e.key === 'ArrowLeft') i = (i - 1 + PESTANAS.length) % PESTANAS.length;
      if (e.key === 'ArrowRight') i = (i + 1) % PESTANAS.length;
      if (e.key === 'Home') i = 0;
      if (e.key === 'End') i = PESTANAS.length - 1;
      irA(PESTANAS[i]);
      $(`#pt-${PESTANAS[i]}`).focus();
    });

    $('#aviso-bandeja').addEventListener('click', (e) => { if (e.target.closest('[data-ir]')) irA('parejas'); });
    // Acciones comunes (data-act) en toda la página, salvo dentro de ReserveChecker.
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.closest('#tab-reservas')) return;
      switch (b.dataset.act) {
        case 'ir':
          irA(b.dataset.tab, { ancla: b.dataset.ancla, modo: b.dataset.modo });
          if (b.dataset.paso) {
            const el = document.getElementById(`paso-${b.dataset.paso}`);
            if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('resaltar'); setTimeout(() => el.classList.remove('resaltar'), 1600); }
          }
          break;
        case 'ir-ancla': { const el = document.getElementById(b.dataset.ancla); if (el) el.scrollIntoView({ block: 'start' }); break; }
        case 'abrir-carga': abrirCarga(); break;
        case 'abrir-marta': abrirDesplegable('cambios-marta'); break;
        case 'abrir-listado': abrirDesplegable(`listado-${b.dataset.listado}`); break;
        case 'quitar-informe': quitarInforme(b.dataset.informe); break;
        case 'copiar': ui.copiar(b.dataset.texto); break;
        case 'gestionar-alerta': T.gestionarAlerta(b.dataset.id, b.dataset.estado); break;
        case 'imprimir': ui.imprimir(b.dataset.variante); break;
        case 'cambios-vistos': huellasPendientes = {}; renderCambios(); break;
        case 'columnas-quitadas': columnasQuitadas = true; renderColumnas(); break;
        case 'llegadas-restauradas': llegadasRestauradas = true; renderColumnas(); break;
        case 'cerrar-aviso': avisosCerrados.add(b.dataset.clave); comprobarAvisos(); break;
        default:
      }
    });
    $('#btn-notificaciones').addEventListener('click', async () => {
      try { await Notification.requestPermission(); } catch (e) { /* navegador antiguo */ }
      botonNotificaciones();
    });

    // Arrastrar y soltar en toda la ventana.
    const overlay = $('#soltar-overlay');
    let profundidad = 0;
    const conArchivos = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    window.addEventListener('dragenter', (e) => { if (!conArchivos(e) || T.activa === 'mossos') return; e.preventDefault(); profundidad++; overlay.hidden = false; });
    window.addEventListener('dragover', (e) => { if (!conArchivos(e) || T.activa === 'mossos') return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    window.addEventListener('dragleave', (e) => { if (!conArchivos(e)) return; profundidad = Math.max(0, profundidad - 1); if (!profundidad) overlay.hidden = true; });
    window.addEventListener('drop', (e) => {
      if (!conArchivos(e) || T.activa === 'mossos') return;
      e.preventDefault();
      profundidad = 0;
      overlay.hidden = true;
      procesarArchivos(e.dataTransfer.files);
    });

    // Cambios en ReserveChecker (revisadas, archivos quitados…)
    document.addEventListener('rc:reservas-cambio', () => { recalcular(); renderTodo(); });
    window.addEventListener('resize', medirTopbar);
    window.addEventListener('hashchange', () => irA(location.hash.slice(1)));

    for (const id of PESTANAS) if (RC.tabs[id] && RC.tabs[id].enlazar) RC.tabs[id].enlazar(T);
    setInterval(comprobarAvisos, 20000);
    // En «window» llegan después de que cada pestaña haya apuntado su marca.
    for (const ev of ['click', 'change', 'input', 'pagehide', 'submit']) window.addEventListener(ev, guardarMarcas);
  }

  // ---------------------------------------------------------------- arranque
  let temaGuardado = 'auto';
  try { temaGuardado = localStorage.getItem('turno.tema') || 'auto'; } catch (e) { /* sin almacenamiento */ }
  aplicarTema(temaGuardado, false);
  enlazar();
  const recuperadas = recuperarMarcas();
  recalcular();
  renderTodo();
  guardarMarcas();
  if (recuperadas) ui.toast('Tus marcas siguen aquí: vuelve a subir los informes');
  botonNotificaciones();
  comprobarAvisos();
  medirTopbar();
  irA(location.hash.slice(1) || 'checklist');
  RC.turno = T; // para depurar en la consola
})();
