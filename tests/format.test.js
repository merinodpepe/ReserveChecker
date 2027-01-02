'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const f = require('../js/format.js');

test('parseFecha: formato europeo, con hora, serie de Excel y basura', () => {
  assert.deepEqual(f.parseFecha('08/12/2026'), { iso: '2026-12-08', hora: '00:00' });
  assert.deepEqual(f.parseFecha('06/12/2026 23:59'), { iso: '2026-12-06', hora: '23:59' });
  assert.deepEqual(f.parseFecha(' 3/1/2027 '), { iso: '2027-01-03', hora: '00:00' });
  // 46364 = 08/12/2026 en Excel; .5 = 12:00
  assert.deepEqual(f.parseFecha(46364), { iso: '2026-12-08', hora: '00:00' });
  assert.deepEqual(f.parseFecha(46362.4280), { iso: '2026-12-06', hora: '10:16' });
  assert.equal(f.parseFecha(''), null);
  assert.equal(f.parseFecha('31/02/2026'), null);
  assert.equal(f.parseFecha('hola'), null);
});

test('diasEntre cruza meses y años', () => {
  assert.equal(f.diasEntre('2026-12-22', '2027-01-03'), 12);
  assert.equal(f.diasEntre('2026-12-30', '2027-01-01'), 2);
});

test('etiquetas de día y mes en español', () => {
  assert.equal(f.etiquetaDia('2026-12-08'), 'Mar 8 dic');
  assert.equal(f.etiquetaMes('2026-12'), 'Diciembre 2026');
  assert.equal(f.diaSemana('2027-01-03'), 'Dom');
});

test('parseImporte: miles con coma, números, europeo', () => {
  assert.equal(f.parseImporte('2,073.12'), 2073.12);
  assert.equal(f.parseImporte('5,495.00'), 5495);
  assert.equal(f.parseImporte('67.50'), 67.5);
  assert.equal(f.parseImporte(1480.08), 1480.08);
  assert.equal(f.parseImporte('1.234,50 €'), 1234.5);
  assert.equal(f.parseImporte(''), 0);
});

test('moneda en es-ES con miles siempre', () => {
  assert.equal(f.moneda(1234.5), '1.234,50 €');
  assert.equal(f.moneda(67.5), '67,50 €');
  assert.equal(f.moneda(2073.12), '2.073,12 €');
  assert.equal(f.moneda(0), '0,00 €');
});

test('normalizarNombre: espacios, mayúsculas, coma pegada, empresas', () => {
  assert.equal(f.normalizarNombre('ALFERAIH , GHADAH'), 'Alferaih, Ghadah');
  assert.equal(f.normalizarNombre('fino , Wayne'), 'Fino, Wayne');
  assert.equal(f.normalizarNombre('MAYA , JORDI '), 'Maya, Jordi');
  assert.equal(f.normalizarNombre('García Rodríguez, Maria Fernanda'), 'García Rodríguez, Maria Fernanda');
  assert.equal(f.normalizarNombre('COLMENERO , CHRISTIAN EMMANUEL  BRAVO'), 'Colmenero, Christian Emmanuel Bravo');
  assert.equal(f.normalizarNombre('Fernández-Bermejo Prado , Ma'), 'Fernández-Bermejo Prado, Ma');
  assert.equal(f.normalizarNombre('BV , Areal '), 'BV, Areal');
});

test('clave compara sin tildes ni mayúsculas', () => {
  assert.equal(f.clave('Medeiros , José'), f.clave('MEDEIROS , JOSE'));
  assert.equal(f.clave('García Rodríguez, Maria'), f.clave('GARCIA RODRIGUEZ , MARIA'));
});

test('normalizarCanal', () => {
  assert.equal(f.normalizarCanal('SELF (DIRECTOS)').id, 'directo');
  assert.equal(f.normalizarCanal('booking.com').id, 'booking');
  assert.equal(f.normalizarCanal('EXPEDIA TRAVEL').etiqueta, 'Expedia');
  assert.equal(f.normalizarCanal('HOTELBEDS PRODUCT SLU').id, 'hotelbeds');
  assert.equal(f.normalizarCanal('').id, 'sin');
  const e = f.normalizarCanal('DISTILLERIA F.LLI CAFFO, SRL');
  assert.equal(e.id, 'empresa');
  assert.equal(e.etiqueta, 'DISTILLERIA F.LLI CAFFO, SRL');
});

test('parseOcupacion', () => {
  assert.deepEqual(f.parseOcupacion('3 / 1'), { adultos: 3, ninos: 1 });
  assert.deepEqual(f.parseOcupacion('1/0'), { adultos: 1, ninos: 0 });
});

test('enlace de Ulysses desde el localizador', () => {
  const cfg = require('../js/config.js');
  assert.equal(cfg.enlaceUlysses('WIL/00121066/125263'),
    'https://wilsonbcn.ulysescloud.com/pms/property/10/reservation/00121066?ReservationState_1=%7B%22roomStay%22:125263%7D#overview');
  assert.equal(cfg.enlaceUlysses('WIL/00121066'), 'https://wilsonbcn.ulysescloud.com/pms/property/10/reservation/00121066#overview');
  assert.equal(cfg.enlaceUlysses('raro'), null);
});

test('enlace de pago y códigos de Ulysses', () => {
  const cfg = require('../js/config.js');
  assert.ok(cfg.enlaceUlysses('WIL/00121066/125263', 'billing').endsWith('%7D#billing'));
  assert.equal(cfg.enlaceUlysses('WIL/00120753/124919', 'billing'), 'https://wilsonbcn.ulysescloud.com/pms/property/10/reservation/00120753?ReservationState_1=%7B%22roomStay%22:124919%7D&GridStateFolioFolioSummaryPage_1=%7B%22sort%22:%7B%22sort%22:%22code%22,%22sortMode%22:%22asc%22%7D%7D#billing');
  assert.equal(cfg.enlaceUlysses('WIL/00900001', 'payment'),
    'https://wilsonbcn.ulysescloud.com/pms/property/10/reservation/00900001#payment');
  assert.deepEqual(cfg.codigosUlysses('WIL/00121066/125263'), { wil: '00121066', linea: '125263' });
  assert.equal(cfg.codigosUlysses('x'), null);
});

test('enlace de Factura Créditos', () => {
  const cfg = require('../js/config.js');
  const u = cfg.enlaceFacturaCreditos('WIL/00119685/123790');
  assert.ok(u.includes('/folio/billing/119685123790?Billing_1='));
  assert.ok(u.includes('reservationId%22:119685,%22reservationRoomStayId%22:123790'));
  assert.equal(cfg.enlaceFacturaCreditos('x'), null);
});

test('Hotelbeds: salen el precio normal y el de −18 %', () => {
  assert.deepEqual(f.hotelbeds(150.1, 'hotelbeds'), { normal: 150.1, rebajado: 123.08 });
  // Ulysses ya trae el rebajado: el normal es el de SiteMinder.
  assert.deepEqual(f.hotelbeds(123.08, 'hotelbeds', 150.1), { normal: 150.1, rebajado: 123.08 });
  assert.equal(f.precioTexto(150.1, 'hotelbeds'), '150,10 € (−18 %: 123,08 €)');
  assert.equal(f.precioTexto(150.1, 'booking'), '150,10 €');
  assert.equal(f.hotelbeds(null, 'hotelbeds'), null);
});
