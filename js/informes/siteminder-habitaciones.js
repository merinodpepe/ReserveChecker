/*
 * Turno de noche · reservations_room_stays_report de SiteMinder (CSV con cabecera, UNA FILA POR HABITACIÓN).
 * "Booking Reference","Channel Name","Affiliated Channel","Booked At","Modified At","Cancelled At","Room",
 * "Check - In","Check - Out","Guests","Adults","Children","Infants"
 * Complementa al reservations_summary_report: trae tipo de habitación/tarifa, personas por habitación y cuándo se reservó.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { comun: require('./comun.js'), format: require('../format.js'), config: require('../config.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).informes = root.RC.informes || {}).smrooms = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const c = deps.comun;
  const f = deps.format;
  const config = deps.config;

  const ID = 'smrooms';
  const NOMBRE = 'SiteMinder (habitaciones)';
  const COLUMNAS = {
    ref: 'Booking Reference', canal: 'Channel Name', afiliado: 'Affiliated Channel', reservada: 'Booked At',
    modificada: 'Modified At', cancelada: 'Cancelled At', habitacion: 'Room', llegada: 'Check - In', salida: 'Check - Out',
    huespedes: 'Guests', adultos: 'Adults', ninos: 'Children', bebes: 'Infants',
  };
  const OBLIGATORIAS = ['ref', 'habitacion', 'llegada', 'salida'];
  /** «Check - In», «Check-In» y «checkin» son la misma columna. */
  const norm = (v) => f.clave(v).replace(/[\s-]+/g, '');

  function indiceCabecera(matriz) {
    return (matriz || []).slice(0, 5).findIndex((r) => r && r.some((v) => norm(v) === norm(COLUMNAS.ref)));
  }
  function detectar(matriz) {
    const i = indiceCabecera(matriz);
    if (i === -1) return false;
    const claves = matriz[i].map(norm);
    return claves.includes(norm(COLUMNAS.habitacion)) && claves.includes(norm(COLUMNAS.llegada));
  }

  /** 'Xinglong  MAI, , ' → ['Xinglong MAI'] (sin vacíos ni duplicados). */
  function nombres(v) {
    const vistos = new Set();
    const out = [];
    for (const n of String(v || '').split(',').map((s) => s.replace(/\s+/g, ' ').trim())) {
      const k = c.claveNombre(n);
      if (n && k && !vistos.has(k)) { vistos.add(k); out.push(n); }
    }
    return out;
  }

  /** '2026-12-15 08:20:00' → '2026-12-15 08:20' (comparable como texto) o ''. */
  function momento(v) {
    const p = f.parseFecha(v);
    return p ? `${p.iso} ${p.hora || '00:00'}` : '';
  }

  function leer(matriz, archivo) {
    const iCab = indiceCabecera(matriz);
    const cab = matriz[iCab].map(norm);
    const idx = {};
    const faltan = [];
    for (const [campo, nombre] of Object.entries(COLUMNAS)) {
      const i = cab.indexOf(norm(nombre));
      if (i === -1) { if (OBLIGATORIAS.includes(campo)) faltan.push(nombre); } else idx[campo] = i;
    }
    if (faltan.length) throw new Error(`Al informe de SiteMinder (habitaciones) le faltan columnas: ${faltan.join(', ')}.`);
    const filas = [];
    const avisos = [];
    for (let i = iCab + 1; i < matriz.length; i++) {
      const v = matriz[i];
      if (!v || !v.some((x) => String(x).trim() !== '')) continue;
      const g = (k) => (idx[k] === undefined ? '' : v[idx[k]]);
      const llegada = c.iso(g('llegada'));
      if (!llegada) { avisos.push(`Fila ${i + 1}: fecha de llegada no válida, se ignora.`); continue; }
      const canceladaEn = momento(g('cancelada'));
      const modificadaEn = momento(g('modificada'));
      filas.push({
        informe: ID,
        ref: c.linea(g('ref')),
        canalSM: c.linea(g('canal')),
        canalId: config.SITEMINDER_CANALES[f.clave(g('canal'))] || 'otro',
        afiliado: c.linea(g('afiliado')),
        reservadaEn: momento(g('reservada')),
        modificadaEn,
        canceladaEn,
        estado: canceladaEn ? 'cancelled' : modificadaEn ? 'modified' : 'booked',
        habitacion: c.linea(g('habitacion')),
        llegada,
        salida: c.iso(g('salida')),
        huespedes: nombres(g('huespedes')),
        adultos: c.entero(g('adultos')),
        ninos: c.entero(g('ninos')) + c.entero(g('bebes')),
        archivo,
        fila: i + 1,
      });
    }
    const fechas = Array.from(new Set(filas.map((r) => r.llegada))).sort();
    return { filas, avisos, fecha: fechas[0] || null, fechas };
  }

  return { ID, NOMBRE, detectar, leer, nombres };
});
