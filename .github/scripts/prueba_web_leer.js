#!/usr/bin/env node
// Prueba de la ruta POST ?accion=webLeer de Base/src/38_Web_Endpoints.gs (§PF651).
// Carga el .gs real en un contexto de vm con simulaciones de Apps Script (ContentService, CacheService,
// la validación de sesión y un par de manejadores) y comprueba el enrutamiento, la reenumeración y que
// el límite de peticiones cuente UNA vez. No toca Apps Script real: un resultado verde no sustituye
// probar el panel de admin con la Web App desplegada.
// Uso (desde la raíz del repo): node .github/scripts/prueba_web_leer.js
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

const ARCHIVO = "Base/src/38_Web_Endpoints.gs";
let fallos = 0;
const pruebas = [];
const prueba = (nombre, fn) => pruebas.push({ nombre, fn });

// Arma un contexto nuevo por prueba: el estado (caché, contadores, reenumeración) no se arrastra.
function armar(opciones) {
  opciones = opciones || {};
  const almacen = {};
  const llamadas = { buscarMiembro: [], actividad: [], recorrido: [] };
  const sandbox = {
    Logger: { log: function () {} },
    ContentService: {
      MimeType: { JSON: "JSON" },
      createTextOutput: function (txt) { return { txt: txt, getContent: function () { return txt; }, setMimeType: function () { return this; } }; }
    },
    HtmlService: { createHtmlOutput: function (h) { return { html: h, setTitle: function () { return this; }, addMetaTag: function () { return this; } }; } },
    CacheService: {
      getScriptCache: function () {
        return {
          get: function (k) { return Object.prototype.hasOwnProperty.call(almacen, k) ? almacen[k] : null; },
          put: function (k, v) { almacen[k] = v; }
        };
      }
    },
    PropertiesService: { getScriptProperties: function () { return { getProperty: function () { return "VERIFY"; } }; } },
    _scriptToken: function (n) { return "T_" + n; },
    WEB_MEMBER_TOKEN: "PUB",
    NUEVOS_ROYALEAPI_TOKEN: "T_NUEVOS",
    _medidorMarca_: function () {},
    _medidorEmpieza_: function () { return 0; },
    _medidorTermina_: function () {},
    _reenumeracionEnCurso_: function () { return !!opciones.reenumeracion; },
    _webAuthValidar: function (t) { return t === "ADMIN"; },
    _accesosRegistrarActividad_: function (t) { llamadas.actividad.push(t); },
    _webAdminBuscarMiembro: function (sesion, tag) { llamadas.buscarMiembro.push({ sesion: sesion, tag: tag }); return { ok: true, tag: tag, sesion: sesion || null }; },
    _webAdminVetar: function () { llamadas.recorrido.push("vetar"); return { ok: true }; },
    _webRoster: function () { return { roster: [] }; }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(ARCHIVO, "utf8"), sandbox, { filename: ARCHIVO });
  return { sandbox: sandbox, almacen: almacen, llamadas: llamadas };
}

const post = (ctx, accionUrl, cuerpo) => {
  const crudo = typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo);
  return JSON.parse(ctx.sandbox.doPost({ parameter: { accion: accionUrl }, postData: { contents: crudo } }).txt);
};
const clave = (almacen, prefijo) => Object.keys(almacen).filter((k) => k.indexOf(prefijo) === 0);

prueba("webLeer llega al manejador de GET con la sesión y los parámetros del cuerpo", () => {
  const c = armar();
  const r = post(c, "webLeer", { accion: "webAdminBuscarMiembro", params: { tag: "#ABC" }, sessionToken: "ADMIN" });
  const medida = r._medida;
  delete r._medida;
  assert.deepStrictEqual(r, { ok: true, tag: "#ABC", sesion: "ADMIN" });
  assert.strictEqual(medida.accion, "webAdminBuscarMiembro");
  assert.ok(medida.doGetMs >= 0);
  assert.deepStrictEqual(c.llamadas.buscarMiembro, [{ sesion: "ADMIN", tag: "#ABC" }]);
});

