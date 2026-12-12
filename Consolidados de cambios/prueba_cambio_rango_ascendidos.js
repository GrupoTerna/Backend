// Prueba del §PF696 (8-dic-2026): quien ya fue ascendido en la corrida no pide otro ascenso (24_Historial_Ascensos.gs, 29_Docs_NoCalificados.gs, 26_Torneos_Core.gs).
//  1) _cambiosDeCorridaDesdeRegistros_(): ascensos y descensos efectuados en la ventana de la corrida, haya o no propuestas; no cuentan «Planificado» ni «Elegible Admin».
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
cargar(SRC.c24, ['_inicioVentanaCR_', '_ventanaCorridaCR_', '_cambiosDeCorridaDesdeRegistros_', '_resumenCambiosCR_', '_requisitosIncumplidosCR_']);
cargar(SRC.c26, ['_cumpleRequisitoCR']);
cargar(SRC.c28, ['_ataquesCumplenRequisito', '_fameCumpleRequisito', '_barcosCumplenRequisito', '_factorMedallasPorExentos_']);
cargar(SRC.c29, ['_ncMotivoAtaquesCompletos_', '_ncVeredictoAscensoEfectuado_', '_ncTextoRequisitoVsReal', '_ncFmtNum']);

// ===== 1) Cambios de la corrida =====
const claveDia = (ms) => new Date(ms - 5 * 3600000).toISOString().slice(0, 10); // Lima
const t = (iso) => Date.parse(iso + '-05:00');
const pares = [{ idAscenso: 'A_39', dia: '2026-11-02' }, { idAscenso: 'A_40', dia: '2026-12-07' }, { idAscenso: 'A_41', dia: '2027-01-04' }];
const ventana = sandbox._ventanaCorridaCR_(pares, 'A_40');
assert.strictEqual(ventana.desdeDia, '2026-12-06', 'desde el domingo de coliseo');
assert.strictEqual(ventana.hastaDia, '2027-01-03');
assert.strictEqual(sandbox._inicioVentanaCR_('2027-01-01'), '2026-12-31');
assert.strictEqual(sandbox._ventanaCorridaCR_(pares, 'X'), null);
const reg = (tag, iso, tipo, rango, rango2, estadoProp, parId) => ({ tag, fechaMs: t(iso), tipo, rango, rango2, estadoProp: estadoProp || '', parId: parId || '', clan: 'Terna', clanTag: '#C1', comentario: '' });
const registros = [
  reg('#AAA', '2026-12-07T21:08:00', 'Ascenso', 'Miembro', 'Colíder'),        // sin propuestas todavía
  reg('#BBB', '2026-12-08T00:30:00', 'Ascenso', 'Miembro', 'Veterano'),       // pasada la medianoche
  reg('#CCC', '2026-12-05T10:00:00', 'Ascenso', 'Miembro', 'Veterano'),       // antes de la ventana
  reg('#DDD', '2026-12-09T10:00:00', 'Degradación', 'Veterano', 'Miembro'),
  reg('#EEE', '2026-12-08T10:00:00', 'Ascenso', 'Miembro', 'Veterano', 'Planificado', 'A_40'),
  reg('#FFF', '2026-12-08T10:00:00', 'Ascenso', 'Miembro', 'Veterano', 'Realizado', 'A_40'),
  reg('#GGG', '2026-12-08T10:00:00', 'Ascenso', 'Miembro', 'Veterano', 'Realizado', 'A_39'),
  reg('#HHH', '2026-12-08T10:00:00', 'Elegible Admin', 'Colíder', ''),
  reg('#DDD', '2026-12-07T10:00:00', 'Ascenso', 'Miembro', 'Veterano')
];
const m = sandbox._cambiosDeCorridaDesdeRegistros_(registros, claveDia, 'A_40', ventana);
assert.strictEqual(Object.keys(m).sort().join(','), 'AAA,BBB,DDD,FFF');
assert.strictEqual(sandbox._resumenCambiosCR_(m.AAA).sentido, 'ascenso');
const rd = sandbox._resumenCambiosCR_(m.DDD);
assert.strictEqual(rd.sentido, 'descenso'); assert.strictEqual(rd.rango, 'Miembro', 'rango de antes del primer cambio');
assert.strictEqual(rd.texto, '07/12/2026 Ascenso (Miembro → Veterano); 09/12/2026 Degradación (Veterano → Miembro)');
assert.strictEqual(sandbox._resumenCambiosCR_([reg('#I', '2026-12-07T10:00:00', 'Ascenso de clan', 'Colíder', ''), reg('#I', '2026-12-08T10:00:00', 'Degradación', 'Colíder', 'Miembro')].map((c) => Object.assign(c, { fechaTxt: '' }))).sentido, 'ascenso');

