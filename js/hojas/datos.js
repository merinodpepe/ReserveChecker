/*
 * Turno de noche · Hojas para imprimir: qué sale en cada una (sin DOM).
 * Cada hoja = { id, titulo: [líneas], orientacion, columnas, filas, totales, avisos }.
 * El dibujo «estilo Paint» está en js/hojas/pintar.js.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { format: require('../format.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else (root.RC = root.RC || {}).hojas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

  const dia = (iso) => DIAS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
  const ddmm = (iso) => f.fechaCorta(iso).slice(0, 5);
  /** 'Jueves 17/12/26' */
  const diaYFecha = (iso) => (iso ? `${dia(iso)} ${ddmm(iso)}/${iso.slice(2, 4)}` : '');
  const DESCONOCIDO = '?';

  /** Suma de una columna; si falta algún dato no se inventa el total. */
  const suma = (filas, k) => (filas.some((r) => r[k] === DESCONOCIDO) ? DESCONOCIDO : filas.reduce((n, r) => n + (Number(r[k]) || 0), 0));
  const totales = (filas, claves) => Object.fromEntries(claves.map((k) => [k, suma(filas, k)]));

  /** Como Ulysses: por habitación, y las que no tienen al final. */
  const porHabitacion = (a, b) => (parseInt(a.habitacion, 10) || Infinity) - (parseInt(b.habitacion, 10) || Infinity) || 0;
  const porHuesped = (a, b) => a.huesped.localeCompare(b.huesped, 'es', { sensitivity: 'base' });

  // ancho = el de la columna en la captura de Ulysses, en píxeles. der = números pegados a la derecha.
  const col = (k, cab, ancho, der) => ({ k, cab, ancho, der: !!der });
  const PERSONAS = [
    col('cantidad', 'Canti', 57, true), col('pax', 'Pax', 54, true), col('adultos', 'Adult', 55, true),
    col('juniors', 'Junio', 54, true), col('ninos', 'Ninos', 55, true), col('infantes', 'Infant', 54, true),
  ];
  const SUMAS = PERSONAS.map((x) => x.k);

  function service(lote) {
    const filas = lote.filas.map((r) => ({
      habitacion: r.habitacion, fecha: r.fecha, huesped: r.huespedOriginal, pension: r.pension,
      cantidad: r.cantidad, pax: r.pax, adultos: r.adultos, juniors: r.juniors, ninos: r.ninos, infantes: r.infantes,
      producto: r.producto, importe: f.moneda(r.importe), booker: r.booker,
    })).sort(porHabitacion);
    return {
      id: 'service', titulo: [`Service ${diaYFecha(lote.fecha)}`], orientacion: 'horizontal',
      columnas: [col('habitacion', 'Habitacion', 144), col('fecha', 'Fecha', 155), col('huesped', 'Huesped', 273), col('pension', 'Pension', 125),
        ...PERSONAS, col('producto', 'Producto', 125), col('importe', 'Cantidad', 168, true), col('booker', 'Reservador', 210)],
      filas, totales: totales(filas, SUMAS), avisos: [],
    };
  }

  /** Una fila por fecha: el CSV trae una por habitación y día. */
  function serviceByDate(lote) {
    const dias = new Map();
    for (const r of lote.filas) {
      if (!dias.has(r.fecha)) dias.set(r.fecha, Object.assign({ fecha: r.fecha, huesped: '', pension: '' }, Object.fromEntries(SUMAS.map((k) => [k, 0]))));
      const d = dias.get(r.fecha);
      for (const k of SUMAS) d[k] += r[k];
    }
    const filas = Array.from(dias.values()).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
    const [desde, hasta] = filas.length ? [filas[0].fecha, filas[filas.length - 1].fecha] : [];
    return {
      id: 'servicebydate',
      titulo: ['Service By date', desde ? `${dia(desde)} ${ddmm(desde)}-${ddmm(hasta)}` : ''],
      orientacion: 'vertical', flecha: true,
      columnas: [col('fecha', 'Fecha', 157), col('huesped', 'Huesped', 273), col('pension', 'Pension', 130), ...PERSONAS],
      filas, totales: totales(filas, SUMAS), avisos: [],
    };
  }

  function salidas(lote) {
    const filas = lote.filas.map((r) => ({
      loc: r.loc, llegada: f.fechaCorta(r.llegada), salida: f.fechaCorta(r.salida), noches: r.nochesInforme || r.noches || 0,
      huesped: r.huespedOriginal, habitacion: r.habitacion, cantidad: r.cantidad, producto: r.producto,
      adultos: r.sinPersonas ? DESCONOCIDO : r.adultos, booker: r.booker,
    })).sort(porHabitacion);
    return {
      id: 'salidas', titulo: [`Salidas ${diaYFecha(lote.fecha)}`], orientacion: 'vertical',
      columnas: [col('loc', 'Localizador Rsva', 157), col('llegada', 'Llegada', 94, true), col('salida', 'Salida', 93, true),
        col('noches', 'Hab.Noches', 96, true), col('huesped', 'Huesped', 272), col('habitacion', 'Habi', 42), col('cantidad', 'Cant', 33, true),
        col('producto', 'Produ', 52), col('adultos', 'Adu', 30, true), col('booker', 'Reservador', 206)],
      filas, totales: totales(filas, ['noches', 'cantidad', 'adultos']), avisos: [],
    };
  }

  function arrivals(lote) {
    const avisos = [];
    const filas = lote.filas.map((r) => {
      // Un grupo (GWIL/…) son varias habitaciones: si el CSV no trae la cantidad, no se pone 1.
      const sinCantidad = r.corto && !r.linea && /^G/.test(r.loc);
      const deTarifa = r.tarifa && r.tarifa.desayuno ? 'DES' : r.tarifa && r.tarifa.soloAlojamiento ? 'SA' : '';
      return {
        loc: r.loc, llegada: f.fechaCorta(r.llegada), salida: f.fechaCorta(r.salida), noches: r.noches || 0,
        huesped: r.huespedOriginal, habitacion: r.habitacion, cantidad: sinCantidad ? DESCONOCIDO : r.cantidad,
        producto: r.producto, pension: r.pension || deTarifa,
      };
    }).sort(porHuesped);
    if (filas.some((r) => r.cantidad === DESCONOCIDO)) avisos.push('Hay un grupo y el Listado de Llegadas no dice cuántas habitaciones son: sale «?» en C.');
    if (filas.some((r) => !r.producto)) avisos.push('Falta el tipo de habitación en alguna llegada: sube también el summary o añade la columna en Ulysses.');
    if (filas.some((r) => !r.pension)) avisos.push('Falta la pensión en alguna llegada.');
    return {
      id: 'arrivals', titulo: [`Arrivals ${diaYFecha(lote.fecha)}`], orientacion: 'horizontal',
      columnas: [col('loc', 'Localizador Rsva', 159), col('llegada', 'Llegada', 116, true), col('salida', 'Salida', 113, true),
        col('noches', 'Hab.Noches', 98, true), Object.assign(col('huesped', 'Huesped', 200), { orden: true }), col('habitacion', 'Habita', 46), col('cantidad', 'C.', 38, true),
        col('producto', 'Produ', 46), col('pension', 'Pensio', 48)],
      filas, totales: totales(filas, ['noches', 'cantidad']), avisos,
    };
  }

  return { service, serviceByDate, salidas, arrivals, diaYFecha };
});
