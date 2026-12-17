'use strict';
// Pestaña Mossos (MossSqCleaner integrado) y aislamiento de red de las dos páginas.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../mossos/core.js');

const raiz = path.join(__dirname, '..');
const leer = (f) => fs.readFileSync(path.join(raiz, f), 'utf8');

/** Línea inventada del txt de Mossos (32 campos, separador |). */
function linea(o = {}) {
  const c = Core.DEFAULT_CONFIG.cols;
  const f = Array(32).fill('');
  f[0] = '2';
  f[c.doc] = o.doc ?? 'X1234567L';
  f[c.indicator] = o.ind ?? 'P';
  f[c.phone] = o.tel ?? '612345678';
  f[c.street] = o.calle ?? 'C/ Mallorca 200 3º 2ª';
  f[c.city] = o.ciudad ?? 'Barcelona';
  f[c.country] = o.pais ?? 'ESP';
  f[c.postal] = o.cp ?? '08036';
  f[c.province] = o.prov ?? '08';
  f[c.support] = o.sop ?? 'E12345678';
  return f.join('|');
}
const cfg = (over = {}) => Object.assign(JSON.parse(JSON.stringify(Core.DEFAULT_CONFIG)), over);
const procesar = (lineas, c) => {
  const recs = Core.buildRecords(Core.parseText(lineas.join('\r\n')), c);
  Core.processSync(recs, c);
  return recs;
};

test('Mossos: teléfonos vacíos o «desti/.» reciben la plantilla y se incrementa', () => {
  const recs = procesar([linea({ tel: '' }), linea({ tel: 'desti/.' }), linea()], cfg({ phoneTemplate: '600000009', onlineSearch: false }));
  const tel = Core.DEFAULT_CONFIG.cols.phone;
  assert.equal(recs.length, 3);
  assert.equal(recs[0].fields[tel], '600000009');
  assert.equal(recs[1].fields[tel], '600000010');
  assert.equal(recs[2].fields[tel], '612345678');
  assert.equal(Core.isChanged(recs[2]), false);
});

test('Mossos: sin plantilla no se inventa teléfono, solo se avisa', () => {
  const [r] = procesar([linea({ tel: '' })], cfg({ onlineSearch: false }));
  assert.equal(r.changes.length, 0);
  assert.match(r.notes.join(' '), /plantilla/i);
});

test('Mossos: indicador N pasa a P y en modo forzado DNI → D', () => {
  const [a] = procesar([linea({ ind: 'N' })], cfg({ onlineSearch: false }));
  assert.equal(a.fields[Core.DEFAULT_CONFIG.cols.indicator], 'P');
  const [b] = procesar([linea({ ind: 'P', doc: '12345678Z' })], cfg({ indicatorMode: 'force', onlineSearch: false }));
  assert.equal(b.fields[Core.DEFAULT_CONFIG.cols.indicator], 'D');
});

test('Mossos: DNI/NIF con número de soporte completo (3 letras + 6 dígitos) no cambia ni avisa', () => {
  const [r] = procesar([linea({ doc: '38801498S', sop: 'BIM568241' })], cfg({ onlineSearch: false }));
  assert.equal(r.fields[Core.DEFAULT_CONFIG.cols.support], 'BIM568241');
  assert.equal(r.notes.filter((n) => /soporte/i.test(n)).length, 0);
});

test('Mossos: DNI/NIF con soporte incompleto (falta el último dígito) no inventa nada y avisa', () => {
  const [r] = procesar([linea({ doc: '38801498S', sop: 'BIM56824' })], cfg({ onlineSearch: false }));
  assert.equal(r.fields[Core.DEFAULT_CONFIG.cols.support], 'BIM56824');
  assert.equal(r.changes.filter((c) => c.rule === 'support').length, 0);
  assert.match(r.notes.join(' '), /BIM56824.*3 letras y 6 dígitos/);
});

test('Mossos: DNI/NIF sin número de soporte avisa', () => {
  const [r] = procesar([linea({ doc: '38801498S', sop: '' })], cfg({ onlineSearch: false }));
  assert.match(r.notes.join(' '), /DNI\/NIF sin número de soporte/);
});

test('Mossos: NIE con soporte de menos de 8 dígitos se completa con ceros a la izquierda', () => {
  const [r] = procesar([linea({ doc: 'X1234567L', sop: 'E1234567' })], cfg({ onlineSearch: false }));
  assert.equal(r.fields[Core.DEFAULT_CONFIG.cols.support], 'E01234567');
  assert.equal(r.changes.find((c) => c.rule === 'support').to, 'E01234567');
});

test('Mossos: NIE con soporte ya correcto o sin «E» (solo dígitos) se trata igual', () => {
  const [a] = procesar([linea({ doc: 'Y1234567Z', sop: 'E12345678' })], cfg({ onlineSearch: false }));
  assert.equal(a.changes.filter((c) => c.rule === 'support').length, 0);
  const [b] = procesar([linea({ doc: 'Y1234567Z', sop: '987654' })], cfg({ onlineSearch: false }));
  assert.equal(b.fields[Core.DEFAULT_CONFIG.cols.support], 'E00987654');
});

