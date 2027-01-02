/*
 * Turno de noche · Sección «Alertas»: junta lo que hay que mirar sí o sí. Funciones puras.
 *
 * No repite reglas: recoge lo que ya calculan las otras pestañas (cruce, comparación de llegadas, salidas,
 * room rack, arrivals y reservas del día), quita los repetidos y lo ordena por urgencia.
 * Solo entra lo grave; los avisos pequeños («Poner SELF», «Poner segmento»…) se quedan en su sitio.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode
    ? { format: require('../format.js'), comun: require('../informes/comun.js'), llegadas: require('./llegadas.js') }
    : { format: root.RC.format, comun: root.RC.comun, llegadas: root.RC.reglas.llegadas };
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).reglas = root.RC.reglas || {}).alertas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const c = deps.comun;
  const L = deps.llegadas;

  /** Orden de urgencia dentro de cada día (menor = antes). */
  const PRIORIDAD = { falta: 1, cancelada: 2, pendiente: 3, pdNoRef: 4, fechas: 5, habitaciones: 6, precio: 7, sinAsignar: 8, twin: 9, otra: 10 };
  const CRUCE = {
    cancelada: ['cancelada', 'Cancelada en SiteMinder, activa en Ulysses'],
    'activa-sm': ['cancelada', 'Cancelada en Ulysses, activa en SiteMinder'],
    fechas: ['fechas', 'Fechas distintas'],
    precio: ['precio', 'Precio distinto'],
    habitaciones: ['habitaciones', 'Nº de habitaciones distinto'],
  };
  const RESERVAS = { twin1: 'twin', sinHabitacion: 'sinAsignar' };

  const corta = (iso) => (iso ? f.fechaCorta(iso).slice(0, 5) : '');
  const base = (loc) => c.partirLoc(loc).locBase;

  /**
   * @param {{sm?: Array, comparacion, inhouse?, cruce?, salidas?, roomrack?, arrivals?, reservas?: Array<{r, alertas, choca}>}} d
   *   sm: entradas de SiteMinder; comparacion: reglas.llegadas.comparar(sm, …)
   * @returns {{lista: Array, sinComprobar: string[]}} sinComprobar: fechas de SiteMinder sin Listado de Llegadas
   */
  function reunir(d) {
    const mapa = new Map();
    const add = (tipo, clave, a) => {
      const id = `${tipo}|${clave}`;
      if (!mapa.has(id)) mapa.set(id, Object.assign({ id, tipo, fecha: '', loc: '', ref: '', hab: '', texto: '' }, a));
    };
    const fechas = (d.comparacion && d.comparacion.fechas) || [];
    const sinComprobar = fechas.filter((x) => x.fuente !== 'llegadas').map((x) => x.fecha);

    // 1) SiteMinder ↔ Ulysses por fecha de llegada. Solo se da algo por ausente con el Listado de Llegadas de ese día.
    const casadas = new Set();
    const enCasa = (sm) => (d.inhouse || []).some((r) => r.llegada === sm.llegada
      && (sm.nombres.length ? sm.nombres : [sm.titular]).some((n) => c.parecidoNombre(n, r.tokens) >= 0.999));
    for (const dia of fechas) {
      for (const x of dia.coinciden.concat(dia.modificadas)) {
        casadas.add(x.sm.ref);
        if (x.precio.distinto) {
          add('precio', x.g.locBase, { titulo: 'Precio distinto', quien: x.g.huesped, loc: x.g.locBase, ref: x.sm.ref, fecha: dia.fecha, tab: 'llegadas', modo: 'comparacion',
            texto: `SiteMinder ${f.precioTexto(x.sm.total, x.sm.canalId)} · Ulysses ${f.moneda(x.g.total)}` });
        }
      }
      for (const x of dia.faltanEnUlysses) {
        if (enCasa(x.sm)) { casadas.add(x.sm.ref); continue; }
        add('falta', x.sm.ref, { titulo: 'En SiteMinder y no en Ulysses', quien: x.sm.titular, ref: x.sm.ref, fecha: dia.fecha, tab: 'llegadas', modo: 'comparacion',
          texto: `${x.sm.canalSM} · ${corta(x.sm.llegada)} → ${corta(x.sm.salida)}${x.sm.total === null ? '' : ` · ${f.precioTexto(x.sm.total, x.sm.canalId)}`}. SiteMinder la da por activa (no trae cancelación) y no está en las Llegadas de Ulysses de ese día: buscar el email y crearla, o comprobar si se canceló.` });
      }
      for (const x of dia.canceladasUlysses || []) {
        casadas.add(x.sm.ref);
        add('cancelada', x.g.locBase, { titulo: CRUCE['activa-sm'][1], quien: x.g.huesped, loc: x.g.locBase, ref: x.sm.ref, fecha: dia.fecha, tab: 'llegadas', modo: 'comparacion', texto: 'Comprobar el email: cancelarla en el canal o reactivarla en Ulysses.' });
      }
      for (const x of dia.canceladas.filter((y) => y.activaEnUlysses)) {
        add('cancelada', x.g.locBase, { titulo: CRUCE.cancelada[1], quien: x.g.huesped, loc: x.g.locBase, ref: x.sm.ref, fecha: dia.fecha, tab: 'llegadas', modo: 'comparacion', texto: 'Cancelar en Ulysses.' });
      }
    }

    // 2) Cruce con el summary.
    const cr = d.cruce && d.cruce.hay ? d.cruce : { items: [], soloSM: [] };
    for (const x of cr.items) {
      for (const a of x.avisos) {
        const tipo = a.nivel === 'rojo' && CRUCE[a.id];
        if (tipo) add(tipo[0], x.g.locBase, { titulo: tipo[1], quien: x.g.huesped, loc: x.g.locBase, ref: x.ref, fecha: x.g.llegada, tab: 'cruce', texto: a.texto });
      }
    }
    for (const x of cr.soloSM) {
      if (x.nivel !== 'rojo' || casadas.has(x.e.ref)) continue;
      add('falta', x.e.ref, { titulo: 'En SiteMinder y no en Ulysses', quien: x.e.titular, ref: x.e.ref, fecha: x.e.llegada, tab: 'cruce', texto: x.texto });
    }

    // 3) Salidas, room rack y arrivals: sus rojos.
    for (const a of d.salidas || []) {
      for (const x of a.alertas.filter((y) => y.nivel === 'rojo')) {
        add(x.id === 'pendiente' ? 'pendiente' : 'otra', x.id === 'pendiente' ? a.r.loc : `${x.id || 'salidas'}|${a.r.loc}`, { titulo: 'Sin cobrar', quien: a.r.huesped, loc: a.r.loc, hab: a.r.habitacion, fecha: a.r.salida, sale: true, tab: 'salidas', texto: x.texto });
      }
    }
    for (const a of d.roomrack || []) {
      for (const x of a.avisos.filter((y) => y.nivel === 'rojo')) {
        add(x.id === 'pendiente' ? 'pendiente' : 'otra', x.id === 'pendiente' ? a.r.loc : `${x.id || 'roomrack'}|${a.r.loc}`, { titulo: x.id === 'pendiente' ? 'Sin cobrar' : 'Room rack', quien: a.r.huesped, loc: a.r.loc, hab: a.r.habitacion, fecha: a.r.salida, sale: true, tab: 'roomrack', ancla: `hab-${a.r.habitacion}`, texto: x.texto });
      }
    }
    for (const a of d.arrivals || []) {
      const comun = { quien: a.r.huesped, loc: a.r.loc, hab: a.r.habitacion, fecha: a.r.llegada, tab: 'llegadas', modo: 'arrivals' };
      if (a.especialSinAsignar) add('sinAsignar', a.r.loc, Object.assign({ titulo: 'Sin habitación asignada', texto: `${a.r.productoNombre}: asignar habitación.` }, comun));
      if (a.twin1) add('twin', a.r.loc, Object.assign({ titulo: 'Twin con 1 persona', texto: 'Cambiar a Doble sin cambiar el precio.' }, comun));
    }

    // 4) Reservas del día: sus rojos.
    for (const x of d.reservas || []) {
      for (const a of x.alertas) {
        const tipo = RESERVAS[a.id] || 'otra';
        add(tipo, tipo === 'otra' ? `${a.id}|${x.r.loc}` : x.r.loc, { titulo: a.titulo, quien: x.r.titular, loc: x.r.loc, fecha: x.r.llegada, tab: 'reservas', texto: a.texto });
      }
    }

    // 5) P.D (pago directo) con tarifa no reembolsable, venga del informe que venga.
    const pdNoRef = (quien, r, extra) => add('pdNoRef', base(r.loc), Object.assign({ titulo: 'P.D con tarifa no reembolsable', quien, loc: r.loc,
      texto: 'Las de pago directo deberían ser reembolsables: comprobar la tarifa y el cobro.' }, extra));
    const esPD = (a) => String((a.pago && a.pago.texto) || '').includes('P.D');
    for (const x of d.reservas || []) if (x.choca) pdNoRef(x.r.titular, x.r, { fecha: x.r.llegada, tab: 'reservas' });
    for (const a of d.arrivals || []) if (a.noRef && esPD(a)) pdNoRef(a.r.huesped, a.r, { fecha: a.r.llegada, hab: a.r.habitacion, tab: 'llegadas', modo: 'arrivals' });
    for (const a of d.roomrack || []) if (a.noRef && esPD(a)) pdNoRef(a.r.huesped, a.r, { fecha: a.r.salida, sale: true, hab: a.r.habitacion, tab: 'roomrack', ancla: `hab-${a.r.habitacion}` });
    for (const a of d.salidas || []) if (a.noRef && esPD(a)) pdNoRef(a.r.huesped, a.r, { fecha: a.r.salida, sale: true, hab: a.r.habitacion, tab: 'salidas' });

    return { lista: Array.from(mapa.values()), sinComprobar };
  }

  /**
   * Ordena por urgencia: primero lo de gente que llega o se va hasta el día del turno, y dentro, por gravedad.
   * «Falta en Ulysses» de una llegada de ese plazo va siempre la primera.
   */
  function ordenar(lista, dia) {
    const lejos = (a) => (a.fecha && dia && a.fecha > dia ? 1 : 0);
    return lista.slice().sort((a, b) => lejos(a) - lejos(b) || PRIORIDAD[a.tipo] - PRIORIDAD[b.tipo]
      || String(a.fecha).localeCompare(String(b.fecha)) || String(a.quien).localeCompare(String(b.quien), 'es'));
  }

  /** Entradas de SiteMinder comparadas con Ulysses, valga el informe que se haya subido. */
  function comparar(sm, ulysses) {
    return L.comparar(sm.filter((x) => x.llegada), ulysses);
  }

  return { reunir, ordenar, comparar, PRIORIDAD };
});
