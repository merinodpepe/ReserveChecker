'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../js/informes/registro.js');
const c = require('../js/informes/comun.js');

const DIR = path.join(__dirname, 'fixtures', 'turno');
const ARCH = {
  inhouse: 'Listado_de_Huespedes_Alojados_-_Wilson_Barcelona_-_07122026.csv',
  llegadas: 'Listado_de_Llegadas_-_Wilson_Barcelona_-_07122026.csv',
  salidas: 'Listado_de_Salidas_-_Wilson_Barcelona_-_07122026.csv',
  siteminder: 'reservations_summary_report_turno.csv',
  summary: 'summary_turno.tsv',
  servicios: 'Listado_de_Servicios_-_Wilson_Barcelona_-_07122026.csv',
  serviciosfecha: 'Listado_de_Servicios_por_Fecha_-_Wilson_Barcelona_-_07122026.csv',
};
const leer = (id) => R.leerTexto(fs.readFileSync(path.join(DIR, ARCH[id]), 'utf8'), ARCH[id]);

test('la detección reconoce los informes', () => {
  for (const [id, nombre] of Object.entries(ARCH)) {
    const r = R.leerTexto(fs.readFileSync(path.join(DIR, nombre), 'utf8'), nombre);
    assert.equal(r.id, id, nombre);
    assert.equal(r.pestana, R.PESTANA[id]);
  }
});

test('la detección no depende del nombre de archivo', () => {
  for (const [id, nombre] of Object.entries(ARCH)) {
    assert.equal(R.leerTexto(fs.readFileSync(path.join(DIR, nombre), 'utf8'), 'informe.csv').id, id);
  }
});

test('informe desconocido: mensaje para pasar un ejemplo, sin romper', () => {
  assert.throws(() => R.leerTexto('a;b;c\n1;2;3\n', 'raro.csv'), (e) => e instanceof R.InformeNoReconocido && /pásale un ejemplo/i.test(e.message));
  assert.throws(() => R.leerTexto('   \n', 'vacio.csv'), R.InformeNoReconocido);
});

test('In House: 46 filas, notas multilínea en una sola fila', () => {
  const r = leer('inhouse');
  assert.equal(r.filas.length, 46);
  const cagide = r.filas.find((x) => x.habitacion === '207');
  assert.match(cagide.nota1, /PRE-PAID \*\*\nBOOKING NOTE/);
  assert.equal(cagide.pension, 'DES');
  const galkina = r.filas.find((x) => x.habitacion === '608');
  assert.match(galkina.obs, /PAGO DIRECTO\nHAN PEDIDO DE MODIFICAR FECHAS/);
  const largo = r.filas.find((x) => x.habitacion === '406');
  assert.equal(largo.total, 65700);
  assert.equal(largo.llegada, '2026-07-21');
  assert.equal(largo.salida, '2027-07-21');
  assert.equal(r.filas.find((x) => x.habitacion === '206').tipoPago, 'AG');
  assert.equal(r.filas.find((x) => x.habitacion === '504').obs, 'PAGO DIRECTO');
  assert.equal(r.fecha, '2026-12-07');
});

test('Salidas: 22 filas, folio, pagado, pendiente, OTA y tipo de pago', () => {
  const r = leer('salidas');
  assert.equal(r.filas.length, 22);
  const grossi = r.filas.find((x) => x.loc === 'WIL/00116136/120023');
  assert.equal(grossi.locBase, 'WIL/00116136');
  assert.equal(grossi.linea, '120023');
  assert.equal(grossi.folio, 758.92);
  assert.equal(grossi.pagado, 658.92);
  assert.equal(grossi.pendiente, 100);
  assert.equal(grossi.noches, 4);
  assert.match(grossi.nota2, /cama king size/);
  assert.match(grossi.otaRef, /^\d{5}-1079$/);
  assert.equal(r.filas.find((x) => x.habitacion === '104').tipoPago, 'AG');
  assert.equal(r.fecha, '2026-12-07');
});

test('Llegadas: 22 filas, importes con decimales largos, tarifa', () => {
  const r = leer('llegadas');
  assert.equal(r.filas.length, 22);
  const hb = r.filas.find((x) => x.loc === 'WIL/00118914/122965');
  assert.equal(hb.total, 150.097561);
  assert.equal(hb.ninos, 3);
  assert.equal(hb.productoNombre, 'Junior Suite');
  assert.equal(r.filas.find((x) => x.loc === 'WIL/00119133/123209').horaLlegada, '10:30');
  const t = r.filas.find((x) => x.loc === 'WIL/00119929/124044').tarifa;
  assert.deepEqual([t.codigo, t.noRef, t.desayuno, t.conocida], ['BARNRDES', true, true, true]);
  assert.equal(r.filas.find((x) => x.locBase === 'WIL/00119969').canal.id, 'sin');
  assert.equal(r.fecha, '2026-12-07');
});

