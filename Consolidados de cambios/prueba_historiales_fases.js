// Prueba de §PF698: registro propio de Historial_I/S (24_Historial_Ascensos.gs), fases con presupuesto de _correrFasesDePaso_() y rescate de runHistoriales() (00_Main.gs).
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_historiales_fases.js". Sale con código 1 si algo falla.
// NO es una prueba en Apps Script real: la hoja, las propiedades y los activadores son simulados.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const leer = f => fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', f), 'utf8');
function extraer(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  const j = src.indexOf('\n}\n', i);
  return src.slice(i, j + 3);
}
const main = leer('00_Main.gs'), asc = leer('24_Historial_Ascensos.gs');

// ----- Simulación de propiedades, hoja y activadores -----
const props = { v: {}, getProperty(k) { return this.v[k] === undefined ? null : this.v[k]; }, setProperty(k, x) { this.v[k] = String(x); }, deleteProperty(k) { delete this.v[k]; } };
class HojaFalsa {
  constructor() { this.filas = [['N°', 'Fecha', 'Tag', 'Nombre', 'Movimiento', 'Clan', 'ClanTag']]; }
  getLastRow() { return this.filas.length; }
  getRange(r, c, nr) { const self = this; return { getValues() { return self.filas.slice(r - 1, r - 1 + nr).map(f => f.slice(0, 7)); } }; }
  appendRow(f) { this.filas.push(f.slice()); }
}
let activadores = [], logs = [], ahoraMs = 0, restanteEjec = 360000;
const sandbox = {
  Logger: { log(t) { logs.push(String(t)); } },
  PropertiesService: { getScriptProperties: () => props },
  ScriptApp: { newTrigger: h => ({ timeBased: () => ({ after: ms => ({ create() { activadores.push({ h, ms }); } }) }) }), getProjectTriggers: () => [], deleteTrigger() {} },
  CFG: { SHEETS: { HISTORIAL: 'H' }, TERNA_TAGS: ['#C1', '#C2'], PLATAFORMA_LIMITE_EJECUCION_MS: 360000, RUNGUERRARAPIDO_PRESUPUESTO_MS: 150000 },
  DC: { TAG: 1, NOMBRE: 2, JUGADOR: 3, CLAN: 4, CLAN_TAG: 5, ESTADO: 6 },
  Date, Object, JSON, Math, String, Number, parseInt,
  _setDateCell() {}, _medidorMarca_() {}, _medidorEmpieza_() { return 0; }, _medidorTermina_() {}, _latidoCrear_() { return null; }, _latidoTick_() {},
  _loadCSVFromDrive: () => sandbox.__csv, _parseCSV: t => t.split('\n').map(l => l.split(',')),
  _borrarTriggersDeContinuacion() {}, _adquirirLockEjecucion: () => sandbox.__lock, _liberarLockEjecucion() { sandbox.__liberado = true; },
  _ejecutarPorTandas: () => sandbox.__resultadoMotor, PASOS_RUNHISTORIALES: [1, 2, 3, 4, 5], NOMBRES_PASOS_RUNHISTORIALES: [], PRESUPUESTOS_PASOS_RUNHISTORIALES: [],
  SUPRIMIR_PLAYERS_TEMPORAL: false,
  _msRestantesDeEjecucion_: () => restanteEjec,
  __csv: null, __lock: true, __liberado: false, __resultadoMotor: false
};
vm.createContext(sandbox);
vm.runInContext(
  "var HIST_IS_SNAPSHOT_PROP = 'HISTORIAL_IS_SNAPSHOT'; var PRESUPUESTO_PASO_MS_ = 0, INICIO_PASO_MS_ = 0, PROGRESO_PASO_ = null;\n" +
  ['_historialISRegistrar_', '_historialISSinTiempo_', '_historialISPreviosDesdeCsv_', '_historialISPreviosDesdeRegistroPropio_', '_leerSnapshotActivosHistorialIS_', '_guardarSnapshotActivosHistorialIS_'].map(n => extraer(asc, n)).join('\n') + '\n' +
  ['_correrFasesDePaso_', '_haySuficienteTiempoParaFase_', '_debeAplazarPaso_', '_msRestantesDePaso_', '_anotarProgresoPaso_', '_logProgresoPaso_', '_limpiarEstadoRunHistoriales_', '_programarRespaldoRunHistoriales_', '_continuarRunHistoriales'].map(n => extraer(main, n)).join('\n'),
  sandbox);

