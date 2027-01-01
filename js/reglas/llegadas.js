/*
 * Turno de noche · Llegadas de mañana (§6, §7): comparación SiteMinder ↔ Ulysses y arrivals. Funciones puras.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode
    ? { format: require('../format.js'), config: require('../config.js'), comun: require('../informes/comun.js'), pagos: require('./pagos.js'), rules: require('../rules.js') }
    : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).reglas = root.RC.reglas || {}).llegadas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const CONFIG = deps.config;
  const c = deps.comun;
  const P = deps.pagos;
  const rules = deps.rules;

  // ------------------------------------------------------------------ Ulysses por fecha

  /** Listado de Llegadas → reservas de Ulysses agrupadas por localizador base (varias habitaciones = una reserva). */
  function gruposDeLlegadas(filas) {
    const mapa = new Map();
    for (const r of filas) {
      if (!mapa.has(r.locBase)) {
        mapa.set(r.locBase, {
          id: r.locBase, locBase: r.locBase, huesped: r.huesped, tokens: r.tokens, llegada: r.llegada, salida: r.salida,
          canalId: r.canal.id, canal: r.canal, total: 0, habitaciones: 0, filas: [], activa: true, fuente: 'llegadas',
        });
      }
      const g = mapa.get(r.locBase);
      g.total = g.total === null || r.total === null ? null : c.redondear(g.total + r.total);
      g.habitaciones += r.cantidad || 1;
      g.filas.push(r);
    }
    return Array.from(mapa.values());
  }

  /** Summary de reservas → mismas estructuras (para fechas sin Listado de Llegadas). */
  function gruposDeSummary(reservas, fecha) {
    // Varias habitaciones de una misma reserva (WIL/00121060/125256, …/125257) son filas distintas: se suman.
    const mapa = new Map();
    for (const r of reservas.filter((x) => x.llegada === fecha)) {
      const clave = c.partirLoc(r.loc).locBase;
      let g = mapa.get(clave);
      if (!g) {
        g = {
          id: clave, locBase: clave, huesped: r.titular, tokens: c.tokensNombre(r.titularOriginal), llegada: r.llegada, salida: r.salida,
          canalId: r.canal.id, canal: r.canal, total: 0, habitaciones: 0, filas: [],
          activa: !rules.esCancelada(r), estado: r.estado, fuente: 'summary',
        };
        mapa.set(clave, g);
      }
      g.total = c.redondear(g.total + r.total);
      g.habitaciones += r.estancia || 1;
      g.filas.push(r);
      if (!rules.esCancelada(r)) g.activa = true;
    }
    return Array.from(mapa.values());
  }

  // ------------------------------------------------------------------ comparación

  /** Puntuación de un emparejamiento (o -1 si no casan). */
  function puntuar(sm, g, cfg) {
    if (sm.llegada !== g.llegada) return -1;
    let nombre = 0;
    for (const n of sm.nombres.length ? sm.nombres : [sm.titular]) nombre = Math.max(nombre, c.parecidoNombre(n, g.tokens));
    const mismaSalida = sm.salida === g.salida;
    if (!(nombre >= 0.999 || (nombre >= 0.5 && mismaSalida))) return -1;
    const dif = Math.abs(sm.total - g.total);
    return nombre * 4 + (mismaSalida ? 2 : 0) + (sm.canalId === g.canalId ? 1 : 0) + (dif <= (cfg || CONFIG).TOLERANCIA_PRECIO ? 1 : 0);
  }

  /** Empareja greedy por puntuación. Devuelve Map smIndex → grupo. */
  function emparejar(sms, grupos, cfg, exactos) {
    const usadosG = new Set();
    const res = new Map();
    // 1) cruce exacto por localizador OTA
    sms.forEach((sm, i) => {
      const base = exactos && exactos.get(sm.ref);
      const g = base && grupos.find((x) => x.locBase === base && !usadosG.has(x));
      if (g) { res.set(i, g); usadosG.add(g); }
    });
    // 2) por nombre + fechas + canal + precio
    const pares = [];
    sms.forEach((sm, i) => {
      if (res.has(i)) return;
      grupos.forEach((g) => { if (!usadosG.has(g)) { const p = puntuar(sm, g, cfg); if (p >= 0) pares.push([p, i, g]); } });
    });
    pares.sort((a, b) => b[0] - a[0]);
    for (const [, i, g] of pares) {
      if (res.has(i) || usadosG.has(g)) continue;
      res.set(i, g);
      usadosG.add(g);
    }
    return res;
  }

  function precio(sm, g, cfg) {
    const C = cfg || CONFIG;
    const diferencia = c.redondear(sm.total - g.total);
    const out = { siteminder: sm.total, ulysses: g.total, diferencia, distinto: g.total !== null && sm.total !== null && Math.abs(diferencia) > C.TOLERANCIA_PRECIO };
    if (sm.canalId === 'hotelbeds') {
      out.hotelbeds = { factor: C.HOTELBEDS.factor, conDescuento: c.redondear(sm.total * C.HOTELBEDS.factor), aviso: C.HOTELBEDS.aviso };
    }
    return out;
  }

  /**
   * Compara SiteMinder con Ulysses, fecha a fecha.
   * @param {Array} siteminder  filas de SiteMinder
   * @param {{llegadas?: Array, summary?: Array, salidas?: Array, config?}} ulysses
   * @returns {{fechas: Array<{fecha, fuente, faltanEnUlysses, faltanEnSiteMinder, canceladas, modificadas, coinciden, sinUlysses}>}}
   */
  function comparar(siteminder, ulysses) {
    const u = ulysses || {};
    const cfg = u.config || CONFIG;
    const llegadasPorFecha = new Map();
    for (const r of u.llegadas || []) {
      if (!llegadasPorFecha.has(r.llegada)) llegadasPorFecha.set(r.llegada, []);
      llegadasPorFecha.get(r.llegada).push(r);
    }
    // Localizador OTA → localizador base de Ulysses (del Listado de Salidas y del de Llegadas).
    const exactos = new Map((u.salidas || []).concat(u.llegadas || []).filter((s) => s.otaRef).map((s) => [s.otaRef, s.locBase]).concat(c.refsDeSummary(u.summary)));
    const fechas = Array.from(new Set(siteminder.map((s) => s.llegada))).sort();
    return {
      fechas: fechas.map((fecha) => {
        const sms = siteminder.filter((s) => s.llegada === fecha);
        let fuente = null;
        let grupos = [];
        if (llegadasPorFecha.has(fecha)) { fuente = 'llegadas'; grupos = gruposDeLlegadas(llegadasPorFecha.get(fecha)); }
        else if ((u.summary || []).some((r) => r.llegada === fecha)) { fuente = 'summary'; grupos = gruposDeSummary(u.summary, fecha); }
        const out = { fecha, fuente, faltanEnUlysses: [], noEnSummary: [], faltanEnSiteMinder: [], canceladas: [], canceladasUlysses: [], modificadas: [], coinciden: [], sinUlysses: [] };
        if (!fuente) { out.sinUlysses = sms; return out; }

        const activos = grupos.filter((g) => g.activa);
        const vivas = sms.filter((s) => s.estado !== 'cancelled');
        const canc = sms.filter((s) => s.estado === 'cancelled');
        const par = emparejar(vivas, activos, cfg, exactos);
        const usados = new Set(par.values());
        // El Listado de Llegadas no trae canceladas: las que Ulysses da por anuladas solo se ven en el summary.
        const anuladas = gruposDeSummary(u.summary || [], fecha).filter((g) => !g.activa);
        const sueltas = vivas.filter((sm, i) => !par.has(i));
        const parA = emparejar(sueltas, anuladas, cfg, exactos);
        vivas.forEach((sm, i) => {
          const g = par.get(i);
          if (!g) {
            const k = sueltas.indexOf(sm);
            const anulada = parA.get(k);
            if (anulada) { out.canceladasUlysses.push({ sm, g: anulada, nivel: 'rojo' }); return; }
            if (fuente === 'summary') out.noEnSummary.push({ sm, nivel: 'gris' });
            else out.faltanEnUlysses.push({ sm, nivel: 'rojo' });
            return;
          }
          const pr = precio(sm, g, cfg);
          const item = { sm, g, precio: pr, nivel: pr.distinto ? 'rojo' : sm.estado === 'modified' ? 'ambar' : 'verde' };
          if (sm.estado === 'modified') out.modificadas.push(item); else out.coinciden.push(item);
        });
        // Canceladas: ¿sigue activa en Ulysses una reserva que no esté ya emparejada con otra viva?
        const restantes = activos.filter((g) => !usados.has(g));
        const parC = emparejar(canc, restantes, cfg, exactos);
        canc.forEach((sm, i) => {
          const g = parC.get(i);
          if (g) { usados.add(g); out.canceladas.push({ sm, g, activaEnUlysses: true, nivel: 'rojo' }); }
          else out.canceladas.push({ sm, g: null, activaEnUlysses: false, nivel: 'gris' });
        });
        // Con solo «booked on» / «modified on» de ese día no se sabe qué falta en SiteMinder.
        out.parcial = sms.every((s) => s.parcial);
        if (!out.parcial) out.faltanEnSiteMinder = activos.filter((g) => !usados.has(g)).map((g) => ({ g, nivel: 'ambar' }));
        return out;
      }),
    };
  }

  // ------------------------------------------------------------------ arrivals

  /**
   * Arrivals: llegadas en orden alfabético con lo necesario para el papel.
   * @param {Array} filas  Listado de Llegadas
   * @param {{summary?, config?}} opciones
   */
  function arrivals(filas, opciones) {
    const o = opciones || {};
    const cfg = o.config || CONFIG;
    const balance = new Map((o.summary || []).map((s) => [s.loc, s]));
    const porBase = new Map();
    const porNombre = new Map();
    for (const r of filas) {
      porBase.set(r.locBase, (porBase.get(r.locBase) || 0) + (r.cantidad || 1));
      porNombre.set(r.claveNombre, (porNombre.get(r.claveNombre) || 0) + (r.cantidad || 1));
    }
    return filas.slice().sort(c.compararNombre).map((r0) => {
      const s = balance.get(r0.locBase);
      const r = Object.assign({}, r0, { pendiente: s && porBase.get(r0.locBase) === 1 ? s.balance : null });
      // Con varias habitaciones el balance del summary es de toda la reserva: solo cuenta si es 0.
      if (s && s.balance !== null && porBase.get(r0.locBase) > 1 && Math.abs(s.balance) <= 0.004) r.pendiente = 0;
      if (s && porBase.get(r0.locBase) > 1 && s.balance > 0.004) r.pendiente = s.balance;
      const pago = P.formaPago(r, cfg);
      const noRef = P.noRef(r);
      const alertas = pago.avisos.slice();
      if (noRef === null) alertas.push({ nivel: 'ambar', id: 'politica', texto: 'Tarifa ? Comprueba las condiciones antes de facturar.' });
      const especialSinAsignar = !!r.producto && !r.habitacion && !cfg.PRODUCTOS_SIN_ASIGNACION.includes(r.producto);
      if (especialSinAsignar) alertas.unshift({ nivel: 'rojo', id: 'especial', texto: `${r.productoNombre} sin asignar: asignar habitación` });
      const twin1 = r.producto === 'TWI' && r.adultos + r.juniors === 1 && r.ninos === 0;
      if (twin1) alertas.unshift({ nivel: 'rojo', id: 'twin1', texto: 'Twin con 1 persona: cambiar a Doble. NO cambiar el precio' });
      if (r.tarifa && r.tarifa.codigo && !r.tarifa.conocida) alertas.push({ nivel: 'ambar', id: 'tarifa', texto: `Tarifa desconocida: ${r.tarifa.codigo}` });
      if (r.tarifa && !r.tarifa.codigo) alertas.push({ nivel: 'ambar', id: 'tarifa', texto: 'Sin código de tarifa' });
      const habitacionesPersona = Math.max(porBase.get(r.locBase) || 1, porNombre.get(r.claveNombre) || 1);
      if (habitacionesPersona > 1) alertas.push({ nivel: 'ambar', id: 'proforma', texto: `${habitacionesPersona} habitaciones de la misma persona: hacer una proforma por habitación` });
      if (pago.texto === '?') alertas.push({ nivel: 'pista', id: 'pagoDesconocido', texto: pago.pista });
      // Pago directo (P.D): no se añade depósito previo.
      const pagoDirecto = String(pago.texto || '').includes('P.D');
      const deposito = cfg.DEPOSITOS.canales.includes(r.canal.id) && !pagoDirecto
        ? { cuando: noRef === null ? 'revisar' : noRef ? 'ya' : 'dia-antes', texto: noRef === null ? 'Tarifa ? Revisar depósito' : noRef ? 'No ref: depósito ya' : 'Flexible: depósito el día antes' }
        : null;
      return { r, pago, noRef, desayuno: P.desayuno(r), especialSinAsignar, twin1, deposito, alertas, habitacionesPersona };
    });
  }

  return { gruposDeLlegadas, gruposDeSummary, puntuar, emparejar, comparar, arrivals };
});
