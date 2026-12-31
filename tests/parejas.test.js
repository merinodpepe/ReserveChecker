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

test('combinar: el summary por huésped y el de estancia se juntan sin duplicar ni sustituirse', () => {
  const cab = (nombre, extra) => ['Localizador PMS', 'Llegada', 'Salida', ...(extra ? ['Estancia'] : []), 'Noches', nombre, 'Booker', 'Alojamiento', 'Pensión', 'Alojamiento', 'Ocupación', 'Total', 'Fecha de creación', 'Estado', ...(extra ? ['Localizador OTA'] : ['Segmento'])].join('\t');
  const fila = (loc, extra, total, ultimo) => [loc, '22/12/2026', '23/12/2026', ...(extra ? [extra] : []), 1, 'Prueba , Ana', 'BOOKING.COM', 'Doble', '', '', '2 / 0', total, '21/12/2026 10:00', 'Reservada', ultimo].join('\t');
  const huesped = p.parseTexto([cab('Cliente'), fila('WIL/00100001/1', 0, '', 'Empresa'), fila('WIL/00100002/2', 0, '', 'X'), fila('WIL/00100002/3', 0, '', 'X')].join('\n'), 'a.tsv');
  const estancia = p.parseTexto([cab('Titular', true), fila('WIL/00100001', 2, '200.00', 'REF-1'), fila('WIL/00100002', 2, '300.00', ''), fila('WIL/00100003', 1, '90.00', '')].join('\n'), 'b.tsv');
  assert.equal(huesped.reservas[0].porEstancia, false);
  assert.equal(estancia.reservas[0].porEstancia, true);
  for (const lotes of [[huesped, estancia], [estancia, huesped]]) {
    const todo = new Map(p.combinar(lotes).map((r) => [r.loc, r]));
    assert.deepEqual([...todo.keys()].sort(), ['WIL/00100001/1', 'WIL/00100002/2', 'WIL/00100002/3', 'WIL/00100003']);
    const una = todo.get('WIL/00100001/1');
    assert.deepEqual([una.segmento, una.estancia, una.total, una.refOta], ['Empresa', 2, 200, 'REF-1']);
    assert.deepEqual([todo.get('WIL/00100002/2').estancia, todo.get('WIL/00100002/2').habitacionesReserva], [1, 2]);
  }
});

test('parejas: con «Localizador OTA» el cruce va por referencia aunque el nombre no se parezca', () => {
  const g = Object.assign(uly('WIL/00100001', 'Nombre , Distinto', '2026-12-22', '2026-12-24', 'Cancelada'), { refOta: 'A1' });
  const [item] = hojas([g], [hab('A1', 'Ana Prueba', 'cancelled', '2026-12-01 09:00')]);
  assert.deepEqual([item.ref, item.locBase], ['A1', 'WIL/00100001']);
});

test('summary_Estancia: Cliente en ambos informes no mezcla los tipos ni pierde los datos de facturación', () => {
  const registro = require('../js/informes/registro.js');
  const cab = ['Localizador PMS', 'Llegada', 'Salida', 'Estancia', 'Noches', 'Cliente', 'Booker', 'Alojamiento', 'Pensión', 'Alojamiento', 'Ocupación', 'Total', 'Fecha de creación', 'Estado'];
  const fila = ['WIL/00100001', '02/01/2027', '03/01/2027', 1, 1, 'Persona Ficticia', 'BOOKING.COM', 'Doble', '', '101', '2 / 0', 100, '01/01/2027 10:00', 'Reservada'];
  const huesped = registro.leerMatriz([[...cab, 'Segmento', 'Facturar a', 'Tarifa'], [...fila, 'Empresa', 'Empresa ficticia', 'NRF']], 'summary_20270101.xlsx');
  const estancia = registro.leerMatriz([[...cab, 'Localizador OTA'], [...fila, 'REF-FICTICIA']], 'summary_Estancia.xlsx');
  assert.equal(huesped.porEstancia, false);
  assert.equal(estancia.porEstancia, true);
  assert.equal(registro.leerMatriz([cab], 'SUMMARY_ESTANCIA_20270101.xlsx').porEstancia, true);
  assert.equal(registro.leerMatriz([cab], 'summary_20270101.xlsx').porEstancia, false);
  for (const lotes of [[huesped, estancia], [estancia, huesped]]) {
    const reservas = p.combinar(lotes.map((l) => ({ reservas: l.filas })));
    assert.equal(reservas.length, 1);
    assert.deepEqual([reservas[0].segmento, reservas[0].facturarA, reservas[0].codigoTarifa, reservas[0].refOta], ['Empresa', 'Empresa ficticia', 'NRF', 'REF-FICTICIA']);
  }
});
