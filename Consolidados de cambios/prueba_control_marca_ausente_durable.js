// Prueba de §PF779: la marca «este archivo no existe en Drive» del Control vive en una propiedad del script (no en CacheService).
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_control_marca_ausente_durable.js". Sale con código 1 si algo falla.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const fuente = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '22_ControlCalendario.gs'), 'utf8');
const ini = fuente.indexOf('function _cruceMetaAusenteClave_(nombre, claveArch) {');
const fin = fuente.indexOf('function _cruceMetaIndiceDesdeCache_(nombre) {');
assert(ini > 0 && fin > ini, 'no se encontró el tramo de la marca de ausencia');
const tramo = fuente.slice(ini, fin);
assert(!/CacheService\s*\./.test(tramo), 'la marca no debe llamar a CacheService');

// «Propiedades del script» compartidas entre ejecuciones; cada ejecución nueva es un contexto nuevo (memo vacío).
const propiedades = {};
let reloj = 1700000000000, ctxApp = { temporada: 41, periodIndex: 3 }, fallaProp = false, versionIdx = '0';
function ejecucion() {
  const ctx = {
    Date: { now: () => reloj },
    CFG: { CRUCE_META_AUSENTE_TTL_SEG: 24 * 60 * 60 },
    _cruceMetaPrefijoCache_: () => 'CRUCE_META_IDX_' + versionIdx + '_',
    _getCtx: () => ctxApp,
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => { if (fallaProp) throw new Error('falla'); return propiedades[k] === undefined ? null : propiedades[k]; },
      setProperty: (k, v) => { if (fallaProp) throw new Error('falla'); propiedades[k] = v; },
    }) },
    Number, isFinite, JSON, Object, String, Math, Array,
  };
  vm.createContext(ctx);
  vm.runInContext(fuente.slice(fuente.indexOf('function _cruceMetaAusenteEsAntigua_(temporada, pIdx) {'), ini), ctx);
  vm.runInContext(tramo, ctx);
  return ctx;
}

// 1. Un periodo reciente nunca se marca ni se confirma (el archivo todavía puede aparecer).
let e = ejecucion();
e._cruceMetaMarcarAusente_('GQQPPJGR', '41|1|3', 41, 3);
assert.strictEqual(propiedades.CRUCE_META_AUS, undefined, 'un periodo reciente no debe guardar marca');
assert.strictEqual(e._cruceMetaAusenteConfirmada_('GQQPPJGR', '41|1|3', 41, 3), false);
assert.ok(/reciente/.test(e._cruceMetaAusenteEstadoTexto_('GQQPPJGR', '41|1|3', 41, 3)));

// 2. Un periodo antiguo (otra temporada) se marca y la marca la ve OTRA ejecución (la caché sí se perdía entre ejecuciones).
e = ejecucion();
assert.strictEqual(e._cruceMetaAusenteConfirmada_('GQQPPJGR', '40|1|6', 40, 6), false, 'sin marca todavía');
assert.ok(/sin marca/.test(e._cruceMetaAusenteEstadoTexto_('GQQPPJGR', '40|1|6', 40, 6)));
e._cruceMetaMarcarAusente_('GQQPPJGR', '40|1|6', 40, 6);
e._cruceMetaMarcarAusente_('GG99LCJY', '40|1|6', 40, 6);
reloj += 3600 * 1000; // una hora después, otra ejecución
e = ejecucion();
assert.strictEqual(e._cruceMetaAusenteConfirmada_('GQQPPJGR', '40|1|6', 40, 6), true, 'la marca debe sobrevivir a la ejecución');
assert.strictEqual(e._cruceMetaAusenteConfirmada_('GG99LCJY', '40|1|6', 40, 6), true, 'las dos marcas deben convivir');
assert.strictEqual(e._cruceMetaAusenteConfirmada_('GQQPPJGR', '40|1|7', 40, 7), false, 'otra clave no está marcada');
assert.ok(/guardada en la propiedad/.test(e._cruceMetaAusenteEstadoTexto_('GQQPPJGR', '40|1|6', 40, 6)));

// 3. Vence a las 24 h y entonces se poda al marcar otra.
reloj += 24 * 3600 * 1000;
e = ejecucion();
assert.strictEqual(e._cruceMetaAusenteConfirmada_('GQQPPJGR', '40|1|6', 40, 6), false, 'pasadas 24 h debe volver a listar');
e._cruceMetaMarcarAusente_('GQQPPJGR', '39|2|5', 40, 5);
const guardado = JSON.parse(propiedades.CRUCE_META_AUS);
assert.deepStrictEqual(Object.keys(guardado).length, 1, 'las marcas vencidas se podan');

// 4. Dos ejecuciones que marcan a la vez no se pisan (lectura fresca al marcar).
const a = ejecucion(), b = ejecucion();
a._cruceMetaMarcarAusente_('AAA', '40|1|1', 40, 1);
b._cruceMetaMarcarAusente_('BBB', '40|1|2', 40, 2);
assert.strictEqual(Object.keys(JSON.parse(propiedades.CRUCE_META_AUS)).filter(k => /AAA|BBB/.test(k)).length, 2);

// 5. Un cambio de versión del índice (reenumeración) invalida las marcas.
versionIdx = '1';
e = ejecucion();
assert.strictEqual(e._cruceMetaAusenteConfirmada_('AAA', '40|1|1', 40, 1), false, 'otra versión del índice no hereda marcas');
versionIdx = '0';

// 6. Tope de tamaño: nunca pasa de ~8 KB.
for (let i = 0; i < 400; i++) { reloj += 1000; ejecucion()._cruceMetaMarcarAusente_('CLAN' + i, '40|1|' + i, 40, 1); }
assert.ok(propiedades.CRUCE_META_AUS.length <= 9000, 'la propiedad no debe pasar de 9 KB (' + propiedades.CRUCE_META_AUS.length + ')');

// 7. Si la propiedad falla o trae basura, no lanza y actúa como antes (vuelve a listar).
fallaProp = true;
e = ejecucion();
assert.doesNotThrow(() => e._cruceMetaMarcarAusente_('X', '40|1|1', 40, 1));
assert.strictEqual(e._cruceMetaAusenteConfirmada_('X', '40|1|1', 40, 1), false);
assert.ok(typeof e._cruceMetaAusenteEstadoTexto_('X', '40|1|1', 40, 1) === 'string');
fallaProp = false;
propiedades.CRUCE_META_AUS = '{no es json';
e = ejecucion();
assert.strictEqual(e._cruceMetaAusenteConfirmada_('X', '40|1|1', 40, 1), false);
e._cruceMetaMarcarAusente_('X', '40|1|1', 40, 1);
assert.strictEqual(ejecucion()._cruceMetaAusenteConfirmada_('X', '40|1|1', 40, 1), true, 'tras basura, vuelve a guardar bien');

console.log('OK: prueba_control_marca_ausente_durable');
