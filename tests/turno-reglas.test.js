'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../js/informes/registro.js');
const P = require('../js/reglas/pagos.js');
const S = require('../js/reglas/salidas.js');
const RR = require('../js/reglas/roomrack.js');
const L = require('../js/reglas/llegadas.js');
const N = require('../js/reglas/nota.js');
const C = require('../js/informes/comun.js');
const X = require('../js/reglas/cruce.js');
const f = require('../js/format.js');

const DIR = path.join(__dirname, 'fixtures', 'turno');
const leer = (n) => R.leerTexto(fs.readFileSync(path.join(DIR, n), 'utf8'), n).filas;
const inhouse = leer('Listado_de_Huespedes_Alojados_-_Wilson_Barcelona_-_07122026.csv');
const salidas = leer('Listado_de_Salidas_-_Wilson_Barcelona_-_07122026.csv');
const llegadas = leer('Listado_de_Llegadas_-_Wilson_Barcelona_-_07122026.csv');
const siteminder = leer('reservations_summary_report_turno.csv');
const summary = leer('summary_turno.tsv');

const fila = (o) => Object.assign({ canal: f.normalizarCanal(o.booker || ''), nota1: '', nota2: '', obs: '', tipoPago: 'G', pendiente: null }, o);

// ---------------------------------------------------------------- pagos

test('pagos: Booking PRE-PAID → BKT, «Cobra a los clientes» → P.D', () => {
  assert.equal(P.formaPago(fila({ booker: 'BOOKING.COM', nota1: '** THIS RESERVATION HAS BEEN PRE-PAID **' })).texto, 'BKT');
  assert.equal(P.formaPago(fila({ booker: 'BOOKING.COM', nota1: 'Cobra a los clientes en tu alojamiento.' })).texto, 'P.D');
});

test('pagos: web No Reembolsable → DINERS; web con pendiente o «PAGO DIRECTO» → P.D', () => {
  assert.equal(P.formaPago(fila({ booker: 'SELF (DIRECTOS)', nota2: 'Rate Name: Tarifa No Reembolsable' })).texto, 'DINERS');
  assert.equal(P.formaPago(fila({ booker: 'SELF (DIRECTOS)', pendiente: 0 })).texto, '?');
  assert.equal(P.formaPago(fila({ booker: 'SELF (DIRECTOS)', pendiente: 12 })).texto, 'P.D');
  assert.equal(P.formaPago(fila({ booker: 'SELF (DIRECTOS)', obs: 'Matrimonial - Pago en el hotel' })).texto, 'P.D');
  // P.D pagado (balance 0) sigue siendo P.D, sin contradicción
  const pd0 = P.formaPago(fila({ booker: 'SELF (DIRECTOS)', obs: 'PAGO DIRECTO', pendiente: 0 }));
  assert.equal(pd0.texto, 'P.D');
  assert.equal(pd0.contradictorias, false);
});

test('pagos: Expedia Collect / AG → CR; Expedia G sin Collect → P.D; Hotelbeds y Corte Inglés → CR con aviso', () => {
  assert.equal(P.formaPago(fila({ booker: 'EXPEDIA TRAVEL', nota2: 'Expedia Collect Booking' })).texto, 'CR');
  assert.equal(P.formaPago(fila({ booker: 'EXPEDIA TRAVEL', tipoPago: 'AG' })).texto, 'CR');
  assert.equal(P.formaPago(fila({ booker: 'EXPEDIA TRAVEL', tipoPago: 'G' })).texto, 'P.D');
  const hb = P.formaPago(fila({ booker: 'HOTELBEDS PRODUCT SLU', tipoPago: 'AG' }));
  assert.equal(hb.texto, 'CR');
  assert.match(hb.avisos[0].texto, /18 %/);
  const eci = P.formaPago(fila({ booker: 'EL CORTE INGLES' }));
  assert.equal(eci.texto, 'CR');
  assert.match(eci.avisos[0].texto, /tasas/);
});

