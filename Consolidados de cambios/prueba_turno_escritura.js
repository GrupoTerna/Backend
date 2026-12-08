// Prueba de §PF653 punto 8 (38_Web_Endpoints.gs): turno de escritura de las acciones de administrador.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_turno_escritura.js". Sale con código 1 si algo falla.
// NO es una prueba en Apps Script real: LockService, PropertiesService y el reloj están simulados; no hay concurrencia real,
// los «dos administradores» se simulan intercalando llamadas.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '38_Web_Endpoints.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let reloj = 1000000000000, uuid = 0, miniOcupado = false, sesionValida = true, falla = null;
const props = {};
const sandbox = {
  Logger: { log: () => {} }, Date: { now: () => reloj },
  Utilities: { getUuid: () => 'u' + (++uuid), sleep: ms => { reloj += ms; } },
  LockService: { getScriptLock: () => ({ tryLock: () => { if (falla === 'lock') throw new Error('lock caído'); if (miniOcupado) { reloj += 3000; return false; } return true; }, releaseLock: () => {} }) },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: k => { if (falla === 'props') throw new Error('props caído'); return k in props ? props[k] : null; },
    setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  _webAuthValidar: () => sesionValida
};
vm.createContext(sandbox);
vm.runInContext("var WEB_TURNO_ESCRITURA_PROP = 'WEB_ESCRITURA_ADMIN_EN_CURSO'; var WEB_TURNO_ESCRITURA_ESPERA_MS = 25000; var WEB_TURNO_ESCRITURA_MAX_MS = 360000;", sandbox);
['_webTomarTurnoEscritura_', '_webSoltarTurnoEscritura_', '_webConTurnoEscritura_'].forEach(n => vm.runInContext(extraer(n), sandbox));
const P = 'WEB_ESCRITURA_ADMIN_EN_CURSO';

// 1) Con el turno libre se toma, la acción corre y el turno se suelta.
let r = sandbox._webConTurnoEscritura_('tok', 'webAdminVetar', () => { assert.ok(props[P], 'el turno debe estar tomado mientras corre'); return { ok: true, n: 1 }; });
assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), { ok: true, n: 1 });
assert.strictEqual(props[P], undefined);
// 2) Con el turno ocupado por otro administrador, espera ~25 s y devuelve error claro SIN ejecutar la acción.
const t1 = sandbox._webTomarTurnoEscritura_('webPermisosGuardar'); assert.ok(t1);
const antes = reloj; let corrio = false;
r = sandbox._webConTurnoEscritura_('tok', 'webAdminTorneoRegistrar', () => { corrio = true; return { ok: true }; });
assert.strictEqual(corrio, false); assert.strictEqual(r.ok, false); assert.ok(/Otro administrador está guardando/.test(r.error));
assert.ok(reloj - antes >= 25000 && reloj - antes < 30000, 'espera acotada: ' + (reloj - antes));
assert.ok(props[P] && JSON.parse(props[P]).dueno === t1, 'el turno del primero no se toca');
// 3) Quien no es el dueño no puede soltar el turno; el dueño sí.
sandbox._webSoltarTurnoEscritura_('otro'); assert.ok(props[P]);
sandbox._webSoltarTurnoEscritura_(t1); assert.strictEqual(props[P], undefined);
// 4) Un turno abandonado (más de 6 min) se da por vencido y se puede tomar; el viejo dueño ya no lo borra.
const t2 = sandbox._webTomarTurnoEscritura_('x'); reloj += 360001;
const t3 = sandbox._webTomarTurnoEscritura_('y'); assert.ok(t3 && t3 !== t2);
sandbox._webSoltarTurnoEscritura_(t2); assert.ok(props[P] && JSON.parse(props[P]).dueno === t3);
sandbox._webSoltarTurnoEscritura_(t3);
// 5) Si la acción lanza un error, el turno igual se suelta y el error sigue su camino.
assert.throws(() => sandbox._webConTurnoEscritura_('tok', 'a', () => { throw new Error('boom'); }), /boom/);
assert.strictEqual(props[P], undefined);
// 6) Sin sesión válida no se toma turno (no se puede ocupar el turno sin ser administrador) y la acción corre para dar su propio error.
sesionValida = false;
const t4 = sandbox._webTomarTurnoEscritura_('z');
r = sandbox._webConTurnoEscritura_('falso', 'webAdminVetar', () => ({ ok: false, error: 'Sesión inválida' }));
assert.strictEqual(r.error, 'Sesión inválida');
sandbox._webSoltarTurnoEscritura_(t4); sesionValida = true;
// 7) Si falla el propio mecanismo (Script Properties o bloqueo), se sigue sin turno, como antes del cambio.
falla = 'props'; r = sandbox._webConTurnoEscritura_('tok', 'a', () => ({ ok: true, via: 'sin turno' })); assert.strictEqual(r.via, 'sin turno');
falla = 'lock';  r = sandbox._webConTurnoEscritura_('tok', 'a', () => ({ ok: true, via: 'sin turno' })); assert.strictEqual(r.via, 'sin turno');
falla = null;
// 8) Si el bloqueo corto está ocupado (otro proceso lo retiene), se reintenta hasta agotar la espera y no se ejecuta la acción.
miniOcupado = true; corrio = false;
r = sandbox._webConTurnoEscritura_('tok', 'a', () => { corrio = true; return { ok: true }; });
assert.strictEqual(corrio, false); assert.strictEqual(r.ok, false); miniOcupado = false;
// 9) Propiedad corrupta: se sobrescribe y no bloquea.
props[P] = '{no es json'; const t5 = sandbox._webTomarTurnoEscritura_('q'); assert.ok(t5); sandbox._webSoltarTurnoEscritura_(t5);

// 10) Estático: las 18 acciones de escritura de doPost pasan por el turno y ninguna queda llamada directamente.
const acciones = ['_webAdminVetarClan', '_webAdminVetar', '_webAdminFaltasDecidir', '_webAdminEditarAutorAscenso', '_webPermisosGuardar', '_webAdminTorneoRegistrar', '_webAdminTorneoPlanificarGuardar',
  '_webAdminTorneoModificar', '_webAdminSorteoRegistrar', '_webAdminSorteoPlanificarGuardar', '_webAdminSorteoModificar', '_webAdminTorneoResolucionGuardar', '_webCRListaGuardar',
  '_webCRListaVerificarYMarcar', '_webCRListaGenerarPropuestas', '_webAdminVigenteGuardar', '_webAdminMarcarVistoEnGrupo', '_webAdminSorteoResolucionGuardar', '_webAdminSorteoActualizarDocGanadores'];
acciones.forEach(f => {
  const envuelta = new RegExp("var +resultado\\w+ += +_webConTurnoEscritura_\\([^;]*function \\(\\) \\{ return " + f + "\\(", 'g');
  assert.strictEqual((src.match(envuelta) || []).length, 1, f + ' debe estar envuelta una vez');
  const directa = new RegExp("var +resultado\\w+ += +" + f + "\\(", 'g');
  assert.strictEqual((src.match(directa) || []).length, 0, f + ' no debe llamarse sin turno');
});
console.log('OK: prueba_turno_escritura (9 escenarios + 18 llamadas envueltas)');
