#!/usr/bin/env node
// generar_hojas.js — escribe `Hojas.md` (raíz del repo) con el catálogo de hojas de Base y un
// `hojas/<hoja>/README.md` por cada hoja de `CFG.SHEETS`.
// PF591 A.1 (29-nov-2026) y PF598 punto 2 (30-nov-2026). Uso, desde la raíz del repo:  node "Consolidados de cambios/generar_hojas.js"
//
// Cómo obtiene los encabezados: carga todos los .gs de Base/src en un contexto de Node, simula Sheets
// (los rangos solo registran lo que se escribe) y ejecuta cada función `_setup…(ss)` de 02_Setup_Hojas.gs.
// No lee el código con expresiones regulares para los encabezados porque varias columnas se agregan en
// ejecución (p. ej. Historial_A/D tiene 24 columnas reales y 18 en el literal). No toca Drive ni Sheets reales
// y no escribe nada fuera de `Hojas.md` y de la carpeta `hojas/` (esta se vacía y se vuelve a crear en cada corrida,
// así no quedan README de hojas que ya no existen). En los nombres de carpeta, `/` pasa a `-` y se quitan las tildes
// (`Historial_A/D` -> `Historial_A-D`, `Índice` -> `Indice`), igual que en los respaldos `Backup_Historial_A-D.csv`.
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');

const RAIZ = process.cwd();
const DIR = path.join(RAIZ, 'Base', 'src');
const SALIDA = path.join(RAIZ, 'Hojas.md');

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
const ctx = { console, Logger: { log() {} }, Math, Date, JSON, Object, Array, String, Number, RegExp, Error, Set, Map, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent };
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
const SHEETS = ctx.CFG.SHEETS; // clave -> nombre
const setupDe = {}; // nombre de hoja -> función _setup que la creó
const archivoDe = {}; // función _setup -> archivo .gs donde está
for (const fn of fnsSetup) {
  for (const f of archivos) {
    const m = textos[f].match(new RegExp('function ' + fn + '\\(ss\\) \\{([\\s\\S]*?)\\n\\}\\n'));
    const k = m && m[1].match(/CFG\.SHEETS\.([A-Z_0-9]+)/);
    if (k) { setupDe[SHEETS[k[1]]] = fn; archivoDe[fn] = f; break; }
  }
}
const defsNotas = ctx._definicionNotasColumnas_();
// Fila donde está la fila de encabezados con una columna por dato (las demás hojas usan la fila 1).
const FILA_HOJA = { T_Lista: 2, S_Lista: 2, CR_Lista: 3, Control: 3, T_Control: 3 };
const SIN_ENCABEZADO = new Set(['Calendario']);
const fila = (nombre, n) => { const d = (registro[nombre] || { datos: {} }).datos[n] || {}; const max = Math.max(0, ...Object.keys(d).map(Number)); return Array.from({ length: max }, (_, i) => d[i + 1] ?? ''); };
function usos(clave) {
  const re = new RegExp('CFG\\.SHEETS\\.' + clave + '\\b', 'g'); const out = [];
  for (const f of archivos) { const n = (textos[f].match(re) || []).length; if (n) out.push([f, n]); }
  return out.sort((a, b) => b[1] - a[1]);
}
const hoy = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date()).replace(/\./g, '').replace(/ /g, '-').replace(/-de-/g, '-');

const L = [];
L.push('# Hojas del spreadsheet de `Base`', '',
  '> **Generado, no se edita a mano.** Para regenerarlo, desde la raíz del repo: `node "Consolidados de cambios/generar_hojas.js"`. Última generación: ' + hoy + ' (Lima).', '',
  'Las columnas salen de **ejecutar** las funciones `_setup…` de `Base/src/02_Setup_Hojas.gs` en Node con Sheets simulado, no de leer el texto del código: varias columnas se agregan en ejecución. Se contrastó con los respaldos `Datos descargados/CSV/Hojas/Backup_*.csv`: `Guerra` (25), `Guerra_Logs` (27), `Historial_A/D` (24) e `Historial_I/S` (12) coinciden nombre por nombre. Los respaldos de `Directorio` e `Inactivos` traen más columnas (44 y 45) que la hoja (29): son otro formato de respaldo, no la hoja.', '',
  'Esto describe **la estructura** de cada hoja. Cómo funciona cada una y por qué se decidió así está en [`Contexto_Base_Web.md`](Contexto_Base_Web.md); el bloque `§02B…` que cita cada `_setup…` en el código se resuelve con su «Mapa de bloques por .gs».', '');

