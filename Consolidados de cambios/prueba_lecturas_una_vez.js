// Prueba de H-015 y H-016 (12-dic-2026): la propiedad del offset y cada carpeta de Drive se piden una sola vez por ejecución.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_lecturas_una_vez.js". NO es una prueba en Apps Script real.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const leer = (f) => fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', f), 'utf8');
function extraer(nombre, src) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let lecturas = 0, carpetas = 0;
const sb = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => { lecturas++; return '131'; } }) },
  DriveApp: { getFolderById: (id) => { carpetas++; return { id }; } }
};
vm.createContext(sb);
vm.runInContext('var _OFFSET_ROYALEAPI_MEMO = null; var _CARPETAS_POR_ID_MEMO_ = {};', sb);
vm.runInContext(extraer('_getTemporadaOffsetRoyaleApi', leer('18_CorreccionGuerra.gs')), sb);
vm.runInContext(extraer('_carpetaPorId_', leer('01_Config_Global.gs')), sb);
for (let i = 0; i < 50; i++) { assert.strictEqual(sb._getTemporadaOffsetRoyaleApi(), 131); assert.strictEqual(sb._carpetaPorId_('a').id, 'a'); }
sb._carpetaPorId_('b');
assert.strictEqual(lecturas, 1);
assert.strictEqual(carpetas, 2);
console.log('OK: prueba_lecturas_una_vez.js');
