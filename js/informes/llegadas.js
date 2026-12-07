/*
 * Turno de noche · Listado de Llegadas de Ulysses (CSV sin cabecera, 17 columnas).
 * 1 loc/línea · 2 huésped · 3 llegada · 4 salida · 5 hora llegada · 6 habitación · 7 cantidad · 8 producto
 * 9 adultos · 10 juniors · 11 niños · 12 reservador · 13 grupo · 14 precio total · 15 tarifa · 16 oferta · 17 promo
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { comun: require('./comun.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).informes = root.RC.informes || {}).llegadas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const c = deps.comun;

  const ID = 'llegadas';
  const NOMBRE = 'Listado de Llegadas';

  /** ¿La matriz es un Listado de Llegadas? (forma de la primera fila con datos) */
  function detectar(matriz) {
    const fila = (matriz || []).find((r) => r && r.some((v) => String(v).trim() !== ''));
    return !!fila && fila.length >= 14 && fila.length <= 20 && c.esLoc(fila[0]) && c.esFecha(fila[2]) && c.esFecha(fila[3]);
  }

  function leer(matriz, archivo) {
    const filas = [];
    const avisos = [];
    (matriz || []).forEach((v, i) => {
      if (!v || !v.some((x) => String(x).trim() !== '')) return;
      if (!c.esLoc(v[0])) { avisos.push(`Fila ${i + 1}: sin localizador, se ignora.`); return; }
      const r = c.baseFila({
        loc: v[0], huesped: v[1], llegada: v[2], salida: v[3], habitacion: v[5], cantidad: v[6], producto: v[7],
        adultos: v[8], juniors: v[9], ninos: v[10], infantes: 0, booker: v[11], total: v[13],
      });
      r.informe = ID;
      r.horaLlegada = c.linea(v[4]);
      r.grupo = c.linea(v[12]);
      r.tarifa = c.tarifa(v[14]);
      r.oferta = c.linea(v[15]);
      r.promo = c.linea(v[16]);
      r.archivo = archivo;
      r.fila = i + 1;
      filas.push(r);
    });
    const fecha = c.moda(filas.map((r) => r.llegada)) || c.fechaDeNombre(archivo);
    return { filas, avisos, fecha };
  }

  return { ID, NOMBRE, detectar, leer };
});