const filas = [];
const secciones = [];
for (const [clave, nombre] of Object.entries(SHEETS)) {
  const fn = setupDe[nombre];
  const usosHoja = usos(clave).slice(0, 6).map(([f, n]) => '`' + f + '` (' + n + ')').join(', ') || 'ninguno';
  let titulo = '### `' + nombre + '`', cuerpo = [];
  if (nombre === 'Cards' || nombre === 'Cards_2') {
    cuerpo.push('- **Ya no existe como hoja.** `setupAllSheets()` dejó de crearla el 06-ago-2026 (`§02B007`); queda solo la constante `CFG.SHEETS.' + clave + '`.');
    secciones.push([titulo, cuerpo, nombre, clave]); filas.push('| `' + nombre + '` | — | — | no existe |'); continue;
  }
  if (nombre === 'Nuevos') {
    const nc = ctx.NC, tot = ctx.NC_TOTAL_FIJAS, nn = (defsNotas[nombre] || []).length;
    cuerpo.push('- **La crea:** `_restaurarNuevosSiNoExiste()` (`14_Nuevos_RoyaleAPI.gs`); no la crea `setupAllSheets()`.',
      '- **Estructura:** título en las filas 1 y 2; las fechas de cada bloque en la fila 2, los encabezados en la fila 3 y los datos desde la fila 4. **' + tot + ' columnas fijas** (nombres de las constantes de `NC`, en ese orden): ' + Object.keys(nc).map((k) => '`' + k + '`').join(', ') + '. Después, el bloque «Semana actual» (' + ctx.SEMANA_ACTUAL_ANCHO_NUEVOS + ' columnas: Ataques, Puntaje y Barcos por J, V, S y D) desde la columna ' + ctx.COL_INICIO_SEMANA_ACTUAL_NUEVOS + ', y hasta ' + ctx.GRID_NUM_BLOQUES_NUEVOS + ' bloques de fecha de ' + ctx.GRID_BLOQUE_ANCHO_NUEVOS + ' columnas (Clan, Ataques, Fame, Barcos) desde la columna ' + ctx.COL_INICIO_GRID_NUEVOS + '.',
      '- **Notas de columna:** ' + nn + ' definidas en `_definicionNotasColumnas_()`.',
      '- **Archivos que la usan** (menciones de `CFG.SHEETS.' + clave + '`): ' + usosHoja + '.');
    secciones.push([titulo, cuerpo, nombre, clave]); filas.push('| `Nuevos` | ' + tot + ' fijas + grid | ' + nn + ' | `_restaurarNuevosSiNoExiste` |'); continue;
  }
  if (!fn) { cuerpo.push('- Sin función `_setup…` en `02_Setup_Hojas.gs`. Archivos que la usan: ' + usosHoja + '.'); secciones.push([titulo, cuerpo, nombre, clave]); filas.push('| `' + nombre + '` | ? | ? | — |'); continue; }
  const h = registro[nombre];
  const nNotas = Object.keys(h.notas).filter((k) => Number(k.split(',')[0]) <= 3).length;
  cuerpo.push('- **La crea:** `' + fn + '()` (`' + archivoDe[fn] + '`).');
  let total = 0;
  if (SIN_ENCABEZADO.has(nombre)) {
    cuerpo.push('- **Estructura:** cuadrícula de calendario sin fila de encabezados; el título «Calendario de temporada» va combinado en `B2:J2`.');
  } else {
    const nf = FILA_HOJA[nombre] || 1; const enc = fila(nombre, nf); total = enc.length;
    if (nombre === 'Control') {
      const fijas = enc.slice(0, 16), cola = enc.slice(-2);
      cuerpo.push('- **Estructura:** encabezados en la fila 3 (' + total + ' columnas). **' + fijas.length + ' fijas:** ' + fijas.map((x) => '`' + x + '`').join(', ') + '. Después, un grid por métrica (' + ctx.CONTROL_METRICAS.map((m) => m.nombre + (m.extras.length ? ' + ' + m.extras.join('/') : '')).join('; ') + '), cada una con los días J, V, S y D de cinco semanas (`Tₛ1` a `Tₛ5`); y al final ' + cola.map((x) => '`' + x + '`').join(' y ') + '.');
    } else if (nombre === 'T_Control') {
      cuerpo.push('- **Estructura:** encabezados en la fila 3 (' + total + ' columnas): ' + enc.map((x) => '`' + x + '`').join(', ') + '. Las filas 1 y 2 llevan la supercategoría «Torneos» y las categorías `T_<temporada>`; esta función no las escribe (detalle: `§02B085`).');
    } else if (nf === 1 && !FILA_HOJA[nombre]) {
      cuerpo.push('- **Encabezados** (fila 1, ' + total + ' columnas): ' + enc.map((x) => '`' + x + '`').join(', ') + '.');
    } else {
      const grupos = []; const sup = fila(nombre, 1);
      sup.forEach((x, i) => { if (x) grupos.push([x, i]); });
      const rotulos = grupos.map(([x, i], k) => '«' + x + '» (' + ((k + 1 < grupos.length ? grupos[k + 1][1] : total) - i) + ' columnas)');
      cuerpo.push('- **Estructura:** encabezados en ' + (nf === 1 ? 'la fila 1' : 'las filas 1 a ' + nf) + ' (' + total + ' columnas), con los grupos ' + (rotulos.join(', ') || '—') + '. **Columnas** (fila ' + nf + '): ' + enc.map((x) => '`' + x + '`').join(', ') + '. Los grupos con subencabezados repiten `C1` a `C4` (una por cada categoría).' + (nombre === 'CR_Lista' ? ' En `Min_CR` y `Ataques`, la fila 2 separa por rango: ' + [...new Set(fila(nombre, 2).filter(Boolean))].map((x) => '«' + x + '»').join(', ') + '.' : ''));
    }
  }
  cuerpo.push('- **Notas de columna** (en los encabezados): ' + (nNotas ? nNotas + (total ? ' de ' + total + ' columnas' : '') : 'ninguna') + '.',
    '- **Archivos que la usan** (menciones de `CFG.SHEETS.' + clave + '`; entre paréntesis, cuántas): ' + usosHoja + '.');
  secciones.push([titulo, cuerpo, nombre, clave]);
  filas.push('| `' + nombre + '` | ' + (total || '—') + ' | ' + nNotas + ' | `' + fn + '` |');
}
const slug = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\//g, '-');
L.push('## Resumen', '', '| Hoja | Columnas | Con nota | La crea | README |', '|---|---|---|---|---|', ...filas.map((r, i) => r + ' [`hojas/' + slug(secciones[i][2]) + '/`](hojas/' + slug(secciones[i][2]) + '/README.md) |'), '',
  '«Con nota» cuenta las notas de columna de los encabezados que deja `setupAllSheets()` (en `Nuevos`, las definidas para esa hoja, porque `setupAllSheets()` no la crea). `Directorio`, `Pendientes`, `Historial_A/D`, `Mensajes`, `Nuevos` y `Control` las ponen por el mecanismo de `_definicionNotasColumnas_()` (que no pisa las que alguien escribió a mano); el resto de hojas con nota usa `setNote()` suelto en su `_setup…`.', '',
  '**Cada hoja tiene además su propio README en `hojas/<hoja>/README.md`** (enlazado en la tabla; en el nombre de la carpeta `/` pasa a `-`).', '',
  '## Una sección por hoja', '');
