// Prueba de _respuestaContactos_ (Contactos_Secundario/src/Código.gs, §PF653 punto 5):
// el token va en el cuerpo del POST y nunca en la URL. Uso: node "Consolidados de cambios/prueba_contactos_token_cuerpo.js"
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const codigo = fs.readFileSync('Contactos_Secundario/src/Código.gs', 'utf8');

function entorno(props) {
  const llamadas = [];
  const ctx = {
    Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) },
    UrlFetchApp: { fetch(url, op) { llamadas.push({ url, op }); return { getContentText: () => '[]' }; } },
  };
  vm.createContext(ctx);
  vm.runInContext(codigo, ctx);
  return { ctx, llamadas };
}

// 1. Caso normal: POST a ?accion=leerProtegido, token solo en el cuerpo.
let { ctx, llamadas } = entorno({ URL_CONTACTOS_BASE: 'https://script.google.com/macros/s/ID/exec', CONTACTOS_TOKEN: 'sec ret&=' });
ctx._respuestaContactos_();
assert.strictEqual(llamadas.length, 1);
assert.strictEqual(llamadas[0].url, 'https://script.google.com/macros/s/ID/exec?accion=leerProtegido');
assert.ok(!/token/i.test(llamadas[0].url) && !llamadas[0].url.includes('sec'), 'el token no debe ir en la URL');
assert.strictEqual(llamadas[0].op.method, 'post');
assert.strictEqual(llamadas[0].op.contentType, 'application/json');
assert.strictEqual(llamadas[0].op.muteHttpExceptions, true);
assert.deepStrictEqual(JSON.parse(llamadas[0].op.payload), { accion: 'contactos', token: 'sec ret&=' });

// 2. Falta una propiedad: error claro y ninguna petición.
for (const props of [{}, { URL_CONTACTOS_BASE: 'https://x/exec' }, { CONTACTOS_TOKEN: 't' }]) {
  ({ ctx, llamadas } = entorno(props));
  assert.throws(() => ctx._respuestaContactos_(), /Faltan URL_CONTACTOS_BASE o CONTACTOS_TOKEN/);
  assert.strictEqual(llamadas.length, 0);
}

// 3. El código (sin los comentarios) ya no arma ninguna URL con ?token=.
const soloCodigo = codigo.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
assert.ok(!/\?token=/.test(soloCodigo), 'no debe quedar ?token= en el código');
assert.ok(!/function _urlContactos_/.test(soloCodigo));

console.log('OK: prueba_contactos_token_cuerpo (3 grupos)');
