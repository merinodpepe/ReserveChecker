/* Diario de recepción. Cada marca pertenece al día de entrada, incluso tras el cierre. */
(function () {
  'use strict';
  const RC = window.RC;
  const { ui, config, format: f } = RC;
  const esc = ui.esc;
  const clave = (T, id) => T.dia + '|' + id;
  const leer = (T, id) => T.marcas.diario.get(clave(T, id));
  const apuntes = T => Array.from(T.marcas.diario).filter(([k, v]) => k.startsWith(T.dia + '|') && v?.loc);
  const tareas = ['In House de cocina', 'Salidas para cocina', 'Service', 'Service By date'];
  const facturas = T => valido(T) ? T.calc.roomrack.filter(a => a.girar) : [];
  const valido = T => T.informes.inhouse && (!T.informes.inhouse.fecha || T.informes.inhouse.fecha === T.dia);
  const tasa = r => (r.adultos + r.juniors) * r.noches * Math.round(config.TASA.porPersonaNoche * 100);
  const idEntrada = r => 'entrada|' + r.loc + '|' + (r.linea ? '' : r.habitacion) + '|' + r.llegada + '|' + r.salida;
  const copia = (texto, titulo) => texto ? `<button type="button" class="loc loc-copia" data-act="copiar" data-texto="${esc(texto)}">${esc(titulo || texto)} ⧉</button>` : '';
  function folio(loc, numero) {
    const url = config.enlaceFacturaCreditos(loc);
    if (!url) return copia(config.enlaceUlysses(loc), 'Copiar reserva');
    if (!Number.isSafeInteger(numero) || numero <= 0) return copia(url, 'Copiar facturador');
    const destino = new URL(url);
    const estado = JSON.parse(destino.searchParams.get('Billing_1'));
    destino.searchParams.set('Billing_1', JSON.stringify({ ...estado, firstElement: numero, firstType: 'folio' }));
    return copia(destino.href, 'Copiar folio');
  }

  // Solo conservamos el identificador de un folio de esta misma estancia.
  function numeroFolio(loc, texto) {
    try {
      const base = new URL(config.enlaceFacturaCreditos(loc));
      const url = new URL(texto);
      if (base.origin !== url.origin || base.pathname !== url.pathname) return null;
      const a = JSON.parse(base.searchParams.get('Billing_1'));
      const b = JSON.parse(url.searchParams.get('Billing_1'));
      return a.reservationId === b.reservationId && a.reservationRoomStayId === b.reservationRoomStayId
        && b.firstType === 'folio' && Number.isSafeInteger(b.firstElement) && b.firstElement > 0 ? b.firstElement : null;
    } catch { return null; }
  }
  const boton = (id, texto) => `<button type="button" class="btn btn-secundario btn-pequeno" data-diario="${esc(id)}">${esc(texto)}</button>`;

  function faltan(T) {
    if (!valido(T)) return [];
    const dentro = T.informes.inhouse.filas;
    const unicas = new Map(T.calc.hoy.map(a => [idEntrada(a.r), a]));
    return Array.from(unicas.values()).filter(({ r }) => !leer(T, idEntrada(r)) && !dentro.some(x =>
      x.locBase === r.locBase && (r.linea && x.linea ? x.loc === r.loc :
        r.habitacion && r.habitacion === x.habitacion && x.llegada === r.llegada)));
  }
  function pendientes(T) {
    const pagos = apuntes(T).filter(([, p]) => p.centimos && !p.hecho).length;
    return faltan(T).length + (leer(T, 'cierre') ? pagos + tareas.filter(t => !leer(T, t)).length
      + facturas(T).filter(a => !T.marcas.cerradas.has(a.r.loc)).length : 0);
  }

  function entrada({ r, pago, desayuno, noRef }) {
    const total = tasa(r);
    return `<article class="ficha">
      <b>${esc(r.habitacion || 'Sin asignar')} · ${esc(r.huesped)}</b> ${copia(r.loc)} ${copia(r.otaRef)} ${folio(r.loc)}
      <p>${esc(r.canal.nombre)} · ${esc(r.productoNombre || r.producto || '?')} · ${esc(pago.texto)} · ${noRef == null ? 'Tarifa ?' : noRef ? 'NRF' : 'General'}${desayuno ? ' · Desayuno' : ''}
      ${r.total > 0 ? `· Total ${window.RC.ui.precio(r.total, r.canal.id)}` : ''} · Saldo reserva ${Number.isFinite(r.pendiente) ? window.RC.ui.precio(r.pendiente) : '?'} · Salida ${f.fechaCorta(r.salida)}</p>
      ${pago.avisos?.length ? '<p>' + pago.avisos.map(a => esc(a.texto)).join(' · ') + '</p>' : ''}
      <p>Tasas estimadas · ${r.adultos + r.juniors} adultos y juniors × ${r.noches || '?'} noches × ${f.moneda(config.TASA.porPersonaNoche)} = <b>${total > 0 ? f.moneda(total / 100) : '?'}</b></p>
      <form data-entrada="${esc(idEntrada(r))}" data-tasa="${total > 0 ? total : ''}">
        <label>Cobrado <select name="tipo"><option>Tasas</option><option>Todo</option><option>Otro</option><option>Tasas no pagadas</option><option>Sin cobro</option></select></label>
        ${importe(total)} <button class="btn btn-primario">Ha llegado · guardar</button>
      </form></article>`;
  }
  function importe(n) {
    return `<label>Importe recibido (€) <input name="euros" type="number" step="0.01" min="0.01" required value="${n > 0 ? (n / 100).toFixed(2) : ''}"></label>`;
  }
  function render(T) {
    const cont = ui.$('#tab-turno');
    const cerrado = leer(T, 'cierre');
    const lista = faltan(T);
    const dia = f.fechaCorta(T.dia), siguiente = f.fechaCorta(T.diaOperativo());
    const opciones = new Map(T.calc.hoy.map(a => a.r).concat(valido(T) ? T.informes.inhouse.filas : []).map(r => [r.loc, r]));
    const diario = apuntes(T);
    const pagos = diario.filter(([, p]) => p.centimos && !p.hecho);
    const lineas = diario.map(([k, p]) => `<p><b>${esc(p.hab || '—')} · ${esc(p.tipo)} ${p.centimos ? f.moneda(p.centimos / 100) : ''}</b>
      ${copia(p.loc)} ${folio(p.loc, p.folio)}
      ${!p.hecho && config.enlaceFacturaCreditos(p.loc) ? boton('folio|' + k, p.folio ? 'Cambiar folio' : 'Vincular folio') : ''} ${p.hecho ? '✓ Registrado' : ''}
      ${cerrado && p.centimos ? boton('registrar|' + k, p.hecho ? 'Deshacer registro' : 'Ya anotado en Ulysses') : ''}
      ${!p.hecho ? boton('quitar|' + k, p.entrada ? 'Deshacer llegada' : 'Quitar apunte') : ''}</p>`).join('');
    const girar = facturas(T);
    const abierto = cont.querySelector('#turno-facturas')?.open;
    const aviso = !T.informes.llegadas.has(T.dia) ? 'Falta Arrivals de hoy. Exporta en Ulysses desde ' + dia + ' hasta ' + T.rangoLlegadas().hasta + '.'
      : !valido(T) ? 'Sube el In House de trabajo del ' + dia + ' para comparar.' : '';
    cont.innerHTML = `<div class="tab-cab"><h2>Turno del ${dia}</h2>${boton('cierre', cerrado ? 'Deshacer marca de cierre' : 'Ya he hecho el cierre')}</div>
      ${cerrado ? `<div class="ficha" role="status"><h3>Después del cierre · ${siguiente}</h3>
        <p><b>${pagos.length} ${pagos.length === 1 ? 'pago' : 'pagos'} por anotar · ${f.moneda(pagos.reduce((s, [, p]) => s + p.centimos, 0) / 100)}</b> · Comprueba el folio antes de registrar cada pago.</p>
        ${tareas.map(t => `<label><input type="checkbox" data-tarea="${t}" ${leer(T, t) ? 'checked' : ''}> ${t}</label>`).join(' ')}
        <button class="btn btn-secundario btn-pequeno" data-act="ir" data-tab="imprimir">Hojas para imprimir</button></div>
        <details class="ficha" id="turno-facturas" ${abierto ? 'open' : ''}><summary>Facturas de Room rack · ${valido(T) ? girar.filter(a => !T.marcas.cerradas.has(a.r.loc)).length + ' por girar' : 'falta In House de trabajo'}</summary>
        ${valido(T) ? girar.map(({ r }) => `<p><label><input type="checkbox" data-girar="${esc(r.loc)}" ${T.marcas.cerradas.has(r.loc) ? 'checked' : ''}> ${esc(r.habitacion)} · ${esc(r.huesped)}</label> ${copia(r.loc)} ${folio(r.loc)}</p>`).join('') : ''}
        <button class="btn btn-secundario" data-act="ir" data-tab="roomrack">Room rack</button></details>` : ''}
      <h3>${cerrado ? 'Pagos y llegadas' : 'Apuntes para después del cierre'}</h3>
      <p class="sub">El facturador abre la habitación. Si tienes el enlace de un folio concreto, vincúlalo al apunte. Guarda tu progreso antes de cerrar la pestaña.</p>
      <div class="ficha">${lineas || 'Sin apuntes.'}
      ${opciones.size ? `<form data-extra><select name="loc" aria-label="Habitación" required><option value="">Elige habitación</option>
        ${Array.from(opciones.values()).sort(RC.comun.compararHabitacion).map(r => `<option value="${esc(r.loc)}">${esc(r.habitacion || '?')} · ${esc(r.huesped)} · ${esc(r.loc)}</option>`).join('')}</select>
        <select name="tipo" aria-label="Concepto"><option>Cena</option><option>Tasas</option><option>Todo</option><option>Otro</option></select> ${importe()} <button class="btn btn-secundario">Añadir pago recibido</button></form>` : ''}</div>
      <h3>Check-ins de hoy · ${aviso ? 'pendientes de comprobar' : lista.length + ' por llegar'}</h3>
      <p>${aviso || 'Arrivals menos In House y llegadas marcadas. Comprueba el saldo de la reserva y ajusta las tasas al importe cobrado. La web solo guarda recordatorios.'}</p>
      ${lista.map(entrada).join('')}`;
  }
  function enlazar(T) {
    const cont = ui.$('#tab-turno');
    const diario = () => T.marcas.diario;
    const actualizar = () => T.cambioMarcas('turno');
    cont.addEventListener('change', e => {
      const el = e.target, d = el.dataset;
      if (el.name === 'tipo' && el.form.hasAttribute('data-entrada')) {
        const input = el.form.elements.euros;
        input.disabled = ['Tasas no pagadas', 'Sin cobro'].includes(el.value);
        input.value = el.value === 'Tasas' && el.form.dataset.tasa ? (Number(el.form.dataset.tasa) / 100).toFixed(2) : '';
        return;
      }
      if (d.tarea) diario().set(clave(T, d.tarea), el.checked);
      else if (d.girar) {
        T.marcas.cerradas[el.checked ? 'add' : 'delete'](d.girar);
        RC.tabs.roomrack.render(T);
      } else return;
      actualizar();
    });
    cont.addEventListener('click', e => {
      const id = e.target.closest('[data-diario]')?.dataset.diario;
      if (!id) return;
      const k = id.slice(id.indexOf('|') + 1);
      if (id === 'cierre') diario().set(clave(T, id), !leer(T, id));
      else if (id.startsWith('folio|')) {
        const pago = diario().get(k);
        const texto = window.prompt('Pega el enlace de Ulysses del folio de esta estancia. En blanco para desvincular.');
        if (texto === null) return;
        const numero = numeroFolio(pago.loc, texto);
        if (texto && !numero) return ui.toast('El enlace no identifica un folio de esta estancia.');
        pago.folio = numero;
      }
      else if (id.startsWith('registrar|')) diario().get(k).hecho = !diario().get(k).hecho;
      else if (id.startsWith('quitar|')) diario().delete(k);
      actualizar();
    });
    cont.addEventListener('submit', e => {
      e.preventDefault();
      const form = e.target, campos = form.elements;
      const id = form.dataset.entrada;
      const r = id ? faltan(T).find(a => idEntrada(a.r) === id)?.r :
        (valido(T) ? T.informes.inhouse.filas : []).concat(T.calc.hoy.map(a => a.r)).find(x => x.loc === campos.loc.value);
      if (!r) return;
      const centimos = campos.euros.disabled ? 0 : Math.round(campos.euros.valueAsNumber * 100);
      if (!campos.euros.disabled && (!Number.isSafeInteger(centimos) || centimos <= 0)) return ui.toast('Revisa el importe recibido.');
      diario().set(clave(T, id || 'extra|' + crypto.randomUUID()), {
        loc: r.loc, hab: r.habitacion, tipo: campos.tipo.value, centimos, entrada: !!id, hecho: false,
      });
      actualizar();
    });
  }
  RC.tabs.turno = { render, enlazar, pendientes, faltan, tasa, numeroFolio };
})();
