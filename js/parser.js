/*
 * ReserveChecker · Lectura de exports del PMS (TSV / CSV / XLSX) → objetos de reserva.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { format: require('./format.js'), config: require('./config.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else (root.RC = root.RC || {}).parser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const config = deps.config;

  /**
   * Columnas esperadas, en el orden del export. Se localizan por nombre de cabecera;
   * las dos "Alojamiento" se distinguen por orden de aparición (1ª = tipo, 2ª = nº de habitación).
   */
  const COLUMNAS = [
    { campo: 'loc', cabecera: 'Localizador PMS' },
    { campo: 'llegada', cabecera: 'Llegada' },
    { campo: 'salida', cabecera: 'Salida' },
    { campo: 'estancia', cabecera: 'Estancia', opcional: true }, // el export nuevo ya no la trae
    { campo: 'nochesHab', cabecera: 'Noches' },
    { campo: 'titular', cabecera: 'Titular', alias: ['Cliente'] },
    { campo: 'booker', cabecera: 'Booker' },
    { campo: 'tipoHab', cabecera: 'Alojamiento', ocurrencia: 0 },
    { campo: 'pension', cabecera: 'Pensión' },
    { campo: 'habitacion', cabecera: 'Alojamiento', ocurrencia: 1 },
    { campo: 'ocupacion', cabecera: 'Ocupación' },
    { campo: 'total', cabecera: 'Total' },
    { campo: 'pagado', cabecera: 'Total pagado', opcional: true },
    { campo: 'balance', cabecera: 'Balance', opcional: true },
    { campo: 'creacion', cabecera: 'Fecha de creación' },
    { campo: 'periodoTarifa', cabecera: 'Período de tarifa', opcional: true },
    { campo: 'tipo', cabecera: 'Tipo', opcional: true },
    { campo: 'estado', cabecera: 'Estado' },
    // Se añaden en Ulysses solo para exportar (ver «Qué subir»).
    { campo: 'segmento', cabecera: 'Segmento', opcional: true },
    { campo: 'facturarA', cabecera: 'Facturar a', opcional: true },
    { campo: 'codigoTarifa', cabecera: 'Tarifa', opcional: true },
    // Referencias del canal: si vienen, el cruce con SiteMinder va por referencia y no por nombre.
    { campo: 'refOta', cabecera: 'Localizador OTA', opcional: true },
    { campo: 'refCm', cabecera: 'Localizador CM', opcional: true },
  ];

  class ErrorImportacion extends Error {}

  /** Detecta el separador mirando la primera línea con contenido. */
  function detectarSeparador(texto) {
    const linea = texto.split(/\r?\n/).find((l) => l.trim() !== '') || '';
    let fuera = '';
    let enComillas = false;
    for (const ch of linea) {
      if (ch === '"') enComillas = !enComillas;
      else if (!enComillas) fuera += ch;
    }
    const cuenta = (c) => fuera.split(c).length - 1;
    const candidatos = [['\t', cuenta('\t')], [';', cuenta(';')], [',', cuenta(',')]];
    candidatos.sort((a, b) => b[1] - a[1]);
    return candidatos[0][1] > 0 ? candidatos[0][0] : '\t';
  }

  /** Parser CSV/TSV con comillas (RFC 4180). Devuelve matriz de textos. */
  function parseDelimitado(texto, sep) {
    const filas = [];
    let fila = [];
    let celda = '';
    let enComillas = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (enComillas) {
        if (ch === '"') {
          if (texto[i + 1] === '"') { celda += '"'; i++; } else enComillas = false;
        } else celda += ch;
      } else if (ch === '"' && celda.trim() === '') {
        enComillas = true;
        celda = '';
      } else if (ch === sep) {
        fila.push(celda); celda = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && texto[i + 1] === '\n') i++;
        fila.push(celda); filas.push(fila); fila = []; celda = '';
      } else celda += ch;
    }
    if (celda !== '' || fila.length) { fila.push(celda); filas.push(fila); }
    return filas;
  }

  const celdaVacia = (v) => v === null || v === undefined || String(v).trim() === '';

  /** Encuentra el índice de cada columna a partir de la fila de cabecera. */
  function mapearCabecera(cabecera) {
    const claves = cabecera.map((c) => f.clave(c));
    const indices = {};
    const faltan = [];
    for (const col of COLUMNAS) {
      // Un mismo campo puede llamarse distinto según la versión del PMS (p. ej. «Titular» o «Cliente»).
      const buscadas = [col.cabecera, ...(col.alias || [])].map((n) => f.clave(n));
      const posiciones = [];
      claves.forEach((c, i) => { if (buscadas.includes(c)) posiciones.push(i); });
      const idx = posiciones[col.ocurrencia || 0];
      if (idx === undefined) {
        if (!col.opcional) {
          faltan.push(col.ocurrencia === 1 ? `${col.cabecera} (2ª columna, nº de habitación)` : col.cabecera);
        }
      } else indices[col.campo] = idx;
    }
    if (faltan.length) {
      throw new ErrorImportacion(
        `Faltan columnas en la cabecera: ${faltan.map((x) => `"${x}"`).join(', ')}. ` +
        'Exporta la lista de reservas del PMS con todas las columnas (la fila 1 debe ser la cabecera).'
      );
    }
    return indices;
  }

  function texto(v) {
    return celdaVacia(v) ? '' : String(v).replace(/\s+/g, ' ').trim();
  }

  /** Convierte una fila ya mapeada en un objeto de reserva. */
  function crearReserva(get, archivo, numFila) {
    const llegada = f.parseFecha(get('llegada'));
    const salida = f.parseFecha(get('salida'));
    const creacion = f.parseFecha(get('creacion'));
    const ocup = f.parseOcupacion(get('ocupacion'));
    const habitacion = texto(get('habitacion'));
    const habitaciones = habitacion ? habitacion.split(/[\s,;/+]+/).filter(Boolean) : [];
    // El export nuevo deja « , » cuando el acompañante no tiene nombre.
    const titularOriginal = /[\p{L}\p{N}]/u.test(String(get('titular') || '')) ? String(get('titular')) : '';
    const pagado = get('pagado') === undefined ? null : f.parseImporte(get('pagado'));
    const balance = get('balance') === undefined ? null : f.parseImporte(get('balance'));
    // Si «Total» viene vacío, el total es lo pagado más lo pendiente.
    const total = celdaVacia(get('total')) && (pagado !== null || balance !== null)
      ? Math.round(((pagado || 0) + (balance || 0)) * 100) / 100
      : f.parseImporte(get('total'));
    const nochesHab = f.entero(get('nochesHab'));
    const pension = texto(get('pension'));
    const r = {
      loc: texto(get('loc')),
      llegada: llegada ? llegada.iso : null,
      salida: salida ? salida.iso : null,
      estancia: Math.max(1, f.entero(get('estancia')) || 1),
      nochesHab,
      titularOriginal,
      titular: f.normalizarNombre(titularOriginal),
      claveTitular: f.clave(titularOriginal),
      booker: texto(get('booker')),
      canal: f.normalizarCanal(get('booker')),
      tipoHab: texto(get('tipoHab')),
      pension,
      desayuno: f.clave(pension) === f.clave(config.PENSION_DESAYUNO),
      habitacion,
      habitaciones,
      adultos: ocup.adultos,
      ninos: ocup.ninos,
      personas: ocup.adultos + ocup.ninos,
      total,
      pagado,
      balance,
      creacion: creacion ? creacion.iso : null,
      creacionHora: creacion ? creacion.hora : '',
      periodoTarifa: texto(get('periodoTarifa')),
      tipo: texto(get('tipo')),
      estado: texto(get('estado')),
      // null = el export no trae la columna (no se comprueba); '' = viene vacía.
      segmento: get('segmento') === undefined ? null : texto(get('segmento')),
      facturarA: get('facturarA') === undefined ? null : texto(get('facturarA')),
      codigoTarifa: get('codigoTarifa') === undefined ? null : texto(get('codigoTarifa')),
      refOta: texto(get('refOta')),
      refCm: texto(get('refCm')),
      archivo,
      fila: numFila,
    };
    r.noches = r.llegada && r.salida ? f.diasEntre(r.llegada, r.salida) : null;
    r.precioNoche = nochesHab > 0 ? total / nochesHab : null;
    return r;
  }

  /**
   * Matriz de celdas (fila 1 = cabecera) → { reservas, avisos }.
   * Lanza ErrorImportacion con mensaje en español si el archivo no sirve.
   */
  function parseMatriz(matriz, archivo) {
    const filas = (matriz || []).map((fila) => (fila || []).map((c) => (typeof c === 'string' ? c.replace(/^﻿/, '') : c)));
    const conDatos = (fila) => fila.some((c) => !celdaVacia(c));
    const iLoc = filas.slice(0, 5).findIndex((fila) => fila.some((c) => f.clave(c) === f.clave('Localizador PMS')));
    const iCab = iLoc !== -1 ? iLoc : filas.findIndex(conDatos);
    if (iCab === -1) throw new ErrorImportacion(`El archivo "${archivo}" está vacío.`);
    const indices = mapearCabecera(filas[iCab]);
    // Hay dos «Alojamiento» (tipo y nº de habitación): si han cambiado de orden, se distinguen por lo que traen.
    const soloNumeros = (i) => {
      const v = filas.slice(iCab + 1).map((fila) => fila[i]).filter((x) => !celdaVacia(x));
      return v.length > 0 && v.every((x) => /^[\d\s,;/+]+$/.test(String(x)));
    };
    const { tipoHab, habitacion } = indices;
    if (soloNumeros(tipoHab) && !soloNumeros(habitacion)) Object.assign(indices, { tipoHab: habitacion, habitacion: tipoHab });
    // El nombre explícito distingue el export por estancia incluso si Ulysses usa «Cliente» en ambos.
    // Sin esa indicación, conservar la detección original por «Estancia» + «Titular».
    const porNombre = /(?:^|[^a-z0-9])estancias?(?:$|[^a-z0-9])/.test(f.clave(archivo));
    const porEstancia = porNombre || (indices.estancia !== undefined && f.clave(filas[iCab][indices.titular]) === 'titular');
    const reservas = [];
    const avisos = [];
    const porLoc = new Map(); // el export nuevo repite la fila por cada huésped
    for (let i = iCab + 1; i < filas.length; i++) {
      const fila = filas[i];
      if (!fila.some((c) => !celdaVacia(c))) continue; // fila vacía
      // Columna opcional ausente → undefined (distinto de celda vacía), para no inventar importes.
      const get = (campo) => (indices[campo] === undefined ? undefined : fila[indices[campo]]);
      const r = crearReserva(get, archivo, i + 1);
      r.porEstancia = porEstancia;
      if (!r.loc) { avisos.push(`Fila ${i + 1}: sin localizador, se ignora.`); continue; }
      if (!r.llegada) { avisos.push(`Fila ${i + 1} (${r.loc}): fecha de llegada no válida, se ignora.`); continue; }
      const j = porLoc.get(r.loc);
      if (j === undefined) { porLoc.set(r.loc, reservas.length); reservas.push(r); }
      else if (!reservas[j].titularOriginal && r.titularOriginal) reservas[j] = r;
      // Los demás huéspedes de la misma línea: la hoja puede estar apuntada con cualquiera de ellos.
      else if (r.titularOriginal && f.clave(r.titularOriginal) !== reservas[j].claveTitular) {
        const otros = reservas[j].otrosNombres || [];
        if (!otros.includes(r.titularOriginal)) reservas[j].otrosNombres = otros.concat(r.titularOriginal);
      }
    }
    if (!reservas.length && !avisos.length) {
      avisos.push(`"${archivo}" solo tiene la cabecera, sin reservas.`);
    }
    return { reservas, avisos, porEstancia };
  }

  /** Texto TSV/CSV → { reservas, avisos } */
  function parseTexto(contenido, archivo) {
    const limpio = String(contenido || '').replace(/^﻿/, '');
    if (!limpio.trim()) throw new ErrorImportacion(`El archivo "${archivo}" está vacío.`);
    const sep = detectarSeparador(limpio);
    return parseMatriz(parseDelimitado(limpio, sep), archivo);
  }

  /** ArrayBuffer XLSX → { reservas, avisos }. Requiere SheetJS (XLSX). */
  function parseXlsx(buffer, archivo, XLSX) {
    if (!XLSX) throw new ErrorImportacion('No se ha podido cargar el lector de Excel (vendor/xlsx.full.min.js).');
    let libro;
    try {
      libro = XLSX.read(buffer, { type: 'array', cellDates: false, cellNF: false, cellHTML: false, dense: true });
    } catch (e) {
      throw new ErrorImportacion(`"${archivo}" no parece un Excel válido.`);
    }
    const hoja = libro.Sheets[libro.SheetNames[0]];
    if (!hoja) throw new ErrorImportacion(`"${archivo}" no tiene hojas.`);
    const matriz = XLSX.utils.sheet_to_json(hoja, { header: 1, raw: true, defval: '', blankrows: false });
    return parseMatriz(matriz, archivo);
  }

  /** Decide el lector por extensión. contenido: string (tsv/csv) o ArrayBuffer (xlsx). */
  function tipoArchivo(nombre) {
    const ext = String(nombre || '').toLowerCase().split('.').pop();
    if (ext === 'xlsx' || ext === 'xls') return 'xlsx';
    if (ext === 'tsv' || ext === 'csv' || ext === 'txt') return 'texto';
    return null;
  }

  /** «WIL/00100001/125256» → «WIL/00100001» (el summary por huésped trae la línea; el de estancia, no). */
  const sinLinea = (loc) => String(loc).replace(/^([A-Z]{2,4}\/\d{5,})\/\d+$/, '$1');

  /** Del mismo tipo de summary: si un localizador se repite, gana el último archivo. */
  function ultimoGana(lotes, porEstancia) {
    const mapa = new Map();
    lotes.forEach((lote, orden) => {
      for (const r of lote.reservas) {
        if (!!r.porEstancia !== porEstancia) continue;
        mapa.delete(r.loc);
        mapa.set(r.loc, { r, orden });
      }
    });
    return mapa;
  }

  /**
   * Combina lotes (en orden de subida) y devuelve un array nuevo de reservas.
   * El summary por huésped y el de estancia no se sustituyen: se juntan por reserva. Mandan las líneas del de huésped
   * (segmento, Facturar a, tarifa…); el de estancia añade el total y el número de habitaciones.
   */
  function combinar(lotes) {
    const huesped = ultimoGana(lotes, false);
    const estancia = ultimoGana(lotes, true);
    const porBase = new Map();
    for (const x of huesped.values()) {
      const base = sinLinea(x.r.loc);
      if (!porBase.has(base)) porBase.set(base, []);
      porBase.get(base).push(x);
    }
    const salida = new Map(Array.from(huesped.values(), (x) => [x.r.loc, x.r]));
    for (const { r: e, orden } of estancia.values()) {
      const lineas = porBase.get(sinLinea(e.loc));
      if (!lineas) { salida.set(e.loc, e); continue; }
      for (const x of lineas) {
        const r = Object.assign({}, x.r, { refOta: x.r.refOta || e.refOta, refCm: x.r.refCm || e.refCm });
        // El titular del summary de estancia puede no ser el huésped del otro: se guarda para buscar por él.
        if (e.titularOriginal && e.claveTitular !== r.claveTitular) r.nombreEstancia = e.titularOriginal;
        if (orden > x.orden) Object.assign(r, { estado: e.estado, tipo: e.tipo }); // el estado, del export más reciente
        if (lineas.length === 1) {
          Object.assign(r, { estancia: e.estancia, nochesHab: e.nochesHab });
          if (e.total > 0) r.total = e.total;
          r.precioNoche = r.nochesHab > 0 ? r.total / r.nochesHab : null;
        } else if (e.estancia > 1) r.habitacionesReserva = e.estancia; // cada línea es una habitación
        salida.set(r.loc, r);
      }
    }
    return Array.from(salida.values());
  }

  /** Orden fijo: llegada ↑ → titular (es, sin tildes/mayúsculas) → localizador. */
  function comparar(a, b) {
    if (a.llegada !== b.llegada) return a.llegada < b.llegada ? -1 : 1;
    const t = a.titular.localeCompare(b.titular, 'es', { sensitivity: 'base' });
    if (t !== 0) return t;
    return a.loc < b.loc ? -1 : a.loc > b.loc ? 1 : 0;
  }

  function ordenar(reservas) {
    return reservas.slice().sort(comparar);
  }

  return {
    COLUMNAS, ErrorImportacion, detectarSeparador, parseDelimitado, parseMatriz,
    parseTexto, parseXlsx, tipoArchivo, combinar, ordenar, comparar,
  };
});
