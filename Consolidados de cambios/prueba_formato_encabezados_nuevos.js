// Prueba de §PF731b: repararFormatoEncabezadosNuevos() (Base/src/14_Nuevos_RoyaleAPI.gs) deja las filas 2 y 3 de la cuadrícula de «Nuevos»
// EXACTAMENTE igual que el bucle por bloques de antes, pero con muchas menos llamadas a la hoja.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_formato_encabezados_nuevos.js". Sale con código 1 si algo falla.
// NO es una prueba en Apps Script real: la hoja es una simulación mínima (valores, formato y combinaciones de celdas).
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '14_Nuevos_RoyaleAPI.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}

// ---- Hoja simulada ----
function crearHoja(ultimaCol) {
  const celdas = new Map();      // 'f,c' -> { v, bg, fg, b, ha, va }
  const combinadas = [];         // { r, c, nr, nc }
  let llamadas = 0;
  const cel = (r, c) => { const k = r + ',' + c; if (!celdas.has(k)) celdas.set(k, { v: '', bg: null, fg: null, b: null, ha: null, va: null }); return celdas.get(k); };
  const cruza = (m, r, c, nr, nc) => m.r < r + nr && r < m.r + m.nr && m.c < c + nc && c < m.c + m.nc;
  function rango(r, c, nr, nc) {
    nr = nr || 1; nc = nc || 1;
    const cada = f => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) f(cel(r + i, c + j), i, j); };
    const R = {
      getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc,
      getValue() { llamadas++; return cel(r, c).v; },
      getValues() { llamadas++; const o = []; for (let i = 0; i < nr; i++) { const f = []; for (let j = 0; j < nc; j++) f.push(cel(r + i, c + j).v); o.push(f); } return o; },
      setValue(v) {
        llamadas++;
        const m = combinadas.find(x => x.r === r && x.c === c && x.nr === nr && x.nc === nc);
        if (m) cel(r, c).v = v; else cada(x => { x.v = v; });
        return R;
      },
      setValues(a) { llamadas++; cada((x, i, j) => { x.v = a[i][j]; }); return R; },
      setFormula(f) { return R.setValue(f); },
      breakApart() { llamadas++; for (let i = combinadas.length - 1; i >= 0; i--) if (cruza(combinadas[i], r, c, nr, nc)) combinadas.splice(i, 1); return R; },
      merge() { llamadas++; cada((x, i, j) => { if (i || j) x.v = ''; }); combinadas.push({ r, c, nr, nc }); return R; },
      getMergedRanges() { llamadas++; return combinadas.filter(m => cruza(m, r, c, nr, nc)).map(m => rango(m.r, m.c, m.nr, m.nc)); },
      setBackground(x) { llamadas++; cada(y => { y.bg = x; }); return R; },
      setFontColor(x) { llamadas++; cada(y => { y.fg = x; }); return R; },
      setFontWeight(x) { llamadas++; cada(y => { y.b = x; }); return R; },
      setHorizontalAlignment(x) { llamadas++; cada(y => { y.ha = x; }); return R; },
      setVerticalAlignment(x) { llamadas++; cada(y => { y.va = x; }); return R; },
      setBorder() { llamadas++; return R; }
    };
    return R;
  }
  return {
    celdas, combinadas, cel, get llamadas() { return llamadas; },
    getRange: rango, getLastColumn: () => ultimaCol, setFrozenRows() {}, setFrozenColumns() {}
  };
}

const CONST = { NUEVOS_FILA_FECHAS: 2, NUEVOS_FILA_HEADERS: 3, COL_INICIO_GRID_NUEVOS: 24, GRID_BLOQUE_ANCHO_NUEVOS: 4, COL_INICIO_SEMANA_ACTUAL_NUEVOS: 12, SEMANA_ACTUAL_ANCHO_NUEVOS: 12, GRID_WIDTH_NUEVOS: 20, NC_TOTAL_FIJAS: 11 };
let hojaActual = null;
const sandbox = Object.assign({
  Logger: { log() {} },
  SpreadsheetApp: { BorderStyle: { SOLID: 'SOLID' } },
  CFG: { SHEETS: { NUEVOS: 'Nuevos' }, COLORES: { HEADER_BG: '#2d1b4e', HEADER_FG: '#ffffff' }, NUEVOS_TITULO_FORMULA: '=A1' },
  _getSs: () => ({ getSheetByName: () => hojaActual }),
  _aplicarAnchoFijoSemanaActualNuevos() {}, _ajustarFiltroNuevos_() {}
}, CONST);
vm.createContext(sandbox);
vm.runInContext(extraer('repararFormatoEncabezadosNuevos'), sandbox);

// ---- Referencia: el bucle por bloques de antes (§PF731b), tal cual ----
function bucleAntiguo(sh, numBloques) {
  const bloqueHeaders = ['Clan', 'Ataques', 'Fame', 'Barcos'];
  const F = 2, H = 3, C0 = 24, W = 4, BG = '#2d1b4e', FG = '#ffffff';
  for (let b = 0; b < numBloques; b++) {
    const colBloque = C0 + b * W;
    const valorFechaActual = sh.getRange(F, colBloque).getValue();
    sh.getRange(F, colBloque, 1, W).breakApart();
    sh.getRange(F, colBloque, 1, W).merge().setValue(valorFechaActual).setBackground(BG).setFontColor(FG).setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle');
    sh.getRange(H, colBloque, 1, W).setValues([bloqueHeaders]).setBackground(BG).setFontColor(FG).setFontWeight('bold').setHorizontalAlignment('center');
  }
}

