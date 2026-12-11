// Prueba de §PF734 (11-dic-2026): las correcciones de Cambio de rango que también aplicaban a sorteos y torneos.
// Carga las funciones reales _webSorteoCalificados (Base/src/37_Web_API.gs), _evaluarCalificacionSorteo_ (29_Docs_NoCalificados.gs),
// actualizarDocGanadoresTorneo (28_Torneos_Docs.gs) y _clanTagNorm_ / _clanTagDeFilaORespaldo_ (27_Torneos_Sorteos_Requisitos.gs); lo demás se simula.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_sorteo_torneo_como_cr.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const leer = (f) => fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', f), 'utf8');
function extraer(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
const DC = { ESTADO: 1, CLAN: 2, CLAN_TAG: 3, TAG: 4, NOMBRE: 5 };
const req = (clan, clanTag) => ({
  clan, clanTag, minT: { activo: true, qty: 1000 }, ataques: { activo: false }, torneos: { activo: false },
  barcos: { activo: false }, reaccion: { activo: false }, whatsapp: { activo: false }, delta: 0, idFila: 'S1', semanas: [{ temporada: 5, semana: 2 }], premios: ''
});
// La API dice «乂Clan Uno™»; el Directorio dice «Clan Uno» (sin adornos): por nombre no calzaban.
const bloque = [req('乂Clan Uno™', '#AAA'), req('Clan Dos', '#BBB')];
const dir = [
  ['Activo', 'Clan Uno', '#AAA', '#P1', 'Ana'],
  ['Activo', 'Clan Dos', '#BBB', '#P2', 'Beto'],
  ['Activo', 'Clan Dos', '', '#P3', 'Caro'],      // sin Clan_Tag: respaldo por nombre
  ['Activo', 'Clan Uno', '#AAA', '#P4', 'Dani'],   // ya salió de los clanes Terna
  ['Inactivo', 'Clan Uno', '#AAA', '#P5', 'Eva']
];
const semanal = { '#P1': { trofeosProm: 1500 }, '#P2': { trofeosProm: 1200 }, '#P3': { trofeosProm: 1100 }, '#P4': { trofeosProm: 2000 }, '#P5': { trofeosProm: 3000 } };
let rosterCompleto = true;
const sandbox = {
  DC, CFG: { TERNA_TAGS: ['#AAA', '#BBB'] }, Logger: { log: () => {} },
  _webAuthValidar: () => true,
  _getConfigMasRecienteCategoria: () => bloque,
  _getSs: () => ({}), _getCtx: () => ({ temporada: 5 }), _getTemporadaMostrarExtra: () => 5,
  _ordenarSemanasSorteoDoc: (s) => s, _etiquetaSemanaSorteoDoc: () => 'T5 S2',
  _getTrofeosYAtaquesSemanalesPorTag: () => semanal, _contarTorneosPorTagEnSemanas: () => ({}),
  _webLeerDirectorioComoDC: () => ({ filas: dir }), _leerDirectorioFisicoComoDC: () => dir,
  _rosterTernaVigente_: () => ({ completo: rosterCompleto, porTag: { P1: {}, P2: {}, P3: {} } }),
  _yaNoEstaEnTerna_: (r, t) => r.completo && !r.porTag[String(t).replace('#', '')],
  _getClanTagByName: (n) => ({ 'Clan Dos': '#BBB' })[n] || '',
  _medallasExigidas_: (m) => m, _factorMedallasPorExentos_: () => 1, _ataquesCumplenRequisito: () => true,
  _medidorEmpieza_: () => 0, _medidorTermina_: () => {}, _ncFmtNum: (n) => String(n),
  _motivoSemanasPendientesSorteo_: () => '', // §PF736: las semanas ya terminaron (su prueba está en prueba_sorteo_ingreso_tardio.js)
  _clanYaCruzoMetaEnPeriodo: () => false // §PF736: sin cruce de meta en esta prueba (la rebaja por ingreso tardío tiene la suya)
};
vm.createContext(sandbox);
const s27 = leer('27_Torneos_Sorteos_Requisitos.gs');
['_clanTagNorm_', '_clanTagDeFilaORespaldo_'].forEach((f) => vm.runInContext(extraer(s27, f), sandbox));
vm.runInContext(extraer(leer('28_Torneos_Docs.gs'), '_ajusteIngresoTardioSorteo_'), sandbox); // §PF736
vm.runInContext(extraer(leer('37_Web_API.gs'), '_webSorteoCalificados'), sandbox);
vm.runInContext(extraer(leer('29_Docs_NoCalificados.gs'), '_evaluarCalificacionSorteo_'), sandbox);
const igual = (a, b, msg) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), msg);
const nombres = (r) => r.clanes.map((c) => c.nombre + ':' + c.calificados.map((p) => p.nombre).join(','));

