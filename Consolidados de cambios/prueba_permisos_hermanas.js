// Prueba de §PF622: las cuentas de un mismo celular heredan los permisos de sus hermanas (11_DirectorioSheet.gs) y el aviso de permisos distintos.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_permisos_hermanas.js". Sale con código 1 si algo falla.
// NO es una prueba en Apps Script real.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '11_DirectorioSheet.gs'), 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
const logs = [];
const sandbox = { Logger: { log: m => logs.push(m) }, soloDigitos: v => String(v || '').replace(/\D/g, ''),
  AC: { TAG: 2, CELULAR: 11, CAT_DISP: 20, FUNCIONES: 21, CLANES_ADMIN: 22 } };
vm.createContext(sandbox);
['_permisoRecordarPorCelular_', '_permisoHeredado_', '_permisosHermanasPorCelular_', '_avisarPermisosDistintosPorCelular_']
  .forEach(n => vm.runInContext(extraer(n), sandbox));
const todas = 'Vetar, Registrar miembro nuevo, Corregir autor, Actualizar roster y datos de guerra, Actualizar V. Guerra';

// 1) Una cuenta nueva (sin permiso por Tag) hereda el de su celular, incluidas las funciones doradas.
const porTag = { '#AAA': todas }, porCel = {};
sandbox._permisoRecordarPorCelular_(porCel, '987654321', '');       // vacío: no se recuerda
sandbox._permisoRecordarPorCelular_(porCel, '987654321', todas);
sandbox._permisoRecordarPorCelular_(porCel, '987654321', 'Vetar');  // el primero no vacío manda
assert.strictEqual(porCel['987654321'], todas);
assert.strictEqual(sandbox._permisoHeredado_(porTag, porCel, '#AAA', '987654321'), todas);
assert.strictEqual(sandbox._permisoHeredado_(porTag, porCel, '#NUEVA', '987654321'), todas);
// 2) Sin celular o sin hermanas con permiso, queda vacío (después entra el relleno por defecto).
assert.strictEqual(sandbox._permisoHeredado_(porTag, porCel, '#NUEVA', ''), '');
assert.strictEqual(sandbox._permisoHeredado_(porTag, porCel, '#NUEVA', '911111111'), '');
// 3) El propio permiso de la cuenta no se pisa.
assert.strictEqual(sandbox._permisoHeredado_({ '#B': 'Vetar' }, porCel, '#B', '987654321'), 'Vetar');
// 4) Hermanas leídas de la hoja (dos columnas en el mismo orden).
const m = sandbox._permisosHermanasPorCelular_([['987 654 321'], ['987654321'], ['955555555']], [[''], [todas], ['']]);
assert.strictEqual(m['987654321'], todas);
assert.strictEqual(m['955555555'], undefined);
// 5) Aviso de permisos distintos: avisa con los últimos 3 dígitos y sin el número completo.
const fila = (tag, cel, fun) => { const f = new Array(24).fill(''); f[1] = tag; f[10] = cel; f[20] = fun; return f; };
sandbox._avisarPermisosDistintosPorCelular_([fila('#A', '987654321', todas), fila('#B', '987654321', 'Vetar'), fila('#C', '955555555', 'Vetar')]);
assert.strictEqual(logs.length, 1);
assert.ok(logs[0].includes('321') && !logs[0].includes('987654321') && logs[0].includes('Funciones'));
logs.length = 0;
sandbox._avisarPermisosDistintosPorCelular_([fila('#A', '987654321', todas), fila('#B', '987654321', todas)]);
assert.strictEqual(logs.length, 0);
console.log('OK: prueba_permisos_hermanas');
