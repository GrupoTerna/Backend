// Prueba del §PF696 (Base/src/22_ControlCalendario.gs, 23_Control2_GuerraSemanal.gs, 26_Torneos_Core.gs, 10_ClanSheet.gs):
//  1) solo cuentan las semanas terminadas en «%», «Prom» y «%» de medallas, con la excepción del domingo de coliseo;
//  2) la corrida de la temporada mostrada (vigente, propia o los criterios de la vigente);
//  3) la columna «Ascenso» con el filtro de presencia de Cambio de rango y sobre la temporada mostrada;
//  4) la excepción del domingo de coliseo en _calcularPropuestasCambioRango().
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_control_semanas_temporada.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: las lecturas de hojas están simuladas.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const leer = (f) => fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', f), 'utf8');
const SRC = { c22: leer('22_ControlCalendario.gs'), c26: leer('26_Torneos_Core.gs'), c28: leer('28_Torneos_Docs.gs') };
function extraer(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  const j = src.indexOf('\n}\n', i);
  return src.slice(i, j + 3);
}

// ---------- Simulación mínima del entorno ----------
const TAGS = ['#CLAN1', '#CLAN2', '#CLAN3', '#CLAN4'];
const estado = { ctxReal: null, filas: {}, vigAsc: 'A_40_S_01_N_01', vigDesc: 'D_40_S_01_N_01', porTag: {}, guerraHoy: {}, crLista: [], semanasPorTemporada: { 37: 5, 38: 4, 40: 4 } };
const sandbox = {
  Logger: { log(m) { if (process.env.VERBOSO) console.log('  [log]', m); } }, TAGS,
  CFG: { TERNA_TAGS: TAGS, SHEETS: { CR_LISTA: 'CR_Lista' } },
  DC: { TAG: 1, CLAN_TAG: 2, RANGO: 3, FECHA_ING: 4, WSP_G: 5, ADMIN: 6 },
  CR: { TEMPORADA: 2, SEMANAS: 3, ID: 6, TIPO: 11 }, CR_TOTAL_COLS: 40,
  CONTROL_GRID_WIDTH_: 105,
  CONTROL_OFF_: { ATA: 0, ATA_TOTAL: 25, ATA_PCT: 26, PUN: 27, PUN_PROM: 52, PUN_PCT: 53, ACU: 54, BAR: 79, BAR_TOTAL: 104 },
  _getSs: () => ({}),
  _getCtx: () => estado.ctxReal,
  _getSemanasDeTemporada: (t) => estado.semanasPorTemporada[t] || 4,
  periodIdxToSectionIndex: (p) => Math.floor(p / 7),
  _getIdVigenteExtraCR: (tipo) => (tipo === 'Ascenso' ? estado.vigAsc : estado.vigDesc),
  _getFilaCRListaPorId: (id) => estado.filas[id] || null,
  _obtenerFilasConFallbackCSV: () => ({ filas: estado.crLista }),
  _validarCoherenciaCRLista: () => ({ ok: true }),
  _getDatosGuerraParaControl: () => estado.guerraHoy,
  _getTrofeosYAtaquesSemanalesPorTag: () => estado.porTag,
  _ventanasHistorialParaDescensoCR_: () => null,
  _esMiembroVigenteEnClanesFamilia: () => true,
  _esAdminEnDirectorioCR: () => false,
  cleanTag: (t) => String(t || '').replace('#', '').toUpperCase(),
  _leerCambiosDeCorridaCR_: () => estado.cambiosCR || {},
  _juevesGuerraSemanaCR: (t, s) => estado.jueves ? estado.jueves(t, s) : null,
  _estuvoEnTernaEseJuevesCR_: () => null
};
vm.createContext(sandbox);
const cargar = (src, nombres) => nombres.forEach((n) => vm.runInContext(extraer(src, n), sandbox));
cargar(SRC.c22, ['_sumaOVacio', '_maxOVacio', '_semanaTerminadaParaCR_', '_esDomingoDeColiseoCtx_', '_semanaCuentaParaCR_', '_domingoYaResueltoCR_', '_maxBarcosHojas_', '_semanaCR_', '_agregadosTemporadaCR_', '_calcularGridControl_', '_esPeriodoDeColiseo_', '_ascensoPuedeAdelantarse_', '_getAscensoPorTag_']);
cargar(SRC.c26, ['_parseSemanasSorteo', '_idsParCRPorTemporada_', '_getFilasCRParaTemporada_', '_semanasPendientesCR', '_bloqueDescensoDesdeSemanasCompletas', '_getPromediosCRParaJugador', '_promediosAscensoCompletosCR_', '_cumpleRequisitoCR']);
cargar(SRC.c28, ['_totalesSemanaDesdeAcumulados', '_ataquesCumplenRequisito', '_fameCumpleRequisito', '_barcosCumplenRequisito', '_factorMedallasPorExentos_']);

