// Prueba de §PF653 punto 5, paso 2 (Tampermonkey.md v3.47): el token viaja en el cuerpo y no en la URL.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_tampermonkey_token_cuerpo.js". Sale con código 1 si algo falla.
// NO es una prueba contra Apps Script real: une _cuerpoConToken (cliente) con _tokenPeticion_ (backend) en Node y revisa el texto del script.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const raiz = path.join(__dirname, '..');
const tm = fs.readFileSync(path.join(raiz, 'Tampermonkey', 'Tampermonkey.md'), 'utf8');
const be = fs.readFileSync(path.join(raiz, 'Base', 'src', '38_Web_Endpoints.gs'), 'utf8');
function extraer(src, nombre, cierre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  const f = src.indexOf(cierre, i);
  assert.ok(f > i, 'no se encontró el final de ' + nombre);
  return src.slice(i, f + cierre.length);
}
const sb = {};
vm.createContext(sb);
vm.runInContext(extraer(tm, '_cuerpoConToken', '\n  }\n'), sb);
vm.runInContext(extraer(be, '_tokenPeticion_', '\n}\n'), sb);
const J = o => JSON.parse(JSON.stringify(o));

// 1) El cuerpo con token sigue siendo JSON válido, conserva todo lo demás y el backend lo lee del cuerpo.
const lote = JSON.stringify({ correcciones: [{ tag: '#ABC', texto: 'comilla " y \\ barra', n: 1 }], otro: [1, 2, { x: null }] });
const conTok = sb._cuerpoConToken(lote, 'TOK_1-a');
const obj = JSON.parse(conTok);
assert.strictEqual(obj.token, 'TOK_1-a');
assert.deepStrictEqual(J(Object.assign({}, obj, { token: undefined })), J(Object.assign({}, JSON.parse(lote), { token: undefined })));
assert.strictEqual(sb._tokenPeticion_({ parameter: { accion: 'corregirGuerra' }, postData: { contents: conTok } }), 'TOK_1-a');
// 2) Cuerpo vacío '{}' y objeto con espacios.
assert.deepStrictEqual(JSON.parse(sb._cuerpoConToken('{}', 'T')), { token: 'T' });
assert.deepStrictEqual(JSON.parse(sb._cuerpoConToken('{"a":1}', 'T')), { token: 'T', a: 1 });
// 3) Tokens con caracteres especiales no rompen el JSON (se escapan).
for (const t of ['a"b', 'a\\b', 'ñ ü', 'a\nb', '', undefined, null, 123]) {
  const o2 = JSON.parse(sb._cuerpoConToken('{"x":1}', t));
  assert.strictEqual(o2.token, t === undefined || t === null ? '' : String(t));
  assert.strictEqual(o2.x, 1);
}
// 4) Lo que no es un objeto JSON en texto devuelve null (el cliente no envía): arreglo, texto suelto, objeto JS, vacío.
for (const c of ['[1,2]', 'hola', '', ' {"a":1}', null, undefined, { a: 1 }, 5]) assert.strictEqual(sb._cuerpoConToken(c, 'T'), null, String(c));
// 5) Un lote grande se procesa sin volver a leerlo: el resultado empieza igual que el original y termina igual.
const grande = JSON.stringify({ correcciones: new Array(60000).fill({ tag: '#ABCDEFG', ataques: 4, fame: 3200 }) });
const g2 = sb._cuerpoConToken(grande, 'T');
assert.strictEqual(g2.slice(g2.indexOf(',') + 1), grande.slice(1));

// 6) Estático: ningún envío del script lleva el token en la URL.
const enUrl = tm.split('\n').filter(l => /token=|encodeURIComponent\((leerToken|token)/.test(l.replace(/\s\/\/.*$/, '')));
assert.deepStrictEqual(enUrl, [], 'quedan envíos con el token en la URL:\n' + enUrl.join('\n'));
// 7) Estático: las lecturas ahora son POST a leerProtegido con acciones que el backend acepta.
const acepta = be.match(/var LEER_PROTEGIDO_ACCIONES_ = \{([^}]*)\}/)[1];
for (const acc of ['listaCorreccionGuerra', 'listaNuevosRoyaleAPI']) {
  assert.ok(acepta.includes(acc), 'el backend no acepta ' + acc);
  assert.ok(new RegExp("accion: '" + acc + "', token: leerToken\\(").test(tm), 'el script no pide ' + acc + ' por leerProtegido');
}
assert.strictEqual((tm.match(/\?accion=leerProtegido/g) || []).length, 2);
assert.ok(!/accion=listaCorreccionGuerra|accion=listaNuevosRoyaleAPI/.test(tm.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')), 'quedan lecturas por GET');
// 8) Estático: _postBackend, la prueba de tokens y trofeosLogGuerra mandan el token en el cuerpo.
assert.ok(/data: cuerpoEnvio/.test(tm) && /_cuerpoConToken\(cuerpo, leerToken\(tokenId\)\)/.test(tm));
assert.ok(/_cuerpoConToken\(JSON\.stringify\(prueba\.cuerpo\), leerToken\(id\)\)/.test(tm));
assert.ok(/JSON\.stringify\(\{ token: token, semanas: semanas \}\)/.test(tm));
// 9) Estático: toda acción que Tampermonkey envía por _postBackend o trofeosLogGuerra valida su token con _tokenPeticion_ en el backend.
const enviadas = [...tm.matchAll(/_postBackend\('([A-Za-z]+)'/g)].map(m => m[1]).concat(['trofeosLogGuerra']);
for (const acc of new Set(enviadas)) {
  const i = be.indexOf("e.parameter.accion === '" + acc + "'");
  assert.ok(i >= 0, 'el backend no tiene la acción ' + acc);
  assert.ok(/_igualConstante_\(_tokenPeticion_\(e\)/.test(be.slice(i, i + 300)), 'la acción ' + acc + ' no lee el token del cuerpo');
}
// 10) La versión subió.
const v = /@version\s+(\d+)\.(\d+)/.exec(tm); assert.ok(v && (+v[1] > 3 || (+v[1] === 3 && +v[2] >= 47)), 'el cuerpo con token existe desde la 3.47');
console.log('OK: prueba_tampermonkey_token_cuerpo (10 grupos; acciones revisadas: ' + [...new Set(enviadas)].join(', ') + ')');