// ===== 1) Historial_I/S: registro propio =====
const fila = (tag, nombre, clanTag, estado) => [tag, nombre, nombre, clanTag === '#C1' ? 'Uno' : 'Dos', clanTag, estado];
const ss = hoja => ({ getSheetByName: () => hoja });
let hoja = new HojaFalsa();
// primera corrida: sin registro propio, compara contra el CSV (A y B activos en #C1) y guarda el registro propio
sandbox.__csv = 'Tag,Nombre,Clan,ClanTag,Estado\n#A,Ana,Uno,#C1,Activo\n#B,Beto,Uno,#C1,Activo';
let dir = [fila('#A', 'Ana', '#C1', 'Activo'), fila('#B', 'Beto', '#C1', 'Activo'), fila('#C', 'Cesar', '#C2', 'Activo')];
let r = sandbox._historialISRegistrar_(ss(hoja), dir);
assert.strictEqual(r.completo, true); assert.strictEqual(hoja.filas.length, 2, 'solo Cesar entra: 1 fila');
assert.strictEqual(hoja.filas[1][4], 'Ingreso'); assert.strictEqual(hoja.filas[1][2], '#C');
assert.strictEqual(props.v['HISTORIAL_IS_SNAPSHOT'], '#A=#C1;#B=#C1;#C=#C2', 'el registro propio guarda tag y clan de los activos Terna');
// el CSV se reescribe sin pasar por el historial (la actualización de las 7:00): ya no importa, compara contra el registro propio
sandbox.__csv = 'Tag,Nombre,Clan,ClanTag,Estado\n#A,Ana,Uno,#C1,Activo\n#C,Cesar,Dos,#C2,Activo'; // sin Beto: antes, su salida se perdía
dir = [fila('#A', 'Ana', '#C1', 'Activo'), fila('#B', 'Beto', '#C1', 'Inactivo'), fila('#C', 'Cesar', '#C2', 'Activo')];
r = sandbox._historialISRegistrar_(ss(hoja), dir);
assert.strictEqual(hoja.filas.length, 3, 'la salida de Beto se registra aunque el CSV ya no lo traiga');
assert.strictEqual(hoja.filas[2][4], 'Salida'); assert.strictEqual(hoja.filas[2][3], 'Beto', 'el nombre sale del Directorio'); assert.strictEqual(hoja.filas[2][5], 'Uno', 'el clan sale del Directorio');
assert.strictEqual(props.v['HISTORIAL_IS_SNAPSHOT'], '#A=#C1;#C=#C2');
// repetir no duplica
r = sandbox._historialISRegistrar_(ss(hoja), dir);
assert.strictEqual(hoja.filas.length, 3, 'sin cambios no escribe nada');
// Directorio sin activos Terna (lectura fallida): no registra salidas masivas ni toca el registro propio
const antes = props.v['HISTORIAL_IS_SNAPSHOT'];
r = sandbox._historialISRegistrar_(ss(hoja), []);
assert.strictEqual(hoja.filas.length, 3); assert.strictEqual(props.v['HISTORIAL_IS_SNAPSHOT'], antes);
assert.ok(logs.some(l => /no trae ningún jugador activo/.test(l)));

