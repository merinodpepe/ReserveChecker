/*
 * Turno de noche · Listado de Llegadas de Ulysses (CSV sin cabecera, 17 columnas).
 * 1 loc/línea · 2 huésped · 3 llegada · 4 salida · 5 hora llegada · 6 habitación · 7 cantidad · 8 producto
 * 9 adultos · 10 juniors · 11 niños · 12 reservador · 13 grupo · 14 precio total · 15 tarifa · 16 oferta · 17 promo
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { comun: require('./comun.js'), format: require('../format.js'), config: require('../config.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).informes = root.RC.informes || {}).llegadas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const c = deps.comun;
  const f = deps.format;
  const config = deps.config;

  const ID = 'llegadas';
  const NOMBRE = 'Listado de Llegadas';

  /** ¿La matriz es un Listado de Llegadas? (forma de la primera fila con datos) */
  function detectar(matriz) {
    const fila = (matriz || []).find((r) => r && r.some((v) => String(v).trim() !== ''));
    if (!fila || !c.esLoc(fila[0])) return false;
    return (fila.length >= 14 && fila.length <= 20 && c.esFecha(fila[2]) && c.esFecha(fila[3])) || esNuevo(fila) || esCorto(fila) || esConfigurado(fila);
  }

  /** Formato ancho de Ulysses: loc, llegada, hora (vacía), salida, noches, huésped… (≈ 40 columnas). */
  function esNuevo(fila) {
    return !!fila && fila.length >= 25 && c.esLoc(fila[0]) && c.esFecha(fila[1]) && c.esFecha(fila[3]);
  }

  /**
   * Formato corto (12 columnas): loc, llegada, salida, huésped, adultos, niños (vacío), habitación,
   * precio/noche, total, tarifa. No trae tipo de habitación ni canal (ver completar).
   */
  function esCorto(fila) {
    return !!fila && fila.length >= 10 && fila.length <= 13 && c.esLoc(fila[0]) && c.esFecha(fila[1]) && c.esFecha(fila[2]);
  }

  /**
   * Formato recomendado (21 columnas): las 10 del corto (con «Niño» en la 6ª) y después
   * ProductAccommodationCode, ProfileBookerName, Juniors, Infantes, Hora de llegada, BoardCode,
   * PaymentTypeCode, ReservationRemark, OTALocator, RoomStayRemark, RoomStayPrivateRemark.
   */
  function esConfigurado(fila) {
    return !!fila && fila.length === 21 && c.esLoc(fila[0]) && c.esFecha(fila[1]) && c.esFecha(fila[2]);
  }

  function filaConfigurada(v, i, archivo) {
    const r = c.baseFila({
      loc: v[0], huesped: v[3], llegada: v[1], salida: v[2], habitacion: v[6], total: v[8],
      adultos: v[4], ninos: v[5], producto: v[10], booker: v[11], juniors: v[12], infantes: v[13],
    });
    r.informe = ID;
    r.corto = true; // lo que venga vacío se completa con el summary
    r.horaLlegada = c.linea(v[14]);
    r.pension = c.linea(v[15]).toUpperCase();
    r.tipoPago = c.linea(v[16]).toUpperCase();
    r.nota1 = c.txt(v[17]);
    r.otaRef = c.linea(v[18]);
    r.nota2 = c.txt(v[19]);
    r.obs = c.txt(v[20]);
    r.tarifa = c.tarifa(v[9]);
    r.grupo = '';
    r.oferta = '';
    r.promo = '';
    r.archivo = archivo;
    r.fila = i + 1;
    return r;
  }

  function filaCorta(v, i, archivo) {
    const r = c.baseFila({ loc: v[0], huesped: v[3], llegada: v[1], salida: v[2], habitacion: v[6], adultos: v[4], ninos: v[5], total: v[8] });
    r.informe = ID;
    r.corto = true;
    r.horaLlegada = '';
    r.grupo = '';
    r.tarifa = c.tarifa(v[9]);
    r.oferta = '';
    r.promo = '';
    r.archivo = archivo;
    r.fila = i + 1;
    return r;
  }

  /** Rellena tipo de habitación y canal del formato corto con el summary de reservas (devuelve copias). */
  function completar(filas, summary) {
    const porLoc = new Map();
    const porBase = new Map();
    for (const s of summary || []) {
      porLoc.set(s.loc, s);
      porBase.set(c.partirLoc(s.loc).locBase, s);
    }
    const codigo = (nombre) => Object.keys(config.PRODUCTOS).find((k) => f.clave(config.PRODUCTOS[k]) === f.clave(nombre)) || nombre;
    return (filas || []).map((r) => {
      if (!r.corto) return r;
      const linea = porLoc.get(r.loc);
      const reserva = linea || porBase.get(r.locBase);
      if (!reserva) return r;
      const extra = r.booker ? {} : { booker: reserva.booker, canal: reserva.canal };
      if (!r.producto && linea && linea.tipoHab) Object.assign(extra, { producto: codigo(linea.tipoHab), productoNombre: linea.tipoHab });
      return Object.assign({}, r, extra);
    });
  }

  function filaNueva(v, i, archivo) {
    const r = c.baseFila({
      loc: v[0], huesped: v[5], llegada: v[1], salida: v[3], habitacion: v[7], cantidad: v[8], producto: v[9],
      adultos: v[11], juniors: v[12], ninos: v[13], infantes: v[14], booker: v[16], total: v[19],
    });
    r.informe = ID;
    r.horaLlegada = c.linea(v[2]);
    r.pais = c.linea(v[6]);
    r.pension = c.linea(v[15]).toUpperCase();
    r.otaRef = c.linea(v[17]);
    r.tipoPago = c.linea(v[20]).toUpperCase();
    r.nota1 = c.txt(v[21]);
    r.obs = c.txt(v[22]);
    r.nota2 = c.txt(v[23]);
    r.tarifa = c.tarifa(v[27]);
    r.grupo = '';
    r.oferta = '';
    r.promo = '';
    r.archivo = archivo;
    r.fila = i + 1;
    return r;
  }

  function leer(matriz, archivo) {
    const filas = [];
    const avisos = [];
    (matriz || []).forEach((v, i) => {
      if (!v || !v.some((x) => String(x).trim() !== '')) return;
      if (!c.esLoc(v[0])) { avisos.push(`Fila ${i + 1}: sin localizador, se ignora.`); return; }
      if (esNuevo(v)) { filas.push(filaNueva(v, i, archivo)); return; }
      if (esConfigurado(v)) { filas.push(filaConfigurada(v, i, archivo)); return; }
      if (esCorto(v)) { filas.push(filaCorta(v, i, archivo)); return; }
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

  return { ID, NOMBRE, detectar, leer, completar };
});