prueba("webLeerVarias devuelve las respuestas en orden y cuenta cada lectura en el límite", () => {
  const c = armar();
  const r = post(c, "webLeerVarias", { sessionToken: "ADMIN", lecturas: [
    { accion: "webAdminBuscarMiembro", params: { tag: "#A" } },
    { accion: "webAdminBuscarMiembro", params: { tag: "#B", sessionToken: "OTRO" } }
  ] });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.respuestas.map((x) => [x.tag, x.sesion]), [["#A", "ADMIN"], ["#B", "ADMIN"]]);
  assert.strictEqual(c.almacen[clave(c.almacen, "WEBRLADM_")[0]], "2");
});

prueba("webLeerVarias: una lectura no válida o que falla no corta las demás", () => {
  const c = armar();
  c.sandbox._webAdminBuscarMiembro = function (s, tag) { if (tag === "#X") throw new Error("x"); return { ok: true, tag: tag }; };
  const r = post(c, "webLeerVarias", { sessionToken: "ADMIN", lecturas: [
    { accion: "webLeerVarias" }, { accion: "webAdminBuscarMiembro", params: { tag: "#X" } }, null,
    { accion: "webAdminBuscarMiembro", params: { tag: "#Y" } }
  ] });
  assert.deepStrictEqual(r.respuestas.map((x) => x.code || x.tag), [400, 500, 400, "#Y"]);
});

prueba("webLeerVarias rechaza una lista vacía, ausente o de más de 12", () => {
  const c = armar();
  [undefined, [], new Array(13).fill({ accion: "webRoster" })].forEach((lecturas) => {
    assert.strictEqual(post(c, "webLeerVarias", { lecturas: lecturas }).code, 400);
  });
});

prueba("webLeerVarias responde durante una reenumeración", () => {
  const c = armar({ reenumeracion: true });
  const r = post(c, "webLeerVarias", { sessionToken: "ADMIN", lecturas: [{ accion: "webAdminBuscarMiembro", params: { tag: "#A" } }] });
  assert.strictEqual(r.respuestas[0].tag, "#A");
});

prueba("una respuesta sin 'ok' sale sin _medida", () => {
  const c = armar();
  const salida = c.sandbox._webLeerConMedida_(c.sandbox.ContentService.createTextOutput('{"roster":[]}'), "webRoster", 5);
  assert.strictEqual(salida.txt, '{"roster":[]}');
});

prueba("el límite de peticiones cuenta UNA vez (cubo de admin) y no toca el público", () => {
  const c = armar();
  post(c, "webLeer", { accion: "webAdminBuscarMiembro", params: { tag: "#A" }, sessionToken: "ADMIN" });
  const adm = clave(c.almacen, "WEBRLADM_");
  assert.strictEqual(adm.length, 1);
  assert.strictEqual(c.almacen[adm[0]], "1", "contó más de una vez");
  assert.strictEqual(clave(c.almacen, "WEBRL_").length, 0);
});

prueba("sin sesión cuenta una vez en el cubo público", () => {
  const c = armar();
  post(c, "webLeer", { accion: "webAdminBuscarMiembro", params: { tag: "#A" } });
  const pub = clave(c.almacen, "WEBRL_");
  assert.strictEqual(pub.length, 1);
  assert.strictEqual(c.almacen[pub[0]], "1");
  assert.strictEqual(clave(c.almacen, "WEBRLADM_").length, 0);
});

prueba("la actividad del admin se registra una sola vez", () => {
  const c = armar();
  post(c, "webLeer", { accion: "webAdminBuscarMiembro", params: { tag: "#A" }, sessionToken: "ADMIN" });
  assert.deepStrictEqual(c.llamadas.actividad, ["ADMIN"]);
});

prueba("con el tope del cubo de admin agotado responde 429", () => {
  const c = armar();
  const ventana = Math.floor(Date.now() / 60000);
  c.almacen["WEBRLADM_" + ventana] = String(c.sandbox.WEB_RATE_LIMIT_ADMIN_MAX_POR_MINUTO);
  const r = post(c, "webLeer", { accion: "webAdminBuscarMiembro", params: { tag: "#A" }, sessionToken: "ADMIN" });
  assert.strictEqual(r.code, 429);
  assert.strictEqual(c.llamadas.buscarMiembro.length, 0);
});

