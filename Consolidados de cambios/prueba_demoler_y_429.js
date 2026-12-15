#!/usr/bin/env node
// prueba_demoler_y_429.js — PF757/PF758: confirmación en dos pasos sin interfaz y candado al demoler, y tope de espera ante un 429.
// Uso, desde la raíz del repo:  node "Consolidados de cambios/prueba_demoler_y_429.js"
'use strict';
const fs = require('fs'), vm = require('vm'), assert = require('assert');
let props = {}, borradas = 0, liberado = 0, libre = true, ahora = 1000000, ui = 0;
const ctx = vm.createContext({
  Logger: { log() {} },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: (k) => (k in props ? props[k] : (k === 'DEMOLER_PEDIDO_TS' ? null : 'x')),
    setProperty: (k, v) => { props[k] = v; },
    deleteProperty: (k) => { delete props[k]; } }) },
  Date: { now: () => ahora },
});
for (const f of fs.readdirSync('Base/src').filter((n) => n.endsWith('.gs')).sort()) {
  vm.runInContext(fs.readFileSync('Base/src/' + f, 'utf8'), ctx, { filename: f });
}
// Regla 1 de Reglas Globales: sin interfaz. Si algo llama a getUi(), la prueba falla.
ctx.SpreadsheetApp = { getUi: () => { ui++; throw new Error('getUi prohibido'); } };
ctx._demolerHojas_ = () => { borradas++; };
ctx._adquirirLockEjecucion = () => libre;
ctx._liberarLockEjecucion = () => { liberado++; };
// Sin solicitud previa: no borra.
ctx.confirmarDemolerTodoElSpreadsheet();
// El primer paso solo deja la solicitud: no borra.
ctx.demolerTodoElSpreadsheet();
assert.strictEqual(borradas, 0);
// Solicitud vencida (más de 5 minutos): no borra y la consume.
ahora += 6 * 60 * 1000; ctx.confirmarDemolerTodoElSpreadsheet();
assert.strictEqual(borradas, 0);
assert.ok(!('DEMOLER_PEDIDO_TS' in props));
// Solicitud vigente pero con otra ejecución en curso: no borra.
ctx.demolerTodoElSpreadsheet(); libre = false; ctx.confirmarDemolerTodoElSpreadsheet();
assert.strictEqual(borradas, 0);
// Solicitud vigente y candado libre: borra una vez y libera el candado; no sirve una segunda vez.
libre = true; ctx.demolerTodoElSpreadsheet(); ctx.confirmarDemolerTodoElSpreadsheet(); ctx.confirmarDemolerTodoElSpreadsheet();
assert.deepStrictEqual([borradas, liberado, ui], [1, 1, 0]);

let esperas = [], retry = '600';
ctx.Utilities = { sleep: (ms) => esperas.push(ms) };
ctx.UrlFetchApp = { fetch: () => ({ getResponseCode: () => 429, getContentText: () => '', getHeaders: () => ({ 'Retry-After': retry }) }) };
assert.strictEqual(ctx._apiGet('/x'), null);
assert.strictEqual(esperas.length, 0, 'una espera larga no se cumple');
assert.strictEqual(vm.runInContext('API_ULTIMO_HTTP_CODE', ctx), 429);
retry = '1'; ctx._apiGet('/x');
assert.ok(esperas.length > 0 && esperas.every((ms) => ms <= 60000), 'una espera corta sí se reintenta');
console.log('OK: prueba_demoler_y_429');
