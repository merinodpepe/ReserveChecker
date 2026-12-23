/*
 * Turno de noche · Una reserva puede estar apuntada con más de un nombre (apellido y nombre girados, titular y
 * huésped, Ulysses y SiteMinder). Aquí salen las otras formas y en qué otra letra podría estar la hoja. Funciones puras.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode
    ? { format: require('../format.js'), comun: require('../informes/comun.js'), orden: require('./orden.js') }
    : Object.assign({ orden: root.RC.reglas.orden }, root.RC);
  const api = factory(deps);
  if (isNode) module.exports = api;
  else ((root.RC = root.RC || {}).reglas = root.RC.reglas || {}).nombres = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const c = deps.comun;
  const O = deps.orden;

  const limpio = (n) => String(n || '').replace(/\s+/g, ' ').trim();
  const partes = (n) => limpio(n).split(',').map((p) => p.trim()).filter(Boolean);
  const inicial = (n) => f.clave(n).charAt(0).toUpperCase();

  // Nadie se llama «Unknown»: es un hueco que algún canal o programa rellena así.
  const HUECO = /(^|[^\p{L}])(?:unknown|unknow|unkown|desconocido)(?!\p{L})/giu;
  const tieneHueco = (n) => !limpio(n) || limpio(n).search(HUECO) !== -1;
  /** El nombre sin los huecos: «Unknown, Perez» → «Perez»; «Unknown Unknown» → ''. */
  const sinHueco = (n) => partes(limpio(n).replace(HUECO, '$1')).map(limpio).filter(Boolean).join(', ');
  const unicos = (lista) => Array.from(new Set(lista));
  const alFinal = (n) => { const p = partes(n); return p.length > 1 ? `${p[1]} ${p[0]}` : limpio(n); };

  /**
   * Con un nombre con huecos, cuál poner: el primero de verdad que contenga lo que se sabía; si no se sabía nada,
   * el primero; si no hay ninguno, lo que quede (o lo que traía).
   */
  function elegir(crudo, candidatos) {
    const resto = c.tokensNombre(sinHueco(crudo));
    const bueno = resto.length ? candidatos.find((n) => { const t = c.tokensNombre(n); return resto.every((x) => t.includes(x)); }) : candidatos[0];
    return bueno || sinHueco(crudo) || limpio(crudo);
  }

  /** Cambia unos campos de una fila guardando los originales, para rehacerlo cuando se suba otro informe. */
  function cambiar(fila, campos) {
    fila.crudo = {};
    for (const k of Object.keys(campos)) { fila.crudo[k] = fila[k]; fila[k] = campos[k]; }
  }
  const restaurar = (fila) => { if (fila.crudo) { Object.assign(fila, fila.crudo); delete fila.crudo; } };

  /**
   * Donde un informe trae «Unknown» (o nada) y otro sabe el nombre, ese pasa a ser el nombre de la reserva en toda la
   * web. Cambia las filas que recibe; se puede volver a llamar al añadir informes.
   * @param {{summary?: object[], listados?: object[], sm?: object[], rooms?: object[]}} d
   *   summary = reservas de Ulysses; listados = filas de Llegadas, Salidas, In House…; sm y rooms = SiteMinder.
   */
  function ponerReales(d) {
    const summary = d.summary || [];
    const listados = d.listados || [];
    const sm = d.sm || [];
    const rooms = d.rooms || [];
    [summary, listados, sm, rooms].forEach((l) => l.forEach(restaurar));

    const base = (loc) => (loc ? c.partirLoc(loc).locBase : '');
    const anotar = (mapa, k, valores) => {
      const v = valores.filter((x) => x && !tieneHueco(x));
      if (k && v.length) mapa.set(k, unicos((mapa.get(k) || []).concat(v)));
    };
    const deUlysses = new Map(); // localizador base → nombres «Apellidos, Nombre»
    const refs = new Map(); // localizador base → referencias del canal
    const deSM = new Map(); // referencia → nombres «Nombre Apellidos»
    for (const r of summary) {
      anotar(deUlysses, base(r.loc), [r.titularOriginal, r.nombreEstancia].concat(r.otrosNombres || []));
      for (const ref of [r.refOta, r.refCm]) if (ref) refs.set(base(r.loc), unicos((refs.get(base(r.loc)) || []).concat(ref)));
    }
    for (const r of listados) {
      anotar(deUlysses, base(r.loc), [r.huespedOriginal]);
      if (r.otaRef) refs.set(base(r.loc), unicos((refs.get(base(r.loc)) || []).concat(r.otaRef)));
    }
    for (const s of sm) anotar(deSM, s.ref, s.nombres || []);
    for (const r of rooms) anotar(deSM, r.ref, r.huespedes || []);
    const porRef = new Map(); // referencia → nombres de Ulysses
    for (const [b, lista] of refs) for (const ref of lista) anotar(porRef, ref, deUlysses.get(b) || []);

    const candidatos = (loc) => {
      const b = base(loc);
      const delCanal = (refs.get(b) || []).flatMap((ref) => {
        const n = deSM.get(ref);
        return n ? [O.apellidoPrimero(n)].concat(n.slice(1)) : [];
      });
      return (deUlysses.get(b) || []).concat(delCanal);
    };
    for (const r of summary) {
      if (!tieneHueco(r.titularOriginal)) continue;
      const nombre = elegir(r.titularOriginal, candidatos(r.loc));
      if (nombre === limpio(r.titularOriginal)) continue;
      cambiar(r, { titularOriginal: nombre, titular: f.normalizarNombre(nombre), claveTitular: f.clave(nombre) });
    }
    for (const r of listados) {
      if (!tieneHueco(r.huespedOriginal)) continue;
      const nombre = elegir(r.huespedOriginal, candidatos(r.loc));
      if (nombre === limpio(r.huespedOriginal)) continue;
      const campos = { huespedOriginal: nombre };
      if (r.huesped !== undefined) Object.assign(campos, { huesped: f.normalizarNombre(nombre), tokens: c.tokensNombre(nombre), claveNombre: c.claveNombre(nombre) });
      cambiar(r, campos);
    }

    /** La lista de huéspedes de SiteMinder sin huecos; si no queda ninguno, lo que diga Ulysses. */
    const huespedes = (ref, lista) => {
      const buenos = lista.filter((n) => !tieneHueco(n));
      if (buenos.length) return buenos;
      const otros = (deSM.get(ref) || []).concat((porRef.get(ref) || []).map(alFinal));
      return unicos(lista.map((n) => elegir(n, otros))).filter(Boolean);
    };
    for (const s of sm) {
      if (!(s.nombres || []).some(tieneHueco)) continue;
      const nombres = huespedes(s.ref, s.nombres);
      cambiar(s, { nombres, titular: nombres[0] || s.titular, tokens: c.tokensNombre(nombres[0] || '') });
    }
    for (const r of rooms) {
      if ((r.huespedes || []).some(tieneHueco)) cambiar(r, { huespedes: huespedes(r.ref, r.huespedes) });
    }
  }

  /** Apellido y nombre cambiados de sitio; '' si solo hay una palabra. */
  function girado(nombre) {
    const p = partes(nombre);
    if (p.length > 1) return `${p[1]}, ${p[0]}`;
    const palabras = limpio(p[0]).split(' ');
    return palabras.length > 1 ? `${palabras.slice(1).join(' ')}, ${palabras[0]}` : '';
  }

  /** ¿No está claro cuál es el apellido? Sin coma, o SiteMinder (nombre y apellidos) empieza por el «apellido». */
  function dudoso(nombre, sm) {
    const p = partes(nombre);
    if (p.length < 2) return limpio(nombre).includes(' ');
    const [apellido] = c.tokensNombre(p[0]);
    const [pila] = c.tokensNombre(p[1]);
    return (sm || []).some((n) => { const t = c.tokensNombre(n); return !!pila && t[0] === apellido && t.indexOf(pila) > 0; });
  }

  /** La misma persona: las mismas palabras, o una tiene todas las de la otra (dos o más). Ni acentos ni mayúsculas. */
  function mismas(a, b) {
    const [corta, larga] = a.size <= b.size ? [a, b] : [b, a];
    return (corta.size > 1 || corta.size === larga.size) && Array.from(corta).every((t) => larga.has(t));
  }

  /**
   * @param {{principal: string, titulares?: string[], sm?: string[], otros?: string[], adivinado?: boolean}} d
   *   principal = el que se enseña; titulares = otros titulares en Ulysses; sm = huéspedes de SiteMinder («Nombre
   *   Apellidos», el primero es el titular); otros = acompañantes en Ulysses; adivinado = el orden del principal se dedujo.
   * @returns {{alternativas: string[], letras: string[]}}
   */
  function opciones(d) {
    const sm = (d.sm || []).map(sinHueco).filter(Boolean);
    const principal = limpio(d.principal);
    const vistos = [new Set(c.tokensNombre(principal))];
    const alternativas = [];
    const deTitular = [];
    const anadir = (bruto, titular) => {
      const nombre = sinHueco(bruto);
      const t = new Set(c.tokensNombre(nombre));
      if (!t.size || vistos.some((v) => mismas(v, t))) return;
      vistos.push(t);
      alternativas.push(f.normalizarNombre(limpio(nombre)));
      if (titular) deTitular.push(nombre);
    };
    // El orden deducido de SiteMinder solo es seguro si un acompañante repite el apellido.
    const apellido = c.tokensNombre(partes(principal)[0] || '');
    const confirmado = sm.slice(1).some((n) => c.tokensNombre(n).some((t) => apellido.includes(t)));
    const alReves = (d.adivinado && !confirmado) || dudoso(principal, sm) ? girado(principal) : '';
    if (alReves) { alternativas.push(f.normalizarNombre(alReves)); deTitular.push(alReves); }
    for (const n of d.titulares || []) anadir(n, true);
    if (sm.length) anadir(O.apellidoPrimero(sm), true);
    for (const n of (d.otros || []).concat(sm.slice(1))) anadir(n, false);
    const letras = Array.from(new Set(deTitular.map(inicial))).filter((l) => l && l !== inicial(principal));
    return { alternativas, letras };
  }

  /**
   * Las otras formas de una reserva, con lo que haya de ella en cada informe.
   * @param {{nombre: string, loc?: string, adivinado?: boolean}} r
   * @param {{llegadas?: object[], summary?: object[], sm?: object}} o  sm = su reserva en SiteMinder, si se conoce
   */
  function deReserva(r, o) {
    const base = r.loc ? c.partirLoc(r.loc).locBase : '';
    const suyas = (lista) => (lista || []).filter((x) => base && c.partirLoc(x.loc).locBase === base);
    const res = suyas(o.summary);
    return opciones({
      principal: r.nombre,
      adivinado: r.adivinado,
      titulares: res.map((x) => x.nombreEstancia).concat(suyas(o.llegadas).map((x) => x.huespedOriginal)),
      otros: res.flatMap((x) => [x.titularOriginal].concat(x.otrosNombres || [])),
      sm: o.sm ? o.sm.nombres : [],
    });
  }

  /** Buscador: todas las palabras de la búsqueda dentro de un mismo nombre, en cualquier orden. */
  function coincide(busqueda, nombres) {
    const palabras = f.clave(busqueda).split(/[\s,]+/).filter(Boolean);
    return !!palabras.length && nombres.some((n) => { const k = f.clave(n); return palabras.every((p) => k.includes(p)); });
  }

  return { opciones, deReserva, coincide, girado, ponerReales, sinHueco };
});