prueba("durante una reenumeración webLeer lee y el resto de las acciones web* siguen con 503", () => {
  const c = armar({ reenumeracion: true });
  const lectura = post(c, "webLeer", { accion: "webAdminBuscarMiembro", params: { tag: "#A" }, sessionToken: "ADMIN" });
  assert.strictEqual(lectura.ok, true);
  const escritura = post(c, "webAdminVetar", { sessionToken: "ADMIN", datos: {} });
  assert.strictEqual(escritura.code, 503);
  assert.deepStrictEqual(c.llamadas.recorrido, [], "una escritura no debe ejecutarse en reenumeración");
});

prueba("solo acepta acciones web* y rechaza webLeer dentro de webLeer", () => {
  const c = armar();
  for (const accion of ["listaCorreccionGuerra", "listaNuevosRoyaleAPI", "webLeer", "", undefined, 5]) {
    const r = post(c, "webLeer", { accion: accion, params: { token: "T_CORRECCION_GUERRA_TOKEN" } });
    assert.strictEqual(r.code, 400, "debía rechazar la acción " + String(accion));
  }
});

prueba("las claves de otros modos de doGet (dashboard, hub.*) se descartan del cuerpo", () => {
  const c = armar();
  const r = post(c, "webLeer", {
    accion: "webAdminBuscarMiembro",
    params: { tag: "#A", dashboard: "json", "hub.mode": "subscribe", "hub.verify_token": "VERIFY", "hub.challenge": "x" },
    sessionToken: "ADMIN"
  });
  assert.strictEqual(r.ok, true, "debió llegar a webAdminBuscarMiembro y no al dashboard ni al webhook");
  assert.strictEqual(c.llamadas.buscarMiembro.length, 1);
});

prueba("un sessionToken o una acción metidos en params no pisan los del cuerpo", () => {
  const c = armar();
  post(c, "webLeer", { accion: "webAdminBuscarMiembro", params: { tag: "#A", sessionToken: "ADMIN", accion: "webRoster" } });
  assert.deepStrictEqual(c.llamadas.buscarMiembro, [{ sesion: undefined, tag: "#A" }], "tomó la sesión o la acción de params");
});

prueba("valores que no son texto, número o booleano se ignoran; número y booleano pasan como texto", () => {
  const c = armar();
  post(c, "webLeer", { accion: "webAdminBuscarMiembro", params: { tag: { x: 1 }, otro: [1], n: 7, b: true }, sessionToken: "ADMIN" });
  assert.strictEqual(c.llamadas.buscarMiembro[0].tag, undefined);
});

prueba("un cuerpo que no es JSON responde error 500 en JSON, sin lanzar", () => {
  const c = armar();
  const r = post(c, "webLeer", "esto no es json");
  assert.strictEqual(r.code, 500);
  assert.strictEqual(r.ok, false);
});

prueba("el GET con sessionToken en la URL sigue funcionando (respaldo de una versión)", () => {
  const c = armar();
  const r = JSON.parse(c.sandbox.doGet({ parameter: { accion: "webAdminBuscarMiembro", tag: "#A", sessionToken: "ADMIN" } }).txt);
  assert.deepStrictEqual(r, { ok: true, tag: "#A", sesion: "ADMIN" });
  const adm = clave(c.almacen, "WEBRLADM_");
  assert.strictEqual(c.almacen[adm[0]], "1");
});

for (const p of pruebas) {
  try { p.fn(); console.log("ok   - " + p.nombre); }
  catch (e) { fallos++; console.log("FALLA - " + p.nombre + "\n       " + String(e.message).split("\n")[0]); }
}
console.log(`\n${pruebas.length - fallos}/${pruebas.length} pruebas en verde.`);
process.exit(fallos ? 1 : 0);
