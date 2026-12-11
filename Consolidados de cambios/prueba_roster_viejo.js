// Prueba de §PF736 punto 4 (11-dic-2026): un roster de respaldo viejo no descarta a nadie.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_roster_viejo.js"
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '30_Mensajes.gs'), 'utf8');
const ext = (n) => { const i = src.indexOf('function ' + n + '('); assert.ok(i >= 0); return src.slice(i, src.indexOf('\n}\n', i) + 3); };
const H = 60 * 60 * 1000, MAX = 3 * H, ahora = 1e12;
const miembros = (t) => ({ members: [{ tag: t }], info: { name: 'c' } });
const sb = { CFG: { TERNA_TAGS: ['#A', '#B'] }, CLANES_SIN_API_MAX_EDAD_MS: MAX, cleanTag: (t) => String(t).replace('#', '').toUpperCase(), esTagOculto: () => false,
  CACHE_CLAN_DATA: { '#A': miembros('#P1'), '#B': miembros('#P2') }, CLANES_INFO_RESPALDO: [], CLANES_INFO_RESPALDO_TS: 0,
  _clanesBasicoDesdeApiEnEstaEjecucion: true, CLANES_SIN_API_TS_CARGADO: 0, Date: { now: () => ahora } };
vm.createContext(sb);
['_tagsRosterViejos_', '_rosterTernaVigente_', '_yaNoEstaEnTerna_'].forEach((f) => vm.runInContext(ext(f), sb));
const J = JSON.stringify;
assert.strictEqual(J(sb._tagsRosterViejos_(['#A', '#B'], [], 0, true, 0, MAX, ahora)), '[]', 'captura de esta ejecución');
assert.strictEqual(J(sb._tagsRosterViejos_(['#A', '#B'], ['#B'], ahora - 5 * H, true, 0, MAX, ahora)), '["#B"]', 'respaldo de 5 h');
assert.strictEqual(J(sb._tagsRosterViejos_(['#A', '#B'], ['#B'], ahora - 1 * H, true, 0, MAX, ahora)), '[]', 'respaldo de 1 h sirve');
assert.strictEqual(J(sb._tagsRosterViejos_(['#A', '#B'], ['#B'], 0, true, 0, MAX, ahora)), '["#B"]', 'respaldo sin hora conocida');
assert.strictEqual(J(sb._tagsRosterViejos_(['#A', '#B'], [], 0, false, ahora - 4 * H, MAX, ahora)), '["#A","#B"]', 'lectura sin API vieja');
// Con el clan B de respaldo viejo, el roster queda incompleto y no se descarta a nadie (ni a quien entró después).
sb.CLANES_INFO_RESPALDO = ['#B']; sb.CLANES_INFO_RESPALDO_TS = ahora - 5 * H;
let r = sb._rosterTernaVigente_();
assert.strictEqual(r.completo, false);
assert.strictEqual(sb._yaNoEstaEnTerna_(r, '#NUEVO'), false, 'quien entró después no sale');
sb.CLANES_INFO_RESPALDO_TS = ahora - 1 * H;
r = sb._rosterTernaVigente_();
assert.strictEqual(r.completo, true);
assert.strictEqual(sb._yaNoEstaEnTerna_(r, '#NUEVO'), true, 'con roster al día sí se descarta a quien ya no está');
console.log('OK: roster de respaldo viejo no descarta a nadie (7 casos).');
