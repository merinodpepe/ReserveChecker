'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../js/reglas/orden.js');
const L = require('../js/informes/llegadas.js');

// Datos inventados: Listado de Llegadas de 21 columnas.
const fila = (loc, huesped, total, ota, booker) => [loc, '22/12/2026', '23/12/2026', huesped, '1', '0', '', String(total), String(total), '', 'DOB', booker || 'BOOKING.COM', '0', '0', '', '', '', '', ota || '', '', ''];
const llegadas = L.leer([
  fila('WIL/00100100/1', 'ZUCCA , ANA', 100, 'R-A'),
  fila('WIL/00100200/2', 'BOSCO , BEA', 101, 'R-B'),
  fila('WIL/00100300/3', 'MANUAL , CARLO', 102, '', 'SELF (DIRECTOS)'),
  fila('WIL/00100400/4', 'ARIAS , DINA', 103, 'R-D'),
  fila('WIL/00100500/5', 'CANO , EVA', 104),
  fila('WIL/00100500/6', 'CANO , EVA', 104),
], 'Listado de Llegadas - 22122026.csv').filas;
const hab = (ref, reservadaEn, nombre, modificadaEn) => ({
  ref, reservadaEn, modificadaEn: modificadaEn || '', canceladaEn: '', estado: modificadaEn ? 'modified' : 'booked', huespedes: [nombre],
  llegada: '2026-12-22', salida: '2026-12-23', canalId: 'booking', canalSM: 'Booking.com', habitacion: 'Double', adultos: 1, ninos: 0,
});
const rooms = [
  hab('R-A', '2026-09-01 10:00', 'Ana Zucca'),
  hab('R-B', '2026-12-17 09:00', 'Bea Bosco', '2026-12-20 08:00'),
  hab('R-D', '2026-12-21 18:00', 'Dina Arias'),
];
const summary = [{ loc: 'WIL/00100500/5', creacion: '2026-12-21', creacionHora: '20:00' }];
const hojas = () => O.hojas({ llegadas, rooms, summary, dia: '2026-12-22' });
const ids = (m) => m.hojas.map((h) => h.nombre.split(' ')[0]);

test('una hoja por reserva, con su hora o el hueco donde cae por el número', () => {
  const h = hojas();
  assert.equal(h.length, 5);
  const cano = h.find((x) => x.nombre.startsWith('CANO'));
  assert.equal(cano.habitaciones, 2);
  assert.equal(cano.locs.length, 2);
  assert.equal(cano.momento, '2026-12-21 20:00');
  const manual = h.find((x) => x.nombre.startsWith('MANUAL'));
  assert.deepEqual([manual.momento, manual.antes, manual.despues], ['', '2026-12-17 09:00', '2026-12-21 18:00']);
  assert.equal(manual.deHoy, null);
});

test('montones: las de hoy como en la bandeja y el carpetero por noches', () => {
  const m = O.montones(hojas(), {}, new Set());
  assert.deepEqual(m.map((x) => x.id), ['hoy', 'carpetero']);
  assert.deepEqual(ids(m[0]), ['CANO', 'ARIAS']);
  // La hecha a mano no se cuenta.
  assert.deepEqual(ids(m[1]), ['BOSCO', 'ZUCCA']);
});

test('dentro de una noche, la más antigua delante (lo entrado antes de las 3 es de la noche anterior)', () => {
  assert.equal(O.noche('2026-12-18 02:59'), '2026-12-17');
  assert.equal(O.noche('2026-12-18 03:00'), '2026-12-18');
  const de = (nombre, loc) => fila(loc, `${nombre} , X`, 1, nombre);
  const filas = L.leer([de('UNA', 'WIL/00100001/1'), de('DOS', 'WIL/00100002/1'), de('TRES', 'WIL/00100003/1'), de('CUATRO', 'WIL/00100004/1')],
    'Listado de Llegadas - 22122026.csv').filas;
  const h = O.hojas({ llegadas: filas, dia: '2026-12-22', rooms: [hab('UNA', '2026-12-17 13:00', 'X Una'), hab('DOS', '2026-12-17 18:00', 'X Dos'),
    hab('TRES', '2026-12-18 02:00', 'X Tres'), hab('CUATRO', '2026-12-18 11:00', 'X Cuatro')] });
  assert.deepEqual(ids(O.montones(h, {}, new Set())[1]), ['CUATRO', 'UNA', 'DOS', 'TRES']);
  assert.deepEqual(ids(O.montones(h, { nocheNuevaDelante: true }, new Set())[1]), ['CUATRO', 'TRES', 'DOS', 'UNA']);
});

