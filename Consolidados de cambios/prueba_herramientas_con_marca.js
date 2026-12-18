// Prueba de que tres herramientas manuales que reescriben Backup_Guerra.csv o la hoja Guerra toman la marca de ejecución (§PF776, H-044 a H-046).
// Uso: node "Consolidados de cambios/prueba_herramientas_con_marca.js"
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const src = (f) => fs.readFileSync('Base/src/' + f, 'utf8');
// Solo se necesita la función real de 18_CorreccionGuerra.gs; se extrae por su cabecera.
const g18 = src('18_CorreccionGuerra.gs');
const ini = g18.indexOf('function _ejecutarConLockManual_(nombreFn, fn)');
assert(ini > 0, 'no se encontró _ejecutarConLockManual_');
let n = 0, i = g18.indexOf('{', ini);
for (let k = i; k < g18.length; k++) { if (g18[k] === '{') n++; if (g18[k] === '}') { n--; if (n === 0) { var fin = k + 1; break; } } }
const helper = g18.slice(ini, fin);

function correr(archivo, fnNombre, marcaLibre) {
  const llamadas = [];
  const tocaCsv = [];
  const ctx = {
    Logger: { log() {} }, Utilities: { formatDate: () => 'x', sleep() {} }, Session: { getScriptTimeZone: () => 'America/Lima' },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    _adquirirLockEjecucion: (nombre) => { llamadas.push('adquirir:' + nombre); return marcaLibre; },
    _liberarLockEjecucion: () => { llamadas.push('liberar'); },
    _loadCSVFromDrive: () => { tocaCsv.push('leer'); return ''; },
    _saveCSVToDrive: () => { tocaCsv.push('guardar'); },
    _getTemporadaOffsetRoyaleApi: () => 131, GC: new Proxy({}, { get: () => 1 }), GUERRA_TOTAL_COLS: 25,
    _fetchAllClanData: () => tocaCsv.push('fetch'), updateGuerraSheet: () => tocaCsv.push('guerra'),
    updateGuerraLogsSheet: () => tocaCsv.push('logs'), updateControlSheet: () => tocaCsv.push('control'),
  };
  vm.createContext(ctx);
  vm.runInContext(helper, ctx);
  vm.runInContext(src(archivo), ctx);
  ctx[fnNombre]();
  return { llamadas, tocaCsv };
}

const casos = [
  ['48_Herramientas_Debug.gs', 'fixGuerraYControl'],
  ['48_Herramientas_Debug.gs', 'corregirFilasSeriesCrrAplicar'],
  ['49_Diagnostico_Domingo.gs', 'repararDomingoT5S4Aplicar'],
];
for (const [archivo, fn] of casos) {
  // 1. Marca ocupada: no toca nada.
  let r = correr(archivo, fn, false);
  assert.deepStrictEqual(r.llamadas, ['adquirir:' + fn], fn + ': con la marca ocupada debe cancelar');
  assert.deepStrictEqual(r.tocaCsv, [], fn + ': con la marca ocupada no debe leer ni escribir');
  // 2. Marca libre: la toma, trabaja y la libera.
  r = correr(archivo, fn, true);
  assert.deepStrictEqual(r.llamadas, ['adquirir:' + fn, 'liberar'], fn + ': debe tomar y liberar la marca');
  assert(r.tocaCsv.length > 0, fn + ': con la marca libre debe trabajar');
}
// 3. Las variantes de solo informe no toman la marca.
for (const [archivo, fn] of [['48_Herramientas_Debug.gs', 'corregirFilasSeriesCrrInforme'], ['49_Diagnostico_Domingo.gs', 'repararDomingoT5S4Informe']]) {
  const r = correr(archivo, fn, false);
  assert.deepStrictEqual(r.llamadas, [], fn + ': el informe no debe tomar la marca');
}
console.log('OK: prueba_herramientas_con_marca (3 herramientas con marca, 2 informes sin marca)');
