/*
 * Configuración de columnas de Ulysses: lectura local de capturas.
 * Las funciones de geometría y de comparación son independientes del DOM.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).columnasCaptura = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const IDS = ['summary', 'summary-estancia', 'llegadas', 'salidas', 'alojados', 'servicios', 'serviciosfecha', 'sm-reservas', 'sm-habitaciones'];
  const normal = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const lineas = (data) => (data.blocks || []).flatMap(b => (b.paragraphs || []).flatMap(p => p.lines || []));
  const palabras = (data) => lineas(data).flatMap(l => l.words || []);
  const centroY = (w) => (w.bbox.y0 + w.bbox.y1) / 2;

  // Busca la pareja Visible/Oculto y el pie de la ventana, no las columnas del PMS que hay detrás.
  function localizar(data, ancho, alto) {
    const ws = palabras(data);
    const candidatos = [];
    for (const v of ws.filter(w => normal(w.text) === 'visible')) {
      for (const o of ws.filter(w => normal(w.text) === 'oculto')) {
        const d = o.bbox.x0 - v.bbox.x0;
        if (d < 80 || Math.abs(centroY(v) - centroY(o)) > d * .08) continue;
        const buscar = ws.filter(w => normal(w.text) === 'buscar' && Math.abs(centroY(w) - centroY(v)) < d * .09);
        const titulo = lineas(data).some(l => normal(l.text).includes('configuraciondecolumna') &&
          l.bbox.y1 < v.bbox.y0 && v.bbox.y0 - l.bbox.y1 < d * .5);
        // Una pareja de cabeceras sin el título ni los campos de búsqueda no basta.
        if (!titulo && !buscar.length) continue;
        const pie = ws.filter(w => ['restablecer', 'cancelar', 'guardar'].includes(normal(w.text)) &&
          w.bbox.y0 > v.bbox.y1 + d * .25 && w.bbox.x0 >= v.bbox.x0 - d * .15 && w.bbox.x0 < o.bbox.x0 + d);
        const pares = pie.filter(w => pie.some(q => q !== w && Math.abs(centroY(q) - centroY(w)) < d * .07));
        // Con título confirmado, basta un botón del pie en su posición esperada.
        const botones = pares.length ? pares : titulo ? pie.filter(w =>
          (['cancelar', 'guardar'].includes(normal(w.text)) && w.bbox.x0 > o.bbox.x0 + d * .25) ||
          (normal(w.text) === 'restablecer' && w.bbox.x0 < v.bbox.x0 + d * .25)) : [];
        if (!botones.length) continue; // Sin límite inferior fiable, no leer texto del PMS de detrás.
        const pieY = Math.min(...botones.map(w => w.bbox.y0));
        const x = Math.max(0, Math.round(v.bbox.x0 + d * .035));
        const y = Math.max(0, Math.round(Math.max(v.bbox.y1, o.bbox.y1) + d * .035));
        const derecha = Math.min(ancho, Math.round(o.bbox.x0 - d * .06));
        const fondo = Math.min(alto, Math.round(pieY - d * .05));
        if (derecha <= x || fondo <= y) continue;
        candidatos.push({ x, y, ancho: derecha - x, alto: fondo - y, puntos: (titulo ? 4 : 0) + buscar.length });
      }
    }
    candidatos.sort((a, b) => b.puntos - a.puntos);
    return candidatos[0] || null;
  }

  // Cada línea leída es una columna: no se deduplican nombres (p. ej. Alojamiento).
  function extraer(data) {
    const orden = lineas(data).slice().sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
    return orden.map(l => {
      const texto = String(l.text || '').trim().replace(/^[|:;·•!]+\s*/, '').replace(/\s+/g, ' ');
      if (!texto) return null;
      return l.confidence < 50 || !/[\p{L}\p{N}]/u.test(texto) ? '?' : texto;
    }).filter(Boolean);
  }
  const lista = texto => String(texto || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 250).map(x => x.slice(0, 160));
  function validar(foto) {
    const out = {};
    for (const id of IDS) {
      if (!Array.isArray(foto?.[id])) continue;
      const columnas = lista(foto[id].filter(x => typeof x === 'string').join('\n'));
      if (columnas.length) out[id] = columnas;
    }
    return out;
  }

  /** Une capturas de un listado sin eliminar columnas repetidas legítimas.
   * Solo se quita un solapamiento de al menos dos nombres distintos y consecutivos.
   * Cuando no hay evidencia suficiente, conserva ambas listas y pide revisión.
   */
  function unirCapturas(anterior, nueva) {
    if (!anterior.length || !nueva.length) return { columnas: anterior.concat(nueva), solapadas: 0, invertida: false, revisar: false };
    const clave = texto => String(texto).trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');
    const a = anterior.map(clave), b = nueva.map(clave);
    const coincide = (x, y) => x.length === y.length && x.every((v, i) => v !== '?' && v === y[i]);
    const fiable = x => x.length >= 2 && new Set(x).size >= 2 && !x.includes('?');
    const dentro = (larga, corta) => fiable(corta) && larga.some((_, i) => coincide(larga.slice(i, i + corta.length), corta));
    if (dentro(a, b)) return { columnas: anterior.slice(), solapadas: nueva.length, invertida: false, revisar: false };
    if (dentro(b, a)) return { columnas: nueva.slice(), solapadas: anterior.length, invertida: !coincide(b.slice(0, a.length), a), revisar: false };
    function borde(x, y) {
      for (let n = Math.min(x.length, y.length); n >= 2; n--) {
        const cola = x.slice(-n);
        if (fiable(cola) && coincide(cola, y.slice(0, n))) return n;
      }
      return 0;
    }
    const adelante = borde(a, b), atras = borde(b, a);
    if (adelante > atras) return { columnas: anterior.concat(nueva.slice(adelante)), solapadas: adelante, invertida: false, revisar: false };
    if (atras > adelante) return { columnas: nueva.concat(anterior.slice(atras)), solapadas: atras, invertida: true, revisar: false };
    return { columnas: anterior.concat(nueva), solapadas: 0, invertida: false, revisar: true };
  }

  function comparar(original, actual) {
    const claves = a => {
      const veces = new Map();
      return a.map(x => { const n = (veces.get(x) || 0) + 1; veces.set(x, n); return JSON.stringify([x, n]); });
    };
    const a = claves(original), b = claves(actual);
    const setA = new Set(a), setB = new Set(b);
    const comunesA = a.filter(k => setB.has(k)), comunesB = b.filter(k => setA.has(k));
    return {
      anadidas: actual.filter((_, i) => !setA.has(b[i])),
      retiradas: original.filter((_, i) => !setB.has(a[i])),
      ordenDistinto: comunesA.some((k, i) => comunesB[i] !== k),
    };
  }
  return { IDS, localizar, extraer, lista, validar, comparar, unirCapturas };
});
