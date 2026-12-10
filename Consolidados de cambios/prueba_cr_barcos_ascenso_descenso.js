// Prueba de la regla de barcos de CR_Lista (§PF730; decisión de la usuaria, 10-dic-2026): el máximo de ataques a barcos de Ascenso debe ser ≤ al de Descenso,
// y si Descenso lo pide, Ascenso también. Carga la función real _validarCoherenciaCRLista y _clavesSemanasCR_ de Base/src/26_Torneos_Core.gs.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cr_barcos_ascenso_descenso.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica de la validación y el ejemplo de la usuaria.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '26_Torneos_Core.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
const sandbox = {};
vm.createContext(sandbox);
['_clavesSemanasCR_', '_validarCoherenciaCRLista'].forEach(n => vm.runInContext(extraer(n), sandbox));

const SEM = [{ temporada: 5, semana: 2 }];
const rol = (q) => ({ activo: q > 0, qty: q });
function fila(barcos, minVet, atqVet) {   // un clan; los tres roles llevan los mismos mínimos (desde §PF731 8c no puede haber un rol con Min_CR y Ataques apagados)
  return {
    semanas: SEM, barcos: barcos === null ? { activo: false, qty: null } : { activo: true, qty: barcos },
    porClan: [{ clan: 'C1', minCR: { miembro: rol(minVet), veterano: rol(minVet), colider: rol(minVet) }, ataques: { miembro: rol(atqVet), veterano: rol(atqVet), colider: rol(atqVet) } }]
  };
}
const asc = (b) => fila(b, 2800, 16), desc = (b) => fila(b, 2000, 12);
const ok = (a, d) => sandbox._validarCoherenciaCRLista(a, d);

// Ejemplo de la usuaria: Veterano, 16 ataques, 3000 medallas, 6 ataques a barcos; Descenso con máximo 4.
// Cumple el Ascenso si 6 ≤ máx. Asc; no cumple el Descenso si 6 > 4. Ambas cosas a la vez = contradicción.
const BARCOS_JUGADOR = 6;
assert.ok(BARCOS_JUGADOR <= 8 && !(BARCOS_JUGADOR <= 4), 'el ejemplo: con Asc sin límite u 8 y Desc 4, el jugador de 6 barcos subía y bajaba');

