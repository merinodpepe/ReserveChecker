'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/diagnostico.js');
test('diagnóstico: referencias consistentes y sin datos privados ni texto libre', () => {
  const r = {loc:'WIL/00999999/1', refOta:'REF-REAL-12345', habitacion:'987', huesped:'NOMBRE PRIVADO', email:'prueba@example.invalid', nota1:'TARJETA 1111222233334444', total:120, llegada:'2030-01-02'};
  const d = D.generar({fuentes:{summary:[r],llegadas:[r],siteminder:[{ref:r.refOta}]}, cargas:[{resultado:'error',archivo:r.email,mensaje:r.nota1}], dia:'2030-01-01', operativo:'2030-01-02', alertas:[{tipo:'sinAsignar',loc:r.loc,ref:r.refOta,quien:r.huesped,texto:r.nota1,id:'prueba'}], estadoAlerta:()=> 'no-solucionable', conteos:{}});
  const texto = JSON.stringify(d);
  for (const privado of [r.loc,r.refOta,r.habitacion,r.huesped,r.email,r.nota1]) assert.ok(!texto.includes(privado), privado);
  assert.equal(d.informes.summary[0].reserva,d.informes.llegadas[0].reserva);
  assert.equal(d.informes.summary[0].referencia,d.informes.siteminder[0].referencia);
  assert.equal(d.alertas[0].estado,'no-solucionable');
});
