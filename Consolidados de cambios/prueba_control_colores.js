#!/usr/bin/env node
// prueba_control_colores.js — PF696: colores de Ataques, Medallas y Barcos de Control y Control_2.
// Uso, desde la raíz del repo:  node "Consolidados de cambios/prueba_control_colores.js"
'use strict';
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const ctx = vm.createContext({ Logger: { log() {} }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'x' }) } });
for (const f of fs.readdirSync('Base/src').filter((n) => n.endsWith('.gs')).sort()) vm.runInContext(fs.readFileSync('Base/src/' + f, 'utf8'), ctx, { filename: f });
const C = vm.runInContext('CFG.COLORES', ctx);
const bg = (c) => (c ? c.bg : null);
const fondos = (a) => Array.from(a, bg); // copia en este contexto, para deepStrictEqual
const cr = (o) => Object.assign({ ataquesOpc: 0, fameOpc: 0, exentos: 0 }, o);
const dia = (ata, bar, opc) => ({ ata, pun: ata === '' ? '' : ata * 200, bar, opc: !!opc });
const sem = (o) => Object.assign({ dias: null, ata: '', pun: '', bar: '', cr: cr(), terminada: true }, o);
const reglas = { minAsc: 2000, minDesc: 1600, maxBarcos: 0 };
const pintar = (semanas, r) => ctx._estilosFilaGuerraCR_(semanas, r || reglas);

// Días: 4 verde, 1 a 3 ámbar, 0 rojo, opcional gris; las medallas toman el color de los ataques.
let e = pintar([sem({ dias: [dia(4, 0), dia(2, 1), dia(0, 0), dia(0, 0, true)] })]);
assert.deepStrictEqual(fondos(e.ata).slice(0, 4), [C.ATAQUE_4, C.ATAQUE_1_3, C.ATAQUE_0, C.ATAQUE_OPC]);
assert.deepStrictEqual(fondos(e.pun).slice(0, 4), fondos(e.ata).slice(0, 4));
assert.deepStrictEqual(fondos(e.bar).slice(0, 4), [C.ATAQUE_OPC, C.BARCO_DIA_POS, C.ATAQUE_OPC, C.ATAQUE_OPC]);

// Total de ataques: azul al cumplir lo no exceptuado (16, 12 u 8).
const azul = (s) => bg(pintar([sem(s)]).ata[4]) === C.CUMPLE_MING_BG;
assert.ok(azul({ ata: 16 }));
assert.ok(!azul({ ata: 12 }));
assert.ok(azul({ ata: 12, cr: cr({ exentos: 4 }) }));
assert.ok(azul({ ata: 8, cr: cr({ exentos: 8 }) }));
assert.ok(!azul({ ata: 12, cr: cr({ exentos: 4, ataquesOpc: 4 }) }), 'lo hecho en el día exceptuado no cubre otro día');

// Total de medallas: Ascenso, Descenso y rebaja por día exceptuado.
const med = (s, r) => bg(pintar([sem(s)], r).pun[4]);
assert.strictEqual(med({ pun: 2000 }), C.CUMPLE_MING_BG);
assert.strictEqual(med({ pun: 1600 }), C.ATAQUE_1_3);
assert.strictEqual(med({ pun: 1550 }), C.ATAQUE_0);
assert.strictEqual(med({ pun: 1500, cr: cr({ exentos: 4 }) }), C.CUMPLE_MING_BG);
assert.strictEqual(med({ pun: 1800 }, { minAsc: 2000, minDesc: null, maxBarcos: 0 }), C.ATAQUE_0, 'sin Descenso no hay tramo medio');
assert.strictEqual(med({ pun: 300, terminada: false }), null, 'la semana en curso no sale en rojo');

// Barcos: semana y total de temporada contra el máximo semanal.
e = pintar([sem({ bar: 0 }), sem({ bar: 2 })]);
assert.deepStrictEqual([bg(e.bar[4]), bg(e.bar[9]), bg(e.bar[25])], [C.CUMPLE_MING_BG, C.BARCO_TOTAL_ROJO_BG, C.BARCO_TOTAL_ROJO_BG]);
e = pintar([sem({ bar: 2 })], { minAsc: 2000, minDesc: null, maxBarcos: 2 });
assert.deepStrictEqual([bg(e.bar[4]), bg(e.bar[25])], [C.CUMPLE_MING_BG, C.CUMPLE_MING_BG]);

// El Líder se mide como Colíder.
const fila = { porClan: vm.runInContext('CFG.TERNA_TAGS', ctx).map(() => ({ ataques: {}, minCR: { colider: { activo: true, qty: 2200 } } })) };
const tag = vm.runInContext('CFG.TERNA_TAGS[0]', ctx);
assert.strictEqual(ctx._minimosCRDeFila_(fila, tag, 'Líder', 1000).medallas, 2200);
assert.strictEqual(ctx._minimoDescensoCR_(fila, tag, 'Líder'), 2200);
assert.strictEqual(ctx._minimoDescensoCR_(fila, tag, 'Miembro'), null);

// Control y Control_2: los adaptadores devuelven los tres bloques con su ancho.
const ctxT = { temporada: 40, periodIndex: 40, sectionIndex: 5 };
const grid = new Array(105).fill(''); grid[0] = 4; grid[4] = 4;
assert.strictEqual(bg(ctx._estilosFilaControl_(grid, null, ctxT, null, reglas).ata[0]), C.ATAQUE_4);
const g2 = new Array(20).fill(''); g2[0] = 16;
assert.strictEqual(bg(ctx._estilosFilaControl2_(g2, null, ctxT, null, reglas).ata[4]), C.CUMPLE_MING_BG);
console.log('OK: prueba_control_colores');
