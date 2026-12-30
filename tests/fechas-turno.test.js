'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const f = require('../js/format.js');
const src = fs.readFileSync(require('node:path').join(__dirname, '../js/main.js'), 'utf8');
const codigo = [
  src.match(/const diaEntradaTurno = \(\) => \{[\s\S]*?\n  \};/)[0],
  src.match(/function diaPorDefecto\(\).*?\}/)[0],
  src.match(/function deducirDia\(\).*?\}/)[0],
  src.match(/T\.diaOperativo = .*?;/)[0],
  'T.dia = deducirDia(); [T.dia, T.diaOperativo()]'
].join('\n');
const ui = { sumarDias(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0,10); } };
test('el día de entrada no depende de la fecha de los informes; a las 09:00 empieza otro día', () => {
  for (const [h, min, manual, dia, esperado] of [
    [0,20,false,null,['2026-12-30','2026-12-31']],
    [8,59,false,null,['2026-12-30','2026-12-31']],
    [9,0,false,null,['2026-12-31','2027-01-01']],
    [0,20,true,'2026-12-28',['2026-12-28','2026-12-29']]
  ]) {
    class Reloj extends Date { constructor(...a) { super(...(a.length ? a : [2026,11,31,h,min])); } }
    const resultado = vm.runInNewContext(codigo,{Date:Reloj,f,ui,T:{diaManual:manual,dia,informes:{salidas:{fecha:'2030-01-01'}}}});
    assert.deepEqual(Array.from(resultado), esperado);
  }
});
