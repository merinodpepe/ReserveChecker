'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../js/config.js');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const ficha = (id) => html.split(`id="listado-${id}"`)[1].split('</details>')[0];
const listas = (id) => Array.from(ficha(id).matchAll(/<ol class="[^"]*">(.*?)<\/ol>/g),
  (m) => Array.from(m[1].matchAll(/<li>(.*?)<\/li>/g), (x) => x[1]));

test('guía de listados: las columnas que se añaden al summary son las de config', () => {
  assert.deepStrictEqual(listas('summary')[1].sort(), config.COLUMNAS_EXTRA.map((c) => c.nombre).sort());
});

test('guía de listados: cada CSV sin cabecera tiene las columnas que lee la web', () => {
  assert.strictEqual(listas('llegadas')[0].length, 21);
  assert.strictEqual(listas('salidas')[0].length, 27);
  assert.strictEqual(listas('servicios')[0].length, 19);
});
