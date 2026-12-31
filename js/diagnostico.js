/* Exportación voluntaria, sin texto libre ni identificadores originales. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).diagnostico = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const fecha = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  const numero = (v) => typeof v === 'number' && Number.isFinite(v) ? v : null;
  const enumDe = (v, valores) => valores.includes(v) ? v : v ? 'otro' : null;
  const canales = ['directo', 'booking', 'expedia', 'hotelbeds', 'corteingles', 'empresa', 'sin', 'otro'];
  const estados = ['Reservada', 'Cancelada', 'EnCasa', 'CheckedOut', 'booked', 'modified', 'cancelled'];
  const tipos = ['falta', 'cancelada', 'pendiente', 'pdNoRef', 'fechas', 'habitaciones', 'precio', 'sinAsignar', 'twin', 'otra'];
  const fuentes = ['summary', 'llegadas', 'inhouse', 'salidas', 'siteminder', 'habitaciones', 'servicios', 'serviciosfecha'];
  const pasos = ['summary', 'llegadas', 'inhouse', 'salidas', 'siteminder', 'smrooms', 'servicios', 'serviciosfecha'];
  const base = (v) => String(v || '').match(/^([A-Z]{2,4}\/\d{5,})/)?.[1] || v;
  function generar(d) {
    const ids = new Map(), refs = new Map(), lineas = new Map(), habs = new Map();
    const alias = (mapa, prefijo, v) => {
      if (!v) return null;
      if (!mapa.has(v)) mapa.set(v, prefijo + (mapa.size + 1));
      return mapa.get(v);
    };
    const reserva = (v) => alias(ids, 'R', base(v));
    const ref = (v) => alias(refs, 'C', v);
    const fila = (r) => ({
      reserva: reserva(r.loc || r.locBase), linea: alias(lineas, 'L', r.loc),
      referencia: ref(r.ref || r.otaRef || r.refOta), referenciaCM: ref(r.refCm),
      llegada: fecha(r.llegada), salida: fecha(r.salida), creacion: fecha(r.creacion), fechaServicio: fecha(r.fecha),
      canal: enumDe(r.canal?.id || r.canalId, canales), estado: enumDe(r.estado, estados),
      habitacion: alias(habs, 'H', r.habitacion), adultos: numero(r.adultos), ninos: numero(r.ninos),
      total: numero(r.total), pagado: numero(r.pagado), pendiente: numero(r.pendiente ?? r.balance),
      folio: numero(r.folio), fila: numero(r.fila), desayuno: typeof r.desayuno === 'boolean' ? r.desayuno : null,
      datosPresentes: { tarifa: !!(r.codigoTarifa || r.tarifa?.codigo), tipo: !!(r.tipoHab || r.producto), segmento: r.segmento != null, facturarA: r.facturarA != null, notas: !!(r.nota1 || r.nota2 || r.obs) }
    });
    const lista = Object.fromEntries(fuentes.map((k) => [k, (d.fuentes[k] || []).map(fila)]));
    const alertas = (d.alertas || []).map((a) => ({
      tipo: enumDe(a.tipo, tipos), reserva: reserva(a.loc), linea: alias(lineas, 'L', a.loc),
      referencia: ref(a.ref), fecha: fecha(a.fecha), estado: enumDe(d.estadoAlerta(a.id), ['corregido','no-solucionable']) || 'pendiente',
      origen: enumDe(a.tab, ['llegadas','cruce','salidas','roomrack','reservas'])
    }));
    const cargas = (d.cargas || []).map((c) => ({
      tipo: enumDe(c.tipo, pasos), tipoSummary: enumDe(c.tipoSummary, ['huesped', 'estancia']), resultado: enumDe(c.resultado,['ok','no-reconocido','importacion','error','formato']),
      filas: numero(c.filas), columnas: numero(c.columnas), avisos: numero(c.avisos), fecha: fecha(c.fecha), columnasAjustadas: !!c.columnasAjustadas
    }));
    const comparacion = (d.comparacion || []).map((dia) => ({ fecha: fecha(dia.fecha), fuente: enumDe(dia.fuente, ['llegadas','summary']),
      pares: [].concat(dia.coinciden || [], dia.modificadas || []).map((x) => ({ reserva: reserva(x.g?.locBase), referencia: ref(x.sm?.ref), precioDistinto: !!x.precio?.distinto })),
      faltanEnUlysses: (dia.faltanEnUlysses || []).map((x) => ref(x.sm?.ref)) }));
    const roomRack = (d.rack || []).map((a) => ({
      linea: alias(lineas, 'L', a.r.loc), reserva: reserva(a.r.loc), habitacion: alias(habs, 'H', a.r.habitacion),
      tipo: enumDe(a.r.producto, ['DOB', 'DOBB', 'TWI', 'KIN', 'TRI', 'JSU', 'SUI']),
      pago: enumDe(a.pago.texto, ['BKT', 'P.D', 'P.D ?', 'DINERS', 'CR', '?', 'Fijo']),
      noRef: typeof a.noRef === 'boolean' ? a.noRef : null,
      tarifaSegun: enumDe(a.r.tarifaBooking?.fuente, ['SiteMinder', 'Summary de Ulysses', 'Tarifa de Ulysses', 'Notas de Ulysses', 'Nota del canal', 'Varias tarifas en SiteMinder', 'Tarifas contradictorias', 'Sin tarifa inequívoca']),
    }));
    return { tipo: 'turno-diagnostico', version: 2, roomRack, versionWeb: /^\d{8}[a-z]?$/.test(d.versionWeb || '') ? d.versionWeb : null,
      fechaTurno: fecha(d.dia), fechaOperativa: fecha(d.operativo), fechaInHouse: fecha(d.inhouse), manual: !!d.manual,
      cargas, summaryLotes: (d.summaryLotes || []).map((l) => ({ tipo: l.porEstancia ? "estancia" : "huesped", filas: numero(l.n) })), informes: lista, alertas, comparacion, sinComprobar: (d.sinComprobar || []).map(fecha).filter(Boolean),
      analisis: { arrivals: numero(d.conteos.arrivals), salidas: numero(d.conteos.salidas), roomrack: numero(d.conteos.roomrack), orden: numero(d.conteos.orden), cruces: numero(d.conteos.cruces) }
    };
  }
  return { generar };
});
