/*
 * Turno de noche · Reglas de la pestaña Salidas (§4, §10). Funciones puras.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode
    ? { format: require('../format.js'), config: require('../config.js'), comun: require('../informes/comun.js'), pagos: require('./pagos.js') }
    : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).reglas = root.RC.reglas || {}).salidas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const CONFIG = deps.config;
  const c = deps.comun;
  const P = deps.pagos;

  /**
   * Comprueba el total del folio contra lo esperado (total reserva + tasa turística).
   * En las AG de Expedia el folio solo lleva la tasa. La tasa está POR CONFIRMAR: el aviso es ámbar.
   * @returns {{esperado, diferencia, tolerancia, aviso: null | {nivel, texto}}}
   */
  function comprobarFolio(r, cfg) {
    const T = (cfg || CONFIG).TASA;
    const noches = r.noches || r.nochesInforme || 0;
    const pagan = r.adultos + r.juniors + (T.cuentanNinos ? r.ninos : 0);
    const todas = r.adultos + r.juniors + r.ninos;
    const tasa = c.redondear(T.porPersonaNoche * pagan * noches);
    const soloTasa = r.tipoPago === 'AG';
    const esperado = c.redondear((soloTasa ? 0 : r.total) + tasa);
    const diferencia = c.redondear(r.folio - esperado);
    const tolerancia = c.redondear(Math.min(T.porPersonaNoche * todas * noches, T.maxDiferencia));
    let aviso = null;
    // Sin folio, total o personas (columna no reconocida) no se comprueba nada.
    if (r.folio === null || r.total === null || r.sinPersonas) return { esperado, diferencia, tolerancia, soloTasa, aviso };
    if (Math.abs(r.folio) < 0.005 && r.total > 0) {
      aviso = { nivel: 'ambar', id: 'folio0', texto: `Folio a 0 con una reserva de ${f.moneda(r.total)}` };
    } else if (Math.abs(diferencia) > tolerancia + 0.005) {
      aviso = {
        nivel: 'ambar', id: 'folio',
        texto: `Folio ${f.moneda(Math.abs(diferencia))} por ${diferencia > 0 ? 'encima' : 'debajo'} de lo esperado (¿extras o tasa?)`,
      };
    }
    return { esperado, diferencia, tolerancia, soloTasa, aviso };
  }

  /** Notas útiles para recepción (quita el texto repetitivo del canal). */
  function notasUtiles(r) {
    const ruido = [
      /\*\* THIS RESERVATION HAS BEEN PRE-PAID \*\*/gi, /BOOKING NOTE : Payment charge is EUR [\d.]+/gi, /booker_is_genius/gi,
      /smoking preference: Non-Smoking/gi, /The amount the guest prepaid to Booking\.com is EUR [\d.]+/gi,
      /Cobra a los clientes en tu alojamiento\. Para cargos por cancelación o por no presentarse, entra en la extranet\./gi,
      /Rate Name: [^\n]*?(?=Rate Name:|$)/gi, /Expedia Collect Booking/gi, /Non-Smoking/gi, /\d+ (Queen|King|Twin|Double) Beds?/gi,
      /travel purpose=\w+/gi, /Value Add Promotion: [^,\n]*/gi,
    ];
    const partes = [];
    for (const t of [r.nota1, r.nota2, r.obs]) {
      let s = String(t || '');
      for (const re of ruido) s = s.replace(re, ' ');
      s = s.replace(/AdditionalNotes:/gi, '').replace(/[\s,.;]+/g, ' ').trim();
      if (s.length > 2 && !partes.includes(s)) partes.push(s);
    }
    return partes;
  }

  /**
   * Analiza el Listado de Salidas. inhouse (opcional): filas del In House para añadir observaciones.
   * @returns {Array<{r, pago, credito, folio, alertas, notas, peticiones}>} ordenado por habitación
   */
  function analizar(filas, opciones) {
    const cfg = (opciones && opciones.config) || CONFIG;
    const obsPorLoc = new Map(((opciones && opciones.inhouse) || []).map((x) => [x.loc, x.obs]));
    return filas.slice().sort(c.compararHabitacion).map((r0) => {
      const r = Object.assign({}, r0, { obs: r0.obs || obsPorLoc.get(r0.loc) || '' });
      const pago = P.formaPago(r, cfg);
      const credito = P.credito(r, cfg);
      const folio = comprobarFolio(r, cfg);
      const alertas = [];
      if (r.pendiente > 0.004) alertas.push({ nivel: 'rojo', id: 'pendiente', texto: `Pendiente ${f.moneda(r.pendiente)} sin cobrar` });
      if (folio.aviso) alertas.push(folio.aviso);
      for (const a of pago.avisos) alertas.push(Object.assign({ id: 'pago' }, a));
      return { r, pago, credito, folio, alertas, notas: notasUtiles(r), peticiones: P.peticiones(r, cfg), noRef: P.noRef(r), desayuno: P.desayuno(r) };
    });
  }

  /** Cuenta de salidas por canal de crédito: { hotelbeds: n, expedia: n, … }. */
  function contarCreditos(analisis) {
    const out = {};
    for (const a of analisis) if (a.credito) out[a.credito.id] = (out[a.credito.id] || 0) + 1;
    return out;
  }

  /** Créditos a cerrar tras el cierre (§10). Importe: total del folio, o total reserva si el folio es 0. */
  function creditosACerrar(analisis) {
    return analisis.filter((a) => a.credito).map((a) => ({
      loc: a.r.loc, habitacion: a.r.habitacion, huesped: a.r.huesped, canal: a.credito,
      importe: a.r.tipoPago === 'AG' && a.credito.id === 'expedia' ? a.r.total : (a.r.folio || a.r.total),
      folio: a.r.folio, total: a.r.total,
    }));
  }

  /** Número de factura: tiene que empezar por FO. Devuelve texto de aviso o null. */
  function validarFactura(texto) {
    const s = String(texto || '').trim();
    if (!s) return null;
    return /^FO/i.test(s) ? null : 'El número de factura debería empezar por FO';
  }

  return { comprobarFolio, notasUtiles, analizar, contarCreditos, creditosACerrar, validarFactura };
});