// ---------- Datos de apoyo ----------
const dia = (ataques, puntaje, extra) => Object.assign({ ataques, puntaje, ataquesAcum: ataques, fameAcum: puntaje, barcos: 0 }, extra || {});
// Semana completa de 4 días con 4 ataques cada uno; ataquesAcum/fameAcum acumulados como los del sistema.
function semanaCompleta(famePorDia) {
  const s = {}; let aA = 0, fA = 0;
  for (let d = 0; d < 4; d++) { aA += 4; fA += famePorDia; s['dia_' + d] = { ataques: 4, puntaje: famePorDia, ataquesAcum: aA, fameAcum: fA, barcos: 0 }; }
  return s;
}
function semanaParcial(diasHechos, ataquesPorDia, famePorDia) {
  const s = {}; let aA = 0, fA = 0;
  for (let d = 0; d < diasHechos; d++) { aA += ataquesPorDia; fA += famePorDia; s['dia_' + d] = { ataques: ataquesPorDia, puntaje: famePorDia, ataquesAcum: aA, fameAcum: fA, barcos: 0 }; }
  return s;
}
const MIN = { ataques: 16, medallas: 2000 };
const grid = (gd, ctx) => sandbox._calcularGridControl_(gd, ctx, 4, MIN, [false, false, false, false, false]);
const OFF = sandbox.CONTROL_OFF_;

// ===== 1) Semanas que cuentan en «%», «Prom» y «%» de medallas =====
// Semana 2 en curso (viernes): la semana 1 terminó, la 2 va a medias.
let ctx = { temporada: 40, periodIndex: 7 + 4, sectionIndex: 1, temporadaHistorica: false };
let gd = { 0: semanaCompleta(700), 1: semanaParcial(2, 4, 700) };
let g = grid(gd, ctx);
assert.strictEqual(g[OFF.ATA_TOTAL], 24, 'el «Total» sigue mostrando todo lo hecho (16 + 8)');
assert.strictEqual(g[OFF.ATA_PCT], 1, '«%» de ataques: solo la semana 1 (16 de 16), la semana en curso no cuenta');
assert.strictEqual(g[OFF.PUN_PROM], 2800, '«Prom»: solo la semana terminada (4 x 700), no se divide con la semana a medias');
assert.strictEqual(g[OFF.PUN_PCT], 1, '«%» de medallas: 2800 contra 2000');

// Primera semana en curso: ninguna semana terminada, los tres agregados quedan vacíos.
ctx = { temporada: 40, periodIndex: 4, sectionIndex: 0, temporadaHistorica: false };
g = grid({ 0: semanaParcial(2, 4, 700) }, ctx);
assert.strictEqual(g[OFF.ATA_TOTAL], 8, 'el Total se muestra');
assert.strictEqual(g[OFF.ATA_PCT], '', 'sin semanas terminadas no hay «%»');
assert.strictEqual(g[OFF.PUN_PROM], '');
assert.strictEqual(g[OFF.PUN_PCT], '');

