// §PF653 punto 7: cruza los servicios de Apps Script que usa el código de un proyecto con los oauthScopes de su appsscript.json.
// Uso, desde la raíz del repo: node "Consolidados de cambios/verificar_scopes.js" [Base|Contactos_Secundario]  (por defecto Base).
// Avisa de (1) scopes que el código necesita y no están declarados (fallaría en Apps Script) y (2) scopes declarados que ningún servicio conocido usa (privilegio de sobra).
// Es heurístico: busca nombres de servicio en el texto de los .gs, no sigue llamadas dinámicas. Sale con código 1 si falta un scope necesario.
const fs = require('fs'), path = require('path');
const proyecto = process.argv[2] || 'Base';
const dir = path.join(__dirname, '..', proyecto, 'src');
const A = 'https://www.googleapis.com/auth/';
// servicio (expresión regular sobre el código sin comentarios) -> scopes que exige
const reglas = [
  [/\bSpreadsheetApp\b/, [A + 'spreadsheets']],
  [/\bDriveApp\b/, [A + 'drive']],
  [/\bDocumentApp\b/, [A + 'documents']],
  [/\bUrlFetchApp\b/, [A + 'script.external_request']],
  [/\bScriptApp\.(getProjectTriggers|newTrigger|deleteTrigger)\b/, [A + 'script.scriptapp']],
  [/\bPeople\.[A-Za-z]+/, [A + 'contacts']],
  [/\bContactsApp\b/, [A + 'contacts']],
  [/\b(MailApp|GmailApp)\b/, [A + 'gmail.send', A + 'script.send_mail']],
  [/\bCalendarApp\b/, [A + 'calendar']],
  [/script\.googleapis\.com/, [A + 'script.projects', A + 'script.projects.readonly']]
];
const codigo = fs.readdirSync(dir).filter(f => f.endsWith('.gs')).map(f =>
  fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/[^\n]*/g, '$1')).join('\n');
const manifiesto = JSON.parse(fs.readFileSync(path.join(dir, 'appsscript.json'), 'utf8'));
if (!Array.isArray(manifiesto.oauthScopes)) {
  console.log('INFO: ' + proyecto + '/src/appsscript.json no declara oauthScopes; Apps Script infiere los scopes del código y no hay nada que recortar aquí.');
  process.exit(0);
}
const declarados = manifiesto.oauthScopes;
const necesarios = new Set(), usadoPor = {};
reglas.forEach(([re, scopes]) => { if (re.test(codigo)) scopes.forEach(s => { necesarios.add(s); usadoPor[s] = String(re); }); });
let faltan = 0;
necesarios.forEach(s => {
  const ok = declarados.includes(s);
  // un scope de escritura cubre al de solo lectura del mismo recurso
  const cubierto = ok || (s.endsWith('.readonly') && declarados.includes(s.replace(/\.readonly$/, '')));
  if (!cubierto && !(s.includes('gmail.send') && declarados.some(d => /gmail.send|script.send_mail/.test(d)))) { console.log('FALTA  ', s, ' (lo exige ' + usadoPor[s] + ')'); faltan++; }
});
const exigidos = new Set([...necesarios]);
declarados.forEach(d => {
  const lo_usa = exigidos.has(d) || [...exigidos].some(e => e === d + '.readonly' || d === e + '.readonly');
  console.log((lo_usa ? 'usado  ' : 'SOBRA  ') + d);
});
console.log(faltan ? 'ERROR: faltan ' + faltan + ' scope(s).' : 'OK: ningún scope necesario falta en ' + proyecto + '.');
process.exit(faltan ? 1 : 0);
