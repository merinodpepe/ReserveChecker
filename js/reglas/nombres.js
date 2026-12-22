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
    const sm = (d.sm || []).map(limpio).filter(Boolean);
    const principal = limpio(d.principal);
    const vistos = [new Set(c.tokensNombre(principal))];
    const alternativas = [];
    const deTitular = [];
    const anadir = (nombre, titular) => {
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

  return { opciones, deReserva, coincide, girado };
});