// ===== 2) Presupuesto dentro del mismo paso: se corta, no avanza el registro y la llamada siguiente completa =====
hoja = new HojaFalsa(); delete props.v['HISTORIAL_IS_SNAPSHOT'];
sandbox.__csv = 'Tag,Nombre,Clan,ClanTag,Estado\n#A,Ana,Uno,#C1,Activo';
dir = [fila('#A', 'Ana', '#C1', 'Activo'), fila('#N1', 'Uno', '#C1', 'Activo'), fila('#N2', 'Dos', '#C1', 'Activo'), fila('#N3', 'Tres', '#C2', 'Activo')];
restanteEjec = 30000; // menos de 50 s: tras la primera fila ya no conviene seguir
r = sandbox._historialISRegistrar_(ss(hoja), dir, { conPresupuesto: true });
assert.strictEqual(r.completo, false); assert.strictEqual(r.escritas, 1); assert.strictEqual(r.total, 3); assert.strictEqual(hoja.filas.length, 2, 'la primera fila siempre se escribe');
assert.strictEqual(props.v['HISTORIAL_IS_SNAPSHOT'], undefined, 'el registro propio no avanza con filas pendientes');
restanteEjec = 300000;
r = sandbox._historialISRegistrar_(ss(hoja), dir, { conPresupuesto: true });
assert.strictEqual(r.completo, true); assert.strictEqual(r.escritas, 2, 'solo faltaban 2: la ya escrita no se repite'); assert.strictEqual(hoja.filas.length, 4);
assert.ok(props.v['HISTORIAL_IS_SNAPSHOT']);
// sin la opción conPresupuesto escribe todo aunque no quede tiempo (updateVistasDerivadas y demás cadenas)
hoja = new HojaFalsa(); delete props.v['HISTORIAL_IS_SNAPSHOT']; restanteEjec = 1000;
r = sandbox._historialISRegistrar_(ss(hoja), dir); assert.strictEqual(r.completo, true); assert.strictEqual(hoja.filas.length, 4);
restanteEjec = 360000;

// ===== 3) _correrFasesDePaso_ =====
const orden = [];
const fases = (cortaFase1) => [
  { nombre: 'a', estimadoMs: 10000, fn: () => { orden.push('a'); return true; } },
  { nombre: 'b', estimadoMs: 60000, fn: () => { orden.push('b'); return true; } },
  { nombre: 'c', estimadoMs: 10000, fn: () => { orden.push('c'); return true; } }
];
// con tiempo de sobra corre las tres y borra la propiedad
assert.strictEqual(sandbox._correrFasesDePaso_('T', 'X', fases()), true); assert.deepStrictEqual(orden.splice(0), ['a', 'b', 'c']); assert.strictEqual(props.v['FASES_X'], undefined);
// a la ejecución solo le quedan 80 s: b (60 s, pide 99 s) no cabe; queda en la fase 2 y el avance se anota
restanteEjec = 80000;
assert.strictEqual(sandbox._correrFasesDePaso_('T', 'X', fases()), false); assert.deepStrictEqual(orden.splice(0), ['a']);
assert.strictEqual(JSON.parse(props.v['FASES_X']).fase, 1); assert.strictEqual(sandbox.PROGRESO_PASO_.acum, 1000000);
// la llamada siguiente, con tiempo, retoma en b y termina
restanteEjec = 300000;
assert.strictEqual(sandbox._correrFasesDePaso_('T', 'X', fases()), true); assert.deepStrictEqual(orden.splice(0), ['b', 'c']); assert.strictEqual(props.v['FASES_X'], undefined);
// presupuesto del paso: con 20 s de presupuesto y fase de 60 s no empieza aunque a la ejecución le sobre
vm.runInContext('PRESUPUESTO_PASO_MS_ = 20000; INICIO_PASO_MS_ = Date.now();', sandbox);
assert.strictEqual(sandbox._correrFasesDePaso_('T', 'X', fases()), false); assert.deepStrictEqual(orden.splice(0), ['a']);
vm.runInContext('PRESUPUESTO_PASO_MS_ = 0; INICIO_PASO_MS_ = 0;', sandbox); delete props.v['FASES_X'];
// una fase incompleta suma su avance y el motor ve que sube
let llamada = 0;
const conParcial = () => [{ nombre: 'filas', estimadoMs: 1000, fn: () => (++llamada < 3 ? { incompleto: true, avance: 4, texto: 'x' } : true) }, { nombre: 'fin', estimadoMs: 1000, fn: () => true }];
assert.strictEqual(sandbox._correrFasesDePaso_('T', 'Y', conParcial()), false); const a1 = sandbox.PROGRESO_PASO_.acum;
assert.strictEqual(sandbox._correrFasesDePaso_('T', 'Y', conParcial()), false); const a2 = sandbox.PROGRESO_PASO_.acum;
assert.ok(a2 > a1, 'el avance anotado sube entre llamadas: ' + a1 + ' → ' + a2);
assert.strictEqual(sandbox._correrFasesDePaso_('T', 'Y', conParcial()), true); assert.strictEqual(props.v['FASES_Y'], undefined);
// una propiedad dañada o fuera de rango empieza de cero
props.v['FASES_Z'] = '{no es json'; orden.length = 0; assert.strictEqual(sandbox._correrFasesDePaso_('T', 'Z', fases()), true); assert.deepStrictEqual(orden.splice(0), ['a', 'b', 'c']);
props.v['FASES_Z'] = JSON.stringify({ fase: 9, u: 0 }); assert.strictEqual(sandbox._correrFasesDePaso_('T', 'Z', fases()), true); assert.deepStrictEqual(orden.splice(0), ['a', 'b', 'c']);

