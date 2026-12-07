/*
 * Turno de noche · Listado de Huéspedes Alojados / In House de Ulysses (CSV sin cabecera, 28 columnas).
 * 1 huésped · 2 loc · 3 llegada · 4 día · 5 salida · 6 día · 7 país · 8 habitación · 9 cantidad · 10 producto
 * 11 adultos · 12 juniors · 13 niños · 14 infantes · 15 pensión · 16 reservador · 17-18 (vacíos)
 * 19 total reserva · 20 tipo pago · 21 (vacío) · 22 nota canal · 23 nota reserva · 24 observaciones internas
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { comun: require('./comun.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).informes = root.RC.informes || {}).inhouse = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const c = deps.comun;

  const ID = 'inhouse';
  const NOMBRE = 'Huéspedes Alojados (In House)';

  function detectar(matriz) {
    const fila = (matriz || []).find((r) => r && r.some((v) => String(v).trim() !== ''));
    return !!fila && fila.length >= 22 && c.esLoc(fila[1]) && c.esFecha(fila[2]) && c.esFecha(fila[4]);
  }

  function leer(matriz, archivo) {
    const filas = [];
    const avisos = [];
    (matriz || []).forEach((v, i) => {
      if (!v || !v.some((x) => String(x).trim() !== '')) return;
      if (!c.esLoc(v[1])) { avisos.push(`Fila ${i + 1}: sin localizador, se ignora.`); return; }
      const r = c.baseFila({
        loc: v[1], huesped: v[0], llegada: v[2], salida: v[4], habitacion: v[7], cantidad: v[8], producto: v[9],
        adultos: v[10], juniors: v[11], ninos: v[12], infantes: v[13], booker: v[15], total: v[18],
      });
      r.informe = ID;
      r.pais = c.linea(v[6]);
      r.pension = c.linea(v[14]).toUpperCase();
      r.tipoPago = c.linea(v[19]).toUpperCase();
      r.nota1 = c.txt(v[21]);
      r.nota2 = c.txt(v[22]);
      r.obs = c.txt(v[23]);
      r.pendiente = null; // el In House no trae saldo: se cruza con Salidas o el summary
      r.archivo = archivo;
      r.fila = i + 1;
      filas.push(r);
    });
    return { filas, avisos, fecha: c.fechaDeNombre(archivo) };
  }

  return { ID, NOMBRE, detectar, leer };
});
