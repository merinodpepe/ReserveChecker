'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../js/reglas/nombres.js');
const P = require('../js/parser.js');

// Nombres inventados.
test('no repite lo que solo cambia en acentos, mayúsculas u orden', () => {
  const o = N.opciones({ principal: 'Zúcca, Ana', titulares: ['ZUCCA , ANA'], sm: ['Ana Zucca'] });
  assert.deepEqual(o, { alternativas: [], letras: [] });
});

test('salen el otro titular, el de SiteMinder y los acompañantes, con la letra del titular', () => {
  const o = N.opciones({ principal: 'Zucca, Ana', titulares: ['MARTA , BEA'], sm: ['Carlo Rossi', 'Dina Verdi'] });
  assert.deepEqual(o.alternativas, ['Marta, Bea', 'Rossi, Carlo', 'Dina Verdi']);
  assert.deepEqual(o.letras, ['M', 'R']);
});

test('apellido dudoso: se ofrece girado y en qué otra letra estaría', () => {
  assert.deepEqual(N.opciones({ principal: 'Bosco, Marco', sm: ['Bosco Marco'] }), { alternativas: ['Marco, Bosco'], letras: ['M'] });
  assert.deepEqual(N.opciones({ principal: 'Juan Perez' }), { alternativas: ['Perez, Juan'], letras: ['P'] });
  // Deducido de SiteMinder: seguro solo si un acompañante repite el apellido.
  assert.deepEqual(N.opciones({ principal: 'Ejemplo, Nora', sm: ['Nora Ejemplo'], adivinado: true }).alternativas, ['Nora, Ejemplo']);
  assert.deepEqual(N.opciones({ principal: 'Ejemplo, Nora', sm: ['Nora Ejemplo', 'Luis Ejemplo'], adivinado: true }).alternativas, ['Luis Ejemplo']);
});

test('los dos summary y las filas repetidas por huésped conservan todos los nombres', () => {
  // «Cliente» en la cabecera = summary por huésped.
  const cab = P.COLUMNAS.map((x) => (x.campo === 'titular' ? 'Cliente' : x.cabecera));
  const dato = { loc: 'WIL/00100700/1', llegada: '22/12/2026', salida: '23/12/2026', noches: '1', booker: 'BOOKING.COM', tipoHab: 'Doble', total: '100' };
  const fila = (cliente) => P.COLUMNAS.map((x) => (x.campo === 'titular' ? cliente : dato[x.campo] || ''));
  const huesped = P.parseMatriz([cab, fila('UNO , ANA'), fila('DOS , BEA')], 'a.xlsx').reservas;
  assert.deepEqual(huesped[0].otrosNombres, ['DOS , BEA']);
  const estancia = [Object.assign({}, huesped[0], { loc: 'WIL/00100700', porEstancia: true, titularOriginal: 'TRES , CARLO', claveTitular: 'tres , carlo', otrosNombres: undefined })];
  const [r] = P.combinar([{ reservas: huesped }, { reservas: estancia }]);
  assert.equal(r.nombreEstancia, 'TRES , CARLO');
  assert.deepEqual(N.deReserva({ nombre: r.titular, loc: r.loc }, { summary: [r] }).alternativas, ['Tres, Carlo', 'Dos, Bea']);
});

test('el buscador encuentra en cualquier orden y por cualquiera de los nombres', () => {
  assert.ok(N.coincide('ana zucca', ['Zúcca, Ana']));
  assert.ok(N.coincide('rossi', ['Zucca, Ana', 'Rossi, Carlo']));
  assert.ok(!N.coincide('ana rossi', ['Zucca, Ana', 'Rossi, Carlo']));
});