test('SiteMinder: 39 filas en 2 días, precio EUR, titular sin relleno', () => {
  const r = leer('siteminder');
  assert.equal(r.filas.length, 39);
  assert.deepEqual(r.fechas, ['2026-12-07', '2026-12-08']);
  const hb = r.filas[0];
  assert.equal(hb.total, 150.1);
  assert.equal(hb.canalId, 'hotelbeds');
  assert.equal(hb.nombres.length, 2); // sin TBAAB/TBAAD/TBAAE
  assert.ok(!hb.tokens.some((t) => /^tbaa/.test(t)));
  assert.equal(r.filas.filter((x) => x.estado === 'cancelled').length, 6);
  assert.equal(r.filas.filter((x) => x.canalId === 'directo').length, 12);
  const coma = r.filas.find((x) => /,$/.test(x.nombresOriginal));
  assert.equal(coma.nombres.length, 1);
});

test('summary del turno sigue leyéndose con el parser de ReserveChecker', () => {
  const r = leer('summary');
  assert.equal(r.filas.length, 88);
  assert.equal(r.filas.find((x) => x.loc === 'WIL/00119956').total, 279);
});

test('comun: tarifa, nombres y localizador', () => {
  assert.deepEqual(c.partirLoc('WIL/00119278/123371'), { loc: 'WIL/00119278/123371', locBase: 'WIL/00119278', linea: '123371' });
  assert.equal(c.claveNombre('Ana Pérez'), c.claveNombre('PEREZ , ANA'));
  assert.equal(c.parecidoNombre('Jose Luis Mogollon', 'Luis Mogollon , Jose'), 1);
  assert.equal(c.parecidoNombre('ANA PEREZ, TBAAB TBAAB', 'Perez , Ana'), 1);
  assert.equal(c.tarifa('BARSA').noRef, false);
  assert.equal(c.tarifa('BARSA').soloAlojamiento, true);
  assert.equal(c.tarifa('XYZ').conocida, false);
  assert.equal(c.fechaDeNombre('Listado_de_Salidas_-_Wilson_Barcelona_-_07122026.csv'), '2026-12-07');
});

test('summary con cabecera «Cliente» se reconoce como summary', () => {
  const cab = 'Localizador PMS\tLlegada\tSalida\tEstancia\tNoches\tCliente\tBooker\tAlojamiento\tPensión\tAlojamiento\tOcupación\tTotal\tFecha de creación\tPeríodo de tarifa\tTipo\tEstado';
  const fila = 'WIL/00121054/125250\t19/12/2026\t20/12/2026\t1\t1\tVigo zozo , Tepa\tBOOKING.COM\tTwin\tSólo Alojamiento\t308\t2 / 0\t188,10\t15/12/2026 09:37\t\t\tReservada';
  const r = R.leerTexto(cab + '\n' + fila, 'summary.tsv');
  assert.equal(r.id, 'summary');
  assert.equal(r.filas.length, 1);
});

test('summary con título encima de la cabecera y «Cliente» se reconoce', () => {
  const cab = ['Localizador PMS', 'Llegada', 'Salida', 'Estancia', 'Noches', 'Cliente', 'Booker', 'Alojamiento', 'Pensión', 'Alojamiento', 'Ocupación', 'Total', 'Fecha de creación', 'Período de tarifa', 'Tipo', 'Estado'];
  const fila = ['WIL/00121054/125250', '19/12/2026', '20/12/2026', 1, 1, 'Vigo zozo , Tepa', 'BOOKING.COM', 'Twin', 'Sólo Alojamiento', '308', '2 / 0', 188.1, '15/12/2026 09:37', '', '', 'Reservada'];
  const r = R.leerMatriz([['Export reservas'], cab, fila], 'summary.xlsx');
  assert.equal(r.id, 'summary');
  assert.equal(r.filas.length, 1);
});

test('el error de informe no reconocido muestra las cabeceras vistas', () => {
  assert.throws(() => R.leerMatriz([['Foo', 'Bar'], ['1', '2']], 'x.csv'), /primera fila: Foo \| Bar/);
});

