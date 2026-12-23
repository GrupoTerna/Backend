// Prueba de que generarGuerraDesglose() escribe la columna «Comprobada» de la hoja Guerra solo con la marca de ejecución (H-078, §PF791).
// Uso: node "Consolidados de cambios/prueba_desglose_marca.js"
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const g18 = fs.readFileSync('Base/src/18_CorreccionGuerra.gs', 'utf8');
const linea = g18.split('\n').filter((l) => l.includes('_gdsEscribirComprobadasEnHoja_(res.marcas'));
assert.strictEqual(linea.length, 1, 'debe haber una sola llamada');
const ini = g18.indexOf('function _ejecutarConLockManual_(nombreFn, fn)');
assert(ini > 0);
const helper = g18.slice(ini, g18.indexOf('\n}', ini) + 2);

for (const libre of [false, true]) {
  const pasos = [];
  const ctx = {
    Logger: { log() {} }, etiqueta: '', res: { marcas: {} }, tagPorNombre: {},
    _adquirirLockEjecucion: (n) => { pasos.push('adquirir:' + n); return libre; },
    _liberarLockEjecucion: () => pasos.push('liberar'),
    _gdsEscribirComprobadasEnHoja_: () => pasos.push('escribir'),
  };
  vm.createContext(ctx);
  vm.runInContext(helper + '\n' + linea[0], ctx);
  assert.deepStrictEqual(pasos, libre ? ['adquirir:generarGuerraDesglose', 'escribir', 'liberar'] : ['adquirir:generarGuerraDesglose']);
}
console.log('OK prueba_desglose_marca');
