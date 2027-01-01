/*
 * Turno de noche · Pestaña Llegadas de mañana (§6, §7): comparación SiteMinder ↔ Ulysses, arrivals y ordenar las hojas en papel.
 */
(function () {
  'use strict';
  const { format: f, ui } = window.RC;
  const esc = ui.esc;
  // «ficha»: la hoja que no aparece y se está mirando, y dónde ({ id, donde: 'sig' | 'fila' | 'falta' }).
  const vista = { modo: 'comparacion', abierta: null, detalles: {}, ficha: null };

  const fechaSM = (sm) => `${f.fechaCorta(sm.llegada).slice(0, 5)} → ${sm.salida ? f.fechaCorta(sm.salida).slice(0, 5) : '¿?'}`;

  function ladoSM(sm) {
    return `<div class="lado lado-sm"><span class="lado-titulo">SiteMinder</span>
      <b>${esc(sm.titular)}</b>${sm.nombres.length > 1 ? ` <span class="sub">(+${sm.nombres.length - 1})</span>` : ''}
      <span class="sub">${esc(sm.canalSM)}${sm.afiliado && sm.afiliado !== sm.canalSM ? ` · ${esc(sm.afiliado)}` : ''} · ${esc(sm.ref)} · ${fechaSM(sm)}</span>
      <span class="importe">${f.moneda(sm.total)}</span></div>`;
  }
  /**
   * Cancelada en SiteMinder y ya fuera de Ulysses: todo lo que se sabe y, con un clic, lo que se pega en el
   * buscador del correo (la referencia y, si no sale, el nombre en los dos órdenes).
   */
  function canceladaSM(sm, e) {
    const nombres = sm.nombres.length ? sm.nombres : [sm.titular];
    const limpio = (t) => String(t || '').replace(/\s+/g, ' ').trim();
    // Los dos órdenes salen de la misma deducción: así uno de los dos acierta aunque SiteMinder lo traiga al revés.
    const alReves = limpio(window.RC.reglas.orden.apellidoPrimero(nombres));
    const [apellidos, nombre] = alReves.split(', ');
    const copias = Array.from(new Set([nombre ? `${nombre} ${apellidos}` : alReves, alReves])).filter(Boolean);
    const otros = window.RC.reglas.nombres.opciones({ principal: alReves, sm: nombres }).alternativas;
    const boton = (texto, que) => `<button type="button" class="loc loc-copia" data-act="copiar" data-texto="${esc(texto)}" title="Copiar ${que} para buscarlo en el email"><span>${esc(texto)}</span> <span aria-hidden="true">⧉</span></button>`;
    const momento = (m) => `${f.fechaCorta(m.slice(0, 10))} ${m.slice(11, 16)}`.trim();
    const habs = e ? e.habitaciones.map((h) => h.habitacion).filter(Boolean) : [];
    const noches = sm.llegada && sm.salida ? f.diasEntre(sm.llegada, sm.salida) : 0;
    const datos = [
      [sm.canalSM, sm.afiliado !== sm.canalSM ? sm.afiliado : ''].filter(Boolean).join(' · '),
      `${fechaSM(sm)}${noches ? ` · ${noches} ${noches === 1 ? 'noche' : 'noches'}` : ''}`,
      habs.join(' + '),
      e && e.adultos ? `${e.adultos} ad.${e.ninos ? ` + ${e.ninos} ${e.ninos === 1 ? 'niño' : 'niños'}` : ''}` : '',
      e && e.reservadaEn ? `Reservada el ${momento(e.reservadaEn)}` : '',
      e && e.canceladaEn ? `Cancelada el ${momento(e.canceladaEn)}` : '',
    ].filter(Boolean);
    // El nombre, grande arriba («Apellidos, Nombre») para localizar la tarjeta de un vistazo; también se copia.
    const titulo = copias.pop();
    return `<div class="lado lado-sm lado-canc">${titulo ? `<h4 class="canc-nombre">${boton(titulo, 'el nombre')}</h4>` : ''}<span class="lado-titulo">SiteMinder</span>
      <div class="copias">${sm.ref ? boton(sm.ref, 'la referencia') : ''}${copias.map((n) => boton(n, 'el nombre')).join('')}</div>
      ${ui.otrosNombres(otros)}
      <span class="sub">${datos.map(esc).join(' · ')}</span>
      <span class="importe">${f.moneda(sm.total)}</span></div>`;
  }
  function ladoU(g) {
    const loc = g.fuente === 'llegadas' ? g.filas.map((r) => r.loc).join(', ') : g.locBase;
    const habs = g.fuente === 'llegadas' ? g.filas.map((r) => r.habitacion).filter(Boolean).join(', ') : '';
    return `<div class="lado lado-u"><span class="lado-titulo">Ulysses${g.fuente === 'summary' ? ' (summary)' : ''}</span>
      <b>${esc(g.huesped)}</b> ${ui.chipCanal(g.canal)}
      <span class="sub">${esc(loc)}${g.habitaciones > 1 ? ` · ${g.habitaciones} habitaciones` : ''}${habs ? ` · hab. ${esc(habs)}` : ''} · ${f.fechaCorta(g.llegada).slice(0, 5)} → ${g.salida ? f.fechaCorta(g.salida).slice(0, 5) : '¿?'}</span>
      <span class="importe">${f.moneda(g.total)}</span></div>`;
  }
  function precio(p) {
    if (!p) return '';
    let h = p.distinto
      ? `<span class="dif dif-rojo">Diferencia ${f.moneda(p.diferencia)}</span>`
      : '<span class="dif dif-ok">Precio igual</span>';
    if (p.hotelbeds) h += `<span class="dif dif-ambar" title="Factor ${p.hotelbeds.factor} (por confirmar)">× ${String(p.hotelbeds.factor).replace('.', ',')} = ${f.moneda(p.hotelbeds.conDescuento)} · ${esc(p.hotelbeds.aviso)}</span>`;
    return `<div class="precio">${h}</div>`;
  }
  const estadoChip = (clase, texto) => `<span class="chip chip-sm chip-${clase} cmp-estado">${texto}</span>`;
  function item(nivel, contenido, accion) {
    return `<li class="cmp-item cmp-${nivel}">${contenido}${accion ? `<p class="cmp-accion">${accion}</p>` : ''}</li>`;
  }
  function grupo(clase, titulo, items, abierto) {
    if (!items.length) return '';
    return `<details class="cmp-grupo cmp-grupo-${clase}"${abierto ? ' open' : ''}><summary><span class="cmp-num">${items.length}</span> ${titulo}</summary><ul class="cmp-lista">${items.join('')}</ul></details>`;
  }

  function renderComparacion(T) {
    if (!T.informes.siteminder.length) {
      return ui.vacio('Comparación SiteMinder ↔ Ulysses', `Sube el <b>informe de reservas de SiteMinder</b> (llegada ${f.fechaCorta(T.diaOperativo())} – ${f.fechaCorta(T.diaOperativo())}, exportar CSV; ej. <code>reservations_summary_report (16).csv</code>) y el <b>Listado de Llegadas</b> que incluya el ${f.fechaCorta(T.diaOperativo())}.`);
    }
    const cmp = T.calc.comparacion;
    const fuentes = T.fuentesFicha();
    const porRef = new Map(window.RC.reglas.cruce.entradasSM(fuentes.sm, fuentes.rooms).map((e) => [e.ref, e]));
    // Con la fecha del cambio (del informe de habitaciones): son dos hojas, la reserva y la modificación.
    const modif = (sm) => {
      const m = porRef.get(sm.ref)?.modificadaEn || '';
      return m || sm.estado === 'modified'
        ? estadoChip('ambar', `MODIFICADA${m ? ` el ${f.fechaCorta(m.slice(0, 10)).slice(0, 5)} a las ${m.slice(11, 16)}` : ''} · reserva + modificación`) : '';
    };
    return cmp.fechas.map((d) => {
      const fuente = d.fuente === 'llegadas' ? 'Listado de Llegadas' : d.fuente === 'summary' ? 'summary de reservas (solo trae las creadas en el turno)' : null;
      let h = `<section class="bloque cmp-dia"><h3>Llegadas del ${esc(f.etiquetaDia(d.fecha))}${fuente ? ` <span class="sub">comparado con el ${fuente}${d.parcial ? ' (solo las nuevas o modificadas de SiteMinder)' : ''}</span>` : ''}</h3>`;
      if (!d.fuente) {
        h += `<div class="cmp-grupo cmp-grupo-gris cmp-abierto"><p><b>Sin listado de Ulysses para el ${esc(f.fechaCorta(d.fecha).slice(0, 5))}</b>: sube las llegadas de ese día.</p>
          <ul class="cmp-lista">${d.sinUlysses.map((sm) => item('gris', ladoSM(sm))).join('')}</ul></div></section>`;
        return h;
      }
      const reds = d.faltanEnUlysses.filter((x) => !T.alertaGestionada('falta', x.sm.ref)).length + d.canceladas.filter((x) => x.activaEnUlysses).length + d.canceladasUlysses.filter((x) => !T.alertaGestionada('cancelada', x.g.locBase)).length + d.coinciden.concat(d.modificadas).filter((x) => x.precio.distinto).length;
      if (!reds && !d.faltanEnSiteMinder.length) h += '<p class="todo-ok">✓ Todo cuadra entre SiteMinder y Ulysses.</p>';
      h += grupo('rojo', 'En SiteMinder y no en Ulysses: posible reserva no volcada',
        d.faltanEnUlysses.map((x) => {
          const id = `falta|${x.sm.ref}`;
          const ok = !!T.estadoAlerta(id);
          return item(ok ? 'verde' : 'rojo', estadoChip('rojo', 'Activa en SiteMinder · sin cancelación') + modif(x.sm) + ladoSM(x.sm), `${ok ? '' : 'Buscar el email y crear la reserva en Ulysses. '}${ui.botonSolucionado(id)}`);
        }), true);
      h += grupo('ambar', 'En Ulysses y no en SiteMinder: reservas manuales, teléfono o sin canal',
        d.faltanEnSiteMinder.map((x) => item('ambar', estadoChip('ambar', 'Activa en Ulysses') + ladoU(x.g), 'Comprobar que es una reserva manual correcta.')), true);
      h += grupo('rojo', 'Canceladas en SiteMinder que siguen activas en Ulysses',
        d.canceladas.filter((x) => x.activaEnUlysses).map((x) => item('rojo', `<div class="par">${ladoSM(x.sm)}${ladoU(x.g)}</div>`, 'Verifica la referencia y el estado en Ulysses antes de cancelar.')), true);
      h += grupo('gris', 'Canceladas en SiteMinder (ya no están en Ulysses)',
        d.canceladas.filter((x) => !x.activaEnUlysses).map((x) => item('gris', estadoChip('gris', 'CANCELADA') + canceladaSM(x.sm, porRef.get(x.sm.ref)), 'Buscar el email de cancelación y llevar a facturas viejas.')), true);
      h += grupo('rojo', 'Canceladas en Ulysses que SiteMinder da por activas',
        d.canceladasUlysses.map((x) => {
          const id = `cancelada|${x.g.locBase}`;
          const ok = !!T.estadoAlerta(id);
          return item(ok ? 'verde' : 'rojo', `${estadoChip('rojo', 'CANCELADA en Ulysses')}<div class="par">${ladoSM(x.sm)}${ladoU(x.g)}</div>`, `${ok ? '' : 'Comprobar el email de cancelación. '}${ui.botonSolucionado(id)}`);
        }), true);
      h += grupo('ambar', 'Modificadas en SiteMinder',
        d.modificadas.map((x) => item(x.nivel, `${modif(x.sm)}<div class="par">${ladoSM(x.sm)}${ladoU(x.g)}</div>${precio(x.precio)}`, 'Comprobar el cambio en el email.')), true);
      const difs = d.coinciden.filter((x) => x.precio.distinto);
      h += grupo('rojo', 'Coinciden pero con distinto precio', difs.map((x) => item('rojo', `<div class="par">${ladoSM(x.sm)}${ladoU(x.g)}</div>${precio(x.precio)}`)), true);
      h += grupo('verde', 'Coinciden', d.coinciden.filter((x) => !x.precio.distinto).map((x) => item('verde', `<div class="par">${ladoSM(x.sm)}${ladoU(x.g)}</div>${precio(x.precio)}`)), false);
      h += grupo('gris', 'En SiteMinder y no en el summary (sube el Listado de Llegadas de ese día para confirmar)',
        d.noEnSummary.map((x) => item('gris', ladoSM(x.sm))), false);
      return h + '</section>';
    }).join('');
  }

  /** Enlace al Overview de Ulysses y referencia del canal, solo para copiar. */
  function botonesCopia(r, refSM) {
    const url = window.RC.config.enlaceUlysses(r.loc);
    const ref = r.otaRef || refSM || '';
    return `<span class="enlaces-copia">${url ? `<button type="button" class="loc loc-enlace" data-act="copiar" data-texto="${esc(url)}" title="Copiar el enlace de la reserva en Ulysses (Overview)"><span>Enlace</span> <span aria-hidden="true">⧉</span></button>` : ''}${ref ? `<button type="button" class="loc loc-ref" data-act="copiar" data-texto="${esc(ref)}" title="Copiar la referencia del canal para buscarla en el email"><span>${esc(ref)}</span> <span aria-hidden="true">⧉</span></button>` : ''}</span>`;
  }

  /** «Ordenado» / «No encontrado»: qué papeles he colocado y cuáles no he encontrado. */
  function botonesPapel(T, loc) {
    const ord = T.marcas.ordenados.has(loc);
    const no = T.marcas.noEncontrados.has(loc);
    const l = esc(loc);
    return `<span class="botones-papel"><button type="button" class="btn-papel btn-papel-ok" data-act="papel" data-tipo="ordenado" data-loc="${l}" aria-pressed="${ord}">Ordenado</button><button type="button" class="btn-papel btn-papel-no" data-act="papel" data-tipo="noEncontrado" data-loc="${l}" aria-pressed="${no}">No encontrado</button></span>`;
  }

  /** Enlace a Pagos de Ulysses (para añadir el pago de Booking), solo para copiar. */
  function botonPagos(r) {
    // Solo el número WIL, sin roomStay: Ulysses abre los pagos directamente.
    const url = window.RC.config.enlaceUlysses(String(r.loc).split('/').slice(0, 2).join('/'), 'payment');
    return url ? ` <button type="button" class="loc loc-enlace" data-act="copiar" data-texto="${esc(url)}" title="Copiar el enlace de pagos de Ulysses para añadir el pago de Booking"><span>Enlace pagos</span> <span aria-hidden="true">⧉</span></button>` : '';
  }

  function sitioPapel(r) {
    const rt = window.RC.reservasTab;
    const sitio = rt && rt.sitio(r.locBase);
    if (!sitio) return '';
    const texto = sitio.mes ? `Carpetero ${sitio.mes}: ${sitio.n}/${sitio.total}` : sitio.n ? `Pilón: ${sitio.n}/${sitio.total}` : sitio.separada ? 'Separada' : sitio.sinPapel ? 'Sin papel' : sitio.enCasa ? 'In house' : '';
    return texto ? `<span class="sub">${esc(texto)}</span>` : '';
  }

  function renderArrivals(T) {
    const lotes = Array.from(T.informes.llegadas.values());
    if (!lotes.length) {
      const rango = T.rangoLlegadas();
      return ui.vacio('Arrivals', `Sube el <b>Listado de Llegadas</b> de Ulysses, desde ${rango.desde} hasta ${rango.hasta} (Informes → favoritos → Llegadas → exportar CSV). Ejemplo: <code>Listado de Llegadas - Wilson Barcelona - ${rango.desde.replace(/\//g, '')}.csv</code>`);
    }
    const an = T.calc.arrivals;
    if (!an.length) {
      return ui.vacio('Arrivals', `El listado de Llegadas subido no trae ninguna del <b>${ui.esc(f.fechaCorta(T.diaOperativo()))}</b>. Comprueba el Día del turno o sube las llegadas de esa fecha.`);
    }
    const pendientes = (a) => a.alertas.filter((x) => !T.alertaGestionada(x.id === 'especial' ? 'sinAsignar' : x.id === 'twin1' ? 'twin' : x.id, a.r.loc));
    const fechas = Array.from(new Set(an.map((a) => a.r.llegada))).sort();
    const ticks = an.filter((a) => T.marcas.ticks.has(a.r.loc)).length;
    const deps = an.filter((a) => a.deposito);
    const depHechos = deps.filter((a) => T.marcas.depositos.has(a.r.loc)).length;
    const pct = an.length ? Math.round((ticks / an.length) * 100) : 0;
    let h = `<div class="resumen-chips">
      <span class="progreso"><span class="progreso-txt">Tick <b>${ticks}</b> / ${an.length}</span>
      <span class="barra" role="progressbar" aria-label="Llegadas tickeadas" aria-valuemin="0" aria-valuemax="${an.length}" aria-valuenow="${ticks}"><span class="barra-relleno w-${Math.round(pct / 5) * 5}"></span></span></span>
      <span class="chip ${an.some((a) => a.especialSinAsignar && !T.alertaGestionada('sinAsignar', a.r.loc)) ? 'chip-rojo' : 'chip-verde'}">Especiales sin asignar <b>${an.filter((a) => a.especialSinAsignar && !T.alertaGestionada('sinAsignar', a.r.loc)).length}</b></span>
      <span class="chip ${an.some((a) => a.twin1 && !T.alertaGestionada('twin', a.r.loc)) ? 'chip-rojo' : 'chip-verde'}">Twin con 1 persona <b>${an.filter((a) => a.twin1 && !T.alertaGestionada('twin', a.r.loc)).length}</b></span>
      <span class="chip ${depHechos < deps.length ? 'chip-ambar' : 'chip-verde'}">Depósitos <b>${depHechos} / ${deps.length}</b></span>
      <span class="chip chip-noref">No ref <b>${an.filter((a) => a.noRef).length}</b></span>
      <span class="chip chip-des">Des+ <b>${an.filter((a) => a.desayuno).length}</b></span>
    </div>`;
    // Referencia del canal por reserva: la del listado o, si no, la de SiteMinder (comparación).
    const refSM = new Map();
    for (const d of (T.calc.comparacion && T.calc.comparacion.fechas) || []) {
      for (const i of d.coinciden.concat(d.modificadas)) if (i.g && i.sm && i.sm.ref) refSM.set(i.g.locBase, i.sm.ref);
    }
    const sinTipo = an.filter((a) => !a.r.producto).length;
    if (sinTipo) {
      h += `<p class="mensaje mensaje-aviso impr-no">${ui.plural(sinTipo, 'llegada', 'llegadas')} sin tipo de habitación: falta la columna en este listado${(T.hayInforme('summary') || T.hayInforme('estancia')) ? ' y no salen en el summary' : '; sube el summary de reservas'}. En ellas no se avisa de especiales sin asignar ni de Twin con 1 persona: míralo en el PMS.</p>`;
    }
    for (const fecha of fechas) {
      const lista = an.filter((a) => a.r.llegada === fecha);
      h += `<section class="bloque impr-arrivals"><h3>Arrivals del ${esc(f.etiquetaDia(fecha))} <span class="cuenta">${ui.plural(lista.length, 'habitación', 'habitaciones')} · orden alfabético</span></h3>
      <div class="tabla-scroll"><table class="tabla tabla-turno tabla-arrivals">
        <thead><tr><th class="c-rev">✓</th><th>Titular</th><th>Tipo · hab.</th><th>Personas</th><th>Canal</th><th>Pago</th><th>Hora</th><th>Avisos</th><th>Papel</th></tr></thead>
        <tbody>${lista.map((a) => {
          const r = a.r;
          const tick = T.marcas.ticks.has(r.loc);
          const id = `tick-${ui.idSeguro(r.loc)}`;
          const solucionada = T.alertaGestionada('sinAsignar', r.loc);
          const hab = r.habitacion
            ? `<span class="num-hab">${esc(r.habitacion)}</span>`
            : a.especialSinAsignar && !solucionada ? '<span class="sin-hab">SIN ASIGNAR</span>' : '<span class="hab-libre">sin nº</span>';
          return `<tr class="${pendientes(a).some((x) => x.nivel === 'rojo') ? 'con-rojo' : ''}${tick ? ' es-revisada' : ''}">
            <td class="c-rev"><label class="revisada" for="${id}"><input type="checkbox" id="${id}" data-act="tick" data-loc="${esc(r.loc)}"${tick ? ' checked' : ''}><span class="sr-only">Tick</span></label></td>
            <td><span class="titular">${esc(r.huesped)}</span><span class="sub"><button type="button" class="loc" data-act="copiar" data-texto="${esc(r.loc)}">${esc(r.loc)} <span aria-hidden="true">⧉</span></button>${botonesCopia(r, refSM.get(r.locBase))}</span></td>
            <td><span class="tipo-hab">${esc(r.productoNombre || '¿tipo?')}</span> ${hab}</td>
            <td>${ui.personas(r)}</td>
            <td>${ui.chipCanal(r.canal)}<span class="sub">${esc(r.tarifa.codigo || 'sin tarifa')} · ${f.moneda(r.total)}</span></td>
            <td class="c-fp">${ui.chipPago(a.pago, false, a.r.canal)} ${ui.chipNoRef(a.noRef)}${ui.chipDes(a.desayuno)}</td>
            <td>${esc(r.horaLlegada || '')}</td>
            <td class="c-alertas">${ui.listaAlertas(pendientes(a))}${['sinAsignar', 'twin'].filter((tipo) => tipo === 'sinAsignar' ? a.especialSinAsignar : a.twin1).map((tipo) => window.RC.tabs.alertas.botones(T, tipo + '|' + r.loc)).join('')}</td>
            <td class="c-papel">${sitioPapel(r)}${botonesPapel(T, r.loc)}</td>
          </tr>`;
        }).join('')}</tbody></table></div></section>`;
    }
    h += `<section class="bloque impr-no" aria-labelledby="dep-titulo"><h3 id="dep-titulo">Depósitos rápidos «crédito Booking» (§6)</h3>
      <p class="sub">No ref: en cuanto se ven. Flexibles: el día antes (todas las de mañana).</p>
      ${deps.length ? `<ul class="depositos">${deps.map((a) => {
        const id = `dep-${ui.idSeguro(a.r.loc)}`;
        const hecho = T.marcas.depositos.has(a.r.loc);
        return `<li class="${hecho ? 'es-revisada' : ''}"><label for="${id}"><input type="checkbox" id="${id}" data-act="deposito" data-loc="${esc(a.r.loc)}"${hecho ? ' checked' : ''}>
          <b>${esc(a.r.huesped)}</b> ${a.r.habitacion ? `· hab. ${esc(a.r.habitacion)}` : ''} · ${f.moneda(a.r.total)} <span class="chip ${a.deposito.cuando === 'ya' ? 'chip-rojo' : 'chip-ambar'}">${esc(a.deposito.texto)}</span></label>${botonPagos(a.r)}</li>`;
      }).join('')}</ul>` : '<p class="todo-ok">✓ Ninguna llegada necesita depósito.</p>'}</section>`;
    return h;
  }

  // ---------------------------------------------------------------- C · Ordenar (las hojas en papel, por alfabeto)
  const MONTONES = {
    hoy: { titulo: 'Las de hoy', en: 'En las de hoy', clave: 'Hoy' },
    carpetero: { titulo: 'Carpetero', en: 'En el carpetero', clave: 'Carpetero' },
    juntas: { titulo: 'La pila', en: 'En la pila', clave: 'Juntas' },
  };
  const orden = () => window.RC.reglas.orden;

  const tiene = (conjunto, h) => h.locs.some((l) => conjunto.has(l));
  const fueraDe = (T) => new Set(T.calc.orden.filter((h) => tiene(T.marcas.ordenados, h) || tiene(T.marcas.noEncontrados, h)).map((h) => h.id));
  const cuenta = (T, h) => orden().cuenta(h, T.marcas.orden);
  /** «Ejemplo , Nora» → «Ejemplo, Nora» (solo al enseñarlo: el orden usa el nombre tal cual, como la hoja Arrivals). */
  const quien = (h) => esc(h.nombre.replace(/\s+,/g, ','));

  const diaMes = (m) => `${m.slice(8, 10)}/${m.slice(5, 7)}`;
  /** «20/12 07:25», o «hacia el 17/12» cuando solo se sabe por el número del localizador. */
  function cuando(h) {
    if (h.momento) return `${diaMes(h.momento)} ${h.momento.slice(11, 16)}`;
    if (h.antes && h.despues) return h.antes.slice(0, 10) === h.despues.slice(0, 10) ? `hacia el ${diaMes(h.antes)}` : `entre el ${diaMes(h.antes)} y el ${diaMes(h.despues)}`;
    if (h.antes) return `después del ${diaMes(h.antes)}`;
    if (h.despues) return `antes del ${diaMes(h.despues)}`;
    return '';
  }
  const entro = (h) => (cuando(h) ? `entró ${h.momento ? 'el ' : ''}${cuando(h)}` : 'sin fecha de entrada');

  const botonOrden = (act, id, texto, clase) => `<button type="button" class="${clase || 'btn btn-secundario btn-mini'}" data-act="${act}" data-id="${esc(id)}">${texto}</button>`;

  const chipCancelada = (h) => (h.cancelada ? `<span class="chip chip-sm chip-rojo">Cancelada${typeof h.cancelada === 'string' ? ` el ${diaMes(h.cancelada)}` : ''}</span>` : '');

  // ---- la hoja que no aparece: todo lo que hay en los informes, para verlo e imprimirlo
  const datosFicha = (T, h) => window.RC.reglas.ficha.ficha(h, T.fuentesFicha());
  const fichaEn = (id, donde) => !!vista.ficha && vista.ficha.id === id && vista.ficha.donde === donde;

  function cuerpoFicha(d) {
    return `<dl class="orden-datos">${d.datos.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${d.habitaciones.length ? `<h5>Habitaciones</h5><ul>${d.habitaciones.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${d.notas.length ? `<h5>Notas</h5>${d.notas.map((x) => `<p class="orden-nota">${esc(x)}</p>`).join('')}` : ''}`;
  }

  function fichaHtml(T, h, donde) {
    if (!fichaEn(h.id, donde)) return '';
    const falta = tiene(T.marcas.noEncontrados, h);
    return `<div class="orden-ficha" id="orden-ficha" tabindex="-1" role="region" aria-label="Datos de la reserva">
      <div class="orden-botones">${botonOrden('orden-imprimir', h.id, 'Imprimir hoja (A4)', 'btn btn-primario')}
        ${falta ? '' : botonOrden('orden-falta', h.id, 'No la encuentro', 'btn btn-secundario orden-confirmar')}
        ${botonOrden('orden-sacar', h.id, falta ? 'Ha aparecido: ya la tengo' : 'Ha aparecido', 'btn btn-secundario')}
        ${botonOrden('orden-cerrar', h.id, 'Cerrar', 'btn btn-secundario')}</div>
      <p class="sub">Todo lo que dicen los informes de esta reserva.</p>
      ${cuerpoFicha(datosFicha(T, h))}</div>`;
  }

  /** La copia en A4: va fuera de las pestañas y solo existe mientras se imprime. */
  function imprimirFicha(T, h) {
    let hoja = document.getElementById('hoja-copia');
    if (!hoja) {
      hoja = document.createElement('div');
      hoja.id = 'hoja-copia';
      hoja.className = 'hoja-copia';
      document.body.appendChild(hoja);
      window.addEventListener('afterprint', () => { hoja.innerHTML = ''; });
    }
    hoja.innerHTML = `<p class="copia-aviso">COPIA hecha con los datos de los informes. No es la confirmación original.</p>
      <h1>${quien(h)}</h1>
      <p class="copia-fechas">${h.llegada ? f.fechaCorta(h.llegada) : '¿?'} → ${h.salida ? f.fechaCorta(h.salida) : '¿?'}${h.cancelada ? ' · CANCELADA' : ''}</p>
      ${cuerpoFicha(datosFicha(T, h))}
      <p class="copia-pie">Hecha el ${f.fechaCorta(f.isoHoy())} a las ${new Date().toTimeString().slice(0, 5)}.</p>`;
    ui.imprimir('copia');
  }

  // ---- deshacer: cada paso guarda cómo estaba antes (solo localizadores y ajustes, se conserva al recargar)
  const PASOS = {
    'orden-sacar': 'Ya la tengo', 'orden-falta': 'No la encuentro', 'orden-devolver': 'Devolver', 'orden-delante': 'La tengo delante',
    'orden-sincorte': 'Volver al orden inicial', 'orden-otro': 'Cambiar de montón', 'orden-vuelta': 'Dar la vuelta',
    'orden-noche': 'Cambiar', 'orden-juntas': 'Las de hoy', 'orden-hoja': 'Contar o no',
  };
  const ajustesSinHistorial = (a) => JSON.stringify(Object.assign({}, a, { historial: undefined }));

  function botonDeshacer(T) {
    const ultimo = (T.marcas.orden.historial || []).slice(-1)[0];
    const h = ultimo && T.calc.orden.find((x) => x.id === ultimo.id);
    const que = ultimo ? `<span class="orden-que">${PASOS[ultimo.act] || ''}${h ? ` · ${quien(h)}` : ''}</span>` : '';
    return `<button type="button" class="btn orden-deshacer" data-act="orden-deshacer"${ultimo ? '' : ' disabled'}><b><span aria-hidden="true">↶</span> Deshacer</b>${que}</button>`;
  }

  /** Las otras formas del nombre de una hoja y, si cambian la inicial, en qué letra mirar además. */
  function formas(T, h) {
    const fu = T.fuentesFicha();
    const sm = h.ref ? window.RC.reglas.cruce.entradasSM(fu.sm, fu.rooms).find((e) => e.ref === h.ref) : null;
    // Cancelada que solo está en SiteMinder: el orden apellido/nombre se ha deducido.
    return window.RC.reglas.nombres.deReserva({ nombre: h.nombre.replace(/\s+,/g, ','), loc: h.id.startsWith('sm:') ? '' : h.id, adivinado: h.id.startsWith('sm:') },
      { summary: fu.summary, llegadas: fu.llegadas, sm });
  }
  function formasHtml(T, h) {
    const { alternativas, letras } = formas(T, h);
    const letra = letras.length ? `<p class="sub">Puede que esté en la letra ${letras.join(' o en la ')}.</p>` : '';
    return ui.otrosNombres(alternativas) + letra;
  }

  function sitioHtml(s) {
    if (!s.monton) return '<p class="orden-sitio">No sé dónde está: sube las habitaciones de SiteMinder para saber cuándo entró.</p>';
    const lados = [s.delante && `detrás de <b>${quien(s.delante)}</b>`, s.detras && `delante de <b>${quien(s.detras)}</b>`].filter(Boolean);
    const aprox = s.conCanceladas ? `<p class="orden-sub">≈ <b>${s.conCanceladas.puesto}</b> de ${s.conCanceladas.total} si siguen las canceladas</p>`
      : s.hoja.cancelada ? '<p class="orden-sub">aproximado, si no la han quitado</p>' : '';
    return `<p class="orden-sitio"><span class="orden-monton">${MONTONES[s.monton].en}</span> <span class="orden-puesto">puesto <b>${s.puesto}</b> de ${s.total}</span> <span class="orden-zona">${s.zona}</span></p>${aprox}
      <p class="orden-lados">${lados.length ? lados.join(' y ') : 'Es la única que queda ahí'}</p>`;
  }

  /** Una de las hojas del huésped que toca, con su sitio y sus botones. */
  function hojaSiguiente(T, s, varias) {
    const h = s.hoja;
    const estadoHoja = h.cancelada ? `<p class="orden-cancelada">${chipCancelada(h)} <b>Apártala.</b></p>`
      : varias ? '<p class="orden-vale"><span class="chip chip-sm">Esta es la que vale</span></p>' : '';
    const mod = h.modificada
      ? `<p class="orden-ojo">Modificada el ${diaMes(h.modificada)}${s.puestoSiModificada ? `: si no está ahí, mira hacia el puesto ${s.puestoSiModificada}` : ''}.</p>` : '';
    return `<div class="orden-una${h.cancelada ? ' es-cancelada' : ''}">${estadoHoja}
      ${sitioHtml(s)}
      <p class="sub">${entro(h)} · ${ui.plural(h.noches, 'noche', 'noches')}${h.habitaciones > 1 ? ` · ${h.habitaciones} habitaciones` : ''}${h.ref ? ` · ref. ${esc(h.ref)}` : ''}</p>
      ${mod}
      ${fichaEn(h.id, 'sig') ? '' : `<div class="orden-botones">${botonOrden('orden-sacar', h.id, 'Ya la tengo', 'btn btn-primario')}${botonOrden('orden-no', h.id, 'No está', 'btn btn-secundario')}</div>`}
      ${fichaHtml(T, h, 'sig')}</div>`;
  }

  function tarjetaSiguiente(T, s) {
    if (!s) return '<p class="todo-ok orden-fin">✓ No queda ninguna hoja por sacar.</p>';
    const varias = s.hojas.length > 1;
    const sigue = s.despues.length ? `<p class="sub">Después: ${s.despues.map(quien).join(' · ')}</p>` : '';
    return `<section class="orden-sig" aria-label="Siguiente por orden alfabético">
      <p class="sub">Siguiente por orden alfabético</p>
      <h3 class="orden-nombre">${quien(s.hoja)}</h3>
      ${formasHtml(T, s.hoja)}
      ${varias ? `<p><b>Tiene ${s.hojas.length} hojas</b> con las mismas fechas de llegada.</p>` : ''}
      ${s.hojas.map((x) => hojaSiguiente(T, x, varias)).join('')}
      ${sigue}</section>`;
  }

  function montonHtml(T, m, s) {
    const info = MONTONES[m.id];
    const juntas = m.id === 'juntas';
    const nocheNueva = !!T.marcas.orden.nocheNuevaDelante;
    const deNoche = m.id === 'hoy' ? '' : `<p class="sub">Por noches, la última delante; dentro de cada noche, la más ${nocheNueva ? 'nueva' : 'antigua'} delante.
      <button type="button" class="btn-link" data-act="orden-noche" data-id="${m.id}">Cambiar</button></p>`;
    const hayCanceladas = m.hojas.some((h) => h.cancelada);
    let activas = 0;
    const filas = m.hojas.map((h, i) => {
      // Número grande: puesto sin las canceladas. Pequeño: puesto aproximado si siguen en la pila.
      if (!h.cancelada) activas += 1;
      const aprox = h.cancelada || activas !== i + 1 ? `<small>≈${i + 1}</small>` : '';
      const abierta = vista.abierta === h.id;
      const toca = s && s.hojas.some((x) => x.hoja.id === h.id);
      return `<li class="orden-hoja${toca ? ' es-siguiente' : ''}${h.cancelada ? ' es-cancelada' : ''}">
        <button type="button" class="orden-fila" data-act="orden-elegir" data-id="${esc(h.id)}" aria-expanded="${abierta}">
          <b class="orden-n">${h.cancelada ? '–' : activas}${aprox}</b><span class="orden-quien">${quien(h)}</span>
          <span class="orden-cuando">${esc(cuando(h))}${h.modificada ? ' · modif.' : ''}${h.cancelada ? ' · <b class="orden-canc">cancelada</b>' : ''}</span></button>
        ${abierta ? `<div class="orden-acciones">${botonOrden('orden-sacar', h.id, 'Ya la tengo')}${botonOrden('orden-no-fila', h.id, 'No está')}${botonOrden('orden-delante', h.id, 'La tengo delante')}${juntas ? '' : botonOrden('orden-otro', h.id, `Está en ${m.id === 'hoy' ? 'el carpetero' : 'las de hoy'}`)}${h.aMano ? botonOrden('orden-hoja', h.id, 'No tiene hoja') : ''}</div>` : ''}
        ${abierta && !fichaEn(h.id, 'fila') ? formasHtml(T, h) : ''}
        ${fichaHtml(T, h, 'fila')}
      </li>`;
    }).join('');
    const vueltas = juntas ? '' : `<button type="button" class="btn-link" data-act="orden-vuelta" data-id="${m.id}" aria-pressed="${!!T.marcas.orden[`vuelta${info.clave}`]}">Dar la vuelta</button>`;
    const cortada = T.marcas.orden[`arriba${info.clave}`] ? ` <button type="button" class="btn-link" data-act="orden-sincorte" data-id="${m.id}">Volver al orden inicial</button>` : '';
    return `<section class="orden-pila" aria-label="${info.titulo}">
      <div class="orden-pila-cab"><h4>${info.titulo} <span class="cuenta">${m.hojas.length}</span></h4><span>${vueltas}${cortada}</span></div>
      <p class="sub">La 1 es la de delante${juntas || !T.marcas.orden[`vuelta${info.clave}`] ? '' : ' (dado la vuelta)'}${hayCanceladas ? '. El número con ≈ es el puesto si siguen las canceladas' : ''}</p>${deNoche}
      ${m.hojas.length ? `<ol class="orden-lista">${filas}</ol>` : '<p class="sub">Nada aquí.</p>'}</section>`;
  }

  /** Las que no se cuentan: hechas a mano (o marcadas «No tiene hoja»). */
  function sinHoja(T) {
    const lista = T.calc.orden.filter((h) => !cuenta(T, h)).sort(orden().porNombre);
    if (!lista.length) return '';
    return `<div class="orden-sinhoja"><p><b>Sin contar, puede que no tengan hoja</b> (hechas a mano):</p>
      <ul>${lista.map((h) => `<li><span>${quien(h)} <span class="sub">${esc(cuando(h))}</span></span> ${botonOrden('orden-hoja', h.id, 'Sí la tengo: contarla')}</li>`).join('')}</ul></div>`;
  }

  function apartadas(T, conjunto, id, titulo) {
    const lista = T.calc.orden.filter((h) => tiene(conjunto, h)).sort(orden().porNombre);
    if (!lista.length) return '';
    return `<details class="orden-apartadas" data-detalles="${id}"${vista.detalles[id] ? ' open' : ''}><summary>${titulo} <span class="cuenta">${lista.length}</span></summary>
      <ul>${lista.map((h) => `<li><span>${quien(h)} <span class="sub">${esc(cuando(h))}${h.ref ? ` · ref. ${esc(h.ref)}` : ''}</span> ${chipCancelada(h)}</span>
        <span class="orden-par">${id === 'no' ? botonOrden('orden-ver', h.id, 'Ver e imprimir') : ''}${botonOrden('orden-devolver', h.id, 'Devolver')}</span>
        ${id === 'no' ? fichaHtml(T, h, 'falta') : ''}</li>`).join('')}</ul></details>`;
  }

  /** Si faltan varias de la misma noche, lo normal es que estén juntas en otro sitio. */
  function mismaNoche(T) {
    const noches = new Map();
    for (const h of T.calc.orden) {
      if (h.noche && tiene(T.marcas.noEncontrados, h)) noches.set(h.noche, (noches.get(h.noche) || []).concat(h));
    }
    return Array.from(noches).filter(([, l]) => l.length > 1)
      .map(([n, l]) => `<p class="orden-ojo">Faltan ${l.length} que entraron el ${diaMes(n)} (${l.map(quien).join(' · ')}): seguramente están juntas en otro sitio.</p>`).join('');
  }

  function renderOrdenar(T) {
    const lista = T.calc.orden;
    if (!lista.length) {
      const rango = T.rangoLlegadas();
      return ui.vacio('Ordenar las hojas', `Sube el <b>Listado de Llegadas</b> de Ulysses, desde ${rango.desde} hasta ${rango.hasta}. Con las <b>habitaciones de SiteMinder</b> (por check-in del ${f.fechaCorta(T.diaOperativo())}) y el <b>summary</b> salen además las fechas de entrada.`);
    }
    const ajustes = T.marcas.orden;
    const fuera = fueraDe(T);
    const s = orden().siguiente(lista, ajustes, fuera);
    const montones = orden().montones(lista, ajustes, fuera);
    const dia = lista[0].llegada;
    const seg = (v, texto) => `<button type="button" class="btn-seg" data-act="orden-juntas" data-id="${v}" aria-pressed="${(ajustes.juntas || 'no') === v}">${texto}</button>`;
    const contadas = lista.filter((h) => cuenta(T, h));
    const fueraN = contadas.filter((h) => fuera.has(h.id)).length;
    const canceladas = contadas.filter((h) => h.cancelada).length;
    const conFecha = lista.some((h) => h.deHoy !== null);
    return `<div class="orden impr-no">
      <p class="sub">Hojas de las llegadas del ${esc(f.etiquetaDia(dia))}: ${contadas.length}${canceladas ? ` (${ui.plural(canceladas, 'cancelada', 'canceladas')})` : ''}. El puesto es aproximado.${T.informes.siteminder.length || T.informes.smrooms.length ? '' : ' Sin SiteMinder no sé cuáles canceladas hay.'}</p>
      <div class="orden-cab">
        <span>Las de hoy:</span> <div class="vista" role="group" aria-label="¿Has guardado las de hoy en el carpetero?">${seg('no', 'Aparte')}${seg('una', 'Guardadas una a una')}${seg('monton', 'Montón puesto delante')}</div>
        <span class="orden-hechas"><b>${fueraN}</b> de ${contadas.length} fuera</span>
      </div>
      ${conFecha ? '' : '<p class="orden-ojo">No sé cuáles han entrado hoy: sube el summary o las habitaciones de SiteMinder. De momento van todas en el carpetero.</p>'}
      <div class="orden-cuerpo">
        <div>${tarjetaSiguiente(T, s)}
          ${sinHoja(T)}
          ${apartadas(T, T.marcas.ordenados, 'sacadas', 'Sacadas')}
          ${apartadas(T, T.marcas.noEncontrados, 'no', 'Hojas que faltan')}
          ${mismaNoche(T)}</div>
        <div class="orden-montones">${montones.map((m) => montonHtml(T, m, s)).join('')}</div>
      </div>
      ${botonDeshacer(T)}</div>`;
  }

  /** Acciones de «Ordenar». Devuelve el selector que debe recuperar el foco, o null si no era una. */
  function accionOrdenar(T, act, id) {
    const a = T.marcas.orden;
    const hoja = (T.calc.orden || []).find((h) => h.id === id);
    const sel = (x, i) => `#tab-llegadas [data-act="${x}"]${i ? `[data-id="${CSS.escape(i)}"]` : ''}`;
    const marcar = (conjunto, otro) => { for (const l of hoja.locs) { otro.delete(l); conjunto.add(l); } vista.abierta = null; vista.ficha = null; };
    const montonDe = () => orden().montones(T.calc.orden, a, new Set()).find((m) => m.hojas.some((h) => h.id === id));

    if (act === 'orden-elegir') { vista.abierta = vista.abierta === id ? null : id; vista.ficha = null; return sel('orden-elegir', id); }
    if (act === 'orden-no') { vista.ficha = { id, donde: 'sig' }; return '#orden-ficha'; }
    if (act === 'orden-no-fila') { vista.ficha = { id, donde: 'fila' }; return '#orden-ficha'; }
    if (act === 'orden-ver') { vista.ficha = fichaEn(id, 'falta') ? null : { id, donde: 'falta' }; return sel('orden-ver', id); }
    if (act === 'orden-cerrar') { const era = vista.ficha && vista.ficha.donde; vista.ficha = null; return sel(era === 'falta' ? 'orden-ver' : era === 'fila' ? 'orden-elegir' : 'orden-no', id); }
    if (act === 'orden-imprimir') { if (hoja) imprimirFicha(T, hoja); return sel('orden-imprimir', id); }

    if (act === 'orden-deshacer') {
      const paso = (a.historial || []).pop();
      if (paso) {
        for (const [l, ordenado, falta] of paso.m) {
          T.marcas.ordenados[ordenado ? 'add' : 'delete'](l);
          T.marcas.noEncontrados[falta ? 'add' : 'delete'](l);
        }
        T.marcas.orden = Object.assign(JSON.parse(paso.a), { historial: a.historial });
        vista.abierta = null;
        vista.ficha = null;
      }
      return sel('orden-deshacer');
    }
    if (!PASOS[act]) return null;

    const antes = {
      act, id,
      m: (hoja ? hoja.locs : []).map((l) => [l, T.marcas.ordenados.has(l), T.marcas.noEncontrados.has(l)]),
      a: ajustesSinHistorial(a),
    };
    let foco;
    switch (act) {
      case 'orden-sacar': marcar(T.marcas.ordenados, T.marcas.noEncontrados); foco = sel('orden-sacar'); break;
      case 'orden-falta':
        marcar(T.marcas.noEncontrados, T.marcas.ordenados);
        ui.toast('Apuntada en «Hojas que faltan»: desde ahí puedes imprimirla');
        foco = sel('orden-sacar');
        break;
      case 'orden-devolver':
        for (const l of hoja.locs) { T.marcas.ordenados.delete(l); T.marcas.noEncontrados.delete(l); }
        vista.ficha = null;
        foco = sel('orden-deshacer');
        break;
      case 'orden-delante': {
        const m = montonDe();
        if (m) a[`arriba${MONTONES[m.id].clave}`] = id;
        vista.abierta = null;
        foco = sel('orden-elegir', id);
        break;
      }
      case 'orden-otro': {
        const otro = new Set(a.otro || []);
        if (!otro.delete(id)) otro.add(id);
        a.otro = Array.from(otro);
        if (a.arribaHoy === id) delete a.arribaHoy;
        if (a.arribaCarpetero === id) delete a.arribaCarpetero;
        foco = sel('orden-elegir', id);
        break;
      }
      case 'orden-vuelta':
        a[`vuelta${MONTONES[id].clave}`] = !a[`vuelta${MONTONES[id].clave}`];
        delete a[`arriba${MONTONES[id].clave}`];
        delete a.arribaJuntas;
        foco = sel('orden-vuelta', id);
        break;
      case 'orden-sincorte': delete a[`arriba${MONTONES[id].clave}`]; foco = sel('orden-vuelta', id); break;
      case 'orden-juntas': a.juntas = id === 'no' ? '' : id; delete a.arribaJuntas; foco = sel('orden-juntas', id); break;
      case 'orden-noche': a.nocheNuevaDelante = !a.nocheNuevaDelante; delete a.arribaCarpetero; delete a.arribaJuntas; foco = sel('orden-noche', id); break;
      case 'orden-hoja': {
        const estaba = cuenta(T, hoja);
        a.con = (a.con || []).filter((x) => x !== id);
        a.sin = (a.sin || []).filter((x) => x !== id);
        if (cuenta(T, hoja) === estaba) (estaba ? a.sin : a.con).push(id);
        vista.abierta = null;
        foco = sel('orden-sacar');
        break;
      }
      default:
    }
    // Solo se apunta si de verdad cambió algo (pulsar la opción ya elegida no es un paso).
    const cambio = antes.a !== ajustesSinHistorial(a) || antes.m.some(([l, o, n]) => o !== T.marcas.ordenados.has(l) || n !== T.marcas.noEncontrados.has(l));
    if (cambio) a.historial = (a.historial || []).concat(antes).slice(-200);
    return foco;
  }

  // Una ausencia en Arrivals nunca prueba que se haya cancelado una reserva.
  function cancelaciones(T) {
    const { reglas, rules, comun, config } = window.RC;
    const { sm, rooms, summary, arrivals } = T.fuentesFicha();
    const dia = T.diaOperativo();
    const reservas = summary.filter(r => r.llegada === dia);
    const canales = reglas.cruce.entradasSM(sm, rooms).filter(e => e.llegada === dia);
    const fichas = [];
    const vistos = new Set();
    const comparadas = T.calc.comparacion?.fechas.find(d => d.fecha === dia)?.canceladas || [];
    function agregar(e, filas) {
      const refs = new Set([e?.ref, ...filas.flatMap(r => [r.refOta, r.refCm])].filter(Boolean));
      const bases = new Set(filas.map(r => comun.partirLoc(r.loc).locBase));
      const entradas = arrivals.filter(({ r }) => refs.has(r.otaRef) || bases.has(r.locBase));
      const fecha = e?.canceladaEn?.slice(0, 10);
      const hoy = fecha === T.dia;
      const anuladas = filas.filter(r => rules.esCancelada(r));
      const parcial = e && e.estado !== 'cancelled' && e.canceladaEn;
      const posible = e?.ref && comparadas.find(x => x.sm.ref === e.ref && x.activaEnUlysses);
      const conflicto = entradas.length || filas.length > anuladas.length || (e && e.estado !== 'cancelled');
      const locs = new Set([...filas.map(r => r.loc), ...entradas.map(a => a.r.loc)]);
      const enlaces = Array.from(locs, loc => `${copia(loc)} ${copia(config.enlaceUlysses(loc), 'Copiar enlace Ulysses')}`).join(' ');
      const datos = anuladas.map(r => `<p>Ulysses · ${esc(r.titular)} · ${esc(r.canal.nombre)} · ${esc(r.tipoHab)} · ${f.fechaCorta(r.llegada)} → ${f.fechaCorta(r.salida)} · ${f.moneda(r.total)}</p>`).join('');
      fichas.push({ hoy, fecha, html: `<article class="ficha">
        <b>${parcial ? 'Habitación cancelada o estados distintos' : 'Cancelada'}${hoy ? ' hoy' : fecha ? '' : ' · fecha de cancelación desconocida'}</b>
        ${conflicto ? '<p class="orden-cancelada">Revisar antes de apartar la hoja. Hay una entrada o estados distintos para esta referencia.</p>' : ''}
        ${!conflicto && posible ? '<p class="orden-cancelada">Posible coincidencia activa en Ulysses. Comprueba en la vista A antes de apartar la hoja.</p>' : ''}
        ${e ? canceladaSM(e, e) : ''}${datos}
        ${Array.from(refs).filter(ref => ref !== e?.ref).map(ref => copia(ref)).join(' ')} ${enlaces}
        <p>Forma de pago · ${entradas.length ? entradas.map(a => esc(a.r.habitacion || '?') + ' · ' + esc(a.pago.texto)).join(' / ') : '?'} · Tipo de tarjeta sin confirmar</p>
        </article>` });
    }
    function copia(valor, titulo) {
      return valor ? `<button type="button" class="loc loc-copia" data-act="copiar" data-texto="${esc(valor)}">${esc(titulo || valor)} ⧉</button>` : '';
    }
    for (const e of canales) {
      const filas = reservas.filter(r => e.ref && (r.refOta === e.ref || r.refCm === e.ref));
      if (e.estado !== 'cancelled' && !e.canceladaEn && !filas.some(r => rules.esCancelada(r))) continue;
      filas.forEach(r => vistos.add(r));
      agregar(e, filas);
    }
    for (const r of reservas) {
      if (vistos.has(r) || !rules.esCancelada(r)) continue;
      const filas = reservas.filter(x => comun.partirLoc(x.loc).locBase === comun.partirLoc(r.loc).locBase);
      filas.forEach(x => vistos.add(x));
      agregar(null, filas);
    }
    const hoy = fichas.filter(x => x.hoy);
    const resto = fichas.filter(x => !x.hoy).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
    return `<h3>Entrada prevista el ${f.fechaCorta(dia)} · ${fichas.length} para revisar</h3>
      <p>Se revisan todas las reservas de mañana de los informes cargados, incluidas las de fuera del carpetero. Busca la referencia en el correo antes de apartarlas. Que falte una hoja en Arrivals no demuestra la cancelación.</p>
      <p>SiteMinder · Descarga reservas con todos los estados y habitaciones por fecha de entrada para ver «Cancelled At». Ulysses · El Summary por fecha de creación puede omitir reservas antiguas.</p>
      ${T.informes.llegadas.has(dia) ? '' : '<b>Falta Arrivals de mañana para comprobar si siguen en el listado.</b>'}
      <h3>Canceladas el ${f.fechaCorta(T.dia)} · ${hoy.length}</h3>${hoy.map(x => x.html).join('')}
      <h3>Otras fechas o sin fecha · ${resto.length}</h3>${resto.map(x => x.html).join('')}`;
  }

  function render(T) {
    const cont = document.getElementById('tab-llegadas');
    const conDatos = T.informes.siteminder.length || T.informes.llegadas.size || T.informes.smrooms.length || T.reservas().length;
    if (!conDatos) {
      cont.innerHTML = ui.vacio('Llegadas de mañana', `Sube el <b>Listado de Llegadas</b> que incluya el ${f.fechaCorta(T.diaOperativo())} y el <b>informe de reservas de SiteMinder</b> (${f.fechaCorta(T.diaOperativo())} – ${f.fechaCorta(T.diaOperativo())}). Se comparan solos.`);
      return;
    }
    cont.innerHTML = `
      <div class="tab-cab">
        <div class="vista" role="group" aria-label="Vista de llegadas">
          <button type="button" class="btn-seg" data-act="modo" data-modo="comparacion" aria-pressed="${vista.modo === 'comparacion'}">A · SiteMinder ↔ Ulysses</button>
          <button type="button" class="btn-seg" data-act="modo" data-modo="arrivals" aria-pressed="${vista.modo === 'arrivals'}">B · Arrivals</button>
          <button type="button" class="btn-seg" data-act="modo" data-modo="ordenar" aria-pressed="${vista.modo === 'ordenar'}">C · Ordenar</button>
          <button type="button" class="btn-seg" data-act="modo" data-modo="cancelaciones" aria-pressed="${vista.modo === 'cancelaciones'}">D · Canceladas</button>
        </div>
        <div class="tab-botones">${vista.modo === 'arrivals' && T.informes.llegadas.size ? '<button type="button" class="btn btn-secundario btn-pequeno" data-act="imprimir" data-variante="arrivals">Imprimir arrivals</button>' : ''}</div>
      </div>
      ${{ comparacion: renderComparacion, arrivals: renderArrivals, ordenar: renderOrdenar, cancelaciones }[vista.modo](T)}`;
  }

  function enlazar(T) {
    const cont = document.getElementById('tab-llegadas');
    cont.addEventListener('click', (e) => {
      const p = e.target.closest('[data-act="papel"]');
      if (p) {
        const loc = p.dataset.loc;
        const [mio, otro] = p.dataset.tipo === 'ordenado' ? [T.marcas.ordenados, T.marcas.noEncontrados] : [T.marcas.noEncontrados, T.marcas.ordenados];
        if (mio.has(loc)) mio.delete(loc); else { mio.add(loc); otro.delete(loc); }
        T.cambioMarcas('llegadas', `[data-act="papel"][data-tipo="${p.dataset.tipo}"][data-loc="${CSS.escape(loc)}"]`);
        return;
      }
      const o = e.target.closest('[data-act^="orden-"]');
      if (o) {
        const foco = accionOrdenar(T, o.dataset.act, o.dataset.id);
        if (foco) T.cambioMarcas('llegadas', foco);
        // Al abrir los datos de una reserva se enseñan desde arriba, no desde los botones.
        if (['orden-no', 'orden-no-fila', 'orden-ver'].includes(o.dataset.act)) {
          const ficha = document.getElementById('orden-ficha');
          if (ficha) ficha.scrollIntoView({ block: 'start' });
        }
        return;
      }
      const b = e.target.closest('[data-act="modo"]');
      if (!b) return;
      vista.modo = b.dataset.modo;
      render(T);
      const nuevo = cont.querySelector(`[data-modo="${b.dataset.modo}"]`);
      if (nuevo) nuevo.focus();
    });
    // Que las listas plegadas sigan como estaban al repintar.
    cont.addEventListener('toggle', (e) => { if (e.target.dataset.detalles) vista.detalles[e.target.dataset.detalles] = e.target.open; }, true);
    cont.addEventListener('change', (e) => {
      const c = e.target;
      const conjunto = c.dataset.act === 'tick' ? T.marcas.ticks : c.dataset.act === 'deposito' ? T.marcas.depositos : null;
      if (!conjunto) return;
      if (c.checked) conjunto.add(c.dataset.loc); else conjunto.delete(c.dataset.loc);
      T.cambioMarcas('llegadas', `[data-act="${c.dataset.act}"][data-loc="${CSS.escape(c.dataset.loc)}"]`);
    });
  }

  /** Para que la checklist pueda abrir directamente una de las vistas. */
  function modo(m) { vista.modo = m; }

  window.RC.tabs = window.RC.tabs || {};
  window.RC.tabs.llegadas = { render, enlazar, modo };
})();
