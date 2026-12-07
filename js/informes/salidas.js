/*
 * Turno de noche · Listado de Salidas de Ulysses (CSV sin cabecera, 27 columnas).
 * 1 loc · 2 llegada · 3 salida · 4 noches · 5 hora salida · 6 huésped · 7 país · 8 habitación · 9 cantidad
 * 10 producto · 11 (vacío) · 12 adultos · 13 juniors · 14 niños · 15 infantes · 16 pensión · 17 reservador
 * 18 localizador OTA · 19 grupo · 20 total reserva · 21 email · 22 total folio · 23 pagado · 24 pendiente
 * 25 tipo pago (G/AG) · 26 nota 1 (canal) · 27 nota 2 (reserva)
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { comun: require('./comun.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).informes = root.RC.informes || {}).salidas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const c = deps.comun;

  const ID = 'salidas';
  const NOMBRE = 'Listado de Salidas';

  function detectar(matriz) {
    const fila = (matriz || []).find((r) => r && r.some((v) => String(v).trim() !== ''));
    return !!fila && fila.length >= 24 && c.esLoc(fila[0]) && c.esFecha(fila[1]) && c.esFecha(fila[2]);
  }

  function leer(matriz, archivo) {
    const filas = [];
    const avisos = [];
    (matriz || []).forEach((v, i) => {
      if (!v || !v.some((x) => String(x).trim() !== '')) return;
      if (!c.esLoc(v[0])) { avisos.push(`Fila ${i + 1}: sin localizador, se ignora.`); return; }
      const r = c.baseFila({
        loc: v[0], huesped: v[5], llegada: v[1], salida: v[2], habitacion: v[7], cantidad: v[8], producto: v[9],
        adultos: v[11], juniors: v[12], ninos: v[13], infantes: v[14], booker: v[16], total: v[19],
      });
      r.informe = ID;
      r.nochesInforme = c.entero(v[3]);
      if (!r.noches && r.nochesInforme) r.noches = r.nochesInforme;
      r.horaSalida = c.linea(v[4]);
      r.pais = c.linea(v[6]);
      r.pension = c.linea(v[15]).toUpperCase();
      r.otaRef = c.linea(v[17]);
      r.grupo = c.linea(v[18]);
      r.email = c.linea(v[20]);
      r.folio = c.num(v[21]);
      r.pagado = c.num(v[22]);
      r.pendiente = c.num(v[23]);
      r.tipoPago = c.linea(v[24]).toUpperCase();
      r.nota1 = c.txt(v[25]);
      r.nota2 = c.txt(v[26]);
      r.obs = '';
      r.archivo = archivo;
      r.fila = i + 1;
      filas.push(r);
    });
    const fecha = c.moda(filas.map((r) => r.salida)) || c.fechaDeNombre(archivo);
    return { filas, avisos, fecha };
  }

  return { ID, NOMBRE, detectar, leer };
});
