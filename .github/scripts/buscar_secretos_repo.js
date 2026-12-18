#!/usr/bin/env node
// Busca posibles tokens o claves en TODOS los archivos de texto del repo (el repo es público).
// Uso: node .github/scripts/buscar_secretos_repo.js [carpeta]      (por defecto, la carpeta actual)
// Complementa a validar_proyecto_gs.js, que solo mira .gs/.json/.md dentro de Base y Contactos_Secundario.
// Nunca imprime el valor encontrado: solo el archivo, la línea y el tipo. Formato ::error de GitHub Actions.
const fs = require("fs");
const path = require("path");

const raiz = path.resolve(process.argv[2] || ".");
const patrones = [
  ["token de GitHub (ghp_)", /ghp_[A-Za-z0-9]{36}/],
  ["token de GitHub (github_pat_)", /github_pat_[A-Za-z0-9_]{50,}/],
  ["token de GitHub (gho_, ghs_, ghu_, ghr_)", /gh[osur]_[A-Za-z0-9]{36}/],
  ["clave de Google (AIza)", /AIza[0-9A-Za-z_-]{35}/],
  ["JWT (token de la API del juego u otro)", /eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}/],
  ["clave privada", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["clave de AWS", /AKIA[0-9A-Z]{16}/],
  ["token de Slack", /xox[baprs]-[A-Za-z0-9-]{10,}/],
];
const binarios = /\.(zip|png|jpe?g|gif|webp|ico|pdf|woff2?|ttf|otf|mp3|mp4|gz)$/i;
const saltar = new Set([".git", "node_modules"]);

let archivos = 0, fallos = 0;
(function recorrer(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (saltar.has(e.name)) continue;
    const r = path.join(d, e.name);
    if (e.isDirectory()) { recorrer(r); continue; }
    if (!e.isFile() || binarios.test(e.name)) continue;
    archivos++;
    const lineas = fs.readFileSync(r, "utf8").split("\n");
    for (let i = 0; i < lineas.length; i++) {
      for (const [tipo, p] of patrones) {
        if (p.test(lineas[i])) {
          console.log(`::error file=${path.relative(raiz, r)},line=${i + 1}::Posible secreto (${tipo})`);
          fallos++;
        }
      }
    }
  }
})(raiz);

console.log(`Búsqueda de secretos en todo el repo: ${archivos} archivos de texto revisados.`);
if (fallos) { console.log(`${fallos} coincidencia(s).`); process.exit(1); }
console.log("OK: sin posibles secretos.");