// ---- Escenarios ----
const NB = 76, ULT = 24 + NB * 4 - 1; // 327
const fecha = b => new Date(Date.UTC(2026, 11, 10 - b));
function sembrar(modo) {
  const sh = crearHoja(ULT);
  for (let b = 0; b < NB; b++) {
    const col = 24 + b * 4;
    sh.cel(2, col).v = fecha(b);
    if (modo !== 'sinCombinar') sh.combinadas.push({ r: 2, c: col, nr: 1, nc: 4 });
    sh.cel(3, col).v = 'basura'; // los encabezados de la fila 3 deben quedar reescritos
  }
  if (modo === 'celdasSueltas') { sh.combinadas.length = 0; sh.cel(2, 25).v = 'resto'; sh.cel(2, 30).v = 'resto'; }
  if (modo === 'combinacionAjena') { sh.combinadas.splice(5, 1); sh.combinadas.push({ r: 2, c: 24 + 5 * 4, nr: 1, nc: 2 }); sh.combinadas.push({ r: 2, c: 24 + 9 * 4 + 1, nr: 1, nc: 4 }); }
  if (modo === 'verticalAjena') { sh.combinadas.splice(7, 1); sh.combinadas.push({ r: 2, c: 24 + 7 * 4, nr: 2, nc: 4 }); }
  if (modo === 'combinadaDeMas') { sh.combinadas.push({ r: 2, c: 24, nr: 1, nc: 8 }); }
  return sh;
}
function estadoGrid(sh) {
  const o = [];
  for (let r = 2; r <= 3; r++) for (let c = 24; c <= ULT; c++) {
    const x = sh.cel(r, c);
    o.push([r, c, x.v instanceof Date ? x.v.toISOString() : x.v, x.bg, x.fg, x.b, x.ha, x.va].join('|'));
  }
  const m = sh.combinadas.filter(x => x.c >= 24 && x.r <= 3 && x.r + x.nr > 2).map(x => [x.r, x.c, x.nr, x.nc].join(',')).sort();
  return o.join('\n') + '\n#' + m.join(';');
}

const modos = ['yaCombinadas', 'sinCombinar', 'celdasSueltas', 'combinacionAjena', 'verticalAjena', 'combinadaDeMas'];
for (const modo of modos) {
  const nuevoSh = sembrar(modo), viejoSh = sembrar(modo);
  hojaActual = nuevoSh;
  const antes = nuevoSh.llamadas;
  sandbox.repararFormatoEncabezadosNuevos();
  const llamadasNuevo = nuevoSh.llamadas - antes;
  const a0 = viejoSh.llamadas;
  bucleAntiguo(viejoSh, NB);
  const llamadasViejo = viejoSh.llamadas - a0;
  assert.strictEqual(estadoGrid(nuevoSh), estadoGrid(viejoSh), 'el estado de las filas 2 y 3 difiere en el escenario «' + modo + '»');
  // La fila 3 queda con los 4 textos por bloque y la fila 2 con una combinación exacta por bloque (y ninguna otra en la cuadrícula).
  for (let b = 0; b < NB; b++) {
    assert.deepStrictEqual([0, 1, 2, 3].map(k => nuevoSh.cel(3, 24 + b * 4 + k).v), ['Clan', 'Ataques', 'Fame', 'Barcos']);
    assert.strictEqual(nuevoSh.cel(2, 24 + b * 4).v.toISOString(), fecha(b).toISOString(), 'la fecha del bloque ' + b + ' se conserva (' + modo + ')');
  }
  const enFila2 = nuevoSh.combinadas.filter(x => x.c >= 24 && x.r === 2);
  assert.strictEqual(enFila2.length, NB, 'una combinación por bloque (' + modo + ')');
  console.log('  ' + modo.padEnd(18) + 'llamadas a la hoja: antes ' + llamadasViejo + ', ahora ' + llamadasNuevo);
  assert.ok(llamadasNuevo < llamadasViejo / 3, 'debe usar mucho menos de la tercera parte de las llamadas (' + modo + ')');
  // Las secciones 1 a 4, 6, 7 y 8 de la función hacen unas 70 llamadas fijas; con las combinaciones ya hechas la cuadrícula suma ~20 más, sin importar cuántos bloques haya.
  if (modo === 'yaCombinadas') assert.ok(llamadasNuevo < 100, 'con las combinaciones ya hechas, las llamadas no dependen del número de bloques');
}

// Un solo bloque y ninguno: no falla.
for (const nb of [1, 0]) {
  const sh = crearHoja(24 + nb * 4 - 1);
  for (let b = 0; b < nb; b++) { sh.cel(2, 24 + b * 4).v = fecha(b); sh.combinadas.push({ r: 2, c: 24, nr: 1, nc: 4 }); }
  hojaActual = sh;
  sandbox.repararFormatoEncabezadosNuevos();
  if (nb === 1) assert.deepStrictEqual([0, 1, 2, 3].map(k => sh.cel(3, 24 + k).v), ['Clan', 'Ataques', 'Fame', 'Barcos']);
}
console.log('OK: prueba_formato_encabezados_nuevos');
