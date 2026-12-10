// Prueba de la mitad que falta de una corrida de CR_Lista (§PF730; decisión de la usuaria, 10-dic-2026): si la vigente solo tiene Ascenso o solo Descenso, se genera la otra cumpliendo las reglas.
// Carga las funciones reales de Base/src/26_Torneos_Core.gs: _derivarMitadCRLista_, _completarMitadFaltanteDePar_, _validarCoherenciaCRLista y _clavesSemanasCR_.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cr_completar_par.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: no escribe en la hoja; solo comprueba la lógica pura.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '26_Torneos_Core.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let anterior = null;   // lo que devolvería _getParCompletoAnteriorCR_ (la corrida completa anterior)
const sandbox = { _getParCompletoAnteriorCR_: () => anterior };
vm.createContext(sandbox);
['_clavesSemanasCR_', '_validarCoherenciaCRLista', '_derivarMitadCRLista_', '_completarMitadFaltanteDePar_'].forEach(n => vm.runInContext(extraer(n), sandbox));
const ok = (a, d) => sandbox._validarCoherenciaCRLista(a, d);

const rol = (q) => ({ activo: q > 0, qty: q });
const CLANES = ['C1', 'C2', 'C3', 'C4'];
function fila(tipo, o) {   // o: { min: [mie, vet, col], atq: [mie, vet, col], barcos: n|null, miembro: bool, wsp: bool }
  return {
    idFila: (tipo === 'Ascenso' ? 'A' : 'D') + '_T5_S1_1', tipo, fecha: new Date(2026, 11, 7), hora: null, organizador: 'Org', tagOrg: '#ABC', temporada: 6,
    semanas: [{ temporada: 5, semana: 1 }, { temporada: 5, semana: 2 }],
    barcos: o.barcos === null || o.barcos === undefined ? { activo: false, qty: null } : { activo: true, qty: o.barcos },
    miembroActivo: { activo: !!o.miembro }, whatsapp: { activo: !!o.wsp }, estado: 'Planificado', comentario: '',
    porClan: CLANES.map(c => ({ clan: c, minCR: { miembro: rol(o.min[0]), veterano: rol(o.min[1]), colider: rol(o.min[2]) }, ataques: { miembro: rol(o.atq[0]), veterano: rol(o.atq[1]), colider: rol(o.atq[2]) } }))
  };
}
const asc = (o) => fila('Ascenso', o), desc = (o) => fila('Descenso', o);

// 1) Falta el Descenso, sin corrida anterior: se copia lo del Ascenso (que cumple las reglas por ser igual) y pasa la validación.
let A = asc({ min: [1500, 2800, 3000], atq: [0, 16, 16], barcos: 4, miembro: true, wsp: false });
let r = sandbox._completarMitadFaltanteDePar_({ ascenso: A, descenso: null });
assert.strictEqual(r.derivada, 'Descenso');
assert.strictEqual(ok(A, r.descenso).ok, true);
assert.strictEqual(r.descenso.barcos.qty, 4); assert.strictEqual(r.descenso.miembroActivo.activo, true); assert.strictEqual(r.descenso.whatsapp.activo, false);
assert.strictEqual(sandbox._clavesSemanasCR_(r.descenso.semanas), 'T5_S1,T5_S2', 'mismas semanas');

// 2) Falta el Descenso, con una corrida anterior cuyo Descenso era más flojo (2000, 12, barcos 6): se usa lo del mes anterior donde cabe (mínimos ≤ Ascenso; barcos ≥ el de Ascenso).
anterior = { ascenso: asc({ min: [1500, 2800, 3000], atq: [0, 16, 16], barcos: 4 }), descenso: desc({ min: [1500, 2000, 2500], atq: [0, 12, 12], barcos: 6 }) };
r = sandbox._completarMitadFaltanteDePar_({ ascenso: A, descenso: null });
assert.strictEqual(r.descenso.porClan[0].minCR.veterano.qty, 2000);
assert.strictEqual(r.descenso.porClan[0].ataques.veterano.qty, 12);
assert.strictEqual(r.descenso.porClan[0].minCR.colider.qty, 2500);
assert.strictEqual(r.descenso.barcos.qty, 6);
assert.strictEqual(ok(A, r.descenso).ok, true);

// 3) Falta el Ascenso: con el Descenso de 2000 / 12 / barcos 6 y un Ascenso anterior de 2800 / 16 / barcos 4, sale ese Ascenso (≥ en medallas y ataques, ≤ en barcos).
const D = desc({ min: [1500, 2000, 2500], atq: [0, 12, 12], barcos: 6, miembro: true, wsp: true });
r = sandbox._completarMitadFaltanteDePar_({ ascenso: null, descenso: D });
assert.strictEqual(r.derivada, 'Ascenso');
assert.strictEqual(r.ascenso.porClan[0].minCR.veterano.qty, 2800);
assert.strictEqual(r.ascenso.barcos.qty, 4);
assert.strictEqual(ok(r.ascenso, D).ok, true);

