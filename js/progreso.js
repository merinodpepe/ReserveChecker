/*
 * Turno de noche · Archivo de progreso: las marcas hechas a mano, para guardarlas y volver a ponerlas.
 * Lleva localizadores, referencias y marcas; de los informes, solo una huella para saber si una reserva ha cambiado.
 * Funciones puras.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).progreso = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TIPO = 'turno-progreso';
  const CAMPOS = ['fechas', 'habitación', 'precio', 'estado'];

  const unir = (a, b) => Array.from(new Set([].concat(a || [], b || [])));
  const base = (loc) => { const m = String(loc).match(/^([A-Z]{2,4}\/\d{5,})/); return m ? m[1] : String(loc); };

  /**
   * Junta lo que hay en pantalla con lo del archivo. No se quita nada; si chocan, gana la pantalla,
   * que es lo último que se ha tocado.
   */
  function fusionar(pantalla, archivo) {
    const t = pantalla.turno;
    const a = archivo.turno || {};
    const r = pantalla.reservas;
    const ar = archivo.reservas || {};
    const turno = {};
    for (const k of ['checklist', 'welcome', 'ticks', 'depositos', 'alertas', 'cerradas']) turno[k] = unir(t[k], a[k]);
    // Estados exclusivos: los estados de pantalla prevalecen sobre los guardados.
    const gestionadas = new Set([].concat(t.alertas || [], t.noSolucionables || []));
    turno.alertas = unir(t.alertas, (a.alertas || []).filter((id) => !gestionadas.has(id)));
    turno.noSolucionables = unir(t.noSolucionables, (a.noSolucionables || []).filter((id) => !gestionadas.has(id)));
    // «Ordenado» y «No encontrado» se excluyen.
    const tocadas = new Set([].concat(t.ordenados, t.noEncontrados));
    for (const k of ['ordenados', 'noEncontrados']) turno[k] = unir(t[k], (a[k] || []).filter((x) => !tocadas.has(x)));
    turno.orden = Object.assign({}, a.orden, t.orden);
    turno.diario = Array.from(new Map([...(a.diario || []), ...(t.diario || [])]));
    turno.facturas = Array.from(new Map([].concat(a.facturas || [], t.facturas)));
    const obs = [t.observaciones, a.observaciones].map((x) => String(x || ''));
    turno.observaciones = !obs[0] || obs[1].includes(obs[0]) ? obs[1] || obs[0]
      : !obs[1] || obs[0].includes(obs[1]) ? obs[0] : `${obs[0]}\n${obs[1]}`;
    return {
      turno,
      reservas: {
        revisadas: unir(r.revisadas, ar.revisadas),
        halladas: Array.from(new Map([].concat(ar.halladas || [], r.halladas))),
        separadas: unir(r.separadas, ar.separadas),
        hechos: unir(r.hechos, ar.hechos),
        ordenadas: unir(ar.ordenadas, r.ordenadas),
        arriba: r.arriba || ar.arriba || null,
      },
      grapadas: unir(pantalla.grapadas, archivo.grapadas),
      dia: pantalla.dia || archivo.dia || null,
      diaVersion: pantalla.dia ? pantalla.diaVersion : archivo.diaVersion,
      diaInHouse: pantalla.diaInHouse || archivo.diaInHouse || null,
      avisos: unir(pantalla.avisos, archivo.avisos),
      columnasOriginales: Object.assign({}, archivo.columnasOriginales, pantalla.columnasOriginales),
    };
  }

  /** Localizadores y referencias que tienen alguna marca. */
  function claves(foto) {
    const t = foto.turno;
    const r = foto.reservas;
    return unir([].concat(t.cerradas || [], t.welcome, t.ticks, t.ordenados, t.noEncontrados, t.depositos,
      (t.diario || []).map(([, p]) => p?.loc).filter(Boolean), t.facturas.map((x) => x[0]), [].concat(t.alertas || [], t.noSolucionables || []).map((id) => id.split('|').pop())),
    [].concat(r.revisadas, r.halladas.map((x) => x[0]), r.separadas, r.hechos, r.ordenadas || [], foto.grapadas));
  }

  function hash(texto) {
    let h = 2166136261;
    for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36);
  }

  /** fuentes: { nombre: filas | null }. Devuelve { nombre: Map(clave → filas) } de las que están cargadas. */
  function indexar(fuentes) {
    const out = {};
    for (const [nombre, filas] of Object.entries(fuentes)) {
      if (!filas || !filas.length) continue;
      const mapa = new Map();
      for (const x of filas) {
        const loc = x.loc || x.ref;
        if (!loc) continue;
        for (const k of new Set([loc, base(loc)])) {
          if (!mapa.has(k)) mapa.set(k, []);
          mapa.get(k).push(x);
        }
      }
      out[nombre] = mapa;
    }
    return out;
  }

  const huellaDe = (filas) => [
    (x) => `${x.llegada || ''} ${x.salida || ''}`, (x) => x.habitacion || '',
    (x) => (typeof x.total === 'number' ? x.total.toFixed(2) : ''), (x) => x.estado || '',
  ].map((campo) => hash(filas.map(campo).sort().join(';')));

  /** { clave: { fuente: [huella de fechas, habitación, precio, estado] } } de las marcadas. */
  function huellas(lista, fuentes) {
    const indice = indexar(fuentes);
    const out = {};
    for (const k of lista) {
      for (const [nombre, mapa] of Object.entries(indice)) {
        if (mapa.has(k)) (out[k] = out[k] || {})[nombre] = huellaDe(mapa.get(k));
      }
    }
    return out;
  }

  /**
   * Compara las huellas guardadas con los informes cargados ahora. Lo de informes sin cargar no se juzga.
   * @returns {Array<{clave, falta: boolean, campos: string[], fila}>}
   */
  function cambios(guardadas, fuentes) {
    const indice = indexar(fuentes);
    const out = [];
    for (const [clave, porFuente] of Object.entries(guardadas || {})) {
      const cargadas = Object.keys(porFuente).filter((n) => indice[n]);
      if (!cargadas.length) continue;
      const estan = cargadas.filter((n) => indice[n].has(clave));
      if (!estan.length) { out.push({ clave, falta: true, campos: [], fila: null }); continue; }
      const campos = new Set();
      for (const n of estan) {
        huellaDe(indice[n].get(clave)).forEach((h, i) => { if (h !== porFuente[n][i]) campos.add(CAMPOS[i]); });
      }
      if (campos.size) out.push({ clave, falta: false, campos: CAMPOS.filter((c) => campos.has(c)), fila: indice[estan[0]].get(clave)[0] });
    }
    return out;
  }

  const escribir = (foto, huella, ahora) => JSON.stringify({ tipo: TIPO, version: 1, guardado: ahora.toISOString(), marcas: foto, huellas: huella });

  /** Devuelve el contenido o lanza si no es un archivo de progreso. */
  function leer(texto) {
    let d = null;
    try { d = JSON.parse(texto); } catch (e) { /* se avisa abajo */ }
    if (!d || d.tipo !== TIPO || !d.marcas || !d.marcas.turno) throw new Error('no es un archivo de progreso de esta web');
    return d;
  }

  return { fusionar, claves, huellas, cambios, escribir, leer };
});
