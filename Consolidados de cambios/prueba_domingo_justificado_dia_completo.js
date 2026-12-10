// Prueba del domingo «Justificado» como día completo en Cambio de rango (§PF730; decisión de la usuaria, 9-dic-2026).
// Carga las funciones reales de Base/src: _exentosDia_, _opcAtaquesDia_, _opcPuntajeDia_ y _semanaCR_ (22_ControlCalendario.gs);
// _totalesSemanaDesdeAcumulados, _ataquesCumplenRequisito, _fameCumpleRequisito y _factorMedallasPorExentos_ (28_Torneos_Docs.gs).
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_domingo_justificado_dia_completo.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la aritmética de los días.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
function leer(archivo) { return fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', archivo), 'utf8'); }
function extraer(src, nombre) {   // texto de una función de primer nivel, hasta su llave de cierre en columna 0
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  const j = src.indexOf('\n}\n', i);
  return src.slice(i, j + 3);
}
const s22 = leer('22_ControlCalendario.gs'), s28 = leer('28_Torneos_Docs.gs');
const sandbox = { Logger: { log() {} } };
vm.createContext(sandbox);
['_exentosDia_', '_opcAtaquesDia_', '_opcPuntajeDia_', '_semanaCR_'].forEach(n => vm.runInContext(extraer(s22, n), sandbox));
['_totalesSemanaDesdeAcumulados', '_ataquesCumplenRequisito', '_fameCumpleRequisito', '_factorMedallasPorExentos_'].forEach(n => vm.runInContext(extraer(s28, n), sandbox));

// Medallas de un día según sus ataques, con puntuaciones reales (10-dic-2026, corrección de la usuaria: no existe «175 por ataque»; cada ataque da 250, 200, 125, 100, 75 o 0).
// 4 ataques = 3 PvP de 200 + 1 PvP de 100 = 700; 2 ataques = 1 duelo de 250 + 1 duelo de 100 = 350; 3 = 200 + 200 + 100; 1 = 200.
const MED = { 0: 0, 1: 200, 2: 350, 3: 500, 4: 700 };
// Una semana: [jueves, viernes, sábado] normales y un domingo «Justificado» de un clan que no cruzó la meta (lo hecho cuenta: justificadoCuenta).
function semana(atq, domAtq, medDom) {
  const dias = {};
  let acumA = 0, acumF = 0;
  atq.forEach((a, d) => { acumA += a; acumF += MED[a]; dias['dia_' + d] = { ataques: a, puntaje: MED[a], barcos: 0, ataquesAcum: acumA, fameAcum: acumF }; });
  acumA += domAtq; acumF += medDom;
  dias.dia_3 = { ataques: domAtq, puntaje: medDom, barcos: 0, ataquesAcum: acumA, fameAcum: acumF, opcional: true, justificado: true, justificadoCuenta: true, ataquesOpc: 0, puntajeOpc: 0 };
  return dias;
}
// Lo que arma _getTrofeosYAtaquesSemanalesPorTag() para una sola semana (mismas sumas que ese código).
function promedios(sem) {
  const tot = sandbox._totalesSemanaDesdeAcumulados(sem);
  let exentos = 0, atqOpc = 0, fameOpc = 0;
  for (let d = 0; d < 4; d++) {
    const dd = sem['dia_' + d];
    if (dd && dd.opcional) { exentos += sandbox._exentosDia_(dd); atqOpc += sandbox._opcAtaquesDia_(dd); fameOpc += sandbox._opcPuntajeDia_(dd); }
  }
  return { semanasEval: 1, ataquesSuma: tot.ataques, ataquesExentos: exentos, ataquesEnOpcionales: atqOpc, fameSuma: tot.fame, fameEnOpcionales: fameOpc, ataquesProm: tot.ataques, fameProm: tot.fame };
}

// 1) El ejemplo de la revisión: jueves 4, viernes 4, sábado 0 y domingo justificado con 4 ataques. Antes daba 16 (cumplía); ahora el domingo vale 4 y nada más.
let p = promedios(semana([4, 4, 0], 4, 700));
assert.strictEqual(p.ataquesExentos, 0, 'atacó los 4 del domingo: no se exonera nada');
assert.strictEqual(sandbox._ataquesCumplenRequisito(p, 16), false, 'faltó el sábado: no cumple 16');
assert.strictEqual(sandbox._ataquesCumplenRequisito(p, 12), true, 'hizo 12 reales: cumple 12');

// 2) Domingo justificado sin atacar: se exoneran sus 4 y cumple con jueves a sábado hechos.
p = promedios(semana([4, 4, 4], 0, 0));
assert.strictEqual(p.ataquesExentos, 4);
assert.strictEqual(sandbox._ataquesCumplenRequisito(p, 16), true);

// 3) Domingo justificado con 2 ataques: se exoneran solo los 2 que faltaron. Con el sábado completo cumple; con el sábado en 2, le faltan 2.
p = promedios(semana([4, 4, 4], 2, 350));
assert.strictEqual(p.ataquesExentos, 2);
assert.strictEqual(sandbox._ataquesCumplenRequisito(p, 16), true);
p = promedios(semana([4, 4, 2], 2, 350));
assert.strictEqual(sandbox._ataquesCumplenRequisito(p, 16), false, 'sábado en 2 + domingo en 2 (+2 exonerados) = 14');

// 4) El domingo justificado vale lo mismo sin importar cuánto ataque: jueves a sábado completos cumplen con 0, 2 o 4 ataques el domingo.
[0, 1, 2, 3, 4].forEach(n => {
  const pp = promedios(semana([4, 4, 4], n, MED[n]));
  assert.strictEqual(pp.ataquesSuma - pp.ataquesEnOpcionales + pp.ataquesExentos, 16, 'domingo con ' + n + ' ataques: el semanal da 16');
});

// 5) Medallas: el mínimo baja solo por lo que faltó del domingo y cuentan las medallas hechas.
p = promedios(semana([4, 4, 4], 4, 700));            // 3 × 700 + 700 = 2800
assert.strictEqual(sandbox._factorMedallasPorExentos_(p), 1, 'domingo completo: el mínimo no baja');
assert.strictEqual(sandbox._fameCumpleRequisito(p, 2800), true);
assert.strictEqual(sandbox._fameCumpleRequisito(p, 2801), false);
p = promedios(semana([4, 4, 4], 0, 0));              // 2100, el mínimo baja a 75 %
assert.strictEqual(sandbox._fameCumpleRequisito(p, 2800), true, '2100 ≥ 75 % de 2800');
assert.strictEqual(sandbox._fameCumpleRequisito(p, 2801), false);
p = promedios(semana([4, 4, 4], 2, 350));            // 2450 con el mínimo bajado 2/16: 2800 × 0.875 = 2450
assert.strictEqual(sandbox._fameCumpleRequisito(p, 2800), true);
assert.strictEqual(sandbox._fameCumpleRequisito(p, 2801), false);

// 6) _semanaCR_ (hojas Control y Control_2) da lo mismo que la suma de arriba.
[[[4, 4, 0], 4, 0], [[4, 4, 4], 0, 4], [[4, 4, 4], 2, 2], [[4, 4, 2], 2, 2]].forEach(([atq, dom, exentosEsperados]) => {
  const sem = semana(atq, dom, MED[dom]);
  const cr = sandbox._semanaCR_(sem, false);   // el clan del domingo no cruzó la meta
  assert.strictEqual(cr.exentos, exentosEsperados, '_semanaCR_ ' + JSON.stringify(atq) + ' + ' + dom);
  assert.strictEqual(cr.exentos, promedios(sem).ataquesExentos, '_semanaCR_ y la suma de semanas coinciden');
});

// 7) Un día opcional normal (el clan ya cruzó) sigue exonerando 4; un domingo justificado de un clan que sí cruzó, también (todo lo hecho no cuenta).
assert.strictEqual(sandbox._exentosDia_({ opcional: true, ataques: 4 }), 4);
assert.strictEqual(sandbox._exentosDia_({ opcional: true, justificado: true, ataques: 3 }), 4, 'sin justificadoCuenta el día entero es opcional');
const semCruzo = semana([4, 4, 4], 4, 700);
assert.strictEqual(sandbox._semanaCR_(semCruzo, true).exentos, 4, 'clan que cruzó: día opcional entero');
assert.strictEqual(sandbox._semanaCR_(semCruzo, true).ataquesOpc, 4);

console.log('OK: domingo justificado = día completo (§PF730).');
