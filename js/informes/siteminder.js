/*
 * Turno de noche · reservations_summary_report de SiteMinder (CSV con cabecera).
 * "Channel reference","Guest names","Check-in","Check-out","Channel","Affiliated Channel","Referral","Booking status","Total price"
 * Columnas localizadas por cabecera. Puede cubrir varios días de llegada.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { comun: require('./comun.js'), format: require('../format.js'), config: require('../config.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).informes = root.RC.informes || {}).siteminder = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const c = deps.comun;
  const f = deps.format;
  const config = deps.config;

  const ID = 'siteminder';
  const NOMBRE = 'SiteMinder (reservas)';
  const COLUMNAS = {
    ref: 'Channel reference', nombres: 'Guest names', llegada: 'Check-in', salida: 'Check-out', canal: 'Channel',
    afiliado: 'Affiliated Channel', referral: 'Referral', estado: 'Booking status', total: 'Total price',
  };
  const OBLIGATORIAS = ['ref', 'nombres', 'llegada', 'salida', 'canal', 'estado', 'total'];

  function indiceCabecera(matriz) {
    return (matriz || []).findIndex((r) => r && r.some((v) => f.clave(v) === f.clave(COLUMNAS.ref)));
  }
  function detectar(matriz) {
    const i = indiceCabecera(matriz);
    return i !== -1 && i < 5 && matriz[i].some((v) => f.clave(v) === f.clave(COLUMNAS.nombres));
  }

  /** Estado de SiteMinder → 'booked' | 'modified' | 'cancelled' | texto. */
  function estado(v) {
    const k = f.clave(v);
    if (k.startsWith('cancel')) return 'cancelled';
    if (k.startsWith('modif')) return 'modified';
    if (k.startsWith('book') || k.startsWith('new') || k.startsWith('confirm')) return 'booked';
    return k || 'booked';
  }

  /** 'Ana Pérez, ANA PEREZ, TBAAB TBAAB, ' → ['Ana Pérez', 'ANA PEREZ'] (sin relleno ni vacíos). */
  function nombres(v) {
    return String(v || '').split(',').map((s) => s.replace(/\s+/g, ' ').trim())
      .filter((s) => s && c.tokensNombre(s).length);
  }

  function canal(v) {
    const id = config.SITEMINDER_CANALES[f.clave(v)];
    return id || 'otro';
  }

  function leer(matriz, archivo) {
    const iCab = indiceCabecera(matriz);
    const cab = matriz[iCab].map((v) => f.clave(v));
    const idx = {};
    const faltan = [];
    for (const [campo, nombre] of Object.entries(COLUMNAS)) {
      const i = cab.indexOf(f.clave(nombre));
      if (i === -1) { if (OBLIGATORIAS.includes(campo)) faltan.push(nombre); } else idx[campo] = i;
    }
    if (faltan.length) throw new Error(`Al informe de SiteMinder le faltan columnas: ${faltan.join(', ')}.`);
    const filas = [];
    const avisos = [];
    for (let i = iCab + 1; i < matriz.length; i++) {
      const v = matriz[i];
      if (!v || !v.some((x) => String(x).trim() !== '')) continue;
      const g = (k) => (idx[k] === undefined ? '' : v[idx[k]]);
      const llegada = c.iso(g('llegada'));
      if (!llegada) { avisos.push(`Fila ${i + 1}: fecha de llegada no válida, se ignora.`); continue; }
      const lista = nombres(g('nombres'));
      const salida = c.iso(g('salida'));
      filas.push({
        informe: ID,
        ref: c.linea(g('ref')),
        nombresOriginal: c.linea(g('nombres')),
        nombres: lista,
        titular: lista[0] || c.linea(g('nombres')),
        tokens: c.tokensNombre(lista[0] || ''),
        llegada, salida,
        noches: llegada && salida ? f.diasEntre(llegada, salida) : null,
        canalSM: c.linea(g('canal')),
        canalId: canal(g('canal')),
        afiliado: c.linea(g('afiliado')),
        estadoOriginal: c.linea(g('estado')),
        estado: estado(g('estado')),
        total: c.num(String(g('total')).replace(/[A-Za-z]{3}/, '')),
        archivo,
        fila: i + 1,
      });
    }
    const fechas = Array.from(new Set(filas.map((r) => r.llegada))).sort();
    return { filas, avisos, fecha: fechas[0] || null, fechas };
  }

  return { ID, NOMBRE, detectar, leer, estado, nombres, canal };
});
