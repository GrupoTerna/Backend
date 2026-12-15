// PF761: el bot no conserva permisos de admin retirados (H-021) ni guarda textos en el estado (H-022).
const fs = require('fs'), vm = require('vm'), assert = require('assert'), path = require('path');
const props = {};
const largo = 'x'.repeat(12000);
const ctx = {
  console, Logger: { log() {} }, CFG: { SHEETS: {} },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Base', 'src', '44_BotWhatsApp.gs'), 'utf8'), ctx);
let admin = true;
Object.assign(ctx, {
  _esUsuarioAutorizado: () => true, _esAdministrador: () => admin, _getCuentasPorTelefono: () => [{ tag: '#A', nombre: 'a' }],
  _msgBienvenida: () => 'hola', _msgElegirCategoria: () => 'menu', _categoriasDisponibles: () => ['Bienvenida'],
  _obtenerOpcionesClanCategoria: () => [{ etiqueta: 'Uno', contenido: largo }, { etiqueta: 'Dos', contenido: 'dos' }],
});
const enviar = t => ctx._procesarMensajeEntrante('51900000000', t);
const estado = () => JSON.parse(props.bot_estado_51900000000);

enviar('hola'); enviar('1');
assert.strictEqual(estado().paso, 'ELEGIR_CLAN_CONTENIDO');
assert.ok(props.bot_estado_51900000000.length < 1000, 'el estado no debe llevar los textos');
assert.strictEqual(enviar('1'), largo);

props.bot_estado_51900000000 = JSON.stringify({ paso: 'GESTION_PRESTAMO', esAdmin: true, tagElegido: '#B', nuevo: {} });
admin = false;
ctx._procesarPasoGestion = () => { throw new Error('un admin retirado no debe llegar a gestión'); };
enviar('x');
assert.strictEqual(estado().paso, 'ELEGIR_CATEGORIA');
assert.strictEqual(estado().esAdmin, false);
console.log('OK: prueba_bot_estado_y_admin');
