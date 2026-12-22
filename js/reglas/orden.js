/*
 * Turno de noche · Ordenar: por dónde está cada hoja de las llegadas de mañana. Funciones puras.
 *
 * Cómo se llena el carpetero (comprobado con la pila real el 22/12): cada noche se reparte la bandeja hoja a hoja,
 * de arriba (la más nueva) abajo, poniendo cada una delante en su día. Así las noches van en descendente y, dentro
 * de una misma noche, la más antigua queda delante. Las entradas hoy siguen aparte, como en la bandeja (la más
 * nueva arriba), hasta que se guardan. Las hechas a mano puede que no tengan hoja: no se cuentan en el carpetero.
 * Las canceladas siguen en la pila, donde entraron: se cuentan y hay que apartarlas.
 * El orden de entrada lo da el número del localizador de Ulysses (crece con la fecha de creación), así que
 * basta el Listado de Llegadas; las fechas salen de SiteMinder («Booked At») y del summary.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode
    ? { format: require('../format.js'), rules: require('../rules.js'), comun: require('../informes/comun.js'), llegadas: require('./llegadas.js'), cruce: require('./cruce.js') }
    : Object.assign({ llegadas: root.RC.reglas.llegadas, cruce: root.RC.reglas.cruce }, root.RC);
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).reglas = root.RC.reglas || {}).orden = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const c = deps.comun;
  const L = deps.llegadas;
  const X = deps.cruce;
  const rules = deps.rules;

  /** 'WIL/00100300/…' → 100300. Los grupos (GWIL) llevan otra numeración: null. */
  function numero(loc) {
    const m = String(loc || '').match(/^(?!G)[A-Z]{2,4}\/(\d+)/);
    return m ? Number(m[1]) : null;
  }

  const diaAntes = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  };

  /** La noche en que se revisa una entrada: hasta las 3 de la madrugada cuenta como la noche anterior. */
  function noche(momento) {
    if (!momento) return '';
    const dia = momento.slice(0, 10);
    return momento.slice(11, 13) && Number(momento.slice(11, 13)) < 3 ? diaAntes(dia) : dia;
  }

  /** Canales que siempre entran por SiteMinder: si no casan, no es que se hicieran a mano. */
  const POR_SITEMINDER = ['booking', 'expedia', 'hotelbeds', 'corteingles'];

  /** El mismo orden que la hoja Arrivals: por huésped, como lo escribe Ulysses. Las de un mismo nombre, seguidas. */
  const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
    || a.grupo.localeCompare(b.grupo) || (a.cancelada ? 1 : 0) - (b.cancelada ? 1 : 0)
    || (b.momento || '').localeCompare(a.momento || '') || (a.id < b.id ? -1 : 1);

  /**
   * Nombre de SiteMinder («Nora Ejemplo») como lo escribiría Ulysses («Ejemplo, Nora»). Si un acompañante repite
   * una palabra, esa es el apellido; si no, se toma la primera como nombre.
   */
  function apellidoPrimero(nombres) {
    const palabras = String(nombres[0] || '').split(' ').filter(Boolean);
    if (palabras.length < 2) return palabras.join(' ');
    const otros = new Set(nombres.slice(1).flatMap((n) => c.tokensNombre(n)));
    const i = palabras.findIndex((p) => c.tokensNombre(p).some((t) => otros.has(t)));
    const apellidos = i === -1 ? palabras.slice(1) : [palabras[i]];
    return `${apellidos.join(' ')}, ${palabras.filter((p) => !apellidos.includes(p)).join(' ')}`;
  }

  /**
   * @param {{llegadas: Array, summary?: Array, sm?: Array, rooms?: Array, dia: string}} o  dia = fecha de llegada
   * @returns {Array} una hoja por reserva (varias habitaciones = una), también las canceladas; sin orden particular.
   *   «grupo» junta las del mismo huésped y llegada (canceladas y rehechas).
   */
  function hojas(o) {
    const filas = (o.llegadas || []).filter((r) => !o.dia || r.llegada === o.dia);
    const grupos = L.gruposDeLlegadas(filas);

    const todas = X.entradasSM(o.sm, o.rooms);
    const entradas = todas.filter((e) => e.estado !== 'cancelled');
    const exactos = new Map(filas.filter((r) => r.otaRef).map((r) => [r.otaRef, r.locBase]).concat(c.refsDeSummary(o.summary)));
    const smDe = new Map();
    for (const [i, g] of L.emparejar(entradas, grupos, null, exactos)) smDe.set(g.locBase, entradas[i]);

    // Canceladas del día: las de SiteMinder (con su reserva de Ulysses si está en el summary) y las solo de Ulysses.
    const activos = new Set(grupos.map((g) => g.locBase));
    const canceladasSM = todas.filter((e) => e.estado === 'cancelled' && e.llegada === o.dia);
    const canceladasU = L.gruposDeSummary((o.summary || []).filter((r) => rules.esCancelada(r)), o.dia).filter((g) => !activos.has(g.locBase));
    const uDe = new Map(Array.from(L.emparejar(canceladasSM, canceladasU, null, exactos), ([i, g]) => [canceladasSM[i], g]));
    const sueltas = canceladasU.filter((g) => !Array.from(uDe.values()).includes(g));

    const creada = new Map();
    for (const s of o.summary || []) {
      if (!s.creacion) continue;
      const base = c.partirLoc(s.loc).locBase;
      const m = `${s.creacion} ${s.creacionHora || ''}`.trim();
      if (!creada.has(base) || m < creada.get(base)) creada.set(base, m);
    }
    const momentoDe = (locBase) => {
      const e = smDe.get(locBase);
      return (e && e.reservadaEn) || creada.get(locBase) || '';
    };

    // Pares (número, momento) conocidos: sirven para fechar por aproximación las que no traen hora.
    const pares = new Map();
    for (const base of new Set([...creada.keys(), ...smDe.keys()])) {
      const n = numero(base);
      const m = momentoDe(base);
      if (n !== null && m) pares.set(n, m);
    }
    const conocidos = Array.from(pares).sort((a, b) => a[0] - b[0]);
    const corte = o.dia ? diaAntes(o.dia) : '';
    const haySM = entradas.some((e) => e.llegada === o.dia);

    /** Completa una hoja con dónde cae: número, noche y si es de las de hoy. */
    function situar(h, locBase, hora, horaUlysses) {
      let n = numero(locBase);
      let antes = '';
      let despues = '';
      if (!hora && n !== null) {
        for (const [k, m] of conocidos) {
          if (k < n) antes = m;
          else if (k > n) { despues = m; break; }
        }
      }
      // Sin número (grupo, o cancelada que solo está en SiteMinder) pero con hora: se coloca entre las de su hora.
      if (n === null && hora) {
        const previas = conocidos.filter((p) => p[1] <= hora);
        n = previas.length ? previas[previas.length - 1][0] + 0.5 : 0;
      }
      // La noche se sabe por la hora de creación (o la de SiteMinder); sin ella, solo si las vecinas coinciden.
      const suNoche = noche(horaUlysses || hora) || (noche(antes) === noche(despues) ? noche(antes) : '');
      let deHoy = null; // null = no se sabe cuándo entró
      if (corte && suNoche) deHoy = suNoche >= corte;
      else if (corte && noche(antes) >= corte) deHoy = true;
      else if (corte && despues && noche(despues) < corte) deHoy = false;
      return Object.assign(h, { n, momento: hora, antes, despues, noche: suNoche, deHoy });
    }

    const activas = grupos.map((g) => {
      const e = smDe.get(g.locBase);
      const nombre = g.filas[0].huespedOriginal || g.huesped;
      return situar({
        id: g.locBase,
        locs: g.filas.map((r) => r.loc),
        nombre,
        grupo: `${c.claveNombre(nombre)}|${g.llegada}`,
        ref: (e && e.ref) || g.filas[0].otaRef || '',
        llegada: g.llegada,
        salida: g.salida,
        noches: g.filas[0].noches,
        habitaciones: g.habitaciones,
        modificada: (e && e.modificadaEn) || '',
        cancelada: false,
        aMano: haySM && !e && !POR_SITEMINDER.includes(g.canalId),
      }, g.locBase, momentoDe(g.locBase), creada.get(g.locBase));
    });

    const cancelada = (e, g) => {
      const nombre = g ? g.filas[0].titularOriginal || g.huesped : apellidoPrimero(e.nombres);
      const llegada = g ? g.llegada : e.llegada;
      const salida = g ? g.salida : e.salida;
      return situar({
        id: g ? g.locBase : `sm:${e.ref}`,
        locs: g ? g.filas.map((r) => r.loc) : [`sm:${e.ref}`],
        nombre,
        grupo: `${c.claveNombre(nombre)}|${llegada}`,
        ref: e ? e.ref : '',
        llegada,
        salida,
        noches: llegada && salida ? f.diasEntre(llegada, salida) : null,
        habitaciones: 1,
        modificada: '',
        cancelada: (e && e.canceladaEn) || true,
        aMano: haySM && !e && !POR_SITEMINDER.includes(g.canalId),
      }, g ? g.locBase : '', (e && e.reservadaEn) || (g && creada.get(g.locBase)) || '', g && creada.get(g.locBase));
    };
    const out = activas.concat(canceladasSM.map((e) => cancelada(e, uDe.get(e))), sueltas.map((g) => cancelada(null, g)));

    // Con el mismo huésped, el nombre de la que vale (como sale en Arrivals).
    const deGrupo = new Map(activas.map((h) => [h.grupo, h.nombre]));
    for (const h of out) if (h.cancelada && deGrupo.has(h.grupo)) h.nombre = deGrupo.get(h.grupo);
    return out;
  }

  /** La que entró más tarde, primero. */
  const masNueva = (a, b) => b.n - a.n || (b.momento || '').localeCompare(a.momento || '') || porNombre(a, b);

  /** Noches en descendente y, dentro de cada una, la más antigua delante (o la más nueva, si se pide). */
  function porNoches(suyas, nuevaDelante) {
    const bloques = [];
    for (const h of suyas.slice().sort(masNueva)) {
      const ultimo = bloques[bloques.length - 1];
      if (ultimo && h.noche && ultimo[0].noche === h.noche) ultimo.push(h);
      else bloques.push([h]);
    }
    return bloques.flatMap((b) => (nuevaDelante ? b : b.reverse()));
  }

  /** ¿Está en el montón de las de hoy? (o ya dentro de él, si se cambió a mano). */
  const esDeHoy = (h, a) => (h.deHoy === true) !== (a.otro || []).includes(h.id);

  /** ¿Se cuenta esta hoja? Las hechas a mano del carpetero, solo si se dice que están. */
  function cuenta(h, ajustes) {
    const a = ajustes || {};
    if ((a.con || []).includes(h.id)) return true;
    if ((a.sin || []).includes(h.id)) return false;
    return !(h.aMano && !esDeHoy(h, a));
  }

  /**
   * Cómo están los montones ahora, de delante atrás.
   * @param {Array} lista  lo que devuelve hojas()
   * @param {{juntas?: ''|'una'|'monton', nocheNuevaDelante?, vueltaHoy?, vueltaCarpetero?, arribaHoy?, arribaCarpetero?,
   *          arribaJuntas?, otro?: string[], con?: string[], sin?: string[]}} ajustes
   *          juntas: las de hoy ya guardadas, una a una (quedan al revés) o el montón entero delante.
   * @param {Set<string>} fuera  ids ya sacadas (o que no están)
   * @returns {Array<{id: 'hoy'|'carpetero'|'juntas', hojas: Array}>}  las sin número quedan fuera
   */
  function montones(lista, ajustes, fuera) {
    const a = ajustes || {};
    const vuelta = (pila, si) => (si ? pila.slice().reverse() : pila);
    const conSitio = lista.filter((h) => h.n !== null && cuenta(h, a));
    const nuevas = conSitio.filter((h) => esDeHoy(h, a)).sort(masNueva);
    const hoy = vuelta(a.juntas === 'una' ? nuevas.slice().reverse() : nuevas, a.vueltaHoy);
    const carpetero = vuelta(porNoches(conSitio.filter((h) => !esDeHoy(h, a)), a.nocheNuevaDelante), a.vueltaCarpetero);
    // Barajando: la marcada pasa a estar delante y las que iban antes se van detrás, en el mismo orden.
    const cortar = (pila, arriba) => {
      const i = pila.findIndex((h) => h.id === arriba);
      return i > 0 ? pila.slice(i).concat(pila.slice(0, i)) : pila;
    };
    const quedan = (pila) => pila.filter((h) => !(fuera && fuera.has(h.id)));
    if (a.juntas) return [{ id: 'juntas', hojas: quedan(cortar(hoy.concat(carpetero), a.arribaJuntas)) }];
    return [
      { id: 'hoy', hojas: quedan(cortar(hoy, a.arribaHoy)) },
      { id: 'carpetero', hojas: quedan(cortar(carpetero, a.arribaCarpetero)) },
    ];
  }

  const ZONAS = ['principio', 'centro', 'final'];
  const zona = (n, total) => ZONAS[Math.floor(((n - 1) * 3) / total)];

  /**
   * El siguiente huésped por orden alfabético, con todas las hojas que le quedan (la que vale primero) y dónde está
   * cada una: puesto, zona y las hojas de al lado. El puesto cuenta solo las reservas activas; si en ese montón hay
   * canceladas, «conCanceladas» es el puesto aproximado si nadie las ha quitado.
   */
  function siguiente(lista, ajustes, fuera) {
    const quedan = lista.filter((h) => cuenta(h, ajustes) && !(fuera && fuera.has(h.id))).sort(porNombre);
    if (!quedan.length) return null;
    const pilas = montones(lista, ajustes, fuera);
    const sitio = (hoja) => {
      const out = { hoja, monton: null };
      for (const m of pilas) {
        const todas = m.hojas.findIndex((h) => h.id === hoja.id);
        if (todas === -1) continue;
        // Una cancelada solo está en el montón si nadie la ha quitado: su puesto se cuenta con todas.
        const pila = hoja.cancelada ? m.hojas : m.hojas.filter((h) => !h.cancelada);
        const i = pila.findIndex((h) => h.id === hoja.id);
        Object.assign(out, {
          monton: m.id, puesto: i + 1, total: pila.length, zona: zona(i + 1, pila.length),
          delante: pila[i - 1] || null, detras: pila[i + 1] || null,
          conCanceladas: !hoja.cancelada && todas !== i ? { puesto: todas + 1, total: m.hojas.length } : null,
        });
        // Una modificación puede haberse vuelto a guardar delante ese día: segundo sitio donde mirar.
        if (hoja.modificada) {
          const j = pila.filter((h) => h.id !== hoja.id && h.noche > noche(hoja.modificada)).length;
          if (j !== i) out.puestoSiModificada = j + 1;
        }
      }
      return out;
    };
    const grupo = quedan[0].grupo;
    const despues = [];
    for (const h of quedan) {
      if (h.grupo === grupo || despues.some((x) => x.grupo === h.grupo)) continue;
      despues.push(h);
      if (despues.length === 3) break;
    }
    return Object.assign(sitio(quedan[0]), { hojas: quedan.filter((h) => h.grupo === grupo).map(sitio), despues });
  }

  return { numero, noche, apellidoPrimero, hojas, cuenta, montones, siguiente, porNombre, zona };
});
