// Prueba de §PF745 (12-dic-2026): el estilo de la tabla de los Docs «No calificados» sale en UNA solicitud a la API de Docs y, si falla, devuelve false (el llamador vuelve al método celda por celda).
// Comprueba la ESTRUCTURA de las solicitudes y los caminos de error con un documento simulado; que Google acepte las solicitudes y que el Doc se vea igual solo se sabe en un Doc real.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_estilo_tabla_docs_api.js"
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '29_Docs_NoCalificados.gs'), 'utf8');

// Documento simulado: un párrafo, luego una tabla de `filas` x `cols`, cada celda con un párrafo «Xr_c» + salto de línea.
function documento(filas, cols, vaciaEnEncabezado) {
  let idx = 1; const content = [{ startIndex: 0, endIndex: 1, paragraph: {} }];
  const tStart = idx; idx += 1; const tableRows = [];
  for (let r = 0; r < filas; r++) {
    const rs = idx; idx += 1; const tableCells = [];
    for (let c = 0; c < cols; c++) {
      const cs = idx; idx += 1;
      const largo = (r === 0 && vaciaEnEncabezado === c) ? 0 : 3; // texto de 3 caracteres o celda vacía
      const ps = idx; idx += largo + 1; // texto + salto de línea
      tableCells.push({ startIndex: cs, endIndex: idx, content: [{ startIndex: ps, endIndex: idx, paragraph: {} }] });
    }
    tableRows.push({ startIndex: rs, endIndex: idx, tableCells });
  }
  content.push({ startIndex: tStart, endIndex: idx, table: { rows: filas, columns: cols, tableRows } });
  return { body: { content } };
}
function cargar(fetch) {
  const sb = { Logger: { log() {} }, JSON, ScriptApp: { getOAuthToken: () => 'tok' }, UrlFetchApp: { fetch }, String, Math, Object };
  vm.createContext(sb); vm.runInContext(src, sb); return sb;
}

// 1) Estructura de las solicitudes
let sb = cargar(() => null);
const doc = documento(4, 3, 1);
const sol = JSON.parse(JSON.stringify(sb._ncSolicitudesEstiloOscuro_(doc.body.content, 3))); // el JSON evita la diferencia de prototipos entre el vm y este archivo
const tipos = sol.requests.map((r) => Object.keys(r)[0]);
assert.deepStrictEqual(tipos.slice(0, 3), ['updateTableCellStyle', 'updateParagraphStyle', 'updateTableCellStyle']);
assert.strictEqual(tipos.filter((t) => t === 'updateTextStyle').length, 2, 'una por celda con texto del encabezado (la vacía se omite)');
const todas = sol.requests[0].updateTableCellStyle;
assert.strictEqual(todas.tableRange.rowSpan, 4); assert.strictEqual(todas.tableRange.columnSpan, 3);
assert.strictEqual(todas.tableCellStyle.contentAlignment, 'MIDDLE');
const filasT = doc.body.content[1].table.tableRows;
const par = sol.requests[1].updateParagraphStyle;
assert.strictEqual(par.range.startIndex, filasT[0].tableCells[0].content[0].startIndex);
assert.strictEqual(par.range.endIndex, filasT[3].tableCells[2].content[0].endIndex);
assert.strictEqual(par.paragraphStyle.alignment, 'CENTER');
const cab = sol.requests[2].updateTableCellStyle;
assert.strictEqual(cab.tableRange.rowSpan, 1); assert.strictEqual(cab.tableRange.tableCellLocation.tableStartLocation.index, doc.body.content[1].startIndex);
assert.deepStrictEqual(cab.tableCellStyle.backgroundColor.color.rgbColor, { red: 0, green: 0, blue: 0 });
assert.ok(cab.fields.indexOf('borderTop') >= 0 && cab.fields.indexOf('backgroundColor') >= 0);
sol.requests.filter((r) => r.updateTextStyle).forEach((r) => {
  const u = r.updateTextStyle; assert.strictEqual(u.textStyle.bold, true); assert.deepStrictEqual(u.textStyle.foregroundColor.color.rgbColor, { red: 1, green: 1, blue: 1 });
  const p = filasT[0].tableCells.map((c) => c.content[0]).find((x) => x.startIndex === u.range.startIndex);
  assert.ok(p && u.range.endIndex === p.endIndex - 1, 'no incluye el salto de línea final de la celda');
});
assert.strictEqual(sb._ncSolicitudesEstiloOscuro_([{ startIndex: 0, endIndex: 1, paragraph: {} }], 3), null, 'sin tabla: null');

// 2) Caminos de _ncEstiloTablaOscuraApi_
function fetchSim(getCodigo, postCodigo, d) {
  const llamadas = [];
  const f = (url, o) => { llamadas.push(o && o.method === 'post' ? 'POST' : 'GET');
    return o && o.method === 'post' ? { getResponseCode: () => postCodigo, getContentText: () => '{}' } : { getResponseCode: () => getCodigo, getContentText: () => JSON.stringify(d) }; };
  f.llamadas = llamadas; return f;
}
let f = fetchSim(200, 200, doc); sb = cargar(f);
assert.strictEqual(sb._ncEstiloTablaOscuraApi_('id', 3), true); assert.deepStrictEqual(f.llamadas, ['GET', 'POST'], 'una lectura y una escritura');
f = fetchSim(500, 200, doc); sb = cargar(f); assert.strictEqual(sb._ncEstiloTablaOscuraApi_('id', 3), false); assert.deepStrictEqual(f.llamadas, ['GET']);
f = fetchSim(200, 400, doc); sb = cargar(f); assert.strictEqual(sb._ncEstiloTablaOscuraApi_('id', 3), false);
f = fetchSim(200, 200, { body: { content: [] } }); sb = cargar(f); assert.strictEqual(sb._ncEstiloTablaOscuraApi_('id', 3), false); assert.deepStrictEqual(f.llamadas, ['GET'], 'sin tabla no escribe');
sb = cargar(() => { throw new Error('red'); }); assert.strictEqual(sb._ncEstiloTablaOscuraApi_('id', 3), false);
console.log('OK: prueba_estilo_tabla_docs_api.js');
