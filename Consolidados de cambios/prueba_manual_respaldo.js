// La revisión programada de manuales deja una continuación de respaldo si Google corta la ejecución, y la quita al terminar (§PF786).
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../Base/src/37_Web_API.gs'), 'utf8').replace(/\r/g, '');
const ini = src.indexOf('function _webManualRondaProgramada_(');
const fn = src.slice(ini, src.indexOf('\n}', ini) + 2);
let triggers = 0, props = {}, fallos = 0, cortar = false;
const c = {
  WEB_MANUAL_PROP_TURNOS: 't', WEB_MANUAL_TURNOS_MAX: 12, WEB_MANUAL_ESPERA_CADENA_MS: 900000,
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  ScriptApp: { newTrigger: () => ({ timeBased: () => ({ after: () => ({ create: () => { triggers++; } }) }) }) },
  Logger: { log() {} },
  _borrarTriggersDeContinuacion: () => { triggers = 0; },
  _webPermisosListadoCompleto: () => ({ ok: true, admins: [{ id: 'a' }, { id: 'b' }], funciones: [] }),
  _webManualVersionWeb_: () => 'v1',
  _webManualGenerar: () => { if (cortar) { const e = new Error('corte'); e.corte = true; throw e; } return { reutilizado: false }; }
};
vm.createContext(c);
vm.runInContext(fn, c);
// Un corte de Google no pasa por el catch: se simula saliendo desde el registro del error.
c.Logger.log = m => { if (cortar && /Falló/.test(m)) throw new Error('corte'); };
cortar = true;
try { c._webManualRondaProgramada_(); } catch (e) { /* ejecución cortada */ }
if (triggers !== 1) { console.log('FALLA: tras el corte deberia quedar 1 continuacion y hay ' + triggers); fallos++; }
cortar = false;
c._webManualRondaProgramada_();
if (triggers !== 0 || 't' in props) { console.log('FALLA: al terminar no debe quedar continuacion ni turno'); fallos++; }
// §PF787: forzando, tras un corte no se repite el que ya quedó.
props = { MANUAL_FUERZA_HECHOS: '[]' };
let pedidos = [];
c._webManualGenerar = (adm, f, v, forzar) => { if (cortar && adm.id === 'b') throw new Error('x'); pedidos.push(adm.id + ':' + forzar); return { reutilizado: !forzar }; };
cortar = true;
try { c._webManualRondaProgramada_(); } catch (e) { /* cortada en b */ }
cortar = false; pedidos = [];
c._webManualRondaProgramada_();
if (pedidos.join() !== 'a:false,b:true' || 'MANUAL_FUERZA_HECHOS' in props) { console.log('FALLA al forzar: ' + pedidos.join()); fallos++; }
console.log(fallos ? fallos + ' falla(s)' : 'OK: respaldo de la revision de manuales');
process.exit(fallos ? 1 : 0);