test('pagos: sin señal → «?»; contradictorias → las dos y aviso ámbar', () => {
  assert.equal(P.formaPago(fila({ booker: 'ACME SL' })).texto, '?');
  assert.equal(P.formaPago(fila({ booker: '' })).texto, '?');
  assert.equal(P.formaPago(fila({ booker: 'BOOKING.COM', tipoPago: undefined })).texto, '?');
  const c = P.formaPago(fila({ booker: 'BOOKING.COM', nota1: 'THIS RESERVATION HAS BEEN PRE-PAID', obs: 'PAGO DIRECTO' }));
  assert.equal(c.contradictorias, true);
  assert.equal(c.texto, 'P.D / BKT');
  assert.equal(c.nivel, 'ambar');
  assert.match(c.avisos[0].texto, /contradictorias/);
});

test('pagos: No ref y Des+', () => {
  assert.ok(P.noRef(fila({ nota2: 'Tarifa No ReembolsableTarifa' })));
  assert.ok(P.noRef(fila({ tarifa: { noRef: true } })));
  assert.ok(!P.noRef(fila({ nota2: 'Tarifa Flexible' })));
  assert.ok(P.desayuno(fila({ pension: 'DES' })));
  assert.ok(P.desayuno(fila({ nota2: 'Tarifa Flexible-AD ' })));
  assert.ok(P.desayuno(fila({ tarifa: { desayuno: true } })));
  assert.ok(!P.desayuno(fila({ pension: 'SA', nota2: 'Tarifa Flexible-SA' })));
});

// ---------------------------------------------------------------- salidas

const anSal = S.analizar(salidas, { inhouse });
const porHab = (lista, h) => lista.find((a) => a.r.habitacion === h);

test('salidas: ordenadas por habitación de menor a mayor', () => {
  const habs = anSal.map((a) => Number(a.r.habitacion));
  assert.deepEqual(habs, habs.slice().sort((a, b) => a - b));
});

test('salidas: 502 y 505 con 100 € pendientes en rojo', () => {
  for (const h of ['502', '505']) {
    const a = porHab(anSal, h);
    assert.equal(a.pago.texto, 'P.D');
    assert.ok(a.alertas.some((x) => x.nivel === 'rojo' && x.id === 'pendiente' && /100,00/.test(x.texto)));
  }
  assert.equal(anSal.filter((a) => a.alertas.some((x) => x.id === 'pendiente')).length, 2);
});

test('salidas: Expedia AG como crédito; Hotelbeds/Corte Inglés con su color', () => {
  for (const h of ['104', '307', '403']) assert.equal(porHab(anSal, h).credito.id, 'expedia');
  assert.deepEqual(S.contarCreditos(anSal), { expedia: 3 });
  const hb = S.analizar([Object.assign({}, salidas[0], { booker: 'HOTELBEDS PRODUCT SLU', canal: f.normalizarCanal('HOTELBEDS PRODUCT SLU') })]);
  assert.equal(hb[0].credito.clase, 'hotelbeds');
});

test('salidas: folio de la 507 muy por encima; la 208 con folio a 0; el resto sin aviso', () => {
  const t = porHab(anSal, '507');
  assert.equal(t.folio.aviso.id, 'folio');
  assert.match(t.folio.aviso.texto, /336,18 € por encima/);
  assert.equal(porHab(anSal, '208').folio.aviso.id, 'folio0');
  const conAviso = anSal.filter((a) => a.folio.aviso).map((a) => a.r.habitacion).sort();
  assert.deepEqual(conAviso, ['208', '502', '505', '507']); // 502/505: los 100 € de extras
  assert.equal(porHab(anSal, '104').folio.esperado, 9.24); // AG: solo la tasa
});

test('salidas: créditos a cerrar y número de factura FO', () => {
  const cr = S.creditosACerrar(anSal);
  assert.equal(cr.length, 3);
  assert.ok(cr.every((x) => x.canal.id === 'expedia'));
  assert.equal(S.validarFactura('FO123'), null);
  assert.equal(S.validarFactura('fo-99'), null);
  assert.match(S.validarFactura('FA123'), /FO/);
  assert.equal(S.validarFactura(''), null);
});

