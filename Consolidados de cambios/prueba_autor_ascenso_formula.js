// Prueba del §PF773 (H-040): _webAdminEditarAutorAscenso() (24_Historial_Ascensos.gs) no guarda como fórmula un autor que empiece con = + - @ y limita su largo.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_autor_ascenso_formula.js". NO es una prueba en Apps Script real.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '24_Historial_Ascensos.gs'), 'utf8');
const i = src.indexOf('function _webAdminEditarAutorAscenso(');
assert.ok(i >= 0, 'no está _webAdminEditarAutorAscenso');
const fn = src.slice(i, src.indexOf('\n}\n', i) + 3);

function correr(autorNuevo) {
  const escrituras = {};
  const ctx = {};
  vm.createContext(ctx);
  const fecha = vm.runInContext("new Date('2026-12-10T15:00:00Z')", ctx); // la fecha debe nacer en el mismo contexto para que `instanceof Date` funcione
  const fila = new Array(17).fill('');
  fila[1] = '#AAA'; fila[10] = 'Admin viejo'; fila[11] = ''; fila[7] = fecha; // ASC.TAG=2, ASC.AUTOR=12, ASC.COMENTARIO=17, ASC.FECHA=8
  fila[11] = 'Admin viejo'; fila[16] = '';
  const hoja = { getLastRow: () => 2, getRange: (f, c) => ({ setValue: (v) => { escrituras[c] = v; } }) };
  Object.assign(ctx, {
    Session: { getScriptTimeZone: () => 'America/Lima' },
    Utilities: { formatDate: () => '18/12/2026 10:00' },
    CFG: { SHEETS: { ASCENSOS: 'Historial_A/D' } },
    ASC: { TAG: 2, FECHA: 8, AUTOR: 12, COMENTARIO: 17 },
    WEB_FUNCION_CORREGIR_AUTOR: 'Corregir autor',
    _webAuthValidar: () => true,
    _webAuthObtenerAdmin: () => ({ celular: '1', nombre: 'Diana' }),
    _webBuscarAdminPorCelular: () => ({ funciones: ['Corregir autor'] }),
    _webAdminTieneFuncion: () => true,
    _getSs: () => ({ getSheetByName: () => hoja }),
    _leerFilasAscensosHoja_: () => [fila],
  });
  vm.runInContext(fn, ctx);
  const r = ctx._webAdminEditarAutorAscenso('t', { id: '#AAA|' + fecha.toISOString(), autorNuevo });
  return { r, escrituras };
}
// 1. Autor normal: se guarda tal cual.
let x = correr('Diana'); assert.strictEqual(x.r.ok, true); assert.strictEqual(x.escrituras[12], 'Diana');
// 2. Empieza con = + - @: se guarda con apóstrofo (texto), y la respuesta lleva el valor limpio.
for (const a of ['=HYPERLINK("http://x","y")', '+1', '-2', '@SUM(A1)']) {
  x = correr(a); assert.strictEqual(x.r.ok, true); assert.strictEqual(x.escrituras[12], "'" + a); assert.strictEqual(x.r.autor, a);
}
// 3. Demasiado largo: no se escribe nada.
x = correr('a'.repeat(101)); assert.strictEqual(x.r.ok, false); assert.deepStrictEqual(x.escrituras, {});
x = correr('a'.repeat(100)); assert.strictEqual(x.r.ok, true);
// 4. Vacío: error y sin escritura.
x = correr('   '); assert.strictEqual(x.r.ok, false); assert.deepStrictEqual(x.escrituras, {});
console.log('OK: prueba_autor_ascenso_formula (4 grupos)');
