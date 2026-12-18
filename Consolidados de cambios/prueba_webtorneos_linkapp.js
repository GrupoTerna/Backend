// Prueba del §PF775 (H-043): _webTorneos() (37_Web_API.gs) solo entrega linkApp (con la contraseña de inscripción) a un administrador.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_webtorneos_linkapp.js". NO es una prueba en Apps Script real.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '37_Web_API.gs'), 'utf8');
const i = src.indexOf('function _webTorneos(');
assert.ok(i >= 0);
const fn = src.slice(i, src.indexOf('\n}\n', i) + 3);
const ctx = vm.createContext({
  CFG: { SHEETS: { T_LISTA: 'T_Lista' } }, TL_TOTAL_COLS: 5, TL: { ID: 1, FECHA: 2, CLAN: 3, CLAN_TAG: 4, ORGANIZADOR: 5, LINK_APP: 6 },
  _getSs: () => ({}), _parseSpanishDate: () => null,
  _resolverGruposContinuacionTorneos: () => ({ raizPorId: {}, grupoPorRaiz: {} }),
  _webGanadoresTorneoMasReciente: () => null,
});
vm.runInContext("var _fila = [ 'T1', new Date('2026-12-10T20:00:00Z'), 'Clan', '#C', 'Org', 'https://link.royaleapi.com/joinTournament?id=ABC&pass=secreto' ]; function _obtenerFilasConFallbackCSV() { return { origen: 'hoja', filas: [_fila] }; }", ctx);
vm.runInContext(fn, ctx);
const t = (o) => vm.runInContext('_webTorneos(' + JSON.stringify(o) + ')', ctx).torneos[0];
assert.strictEqual(t({ esAdmin: true }).linkApp, 'https://link.royaleapi.com/joinTournament?id=ABC&pass=secreto');
assert.strictEqual(t({ esAdmin: false }).linkApp, '');
assert.strictEqual(vm.runInContext('_webTorneos()', ctx).torneos[0].linkApp, '');
assert.strictEqual(t({ esAdmin: false }).id, 'T1');
console.log('OK: prueba_webtorneos_linkapp (admin, visitante y sin opciones)');
