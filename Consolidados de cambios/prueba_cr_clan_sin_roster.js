// Prueba de §PF731 (10-dic-2026): con el requisito «Miembro activo» encendido, un clan sin roster (API caída y sin respaldo) no debe dar «no» a todos sus jugadores.
// Revisión del mismo día: tampoco con un roster de respaldo de más de 3 h; y Control, el motivo de las excepciones y las explicaciones del historial no deciden con un roster dudoso.
// Carga las funciones reales _clanesFamiliaSinRoster_, _rosterFamiliaNoConfiableCR_ y _calcularPropuestasCambioRango de Base/src/26_Torneos_Core.gs y
// _ajustarIncumpleRosterDudosoCR_ de Base/src/24_Historial_Ascensos.gs; lo demás se simula.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cr_clan_sin_roster.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src26 = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '26_Torneos_Core.gs'), 'utf8');
const src24 = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '24_Historial_Ascensos.gs'), 'utf8');
function extraer(nombre, src = src26) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let cache = null, miembroActivo = true, llamadasDespues = 0, capturas = 0;
let respaldo = [], tsRespaldo = 0, desdeApi = true, tsSinApi = 0;
const HORA = 3600000;
const sandbox = {
  CFG: { TERNA_TAGS: ['#A', '#B', '#C', '#D'], CLANES_PROGRESO_MAX_EDAD_MS: 1 },
  get CACHE_CLAN_DATA() { return cache; },
  CLANES_SIN_API_MAX_EDAD_MS: 3 * HORA,
  get CLANES_INFO_RESPALDO() { return respaldo; },
  get CLANES_INFO_RESPALDO_TS() { return tsRespaldo; },
  get _clanesBasicoDesdeApiEnEstaEjecucion() { return desdeApi; },
  get CLANES_SIN_API_TS_CARGADO() { return tsSinApi; },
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
['_clanesFamiliaSinRoster_', '_rosterFamiliaNoConfiableCR_', '_calcularPropuestasCambioRango'].forEach(n => vm.runInContext(extraer(n), sandbox));
vm.runInContext(extraer('_ajustarIncumpleRosterDudosoCR_', src24), sandbox);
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

// 5) Roster de respaldo: confiable si tiene hasta 3 h; viejo si tiene más o no tiene hora.
miembroActivo = true;
cache = { '#A': clan('a'), '#B': clan('b'), '#C': clan('c'), '#D': clan('d') };
respaldo = ['#B']; tsRespaldo = Date.now() - 2 * HORA;
igual(sandbox._rosterFamiliaNoConfiableCR_().mensaje, '', 'respaldo de 2 h: confiable');
tsRespaldo = Date.now() - 5 * HORA;
let r = sandbox._rosterFamiliaNoConfiableCR_();
igual(r.viejos.map(v => v.tag), ['#B'], 'respaldo de 5 h: viejo');
assert.ok(/#B/.test(r.mensaje) && /5 h/.test(r.mensaje) && /Miembro activo/.test(r.mensaje), r.mensaje);
tsRespaldo = 0;
assert.ok(/sin hora/.test(sandbox._rosterFamiliaNoConfiableCR_().mensaje), 'respaldo sin hora: viejo');
llamadasDespues = 0;
res = sandbox._calcularPropuestasCambioRango('A1', 'D1');
assert.strictEqual(res.ok, false, 'con respaldo viejo no se calcula');
assert.strictEqual(llamadasDespues, 0);

// 6) Lectura sin API: cuenta la hora del checkpoint para todos los clanes, salvo que en esta ejecución se haya consultado la API.
respaldo = []; desdeApi = false; tsSinApi = Date.now() - 4 * HORA;
igual(sandbox._rosterFamiliaNoConfiableCR_().viejos.length, 4, 'checkpoint sin API de 4 h: los 4 viejos');
tsSinApi = Date.now() - 1 * HORA;
igual(sandbox._rosterFamiliaNoConfiableCR_().mensaje, '', 'checkpoint sin API de 1 h: confiable');
desdeApi = true; tsSinApi = Date.now() - 4 * HORA;
igual(sandbox._rosterFamiliaNoConfiableCR_().mensaje, '', 'con consulta a la API en esta ejecución no se mira la lectura sin API');
// Un clan sin roster y otro viejo: el mensaje nombra los dos.
cache = { '#A': clan('a'), '#B': clan('b'), '#D': clan('d') };
respaldo = ['#A']; tsRespaldo = Date.now() - 6 * HORA;
r = sandbox._rosterFamiliaNoConfiableCR_();
assert.ok(/#C/.test(r.mensaje) && /#A/.test(r.mensaje), r.mensaje);

// 7) Explicaciones del historial: con roster dudoso, si la lista cambia según «Miembro activo», queda solo lo que incumple en los dos casos y una nota.
const glob = { miembroActivo: { activo: true } };
const incCon = (mv) => mv ? ['Medallas 100 (se pide 200)'] : ['Medallas 100 (se pide 200)', 'No es miembro activo'];
let x = { incumple: incCon(false) };
sandbox._ajustarIncumpleRosterDudosoCR_(x, glob, incCon, false, { mensaje: null });
igual(x.incumple, ['Medallas 100 (se pide 200)'], 'se quita lo que depende del roster');
assert.ok(/Miembro activo/.test(x.requisitoNota), 'deja la nota');
// Roster confiable: no toca nada.
cache = { '#A': clan('a'), '#B': clan('b'), '#C': clan('c'), '#D': clan('d') }; respaldo = [];
x = { incumple: incCon(false) };
sandbox._ajustarIncumpleRosterDudosoCR_(x, glob, incCon, false, { mensaje: null });
igual(x.incumple.length, 2); assert.ok(!x.requisitoNota);
// No depende de «Miembro activo»: no consulta el roster.
const capAntes = capturas;
x = { incumple: ['A'] };
sandbox._ajustarIncumpleRosterDudosoCR_(x, glob, () => ['A'], true, { mensaje: null });
assert.strictEqual(capturas, capAntes, 'sin dependencia no pide la captura');

console.log('OK: prueba_cr_clan_sin_roster.js');
