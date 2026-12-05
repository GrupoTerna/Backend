// Prueba de §PF653 punto 6 (37_Web_API.gs): las sesiones de administrador se revalidan contra la hoja cada WEB_SESSION_REVERIFICAR_SEG.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_sesion_reverificada.js". Sale con código 1 si algo falla.
// NO es una prueba en Apps Script real: CacheService, Utilities y la hoja Administradores están simulados.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), crypto = require('crypto');
const web = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '37_Web_API.gs'), 'utf8');
const endp = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '38_Web_Endpoints.gs'), 'utf8');
function extraer(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let reloj = 1000000000000;
const almacen = {};                       // clave -> { v, vence(ms) }
const cache = {
  get: k => { const x = almacen[k]; return x && x.vence > reloj ? x.v : null; },
  getAll: ks => { const o = {}; ks.forEach(k => { const v = cache.get(k); if (v !== null) o[k] = v; }); return o; },
  put: (k, v, seg) => { almacen[k] = { v: String(v), vence: reloj + seg * 1000 }; },
  remove: k => { delete almacen[k]; },
  removeAll: ks => ks.forEach(k => delete almacen[k])
};
let puts = 0; const putOrig = cache.put; cache.put = (k, v, s) => { puts++; return putOrig(k, v, s); };
let filas = [];                           // hoja Administradores simulada: { celular, tag, nombre, nomMulti, funciones, clanesAdmin, clave, claveHash }
let hojaLegible = true, csvLegible = true, falloLectura = false, lecturas = 0, hashGuardados = 0;
const sandbox = {
  Logger: { log: () => {} }, Date: { now: () => reloj },
  CacheService: { getScriptCache: () => cache },
  Utilities: { getUuid: () => crypto.randomUUID(), computeDigest: (alg, t) => [...crypto.createHash('sha256').update(String(t)).digest()].map(b => b > 127 ? b - 256 : b),
    DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 } },
  soloDigitos: v => String(v || '').replace(/\D/g, ''),
  _hashClaveAdmin: (c, t) => 'H(' + t + ':' + c + ')',
  _guardarClaveHashAdmin: (cel, h) => { hashGuardados++; filas.forEach(f => { if (f.celular === cel) f.claveHash = h; }); },
  _accesosRegistrarIngreso_: () => {}, _accesosRegistrarFallo_: () => {}, _accesosRegistrarCierre_: () => {},
  _webBuscarAdminPorCelular: cel => { lecturas++; if (falloLectura) throw new Error('Drive caído'); const f = filas.find(x => x.celular === cel); return f ? Object.assign({}, f) : null; },
  _getSs: () => ({ getSheetByName: () => (hojaLegible ? { getLastRow: () => 5 } : null) }),
  CFG: { SHEETS: { ADMINISTRADORES: 'Administradores' } },
  _loadCSVFromDrive: () => (csvLegible ? 'a,b\n1,2' : null)
};
vm.createContext(sandbox);
vm.runInContext('var WEB_SESSION_DURACION_SEG = 21600; var WEB_SESSION_REVERIFICAR_SEG = 300;', sandbox);
vm.runInContext(extraer(endp, '_igualConstante_'), sandbox);
['_webAuthLogin', '_webAuthValidar', '_webSelloCredencialAdmin_', '_webAdministradoresLegibles_', '_webAuthReverificar_', '_webAuthLogout', '_webAuthObtenerAdmin']
  .forEach(n => vm.runInContext(extraer(web, n), sandbox));
const avanzar = seg => { reloj += seg * 1000; };
const nuevaFila = (o) => Object.assign({ celular: '987654321', tag: '#AAA', nombre: 'Ana', nomMulti: '', funciones: 'Vetar, Registrar miembro nuevo', clanesAdmin: 'Clan Uno', clave: 'secreta', claveHash: '' }, o || {});
const login = () => { const r = sandbox._webAuthLogin('987654321', 'secreta'); assert.ok(r.ok, 'login'); return r.token; };

