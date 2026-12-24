// PF803 (H-084): si la hoja Guerra no se puede leer, la reconstrucción por días se detiene en vez de seguir sin sus claves.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../Base/src/57_ReconstruirSemanaPorDias.gs'), 'utf8');
const i = src.indexOf('function _rsClavesHoja(');
const ctx = { Logger: { log() {} }, CFG: { SHEETS: { GUERRA: 'Guerra' } }, _getSs: () => { throw new Error('Sheets'); } };
vm.createContext(ctx);
vm.runInContext(src.slice(i, src.indexOf('\n}\n', i) + 3), ctx);
assert.throws(() => ctx._rsClavesHoja(), /Sheets/);
console.log('OK prueba_semana_por_dias_hoja_ilegible');
