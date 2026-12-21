/*
 * Turno de noche · Listados de Ulysses sin cabecera con las columnas cambiadas.
 * Si el archivo tiene el orden de siempre no se toca. Si no, cada columna se reconoce por su contenido y se
 * recoloca. Lo que no se puede saber con seguridad se deja vacío y se avisa: nunca se adivina.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { comun: require('./comun.js'), format: require('../format.js'), config: require('../config.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).informes = root.RC.informes || {}).columnas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const c = deps.comun;
  const f = deps.format;
  const config = deps.config;

  const posiciones = (lista) => Object.fromEntries(lista.split(' ').map((p) => { const [k, i] = p.split(':'); return [k, Number(i)]; }));

  /** Órdenes conocidos: campo → posición. */
  const ORDEN = {
    llegadas21: posiciones('loc:0 llegada:1 salida:2 huesped:3 adultos:4 ninos:5 habitacion:6 adr:7 total:8 tarifa:9 producto:10 booker:11 juniors:12 infantes:13 hora:14 pension:15 tipoPago:16 nota1:17 otaRef:18 nota2:19 obs:20'),
    llegadas12: posiciones('loc:0 llegada:1 salida:2 huesped:3 adultos:4 ninos:5 habitacion:6 adr:7 total:8 tarifa:9'),
    llegadas17: posiciones('loc:0 huesped:1 llegada:2 salida:3 hora:4 habitacion:5 cantidad:6 producto:7 adultos:8 juniors:9 ninos:10 booker:11 total:13 tarifa:14'),
    llegadasAncho: posiciones('loc:0 llegada:1 salida:3 huesped:5 habitacion:7 producto:9 adultos:11 juniors:12 ninos:13 booker:16 total:19'),
    salidas: posiciones('loc:0 llegada:1 salida:2 noches:3 hora:4 huesped:5 pais:6 habitacion:7 cantidad:8 producto:9 adultos:11 juniors:12 ninos:13 infantes:14 pension:15 booker:16 otaRef:17 grupo:18 total:19 email:20 folio:21 pagado:22 pendiente:23 tipoPago:24 nota1:25 nota2:26'),
    inhouse: posiciones('huesped:0 loc:1 llegada:2 salida:4 pais:6 habitacion:7 cantidad:8 producto:9 adultos:10 juniors:11 ninos:12 infantes:13 pension:14 booker:15 total:18 tipoPago:19 nota1:21 nota2:22 obs:23'),
  };
  const ANCHO = { llegadas21: 21, salidas: 27, inhouse: 28 };
  /** Campos cuya falta se dice en pantalla. */
  const IMPORTANTES = {
    llegadas: ['habitacion', 'producto', 'booker', 'adultos', 'total', 'tarifa'],
    salidas: ['habitacion', 'adultos', 'booker', 'total', 'folio', 'pagado', 'pendiente'],
    inhouse: ['habitacion', 'adultos', 'booker', 'total'],
  };
  const NOMBRE_CAMPO = {
    habitacion: 'habitación', producto: 'tipo de habitación', booker: 'canal', adultos: 'adultos', ninos: 'niños',
    total: 'precio total', tarifa: 'código de tarifa', folio: 'folio', pagado: 'pagado', pendiente: 'pendiente',
  };

  const conDatos = (matriz) => (matriz || []).filter((r) => r && r.some((v) => String(v).trim() !== ''));
  const celda = (v) => String(v === null || v === undefined ? '' : v).trim();

  const esFechaTexto = (v) => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v) && c.esFecha(v);
  const esNumero = (v) => /^-?\d+([.,]\d+)?$/.test(v);
  const esCifra = (v) => /^\d$/.test(v);
  const esProducto = (v) => Object.prototype.hasOwnProperty.call(config.PRODUCTOS, v.toUpperCase());
  const esCanal = (v) => !!config.CANALES[v.toUpperCase()] || v.length <= 40 && /booking|expedia|hotelbeds|directos|corte ingl|agoda/i.test(v);
  const esNombre = (v) => /^[^,\d@]{1,60},[^,@]{0,40}$/.test(v) && /\p{L}/u.test(v) && !esCanal(v);

  const parte = (valores, prueba) => (valores.length ? valores.filter(prueba).length / valores.length : 1);

  /** ¿El archivo cumple el orden conocido? (lo que hay en cada columna es del tipo esperado) */
  function cumple(orden, filas) {
    const col = (k) => (orden[k] === undefined ? [] : filas.map((r) => celda(r[orden[k]])).filter((v) => v !== ''));
    const bien = (k, prueba, minimo) => parte(col(k), prueba) >= (minimo || 0.8);
    // Estos no pueden venir vacíos: si lo están, ahí hay otra columna.
    const lleno = (k) => orden[k] === undefined || col(k).length >= filas.length * 0.8;
    if (!['llegada', 'salida', 'adultos', 'total', 'folio', 'pagado', 'pendiente'].every(lleno)) return false;
    // Cuentas que tienen que cuadrar en la mayoría de filas.
    const cuadra = (claves, prueba) => claves.some((k) => orden[k] === undefined)
      || parte(filas, (r) => prueba(...claves.map((k) => celda(r[orden[k]])))) >= 0.8;
    const noches = (a, b) => (c.esFecha(a) && c.esFecha(b) ? f.diasEntre(c.iso(a), c.iso(b)) : NaN);
    if (!cuadra(['llegada', 'salida'], (a, b) => noches(a, b) >= 0)) return false;
    if (!cuadra(['llegada', 'salida', 'adr', 'total'], (a, b, adr, t) => Math.abs(Number(t) - Number(adr) * noches(a, b)) < 0.05 * Math.max(1, noches(a, b)))) return false;
    if (!cuadra(['folio', 'pagado', 'pendiente'], (t, p, q) => Math.abs(Number(t) - Number(p) - Number(q)) < 0.05)) return false;
    return bien('loc', c.esLoc) && bien('llegada', esFechaTexto) && bien('salida', esFechaTexto)
      && bien('huesped', (v) => /\p{L}{2}/u.test(v) && !esCanal(v)) && bien('huesped', (v) => v.includes(','), 0.5)
      && bien('producto', (v) => /^[A-Z]{2,5}$/.test(v)) && bien('producto', esProducto, 0.5)
      && bien('adultos', (v) => /^[1-9]\d?$/.test(v)) && bien('juniors', esCifra) && bien('ninos', esCifra)
      && bien('habitacion', (v) => /^\d{3}([ ,/]+\d{3})*$/.test(v))
      && bien('pais', (v) => /^[A-Z]{3}$/.test(v)) && bien('otaRef', (v) => !/\s/.test(v))
      && bien('adr', esNumero) && bien('total', esNumero) && bien('folio', esNumero) && bien('pagado', esNumero) && bien('pendiente', esNumero)
      && bien('pension', (v) => /^[A-Z]{2,3}$/.test(v)) && bien('tipoPago', (v) => /^[A-Z]{1,2}$/.test(v))
      && bien('tarifa', (v) => /^[A-Z0-9_-]{4,}$/.test(v)) && bien('booker', (v) => /\p{L}{3}/u.test(v) && !esNombre(v), 0.5);
  }

  function variante(tipo, ancho) {
    if (tipo !== 'llegadas') return tipo;
    if (ancho === 21) return 'llegadas21';
    if (ancho >= 25) return 'llegadasAncho';
    return ancho >= 14 ? 'llegadas17' : 'llegadas12';
  }

  /** ¿Se puede leer tal cual? */
  function enOrden(tipo, matriz) {
    const filas = conDatos(matriz);
    if (!filas.length) return true;
    const ancho = filas[0].length;
    const v = variante(tipo, ancho);
    return (!ANCHO[v] || ANCHO[v] === ancho) && cumple(ORDEN[v], filas);
  }

  /** Tipo de listado según el nombre del archivo, o null. */
  function tipoPorNombre(nombre) {
    const k = f.clave(nombre);
    if (/llegada|arrival/.test(k)) return 'llegadas';
    if (/salida|departure/.test(k)) return 'salidas';
    if (/alojado|in ?house/.test(k)) return 'inhouse';
    return null;
  }

  /** ¿Hay una columna de localizadores de Ulysses? */
  function tieneLocalizador(matriz) {
    const filas = conDatos(matriz);
    const n = Math.max(0, ...filas.map((r) => r.length));
    for (let i = 0; i < n; i++) if (filas.filter((r) => c.esLoc(r[i])).length >= filas.length * 0.8) return true;
    return false;
  }

  /** Busca cada campo por su contenido → { campo: nº de columna }. Solo entra lo que no admite duda. */
  function identificar(tipo, filas) {
    const n = Math.max(...filas.map((r) => r.length));
    const cols = Array.from({ length: n }, (_, i) => {
      const todos = filas.map((r) => celda(r[i]));
      const v = todos.filter((x) => x !== '');
      return { i, todos, v, libre: v.length > 0 };
    });
    const mapa = {};
    const candidatas = (prueba, minimo) => cols.filter((x) => x.libre && parte(x.v, prueba) >= (minimo || 1));
    const tomar = (campo, col) => { mapa[campo] = col.i; col.libre = false; };
    /** Asigna si solo hay una candidata (o todas dicen lo mismo). */
    const unica = (campo, lista) => {
      if (!lista.length || lista.some((x) => x.todos.join('\u0001') !== lista[0].todos.join('\u0001'))) return;
      tomar(campo, lista[0]);
      for (const x of lista.slice(1)) x.libre = false;
    };

    unica('loc', candidatas(c.esLoc, 0.8));

    // Fechas: llegada es siempre anterior a salida. En Llegadas todas llegan el mismo día; en Salidas, salen el mismo día.
    const fechas = candidatas(esFechaTexto);
    const num = (v) => (v ? Date.parse(c.iso(v)) : NaN);
    const pares = [];
    for (const a of fechas) {
      for (const b of fechas) {
        if (a === b || !filas.every((_, k) => num(a.todos[k]) < num(b.todos[k]))) continue;
        if (fechas.length > 2 && tipo === 'llegadas' && new Set(a.v).size > 1) continue;
        if (fechas.length > 2 && tipo === 'salidas' && new Set(b.v).size > 1) continue;
        pares.push([a, b]);
      }
    }
    if (pares.length === 1) { tomar('llegada', pares[0][0]); tomar('salida', pares[0][1]); }
    for (const x of fechas) x.libre = false;
    const noches = filas.map((_, k) => (mapa.llegada === undefined ? NaN
      : f.diasEntre(c.iso(cols[mapa.llegada].todos[k]), c.iso(cols[mapa.salida].todos[k]))));

    // Correo y, en Salidas, el bloque de importes que va pegado a él (total, email, folio, pagado, pendiente).
    unica('email', candidatas((v) => v.includes('@'), 0.8));
    if (tipo === 'salidas' && mapa.email !== undefined) {
      const bloque = [-1, 1, 2, 3].map((d) => cols[mapa.email + d]);
      const suman = () => filas.filter((_, k) => Math.abs(Number(bloque[1].todos[k]) - Number(bloque[2].todos[k]) - Number(bloque[3].todos[k])) < 0.05).length >= filas.length * 0.8;
      if (bloque.every((x) => x && x.libre && parte(x.v, esNumero) === 1) && suman()) {
        ['total', 'folio', 'pagado', 'pendiente'].forEach((k, j) => tomar(k, bloque[j]));
      }
    }

    unica('producto', candidatas(esProducto));
    unica('pension', candidatas((v) => v === 'SA' || v === 'DES'));
    unica('tipoPago', candidatas((v) => v === 'G' || v === 'AG' || v === 'A'));
    unica('pais', candidatas((v) => /^[A-Z]{3}$/.test(v), 0.9));
    unica('tarifa', candidatas((v) => /^[A-Z0-9_-]{4,}$/.test(v) && /(SA|DES)$/.test(v), 0.8));
    unica('booker', candidatas(esCanal, 0.5));
    unica('huesped', candidatas(esNombre, 0.8).filter((x) => new Set(x.v).size >= x.v.length / 2));
    unica('habitacion', candidatas((v) => /^[1-9]\d{2}$/.test(v)));

    // Importes (con decimales).
    if (mapa.total === undefined && tipo !== 'salidas') {
      const dinero = candidatas((v) => /^\d+\.\d+$/.test(v));
      if (tipo === 'inhouse') unica('total', dinero);
      else if (dinero.length === 2) {
        const [a, b] = dinero;
        const porNoche = (t, p) => filas.every((_, k) => Math.abs(Number(t.todos[k]) - Number(p.todos[k]) * noches[k]) < 0.05 * noches[k]);
        if (porNoche(a, b)) { tomar('total', a); tomar('adr', b); } else if (porNoche(b, a)) { tomar('total', b); tomar('adr', a); }
      } else if (dinero.length === 1 && noches.every((x) => x === 1)) tomar('total', dinero[0]);
      for (const x of dinero) x.libre = false;
    }

    // Cifras sueltas: noches, adultos, niños…
    if (tipo === 'salidas') unica('noches', candidatas(esCifra).filter((x) => x.todos.every((v, k) => Number(v) === noches[k])));
    const cifras = candidatas(esCifra);
    const adultos = cifras.filter((x) => x.v.every((v) => v !== '0') && x.v.some((v) => v !== '1'));
    if (adultos.length === 1) tomar('adultos', adultos[0]);
    for (const x of cifras) x.libre = false;

    unica('otaRef', candidatas((v) => /^[\d-]{6,}$/.test(v), 0.8));

    // El resto del texto largo son notas.
    const notas = cols.filter((x) => x.libre && x.v.some((v) => v.length > 12 && /\s/.test(v)));
    return { mapa, notas: notas.map((x) => x.i) };
  }

  /**
   * Recoloca las columnas en el orden conocido.
   * @returns {{matriz, avisos: string[], vacios: string[]} | null} null = no se puede leer con seguridad
   */
  function ajustar(tipo, matriz) {
    const filas = conDatos(matriz);
    const { mapa, notas } = identificar(tipo, filas);
    if (['loc', 'llegada', 'salida', 'huesped'].some((k) => mapa[k] === undefined)) return null;
    const v = tipo === 'llegadas' ? 'llegadas21' : tipo;
    const orden = ORDEN[v];
    const nueva = filas.map((r) => {
      const out = new Array(ANCHO[v]).fill('');
      for (const [campo, i] of Object.entries(mapa)) if (orden[campo] !== undefined) out[orden[campo]] = celda(r[i]);
      const texto = notas.map((i) => celda(r[i])).filter(Boolean).join('\n');
      // Todas las notas van a «observaciones» (en Salidas no hay: van a la nota 1).
      out[orden.obs === undefined ? orden.nota1 : orden.obs] = texto;
      return out;
    });
    const vacios = IMPORTANTES[tipo].filter((k) => mapa[k] === undefined);
    const dudas = vacios.map((k) => NOMBRE_CAMPO[k]);
    // Niños, juniors e infantes son cifras iguales entre sí: no hay forma de distinguirlas.
    dudas.push('niños');
    const avisos = ['las columnas no están en el orden de siempre; las he reconocido por su contenido. Revisa algún dato.'];
    if (dudas.length) avisos.push(`NO he podido leer: ${dudas.join(', ')}. Se dejan sin dato; vuelve a poner las columnas como antes para tenerlo.`);
    return { matriz: nueva, avisos, vacios };
  }

  /** Marca como desconocido (y no como 0) lo que no se ha podido leer. */
  function vaciar(filas, vacios) {
    for (const r of filas) {
      for (const k of ['total', 'folio', 'pagado', 'pendiente']) if (vacios.includes(k)) r[k] = null;
      if (vacios.includes('adultos')) r.sinPersonas = true;
    }
    return filas;
  }

  return { ORDEN, enOrden, tipoPorNombre, tieneLocalizador, identificar, ajustar, vaciar };
});
