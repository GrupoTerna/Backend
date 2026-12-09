// Prueba de §PF719 (37_Web_API.gs y 44_BotWhatsApp.gs): el Celular del panel de permisos (PANEL_PERMISOS_CELULAR) siempre tiene todas las Funciones y todas las categorías.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_permisos_panel.js". Sale con código 1 si algo falla.
// NO es una prueba en Apps Script real.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const leer = f => fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', f), 'utf8');
const web = leer('37_Web_API.gs'), bot = leer('44_BotWhatsApp.gs');
function extraer(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
let propiedad = '987654321';
const sandbox = {
  Logger: { log() {} }, soloDigitos: v => String(v || '').replace(/\D/g, ''),
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => propiedad }) },
  WEB_PERMISOS_PROP_CELULAR: 'PANEL_PERMISOS_CELULAR', WEB_PERMISOS_SIN_NADA: '(ninguna)',
  WEB_FUNCIONES_ADMIN: [{ id: 'Vetar' }, { id: 'Registrar miembro nuevo' }, { id: 'Corregir autor' }],
  AC: { CELULAR: 11, CAT_DISP: 20 }, CFG: { SHEETS: { ADMINISTRADORES: 'Administradores' } }, ADMINISTRADORES_TOTAL_COLS: 24,
  _catDispCacheTelefono: {},
};
vm.createContext(sandbox);
['_webPermisosCelularAutorizado', '_webPermisosIdsFunciones', '_webPermisosEsPanel_', '_webPermisosFuncionesDe_', '_webPermisosParsearLista']
  .forEach(n => vm.runInContext(extraer(web, n), sandbox));
vm.runInContext(extraer(bot, '_catDispDeTelefono'), sandbox);

// 1) El dueño del panel recibe todas las Funciones del catálogo, diga lo que diga la hoja (vacía, '(ninguna)' o parcial).
const todas = 'Vetar, Registrar miembro nuevo, Corregir autor';
['', '(ninguna)', 'Vetar'].forEach(v => assert.strictEqual(sandbox._webPermisosFuncionesDe_('987654321', v), todas));
assert.strictEqual(sandbox._webPermisosFuncionesDe_('+51 987 654 321'.replace(/\D/g, '').slice(-9), ''), todas);
// 2) Cualquier otro Celular conserva su celda tal cual.
assert.strictEqual(sandbox._webPermisosFuncionesDe_('955555555', 'Vetar'), 'Vetar');
assert.strictEqual(sandbox._webPermisosFuncionesDe_('955555555', ''), '');
// 3) Sin PANEL_PERMISOS_CELULAR configurada nadie recibe nada de más (ni el celular vacío).
propiedad = '';
assert.strictEqual(sandbox._webPermisosEsPanel_(''), false);
assert.strictEqual(sandbox._webPermisosFuncionesDe_('', 'Vetar'), 'Vetar');
assert.strictEqual(sandbox._webPermisosFuncionesDe_('987654321', 'Vetar'), 'Vetar');
// 4) Categorías: para el dueño la lista queda vacía (= sin restricción), sin leer la hoja.
propiedad = '987654321';
assert.strictEqual(JSON.stringify(sandbox._catDispDeTelefono('987654321')), '[]');
console.log('OK: prueba_permisos_panel.js');
