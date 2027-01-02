/*
 * Turno de noche · Nota para el jefe de mañana: resumen de pendientes de todas las pestañas. Función pura.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { format: require('../format.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).reglas = root.RC.reglas || {}).nota = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;

  /**
   * @param {object} d
   *   fecha (ISO) · salidas (análisis) · roomrack (análisis) · comparacion (resultado de comparar)
   *   arrivals (análisis) · depositosHechos (Set de loc) · checklist {total, hechos, pendientes: [texto]}
   *   faltan [nombre de informe] · observaciones (texto libre)
   * @returns {{secciones: Array<{titulo, lineas}>, texto: string, total: number}}
   */
  function generar(d) {
    const secciones = [];
    const add = (titulo, lineas) => { if (lineas.length) secciones.push({ titulo, lineas }); };
    const hab = (r) => (r.habitacion ? `Hab. ${r.habitacion}` : 'Sin hab.');

    const sal = d.salidas || [];
    add('Salidas: P.D con pendiente', sal.filter((a) => a.r.pendiente > 0.004)
      .map((a) => `${hab(a.r)} · ${a.r.huesped}: ${f.moneda(a.r.pendiente)} pendiente`));
    add('Salidas: folios que no cuadran', sal.filter((a) => a.folio.aviso)
      .map((a) => `${hab(a.r)} · ${a.r.huesped}: ${a.folio.aviso.texto}`));

    const cmp = (d.comparacion && d.comparacion.fechas) || [];
    const dia = (x) => f.fechaCorta(x.fecha).slice(0, 5);
    add('SiteMinder: reservas que faltan en Ulysses', cmp.flatMap((x) => x.faltanEnUlysses
      .map((i) => `${dia(x)} · ${i.sm.titular} (${i.sm.canalSM}, ${i.sm.ref}) ${f.precioTexto(i.sm.total, i.sm.canalId)}`)));
    add('SiteMinder: canceladas que siguen activas en Ulysses', cmp.flatMap((x) => x.canceladas.filter((i) => i.activaEnUlysses)
      .map((i) => `${dia(x)} · ${i.sm.titular} (${i.sm.ref}) → cancelar ${i.g.locBase}`)));
    add('SiteMinder: canceladas en Ulysses que siguen activas en el canal', cmp.flatMap((x) => (x.canceladasUlysses || [])
      .map((i) => `${dia(x)} · ${i.sm.titular} (${i.sm.ref}) → comprobar ${i.g.locBase}`)));
    add('SiteMinder: diferencias de precio', cmp.flatMap((x) => x.coinciden.concat(x.modificadas).filter((i) => i.precio.distinto)
      .map((i) => `${dia(x)} · ${i.sm.titular}: SiteMinder ${f.precioTexto(i.sm.total, i.sm.canalId)} / Ulysses ${f.moneda(i.g.total)}`)));
    add('SiteMinder: fechas sin listado de Ulysses', cmp.filter((x) => x.sinUlysses.length)
      .map((x) => `${dia(x)}: ${x.sinUlysses.length} reservas sin comparar (subir Llegadas de ese día)`));

    const arr = d.arrivals || [];
    add('Arrivals: especiales sin asignar', arr.filter((a) => a.especialSinAsignar).map((a) => `${a.r.huesped} · ${a.r.productoNombre}`));
    add('Arrivals: Twin con 1 persona', arr.filter((a) => a.twin1).map((a) => `${a.r.huesped} · ${hab(a.r)}`));
    const hechos = d.depositosHechos || new Set();
    add('Depósitos sin marcar', arr.filter((a) => a.deposito && !hechos.has(a.r.loc))
      .map((a) => `${a.r.huesped} · ${a.deposito.texto}`));

    const rr = d.roomrack || [];
    add('Room rack: forma de pago «?»', rr.filter((a) => a.pago.texto === '?').map((a) => `${hab(a.r)} · ${a.r.huesped} (${a.r.canal.etiqueta})`));
    add('Formas de pago contradictorias', rr.concat(sal).filter((a) => a.pago.contradictorias)
      .map((a) => `${hab(a.r)} · ${a.r.huesped}: ${a.pago.texto}`).filter((v, i, l) => l.indexOf(v) === i));

    const ck = d.checklist;
    if (ck && ck.pendientes && ck.pendientes.length) {
      add(`Guía del turno sin terminar (${ck.hechos}/${ck.total})`, ck.pendientes);
    }
    if (d.faltan && d.faltan.length) add('Informes no cargados', d.faltan);

    const obs = String(d.observaciones || '').trim();
    const cab = `Nota del turno de noche${d.fecha ? ` · ${f.etiquetaDia(d.fecha)}` : ''}`;
    let texto = `${cab}\n${'='.repeat(cab.length)}\n`;
    if (!secciones.length) texto += '\nSin pendientes.\n';
    for (const s of secciones) texto += `\n${s.titulo} (${s.lineas.length})\n${s.lineas.map((l) => `  - ${l}`).join('\n')}\n`;
    if (obs) texto += `\nObservaciones\n${obs}\n`;
    return { secciones, texto, total: secciones.reduce((n, s) => n + s.lineas.length, 0) };
  }

  return { generar };
});
