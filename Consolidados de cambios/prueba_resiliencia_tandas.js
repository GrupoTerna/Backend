// Prueba de §PF604: _programarContinuacion() (Base/src/00_Main.gs) reintenta ante fallos pasajeros de Google y
// _msNecesariosSubLoteNuevos_() (Base/src/14_Nuevos_RoyaleAPI.gs) exige tiempo suficiente para el primer sub-lote.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_resiliencia_tandas.js". Sale con código 1 si algo falla.
// NO es una prueba en Apps Script real.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const leer = f => fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', f), 'utf8');
function extraer(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  const j = src.indexOf('\n}\n', i);
  return src.slice(i, j + 3);
}
let fallosPorProvocar = 0, creados = 0, borrados = 0, esperas = [];
const sandbox = {
  Logger: { log() {} },
  Utilities: { sleep(ms) { esperas.push(ms); } },
  ScriptApp: {
    getProjectTriggers: () => [], deleteTrigger() { borrados++; },
    newTrigger: () => ({ timeBased: () => ({ after: () => ({ create() {
      if (fallosPorProvocar > 0) { fallosPorProvocar--; throw new Error('Lo sentimos, se produjo un error en el servidor.'); }
      creados++; } }) }) })
  },
  NUEVOS_RESTORE_SUBLOTE_MIN_MS: 150 * 1000
};
vm.createContext(sandbox);
vm.runInContext(
  'function _borrarTriggersDeContinuacion(h) { var t = ScriptApp.getProjectTriggers(); for (var i = 0; i < t.length; i++) ScriptApp.deleteTrigger(t[i]); }\n' +
  extraer(leer('00_Main.gs'), '_programarContinuacion') + '\n' +
  extraer(leer('14_Nuevos_RoyaleAPI.gs'), '_msNecesariosSubLoteNuevos_') + '\n' +
  ['_leerDuracionesPasos_', '_estimarDuracionPaso_', '_anotarDuracionPaso_', '_debeAplazarPaso_'].map(n => extraer(leer('00_Main.gs'), n)).join('\n'), sandbox);

// 1) Sin fallos: un solo intento, sin esperas.
sandbox._programarContinuacion('_continuarRunAll');
assert.strictEqual(creados, 1); assert.strictEqual(esperas.length, 0);
// 2) Dos fallos pasajeros: se crea en el 3.er intento, esperando 2 s y 4 s.
creados = 0; esperas = []; fallosPorProvocar = 2;
sandbox._programarContinuacion('_continuarRunAll');
assert.strictEqual(creados, 1); assert.strictEqual(JSON.stringify(esperas), '[2000,4000]');
// 3) Cuatro fallos: se rinde y relanza el error (como antes), tras esperar 2, 4 y 6 s.
creados = 0; esperas = []; fallosPorProvocar = 4;
assert.throws(() => sandbox._programarContinuacion('_continuarRunAll'), /error en el servidor/);
assert.strictEqual(creados, 0); assert.strictEqual(JSON.stringify(esperas), '[2000,4000,6000]');
// 4) Tiempo para un sub-lote: primero 195 s (antes 105 s); con medida alta, 1,5 veces esa medida más 45 s.
assert.strictEqual(sandbox._msNecesariosSubLoteNuevos_(0), 195000);
assert.strictEqual(sandbox._msNecesariosSubLoteNuevos_(70000), 195000);
assert.strictEqual(sandbox._msNecesariosSubLoteNuevos_(200000), 345000);
assert.ok(159000 < sandbox._msNecesariosSubLoteNuevos_(0), 'con 159 s restantes (caso del 30-nov) el sub-lote NO empieza');

// 5) §PF605: duraciones por paso y aplazamiento.
const props = { v: {}, getProperty(k) { return this.v[k] === undefined ? null : this.v[k]; }, setProperty(k, x) { this.v[k] = x; } };
assert.strictEqual(JSON.stringify(sandbox._leerDuracionesPasos_(props, 'RUNGUERRA')), '{}', 'sin propiedad: vacío');
props.v['X_DURS'] = '{no es json'; assert.strictEqual(JSON.stringify(sandbox._leerDuracionesPasos_(props, 'X')), '{}', 'dañada: vacío');
props.v['X_DURS'] = '[1,2]'; assert.strictEqual(JSON.stringify(sandbox._leerDuracionesPasos_(props, 'X')), '{}', 'arreglo: vacío');
const durs = {};
assert.strictEqual(sandbox._estimarDuracionPaso_(durs, 24), 0, 'sin medida: 0');
assert.strictEqual(sandbox._debeAplazarPaso_(0, 1000), false, 'sin medida nunca se aplaza');
[40000, 210000, 60000, 50000].forEach(ms => sandbox._anotarDuracionPaso_(props, 'RUNALL', durs, 24, ms));
assert.strictEqual(JSON.stringify(JSON.parse(props.v['RUNALL_DURS'])['24']), '[210000,60000,50000]', 'solo las 3 últimas');
assert.strictEqual(sandbox._estimarDuracionPaso_(durs, 24), 210000, 'el mayor de las 3');
assert.strictEqual(sandbox._debeAplazarPaso_(210000, 228000), true, 'caso 25-nov: 228 s restantes, paso de 210 s');
assert.strictEqual(sandbox._debeAplazarPaso_(210000, 280000), false, '280 s alcanzan (210*1,15+30 = 271,5)');
assert.strictEqual(sandbox._debeAplazarPaso_(50000, 200000), false, 'paso corto con tiempo de sobra');
console.log('OK: prueba_resiliencia_tandas');
