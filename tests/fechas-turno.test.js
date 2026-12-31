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

test('guía de listados: fechas y ejemplos de archivo siguen el reloj y el turno manual', () => {
  const html = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
  const nodos = Array.from(html.matchAll(/data-fecha-guia="([^"]+)"(?: data-formato-fecha-guia="([^"]+)")?/g),
    ([, fechaGuia, formatoFechaGuia]) => ({ dataset: { fechaGuia, formatoFechaGuia } }));
  assert.ok(nodos.some(el => el.dataset.formatoFechaGuia === 'ddmmaaaa'));
  assert.ok(nodos.some(el => el.dataset.formatoFechaGuia === 'aaaammdd'));
  assert.doesNotMatch(html, /21122026|summary_2026122[12]/);
  const funciones = [
    codigo.split('\n').slice(0, -1).join('\n'),
    src.match(/function sumarMeses\(iso, n\) \{[\s\S]*?\n  \}/)[0],
    src.match(/function actualizarFechasGuia\(\) \{[\s\S]*?\n  \}/)[0],
    'actualizarFechasGuia();'
  ].join('\n');
  for (const [mes, dia, hora, manual, trabajo, siguiente, desde, hasta, llegadas, servicios] of [
    [11,31,4,false,'2026-12-30','2026-12-31','2026-12-30','2026-12-31','2027-02-28','2027-01-31'],
    [11,31,9,false,'2026-12-31','2027-01-01','2026-12-31','2027-01-01','2027-03-01','2027-02-01'],
    [11,31,23,false,'2026-12-31','2027-01-01','2026-12-31','2027-01-01','2027-03-01','2027-02-01'],
    [0,1,1,false,'2025-12-31','2026-01-01','2025-12-31','2026-01-01','2026-03-01','2026-02-01'],
    [0,31,4,false,'2026-01-30','2026-01-31','2026-01-30','2026-01-31','2026-03-31','2026-02-28'],
    [11,31,4,true,'2026-12-28','2026-12-29','2026-12-28','2026-12-29','2027-02-28','2027-01-29'],
  ]) {
    class Reloj extends Date { constructor(...a) { super(...(a.length ? a : [2026,mes,dia,hora])); } }
    vm.runInNewContext(funciones, {
      Date:Reloj, f:{...f, isoHoy:(ahora)=>f.isoHoy(ahora || new Reloj())}, ui,
      T:{diaManual:manual,dia:manual ? trabajo : '2000-01-01'},
      document:{querySelectorAll:()=>nodos}
    });
    const fechas = {trabajo,siguiente,summaryDesde:desde,summaryHasta:hasta,llegadasHasta:llegadas,serviciosHasta:servicios};
    for (const el of nodos) {
      const iso = fechas[el.dataset.fechaGuia];
      assert.ok(iso, el.dataset.fechaGuia);
      const corta = f.fechaCorta(iso);
      const esperado = el.dataset.formatoFechaGuia === 'aaaammdd' ? iso.replace(/-/g,'')
        : el.dataset.formatoFechaGuia === 'ddmmaaaa' ? corta.replace(/\//g,'') : corta;
      assert.equal(el.textContent, esperado);
      assert.equal(el.dataset.texto, esperado);
    }
  }
});
