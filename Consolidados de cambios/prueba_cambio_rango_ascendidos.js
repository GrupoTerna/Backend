// Prueba del §PF696 (8-dic-2026): quien ya fue ascendido en la corrida no pide otro ascenso (24_Historial_Ascensos.gs, 29_Docs_NoCalificados.gs, 26_Torneos_Core.gs).
//  1) _ascendidosDesdeVerificacionCR_(): solo Ascenso y Ascenso de clan efectuados (propuestas «Realizado» y cambios sin propuesta); no cuentan «Planificado» ni «Elegible Admin».
//  2) _ncVeredictoAscensoEfectuado_(): «Ascenso ya efectuado» si cumplía y «Ascenso por excepción» (con sus cifras) si no.
//  3) el texto de las funciones que lo usan (admin no vuelve a proponer; los documentos evalúan el Ascenso con el filtro de presencia).
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_cambio_rango_ascendidos.js". NO es una prueba en Apps Script real.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const leer = (f) => fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', f), 'utf8');
const SRC = { c24: leer('24_Historial_Ascensos.gs'), c26: leer('26_Torneos_Core.gs'), c28: leer('28_Torneos_Docs.gs'), c29: leer('29_Docs_NoCalificados.gs') };
function extraer(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  const j = src.indexOf('\n}\n', i);
  return src.slice(i, j + 3);
}
const sandbox = {
  Logger: { log() {} },
  cleanTag: (t) => String(t || '').replace('#', '').trim().toUpperCase(),
  _notaMedallasRebajadas_: () => '',
  _esMiembroVigenteEnClanesFamilia: () => true
};
vm.createContext(sandbox);
const cargar = (src, nombres) => nombres.forEach((n) => vm.runInContext(extraer(src, n), sandbox));
vm.runInContext("var NC_VEREDICTO = { ASCENSO: 'Ascenso', ASCENDIDO: 'Ascenso ya efectuado', EXCEPCION: 'Ascenso por excepción' };", sandbox);
cargar(SRC.c24, ['_ascendidosDesdeVerificacionCR_', '_requisitosIncumplidosCR_']);
cargar(SRC.c26, ['_cumpleRequisitoCR']);
cargar(SRC.c28, ['_ataquesCumplenRequisito', '_fameCumpleRequisito', '_barcosCumplenRequisito', '_factorMedallasPorExentos_']);
cargar(SRC.c29, ['_ncMotivoAtaquesCompletos_', '_ncVeredictoAscensoEfectuado_', '_ncTextoRequisitoVsReal', '_ncFmtNum']);

// ===== 1) Quiénes ya fueron ascendidos =====
const v = {
  hayCorrida: true,
  aplicadas: [
    { tag: '#AAA', tipo: 'Ascenso', rango: 'Miembro', rango2: 'Veterano', clan: 'Terna', clanTag: '#C1', fechaTxt: '05/12/2026', comentario: '' },
    { tag: '#BBB', tipo: 'Elegible Admin', rango: 'Colíder', rango2: '', clan: 'Terna', fechaTxt: '05/12/2026' },
    { tag: '#CCC', tipo: 'Ascenso de clan', rango: 'Colíder', rango2: '', clan: 'Mini', clanTag: '#C4', fechaTxt: '06/12/2026' },
    { tag: '#DDD', tipo: 'Degradación', rango: 'Veterano', rango2: 'Miembro', clan: 'Terna', fechaTxt: '05/12/2026' }
  ],
  pendientes: [{ tag: '#EEE', tipo: 'Ascenso', rango: 'Miembro', rango2: 'Veterano', clan: 'Terna', fechaTxt: '05/12/2026' }],
  excepcionales: [{ tag: '#fff', tipo: 'Ascenso', rango: 'Miembro', rango2: 'Veterano', clan: 'Terna', clanTag: '#C1', fechaTxt: '07/12/2026', comentario: 'Ayuda en el clan', sinPropuesta: true }]
};
let m = sandbox._ascendidosDesdeVerificacionCR_(v);
assert.strictEqual(Object.keys(m).sort().join(','), 'AAA,CCC,FFF', 'solo Ascenso y Ascenso de clan efectuados');
assert.strictEqual(m.AAA.deCorrida, true); assert.strictEqual(m.FFF.deCorrida, false);
assert.strictEqual(m.FFF.comentario, 'Ayuda en el clan');
assert.strictEqual(Object.keys(sandbox._ascendidosDesdeVerificacionCR_({ hayCorrida: false })).length, 0, 'sin corrida no hay ascendidos');
assert.strictEqual(Object.keys(sandbox._ascendidosDesdeVerificacionCR_(null)).length, 0);

