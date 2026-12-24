// PF800 (H-081): los conflictos de battlelog no comparten archivo con la revisión de guerra, que tiene otras columnas.
const fs = require('fs'), path = require('path'), assert = require('assert');
const leer = f => fs.readFileSync(path.join(__dirname, '../Base/src', f), 'utf8');
const nombre = (f, v) => leer(f).match(new RegExp('var ' + v + " = '([^']+)'"))[1];
assert.notStrictEqual(nombre('06_Battlelogs_Siembra.gs', 'BLS_REVISION_CSV_NOMBRE'), nombre('18_CorreccionGuerra.gs', 'REVISION_GUERRA_CSV'));
assert(leer('01_Config_Global.gs').includes('/^Revision_Battlelogs/.test(n)'), 'falta la subcarpeta del archivo nuevo');
console.log('OK prueba_revision_battlelogs');
