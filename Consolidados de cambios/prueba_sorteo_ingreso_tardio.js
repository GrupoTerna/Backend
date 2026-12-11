// Prueba de §PF736 (11-dic-2026): el sorteo aplica la misma rebaja por ingreso tardío que Cambio de rango (§PF732).
// Carga las funciones reales _ajusteIngresoTardioSorteo_, _ataquesCumplenRequisito, _factorMedallasPorExentos_, _medallasExigidas_ y
// _getTrofeosYAtaquesSemanalesPorTag (28_Torneos_Docs.gs); la guerra y el cruce de meta se simulan.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_sorteo_ingreso_tardio.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '28_Torneos_Docs.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let cruce = {}; // 'S1' -> true: el clan cruzó la meta antes del domingo de esa semana
const src26 = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '26_Torneos_Core.gs'), 'utf8');
function extraer26(nombre) {
  const i = src26.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src26.slice(i, src26.indexOf('\n}\n', i) + 3);
}
const sb = {
  Logger: { log: () => {} },
  Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
  _getRangoFechasSemana: (temp, idx) => ({ inicio: new Date(Date.UTC(2026, 11, 3 + idx * 7)), fin: new Date(Date.UTC(2026, 11, 9 + idx * 7)) }),
  _clanYaCruzoMetaEnPeriodo: (clanTag, pIdx) => !!cruce['S' + Math.floor(pIdx / 7 + 1)],
  _clonarCtxParaTemporada: (c) => c,
  _totalesSemanaDesdeAcumulados: (sem) => ({ ataques: sem.ataques, fame: sem.fame }),
  _exentosDia_: () => 0, _opcAtaquesDia_: () => 0, _opcPuntajeDia_: () => 0,
  _getDatosGuerraParaControl: () => ({
    '#A': [semana(16, 3000), semana(16, 3000), semana(16, 3000)],   // estuvo las 3 semanas
    '#D': [null, semana(16, 3000), semana(16, 3000)]                  // entró en la semana 2
  })
};
function semana(ataques, fame) { return { ataques, fame, dia_0: { ataques, puntaje: fame } }; }
vm.createContext(sb);
['_ajusteIngresoTardioSorteo_', '_ataquesCumplenRequisito', '_factorMedallasPorExentos_', '_medallasExigidas_', '_getTrofeosYAtaquesSemanalesPorTag']
  .forEach((f) => vm.runInContext(extraer(f), sb));
['_semanasPendientesCR', '_textoSemanasPendientesCR'].forEach((f) => vm.runInContext(extraer26(f), sb));
vm.runInContext(extraer('_motivoSemanasPendientesSorteo_'), sb);
const semanas = [1, 2, 3].map((n) => ({ temporada: 39, semana: n }));
const ctx = { temporada: 39 };
const p = sb._getTrofeosYAtaquesSemanalesPorTag(semanas, ctx);

// 1) La lectura semanal anota en qué semanas tuvo datos cada cuenta.
assert.strictEqual(JSON.stringify(p['#A'].semanasConDatosClaves), JSON.stringify(['T39_S1', 'T39_S2', 'T39_S3']));
assert.strictEqual(JSON.stringify(p['#D'].semanasConDatosClaves), JSON.stringify(['T39_S2', 'T39_S3']));

// 2) Sin cruce de meta: nada cambia (se exigen 12 × 3 = 36 y D tiene 32).
cruce = {};
let d = sb._ajusteIngresoTardioSorteo_(p['#D'], semanas, '#AAA', ctx);
assert.strictEqual(d, p['#D'], 'sin cruce devuelve el mismo objeto');
assert.ok(!sb._ataquesCumplenRequisito(d, 12), 'sin cruce: 32 de 36 no cumple');

