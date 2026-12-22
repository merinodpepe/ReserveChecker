/*
 * Turno de noche · Hojas para imprimir: dibujo «estilo Paint».
 * Se imita lo que se hacía a mano: una captura pequeña de la tabla de Ulysses (Arial 12,5 px), estirada sin
 * suavizar hasta llenar un A4 a 300 ppp, con el título pegado encima. El estirado se calcula según las filas.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { letra: require('./letra.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else (root.RC = root.RC || {}).pintar = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const letra = deps.letra;
  const A4 = { horizontal: { w: 3508, h: 2480 }, vertical: { w: 2480, h: 3508 } };

  // Captura, en píxeles de pantalla.
  const LETRA = 12.5; // la medida de sus capturas: con Arial en Windows salen los mismos píxeles
  const ALTO_FILA = 22;
  const ALTO_FILA_MAX = 28; // si sobra hoja, las filas se separan hasta aquí
  const ALTO_CAB = 28;
  const ALTO_PIE = 32;
  const AIRE = 16; // separación mínima entre columnas
  const MARGEN = 6;
  const FUENTE = 'Arial, "Liberation Sans", Helvetica, sans-serif';

  // Estirado, en píxeles de la hoja por píxel de captura.
  const DEFORMACION = 1.62; // cuánto más alto que ancho, como máximo
  const DEFORMACION_MIN = 1.08; // nunca letra aplastada
  const FILA_MINIMA = 48; // alto de fila en la hoja (≈ 4 mm); por debajo se pasa a otra página

  /** Alto reservado al título: en horizontal encoge un poco cuando hay muchas filas. */
  function altoTitulo(orientacion, lineas, numFilas) {
    if (lineas > 1) return 640;
    if (orientacion === 'vertical') return 400;
    return numFilas > 15 ? 450 : 540;
  }

  /**
   * Reparte filas en páginas y calcula el estirado.
   * minimos = ancho justo de cada columna según su texto; anchos = los de la captura de Ulysses.
   */
  function disposicion({ orientacion, lineasTitulo, numFilas, anchos, minimos }) {
    const { w, h } = A4[orientacion];
    const arriba = altoTitulo(orientacion, lineasTitulo, numFilas);
    const libre = h - arriba - 40;
    const altoCaptura = (n, fila) => ALTO_CAB + n * fila + ALTO_PIE;
    const porPagina = Math.floor((libre * ALTO_FILA / FILA_MINIMA - ALTO_CAB - ALTO_PIE) / ALTO_FILA);
    const paginas = Math.max(1, Math.ceil(numFilas / porPagina));
    const filasPagina = Math.ceil(numFilas / paginas);
    const ideal = libre / altoCaptura(filasPagina, ALTO_FILA);

    // Con pocas filas se quita aire entre columnas para que la letra salga más grande; con muchas, se deja.
    const justo = minimos.reduce((a, b) => a + b, 0) + 2 * MARGEN;
    const amplios = anchos.map((a, i) => Math.max(a, minimos[i]));
    const amplio = amplios.reduce((a, b) => a + b, 0) + 2 * MARGEN;
    const ancho = Math.max(Math.min(amplio, Math.max(justo, w * DEFORMACION / ideal)), w * DEFORMACION_MIN / ideal);
    const t = amplio > justo ? Math.min(1, (ancho - justo) / (amplio - justo)) : 1;
    const base = minimos.map((m, i) => m + (amplios[i] - m) * t);
    const estira = (ancho - 2 * MARGEN) / base.reduce((a, b) => a + b, 0);
    const columnas = base.map((a) => a * estira);
    const sx = w / ancho;
    const sy = Math.min(ideal, sx * DEFORMACION);
    const fila = Math.min(ALTO_FILA_MAX, Math.max(ALTO_FILA, Math.floor((libre / sy - ALTO_CAB - ALTO_PIE) / filasPagina)));
    return { w, h, arriba, paginas, filasPagina, columnas, ancho: Math.round(ancho), alto: altoCaptura(filasPagina, fila), fila, sx, sy };
  }

  // ---------------------------------------------------------------- dibujo (navegador)
  function lienzo(w, h) {
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w);
    cv.height = Math.ceil(h);
    const g = cv.getContext('2d', { alpha: false }); // opaco: la letra sale con ClearType, como en una captura
    g.fillStyle = '#fff';
    g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#000';
    g.textBaseline = 'alphabetic';
    return { cv, g };
  }
  const normal = `${LETRA}px ${FUENTE}`;
  const negrita = `bold ${LETRA}px ${FUENTE}`;

  function medir(hoja) {
    const { g } = lienzo(4, 4);
    const ancho = (texto, fuente) => { g.font = fuente; return g.measureText(String(texto)).width; };
    return hoja.columnas.map((c, i) => {
      const datos = Math.max(0, ...hoja.filas.map((r) => ancho(r[c.k], normal)), ancho(hoja.totales[c.k] === undefined ? '' : hoja.totales[c.k], negrita));
      const cab = ancho(c.cab, negrita);
      const sangria = i === 0 && hoja.flecha ? 24 : 0;
      return { datos, cab, minimo: Math.ceil(Math.max(datos + sangria, cab) + AIRE) };
    });
  }

  /** La flechita ↑ que Ulysses pone junto a la columna por la que ordena. */
  function flechaOrden(g, x, y) {
    g.strokeStyle = '#222';
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(x + 4, y - 2); g.lineTo(x + 4, y - 8.5);
    g.moveTo(x + 0.7, y - 5.4); g.lineTo(x + 4, y - 8.7); g.lineTo(x + 7.3, y - 5.4);
    g.stroke();
  }

  /** La «captura» de Ulysses con las filas de una página. */
  function captura(hoja, d, medidas, filas, ultima) {
    const { cv, g } = lienzo(d.ancho, d.alto);
    const linea = (y, alto, color) => { g.fillStyle = color; g.fillRect(MARGEN - 2, y, d.ancho - MARGEN, alto); g.fillStyle = '#000'; };
    let x = MARGEN;
    const xs = d.columnas.map((a) => { const x0 = x; x += a; return { izq: Math.round(x0), der: Math.round(x0 + a - AIRE) }; });
    const escribir = (texto, i, y, fuente) => {
      if (texto === undefined || texto === '') return;
      g.font = fuente;
      const c = hoja.columnas[i];
      const sangria = i === 0 && hoja.flecha ? 24 : 0;
      g.fillText(String(texto), c.der ? Math.round(xs[i].der - g.measureText(String(texto)).width) : xs[i].izq + sangria, y);
    };
    hoja.columnas.forEach((c, i) => {
      g.font = negrita;
      const cx = c.der ? Math.round(xs[i].der - Math.max(medidas[i].datos, medidas[i].cab)) : xs[i].izq + 1;
      g.fillText(c.cab, cx, 18);
      if (c.orden) flechaOrden(g, cx + Math.round(g.measureText(c.cab).width) + 5, 18);
    });
    linea(ALTO_CAB - 2, 2, '#dde3e6');
    const medio = Math.floor(d.fila / 2) - 1;
    filas.forEach((r, n) => {
      const y = ALTO_CAB + n * d.fila;
      hoja.columnas.forEach((c, i) => escribir(r[c.k], i, y + medio + 5, normal));
      if (hoja.flecha) {
        g.strokeStyle = '#444';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(MARGEN + 3, y + medio - 3.5); g.lineTo(MARGEN + 7, y + medio + 0.5); g.lineTo(MARGEN + 3, y + medio + 4.5);
        g.stroke();
      }
      if (n < filas.length - 1) linea(y + d.fila - 1, 1, '#dbe1e5');
    });
    if (ultima) {
      const y = ALTO_CAB + filas.length * d.fila + 5;
      linea(y, 2, '#dde3e6');
      hoja.columnas.forEach((c, i) => escribir(hoja.totales[c.k], i, y + 18, negrita));
    }
    return cv;
  }

  /** ¿Está Britannic Bold en este ordenador? (viene con Office) */
  function hayBritannic() {
    const { g } = lienzo(4, 4);
    const mide = (fuente) => { g.font = `100px ${fuente}`; return g.measureText('Service 17/12').width; };
    return mide('"Britannic Bold", monospace') !== mide('monospace') && mide('"Britannic Bold", serif') !== mide('serif');
  }

  /** Título escrito a su tamaño y estirado hasta el ancho de la hoja. */
  function titulo(g, texto, w, base, altoLetra, anchoMax) {
    const MAYUSCULA = 100;
    const pie = Math.round(MAYUSCULA * 1.25);
    const alto = Math.round(MAYUSCULA * 1.6);
    let t;
    let ancho;
    if (hayBritannic() || !letra.tiene(texto)) {
      const fuente = '"Britannic Bold", "Arial Black", sans-serif';
      t = lienzo(MAYUSCULA * (texto.length + 2) * 1.2, alto);
      t.g.font = `100px ${fuente}`;
      const cuerpo = 100 * MAYUSCULA / t.g.measureText('J').actualBoundingBoxAscent;
      t.g.font = `${cuerpo}px ${fuente}`;
      ancho = Math.ceil(t.g.measureText(texto).width) + 8;
      t.g.fillText(texto, 4, pie);
    } else {
      ancho = Math.ceil(letra.ancho(texto) * MAYUSCULA / letra.MAYUSCULA) + 8;
      t = lienzo(ancho, alto);
      letra.escribir(t.g, texto, 4, pie, MAYUSCULA);
    }
    const ey = altoLetra / MAYUSCULA;
    const ex = Math.min(anchoMax / ancho, ey * 1.05); // nunca más ancho de lo natural
    g.imageSmoothingEnabled = true;
    g.globalCompositeOperation = 'darken'; // pegado con fondo transparente
    g.drawImage(t.cv, 0, 0, ancho, alto, Math.round((w - ancho * ex) / 2), Math.round(base - pie * ey), Math.round(ancho * ex), Math.round(alto * ey));
    g.globalCompositeOperation = 'source-over';
  }

  /** Hoja → lista de canvas A4 (uno por página). */
  function pintar(hoja) {
    const medidas = medir(hoja);
    const d = disposicion({
      orientacion: hoja.orientacion, lineasTitulo: hoja.titulo.length, numFilas: hoja.filas.length,
      anchos: hoja.columnas.map((c) => c.ancho), minimos: medidas.map((m) => m.minimo),
    });
    const paginas = [];
    for (let p = 0; p < d.paginas; p++) {
      const { cv, g } = lienzo(d.w, d.h);
      const filas = hoja.filas.slice(p * d.filasPagina, (p + 1) * d.filasPagina);
      const cap = captura(hoja, d, medidas, filas, p === d.paginas - 1);
      g.imageSmoothingEnabled = false; // píxeles gordos, como al estirar en Paint
      g.drawImage(cap, 0, d.arriba, d.w, Math.round(cap.height * d.sy));
      const sufijo = d.paginas > 1 ? ` (${p + 1}/${d.paginas})` : '';
      if (hoja.titulo.length > 1) {
        titulo(g, hoja.titulo[0], d.w, 235, 170, d.w * 0.56);
        titulo(g, hoja.titulo[1] + sufijo, d.w, 515, 170, d.w * 0.76);
      } else if (hoja.orientacion === 'horizontal') titulo(g, hoja.titulo[0] + sufijo, d.w, d.arriba * 0.76, d.arriba * (hoja.id === 'arrivals' ? 0.42 : 0.54), d.w * 0.93);
      else titulo(g, hoja.titulo[0] + sufijo, d.w, 290, 190, d.w * 0.82);
      paginas.push(cv);
    }
    return paginas;
  }

  return { A4, FILA_MINIMA, ALTO_FILA, disposicion, pintar };
});