test('salidas: notas útiles y observaciones del In House', () => {
  assert.ok(porHab(anSal, '103').peticiones.includes('Guardar maletas'));
  assert.ok(porHab(anSal, '308').peticiones.includes('Camas separadas'));
  assert.ok(porHab(anSal, '502').notas.some((n) => /king size/.test(n)));
  assert.ok(!porHab(anSal, '202').notas.some((n) => /booker_is_genius|Cobra a los clientes/.test(n)));
});

// ---------------------------------------------------------------- room rack

const rr = RR.analizar(inhouse, { salidas, summary });
const rrHab = (h) => rr.find((a) => a.r.habitacion === h);

test('room rack: una tarjeta por habitación, ordenadas', () => {
  assert.equal(rr.length, 46);
  const habs = rr.map((a) => Number(a.r.habitacion));
  assert.deepEqual(habs, habs.slice().sort((a, b) => a - b));
});

test('room rack: formas de pago', () => {
  assert.equal(rrHab('207').pago.texto, 'BKT'); // Booking PRE-PAID
  assert.equal(rrHab('504').pago.texto, 'P.D'); // Booking «Cobra a los clientes»
  assert.equal(rrHab('605').pago.texto, 'DINERS'); // web No Reembolsable
  assert.ok(rrHab('605').noRef);
  assert.equal(rrHab('206').pago.texto, 'CR'); // Expedia Collect
  assert.equal(rrHab('304').pago.texto, 'CR'); // Hotelbeds
  assert.ok(rrHab('304').credito);
  // Solo se gira el crédito que sale mañana; el resto se deja normal.
  for (const a of rr) assert.equal(a.girar, !!a.credito && a.salida.noches === 1);
  assert.ok(rrHab('304').avisos.some((a) => /18 %/.test(a.texto)));
  assert.equal(rrHab('508').pago.texto, 'P.D'); // «Pago en el hotel»
  assert.equal(rrHab('406').pago.texto, 'Fijo'); // huésped fijo: excepción
  assert.equal(rrHab('406').avisos.length, 0);
});

test('room rack: Des+ con pensión DES o «-AD»', () => {
  assert.ok(rrHab('207').desayuno);
  assert.ok(rrHab('302').desayuno);
  assert.ok(!rrHab('206').desayuno);
});

test('room rack: multi-habitación 601/602, 502/505, 204/206 y 402/408 enlazadas', () => {
  assert.deepEqual(rrHab('601').enlazadas, ['602']);
  assert.deepEqual(rrHab('602').enlazadas, ['601']);
  assert.deepEqual(rrHab('502').enlazadas, ['505']);
  assert.deepEqual(rrHab('204').enlazadas, ['206']);
  assert.deepEqual(rrHab('402').enlazadas, ['408']);
  assert.deepEqual(rrHab('301').enlazadas.sort(), ['604', '607']);
  assert.deepEqual(rrHab('103').enlazadas, []);
});

test('room rack: pendiente cruzado con Salidas, aviso de fechas, salida relativa', () => {
  assert.equal(rrHab('502').pendiente.valor, 100);
  assert.equal(rrHab('502').pendiente.fuente, 'Salidas');
  assert.ok(rrHab('502').avisos.some((a) => a.nivel === 'rojo' && /100,00/.test(a.texto)));
  assert.ok(rrHab('608').avisos.some((a) => /modificar fechas/.test(a.texto)));
  assert.equal(rrHab('104').salida.texto, 'Sale hoy');
  assert.equal(rrHab('206').salida.texto, 'Sale mañana');
  assert.equal(rrHab('101').salida.texto, 'Quedan 3 noches');
  assert.ok(rrHab('601').peticiones.includes('Cuna'));
  assert.ok(rrHab('405').peticiones.includes('Exento de tasa'));
  assert.ok(rrHab('201').peticiones.includes('Factura'));
});

