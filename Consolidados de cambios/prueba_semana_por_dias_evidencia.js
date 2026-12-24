// PF804 (H-085): si una fuente de evidencia no se puede leer, la serie queda marcada en vez de repartirse sin ella.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../Base/src/57_ReconstruirSemanaPorDias.gs'), 'utf8');
const fn = n => { const i = src.indexOf('function ' + n + '('); return src.slice(i, src.indexOf('\n}\n', i) + 3); };
let hist = null, hayArchivo = true;
const ctx = {
  _rsFalloEvidencia_: '', _rsJsonRegistrosCache_: {}, _CRR_SEMANAS_INCOMPLETAS_: {}, DRIVE_FOLDER_ID_ROYALEAPI_INDIVIDUAL: 'x',
  _carpetaPorId_: () => ({}), _getHistorialGuerraDriveIndexPorTag: () => (hayArchivo ? { '#A': {} } : {}),
  _cargarHistorialGuerraIndividual: () => hist, _cdjNormalizarClan_: c => String(c || ''), _clanTagDeFilaORespaldo_: () => '',
  _crrDiasDeJugador_: () => ({ hayCapturas: false }), _crrFameDia_: () => [],
};
vm.createContext(ctx);
['_rsAtaquesEnOtrosClanes_', '_rsCrrRestricciones'].forEach(n => vm.runInContext(fn(n), ctx));
const g = { tag: '#A', clan: 'c' }, ob = { temporada: 1, semana: 2 };
ctx._rsAtaquesEnOtrosClanes_(g, ob);
assert(ctx._rsFalloEvidencia_, 'no marcó el JSON ilegible'); assert.strictEqual(ctx._rsJsonRegistrosCache_['#A'], undefined);
ctx._rsFalloEvidencia_ = ''; hayArchivo = false; ctx._rsAtaquesEnOtrosClanes_(g, ob);
assert.strictEqual(ctx._rsFalloEvidencia_, '', 'un jugador sin JSON no es un fallo');
ctx._rsCrrRestricciones(1, 2, '#A', { a: 0, f: 0 }, null); assert.strictEqual(ctx._rsFalloEvidencia_, '');
ctx._CRR_SEMANAS_INCOMPLETAS_['1|2'] = true;
ctx._rsCrrRestricciones(1, 2, '#A', { a: 0, f: 0 }, null); assert(ctx._rsFalloEvidencia_);
assert.strictEqual(src.split('if (_rsFalloEvidencia_) { omitir(').length - 1, 2);
console.log('OK prueba_semana_por_dias_evidencia');
