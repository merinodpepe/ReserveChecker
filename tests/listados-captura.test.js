'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/listados-captura.js');
const P = require('../js/progreso.js');
const palabra = (text,x,y,w=54,h=16) => ({text,bbox:{x0:x,y0:y,x1:x+w,y1:y+h}});
const linea = (text,x,y,confidence=95) => ({text,confidence,bbox:{x0:x,y0:y,x1:x+120,y1:y+16},words:[palabra(text,x,y)]});
const datos = lines => ({blocks:[{paragraphs:[{lines}]}]});
const ventana = (dx=0,dy=0) => [
  linea('Texto de fondo',5,5), linea('Configuración de columna',25+dx,25+dy),
  linea('Visible',36+dx,84+dy), linea('Buscar',114+dx,84+dy),
  linea('Oculto',397+dx,84+dy), linea('Buscar',476+dx,84+dy),
  linea('Restablecer',42+dx,859+dy), linea('Cancelar',570+dx,859+dy), linea('Guardar',646+dx,859+dy),
];
test('capturas: la geometría delimita solo Visible aunque la ventana esté desplazada en una captura más grande', () => {
  const a = C.localizar(datos(ventana()),785,919);
  const b = C.localizar(datos(ventana(310,50)),1500,1100);
  assert.ok(a && b);
  assert.equal(b.x-a.x,310);
  assert.equal(b.y-a.y,50);
  assert.equal(a.ancho,b.ancho);
  assert.equal(a.alto,b.alto);
  assert.ok(a.x > 36 && a.x+a.ancho < 397);
  assert.ok(a.y > 100 && a.y+a.alto < 859);
  // En una captura amplia el OCR puede leer solo Cancelar, pero con título y cabeceras basta.
  const parcial = ventana().filter(l => !['Restablecer','Guardar','Buscar'].includes(l.text));
  assert.ok(C.localizar(datos(parcial),785,919));
});
test('capturas: sin límites fiables no inventa qué parte es una columna', () => {
  assert.equal(C.localizar(datos(ventana().slice(0,6)),785,919),null);
  assert.equal(C.localizar(datos([linea('Visible',10,10),linea('Oculto',300,50)]),785,919),null);
});
test('capturas: conserva el orden vertical, repeticiones y campos no legibles', () => {
  assert.deepEqual(C.extraer(datos([
    linea('Alojamiento',50,200), linea('Localizador PMS',50,100), linea('Alojamiento',50,300),
    linea('Pensión',50,250), linea('???',50,350,28)
  ])), ['Localizador PMS','Alojamiento','Pensión','Alojamiento','?']);
});
test('capturas: diferencia adiciones, retiradas y orden incluso con nombres repetidos', () => {
  const original = ['Alojamiento','Pensión','Alojamiento','Total'];
  assert.deepEqual(C.comparar(original,['Alojamiento','Tarifa','Pensión','Alojamiento']), {
    anadidas:['Tarifa'],retiradas:['Total'],ordenDistinto:false
  });
  assert.equal(C.comparar(original,['Alojamiento','Alojamiento','Pensión','Total']).ordenDistinto,true);
  assert.deepEqual(C.validar({summary:original,llegadas:['Llegada'],noValido:['x']}),{summary:original,llegadas:['Llegada']});
});
test('capturas: las configuraciones independientes también sobreviven al archivo de progreso; gana la pantalla', () => {
  const vacia = () => ({
    turno:{checklist:[],welcome:[],ticks:[],depositos:[],alertas:[],cerradas:[],ordenados:[],noEncontrados:[],diario:[],facturas:[],observaciones:''},
    reservas:{revisadas:[],halladas:[],separadas:[],hechos:[],ordenadas:[]},grapadas:[],avisos:[]
  });
  const a = {...vacia(),columnasOriginales:{summary:['Cliente'],llegadas:['Salida']}};
  const b = {...vacia(),columnasOriginales:{summary:['Localizador PMS','Alojamiento','Alojamiento']}};
  const mezcla = P.fusionar(b,a);
  assert.deepEqual(mezcla.columnasOriginales,{summary:b.columnasOriginales.summary,llegadas:['Salida']});
  assert.deepEqual(P.leer(P.escribir(mezcla,{},new Date())).marcas.columnasOriginales,mezcla.columnasOriginales);
  assert.deepEqual(P.fusionar(vacia(),vacia()).columnasOriginales,{});
});

test('capturas múltiples: une el solapamiento y conserva nombres repetidos en posiciones diferentes', () => {
  const a = ['Localizador PMS','Llegada','Alojamiento','Pensión'];
  const b = ['Alojamiento','Pensión','Alojamiento','Ocupación','Total'];
  const r = C.unirCapturas(a,b);
  assert.deepEqual(r.columnas,['Localizador PMS','Llegada','Alojamiento','Pensión','Alojamiento','Ocupación','Total']);
  assert.equal(r.solapadas,2);
  assert.equal(r.revisar,false);
  assert.deepEqual(C.unirCapturas(b,a).columnas,r.columnas);
  assert.equal(C.unirCapturas(b,a).invertida,true);
});
test('capturas múltiples: una captura repetida no añade filas y es posible añadir otra después', () => {
  const a = ['Localizador PMS','Alojamiento','Alojamiento','Pensión'];
  assert.deepEqual(C.unirCapturas(a,a).columnas,a);
  assert.deepEqual(C.unirCapturas(a,['Alojamiento','Pensión']).columnas,a);
  const b = C.unirCapturas(a,['Alojamiento','Pensión','Total']).columnas;
  assert.deepEqual(C.unirCapturas(b,['Pensión','Total','Estado']).columnas,[...a,'Total','Estado']);
});
test('capturas múltiples: sin solapamiento inequívoco conserva todas las filas y avisa', () => {
  for (const [a,b] of [
    [['Llegada','Alojamiento'],['Alojamiento','Total']],
    [['Llegada','?'],['?','Total']],
    [['Llegada','Salida'],['Estado','Total']],
    [['Alojamiento','Alojamiento'],['Alojamiento','Alojamiento','Total']],
  ]) {
    const r = C.unirCapturas(a,b);
    assert.deepEqual(r.columnas,[...a,...b]);
    assert.equal(r.revisar,true);
  }
  assert.equal(C.unirCapturas([],['Total']).revisar,false);
});