test('montones: guardadas, dado la vuelta, «la tengo delante», cambiar de montón y a mano', () => {
  const h = hojas();
  assert.deepEqual(ids(O.montones(h, { juntas: 'una' }, new Set())[0]), ['ARIAS', 'CANO', 'BOSCO', 'ZUCCA']);
  assert.deepEqual(ids(O.montones(h, { juntas: 'monton' }, new Set())[0]), ['CANO', 'ARIAS', 'BOSCO', 'ZUCCA']);
  assert.deepEqual(ids(O.montones(h, { vueltaCarpetero: true }, new Set())[1]), ['ZUCCA', 'BOSCO']);
  assert.deepEqual(ids(O.montones(h, { con: ['WIL/00100300'] }, new Set())[1]), ['MANUAL', 'BOSCO', 'ZUCCA']);
  assert.deepEqual(ids(O.montones(h, { sin: ['WIL/00100200'] }, new Set())[1]), ['ZUCCA']);
  assert.deepEqual(ids(O.montones(h, { arribaCarpetero: 'WIL/00100100' }, new Set())[1]), ['ZUCCA', 'BOSCO']);
  assert.deepEqual(ids(O.montones(h, { otro: ['WIL/00100200'] }, new Set())[0]), ['CANO', 'ARIAS', 'BOSCO']);
  // Sacar la que estaba delante no deshace el corte.
  assert.deepEqual(ids(O.montones(h, { con: ['WIL/00100300'], arribaCarpetero: 'WIL/00100200' }, new Set(['WIL/00100200']))[1]), ['ZUCCA', 'MANUAL']);
});

test('siguiente: orden alfabético, puesto en lo que queda, vecinas y sitio si se modificó', () => {
  const h = hojas();
  let s = O.siguiente(h, {}, new Set());
  assert.equal(s.hoja.nombre, 'ARIAS , DINA');
  assert.deepEqual([s.monton, s.puesto, s.total, s.zona, s.delante.nombre, s.detras], ['hoy', 2, 2, 'centro', 'CANO , EVA', null]);
  s = O.siguiente(h, { con: ['WIL/00100300'] }, new Set(['WIL/00100400']));
  assert.equal(s.hoja.nombre, 'BOSCO , BEA');
  assert.deepEqual([s.monton, s.puesto, s.total], ['carpetero', 2, 3]);
  assert.equal(s.puestoSiModificada, 1);
  assert.equal(O.siguiente(h, {}, new Set(h.map((x) => x.id))), null);
});

test('solo con el Listado de Llegadas el orden sale del localizador; los grupos sin fecha no tienen puesto', () => {
  // Sin fechas no se sabe de qué noche es cada una: quedan por número, sin agrupar.
  const solo = O.hojas({ llegadas, dia: '2026-12-22' });
  assert.deepEqual(ids(O.montones(solo, {}, new Set())[1]), ['CANO', 'ARIAS', 'MANUAL', 'BOSCO', 'ZUCCA']);
  assert.equal(O.numero('GWIL/00000100'), null);
  const grupo = Object.assign({}, solo[0], { id: 'GWIL/1', n: null, nombre: 'AAA , GRUPO' });
  const s = O.siguiente(solo.concat(grupo), {}, new Set());
  assert.equal(s.hoja.nombre, 'AAA , GRUPO');
  assert.equal(s.monton, null);
});

test('las canceladas siguen en la pila, donde entraron, y se juntan con la del mismo huésped', () => {
  const cancelada = (ref, reservadaEn, nombres) => Object.assign(hab(ref, reservadaEn, ''), { huespedes: nombres, estado: 'cancelled', canceladaEn: '2026-12-21 09:00' });
  const todas = rooms.concat(
    cancelada('R-B0', '2026-12-05 10:00', ['Bea Bosco']),
    cancelada('R-Z', '2026-12-18 12:00', ['YAGO SOLO']),
  );
  const h = O.hojas({ llegadas, rooms: todas, summary, dia: '2026-12-22' });
  assert.equal(h.length, 7);
  const [vieja, suelta] = ['sm:R-B0', 'sm:R-Z'].map((id) => h.find((x) => x.id === id));
  assert.equal(vieja.nombre, 'BOSCO , BEA');
  assert.equal(vieja.cancelada, '2026-12-21 09:00');
  assert.equal(suelta.nombre, 'SOLO, YAGO');
  // Por hora de entrada: la de YAGO, entre las noches del 21 y del 17.
  assert.deepEqual(ids(O.montones(h, {}, new Set())[1]), ['SOLO,', 'BOSCO', 'BOSCO', 'ZUCCA']);

  const s = O.siguiente(h, {}, new Set(['WIL/00100400']));
  // El puesto cuenta solo las activas; aparte, dónde estaría si nadie ha quitado las canceladas.
  assert.deepEqual(s.hojas.map((x) => [x.hoja.id, x.puesto, x.total, x.conCanceladas]),
    [['WIL/00100200', 1, 2, { puesto: 2, total: 4 }], ['sm:R-B0', 3, 4, null]]);
  assert.deepEqual(s.despues.map((x) => x.nombre), ['CANO , EVA', 'SOLO, YAGO', 'ZUCCA , ANA']);
  // La que falta no descuadra a las demás: se quita y las de detrás suben.
  const sin = O.siguiente(h, {}, new Set(['WIL/00100400', 'sm:R-B0']));
  assert.deepEqual(sin.hojas.map((x) => [x.hoja.id, x.puesto, x.total, x.conCanceladas]), [['WIL/00100200', 1, 2, { puesto: 2, total: 3 }]]);
});

test('nombre de SiteMinder como en Ulysses: apellido delante', () => {
  assert.equal(O.apellidoPrimero(['Nora Ejemplo']), 'Ejemplo, Nora');
  assert.equal(O.apellidoPrimero(['PEREZ JUAN', 'ana perez']), 'PEREZ, JUAN');
});