test('room rack: mismo huésped en dos habitaciones', () => {
  const dos = inhouse.slice(0, 2).map((r, i) => Object.assign({}, r, { huesped: 'Pérez, Ana', claveNombre: 'ana perez', locBase: `WIL/0000000${i}`, nota2: '', obs: '' }));
  const a = RR.analizar(dos);
  assert.ok(a[0].avisos.some((x) => x.id === 'mismoHuesped'));
});

// ---------------------------------------------------------------- SiteMinder ↔ Ulysses

const cmp = L.comparar(siteminder, { llegadas, summary, salidas });
const d07 = cmp.fechas.find((x) => x.fecha === '2026-12-07');
const d08 = cmp.fechas.find((x) => x.fecha === '2026-12-08');

test('SiteMinder: compara el 07/12 con Llegadas y el 08/12 con el summary', () => {
  assert.equal(d07.fuente, 'llegadas');
  assert.equal(d08.fuente, 'summary');
});

test('SiteMinder: la reserva GNA de 315,90 € falta en Ulysses', () => {
  assert.equal(d07.faltanEnUlysses.length, 1);
  const sm = d07.faltanEnUlysses[0].sm;
  assert.equal(sm.canalSM, 'GNA Hotel Solutions');
  assert.equal(sm.total, 315.9);
  assert.equal(sm.salida, '2026-12-10');
});

test('SiteMinder: la reserva de Ulysses sin canal falta en SiteMinder', () => {
  assert.deepEqual(d07.faltanEnSiteMinder.map((x) => x.g.locBase), ['WIL/00119969']);
  assert.equal(d07.faltanEnSiteMinder[0].g.canalId, 'sin');
});

test('SiteMinder: canceladas (ninguna sigue activa en Ulysses)', () => {
  assert.equal(d07.canceladas.length, 4);
  assert.ok(d07.canceladas.every((x) => !x.activaEnUlysses && x.nivel === 'gris'));
  // Si la cancelada fuera la única de ese huésped, debería pedir cancelarla en Ulysses.
  const unaSola = siteminder.filter((s) => !(s.llegada === '2026-12-07' && s.total === 279));
  const c2 = L.comparar(unaSola, { llegadas }).fechas[0];
  assert.equal(c2.canceladas.filter((x) => x.activaEnUlysses).length, 1);
  assert.equal(c2.canceladas.find((x) => x.activaEnUlysses).g.locBase, 'WIL/00119956');
});

test('SiteMinder: empareja sumando habitaciones (279,00 y 2 × 98 = 196)', () => {
  const todos = d07.coinciden.concat(d07.modificadas);
  const saltiel = todos.find((x) => x.g.locBase === 'WIL/00119956');
  assert.equal(saltiel.g.total, 279);
  assert.equal(saltiel.g.habitaciones, 2);
  assert.equal(saltiel.precio.distinto, false);
  assert.equal(saltiel.sm.estado, 'modified');
  const esteve = todos.find((x) => x.g.locBase === 'WIL/00119891');
  assert.equal(esteve.g.total, 196);
  assert.equal(esteve.precio.distinto, false);
});

test('SiteMinder: modificadas, coincidencias y precio Hotelbeds × 0,82', () => {
  assert.equal(d07.modificadas.length, 4);
  assert.equal(d07.coinciden.length, 15);
  assert.ok(d07.coinciden.concat(d07.modificadas).every((x) => !x.precio.distinto));
  const hb = d07.coinciden.find((x) => x.sm.canalId === 'hotelbeds' && x.sm.total === 150.1);
  assert.equal(hb.precio.hotelbeds.conDescuento, 123.08);
});

test('SiteMinder: diferencia de precio > 0,05 € en rojo', () => {
  const sm = siteminder.map((s) => (s.total === 602.1 ? Object.assign({}, s, { total: 610 }) : s));
  const d = L.comparar(sm, { llegadas }).fechas[0];
  const x = d.coinciden.find((i) => i.sm.total === 610);
  assert.equal(x.nivel, 'rojo');
  assert.equal(x.precio.diferencia, 7.9);
});

