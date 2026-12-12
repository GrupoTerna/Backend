// Prueba de §PF731 (10-dic-2026): «Miembro activo» compara el Tag del jugador con el roster de la API sin importar «#», espacios ni mayúsculas.
// Antes era una comparación exacta: un Tag del Directorio en minúsculas o sin «#» salía «no es miembro» y Cambio de rango proponía bajarlo.
// Carga las funciones reales cleanTag (01_Config_Global.gs) y _esMiembroVigenteEnClanesFamilia (26_Torneos_Core.gs); lo demás se simula.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cr_tag_normalizado.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src26 = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '26_Torneos_Core.gs'), 'utf8');
const src01 = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '01_Config_Global.gs'), 'utf8');
function extraer(nombre, src) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
const sandbox = {
  CFG: { TERNA_TAGS: ['#A', '#B'], CLANES_PROGRESO_MAX_EDAD_MS: 1 },
  CACHE_CLAN_DATA: { '#A': { members: [{ tag: '#2PP' }, { tag: '#9LQ0' }] }, '#B': { members: [{ tag: '#YYY' }] } },
  _MIEMBROS_FAMILIA_MEMO: null,
  _clanesBasicoListoEnEstaEjecucion: true,
  capturas: 0,
  capturarApiClanes_: () => { sandbox.capturas++; }
};
vm.createContext(sandbox);
vm.runInContext(extraer('cleanTag', src01), sandbox);
vm.runInContext(extraer('_esMiembroVigenteEnClanesFamilia', src26), sandbox);
const es = (t) => sandbox._esMiembroVigenteEnClanesFamilia(t);
assert.strictEqual(es('#2PP'), true, 'igual al de la API');
assert.strictEqual(es('#2pp'), true, 'minúsculas');
assert.strictEqual(es('2PP'), true, 'sin #');
assert.strictEqual(es(' #9lq0 '), true, 'con espacios y minúsculas');
assert.strictEqual(es('#YYY'), true, 'otro clan de la familia');
assert.strictEqual(es('#ZZZ'), false, 'no está en ningún clan');
assert.strictEqual(es(''), false, 'vacío');
assert.strictEqual(es(null), false, 'nulo');
assert.strictEqual(sandbox.capturas, 1, 'una sola captura para todas las consultas (H-014)');
sandbox.CACHE_CLAN_DATA = { '#A': { members: [{ tag: '#NEW' }] } };
assert.strictEqual(es('#NEW'), true, 'si cambian los datos de clanes, se rehace la lista');
assert.strictEqual(es('#2PP'), false, 'ya no está');
sandbox.CACHE_CLAN_DATA = null;
assert.strictEqual(es('#2PP'), false, 'sin datos de clanes');
console.log('OK: prueba_cr_tag_normalizado.js');
