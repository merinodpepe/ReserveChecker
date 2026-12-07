#!/usr/bin/env node
/*
 * Turno de noche · Genera los fixtures anonimizados de tests/fixtures/turno/ a partir de los
 * informes reales guardados en datos/ (carpeta ignorada por git). Nunca subas datos/.
 *
 *   node tools/anonimizar.js            # lee datos/*, escribe tests/fixtures/turno/*
 *
 * Sustituye: nombres de huéspedes (de forma coherente entre informes, para que los cruces
 * sigan funcionando), emails y localizadores OTA. Conserva localizadores WIL, fechas, tipos,
 * importes, canales, notas y casos raros.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parseDelimitado } = require('../js/parser.js');

const RAIZ = path.join(__dirname, '..');
const DATOS = path.join(RAIZ, 'datos');
const SALIDA = path.join(RAIZ, 'tests', 'fixtures', 'turno');

function hash(s) {
  let h = 2166136261;
  for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const SILABAS = ['ba', 'ce', 'di', 'fo', 'gu', 'la', 'me', 'ni', 'po', 'ru', 'sa', 'te', 'vi', 'zo', 'ca', 'de', 'li', 'mo', 'nu', 'ra', 'so', 'ta', 've', 'ri', 'lo', 'ne', 'pi', 'mu', 'go', 'fe'];
const CONSERVAR = new Set(['de', 'la', 'del', 'los', 'las', 'da', 'dos', 'do', 'y', 'van', 'von', 'di', 'iii', 'ii']);
const usados = new Map();
const tomados = new Set();

function falsoToken(tok) {
  const base = sinTildes(tok).toLowerCase();
  if (!/[a-z]/.test(base) || CONSERVAR.has(base) || /^tbaa/.test(base) || base.length <= 1) return tok;
  let fake = usados.get(base);
  if (!fake) {
    const n = base.length <= 4 ? 2 : base.length <= 7 ? 3 : 4;
    let intento = 0;
    do {
      let h = hash(base + '#' + intento);
      fake = '';
      for (let i = 0; i < n; i++) { fake += SILABAS[h % SILABAS.length]; h = Math.floor(h / SILABAS.length) + i * 7; }
      intento++;
    } while (tomados.has(fake));
    tomados.add(fake);
    usados.set(base, fake);
  }
  let out = fake;
  if (/[^\x00-\x7f]/.test(tok)) out = out.replace(/[aeiou]/, (v) => ({ a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' })[v]);
  if (tok === tok.toUpperCase()) return out.toUpperCase();
  if (tok === tok.toLowerCase()) return out;
  return out[0].toUpperCase() + out.slice(1);
}
/** Sustituye cada palabra de un nombre, conservando comas, espacios y puntos. */
const falsoNombre = (s) => String(s).replace(/[\p{L}]+/gu, falsoToken);

function falsoEmail(e) {
  if (!e) return e;
  const dom = e.split('@')[1] || '';
  const ok = ['guest.booking.com', 'm.expediapartnercentral.com', 'gmail.com', 'hotmail.com'];
  const h = hash(e);
  const a = String.fromCharCode(97 + (h % 26)) + String.fromCharCode(97 + ((h >> 5) % 26));
  const z = String.fromCharCode(97 + ((h >> 10) % 26));
  return `${a}***${z}@${ok.includes(dom) ? dom : 'example.com'}`;
}
/** Localizador OTA → otro con el mismo formato (prefijo 102- y sufijo -1079 se conservan). */
function falsoOTA(ref) {
  if (!ref) return ref;
  const m = String(ref).match(/^(102-)?(\d+)(-\d+)?$/);
  if (!m) return ref;
  let h = hash('ota' + ref);
  let d = '';
  for (let i = 0; i < m[2].length; i++) { d += (i === 0 ? 1 + (h % 9) : h % 10); h = Math.floor(h / 10) || hash(d + i); }
  return (m[1] || '') + d + (m[3] || '');
}

function leer(nombre) { return fs.readFileSync(path.join(DATOS, nombre), 'utf8').replace(/^﻿/, ''); }
function campoCSV(v, siempre) {
  const s = String(v === undefined || v === null ? '' : v);
  return siempre || /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const escribirCSV = (filas, eol, siempre) => filas.map((f) => f.map((c) => campoCSV(c, siempre)).join(',')).join(eol) + eol;
const escribir = (nombre, txt) => { fs.writeFileSync(path.join(SALIDA, nombre), txt); console.log('→', nombre); };
const sinVacias = (m) => m.filter((f) => f.some((c) => String(c).trim() !== ''));

function notas(t) {
  return String(t || '')
    .replace(/(Primary traveler:\s*)([^.]+)/g, (_, p, n) => p + falsoNombre(n))
    .replace(/Holder: \S+\s+\S+/g, 'Holder: X***  Z**')
    .replace(/[\w.+-]+@[\w.-]+\.\w+/g, falsoEmail);
}

// --- Huéspedes alojados (28 col): 0 nombre, 21-23 notas
const ih = sinVacias(parseDelimitado(leer('Listado_de_Huespedes_Alojados_-_Wilson_Barcelona_-_07122026_1.csv'), ','));
ih.forEach((f) => { f[0] = falsoNombre(f[0]); for (const i of [21, 22, 23]) f[i] = notas(f[i]); });
escribir('Listado_de_Huespedes_Alojados_-_Wilson_Barcelona_-_07122026.csv', escribirCSV(ih, '\r\n'));

// --- Salidas (27 col): 5 nombre, 17 OTA, 20 email, 25-26 notas
const sal = sinVacias(parseDelimitado(leer('Listado_de_Salidas_-_Wilson_Barcelona_-_07122026.csv'), ','));
sal.forEach((f) => { f[5] = falsoNombre(f[5]); f[17] = falsoOTA(f[17]); f[20] = falsoEmail(f[20]); f[25] = notas(f[25]); f[26] = notas(f[26]); });
escribir('Listado_de_Salidas_-_Wilson_Barcelona_-_07122026.csv', escribirCSV(sal, '\r\n'));

// --- Llegadas (17 col): 1 nombre
const lle = sinVacias(parseDelimitado(leer('Listado_de_Llegadas_-_Wilson_Barcelona_-_07122026.csv'), ','));
lle.forEach((f) => { f[1] = falsoNombre(f[1]); });
escribir('Listado_de_Llegadas_-_Wilson_Barcelona_-_07122026.csv', escribirCSV(lle, '\r\n'));

// --- SiteMinder (cabecera): 0 ref, 1 nombres
const sm = sinVacias(parseDelimitado(leer('reservations_summary_report_16-1.csv'), ','));
sm.slice(1).forEach((f) => { f[0] = falsoOTA(f[0]); f[1] = falsoNombre(f[1]); });
escribir('reservations_summary_report_turno.csv', escribirCSV(sm, '\n', true));

// --- Summary de reservas (TSV con cabecera): Titular
const su = sinVacias(parseDelimitado(leer('summary_20261207-1.tsv'), '\t'));
const iTit = su[0].indexOf('Titular');
su.slice(1).forEach((f) => { f[iTit] = falsoNombre(f[iTit]); });
escribir('summary_turno.tsv', su.map((f) => f.join('\t')).join('\r\n') + '\r\n');

console.log(`${usados.size} palabras de nombre sustituidas.`);