// ===== 2) Veredicto de quien ya fue ascendido =====
const req = (qty) => ({ activo: true, qty });
const bloque = { minCR: { miembro: req(3000) }, ataques: { miembro: req(16) } };
const fila = { barcos: { activo: false, qty: 0 }, miembroActivo: { activo: false }, whatsapp: { activo: false } };
const prom = (fame, ataques) => ({ fameProm: fame, fameSuma: fame * 4, ataquesProm: ataques, ataquesSuma: ataques * 4, ataquesExentos: 0, ataquesEnOpcionales: 0, fameEnOpcionales: 0, barcosProm: 0, barcosSuma: 0, semanasEval: 4 });
const asc = { tipo: 'Ascenso', rango: 'Miembro', rango2: 'Veterano', clan: 'Terna', fechaTxt: '05/12/2026', comentario: '' };
let r = sandbox._ncVeredictoAscensoEfectuado_(asc, 'miembro', bloque, fila, prom(3500, 16), {});
assert.strictEqual(r.veredicto, 'Ascenso ya efectuado'); assert.strictEqual(r.cumpleAscenso, true, 'cumplía: sigue en calificados');
assert.ok(/ya se efectuó el 05\/12\/2026 \(Miembro → Veterano\): no se pide otro/.test(r.detalle), r.detalle);
r = sandbox._ncVeredictoAscensoEfectuado_(Object.assign({}, asc, { comentario: 'Es admin' }), 'miembro', bloque, fila, prom(2900, 14), {});
assert.strictEqual(r.veredicto, 'Ascenso por excepción'); assert.strictEqual(r.cumpleAscenso, false, 'no cumplía: va en no calificados');
assert.ok(/Medallas 2900 \(se pide 3000\)/.test(r.detalle) && /Ataques 14 \(se pide 16\)/.test(r.detalle), 'muestra sus cifras: ' + r.detalle);
assert.ok(/Comentario del historial: «Es admin»/.test(r.detalle), 'muestra el comentario si lo hay');
r = sandbox._ncVeredictoAscensoEfectuado_(asc, 'miembro', bloque, fila, null, {});
assert.strictEqual(r.veredicto, 'Ascenso por excepción'); assert.ok(/ninguna de sus semanas cuenta/.test(r.detalle), 'sin semanas contadas no hay cifras');
r = sandbox._ncVeredictoAscensoEfectuado_({ tipo: 'Ascenso de clan', rango: 'Colíder', rango2: '', clan: 'Mini', fechaTxt: '06/12/2026', comentario: '' }, 'colider', { minCR: { colider: req(1) }, ataques: { colider: req(1) } }, fila, prom(10, 10), {});
assert.ok(/\(ascenso de clan, Colíder\)/.test(r.detalle), 'Ascenso de clan sin rango nuevo: ' + r.detalle);

