/*
 * Turno de noche · Parejas: cada cancelación o modificación con su reserva. Funciones puras.
 *
 * - La hoja de una cancelación o modificación va con la reserva de la MISMA referencia (seguro).
 * - Si la cancelada se rehízo con otra referencia (mismo nombre y fechas parecidas) se apunta como «probable».
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode
    ? { format: require('../format.js'), config: require('../config.js'), comun: require('../informes/comun.js'), cruce: require('./cruce.js') }
    : Object.assign({ cruce: root.RC.reglas.cruce }, root.RC);
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).reglas = root.RC.reglas || {}).parejas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const c = deps.comun;
  const X = deps.cruce;

  /** Fecha y hora de creación más antigua del grupo de Ulysses. */
  const creada = (g) => g.filas.map((r) => (r.creacion ? `${r.creacion} ${r.creacionHora || ''}`.trim() : '')).filter(Boolean).sort()[0] || '';

  const nombreDe = (nombres, tokens) => Math.max(0, ...nombres.map((n) => c.parecidoNombre(n, tokens)));

  /** Referencia de SiteMinder → grupo de Ulysses. Primero las vivas; las canceladas solo con grupos cancelados. */
  function emparejar(entradas, grupos, exactos) {
    const res = new Map();
    const usados = new Set();
    const poner = (e, g) => { res.set(e.ref, g); usados.add(g); };
    for (const e of entradas) {
      const g = grupos.find((x) => x.locBase === exactos.get(e.ref) && !usados.has(x));
      if (g) poner(e, g);
    }
    for (const cancelada of [false, true]) {
      const pares = [];
      for (const e of entradas) {
        if ((e.estado === 'cancelled') !== cancelada || res.has(e.ref)) continue;
        for (const g of grupos) {
          if (usados.has(g) || g.activa === cancelada) continue;
          const nombre = nombreDe(e.nombres.length ? e.nombres : [e.titular], g.tokens);
          const fechas = (e.llegada === g.llegada) + (e.salida === g.salida);
          if (!(fechas === 2 ? nombre >= 0.5 : !cancelada && nombre >= 0.999 && fechas === 1)) continue;
          const precio = e.total !== null && Math.abs(e.total - g.total) <= 1;
          pares.push([nombre * 4 + fechas * 2 + (precio ? 2 : 0) + (e.canalId === g.canalId ? 1 : 0), e, g]);
        }
      }
      pares.sort((a, b) => b[0] - a[0]);
      for (const [, e, g] of pares) if (!res.has(e.ref) && !usados.has(g)) poner(e, g);
    }
    return res;
  }

  /**
   * ¿Parece la misma estancia rehecha? Mismo nombre y llegada a 3 días como mucho. Con el nombre solo a medias
   * (una palabra en común) hace falta además el mismo canal y las mismas fechas.
   */
  function parecida(a, b) {
    const nombre = Math.max(0, ...a.nombres.map((n) => Math.max(0, ...b.nombres.map((m) => c.parecidoNombre(n, m)))));
    const calcada = a.canalId === b.canalId && a.llegada === b.llegada && a.salida === b.salida;
    if (!(nombre >= 0.999 || (nombre >= 0.5 && calcada))) return false;
    return !!a.llegada && !!b.llegada && Math.abs(f.diasEntre(a.llegada, b.llegada)) <= 3;
  }

  /**
   * @param {Array} summary  reservas de Ulysses
   * @param {{sm?: Array, rooms?: Array, salidas?: Array, dia: string}} o  dia = «Día del turno» (llegadas que se preparan)
   * @returns {{items: Array, desde: string}}  desde = a partir de qué día algo cuenta como «entrado hoy»
   */
  function emparejarHojas(summary, o) {
    const entradas = X.entradasSM(o.sm, o.rooms);
    const grupos = X.gruposDeSummary(summary || []);
    const exactos = new Map((o.salidas || []).filter((s) => s.otaRef).map((s) => [s.otaRef, s.locBase]).concat(c.refsDeSummary(summary)));
    const par = emparejar(entradas, grupos, exactos);
    const [y, m, d] = o.dia.split('-').map(Number);
    const desde = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);

    const deEntrada = (e) => {
      const g = par.get(e.ref) || null;
      return {
        ref: e.ref, locBase: g ? g.locBase : exactos.get(e.ref) || null, canal: e.canalSM, canalId: e.canalId, fuente: 'SiteMinder',
        nombres: e.nombres.length ? e.nombres : [e.titular], llegada: e.llegada, salida: e.salida, total: e.total,
        entrada: e.reservadaEn || (g ? creada(g) : ''), estado: e.estado,
        canceladaEn: e.canceladaEn, modificadaEn: e.modificadaEn,
      };
    };
    const deGrupo = (g) => ({
      ref: g.filas.map((r) => r.refOta || r.refCm).find(Boolean) || g.locBase, locBase: g.locBase, canal: g.canal.etiqueta, canalId: g.canalId, fuente: 'Ulysses',
      nombres: [g.huesped], llegada: g.llegada, salida: g.salida, total: g.total,
      entrada: creada(g), estado: g.activa ? 'booked' : 'cancelled', canceladaEn: '', modificadaEn: '',
    });
    const emparejados = new Set(par.values());
    const todas = entradas.map(deEntrada).concat(grupos.filter((g) => !emparejados.has(g)).map(deGrupo));
    for (const r of todas) r.hoy = !!r.entrada && r.entrada.slice(0, 10) >= desde;

    const vivas = todas.filter((r) => r.estado !== 'cancelled');
    const items = todas.filter((r) => r.estado === 'cancelled' || r.estado === 'modified').map((r) => {
      const cancelacion = r.estado === 'cancelled';
      const cuando = cancelacion ? r.canceladaEn : r.modificadaEn;
      return Object.assign({}, r, {
        tipo: cancelacion ? 'cancelacion' : 'modificacion',
        cuando,
        probables: cancelacion ? vivas.filter((v) => parecida(r, v)) : [],
      });
    });
    // Las más recientes primero (las de Ulysses no traen la hora: se usa la de creación).
    items.sort((a, b) => (b.cuando || b.entrada).localeCompare(a.cuando || a.entrada));
    return { items, desde };
  }

  return { emparejarHojas };
});
