// Prueba de §PF777 (Tampermonkey.md v3.50): el panel no deja pasar HTML venido del backend o del juego.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_tampermonkey_escape_panel.js". Sale con código 1 si algo falla.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const tm = fs.readFileSync(path.join(__dirname, '..', 'Tampermonkey', 'Tampermonkey.md'), 'utf8');
function extraer(nombre) {
  const i = tm.indexOf('  function ' + nombre + '(');
  assert.ok(i >= 0, 'no está ' + nombre);
  let n = 0, k = tm.indexOf('{', i);
  for (; k < tm.length; k++) { if (tm[k] === '{') n++; else if (tm[k] === '}' && --n === 0) break; }
  return tm.slice(i, k + 1);
}
const insercion = '<img src=x onerror=alert(1)>';
const sb = { RACE_ENVIO_TIMEOUT_MS: 1000, _esSolo: () => false, _clanesOmitidosFase: () => 0, document: { getElementById: () => sec } };
const sec = { innerHTML: '' };
vm.createContext(sb);
['_escHtml', 'seccionHtml', 'mostrarCargando'].forEach(f => vm.runInContext(extraer(f), sb));
const base = { estado: 'corriendo', fase: 'perfiles', indice: 0, log: [], jugadores: [{ nombre: insercion + ' & Co', tag: '#A<b>' }], clanTagsTerna: ['#C<i>'] };
let h = sb.seccionHtml('Corrección de Guerra', base, 'cg', 'jugadores');
assert.ok(h.indexOf('<img') < 0 && h.indexOf('<b>') < 0, 'jugador sin escapar');
assert.ok(h.indexOf('&lt;img src=x onerror=alert(1)&gt; &amp; Co') >= 0, 'el nombre debe verse escapado');
h = sb.seccionHtml('Corrección de Guerra', Object.assign({}, base, { fase: 'log', logIndiceClan: 0 }), 'cg', 'jugadores');
assert.ok(h.indexOf('<i>') < 0 && h.indexOf('&lt;i&gt;') >= 0, 'clan sin escapar');
sb.mostrarCargando('cg', 'Título', 'Backend dijo ' + insercion);
assert.ok(sec.innerHTML.indexOf('<img') < 0 && sec.innerHTML.indexOf('&lt;img') >= 0, 'mensaje de carga sin escapar');
assert.ok(/@version\s+3\.50/.test(tm), 'la versión debe ser 3.50');
console.log('OK: prueba_tampermonkey_escape_panel');
