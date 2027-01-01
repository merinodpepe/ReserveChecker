/*
 * Turno de noche · Utilidades comunes a los informes de Ulysses y SiteMinder.
 * Funciones puras, sin DOM. Reutiliza format.js (fechas, importes, nombres, canales).
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { format: require('../format.js'), config: require('../config.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else (root.RC = root.RC || {}).comun = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const config = deps.config;

  /** Localizador de Ulysses con línea: WIL/00119278/123371 (la línea es opcional). */
  const LOC_RE = /^([A-Z]{2,4}\/\d{5,})(?:\/(\d+))?$/;

  function partirLoc(loc) {
    const s = String(loc || '').trim();
    const m = s.match(LOC_RE);
    if (!m) return { loc: s, locBase: s, linea: '' };
    return { loc: s, locBase: m[1], linea: m[2] || '' };
  }

  const esLoc = (v) => LOC_RE.test(String(v || '').trim());
  const esFecha = (v) => !!f.parseFecha(v);
  const iso = (v) => { const p = f.parseFecha(v); return p ? p.iso : null; };
  const txt = (v) => (v === null || v === undefined ? '' : String(v).replace(/\r\n?/g, '\n').trim());
  /** Texto en una línea (para listas y comparaciones). */
  const linea = (v) => txt(v).replace(/\s+/g, ' ');
  const num = (v) => f.parseImporte(v);
  const entero = (v) => f.entero(v);
  const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;

  /** Referencia del canal → localizador base, de las columnas «Localizador OTA» / «Localizador CM» del summary. */
  const refsDeSummary = (summary) => (summary || []).flatMap((r) => [r.refOta, r.refCm].filter(Boolean).map((ref) => [ref, partirLoc(r.loc).locBase]));

  /** Fecha DDMMYYYY en el nombre de archivo (…_07122026.csv) → ISO, o null. */
  function fechaDeNombre(nombre) {
    const m = String(nombre || '').match(/(?:^|[^\d])(\d{2})(\d{2})(20\d{2})(?:[^\d]|$)/);
    if (!m) return null;
    return iso(`${m[1]}/${m[2]}/${m[3]}`);
  }

  /** El valor más repetido de una lista (o null). */
  function moda(lista) {
    const c = new Map();
    for (const v of lista) if (v) c.set(v, (c.get(v) || 0) + 1);
    let mejor = null; let n = 0;
    for (const [v, k] of c) if (k > n) { mejor = v; n = k; }
    return mejor;
  }

  /** Palabras de un nombre para comparar: sin tildes, minúsculas, sin relleno (TBAA…). */
  function tokensNombre(nombre) {
    return f.clave(nombre).replace(/[^a-z0-9ñç]+/g, ' ').split(' ')
      .filter((t) => t && !config.NOMBRES_RELLENO.test(t));
  }
  /** Clave de nombre independiente del orden («Ana Pérez» = «PEREZ , ANA»). */
  const claveNombre = (nombre) => tokensNombre(nombre).slice().sort().join(' ');

  /** Parecido entre dos nombres: palabras en común ÷ palabras del más corto (0..1). */
  function parecidoNombre(a, b) {
    const A = new Set(Array.isArray(a) ? a : tokensNombre(a));
    const B = new Set(Array.isArray(b) ? b : tokensNombre(b));
    if (!A.size || !B.size) return 0;
    let comun = 0;
    for (const t of A) if (B.has(t)) comun++;
    return comun / Math.min(A.size, B.size);
  }

  /** Código de producto → { codigo, nombre }. */
  function producto(codigo) {
    const c = linea(codigo).toUpperCase();
    return { codigo: c, nombre: config.PRODUCTOS[c] || c };
  }

  /**
   * Código de tarifa del Listado de Llegadas → { codigo, noRef, desayuno, soloAlojamiento, conocida }.
   * conocida = encaja en el patrón (termina en SA o DES).
   */
  function tarifa(codigo) {
    const c = linea(codigo).toUpperCase();
    const T = config.TARIFA;
    const desayuno = !!c && T.desayuno.test(c);
    const soloAlojamiento = !!c && !desayuno && T.soloAlojamiento.test(c);
    return { codigo: c, noRef: !!c && T.noRef.test(c), desayuno, soloAlojamiento, conocida: desayuno || soloAlojamiento };
  }

  /** Base común a las filas de los listados de Ulysses. */
  function baseFila(campos) {
    const p = partirLoc(campos.loc);
    const huespedOriginal = linea(campos.huesped);
    const prod = producto(campos.producto);
    const adultos = entero(campos.adultos);
    const juniors = entero(campos.juniors);
    const ninos = entero(campos.ninos);
    const infantes = entero(campos.infantes);
    const llegada = iso(campos.llegada);
    const salida = iso(campos.salida);
    const booker = linea(campos.booker);
    return {
      loc: p.loc, locBase: p.locBase, linea: p.linea,
      huespedOriginal,
      huesped: f.normalizarNombre(huespedOriginal),
      tokens: tokensNombre(huespedOriginal),
      claveNombre: claveNombre(huespedOriginal),
      llegada, salida,
      noches: llegada && salida ? f.diasEntre(llegada, salida) : null,
      habitacion: linea(campos.habitacion),
      cantidad: entero(campos.cantidad) || 1,
      producto: prod.codigo, productoNombre: prod.nombre,
      adultos, juniors, ninos, infantes,
      personas: adultos + juniors + ninos,
      booker, canal: f.normalizarCanal(booker),
      total: num(campos.total),
    };
  }

  /** Orden por número de habitación (vacías al final), luego por nombre. */
  function compararHabitacion(a, b) {
    const ha = parseInt(a.habitacion, 10);
    const hb = parseInt(b.habitacion, 10);
    const va = isNaN(ha) ? Infinity : ha;
    const vb = isNaN(hb) ? Infinity : hb;
    if (va !== vb) return va - vb;
    return a.huesped.localeCompare(b.huesped, 'es', { sensitivity: 'base' });
  }
  const compararNombre = (a, b) => a.huesped.localeCompare(b.huesped, 'es', { sensitivity: 'base' }) || (a.loc < b.loc ? -1 : 1);

  /**
   * Junta los archivos subidos de un mismo informe (en orden de subida): si una referencia sale en
   * varios, valen solo las filas del último. Así un export actualizado sustituye al anterior.
   */
  function combinarPorRef(lotes) {
    const porRef = new Map();
    for (const lote of lotes) {
      const delLote = new Map();
      for (const r of lote.filas) {
        const clave = r.ref || `sin-ref|${r.titular}|${r.llegada}`;
        if (!delLote.has(clave)) delLote.set(clave, []);
        delLote.get(clave).push(r);
      }
      for (const [clave, filas] of delLote) porRef.set(clave, filas);
    }
    return Array.from(porRef.values()).flat();
  }

  /**
   * Una cancelación no se deshace: si algún archivo la trae cancelada (o todas sus habitaciones lo están),
   * manda sobre otro exportado antes, se suban en el orden que se suban.
   */
  function fijarCanceladas(filas, lotes, habitaciones) {
    const canceladas = new Set(lotes.flatMap((l) => l.filas).filter((r) => r.estado === 'cancelled').map((r) => r.ref).filter(Boolean));
    const porRef = new Map();
    for (const h of habitaciones || []) porRef.set(h.ref, (porRef.get(h.ref) ?? true) && h.estado === 'cancelled');
    for (const [ref, todas] of porRef) if (todas && ref) canceladas.add(ref);
    return filas.map((r) => (r.estado !== 'cancelled' && canceladas.has(r.ref) ? Object.assign({}, r, { estado: 'cancelled' }) : r));
  }

  const TIPOS_NOVEDADES = [['canceladas', 'canceladaEn'], ['modificadas', 'modificadaEn'], ['reservadas', 'reservadaEn']];
  const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

  /** Todas las filas tienen esa fecha y es del mismo día (o de dos seguidos, si el turno cruza la medianoche). */
  function tipoPorHoras(filas) {
    for (const [tipo, campo] of TIPOS_NOVEDADES) {
      const d = filas.map((r) => (r[campo] || '').slice(0, 10));
      if (d.length && d.every(Boolean)) { d.sort(); if (dias(d[0], d[d.length - 1]) <= 1) return tipo; }
    }
    return '';
  }

  /**
   * SiteMinder exporta con las mismas columnas las llegadas de un día y los «booked on» / «modified on».
   * Devuelve '' (informe de llegadas: están todas las del día) o 'reservadas' | 'modificadas' | 'canceladas'
   * (solo trae las novedades, así que lo que no sale no «falta»).
   * @param {Array} filas    filas de un archivo
   * @param {Array} [habitaciones]  lotes de room stays, para el summary (que no trae horas)
   */
  function tipoNovedades(filas, habitaciones) {
    if (!filas.length) return '';
    if (filas[0].informe === 'smrooms') return tipoPorHoras(filas);
    for (const lote of habitaciones || []) {
      const tipo = tipoPorHoras(lote.filas);
      if (!tipo) continue;
      const refs = new Set(lote.filas.map((r) => r.ref));
      if (filas.every((r) => refs.has(r.ref))) return tipo;
    }
    if (filas.every((r) => r.estado === 'modified')) return 'modificadas';
    const llegadas = filas.map((r) => r.llegada).sort();
    return dias(llegadas[0], llegadas[llegadas.length - 1]) > 7 ? 'reservadas' : '';
  }

  /** Marca con «parcial» las filas cuya referencia solo sale en archivos de novedades. */
  function marcarParciales(lotes, habitaciones) {
    const tipos = lotes.map((l) => tipoNovedades(l.filas, habitaciones));
    const enteras = new Set(lotes.flatMap((l, i) => (tipos[i] ? [] : l.filas.map((r) => r.ref))));
    for (const l of lotes) for (const r of l.filas) r.parcial = !enteras.has(r.ref);
    return tipos;
  }

  return {
    tipoNovedades, marcarParciales, fijarCanceladas, combinarPorRef, refsDeSummary, LOC_RE, partirLoc, esLoc, esFecha, iso, txt, linea, num, entero, redondear, fechaDeNombre, moda,
    tokensNombre, claveNombre, parecidoNombre, producto, tarifa, baseFila, compararHabitacion, compararNombre,
  };
});
