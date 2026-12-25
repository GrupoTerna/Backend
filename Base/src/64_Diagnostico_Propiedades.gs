// PF815: solo lectura. Dice cuánto ocupan las propiedades del proyecto (tope de Apps Script: 500 KB) y qué grupos de claves pesan más.
// No escribe nada y no muestra valores; en los nombres de clave oculta números largos (celulares) e identificadores.
function revisarPropiedadesDelProyecto() {
  var todas = PropertiesService.getScriptProperties().getProperties();
  Logger.log(_resumenPropiedades_(todas).join('\n'));
}

function _resumenPropiedades_(todas) {
  var total = 0, grupos = {};
  Object.keys(todas).forEach(function(k) {
    var bytes = Utilities.newBlob(k + String(todas[k])).getBytes().length;
    var grupo = k.replace(/^(bot_estado_|ACCESO_ADM_|REENUM_TOK_).*$/, '$1*')
      .replace(/[A-Za-z0-9_-]*\d[A-Za-z0-9_-]{24,}/g, '*')
      .replace(/\d{3,}/g, 'N')
      .replace(/^([A-Z_]+_(?:CACHE|ID)_).+$/, '$1*');
    if (!grupos[grupo]) grupos[grupo] = { claves: 0, bytes: 0 };
    grupos[grupo].claves++;
    grupos[grupo].bytes += bytes;
    total += bytes;
  });
  var kb = function(b) { return Math.round(b / 102.4) / 10; };
  var lineas = ['[Propiedades] ' + (total >= 400 * 1024 ? 'AVISO: ' : '') + kb(total) + ' KB de 500 (' + Object.keys(todas).length + ' claves). Grupos que más pesan:'];
  Object.keys(grupos).sort(function(a, b) { return grupos[b].bytes - grupos[a].bytes; }).slice(0, 15).forEach(function(g) {
    lineas.push('  ' + kb(grupos[g].bytes) + ' KB · ' + grupos[g].claves + ' clave(s) · ' + g);
  });
  return lineas;
}