// 4) El valor del mes anterior que no cabe se reemplaza por el de la mitad que hay. Descenso que hay con 3500 medallas y un Ascenso anterior de 2800 (menor): sale 3500. Barcos: Descenso que hay con 2 y Ascenso anterior de 4 (mayor): sale 2.
anterior = { ascenso: asc({ min: [1500, 2800, 3000], atq: [0, 16, 16], barcos: 4 }), descenso: desc({ min: [1500, 2000, 2500], atq: [0, 12, 12], barcos: 6 }) };
const D2 = desc({ min: [1500, 3500, 3500], atq: [0, 12, 12], barcos: 2 });
r = sandbox._completarMitadFaltanteDePar_({ ascenso: null, descenso: D2 });
assert.strictEqual(r.ascenso.porClan[0].minCR.veterano.qty, 3500);
assert.strictEqual(r.ascenso.barcos.qty, 2);
assert.strictEqual(ok(r.ascenso, D2).ok, true);

// 5) Requisitos apagados en la mitad que hay quedan apagados en la que se genera (siempre se evalúan los dos): sin barcos, sin medallas de Miembro.
anterior = { ascenso: asc({ min: [500, 2800, 3000], atq: [4, 16, 16], barcos: 4, miembro: true, wsp: true }), descenso: desc({ min: [300, 2000, 2500], atq: [3, 12, 12], barcos: 6, miembro: true, wsp: true }) };
// §PF731 8c: el Miembro sin medallas lleva Ataques activo (Min_CR y Ataques apagados a la vez ya no se aceptan).
A = asc({ min: [0, 2800, 3000], atq: [4, 16, 16], barcos: null, miembro: false, wsp: false });
r = sandbox._completarMitadFaltanteDePar_({ ascenso: A, descenso: null });
assert.strictEqual(r.descenso.barcos.activo, false);
assert.strictEqual(r.descenso.porClan[0].minCR.miembro.activo, false);
assert.strictEqual(r.descenso.miembroActivo.activo, false);
assert.strictEqual(ok(A, r.descenso).ok, true);

// 6) Un par completo no se toca.
r = sandbox._completarMitadFaltanteDePar_({ ascenso: A, descenso: r.descenso });
assert.strictEqual(r.derivada, '');
assert.strictEqual(sandbox._completarMitadFaltanteDePar_({ ascenso: null, descenso: null }).derivada, '');

// 7) Prueba aleatoria: para cualquier mitad que hay (coherente consigo misma) y cualquier corrida anterior, la que se genera cumple las reglas (5000 casos por tipo).
let sem = 12345; const azar = () => (sem = (sem * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const pick = (n) => Math.floor(azar() * (n + 1));
function azarOpc() {
  const act = azar() < 0.7;
  const min = [1500, 1, 2].map(() => (act && azar() < 0.8) ? 100 * (1 + pick(40)) : 0), atq = [0, 1, 2].map(() => (act && azar() < 0.8) ? 1 + pick(16) : 0);
  // §PF731 8c: ningún rol queda con Min_CR y Ataques apagados a la vez (la validación lo rechaza); si salió así, se activa Ataques.
  for (let i = 0; i < 3; i++) if (min[i] === 0 && atq[i] === 0) atq[i] = 1 + pick(16);
  return { min, atq, barcos: azar() < 0.6 ? pick(8) : null, miembro: azar() < 0.5, wsp: azar() < 0.5 };
}
for (let k = 0; k < 5000; k++) {
  anterior = azar() < 0.2 ? null : { ascenso: asc(azarOpc()), descenso: desc(azarOpc()) };
  const o = azarOpc();
  const rA = sandbox._completarMitadFaltanteDePar_({ ascenso: asc(o), descenso: null });
  assert.strictEqual(rA.derivada, 'Descenso', 'caso ' + k);
  assert.strictEqual(ok(rA.ascenso, rA.descenso).ok, true, 'Descenso generado, caso ' + k + ': ' + ok(rA.ascenso, rA.descenso).errores.join(' | '));
  const rD = sandbox._completarMitadFaltanteDePar_({ ascenso: null, descenso: desc(o) });
  assert.strictEqual(rD.derivada, 'Ascenso', 'caso ' + k);
  assert.strictEqual(ok(rD.ascenso, rD.descenso).ok, true, 'Ascenso generado, caso ' + k + ': ' + ok(rD.ascenso, rD.descenso).errores.join(' | '));
}
console.log('OK: mitad que falta de CR_Lista generada cumpliendo las reglas (casos fijos y 10 000 aleatorios)');
