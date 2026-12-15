'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const p = require('../js/parser.js');
const XLSX = require('../vendor/xlsx.full.min.js');

const fx = (n) => path.join(__dirname, 'fixtures', n);
const grande = () => p.parseTexto(fs.readFileSync(fx('export_grande.tsv'), 'utf8'), 'export_grande.tsv');
const CAB = 'Localizador PMS\tLlegada\tSalida\tEstancia\tNoches\tTitular\tBooker\tAlojamiento\tPensión\tAlojamiento\tOcupación\tTotal\tTotal pagado\tBalance\tFecha de creación\tPeríodo de tarifa\tTipo\tEstado';

test('lee las 88 filas del export grande', () => {
  const { reservas, avisos } = grande();
  assert.equal(reservas.length, 88);
  assert.deepEqual(avisos, []);
});

test('las dos columnas "Alojamiento" se leen por orden', () => {
  const r = grande().reservas.find((x) => x.loc === 'WIL/00120253');
  assert.equal(r.tipoHab, 'Twin');
  assert.equal(r.habitacion, '308');
  assert.deepEqual(r.habitaciones, ['308']);
});

test('importes con miles y noches-habitación', () => {
  const rs = grande().reservas;
  const liu = rs.find((x) => x.loc === 'WIL/00119911');
  assert.equal(liu.total, 2073.12);
  assert.equal(liu.balance, 2073.12);
  assert.equal(liu.noches, 12);
  const kiria = rs.find((x) => x.loc === 'WIL/00119950');
  assert.equal(kiria.estancia, 3);
  assert.equal(kiria.nochesHab, 12);
  assert.equal(kiria.noches, 4);
  assert.equal(kiria.precioNoche, 2719.78 / 12);
});

test('canal vacío, empresa y tarifa Dia', () => {
  const rs = grande().reservas;
  assert.equal(rs.find((x) => x.loc === 'WIL/00119969').canal.id, 'sin');
  const areal = rs.find((x) => x.loc === 'WIL/00120114');
  assert.equal(areal.canal.id, 'empresa');
  assert.equal(areal.periodoTarifa, 'Dia');
  assert.equal(rs.find((x) => x.loc === 'WIL/00119984').tipo, 'Revisión Pendiente');
});

test('XLSX con fechas y números nativos da lo mismo que el TSV', () => {
  const x = p.parseXlsx(fs.readFileSync(fx('export_pequeno.xlsx')), 'pequeno.xlsx', XLSX);
  const t = p.parseTexto(fs.readFileSync(fx('export_pequeno.tsv'), 'utf8'), 'pequeno.tsv');
  assert.equal(x.reservas.length, 15);
  for (const r of t.reservas) {
    const o = x.reservas.find((y) => y.loc === r.loc);
    for (const k of ['llegada', 'salida', 'estancia', 'nochesHab', 'titular', 'tipoHab', 'habitacion', 'adultos', 'ninos', 'total', 'pagado', 'balance', 'creacion', 'creacionHora', 'estado']) {
      assert.deepEqual(o[k], r[k], `${r.loc} ${k}`);
    }
  }
});

test('CSV con punto y coma, comillas, BOM, CRLF y filas vacías', () => {
  const csv = '﻿' + CAB.replace(/\t/g, ';') + '\r\n' +
    '"WIL/1";"08/12/2026";"09/12/2026";1;1;"MAYA , JORDI ";"SELF (DIRECTOS)";"Doble";"Sólo Alojamiento";"";"2 / 0";"1,067.50";"0.00";"1,067.50";"06/12/2026 10:16";"";"";"Reservada"\r\n' +
    ';;;;;;;;;;;;;;;;;\r\n\r\n';
  const { reservas } = p.parseTexto(csv, 'a.csv');
  assert.equal(reservas.length, 1);
  assert.equal(reservas[0].titular, 'Maya, Jordi');
  assert.equal(reservas[0].total, 1067.5);
});

test('CSV con coma como separador e importes entre comillas', () => {
  const csv = CAB.replace(/\t/g, ',') + '\n' +
    'WIL/2,10/12/2026,12/12/2026,1,2,"fino , Wayne",SELF (DIRECTOS),King,Sólo Alojamiento,301,2 / 0,"2,073.12",0.00,"2,073.12",06/12/2026 11:19,,,Reservada\n';
  const { reservas } = p.parseTexto(csv, 'b.csv');
  assert.equal(reservas[0].titular, 'Fino, Wayne');
  assert.equal(reservas[0].total, 2073.12);
  assert.equal(reservas[0].habitacion, '301');
});

