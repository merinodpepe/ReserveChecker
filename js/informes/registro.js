/*
 * Turno de noche · Registro de informes: detecta qué informe es cada archivo y lo lee.
 *
 * Para añadir un informe nuevo: crea js/informes/<id>.js con { ID, NOMBRE, detectar(matriz, nombre), leer(matriz, nombre) }
 * (leer devuelve { filas, avisos, fecha }), añádelo a INFORMES y su fixture en tests/fixtures/.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode
    ? {
      parser: require('../parser.js'), format: require('../format.js'),
      informes: {
        llegadas: require('./llegadas.js'), salidas: require('./salidas.js'),
        inhouse: require('./inhouse.js'), columnas: require('./columnas.js'), siteminder: require('./siteminder.js'), servicios: require('./servicios.js').servicios, serviciosfecha: require('./servicios.js').serviciosfecha, smrooms: require('./siteminder-habitaciones.js'),
      },
    }
    : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else (root.RC = root.RC || {}).registro = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const parser = deps.parser;
  const f = deps.format;
  const I = deps.informes;

  /**
   * Summary de reservas (ReserveChecker): cabecera con «Localizador PMS» + «Llegada» + «Salida» y,
   * como mínimo, «Titular» o «Cliente» (el nombre cambia según la versión del PMS).
   * Se buscan en las primeras filas por si el export lleva un título encima de la cabecera.
   */
  const summary = {
    ID: 'summary',
    NOMBRE: 'Summary de reservas',
    detectar(matriz) {
      const filas = (matriz || []).filter((r) => r && r.some((v) => String(v).trim() !== '')).slice(0, 5);
      return filas.some((fila) => {
        const claves = fila.map((v) => f.clave(v));
        return claves.includes(f.clave('Localizador PMS')) && claves.includes('llegada') && claves.includes('salida')
          && (claves.includes('titular') || claves.includes('cliente') || claves.includes('booker'));
      });
    },
    leer(matriz, archivo) {
      const lote = parser.parseMatriz(matriz, archivo);
      return { filas: lote.reservas, avisos: lote.avisos, fecha: null, porEstancia: lote.porEstancia };
    },
  };

  /** Orden de detección: primero los que tienen cabecera, luego por forma de columnas. */
  const INFORMES = [summary, I.siteminder, I.smrooms, I.servicios, I.serviciosfecha, I.salidas, I.inhouse, I.llegadas];
  const POR_ID = Object.fromEntries(INFORMES.map((x) => [x.ID, x]));

  /** Pestaña que usa cada informe. */
  const PESTANA = { summary: 'reservas', salidas: 'salidas', inhouse: 'roomrack', llegadas: 'llegadas', siteminder: 'llegadas', smrooms: 'reservas', servicios: 'imprimir', serviciosfecha: 'imprimir' };

  class InformeNoReconocido extends Error {}

  /** Texto → matriz de celdas (separador detectado; respeta comillas y saltos de línea dentro). */
  function matrizDeTexto(texto) {
    const limpio = String(texto || '').replace(/^﻿/, '');
    return parser.parseDelimitado(limpio, parser.detectarSeparador(limpio));
  }

  function detectar(matriz, nombre) {
    for (const inf of INFORMES) {
      try { if (inf.detectar(matriz, nombre)) return inf.ID; } catch (e) { /* sigue probando */ }
    }
    return null;
  }

  /**
   * Lee una matriz: { id, nombre, pestana, filas, avisos, fecha, archivo }.
   * Lanza InformeNoReconocido si no se sabe qué informe es.
   */
  function leerMatriz(matriz, archivo) {
    const filasConDatos = (matriz || []).filter((r) => r && r.some((v) => String(v).trim() !== ''));
    if (!filasConDatos.length) throw new InformeNoReconocido(`"${archivo}" está vacío.`);
    let id = detectar(matriz, archivo);
    let ajuste = null;
    // Listados de Ulysses sin cabecera: si las columnas están cambiadas, se reconocen por su contenido.
    const C = I.columnas;
    const sinCabecera = ['salidas', 'inhouse', 'llegadas'];
    const porNombre = C.tipoPorNombre(archivo);
    const bien = sinCabecera.includes(id) && (!porNombre || porNombre === id) && C.enOrden(id, matriz);
    if ((!id || sinCabecera.includes(id)) && !bien && C.tieneLocalizador(matriz)) {
      const tipo = porNombre || id;
      if (!tipo) throw new InformeNoReconocido(`"${archivo}": las columnas están cambiadas y no sé qué listado es. Súbelo con su nombre original (Llegadas, Salidas o Huéspedes Alojados).`);
      id = tipo;
      if (!C.enOrden(tipo, matriz)) {
        ajuste = C.ajustar(tipo, matriz);
        if (!ajuste) throw new InformeNoReconocido(`"${archivo}": las columnas están cambiadas y no encuentro con seguridad el localizador, el nombre o las fechas. Vuelve a ponerlas como antes y expórtalo otra vez.`);
      }
    }
    if (!id) {
      const cab = filasConDatos[0].map((v) => String(v).trim()).filter(Boolean).slice(0, 8).join(' | ');
      throw new InformeNoReconocido(`"${archivo}": informe no reconocido (primera fila: ${cab || 'vacía'}). Pásale un ejemplo a la sesión de desarrollo para que lo añada.`);
    }
    const inf = POR_ID[id];
    const r = inf.leer(ajuste ? ajuste.matriz : matriz, archivo);
    if (ajuste) {
      C.vaciar(r.filas, ajuste.vacios);
      r.avisos = ajuste.avisos.concat(r.avisos);
    }
    return Object.assign({ id, nombre: inf.NOMBRE, pestana: PESTANA[id], archivo, diagnostico: { columnas: filasConDatos.reduce((n, fila) => Math.max(n, fila.length), 0), columnasAjustadas: !!ajuste } }, r);
  }

  const leerTexto = (texto, archivo) => leerMatriz(matrizDeTexto(texto), archivo);

  function leerXlsx(buffer, archivo, XLSX) {
    if (!XLSX) throw new InformeNoReconocido('No se ha podido cargar el lector de Excel (vendor/xlsx.full.min.js).');
    let libro;
    try {
      libro = XLSX.read(buffer, { type: 'array', cellDates: false, cellNF: false, cellHTML: false, dense: true });
    } catch (e) {
      throw new InformeNoReconocido(`"${archivo}" no parece un Excel válido.`);
    }
    const hoja = libro.Sheets[libro.SheetNames[0]];
    const matriz = hoja ? XLSX.utils.sheet_to_json(hoja, { header: 1, raw: true, defval: '', blankrows: false }) : [];
    return leerMatriz(matriz, archivo);
  }

  return { INFORMES, POR_ID, PESTANA, InformeNoReconocido, matrizDeTexto, detectar, leerMatriz, leerTexto, leerXlsx };
});