// Domingo de coliseo (última semana de 4): cuenta la semana en curso solo de quien ya hizo sus 4 ataques del domingo.
ctx = { temporada: 40, periodIndex: 3 * 7 + 6, sectionIndex: 3, temporadaHistorica: false };
const tres = { 0: semanaCompleta(700), 1: semanaCompleta(700), 2: semanaCompleta(700) };
g = grid(Object.assign({}, tres, { 3: semanaCompleta(700) }), ctx);
assert.strictEqual(g[OFF.PUN_PROM], 2800, 'con 4 ataques el domingo de coliseo la semana en curso entra (4 semanas de 2800)');
const casiTodo = semanaCompleta(700); casiTodo.dia_3 = { ataques: 2, puntaje: 700, ataquesAcum: 14, fameAcum: 2800, barcos: 0 };
g = grid(Object.assign({}, tres, { 3: casiTodo }), ctx);
assert.ok(g[OFF.ATA_PCT] === 1, 'con solo 2 ataques el domingo la semana 4 no entra; las 3 anteriores cumplen');
assert.strictEqual(g[OFF.PUN_PROM], 2800, '«Prom» de las 3 semanas terminadas');
// Mismo caso un sábado de la semana de coliseo: no hay excepción (no es domingo).
ctx = { temporada: 40, periodIndex: 3 * 7 + 5, sectionIndex: 3, temporadaHistorica: false };
const sabado = semanaParcial(3, 4, 700);
g = grid(Object.assign({}, tres, { 3: sabado }), ctx);
assert.strictEqual(g[OFF.PUN_PROM], 2800);
assert.strictEqual(g[OFF.ATA_TOTAL], 60, 'el Total incluye lo hecho hasta el sábado (48 + 12)');
// Temporada anterior de 5 semanas: todas terminadas, también la última (coincide con ctx.sectionIndex = 4).
ctx = { temporada: 37, periodIndex: 34, sectionIndex: 4, temporadaHistorica: true };
const cinco = { 0: semanaCompleta(700), 1: semanaCompleta(700), 2: semanaCompleta(700), 3: semanaCompleta(700), 4: semanaCompleta(1000) };
g = sandbox._calcularGridControl_(cinco, ctx, 5, MIN, []);
assert.strictEqual(g[OFF.PUN_PROM], (2800 * 4 + 4000) / 5, 'temporada anterior: las 5 semanas cuentan, también la 5.ª');

// ===== 2) Corrida de la temporada mostrada =====
const filaCR = (id, tipo, temp, nSem, minG) => ({ idFila: id, tipo, semanas: Array.from({ length: nSem }, (_, i) => ({ temporada: temp, semana: i + 1 })),
  porClan: TAGS.map(() => ({ minCR: { miembro: { activo: true, qty: minG }, veterano: { activo: true, qty: minG }, colider: { activo: true, qty: minG } }, ataques: { miembro: { activo: true, qty: 16 }, veterano: { activo: true, qty: 16 }, colider: { activo: true, qty: 16 } } })),
  barcos: { activo: false, qty: null }, miembroActivo: { activo: false }, whatsapp: { activo: false } });
