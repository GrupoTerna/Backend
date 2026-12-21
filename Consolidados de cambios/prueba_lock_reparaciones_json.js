// H-077: las dos reparaciones desde el JSON de RoyaleAPI toman la marca de ejecución.
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync('Base/src/18_CorreccionGuerra.gs', 'utf8');
for (const [fn, motor] of [['completarDomingoDesdeJsonRoyaleApiAplicar', '_completarDomingoDesdeJsonRoyaleApi_'],
  ['repararSemanaDesdeJsonRoyaleApiAplicar', '_repararSemanaDesdeJsonRoyaleApi_']]) {
  const linea = src.split('\n').find((l) => l.startsWith('function ' + fn + '('));
  for (const libre of [false, true]) {
    let corrio = 0;
    new Function('_ejecutarConLockManual_', motor, linea + '\n' + fn + '();')((n, f) => { if (libre) f(); }, () => { corrio++; });
    assert.strictEqual(corrio, libre ? 1 : 0, fn);
  }
}
console.log('OK');
