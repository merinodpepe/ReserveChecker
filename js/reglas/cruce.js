/*
 * Turno de noche · Cruce del summary de reservas (Ulysses) con SiteMinder. Funciones puras.
 *
 * Es un EXTRA: no cambia las alertas de ReserveChecker. Busca lo que no coincide entre los dos sistemas:
 * reservas que están en uno y no en el otro, precio, fechas, canal, nombre, nº de habitaciones, tipo de habitación,
 * personas, desayuno y cancelaciones/modificaciones. Todo lo dudoso sale en ámbar; en rojo solo lo que casi seguro es un fallo.
 *
 * Entradas: summary (reservas de Ulysses ya leídas), sm (filas del reservations_summary_report: precio y estado),
 * rooms (filas del reservations_room_stays_report: una por habitación). Vale con uno solo de los dos informes de SiteMinder.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode
    ? { format: require('../format.js'), config: require('../config.js'), comun: require('../informes/comun.js'), rules: require('../rules.js'), pagos: require('./pagos.js') }
    : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).reglas = root.RC.reglas || {}).cruce = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const CONFIG = deps.config;
  const c = deps.comun;
  const rules = deps.rules;

  const OTAS = ['booking', 'expedia', 'hotelbeds', 'corteingles'];

  // ------------------------------------------------------------------ preparación

  /** Tipo de habitación de Ulysses según el texto de SiteMinder (null si no se sabe). */
  function tipoDeTexto(texto, cfg) {
    for (const [re, tipo] of (cfg || CONFIG).HABITACIONES_SM) if (re.test(texto)) return tipo;
    return null;
  }

  /** Summary → un grupo por localizador base (varias habitaciones = una reserva). */
  function gruposDeSummary(reservas) {
    const mapa = new Map();
    for (const r of reservas) {
      const base = c.partirLoc(r.loc).locBase;
      if (!mapa.has(base)) {
        mapa.set(base, {
          locBase: base, huesped: r.titular, tokens: c.tokensNombre(r.titularOriginal), llegada: r.llegada, salida: r.salida,
          canal: r.canal, canalId: r.canal.id, total: 0, habitaciones: 0, adultos: 0, ninos: 0, tipos: [], desayuno: false,
          activa: false, filas: [],
        });
      }
      const g = mapa.get(base);
      g.total = c.redondear(g.total + r.total);
      g.habitaciones += r.estancia;
      g.adultos += r.adultos;
      g.ninos += r.ninos;
      for (let i = 0; i < r.estancia; i++) g.tipos.push(r.tipoHab);
      if (r.desayuno) g.desayuno = true;
      if (!rules.esCancelada(r)) g.activa = true;
      g.filas.push(r);
    }
    return Array.from(mapa.values());
  }

  /** Une los dos informes de SiteMinder por referencia → una entrada por reserva. */
  function entradasSM(sm, rooms) {
    const porRef = new Map();
    for (const r of rooms || []) {
      if (!porRef.has(r.ref)) porRef.set(r.ref, []);
      porRef.get(r.ref).push(r);
    }
    const out = [];
    const vistos = new Set();
    const nueva = (base, hab) => {
      const nombres = base ? base.nombres : Array.from(new Set(hab.flatMap((h) => h.huespedes)));
      const h0 = hab[0];
      const e = {
        ref: base ? base.ref : h0.ref,
        nombres,
        titular: nombres[0] || '',
        llegada: base ? base.llegada : h0.llegada,
        salida: base ? base.salida : h0.salida,
        canalSM: base ? base.canalSM : h0.canalSM,
        canalId: base ? base.canalId : h0.canalId,
        total: base ? base.total : null, // sin el summary de SiteMinder no hay precio
        estado: base ? base.estado : (hab.every((h) => h.estado === 'cancelled') ? 'cancelled' : hab.some((h) => h.estado === 'modified') ? 'modified' : 'booked'),
        habitaciones: hab,
        reservadaEn: hab.map((h) => h.reservadaEn).filter(Boolean).sort()[0] || '',
        modificadaEn: hab.map((h) => h.modificadaEn).filter(Boolean).sort().pop() || '',
        canceladaEn: hab.map((h) => h.canceladaEn).filter(Boolean).sort().pop() || '',
      };
      e.parcial = base ? !!base.parcial : hab.every((h) => h.parcial);
      if (hab.length) {
        e.tipos = hab.map((h) => tipoDeTexto(h.habitacion));
        e.adultos = hab.reduce((s, h) => s + h.adultos, 0);
        e.ninos = hab.reduce((s, h) => s + h.ninos, 0);
        e.desayuno = hab.some((h) => CONFIG.SM_TARIFA.desayuno.test(h.habitacion));
        if (e.canalId === 'booking') {
          const tarifas = hab.filter((h) => !h.canceladaEn && h.estado !== 'cancelled').map((h) => deps.pagos.politica(h.habitacion));
          e.noReembolsable = tarifas.length && tarifas.every((v) => v === tarifas[0]) ? tarifas[0] : null;
        } else e.noReembolsable = hab.some((h) => CONFIG.SM_TARIFA.noReembolsable.test(h.habitacion));
      }
      return e;
    };
    for (const s of sm || []) {
      if (vistos.has(s.ref)) continue;
      vistos.add(s.ref);
      out.push(nueva(s, porRef.get(s.ref) || []));
    }
    for (const [ref, hab] of porRef) if (!vistos.has(ref)) { vistos.add(ref); out.push(nueva(null, hab)); }
    return out;
  }

  // ------------------------------------------------------------------ emparejado

  function mejorNombre(e, g) {
    let n = 0;
    for (const x of e.nombres.length ? e.nombres : [e.titular]) n = Math.max(n, c.parecidoNombre(x, g.tokens));
    return n;
  }

  /**
   * Puntuación de un emparejamiento o -1. A diferencia de la comparación de llegadas, aquí las fechas pueden NO
   * coincidir (justo lo que se quiere detectar), pero hace falta algo más que el nombre: llegada, salida o precio.
   */
  function puntuar(e, g, cfg) {
    const nombre = mejorNombre(e, g);
    const lle = e.llegada === g.llegada;
    const sal = e.salida === g.salida;
    const precioOk = e.total !== null && Math.abs(e.total - g.total) <= cfg.TOLERANCIA_PRECIO;
    if (!(nombre >= 0.999 || (nombre >= 0.5 && lle && sal))) return -1;
    if (!(lle || sal || precioOk)) return -1;
    return nombre * 4 + (lle ? 3 : 0) + (sal ? 2 : 0) + (e.canalId === g.canalId ? 1 : 0) + (precioOk ? 2 : 0) + (g.activa ? 0.5 : 0);
  }

  function emparejar(entradas, grupos, cfg, exactos) {
    const usados = new Set();
    const res = new Map();
    entradas.forEach((e, i) => {
      const base = exactos && exactos.get(e.ref);
      const g = base && grupos.find((x) => x.locBase === base && !usados.has(x));
      if (g) { res.set(i, g); usados.add(g); }
    });
    const pares = [];
    entradas.forEach((e, i) => {
      if (res.has(i)) return;
      for (const g of grupos) if (!usados.has(g)) { const p = puntuar(e, g, cfg); if (p >= 0) pares.push([p, i, g]); }
    });
    pares.sort((a, b) => b[0] - a[0]);
    for (const [, i, g] of pares) {
      if (res.has(i) || usados.has(g)) continue;
      res.set(i, g);
      usados.add(g);
    }
    return res;
  }

  // ------------------------------------------------------------------ comparación de un par

  const hora = (momento) => (momento ? momento.slice(11, 16) : '');
  const multiconjunto = (lista) => lista.map((t) => f.clave(t)).sort().join('|');

  function comparar(e, g, cfg) {
    const avisos = [];
    const add = (nivel, id, texto) => avisos.push({ nivel, id, texto });
    const fl = (iso) => (iso ? f.fechaCorta(iso) : '—');

    if (e.estado === 'cancelled' && g.activa) add('rojo', 'cancelada', 'Cancelada en SiteMinder pero sigue activa en Ulysses');
    if (e.estado !== 'cancelled' && !g.activa) add('rojo', 'activa-sm', 'Cancelada en Ulysses pero activa en SiteMinder');
    if (e.estado === 'modified') add('ambar', 'modificada', `Modificada en SiteMinder${e.modificadaEn ? ` (${hora(e.modificadaEn)})` : ''}: revisar el cambio`);

    if (e.llegada !== g.llegada || e.salida !== g.salida) {
      add('rojo', 'fechas', `Fechas distintas: SiteMinder ${fl(e.llegada)} → ${fl(e.salida)} · Ulysses ${fl(g.llegada)} → ${fl(g.salida)}`);
    }

    if (e.total !== null) {
      const dif = c.redondear(e.total - g.total);
      if (Math.abs(dif) > cfg.TOLERANCIA_PRECIO) {
        if (e.canalId === 'hotelbeds' && Math.abs(c.redondear(e.total * cfg.HOTELBEDS.factor) - g.total) <= cfg.TOLERANCIA_PRECIO) {
          add('ambar', 'precio', `Hotelbeds: ${f.moneda(g.total)} en Ulysses = ${f.moneda(e.total)} con el 18 % de descuento`);
        } else {
          add('rojo', 'precio', `Precio distinto: SiteMinder ${f.moneda(e.total)} · Ulysses ${f.moneda(g.total)} (${dif > 0 ? '+' : ''}${f.moneda(dif)})`);
        }
      } else if (e.canalId === 'hotelbeds') {
        add('ambar', 'hotelbeds', cfg.HOTELBEDS.aviso[0].toUpperCase() + cfg.HOTELBEDS.aviso.slice(1));
      }
    }

    if (e.canalId !== g.canalId) add('ambar', 'canal', `Canal distinto: SiteMinder ${e.canalSM || '—'} · Ulysses ${g.canal.etiqueta}`);

    if (mejorNombre(e, g) < 0.999) add('ambar', 'nombre', `Nombre distinto: SiteMinder «${e.nombres.join(', ') || e.titular}» · Ulysses «${g.huesped}»`);

    if (e.habitaciones && e.habitaciones.length) {
      if (e.habitaciones.length !== g.habitaciones) {
        add('rojo', 'habitaciones', `Nº de habitaciones: SiteMinder ${e.habitaciones.length} · Ulysses ${g.habitaciones}`);
      } else if (!e.tipos.includes(null) && multiconjunto(e.tipos) !== multiconjunto(g.tipos)) {
        add('ambar', 'tipo', `Tipo de habitación: SiteMinder «${e.habitaciones.map((h) => h.habitacion).join(' / ')}» · Ulysses ${g.tipos.join(', ')}`);
      }
      if (e.adultos !== g.adultos || e.ninos !== g.ninos) {
        add('ambar', 'personas', `Personas: SiteMinder ${e.adultos} adultos + ${e.ninos} niños · Ulysses ${g.adultos} + ${g.ninos}`);
      }
      if (cfg.SM_TARIFA.canalesDesayuno.includes(e.canalId) && e.desayuno !== g.desayuno) {
        add('ambar', 'desayuno', e.desayuno
          ? 'Desayuno: SiteMinder lo incluye y Ulysses no'
          : 'Desayuno: Ulysses lo incluye y la tarifa de SiteMinder no lo indica');
      }
    }
    return avisos;
  }

  const nivelDe = (avisos) => (avisos.some((a) => a.nivel === 'rojo') ? 'rojo' : avisos.length ? 'ambar' : 'verde');

  // ------------------------------------------------------------------ cruce completo

  /**
   * @param {Array} summary  reservas de Ulysses (parser)
   * @param {{sm?: Array, rooms?: Array, salidas?: Array, config?}} o
   * @returns {{hay, porLoc: Map, items, soloSM, soloUlysses, resumen}}
   */
  function cruzar(summary, o) {
    const op = o || {};
    const cfg = op.config || CONFIG;
    const vacio = { hay: false, fuentes: { sm: false, rooms: false }, porLoc: new Map(), items: [], soloSM: [], soloUlysses: [], resumen: { coinciden: 0, conDiferencias: 0, rojos: 0, soloSM: 0, soloUlysses: 0 } };
    vacio.fuentes = { sm: (op.sm || []).length > 0, rooms: (op.rooms || []).length > 0 };
    const entradas = entradasSM(op.sm, op.rooms);
    if (!entradas.length || !(summary || []).length) return vacio;

    const grupos = gruposDeSummary(summary);
    const exactos = new Map((op.salidas || []).filter((s) => s.otaRef).map((s) => [s.otaRef, s.locBase]).concat(c.refsDeSummary(summary)));
    const par = emparejar(entradas, grupos, cfg, exactos);
    const usados = new Set(par.values());

    const items = [];
    const porLoc = new Map();
    entradas.forEach((e, i) => {
      const g = par.get(i);
      if (!g) return;
      const avisos = comparar(e, g, cfg);
      const chips = [];
      if (e.noReembolsable) chips.push({ texto: 'No ref', clase: 'noref' });
      if (e.desayuno) chips.push({ texto: 'Des+', clase: 'desayuno' });
      const item = { ref: e.ref, e, g, avisos, chips, nivel: nivelDe(avisos) };
      items.push(item);
      porLoc.set(g.locBase, item);
    });

    // Ventana del summary (por fecha/hora de creación) para saber si lo que falta es normal.
    const creaciones = summary.filter((r) => r.creacion).map((r) => `${r.creacion} ${r.creacionHora || '00:00'}`).sort();
    const primera = creaciones[0] || '';
    const ultima = creaciones[creaciones.length - 1] || '';

    const soloSM = [];
    entradas.forEach((e, i) => {
      if (par.has(i)) return;
      if (e.estado === 'cancelled') { // sin reserva en Ulysses es lo normal, pero se enseña para que conste
        soloSM.push({ e, ref: e.ref, nivel: 'gris', cancelada: true, texto: `Cancelada en SiteMinder${e.canceladaEn ? ` el ${f.fechaCorta(e.canceladaEn.slice(0, 10))}` : ''}: no está en Ulysses, es lo normal` });
        return;
      }
      let nivel = 'ambar';
      let texto = 'No aparece en el summary de Ulysses';
      if (e.reservadaEn) {
        if (e.reservadaEn.slice(0, 10) < primera.slice(0, 10)) { nivel = 'gris'; texto = `Reservada el ${f.fechaCorta(e.reservadaEn.slice(0, 10))}, antes del periodo del summary: es normal que no salga`; }
        else if (e.reservadaEn > ultima) { nivel = 'ambar'; texto = `Reservada a las ${hora(e.reservadaEn)}, después de la última reserva del summary (${hora(ultima)}): el summary se exportó antes`; }
        else { nivel = 'rojo'; texto = `Reservada el ${f.fechaCorta(e.reservadaEn.slice(0, 10))} a las ${hora(e.reservadaEn)} y no está en el summary de Ulysses`; }
      }
      const otra = grupos.find((g) => !usados.has(g) && mejorNombre(e, g) >= 0.999);
      if (otra && nivel !== 'gris') texto += ` · ¿es ${otra.locBase}? Mismo nombre con otras fechas o precio`;
      // Si además falta en las Llegadas de ese día, ya no es «normal» por antigua que sea.
      if (op.faltan && op.faltan.has(e.ref)) { nivel = 'rojo'; texto = 'Tampoco está en las Llegadas de Ulysses de ese día, y SiteMinder no la da por cancelada'; }
      soloSM.push({ e, ref: e.ref, nivel, texto });
    });

    // En el summary y no en SiteMinder: solo cuenta si es un canal que pasa por SiteMinder y cae en las fechas del informe.
    const llegadasSM = entradas.map((e) => e.llegada).filter(Boolean).sort();
    const desde = llegadasSM[0] || '';
    const hasta = llegadasSM[llegadasSM.length - 1] || '';
    const soloUlysses = [];
    for (const g of grupos) {
      if (usados.has(g)) continue;
      if (!g.activa) { soloUlysses.push({ g, nivel: 'gris', cancelada: true, texto: 'Cancelada en Ulysses y no sale en SiteMinder' }); continue; }
      let nivel = 'ambar';
      let texto = 'No aparece en SiteMinder';
      if (!OTAS.includes(g.canalId) && g.canalId !== 'directo') { nivel = 'gris'; texto = `${g.canal.etiqueta}: no pasa por SiteMinder`; }
      else if (g.canalId === 'directo') { nivel = 'gris'; texto = 'Directo: no suele pasar por SiteMinder'; }
      else if (g.llegada < desde || g.llegada > hasta) { nivel = 'gris'; texto = 'Fuera de las fechas de llegada del informe de SiteMinder'; }
      soloUlysses.push({ g, nivel, texto });
    }

    return {
      hay: true,
      fuentes: { sm: (op.sm || []).length > 0, rooms: (op.rooms || []).length > 0 },
      porLoc,
      items,
      soloSM,
      soloUlysses,
      resumen: {
        coinciden: items.filter((x) => x.nivel === 'verde').length,
        conDiferencias: items.filter((x) => x.nivel !== 'verde').length,
        rojos: items.filter((x) => x.nivel === 'rojo').length + soloSM.filter((x) => x.nivel === 'rojo').length,
        ambar: items.filter((x) => x.nivel === 'ambar').length + soloSM.filter((x) => x.nivel === 'ambar').length + soloUlysses.filter((x) => x.nivel === 'ambar').length,
        soloSM: soloSM.filter((x) => x.nivel !== 'gris').length,
        soloUlysses: soloUlysses.filter((x) => x.nivel !== 'gris').length,
      },
    };
  }

  return { cruzar, comparar, tipoDeTexto, entradasSM, gruposDeSummary };
});
