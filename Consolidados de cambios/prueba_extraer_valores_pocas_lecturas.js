// Prueba de §PF744 (12-dic-2026): _extraerValoresConLinksReales() da el mismo resultado que antes con muchas menos lecturas de la hoja.
// La versión anterior se reconstruye más abajo (una lectura por columna) y se compara con la actual sobre una hoja simulada.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_extraer_valores_pocas_lecturas.js". NO es una prueba en Apps Script real.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '05_Backup_CSV.gs'), 'utf8');
const i = src.indexOf('function _extraerValoresConLinksReales(');
const fn = src.slice(i, src.indexOf('\n}\n', i) + 3);

function hoja(filas, cols, contador) {
  const v = [], disp = [], rich = [], fm = [];
  const base = new Date(Date.UTC(2026, 11, 1));
  for (let r = 0; r < filas; r++) {
    v.push([]); disp.push([]); rich.push([]);
    for (let c = 0; c < cols; c++) {
      let val, d, url = '';
      if (r === 0) { val = 'H' + c; d = val; }
      else if (c === 1) { val = new Date(base.getTime() + r * 3600e3); d = 'fecha'; }
      else if (c === 3 || c === 5) { val = r * 1000 + c; d = String(val).replace(/(\d)(?=(\d{3})+$)/, '$1,'); }
      else if (c === 2 || c === 4 || c === 6) { val = 'x' + r; d = val; url = 'https://e.com/' + c + '/' + r; }
      else if (c === 7) { val = 1.5 * r; d = String(val); }
      else { val = 't' + r + c; d = val; }
      v[r].push(val); disp[r].push(d); rich[r].push({ getLinkUrl: () => { contador.l = (contador.l || 0) + 1; return url; } });
    }
  }
  for (let c = 0; c < cols; c++) fm.push(c === 3 || c === 5 ? '#,##0' : 'General');
  const sl = (m, r, c, nr, nc) => m.slice(r - 1, r - 1 + nr).map((f) => f.slice(c - 1, c - 1 + nc));
  return {
    getRange: (r, c, nr, nc) => { contador.n++; return {
      getValues: () => sl(v, r, c, nr, nc), getDisplayValues: () => sl(disp, r, c, nr, nc),
      getRichTextValues: () => sl(rich, r, c, nr, nc), getNumberFormats: () => [fm.slice(c - 1, c - 1 + nc)] }; }
  };
}
function correr(codigo, filas, cols, minutos) {
  const cont = { n: 0 };
  const sb = { _formatFechaCanonica: (d, h) => d.toISOString() + (h ? 'h' : ''), _combinarHeaderDosFilas: () => [], Date, isNaN, String, Math };
  vm.createContext(sb); vm.runInContext(codigo, sb);
  const out = sb._extraerValoresConLinksReales(hoja(filas + 1, cols, cont), filas + 1, cols, 2, null, 1, minutos);
  return { out: JSON.stringify(out), n: cont.n, l: cont.l || 0 };
}
// Versión anterior reconstruida: una lectura por columna (el patrón que se reemplazó).
const antes = fn
  .replace(/var colsConEnlace[\s\S]*?\n  \/\/ FASE 1/, `for (var c = 0; c < numCols; c++) { var tiene = false; for (var rm = 0; rm < TAM_MUESTRA; rm++) { if (richMuestra[rm][c].getLinkUrl()) { tiene = true; break; } } if (!tiene) continue; var richCol = sh.getRange(primeraFilaDatos, c + 1, filasDatos, 1).getRichTextValues(); for (var r2 = 0; r2 < richCol.length; r2++) { valores[r2 + 1][c] = richCol[r2][0].getLinkUrl() || ''; } }\n  // FASE 1`)
  .replace('bloqueDeValores_().map(function (fila) { return [fila[cf]]; })', 'sh.getRange(primeraFilaDatos, cf + 1, filasDatos, 1).getValues()')
  .replace('bloqueDeValores_().map(function (fila) { return [fila[cm]]; })', 'sh.getRange(primeraFilaDatos, cm + 1, filasDatos, 1).getValues()')
  .replace('bloqueDeValores_().map(function (fila) { return [fila[cs]]; })', 'sh.getRange(primeraFilaDatos, cs + 1, filasDatos, 1).getValues()');
assert.notStrictEqual(antes, fn);
for (const [filas, cols, min] of [[108, 12, null], [1080, 25, null], [400, 12, { 8: true }], [5, 12, null]]) {
  const a = correr(antes, filas, cols, min), b = correr(fn, filas, cols, min);
  assert.strictEqual(b.out, a.out, 'distinto resultado con ' + filas + ' filas');
  assert.ok(b.n <= a.n, 'no debe leer más');
  console.log(filas + ' filas x ' + cols + ' col.: ' + a.n + ' lecturas antes, ' + b.n + ' ahora');
  // §PF765 (H-033): las celdas sin texto visible o solo con números no se preguntan por su enlace (cada getLinkUrl es una llamada al servicio).
  assert.ok(b.l <= a.l, 'no debe preguntar más enlaces');
  if (filas >= 108) assert.ok(b.l < a.l, 'debe preguntar menos enlaces (' + b.l + ' contra ' + a.l + ')');
  console.log('   getLinkUrl: ' + a.l + ' antes, ' + b.l + ' ahora');
}
console.log('OK: prueba_extraer_valores_pocas_lecturas.js');
