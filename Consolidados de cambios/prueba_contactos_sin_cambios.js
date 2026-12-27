// PF817: la sincronización no reescribe contactos iguales y no crea nada si no pudo leer los existentes.
// Uso: node "Consolidados de cambios/prueba_contactos_sin_cambios.js"
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const codigo = fs.readFileSync('Contactos_Secundario/src/Código.gs', 'utf8');

const api = [1, 2, 3].map(i => ({ telefono_completo: '+5199900000' + i, jugador: 'J' + i, tag: '#T' + i, clan: 'Uno' }));
const nube = [];
function correr(fallaLectura) {
  const llamadas = { crear: 0, cambiar: 0, borrar: 0 };
  const ctx = {
    Logger: { log() {} }, Utilities: { sleep() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'x' }) },
    UrlFetchApp: { fetch: () => ({ getContentText: () => JSON.stringify(api) }) },
    People: {
      ContactGroups: { list: () => ({ contactGroups: [{ name: 'Uno', resourceName: 'contactGroups/1' }] }) },
      People: {
        Connections: { list: () => { if (fallaLectura) throw new Error('503'); return { connections: nube }; } },
        createContact(p) { llamadas.crear++; nube.push(Object.assign({ resourceName: 'people/c' + nube.length, etag: 'e' }, p)); },
        updateContact(p, rn) { llamadas.cambiar++; Object.assign(nube.find(c => c.resourceName === rn), p); },
        deleteContact() { llamadas.borrar++; },
      },
    },
  };
  vm.createContext(ctx); vm.runInContext(codigo, ctx);
  ctx.SincronizarDesdeWebAPI();
  return llamadas;
}

assert.deepStrictEqual(correr(false), { crear: 3, cambiar: 0, borrar: 0 });
assert.deepStrictEqual(correr(false), { crear: 0, cambiar: 0, borrar: 0 });
api[1].jugador = 'Otro';
assert.deepStrictEqual(correr(false), { crear: 0, cambiar: 1, borrar: 0 });
assert.deepStrictEqual(correr(true), { crear: 0, cambiar: 0, borrar: 0 });
console.log('OK: prueba_contactos_sin_cambios');
