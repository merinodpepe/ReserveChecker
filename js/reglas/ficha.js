/*
 * Turno de noche · Ficha de una hoja que no aparece: todo lo que dicen los informes de esa reserva, para
 * enseñarlo e imprimirlo como copia. Funciones puras. Los números de tarjeta se ocultan.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode
    ? { format: require('../format.js'), comun: require('../informes/comun.js'), cruce: require('./cruce.js'), pagos: require('./pagos.js'), nombres: require('./nombres.js') }
    : Object.assign({ cruce: root.RC.reglas.cruce, nombres: root.RC.reglas.nombres }, root.RC);
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).reglas = root.RC.reglas || {}).ficha = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const c = deps.comun;
  const X = deps.cruce;
  const P = deps.pagos;

  const OCULTO = '[número oculto]';

  /** Quita números de tarjeta (13 a 19 cifras, seguidas o en grupos), CVV y caducidad. */
  function ocultarTarjetas(texto) {
    return String(texto || '')
      .replace(/(?<![\d])(?:\d[ .-]?){12,18}\d(?![\d])/g, (m) => (/^\d{4}-\d{2}-\d{2}/.test(m) ? m : OCULTO))
      .replace(/\b(cvv2?|cvc2?|cid)(\W{0,3})\d{3,4}\b/gi, '$1$2•••')
      .replace(/\b(exp\w*|cad\w*|valid\w*)([^\d\n]{0,12})(?:0[1-9]|1[0-2])\s?\/\s?(?:20)?\d{2}\b/gi, '$1$2••/••');
  }

  const unicos = (lista) => Array.from(new Set(lista.filter((v) => v !== null && v !== undefined && String(v).trim() !== '')));
  const juntar = (lista, sep) => unicos(lista).join(sep || ' · ');
  const dia = (iso) => (iso ? f.fechaCorta(iso) : '');
  const momento = (m) => (m ? `${f.fechaCorta(m.slice(0, 10))} ${m.slice(11, 16)}`.trim() : '');
  const dinero = (n) => (typeof n === 'number' && !isNaN(n) ? f.moneda(n) : '');
  const suma = (lista) => (lista.length && lista.every((n) => typeof n === 'number') ? c.redondear(lista.reduce((s, n) => s + n, 0)) : null);
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const personas = (x) => [
    x.adultos ? plural(x.adultos, 'adulto', 'adultos') : '', x.juniors ? plural(x.juniors, 'junior', 'juniors') : '',
    x.ninos ? plural(x.ninos, 'niño', 'niños') : '', x.infantes ? plural(x.infantes, 'bebé', 'bebés') : '',
  ].filter(Boolean).join(', ');

  /**
   * @param {object} hoja  una de las de orden.hojas()
   * @param {{llegadas?, summary?, sm?, rooms?, arrivals?}} o  filas de cada informe (arrivals = calculado, trae la forma de pago)
   * @returns {{datos: Array<[string,string]>, habitaciones: string[], notas: string[]}}
   */
  function ficha(hoja, o) {
    const locs = new Set(hoja.locs);
    const lle = (o.llegadas || []).filter((r) => locs.has(r.loc));
    const res = (o.summary || []).filter((r) => c.partirLoc(r.loc).locBase === hoja.id);
    const sm = hoja.ref ? X.entradasSM(o.sm, o.rooms).find((e) => e.ref === hoja.ref) || null : null;
    const arr = (o.arrivals || []).filter((a) => locs.has(a.r.loc));
    const primero = (lista, campo) => { const x = lista.find((r) => r[campo] !== null && r[campo] !== undefined && r[campo] !== ''); return x ? x[campo] : null; };

    const canal = lle.find((r) => r.booker) || res.find((r) => r.booker);
    const totalU = lle.length ? suma(lle.map((r) => r.total)) : suma(res.map((r) => r.total));
    const pd = arr.some((a) => String(a.pago.texto).includes('P.D'));
    const reembolso = P.reembolso({
      pd, tarifa: primero(res, 'codigoTarifa'), llegada: lle[0], canalId: canal ? canal.canal.id : sm && sm.canalId, sm,
    });
    const noches = hoja.noches === null || hoja.noches === undefined ? '' : plural(hoja.noches, 'noche', 'noches');

    const datos = [
      ['Huésped', hoja.nombre],
      ['También puede estar como', juntar(deps.nombres.deReserva(
        { nombre: hoja.nombre.replace(/\s+,/g, ','), loc: hoja.id.startsWith('sm:') ? '' : hoja.id, adivinado: hoja.id.startsWith('sm:') },
        { summary: o.summary, llegadas: o.llegadas, sm }).alternativas)],
      ['Acompañantes (SiteMinder)', sm ? juntar(sm.nombres, ', ') : ''],
      ['Localizador Ulysses', juntar(hoja.locs.filter((l) => !l.startsWith('sm:')))],
      ['Referencia del canal', juntar([hoja.ref, primero(res, 'refOta'), primero(res, 'refCm'), primero(lle, 'otaRef')])],
      ['Canal', juntar([canal && canal.booker, sm && sm.canalSM, sm && sm.habitaciones[0] && sm.habitaciones[0].afiliado])],
      ['Estado', hoja.cancelada ? `CANCELADA${typeof hoja.cancelada === 'string' ? ` el ${momento(hoja.cancelada)}` : ''}` : juntar([primero(res, 'estado'), primero(res, 'tipo')])],
      ['Llegada', dia(hoja.llegada)],
      ['Salida', dia(hoja.salida)],
      ['Noches', noches],
      ['Hora de llegada', juntar(lle.map((r) => r.horaLlegada))],
      ['Personas', lle.length
        ? personas(['adultos', 'juniors', 'ninos', 'infantes'].reduce((t, k) => Object.assign(t, { [k]: lle.reduce((s, r) => s + (r[k] || 0), 0) }), {}))
        : personas({ adultos: primero(res, 'adultos') || (sm && sm.adultos), ninos: primero(res, 'ninos') || (sm && sm.ninos) })],
      ['Pensión', juntar([primero(res, 'pension') || primero(lle, 'pension')])],
      ['Tarifa', juntar([primero(res, 'codigoTarifa'), primero(res, 'periodoTarifa'), ...lle.map((r) => r.tarifa && r.tarifa.codigo), ...lle.map((r) => r.oferta), ...lle.map((r) => r.promo)])],
      ['Total (Ulysses)', dinero(totalU)],
      ['Total (SiteMinder)', sm ? dinero(sm.total) : ''],
      ['Pagado', dinero(res.length ? suma(res.map((r) => r.pagado)) : null)],
      ['Pendiente', dinero(res.length ? suma(res.map((r) => r.balance)) : null)],
      ['Forma de pago', juntar(arr.map((a) => (a.pago.texto === '?' ? '' : a.pago.texto)))],
      ['Reembolso', reembolso.noRef === null ? 'No se sabe' : `${reembolso.noRef ? 'No reembolsable' : 'Reembolsable'} (según ${reembolso.fuente})${reembolso.choca ? '. Ojo: es pago directo, revísalo' : ''}`],
      ['Reservada', momento(sm && sm.reservadaEn)],
      ['Creada en Ulysses', momento(juntar([primero(res, 'creacion') ? `${primero(res, 'creacion')} ${primero(res, 'creacionHora') || ''}` : '']))],
      ['Modificada', momento(sm && sm.modificadaEn)],
    ];

    const deUlysses = lle.map((r) => [
      r.habitacion ? `Hab. ${r.habitacion}` : 'Sin habitación asignada', r.productoNombre || r.producto,
      r.cantidad > 1 ? `× ${r.cantidad}` : '', personas(r),
    ].filter(Boolean).join(' · '));
    const deSummary = lle.length ? [] : res.map((r) => [
      r.habitaciones.length ? `Hab. ${r.habitaciones.join(', ')}` : 'Sin habitación asignada', r.tipoHab, personas(r),
    ].filter(Boolean).join(' · '));
    const deSM = sm ? sm.habitaciones.map((h) => `SiteMinder: ${[h.habitacion, personas(h)].filter(Boolean).join(' · ')}`) : [];

    return {
      datos: datos.filter(([, v]) => v).map(([k, v]) => [k, ocultarTarjetas(v)]),
      habitaciones: deUlysses.concat(deSummary, deSM).map(ocultarTarjetas),
      notas: unicos(lle.flatMap((r) => [r.nota1, r.nota2, r.obs])).map(ocultarTarjetas),
    };
  }

  return { ficha, ocultarTarjetas };
});
