// Prueba de §PF731 (10-dic-2026): con el requisito «Miembro activo» encendido, un clan sin roster (API caída y sin respaldo) no debe dar «no» a todos sus jugadores.
// Carga las funciones reales _clanesFamiliaSinRoster_ y _calcularPropuestasCambioRango de Base/src/26_Torneos_Core.gs; lo demás se simula.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cr_clan_sin_roster.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '26_Torneos_Core.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let cache = null, miembroActivo = true, llamadasDespues = 0, capturas = 0;
const sandbox = {
  CFG: { TERNA_TAGS: ['#A', '#B', '#C', '#D'], CLANES_PROGRESO_MAX_EDAD_MS: 1 },
  get CACHE_CLAN_DATA() { return cache; },
  capturarApiClanes_: () => { capturas++; },
  _ULTIMO_DIAGNOSTICO_GUERRA_CSV: null,
  _getFilaCRListaPorId: (id) => ({ idFila: id, semanas: [{ temporada: 5, semana: 2 }], porClan: [], miembroActivo: { activo: miembroActivo } }),
  _validarCoherenciaCRLista: () => ({ ok: true, errores: [] }),
  _getSs: () => ({}),
  _getCtx: () => ({ temporada: 5, sectionIndex: 3, periodIndex: 14, periodIndexSospechoso: false }),
  // Si el código siguiera después de la guarda llamaría a esto; la prueba lo detecta.
  _semanasPendientesCR: () => { llamadasDespues++; return []; },
  _getTrofeosYAtaquesSemanalesPorTag: () => { llamadasDespues++; return {}; },
  _leerDirectorioFisicoComoDC: () => { llamadasDespues++; return []; }
};
vm.createContext(sandbox);
['_clanesFamiliaSinRoster_', '_calcularPropuestasCambioRango'].forEach(n => vm.runInContext(extraer(n), sandbox));
const igual = (a, b, msg) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), msg);
const clan = (n) => ({ info: { name: n }, members: [{ tag: '#P' }] });

// 1) Los 4 clanes con roster: no falta ninguno.
cache = { '#A': clan('a'), '#B': clan('b'), '#C': clan('c'), '#D': clan('d') };
igual(sandbox._clanesFamiliaSinRoster_(), [], 'con todos los rosters no falta ninguno');
assert.ok(capturas >= 1, 'pide la captura de clanes igual que _esMiembroVigenteEnClanesFamilia');

// 2) Un clan omitido (API falló y no había respaldo): se lista. Un clan con roster vacío ([]) NO cuenta como faltante.
cache = { '#A': clan('a'), '#B': clan('b'), '#D': { info: {}, members: [] } };
igual(sandbox._clanesFamiliaSinRoster_(), ['#C'], 'el clan omitido se lista; el de roster vacío no');
cache = { '#A': { info: {} }, '#B': clan('b'), '#C': clan('c'), '#D': clan('d') };
igual(sandbox._clanesFamiliaSinRoster_(), ['#A'], 'una entrada sin members cuenta como sin roster');
cache = null;
igual(sandbox._clanesFamiliaSinRoster_(), ['#A', '#B', '#C', '#D'], 'sin datos de clanes faltan todos');

// 3) _calcularPropuestasCambioRango con «Miembro activo» encendido y un clan sin roster: corta antes de calcular nada.
cache = { '#A': clan('a'), '#B': clan('b'), '#D': clan('d') };
miembroActivo = true; llamadasDespues = 0;
let res = sandbox._calcularPropuestasCambioRango('A1', 'D1');
assert.strictEqual(res.ok, false);
igual(res.propuestas, []);
assert.ok(/#C/.test(res.error) && /Miembro activo/.test(res.error), 'el error nombra el clan y el requisito');
assert.strictEqual(llamadasDespues, 0, 'no debe seguir calculando después de la guarda');

// 4) Con «Miembro activo» apagado el requisito no se usa: la guarda no corta (el cálculo sigue).
miembroActivo = false; llamadasDespues = 0;
try { sandbox._calcularPropuestasCambioRango('A1', 'D1'); } catch (e) { /* lo que sigue usa funciones no simuladas: no importa */ }
assert.ok(llamadasDespues > 0, 'sin «Miembro activo» la guarda no debe cortar');

console.log('OK: prueba_cr_clan_sin_roster.js');
