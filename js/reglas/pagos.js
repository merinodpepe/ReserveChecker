/*
 * Turno de noche · Forma de pago a anotar en el welcome (guía del hotel §5). Funciones puras.
 *
 * Cada señal tiene fuerza: «fuerte» (dicho expresamente por el canal o recepción) o «débil» (deducida).
 * Si hay señales fuertes, mandan ellas; si se contradicen, se muestran las dos con aviso ámbar.
 * Sin señales: «?». Nunca se inventa.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { format: require('../format.js'), config: require('../config.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else (root.RC = root.RC || {}).pagos = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const CONFIG = deps.config;

  const RE = {
    bookingPrepago: /this reservation has been pre-?paid|prepaid to booking/,
    bookingCobra: /cobra a los clientes|charge the guest|collect payment from guest/,
    pagoDirecto: /pago directo|pago en el hotel|paga en el hotel|pagara en el hotel|pay at (the )?hotel/,
    expediaCollect: /expedia collect/,
    hotelCollect: /hotel collect/,
    noRef: /no reembolsable|non-?refundable|no refundable/,
    desayunoAD: /-ad\b|desayuno incluido|breakfast included/,
  };

  /** Todas las notas de una fila juntas, en minúsculas y sin tildes. */
  const notas = (r) => f.clave([r.nota1, r.nota2, r.obs].filter(Boolean).join(' \n '));

  // El prepago indica quién cobra, nunca las condiciones de cancelación.
  function noRef(r) {
    if (r.tarifaBooking) return r.tarifaBooking.nr;
    const t = r.tarifa;
    if (t && t.codigo && t.conocida) return !!t.noRef;
    if (RE.noRef.test(notas(r)) || (t && t.noRef)) return true;
    if (r.canal?.id === 'booking' && !RE.bookingCobra.test(notas(r))) return politica(r.nota2);
    return false;
  }

  function politica(texto) {
    const n = f.clave(texto || '');
    const nr = /no reembolsable|non[ -]?refundable|no refundable|\bnrf?\b/.test(n);
    const gral = /\b(general|gral|flexible)\b/.test(n);
    return nr === gral ? null : nr;
  }

  /**
   * ¿Es no reembolsable una reserva del summary? true / false / null (no se sabe: nunca se da por reembolsable sin dato).
   * Por orden: columna «Tarifa» del summary, fila de Llegadas (código o notas) y nombre de la habitación en SiteMinder,
   * que solo en Booking permite decir que sí se puede reembolsar (las directas no lo indican).
   * Las de pago directo (P.D) pagan en persona y son reembolsables; si aun así un dato dice que no, se avisa (choca).
   * @param {{pd?: boolean, tarifa?: string|null, llegada?: object, canalId?: string, sm?: {noReembolsable?: boolean}}} d
   * @returns {{noRef: boolean|null, fuente: string, choca?: boolean}}
   */
  function reembolso(d) {
    const dato = segunDatos(d);
    if (!d.pd) return dato;
    return dato.noRef ? Object.assign(dato, { choca: true }) : { noRef: false, fuente: 'ser pago directo (P.D)' };
  }

  function segunDatos(d) {
    const texto = f.clave(d.tarifa || '');
    if (texto) {
      const codigo = texto.toUpperCase();
      const esCodigo = !/\s/.test(codigo) && (CONFIG.TARIFA.desayuno.test(codigo) || CONFIG.TARIFA.soloAlojamiento.test(codigo));
      // El summary de Ulysses trae el nombre: «Tarifa BAR …» (reembolsable) o «Tarifa BAR NR …».
      if (RE.noRef.test(texto) || /\bnr\b/.test(texto) || (esCodigo && CONFIG.TARIFA.noRef.test(codigo))) return { noRef: true, fuente: 'Tarifa del summary' };
      if (esCodigo || /\bbar\b|flexible|reembolsable|refundable/.test(texto)) return { noRef: false, fuente: 'Tarifa del summary' };
    }
    const l = d.llegada;
    if (l) {
      if (noRef(l)) return { noRef: true, fuente: 'Llegadas de Ulysses' };
      if ((l.tarifa && l.tarifa.conocida) || RE.bookingCobra.test(notas(l))) return { noRef: false, fuente: 'Llegadas de Ulysses' };
    }
    if (d.sm && typeof d.sm.noReembolsable === 'boolean') {
      if (d.sm.noReembolsable) return { noRef: true, fuente: 'SiteMinder' };
      if (d.canalId === 'booking') return { noRef: false, fuente: 'SiteMinder' };
    }
    return { noRef: null, fuente: '' };
  }

  /** Desayuno: pensión DES, tarifa que termina en DES o «-AD» en las notas. */
  function desayuno(r) {
    return String(r.pension || '').toUpperCase() === 'DES' || !!(r.tarifa && r.tarifa.desayuno) || RE.desayunoAD.test(notas(r));
  }

  /** Canal de crédito de una fila (o null): hotelbeds · expedia (solo AG o Collect) · corteingles. */
  function credito(r, cfg) {
    const C = (cfg || CONFIG).CREDITO;
    const id = r.canal && r.canal.id;
    if (id === 'hotelbeds' || id === 'corteingles') return Object.assign({ id }, C[id]);
    if (id === 'expedia' && (r.tipoPago === 'AG' || RE.expediaCollect.test(notas(r)))) return Object.assign({ id }, C.expedia);
    if (r.tipoPago === 'AG') return { id: 'otro', etiqueta: 'Crédito', clase: 'otro' };
    return null;
  }

  /** Señales de pago de una fila: [{ texto, fuerte, motivo }]. */
  function senales(r) {
    const n = notas(r);
    const id = r.canal && r.canal.id;
    const out = [];
    const add = (texto, fuerte, motivo) => out.push({ texto, fuerte, motivo });
    const pendiente = typeof r.pendiente === 'number' ? r.pendiente : null;

    if (RE.pagoDirecto.test(f.clave(r.obs || '')) || (id === 'directo' && RE.pagoDirecto.test(n))) add('P.D', true, 'Observación «pago directo»');

    if (id === 'booking') {
      if (RE.bookingPrepago.test(n)) add('BKT', true, 'Booking: reserva prepagada');
      if (RE.bookingCobra.test(n)) add('P.D', true, 'Booking: «Cobra a los clientes en tu alojamiento»');
    } else if (id === 'directo') {
      if (pendiente !== null && pendiente > 0.004) add('P.D', true, `Web con ${f.moneda(pendiente)} pendiente`);
      if (/\bdiners\b/.test(n)) add('DINERS', true, 'DINERS indicado en las notas');
      if (/tarifa flexible|flexible rate/.test(n) && !noRef(r) && !out.some((x) => x.fuerte)) {
        add('P.D ?', false, 'Tarifa flexible directa. Confirma la forma de pago en el folio');
      } else if (noRef(r)) add('DINERS', false, 'Web con tarifa No Reembolsable');
    } else if (id === 'expedia') {
      if (RE.expediaCollect.test(n) || r.tipoPago === 'AG') add('CR', true, r.tipoPago === 'AG' ? 'Expedia, tipo de pago AG (crédito)' : 'Expedia Collect');
      else if (RE.hotelCollect.test(n) || r.tipoPago === 'G') add('P.D', true, 'Expedia sin «Collect» (paga en el hotel)');
    } else if (id === 'hotelbeds') {
      add('CR', true, 'Hotelbeds (crédito)');
    } else if (id === 'corteingles') {
      add('CR', true, 'El Corte Inglés (crédito)');
    } else if (r.tipoPago === 'AG') {
      add('CR', true, 'Tipo de pago AG (crédito)');
    }
    return out;
  }

  /** Pista para cuando no hay señal suficiente. */
  function pista(r) {
    const id = r.canal && r.canal.id;
    if (id === 'booking') return 'Booking: BKT si está prepagada, P.D si pone «Cobra a los clientes» (mirar extranet/email)';
    if (id === 'expedia') return 'Expedia: CR si es Expedia Collect, P.D si paga en el hotel';
    if (id === 'directo') return 'Web: comprueba el medio de pago en el folio. El saldo cero no identifica la tarjeta';
    return 'Revisar forma de pago';
  }

  /**
   * Forma de pago para el welcome.
   * @returns {{texto, nivel, motivos, contradictorias, alternativas, avisos, pista}}
   *   texto: 'BKT' | 'P.D' | 'DINERS' | 'CR' | '?' (o 'BKT / P.D' si se contradicen)
   */
  function formaPago(r, cfg) {
    const C = cfg || CONFIG;
    const s = senales(r);
    const fuertes = s.filter((x) => x.fuerte);
    const usar = fuertes.length ? fuertes : s;
    const distintas = Array.from(new Set(usar.map((x) => x.texto)));
    const avisos = [];
    const id = r.canal && r.canal.id;
    if (id === 'hotelbeds') avisos.push({ nivel: 'ambar', texto: `Hotelbeds: ${C.HOTELBEDS.aviso}` });
    if (id === 'corteingles') avisos.push({ nivel: 'ambar', texto: `El Corte Inglés: ${C.CORTE_INGLES.aviso}` });
    // Web sin saldo conocido: DINERS (o P.D) sale solo de la tarifa, no está comprobado en el folio.
    const sinSaldo = typeof r.pendiente !== 'number';
    if (id === 'directo' && sinSaldo && distintas.length === 1 && distintas[0] === 'DINERS') {
      avisos.push({ nivel: 'ambar', id: 'webSinSaldo', texto: 'Web sin saldo conocido: pon DINERS o pago directo (P.D) según el folio' });
    }
    if (!distintas.length) {
      return { texto: '?', nivel: 'gris', motivos: [], contradictorias: false, alternativas: [], avisos, pista: pista(r) };
    }
    if (distintas.includes('P.D ?')) avisos.push({ nivel: 'ambar', id: 'webFlexible', texto: 'Tarifa flexible. Confirma P.D en el folio.' });
    const contradictorias = distintas.length > 1;
    if (contradictorias) avisos.unshift({ nivel: 'ambar', texto: `Formas de pago contradictorias: ${distintas.join(' / ')}` });
    const texto = distintas.join(' / ');
    const nivel = contradictorias || texto === 'P.D ?' ? 'ambar' : { 'P.D': 'pd', BKT: 'bkt', DINERS: 'diners', CR: 'cr' }[distintas[0]] || 'gris';
    return { texto, nivel, motivos: usar.map((x) => x.motivo), contradictorias, alternativas: distintas, avisos, pista: '' };
  }

  /** Peticiones del cliente / observaciones resumidas (cuna, sofá, factura…), sin repetir. */
  function peticiones(r, cfg) {
    const n = notas(r);
    const out = [];
    for (const p of (cfg || CONFIG).PETICIONES) if (p.re.test(n) && !out.includes(p.texto)) out.push(p.texto);
    return out;
  }

  return { RE, notas, politica, noRef, reembolso, desayuno, credito, senales, formaPago, peticiones };
});
