const test = require('node:test');
const assert = require('node:assert');
const P = require('../js/progreso.js');

const vacia = () => ({
  turno: { checklist: [], welcome: [], ticks: [], ordenados: [], noEncontrados: [], depositos: [], alertas: [], cerradas: [], facturas: [], observaciones: '' },
  reservas: { revisadas: [], halladas: [], separadas: [], hechos: [], ordenadas: [], arriba: null },
  grapadas: [], dia: null, diaInHouse: null, avisos: [],
});
const fila = (extra) => Object.assign({ loc: 'WIL/00900001/1', llegada: '2026-12-22', salida: '2026-12-23', habitacion: '102', total: 95, estado: 'Reservada', huesped: 'Ana Inventada' }, extra);

test('fusionar: suma marcas y, si chocan, gana la pantalla', () => {
  const a = vacia();
  a.turno.ordenados = ['L1', 'L2'];
  a.turno.facturas = [['L1', 'FO1']];
  a.turno.observaciones = 'del archivo';
  a.reservas.halladas = [['L1', 'si'], ['L2', 'si']];
  const p = vacia();
  p.turno.noEncontrados = ['L1'];
  p.turno.facturas = [['L1', 'FO2']];
  p.turno.observaciones = 'de ahora';
  p.reservas.halladas = [['L1', 'no']];
  const r = P.fusionar(p, a);
  assert.deepStrictEqual(r.turno.ordenados, ['L2']);
  assert.deepStrictEqual(r.turno.noEncontrados, ['L1']);
  assert.deepStrictEqual(r.turno.facturas, [['L1', 'FO2']]);
  assert.strictEqual(r.turno.observaciones, 'de ahora\ndel archivo');
  assert.deepStrictEqual(r.reservas.halladas, [['L1', 'no'], ['L2', 'si']]);
  assert.deepStrictEqual(P.fusionar(r, a), r);
});

test('huellas: avisa de lo cambiado y lo que ya no está, sin juzgar informes sin cargar', () => {
  const h = P.huellas(['WIL/00900001', 'WIL/00900002/1'], { summary: [fila(), fila({ loc: 'WIL/00900002/1' })] });
  assert.ok(!JSON.stringify(h).includes('Inventada'));
  assert.deepStrictEqual(P.cambios(h, { summary: null }), []);
  const c = P.cambios(h, { summary: [fila({ habitacion: '105', total: 100 })] });
  assert.deepStrictEqual(c.map((x) => [x.clave, x.falta, x.campos]), [['WIL/00900001', false, ['habitación', 'precio']], ['WIL/00900002/1', true, []]]);
});

test('archivo: ida y vuelta, y rechaza otros JSON', () => {
  const d = P.leer(P.escribir(vacia(), {}, new Date('2026-12-22T01:00:00Z')));
  assert.strictEqual(d.guardado, '2026-12-22T01:00:00.000Z');
  assert.throws(() => P.leer('{"a":1}'));
  assert.throws(() => P.leer('no'));
});

test('las cerradas del room rack entran en el progreso, y un archivo antiguo sin ellas vale', () => {
  const p = vacia();
  p.turno.cerradas = ['L1'];
  const antiguo = vacia();
  delete antiguo.turno.cerradas;
  assert.deepStrictEqual(P.fusionar(p, antiguo).turno.cerradas, ['L1']);
  assert.deepStrictEqual(P.claves(p), ['L1']);
  assert.deepStrictEqual(P.claves(antiguo), []);
});

test('el estado de incidencia de pantalla prevalece sobre el de un progreso anterior', () => {
  const p = vacia(), a = vacia();
  p.turno.noSolucionables = ['sinAsignar|L1']; a.turno.alertas = ['sinAsignar|L1','twin|L1'];
  const r = P.fusionar(p,a);
  assert.deepStrictEqual(r.turno.noSolucionables,['sinAsignar|L1']);
  assert.deepStrictEqual(r.turno.alertas,['twin|L1']);
  assert.deepStrictEqual(P.leer(P.escribir(r,{},new Date())).marcas.turno.noSolucionables,['sinAsignar|L1']);
});
