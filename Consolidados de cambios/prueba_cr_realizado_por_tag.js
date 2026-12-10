// Prueba de §PF731 (10-dic-2026): al marcar «Realizado» las propuestas de Cambio de rango, el clan de la cuenta se compara por Tag (el nombre queda de respaldo).
// Carga la función real _decidirPropuestaCRRealizada_ de Base/src/24_Historial_Ascensos.gs; lo demás se simula.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cr_realizado_por_tag.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '24_Historial_Ascensos.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
const sandbox = {
  CFG: { TERNA_TAGS: ['#AAA', '#BBB', '#CCC', '#DDD'] },
  RANGO_ORDEN: ['Miembro', 'Veterano', 'Colíder', 'Líder']
};
vm.createContext(sandbox);
vm.runInContext(extraer('_decidirPropuestaCRRealizada_'), sandbox);
const decidir = sandbox._decidirPropuestaCRRealizada_;

// 1) Ascenso aplicado, con el clan renombrado en el Directorio: por Tag se marca.
let d = decidir({ tipo: 'Ascenso', clan: 'Clan Dos™', clanTag: '#BBB', rango2: 'Veterano' }, { activo: true, clan: '乂Clan Dos', clanTag: '#BBB', rango: 'Veterano' });
assert.strictEqual(d.realizada, true, 'Ascenso con clan renombrado: realizado');
// 2) Mismo nombre pero otro Tag: se movió de clan, no se marca y se avisa.
d = decidir({ tipo: 'Degradación', clan: 'Clan Dos', clanTag: '#BBB', rango2: 'Miembro' }, { activo: true, clan: 'Clan Dos', clanTag: '#CCC', rango: 'Miembro' });
assert.strictEqual(d.realizada, false);
assert.ok(/movió/.test(d.nota), d.nota);
// 3) Fila vieja sin Clan_Tag: respaldo por nombre (igual que antes).
d = decidir({ tipo: 'Ascenso', clan: 'Clan Dos', clanTag: '', rango2: 'Veterano' }, { activo: true, clan: 'clan dos', clanTag: '#BBB', rango: 'Colíder' });
assert.strictEqual(d.realizada, true, 'sin Clan_Tag en la propuesta: compara el nombre');
// 4) Ascenso de clan: el destino del comentario (nombre de CR_Lista) no coincide con el Directorio, pero el Tag es el del clan anterior en CFG.TERNA_TAGS.
d = decidir({ tipo: 'Ascenso de clan', clan: 'Clan Dos', clanTag: '#BBB', comentario: 'Cumple. Sube al clan Grupo乂Terna™ como miembro.' }, { activo: true, clan: 'Grupo Terna', clanTag: '#AAA', rango: 'Miembro' });
assert.strictEqual(d.realizada, true, 'Ascenso de clan por Tag');
d = decidir({ tipo: 'Ascenso de clan', clan: 'Clan Dos', clanTag: '#BBB', comentario: 'Sube al clan Grupo乂Terna™ como miembro.' }, { activo: true, clan: 'Clan Dos', clanTag: '#BBB', rango: 'Colíder' });
assert.strictEqual(d.realizada, false, 'sigue en su clan: no realizado');
// 5) Ascenso de clan de una fila sin Clan_Tag: respaldo por nombre.
d = decidir({ tipo: 'Ascenso de clan', clan: 'Clan Dos', clanTag: '', comentario: 'Sube al clan Grupo Terna como miembro.' }, { activo: true, clan: 'grupo terna', clanTag: '#AAA', rango: 'Miembro' });
assert.strictEqual(d.realizada, true, 'Ascenso de clan por nombre');

console.log('OK: prueba_cr_realizado_por_tag.js');
