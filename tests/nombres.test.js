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

test('«Unknown» se cambia por el nombre de verdad, venga de donde venga, y se puede rehacer', () => {
  const summary = [
    { loc: 'WIL/00100800/1', titularOriginal: 'Unknown, Unknown', titular: 'Unknown, Unknown', claveTitular: 'unknown, unknown', refOta: 'REF-U' },
    { loc: 'WIL/00100801/1', titularOriginal: 'UNKNOWN', titular: 'Unknown', claveTitular: 'unknown', otrosNombres: ['DOS , BEA'] },
    { loc: 'WIL/00100802/1', titularOriginal: 'PEREZ , UNKNOWN', titular: 'Perez, Unknown', claveTitular: 'perez , unknown' },
    { loc: 'WIL/00100803/1', titularOriginal: 'Unknown', titular: 'Unknown', claveTitular: 'unknown' },
  ];
  const listados = [{ loc: 'WIL/00100800/1', huespedOriginal: 'UNKNOWN , UNKNOWN', huesped: 'Unknown, Unknown', tokens: [], claveNombre: '', otaRef: 'REF-U' }];
  const sm = [{ ref: 'REF-U', nombres: ['Unknown Unknown'], titular: 'Unknown Unknown', tokens: [] },
    { ref: 'REF-V', nombres: ['unknown', 'Luna Inventada'], titular: 'unknown', tokens: [] }];
  const rooms = [{ ref: 'REF-U', huespedes: ['Carlo Rossi'] }];
  N.ponerReales({ summary, listados, sm, rooms });
  assert.equal(summary[0].titular, 'Rossi, Carlo');
  assert.equal(listados[0].huesped, 'Rossi, Carlo');
  assert.equal(summary[1].titular, 'Dos, Bea');
  assert.equal(summary[2].titular, 'Perez');
  assert.equal(summary[3].titular, 'Unknown'); // nadie sabe más
  assert.equal(sm[0].titular, 'Carlo Rossi');
  assert.deepEqual(sm[1].nombres, ['Luna Inventada']);
  // Al quitar los informes que sabían el nombre, vuelve a lo que decía cada uno.
  N.ponerReales({ summary, listados, sm: [], rooms: [] });
  assert.equal(summary[0].titular, 'Unknown, Unknown');
});

test('«Unknown» no sale nunca como alternativa', () => {
  const o = N.opciones({ principal: 'Zucca, Ana', titulares: ['Unknown, Unknown'], sm: ['Unknown Zucca', 'unknown'], otros: ['UNKNOWN'] });
  assert.ok(!/unknown/i.test(JSON.stringify(o)));
});
