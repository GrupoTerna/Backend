// Prueba en Node de quitarFilasCeroSinClub() y del filtro de §PF616 con stubs de Apps Script (no es Apps Script real). [→ Contexto_Base_Web.md §PF616]
// Uso: node "Consolidados de cambios/prueba_filas_cero_sin_club.js"
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '18_CorreccionGuerra.gs'), 'utf8');
const a = src.indexOf('// ----- §PF616'), b = src.indexOf('// ----- Auditorías de la guerra reconstruida -----');
assert(a > 0 && b > a);
const logs = [], escrituras = [];
let mapaActual, llamadasOffset = 0;
const ctx = {
  CGW_ORIGEN_PERFIL: 'perfil', CORRECCIONES_GUERRA_CSV: 'Correcciones_Guerra.csv', Logger: { log: m => logs.push(m) },
  _medidorEmpieza_: () => 0, _medidorTermina_: () => {},
  _latidoCrear_: () => ({}), _latidoTick_: () => {},
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Utilities: { formatDate: () => '20261203_120000' }, Session: { getScriptTimeZone: () => 'GMT-5' },
  _normalizarClanTagCorreccion: v => { const t = String(v == null ? '' : v).trim().toUpperCase(); return t ? (t[0] === '#' ? t : '#' + t) : ''; },
  _loadCSVFromDrive: () => 'csv-original', _cgwLeerOverlayDeTexto_: () => mapaActual,
  _getTemporadaOffsetRoyaleApi: () => { llamadasOffset++; return 99; },
  _saveCSVToDrive: (n, t) => escrituras.push(['copia', n, t]), _guardarOverlayCorreccionesGuerra: m => escrituras.push(['overlay', Object.keys(m)]),
  _webUltimaGuerraPreviaInvalidar_: () => escrituras.push(['invalidar'])
};
vm.createContext(ctx); vm.runInContext(src.slice(a, b), ctx);
const set = vm.runInContext('_cgwFilasCeroSinClubSet_()', ctx);
assert.strictEqual(Object.keys(set).length, 214, '213 del análisis y 1 confirmada a mano (§PF645)');
assert.strictEqual(Object.keys(vm.runInContext('CGW_FILAS_CERO_SIN_CLUB_PF616', ctx)).length, 114);
const f = (...x) => vm.runInContext('_cgwEsFilaCeroSinClubPF616_', ctx)(...x);
assert.strictEqual(f('#200RPCYV8L', 133, 2, 0, 0, 'perfil', undefined), true);
assert.strictEqual(f('#200rpcyv8l', 133, 3, 0, 0, 'perfil', ''), true, 'el tag se compara en mayúsculas');
assert.strictEqual(f('#200RPCYV8L', 133, 2, 1, 0, 'perfil'), false, 'con ataques nunca');
assert.strictEqual(f('#200RPCYV8L', 133, 2, 0, 50, 'perfil'), false, 'con fame nunca');
assert.strictEqual(f('#200RPCYV8L', 133, 2, 0, 0, 'perfil', '#GCRG8L00'), false, 'fila de clan nunca');
assert.strictEqual(f('#200RPCYV8L', 133, 2, 0, 0, 'log'), false, 'otro origen nunca');
assert.strictEqual(f('#200RPCYV8L', 138, 2, 0, 0, 'perfil'), false, 'otra temporada');
assert.strictEqual(f('#Q28U0Y9UQ', 133, 2, 0, 0, 'perfil'), true, 'MichoCriss semana 2: 7 fotos y no figura en ninguna');
assert.strictEqual(f('#Q28U0Y9UQ', 133, 1, 0, 0, 'perfil'), true, 'MichoCriss semana 1: confirmada por la usuaria (§PF645)');
const fila = (a, fa, o) => ({ ataquesSemana: a, fame: fa, barcos: 0, origenPerfil: o || 'perfil' });
mapaActual = {
  '34|2||#200RPCYV8L': fila(0, 0),               // listada, solo perfil: desaparece
  '34|3||#200RPCYV8L': fila(4, 800),             // listada pero con ataques: se conserva
  '34|3|#GCRG8L00|#200RPCYV8L': fila(4, 800),
  '34|4||#200RPCYV8L': fila(0, 0),                    // listada, comparte grupo con datos de clan: se quita el perfil
  '34|4|#GCRG8L00|#200RPCYV8L': fila(0, 0),
  '34|1||#Q28U0Y9UQ': fila(0, 0),                     // semana 1 de MichoCriss, confirmada a mano: se quita
  '35|1||#200U29J9C9': fila(0, 0, 'desconocido')      // no sé si está en la lista; si lo está, origen distinto no se toca
};
vm.runInContext('_quitarFilasCeroSinClub_', ctx)(false);
assert.strictEqual(escrituras.length, 0, 'la simulación no escribe');
vm.runInContext('_quitarFilasCeroSinClub_', ctx)(true);
const copia = escrituras.find(e => e[0] === 'copia'), ov = escrituras.find(e => e[0] === 'overlay');
assert(copia && copia[1] === 'Correcciones_Guerra_antes_quitar_ceros_sin_club_20261203_120000.csv' && copia[2] === 'csv-original', 'respaldo exacto antes de escribir');
assert(escrituras.indexOf(copia) < escrituras.indexOf(ov), 'el respaldo va antes de escribir');
['34|2||#200RPCYV8L', '34|4||#200RPCYV8L', '34|1||#Q28U0Y9UQ'].forEach(k => assert(!ov[1].includes(k), 'debía quitarse ' + k));
['34|3||#200RPCYV8L', '34|3|#GCRG8L00|#200RPCYV8L', '34|4|#GCRG8L00|#200RPCYV8L', '35|1||#200U29J9C9'].forEach(k => assert(ov[1].includes(k), 'debía conservarse ' + k));
assert.strictEqual(llamadasOffset, 2, 'el offset se lee una vez por corrida (2 corridas), no por fila');
console.log(logs.filter(l => l.includes('CerosSinClub')).join('\n'));
console.log('OK: prueba de filas en 0 sin club (§PF616)');
