// Prueba de §PF731 (10-dic-2026): al registrar propuestas en Historial_A/D, una «Planificado» igual de OTRA corrida (o sin Par_CR) no se duplica, pero ya no pasa desapercibida.
// Carga la función real _registrarPropuestasCRListaEnHistorial de Base/src/24_Historial_Ascensos.gs; hojas y cálculo se simulan.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cr_historial_otra_corrida.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: solo comprueba la lógica.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '24_Historial_Ascensos.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
const ASC = { TAG: 1, NOMBRE: 2, NOM_MULTI: 3, INICIALES: 4, PERMISO: 5, INACTIVIDAD: 6, FECHA: 7, CLAN: 8, CLAN_TAG: 9, LIDER: 10, AUTOR: 11, RANGO: 12, RANGO_2: 13, TIPO: 14, ESTADO: 15, COMENTARIO: 16, ESTADO_PROPUESTA: 17, PAR_ID: 18 };
const TOTAL = 18;
const DC = { TAG: 1, NOM_MULTI: 2, INICIALES: 3, PERMISO: 4, INACTIVIDAD: 5, CLAN_TAG: 6, LIDER: 7, ESTADO: 8 };
const fila = (tag, tipo, rango2, estado, parId) => { const f = new Array(TOTAL).fill(''); f[ASC.TAG - 1] = tag; f[ASC.TIPO - 1] = tipo; f[ASC.RANGO_2 - 1] = rango2; f[ASC.ESTADO_PROPUESTA - 1] = estado; f[ASC.PAR_ID - 1] = parId; return f; };
let existentes = [], propuestas = [], avisosCalculo, agregadas;
const sh = { getLastRow: () => existentes.length + 1, getRange: () => ({ getValues: () => existentes }) };
const sandbox = {
  ASC, DC, ASCENSOS_TOTAL_COLS: TOTAL, CFG: { SHEETS: { ASCENSOS: 'A', COMENTARIOS: 'C' } },
  Logger: { log: () => {} },
  _calcularPropuestasCambioRango: () => { const r = { ok: true, propuestas: propuestas }; if (avisosCalculo) r.avisos = avisosCalculo; return r; },
  _getSs: () => ({ getSheetByName: (n) => (n === 'A' ? sh : null) }),
  _asegurarColumnaParCRAscensos_: () => {},
  _leerDirectorioFisicoComoDC: () => [],
  _copiarComentarioAscensoAComentarios: () => {},
  _reordenarHistorialAscensosGlobal: (ss, hoja, nuevos) => { agregadas = nuevos; }
};
vm.createContext(sandbox);
vm.runInContext(extraer('_registrarPropuestasCRListaEnHistorial'), sandbox);
const prop = (tag) => ({ tag, nombre: 'n', rangoActual: 'Miembro', tipoPropuesta: 'Ascenso', clan: 'c', detalle: 'd' });
// Ascenso_miembro -> { tipo: 'Ascenso', rango2: 'Veterano' }
const correr = () => { agregadas = []; return sandbox._registrarPropuestasCRListaEnHistorial('A_NUEVA', 'D_NUEVA'); };

// 1) Ya hay una Planificado igual de ESTA corrida: se salta, sin aviso de otra corrida.
propuestas = [prop('#P1')]; existentes = [fila('#P1', 'Ascenso', 'Veterano', 'Planificado', 'A_NUEVA')]; avisosCalculo = null;
let r = correr();
assert.strictEqual(r.agregadas, 0); assert.strictEqual(r.saltadas, 1);
assert.strictEqual(r.saltadasOtraCorrida, undefined, 'misma corrida: nada que avisar');
assert.strictEqual(r.avisos, undefined);

// 2) La Planificado igual es de OTRA corrida: no se duplica, pero se cuenta aparte y se avisa con el Tag y la corrida vieja.
existentes = [fila('#P1', 'Ascenso', 'Veterano', 'Planificado', 'A_VIEJA')];
r = correr();
assert.strictEqual(r.agregadas, 0); assert.strictEqual(r.saltadas, 1);
assert.strictEqual(r.saltadasOtraCorrida, 1);
assert.ok(r.avisos && /#P1/.test(r.avisos[0]) && /A_VIEJA/.test(r.avisos[0]), 'el aviso nombra el Tag y la corrida vieja');

// 3) Fila vieja sin Par_CR: tampoco se sabe de qué corrida es, se avisa.
existentes = [fila('#P1', 'Ascenso', 'Veterano', 'Planificado', '')];
r = correr();
assert.strictEqual(r.saltadasOtraCorrida, 1);
assert.ok(/sin Par_CR/.test(r.avisos[0]));

// 4) Hay una de otra corrida Y una de esta corrida: manda la de esta corrida (no se avisa).
existentes = [fila('#P1', 'Ascenso', 'Veterano', 'Planificado', 'A_VIEJA'), fila('#P1', 'Ascenso', 'Veterano', 'Planificado', 'A_NUEVA')];
r = correr();
assert.strictEqual(r.saltadas, 1); assert.strictEqual(r.saltadasOtraCorrida, undefined);

// 5) Una de otra corrida que NO está en «Planificado» (ya Realizado) no bloquea: la propuesta nueva se agrega.
existentes = [fila('#P1', 'Ascenso', 'Veterano', 'Realizado', 'A_VIEJA')];
r = correr();
assert.strictEqual(r.agregadas, 1); assert.strictEqual(r.saltadas, 0);
assert.strictEqual(agregadas[0][ASC.PAR_ID - 1], 'A_NUEVA', 'la nueva queda con el par de esta corrida');

// 6) Los avisos que ya traía el cálculo (clanes sin ubicar) se conservan y se suman.
avisosCalculo = ['aviso del cálculo']; existentes = [fila('#P1', 'Ascenso', 'Veterano', 'Planificado', 'A_VIEJA')];
r = correr();
assert.strictEqual(r.avisos.length, 2); assert.strictEqual(r.avisos[0], 'aviso del cálculo');

console.log('OK: prueba_cr_historial_otra_corrida.js');