test('Listado de Llegadas: formato ancho (hora vacía, ≈ 40 columnas)', () => {
  const LL = require('../js/informes/llegadas.js');
  const fila = ['WIL/00090001/90001', '16/12/2026', '', '17/12/2026', '1', 'Prueba , Ana', 'ESP', '205', '1', 'SUI', '', '2', '0', '0', '0', 'SA', 'BOOKING.COM', '9000001', '', '164.35', 'G', 'PRE-PAID', 'obs interna', 'smoking', '15/06/2026', '15/06/2026', '164.35', 'BARNRSA'];
  while (fila.length < 40) fila.push('');
  assert.ok(LL.detectar([fila]));
  const r = LL.leer([fila], 'x.csv');
  assert.equal(r.filas.length, 1);
  assert.equal(r.filas[0].llegada, '2026-12-16');
  assert.equal(r.filas[0].salida, '2026-12-17');
  assert.equal(r.filas[0].otaRef, '9000001');
  assert.equal(r.filas[0].total, 164.35);
  assert.equal(r.filas[0].tarifa.noRef, true);
  assert.equal(r.fecha, '2026-12-16');
});

test('Llegadas corto (12 columnas): se reconoce y se completa con el summary', () => {
  const texto = 'WIL/00900001/900001,01/02/2027,03/02/2027,"EJEMPLO , ANA",2,,101,50.000000,100.0,BARNRSA,,\n'
    + 'WIL/00900002/900002,01/02/2027,02/02/2027,"MUESTRA , LUIS",1,,,60.000000,60.0,BARSA,,\n';
  const r = R.leerTexto(texto, 'llegadas.csv');
  assert.equal(r.id, 'llegadas');
  assert.equal(r.fecha, '2027-02-01');
  const [a, b] = r.filas;
  assert.deepEqual([a.habitacion, a.adultos, a.total, a.tarifa.noRef, a.producto], ['101', 2, 100, true, '']);
  const canal = { id: 'booking', etiqueta: 'Booking' };
  const [x, y] = require('../js/informes/llegadas.js').completar(r.filas, [{ loc: a.loc, booker: 'BOOKING.COM', canal, tipoHab: 'Twin' }]);
  assert.deepEqual([x.producto, x.canal.id], ['TWI', 'booking']);
  assert.equal(y, b);
});

test('Summary nuevo: sin «Estancia», una fila por huésped y «Total» vacío', () => {
  const cab = 'Localizador PMS;Llegada;Salida;Noches;Cliente;Booker;Alojamiento;Pensión;Alojamiento;Ocupación;Total;Fecha de creación;Total pagado;Balance;Estado';
  const fila = (cliente) => `WIL/00900003/900003;01/02/2027;03/02/2027;2;${cliente};BOOKING.COM;Twin;Sólo Alojamiento;;2 / 0;;20/01/2027;40;60;Reservada`;
  const r = R.leerTexto([cab, fila(' , '), fila('Ejemplo , Ana')].join('\n'), 'summary.csv');
  assert.equal(r.filas.length, 1);
  assert.deepEqual([r.filas[0].titular, r.filas[0].total, r.filas[0].estancia], ['Ejemplo, Ana', 100, 1]);
});

test('Llegadas configurado (21 columnas): tipo, canal, pago y notas', () => {
  const fila = ['WIL/00900004/900004', '01/02/2027', '03/02/2027', 'EJEMPLO , ANA', '1', '0', '101', '50', '100', 'BARSA',
    'TWI', 'BOOKING.COM', '0', '0', '15:00', 'DES', 'G', 'PRE-PAID\nnota en dos líneas', '900001', 'smoking', 'pago directo'];
  const texto = fila.map((v) => `"${v}"`).join(',');
  const r = R.leerTexto(texto, 'llegadas.csv');
  assert.equal(r.id, 'llegadas');
  const x = r.filas[0];
  assert.deepEqual([x.producto, x.canal.id, x.habitacion, x.total, x.horaLlegada, x.otaRef, x.pension, x.tipoPago, x.obs],
    ['TWI', 'booking', '101', 100, '15:00', '900001', 'DES', 'G', 'pago directo']);
});

test('columnas cambiadas o quitadas: se reconocen por contenido y lo dudoso se avisa', () => {
  for (const id of ['llegadas', 'salidas', 'inhouse']) {
    const m = R.matrizDeTexto(fs.readFileSync(path.join(DIR, ARCH[id]), 'utf8'));
    const base = R.leerMatriz(m, ARCH[id]);
    assert.equal(base.avisos.length, 0, id);
    const r = R.leerMatriz(m.map((fila) => fila.slice().reverse()), ARCH[id]);
    assert.equal(r.id, id);
    assert.match(r.avisos[0], /no están en el orden/);
    r.filas.forEach((x, i) => {
      const b = base.filas[i];
      assert.deepEqual([x.loc, x.llegada, x.salida, x.huespedOriginal], [b.loc, b.llegada, b.salida, b.huespedOriginal]);
      for (const k of ['habitacion', 'producto', 'total', 'folio', 'pendiente']) assert.ok(x[k] === b[k] || x[k] === null || x[k] === '', `${id} ${k}: ${x[k]} / ${b[k]}`);
    });
  }
});
