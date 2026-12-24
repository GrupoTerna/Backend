// PF802 (H-083): si falla el guardado del CSV grupal, las actualizaciones quedan en la cola de pendientes.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../Base/src/20_HistorialGuerraJugador.gs'), 'utf8');
const i = src.indexOf('function _actualizarFilasHistorialGuerraGrupalLote(');
const encolados = [];
const ctx = {
  Logger: { log() {} }, HISTORIAL_GUERRA_GRUPAL_ENCABEZADOS: ['a'],
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  _medidorEmpieza_() {}, _medidorTermina_() {}, _hgGrupalLeerPendientes_: () => [], _hgGrupalBorrarPendientes_() {},
  _hgGrupalEncolar_: it => { encolados.push(...it); return true; },
  _loadHistorialGuerraGrupalCSV: () => null, _parseCSV: () => [], _encodeCSV: () => '',
  _aplicarRegistroEnFilasHistorialGuerraGrupal: () => true,
  _saveHistorialGuerraGrupalCSV: () => { throw new Error('Drive'); },
};
vm.createContext(ctx);
vm.runInContext(src.slice(i, src.indexOf('\n}\n', i) + 3), ctx);
const r = ctx._actualizarFilasHistorialGuerraGrupalLote([{ tag: '#A', registro: {} }]);
assert.strictEqual(r.guardado, false); assert.strictEqual(r.encolados, 1); assert.strictEqual(encolados.length, 1);
console.log('OK prueba_historial_grupal_error');
