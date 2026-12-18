// Prueba del tope al borrado de Contactos_Secundario/src/Código.gs (§PF772, H-039): igual que en Base (§PF759, H-011).
// Uso: node "Consolidados de cambios/prueba_contactos_tope_borrado.js"
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const codigo = fs.readFileSync('Contactos_Secundario/src/Código.gs', 'utf8');

function correr(nExistentes, nVigentes, props) {
  const borrados = [];
  const tel = (i) => '+5199900' + String(1000 + i);
  const existentes = [];
  for (let i = 0; i < nExistentes; i++) {
    existentes.push({ resourceName: 'people/c' + i, etag: 'e' + i, names: [{ givenName: 'J' + i }],
      phoneNumbers: [{ canonicalForm: tel(i) }], biographies: [{ value: '[CLASH ROYALE DATA]\nTEL: ' + tel(i) + '\nCLAN: Uno' }] });
  }
  const api = [];
  for (let i = 0; i < nVigentes; i++) api.push({ telefono_completo: tel(i), jugador: 'J' + i, tag: '#T' + i, clan: 'Uno' });
  const ctx = {
    Logger: { log() {} }, Utilities: { sleep() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) },
    UrlFetchApp: { fetch: () => ({ getContentText: () => JSON.stringify(api) }) },
    People: {
      ContactGroups: { list: () => ({ contactGroups: [{ name: 'Uno', resourceName: 'contactGroups/1' }] }), create: () => ({ resourceName: 'contactGroups/9' }) },
      People: {
        Connections: { list: () => ({ connections: existentes }) },
        updateContact() {}, createContact() {}, deleteContact(rn) { borrados.push(rn); },
      },
    },
  };
  vm.createContext(ctx); vm.runInContext(codigo, ctx);
  ctx.SincronizarDesdeWebAPI();
  return borrados.length;
}
const base = { URL_CONTACTOS_BASE: 'https://x/exec', CONTACTOS_TOKEN: 't' };

// 1. Web App con pocos contactos: 29 de 30 serían huérfanos -> no se borra ninguno.
assert.strictEqual(correr(30, 1, base), 0);
// 2. Pocos huérfanos (5 de 100 = 5 %): sí se borran.
assert.strictEqual(correr(100, 95, base), 5);
// 3. Más de 15 huérfanos aunque sean menos del 20 % (16 de 100... pasa el tope de 15): no se borra.
assert.strictEqual(correr(100, 84, base), 0);
// 4. Más del 20 % (30 de 100): no se borra; con la propiedad = SI se permite.
assert.strictEqual(correr(100, 70, base), 0);
assert.strictEqual(correr(100, 70, Object.assign({ CONTACTOS_PERMITIR_BORRADO_MASIVO: 'SI' }, base)), 30);
// 5. Sin huérfanos no se borra nada.
assert.strictEqual(correr(10, 10, base), 0);
console.log('OK: prueba_contactos_tope_borrado (5 grupos)');
