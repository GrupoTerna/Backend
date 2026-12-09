// §PF714: códigos de color de Valores semanales de la web. Uso: node "Consolidados de cambios/prueba_colores_semanales_web.js"
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const leer = (f) => fs.readFileSync(__dirname + '/../Base/src/' + f, 'utf8');
const extraer = (src, n) => { const i = src.indexOf('\nfunction ' + n + '('); assert.ok(i >= 0, n); return src.slice(i, src.indexOf('\n}', i) + 2); };
const sb = { CFG: { TERNA_TAGS: ['#C1'], COLORES: { CUMPLE_MING_BG: 'azul', CUMPLE_MING_FG: 'blanco', ATAQUE_1_3: 'ambar', ATAQUE_0: 'rojo', BARCO_TOTAL_ROJO_BG: 'rojo', ATAQUE_4: 'v', ATAQUE_OPC: 'g', BARCO_DIA_POS: 'n' } } };
vm.createContext(sb);
const c22 = leer('22_ControlCalendario.gs'), c38 = leer('38_Web_Endpoints.gs');
['_rolKeyColorCR_', '_minimosCRDeFila_', '_minimoDescensoCR_', '_maxBarcosHojas_', '_estilosFilaGuerraCR_'].forEach((n) => vm.runInContext(extraer(c22, n), sb));
vm.runInContext(extraer(c38, '_coloresSemanalesWeb_'), sb);
const req = (qty) => ({ miembro: { activo: true, qty } });
const filas = { filaAsc: { porClan: [{ ataques: req(16), minCR: req(2500) }], barcos: { activo: true, qty: 0 } }, filaDesc: { porClan: [{ minCR: req(2000) }] } };
const sem = (ata, pun, bar) => ({ ata, pun, bar, dias: [], terminada: true, cr: { ataquesOpc: 0, fameOpc: 0, exentos: 0 } });
const r = sb._coloresSemanalesWeb_([sem(16, 2600, 0), sem(12, 2100, 1), sem(0, 100, 0)], 4, filas, '#C1', 'Miembro', 1600);
assert.strictEqual(r.ataques.join('|'), 'a|||');
assert.strictEqual(r.puntaje.join('|'), 'a|m|r|');
assert.strictEqual(r.barcos.join('|'), 'a|r|a|');
assert.strictEqual(r.barcosTotal, 'r');
assert.strictEqual(sb._coloresSemanalesWeb_([sem(16, 2600, 0)], 4, filas, '#C1', '', 1600).puntaje, null);
console.log('OK: prueba_colores_semanales_web.js (PF714)');
