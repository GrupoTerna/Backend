// Comprueba que las reparaciones ...Aplicar de 17_GuerraSheet.gs no corren sin la marca de ejecución y que la liberan (§PF785).
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../Base/src/17_GuerraSheet.gs'), 'utf8').replace(/\r/g, '');
const fns = src.match(/^function \w+Aplicar\(\) \{\n  _ejecutarConLockManual_\([\s\S]*?\n\}/gm) || [];
let libre = false, motores = 0, fallos = 0;
const c = {
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Logger: { log() {} },
  REPARAR_FAMA_DOMINGOS_ANTERIORES: [],
  _ejecutarConLockManual_: (n, f) => { if (libre) return f(); }
};
vm.createContext(c);
(src.match(/\b_\w+(?=\()/g) || []).forEach(n => { if (n !== '_ejecutarConLockManual_') c[n] = () => { motores++; }; });
fns.forEach(f => vm.runInContext(f, c));
if (fns.length !== 20) { console.log('FALLA: se esperaban 20 funciones y hay ' + fns.length); fallos++; }
fns.forEach(f => {
  const n = f.match(/^function (\w+)/)[1];
  libre = false; motores = 0; c[n](); if (motores !== 0) { console.log('FALLA sin marca: ' + n); fallos++; }
  libre = true; motores = 0; c[n](); if (motores !== 1) { console.log('FALLA con marca: ' + n); fallos++; }
});
console.log(fallos ? fallos + ' falla(s)' : 'OK: ' + fns.length + ' reparaciones');
process.exit(fallos ? 1 : 0);
