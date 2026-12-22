'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { emparejarHojas } = require('../js/reglas/parejas.js');
const p = require('../js/parser.js');

const uly = (loc, titular, llegada, salida, estado, creacion) => ({
  loc, titular, titularOriginal: titular, llegada, salida, estado: estado || 'Reservada', creacion: creacion || '2026-12-21', creacionHora: '10:00',
  canal: { id: 'booking', etiqueta: 'Booking' }, total: 100, estancia: 1, adultos: 2, ninos: 0, tipoHab: 'Doble', desayuno: false,
});
const hab = (ref, nombre, estado, reservadaEn, extra) => Object.assign({
  ref, huespedes: [nombre], llegada: '2026-12-22', salida: '2026-12-24', canalId: 'booking', canalSM: 'Booking.com', habitacion: 'DOUBLE ROOM',
  adultos: 2, ninos: 0, estado, reservadaEn, modificadaEn: '', canceladaEn: estado === 'cancelled' ? '2026-12-21 20:00' : '',
}, extra);
const hojas = (summary, rooms) => emparejarHojas(summary, { rooms, dia: '2026-12-22' }).items;

test('parejas: cancelación y modificación van con su referencia; hoy o carpetero', () => {
  const items = hojas([], [
    hab('A1', 'Ana Prueba', 'cancelled', '2026-12-01 09:00'),
    hab('B2', 'Berto Muestra', 'modified', '2026-12-21 12:00', { modificadaEn: '2026-12-21 13:00' }),
    hab('C3', 'Carla Ficticia', 'booked', '2026-12-21 12:00'),
  ]);
  assert.deepEqual(items.map((i) => [i.ref, i.tipo, i.hoy, i.probables.length]), [['A1', 'cancelacion', false, 0], ['B2', 'modificacion', true, 0]]);
});

test('parejas: la cancelada que se rehízo con otra referencia sale como probable', () => {
  const [item] = hojas([uly('WIL/00100002', 'Prueba , Ana', '2026-12-22', '2026-12-24')], [
    hab('A1', 'Ana Prueba', 'cancelled', '2026-12-01 09:00'),
    hab('A2', 'Ana Prueba', 'booked', '2026-12-21 09:00'),
  ]);
  assert.equal(item.locBase, null, 'la cancelada no se queda con la reserva viva');
  assert.deepEqual(item.probables.map((x) => [x.ref, x.locBase, x.hoy]), [['A2', 'WIL/00100002', true]]);
});

test('parejas: canceladas que solo están en Ulysses, también con el nombre escrito distinto', () => {
  const items = hojas([
    uly('WIL/00100001', 'SOL , MARIAJOSE', '2027-01-05', '2027-01-07', 'Cancelada'),
    uly('WIL/00100003', 'sol , maria jose', '2027-01-05', '2027-01-07'),
    uly('WIL/00100004', 'Otra , Persona', '2027-01-07', '2027-01-08', 'Cancelada'),
  ], []);
  assert.deepEqual(items.map((i) => [i.ref, i.probables.map((x) => x.ref)]).sort(), [['WIL/00100001', ['WIL/00100003']], ['WIL/00100004', []]]);
});

test('parejas: compartir solo un nombre de pila en otro canal no es «rehecha»', () => {
  const [item] = hojas([], [
    hab('A1', 'Nora Falsa', 'cancelled', '2026-12-01 09:00'),
    hab('A2', 'Falsa Gómez Prueba', 'booked', '2026-12-05 09:00', { canalId: 'directo' }),
  ]);
  assert.deepEqual(item.probables, []);
});

test('combinar: el summary de estancia (sin línea) y el de huésped (con línea) no se duplican', () => {
  const huesped = { reservas: [{ loc: 'WIL/00100001/1' }, { loc: 'WIL/00100001/2' }, { loc: 'WIL/00100002/3' }] };
  const estancia = { reservas: [{ loc: 'WIL/00100001' }] };
  assert.deepEqual(p.combinar([huesped, estancia]).map((r) => r.loc), ['WIL/00100002/3', 'WIL/00100001']);
  assert.deepEqual(p.combinar([estancia, huesped]).map((r) => r.loc), ['WIL/00100001/1', 'WIL/00100001/2', 'WIL/00100002/3']);
  assert.equal(p.combinar([huesped, { reservas: [{ loc: 'WIL/00100001/1' }] }]).length, 3);
});
