// Prueba de §PF731 (10-dic-2026): con el período de la API sospechoso (ctx.periodIndexSospechoso) Cambio de rango no debe dar la corrida por terminada.
// Carga las funciones reales _semanasPendientesCR y _calcularPropuestasCambioRango de Base/src/26_Torneos_Core.gs; lo demás se simula.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cr_periodo_sospechoso.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '26_Torneos_Core.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let ctx = null, llamadasDespues = 0;
const sandbox = {
  _ULTIMO_DIAGNOSTICO_GUERRA_CSV: null,
  _getFilaCRListaPorId: (id) => ({ idFila: id, semanas: [{ temporada: 5, semana: 2 }], porClan: [] }),
  _validarCoherenciaCRLista: () => ({ ok: true, errores: [] }),
  _getSs: () => ({}),
  _getCtx: () => ctx,
  // Si el código siguiera después de la guarda llamaría a esto; la prueba lo detecta.
  _ascensoPuedeAdelantarse_: () => { llamadasDespues++; return true; },
  _getTrofeosYAtaquesSemanalesPorTag: () => { llamadasDespues++; return {}; },
  _leerDirectorioFisicoComoDC: () => { llamadasDespues++; return []; }
};
vm.createContext(sandbox);
['_semanasPendientesCR', '_calcularPropuestasCambioRango'].forEach(n => vm.runInContext(extraer(n), sandbox));

const W = (t, s) => ({ temporada: t, semana: s });
const pend = (semanas, c) => sandbox._semanasPendientesCR(semanas, c);
// Los arreglos creados dentro de vm tienen otro prototipo: se comparan por su JSON.
const igual = (a, b, msg) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), msg);

// 1) Período fiable: el comportamiento de siempre (sectionIndex 2 = la semana 3 está en curso; terminaron las semanas 1 y 2).
const fiable = { temporada: 5, sectionIndex: 2, periodIndex: 14, periodIndexSospechoso: false };
igual(pend([W(4, 3), W(5, 1), W(5, 2)], fiable), [], 'temporadas anteriores y semanas ya terminadas no están pendientes');
igual(pend([W(5, 2), W(5, 3)], fiable), [W(5, 3)], 'la semana en curso está pendiente');
igual(pend([W(6, 1)], fiable), [W(6, 1)], 'una temporada futura está pendiente');
igual(pend([], fiable), []);
igual(pend([W(5, 3)], null), [], 'sin ctx no se evalúa nada (igual que antes)');

// 2) Período sospechoso: antes devolvía [] (corrida «terminada»); ahora todas las semanas quedan pendientes y no se modifica el arreglo recibido.
const sospechoso = { temporada: 5, sectionIndex: 4, periodIndex: 30, periodIndexSospechoso: true };
const semanas = [W(5, 3), W(5, 4)];
const r = pend(semanas, sospechoso);
igual(r, [W(5, 3), W(5, 4)], 'con período sospechoso todas las semanas son pendientes');
assert.notStrictEqual(r, semanas, 'devuelve una copia');
assert.strictEqual(semanas.length, 2, 'no modifica el arreglo recibido');
igual(pend([], sospechoso), []);

// 3) _calcularPropuestasCambioRango corta antes de calcular nada, aunque el adelanto del domingo de coliseo «calzaría» con el ctx sospechoso.
ctx = { temporada: 5, sectionIndex: 1, periodIndex: 13, periodIndexSospechoso: true };
const res = sandbox._calcularPropuestasCambioRango('A1', 'D1');
assert.strictEqual(res.ok, false);
igual(res.propuestas, []);
assert.ok(/sospechoso/.test(res.error), 'el error debe decir que el período es sospechoso');
assert.strictEqual(llamadasDespues, 0, 'no debe seguir calculando después de la guarda');

console.log('OK: prueba_cr_periodo_sospechoso.js');
