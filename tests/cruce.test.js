'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const XLSX = require('../vendor/xlsx.full.min.js');
const R = require('../js/informes/registro.js');
const X = require('../js/reglas/cruce.js');

const DIR = path.join(__dirname, 'fixtures', 'cruce');
const leerCsv = (n) => R.leerTexto(fs.readFileSync(path.join(DIR, n), 'utf8'), n);
function leerSummary() {
  const b = fs.readFileSync(path.join(DIR, 'summary_ulysses.xlsx'));
  return R.leerXlsx(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), 'summary.xlsx', XLSX);
}
const cargar = () => ({ summary: leerSummary(), sm: leerCsv('sm_summary.csv'), rooms: leerCsv('sm_room_stays.csv') });

test('los tres informes se reconocen cada uno como suyo', () => {
  const { summary, sm, rooms } = cargar();
  assert.equal(summary.id, 'summary');
  assert.equal(sm.id, 'siteminder');
  assert.equal(rooms.id, 'smrooms');
  assert.equal(sm.filas.length, 18);
  assert.equal(rooms.filas.length, 21);
});

test('cruce con los dos informes de SiteMinder: casa todo salvo lo reservado tras el export', () => {
  const { summary, sm, rooms } = cargar();
  const r = X.cruzar(summary.filas, { sm: sm.filas, rooms: rooms.filas });
  assert.equal(r.items.length, 17);
  assert.equal(r.resumen.rojos, 0);
  assert.equal(r.soloSM.length, 1);
  assert.equal(r.soloSM[0].e.ref, '9000001018');
  assert.match(r.soloSM[0].texto, /después de la última reserva del summary/);
  // las directas del summary no pasan por SiteMinder: salen en gris, no como aviso
  assert.ok(r.soloUlysses.every((x) => x.nivel === 'gris'));
});

test('varias habitaciones se agrupan: una reserva de 3 hab. y otra de 2 hab. casan con una sola referencia', () => {
  const { summary, sm, rooms } = cargar();
  const r = X.cruzar(summary.filas, { sm: sm.filas, rooms: rooms.filas });
  const campo = r.items.find((x) => x.ref === '9000001007');
  assert.equal(campo.g.habitaciones, 3);
  assert.equal(campo.avisos.length, 0);
  assert.deepEqual(campo.chips.map((c) => c.texto).sort(), ['Des+', 'No ref']);
  assert.equal(r.items.find((x) => x.ref === '9000001006').g.habitaciones, 2);
});

test('detecta precio, fechas, habitaciones, tipo, personas y desayuno distintos', () => {
  const { summary, sm, rooms } = cargar();
  const base = summary.filas.map((x) => Object.assign({}, x));
  const mod = (loc, cambios) => { Object.assign(base.find((x) => x.loc.startsWith(loc)), cambios); };
  mod('WIL/00121054', { total: 200, llegada: '2026-12-20' }); // precio y llegada
  mod('WIL/00121096', { tipoHab: 'Twin', adultos: 3 }); // tipo y personas
  mod('WIL/00121092', { desayuno: false }); // Booking con desayuno en SiteMinder
  const r = X.cruzar(base, { sm: sm.filas, rooms: rooms.filas });
  const ids = (ref) => r.items.find((x) => x.ref === ref).avisos.map((a) => a.id);
  assert.ok(ids('9000001003').includes('precio'));
  assert.ok(ids('9000001003').includes('fechas'));
  assert.ok(ids('9000001015').includes('tipo'));
  assert.ok(ids('9000001015').includes('personas'));
  assert.ok(ids('9000001013').includes('desayuno'));
  assert.equal(r.items.find((x) => x.ref === '9000001003').nivel, 'rojo');
  assert.ok(r.resumen.rojos >= 1);
});

test('reserva de SiteMinder que falta en Ulysses: roja si cae dentro del periodo del summary', () => {
  const { summary, sm, rooms } = cargar();
  const sinMatiz = summary.filas.filter((x) => !x.loc.startsWith('WIL/00121052'));
  const r = X.cruzar(sinMatiz, { sm: sm.filas, rooms: rooms.filas });
  const x = r.soloSM.find((y) => y.e.ref === '9000001002');
  assert.equal(x.nivel, 'rojo');
});

test('con solo un informe de SiteMinder también cruza (sin lo que no trae)', () => {
  const { summary, sm, rooms } = cargar();
  const soloSM = X.cruzar(summary.filas, { sm: sm.filas, rooms: [] });
  assert.equal(soloSM.items.length, 17);
  assert.equal(soloSM.fuentes.rooms, false);
  assert.equal(soloSM.resumen.rojos, 0);
  const soloRooms = X.cruzar(summary.filas, { sm: [], rooms: rooms.filas });
  assert.equal(soloRooms.fuentes.sm, false);
  assert.ok(soloRooms.items.length >= 16);
  assert.ok(soloRooms.items.every((x) => x.e.total === null));
});

test('sin datos de SiteMinder no hay cruce', () => {
  const { summary } = cargar();
  assert.equal(X.cruzar(summary.filas, { sm: [], rooms: [] }).hay, false);
});

test('tipo de habitación de SiteMinder → Ulysses', () => {
  const t = (s) => X.tipoDeTexto(s);
  assert.equal(t('Habitación Doble - 2 camas - General'), 'Twin');
  assert.equal(t('Habitación Doble con balcón  - General'), 'Doble con Balcón');
  assert.equal(t('Habitación Superior con cama extragrande - No reembolsable'), 'King');
  assert.equal(t('Suite Junior - General'), 'Junior Suite');
  assert.equal(t('Suite - Breakfast Included - Standalone'), 'Suite');
  assert.equal(t('Habitación Doble - General'), 'Doble');
  assert.equal(t('DOUBLE Double Standard'), 'Doble');
  assert.equal(t('SUITE FAMILY SUITE CAPACITY 4 PAX'), null);
});
