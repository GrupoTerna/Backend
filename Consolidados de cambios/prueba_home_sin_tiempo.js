// Prueba de §PF743 (12-dic-2026): _publicarHomeEstatico_() no empieza una sección que no cabe, no publica y avisa al paso con HOME_ESTATICO_SIN_TIEMPO_.
// Usa los tiempos del log del 12-dic (secciones de 65, 67 y 54 s con Drive lento; 360 s de plataforma). NO es una prueba en Apps Script real.
// Uso, desde la raíz del repo: node "Consolidados de cambios/prueba_home_sin_tiempo.js"
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '52_Publicar_Home.gs'), 'utf8');

function correr(duracionesSeg, inicioUsadoSeg) {
  let reloj = 0, publicado = 0; const llamadas = [], diag = [];
  const nombres = ['_webClanInfo', '_webAniversarios', '_webRankings', '_webEstadisticasCartas', '_webAscensosRecientes'];
  const sb = {
    Date: { now: () => reloj },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ GITHUB_TOKEN: 't', GITHUB_REPO: 'r' }[k] || null), setProperty() {} }) },
    Utilities: { base64Encode: () => 'x', computeDigest: () => [], newBlob: () => ({ getBytes: () => [] }), DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 } },
    JSON, Object, Math, Number, String, Date_: Date, Logger: { log() {} },
    _medidorEmpieza_: () => 0, _medidorTermina_: () => {},
    _diagGuerraVivo_: (m) => diag.push(m),
    _msRestantesDeEjecucion_: () => 360000 - reloj,
    _ghPublicarArchivo_: () => { publicado++; return { ok: true }; }
  };
  sb.Date = function () { return { toISOString: () => 'x' }; }; sb.Date.now = () => reloj;
  nombres.forEach((n, i) => { sb[n] = () => { llamadas.push(n); reloj += duracionesSeg[i] * 1000; return {}; }; });
  vm.createContext(sb);
  vm.runInContext(src, sb);
  reloj = inicioUsadoSeg * 1000;
  const r = vm.runInContext('(function(){ var ok = _publicarHomeEstatico_(); return { ok: ok, sinTiempo: HOME_ESTATICO_SIN_TIEMPO_ }; })()', sb);
  return { r, llamadas, publicado, diag };
}

// 1) Día lento del 12-dic: 63 s usados al empezar; secciones de 65, 67, 54 y 111+ s. Debe parar antes de «estadisticasCartas».
let x = correr([65, 67, 54, 120, 8], 63);
assert.deepStrictEqual(x.llamadas, ['_webClanInfo', '_webAniversarios', '_webRankings']);
assert.strictEqual(x.r.ok, false); assert.strictEqual(x.r.sinTiempo, true); assert.strictEqual(x.publicado, 0);
assert.ok(x.diag.some((m) => m.indexOf('no se empieza la sección estadisticasCartas') >= 0));

// 2) Día normal del 11-dic (7, 15, 11, 18 y 8 s): corre las cinco y publica.
x = correr([7, 15, 11, 18, 8], 3);
assert.strictEqual(x.llamadas.length, 5); assert.strictEqual(x.r.ok, true); assert.strictEqual(x.r.sinTiempo, false); assert.strictEqual(x.publicado, 1);

// 3) La primera sección siempre empieza, aunque quede poco.
x = correr([5, 5, 5, 5, 5], 350);
assert.strictEqual(x.llamadas[0], '_webClanInfo'); assert.strictEqual(x.r.sinTiempo, true); assert.strictEqual(x.publicado, 0);

console.log('OK: prueba_home_sin_tiempo.js');