// 1) Login correcto (clave en claro, primer login: migra el hash) y validaciones dentro de los 5 minutos no releen la hoja.
filas = [nuevaFila()];
let t = login();
assert.strictEqual(hashGuardados, 1);
lecturas = 0;
assert.strictEqual(sandbox._webAuthValidar(t), true);
avanzar(299); assert.strictEqual(sandbox._webAuthValidar(t), true);
assert.strictEqual(lecturas, 0, 'no debe releer dentro de los 5 min');
// 2) Pasados los 5 minutos relee UNA vez y vuelve a quedar marcada.
avanzar(2); assert.strictEqual(sandbox._webAuthValidar(t), true);
assert.strictEqual(lecturas, 1);
assert.strictEqual(sandbox._webAuthValidar(t), true); assert.strictEqual(lecturas, 1);
// 3) La migración del hash (claveHash pasó de '' a un valor) NO cierra la sesión: el sello es el mismo.
assert.ok(filas[0].claveHash);
// 4) Quitar un permiso se nota en la sesión abierta (tras como máximo 5 min) y no se extiende su vida.
const emitidaAntes = JSON.parse(almacen['WEBSESSION_' + t].v).emitida;
filas[0].funciones = 'Vetar';
avanzar(301); assert.strictEqual(sandbox._webAuthValidar(t), true);
assert.strictEqual(sandbox._webAuthObtenerAdmin(t).funciones, 'Vetar');
assert.strictEqual(JSON.parse(almacen['WEBSESSION_' + t].v).emitida, emitidaAntes);
const restanteSeg = (almacen['WEBSESSION_' + t].vence - reloj) / 1000;
assert.ok(restanteSeg < 21600 - 600 && restanteSeg > 21600 - 700, 'conserva el tiempo que le quedaba: ' + restanteSeg);
// 5) Cambiar la clave (hash distinto) cierra la sesión.
filas[0].claveHash = 'otro-hash';
avanzar(301); assert.strictEqual(sandbox._webAuthValidar(t), false);
assert.strictEqual(almacen['WEBSESSION_' + t], undefined);
// 6) Un administrador borrado de la hoja pierde la sesión.
filas = [nuevaFila()]; t = login();
filas = [nuevaFila({ celular: '911111111' })];
avanzar(301); assert.strictEqual(sandbox._webAuthValidar(t), false);
// 7) Si la lectura falla (Drive caído) la sesión se conserva, sin marca, y se reintenta en la próxima petición.
filas = [nuevaFila()]; t = login(); falloLectura = true; lecturas = 0;
avanzar(301); assert.strictEqual(sandbox._webAuthValidar(t), true);
assert.strictEqual(sandbox._webAuthValidar(t), true); assert.strictEqual(lecturas, 2);
falloLectura = false;
// 8) Hoja vacía y sin CSV (Demoler + runAll): no se puede decidir, se conserva. Con CSV legible y sin el administrador, se cierra.
filas = []; hojaLegible = false; csvLegible = false;
avanzar(301); assert.strictEqual(sandbox._webAuthValidar(t), true);
csvLegible = true;
assert.strictEqual(sandbox._webAuthValidar(t), false);
hojaLegible = true;
// 9) Cerrar sesión borra la sesión y su marca; una petición posterior no la resucita.
filas = [nuevaFila()]; t = login();
sandbox._webAuthLogout(t);
assert.strictEqual(almacen['WEBSESSION_' + t], undefined); assert.strictEqual(almacen['WEBVER_' + t], undefined);
assert.strictEqual(sandbox._webAuthValidar(t), false);
// 10) Una sesión anterior a este cambio (sin sello ni emitida) se completa en la primera revalidación y sigue válida.
filas = [nuevaFila()]; t = 'tok-viejo';
cache.put('WEBSESSION_' + t, JSON.stringify({ celular: '987654321', tag: '#AAA', nombre: 'Ana', nomMulti: '', funciones: 'Vetar, Registrar miembro nuevo', clanesAdmin: 'Clan Uno' }), 21600);
assert.strictEqual(sandbox._webAuthValidar(t), true);
const comp = JSON.parse(almacen['WEBSESSION_' + t].v);
assert.ok(comp.sello && comp.emitida);
// 11) Token vacío o desconocido.
assert.strictEqual(sandbox._webAuthValidar(''), false); assert.strictEqual(sandbox._webAuthValidar('no-existe'), false);
// 12) Una sesión corrupta se borra y se rechaza.
cache.put('WEBSESSION_malo', '{no es json', 21600);
assert.strictEqual(sandbox._webAuthValidar('malo'), false); assert.strictEqual(almacen['WEBSESSION_malo'], undefined);
console.log('OK: prueba_sesion_reverificada (12 escenarios)');