estado.filas['A_40_S_01_N_01'] = filaCR('A_40_S_01_N_01', 'Ascenso', 40, 4, 3000);
estado.filas['D_40_S_01_N_01'] = filaCR('D_40_S_01_N_01', 'Descenso', 40, 4, 2500);
estado.filas['A_38_S_01_N_01'] = filaCR('A_38_S_01_N_01', 'Ascenso', 38, 4, 2800);
estado.filas['D_38_S_01_N_01'] = filaCR('D_38_S_01_N_01', 'Descenso', 38, 4, 2200);
const filaLista = (id, tipo, semanasTxt, tempQueArranca) => { const f = new Array(40).fill(''); f[1] = tempQueArranca; f[2] = semanasTxt; f[5] = id; f[10] = tipo; return f; };
estado.crLista = [
  filaLista('A_38_S_01_N_01', 'Ascenso', 'T38_S1,T38_S2,T38_S3,T38_S4', 39), filaLista('D_38_S_01_N_01', 'Descenso', 'T38_S1,T38_S2,T38_S3,T38_S4', 39),
  filaLista('A_40_S_01_N_01', 'Ascenso', 'T40_S1,T40_S2,T40_S3,T40_S4', 41), filaLista('D_40_S_01_N_01', 'Descenso', 'T40_S1,T40_S2,T40_S3,T40_S4', 41)
];
let r = sandbox._getFilasCRParaTemporada_(40);
assert.strictEqual(r.origen, 'vigente'); assert.strictEqual(r.filaAsc.idFila, 'A_40_S_01_N_01');
r = sandbox._getFilasCRParaTemporada_(38);
assert.strictEqual(r.origen, 'propia', 'la 38 tiene su corrida, se busca por las semanas y no por CR.TEMPORADA (que dice 39)');
assert.strictEqual(r.filaAsc.idFila, 'A_38_S_01_N_01'); assert.strictEqual(r.filaDesc.idFila, 'D_38_S_01_N_01');
assert.strictEqual(r.filaDesc.porClan[0].minCR.miembro.qty, 2200, 'Min_G de la 38 sale del Descenso de la 38');
r = sandbox._getFilasCRParaTemporada_(37);
assert.strictEqual(r.origen, 'vigente-criterios', 'la 37 no tiene corrida: criterios de la corrida actual');
assert.strictEqual(r.filaAsc.semanas.length, 5, 'con las 5 semanas de la temporada 37');
assert.ok(r.filaAsc.semanas.every((s) => s.temporada === 37));
assert.strictEqual(r.filaAsc.porClan[0].minCR.miembro.qty, 3000, 'con los mínimos de la vigente');
assert.strictEqual(r.filaDesc.porClan[0].minCR.miembro.qty, 2500);
assert.strictEqual(estado.filas['A_40_S_01_N_01'].semanas.length, 4, 'no se modifica la fila original de la vigente');
estado.vigAsc = ''; estado.vigDesc = '';
r = sandbox._getFilasCRParaTemporada_(37);
assert.strictEqual(r.origen, 'sin corrida'); assert.strictEqual(r.filaAsc, null, 'sin corrida vigente ni propia: 16 ataques y Min_G, como antes');
estado.vigAsc = 'A_40_S_01_N_01'; estado.vigDesc = 'D_40_S_01_N_01';

// ===== 3) Columna «Ascenso»: filtro de presencia y temporada mostrada =====
// Temporada 38 mostrada (anterior): corrida propia con semanas completas. Jugador NUEVO: entró en la semana 3; sus semanas 1 y 2 son reconstruidas con actividad, anteriores a su Fecha_ing.
estado.ctxReal = { temporada: 40, periodIndex: 20, sectionIndex: 2, periodIndexSospechoso: false };
const semC = (sem, ataques, fame, reconstruido) => ({ temporada: 38, semana: sem, trofeos: fame, ataques, barcos: 0, exentos: 0, ataquesOpc: 0, fameOpc: 0, reconstruido });
estado.jueves = (t, s) => new Date(2026, 9, 1 + (s - 1) * 7); // jueves de cada semana: 1, 8, 15, 22 de octubre
const jugador = (tag, ing) => [tag, TAGS[0], 'Miembro', ing, 'Sí', 'No'];
estado.porTag = {
  '#NUEVO': { semanasCompletas: [semC(1, 16, 3000, true), semC(2, 16, 3000, true), semC(3, 16, 3000, false), semC(4, 16, 3000, false)] },
  '#VIEJO': { semanasCompletas: [semC(1, 16, 3000, false), semC(2, 16, 3000, false), semC(3, 4, 800, false), semC(4, 4, 800, false)] },
  '#FANTASMA': { semanasCompletas: [semC(1, 0, 0, true), semC(2, 0, 0, true)] }
};
const mostrada38 = { temporada: 38 };
let asc = sandbox._getAscensoPorTag_([jugador('#NUEVO', new Date(2026, 9, 14)), jugador('#VIEJO', null), jugador('#FANTASMA', null)], mostrada38);
// Mínimos de la 38: 16 ataques y 2800 de medallas por semana. #NUEVO: solo cuentan las semanas 3 y 4 (ingresó el 14-oct): 2 de 2 semanas cumplen, aunque sumando las 4 también cumpliría.
assert.strictEqual(asc['#NUEVO'], 'Sí', 'el filtro de presencia deja solo las semanas desde su ingreso y cumple');
assert.strictEqual(asc['#VIEJO'], 'No', 'quien flojeó no cumple');
assert.ok(!('#FANTASMA' in asc), 'sin ninguna semana contada (solo reconstruidas en 0) no se evalúa: celda vacía');
// Mismo jugador nuevo con una semana real mala: el divisor son las semanas contadas, no las 4.
estado.porTag['#NUEVO'] = { semanasCompletas: [semC(1, 16, 3000, true), semC(2, 16, 3000, true), semC(3, 16, 3000, false), semC(4, 8, 1000, false)] };
asc = sandbox._getAscensoPorTag_([jugador('#NUEVO', new Date(2026, 9, 14))], mostrada38);
assert.strictEqual(asc['#NUEVO'], 'No', 'con una semana mala entre las dos contadas no cumple (sin el filtro el promedio de 4 semanas lo salvaría)');
// Cuando la temporada mostrada es la 40 y la corrida sigue en curso, la columna queda vacía (semanas sin terminar).
asc = sandbox._getAscensoPorTag_([jugador('#VIEJO', null)], { temporada: 40 });
assert.deepStrictEqual(Object.keys(asc), [], 'la 40 está en curso: sin semanas terminadas no hay Ascenso');

