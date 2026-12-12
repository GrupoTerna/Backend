// Prueba de §PF731b: la siembra de «Nuevos» es un paso propio de runGuerraRapido (Base/src/00_Main.gs): listas alineadas, se aplaza solo si hay
// candidatos y la tanda no tiene margen, y nunca dos veces seguidas.
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '00_Main.gs'), 'utf8');
const bloque = (ini, fin) => { const a = src.indexOf(ini); assert(a >= 0, ini); return src.slice(a, src.indexOf(fin, a) + fin.length); };

function correr({ usadoS, reintento, candidatos }) {
  let sembrado = false, progreso = null;
  const ctx = {
    Date, Logger: { log() {} }, CACHE_CLAN_DATA: {}, CFG: { PLATAFORMA_LIMITE_EJECUCION_MS: 360000 },
    NUEVOS_SIEMBRA_RESERVA_MS: 130000, NUEVOS_SIEMBRA_MARGEN_MS: 90000, INICIO_TANDA_MS_: Date.now() - usadoS * 1000,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === 'RUNGUERRARAPIDO_REINTENTO' && reintento) ? '1' : null }) },
    _anotarProgresoPaso_: t => { progreso = t; },
    _refrescarColumnasFijasNuevos_Paso1c_Altas: o => {
      if (candidatos && o.puedeAplazar()) return { aplazado: true };
      sembrado = candidatos > 0;
      return {};
    }
  };
  vm.createContext(ctx);
  vm.runInContext(bloque('function _runGuerraRapidoPasoAltasNuevos_()', '\n}'), ctx);
  return { r: ctx._runGuerraRapidoPasoAltasNuevos_(), sembrado, progreso };
}
let x = correr({ usadoS: 150, reintento: false, candidatos: 1 });
assert(x.r === false && !x.sembrado && x.progreso, 'a 150 s usados (150 + 130 > 270) se aplaza');
x = correr({ usadoS: 106, reintento: false, candidatos: 1 });
assert(x.r !== false && x.sembrado, 'caso 11-dic: con 87 y 106 s usados ya no se aplaza');
x = correr({ usadoS: 139, reintento: false, candidatos: 1 });
assert(x.r !== false && x.sembrado, 'a 139 s (139 + 130 < 270) todavía se siembra; el límite exacto de 140 s no se prueba porque depende de los milisegundos');
x = correr({ usadoS: 20, reintento: false, candidatos: 1 });
assert(x.r !== false && x.sembrado);
x = correr({ usadoS: 200, reintento: true, candidatos: 1 });
assert(x.r !== false && x.sembrado);
x = correr({ usadoS: 200, reintento: false, candidatos: 0 });
assert(x.r !== false);

const c = {};
vm.createContext(c);
vm.runInContext(bloque('var PASOS_RUNGUERRARAPIDO = [', '\n];') + bloque('var NOMBRES_PASOS_RUNGUERRARAPIDO = [', '\n];') + bloque('var PRESUPUESTOS_PASOS_RUNGUERRARAPIDO = [', '];'), c);
assert.strictEqual(c.PASOS_RUNGUERRARAPIDO.length, 13);
assert.strictEqual(c.NOMBRES_PASOS_RUNGUERRARAPIDO.length, 13);
const i = c.PRESUPUESTOS_PASOS_RUNGUERRARAPIDO.findIndex(v => v > 0);
assert(c.NOMBRES_PASOS_RUNGUERRARAPIDO[i].startsWith('Nuevos (altas)'));
assert(String(c.PASOS_RUNGUERRARAPIDO[i]).includes('_runGuerraRapidoPasoAltasNuevos_'));
console.log('OK prueba_siembra_nuevos_presupuesto');
