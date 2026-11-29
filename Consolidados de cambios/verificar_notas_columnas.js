#!/usr/bin/env node
// verificar_notas_columnas.js — comprueba que cada encabezado con una columna de datos tenga nota.
// PF591 A.2 (29-nov-2026). Uso, desde la raíz del repo:  node "Consolidados de cambios/verificar_notas_columnas.js" [--detalle]
//
// Carga todos los .gs de Base/src en un contexto de Node con Sheets simulado, ejecuta cada `_setup…(ss)` de
// 02_Setup_Hojas.gs, aplica las notas de `_definicionNotasColumnas_()` con `_aplicarNotasColumnasHoja_()` (el mismo código
// que corre en Apps Script) y lista, por hoja, los encabezados que se quedan sin nota. Cuenta también las notas que ya
// ponen los `_setup…` con setNote() suelto. Sale con código 1 si algún encabezado con datos queda sin nota o si una nota
// se omitió porque su encabezado no existe. No toca Drive ni Sheets reales y no escribe archivos.
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const RAIZ = process.cwd();
const DIR = path.join(RAIZ, 'Base', 'src');
const DETALLE = process.argv.includes('--detalle');
const avisos = []; // lo que _aplicarNotasColumnasHoja_() deja en el registro (encabezados que no coinciden)

// ---- Entorno simulado ----
function cualquiera() { const f = function () { return cualquiera(); };
  return new Proxy(f, { get: (t, p) => (p === Symbol.toPrimitive ? () => '' : p === 'then' ? undefined : p === 'length' ? 0 : cualquiera()), apply: () => cualquiera(), construct: () => cualquiera() }); }
const registro = {}; // nombre de hoja -> { datos: {fila:{col:valor}}, notas: {'f,c': texto} }
function rango(h, r, c, nr, nc) {
  const base = cualquiera();
  const ponerValores = (v) => { (v || []).forEach((fila, i) => (fila || []).forEach((x, j) => { (h.datos[r + i] = h.datos[r + i] || {})[c + j] = x; })); };
  return new Proxy(base, { get: (t, p) => {
    if (p === 'setValues') return (v) => { ponerValores(v); return rango(h, r, c, nr, nc); };
    if (p === 'setValue') return (v) => { ponerValores([[v]]); return rango(h, r, c, nr, nc); };
    if (p === 'setNote') return (n) => { h.notas[r + ',' + c] = n; return rango(h, r, c, nr, nc); };
    if (p === 'setNotes') return (n) => { (n || []).forEach((fila, i) => (fila || []).forEach((x, j) => { if (x) h.notas[(r + i) + ',' + (c + j)] = x; })); return rango(h, r, c, nr, nc); };
    if (p === 'getValues') return () => Array.from({ length: nr || 1 }, (_, i) => Array.from({ length: nc || 1 }, (_, j) => ((h.datos[r + i] || {})[c + j]) ?? ''));
    if (p === 'getValue') return () => ((h.datos[r] || {})[c]) ?? '';
    if (p === 'getNote') return () => h.notas[r + ',' + c] || '';
    if (p === 'getNotes') return () => Array.from({ length: nr || 1 }, (_, i) => Array.from({ length: nc || 1 }, (_, j) => h.notas[(r + i) + ',' + (c + j)] || ''));
    return t[p];
  } });
}
const hojas = {};
function hoja(nombre) {
  const h = (registro[nombre] = { datos: {}, notas: {} });
  return new Proxy(cualquiera(), { get: (t, p) => {
    if (p === 'getName') return () => nombre;
    if (p === 'getRange') return (r, c, nr, nc) => rango(h, r, c || 1, nr || 1, nc || 1);
    if (p === 'getLastRow') return () => 1;
    if (p === 'getLastColumn') return () => Math.max(1, ...Object.values(h.datos).flatMap((f) => Object.keys(f).map(Number)));
    if (p === 'getMaxColumns') return () => 200;
    if (p === 'getMaxRows') return () => 1000;
    return t[p];
  } });
}
const ss = new Proxy(cualquiera(), { get: (t, p) => {
  if (p === 'getSheetByName' || p === 'insertSheet') return (n) => (hojas[n] = hojas[n] || hoja(n));
  if (p === 'getSheets') return () => Object.values(hojas);
  return t[p];
} });
const ctx = { console, Logger: { log(m) { avisos.push(String(m)); } }, Math, Date, JSON, Object, Array, String, Number, RegExp, Error, Set, Map, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent };
['SpreadsheetApp', 'PropertiesService', 'Utilities', 'DriveApp', 'CacheService', 'LockService', 'ScriptApp', 'UrlFetchApp', 'Session', 'HtmlService', 'ContentService', 'DocumentApp', 'Browser'].forEach((n) => { ctx[n] = cualquiera(); });
vm.createContext(ctx);

const archivos = fs.readdirSync(DIR).filter((f) => f.endsWith('.gs')).sort();
const textos = {};
for (const f of archivos) {
  textos[f] = fs.readFileSync(path.join(DIR, f), 'utf8');
  try { vm.runInContext(textos[f], ctx, { filename: f }); } catch (e) { console.error('No cargó ' + f + ': ' + e.message); process.exit(1); }
}
const fnsSetup = Object.keys(ctx).filter((k) => /^_setup[A-Z]/.test(k));
for (const fn of fnsSetup) { try { ctx[fn](ss); } catch (e) { console.error(fn + ' falló: ' + e.message); process.exit(1); } }

// ---- Datos por hoja ----

avisos.length = 0;

const SHEETS = ctx.CFG.SHEETS;
const defs = ctx._definicionNotasColumnas_();
// Hojas que setupAllSheets() no crea o que ya no existen: no se pueden simular con _setup…
const NO_SIMULABLES = new Set(['Cards', 'Cards_2', 'Calendario', 'Nuevos']);
let faltan = 0, omitidas = 0, total = 0, conNota = 0;
const filasTotales = [];
for (const nombre of Object.values(SHEETS)) {
  if (NO_SIMULABLES.has(nombre) || !registro[nombre]) continue;
  const h = registro[nombre];
  const sh = hojas[nombre];
  const fila = ctx._filaEncabezadoNotas_(nombre);
  if (defs[nombre]) {
    avisos.length = 0;
    const r = ctx._aplicarNotasColumnasHoja_(sh, defs[nombre], fila);
    omitidas += r.omitidas;
    avisos.forEach((a) => console.log('  AVISO ' + nombre + ': ' + a));
  }
  const d = h.datos[fila] || {};
  const max = Math.max(0, ...Object.keys(d).map(Number));
  const sin = [];
  let hechas = 0;
  for (let c = 1; c <= max; c++) {
    const enc = String(d[c] ?? '').trim();
    if (enc === '') continue;
    total++;
    if (h.notas[fila + ',' + c]) { conNota++; hechas++; } else sin.push(c + ':' + enc);
  }
  faltan += sin.length;
  filasTotales.push('| ' + nombre + ' | ' + (hechas + sin.length) + ' | ' + hechas + ' | ' + sin.length + ' |');
  if (sin.length) console.log(nombre + ' (fila ' + fila + '): ' + sin.length + ' sin nota' + (DETALLE ? ' -> ' + sin.join(', ') : ''));
}
console.log('\n| Hoja | Encabezados | Con nota | Sin nota |\n|---|---|---|---|\n' + filasTotales.join('\n'));
console.log('\nTotal: ' + total + ' encabezados, ' + conNota + ' con nota, ' + faltan + ' sin nota, ' + omitidas + ' nota(s) omitida(s) por encabezado distinto.');
process.exit(faltan || omitidas ? 1 : 0);
