'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('../js/reglas/alertas.js');

const sm = (extra) => Object.assign({
  ref: '11111-0001', nombres: ['Ana Inventada'], titular: 'Ana Inventada', llegada: '2030-01-10', salida: '2030-01-12',
  canalSM: 'GNA', canalId: 'otro', total: 100, estado: 'booked',
}, extra);
const otra = {
  loc: 'WIL/00999999/1', locBase: 'WIL/00999999', huesped: 'Ficticio , Luis', tokens: ['ficticio', 'luis'], llegada: '2030-01-10', salida: '2030-01-11',
  canal: { id: 'booking' }, total: 50, cantidad: 1,
};
const reunir = (entradas, ulysses, extra) => A.reunir(Object.assign({ comparacion: A.comparar(entradas, ulysses) }, extra));

test('reserva de SiteMinder que no está en el Listado de Llegadas de su día → alerta', () => {
  const { lista, sinComprobar } = reunir([sm()], { llegadas: [otra] });
  assert.deepStrictEqual(lista.map((a) => a.id), ['falta|11111-0001']);
  assert.deepStrictEqual(sinComprobar, []);
});

test('sin el Listado de Llegadas de ese día no se da nada por ausente', () => {
  const r = reunir([sm({ total: null })], { llegadas: [] });
  assert.strictEqual(r.lista.length, 0);
  assert.deepStrictEqual(r.sinComprobar, ['2030-01-10']);
});

test('quien ya está alojado no se da por ausente, y sin precio no hay «precio distinto»', () => {
  const inhouse = [{ llegada: '2030-01-10', tokens: ['ana', 'inventada'] }];
  assert.strictEqual(reunir([sm()], { llegadas: [otra] }, { inhouse }).lista.length, 0);
  const casada = Object.assign({}, otra, { huesped: 'Inventada , Ana', tokens: ['inventada', 'ana'], salida: '2030-01-12' });
  assert.strictEqual(reunir([sm({ total: null })], { llegadas: [casada] }).lista.length, 0);
});

test('P.D no reembolsable sale una sola vez; los avisos pequeños no entran; lo de hoy va primero', () => {
  const r = { loc: 'WIL/00999998/1', titular: 'Eva Prueba', huesped: 'Eva Prueba', llegada: '2030-01-10', habitacion: '' };
  const { lista } = reunir([sm({ llegada: '2030-01-20', salida: '2030-01-21', ref: 'x' }), sm()], {
    llegadas: [otra, Object.assign({}, otra, { llegada: '2030-01-20' })],
  }, {
    reservas: [{ r, alertas: [], choca: true }],
    arrivals: [{ r, pago: { texto: 'P.D' }, noRef: true }],
    salidas: [{ r, pago: { texto: 'BKT' }, noRef: true, alertas: [{ nivel: 'ambar', texto: 'Folio' }] }],
  });
  assert.deepStrictEqual(A.ordenar(lista, '2030-01-10').map((a) => a.id), ['falta|11111-0001', 'pdNoRef|WIL/00999998', 'falta|x']);
});

test('alertas de asignación de varias habitaciones se gestionan por separado', () => {
  const r1 = Object.assign({}, otra, {habitacion:''});
  const r2 = Object.assign({}, r1, {loc:'WIL/00999999/2'});
  const out = reunir([], {llegadas:[]}, {arrivals:[{r:r1,especialSinAsignar:true},{r:r2,especialSinAsignar:true}]}).lista;
  assert.equal(out.length,2);
  assert.notEqual(out[0].id,out[1].id);
});