// 3) El clan cruzó antes del domingo en la semana 1, en la que D no estuvo: esa semana pide 12 y no 16 (+4 exentos).
cruce = { S1: true };
d = sb._ajusteIngresoTardioSorteo_(p['#D'], semanas, '#AAA', ctx);
assert.strictEqual(d.ataquesExentos, 4);
assert.strictEqual(p['#D'].ataquesExentos, 0, 'no modifica el original');
assert.ok(sb._ataquesCumplenRequisito(d, 12), '32 + 4 exentos = 36, cumple (antes no)');
// Quien estuvo todas las semanas no se toca (su semana 1 ya trae sus exentos reales, si los hubo).
assert.strictEqual(sb._ajusteIngresoTardioSorteo_(p['#A'], semanas, '#AAA', ctx), p['#A']);

// 4) Medallas: la semana en que no estuvo y su clan cruzó pasa al 75 %: (3 − 4/16) / 3 = 0,9167; 1000 -> 917.
assert.strictEqual(sb._medallasExigidas_(1000, sb._factorMedallasPorExentos_(d)), 917);
assert.strictEqual(sb._medallasExigidas_(1000, sb._factorMedallasPorExentos_(p['#D'])), 1000);

// 5) Dos semanas sin datos y las dos con cruce: +8. Sin Tag del clan, sin semanas o sin datos de la cuenta, se devuelve tal cual.
const semanas2 = [1, 2, 3].map((n) => ({ temporada: 39, semana: n }));
cruce = { S1: true, S2: true };
const solo3 = { ataquesSuma: 16, ataquesExentos: 0, semanasEval: 3, semanasConDatosClaves: ['T39_S3'] };
assert.strictEqual(sb._ajusteIngresoTardioSorteo_(solo3, semanas2, '#AAA', ctx).ataquesExentos, 8);
assert.strictEqual(sb._ajusteIngresoTardioSorteo_(solo3, semanas2, '', ctx), solo3);
assert.strictEqual(sb._ajusteIngresoTardioSorteo_(solo3, [], '#AAA', ctx), solo3);
assert.strictEqual(sb._ajusteIngresoTardioSorteo_(undefined, semanas2, '#AAA', ctx), undefined);

// 6) Una falla al mirar el cruce de meta no rompe el sorteo: se devuelve lo que había.
sb._clanYaCruzoMetaEnPeriodo = () => { throw new Error('sin datos'); };
assert.strictEqual(sb._ajusteIngresoTardioSorteo_(solo3, semanas2, '#AAA', ctx), solo3);

// 7) Semanas sin terminar (§PF736, punto 2): sectionIndex 1 = estamos en la semana 2; la 1 ya terminó y la 2 y la 3 no.
sb._clanYaCruzoMetaEnPeriodo = () => false;
const motivo = (c) => sb._motivoSemanasPendientesSorteo_(semanas, c);
assert.strictEqual(motivo({ temporada: 39, sectionIndex: 3 }), '', 'sectionIndex 3: las 3 semanas ya terminaron, se evalúa');
const enCurso = motivo({ temporada: 39, sectionIndex: 1 });
assert.ok(/todavía no terminan/.test(enCurso) && /semana 2 de la Temporada 39/.test(enCurso) && /semana 3 de la Temporada 39/.test(enCurso) && !/semana 1 de la Temporada/.test(enCurso), enCurso);
assert.ok(/termina el/.test(enCurso), 'dice cuándo termina');
assert.ok(/no se puede confirmar/i.test(motivo({ temporada: 39, sectionIndex: 3, periodIndexSospechoso: true })), 'período sospechoso: se trata como pendiente');
assert.strictEqual(sb._motivoSemanasPendientesSorteo_([], { temporada: 39, sectionIndex: 0 }), '', 'sin semanas no hay nada que esperar');
assert.strictEqual(sb._motivoSemanasPendientesSorteo_(semanas, null), '', 'sin contexto no bloquea');
assert.strictEqual(sb._motivoSemanasPendientesSorteo_([{ temporada: 38, semana: 5 }], { temporada: 39, sectionIndex: 0 }), '', 'una semana de una temporada anterior ya terminó');

console.log('OK: sorteo con rebaja por ingreso tardío (ataques y medallas) y que espera a que terminen sus semanas, 13 casos.');
