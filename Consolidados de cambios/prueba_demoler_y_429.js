#!/usr/bin/env node
// prueba_demoler_y_429.js — PF757: confirmación y candado al demoler, y tope de espera ante un 429.
// Uso, desde la raíz del repo:  node "Consolidados de cambios/prueba_demoler_y_429.js"
'use strict';
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const ctx = vm.createContext({ Logger: { log() {} }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'x' }) } });
for (const f of fs.readdirSync('Base/src').filter((n) => n.endsWith('.gs')).sort()) {
  vm.runInContext(fs.readFileSync('Base/src/' + f, 'utf8'), ctx, { filename: f });
}
let borradas = 0, liberado = 0, libre = true, boton = 'OK', texto = 'BORRAR';
ctx.SpreadsheetApp = { getUi: () => ({ ButtonSet: {}, Button: { OK: 'OK' }, prompt: () => ({ getSelectedButton: () => boton, getResponseText: () => texto }) }) };
ctx._demolerHojas_ = () => { borradas++; };
ctx._adquirirLockEjecucion = () => libre;
ctx._liberarLockEjecucion = () => { liberado++; };
texto = 'si'; ctx.demolerTodoElSpreadsheet();
texto = 'BORRAR'; boton = 'CANCEL'; ctx.demolerTodoElSpreadsheet();
boton = 'OK'; libre = false; ctx.demolerTodoElSpreadsheet();
assert.strictEqual(borradas, 0);
libre = true; ctx.demolerTodoElSpreadsheet();
assert.deepStrictEqual([borradas, liberado], [1, 1]);

let esperas = [], retry = '600';
ctx.Utilities = { sleep: (ms) => esperas.push(ms) };
ctx.UrlFetchApp = { fetch: () => ({ getResponseCode: () => 429, getContentText: () => '', getHeaders: () => ({ 'Retry-After': retry }) }) };
assert.strictEqual(ctx._apiGet('/x'), null);
assert.strictEqual(esperas.length, 0, 'una espera larga no se cumple');
assert.strictEqual(vm.runInContext('API_ULTIMO_HTTP_CODE', ctx), 429);
retry = '1'; ctx._apiGet('/x');
assert.ok(esperas.length > 0 && esperas.every((ms) => ms <= 60000), 'una espera corta sí se reintenta');
console.log('OK: prueba_demoler_y_429');