test('columnas movidas: se localizan por cabecera', () => {
  const cols = CAB.split('\t');
  const fila = ['WIL/3', '08/12/2026', '09/12/2026', '1', '1', 'X , Y', 'BOOKING.COM', 'Twin', 'Sólo Alojamiento', '205', '1 / 0', '10', '0', '10', '06/12/2026 10:00', '', '', 'Reservada'];
  const orden = [17, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
  const tsv = orden.map((i) => cols[i]).join('\t') + '\n' + orden.map((i) => fila[i]).join('\t');
  const r = p.parseTexto(tsv, 'm.tsv').reservas[0];
  assert.equal(r.estado, 'Reservada');
  assert.equal(r.tipoHab, 'Twin');
  assert.equal(r.habitacion, '205');
});

test('errores claros en español', () => {
  assert.throws(() => p.parseTexto('', 'vacio.tsv'), /está vacío/);
  assert.throws(() => p.parseTexto('a\tb\tc\n1\t2\t3', 'raro.tsv'), /Faltan columnas.*Localizador PMS/);
  const sinSegunda = CAB.split('\t').filter((_, i) => i !== 9).join('\t');
  assert.throws(() => p.parseTexto(sinSegunda + '\n', 'x.tsv'), /nº de habitación/);
  assert.equal(p.tipoArchivo('a.pdf'), null);
  assert.equal(p.tipoArchivo('A.XLSX'), 'xlsx');
});

test('solo cabecera → aviso, sin reservas', () => {
  const { reservas, avisos } = p.parseTexto(CAB + '\n', 'c.tsv');
  assert.equal(reservas.length, 0);
  assert.equal(avisos.length, 1);
});

test('combinar: el localizador repetido lo gana el último archivo', () => {
  const a = grande();
  const b = p.parseTexto(fs.readFileSync(fx('export_pequeno.tsv'), 'utf8').replace('67.50\t0.00\t67.50', '70.00\t70.00\t0.00'), 'nuevo.tsv');
  const todo = p.combinar([a, b]);
  assert.equal(todo.length, 88); // el pequeño está contenido en el grande
  const r = todo.find((x) => x.loc === 'WIL/00120168');
  assert.equal(r.total, 70);
  assert.equal(r.archivo, 'nuevo.tsv');
});

test('orden: llegada, titular (es, sin tildes), localizador; cientos de filas', () => {
  const rs = p.ordenar(grande().reservas);
  for (let i = 1; i < rs.length; i++) assert.ok(p.comparar(rs[i - 1], rs[i]) <= 0);
  assert.equal(rs[0].llegada, '2026-12-04');
  const muchos = [];
  for (let k = 0; k < 10; k++) for (const r of grande().reservas) muchos.push(Object.assign({}, r, { loc: r.loc + '-' + k }));
  const t0 = Date.now();
  p.ordenar(muchos);
  assert.ok(Date.now() - t0 < 1000);
});

test('acepta la cabecera «Cliente» y no exige Total pagado ni Balance', () => {
  const cab = ['Localizador PMS', 'Llegada', 'Salida', 'Estancia', 'Noches', 'Cliente', 'Booker', 'Alojamiento', 'Pensión', 'Alojamiento', 'Ocupación', 'Total', 'Fecha de creación', 'Período de tarifa', 'Tipo', 'Estado'];
  const fila = ['WIL/00121054/125250', '2026-12-18T23:00:00.000Z', '2026-12-20T23:00:00.000Z', 1, 2, 'Gelabert moll , Dioni', 'BOOKING.COM', 'Twin', 'Sólo Alojamiento', '308', '2 / 0', 188.1, '2026-12-15T09:37:37.354Z', null, null, 'Reservada'];
  const matriz = [cab, fila];
  const { reservas, avisos } = p.parseMatriz(matriz, 'summary.xlsx');
  assert.equal(avisos.length, 0);
  assert.equal(reservas.length, 1);
  assert.equal(reservas[0].titularOriginal, 'Gelabert moll , Dioni');
  assert.equal(reservas[0].pagado, null);
  assert.equal(reservas[0].balance, null);
  assert.equal(reservas[0].total, 188.1);
});
