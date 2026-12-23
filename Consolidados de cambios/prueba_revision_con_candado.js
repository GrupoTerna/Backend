// Prueba de que _registrarRevisionGuerraConCandado_() escribe con el candado del script y lo suelta (H-079, §PF792).
// Uso: node "Consolidados de cambios/prueba_revision_con_candado.js"
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const g18 = fs.readFileSync('Base/src/18_CorreccionGuerra.gs', 'utf8');
const ini = g18.indexOf('function _registrarRevisionGuerraConCandado_(entradas)');
assert(ini > 0);
const fn = g18.slice(ini, g18.indexOf('\n}', ini) + 2);
function correr(libre, entradas, falla) {
  const pasos = [];
  const ctx = {
    REVISION_GUERRA_CSV: 'r.csv',
    LockService: { getScriptLock: () => ({ tryLock: () => { pasos.push('tomar'); return libre; }, releaseLock: () => pasos.push('soltar') }) },
    _registrarRevisionGuerra_: () => { pasos.push('anotar'); if (falla) throw new Error('Drive'); return {}; },
  };
  vm.createContext(ctx);
  vm.runInContext(fn, ctx);
  let error = false;
  try { ctx._registrarRevisionGuerraConCandado_(entradas); } catch (e) { error = true; }
  return { pasos, error };
}
assert.deepStrictEqual(correr(true, [1]), { pasos: ['tomar', 'anotar', 'soltar'], error: false });
assert.deepStrictEqual(correr(false, [1]), { pasos: ['tomar'], error: true });
assert.deepStrictEqual(correr(true, [1], true), { pasos: ['tomar', 'anotar', 'soltar'], error: true });
assert.deepStrictEqual(correr(false, []), { pasos: ['anotar'], error: false });
console.log('OK prueba_revision_con_candado');
