#!/usr/bin/env node
/*
 * Turno de noche · Genera js/ejemplo-datos.js con los fixtures ANONIMIZADOS de tests/fixtures/turno/,
 * para el botón «Probar con datos ficticios» (la web no puede leer archivos por red: connect-src 'none').
 *
 *   node tools/generar-ejemplo.js
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'tests', 'fixtures', 'turno');
const archivos = fs.readdirSync(DIR).sort().map((nombre) => ({ nombre, texto: fs.readFileSync(path.join(DIR, nombre), 'utf8') }));
const js = `/*
 * Turno de noche · Datos de ejemplo FICTICIOS (generado por tools/generar-ejemplo.js; no editar a mano).
 * Son los fixtures anonimizados de tests/fixtures/turno/.
 */
(function (root) {
  'use strict';
  (root.RC = root.RC || {}).ejemplo = { archivos: ${JSON.stringify(archivos, null, 2)} };
})(typeof globalThis !== 'undefined' ? globalThis : this);
`;
fs.writeFileSync(path.join(__dirname, '..', 'js', 'ejemplo-datos.js'), js);
console.log(`js/ejemplo-datos.js: ${archivos.length} informes`);
