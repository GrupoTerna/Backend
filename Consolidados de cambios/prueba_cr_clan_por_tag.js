// Prueba de §PF731 (10-dic-2026): Cambio de rango busca el bloque del clan por Tag (con el nombre de respaldo) y avisa de quien no pudo ubicar, en vez de omitir el clan en silencio.
// Carga las funciones reales _indicePorClanTagCR_ y _calcularPropuestasCambioRango de Base/src/26_Torneos_Core.gs; lo demás se simula.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cr_clan_por_tag.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '26_Torneos_Core.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
const DC = { ESTADO: 1, CLAN: 2, CLAN_TAG: 3, TAG: 4 };
let directorio = [];
const bloque = (clan, clanTag) => ({ clan, clanTag, minCR: {}, ataques: {} });
const filaCR = (id) => ({ idFila: id, semanas: [{ temporada: 5, semana: 2 }], miembroActivo: { activo: false }, porClan: [bloque('Clan Uno™', '#AAA'), bloque('乂Clan Dos', '#BBB')] });
const sandbox = {
  DC, Logger: { log: () => {} },
  cleanTag: (t) => String(t || '').replace('#', '').toUpperCase(),
  _ULTIMO_DIAGNOSTICO_GUERRA_CSV: null,
  _getFilaCRListaPorId: filaCR,
  _validarCoherenciaCRLista: () => ({ ok: true, errores: [] }),
  _getSs: () => ({}),
  _getCtx: () => ({ temporada: 5, sectionIndex: 4, periodIndex: 14, periodIndexSospechoso: false }),
  _semanasPendientesCR: () => [],
  _ascensoPuedeAdelantarse_: () => false,
  _fechaInicioSemanasCR: () => null,
  _getTrofeosYAtaquesSemanalesPorTag: () => ({}),
  _ventanasHistorialParaDescensoCR_: () => ({}),
  _leerCambiosDeCorridaCR_: () => ({}),
  _getDatosGuerraParaControl: () => ({}),
  _leerDirectorioFisicoComoDC: () => directorio,
  _clanActualPorTagCR_: () => ({}),
  _desglosePorClanCR_: () => ({}),
  _clanesFamiliaSinRoster_: () => []
};
vm.createContext(sandbox);
vm.runInContext(extraer('_indicePorClanTagCR_'), sandbox);
const igual = (a, b, msg) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), msg);

// 1) El índice por Tag usa el Tag limpio y no pierde bloques; ignora los bloques sin clanTag.
const idx = sandbox._indicePorClanTagCR_(filaCR('A1'));
igual(Object.keys(idx), ['AAA', 'BBB'], 'indexa por el Tag sin «#»');
assert.strictEqual(idx.AAA.clan, 'Clan Uno™');
igual(Object.keys(sandbox._indicePorClanTagCR_({ porClan: [{ clan: 'x' }] })), [], 'sin clanTag no entra');
igual(Object.keys(sandbox._indicePorClanTagCR_(null)), [], 'sin fila no falla');

// 2) _calcularPropuestasCambioRango: se prueba la lógica de ubicación leyendo el código real (la función completa depende de demasiadas hojas para simularla entera).
const fn = extraer('_calcularPropuestasCambioRango');
assert.ok(fn.includes('porClanTagAscenso[clanTagDir]  || porClanAscenso[clan]'), 'busca primero por Tag y deja el nombre de respaldo (Ascenso)');
assert.ok(fn.includes('porClanTagDescenso[clanTagDir] || porClanDescenso[clan]'), 'busca primero por Tag y deja el nombre de respaldo (Descenso)');
assert.ok(fn.includes('resultado.avisos'), 'informa los jugadores que no pudo ubicar');
assert.ok(/!clanTagDir && clan\)\s*clanesSinBloque/.test(fn), 'solo cuenta como no ubicados a los de fila sin Clan_Tag');

// 3) La ubicación de una fila del Directorio, con la misma expresión del código, en los cuatro casos que importan.
function ubicar(filaDir, idxTag, porNombre) {
  const clanTagDir = sandbox.cleanTag(filaDir[DC.CLAN_TAG - 1]);
  return idxTag[clanTagDir] || porNombre[filaDir[DC.CLAN - 1]];
}
const porNombre = { 'Clan Uno™': idx.AAA, '乂Clan Dos': idx.BBB };
assert.strictEqual(ubicar(['Activo', 'Clan Uno', '#AAA', '#P'], idx, porNombre), idx.AAA, 'nombre cambiado en el Directorio, pero el Tag coincide: se ubica');
assert.strictEqual(ubicar(['Activo', 'Clan Uno™', '', '#P'], idx, porNombre), idx.AAA, 'sin Clan_Tag y el nombre coincide: se ubica por nombre');
assert.strictEqual(ubicar(['Activo', 'Clan Uno', '', '#P'], idx, porNombre), undefined, 'sin Clan_Tag y nombre distinto: no se ubica (y se avisa)');
assert.strictEqual(ubicar(['Activo', 'Clan Externo', '#ZZZ', '#P'], idx, porNombre), undefined, 'clan externo con su Tag: fuera de la corrida, sin aviso');

console.log('OK: prueba_cr_clan_por_tag.js');
