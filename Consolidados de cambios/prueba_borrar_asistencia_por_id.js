// Prueba del §PF774 (H-042): _borrarFilasAsistenciaPorId() (26_Torneos_Core.gs) borra por tramos y deja las mismas filas que el borrado fila por fila.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_borrar_asistencia_por_id.js". NO es una prueba en Apps Script real.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '26_Torneos_Core.gs'), 'utf8');
const i = src.indexOf('function _borrarFilasAsistenciaPorId(');
assert.ok(i >= 0);
const fn = src.slice(i, src.indexOf('\n}\n', i) + 3);
function correr(idsHoja, id) {
  const filas = idsHoja.slice(); let llamadas = 0;
  const sh = {
    getLastRow: () => filas.length + 1,
    getDataRange: () => ({ clearDataValidations() {} }),
    getRange: (f, c, n) => ({ getValues: () => filas.slice(f - 2, f - 2 + n).map((v) => [v]) }),
    deleteRows: (ini, n) => { llamadas++; filas.splice(ini - 2, n); },
  };
  const ctx = { TA: { ID: 1 } }; vm.createContext(ctx); vm.runInContext(fn, ctx);
  ctx._borrarFilasAsistenciaPorId(sh, id);
  return { filas, llamadas };
}
const ref = (ids, id) => ids.filter((x) => x !== id);
for (const ids of [['a','a','a'], ['a','b','b','a','a','c','a'], ['b','b','a'], ['a','b','b'], ['b','c'], ['a'], ['a','b','a','b','a']]) {
  const r = correr(ids, 'a');
  assert.deepStrictEqual(r.filas, ref(ids, 'a'), JSON.stringify(ids));
}
assert.strictEqual(correr(['a','a','a','a','a','b'], 'a').llamadas, 1); // un tramo = una llamada
assert.strictEqual(correr(['b','c'], 'a').llamadas, 0);
console.log('OK: prueba_borrar_asistencia_por_id (7 hojas + conteo de llamadas)');
