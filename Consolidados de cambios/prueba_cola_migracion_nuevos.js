// PF794 (H-080): la importación a «Nuevos» desde un envío web no escribe nada con la marca tomada; se encola y se aplica después.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../Base/src/14_Nuevos_RoyaleAPI.gs'), 'utf8');
const code = src.slice(src.indexOf('var COLA_MIGRACION_NUEVOS_ARCHIVO'), src.indexOf('function _migrarNuevosAHistorico('));
let texto = null, ocupado = false, marca = false, programadas = 0, uuid = 0, falla = false, pausada = false, malo = null;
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
  _refrescarLockEjecucion() {},
  _aplicarImportacionNuevos: c => { if (falla) throw new Error('x'); assert(marca, 'importa sin la marca'); if (c[0].tag === malo) throw new Error('y'); migrados.push(c[0].tag); return { ok: true, migracionPendiente: pausada }; },
};
vm.createContext(ctx); vm.runInContext(code, ctx);
const env = tag => [{ tag, registros: [{}] }];

ctx._importarNuevosDesdeEnvio_(env('#A'));
assert.deepStrictEqual(migrados, ['#A']); assert(!marca);
ocupado = true;
assert.strictEqual(ctx._importarNuevosDesdeEnvio_(env('#B')).enCola, 1);
ctx._importarNuevosDesdeEnvio_(env('#C'));
programadas = 0;
for (let i = 0; i < 100; i++) ctx._migrarNuevosPendientes_();
assert.strictEqual(programadas, 100, 'dejó de reintentar estando ocupado');
assert.deepStrictEqual(migrados, ['#A']); assert.strictEqual(JSON.parse(texto).length, 2);
ocupado = false; falla = true;
ctx._migrarNuevosPendientes_();
assert.strictEqual(JSON.parse(texto).length, 2); assert(!marca);
falla = false; pausada = true;
ctx._migrarNuevosPendientes_();
assert.strictEqual(JSON.parse(texto).length, 2, 'descartó una migración pausada');
migrados.splice(1); pausada = false; programadas = 0;
ctx._migrarNuevosPendientes_();
assert.deepStrictEqual(migrados, ['#A', '#B', '#C']); assert.strictEqual(texto, '[]'); assert.strictEqual(programadas, 0); assert(!marca);
assert(src.includes('if (opciones && opciones.desdeEnvio) return _importarNuevosDesdeEnvio_(candidatosPayload);'));
assert.strictEqual(src.split('{ desdeEnvio: true }').length - 1, 2);
// PF798: con cola pendiente y el sistema libre, el envío nuevo va detrás del antiguo.
migrados.length = 0; ocupado = true; ctx._importarNuevosDesdeEnvio_(env('#D')); ocupado = false;
assert.strictEqual(ctx._importarNuevosDesdeEnvio_(env('#E')).enCola, 1);
assert.deepStrictEqual(migrados, []); assert(!marca);
ctx._migrarNuevosPendientes_();
assert.deepStrictEqual(migrados, ['#D', '#E']);
// PF799: si un envío falla, el posterior del mismo tag espera; los de otros tags siguen.
migrados.length = 0; ocupado = true;
for (const tag of ['#F', '#G']) ctx._importarNuevosDesdeEnvio_(env(tag));
ctx._importarNuevosDesdeEnvio_([{ tag: '#F', registros: [{}] }]);
ocupado = false; malo = '#F';
ctx._migrarNuevosPendientes_();
assert.deepStrictEqual(migrados, ['#G']); assert.strictEqual(JSON.parse(texto).length, 2);
malo = null; ctx._migrarNuevosPendientes_();
assert.deepStrictEqual(migrados, ['#G', '#F', '#F']); assert.strictEqual(texto, '[]');
console.log('OK prueba_cola_migracion_nuevos');
