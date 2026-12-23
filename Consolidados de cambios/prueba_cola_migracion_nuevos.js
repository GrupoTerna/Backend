// PF794 (H-080): la migración de «Nuevos» desde un envío web no escribe Guerra con la marca tomada; se encola y se aplica después.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../Base/src/14_Nuevos_RoyaleAPI.gs'), 'utf8');
const code = src.slice(src.indexOf('var COLA_MIGRACION_NUEVOS_ARCHIVO'), src.indexOf('function _migrarNuevosAHistorico('));
let texto = null, ocupado = false, marca = false, programadas = 0, uuid = 0, falla = false;
const migrados = [], props = {};
const file = { getBlob: () => ({ getDataAsString: () => texto }) };
const ctx = {
  Logger: { log() {} }, Utilities: { getUuid: () => 'id' + (++uuid) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  _getCsvSubcarpeta_: () => ({ getFilesByName: () => { let n = texto === null; return { hasNext: () => !n, next: () => file }; } }),
  _setContentConConteo_: (f, t) => { texto = t; }, _createFileConConteo_: (c, n, t) => { texto = t; },
  _adquirirLockEjecucion: () => { if (ocupado) return false; marca = true; return true; },
  _liberarLockEjecucion: () => { marca = false; },
  _programarContinuacion: () => { programadas++; }, _borrarTriggersDeContinuacion() {},
  _migrarNuevosAHistorico: c => { if (falla) throw new Error('x'); assert(marca, 'migra sin la marca'); migrados.push(c[0].tag); return { pausadasPorRestauracion: 0 }; },
};
vm.createContext(ctx); vm.runInContext(code, ctx);
const env = tag => [{ tag, registros: [{}] }];

ctx._migrarNuevosDesdeEnvio_(env('#A'));
assert.deepStrictEqual(migrados, ['#A']); assert(!marca);
ocupado = true;
assert.strictEqual(ctx._migrarNuevosDesdeEnvio_(env('#B')).enCola, 1);
ctx._migrarNuevosDesdeEnvio_(env('#C'));
programadas = 0;
for (let i = 0; i < 100; i++) ctx._migrarNuevosPendientes_();
assert.strictEqual(programadas, 100, 'dejó de reintentar estando ocupado');
assert.deepStrictEqual(migrados, ['#A']); assert.strictEqual(JSON.parse(texto).length, 2);
ocupado = false; falla = true;
ctx._migrarNuevosPendientes_();
assert.strictEqual(JSON.parse(texto).length, 2); assert(!marca);
falla = false; programadas = 0;
ctx._migrarNuevosPendientes_();
assert.deepStrictEqual(migrados, ['#A', '#B', '#C']); assert.strictEqual(texto, '[]'); assert.strictEqual(programadas, 0); assert(!marca);
console.log('OK prueba_cola_migracion_nuevos');
