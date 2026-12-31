/*
 * Turno de noche · Reglas del Room rack (§5): lo que hay que escribir en cada welcome. Funciones puras.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode
    ? { format: require('../format.js'), config: require('../config.js'), comun: require('../informes/comun.js'), pagos: require('./pagos.js') }
    : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).reglas = root.RC.reglas || {}).roomrack = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const CONFIG = deps.config;
  const c = deps.comun;
  const P = deps.pagos;

  /** Día de referencia del In House: la salida más temprana (el «hoy» del turno que acaba). */
  function diaReferencia(filas) {
    const s = filas.map((r) => r.salida).filter(Boolean).sort();
    return s[0] || null;
  }

  /** «Sale hoy» / «Sale mañana» / «Quedan N noches» respecto al día de referencia. */
  function salidaRelativa(r, dia) {
    if (!r.salida || !dia) return { texto: '', noches: null, clase: '' };
    const n = f.diasEntre(dia, r.salida);
    if (n <= 0) return { texto: 'Sale hoy', noches: 0, clase: 'hoy' };
    if (n === 1) return { texto: 'Sale mañana', noches: 1, clase: 'manana' };
    return { texto: `Quedan ${n} noches`, noches: n, clase: '' };
  }

  /**
   * Noches que llevaba la habitación al empezar el turno (0 = entró ese día) y nivel de brillo:
   * 0 el más fuerte … 3 muy leve; null a partir de la cuarta noche (se da por revisada).
   */
  function recencia(r, dia) {
    if (!r.llegada || !dia) return { noches: null, nivel: null, entroHoy: false };
    const noches = Math.max(0, f.diasEntre(r.llegada, dia));
    return { noches, nivel: noches <= 3 ? noches : null, entroHoy: noches === 0 };
  }

  /** Números de habitación que se mencionan en las observaciones («502 Y 505», «601 Y 602 / 2 ROOMS»). */
  function habitacionesMencionadas(texto) {
    return Array.from(new Set((String(texto || '').match(/\b\d{3}\b/g) || [])));
  }
  const RE_PRINCIPAL = /primary traveler:\s*([^.\n]+)/i;
  const RE_MULTI = /multi-room booking|(\d+) of (\d+) rooms|\b\d\s*rooms\b/i;

  /** Agrupa habitaciones enlazadas (union-find): mismo localizador base, mismo «Primary traveler», o se citan en las observaciones. */
  function grupos(filas) {
    const padre = new Map(filas.map((r) => [r.habitacion, r.habitacion]));
    const raiz = (x) => { while (padre.get(x) !== x) x = padre.get(x); return x; };
    const unir = (a, b) => { if (padre.has(a) && padre.has(b)) padre.set(raiz(a), raiz(b)); };
    const motivo = new Map();
    const anotar = (h, m) => { if (!motivo.has(h)) motivo.set(h, new Set()); motivo.get(h).add(m); };
    const porClave = (clave, m) => {
      const mapa = new Map();
      for (const r of filas) {
        const k = clave(r);
        if (!k) continue;
        if (!mapa.has(k)) mapa.set(k, []);
        mapa.get(k).push(r);
      }
      for (const lista of mapa.values()) {
        if (lista.length < 2) continue;
        for (const r of lista) { unir(lista[0].habitacion, r.habitacion); anotar(r.habitacion, m); }
      }
    };
    porClave((r) => r.locBase, 'mismo localizador');
    porClave((r) => { const m = String(r.nota2 || '').match(RE_PRINCIPAL); return m ? c.claveNombre(m[1]) : null; }, 'misma reserva multi-habitación');
    for (const r of filas) {
      for (const h of habitacionesMencionadas(r.obs)) {
        if (h !== r.habitacion && padre.has(h)) { unir(r.habitacion, h); anotar(r.habitacion, 'citada en observaciones'); anotar(h, 'citada en observaciones'); }
      }
    }
    const out = new Map();
    for (const r of filas) {
      const g = filas.filter((x) => x.habitacion !== r.habitacion && raiz(x.habitacion) === raiz(r.habitacion)).map((x) => x.habitacion);
      out.set(r.habitacion, { enlazadas: g, motivos: Array.from(motivo.get(r.habitacion) || []) });
    }
    return out;
  }

  /** Pendiente de cada fila: Listado de Salidas (por localizador) o, si no, balance del summary (por localizador base). */
  function pendientes(filas, salidas, summary) {
    const porLoc = new Map((salidas || []).map((s) => [s.loc, s.pendiente]));
    const porBase = new Map((summary || []).map((s) => [s.loc, s.balance]));
    const out = new Map();
    for (const r of filas) {
      if (porLoc.has(r.loc)) out.set(r.loc, { valor: porLoc.get(r.loc), fuente: 'Salidas' });
      else if (porBase.has(r.locBase)) out.set(r.loc, { valor: porBase.get(r.locBase), fuente: 'summary' });
    }
    return out;
  }

  // Una reserva puede tener varios ocupantes y tarifas. Solo se usa una
  // referencia activa con las mismas fechas y una política inequívoca.
  function tarifaBooking(r, filas, o) {
    const grupo = filas.filter((x) => x.locBase === r.locBase && x.llegada === r.llegada && x.salida === r.salida);
    const misma = (x) => x.loc === r.loc || x.loc === r.locBase;
    const resumen = (o.summary || []).filter(misma);
    const llegadas = (o.llegadas || []).filter((x) => x.loc === r.loc);
    const refs = new Set([r.otaRef, ...(o.salidas || []).filter(misma).map((x) => x.otaRef),
      ...llegadas.map((x) => x.otaRef), ...resumen.flatMap((x) => [x.refOta, x.refCm])].filter(Boolean));
    const activas = (o.rooms || []).filter((h) => h.ref && h.canalId === 'booking' && h.estado !== 'cancelled'
      && !h.canceladaEn && r.llegada && r.salida && h.llegada === r.llegada && h.salida === r.salida);
    const candidatos = activas.filter((h) => refs.size ? refs.has(h.ref) : grupo.some((x) =>
      (h.huespedes || []).some((n) => new Set(c.tokensNombre(n)).size >= 2 && new Set(x.tokens).size >= 2 && c.parecidoNombre(n, x.tokens) === 1)));
    const ids = new Set(candidatos.map((h) => h.ref));
    const datos = [];
    if (ids.size === 1) {
      const tarifas = activas.filter((h) => ids.has(h.ref)).map((h) => P.politica(h.habitacion));
      if (tarifas.every((v) => v !== null && v === tarifas[0])) datos.push({ nr: tarifas[0], fuente: 'SiteMinder' });
      else if (new Set(tarifas).size > 1) return { nr: null, fuente: 'Varias tarifas en SiteMinder' };
    }
    for (const x of resumen) {
      const t = P.reembolso({ tarifa: x.codigoTarifa });
      if (t.noRef !== null) datos.push({ nr: t.noRef, fuente: 'Summary de Ulysses' });
    }
    for (const x of [r, ...llegadas]) {
      if (x.tarifa?.conocida) datos.push({ nr: !!x.tarifa.noRef, fuente: 'Tarifa de Ulysses' });
      const nota = P.politica(x.nota2);
      if (P.RE.noRef.test(f.clave(x.nota1 || ''))) datos.push({ nr: true, fuente: 'Nota del canal' });
      if (nota !== null) datos.push({ nr: nota, fuente: 'Notas de Ulysses' });
    }
    if (datos.some((d) => d.nr !== datos[0].nr)) return { nr: null, fuente: 'Tarifas contradictorias' };
    return datos[0] || { nr: null, fuente: 'Sin tarifa inequívoca' };
  }

  /**
   * Una tarjeta por habitación ocupada, ordenadas por número.
   * @param {Array} filas  In House
   * @param {{salidas?, summary?, dia?, config?}} opciones
   */
  function analizar(filas, opciones) {
    const o = opciones || {};
    const cfg = o.config || CONFIG;
    const dia = o.dia || diaReferencia(filas);
    const pend = pendientes(filas, o.salidas, o.summary);
    const enlaces = grupos(filas);
    const porNombre = new Map();
    for (const r of filas) {
      if (!porNombre.has(r.claveNombre)) porNombre.set(r.claveNombre, []);
      porNombre.get(r.claveNombre).push(r);
    }
    return filas.slice().sort(c.compararHabitacion).map((r0) => {
      const p = pend.get(r0.loc);
      const r = Object.assign({}, r0, { pendiente: p ? p.valor : null });
      if (r.canal.id === 'booking') r.tarifaBooking = tarifaBooking(r, filas, o);
      const fija = (cfg.HABITACIONES_FIJAS || []).includes(String(r.habitacion));
      const pago = fija ? { texto: 'Fijo', nivel: 'gris', motivos: ['Huésped fijo'], contradictorias: false, alternativas: [], avisos: [], pista: '' } : P.formaPago(r, cfg);
      const credito = P.credito(r, cfg);
      const avisos = pago.avisos.slice();
      if (r.tarifaBooking?.nr === null) avisos.push({ nivel: 'ambar', id: 'tarifaBooking', texto: r.tarifaBooking.fuente + '. Comprueba la tarifa en Booking antes de facturar.' });
      const e = enlaces.get(r.habitacion);
      const multi = String(r.nota2 || '').match(RE_MULTI);
      if (e.enlazadas.length) {
        avisos.push({ nivel: 'ambar', id: 'multi', texto: `Reserva de varias habitaciones con ${e.enlazadas.join(', ')}` });
      } else if (multi) {
        avisos.push({ nivel: 'ambar', id: 'multi', texto: 'Reserva de varias habitaciones (la otra no está en el In House)' });
      }
      const mismos = (porNombre.get(r.claveNombre) || []).filter((x) => x.habitacion !== r.habitacion && x.locBase !== r.locBase);
      if (r.claveNombre && mismos.length) {
        avisos.push({ nivel: 'ambar', id: 'mismoHuesped', texto: `Mismo huésped en ${mismos.map((x) => x.habitacion).join(', ')}` });
      }
      if (cfg.AVISO_MODIFICAR_FECHAS.test(f.clave(r.obs))) {
        avisos.push({ nivel: 'ambar', id: 'fechas', texto: 'Han pedido modificar fechas: comprobar en Ulysses' });
      }
      if (!fija && pago.texto === 'P.D' && p && p.valor > 0.004) {
        avisos.unshift({ nivel: 'rojo', id: 'pendiente', texto: `P.D con ${f.moneda(p.valor)} pendiente` });
      }
      if (!fija && pago.texto === '?') avisos.push({ nivel: 'ambar', id: 'pagoDesconocido', texto: pago.pista || 'Revisar forma de pago' });
      const salida = salidaRelativa(r, dia);
      return {
        r, pago, credito,
        noRef: P.noRef(r),
        desayuno: P.desayuno(r),
        // Solo se gira la reserva física de los créditos (Hotelbeds, Expedia, El Corte Inglés) que salen mañana.
        girar: !!credito && salida.noches === 1,
        salida,
        // Cuanto más reciente la entrada, más probable que esté mal en Ulysses (ver recencia()).
        ...recencia(r, dia),
        pendiente: p || null,
        peticiones: P.peticiones(r, cfg),
        enlazadas: e.enlazadas,
        avisos,
      };
    });
  }

  return { tarifaBooking, diaReferencia, salidaRelativa, recencia, habitacionesMencionadas, grupos, pendientes, analizar };
});
