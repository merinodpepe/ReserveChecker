/*
 * ReserveChecker · Reglas de negocio. Funciones puras, sin DOM.
 *
 * Para añadir una alerta: añade su tipo a TIPOS y una función a REGLAS_INDIVIDUALES
 * (recibe una reserva) o a REGLAS_DE_LOTE (recibe todas y devuelve Map loc → texto).
 * La interfaz las muestra y cuenta sola.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { format: require('./format.js'), config: require('./config.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else (root.RC = root.RC || {}).rules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const f = deps.format;
  const CONFIG = deps.config;

  /** Tipos de alerta: id, nivel (rojo = acción, ambar = informativa), prioridad y título para el panel. */
  const TIPOS = {
    twin1: { id: 'twin1', nivel: 'rojo', prioridad: 1, titulo: 'Twin con 1 persona' },
    sinHabitacion: { id: 'sinHabitacion', nivel: 'rojo', prioridad: 2, titulo: 'Sin habitación asignada' },
    habPendientes: { id: 'habPendientes', nivel: 'rojo', prioridad: 3, titulo: 'Habitaciones por revisar' },
    habRepetida: { id: 'habRepetida', nivel: 'rojo', prioridad: 4, titulo: 'Habitación repetida' },
    fechasImposibles: { id: 'fechasImposibles', nivel: 'rojo', prioridad: 5, titulo: 'Fechas imposibles' },
    pagadoDeMas: { id: 'pagadoDeMas', nivel: 'rojo', prioridad: 6, titulo: 'Pagado de más' },
    segmento: { id: 'segmento', nivel: 'ambar', prioridad: 14, menor: true, titulo: 'Sin Individual Turístico' },
    facturarA: { id: 'facturarA', nivel: 'ambar', prioridad: 15, menor: true, titulo: 'Facturar a sin SELF' },
    sobreocupacion: { id: 'sobreocupacion', nivel: 'ambar', prioridad: 7, titulo: 'Más personas que capacidad' },
    variasHab: { id: 'variasHab', nivel: 'ambar', prioridad: 8, titulo: 'Varias habitaciones' },
    mismoHuesped: { id: 'mismoHuesped', nivel: 'ambar', prioridad: 9, titulo: 'Mismo huésped, varias reservas' },
    sustituyeCancelada: { id: 'sustituyeCancelada', nivel: 'ambar', prioridad: 10, titulo: 'Sustituye a una cancelada' },
    precioRaro: { id: 'precioRaro', nivel: 'ambar', prioridad: 11, titulo: 'Precio por noche raro' },
    llegadaPasada: { id: 'llegadaPasada', nivel: 'ambar', prioridad: 13, titulo: 'Llegada pasada' },
  };

  // ---------- utilidades ----------
  const mismoTexto = (a, b) => f.clave(a) === f.clave(b);
  const esActiva = (r, cfg) => mismoTexto(r.estado, (cfg || CONFIG).ESTADOS.activa);
  const esCancelada = (r, cfg) => mismoTexto(r.estado, (cfg || CONFIG).ESTADOS.cancelada);
  /** Ocupa habitación: activa o ya en casa. */
  const ocupa = (r) => esActiva(r) || mismoTexto(r.estado, 'EnCasa');
  const fechasOk = (r) => r.llegada && r.salida && r.salida > r.llegada;
  const seSolapan = (a, b) => a.llegada < b.salida && b.llegada < a.salida;
  const encadenadas = (a, b) => a.salida === b.llegada || b.salida === a.llegada;
  const necesitaHabitacion = (r, cfg) =>
    !(cfg || CONFIG).TIPOS_SIN_ASIGNACION_OBLIGATORIA.some((t) => mismoTexto(t, r.tipoHab));

  /**
   * El precio por noche (Total ÷ Noches) solo es fiable si "Noches" = noches reales × habitaciones.
   * Con tarifa "Dia" o cuando no cuadra, la reserva no entra en la comparación de precios.
   */
  const precioComparable = (r) =>
    !mismoTexto(r.periodoTarifa, 'Dia') && r.noches > 0 && r.nochesHab === r.noches * r.estancia;

  function mediana(valores) {
    const v = valores.slice().sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }

  // ---------- reglas individuales (reserva → texto | null) ----------

  /** 1. Twin con 1 adulto y 0 niños. */
  function twinUnaPersona(r) {
    if (mismoTexto(r.tipoHab, 'Twin') && r.adultos === 1 && r.ninos === 0) {
      return 'Twin con 1 persona: cambiar a Doble. NO cambiar el precio';
    }
    return null;
  }

  /** 2. Habitación sin asignar (todas menos "Doble" exacta). */
  function sinHabitacion(r, cfg) {
    if (!r.habitaciones.length && necesitaHabitacion(r, cfg)) {
      return `${r.tipoHab || 'Habitación'} sin habitación asignada`;
    }
    return null;
  }

  /** 3. Varias habitaciones y el export solo muestra algunas. */
  function habitacionesPendientes(r, cfg) {
    if (r.estancia > 1 && necesitaHabitacion(r, cfg) && r.habitaciones.length > 0 && r.habitaciones.length < r.estancia) {
      const n = r.habitaciones.length;
      return `${r.estancia} habitaciones, solo se ve${n === 1 ? '' : 'n'} ${n}: revisar en el PMS`;
    }
    return null;
  }

  /** 5. Salida igual o anterior a la llegada. */
  function fechasImposibles(r) {
    if (!r.salida) return 'Fecha de salida vacía o no válida';
    if (r.salida <= r.llegada) return `Salida (${f.fechaCorta(r.salida)}) igual o anterior a la llegada`;
    return null;
  }

  /** 6. Total pagado mayor que el total. */
  function pagadoDeMas(r) {
    if (r.pagado - r.total > 0.005) {
      return `Pagado ${f.moneda(r.pagado)} de un total de ${f.moneda(r.total)}`;
    }
    return null;
  }

  /** Empresa o agencia: no se le exige segmento ni SELF. */
  const esEmpresa = (r) => !!r.canal && r.canal.id === 'empresa';

  /** Segmento distinto de «Individual Turístico» (solo si el export trae la columna). */
  function segmentoMal(r, cfg) {
    const esperado = ((cfg || CONFIG).REVISION || CONFIG.REVISION).segmento;
    if (typeof r.segmento !== 'string' || esEmpresa(r) || mismoTexto(r.segmento, esperado)) return null;
    return r.segmento ? `Segmento «${r.segmento}»: debe ser ${esperado}` : `Sin segmento: poner ${esperado}`;
  }

  /** «Facturar a» distinto de SELF (solo si el export trae la columna). */
  function facturarAMal(r, cfg) {
    const esperado = ((cfg || CONFIG).REVISION || CONFIG.REVISION).facturarA;
    if (typeof r.facturarA !== 'string' || esEmpresa(r) || f.clave(r.facturarA).startsWith(f.clave(esperado))) return null;
    return r.facturarA ? `Facturar a «${r.facturarA}»: debe ser ${esperado}` : `«Facturar a» vacío: poner ${esperado}`;
  }

  /** 7. Más personas que capacidad × nº de habitaciones. */
  function sobreocupacion(r, cfg) {
    const capacidades = (cfg || CONFIG).CAPACIDADES;
    const tipo = Object.keys(capacidades).find((t) => mismoTexto(t, r.tipoHab));
    if (!tipo) return null;
    const max = capacidades[tipo] * r.estancia;
    if (r.personas > max) {
      return `${r.personas} personas para ${r.estancia} ${tipo} (capacidad ${max})`;
    }
    return null;
  }

  /** 8. Reserva de varias habitaciones. */
  function variasHabitaciones(r) {
    return r.estancia > 1 ? `${r.estancia} habitaciones` : null;
  }

  /** 13. Llegada anterior a hoy y sigue "Reservada". */
  function llegadaPasada(r, cfg, ctx) {
    return ctx.hoy && r.llegada < ctx.hoy ? 'Llegada pasada, ¿no-show?' : null;
  }

  const REGLAS_INDIVIDUALES = [
    ['twin1', twinUnaPersona],
    ['sinHabitacion', sinHabitacion],
    ['habPendientes', habitacionesPendientes],
    ['fechasImposibles', fechasImposibles],
    ['pagadoDeMas', pagadoDeMas],
    ['sobreocupacion', sobreocupacion],
    ['variasHab', variasHabitaciones],
    ['llegadaPasada', llegadaPasada],
  ];

  // ---------- reglas de lote (reservas → Map loc → texto) ----------

  /** 4. Misma habitación con fechas solapadas (salida = llegada no es solape). */
  function habitacionRepetida(reservas) {
    const out = new Map();
    const porHab = new Map();
    for (const r of reservas) {
      if (!ocupa(r) || !fechasOk(r)) continue;
      for (const h of r.habitaciones) {
        if (!porHab.has(h)) porHab.set(h, []);
        porHab.get(h).push(r);
      }
    }
    for (const [hab, lista] of porHab) {
      for (const a of lista) {
        if (!esActiva(a)) continue;
        const choques = lista.filter((b) => b !== a && seSolapan(a, b));
        if (choques.length) {
          out.set(a.loc, `Habitación ${hab} también en ${choques.map((b) => b.loc).join(', ')} con fechas solapadas`);
        }
      }
    }
    return out;
  }

  /** 9. Mismo titular con reservas encadenadas o solapadas. */
  function mismoHuesped(reservas) {
    const out = new Map();
    const grupos = new Map();
    for (const r of reservas) {
      if (!ocupa(r) || !fechasOk(r) || !r.claveTitular) continue;
      if (!grupos.has(r.claveTitular)) grupos.set(r.claveTitular, []);
      grupos.get(r.claveTitular).push(r);
    }
    for (const lista of grupos.values()) {
      if (lista.length < 2) continue;
      // Componentes conectadas por encadenado o solape.
      const padre = lista.map((_, i) => i);
      const raiz = (i) => (padre[i] === i ? i : (padre[i] = raiz(padre[i])));
      let haySolape = new Set();
      for (let i = 0; i < lista.length; i++) {
        for (let j = i + 1; j < lista.length; j++) {
          const sol = seSolapan(lista[i], lista[j]);
          if (sol || encadenadas(lista[i], lista[j])) padre[raiz(i)] = raiz(j);
          if (sol) { haySolape.add(i); haySolape.add(j); }
        }
      }
      const comps = new Map();
      lista.forEach((r, i) => {
        const k = raiz(i);
        if (!comps.has(k)) comps.set(k, []);
        comps.get(k).push({ r, i });
      });
      for (const comp of comps.values()) {
        if (comp.length < 2) continue;
        const orden = comp.map((x) => x.r).sort((a, b) => (a.llegada < b.llegada ? -1 : 1));
        const solapada = comp.some((x) => haySolape.has(x.i));
        for (const { r } of comp) {
          if (!esActiva(r)) continue;
          const otras = orden.filter((o) => o !== r).map((o) => o.loc).join(', ');
          out.set(
            r.loc,
            solapada
              ? `Mismo titular con reservas solapadas: ${otras}`
              : `Estancia partida en ${comp.length} reservas (${orden.map((o) => `${f.fechaCorta(o.llegada).slice(0, 5)}→${f.fechaCorta(o.salida).slice(0, 5)}`).join(', ')}): ${otras}`
          );
        }
      }
    }
    return out;
  }

  /** 10. Hay una cancelada del mismo titular. */
  function sustituyeCancelada(reservas) {
    const out = new Map();
    const canceladas = new Map();
    for (const r of reservas) {
      if (esCancelada(r) && r.claveTitular) {
        if (!canceladas.has(r.claveTitular)) canceladas.set(r.claveTitular, []);
        canceladas.get(r.claveTitular).push(r);
      }
    }
    for (const r of reservas) {
      if (!esActiva(r)) continue;
      const c = canceladas.get(r.claveTitular);
      if (c) out.set(r.loc, `Sustituye a la cancelada ${c.map((x) => `${x.loc} (${x.tipoHab})`).join(', ')}`);
    }
    return out;
  }

  /** 11. Precio por noche y habitación muy lejos de la mediana de su tipo. */
  function precioRaro(reservas, cfg) {
    const P = (cfg || CONFIG).PRECIO;
    const out = new Map();
    const porTipo = new Map();
    for (const r of reservas) {
      if (esCancelada(r) || !(r.precioNoche > 0) || !precioComparable(r)) continue;
      const k = f.clave(r.tipoHab);
      if (!porTipo.has(k)) porTipo.set(k, []);
      porTipo.get(k).push(r);
    }
    for (const lista of porTipo.values()) {
      if (lista.length < P.minimoReservasPorTipo) continue;
      const med = mediana(lista.map((r) => r.precioNoche));
      for (const r of lista) {
        if (!esActiva(r)) continue;
        const ratio = r.precioNoche / med;
        if (ratio < P.factorBajo || ratio > P.factorAlto) {
          out.set(
            r.loc,
            `${f.moneda(r.precioNoche)}/noche, muy ${ratio < 1 ? 'por debajo' : 'por encima'} de la mediana de ${r.tipoHab} (${f.moneda(med)})`
          );
        }
      }
    }
    return out;
  }

  /** También para las que ya están en casa (una reserva de esta noche puede haber hecho check-in). */
  const REGLAS_DE_REVISION = [
    ['segmento', segmentoMal],
    ['facturarA', facturarAMal],
  ];

  const REGLAS_DE_LOTE = [
    ['habRepetida', habitacionRepetida],
    ['mismoHuesped', mismoHuesped],
    ['sustituyeCancelada', sustituyeCancelada],
    ['precioRaro', precioRaro],
  ];

  /**
   * Evalúa todas las reglas. Solo las reservas "Reservada" reciben alertas.
   * @param {Array} reservas
   * @param {{hoy?: string, config?: object}} opciones  hoy en ISO 'YYYY-MM-DD'
   * @returns {Map<string, Array<{id,nivel,prioridad,titulo,texto}>>}
   */
  function evaluar(reservas, opciones) {
    const ctx = { hoy: (opciones && opciones.hoy) || null };
    const cfg = (opciones && opciones.config) || CONFIG;
    const resultado = new Map();
    const anadir = (loc, id, texto) => {
      if (!resultado.has(loc)) resultado.set(loc, []);
      resultado.get(loc).push(Object.assign({}, TIPOS[id], { texto }));
    };
    for (const r of reservas) {
      resultado.set(r.loc, []);
      if (ocupa(r)) {
        for (const [id, regla] of REGLAS_DE_REVISION) {
          const t = regla(r, cfg);
          if (t) anadir(r.loc, id, t);
        }
      }
      if (!esActiva(r, cfg)) continue;
      for (const [id, regla] of REGLAS_INDIVIDUALES) {
        const t = regla(r, cfg, ctx);
        if (t) anadir(r.loc, id, t);
      }
    }
    for (const [id, regla] of REGLAS_DE_LOTE) {
      for (const [loc, t] of regla(reservas, cfg, ctx)) anadir(loc, id, t);
    }
    for (const lista of resultado.values()) lista.sort((a, b) => a.prioridad - b.prioridad);
    return resultado;
  }

  /** Etiqueta de pago según canal (DINERS / P.D para Directo; null para el resto). */
  function etiquetaPago(r, cfg) {
    const regla = (cfg || CONFIG).PAGO_POR_CANAL[r.canal.id];
    return regla ? regla(r) : null;
  }

  /** Categoría visual del estado: activa · informativa · cancelada. */
  function categoriaEstado(r, cfg) {
    if (esActiva(r, cfg)) return 'activa';
    if (esCancelada(r, cfg)) return 'cancelada';
    return 'informativa';
  }

  return {
    TIPOS, evaluar, etiquetaPago, categoriaEstado, esActiva, esCancelada, mediana,
    twinUnaPersona, sinHabitacion, habitacionesPendientes, fechasImposibles, pagadoDeMas,
    sobreocupacion, variasHabitaciones, llegadaPasada, segmentoMal, facturarAMal,
    habitacionRepetida, mismoHuesped, sustituyeCancelada, precioRaro,
  };
});
