// Prueba de §PF731 (10-dic-2026): Cambio de rango no evalúa a quien ya salió de los clanes Terna aunque el Directorio todavía lo muestre «Activo»
// (el Directorio solo se actualiza con runUpdate() o runGuerraRapido()); es el mismo corte que ya usaban los documentos (_evaluarCambioRango_, PF632).
// Carga las funciones reales _rosterTernaVigente_ y _yaNoEstaEnTerna_ (30_Mensajes.gs) y cleanTag (01_Config_Global.gs), y comprueba en el código de
// _calcularPropuestasCambioRango (26_Torneos_Core.gs) que el corte está después de «Activo» y antes de ubicar el clan.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cr_salio_de_terna.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const leer = (n) => fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', n), 'utf8');
const src26 = leer('26_Torneos_Core.gs'), src30 = leer('30_Mensajes.gs'), src01 = leer('01_Config_Global.gs'), src29 = leer('29_Docs_NoCalificados.gs');
function extraer(nombre, src) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let cache = null, ocultos = [];
const sandbox = {
  CFG: { TERNA_TAGS: ['#A', '#B'] },
  CLANES_INFO_RESPALDO: [], CLANES_INFO_RESPALDO_TS: 0, _clanesBasicoDesdeApiEnEstaEjecucion: true, CLANES_SIN_API_TS_CARGADO: 0,
  get CACHE_CLAN_DATA() { return cache; },
  CLANES_SIN_API_MAX_EDAD_MS: 3 * 3600000,
  _leerProgresoClanesConEdad_: () => null,
  esTagOculto: (t) => ocultos.indexOf(String(t).trim()) >= 0
};
vm.createContext(sandbox);
['cleanTag'].forEach(n => vm.runInContext(extraer(n, src01), sandbox));
['_tagsRosterViejos_', '_rosterTernaVigente_', '_yaNoEstaEnTerna_'].forEach(n => vm.runInContext(extraer(n, src30), sandbox));
const sale = (t) => sandbox._yaNoEstaEnTerna_(sandbox._rosterTernaVigente_(), t);
const completo = () => ({ '#A': { info: { name: 'A' }, members: [{ tag: '#AAA' }] }, '#B': { info: { name: 'B' }, members: [{ tag: '#BBB' }] } });

cache = completo();
assert.strictEqual(sale('#AAA'), false, 'sigue en el clan A');
assert.strictEqual(sale('#bbb'), false, 'sigue en el clan B (minúsculas)');
assert.strictEqual(sale('#ZZZ'), true, 'ya no está en ningún clan: se corta');
ocultos = ['#ZZZ'];
assert.strictEqual(sale('#ZZZ'), false, 'cuenta oculta a mano: no cuenta como salida');
ocultos = [];
cache = completo(); cache['#B'].members = [];
assert.strictEqual(sale('#ZZZ'), false, 'falta el roster de un clan: no se descarta a nadie');
cache = null;
assert.strictEqual(sale('#ZZZ'), false, 'sin datos de clanes: no se descarta a nadie');

// El corte está en _calcularPropuestasCambioRango, después de «Activo» y antes de ubicar el bloque del clan.
const fn = extraer('_calcularPropuestasCambioRango', src26);
const iActivo = fn.indexOf("!== 'Activo') continue;"), iCorte = fn.indexOf('_yaNoEstaEnTerna_(rosterVigCR, fila[DC.TAG - 1])'), iBloque = fn.indexOf('porClanTagAscenso[clanTagDir]');
assert.ok(iActivo > 0 && iCorte > iActivo && iBloque > iCorte, 'el corte debe ir entre «Activo» y la búsqueda del bloque del clan');
assert.strictEqual(fn.split('_rosterTernaVigente_()').length - 1, 1, 'el roster se lee una sola vez por corrida, fuera del bucle');
assert.ok(fn.indexOf('_rosterTernaVigente_()') < fn.indexOf('for (var i = 0; i < dataDir.length; i++)'), 'el roster se lee antes del bucle');
// Los documentos usan el mismo corte (así propuestas y documentos evalúan al mismo padrón).
assert.ok(extraer('_evaluarCambioRango_', src29).indexOf('_yaNoEstaEnTerna_(rosterVig, fila[DC.TAG - 1])') > 0, 'los documentos conservan su corte');
console.log('OK: prueba_cr_salio_de_terna.js');
