/*
 * Turno de noche · Listado de Servicios y Listado de Servicios por Fecha de Ulysses (CSV sin cabecera, 19 columnas).
 * 1 habitación · 2 fecha (aaaa-mm-dd) · 3 huésped · 4 pensión · 5 cantidad · 6 pax · 7 adultos · 8 juniors
 * 9 niños · 10 infantes · 11 producto · 12 importe · 13 reservador · 14 grupo · 15 llegada · 16 salida
 * 17 localizador · 18 localizador OTA · 19 (vacío)
 * Los dos traen lo mismo: una fila por habitación y día. «Por Fecha» lleva varios días.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { comun: require('./comun.js'), format: require('../format.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else {
    const informes = ((root.RC = root.RC || {}).informes = root.RC.informes || {});
    informes.servicios = api.servicios;
    informes.serviciosfecha = api.serviciosfecha;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const c = deps.comun;
  const f = deps.format;

  const conDatos = (matriz) => (matriz || []).filter((r) => r && r.some((v) => String(v).trim() !== ''));
  const esNum = (v) => /^\d+$/.test(String(v).trim());
  const cuadra = (v) => c.entero(v[5]) === c.entero(v[6]) + c.entero(v[7]) + c.entero(v[8]) + c.entero(v[9]);

  /** ¿La fila tiene la forma de siempre? */
  const esFila = (v) => v.length >= 17 && /^\d{4}-\d{2}-\d{2}$/.test(String(v[1]).trim()) && c.esFecha(v[1])
    && v.slice(4, 10).every(esNum) && c.esLoc(v[16]);

  function esServicios(matriz) {
    const filas = conDatos(matriz);
    return filas.length > 0 && filas.filter(esFila).length >= filas.length * 0.8;
  }

  /** Por el nombre del archivo; si no lo dice, por los días que trae. */
  function esPorFecha(matriz, nombre) {
    const k = f.clave(nombre).replace(/_/g, ' ');
    if (/servicios? por fecha|service by date/.test(k)) return true;
    return new Set(conDatos(matriz).filter(esFila).map((v) => c.iso(v[1]))).size > 1;
  }

  function leerComo(id) {
    return function leer(matriz, archivo) {
      const filas = [];
      const avisos = [];
      let descuadradas = 0;
      (matriz || []).forEach((v, i) => {
        if (!v || !v.some((x) => String(x).trim() !== '')) return;
        if (!esFila(v)) { avisos.push(`Fila ${i + 1}: no es un servicio, se ignora.`); return; }
        if (!cuadra(v)) descuadradas++;
        const hab = c.linea(v[0]);
        filas.push({
          informe: id,
          habitacion: /^no roomcode$/i.test(hab) ? '' : hab,
          fecha: c.iso(v[1]), huespedOriginal: c.linea(v[2]), pension: c.linea(v[3]).toUpperCase(),
          cantidad: c.entero(v[4]), pax: c.entero(v[5]), adultos: c.entero(v[6]), juniors: c.entero(v[7]),
          ninos: c.entero(v[8]), infantes: c.entero(v[9]), producto: c.linea(v[10]), importe: c.num(v[11]),
          booker: c.linea(v[12]), loc: c.linea(v[16]), archivo, fila: i + 1,
        });
      });
      if (descuadradas) avisos.push(`en ${descuadradas} fila(s) el Pax no es la suma de adultos, juniors, niños e infantes: revisa si han cambiado las columnas en Ulysses.`);
      const fecha = filas.map((r) => r.fecha).sort()[0] || c.fechaDeNombre(archivo);
      return { filas, avisos, fecha };
    };
  }

  return {
    servicios: {
      ID: 'servicios', NOMBRE: 'Listado de Servicios',
      detectar: (matriz, nombre) => esServicios(matriz) && !esPorFecha(matriz, nombre),
      leer: leerComo('servicios'),
    },
    serviciosfecha: {
      ID: 'serviciosfecha', NOMBRE: 'Listado de Servicios por Fecha',
      detectar: (matriz, nombre) => esServicios(matriz) && esPorFecha(matriz, nombre),
      leer: leerComo('serviciosfecha'),
    },
  };
});
