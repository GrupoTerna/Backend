// PF815: el resumen de propiedades agrupa sin mostrar celulares ni valores. Uso: node "Consolidados de cambios/prueba_resumen_propiedades.js"
const fs = require('fs'), assert = require('assert'), vm = require('vm');
const ctx = { Utilities: { newBlob: s => ({ getBytes: () => Buffer.from(s) }) } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('Base/src/64_Diagnostico_Propiedades.gs', 'utf8'), ctx);
const t = ctx._resumenPropiedades_({ 'bot_estado_51999888777': 'secreto', 'bot_estado_51911222333': 'x', 'OTRA_999888777': 'y'.repeat(450000) }).join('\n');
assert.ok(/AVISO/.test(t) && /2 clave\(s\) · bot_estado_\*/.test(t) && /OTRA_N/.test(t));
assert.ok(!/999888777|secreto|yyy/.test(t));
console.log('OK');