test('SiteMinder: el 08/12 sin Llegadas, lo que no está en el summary va en gris', () => {
  assert.equal(d08.faltanEnUlysses.length, 0);
  assert.ok(d08.noEnSummary.length > 0);
  assert.equal(d08.coinciden.length, 4);
  const sinNada = L.comparar(siteminder, { llegadas }).fechas.find((x) => x.fecha === '2026-12-08');
  assert.equal(sinNada.fuente, null);
  assert.equal(sinNada.sinUlysses.length, 15);
});

// ---------------------------------------------------------------- arrivals

const arr = L.arrivals(llegadas, { summary });

test('arrivals: orden alfabético por titular', () => {
  const nombres = arr.map((a) => a.r.huesped);
  assert.deepEqual(nombres, nombres.slice().sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' })));
});

test('arrivals: No ref desde BARNRSA, Des+ desde BARNRDES', () => {
  const nr = arr.find((a) => a.r.tarifa.codigo === 'BARNRSA');
  assert.ok(nr.noRef && !nr.desayuno);
  const des = arr.find((a) => a.r.tarifa.codigo === 'BARNRDES');
  assert.ok(des.noRef && des.desayuno);
  const flex = arr.find((a) => a.r.tarifa.codigo === 'BARSA');
  assert.ok(!flex.noRef && !flex.desayuno);
});

test('arrivals: especiales sin asignar y Twin con 1 persona', () => {
  assert.equal(arr.filter((a) => a.especialSinAsignar).length, 0); // en el ejemplo todas las especiales tienen habitación
  const mod = llegadas.map((r) => (r.loc === 'WIL/00120054/124177' ? Object.assign({}, r, { habitacion: '' }) : r))
    .map((r) => (r.loc === 'WIL/00120039/124162' ? Object.assign({}, r, { adultos: 1 }) : r));
  const a2 = L.arrivals(mod);
  const sui = a2.find((a) => a.r.loc === 'WIL/00120054/124177');
  assert.ok(sui.especialSinAsignar);
  assert.match(sui.alertas[0].texto, /Suite sin asignar/);
  assert.ok(a2.find((a) => a.r.loc === 'WIL/00120039/124162').twin1);
  // Doble sin habitación no es especial
  assert.ok(!a2.find((a) => a.r.locBase === 'WIL/00119969').especialSinAsignar);
  // Twin 1 adulto + 1 niño no cuenta
  assert.ok(!a2.find((a) => a.r.loc === 'WIL/00120240/124376').twin1);
});

test('arrivals: depósitos Booking (No ref ya, flexibles el día antes) y proforma por habitación', () => {
  const dep = arr.filter((a) => a.deposito);
  assert.ok(dep.length > 0 && dep.every((a) => a.r.canal.id === 'booking'));
  assert.equal(arr.find((a) => a.r.loc === 'WIL/00120039/124162').deposito.cuando, 'ya');
  assert.equal(arr.find((a) => a.r.loc === 'WIL/00120235/124370').deposito.cuando, 'dia-antes');
  const prof = arr.filter((a) => a.alertas.some((x) => x.id === 'proforma')).map((a) => a.r.locBase);
  assert.deepEqual(Array.from(new Set(prof)).sort(), ['WIL/00119891', 'WIL/00119956']);
});

test('arrivals: forma de pago con el balance del summary', () => {
  assert.equal(arr.find((a) => a.r.locBase === 'WIL/00120182').pago.texto, 'DINERS'); // web NR pagada
  assert.equal(arr.find((a) => a.r.locBase === 'WIL/00120021').pago.texto, 'P.D'); // web con balance
  assert.equal(arr.find((a) => a.r.locBase === 'WIL/00119446').pago.texto, 'CR'); // Hotelbeds
  assert.equal(arr.find((a) => a.r.locBase === 'WIL/00119969').pago.texto, '?'); // sin canal
});

// ---------------------------------------------------------------- nota

test('nota para el jefe: recoge los pendientes de todas las pestañas', () => {
  const n = N.generar({
    fecha: '2026-12-07', salidas: anSal, roomrack: rr, comparacion: cmp, arrivals: arr,
    depositosHechos: new Set(), checklist: { total: 3, hechos: 1, pendientes: ['Auditoría nocturna', 'HSK'] },
    faltan: [], observaciones: 'Cashier no cuadra por 2 €',
  });
  const titulos = n.secciones.map((s) => s.titulo);
  assert.ok(titulos.includes('Salidas: P.D con pendiente'));
  assert.ok(titulos.includes('Salidas: folios que no cuadran'));
  assert.ok(titulos.includes('SiteMinder: reservas que faltan en Ulysses'));
  assert.ok(titulos.includes('Depósitos sin marcar'));
  assert.ok(!titulos.includes('Room rack: forma de pago «?»')); // la 406 (fija) es una excepción
  assert.ok(titulos.some((t) => /^Guía del turno sin terminar \(1\/3\)/.test(t)));
  assert.match(n.texto, /315,90 €/);
  assert.match(n.texto, /Cashier no cuadra por 2 €/);
  assert.match(N.generar({}).texto, /Sin pendientes/);
});

test('Booking prepagado sin tarifa queda sin confirmar; «Cobra a los clientes» es flexible', () => {
  const P = require('../js/reglas/pagos.js');
  const base = { canal: { id: 'booking' }, tarifa: null, obs: '' };
  assert.equal(P.noRef(Object.assign({}, base, { nota1: '** THIS RESERVATION HAS BEEN PRE-PAID **\nBOOKING NOTE : Payment charge is EUR 1' })), null);
  assert.equal(P.noRef(Object.assign({}, base, { nota1: 'Cobra a los clientes en tu alojamiento.' })), false);
  assert.equal(P.noRef({ canal: { id: 'expedia' }, tarifa: null, obs: '', nota1: '** THIS RESERVATION HAS BEEN PRE-PAID **' }), false);
  // con código de tarifa conocido manda el código
  assert.equal(P.noRef(Object.assign({}, base, { nota1: '** THIS RESERVATION HAS BEEN PRE-PAID **', tarifa: { codigo: 'BARSA', conocida: true, noRef: false } })), false);
});

test('Web: DINERS sin saldo conocido avisa de poner DINERS o P.D', () => {
  const P = require('../js/reglas/pagos.js');
  const web = { canal: { id: 'directo' }, tarifa: { codigo: 'BARNRSA', conocida: true, noRef: true }, nota1: '', nota2: '', obs: '', pendiente: null };
  const sin = P.formaPago(web);
  assert.equal(sin.texto, 'DINERS');
  assert.ok(sin.avisos.some((a) => a.id === 'webSinSaldo'));
  const con = P.formaPago(Object.assign({}, web, { pendiente: 0 }));
  assert.ok(!con.avisos.some((a) => a.id === 'webSinSaldo'));
  assert.equal(P.formaPago(Object.assign({}, web, { pendiente: 120 })).texto, 'P.D');
});

// ---------------------------------------------------------------- SiteMinder subido dos veces

test('SiteMinder: un export actualizado sustituye al anterior por referencia (la cancelación no se pierde)', () => {
  const viva = siteminder.find((s) => s.estado === 'booked');
  const otra = siteminder.find((s) => s.ref !== viva.ref);
  const antes = { filas: [viva, otra] };
  const despues = { filas: [Object.assign({}, viva, { estado: 'cancelled' })] };
  const sm = C.combinarPorRef([antes, despues]);
  assert.deepEqual(sm.filter((s) => s.ref === viva.ref).map((s) => s.estado), ['cancelled']);
  assert.ok(sm.includes(otra), 'lo que no viene en el archivo nuevo se conserva');
  assert.equal(X.entradasSM(sm, []).find((e) => e.ref === viva.ref).estado, 'cancelled');
});

test('No reembolsable en Reservas del día: sin dato no se da por reembolsable', () => {
  const de = (d) => P.reembolso(d).noRef;
  assert.equal(de({ tarifa: 'BARNRSA' }), true);
  assert.equal(de({ tarifa: 'BARSA' }), false);
  assert.equal(de({ tarifa: 'Tarifa No Reembolsable' }), true);
  assert.equal(de({ llegada: { tarifa: { codigo: 'BARNRSA', conocida: true, noRef: true } } }), true);
  assert.equal(de({ canalId: 'booking', sm: { noReembolsable: false } }), false);
  assert.equal(de({ canalId: 'directo', sm: { noReembolsable: false } }), null);
  assert.equal(de({ canalId: 'expedia', sm: { noReembolsable: true } }), true);
  assert.equal(de({ tarifa: '', canalId: 'booking' }), null);
  assert.equal(de({ pd: true }), false);
  assert.equal(de({ tarifa: 'Tarifa BAR NR Sólo Alojamiento' }), true);
  assert.equal(de({ tarifa: 'Tarifa BAR Desayuno incluído' }), false);
  assert.equal(P.reembolso({ pd: true, tarifa: 'BARNRSA' }).choca, true);
});

test('room rack: el brillo baja con las noches y desaparece a partir de la cuarta', () => {
  const { recencia } = require('../js/reglas/roomrack.js');
  const nivel = (llegada) => recencia({ llegada }, '2026-12-21').nivel;
  assert.deepStrictEqual(['2026-12-21', '2026-12-20', '2026-12-19', '2026-12-18', '2026-12-17'].map(nivel), [0, 1, 2, 3, null]);
  assert.strictEqual(recencia({ llegada: '2026-12-21' }, '2026-12-21').entroHoy, true);
  assert.strictEqual(recencia({ llegada: '' }, '2026-12-21').nivel, null);
});

test('Booking: una reserva prepagada puede ser General, NRF o quedar sin confirmar', () => {
  const RR = require('../js/reglas/roomrack.js');
  const r = fila({ booker: 'BOOKING.COM', locBase: 'WIL/00888888', loc: 'WIL/00888888/1',
    llegada: '2031-02-10', salida: '2031-02-12', tokens: ['ana', 'prueba'], nota1: 'THIS RESERVATION HAS BEEN PRE-PAID' });
  const sm = { ref: 'TEST-A', canalId: 'booking', llegada: r.llegada, salida: r.salida, huespedes: ['Ana Prueba'], habitacion: 'Doble - General - Breakfast included' };
  const nrf = { ...sm, habitacion: 'Doble - No reembolsable' };
  const tarifa = (rooms, extra = {}) => RR.tarifaBooking(r, [r], { rooms, ...extra }).nr;
  assert.equal(P.formaPago(r).texto, 'BKT');
  assert.equal(tarifa([sm]), false);
  assert.equal(tarifa([nrf]), true);
  assert.equal(tarifa([sm, nrf]), null);
  assert.equal(tarifa([{ ...sm, estado: 'cancelled' }]), null);
  assert.equal(tarifa([{ ...sm, salida: '2031-02-14' }]), null);
  assert.equal(tarifa([sm, { ...nrf, ref: 'TEST-B' }]), null);
  assert.equal(tarifa([sm], { summary: [{ loc: r.locBase, codigoTarifa: 'BARNRSA' }] }), null);
  assert.equal(tarifa([{ ...nrf, huespedes: [] }], { salidas: [{ loc: r.loc, otaRef: sm.ref }] }), true);
  assert.equal(tarifa([sm], { salidas: [{ loc: r.loc, otaRef: 'OTRA' }] }), null);
});

test('directas: saldo cero con tarifa flexible no identifica DINERS', () => {
  const r = fila({ booker: 'SELF (DIRECTOS)', pendiente: 0, nota2: 'Rate Name: Tarifa FlexibleTarifa Flexible-SA' });
  assert.equal(P.formaPago(r).texto, 'P.D ?');
  assert.equal(P.formaPago({ ...r, obs: 'PAGO DIRECTO' }).texto, 'P.D');
  assert.equal(P.formaPago({ ...r, obs: 'DINERS' }).texto, 'DINERS');
});