test('Mossos: la regla de soporte no toca pasaportes ni se aplica si está desactivada', () => {
  const [p] = procesar([linea({ doc: 'AB123456', ind: 'P', sop: 'x' })], cfg({ onlineSearch: false }));
  assert.equal(p.changes.filter((c) => c.rule === 'support').length, 0);
  assert.equal(p.notes.length, 0);
  const [d] = procesar([linea({ doc: 'X1234567L', sop: 'E1234567' })], cfg({ onlineSearch: false, rules: { phone: true, indicator: true, postal: true, support: false } }));
  assert.equal(d.fields[Core.DEFAULT_CONFIG.cols.support], 'E1234567');
});

test('Mossos: CP español válido se respeta y uno de otra provincia se marca', () => {
  assert.equal(procesar([linea()], cfg({ onlineSearch: false }))[0].cp.state, 'valid');
  const [r] = procesar([linea({ cp: '28001' })], cfg({ onlineSearch: false }));
  assert.equal(r.cp.state, 'pending');
});

test('Mossos: la búsqueda online solo pide a Photon y Nominatim, y nunca envía nombres ni documentos', async () => {
  const urls = [];
  const fetchFalso = async (u) => {
    urls.push(u);
    const json = u.includes('photon')
      ? { features: [{ properties: { postcode: '08036', city: 'Barcelona', street: 'Carrer de Mallorca', countrycode: 'ES' } }] }
      : [];
    return { ok: true, json: async () => json };
  };
  const c = cfg();
  const recs = procesar([linea({ cp: '', doc: 'Y7654321Q' })], c);
  await Core.resolveAll(recs, c, { cache: {}, net: Core.makeNet(fetchFalso), online: true, cancelled: () => false });
  assert.ok(urls.length > 0);
  for (const u of urls) {
    assert.match(new URL(u).host, /^(photon\.komoot\.io|nominatim\.openstreetmap\.org)$/);
    assert.doesNotMatch(u, /Y7654321Q|612345678/);
  }
  assert.equal(recs[0].fields[Core.DEFAULT_CONFIG.cols.postal], '08036');
});

test('Mossos: con la búsqueda desactivada no sale ninguna petición', async () => {
  let n = 0;
  const c = cfg({ onlineSearch: false });
  const recs = procesar([linea({ cp: '' })], c);
  await Core.resolveAll(recs, c, { cache: {}, net: Core.makeNet(async () => { n++; return { ok: false }; }), online: false, cancelled: () => false });
  assert.equal(n, 0);
  assert.equal(recs[0].cp.state, 'unresolved');
});

/* ---------------------------------------------------------------- CSP y aislamiento */
const csp = (html) => {
  const m = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
  assert.ok(m, 'falta la CSP');
  return Object.fromEntries(m[1].split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map((d) => [d[0], d.slice(1)]));
};

test('CSP: la página principal no se conecta a nada y solo enmarca páginas propias', () => {
  const p = csp(leer('index.html'));
  assert.deepEqual(p['connect-src'], ["'none'"]);
  assert.deepEqual(p['frame-src'], ["'self'"]);
  assert.deepEqual(p['default-src'], ["'self'"]);
  assert.ok(!(p['script-src'] || []).some((v) => /unsafe|http/.test(v)));
});

test('CSP: Mossos solo puede hablar con Photon y Nominatim', () => {
  const p = csp(leer('mossos/index.html'));
  assert.deepEqual(p['connect-src'].slice().sort(), ['https://nominatim.openstreetmap.org', 'https://photon.komoot.io']);
  assert.deepEqual(p['default-src'], ["'self'"]);
  assert.ok(!(p['script-src'] || []).some((v) => /unsafe|http/.test(v)));
});

test('CSP: sin scripts ni estilos en línea en ninguna de las dos páginas', () => {
  for (const f of ['index.html', 'mossos/index.html']) {
    const html = leer(f);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, `${f}: script en línea`);
    assert.doesNotMatch(html, /<style/, `${f}: <style> en línea`);
    assert.doesNotMatch(html, /\sstyle="/, `${f}: atributo style`);
    assert.doesNotMatch(html, /\son[a-z]+="/, `${f}: manejador en línea`);
  }
  assert.doesNotMatch(leer('mossos/ui.js'), /style="/);
});

test('Ninguna parte de la web principal usa fetch, XHR ni WebSocket', () => {
  const dir = (d) => fs.readdirSync(path.join(raiz, d)).filter((f) => f.endsWith('.js')).map((f) => path.join(d, f));
  const archivos = [...dir('js'), ...dir('js/informes'), ...dir('js/reglas'), ...dir('js/tabs')];
  for (const f of archivos) assert.doesNotMatch(leer(f), /\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/, f);
});

test('Mossos: el iframe solo acepta mensajes de la página que lo contiene', () => {
  const ui = leer('mossos/ui.js');
  assert.match(ui, /e\.source !== window\.parent/);
  assert.match(leer('js/tabs/mossos.js'), /turno-inhouse/);
});
