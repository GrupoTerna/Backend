// PF817: al agotarse el tiempo, las filas ya aplicadas se borran y el resto queda. Uso: node "Consolidados de cambios/prueba_alertas_historial_tiempo.js"
const fs = require('fs'), assert = require('assert'), vm = require('vm');
let reloj = 0; const borradas = [], logs = [];
const fila = () => { const f = Array(30).fill(''); f[0] = 'Resuelto'; f[1] = '#ABC'; return f; };
const sh = { getLastRow: () => 6, getRange: () => ({ getValues: () => [1, 2, 3, 4, 5].map(fila) }), deleteRow: n => borradas.push(n) };
const ctx = { Date: { now: () => reloj }, Logger: { log: m => logs.push(m) }, _scriptToken: () => '' };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('Base/src/20_HistorialGuerraJugador.gs', 'utf8'), ctx);
Object.assign(ctx, {
  _bloquearSiReenumerando_: () => false, _asegurarColumnaClanTagAlertasHG_: () => {}, _numOrNull: () => null,
  CFG: { SHEETS: {} }, AHG: { ESTADO: 1, TAG: 2 }, AHG_TOTAL_COLS: 30,
  _getSs: () => ({ getSheetByName: () => sh }), _guardarRegistroHistorialGuerra: () => { reloj += 100000; }
});
ctx._resolverAlertasHistorialGuerraImpl_();
assert.deepStrictEqual(borradas, [4, 3, 2]);
assert.ok(/2 quedan para la próxima corrida/.test(logs.join('\n')));
console.log('OK');
