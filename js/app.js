/*
 * ReserveChecker · Interfaz. Todo en memoria: nada se envía ni se guarda.
 */
(function () {
  'use strict';
  const { config, format: f, parser, rules } = window.RC;
  const $ = (sel) => document.querySelector(sel);
  const esc = f.escapeHtml;

  // ---------------------------------------------------------------- estado (solo memoria)
  const FILTROS_INICIALES = {
    mes: 'todos', buscar: '', ocultarHoy: false, soloAlertas: false, canceladas: false,
    ocultarRevisadas: false, creacionDesde: '', creacionHasta: '', alerta: null,
  };
  const estado = {
    lotes: [],
    reservas: [],
    alertas: new Map(),
    revisadas: new Set(),
    hechos: new Set(),
    abiertos: new Set(),
    filtros: Object.assign({}, FILTROS_INICIALES),
    vista: window.matchMedia('(min-width: 900px)').matches ? 'tabla' : 'tarjetas',
    tema: 'auto',
    hoy: f.isoHoy(),
  };

  // ---------------------------------------------------------------- utilidades
  function sumarDias(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  }
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const esActiva = (r) => rules.categoriaEstado(r) === 'activa';
  const esCancelada = (r) => rules.categoriaEstado(r) === 'cancelada';
  const alertasDe = (r) => estado.alertas.get(r.loc) || [];

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('visible'), 2600);
  }

  function mostrarMensajes(lista, tipo) {
    const destino = estado.lotes.length ? $('#mensajes') : $('#errores-vacio');
    if (!lista.length) return;
    const html = lista.map((m) => `<p class="mensaje mensaje-${tipo}">${esc(m)}</p>`).join('');
    destino.insertAdjacentHTML('beforeend', html);
  }
  function limpiarMensajes() {
    $('#mensajes').innerHTML = '';
    $('#errores-vacio').innerHTML = '';
  }

  // ---------------------------------------------------------------- carga de archivos
  function decodificarTexto(buffer) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch (e) {
      return new TextDecoder('windows-1252').decode(buffer);
    }
  }

  async function procesarArchivos(lista) {
    const archivos = Array.from(lista || []).sort((a, b) => a.lastModified - b.lastModified);
    if (!archivos.length) return;
    limpiarMensajes();
    const errores = [];
    const avisos = [];
    let nuevas = 0;
    const antes = estado.reservas.length;
    for (const archivo of archivos) {
      const tipo = parser.tipoArchivo(archivo.name);
      if (!tipo) {
        errores.push(`"${archivo.name}": formato no reconocido. Usa un export .tsv, .csv o .xlsx del PMS.`);
        continue;
      }
      try {
        const buffer = await archivo.arrayBuffer();
        if (!buffer.byteLength) throw new parser.ErrorImportacion(`El archivo "${archivo.name}" está vacío.`);
        const lote = tipo === 'xlsx'
          ? parser.parseXlsx(buffer, archivo.name, window.XLSX)
          : parser.parseTexto(decodificarTexto(buffer), archivo.name);
        estado.lotes.push({ archivo: archivo.name, reservas: lote.reservas, avisos: lote.avisos });
        avisos.push(...lote.avisos.map((a) => `${archivo.name}: ${a}`));
        nuevas += lote.reservas.length;
      } catch (e) {
        errores.push(e instanceof parser.ErrorImportacion ? e.message : `No se pudo leer "${archivo.name}". ¿Es un export del PMS?`);
        if (!(e instanceof parser.ErrorImportacion)) console.error(e);
      }
    }
    recalcular();
    render();
    mostrarMensajes(errores, 'error');
    mostrarMensajes(avisos.slice(0, 20), 'aviso');
    if (nuevas) {
      const repetidas = antes + nuevas - estado.reservas.length;
      toast(`${plural(estado.reservas.length, 'reserva', 'reservas')} en total` +
        (repetidas ? ` · ${plural(repetidas, 'repetida sustituida', 'repetidas sustituidas')} por la del último archivo` : ''));
    }
  }

  function recalcular() {
    estado.reservas = parser.ordenar(parser.combinar(estado.lotes));
    estado.alertas = rules.evaluar(estado.reservas, { hoy: estado.hoy });
    const locs = new Set(estado.reservas.map((r) => r.loc));
    for (const s of [estado.revisadas, estado.hechos, estado.abiertos]) {
      for (const loc of s) if (!locs.has(loc)) s.delete(loc);
    }
    const meses = new Set(estado.reservas.map((r) => r.llegada.slice(0, 7)));
    if (estado.filtros.mes !== 'todos' && !meses.has(estado.filtros.mes)) estado.filtros.mes = 'todos';
  }

  function borrarTodo() {
    estado.lotes = [];
    estado.reservas = [];
    estado.alertas = new Map();
    estado.revisadas.clear();
    estado.hechos.clear();
    estado.abiertos.clear();
    estado.filtros = Object.assign({}, FILTROS_INICIALES);
    sincronizarControles();
    limpiarMensajes();
    $('#input-archivos').value = '';
    render();
    toast('Datos borrados de la memoria');
    $('#dropzone').focus();
  }

  // ---------------------------------------------------------------- datos de ejemplo (ficticios)
  function datosEjemplo() {
    const h = estado.hoy;
    const d = (n) => f.fechaCorta(sumarDias(h, n));
    const cab = parser.COLUMNAS.map((c) => c.cabecera).join('\t');
    const filas = [
      ['WIL/00900001', d(1), d(2), 1, 1, 'EJEMPLO , ANA', 'SELF (DIRECTOS)', 'Twin', 'Sólo Alojamiento', '102', '1 / 0', '95.00', '95.00', '0.00', `${d(-1)} 22:15`, '', '', 'Reservada'],
      ['WIL/00900002', d(1), d(4), 1, 3, 'prueba garcía , luis', 'BOOKING.COM', 'Doble con Balcón', 'Alojamiento y Desayuno', '', '2 / 0', '412.50', '0.00', '412.50', `${d(-1)} 23:40`, '', '', 'Reservada'],
      ['WIL/00900003', d(3), d(5), 1, 2, 'Muestra , Carla', 'SELF (DIRECTOS)', 'Doble', 'Sólo Alojamiento', '', '2 / 1', '1,180.00', '500.00', '680.00', `${d(0)} 00:20`, '', '', 'Reservada'],
      ['WIL/00900004', d(33), d(36), 2, 6, 'Ficticia SL , Grupo', 'EXPEDIA TRAVEL', 'King', 'Sólo Alojamiento', '301', '4 / 0', '2,073.12', '0.00', '2,073.12', `${d(0)} 01:05`, '', '', 'Reservada'],
    ];
    const tsv = [cab].concat(filas.map((f2) => f2.join('\t'))).join('\n');
    const lote = parser.parseTexto(tsv, 'ejemplo (ficticio).tsv');
    estado.lotes.push({ archivo: 'ejemplo (ficticio).tsv', reservas: lote.reservas, avisos: [] });
    limpiarMensajes();
    recalcular();
    render();
    toast('Cargadas 4 reservas ficticias de ejemplo');
  }

  // ---------------------------------------------------------------- filtros
  function coincideBusqueda(r, q) {
    if (!q) return true;
    const k = f.clave(q);
    return r.claveTitular.includes(k) || f.clave(r.loc).includes(k) || r.habitaciones.some((h) => h.toLowerCase() === k);
  }

  /** opciones.ignorar: lista de filtros a no aplicar (para contadores de pestañas). */
  function pasaFiltros(r, ignorar) {
    const F = estado.filtros;
    const no = (k) => !(ignorar && ignorar.includes(k));
    if (!F.canceladas && esCancelada(r)) return false;
    if (no('mes') && F.mes !== 'todos' && r.llegada.slice(0, 7) !== F.mes) return false;
    if (F.ocultarHoy && r.llegada === estado.hoy) return false;
    if (F.soloAlertas && !alertasDe(r).length) return false;
    if (F.ocultarRevisadas && estado.revisadas.has(r.loc)) return false;
    if (F.creacionDesde && (!r.creacion || r.creacion < F.creacionDesde)) return false;
    if (F.creacionHasta && (!r.creacion || r.creacion > F.creacionHasta)) return false;
    if (!coincideBusqueda(r, F.buscar)) return false;
    if (no('alerta') && F.alerta) {
      if (F.alerta === 'desayuno') return esActiva(r) && r.desayuno;
      if (!alertasDe(r).some((a) => a.id === F.alerta)) return false;
    }
    return true;
  }
  const visibles = () => estado.reservas.filter((r) => pasaFiltros(r));

  // ---------------------------------------------------------------- render: piezas
  function chipCanal(r) {
    const c = r.canal;
    const titulo = c.nombre ? ` title="${esc(c.nombre)}"` : '';
    const texto = c.id === 'empresa' ? `<span class="canal-tipo">Empresa/Agencia</span> ${esc(c.etiqueta)}` : esc(c.etiqueta);
    return `<span class="chip canal canal-${esc(c.clase)}"${titulo}>${texto}</span>`;
  }

  function chipsExtra(r) {
    let h = '';
    if (r.desayuno) h += `<span class="chip chip-desayuno" title="Desayuno incluido para ${r.personas} personas"><span aria-hidden="true">🍳</span> ${r.personas}<span class="sr-only"> con desayuno</span></span>`;
    if (f.clave(r.periodoTarifa) === 'dia') h += '<span class="chip chip-gris">Tarifa Dia</span>';
    return h;
  }

  function chipEstado(r) {
    const cat = rules.categoriaEstado(r);
    if (cat === 'activa') return '';
    let h = `<span class="chip chip-estado chip-estado-${cat}">${esc(r.estado || 'Sin estado')}</span>`;
    if (f.clave(r.tipo) === f.clave('Revisión Pendiente')) h += '<span class="chip chip-gris">Revisión Pendiente</span>';
    return h;
  }

  function htmlFechas(r) {
    const n = r.noches;
    const noches = n === null ? '' : `<span class="noches${n <= 0 ? ' noches-mal' : ''}">${plural(n, 'noche', 'noches')}</span>`;
    const salida = r.salida ? f.etiquetaDia(r.salida) : '¿?';
    return `<span class="fechas"><span class="f-llegada">${f.etiquetaDia(r.llegada)}</span><span class="flecha" aria-label="hasta">→</span><span class="f-salida">${salida}</span></span>${noches}`;
  }

  function htmlHabitacion(r) {
    const necesita = !config.TIPOS_SIN_ASIGNACION_OBLIGATORIA.some((t) => f.clave(t) === f.clave(r.tipoHab));
    let numero;
    if (r.habitaciones.length) {
      numero = r.habitaciones.map((h) => `<span class="num-hab">${esc(h)}</span>`).join(' ');
    } else if (necesita && esActiva(r)) {
      numero = '<span class="sin-hab">SIN ASIGNAR</span>';
    } else {
      numero = '<span class="hab-libre" title="Las Dobles se asignan más tarde">sin nº</span>';
    }
    const varias = r.estancia > 1 ? `<span class="chip chip-ambar">${r.estancia} habitaciones</span>` : '';
    return `<span class="tipo-hab">${esc(r.tipoHab || '—')}</span> ${numero} ${varias}`;
  }

  function htmlPersonas(r) {
    const nin = r.ninos
      ? `<span class="pers-n"><b>${r.ninos}</b> ${r.ninos === 1 ? 'niño' : 'niños'}</span>`
      : '<span class="pers-n pers-cero">0 niños</span>';
    return `<span class="personas"><span class="pers-a"><b>${r.adultos}</b> ${r.adultos === 1 ? 'adulto' : 'adultos'}</span>${nin}</span>`;
  }

  function htmlPago(r) {
    const e = rules.etiquetaPago(r);
    if (!e) {
      return `<span class="pago-neutro"><span>Total ${f.moneda(r.total)}</span><span>Pagado ${f.moneda(r.pagado)}</span></span>`;
    }
    if (e.texto === 'P.D') {
      return `<span class="chip pago pago-${e.nivel}" title="${esc(e.titulo)}">P.D</span> <span class="importe">${f.moneda(r.balance)}</span><span class="importe-sub">pendiente de ${f.moneda(r.total)}</span>`;
    }
    return `<span class="chip pago pago-${e.nivel}" title="${esc(e.titulo)}">${esc(e.texto)}</span> <span class="importe">${f.moneda(r.total)}</span>`;
  }

  function htmlAlertas(r) {
    const lista = alertasDe(r).filter((a) => a.id !== 'variasHab'); // ya se ve como etiqueta en Habitación
    if (!lista.length) return '';
    return `<ul class="alertas">${lista.map((a) => {
      const hecho = a.id === 'twin1'
        ? ` <label class="hecho"><input type="checkbox" data-accion="hecho" data-loc="${esc(r.loc)}"${estado.hechos.has(r.loc) ? ' checked' : ''}> Hecho</label>`
        : '';
      const tachada = a.id === 'twin1' && estado.hechos.has(r.loc) ? ' alerta-hecha' : '';
      return `<li class="alerta alerta-${a.nivel}${tachada}"><span class="alerta-texto">${esc(a.texto)}</span>${hecho}</li>`;
    }).join('')}</ul>`;
  }

  function htmlLocalizador(r) {
    return `<button type="button" class="loc" data-accion="copiar" data-loc="${esc(r.loc)}" title="Copiar localizador"><span>${esc(r.loc)}</span><span class="loc-icono" aria-hidden="true">⧉</span><span class="sr-only"> (copiar)</span></button>`;
  }

  function htmlRevisada(r) {
    const id = `rev-${r.loc.replace(/[^\w-]/g, '_')}`;
    return `<label class="revisada" for="${id}"><input type="checkbox" id="${id}" data-accion="revisada" data-loc="${esc(r.loc)}"${estado.revisadas.has(r.loc) ? ' checked' : ''}><span class="revisada-texto">Revisada</span></label>`;
  }

  function htmlDetalle(r) {
    const filas = [
      ['Localizador', esc(r.loc)],
      ['Creada', r.creacion ? `${f.fechaCorta(r.creacion)} ${esc(r.creacionHora)}` : '—'],
      ['Estado', esc(r.estado || '—') + (r.tipo ? ` · ${esc(r.tipo)}` : '')],
      ['Llegada → salida', `${f.fechaCorta(r.llegada)} → ${f.fechaCorta(r.salida) || '—'}`],
      ['Noches (PMS)', `${r.nochesHab} noches-habitación`],
      ['Precio noche/hab.', r.precioNoche !== null ? f.moneda(r.precioNoche) : '—'],
      ['Total · Pagado · Balance', `${f.moneda(r.total)} · ${f.moneda(r.pagado)} · ${f.moneda(r.balance)}`],
      ['Pensión', esc(r.pension || '—')],
      ['Tarifa', esc(r.periodoTarifa || '—')],
      ['Booker', esc(r.booker || '—')],
      ['Titular (PMS)', esc(r.titularOriginal || '—')],
      ['Archivo', esc(r.archivo)],
    ];
    return `<dl class="detalle">${filas.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  }

  function botonDetalle(r) {
    const abierto = estado.abiertos.has(r.loc);
    return `<button type="button" class="btn-detalle" data-accion="detalle" data-loc="${esc(r.loc)}" aria-expanded="${abierto}" aria-label="${abierto ? 'Ocultar' : 'Ver'} detalle de ${esc(r.loc)}">${abierto ? '▾' : '▸'}</button>`;
  }

  function clasesFila(r) {
    const c = [`estado-${rules.categoriaEstado(r)}`];
    const al = alertasDe(r);
    if (al.some((a) => a.nivel === 'rojo' && !(a.id === 'twin1' && estado.hechos.has(r.loc)))) c.push('con-rojo');
    else if (al.some((a) => a.nivel === 'ambar' || a.nivel === 'rojo')) c.push('con-ambar');
    if (al.some((a) => a.id === 'twin1') && !estado.hechos.has(r.loc)) c.push('destacar-twin');
    if (estado.revisadas.has(r.loc)) c.push('es-revisada');
    return c.join(' ');
  }

  // ---------------------------------------------------------------- render: lista
  function agrupar(lista) {
    const meses = [];
    let mes = null;
    let dia = null;
    for (const r of lista) {
      const km = r.llegada.slice(0, 7);
      if (!mes || mes.clave !== km) { mes = { clave: km, dias: [] }; meses.push(mes); dia = null; }
      if (!dia || dia.fecha !== r.llegada) { dia = { fecha: r.llegada, reservas: [] }; mes.dias.push(dia); }
      dia.reservas.push(r);
    }
    return meses;
  }

  function etiquetaRelativa(iso) {
    const n = f.diasEntre(estado.hoy, iso);
    if (n === 0) return '<span class="chip chip-hoy">Hoy</span>';
    if (n === 1) return '<span class="chip chip-gris">Mañana</span>';
    if (n < 0) return '<span class="chip chip-gris">Pasada</span>';
    return '';
  }

  function cabeceraDia(dia) {
    return `${f.etiquetaDia(dia.fecha)} ${etiquetaRelativa(dia.fecha)} <span class="cuenta">${plural(dia.reservas.length, 'llegada', 'llegadas')}</span>`;
  }

  function filaTabla(r) {
    const abierto = estado.abiertos.has(r.loc);
    let h = `<tr class="reserva ${clasesFila(r)}" data-fila="${esc(r.loc)}">
      <td class="c-rev">${htmlRevisada(r)}</td>
      <td class="c-titular"><span class="titular">${esc(r.titular || '(sin titular)')}</span>${chipEstado(r)}<span class="sub">${htmlLocalizador(r)}</span></td>
      <td class="c-fechas">${htmlFechas(r)}</td>
      <td class="c-hab">${htmlHabitacion(r)}</td>
      <td class="c-pers">${htmlPersonas(r)}</td>
      <td class="c-pago">${htmlPago(r)}</td>
      <td class="c-canal">${chipCanal(r)}${chipsExtra(r)}</td>
      <td class="c-alertas">${htmlAlertas(r)}</td>
      <td class="c-det">${botonDetalle(r)}</td>
    </tr>`;
    if (abierto) h += `<tr class="fila-detalle ${clasesFila(r)}"><td></td><td colspan="8">${htmlDetalle(r)}</td></tr>`;
    return h;
  }

  function tarjeta(r) {
    const abierto = estado.abiertos.has(r.loc);
    return `<article class="tarjeta reserva ${clasesFila(r)}" data-fila="${esc(r.loc)}" aria-label="${esc(r.titular)} ${esc(r.loc)}">
      <header class="t-cab">
        <h4 class="titular">${esc(r.titular || '(sin titular)')}</h4>
        <div class="t-chips">${chipEstado(r)}${chipCanal(r)}${chipsExtra(r)}</div>
      </header>
      ${htmlAlertas(r)}
      <div class="t-fechas">${htmlFechas(r)}</div>
      <div class="t-grid">
        <div><span class="t-label">Habitación</span>${htmlHabitacion(r)}</div>
        <div><span class="t-label">Personas</span>${htmlPersonas(r)}</div>
        <div class="t-pago"><span class="t-label">Pago</span>${htmlPago(r)}</div>
      </div>
      <footer class="t-pie">${htmlRevisada(r)}${htmlLocalizador(r)}${botonDetalle(r)}</footer>
      ${abierto ? htmlDetalle(r) : ''}
    </article>`;
  }

  function renderLista() {
    const lista = visibles();
    const cont = $('#lista');
    if (!lista.length) {
      cont.innerHTML = `<div class="sin-resultados"><p>No hay reservas con estos filtros.</p><button type="button" class="btn btn-secundario" data-accion="quitar-filtros">Quitar filtros</button></div>`;
      return lista;
    }
    const grupos = agrupar(lista);
    let h = '';
    if (estado.vista === 'tabla') {
      h += `<table class="tabla"><caption class="sr-only">Reservas ordenadas por llegada</caption>
        <thead><tr>
          <th scope="col" class="c-rev"><span class="sr-only">Revisada</span>✓</th>
          <th scope="col">Titular</th><th scope="col">Estancia</th><th scope="col">Habitación</th>
          <th scope="col">Personas</th><th scope="col">Pago</th><th scope="col">Canal</th>
          <th scope="col">Alertas</th><th scope="col" class="c-det"><span class="sr-only">Detalle</span></th>
        </tr></thead>`;
      for (const mes of grupos) {
        const n = mes.dias.reduce((s, d) => s + d.reservas.length, 0);
        h += `<tbody><tr class="fila-mes"><th colspan="9" scope="colgroup"><h2>${f.etiquetaMes(mes.clave)} <span class="cuenta">${plural(n, 'reserva', 'reservas')}</span></h2></th></tr>`;
        for (const dia of mes.dias) {
          h += `<tr class="fila-dia"><th colspan="9" scope="rowgroup"><h3>${cabeceraDia(dia)}</h3></th></tr>`;
          h += dia.reservas.map(filaTabla).join('');
        }
        h += '</tbody>';
      }
      h += '</table>';
    } else {
      for (const mes of grupos) {
        const n = mes.dias.reduce((s, d) => s + d.reservas.length, 0);
        h += `<section class="grupo-mes"><h2 class="cab-mes">${f.etiquetaMes(mes.clave)} <span class="cuenta">${plural(n, 'reserva', 'reservas')}</span></h2>`;
        for (const dia of mes.dias) {
          h += `<h3 class="cab-dia">${cabeceraDia(dia)}</h3><div class="tarjetas">${dia.reservas.map(tarjeta).join('')}</div>`;
        }
        h += '</section>';
      }
    }
    cont.innerHTML = h;
    return lista;
  }

  // ---------------------------------------------------------------- render: panel, meses, contadores
  function renderPanel() {
    const cuenta = new Map();
    let desayunos = 0;
    for (const r of estado.reservas) {
      for (const a of alertasDe(r)) {
        if (!cuenta.has(a.id)) cuenta.set(a.id, { n: 0, hechos: 0 });
        const c = cuenta.get(a.id);
        c.n++;
        if (a.id === 'twin1' && estado.hechos.has(r.loc)) c.hechos++;
      }
      if (esActiva(r) && r.desayuno) desayunos++;
    }
    const tipos = Object.values(rules.TIPOS).sort((a, b) => a.prioridad - b.prioridad);
    const F = estado.filtros;
    let h = '';
    let rojos = 0;
    for (const t of tipos) {
      const c = cuenta.get(t.id);
      if (!c) continue;
      const pendientes = c.n - c.hechos;
      if (t.nivel === 'rojo') rojos += pendientes;
      const extra = c.hechos ? `<span class="chip-sub">${c.hechos} hecho${c.hechos === 1 ? '' : 's'}</span>` : '';
      const resuelto = t.id === 'twin1' && pendientes === 0 ? ' resuelto' : '';
      h += `<button type="button" class="accion accion-${t.nivel}${resuelto}" data-alerta="${t.id}" aria-pressed="${F.alerta === t.id}">
        <span class="accion-num">${t.id === 'twin1' ? pendientes : c.n}</span><span class="accion-txt">${esc(t.titulo)}</span>${extra}</button>`;
    }
    if (desayunos) {
      h += `<button type="button" class="accion accion-neutra" data-alerta="desayuno" aria-pressed="${F.alerta === 'desayuno'}"><span class="accion-num">${desayunos}</span><span class="accion-txt"><span aria-hidden="true">🍳</span> Con desayuno</span></button>`;
    }
    if (!rojos) h = '<p class="todo-ok"><span aria-hidden="true">✓</span> Sin acciones rojas pendientes</p>' + h;
    $('#panel-chips').innerHTML = h;
    renderProgreso();
  }

  function renderProgreso() {
    const base = estado.reservas.filter((r) => !esCancelada(r));
    const hechas = base.filter((r) => estado.revisadas.has(r.loc)).length;
    const pct = base.length ? Math.round((hechas / base.length) * 100) : 0;
    $('#progreso').innerHTML = `<span class="progreso-txt">Revisadas <b>${hechas}</b> / ${base.length}</span>
      <span class="barra" role="progressbar" aria-label="Reservas revisadas" aria-valuemin="0" aria-valuemax="${base.length}" aria-valuenow="${hechas}"><span class="barra-relleno w-${Math.round(pct / 5) * 5}"></span></span>`;
  }

  function renderMeses() {
    const cuenta = new Map();
    for (const r of estado.reservas) {
      if (!pasaFiltros(r, ['mes'])) continue;
      const k = r.llegada.slice(0, 7);
      cuenta.set(k, (cuenta.get(k) || 0) + 1);
    }
    const total = Array.from(cuenta.values()).reduce((s, n) => s + n, 0);
    const meses = Array.from(new Set(estado.reservas.map((r) => r.llegada.slice(0, 7)))).sort();
    const F = estado.filtros;
    let h = `<button type="button" class="btn-mes" data-mes="todos" aria-pressed="${F.mes === 'todos'}">Todos <span class="cuenta">${total}</span></button>`;
    for (const m of meses) {
      h += `<button type="button" class="btn-mes" data-mes="${m}" aria-pressed="${F.mes === m}">${f.etiquetaMes(m)} <span class="cuenta">${cuenta.get(m) || 0}</span></button>`;
    }
    $('#meses').innerHTML = h;
  }

  function renderContadores(lista) {
    const conAlertas = lista.filter((r) => alertasDe(r).length).length;
    const rev = lista.filter((r) => estado.revisadas.has(r.loc)).length;
    const F = estado.filtros;
    let filtro = '';
    if (F.alerta) {
      const t = F.alerta === 'desayuno' ? { titulo: 'Con desayuno' } : rules.TIPOS[F.alerta];
      filtro = ` · Filtrando: <b>${esc(t.titulo)}</b> <button type="button" class="btn-link" data-accion="quitar-alerta">quitar</button>`;
    }
    $('#contadores').innerHTML = `Mostradas <b>${lista.length}</b> · Con alertas <b>${conAlertas}</b> · Revisadas <b>${rev}</b>${filtro}`;
  }

  function renderArchivos() {
    const filas = estado.lotes.reduce((s, l) => s + l.reservas.length, 0);
    $('#archivos').innerHTML = estado.lotes.map((l, i) =>
      `<span class="archivo"><span class="archivo-nombre" title="${esc(l.archivo)}">${esc(l.archivo)}</span> <span class="cuenta">${l.reservas.length}</span>` +
      `<button type="button" class="archivo-quitar" data-accion="quitar-archivo" data-indice="${i}" aria-label="Quitar ${esc(l.archivo)}">×</button></span>`
    ).join('') + `<span class="archivos-total">${plural(estado.reservas.length, 'reserva', 'reservas')}${filas !== estado.reservas.length ? ` (${filas - estado.reservas.length} repetidas)` : ''}</span>`;
  }

  function render() {
    const hay = estado.lotes.length > 0;
    $('#vacio').hidden = hay;
    $('#contenido').hidden = !hay;
    document.body.classList.toggle('con-datos', hay);
    if (typeof medirTopbar === 'function') medirTopbar();
    if (!hay) return;
    $('#vista-tabla').setAttribute('aria-pressed', String(estado.vista === 'tabla'));
    $('#vista-tarjetas').setAttribute('aria-pressed', String(estado.vista === 'tarjetas'));
    document.body.dataset.vista = estado.vista;
    renderArchivos();
    renderPanel();
    renderMeses();
    const lista = renderLista();
    renderContadores(lista);
  }

  /** Re-renderiza la lista intentando mantener el foco en el mismo control. */
  function renderConFoco() {
    const a = document.activeElement;
    const sel = a && a.dataset && a.dataset.loc && a.dataset.accion
      ? `[data-accion="${a.dataset.accion}"][data-loc="${CSS.escape(a.dataset.loc)}"]`
      : null;
    render();
    if (sel) {
      const nuevo = document.querySelector(sel);
      if (nuevo) nuevo.focus();
      else $('#lista').focus();
    }
  }

  // ---------------------------------------------------------------- acciones
  async function copiar(texto) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(texto);
      } else {
        const ta = document.createElement('textarea');
        ta.value = texto;
        ta.setAttribute('readonly', '');
        ta.className = 'fuera';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toast(`Copiado: ${texto}`);
    } catch (e) {
      toast('No se pudo copiar');
    }
  }

  function exportarCSV() {
    const lista = visibles();
    const num = (n) => (Number(n) || 0).toFixed(2).replace('.', ',');
    const campo = (v) => {
      const s = String(v === null || v === undefined ? '' : v);
      return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const cab = ['Localizador', 'Llegada', 'Salida', 'Noches', 'Titular', 'Canal', 'Booker', 'Tipo habitación', 'Habitación', 'Nº habitaciones',
      'Adultos', 'Niños', 'Pensión', 'Total', 'Pagado', 'Balance', 'Pago', 'Estado', 'Alertas', 'Revisada'];
    const filas = lista.map((r) => {
      const pago = rules.etiquetaPago(r);
      return [r.loc, f.fechaCorta(r.llegada), f.fechaCorta(r.salida), r.noches, r.titular, r.canal.etiqueta, r.booker, r.tipoHab, r.habitacion,
        r.estancia, r.adultos, r.ninos, r.pension, num(r.total), num(r.pagado), num(r.balance), pago ? pago.texto : '', r.estado,
        alertasDe(r).map((a) => a.texto).join(' | '), estado.revisadas.has(r.loc) ? 'Sí' : 'No'];
    });
    const csv = '﻿' + [cab].concat(filas).map((fila) => fila.map(campo).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `reservas-revision-${estado.hoy}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exportadas ${plural(lista.length, 'reserva', 'reservas')}`);
  }

  const TEMAS = ['auto', 'oscuro', 'claro'];
  const ICONOS_TEMA = {
    auto: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2v16a8 8 0 0 1 0-16z"/></svg>',
    oscuro: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 14.5A9 9 0 0 1 9.5 3a9 9 0 1 0 11.5 11.5z"/></svg>',
    claro: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM4.2 5.6l1.4-1.4 2.8 2.8-1.4 1.4zM15.6 17l1.4-1.4 2.8 2.8-1.4 1.4zM4.2 18.4l2.8-2.8 1.4 1.4-2.8 2.8zM15.6 7l2.8-2.8 1.4 1.4-2.8 2.8z"/></svg>',
  };
  const NOMBRE_TEMA = { auto: 'automático', oscuro: 'oscuro', claro: 'claro' };
  function cambiarTema() {
    estado.tema = TEMAS[(TEMAS.indexOf(estado.tema) + 1) % TEMAS.length];
    if (estado.tema === 'auto') delete document.documentElement.dataset.tema;
    else document.documentElement.dataset.tema = estado.tema;
    const b = $('#btn-tema');
    b.setAttribute('aria-label', `Tema: ${NOMBRE_TEMA[estado.tema]}`);
    b.title = `Tema: ${NOMBRE_TEMA[estado.tema]} (pulsa para cambiar)`;
    b.innerHTML = ICONOS_TEMA[estado.tema];
    toast(`Tema ${NOMBRE_TEMA[estado.tema]}`);
  }

  function sincronizarControles() {
    const F = estado.filtros;
    $('#buscar').value = F.buscar;
    $('#f-ocultar-hoy').checked = F.ocultarHoy;
    $('#f-solo-alertas').checked = F.soloAlertas;
    $('#f-canceladas').checked = F.canceladas;
    $('#f-ocultar-revisadas').checked = F.ocultarRevisadas;
    $('#f-creacion-desde').value = F.creacionDesde;
    $('#f-creacion-hasta').value = F.creacionHasta;
  }

  const TEXTO_BORRAR = 'Borrar<span class="largo">datos</span>';
  let borrarArmado = null;
  function pulsarBorrar() {
    const b = $('#btn-borrar');
    if (borrarArmado) {
      clearTimeout(borrarArmado);
      borrarArmado = null;
      b.innerHTML = TEXTO_BORRAR;
      b.classList.remove('armado');
      borrarTodo();
      return;
    }
    b.textContent = '¿Seguro? Otra vez';
    b.classList.add('armado');
    borrarArmado = setTimeout(() => {
      borrarArmado = null;
      b.innerHTML = TEXTO_BORRAR;
      b.classList.remove('armado');
    }, 4000);
  }

  // ---------------------------------------------------------------- eventos
  function enlazar() {
    const input = $('#input-archivos');
    const abrir = () => input.click();
    $('#btn-cargar').addEventListener('click', abrir);
    $('#btn-anadir').addEventListener('click', abrir);
    $('#dropzone').addEventListener('click', abrir);
    $('#dropzone').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); }
    });
    input.addEventListener('change', () => {
      procesarArchivos(input.files);
      input.value = '';
    });
    $('#btn-ejemplo').addEventListener('click', datosEjemplo);
    $('#btn-borrar').addEventListener('click', pulsarBorrar);
    $('#btn-exportar').addEventListener('click', exportarCSV);
    $('#btn-imprimir').addEventListener('click', () => window.print());
    $('#btn-tema').addEventListener('click', cambiarTema);

    // Arrastrar y soltar en toda la ventana.
    const overlay = $('#soltar-overlay');
    let profundidad = 0;
    const conArchivos = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    window.addEventListener('dragenter', (e) => {
      if (!conArchivos(e)) return;
      e.preventDefault();
      profundidad++;
      overlay.hidden = false;
    });
    window.addEventListener('dragover', (e) => {
      if (!conArchivos(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    window.addEventListener('dragleave', (e) => {
      if (!conArchivos(e)) return;
      profundidad = Math.max(0, profundidad - 1);
      if (!profundidad) overlay.hidden = true;
    });
    window.addEventListener('drop', (e) => {
      if (!conArchivos(e)) return;
      e.preventDefault();
      profundidad = 0;
      overlay.hidden = true;
      procesarArchivos(e.dataTransfer.files);
    });

    // Filtros
    let tBuscar = null;
    $('#buscar').addEventListener('input', (e) => {
      clearTimeout(tBuscar);
      tBuscar = setTimeout(() => { estado.filtros.buscar = e.target.value.trim(); render(); }, 120);
    });
    const interruptor = (id, clave) => $(id).addEventListener('change', (e) => { estado.filtros[clave] = e.target.checked; render(); });
    interruptor('#f-ocultar-hoy', 'ocultarHoy');
    interruptor('#f-solo-alertas', 'soloAlertas');
    interruptor('#f-canceladas', 'canceladas');
    interruptor('#f-ocultar-revisadas', 'ocultarRevisadas');
    $('#f-creacion-desde').addEventListener('change', (e) => { estado.filtros.creacionDesde = e.target.value; render(); });
    $('#f-creacion-hasta').addEventListener('change', (e) => { estado.filtros.creacionHasta = e.target.value; render(); });
    $('#btn-creacion-limpiar').addEventListener('click', () => {
      estado.filtros.creacionDesde = '';
      estado.filtros.creacionHasta = '';
      sincronizarControles();
      render();
    });
    $('#vista-tabla').addEventListener('click', () => { estado.vista = 'tabla'; render(); });
    $('#vista-tarjetas').addEventListener('click', () => { estado.vista = 'tarjetas'; render(); });

    $('#meses').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mes]');
      if (!b) return;
      estado.filtros.mes = b.dataset.mes;
      render();
      const nuevo = document.querySelector(`[data-mes="${b.dataset.mes}"]`);
      if (nuevo) nuevo.focus();
    });
    $('#panel-chips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-alerta]');
      if (!b) return;
      const id = b.dataset.alerta;
      estado.filtros.alerta = estado.filtros.alerta === id ? null : id;
      render();
      const nuevo = document.querySelector(`[data-alerta="${id}"]`);
      if (nuevo) nuevo.focus();
    });

    // Acciones dentro de la lista y contadores (delegación).
    document.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-accion]');
      if (!b) return;
      const loc = b.dataset.loc;
      switch (b.dataset.accion) {
        case 'copiar': copiar(loc); break;
        case 'detalle':
          if (estado.abiertos.has(loc)) estado.abiertos.delete(loc); else estado.abiertos.add(loc);
          renderConFoco();
          break;
        case 'quitar-filtros':
          estado.filtros = Object.assign({}, FILTROS_INICIALES);
          sincronizarControles();
          render();
          break;
        case 'quitar-alerta':
          estado.filtros.alerta = null;
          render();
          break;
        case 'quitar-archivo':
          estado.lotes.splice(Number(b.dataset.indice), 1);
          recalcular();
          render();
          if (!estado.lotes.length) limpiarMensajes();
          break;
        default:
      }
    });
    $('#lista').addEventListener('change', (e) => {
      const c = e.target;
      if (!c.dataset || !c.dataset.loc) return;
      const loc = c.dataset.loc;
      if (c.dataset.accion === 'revisada') {
        if (c.checked) estado.revisadas.add(loc); else estado.revisadas.delete(loc);
      } else if (c.dataset.accion === 'hecho') {
        if (c.checked) estado.hechos.add(loc); else estado.hechos.delete(loc);
      } else return;
      renderConFoco();
    });

    // Atajo: "/" enfoca el buscador.
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && estado.lotes.length) {
        e.preventDefault();
        $('#buscar').focus();
      }
    });

    // El turno cruza la medianoche: si cambia el día, se recalculan "hoy" y las alertas.
    setInterval(() => {
      const h = f.isoHoy();
      if (h !== estado.hoy) {
        estado.hoy = h;
        if (estado.lotes.length) { recalcular(); renderConFoco(); }
      }
    }, 60000);
  }

  function medirTopbar() {
    if (!$('.topbar')) return;
    document.documentElement.style.setProperty('--alto-top', `${$('.topbar').offsetHeight}px`);
  }
  window.addEventListener('resize', medirTopbar);

  enlazar();
  render();
})();