// §PF713: propuesta de una corrida anterior confirmada dentro de esta (caso matichu)
const vieja = (tag, fechaConf) => Object.assign(reg(tag, '2026-09-16T18:36:00', 'Ascenso', 'Miembro', 'Veterano', 'Realizado', 'A_39'), { comentario: 'Propuesta | [' + fechaConf + '] Confirmado: Supercell reporta el cambio' });
const mv = sandbox._cambiosDeCorridaDesdeRegistros_([vieja('#MAT', '08/12/2026 02:27'), vieja('#OLD', '20/11/2026 10:00')], claveDia, 'A_40', ventana);
assert.strictEqual(Object.keys(mv).join(','), 'MAT');
assert.strictEqual(mv.MAT[0].fechaTxt, '08/12/2026');

// §PF713: solo se confirman propuestas de la corrida vigente
cargar(SRC.c24, ['_corridaVigenteParaPropuestas_', '_propuestaEsDeCorridaVigente_']);
const vig = sandbox._corridaVigenteParaPropuestas_(pares, '2026-12-08');
assert.strictEqual(vig.parId, 'A_40');
assert.strictEqual(sandbox._propuestaEsDeCorridaVigente_('A_40', '2026-12-08', vig), true);
assert.strictEqual(sandbox._propuestaEsDeCorridaVigente_('A_39', '2026-12-08', vig), false);
assert.strictEqual(sandbox._propuestaEsDeCorridaVigente_('', '2026-09-16', vig), false);
assert.strictEqual(sandbox._propuestaEsDeCorridaVigente_('', '2026-12-06', vig), true);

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
assert.strictEqual(sandbox._ncMotivoAtaquesCompletos_(pa(60, 4, 0, 4), 4), 'ataques completos de toda la temporada (64 de 64, contando 4 exonerados por día opcional)', 'con un cruce: 60 + 4 exonerados');
assert.strictEqual(sandbox._ncMotivoAtaquesCompletos_(pa(64, 4, 4, 4), 4), 'ataques completos de toda la temporada (64 de 64, contando 4 exonerados por día opcional)', 'lo jugado en el día opcional no suma');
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
assert.ok(/var cambiosCR = _leerCambiosDeCorridaCR_\(/.test(cuerpoCR));
assert.ok(cuerpoCR.indexOf('if (listaCambios) {') < cuerpoCR.indexOf("tipoPropuesta: 'Descenso'"), 'quien ya cambió se salta antes de proponer');
assert.ok(/cambiosEnCorrida: cambiosEnCorrida/.test(cuerpoCR));
const cuerpoEv = extraer(SRC.c29, '_evaluarCambioRango_');
assert.ok(/var blqAsc = bloqueAsc \? _bloqueDescensoDesdeSemanasCompletas\(/.test(cuerpoEv), 'los documentos filtran el Ascenso por presencia');
assert.ok(/if \(listaCambios\) \{/.test(cuerpoEv) && /_ncVeredictoDescensoEfectuado_\(/.test(cuerpoEv) && /_ncVeredictoAscensoEfectuado_\(/.test(cuerpoEv));
assert.ok(!/promediosCache/.test(cuerpoEv), 'sin caché de promedios sin filtro');

// No se repite el motivo si ya está en el comentario del historial.
r = sandbox._ncVeredictoAscensoEfectuado_(Object.assign({}, asc, { comentario: 'Motivo de la excepción: ataques completos de toda la temporada (64 de 64).' }), 'miembro', bloque, fila, pa(64, 0, 0, 4), { semanasTemporada: 4 });
assert.strictEqual(r.detalle.split('ataques completos de toda la temporada').length, 2);

// ===== 4) Motivo escrito en Historial_A/D (con funciones falsas) =====
{
const ASC={TAG:2,FECHA:8,CLAN_TAG:10,RANGO:13,TIPO:15,COMENTARIO:17,ESTADO_PROPUESTA:18};
let cumple=false; const hoja=[]; const escrito={};
const mk=(tag,com)=>{const f=Array(24).fill('');f[1]=tag;f[7]=vm.runInContext('new Date()',sb);f[9]='#C1';f[12]='Miembro';f[14]='Ascenso';f[16]=com;return f};
const sb={_esAdminEnDirectorioCR:v=>v==='Sí',Logger:{log(m){if(/No se pudo/.test(m))throw new Error(m)}},ASC,DC:{TAG:1,WSP_G:2,FECHA_ING:3,ADMIN:4},CFG:{TERNA_TAGS:['#C1']},cleanTag:t=>String(t).replace('#',''),
 _leerFilasAscensosHoja_:()=>hoja,_claveDiaLimaCR_:()=>'2026-12-08',_leerParesCRListaParaHistorial_:()=>[{idAscenso:'A_40',dia:'2026-12-07'}],
 _ventanasHistorialParaDescensoCR_:()=>({}),_getCtx:()=>({}),_getFilaCRListaPorId:()=>({semanas:[1],porClan:[{minCR:{},ataques:{}}],miembroActivo:{activo:false}}),
 _semanasTemporadaCompletaCR_:()=>5,_getTrofeosYAtaquesSemanalesPorTag:()=>({}),_rolDeRangoCR_:()=>'miembro',_bloqueDescensoDesdeSemanasCompletas:()=>({}),
 _getPromediosCRParaJugador:()=>({}),_promediosAscensoCompletosCR_:p=>p,_ncMotivoAtaquesCompletos_:()=>'ataques completos de toda la temporada (80 de 80)',_cumpleRequisitoCR:()=>cumple,_esMiembroVigenteEnClanesFamilia:()=>true};
vm.createContext(sb);['_inicioVentanaCR_','_anotarMotivosAtaquesCompletosCR_'].forEach(n=>vm.runInContext(extraer(SRC.c24,n),sb));
const sh={getLastRow:()=>hoja.length+1,getRange:(r,c)=>({setValue:v=>{escrito[r]=v;hoja[r-2][c-1]=v}})};
hoja.push(mk('#A','Ascenso de Miembro a Veterano'));const nuevo=mk('#B','Base');
assert.strictEqual(sb._anotarMotivosAtaquesCompletosCR_(sh,[nuevo],[]),2);
assert(/^Base \| Motivo de la excepción: ataques completos.*\(80 de 80\)\.$/.test(nuevo[16]));assert(/80 de 80/.test(escrito[2]));
assert.strictEqual(sb._anotarMotivosAtaquesCompletosCR_(sh,[],[]),0,'no se repite');
cumple=true;assert.strictEqual(sb._anotarMotivosAtaquesCompletosCR_(sh,[mk('#C','x')],[]),0,'si cumplía no es excepción');
// Admin: solo se anota al crear el registro, con o sin ataques completos; nunca en filas ya escritas.
cumple=false; const dir=[['#D','','','Sí']];
const nd=mk('#D','Base'); assert.strictEqual(sb._anotarMotivosAtaquesCompletosCR_(sh,[nd],dir),1);
assert(/\(80 de 80\); es admin al momento del registro\.$/.test(nd[16]),nd[16]);
sb._ncMotivoAtaquesCompletos_=()=>'';
const nd2=mk('#D','Base'); sb._anotarMotivosAtaquesCompletosCR_(sh,[nd2],dir);
assert.strictEqual(nd2[16],'Base | Motivo de la excepción: es admin al momento del registro.');
hoja.length=0; hoja.push(mk('#D','vieja')); assert.strictEqual(sb._anotarMotivosAtaquesCompletosCR_(sh,[],dir),0,'fila ya escrita: no se agrega admin');
cumple=true; assert.strictEqual(sb._anotarMotivosAtaquesCompletosCR_(sh,[mk('#D','x')],dir),0,'si cumplía no es excepción');
}

console.log('OK: prueba_cambio_rango_ascendidos.js (PF696)');