// 1) Web: el clan con nombre distinto ya no queda fuera; la fila sin Clan_Tag usa el nombre de respaldo; quien salió no entra.
let r = sandbox._webSorteoCalificados('t', '', false);
assert.ok(r.ok);
igual(nombres(r), ['乂Clan Uno™:Ana', 'Clan Dos:Beto,Caro']);
igual(r.clanes.map((c) => c.clanTag), ['#AAA', '#BBB'], 'el Tag sale del bloque, no del nombre');

// 2) Sin los miembros de algún clan no se descarta a nadie (como §PF632).
rosterCompleto = false;
r = sandbox._webSorteoCalificados('t', '', false);
igual(nombres(r), ['乂Clan Uno™:Ana,Dani', 'Clan Dos:Beto,Caro']);
rosterCompleto = true;

// 3) Documento: mismos evaluados, agrupados con el nombre del bloque (la clave de ordenClanes).
const ev = sandbox._evaluarCalificacionSorteo_({ temporada: 5 });
igual(ev.evaluados.map((e) => e.nombre + '@' + e.clan), ['Ana@乂Clan Uno™', 'Beto@Clan Dos', 'Caro@Clan Dos']);
ev.evaluados.forEach((e) => assert.ok(ev.ordenClanes.indexOf(e.clan) >= 0, 'clan agrupable: ' + e.clan));

// 4) Ganadores del torneo: con periodIndex sospechoso no se reescribe el documento.
let escribio = false, leyoGuerra = false;
const sbT = {
  CFG: { SHEETS: { T_ASISTENCIA: 'TA', T_LISTA: 'TL' } }, TL: { ID: 1, FECHA: 2 }, TL_TOTAL_COLS: 2, Logger: { log: () => {} },
  _tdTiempos_: () => () => {},
  _getSs: () => ({ getSheetByName: () => ({ getLastRow: () => 5, getRange: () => ({ getValues: () => [['T1', new Date(2026, 11, 10)]] }) }) }),
  _getIdVigenteExtra: () => 'T1',
  _topNTrasResoluciones: () => [], _getParticipantesFusionadosPorTorneo: () => ({ participantes: [] }),
  _getTemporadaMostrarExtra: () => 5, _clonarCtxParaTemporada: (c) => c,
  _getDatosGuerraParaControl: () => { leyoGuerra = true; return {}; },
  _getAtaquesYExentosSemanaActualPorTag: () => ({}), _getTrofeosGuerraAcumuladosPorTagParaTemporada: () => ({}),
  _getMinTClanMaps: () => ({ byTag: {} }), _ataquesMinTorneoPorTagClan: () => ({}),
  _escribirDocGanadores: () => { escribio = true; }, NOMBRE_DOC_GANADORES_TORNEO: 'G', DOC_ID_GANADORES_TORNEO: 'x'
};
vm.createContext(sbT);
vm.runInContext(extraer(leer('28_Torneos_Docs.gs'), 'actualizarDocGanadoresTorneo'), sbT);
sbT.actualizarDocGanadoresTorneo({ temporada: 5, periodIndexSospechoso: true });
assert.ok(!escribio && !leyoGuerra, 'con período sospechoso no lee la guerra ni escribe');
sbT.actualizarDocGanadoresTorneo({ temporada: 5, periodIndexSospechoso: false });
assert.ok(escribio, 'sin sospecha escribe como antes');

console.log('OK: sorteo por Tag del clan, sin los que salieron, y ganadores de torneo con la guarda del período (4 casos).');
