// Prueba de §PF736 punto 3 (11-dic-2026): ganadores del torneo en la web con el período de la API sospechoso.
// Carga las funciones reales _webGanadoresTorneoMasReciente (Base/src/37_Web_API.gs) y _conservarGanadoresPublicados_ (53_Publicar_Torneos.gs); lo demás se simula.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_ganadores_torneo_periodo.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const leer = (f) => fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', f), 'utf8');
function extraer(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let sospechoso = true, leyoGuerra = false;
const participantesGrupo = [
  { puesto: 1, nombre: 'Ana', clan: 'Uno', clanTag: '#AAA', victorias: 9, tag: '#P1' },
  { puesto: 2, nombre: 'Beto', clan: 'Dos', clanTag: '#BBB', victorias: 5, tag: '#P2' },
  { puesto: 3, nombre: 'Caro', clan: 'Dos', clanTag: '#BBB', victorias: 0, tag: '#P3' }
];
const sb = {
  CFG: { SHEETS: { T_LISTA: 'TL' }, MIN_T_DEFAULT: 0 }, TL: { ID: 1, FECHA: 2 }, TL_TOTAL_COLS: 2, Logger: { log: () => {} },
  _obtenerFilasConFallbackCSV: () => ({ origen: 'hoja', filas: [['T1', new Date(2026, 11, 10)]] }),
  _getIdVigenteExtra: () => 'T1',
  _getParticipantesFusionadosPorTorneo: () => ({ participantes: participantesGrupo }),
  _topNTrasResoluciones: (l, n) => l.slice(0, n),
  _getCtx: () => ({ temporada: 5, periodIndexSospechoso: sospechoso }),
  _getTemporadaMostrarExtra: () => 5, _clonarCtxParaTemporada: (c) => c,
  _getDatosGuerraParaControl: () => { leyoGuerra = true; return {}; },
  _getAtaquesYExentosSemanaActualPorTag: () => ({}), _getTrofeosGuerraAcumuladosPorTagParaTemporada: () => ({}),
  _getMinTClanMaps: () => ({ byTag: {} }), _ataquesMinTorneoPorTagClan: () => ({}),
  _clanTagDeFilaORespaldo_: (t) => t, _cumpleAtaquesTorneoClan: () => true, _medallasExigidas_: (m) => m,
  _webCuentaOcultaParaVisitante: () => false
};
vm.createContext(sb);
vm.runInContext(extraer(leer('37_Web_API.gs'), '_webGanadoresTorneoMasReciente'), sb);
vm.runInContext(extraer(leer('53_Publicar_Torneos.gs'), '_conservarGanadoresPublicados_'), sb);
const J = (o) => JSON.stringify(o);

// 1) Período sospechoso: no lee la guerra, devuelve el torneo y la lista completa, con el top 3 vacío y marcado como pendiente (no un error).
let g = sb._webGanadoresTorneoMasReciente({}, {});
assert.ok(g && !g.error, 'no devuelve error ni null');
assert.strictEqual(g.top3Pendiente, true);
assert.strictEqual(J(g.top3), '[]');
assert.strictEqual(g.idTorneo, 'T1');
assert.strictEqual(J(g.participantes.map((p) => p.nombre)), J(['Ana', 'Beto']), 'solo con victorias > 0');
assert.ok(!leyoGuerra, 'con período sospechoso no lee los datos de guerra');

// 2) Sin sospecha: calcula el top 3 como siempre y no trae la marca.
sospechoso = false;
g = sb._webGanadoresTorneoMasReciente({}, {});
assert.ok(leyoGuerra, 'sin sospecha sí lee la guerra');
assert.strictEqual(g.top3Pendiente, undefined);
assert.strictEqual(J(g.top3.map((p) => p.nombre)), J(['Ana', 'Beto', 'Caro']));

// 3) Publicación: con el mismo torneo se conserva el top 3 ya publicado (y la lista completa sigue siendo la nueva).
const previo = { idTorneo: 'T1', top3: [{ nombre: 'Ana', puesto: 1 }], participantes: [{ nombre: 'viejo' }] };
let nuevo = { idTorneo: 'T1', top3: [], top3Pendiente: true, participantes: [{ nombre: 'Ana' }, { nombre: 'Beto' }] };
let txt = sb._conservarGanadoresPublicados_(nuevo, previo);
assert.ok(/se conserva/.test(txt), txt);
assert.strictEqual(J(nuevo.top3), J(previo.top3));
assert.strictEqual(nuevo.top3Pendiente, undefined, 'ya no queda marcado como pendiente');
assert.strictEqual(nuevo.participantes.length, 2, 'la lista completa es la recién calculada');

// 4) Otro torneo, sin top 3 publicado o sin lectura: no se copia nada y queda la marca para que la página avise.
nuevo = { idTorneo: 'T2', top3: [], top3Pendiente: true, participantes: [] };
assert.ok(/otro torneo/.test(sb._conservarGanadoresPublicados_(nuevo, previo)));
assert.strictEqual(nuevo.top3Pendiente, true); assert.strictEqual(nuevo.top3.length, 0);
nuevo = { idTorneo: 'T1', top3: [], top3Pendiente: true, participantes: [] };
assert.ok(/no tenía top 3/.test(sb._conservarGanadoresPublicados_(nuevo, { idTorneo: 'T1', top3: [] })));
assert.ok(/no se pudo leer/.test(sb._conservarGanadoresPublicados_(nuevo, null)));
assert.strictEqual(nuevo.top3Pendiente, true);

// 5) Sin la marca no toca nada.
nuevo = { idTorneo: 'T1', top3: [{ nombre: 'Z' }], participantes: [] };
assert.ok(/nada que conservar/.test(sb._conservarGanadoresPublicados_(nuevo, previo)));
assert.strictEqual(nuevo.top3[0].nombre, 'Z');

console.log('OK: ganadores del torneo en la web con período sospechoso: pendiente y se conserva lo publicado (5 casos).');