// 1) Las tres configuraciones que antes dejaban salir a la misma persona en las dos propuestas ahora se rechazan.
[null, 8, 5].forEach(maxAsc => {
  const r = ok(asc(maxAsc), desc(4));
  assert.strictEqual(r.ok, false, 'Asc ' + maxAsc + ' con Desc 4 debe rechazarse');
  assert.ok(r.errores.some(e => e.indexOf('Barcos') === 0), 'el error debe nombrar Barcos');
  let hayContradiccion = false;   // confirma que en ese caso existía un jugador que subía y bajaba a la vez
  for (let b = 0; b <= 12; b++) if ((maxAsc === null || b <= maxAsc) && !(b <= 4)) hayContradiccion = true;
  assert.ok(hayContradiccion, 'Asc ' + maxAsc + ' con Desc 4 debía dejar a alguien en las dos propuestas');
});
// 2) Configuraciones válidas: Asc ≤ Desc, iguales, y sin límite en los dos.
[[4, 4], [3, 4], [0, 4], [null, null], [0, 0]].forEach(([a, d]) => {
  const r = ok(asc(a), desc(d));
  assert.strictEqual(r.ok, true, 'Asc ' + a + ' con Desc ' + d + ' debe aceptarse: ' + r.errores.join(' | '));
});
// 3) Con una configuración válida nadie cumple Ascenso y no cumple Descenso, para cualquier cantidad de barcos de 0 a 12.
[[4, 4], [3, 4], [0, 4], [2, 6]].forEach(([a, d]) => {
  for (let b = 0; b <= 12; b++) {
    const subeSinCumplirDesc = (b <= a) && !(b <= d);
    assert.strictEqual(subeSinCumplirDesc, false, 'Asc ' + a + ' / Desc ' + d + ' con ' + b + ' barcos: sale en las dos');
  }
});
// 4) Cero es un límite real (ningún ataque a barcos), no «sin límite».
assert.strictEqual(ok(asc(null), desc(0)).ok, false);
assert.strictEqual(ok(asc(1), desc(0)).ok, false);
assert.strictEqual(ok(asc(0), desc(0)).ok, true);
// Descenso sin límite y Ascenso con límite también se rechaza (el requisito va activo en los dos o apagado en los dos).
assert.strictEqual(ok(asc(4), desc(null)).ok, false);
assert.strictEqual(ok(asc(0), desc(null)).ok, false);
// 5) Las semanas distintas siguen rechazándose (parte 1 de §PF730) y los mínimos de ataques y medallas siguen validándose.
const a2 = asc(4); a2.semanas = [{ temporada: 5, semana: 1 }];
assert.strictEqual(ok(a2, desc(4)).ok, false);
assert.strictEqual(ok(fila(4, 1500, 16), desc(4)).ok, false, 'medallas de Ascenso menores que las de Descenso');
assert.strictEqual(ok(fila(4, 2800, 10), desc(4)).ok, false, 'ataques de Ascenso menores que los de Descenso');
// 6) Miembro activo y WhatsApp: iguales en las dos filas (los dos activos o los dos apagados); distintos se rechaza, en cualquier sentido.
[['miembroActivo', 'Miembro activo'], ['whatsapp', 'WhatsApp']].forEach(([campo, nombre]) => {
  [[true, true], [false, false]].forEach(([a, d]) => {
    const A = asc(4), D = desc(4); A[campo] = { activo: a }; D[campo] = { activo: d };
    assert.strictEqual(ok(A, D).ok, true, nombre + ' igual (' + a + '/' + d + ') debe aceptarse');
  });
  [[true, false], [false, true]].forEach(([a, d]) => {
    const A = asc(4), D = desc(4); A[campo] = { activo: a }; D[campo] = { activo: d };
    const r = ok(A, D);
    assert.strictEqual(r.ok, false, nombre + ' distinto (' + a + '/' + d + ') debe rechazarse');
    assert.ok(r.errores.some(e => e.indexOf(nombre) === 0), 'el error debe nombrar ' + nombre);
  });
});
// 7) Min_CR y Ataques por rol: activos en las dos filas o apagados en las dos (el caso 2 del ejemplo: medallas apagadas en Ascenso y 2000 en Descenso).
['minCR', 'ataques'].forEach(campo => ['miembro', 'veterano', 'colider'].forEach(r => {
  const A = asc(4), D = desc(4);
  A.porClan[0][campo][r] = rol(0); D.porClan[0][campo][r] = rol(r === 'veterano' ? (campo === 'minCR' ? 2000 : 12) : 5);
  assert.strictEqual(ok(A, D).ok, false, campo + ' / ' + r + ': apagado en Ascenso y activo en Descenso debe rechazarse');
  const A2 = asc(4), D2 = desc(4);
  A2.porClan[0][campo][r] = rol(r === 'veterano' ? (campo === 'minCR' ? 2800 : 16) : 9); D2.porClan[0][campo][r] = rol(0);
  assert.strictEqual(ok(A2, D2).ok, false, campo + ' / ' + r + ': activo en Ascenso y apagado en Descenso debe rechazarse');
}));
// 8) §PF731 8c (decisión de la usuaria, 10-dic-2026: «que se rechace»): un clan y rango con Min_CR y Ataques apagados en las dos filas se rechaza.
['miembro', 'veterano', 'colider'].forEach(r => {
  const A = asc(4), D = desc(4);
  [A, D].forEach(f => { f.porClan[0].minCR[r] = rol(0); f.porClan[0].ataques[r] = rol(0); });
  const res = ok(A, D);
  assert.strictEqual(res.ok, false, r + ': Min_CR y Ataques apagados en las dos filas debe rechazarse');
  assert.ok(res.errores.some(e => /Min_CR y Ataques están apagados/.test(e)), r + ': el error debe decirlo');
  // Con solo uno de los dos apagado en las dos filas (Min_CR sin Ataques, o al revés) sigue siendo válido.
  const A1 = asc(4), D1 = desc(4);
  [A1, D1].forEach(f => { f.porClan[0].minCR[r] = rol(0); });
  assert.strictEqual(ok(A1, D1).ok, true, r + ': solo Min_CR apagado en las dos filas es válido');
  const A2 = asc(4), D2 = desc(4);
  [A2, D2].forEach(f => { f.porClan[0].ataques[r] = rol(0); });
  assert.strictEqual(ok(A2, D2).ok, true, r + ': solo Ataques apagado en las dos filas es válido');
});
assert.strictEqual(ok(asc(4), desc(4)).ok, true);
console.log('OK: reglas de CR_Lista (barcos Ascenso ≤ Descenso; Miembro activo y WhatsApp iguales) y ejemplo de la usuaria');
