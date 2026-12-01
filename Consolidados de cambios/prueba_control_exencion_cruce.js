// Prueba de la exención del rojo por cruce de meta en la hoja Control (Base/src/22_ControlCalendario.gs, §PF599 punto 3):
// _controlExencionCruceFormulas_ (pura) y _aplicarExencionCruceControl_ (con una hoja simulada).
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_control_exencion_cruce.js"
// Sale con código 1 si algo falla. NO es una prueba en Apps Script real: el formato condicional de Sheets solo se comprueba allí.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '22_ControlCalendario.gs'), 'utf8');
function extraer(nombre) {   // texto de una función de primer nivel, hasta su llave de cierre en columna 0
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  const j = src.indexOf('\n}\n', i);
  return src.slice(i, j + 3);
}
function letra(n) { let s = ''; while (n > 0) { s = String.fromCharCode(64 + (n % 26 || 26)) + s; n = Math.floor((n - 1) / 26); } return s; }

// Simulación mínima de Sheets
let reglasHoja = [];
let escrituras = 0;
function nuevaRegla(formula, rango, color) {
  return { getBooleanCondition: () => ({ getCriteriaValues: () => [formula] }), getRanges: () => [rango], _formula: formula, _color: color };
}
const sandbox = {
  Logger: { log() {} },
  colLetter: letra,
  CONTROL_COL_CLAN_TAG: 122,
  CFG: { TERNA_TAGS: ['#GCRG8L00', '#GYCU9YRG', '#GQQPPJGR', '#GG99LCJY'], COLORES: { ATAQUE_OPC: '#efefef' } },
  SpreadsheetApp: { newConditionalFormatRule() {
    const st = {};
    const b = { whenFormulaSatisfied(f) { st.f = f; return b; }, setBackground(c) { st.c = c; return b; }, setRanges(r) { st.r = r[0]; return b; }, build() { return nuevaRegla(st.f, st.r, st.c); } };
    return b; } },
  _clanYaCruzoMetaEnPeriodo: null
};
vm.createContext(sandbox);
vm.runInContext(extraer('_controlExencionCruceFormulas_') + '\n' + extraer('_aplicarExencionCruceControl_'), sandbox);

// 1) Función pura
assert.strictEqual(letra(122), 'DR', 'Clan_Tag es la columna DR');
const f0 = sandbox._controlExencionCruceFormulas_([[], [], [], [], []], 'DR', 17);
assert.strictEqual(f0.length, 0, 'sin clanes cruzados no hay reglas');
const f1 = sandbox._controlExencionCruceFormulas_([['#GCRG8L00'], [], ['#GCRG8L00', '#gyCu9yrg', '#MALO"X', '#GCRG8L00'], null, []], 'DR', 17);
assert.strictEqual(f1.length, 2);
// Domingo de la semana 1 = columna 17 + 0*5 + 3 = 20 (T); semana 3 = 17 + 10 + 3 = 30 (AD)
assert.strictEqual(f1[0].col, 20); assert.strictEqual(f1[1].col, 30);
assert.strictEqual(f1[0].formula, '=AND($T4<>"", $T4=0, OR($DR4="#GCRG8L00"))');
assert.strictEqual(f1[1].formula, '=AND($AD4<>"", $AD4=0, OR($DR4="#GCRG8L00",$DR4="#GYCU9YRG"))', 'tags en mayúsculas, sin repetidos y sin el mal formado');
assert.ok(f1.every(x => x.formula.indexOf('"X') < 0), 'un valor con comillas no entra en la fórmula');

// 2) Aplicación sobre la hoja simulada
const reglaBase = nuevaRegla('=AND($T4<>"", $T4=0)', { getA1Notation: () => 'T4:T60' }, '#f4c7c3'); // ATAQUE_0 de siempre
reglasHoja = [reglaBase];
const sh = {
  getConditionalFormatRules: () => reglasHoja.slice(),
  setConditionalFormatRules: (r) => { reglasHoja = r.slice(); escrituras++; },
  getRange: (f, c, n, m) => ({ getA1Notation: () => letra(c) + f + ':' + letra(c + m - 1) + (f + n - 1) })
};
let cruzaron = { '#GCRG8L00': true };   // semana 1 (domingo, periodIndex 6) y semana 2 (periodIndex 13)
sandbox._clanYaCruzoMetaEnPeriodo = (tag, pIdx, temp, cache) => !!cruzaron[tag] && pIdx === 6;
// el sandbox ya compiló la función con la referencia global, hay que reasignarla en el contexto
vm.runInContext('_clanYaCruzoMetaEnPeriodo = this._clanYaCruzoMetaEnPeriodo;', sandbox);

const ctx = { periodIndex: 15, temporada: 39 };
sandbox._aplicarExencionCruceControl_(sh, ctx, 57);
assert.strictEqual(escrituras, 1);
assert.strictEqual(reglasHoja.length, 2, 'una regla de exención y la de siempre');
assert.strictEqual(reglasHoja[0]._color, '#efefef', 'la exención va PRIMERA (la primera regla que cumple manda)');
assert.strictEqual(reglasHoja[0]._formula, '=AND($T4<>"", $T4=0, OR($DR4="#GCRG8L00"))');
assert.strictEqual(reglasHoja[1], reglaBase, 'la regla base queda intacta');
assert.strictEqual(reglasHoja[0].getRanges()[0].getA1Notation(), 'T4:T60');

// misma situación: no se reescribe
sandbox._aplicarExencionCruceControl_(sh, ctx, 57);
assert.strictEqual(escrituras, 1, 'sin cambios no se vuelve a escribir');

// cambia el cruce (otro clan en la misma semana): se reemplazan las de antes, sin duplicar
cruzaron = { '#GCRG8L00': true, '#GYCU9YRG': true };
sandbox._aplicarExencionCruceControl_(sh, ctx, 57);
assert.strictEqual(escrituras, 2);
assert.strictEqual(reglasHoja.length, 2);
assert.ok(reglasHoja[0]._formula.indexOf('#GCRG8L00') >= 0 && reglasHoja[0]._formula.indexOf('#GYCU9YRG') >= 0);

// una temporada sin ningún clan cruzado quita las reglas de exención y deja la base
cruzaron = {};
sandbox._aplicarExencionCruceControl_(sh, ctx, 57);
assert.strictEqual(reglasHoja.length, 1); assert.strictEqual(reglasHoja[0], reglaBase);

// el domingo todavía no ocurrió: no se pregunta por él
cruzaron = { '#GCRG8L00': true };
const ctxJueves = { periodIndex: 3, temporada: 39 };
sandbox._aplicarExencionCruceControl_(sh, ctxJueves, 57);
assert.strictEqual(reglasHoja.length, 1, 'semana 1 apenas empezó: sin exención');

// un error al evaluar el cruce no detiene la hoja ni toca las reglas
sandbox._clanYaCruzoMetaEnPeriodo = () => { throw new Error('Drive caído'); };
vm.runInContext('_clanYaCruzoMetaEnPeriodo = this._clanYaCruzoMetaEnPeriodo;', sandbox);
const antes = reglasHoja.slice();
sandbox._aplicarExencionCruceControl_(sh, ctx, 57);
assert.strictEqual(reglasHoja.length, antes.length); reglasHoja.forEach((r, i) => assert.strictEqual(r, antes[i]));

// hoja sin filas: no hace nada
sandbox._aplicarExencionCruceControl_(sh, ctx, 0);
console.log('OK: exención del rojo por cruce de meta en Control (función pura y aplicación sobre hoja simulada).');