// ===== 2b) Motivo «ataques completos de toda la temporada» (el único que se anota solo) =====
const pa = (suma, exentos, opc, sem) => Object.assign(prom(2900, 14), { ataquesSuma: suma, ataquesExentos: exentos, ataquesEnOpcionales: opc, semanasEval: sem });
assert.strictEqual(sandbox._ncMotivoAtaquesCompletos_(pa(64, 0, 0, 4), 4), 'ataques completos de toda la temporada (64 de 64)', '4 semanas: 64');
assert.strictEqual(sandbox._ncMotivoAtaquesCompletos_(pa(80, 0, 0, 5), 5), 'ataques completos de toda la temporada (80 de 80)', '5 semanas: 80');
assert.strictEqual(sandbox._ncMotivoAtaquesCompletos_(pa(60, 4, 0, 4), 4), 'ataques completos de toda la temporada (64 de 64, contando 4 exonerados por domingo opcional)', 'con un cruce: 60 + 4 exonerados');
assert.strictEqual(sandbox._ncMotivoAtaquesCompletos_(pa(64, 4, 4, 4), 4), 'ataques completos de toda la temporada (64 de 64, contando 4 exonerados por domingo opcional)', 'lo jugado en el día opcional no suma');
assert.strictEqual(sandbox._ncMotivoAtaquesCompletos_(pa(63, 0, 0, 4), 4), '', 'le faltó un ataque: sin motivo');
assert.strictEqual(sandbox._ncMotivoAtaquesCompletos_(pa(48, 0, 0, 3), 4), '', 'no estuvo todas las semanas: no es «toda la temporada»');
assert.strictEqual(sandbox._ncMotivoAtaquesCompletos_(pa(64, 0, 0, 4), 0), '', 'la corrida no cubre la temporada entera');
// En el veredicto: solo en la excepción, junto al comentario del historial.
r = sandbox._ncVeredictoAscensoEfectuado_(Object.assign({}, asc, { comentario: 'Es admin' }), 'miembro', bloque, fila, pa(64, 0, 0, 4), { semanasTemporada: 4 });
assert.strictEqual(r.veredicto, 'Ascenso por excepción');
assert.ok(/Motivo de la excepción: ataques completos de toda la temporada \(64 de 64\)\./.test(r.detalle) && /Comentario del historial: «Es admin»/.test(r.detalle), r.detalle);
r = sandbox._ncVeredictoAscensoEfectuado_(asc, 'miembro', bloque, fila, pa(64, 0, 0, 4), { semanasTemporada: 0 });
assert.ok(!/Motivo de la excepción/.test(r.detalle), 'sin cobertura de temporada no se anota');
r = sandbox._ncVeredictoAscensoEfectuado_(asc, 'miembro', bloque, fila, Object.assign(prom(3500, 16), { ataquesSuma: 64, semanasEval: 4 }), { semanasTemporada: 4 });
assert.strictEqual(r.veredicto, 'Ascenso ya efectuado'); assert.ok(!/Motivo/.test(r.detalle), 'si cumplía no es excepción: no hay motivo');

// ===== 3) Texto de las funciones que lo usan =====
const cuerpoCR = extraer(SRC.c26, '_calcularPropuestasCambioRango');
assert.ok(/var ascendidosCR = _leerAscendidosDeCorridaCR_\(/.test(cuerpoCR));
assert.ok(/if \(bloqueAsc && !ascendidosCR\[cleanTag\(tag\)\] && /.test(cuerpoCR), 'admin no vuelve a proponer Ascenso a quien ya fue ascendido');
const cuerpoEv = extraer(SRC.c29, '_evaluarCambioRango_');
assert.ok(/var blqAsc = bloqueAsc \? _bloqueDescensoDesdeSemanasCompletas\(/.test(cuerpoEv), 'los documentos filtran el Ascenso por presencia');
assert.ok(/if \(yaAscendido\) \{/.test(cuerpoEv) && /_ncVeredictoAscensoEfectuado_\(/.test(cuerpoEv));
assert.ok(!/promediosCache/.test(cuerpoEv), 'sin caché de promedios sin filtro');

console.log('OK: prueba_cambio_rango_ascendidos.js (PF696)');
