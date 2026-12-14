#!/usr/bin/env node
// prueba_justificaciones.js — PF700: detección de faltas, efecto de un día justificado y cuentas de Control (62 y 22).
// Uso, desde la raíz del repo:  node "Consolidados de cambios/prueba_justificaciones.js"
'use strict';
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const ctx = vm.createContext({ Logger: { log() {} }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'x' }) } });
for (const f of fs.readdirSync('Base/src').filter((n) => n.endsWith('.gs')).sort()) {
  vm.runInContext(fs.readFileSync('Base/src/' + f, 'utf8'), ctx, { filename: f });
}
const g = (c) => vm.runInContext(c, ctx);
const dia = (ataques, extra) => Object.assign({ ataques, fameAcum: 0, barcos: 0, puntaje: ataques * 200 }, extra);
const semana = (v) => v.reduce((o, a, d) => (a === null ? o : Object.assign(o, { ['dia_' + d]: typeof a === 'number' ? dia(a) : a })), {});
const info = (mapa) => {
  const r = {};
  for (const t in mapa) { r[t] = {}; for (const s in mapa[t]) for (let d = 0; d < 4; d++) if (mapa[t][s]['dia_' + d]) r[t][s * 7 + 3 + d] = { clanTag: '#C', nombre: t }; }
  return r;
};
const detectar = (mapa, hasta, opc) => JSON.parse(JSON.stringify(ctx._juDetectarFaltas_(mapa, info(mapa), hasta, opc || (() => false))))
  .map((f) => [f.tag, f.sIdx, f.d, f.ataques].join(' ')).sort();

const mapa = {
  '#COMPLETO': { 0: semana([4, 4, 4, 4]) },
  '#FALLA': { 0: semana([4, 2, 4, 4]) },
  '#SALIO': { 0: semana([4, null, 4, 4]) },                  // salió un día y volvió
  '#NUEVO': { 0: semana([null, null, 4, 4]) },               // entró a mitad de semana: no es falta
  '#OPC': { 0: semana([4, 4, 4, dia(0, { opcional: true })]) },
  '#RECON': { 0: semana([4, 4, 4, dia(0, { soloReconstruido: true })]) },
};
assert.deepStrictEqual(detectar(mapa, 7), ['#FALLA 0 1 2', '#SALIO 0 1 ']);
assert.deepStrictEqual(detectar(mapa, 4), [], 'el día en curso no cuenta');

// Efecto: solo ese día queda opcional; un día sin fila se agrega; sin datos esa semana no se agrega nada.
g("_JU_MEMO_ = { dias: { '40': { '#FALLA': [{ sIdx: 0, d: 1, clanTag: '#C' }], '#SALIO': [{ sIdx: 0, d: 1, clanTag: '#C' }, { sIdx: 3, d: 0, clanTag: '#C' }] } }, sinCelular: { '#FALLA': true } }");
ctx._juAplicarJustificados_(mapa, 40);
assert.strictEqual(mapa['#FALLA'][0].dia_1.opcional, true);
assert.ok(!mapa['#FALLA'][0].dia_0.opcional && !mapa['#FALLA'][0].dia_2.opcional, 'no alcanza a otros días');
assert.strictEqual(mapa['#SALIO'][0].dia_1.sinFila, true);
assert.strictEqual(mapa['#SALIO'][3], undefined);
const otro = { '#SALIO': { 0: semana([4, null, 4, 4]) } };
ctx._juAplicarJustificados_(otro, 40, '#OTRO');
assert.strictEqual(otro['#SALIO'][0].dia_1, undefined, 'mapa de otro clan: no se agrega el día');
assert.strictEqual(ctx._juNoPedirCelular_('#falla'), true);
assert.strictEqual(ctx._juEsJustificado_('falla', 40, 4), true);
assert.strictEqual(ctx._juEsJustificado_('#FALLA', 40, 5), false);

// Control: el día justificado aporta sus 4 exentos y no cubre lo que falte en otros días.
const s = ctx._semanaCR_(mapa['#FALLA'][0], false);
assert.deepStrictEqual([s.ataques, s.ataquesOpc, s.exentos, s.fameOpc], [14, 2, 4, 400]);

// Índice de decisiones: solo cuenta «Justificado».
const fila = (tipo, tag, dec) => [1, tipo, tag, '', '', '#C', 40, 2, 'Sábado', '', 0, dec, '', '', ''];
const idx = ctx._juIndexarDecisiones_([fila('Falta', '#A', 'Justificado'), fila('Falta', '#B', 'Incumplimiento'), fila('Sin celular', '#C', 'Justificado')]);
assert.deepStrictEqual(Object.keys(idx.dias['40']), ['#A']);
assert.deepStrictEqual(Object.keys(idx.sinCelular), ['#C']);
console.log('OK: prueba_justificaciones');

// §PF754: al reescribir la hoja, un texto que empieza con = + - @ sigue siendo texto.
{
  let escrito = null;
  const rango = { setValues(v) { escrito = v; }, setNumberFormat() {}, clearContent() {} };
  ctx.applyBorderCenter = () => {};
  ctx._setupJustificaciones = () => {};
  const col = g('[JU.NOMBRE - 1, JU.MOTIVO - 1, JU.DECIDIDO_POR - 1, JU.TEMPORADA - 1]');
  const fila = new Array(g('JU_TOTAL_COLS')).fill('');
  fila[col[0]] = '=Rey='; fila[col[1]] = '- viaje'; fila[col[2]] = 'Ana'; fila[col[3]] = 40;
  ctx._juEscribirFilas_({ getMaxRows: () => 100, getLastRow: () => 1, getRange: () => rango, getParent: () => null }, [fila]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(col.map((c) => escrito[0][c]))), ["'=Rey=", "'- viaje", 'Ana', 40]);
  assert.strictEqual(fila[col[1]], '- viaje', 'no cambia la fila en memoria');
  console.log('OK PF754: texto que parece fórmula');
}
