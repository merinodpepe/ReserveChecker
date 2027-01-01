'use strict';
const test = require('node:test');
const assert = require('node:assert');
const c = require('../js/informes/comun.js');
const L = require('../js/reglas/llegadas.js');

const hab = (ref, llegada, reservadaEn, modificadaEn = '') => ({ informe: 'smrooms', ref, llegada, reservadaEn, modificadaEn, canceladaEn: '' });
const sm = (ref, llegada, estado = 'booked') => ({ informe: 'siteminder', ref, llegada, salida: llegada, estado, nombres: ['Ana Prueba'], titular: 'Ana Prueba', total: 10, canalId: 'booking' });

const reservadas = { filas: [hab('A', '2027-01-04', '2027-01-01 02:00'), hab('B', '2027-02-12', '2027-01-01 20:00')] };
const modificadas = { filas: [hab('C', '2027-01-14', '2026-12-28 08:00', '2027-01-01 08:00')] };
const llegadas = { filas: [hab('D', '2027-01-02', '2026-10-01 10:00'), hab('E', '2027-01-02', '2026-12-01 10:00')] };

test('distingue llegadas, booked on y modified on sin mirar el nombre del archivo', () => {
  assert.equal(c.tipoNovedades(llegadas.filas), '');
  assert.equal(c.tipoNovedades(reservadas.filas), 'reservadas');
  assert.equal(c.tipoNovedades(modificadas.filas), 'modificadas');
  assert.equal(c.tipoNovedades([sm('A', '2027-01-04'), sm('B', '2027-02-12')], [reservadas]), 'reservadas');
  assert.equal(c.tipoNovedades([sm('C', '2027-01-14', 'modified')], []), 'modificadas');
  assert.equal(c.tipoNovedades([sm('D', '2027-01-02'), sm('E', '2027-01-02')], [llegadas]), '');
});

test('un día que solo sale en booked on no da por ausentes las demás de Ulysses', () => {
  const lote = { filas: [sm('A', '2027-01-04'), sm('B', '2027-02-12')] };
  c.marcarParciales([lote], [reservadas]);
  const otra = { llegada: '2027-01-04', salida: '2027-01-05', locBase: 'WIL/00000001', huesped: 'Otro Nombre', canal: { id: 'directo' }, canalId: 'directo', total: 50, cantidad: 1, tarifa: {}, habitacion: '', producto: 'DOB' };
  const [dia] = L.comparar(lote.filas.slice(0, 1), { llegadas: [otra] }).fechas;
  assert.equal(dia.parcial, true);
  assert.deepEqual(dia.faltanEnSiteMinder, []);
  assert.equal(dia.faltanEnUlysses.length, 1);
});
