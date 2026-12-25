// PF806: con los tiempos del 22 y 23-dic-2026, Hoja Guerra y Control no deben empezar en esa tanda. Uso: node "Consolidados de cambios/prueba_tandas_pisos.js"
const fs = require('fs'), assert = require('assert');
const main = fs.readFileSync('Base/src/00_Main.gs', 'utf8');
const cfg = fs.readFileSync('Base/src/01_Config_Global.gs', 'utf8');
const fn = n => main.match(new RegExp('function ' + n + '\\([\\s\\S]*?\\n}'))[0];
const pisos = eval('(' + cfg.match(/TANDA_PISOS_ESTIMACION_MS: (\{.*\}) *\}?,/)[0].replace(/^[^{]*/, '').replace(/,$/, '') + ')');
const CFG = { TANDA_PISOS_ESTIMACION_MS: pisos, PLATAFORMA_LIMITE_EJECUCION_MS: 360000, PLATAFORMA_ARRANQUE_NO_MEDIDO_MS: 15000 };
let INICIO_TANDA_MS_ = Date.now() - 100000, MEDIDOR_T0_MS_ = Date.now() - 110000;
eval(fn('_pisoEstimacionPaso_') + fn('_msRestantesDeEjecucion_'));
const aplaza = (usado, paso, medida) => usado + Math.max(medida, _pisoEstimacionPaso_('RUNGUERRA', paso)) > 210000;
assert(aplaza(164000, 3, 46000), '23-dic: Control');
assert(aplaza(118000, 1, 75000), '22-dic: Hoja Guerra');
assert(!aplaza(65000, 1, 75000), 'Hoja Guerra normal sigue en la tanda');
assert(!aplaza(65000, 3, 25000), '24-dic 8:04 p. m.: Control sigue en la primera tanda');
assert(Math.abs(_msRestantesDeEjecucion_() - 235000) < 1000);
console.log('OK');
