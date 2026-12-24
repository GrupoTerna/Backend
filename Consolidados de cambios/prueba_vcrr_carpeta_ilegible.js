// PF805 (H-086): si no se puede leer la carpeta de un clan, la semana no se guarda como verificada.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../Base/src/59_Verificar_CRR_vs_Backup.gs'), 'utf8');
const i = src.indexOf('function _vcrrArchivosSemana_(');
const ctx = {
  Logger: { log() {} }, CFG: { VETADO_TAG: '#V', VETADO_API_ACTIVO: true }, _pad2_: n => String(n),
  _SUBCARPETAS_CLAN_POR_ENDPOINT_CURRENTRIVERRACE_: { '#A': 'x' }, DriveApp: { getFolderById: () => { throw new Error('Drive'); } },
};
vm.createContext(ctx);
vm.runInContext(src.slice(i, src.indexOf('\n}\n', i) + 3), ctx);
assert.strictEqual(ctx._vcrrArchivosSemana_(1, 1).incompleta, true);
assert(src.includes('if (archivos.incompleta) {'));
console.log('OK prueba_vcrr_carpeta_ilegible');
