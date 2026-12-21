'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const p = require('../js/parser.js');
const R = require('../js/rules.js');

const reservas = p.parseTexto(fs.readFileSync(path.join(__dirname, 'fixtures', 'export_grande.tsv'), 'utf8'), 'g').reservas;
const alertas = R.evaluar(reservas, { hoy: '2026-12-07' });
const ids = (loc) => alertas.get(loc).map((a) => a.id);
const conAlerta = (id) => [...alertas].filter(([, l]) => l.some((a) => a.id === id)).map(([loc]) => loc).sort();
const byLoc = (loc) => reservas.find((r) => r.loc === loc);

test('Twin con 1 persona solo en 00120255 y 00120249', () => {
  assert.deepEqual(conAlerta('twin1'), ['WIL/00120249', 'WIL/00120255']);
  assert.deepEqual(ids('WIL/00119906'), []); // CheckedOut
  assert.ok(!ids('WIL/00120240').includes('twin1')); // 1 adulto + 1 niño
  assert.equal(alertas.get('WIL/00120255')[0].id, 'twin1'); // la primera por prioridad
  assert.match(alertas.get('WIL/00120255')[0].texto, /cambiar a Doble\. NO cambiar el precio/);
});

test('ninguna Doble ni cancelada sin habitación da alerta', () => {
  assert.deepEqual(conAlerta('sinHabitacion'), []);
  assert.deepEqual(ids('WIL/00119984'), []);
  assert.deepEqual(ids('WIL/00120001'), []);
});

test('sin habitación: Doble con Balcón sí la necesita, Doble no (texto exacto)', () => {
  const base = Object.assign({}, byLoc('WIL/00120197'), { habitacion: '', habitaciones: [] });
  assert.ok(R.sinHabitacion(base));
  assert.equal(R.sinHabitacion(Object.assign({}, base, { tipoHab: 'Doble' })), null);
  assert.ok(R.sinHabitacion(Object.assign({}, base, { tipoHab: 'Suite' })));
  assert.equal(R.sinHabitacion(Object.assign({}, base, { tipoHab: 'Doble', habitacion: '102', habitaciones: ['102'] })), null);
});

test('habitaciones pendientes en 00119950 (3 King) y 00120087 (2 Twin)', () => {
  assert.deepEqual(conAlerta('habPendientes'), ['WIL/00119950', 'WIL/00120087']);
  assert.match(alertas.get('WIL/00119950').find((a) => a.id === 'habPendientes').texto, /^3 habitaciones, solo se ve 1/);
});

test('ocupación excedida solo en 00120241', () => {
  assert.deepEqual(conAlerta('sobreocupacion'), ['WIL/00120241']);
});

test('estancia partida en 00119911 y 00119912', () => {
  assert.deepEqual(conAlerta('mismoHuesped'), ['WIL/00119911', 'WIL/00119912']);
  assert.match(alertas.get('WIL/00119911').find((a) => a.id === 'mismoHuesped').texto, /Estancia partida en 2 reservas/);
});

test('cancelada y nueva del mismo titular (José/JOSE)', () => {
  assert.deepEqual(conAlerta('sustituyeCancelada'), ['WIL/00120249']);
  assert.match(alertas.get('WIL/00120249').find((a) => a.id === 'sustituyeCancelada').texto, /WIL\/00120244/);
});

test('varias habitaciones: etiqueta ámbar sin falsas alertas rojas', () => {
  for (const loc of ['WIL/00119931', 'WIL/00120236', 'WIL/00119956', 'WIL/00120114']) {
    assert.ok(ids(loc).includes('variasHab'), loc);
    assert.ok(!alertas.get(loc).some((a) => a.nivel === 'rojo'), loc);
  }
});

test('Noches (noches-habitación) no provoca falsas alertas', () => {
  // Ninguna alerta menciona la diferencia de noches; tarifa Dia queda fuera del precio raro.
  assert.ok(!ids('WIL/00120114').includes('precioRaro'));
  assert.deepEqual(conAlerta('fechasImposibles'), []);
});

test('canceladas, EnCasa y CheckedOut no reciben alertas', () => {
  for (const r of reservas) {
    if (r.estado !== 'Reservada') assert.deepEqual(ids(r.loc), [], `${r.loc} ${r.estado}`);
  }
});

test('sin habitación repetida ni pagos de más en el ejemplo', () => {
  assert.deepEqual(conAlerta('habRepetida'), []);
  assert.deepEqual(conAlerta('pagadoDeMas'), []);
  assert.deepEqual(conAlerta('llegadaPasada'), []);
});

test('habitación repetida: solape sí, salida = llegada no', () => {
  const a = Object.assign({}, byLoc('WIL/00120255')); // 102, 11→12 dic
  const b = Object.assign({}, a, { loc: 'X1', llegada: '2026-12-11', salida: '2026-12-13' });
  const c = Object.assign({}, a, { loc: 'X2', llegada: '2026-12-12', salida: '2026-12-14' });
  assert.equal(R.habitacionRepetida([a, c]).size, 0);
  const m = R.habitacionRepetida([a, b]);
  assert.ok(m.has(a.loc) && m.has('X1'));
});

