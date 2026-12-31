const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function entorno() {
  const handlers = {};
  const cont = { querySelector: () => null, addEventListener(tipo, fn) { handlers[tipo] = fn; } };
  const RC = { tabs: {}, config: require('../js/config'), format: require('../js/format'),
    comun: require('../js/informes/comun'), rules: require('../js/rules'),
    reglas: { cruce: require('../js/reglas/cruce'), orden: require('../js/reglas/orden'), nombres: require('../js/reglas/nombres') } };
  const context = { window: { RC }, document: { querySelector: () => cont, getElementById: () => cont }, URL, crypto: require('node:crypto') };
  for (const script of ['ui', 'tabs/turno', 'tabs/llegadas']) {
    vm.runInNewContext(fs.readFileSync(require.resolve('../js/' + script), 'utf8'), context);
  }
  const dia = '2026-12-31', manana = '2027-01-01';
  const r = { ...RC.comun.partirLoc('WIL/00010001/222'), habitacion: '608', huesped: 'Demo', claveNombre: 'demo', canal: { nombre: 'Demo' },
    llegada: dia, salida: '2027-01-02', noches: 2, adultos: 2, juniors: 1, ninos: 1 };
  const T = { dia, diaOperativo: () => manana, marcas: { diario: new Map(), cerradas: new Set() },
    informes: { llegadas: new Map([[dia, {}]]), inhouse: { fecha: dia, filas: [] }, siteminder: [], smrooms: [] },
    calc: { hoy: [{ r, pago: { texto: '?' } }], roomrack: [] }, cambioMarcas: () => RC.tabs.turno.render(T) };
  return { T, r, RC, cont, handlers };
}

test('El check-in se cruza por estancia y el diario separa los turnos y pagos aplazados', () => {
  const { T, r, RC, cont, handlers } = entorno();
  const tab = RC.tabs.turno;
  tab.enlazar(T);
  T.informes.inhouse.filas = [r];
  assert.equal(tab.faltan(T).length, 0);
  T.informes.inhouse.filas = [{ ...r, ...RC.comun.partirLoc('WIL/00010001/333') }];
  assert.equal(tab.faltan(T).length, 1);
  assert.equal(tab.tasa(r), 5544);
  tab.render(T);
  const entrada = cont.innerHTML.match(/data-entrada="([^"]+)"/)[1];
  function guardar(id, tipo, euros) {
    handlers.submit({ preventDefault() {}, target: { dataset: { entrada: id },
      elements: { tipo: { value: tipo }, loc: { value: r.loc }, euros: { disabled: !euros, valueAsNumber: euros } } } });
  }
  guardar(entrada, 'Tasas no pagadas', 0);
  guardar(null, 'Cena', 20);
  assert.equal(tab.faltan(T).length, 0);
  T.marcas.diario = new Map(JSON.parse(JSON.stringify([...T.marcas.diario])));
  const click = diario => handlers.click({ target: { closest: () => ({ dataset: { diario } }) } });
  click('cierre');
  assert.match(cont.innerHTML, /1 pago por anotar · 20,00/);
  const registro = cont.innerHTML.match(/data-diario="(registrar[^"]+)"/)[1];
  click(registro);
  assert.match(cont.innerHTML, /0 pagos por anotar/);
  click(registro);
  assert.match(cont.innerHTML, /1 pago por anotar/);
  T.dia = T.diaOperativo();
  assert.equal(tab.pendientes(T), 0);
});

test('El folio solo se vincula a su propia estancia', () => {
  const { RC, r } = entorno();
  const link = RC.config.enlaceFacturaCreditos(r.loc).replace(/%7D$/, ',%22firstType%22:%22folio%22,%22firstElement%22:77%7D');
  assert.equal(RC.tabs.turno.numeroFolio(r.loc, link), 77);
  assert.equal(RC.tabs.turno.numeroFolio(r.loc, link.replace('wilsonbcn', 'otro')), null);
  assert.equal(RC.tabs.turno.numeroFolio(r.loc, link.replace(':222', ':333')), null);
});

test('Cancelaciones de mañana sin carpetero, con fecha de baja y conflicto de Arrivals', () => {
  const { T, r, RC, cont } = entorno();
  const llegada = T.diaOperativo();
  const baja = { ref: 'DEMO', llegada, salida: r.salida, estado: 'cancelled', canceladaEn: T.dia + ' 22:30',
    canalSM: 'Demo', habitacion: 'Suite', huespedes: ['Ejemplo Demo'], adultos: 2, ninos: 0 };
  T.fuentesFicha = () => ({ sm: [], rooms: [baja, { ...baja, llegada: T.dia, ref: 'AYER' }], summary: [],
    arrivals: [{ r: { ...r, llegada, otaRef: 'DEMO' }, pago: { texto: 'P.D' } }] });
  RC.tabs.llegadas.modo('cancelaciones');
  RC.tabs.llegadas.render(T);
  assert.match(cont.innerHTML, /Canceladas el 31\/12\/2026 · 1/);
  assert.match(cont.innerHTML, /Revisar antes/);
  assert.match(cont.innerHTML, /Copiar enlace Ulysses/);
  assert.doesNotMatch(cont.innerHTML, /AYER/);
});
