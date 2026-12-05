// Prueba de §PF653 punto 5, pasos 1 y 2 (38_Web_Endpoints.gs): token solo en el cuerpo del POST (_tokenPeticion_, ya no por URL) y puente 'leerProtegido'.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_token_cuerpo.js". Sale con código 1 si algo falla.
// NO es una prueba en Apps Script real: doGet está simulado (se comprueba qué evento recibe), y ContentService también.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '38_Web_Endpoints.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let eventosDoGet = [];
const salida = t => ({ getContent: () => t });
const sandbox = {
  Logger: { log: () => {} },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ getContent: () => t, setMimeType() { return this; } }) },
  doGet: ev => { eventosDoGet.push(ev); return salida(JSON.stringify({ ok: true, via: 'doGet' })); }
};
vm.createContext(sandbox);
const m = src.match(/var LEER_PROTEGIDO_ACCIONES_ = [^\n]+/);
assert.ok(m, 'falta LEER_PROTEGIDO_ACCIONES_');
vm.runInContext(m[0], sandbox);
['_tokenPeticion_', '_igualConstante_', '_webLeerError_', '_leerProtegidoPorPost_'].forEach(n => vm.runInContext(extraer(n), sandbox));
const J = o => JSON.parse(JSON.stringify(o));
const post = (q, cuerpo) => ({ parameter: q, postData: { contents: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) } });

// 1) _tokenPeticion_: la URL ya no vale (paso 2, 5-dic-2026): un ?token= da '' y el del cuerpo manda.
assert.strictEqual(sandbox._tokenPeticion_({ parameter: { token: 'url' } }), '');
assert.strictEqual(sandbox._tokenPeticion_(post({ token: 'url' }, { token: 'cuerpo' })), 'cuerpo');
assert.strictEqual(sandbox._tokenPeticion_(post({ token: 'url' }, {})), '');
// 2) El token sale del cuerpo JSON.
assert.strictEqual(sandbox._tokenPeticion_(post({ accion: 'corregirGuerra' }, { token: 'cuerpo', correcciones: [] })), 'cuerpo');
// 3) Sin token en ningún lado, o con datos raros, devuelve '' y no lanza.
for (const ev of [null, undefined, {}, { parameter: {} }, post({}, ''), post({}, 'no es json'), post({}, '{roto'), post({}, { token: 123 }), post({}, [1, 2]), post({}, { otro: 1 }), { parameter: {}, postData: {} }]) {
  assert.strictEqual(sandbox._tokenPeticion_(ev), '', JSON.stringify(ev));
}
// 4) El cuerpo se lee una sola vez por petición (queda en el evento).
let lecturas = 0;
const evCont = { parameter: {}, postData: { get contents() { lecturas++; return JSON.stringify({ token: 'x' }); } } };
assert.strictEqual(sandbox._tokenPeticion_(evCont), 'x'); assert.strictEqual(sandbox._tokenPeticion_(evCont), 'x');
assert.strictEqual(lecturas, 1);
// 5) Un secreto vacío nunca valida un token vacío por esta vía: quien compara sigue exigiendo secreto no vacío (el de _scriptToken falla si falta); aquí solo se confirma que '' no iguala a un secreto real.
assert.strictEqual(sandbox._igualConstante_(sandbox._tokenPeticion_(post({}, {})), 'secreto'), false);