// Excepción del domingo de coliseo: la 40 en su domingo de coliseo, solo entra quien ya hizo los 4 ataques.
estado.ctxReal = { temporada: 40, periodIndex: 3 * 7 + 6, sectionIndex: 3, periodIndexSospechoso: false };
const s40 = (sem, ataques, fame) => ({ temporada: 40, semana: sem, trofeos: fame, ataques, barcos: 0, exentos: 0, ataquesOpc: 0, fameOpc: 0, reconstruido: false });
estado.porTag = { '#LISTO': { semanasCompletas: [s40(1, 16, 3500), s40(2, 16, 3500), s40(3, 16, 3500), s40(4, 16, 3500)] }, '#FALTA': { semanasCompletas: [s40(1, 16, 3500), s40(2, 16, 3500), s40(3, 16, 3500), s40(4, 10, 2000)] } };
estado.guerraHoy = { '#LISTO': { 3: { dia_3: { ataques: 4 } } }, '#FALTA': { 3: { dia_3: { ataques: 2 } } } };
asc = sandbox._getAscensoPorTag_([jugador('#LISTO', null), jugador('#FALTA', null)], { temporada: 40 });
assert.strictEqual(asc['#LISTO'], 'Sí', 'domingo de coliseo con los 4 ataques hechos: se evalúa ese mismo día');
assert.ok(!('#FALTA' in asc), 'con 2 ataques el domingo todavía puede cambiar: sin evaluar');

// Día «Justificado» en el domingo de coliseo: ya no puede cambiar su resultado, se evalúa sin los 4 ataques.
estado.guerraHoy['#FALTA'] = { 3: { dia_3: { ataques: 0, opcional: true, justificado: true } } };
asc = sandbox._getAscensoPorTag_([jugador('#FALTA', null)], { temporada: 40 });
assert.ok('#FALTA' in asc, 'con el domingo justificado se evalúa ese mismo día');
// Quien ya cambió de rango en la corrida no se evalúa; con los criterios prestados (otra temporada) esos cambios no aplican.
estado.cambiosCR = { LISTO: [{}] };
asc = sandbox._getAscensoPorTag_([jugador('#LISTO', null)], { temporada: 40 });
assert.strictEqual(asc['#LISTO'], 'Ya cambió');
estado.porTag = { '#LISTO': { semanasCompletas: [semC(1, 16, 3000, false)] } };
asc = sandbox._getAscensoPorTag_([jugador('#LISTO', null)], { temporada: 37 }, Object.assign(sandbox._getFilasCRParaTemporada_(37)));
assert.notStrictEqual(asc['#LISTO'], 'Ya cambió', 'los cambios de la corrida vigente no son de la temporada 37');
estado.cambiosCR = null;
// Barcos: el máximo de la corrida.
assert.strictEqual(sandbox._maxBarcosHojas_(null), 0, 'sin corrida, cualquier barco');
assert.strictEqual(sandbox._maxBarcosHojas_({ barcos: { activo: false } }), null, 'sin tope, nada en rojo');
assert.strictEqual(sandbox._maxBarcosHojas_({ barcos: { activo: true, qty: 3 } }), 3);

