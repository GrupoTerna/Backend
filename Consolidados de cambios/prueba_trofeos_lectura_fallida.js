// H-075: si falla la lectura de Trofeos_Guerra_RoyaleAPI.csv, el guardado no debe reescribirlo.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_trofeos_lectura_fallida.js"
const fs = require('fs');
const assert = require('assert');
const src = fs.readFileSync('Base/src/17_GuerraSheet.gs', 'utf8');
const ini = src.indexOf('function _leerTrofeosRoyaleApi_(');
const fin = src.indexOf('\n}\n', ini) + 3;
const leer = new Function('_loadCSVFromDrive', 'TROFEOS_ROYALEAPI_CSV', 'Logger',
  src.slice(ini, fin) + '; return _leerTrofeosRoyaleApi_;')(
  () => { throw new Error('Error de servicio: Drive'); }, 'x.csv', { log() {} });
assert.deepStrictEqual(leer(), []);
assert.throws(() => leer(true), /Drive/);
assert.ok(src.includes('var guardadas = _leerTrofeosRoyaleApi_(true);'));
console.log('OK');
