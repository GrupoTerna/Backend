// Prueba de §PF622 y §PF623 (11_DirectorioSheet.gs): herencia de permisos entre cuentas de un mismo celular, aviso de permisos distintos y permisos por defecto de un administrador nuevo (una sola vez).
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
  AC: { TAG: 2, CLAN_TAG: 7, RANGO: 8, CELULAR: 11, CAT_DISP: 20, FUNCIONES: 21, CLANES_ADMIN: 22 },
  cleanTag: t => String(t || '').trim().toUpperCase() };
vm.createContext(sandbox);
['_permisoRecordarPorCelular_', '_permisoHeredado_', '_avisarPermisosDistintosPorCelular_', '_aplicarPermisosPorDefectoAdmins_', '_clanesColiderPorCelular_']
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
// 4) Aviso de permisos distintos: avisa con los últimos 3 dígitos y sin el número completo.
const fila = (tag, cel, fun) => { const f = new Array(24).fill(''); f[1] = tag; f[10] = cel; f[20] = fun; return f; };
sandbox._avisarPermisosDistintosPorCelular_([fila('#A', '987654321', todas), fila('#B', '987654321', 'Vetar'), fila('#C', '955555555', 'Vetar')]);
assert.strictEqual(logs.length, 1);
assert.ok(logs[0].includes('321') && !logs[0].includes('987654321') && logs[0].includes('Funciones'));
logs.length = 0;
sandbox._avisarPermisosDistintosPorCelular_([fila('#A', '987654321', todas), fila('#B', '987654321', todas)]);
assert.strictEqual(logs.length, 0);

// 5) §PF623: clanes donde tiene cuentas como Colíder (por Tag, en el orden de la hoja Clan; los que no son Terna no cuentan).
const f2 = (tag, cel, rango, clanTag, fun, cat, clanes) => { const f = new Array(24).fill(''); f[1] = tag; f[6] = clanTag; f[7] = rango; f[10] = cel; f[19] = cat || ''; f[20] = fun || ''; f[21] = clanes || ''; return f; };
const terna = [{ tag: '#C1', nombre: 'Clan Uno' }, { tag: '#C2', nombre: 'Clan Dos' }, { tag: '#C3', nombre: 'Clan Tres' }];
const datos = [f2('#A', '911111111', 'Colíder', '#C2'), f2('#B', '911111111', 'Miembro', '#C1'), f2('#C', '911111111', 'Colider', '#C1'), f2('#D', '911111111', 'Colíder', '#OTRO'), f2('#E', '922222222', 'Líder', '#C3')];
const col = sandbox._clanesColiderPorCelular_(datos, terna);
assert.deepStrictEqual(JSON.parse(JSON.stringify(col)), { '911111111': 'Clan Uno, Clan Dos' });
// 6) §PF623: administrador nuevo recibe lo por defecto; las celdas con algo (también «(ninguna)») no se tocan; después ya no se repone.
const ctx = { inicializados: {}, hash: c => 'h' + c, funciones: 'Vetar, Registrar miembro nuevo, Actualizar roster y datos de guerra', categorias: 'Cat1, Cat2', clanesColider: col };
const nuevo = [f2('#A', '911111111', 'Colíder', '#C2'), f2('#B', '911111111', 'Miembro', '#C1')];
let r = sandbox._aplicarPermisosPorDefectoAdmins_(nuevo, ctx);
assert.deepStrictEqual(JSON.parse(JSON.stringify(r.celulares)), ['911111111']);
nuevo.forEach(f => { assert.strictEqual(f[20], ctx.funciones); assert.strictEqual(f[19], 'Cat1, Cat2'); assert.strictEqual(f[21], 'Clan Uno, Clan Dos'); });
assert.ok(!nuevo[0][20].includes('Corregir autor') && !nuevo[0][20].includes('V. Guerra'));
// la persona le quita una función y deja una celda en «(ninguna)»: ya inicializado, no se repone
nuevo.forEach(f => { f[20] = 'Vetar'; f[21] = '(ninguna)'; f[19] = ''; });
r = sandbox._aplicarPermisosPorDefectoAdmins_(nuevo, Object.assign({}, ctx, { inicializados: r.inicializados }));
assert.strictEqual(r.celdasEscritas, 0);
assert.strictEqual(nuevo[0][20], 'Vetar'); assert.strictEqual(nuevo[0][21], '(ninguna)'); assert.strictEqual(nuevo[0][19], '');
// 7) Un administrador que ya tenía valores no pierde nada (ni siquiera sin estar inicializado); lo vacío de otra cuenta suya copia lo suyo.
const previo = [f2('#X', '933333333', 'Miembro', '#C1', 'Vetar, Corregir autor', 'Solo1', 'Clan Tres'), f2('#Y', '933333333', 'Colíder', '#C2')];
sandbox._aplicarPermisosPorDefectoAdmins_(previo, ctx);
assert.strictEqual(previo[0][20], 'Vetar, Corregir autor'); assert.strictEqual(previo[1][20], 'Vetar, Corregir autor');
assert.strictEqual(previo[1][19], 'Solo1'); assert.strictEqual(previo[1][21], 'Clan Tres');
// 8) Quitar la administración reinicia: si el celular ya no está en la hoja sale de «inicializados» y al volver recibe los valores por defecto.
let ini = sandbox._aplicarPermisosPorDefectoAdmins_(nuevo, Object.assign({}, ctx, { inicializados: r.inicializados })).inicializados;
assert.ok(ini['h911111111']);
ini = sandbox._aplicarPermisosPorDefectoAdmins_([f2('#Z', '944444444', 'Miembro', '#C1')], Object.assign({}, ctx, { inicializados: ini })).inicializados;
assert.ok(!ini['h911111111'] && ini['h944444444']);
console.log('OK: prueba_permisos_hermanas');