for (const [t, c] of secciones) L.push(t, '', ...c, '');
fs.writeFileSync(SALIDA, L.join('\n').replace(/\n+$/, '\n'));

// ---- Un README por hoja (hojas/<hoja>/README.md) ----
const DIR_HOJAS = path.join(RAIZ, 'hojas');
fs.rmSync(DIR_HOJAS, { recursive: true, force: true });
const DIR_RESPALDOS = path.join(RAIZ, 'Datos descargados', 'CSV', 'Hojas');
secciones.forEach(([t, c, nombre, clave], i) => {
  const celdas = filas[i].split('|').slice(1, -1).map((x) => x.trim());
  const [, cols, notas, crea] = celdas;
  const existe = !/^(Cards|Cards_2)$/.test(nombre);
  const carpeta = slug(nombre);
  const respaldo = 'Backup_' + carpeta + '.csv';
  const hayRespaldo = fs.existsSync(path.join(DIR_RESPALDOS, respaldo));
  const fn = (crea || '').replace(/`/g, '');
  const archivoSetup = archivoDe[fn] || (nombre === 'Nuevos' ? '14_Nuevos_RoyaleAPI.gs' : null);
  const R = ['# Hoja `' + nombre + '`', '',
    '> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: ' + hoy + ' (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).', ''];
  if (!existe) R.push('Esta hoja **ya no existe**: solo queda la constante `CFG.SHEETS.' + clave + '` en el código.', '');
  else {
    R.push('| Dato | Valor |', '|---|---|',
      '| Nombre en el spreadsheet | `' + nombre + '` |',
      '| Clave en el código | `CFG.SHEETS.' + clave + '` |',
      '| Columnas | ' + cols + ' |',
      '| Columnas con nota | ' + notas + ' |',
      '| La crea | ' + (crea || '—') + (archivoSetup ? ' en [`' + archivoSetup + '`](../../Base/src/' + archivoSetup + ')' : '') + ' |',
      '| Respaldo CSV en el repo | ' + (hayRespaldo ? '[`' + respaldo + '`](../../Datos%20descargados/CSV/Hojas/' + respaldo + ')' : 'no hay copia en `Datos descargados/CSV/Hojas/`') + ' |', '');
  }
  R.push('## Estructura', '', ...c, '',
    '## Dónde está el detalle', '',
    '- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `' + nombre + '`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».',
    '- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).',
    '- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `' + nombre + '`.', '');
  fs.mkdirSync(path.join(DIR_HOJAS, carpeta), { recursive: true });
  fs.writeFileSync(path.join(DIR_HOJAS, carpeta, 'README.md'), R.join('\n').replace(/\n+$/, '\n'));
});
console.log('Escribí ' + path.relative(RAIZ, SALIDA) + ' y ' + secciones.length + ' README en hojas/.');