// ===== 4) Rescate de runHistoriales() cuando la plataforma corta una tanda =====
['RUNHISTORIALES_PASO', 'RUNHISTORIALES_RESCATES', 'RUNHISTORIALES_ARRANQUE', 'FASES_RUNHISTORIALES_IS'].forEach(k => delete props.v[k]);
// continuación normal: deja el activador de respaldo (360 s + 90 s) y, si la tanda no terminó, no cuenta rescates
activadores = []; sandbox.__resultadoMotor = false; sandbox.__liberado = false;
sandbox._continuarRunHistoriales();
assert.deepStrictEqual(activadores.map(a => [a.h, a.ms]), [['_continuarRunHistoriales', 450000]]); assert.strictEqual(sandbox.__liberado, false);
// la cadena termina: se libera el candado y se borran rescates y fases
props.v['FASES_RUNHISTORIALES_IS'] = '{"fase":2,"u":0}'; sandbox.__resultadoMotor = true;
sandbox._continuarRunHistoriales(); assert.strictEqual(sandbox.__liberado, true); assert.strictEqual(props.v['FASES_RUNHISTORIALES_IS'], undefined);
// quedó la marca de arranque (la plataforma cortó la tanda): es un rescate y se cuenta
sandbox.__liberado = false; sandbox.__resultadoMotor = false; props.v['RUNHISTORIALES_ARRANQUE'] = '{"p":2}'; props.v['RUNHISTORIALES_PASO'] = '2';
sandbox._continuarRunHistoriales();
assert.ok(logs.some(l => /RESCATE 1 de 3/.test(l)), 'el primer rescate queda en el registro'); assert.strictEqual(props.v['RUNHISTORIALES_RESCATES'], undefined, 'si la tanda terminó por sí sola el contador se reinicia');
// tres cortes seguidos y un cuarto: se abandona sin repetir el mismo corte
props.v['RUNHISTORIALES_RESCATES'] = '3'; props.v['RUNHISTORIALES_ARRANQUE'] = '{"p":2}'; sandbox.__liberado = false;
sandbox._continuarRunHistoriales();
assert.ok(logs.some(l => /ABANDONADA/.test(l))); assert.strictEqual(sandbox.__liberado, true); assert.strictEqual(props.v['RUNHISTORIALES_PASO'], undefined); assert.strictEqual(props.v['RUNHISTORIALES_ARRANQUE'], undefined);
// rescate con otra ejecución en curso: no corre, reprograma y cuenta
props.v['RUNHISTORIALES_RESCATES'] = '0'; props.v['RUNHISTORIALES_ARRANQUE'] = '{"p":2}'; props.v['RUNHISTORIALES_PASO'] = '2'; sandbox.__lock = false; activadores = [];
sandbox._continuarRunHistoriales();
assert.strictEqual(activadores.length, 1); assert.strictEqual(props.v['RUNHISTORIALES_RESCATES'], '1');
// un error de la cadena limpia todo y relanza
sandbox.__lock = true; props.v['RUNHISTORIALES_PASO'] = '1'; delete props.v['RUNHISTORIALES_ARRANQUE']; sandbox._ejecutarPorTandas = () => { throw new Error('falla'); };
assert.throws(() => sandbox._continuarRunHistoriales(), /falla/); assert.strictEqual(props.v['RUNHISTORIALES_PASO'], undefined);

console.log('OK: prueba_historiales_fases.js (registro propio de Historial_I/S, fases con presupuesto y rescate de runHistoriales).');