// 6) leerProtegido: pasa a doGet un evento armado en el servidor con el token del cuerpo.
eventosDoGet = [];
let r = sandbox._leerProtegidoPorPost_(post({ accion: 'leerProtegido' }, { accion: 'listaCorreccionGuerra', token: 'T', params: { modo: 'clanes', otra: 'x' } }));
assert.deepStrictEqual(J(eventosDoGet), [{ parameter: { accion: 'listaCorreccionGuerra', modo: 'clanes' }, _tokenCuerpo_: 'T' }]);
assert.strictEqual(JSON.parse(r.getContent()).via, 'doGet'); // la respuesta es la de doGet, sin tocar
// 7) Solo pasan las claves de params que esa acción usa; los valores no escalares se descartan.
eventosDoGet = [];
sandbox._leerProtegidoPorPost_(post({}, { accion: 'listaCorreccionGuerra', token: 'T', params: { modo: { x: 1 } } }));
assert.deepStrictEqual(J(eventosDoGet), [{ parameter: { accion: 'listaCorreccionGuerra' }, _tokenCuerpo_: 'T' }]);
eventosDoGet = [];
sandbox._leerProtegidoPorPost_(post({}, { accion: 'listaNuevosRoyaleAPI', token: 'T', params: { modo: 'clanes' } }));
assert.deepStrictEqual(J(eventosDoGet), [{ parameter: { accion: 'listaNuevosRoyaleAPI' }, _tokenCuerpo_: 'T' }]);
// 8) 'contactos' llega a doGet SIN accion (es su modo por defecto).
eventosDoGet = [];
sandbox._leerProtegidoPorPost_(post({}, { accion: 'contactos', token: 'T' }));
assert.deepStrictEqual(J(eventosDoGet), [{ parameter: {}, _tokenCuerpo_: 'T' }]);
// 9) Acciones fuera de la lista (dashboard, web*, hub.*, prototipos de Object) se rechazan sin llamar a doGet.
for (const acc of ['dashboard', 'webLeer', 'webRoster', 'hub.mode', 'corregirGuerra', 'toString', '__proto__', 'constructor', '', 5, null, undefined]) {
  eventosDoGet = [];
  r = JSON.parse(sandbox._leerProtegidoPorPost_(post({}, { accion: acc, token: 'T' })).getContent());
  assert.strictEqual(r.ok, false); assert.strictEqual(r.code, 400); assert.strictEqual(eventosDoGet.length, 0, String(acc));
}
// 10) Cuerpo roto o vacío: error genérico 500 sin detalles; sin token pasa a doGet con '' (doGet responde 401, como el GET).
r = JSON.parse(sandbox._leerProtegidoPorPost_(post({}, 'no es json')).getContent());
assert.strictEqual(r.code, 500); assert.ok(!/JSON|Unexpected|position/i.test(r.error));
eventosDoGet = [];
sandbox._leerProtegidoPorPost_(post({}, { accion: 'contactos' }));
assert.deepStrictEqual(J(eventosDoGet), [{ parameter: {}, _tokenCuerpo_: '' }]);

// 11) Estático: ningún sitio compara e.parameter.token directamente salvo los de WEB_MEMBER_TOKEN y DASHBOARD_TOKEN; los 11 tokens de Tampermonkey y contactos usan _tokenPeticion_.
const directos = (src.match(/_igualConstante_\(e\.parameter\.token, [A-Z_]+\)/g) || []).filter(x => !/WEB_MEMBER_TOKEN|DASHBOARD_TOKEN/.test(x));
assert.deepStrictEqual(directos, [], 'quedan comparaciones directas: ' + directos.join(' | '));
const viaCuerpo = (src.match(/_igualConstante_\(_tokenPeticion_\(e\), (CORRECCION_GUERRA|NUEVOS_ROYALEAPI|HISTORIAL_GUERRA|VERIFICAR_RIVERRACE|CONTACTOS)_?TOKEN\)/g) || []).length;
assert.strictEqual(viaCuerpo, 11, 'sitios con _tokenPeticion_: ' + viaCuerpo);
// 12) Estático: doPost enruta 'leerProtegido' ANTES de la reenumeración (solo lee) y de cualquier lectura de token.
const iRuta = src.indexOf("e.parameter.accion === 'leerProtegido'");
assert.ok(iRuta > src.indexOf('function doPost(e)') && iRuta < src.indexOf('_reenumeracionEnCurso_()'), 'leerProtegido debe ir antes de la reenumeración');
// 13) Paso 2: el evento que arma el puente, pasado por _tokenPeticion_, entrega el token del cuerpo; un GET real con ?token= no entrega nada.
eventosDoGet = [];
sandbox._leerProtegidoPorPost_(post({}, { accion: 'contactos', token: 'T' }));
assert.strictEqual(sandbox._tokenPeticion_(eventosDoGet[0]), 'T');
assert.strictEqual(sandbox._tokenPeticion_({ parameter: { token: 'T', accion: 'listaCorreccionGuerra' } }), '');
assert.ok(!/e\.parameter\.token/.test(extraer('_tokenPeticion_')), '_tokenPeticion_ no debe leer la URL');
console.log('OK: prueba_token_cuerpo (13 grupos)');