// ===== 4) Cambio de rango: la excepción solo se activa en el domingo de coliseo =====
const pend = sandbox._semanasPendientesCR(estado.filas['A_40_S_01_N_01'].semanas, estado.ctxReal);
assert.strictEqual(pend.length, 1, 'solo falta la semana 4 (la de coliseo en curso)');
assert.strictEqual(sandbox._ascensoPuedeAdelantarse_(pend, estado.ctxReal), true, 'domingo de coliseo: Cambio de rango puede adelantar el Ascenso');
estado.ctxReal = { temporada: 40, periodIndex: 3 * 7 + 5, sectionIndex: 3, periodIndexSospechoso: false };
assert.strictEqual(sandbox._ascensoPuedeAdelantarse_(sandbox._semanasPendientesCR(estado.filas['A_40_S_01_N_01'].semanas, estado.ctxReal), estado.ctxReal), false, 'un sábado no hay excepción');
// El texto de _calcularPropuestasCambioRango() mantiene la regla: error si falta algo y no hay adelanto; con adelanto se evalúa solo a quien hizo sus 4 ataques.
const cuerpoCR = extraer(SRC.c26, '_calcularPropuestasCambioRango');
assert.ok(/var adelanto = hayPendientes &&/.test(cuerpoCR));
assert.ok(/if \(adelanto && !yaHizoLos4DelDomingoCR\(tag\)\) continue;/.test(cuerpoCR), 'el adelanto evalúa Ascenso y Descenso solo de quien hizo sus 4 ataques');
assert.ok(!/omitirDescenso/.test(cuerpoCR), 'el Descenso ya no se omite');
// La rama de Ascenso lleva el mismo filtro de presencia que el Descenso y que la columna «Ascenso» de las hojas (8-dic-2026): sin ninguna semana contada no se propone nada.
assert.ok(/var blqAsc = _bloqueDescensoDesdeSemanasCompletas\(\(porTagAscenso\[tag\] \|\| \{\}\)\.semanasCompletas, fechaIngreso, tag, ventanasHist\);/.test(cuerpoCR), 'el Ascenso filtra las semanas por presencia');
assert.ok(/var promAsc = blqAsc \? _promediosAscensoCompletosCR_\(_getPromediosCRParaJugador\(tag, filaAscenso\.semanas, ctxReal, porTagAscenso, blqAsc\), blqAsc,[^;]*\) : null;/.test(cuerpoCR), 'el promedio del Ascenso usa solo las semanas contadas y pasa por la suma completa de la corrida (§PF732)');
assert.ok(/if \(promAsc && _cumpleRequisitoCR\(reqMinCRAsc/.test(cuerpoCR), 'sin ninguna semana contada no hay propuesta de Ascenso');
assert.ok(!/promediosCache/.test(cuerpoCR), 'ya no queda la caché de promedios sin filtro');
// Mismas semanas contadas, mismo resultado que la columna «Ascenso»: el jugador que ingresó en la semana 3 se evalúa solo con las semanas 3 y 4.
estado.porTag['#NUEVO'] = { semanasCompletas: [semC(1, 16, 3000, true), semC(2, 16, 3000, true), semC(3, 4, 800, false), semC(4, 4, 800, false)] };
const blqNuevo = sandbox._bloqueDescensoDesdeSemanasCompletas(estado.porTag['#NUEVO'].semanasCompletas, new Date(2026, 9, 14), '#NUEVO', null);
assert.strictEqual(blqNuevo.semanasEval, 2, 'el filtro deja 2 de 4 semanas');
assert.strictEqual(sandbox._bloqueDescensoDesdeSemanasCompletas(estado.porTag['#NUEVO'].semanasCompletas.slice(0, 2), new Date(2026, 9, 14), '#NUEVO', null), null, 'sin ninguna semana contada devuelve null y no se propone Ascenso');

console.log('OK: prueba_control_semanas_temporada.js (PF696)');
