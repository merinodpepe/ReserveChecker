'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../js/informes/registro.js');
const hojas = require('../js/hojas/datos.js');
const pintar = require('../js/hojas/pintar.js');

const DIR = path.join(__dirname, 'fixtures', 'turno');
const leer = (n) => R.leerTexto(fs.readFileSync(path.join(DIR, `${n}_-_Wilson_Barcelona_-_07122026.csv`), 'utf8'), n);

test('Service: título, una fila por habitación y totales', () => {
  const h = hojas.service(leer('Listado_de_Servicios'));
  assert.deepEqual(h.titulo, ['Service Lunes 07/12/26']);
  assert.equal(h.filas.length, 7);
  assert.deepEqual(h.totales, { cantidad: 11, pax: 11, adultos: 10, juniors: 0, ninos: 1, infantes: 0 });
  assert.match(h.filas[0].importe, /^0,00\s€$/);
});

test('Service By date: agrupa por fecha y los totales son los del CSV', () => {
  const lote = leer('Listado_de_Servicios_por_Fecha');
  const h = hojas.serviceByDate(lote);
  assert.deepEqual(h.titulo, ['Service By date', 'Lunes 07/12-07/01']);
  assert.equal(h.filas.length, 31);
  assert.deepEqual([h.filas[0].fecha, h.filas[0].cantidad], ['2026-12-07', 11]);
  assert.ok(lote.filas.length > 31);
  for (const k of ['cantidad', 'pax', 'adultos', 'ninos']) assert.equal(h.totales[k], lote.filas.reduce((n, r) => n + r[k], 0));
});

test('Servicios: una habitación sin asignar no sale como «No RoomCode» y un solo día con nombre «por Fecha» también vale', () => {
  const fila = 'No RoomCode,2027-01-02,"EJEMPLO , ANA",DES,1,1,1,0,0,0,Desayuno,0.000000,BOOKING.COM,,01/01/2027,03/01/2027,WIL/00900001/900001,,';
  assert.equal(R.leerTexto(fila, 'x.csv').id, 'servicios');
  const r = R.leerTexto(fila, 'Listado de Servicios por Fecha - 01012027.csv');
  assert.equal(r.id, 'serviciosfecha');
  assert.equal(r.filas[0].habitacion, '');
});

test('Servicios: avisa si Pax no cuadra con adultos, juniors, niños e infantes', () => {
  const fila = '101,2027-01-02,"EJEMPLO , ANA",DES,1,1,3,0,0,0,Desayuno,0.000000,BOOKING.COM,,01/01/2027,03/01/2027,WIL/00900001/900001,,';
  assert.match(R.leerTexto(fila, 'x.csv').avisos[0], /Pax no es la suma/);
});

test('Salidas: ordenadas por habitación y con totales', () => {
  const lote = leer('Listado_de_Salidas');
  const h = hojas.salidas(lote);
  assert.deepEqual(h.titulo, ['Salidas Lunes 07/12/26']);
  const habs = h.filas.map((r) => Number(r.habitacion));
  assert.deepEqual(habs, habs.slice().sort((a, b) => a - b));
  assert.equal(h.totales.cantidad, 22);
  assert.equal(h.totales.adultos, lote.filas.reduce((n, r) => n + r.adultos, 0));
});

test('Arrivals: por huésped, pensión de la tarifa si falta, y un grupo sin cantidad no cuenta como 1', () => {
  const lote = leer('Listado_de_Llegadas');
  const h = hojas.arrivals(lote);
  assert.deepEqual(h.titulo, ['Arrivals Lunes 07/12/26']);
  const conocidas = lote.filas.filter((r) => r.tarifa.conocida).length;
  assert.ok(conocidas > 10);
  assert.equal(h.filas.filter((r) => r.pension === 'SA' || r.pension === 'DES').length, conocidas);
  const fila = (loc, nombre) => `${loc},01/02/2027,03/02/2027,"${nombre}",1,0,,50,100,BARSA,DOB,BOOKING.COM,0,0,,SA,G,,900001,,`;
  const g = hojas.arrivals(R.leerTexto([fila('WIL/00900001/900001', 'muestra , luis'), fila('WIL/00900002/900002', 'EJEMPLO , ANA'), fila('GWIL/00000100', '')].join('\n'), 'llegadas.csv'));
  assert.deepEqual(g.filas.map((r) => r.huesped), ['', 'EJEMPLO , ANA', 'muestra , luis']);
  assert.deepEqual([g.filas[0].cantidad, g.totales.cantidad, g.totales.noches], ['?', '?', 6]);
  assert.match(g.avisos[0], /grupo/);
});

test('disposición: siempre cabe en el A4, sin letra aplastada y con filas legibles', () => {
  for (const orientacion of ['horizontal', 'vertical']) {
    for (let n = 1; n <= 120; n++) {
      const d = pintar.disposicion({ orientacion, lineasTitulo: 1, numFilas: n, anchos: [150, 100, 270, 60, 200], minimos: [130, 80, 220, 50, 180] });
      assert.ok(d.arriba + d.alto * d.sy <= d.h, `${orientacion} ${n}: no cabe`);
      assert.ok(d.sy / d.sx >= 1.05 && d.sy / d.sx <= 1.65, `${orientacion} ${n}: ${d.sy / d.sx}`);
      assert.ok(d.fila * d.sy >= pintar.FILA_MINIMA - 1, `${orientacion} ${n}: fila`);
      assert.ok(d.paginas * d.filasPagina >= n);
      assert.ok(Math.abs(d.columnas.reduce((a, b) => a + b, 0) + 12 - d.ancho) <= 1);
    }
  }
});

test('letra de los títulos: están todas las que hacen falta, cualquier día', () => {
  const letra = require('../js/hojas/letra.js');
  const lote = (fecha) => ({ filas: [], fecha });
  for (let d = 1; d <= 31; d++) {
    const iso = `2027-08-${String(d).padStart(2, '0')}`;
    for (const h of [hojas.service(lote(iso)), hojas.salidas(lote(iso)), hojas.arrivals(lote(iso))]) assert.ok(letra.tiene(`${h.titulo[0]} (1/2)`), h.titulo[0]);
  }
  assert.ok(letra.tiene('Service By date') && letra.tiene('0123456789/-'));
  for (const [ch, [, avance, trazo]] of Object.entries(letra.GLIFOS)) assert.ok(avance > 0 && /^M[\d MLCZ,-]+Z$/.test(trazo), ch);
});
