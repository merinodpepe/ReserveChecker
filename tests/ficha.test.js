'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../js/reglas/orden.js');
const F = require('../js/reglas/ficha.js');
const L = require('../js/informes/llegadas.js');

// Datos inventados. La tarjeta es el número de prueba de Visa.
const fila = L.leer([['WIL/00100900/1', '22/12/2026', '24/12/2026', 'INVENTADA , LUNA', '1', '0', '', '240', '240', '', 'DOB', 'BOOKING.COM', '0', '0', '', '', 'REF-INV', 'Cuna. Tarjeta 4111 1111 1111 1111 cad 08/28 cvv 123', '', '', '']],
  'Listado de Llegadas - 22122026.csv').filas;
const rooms = [{
  ref: 'REF-INV', reservadaEn: '2026-12-01 10:30', modificadaEn: '', canceladaEn: '', estado: 'booked', huespedes: ['Luna Inventada'],
  llegada: '2026-12-22', salida: '2026-12-24', canalId: 'booking', canalSM: 'Booking.com', habitacion: 'Double', adultos: 2, ninos: 0,
}];
const summary = [{ loc: 'WIL/00100900/1', habitaciones: [], total: 240, pagado: 0, balance: 240, creacion: '2026-12-01', creacionHora: '10:31', codigoTarifa: '', adultos: 2, ninos: 0 }];

test('la ficha reúne lo de los tres informes y oculta la tarjeta', () => {
  const [hoja] = O.hojas({ llegadas: fila, rooms, summary, dia: '2026-12-22' });
  const d = F.ficha(hoja, { llegadas: fila, rooms, summary });
  const datos = Object.fromEntries(d.datos);
  assert.equal(datos['Localizador Ulysses'], 'WIL/00100900/1');
  assert.equal(datos['Referencia del canal'], 'REF-INV');
  assert.equal(datos.Noches, '2 noches');
  assert.ok(datos.Reservada && datos['Creada en Ulysses'] && datos['Total (Ulysses)'] && datos.Pendiente);
  assert.ok(d.habitaciones.length >= 1);
  const todo = JSON.stringify(d);
  assert.ok(!todo.includes('4111') && !todo.includes('08/28') && !todo.includes('123"') && !/cvv 123/.test(todo));
  assert.match(d.notas.join(' '), /Cuna\. Tarjeta \[número oculto\]/);
});

test('oculta tarjetas sin tocar fechas, importes ni referencias', () => {
  for (const t of ['4111-1111-1111-1111', '4111111111111111', '3782 822463 10005', '4111.1111.1111.1111']) {
    assert.equal(F.ocultarTarjetas(`VCC ${t} ok`), 'VCC [número oculto] ok');
  }
  const limpio = 'Llega 22/12/2026 10:30, 2026-12-22 2026-12-24, ref 1234567890, 240,00 €, WIL/00100900/1, expected 12/26 guests';
  assert.equal(F.ocultarTarjetas('Ref 1234567890, 2026-12-22 10:30'), 'Ref 1234567890, 2026-12-22 10:30');
  assert.ok(F.ocultarTarjetas(limpio).startsWith('Llega 22/12/2026 10:30, 2026-12-22 2026-12-24, ref 1234567890, 240,00 €, WIL/00100900/1'));
});
