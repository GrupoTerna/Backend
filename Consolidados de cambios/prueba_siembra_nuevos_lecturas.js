// Prueba de §PF731b: _leerBloquesFechaNuevos() lee la fila de fechas en una sola llamada con el mismo resultado que antes,
// y _migrarNuevosAHistorico() no lee ninguna hoja cuando los candidatos no traen registros (Base/src/14_Nuevos_RoyaleAPI.gs).
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '14_Nuevos_RoyaleAPI.gs'), 'utf8');
function fn(n) {
  const a = src.indexOf('function ' + n + '(');
  assert(a >= 0, n);
  return src.slice(a, src.indexOf('\n}', a) + 2);
}
const ctx = { COL_INICIO_GRID_NUEVOS: 24, GRID_BLOQUE_ANCHO_NUEVOS: 4, NUEVOS_FILA_FECHAS: 2, Date };
vm.createContext(ctx);
vm.runInContext(fn('_leerBloquesFechaNuevos') + fn('_migrarNuevosAHistorico'), ctx);

for (const numBloques of [0, 1, 5, 76]) {
  const lastCol = 23 + numBloques * 4;
  let llamadas = 0;
  const celda = col => ((col - 24) % 4 === 0 && (col - 24) / 4 % 3 !== 2) ? vm.runInContext('new Date(2026, 0, ' + col + ')', ctx) : '';
  const sh = {
    getLastColumn: () => lastCol,
    getRange: (f, c, nf, nc) => {
      llamadas++;
      assert(f === 2 && nf === 1 && c + nc - 1 <= lastCol);
      return { getValues: () => [Array.from({ length: nc }, (_, i) => celda(c + i))] };
    }
  };
  const esperado = [];
  for (let col = 24; col <= lastCol; col += 4) {
    const v = celda(col);
    esperado.push({ date: v === '' ? null : v.getTime(), col });
  }
  const real = ctx._leerBloquesFechaNuevos(sh).map(b => ({ date: b.date ? b.date.getTime() : null, col: b.col }));
  assert.strictEqual(JSON.stringify(real), JSON.stringify(esperado));
  assert.strictEqual(llamadas, numBloques ? 1 : 0);
}

// Sin registros: cualquier acceso a hojas fallaría porque las funciones no existen en este contexto.
const r = ctx._migrarNuevosAHistorico([{ tag: '#A', registros: [] }, { tag: '#B' }]);
assert.strictEqual(r.clavesMigradas, 0);
// Con registros sigue por el camino normal.
assert.throws(() => ctx._migrarNuevosAHistorico([{ tag: '#A', registros: [{}] }]), /_getCtx/);
console.log('OK prueba_siembra_nuevos_lecturas');