test('fechas imposibles y pagado de más', () => {
  const r = byLoc('WIL/00120179');
  assert.ok(R.fechasImposibles(Object.assign({}, r, { salida: r.llegada })));
  assert.equal(R.fechasImposibles(r), null);
  assert.ok(R.pagadoDeMas(Object.assign({}, r, { pagado: r.total + 1 })));
  assert.equal(R.pagadoDeMas(r), null);
});

test('llegada pasada', () => {
  const al = R.evaluar(reservas, { hoy: '2026-12-09' });
  assert.ok(al.get('WIL/00120168').some((a) => a.id === 'llegadaPasada')); // 08/12 Reservada
  assert.ok(!al.get('WIL/00120035').some((a) => a.id === 'llegadaPasada')); // EnCasa
  assert.ok(!al.get('WIL/00120253').some((a) => a.id === 'llegadaPasada')); // llega hoy
});

test('precio raro: necesita ≥5 del mismo tipo', () => {
  const suites = reservas.filter((r) => r.tipoHab === 'Suite' && r.estancia === 1 && !r.periodoTarifa).slice(0, 4);
  const cara = Object.assign({}, suites[0], { loc: 'CARA', total: 5000, nochesHab: 1, salida: suites[0].llegada.replace(/\d\d$/, (d) => String(+d + 1).padStart(2, '0')), noches: 1, precioNoche: 5000 });
  assert.equal(R.precioRaro(suites.slice(0, 3).concat(cara)).size, 0); // 4 → no se evalúa
  const otra = Object.assign({}, suites[1], { loc: 'OTRA' });
  assert.ok(R.precioRaro(suites.concat(cara)).has('CARA') || R.precioRaro(suites.concat(cara, otra)).has('CARA'));
});

test('pago: DINERS / P.D solo en Directo', () => {
  for (const r of reservas) {
    const e = R.etiquetaPago(r);
    if (r.canal.id === 'directo') {
      assert.equal(e.texto, r.balance > 0 ? 'P.D' : 'DINERS', r.loc);
    } else {
      assert.equal(e, null, r.loc);
    }
  }
  assert.equal(R.etiquetaPago(byLoc('WIL/00120179')).texto, 'DINERS');
  assert.equal(R.etiquetaPago(byLoc('WIL/00120168')).texto, 'P.D');
  assert.equal(R.etiquetaPago(byLoc('WIL/00120253')), null); // Booking
});

test('todas las alertas tienen id, nivel, prioridad y texto', () => {
  for (const lista of alertas.values()) {
    for (const a of lista) {
      assert.ok(a.id && a.texto && typeof a.prioridad === 'number');
      assert.ok(a.nivel === 'rojo' || a.nivel === 'ambar');
    }
  }
});

// Datos inventados.
function revisar(filas, extra = ['Segmento', 'Facturar a']) {
  const cab = ['Localizador PMS', 'Llegada', 'Salida', 'Noches', 'Cliente', 'Booker', 'Alojamiento', 'Pensión', 'Alojamiento',
    'Ocupación', 'Total', 'Fecha de creación', 'Estado'].concat(extra);
  const datos = filas.map(([booker, estado, ...col], i) => [`WIL/0090010${i}`, '01/02/2027', '02/02/2027', '1', 'Prueba , Ana', booker,
    'Doble', '', '101', '1 / 0', '10', '31/01/2027 23:00', estado].concat(col));
  const r = p.parseTexto([cab].concat(datos).map((x) => x.join('\t')).join('\n'), 'x.tsv').reservas;
  const al = R.evaluar(r, { hoy: '2027-02-01' });
  return r.sort((a, b) => a.loc.localeCompare(b.loc))
    .map((x) => al.get(x.loc).map((a) => a.id).filter((id) => id === 'segmento' || id === 'facturarA'));
}

test('segmento y SELF: avisa salvo en empresas y canceladas', () => {
  assert.deepEqual(revisar([
    ['SELF (DIRECTOS)', 'Reservada', 'Individual Turistico', 'SELF (DIRECTOS)'],
    ['BOOKING.COM', 'Reservada', '', 'BOOKING.COM'],
    ['SELF (DIRECTOS)', 'EnCasa', 'Uso Casa', 'SELF (DIRECTOS)'],
    ['Empresa Inventada SL', 'Reservada', 'Empresa', 'Empresa Inventada SL'],
    ['SELF (DIRECTOS)', 'Cancelada', '', ''],
    ['SELF (DIRECTOS)', 'Reservada', 'Individual Turístico', ''],
  ]), [[], ['segmento', 'facturarA'], ['segmento'], [], [], ['facturarA']]);
});

test('segmento y SELF: sin las columnas no se comprueba', () => {
  assert.deepEqual(revisar([['SELF (DIRECTOS)', 'Reservada']], []), [[]]);
});
