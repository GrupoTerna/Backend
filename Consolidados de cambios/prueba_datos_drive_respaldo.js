// PF809: la copia de Drive a GitHub deja un respaldo si la cortan, con tope. Uso: node "Consolidados de cambios/prueba_datos_drive_respaldo.js"
const fs = require('fs'), assert = require('assert'), vm = require('vm');
let triggers = [], props = {};
const P = { getProperty: k => k in props ? props[k] : null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; }, getProperties: () => ({ ...props }), setProperties: o => Object.assign(props, o) };
const ctx = {
  console: { log() {}, error() {} },
  PropertiesService: { getScriptProperties: () => P },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Utilities: { formatDate: () => 'x' },
  ScriptApp: {
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: t => { triggers = triggers.filter(x => x !== t); },
    newTrigger: h => ({ timeBased: () => ({ after: () => ({ create: () => triggers.push({ getHandlerFunction: () => h }) }) }) })
  }
};
let enDrive = null;
const archivoMemoria = { isTrashed: () => false, getBlob: () => ({ getDataAsString: () => enDrive }), setContent: t => { enDrive = t; } };
ctx.DriveApp = { getFolderById: () => ({ getFilesByName: () => { let q = enDrive === null ? [] : [archivoMemoria]; return { hasNext: () => q.length > 0, next: () => q.shift() }; }, createFile: (n, t) => { enDrive = t; return archivoMemoria; } }) };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('Generador/src/12_Datos_Drive_GitHub.gs', 'utf8'), ctx);
ctx._githubToken_ = () => 'x';
ctx._datosGhListarCandidatos_ = () => ({ candidatos: [], problemas: [] });

// Termina bien: no queda activador ni contador.
ctx.subirDatosDriveAGithub();
assert.strictEqual(triggers.length, 0);
assert.ok(!('DATOS_GH_CORTES_SEGUIDOS' in props));

// Termina con error: tampoco queda.
ctx._datosGhListarCandidatos_ = () => { throw new Error('x'); };
assert.throws(() => ctx.subirDatosDriveAGithub());
assert.strictEqual(triggers.length, 0);

// Cortes seguidos (se arma el respaldo y nunca se llega al final): 3 respaldos y para.
const armar = () => ctx._datosGhProgramarRespaldo_(P);
assert.deepStrictEqual([armar(), armar(), armar(), armar()], [true, true, true, false]);
assert.strictEqual(triggers.length, 0);

// Revisar sin subir no programa nada.
props = {}; ctx._datosGhListarCandidatos_ = () => ({ candidatos: [], problemas: [] });
ctx.revisarDatosDriveAGithubSinSubir();
assert.strictEqual(triggers.length, 0);
// PF812: una corrida forzada que no llega a subir nada se completa con la continuación, que no es forzada.
props = {}; enDrive = null; let subidas = [], falla = false;
const archivo = n => ({ getName: () => n, getId: () => n, getSize: () => 1, getLastUpdated: () => new Date(0), getBlob: () => ({ getDataAsString: () => 'x' }) });
ctx._datosGhListarCandidatos_ = () => ({ candidatos: ['a.csv', 'b.csv'].map(n => ({ archivo: archivo(n), destino: 'd/', maxBytes: 10 })), problemas: [] });
ctx._githubRevisarSecretos_ = () => ({ bloqueos: [] });
ctx._datosGhBuscarTelefonos_ = () => [];
ctx._githubCommitArchivos_ = l => { if (falla) throw new Error('corte'); subidas.push(...l.map(x => x.path)); return { commit: 'abc1234' }; };
ctx.subirDatosDriveAGithub();
assert.strictEqual(subidas.length, 2);
subidas = []; ctx.subirDatosDriveAGithub();
assert.strictEqual(subidas.length, 0, 'sin cambios no sube');
falla = true; try { ctx.subirDatosDriveAGithubForzado(); } catch (e) {}
falla = false; subidas = []; ctx.subirDatosDriveAGithubContinuar();
assert.deepStrictEqual(subidas, ['d/a.csv', 'd/b.csv']);
// PF813: la corrida forzada no agranda la memoria y el resumen avisa cerca del tope.
assert.strictEqual(JSON.parse(enDrive)['DATOS_GH_a.csv@d/'], '1_1');
assert.ok(/AVISO: .* 439 KB de 500/.test(ctx._datosGhResumenMemoria_({ 'DATOS_GH_x@d/': 'y'.repeat(450000) })));
// PF814: las propiedades viejas pasan al archivo y se borran sin volver a subir nada.
const id = 'x'.repeat(33);
enDrive = null; props = { 'DATOS_GH_a.csv@d/': '0_1', 'DATOS_GH_b.csv@d/': '0_1', ['DATOS_GH_' + id]: '0_1', OTRA: 'se queda', DATOS_GH_GENERACION: '0' };
subidas = []; ctx.subirDatosDriveAGithub();
assert.strictEqual(subidas.length, 0);
assert.deepStrictEqual(Object.keys(props).sort(), ['DATOS_GH_GENERACION', 'OTRA']);
assert.strictEqual(Object.keys(JSON.parse(enDrive)).length, 2);
console.log('OK');
