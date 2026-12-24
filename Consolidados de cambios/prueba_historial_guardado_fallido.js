// PF801 (H-082): si el JSON individual no se puede guardar, la función lo dice en vez de darlo por guardado.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../Base/src/20_HistorialGuerraJugador.gs'), 'utf8');
const fn = n => { const i = src.indexOf('function ' + n + '('); return src.slice(i, src.indexOf('\n}\n', i) + 3); };
let ilegible = true, falla = false, grupal = 0;
const ctx = {
  Logger: { log() {} }, DRIVE_FOLDER_ID_ROYALEAPI_INDIVIDUAL: 'x', _carpetaPorId_: () => ({}),
  _olvidarMemoHistorialGuerraIndividual_() {},
  _cargarHistorialGuerraIndividual: () => { if (falla) throw new Error('Drive'); return ilegible ? null : { registros: [] }; },
  _getHistorialGuerraDriveIndexPorTag: () => ({ '#A': {} }),
  _fusionarRegistroEnArrayHistorialGuerra: r => r,
  _actualizarFilaHistorialGuerraGrupal: () => { grupal++; },
};
vm.createContext(ctx);
['_guardarRegistrosHistorialGuerraIndividual', '_guardarRegistroHistorialGuerraIndividual', '_guardarRegistroHistorialGuerra'].forEach(n => vm.runInContext(fn(n), ctx));
assert.strictEqual(ctx._guardarRegistrosHistorialGuerraIndividual('#A', 'n', 'c', [{}]), false);
assert.throws(() => ctx._guardarRegistroHistorialGuerra('#A', 'n', 'c', {}));
assert.strictEqual(grupal, 0);
ilegible = false; falla = true;
assert.strictEqual(ctx._guardarRegistrosHistorialGuerraIndividual('#A', 'n', 'c', [{}]), false);
falla = false;
assert.strictEqual(ctx._guardarRegistrosHistorialGuerraIndividual('#A', 'n', 'c', [{}]), true);
assert(src.includes('if (guardadoHgJ_ === false)'));
console.log('OK prueba_historial_guardado_fallido');
