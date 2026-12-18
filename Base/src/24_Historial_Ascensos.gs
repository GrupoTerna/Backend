// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 31-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Columnas Temporada / Semana / Día
//    - Columna Par_CR de Historial_A/D
//    - Limpieza de duplicados de Historial_I/S
//  Parte 2 — Funciones que no se corren a mano
//    - Hoja Historial_A/D: actualización, formato y ayudas
//    - Cambio de rango: corrida más reciente y verificación contra lo aplicado
// Dentro de cada tema, en el orden en que se espera ejecutarlas. Al reordenar no se cambió el código de ninguna función.

// ==============================================================================
// 24_Historial_Ascensos.gs
// Vista derivada del Directorio: hoja Historial_A/D (ingresos, salidas, ascensos).
// ==============================================================================

// AVISOS ABIERTOS / VERIFICACIONES ABIERTAS [→ Contexto_Base_Web.md §24B001]

// ----- Constantes y variables globales -----

// Orden jerárquico de rangos (usa la MISMA ortografía que mapRol() en [→ Contexto_Base_Web.md §24B002]
var RANGO_ORDEN = ['Miembro', 'Veterano', 'Colíder', 'Líder'];

// COLUMNAS Temporada / Semana / Día EN Historial_I/S, Historial_A/D Y Comentarios (26-oct-2026, pedido de la usuaria; [→ Contexto_Base_Web.md §PF267]).
// Son 5 columnas AL FINAL de cada hoja (no se mueven las existentes, que se leen por posición), calculadas SIEMPRE desde la columna Fecha:
// Temporada (interna), Temporada RoyaleAPI, Temporada Supercell (AAAA-MM), Semana y Día (nombre del día de la semana).
var TSD_ENCABEZADOS = ['Temporada', 'Temporada RoyaleAPI', 'Temporada Supercell', 'Semana', 'Día'];
var TSD_DIAS_ES_ = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']; // índice = Date.getDay()
var HISTORIAL_TOTAL_COLS = 12; // Historial_I/S: 7 columnas propias + 5 de TSD
var HISTORIAL_TSD_COL = 8;     // primera columna de TSD en Historial_I/S
var ASC_PAR_ENCABEZADO = 'Par_CR'; // encabezado de la columna ASC.PAR_ID de Historial_A/D (PF286)
var ASC_SNAPSHOT_PROP = 'ASCENSOS_RANGOS_SNAPSHOT'; // PF404: propiedad del script con el último rango visto por Tag (texto «tag=0;tag=2»; 0 Miembro, 1 Veterano, 2 Colíder, 3 Líder). Solo la escribe updateAscensosSheet()
var ASC_RANGO_SALIDA_PROP = 'ASCENSOS_RANGO_AL_SALIR'; // PF729: propiedad del script con el rango que tenía quien salió de los clanes Terna (texto «tag=2:20261209;…»; índice de RANGO_ORDEN y fecha aaaammdd de Lima). Sirve para no anotar como Ascenso la restitución del rango al volver.
var ASC_RANGO_SALIDA_DIAS = 7; // PF729: días que se recuerda el rango de quien salió (la usuaria lo fijó en 7 el 9-dic-2026). Pasado el plazo, el cambio se anota como Ascenso y ella puede cambiar el Tipo a «Restitución» a mano
var HIST_IS_SNAPSHOT_PROP = 'HISTORIAL_IS_SNAPSHOT'; // §PF698: propiedad del script con los jugadores activos de clanes Terna y su clan (texto «tag=clanTag;tag=clanTag»: el Tag del jugador y el Tag de su clan Terna). Solo la escribe _historialISRegistrar_()

// Tipos de Historial_A/D que son un cambio real de la cuenta (los que la rama «verificar» busca cuando no hay propuesta). «Elegible Admin» no lo es: solo se propone, no cambia el rango.
var CR_TIPOS_CAMBIO_REAL_ = { 'Ascenso': true, 'Degradación': true, 'Expulsión': true, 'Ascenso de clan': true };

// ===== PARTE 1 — Funciones que se corren a mano =====

/**
 * completarTemporadaSemanaDiaHojas() — proyecto Base. Rellena (o recalcula) las 5 columnas Temporada / Temporada RoyaleAPI / Temporada Supercell / Semana / Día
 * en Historial_I/S, Historial_A/D y Comentarios a partir de la Fecha de cada fila. Se puede correr las veces que haga falta (es idempotente). [→ Contexto_Base_Web.md §PF267]
 */
function completarTemporadaSemanaDiaHojas() {
  var ss = _getSs();
  var plan = [
    { nombre: CFG.SHEETS.HISTORIAL,   colFecha: 2,          colTsd: HISTORIAL_TSD_COL },
    { nombre: CFG.SHEETS.ASCENSOS,    colFecha: ASC.FECHA,  colTsd: ASC.TSD },
    { nombre: CFG.SHEETS.COMENTARIOS, colFecha: CMC.FECHA,  colTsd: CMC.TSD }
  ];
  for (var i = 0; i < plan.length; i++) {
    var sh = ss.getSheetByName(plan[i].nombre);
    if (!sh) { Logger.log('[TSD] La hoja "' + plan[i].nombre + '" no existe, se omite.'); continue; }
    var r = _completarTSDEnHoja_(sh, plan[i].colFecha, plan[i].colTsd);
    Logger.log('[TSD] ' + plan[i].nombre + ': ' + r.filas + ' fila(s) revisadas, ' + r.sinFecha + ' sin Fecha válida, ' + r.sinTemporada + ' sin temporada calculable.');
  }
}

/**
 * agregarColumnaParCRHistorialAD() — proyecto Base. Agrega a Historial_A/D la columna 24 «Par_CR» (id del par de CR_Lista que generó cada propuesta) si aún no existe. Es idempotente y no toca ninguna otra celda. Córrela una vez después de subir este cambio; si no la corres, las funciones que escriben en la hoja la agregan solas antes de escribir. [→ Contexto_Base_Web.md §PF286]
 */
function agregarColumnaParCRHistorialAD() {
  var sh = _getSs().getSheetByName(CFG.SHEETS.ASCENSOS);
  if (!sh) { Logger.log('[Par_CR] La hoja "' + CFG.SHEETS.ASCENSOS + '" no existe.'); return; }
  var agregada = _asegurarColumnaParCRAscensos_(sh);
  Logger.log('[Par_CR] ' + (agregada ? 'Columna ' + ASC.PAR_ID + ' (' + ASC_PAR_ENCABEZADO + ') agregada a ' : 'La columna ya existía en ') + CFG.SHEETS.ASCENSOS + '.');
}

/**
 * enlazarPropuestasConParCRHistorialAD() — proyecto Base. Escribe en la columna Par_CR de Historial_A/D el par de CR_Lista de cada propuesta que aún no lo tiene, deducido por fecha (par de fecha anterior más cercana; ver _asignarParesAPropuestas_()). Solo escribe esa columna y solo en filas con Estado de propuesta; las que ya tienen par no se tocan. La deducción puede equivocarse en propuestas viejas: revisa el registro. [→ Contexto_Base_Web.md §PF286]
 */
function enlazarPropuestasConParCRHistorialAD() {
  var sh = _getSs().getSheetByName(CFG.SHEETS.ASCENSOS);
  if (!sh || sh.getLastRow() < 2) { Logger.log('[Par_CR] No hay filas en Historial_A/D.'); return; }
  _asegurarColumnaParCRAscensos_(sh);
  var registros = _leerRegistrosHistorialAscensos_() || [];
  var pares = _leerParesCRListaParaHistorial_();
  if (!pares.length) { Logger.log('[Par_CR] CR_Lista no tiene pares con Fecha válida; no se enlazó nada.'); return; }
  var asignaciones = _asignarParesAPropuestas_(registros, pares, _claveDiaLimaCR_);
  var propuestasN = registros.filter(function (r) { return r.estadoProp === 'Planificado' || r.estadoProp === 'Realizado'; }).length;
  if (!asignaciones.length) { Logger.log('[Par_CR] Nada que enlazar (' + propuestasN + ' propuesta(s), todas con par o sin par anterior).'); return; }
  var col = sh.getRange(2, ASC.PAR_ID, registros.length, 1).getValues();
  var porPar = {};
  asignaciones.forEach(function (a) { col[a.indice][0] = a.parId; porPar[a.parId] = (porPar[a.parId] || 0) + 1; });
  sh.getRange(2, ASC.PAR_ID, registros.length, 1).setValues(col);
  Logger.log('[Par_CR] ' + asignaciones.length + ' propuesta(s) enlazada(s) por fecha de ' + propuestasN + '. Por par: ' + JSON.stringify(porPar));
}

/**
 * limpiarDuplicadosHistorial() [→ Contexto_Base_Web.md §24B003]
 */
function limpiarDuplicadosHistorial() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.HISTORIAL);
  if (!sh || sh.getLastRow() < 3) {
    Logger.log('[Limpieza Historial] No hay suficientes filas para limpiar.');
    return;
  }

  var totalRows = sh.getLastRow() - 1;
  var data = sh.getRange(2, 1, totalRows, 7).getValues();

  function clase(mov) {
    if (mov === 'Ingreso' || mov === 'Reingreso') return 'entrada';
    if (mov === 'Salida'  || mov === 'Expulsión') return 'salida';
    return 'otro';
  }

  // Agrupar por (Tag, ClanTag) conservando el índice original.
  var grupos = {};
  for (var i = 0; i < data.length; i++) {
    var tag     = String(data[i][2] || '').trim();
    var clanTag = String(data[i][6] || '').trim();
    var clave   = tag + '|' + clanTag;
    if (!grupos[clave]) grupos[clave] = [];
    grupos[clave].push({
      idx:   i,
      fecha: data[i][1] instanceof Date ? data[i][1].getTime() : 0,
      mov:   String(data[i][4] || '').trim()
    });
  }

  var indicesAEliminar = {};
  for (var clave in grupos) {
    var lista = grupos[clave];
    lista.sort(function(a, b) { return a.fecha - b.fecha; });
    var claseAnterior = null;
    for (var j = 0; j < lista.length; j++) {
      var claseActual = clase(lista[j].mov);
      if (claseActual === claseAnterior) {
        indicesAEliminar[lista[j].idx] = true; // sin cambio real de estado entre medio -> duplicado
      } else {
        claseAnterior = claseActual;
      }
    }
  }

  var filasLimpias = [];
  for (var i = 0; i < data.length; i++) {
    if (!indicesAEliminar[i]) filasLimpias.push(data[i]);
  }

  var eliminados = data.length - filasLimpias.length;
  if (eliminados === 0) {
    Logger.log('[Limpieza Historial] No se encontraron duplicados.');
    return;
  }

  // Mismo orden de visualización que usa _updateHistorial: Clan, luego Fecha,
  // luego Tag, luego Movimiento.
  var shClan = ss.getSheetByName(CFG.SHEETS.CLAN);
  var clanOrden = {};
  if (shClan && shClan.getLastRow() >= 2) {
    var clanData2 = shClan.getRange(2, 1, shClan.getLastRow() - 1, 3).getValues();
    for (var k = 0; k < clanData2.length; k++) clanOrden[String(clanData2[k][2] || '').toLowerCase()] = k;
  }
  filasLimpias.sort(function(a, b) {
    var cA = String(a[5] || '').toLowerCase(), cB = String(b[5] || '').toLowerCase();
    var oA = clanOrden[cA] !== undefined ? clanOrden[cA] : 999;
    var oB = clanOrden[cB] !== undefined ? clanOrden[cB] : 999;
    if (oA !== oB) return oA - oB;
    var fA = a[1] instanceof Date ? a[1].getTime() : 0;
    var fB = b[1] instanceof Date ? b[1].getTime() : 0;
    if (fA !== fB) return fA - fB;
    var tA = String(a[2] || ''), tB = String(b[2] || '');
    if (tA !== tB) return tA < tB ? -1 : 1;
    return String(a[4] || '').localeCompare(String(b[4] || ''));
  });
  for (var i = 0; i < filasLimpias.length; i++) filasLimpias[i][0] = i + 1;

  sh.getRange(2, 1, totalRows, 7).clearContent();
  sh.getRange(2, 1, filasLimpias.length, 7).setValues(filasLimpias);
  for (var i = 0; i < filasLimpias.length; i++) {
    if (filasLimpias[i][1] instanceof Date && !isNaN(filasLimpias[i][1].getTime())) {
      _setDateCell(sh, i + 2, 2, filasLimpias[i][1], 'dddd, d "de" mmmm"," yyyy h:mm:ss am/pm');
    }
  }
  applyBorderCenter(sh.getRange(2, 1, filasLimpias.length, 7));
  if (totalRows > filasLimpias.length) {
    try {
      sh.getRange(filasLimpias.length + 2, 1, totalRows - filasLimpias.length, 7)
        .setBorder(false, false, false, false, false, false)
        .setBackground(null);
    } catch(e) {}
  }

  // 26-oct-2026 (§PF267): la reescritura solo cubre las 7 columnas propias; Temporada / Semana / Día se recalculan desde Fecha (también limpia las de las filas que sobraron).
  _completarTSDEnHoja_(sh, 2, HISTORIAL_TSD_COL);

  Logger.log('[Limpieza Historial] Eliminados ' + eliminados + ' registros duplicados (sin cambio real de estado entre medio).');
}

// ===== PARTE 2 — Funciones que no se corren a mano =====

// ----- Hoja Historial_A/D: actualización, formato y ayudas -----

function updateAscensosSheet(ss, dirData) {
  var sh = ss.getSheetByName(CFG.SHEETS.ASCENSOS);
  if (!sh) { Logger.log('[Ascensos] ABORT: hoja Ascensos no existe.'); return; }

  // PF404 (06-nov-2026): el punto de comparación es el registro propio de rangos (_leerSnapshotRangosAscensos_()), que solo escribe esta función. Antes era
  // únicamente Backup_Directorio.csv, y runSyncCSV (activador de las 7:00) lo reescribe sin pasar por las vistas: cuando runUpdateProgramado corría a las
  // 12:00 el rango nuevo ya estaba en el CSV y el cambio no se registraba. El CSV queda solo como respaldo de la primera corrida (aún sin registro propio).
  var rangoPrevioPorTag = _leerSnapshotRangosAscensos_();
  if (!rangoPrevioPorTag) {
    var csvExistente = _loadCSVFromDrive('Backup_Directorio.csv');
    if (!csvExistente) {
      Logger.log('[Ascensos] Sin registro propio de rangos ni Backup_Directorio.csv previo (primera corrida) — no se puede comparar, no se detectan cambios esta vez.');
      _guardarSnapshotRangosAscensos_(dirData);
      _reordenarHistorialAscensosGlobal(ss, sh, []);
      return;
    }

    var parsedDir = _parseCSV(csvExistente);
    if (parsedDir.length < 2) {
      Logger.log('[Ascensos] Backup_Directorio.csv vacío, nada que comparar.');
      return;
    }

    var headers = parsedDir[0];
    var hIdx = {};
    for (var c = 0; c < headers.length; c++) hIdx[String(headers[c]).trim()] = c;
    if (hIdx['Tag'] === undefined || hIdx['Rango'] === undefined) {
      Logger.log('[Ascensos] Backup_Directorio.csv no tiene columnas Tag/Rango, aborto.');
      return;
    }

    rangoPrevioPorTag = {};
    for (var i = 1; i < parsedDir.length; i++) {
      var row = parsedDir[i];
      var tg = String(row[hIdx['Tag']] || '').trim();
      if (tg) rangoPrevioPorTag[tg] = String(row[hIdx['Rango']] || '').trim();
    }
    Logger.log('[Ascensos] Primera corrida con registro propio de rangos: se compara contra Backup_Directorio.csv por última vez.');
  }

  // FASE 6 (13-sep-2026, pedido del usuario, plan de Cambio de Rango): antes [→ Contexto_Base_Web.md §24B004]
  var propuestasPendientes = _indexarPropuestasPendientesAscensos(sh);

  // PF729: rango que tenía quien salió de los clanes Terna desde la comparación anterior. Un Directorio sin activos Terna no se toma como «todos salieron».
  var rangosAlSalir = _leerRangosAlSalirAscensos_();
  var activosTernaAhora = {}, hayActivosTernaAsc = false;
  for (var q = 0; q < dirData.length; q++) {
    if (String(dirData[q][DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
    var tgQ = String(dirData[q][DC.TAG - 1] || '').trim();
    if (!tgQ || CFG.TERNA_TAGS.indexOf(String(dirData[q][DC.CLAN_TAG - 1] || '').trim()) < 0) continue;
    activosTernaAhora[tgQ] = true; hayActivosTernaAsc = true;
  }
  var hoyAsc = _fechaLimaAAAAMMDD_(new Date());
  if (hayActivosTernaAsc) {
    for (var tgPrev in rangoPrevioPorTag) {
      if (activosTernaAhora[tgPrev]) continue;
      var idxSal = RANGO_ORDEN.indexOf(rangoPrevioPorTag[tgPrev]);
      if (idxSal < 0) continue;
      var yaSal = rangosAlSalir[tgPrev];
      if (!yaSal || idxSal > yaSal.idx) rangosAlSalir[tgPrev] = { idx: idxSal, fecha: hoyAsc }; // si salió dos veces dentro del plazo se queda el rango más alto
    }
  }
  var restituciones = 0;
  var nuevosRegistros = [];
  var propuestasResueltas = 0;
  for (var d = 0; d < dirData.length; d++) {
    var dir = dirData[d];
    var estado = String(dir[DC.ESTADO - 1] || '').trim();
    if (estado !== 'Activo') continue;

    var tag = String(dir[DC.TAG - 1] || '').trim();
    if (!tag) continue;

    // Excluir clanes vetados: Ascensos solo debe registrar cambios de rango [→ Contexto_Base_Web.md §24B005]
    var clanTagAscenso = String(dir[DC.CLAN_TAG - 1] || '').trim();
    if (CFG.TERNA_TAGS.indexOf(clanTagAscenso) < 0) continue;

    var rangoPrevio = rangoPrevioPorTag[tag];
    if (rangoPrevio === undefined) { // no había snapshot previo para este tag
      // PF729: volvió y ya tiene el rango que tenía al salir: queda restituido, no hay nada más que recordar.
      var salReg = rangosAlSalir[tag], idxReg = RANGO_ORDEN.indexOf(String(dir[DC.RANGO - 1] || '').trim());
      if (salReg && idxReg >= salReg.idx) delete rangosAlSalir[tag];
      continue;
    }

    var rangoActual = String(dir[DC.RANGO - 1] || '').trim();
    if (!rangoPrevio || !rangoActual || rangoPrevio === rangoActual) continue;

    var idxAnterior = RANGO_ORDEN.indexOf(rangoPrevio);
    var idxNuevo    = RANGO_ORDEN.indexOf(rangoActual);
    if (idxAnterior < 0 || idxNuevo < 0) continue; // rango no reconocido

    // FASE 6: ¿este cambio real coincide con una propuesta CR_Lista pendiente [→ Contexto_Base_Web.md §24B006]
    var clavePropuesta = tag + '|' + rangoPrevio + '|' + rangoActual;
    var propuestaPendiente = propuestasPendientes[clavePropuesta];
    if (propuestaPendiente) {
      _resolverPropuestaCRListaComoRealizada(sh, propuestaPendiente, dir);
      delete propuestasPendientes[clavePropuesta]; // no reusar la misma fila dos veces en esta corrida
      propuestasResueltas++;
      continue;
    }

    // PF729: si vuelve a un rango que ya tenía antes de salir (hasta ASC_RANGO_SALIDA_DIAS días atrás), es una restitución, no un Ascenso: se anota con Tipo «Restitución».
    // Cambio de rango y los documentos la ignoran (CR_TIPOS_CAMBIO_REAL_ no la incluye), así que se evalúa al jugador como a cualquiera de ese rango, sin «ascenso por excepción».
    // Salida y Reingreso siguen en Historial_I/S. Pasado el plazo se anota como Ascenso y la usuaria puede cambiar el Tipo a mano.
    var salRest = rangosAlSalir[tag];
    if (idxNuevo > idxAnterior && salRest && idxNuevo <= salRest.idx) {
      Logger.log('[Ascensos] Restitución: ' + tag + ' ' + rangoPrevio + ' → ' + rangoActual + ' (rango que tenía al salir: ' + RANGO_ORDEN[salRest.idx] + ').');
      restituciones++;
      if (idxNuevo >= salRest.idx) delete rangosAlSalir[tag];
      nuevosRegistros.push(_crearRegistroAscenso(dir, rangoPrevio, idxAnterior, idxNuevo, 'Restitución'));
      continue;
    }

    nuevosRegistros.push(_crearRegistroAscenso(dir, rangoPrevio, idxAnterior, idxNuevo));
  }
  _guardarRangosAlSalirAscensos_(rangosAlSalir, hoyAsc); // PF729

  if (nuevosRegistros.length === 0 && propuestasResueltas === 0) {
    Logger.log('[Ascensos] Sin cambios de rango detectados en esta corrida.');
    // Igual se reordena globalmente: cubre el caso de que la hoja haya [→ Contexto_Base_Web.md §24B007]
    var tMot0 = _medidorEmpieza_('Historial_A/D: anotar el motivo de las excepciones (sin cambios nuevos)'); // §PF698
    _anotarMotivosAtaquesCompletosCR_(sh, [], dirData); // §PF696
    _medidorTermina_('Historial_A/D: anotar el motivo de las excepciones (sin cambios nuevos)', tMot0);
    var tOrd0 = _medidorEmpieza_('Historial_A/D: ordenar la hoja');
    _reordenarHistorialAscensosGlobal(ss, sh, []);
    _medidorTermina_('Historial_A/D: ordenar la hoja', tOrd0);
    _guardarSnapshotRangosAscensos_(dirData); // PF404: el registro de rangos avanza solo cuando la corrida terminó de escribir
    return;
  }

  var tMot1 = _medidorEmpieza_('Historial_A/D: anotar el motivo de las excepciones (' + nuevosRegistros.length + ' registro(s) nuevo(s))'); // §PF698
  _anotarMotivosAtaquesCompletosCR_(sh, nuevosRegistros, dirData); // §PF696: antes de copiar a Comentarios y de reordenar
  _medidorTermina_('Historial_A/D: anotar el motivo de las excepciones (' + nuevosRegistros.length + ' registro(s) nuevo(s))', tMot1);

  var shCom = ss.getSheetByName(CFG.SHEETS.COMENTARIOS);
  // Copiar el comentario por defecto a la hoja Comentarios ANTES de [→ Contexto_Base_Web.md §24B008]
  if (shCom) {
    var tCom1 = _medidorEmpieza_('Historial_A/D: copiar los comentarios a la hoja Comentarios (' + nuevosRegistros.length + ' registro(s))'); // §PF698: el 8-dic-2026 este tramo tardó 13.7 s sin medidor
    for (var j = 0; j < nuevosRegistros.length; j++) {
      var registro = nuevosRegistros[j];
      if (registro[ASC.COMENTARIO - 1]) _copiarComentarioAscensoAComentarios(shCom, registro);
    }
    _medidorTermina_('Historial_A/D: copiar los comentarios a la hoja Comentarios (' + nuevosRegistros.length + ' registro(s))', tCom1);
  }

  // Reordena TODA la hoja (existentes + nuevos) por Clan > Fecha — ver [→ Contexto_Base_Web.md §24B009]
  var tOrd1 = _medidorEmpieza_('Historial_A/D: ordenar la hoja');
  _reordenarHistorialAscensosGlobal(ss, sh, nuevosRegistros);
  _medidorTermina_('Historial_A/D: ordenar la hoja', tOrd1);

  Logger.log('[Ascensos] ' + nuevosRegistros.length + ' registro(s) nuevo(s) creado(s), ' +
    propuestasResueltas + ' propuesta(s) CR_Lista resuelta(s) como Realizado, hoja reordenada globalmente.');
  _guardarSnapshotRangosAscensos_(dirData); // PF404
}

/**
 * _leerSnapshotRangosAscensos_() [→ Contexto_Base_Web.md §PF404]
 * Devuelve { tag: 'Rango' } con el último rango visto por updateAscensosSheet(), o null si aún no hay registro propio o está dañado (entonces se usa Backup_Directorio.csv).
 */
function _leerSnapshotRangosAscensos_() {
  try {
    var txt = PropertiesService.getScriptProperties().getProperty(ASC_SNAPSHOT_PROP);
    if (!txt) return null;
    var mapa = {};
    var partes = String(txt).split(';');
    for (var i = 0; i < partes.length; i++) {
      var kv = partes[i].split('=');
      if (kv.length !== 2) continue;
      var rango = RANGO_ORDEN[parseInt(kv[1], 10)];
      if (kv[0] && rango) mapa[kv[0]] = rango;
    }
    return Object.keys(mapa).length ? mapa : null;
  } catch (e) {
    Logger.log('[Ascensos] No se pudo leer el registro propio de rangos (' + e.message + '); se usa Backup_Directorio.csv.');
    return null;
  }
}

/**
 * _guardarSnapshotRangosAscensos_(dirData) [→ Contexto_Base_Web.md §PF404]
 * Guarda el rango actual de cada jugador Activo de un clan Terna (mismo criterio que updateAscensosSheet()). Si el texto no cabe en la propiedad (9 KB) no guarda nada
 * y avisa: la corrida siguiente vuelve a comparar contra Backup_Directorio.csv, como antes de PF404.
 */
function _guardarSnapshotRangosAscensos_(dirData) {
  try {
    var partes = [];
    for (var d = 0; d < dirData.length; d++) {
      var dir = dirData[d];
      if (String(dir[DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
      var tag = String(dir[DC.TAG - 1] || '').trim();
      if (!tag || CFG.TERNA_TAGS.indexOf(String(dir[DC.CLAN_TAG - 1] || '').trim()) < 0) continue;
      var idx = RANGO_ORDEN.indexOf(String(dir[DC.RANGO - 1] || '').trim());
      if (idx < 0) continue;
      partes.push(tag + '=' + idx);
    }
    var txt = partes.join(';');
    if (txt.length > 8500) { Logger.log('[Ascensos] AVISO: el registro de rangos (' + txt.length + ' caracteres) no cabe en la propiedad; no se guarda.'); return; }
    if (!partes.length) return; // un Directorio vacío no borra el registro anterior
    PropertiesService.getScriptProperties().setProperty(ASC_SNAPSHOT_PROP, txt);
  } catch (e) {
    Logger.log('[Ascensos] No se pudo guardar el registro propio de rangos: ' + e.message);
  }
}

/**
 * _fechaLimaAAAAMMDD_(fecha) / _leerRangosAlSalirAscensos_() / _guardarRangosAlSalirAscensos_(mapa, hoy) -- §PF729.
 * Recuerdan el rango que tenía quien salió de los clanes Terna, para que, si vuelve y se le restituye ese rango, updateAscensosSheet() no lo anote como Ascenso.
 * Propiedad ASC_RANGO_SALIDA_PROP: «tag=idx:aaaammdd;…» (fecha de Lima). Se descarta lo de más de ASC_RANGO_SALIDA_DIAS días. Si falla la lectura o no cabe, se sigue sin esa protección (como antes).
 */
function _fechaLimaAAAAMMDD_(fecha) {
  return Utilities.formatDate(fecha, 'America/Lima', 'yyyyMMdd');
}
function _leerRangosAlSalirAscensos_() {
  var mapa = {};
  try {
    var txt = PropertiesService.getScriptProperties().getProperty(ASC_RANGO_SALIDA_PROP);
    if (!txt) return mapa;
    var hoyMs = Date.parse(_fechaLimaAAAAMMDD_(new Date()).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') + 'T00:00:00Z');
    var partes = String(txt).split(';');
    for (var i = 0; i < partes.length; i++) {
      var m = /^(#?[0-9A-Z]+)=([0-3]):(\d{8})$/.exec(partes[i]);
      if (!m) continue;
      var fMs = Date.parse(m[3].replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') + 'T00:00:00Z');
      if (isNaN(fMs) || (hoyMs - fMs) / 86400000 > ASC_RANGO_SALIDA_DIAS) continue;
      mapa[m[1]] = { idx: parseInt(m[2], 10), fecha: m[3] };
    }
  } catch (e) {
    Logger.log('[Ascensos] No se pudo leer el rango al salir (' + e.message + '); se sigue sin la protección de restituciones.');
  }
  return mapa;
}
function _guardarRangosAlSalirAscensos_(mapa, hoy) {
  try {
    var partes = [];
    for (var tag in mapa) partes.push(tag + '=' + mapa[tag].idx + ':' + (mapa[tag].fecha || hoy));
    var txt = partes.join(';');
    if (txt.length > 8500) { Logger.log('[Ascensos] AVISO: el rango al salir (' + txt.length + ' caracteres) no cabe en la propiedad; no se guarda.'); return; }
    if (txt) PropertiesService.getScriptProperties().setProperty(ASC_RANGO_SALIDA_PROP, txt);
    else PropertiesService.getScriptProperties().deleteProperty(ASC_RANGO_SALIDA_PROP);
  } catch (e) {
    Logger.log('[Ascensos] No se pudo guardar el rango al salir: ' + e.message);
  }
}


/**
 * _tsdDesdeFecha_(fecha, offset, ref) [→ Contexto_Base_Web.md §PF267]
 * Devuelve [temporada interna, temporada RoyaleAPI, temporada Supercell, semana, día] para una Fecha, o 5 vacíos si la fecha no es válida.
 * Usa el DÍA CALENDARIO (se descarta la hora): así un registro del lunes a las 15:00 sigue siendo lunes. Misma cuenta que _fechaATemporadaSemana()
 * (14_Nuevos_RoyaleAPI.gs: mes efectivo, primer lunes de la temporada, semana = día desde ese lunes / 7 + 1), pero SIN descartar las fechas anteriores a T1:
 * dan temporada 0 o negativa, igual que Correcciones_Guerra.csv (§PF247). `offset` (RoyaleAPI - propia) se puede pasar ya leído para no leer
 * PropertiesService por fila (§PF242); lo mismo vale para `ref` (CFG.REF_DEFAULT también lee PropertiesService en cada acceso): en un bucle por filas se leen
 * una vez y se pasan los dos.
 */
function _tsdDesdeFecha_(fecha, offset, ref) {
  var vacio = ['', '', '', '', ''];
  if (!(fecha instanceof Date) || isNaN(fecha.getTime())) return vacio;
  if (ref === undefined) ref = CFG.REF_DEFAULT;
  if (!ref || isNaN(ref.getTime())) return vacio;

  var dia = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  var anio = dia.getFullYear();
  var mes  = dia.getMonth();
  if (dia < primerLunesDelMes(anio, mes)) { // antes del primer lunes del mes: pertenece a la temporada del mes anterior
    mes--;
    if (mes < 0) { mes = 11; anio--; }
  }
  var temporada = calcTemporadaDesdeMesEfectivo(ref, { anio: anio, mes: mes });
  var pl = primerLunesTemporada(ref, temporada); // con temporada <= 0 el mes sale negativo y Date lo normaliza al año anterior
  if (!pl || isNaN(pl.getTime())) return vacio;
  var periodIndex = Math.round((dia.getTime() - pl.getTime()) / 86400000);
  if (periodIndex < 0) return vacio; // red de seguridad, no debería pasar tras el ajuste de mes efectivo

  var off = (offset === undefined) ? _getTemporadaOffsetRoyaleApi() : offset;
  return [
    temporada,
    _cgwTemporadaRoyaleApiTexto_(temporada, off),
    _cgwTemporadaSupercellTexto_(temporada, off),
    Math.floor(periodIndex / 7) + 1,
    TSD_DIAS_ES_[dia.getDay()]
  ];
}

/**
 * _completarTSDEnHoja_(sh, colFecha, colTsd) [→ Contexto_Base_Web.md §PF267]
 * Asegura los 5 encabezados en colTsd..colTsd+4 y recalcula TODAS las filas de datos desde la Fecha (columna colFecha) en una sola escritura.
 * Es idempotente: sirve igual después de reordenar la hoja, de reenumerar temporadas (cambia la Ref y el offset) o de editar una Fecha a mano.
 * La columna de Temporada Supercell se fuerza a texto ('@'): sin eso Sheets convierte "2026-05" en una fecha.
 * Devuelve { filas, sinFecha, sinTemporada }.
 */
function _completarTSDEnHoja_(sh, colFecha, colTsd) {
  var n = TSD_ENCABEZADOS.length;
  var res = { filas: 0, sinFecha: 0, sinTemporada: 0 };
  if (!sh) return res;

  var ultimaCol = colTsd + n - 1;
  if (sh.getMaxColumns() < ultimaCol) sh.insertColumnsAfter(sh.getMaxColumns(), ultimaCol - sh.getMaxColumns());
  sh.getRange(1, colTsd, 1, n).setValues([TSD_ENCABEZADOS]);
  applyHeaderStyle(sh, ultimaCol);

  var lastRow = sh.getLastRow();
  if (lastRow < 2) return res;

  var numFilas = lastRow - 1;
  var fechas = sh.getRange(2, colFecha, numFilas, 1).getValues();
  var offset = _getTemporadaOffsetRoyaleApi(); // una sola lectura (§PF242)
  var refTemporadas = CFG.REF_DEFAULT;         // idem: el getter lee PropertiesService en cada acceso
  var valores = [];
  for (var i = 0; i < numFilas; i++) {
    var f = fechas[i][0];
    var v = _tsdDesdeFecha_(f, offset, refTemporadas);
    if (!(f instanceof Date) || isNaN(f.getTime())) res.sinFecha++;
    else if (v[0] === '') res.sinTemporada++;
    valores.push(v);
  }

  try { sh.getRange(2, colTsd + 2, Math.max(sh.getMaxRows() - 1, numFilas), 1).setNumberFormat('@'); } catch (eFmt) {}
  var rng = sh.getRange(2, colTsd, numFilas, n);
  rng.setValues(valores);
  applyBorderCenter(rng);
  res.filas = numFilas;
  return res;
}

/**
 * _asegurarColumnaParCRAscensos_(sh) [→ Contexto_Base_Web.md §PF286]
 * Deja en Historial_A/D la columna ASC.PAR_ID (24) con su encabezado: inserta las columnas que falten al final y escribe el encabezado si está vacío. Devuelve true si tuvo que agregar columnas o el encabezado. Idempotente; no toca datos. Las funciones que escriben en la hoja la llaman antes de leer ASCENSOS_TOTAL_COLS columnas, porque getRange falla si la hoja es más angosta.
 */
function _asegurarColumnaParCRAscensos_(sh) {
  if (!sh) return false;
  var cambio = false;
  if (sh.getMaxColumns() < ASC.PAR_ID) {
    sh.insertColumnsAfter(sh.getMaxColumns(), ASC.PAR_ID - sh.getMaxColumns());
    cambio = true;
  }
  var celda = sh.getRange(1, ASC.PAR_ID);
  if (String(celda.getValue() || '').trim() !== ASC_PAR_ENCABEZADO) {
    celda.setValue(ASC_PAR_ENCABEZADO);
    applyHeaderStyle(sh, ASC.PAR_ID);
    sh.setColumnWidth(ASC.PAR_ID, 110);
    cambio = true;
  }
  return cambio;
}

/**
 * _leerFilasAscensosHoja_(sh) [→ Contexto_Base_Web.md §PF286]
 * Lee todas las filas de datos de Historial_A/D como matriz de ASCENSOS_TOTAL_COLS columnas, sin escribir nada: si la hoja todavía no tiene la columna ASC.PAR_ID, lee lo que haya y completa con '' (así los lectores no fallan antes de que se agregue la columna). Devuelve [] si no hay filas.
 */
function _leerFilasAscensosHoja_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  var ancho = Math.min(ASCENSOS_TOTAL_COLS, sh.getLastColumn());
  var filas = sh.getRange(2, 1, sh.getLastRow() - 1, ancho).getValues();
  if (ancho < ASCENSOS_TOTAL_COLS) {
    filas = filas.map(function (f) { while (f.length < ASCENSOS_TOTAL_COLS) f.push(''); return f; });
  }
  return filas;
}

/**
 * _escribirTSDEnFilaHoja_(sh, fila, colTsd, fecha) [→ Contexto_Base_Web.md §PF267]
 * Escribe las 5 columnas de una sola fila (las hojas a las que solo se agregan filas al final: Comentarios). La de Supercell se pone como texto antes de escribir.
 */
function _escribirTSDEnFilaHoja_(sh, fila, colTsd, fecha) {
  try {
    var v = _tsdDesdeFecha_(fecha);
    try { sh.getRange(fila, colTsd + 2).setNumberFormat('@'); } catch (eFmt) {}
    sh.getRange(fila, colTsd, 1, v.length).setValues([v]);
  } catch (e) {
    Logger.log('[TSD] No se pudieron escribir Temporada/Semana/Día en la fila ' + fila + ' de "' + sh.getName() + '": ' + e.message);
  }
}

/**
 * _updateHistorial [→ Contexto_Base_Web.md §24B010]
 */
/**
 * _historialISRegistrar_(ss, dirData, opciones) - §PF698 (8-dic-2026). Primera fase de Historial_I/S: detecta ingresos, reingresos y salidas y las escribe al final de la hoja.
 * El punto de comparación es el registro propio de jugadores activos (_leerSnapshotActivosHistorialIS_()), que solo escribe esta función. Antes era únicamente Backup_Directorio.csv,
 * y la actualización automática de las 7:00 a. m. (runSyncCSV) lo reescribe sin pasar por esta hoja: si runGuerraRapido ya había reflejado un cambio en el Directorio y esta función no corrió antes,
 * la entrada o la salida no quedaba anotada. El CSV queda solo como respaldo de la primera corrida (aún sin registro propio) y para completar nombre o clan de quien el Directorio ya no trae.
 * opciones.conPresupuesto = true (solo la cadena runHistoriales()): deja de escribir filas cuando al paso o a la ejecución les queda poco tiempo; devuelve completo = false y el registro propio NO avanza,
 * así que la llamada siguiente detecta solo las filas que faltan (la segunda capa de abajo evita repetir las ya escritas). Sin opciones escribe todas las filas, como antes.
 * Devuelve { completo, escritas, total }. [→ Contexto_Base_Web.md §PF698]
 */
function _historialISRegistrar_(ss, dirData, opciones) {
  var sh = ss.getSheetByName(CFG.SHEETS.HISTORIAL);
  if (!sh) return { completo: true, escritas: 0, total: 0 };
  var conPresupuesto = !!(opciones && opciones.conPresupuesto);

  var now = new Date();

  // Mapa de tags activos actuales
  var activosActuales = {};
  for (var i = 0; i < dirData.length; i++) {
    var r = dirData[i];
    var estadoDir = String(r[DC.ESTADO - 1] || '');
    var tag = String(r[DC.TAG - 1] || '').trim();
    if (tag && estadoDir === 'Activo') {
      activosActuales[tag] = {
        jugador:  String(r[DC.JUGADOR  - 1] || r[DC.NOMBRE - 1] || ''),
        nombre:   String(r[DC.NOMBRE   - 1] || ''),
        clan:     String(r[DC.CLAN     - 1] || ''),
        clanTag:  String(r[DC.CLAN_TAG - 1] || '')
      };
    }
  }

  // Historial completo: usado para (a) saber si un tag YA tuvo alguna vez un [→ Contexto_Base_Web.md §24B011]
  var lastRowHist = sh.getLastRow();
  var historialPorTagClan = {};
  // Último movimiento registrado para cada (tag, clanTag), en orden cronológico [→ Contexto_Base_Web.md §24B012]
  var ultimoMovPorTagClan = {};
  var histDataCompleto = [];
  if (lastRowHist >= 2) {
    histDataCompleto = sh.getRange(2, 1, lastRowHist - 1, 7).getValues();
    for (var i = 0; i < histDataCompleto.length; i++) {
      var tgH2 = String(histDataCompleto[i][2] || '').trim(); // col 3 = Tag
      var ctH2 = String(histDataCompleto[i][6] || '').trim(); // col 7 = ClanTag
      var mvH2 = String(histDataCompleto[i][4] || '').trim(); // col 5 = Movimiento
      if (tgH2 && ctH2) {
        historialPorTagClan[tgH2 + '|' + ctH2] = true;
        ultimoMovPorTagClan[tgH2 + '|' + ctH2] = mvH2;
      }
    }
  }

  // Sin ningún jugador activo de un clan Terna el Directorio no se leyó bien (o está vacío): registrar así todas las salidas de golpe sería un error. No se escribe nada y el registro propio no cambia.
  var hayActivosTerna = false;
  for (var tagAct in activosActuales) { if (CFG.TERNA_TAGS.indexOf(activosActuales[tagAct].clanTag) !== -1) { hayActivosTerna = true; break; } }
  if (!hayActivosTerna) {
    Logger.log('[Historial][ALERTA] El Directorio no trae ningún jugador activo de los clanes Terna; no se registró ninguna entrada ni salida.');
    return { completo: true, escritas: 0, total: 0 };
  }

  // Jugadores activos de la comparación anterior: registro propio (§PF698) o, solo la primera vez, el último Backup_Directorio.csv. [→ Contexto_Base_Web.md §24B013]
  var tagsActivosPrevios;
  var registroPropio = _leerSnapshotActivosHistorialIS_();
  if (registroPropio) {
    tagsActivosPrevios = _historialISPreviosDesdeRegistroPropio_(registroPropio, dirData);
  } else {
    Logger.log('[Historial] Primera corrida con registro propio de jugadores activos: se compara contra Backup_Directorio.csv por última vez.');
    tagsActivosPrevios = _historialISPreviosDesdeCsv_();
  }
  _medidorMarca_('Historial_I/S: jugadores activos de la comparación anterior (' + Object.keys(tagsActivosPrevios).length + ') listos');

  var nuevasFilas = [];

  // 1. Ingresos / Reingresos — evaluado POR CLAN (un mismo tag en clanes [→ Contexto_Base_Web.md §24B014]
  for (var tag in activosActuales) {
    var actual = activosActuales[tag];
    var previo = tagsActivosPrevios[tag];

    // Ya estaba activo en este mismo clan -> no hubo cambio, no se registra.
    if (previo && previo.clanTag === actual.clanTag) continue;

    // Fase 3: solo se registra si el clan de DESTINO es un clan Terna. Un [→ Contexto_Base_Web.md §24B015]
    if (CFG.TERNA_TAGS.indexOf(actual.clanTag) === -1) continue;

    // SEGUNDA CAPA: si el último movimiento registrado en el Historial para [→ Contexto_Base_Web.md §24B016]
    var claveTC = tag + '|' + actual.clanTag;
    var ultimoMov = ultimoMovPorTagClan[claveTC];
    if (ultimoMov === 'Ingreso' || ultimoMov === 'Reingreso') continue;

    var yaEstuvoEnEsteClan = !!historialPorTagClan[claveTC];
    var movimiento = yaEstuvoEnEsteClan ? 'Reingreso' : 'Ingreso';
    // Estructura: N°|Fecha|Tag|Nombre|Movimiento|Clan|ClanTag
    nuevasFilas.push([null, now, tag, actual.nombre, movimiento, actual.clan, actual.clanTag]);
  }

  // 2. Salidas: el tag estaba activo en un clan en el snapshot previo y ya
  //    no está activo en ESE mismo clan (quedó inactivo o se movió a otro clan).
  for (var tag in tagsActivosPrevios) {
    var prev = tagsActivosPrevios[tag];
    var actualNow = activosActuales[tag];
    if (actualNow && actualNow.clanTag === prev.clanTag) continue; // sigue activo en el mismo clan

    // Fase 3: solo se registra si el clan del que SALIÓ era un clan Terna. [→ Contexto_Base_Web.md §24B017]
    if (CFG.TERNA_TAGS.indexOf(prev.clanTag) === -1) continue;

    // Misma protección anti-duplicados que en Ingreso/Reingreso: si lo último
    // registrado para este tag+clan ya es una Salida/Expulsión, no se repite.
    var ultimoMovSal = ultimoMovPorTagClan[tag + '|' + prev.clanTag];
    if (ultimoMovSal === 'Salida' || ultimoMovSal === 'Expulsión') continue;

    // Estructura: N°|Fecha|Tag|Nombre|Movimiento|Clan|ClanTag
    nuevasFilas.push([null, now, tag, prev.nombre, 'Salida', prev.clan, prev.clanTag]);
  }

  // Escribir nuevas filas
  var escritas = 0;
  var latidoFilas = _latidoCrear_('Historial_I/S: escribir filas nuevas', nuevasFilas.length);
  for (var j = 0; j < nuevasFilas.length; j++) {
    if (conPresupuesto && j > 0 && _historialISSinTiempo_()) break; // la primera fila de cada llamada siempre se escribe: así cada llamada avanza
    var startRowApp = sh.getLastRow() < 1 ? 2 : sh.getLastRow() + 1;
    nuevasFilas[j][0] = startRowApp;
    sh.appendRow(nuevasFilas[j]);
    var newRow = sh.getLastRow();
    // Fecha en col 2
    _setDateCell(sh, newRow, 2, nuevasFilas[j][1], 'dddd, d "de" mmmm"," yyyy h:mm:ss am/pm');
    escritas++;
    _latidoTick_(latidoFilas, escritas);
  }
  if (escritas < nuevasFilas.length) {
    Logger.log('[Historial] Entradas y salidas: se escribieron ' + escritas + ' de ' + nuevasFilas.length + ' fila(s) nuevas; el resto queda para la llamada siguiente.');
    return { completo: false, escritas: escritas, total: nuevasFilas.length };
  }
  Logger.log('[Historial] Entradas y salidas: ' + nuevasFilas.length + ' fila(s) nueva(s) escritas.');
  _guardarSnapshotActivosHistorialIS_(dirData); // §PF698: el registro avanza solo cuando todas las filas ya están escritas
  return { completo: true, escritas: escritas, total: nuevasFilas.length };
}

/**
 * _historialISSinTiempo_() - §PF698. true si ya no conviene empezar otra fila: al paso le quedan menos de 10 s de su presupuesto o a la ejecución menos de 50 s hasta el corte de la plataforma.
 * Fuera de una cadena por tandas la ejecución tiene el límite entero y el paso no tiene presupuesto, así que nunca corta.
 */
function _historialISSinTiempo_() {
  if (PRESUPUESTO_PASO_MS_ > 0 && _msRestantesDePaso_() < 10000) return true;
  return _msRestantesDeEjecucion_() < 50000;
}

/**
 * _historialISPreviosDesdeCsv_() - §PF698. { tag: { jugador, nombre, clan, clanTag } } con los jugadores Activo del último Backup_Directorio.csv. Es la comparación de siempre; vacío si no hay CSV o no se pudo leer.
 */
function _historialISPreviosDesdeCsv_() {
  var csvExistente = _loadCSVFromDrive('Backup_Directorio.csv');
  var tagsActivosPrevios = {};
  if (csvExistente) {
    try {
      var parsedDir = _parseCSV(csvExistente);
      if (parsedDir.length > 1) {
        var headers = parsedDir[0];
        var hIdx = {};
        for (var c = 0; c < headers.length; c++) hIdx[headers[c].trim()] = c;
        for (var i = 1; i < parsedDir.length; i++) {
          var row = parsedDir[i];
          var estado = hIdx['Estado'] !== undefined ? String(row[hIdx['Estado']] || '') : '';
          var tg = hIdx['Tag'] !== undefined ? String(row[hIdx['Tag']] || '').trim() : '';
          if (tg && estado === 'Activo') {
            tagsActivosPrevios[tg] = {
              jugador: hIdx['Jugador'] !== undefined ? String(row[hIdx['Jugador']] || '') :
                       (hIdx['Nombre'] !== undefined ? String(row[hIdx['Nombre']] || '') : ''),
              nombre:  hIdx['Nombre']  !== undefined ? String(row[hIdx['Nombre']] || '')  : '',
              clan:    hIdx['Clan']    !== undefined ? String(row[hIdx['Clan']] || '')    : '',
              clanTag: hIdx['ClanTag'] !== undefined ? String(row[hIdx['ClanTag']] || '') : ''
            };
          }
        }
      }
    } catch(e) { Logger.log('[Historial] Error leyendo CSV Directorio para salidas: ' + e.message); }
  }
  return tagsActivosPrevios;
}

/**
 * _historialISPreviosDesdeRegistroPropio_(registroPropio, dirData) - §PF698. Arma la misma forma que _historialISPreviosDesdeCsv_() a partir del registro propio (tag → clanTag).
 * El nombre y el clan se toman del Directorio actual (un jugador que salió sigue allí con su nombre); lo que falte se completa con el último CSV, que solo se lee si hace falta.
 */
function _historialISPreviosDesdeRegistroPropio_(registroPropio, dirData) {
  var nombrePorTag = {}, clanActivoPorClanTag = {}, clanCualquieraPorClanTag = {};
  for (var i = 0; i < dirData.length; i++) {
    var r = dirData[i];
    var tg = String(r[DC.TAG - 1] || '').trim();
    var nom = String(r[DC.NOMBRE - 1] || '');
    if (tg && nom) nombrePorTag[tg] = nom;
    var ct = String(r[DC.CLAN_TAG - 1] || '').trim();
    var cn = String(r[DC.CLAN - 1] || '');
    if (!ct || !cn) continue;
    if (!clanCualquieraPorClanTag[ct]) clanCualquieraPorClanTag[ct] = cn;
    if (String(r[DC.ESTADO - 1] || '') === 'Activo' && !clanActivoPorClanTag[ct]) clanActivoPorClanTag[ct] = cn;
  }
  var previos = {}, csv = null;
  for (var tag in registroPropio) {
    var clanTag = registroPropio[tag];
    var nombre = nombrePorTag[tag] || '';
    var clan = clanActivoPorClanTag[clanTag] || clanCualquieraPorClanTag[clanTag] || '';
    if (!nombre || !clan) {
      if (csv === null) csv = _historialISPreviosDesdeCsv_();
      var delCsv = csv[tag];
      if (delCsv) {
        if (!nombre) nombre = delCsv.nombre;
        if (!clan && delCsv.clanTag === clanTag) clan = delCsv.clan;
      }
    }
    previos[tag] = { jugador: nombre, nombre: nombre, clan: clan, clanTag: clanTag };
  }
  return previos;
}

/**
 * _leerSnapshotActivosHistorialIS_() - §PF698. Devuelve { tag: clanTag } con los jugadores activos de clanes Terna que vio la última corrida completa de _historialISRegistrar_(),
 * o null si aún no hay registro propio o está dañado (entonces se compara contra Backup_Directorio.csv, como antes).
 */
function _leerSnapshotActivosHistorialIS_() {
  try {
    var txt = PropertiesService.getScriptProperties().getProperty(HIST_IS_SNAPSHOT_PROP);
    if (!txt) return null;
    var mapa = {}, n = 0;
    var partes = String(txt).split(';');
    for (var i = 0; i < partes.length; i++) {
      var kv = partes[i].split('=');
      if (kv.length !== 2 || !kv[0] || !kv[1]) continue;
      mapa[kv[0]] = kv[1];
      n++;
    }
    return n ? mapa : null;
  } catch (e) {
    Logger.log('[Historial] No se pudo leer el registro propio de jugadores activos (' + e.message + '); se usa Backup_Directorio.csv.');
    return null;
  }
}

/**
 * _guardarSnapshotActivosHistorialIS_(dirData) - §PF698. Guarda el tag y el clan de cada jugador Activo de un clan Terna (mismo criterio que _historialISRegistrar_()). Si el texto no cabe en la propiedad (9 KB)
 * no guarda nada y avisa: la corrida siguiente vuelve a comparar contra Backup_Directorio.csv. Un Directorio sin activos Terna no borra el registro anterior.
 */
function _guardarSnapshotActivosHistorialIS_(dirData) {
  try {
    var partes = [];
    for (var d = 0; d < dirData.length; d++) {
      var dir = dirData[d];
      if (String(dir[DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
      var tag = String(dir[DC.TAG - 1] || '').trim();
      var clanTag = String(dir[DC.CLAN_TAG - 1] || '').trim();
      if (!tag || CFG.TERNA_TAGS.indexOf(clanTag) < 0) continue;
      partes.push(tag + '=' + clanTag);
    }
    var txt = partes.join(';');
    if (txt.length > 8500) { Logger.log('[Historial] AVISO: el registro de jugadores activos (' + txt.length + ' caracteres) no cabe en la propiedad; no se guarda.'); return; }
    if (!partes.length) return;
    PropertiesService.getScriptProperties().setProperty(HIST_IS_SNAPSHOT_PROP, txt);
  } catch (e) {
    Logger.log('[Historial] No se pudo guardar el registro propio de jugadores activos: ' + e.message);
  }
}

/**
 * _historialISOrdenar_(ss) - §PF698. Segunda fase de Historial_I/S: ordena toda la hoja por Clan, Fecha, Tag y Movimiento, renumera, aplica bordes y limpia el formato sobrante. Es el mismo bloque que tenía _updateHistorial().
 */
function _historialISOrdenar_(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.HISTORIAL);
  if (!sh) return;

  // GUARD (28-sep-2026): solo se reordena/reescribe la hoja si TODAS las filas [→ Contexto_Base_Web.md §24B018]
  var hayFilasSinFecha = false;
  if (sh.getLastRow() >= 2) {
    var fechasActuales = sh.getRange(2, 2, sh.getLastRow() - 1, 1).getValues();
    var filasSinFecha = 0;
    for (var f = 0; f < fechasActuales.length; f++) {
      var vf = fechasActuales[f][0];
      if (!(vf instanceof Date) || isNaN(vf.getTime())) filasSinFecha++;
    }
    if (filasSinFecha > 0) {
      hayFilasSinFecha = true;
      Logger.log('[Historial][ALERTA] ' + filasSinFecha + ' de ' + fechasActuales.length +
                 ' filas de ' + CFG.SHEETS.HISTORIAL + ' no tienen una Fecha válida. ' +
                 'Se omite el reordenamiento/reescritura de la hoja para no propagar el daño; ' +
                 'las filas nuevas se agregaron al final. Revisar/restaurar desde Backup_Historial_I-S.csv.');
    }
  }

  // Ordenar toda la hoja (solo si todas las filas tienen Fecha válida)
  if (sh.getLastRow() >= 3 && !hayFilasSinFecha) {
    var totalHistRows = sh.getLastRow() - 1;
    var allHist = sh.getRange(2, 1, totalHistRows, 7).getValues();

    var ss2 = _getSs();
    var shClan = ss2.getSheetByName(CFG.SHEETS.CLAN);
    var clanOrden = {};
    if (shClan && shClan.getLastRow() >= 2) {
      var clanData2 = shClan.getRange(2, 1, shClan.getLastRow() - 1, 3).getValues();
      for (var k = 0; k < clanData2.length; k++) {
        // col 3 = Nombre clan (índice 2)
        clanOrden[String(clanData2[k][2] || '').toLowerCase()] = k;
      }
    }

    allHist.sort(function(a, b) {
      // Clan (col 6, índice 5)
      var cA = String(a[5] || '').toLowerCase(), cB = String(b[5] || '').toLowerCase();
      var oA = clanOrden[cA] !== undefined ? clanOrden[cA] : 999;
      var oB = clanOrden[cB] !== undefined ? clanOrden[cB] : 999;
      if (oA !== oB) return oA - oB;
      // Fecha (col 2, índice 1)
      var fA = a[1] instanceof Date ? a[1].getTime() : 0;
      var fB = b[1] instanceof Date ? b[1].getTime() : 0;
      if (fA !== fB) return fA - fB;
      // Tag (col 3, índice 2)
      var tA = String(a[2] || ''), tB = String(b[2] || '');
      if (tA !== tB) return tA < tB ? -1 : 1;
      // Movimiento (col 5, índice 4)
      return String(a[4] || '').localeCompare(String(b[4] || ''));
    });

    for (var i = 0; i < allHist.length; i++) allHist[i][0] = i + 1;
    // FIX (28-sep-2026): escritura de UN SOLO PASO con las fechas incluidas. [→ Contexto_Base_Web.md §24B019]
    _medidorMarca_('Historial_I/S ordenar: ' + allHist.length + ' fila(s) ordenadas en memoria, se escriben'); // §PF698
    sh.getRange(2, 1, allHist.length, 7).setValues(allHist);
    _medidorMarca_('Historial_I/S ordenar: filas escritas'); // §PF698
    try {
      sh.getRange(2, 2, allHist.length, 1).setNumberFormat('dddd, d "de" mmmm"," yyyy h:mm:ss am/pm');
    } catch (eFmt) {
      Logger.log('[Historial] No se pudo aplicar el formato de fecha: ' + eFmt.message);
    }
    // Verificación: ninguna fecha debe haberse perdido en la escritura.
    var fechasTrasEscribir = sh.getRange(2, 2, allHist.length, 1).getValues();
    var perdidas = 0;
    for (var v = 0; v < fechasTrasEscribir.length; v++) {
      if (!(fechasTrasEscribir[v][0] instanceof Date)) perdidas++;
    }
    if (perdidas > 0) {
      Logger.log('[Historial][ALERTA] Tras reescribir la hoja, ' + perdidas + ' filas quedaron sin Fecha válida.');
    }
    // Centrado + bordes en TODAS las filas con datos (antes no se aplicaba [→ Contexto_Base_Web.md §24B020]
    applyBorderCenter(sh.getRange(2, 1, allHist.length, HISTORIAL_TOTAL_COLS));

    // Bordes por bloque de clan: dado que allHist queda ordenado primero por [→ Contexto_Base_Web.md §24B021]
    var blockStart = 0;
    for (var i = 1; i <= allHist.length; i++) {
      var clanActualBlk = i < allHist.length ? String(allHist[i][5] || '') : null;
      var clanPrevBlk = String(allHist[blockStart][5] || '');
      if (i === allHist.length || clanActualBlk !== clanPrevBlk) {
        var blockRows = i - blockStart;
        sh.getRange(blockStart + 2, 1, blockRows, HISTORIAL_TOTAL_COLS)
          .setBorder(true, true, true, true, false, false,
                     '#000000', SpreadsheetApp.BorderStyle.SOLID_THICK);
        blockStart = i;
      }
    }

    _medidorMarca_('Historial_I/S ordenar: bordes por clan aplicados'); // §PF698
    // Limpiar bordes/formato residual en filas vacías por debajo de los datos
    // ("basura" visual que quedaba de versiones anteriores con más filas).
    var maxRowsHist = sh.getMaxRows();
    if (maxRowsHist > allHist.length + 1) {
      try {
        sh.getRange(allHist.length + 2, 1, maxRowsHist - allHist.length - 1, HISTORIAL_TOTAL_COLS)
          .setBorder(false, false, false, false, false, false)
          .setBackground(null);
      } catch(e) {}
    }
  }}

/**
 * _historialISFormato_(ss) - §PF698. Tercera fase de Historial_I/S: reglas de formato condicional por Movimiento. Mismo bloque que tenía _updateHistorial().
 */
function _historialISFormato_(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.HISTORIAL);
  if (!sh) return;

  // Formato condicional por Movimiento (col 5 = colLetter(5))
  if (sh.getLastRow() >= 2) {
    var dataRange = sh.getRange(2, 1, sh.getLastRow() - 1, HISTORIAL_TOTAL_COLS), colMov = colLetter(5);
    var rules = [
      SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colMov + '2="Ingreso"').setBackground(CFG.COLORES.HIST_INGRESO_BG).setRanges([dataRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colMov + '2="Reingreso"').setBackground(CFG.COLORES.HIST_REINGRESO_BG).setRanges([dataRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colMov + '2="Salida"').setBackground(CFG.COLORES.HIST_SALIDA_BG).setRanges([dataRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colMov + '2="Expulsión"').setBackground('#f8bbd0').setRanges([dataRange]).build(),
    ];
    _tryCondFmt(sh, rules);
  }}

/**
 * _historialISTSD_(ss) - §PF698. Cuarta fase de Historial_I/S: Temporada / Semana / Día desde la Fecha. Mismo bloque que tenía _updateHistorial().
 */
function _historialISTSD_(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.HISTORIAL);
  if (!sh) return;

  // 26-oct-2026 (§PF267): Temporada / Semana / Día se recalculan desde Fecha DESPUÉS de ordenar y escribir (las filas se reordenan por Clan y Fecha, y las filas nuevas entran sin estas columnas).
  _completarTSDEnHoja_(sh, 2, HISTORIAL_TSD_COL);}

/**
 * _updateHistorial(ss, dirData) - Historial_I/S completo en una sola llamada (updateVistasDerivadas(), runUpdate y las demás cadenas). Las cuatro fases son las de siempre; runHistoriales() las corre una por una con presupuesto de tiempo.
 * [→ Contexto_Base_Web.md §PF698]
 */
function _updateHistorial(ss, dirData) {
  _historialISRegistrar_(ss, dirData);
  _historialISOrdenar_(ss);
  _historialISFormato_(ss);
  _historialISTSD_(ss);
}

// HOJA ASCENSOS [→ Contexto_Base_Web.md §24B022]
/**
 * updateAscensosSheet(ss, dirData) [→ Contexto_Base_Web.md §24B023]
 */
/**
 * _reaplicarFormatoAscensosExistente(sh) [→ Contexto_Base_Web.md §24B024]
 */
function _reaplicarFormatoAscensosExistente(sh) {
  _asegurarColumnaParCRAscensos_(sh); // PF286
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return;
  applyBorderCenter(sh.getRange(2, 1, lastRow - 1, ASCENSOS_TOTAL_COLS));
  _aplicarFormatoCondicionalAscensos(sh);
  Logger.log('[Ascensos] Formato/bordes reaplicados sobre ' + (lastRow - 1) + ' registro(s) existentes (sin cambios nuevos esta corrida).');
}

/**
 * _getOrdenClanAscensos(ss) [→ Contexto_Base_Web.md §24B025]
 */
function _getOrdenClanAscensos(ss) {
  var shClanAsc = ss.getSheetByName(CFG.SHEETS.CLAN);
  var clanOrdenAsc = {};
  if (shClanAsc && shClanAsc.getLastRow() >= 2) {
    var clanDataAsc = shClanAsc.getRange(2, 1, shClanAsc.getLastRow() - 1, 3).getValues();
    for (var kAsc = 0; kAsc < clanDataAsc.length; kAsc++) {
      clanOrdenAsc[String(clanDataAsc[kAsc][2] || '').toLowerCase()] = kAsc;
    }
  }
  return clanOrdenAsc;
}

/**
 * _reordenarHistorialAscensosGlobal(ss, sh, registrosNuevos) [→ Contexto_Base_Web.md §24B026]
 */
function _reordenarHistorialAscensosGlobal(ss, sh, registrosNuevos) {
  _asegurarColumnaParCRAscensos_(sh); // PF286: la hoja debe tener la columna 24 antes de leer y escribir ASCENSOS_TOTAL_COLS
  var lastRow = sh.getLastRow();
  var existentes = (lastRow >= 2) ? sh.getRange(2, 1, lastRow - 1, ASCENSOS_TOTAL_COLS).getValues() : [];

  var todos = existentes.concat(registrosNuevos || []);
  if (todos.length === 0) return; // hoja vacía, nada que ordenar

  var clanOrdenAsc = _getOrdenClanAscensos(ss);
  todos.sort(function(a, b) {
    var cA = String(a[ASC.CLAN - 1] || '').toLowerCase(), cB = String(b[ASC.CLAN - 1] || '').toLowerCase();
    var oA = clanOrdenAsc[cA] !== undefined ? clanOrdenAsc[cA] : 999;
    var oB = clanOrdenAsc[cB] !== undefined ? clanOrdenAsc[cB] : 999;
    if (oA !== oB) return oA - oB;
    var fA = a[ASC.FECHA - 1] instanceof Date ? a[ASC.FECHA - 1].getTime() : 0;
    var fB = b[ASC.FECHA - 1] instanceof Date ? b[ASC.FECHA - 1].getTime() : 0;
    return fA - fB;
  });

  // Renumerar N° según la posición final (ver docblock: cambia de
  // significado a propósito, y de paso corrige duplicados heredados).
  for (var n = 0; n < todos.length; n++) {
    todos[n][ASC.NUM - 1] = n + 1;
  }

  sh.getRange(2, 1, todos.length, ASCENSOS_TOTAL_COLS).setValues(todos);

  // Formato de fecha por fila: las filas que YA existían en esa posición [→ Contexto_Base_Web.md §24B027]
  var filaInicioNuevas = lastRow >= 2 ? lastRow + 1 : 2;
  for (var m = filaInicioNuevas; m <= 1 + todos.length; m++) {
    var reg = todos[m - 2];
    _setDateCell(sh, m, ASC.FECHA, reg[ASC.FECHA - 1], 'dddd, d "de" mmmm"," yyyy h:mm:ss am/pm');
    _aplicarFormatoFilaAscenso(sh, m);
  }

  applyBorderCenter(sh.getRange(2, 1, todos.length, ASCENSOS_TOTAL_COLS));
  _aplicarFormatoCondicionalAscensos(sh);

  // 26-oct-2026 (§PF267): Temporada / Semana / Día se recalculan desde Fecha para TODAS las filas (las nuevas entran con esas columnas vacías y el reorden las movió de lugar).
  _completarTSDEnHoja_(sh, ASC.FECHA, ASC.TSD);

  Logger.log('[Ascensos] Hoja reordenada globalmente por Clan > Fecha (' + todos.length + ' fila(s) totales).');
}

/**
 * _crearRegistroAscenso(filaDirectorio, rangoAnterior, idxAnterior, idxNuevo) [→ Contexto_Base_Web.md §24B028]
 */
function _crearRegistroAscenso(filaDirectorio, rangoAnterior, idxAnterior, idxNuevo, tipoForzado) { // PF729: tipoForzado = 'Restitución' cuando el rango vuelve a uno que ya tenía
  var registro = new Array(ASCENSOS_TOTAL_COLS).fill('');

  var rangoNuevo = String(filaDirectorio[DC.RANGO - 1] || '').trim();
  var clan       = String(filaDirectorio[DC.CLAN - 1] || '').trim();

  registro[ASC.TAG - 1]         = String(filaDirectorio[DC.TAG - 1] || '').trim();
  registro[ASC.NOMBRE - 1]      = filaDirectorio[DC.NOMBRE - 1];
  registro[ASC.NOM_MULTI - 1]   = filaDirectorio[DC.NOM_MULTI - 1];
  registro[ASC.INICIALES - 1]   = filaDirectorio[DC.INICIALES - 1];
  registro[ASC.PERMISO - 1]     = filaDirectorio[DC.PERMISO - 1];
  registro[ASC.INACTIVIDAD - 1] = filaDirectorio[DC.INACTIVIDAD - 1];
  registro[ASC.FECHA - 1]       = new Date();
  registro[ASC.CLAN - 1]        = clan;
  registro[ASC.CLAN_TAG - 1]    = filaDirectorio[DC.CLAN_TAG - 1];
  registro[ASC.LIDER - 1]       = filaDirectorio[DC.LIDER - 1];
  registro[ASC.AUTOR - 1]       = 'Diana';
  registro[ASC.RANGO - 1]       = rangoAnterior;
  registro[ASC.RANGO_2 - 1]     = rangoNuevo;
  registro[ASC.TIPO - 1]        = tipoForzado || ((idxNuevo > idxAnterior) ? 'Ascenso' : 'Degradación');
  registro[ASC.ESTADO - 1]      = String(filaDirectorio[DC.ESTADO - 1] || '').trim();
  registro[ASC.COMENTARIO - 1]  = _generarComentarioAscensoDefault(registro[ASC.TIPO - 1], rangoAnterior, rangoNuevo, clan);

  return registro;
}

/**
 * _generarComentarioAscensoDefault(tipo, rangoAnterior, rangoNuevo, nombreClan) [→ Contexto_Base_Web.md §24B029]
 */
function _generarComentarioAscensoDefault(tipo, rangoAnterior, rangoNuevo, nombreClan) {
  return tipo + ' de ' + (rangoAnterior || 'desconocido') + ' a ' +
         (rangoNuevo || 'desconocido') + ' en el clan ' + (nombreClan || '');
}

/**
 * _copiarComentarioAscensoAComentarios(shCom, registro) [→ Contexto_Base_Web.md §24B030]
 */
function _copiarComentarioAscensoAComentarios(shCom, registro) {
  var nomMulti = registro[ASC.NOM_MULTI - 1] || registro[ASC.NOMBRE - 1];
  var now = registro[ASC.FECHA - 1] instanceof Date ? registro[ASC.FECHA - 1] : new Date();
  // NOTA (26-ago-2026): columna "Nom_Multi" (encabezado, ver _setupComentarios() [→ Contexto_Base_Web.md §24B031]
  var filaCMC = new Array(COMENTARIOS_TOTAL_COLS).fill('');
  filaCMC[CMC.NUM - 1]        = shCom.getLastRow();
  filaCMC[CMC.FECHA - 1]      = now;
  filaCMC[CMC.TAG - 1]        = registro[ASC.TAG - 1];
  filaCMC[CMC.NOMBRE - 1]     = registro[ASC.NOMBRE - 1];
  filaCMC[CMC.NOM_MULTI - 1]  = nomMulti;
  filaCMC[CMC.CLAN_TAG - 1]   = registro[ASC.CLAN_TAG - 1];
  filaCMC[CMC.CLAN - 1]       = registro[ASC.CLAN - 1];
  filaCMC[CMC.RANGO - 1]      = registro[ASC.RANGO_2 - 1];
  filaCMC[CMC.LIDER - 1]      = registro[ASC.LIDER - 1];
  filaCMC[CMC.COMENTARIO - 1] = registro[ASC.COMENTARIO - 1];
  shCom.appendRow(filaCMC);
  _setDateCell(shCom, shCom.getLastRow(), CMC.FECHA, now, 'dddd, d "de" mmmm"," yyyy h:mm:ss am/pm');
  _escribirTSDEnFilaHoja_(shCom, shCom.getLastRow(), CMC.TSD, now); // 26-oct-2026 (§PF267)
}

// CR_Lista — escritura de propuestas en Historial_A/D (FASE 5, 13-sep-2026, [→ Contexto_Base_Web.md §24B032]

/**
 * _registrarPropuestasCRListaEnHistorial(idAscenso, idDescenso) [→ Contexto_Base_Web.md §24B033]
 */
function _registrarPropuestasCRListaEnHistorial(idAscenso, idDescenso) {
  var resultado = _calcularPropuestasCambioRango(idAscenso, idDescenso);
  if (!resultado.ok) {
    return { ok: false, error: resultado.error, agregadas: 0, saltadas: 0 };
  }
  if (resultado.propuestas.length === 0) {
    var sinPropuestas = { ok: true, agregadas: 0, saltadas: 0 };
    if (resultado.avisos) sinPropuestas.avisos = resultado.avisos; // §PF731: el aviso de jugadores sin ubicar también cuenta cuando no hay propuestas
    return sinPropuestas;
  }

  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.ASCENSOS);
  if (!sh) return { ok: false, error: 'La hoja Historial_A/D (Ascensos) no existe.', agregadas: 0, saltadas: 0 };
  _asegurarColumnaParCRAscensos_(sh); // PF286

  // Directorio completo, para poder rellenar los campos que Historial_A/D [→ Contexto_Base_Web.md §24B034]
  var dataDir = _leerDirectorioFisicoComoDC(ss);
  var dirPorTag = {};
  dataDir.forEach(function (fila) {
    var tag = String(fila[DC.TAG - 1] || '').trim();
    if (tag) dirPorTag[tag] = fila;
  });

  // Filas YA existentes, para el chequeo de deduplicación -- se lee una
  // sola vez antes del loop (no una vez por propuesta).
  var lastRow = sh.getLastRow();
  var existentes = (lastRow >= 2) ? sh.getRange(2, 1, lastRow - 1, ASCENSOS_TOTAL_COLS).getValues() : [];
  // §PF731 (10-dic-2026): la deduplicación mira también la corrida (columna Par_CR, ASC.PAR_ID). Una propuesta «Planificado» igual (Tag, tipo y rango) de OTRA corrida, o de una fila vieja sin Par_CR, sigue sin duplicarse
  // (dos cambios iguales pendientes de la misma persona podrían aplicarse dos veces), pero ya no se cuenta como «ya existente» sin más: se devuelve aparte (`saltadasOtraCorrida`, `avisos`) para que el admin revise la vieja.
  var idParActual = String(idAscenso || '').trim();
  // Devuelve null si no hay una propuesta Planificado igual; si la hay, { mismaCorrida: bool, parId: 'A_…' | '' }.
  function buscarPendiente(tag, tipo, rango2) {
    var hallada = null;
    for (var i = 0; i < existentes.length; i++) {
      var f = existentes[i];
      if (String(f[ASC.TAG - 1] || '').trim() !== tag) continue;
      if (String(f[ASC.TIPO - 1] || '').trim() !== tipo) continue;
      if (String(f[ASC.RANGO_2 - 1] || '').trim() !== rango2) continue;
      if (String(f[ASC.ESTADO_PROPUESTA - 1] || '').trim() !== 'Planificado') continue;
      var parIdFila = String(f[ASC.PAR_ID - 1] || '').trim();
      if (parIdFila === idParActual) return { mismaCorrida: true, parId: parIdFila }; // la de esta corrida manda sobre cualquier otra
      if (!hallada) hallada = { mismaCorrida: false, parId: parIdFila };
    }
    return hallada;
  }
  var saltadasOtraCorrida = []; // { tag, tipo, parId } de las saltadas por una Planificado de otra corrida o sin Par_CR

  var MAPA_TIPO_RANGO2 = {
    'Ascenso_miembro':       { tipo: 'Ascenso',        rango2: 'Veterano' },
    'Ascenso_veterano':      { tipo: 'Ascenso',        rango2: 'Colíder' },
    'Descenso_veterano':     { tipo: 'Degradación',    rango2: 'Miembro' },
    'Descenso_colider':      { tipo: 'Degradación',    rango2: 'Veterano' },
    'Descenso_miembro':      { tipo: 'Expulsión',      rango2: '' },
    'EligibleAdmin_colider': { tipo: 'Elegible Admin', rango2: '' },
    // NUEVO (28-sep-2026, Fase 14 pregunta 29): Colider de cantera que sube de clan. Rango_2 queda [→ Contexto_Base_Web.md §24B035]
    'AscensoClan_colider':  { tipo: 'Ascenso de clan', rango2: '' }
  };

  var shCom = ss.getSheetByName(CFG.SHEETS.COMENTARIOS);
  var nuevosRegistros = [];
  var saltadas = 0;
  // NUEVO (16-sep-2026, pedido del usuario -- sexto paso chico): conteo [→ Contexto_Base_Web.md §24B036]
  var agregadasPorTipo = { Ascenso: 0, Descenso: 0, Admin: 0, AscensoClan: 0 };

  // QUITADO (17-sep-2026, pedido del usuario -- Comentario debe usar [→ Contexto_Base_Web.md §24B037]

  resultado.propuestas.forEach(function (p) {
    var rangoNorm = String(p.rangoActual || '').toLowerCase().replace('í', 'i').replace('é', 'e');
    var mapKey = p.tipoPropuesta + '_' + rangoNorm;
    var mapeo = MAPA_TIPO_RANGO2[mapKey];
    if (!mapeo) {
      Logger.log('[CR_Lista->Historial] Combinación no reconocida (' + mapKey + ') para ' + p.tag + ', se ignora.');
      return;
    }

    var pendiente = buscarPendiente(p.tag, mapeo.tipo, mapeo.rango2);
    if (pendiente) {
      saltadas++;
      if (!pendiente.mismaCorrida) saltadasOtraCorrida.push({ tag: p.tag, tipo: mapeo.tipo, parId: pendiente.parId }); // §PF731
      return;
    }

    var filaDir = dirPorTag[p.tag];
    var registro = new Array(ASCENSOS_TOTAL_COLS).fill('');
    registro[ASC.TAG - 1]         = p.tag;
    registro[ASC.NOMBRE - 1]      = p.nombre;
    registro[ASC.NOM_MULTI - 1]   = filaDir ? filaDir[DC.NOM_MULTI - 1] : '';
    registro[ASC.INICIALES - 1]   = filaDir ? filaDir[DC.INICIALES - 1] : '';
    registro[ASC.PERMISO - 1]     = filaDir ? filaDir[DC.PERMISO - 1] : '';
    registro[ASC.INACTIVIDAD - 1] = filaDir ? filaDir[DC.INACTIVIDAD - 1] : '';
    registro[ASC.FECHA - 1]       = new Date();
    registro[ASC.CLAN - 1]        = p.clan;
    registro[ASC.CLAN_TAG - 1]    = filaDir ? filaDir[DC.CLAN_TAG - 1] : '';
    registro[ASC.LIDER - 1]       = filaDir ? filaDir[DC.LIDER - 1] : '';
    registro[ASC.AUTOR - 1]       = 'Diana';
    registro[ASC.RANGO - 1]       = p.rangoActual;
    registro[ASC.RANGO_2 - 1]     = mapeo.rango2;
    registro[ASC.TIPO - 1]        = mapeo.tipo;
    registro[ASC.ESTADO - 1]      = filaDir ? String(filaDir[DC.ESTADO - 1] || '').trim() : '';
    // FIX (17-sep-2026, pedido del usuario -- "a Historial_A/D en la [→ Contexto_Base_Web.md §24B038]
    registro[ASC.COMENTARIO - 1]  = p.detalle;
    registro[ASC.ESTADO_PROPUESTA - 1] = 'Planificado';
    // PF286: id del par de CR_Lista (el del Ascenso, «A_…») que generó la propuesta; sin él no se sabe contra qué requisitos evaluarla ni a qué corrida pertenece.
    registro[ASC.PAR_ID - 1]      = String(idAscenso || '').trim();

    if (shCom && registro[ASC.COMENTARIO - 1]) _copiarComentarioAscensoAComentarios(shCom, registro);
    var categoria = p.tipoPropuesta === 'EligibleAdmin' ? 'Admin' : p.tipoPropuesta;
    if (categoria in agregadasPorTipo) agregadasPorTipo[categoria]++;
    nuevosRegistros.push(registro);
  });

  if (nuevosRegistros.length > 0) {
    _reordenarHistorialAscensosGlobal(ss, sh, nuevosRegistros);
  }

  Logger.log('[CR_Lista->Historial] ' + nuevosRegistros.length + ' propuesta(s) nueva(s) agregada(s) como Planificado, ' +
    saltadas + ' ya existente(s) sin duplicar' + (saltadasOtraCorrida.length ? ' (' + saltadasOtraCorrida.length + ' de otra corrida o sin Par_CR)' : '') + '.');

  var salida = { ok: true, agregadas: nuevosRegistros.length, saltadas: saltadas, agregadasPorTipo: agregadasPorTipo };
  // §PF731 (campos aditivos): lo que ya traía el cálculo (`avisos`) y las propuestas que no se agregaron porque ya había una igual pendiente de otra corrida.
  var avisosSalida = (resultado.avisos || []).slice();
  if (saltadasOtraCorrida.length) {
    salida.saltadasOtraCorrida = saltadasOtraCorrida.length;
    var ejemplos = saltadasOtraCorrida.slice(0, 10).map(function (x) { return x.tag + ' (' + x.tipo + ', ' + (x.parId || 'sin Par_CR') + ')'; }).join(', ');
    avisosSalida.push(saltadasOtraCorrida.length + ' propuesta(s) no se agregaron porque ya había una igual en «Planificado» de otra corrida (o sin Par_CR): ' + ejemplos + (saltadasOtraCorrida.length > 10 ? ', …' : '') +
      '. Revisa esas filas de Historial_A/D: pueden estar evaluadas con requisitos de la corrida anterior.');
    Logger.log('[CR_Lista->Historial] AVISO: ' + avisosSalida[avisosSalida.length - 1]);
  }
  if (avisosSalida.length) salida.avisos = avisosSalida;
  return salida;
}

/**
 * _aplicarFormatoFilaAscenso(sh, fila) [→ Contexto_Base_Web.md §24B039]
 */
function _aplicarFormatoFilaAscenso(sh, fila) {
  var ruleRango = SpreadsheetApp.newDataValidation()
    .requireValueInList(RANGO_ORDEN, true)
    .setAllowInvalid(true) // solo advertencia: son columnas inmutables/históricas, no deben bloquear
    .build();
  sh.getRange(fila, ASC.RANGO).setDataValidation(ruleRango);
  sh.getRange(fila, ASC.RANGO_2).setDataValidation(ruleRango);

  // FASE 5 (13-sep-2026, pedido del usuario, plan de Cambio de Rango): [→ Contexto_Base_Web.md §24B040]
  var ruleEstadoPropuesta = SpreadsheetApp.newDataValidation()
    .requireValueInList(ASC_ESTADO_PROPUESTA_VALORES, true)
    .setAllowInvalid(true)
    .build();
  sh.getRange(fila, ASC.ESTADO_PROPUESTA).setDataValidation(ruleEstadoPropuesta);
}

/**
 * _aplicarFormatoCondicionalAscensos(sh) [→ Contexto_Base_Web.md §24B041]
 */
function _aplicarFormatoCondicionalAscensos(sh) {
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return;
  var dataRange = sh.getRange(2, 1, lastRow - 1, Math.min(ASCENSOS_TOTAL_COLS, sh.getMaxColumns()));
  var colEstado = colLetter(ASC.ESTADO), colRango2 = colLetter(ASC.RANGO_2), colTipo = colLetter(ASC.TIPO);
  var rules = [
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colEstado + '2="Inactivo"')
      .setBackground(CFG.COLORES.INACTIVO_BG).setRanges([dataRange]).build(),
  ];
  for (var tipo in CFG.ASCENSOS_TIPO_BG) {
    rules.push(SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$' + colTipo + '2="' + tipo + '"')
      .setBackground(CFG.ASCENSOS_TIPO_BG[tipo]).setRanges([dataRange]).build());
  }
  rules.push(
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colRango2 + '2="Líder"')
      .setBackground(CFG.COLORES.LIDER_BG).setRanges([dataRange]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colRango2 + '2="Colíder"')
      .setBackground(CFG.COLORES.COLIDER_BG).setRanges([dataRange]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colRango2 + '2="Veterano"')
      .setBackground(CFG.COLORES.VETERANO_BG).setRanges([dataRange]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colRango2 + '2="Miembro"')
      .setBackground(CFG.COLORES.MIEMBRO_BG).setRanges([dataRange]).build()
  );
  _tryCondFmt(sh, rules);
}

// FASE 7 (Parte B, 06-sep-2026, punto 7 del documento — edición de autor de [→ Contexto_Base_Web.md §24B042]

/**
 * _webAdminAscensosEditables(token) [→ Contexto_Base_Web.md §24B043]
 * §PF715: exige la Función 'Corregir autor', como _webAdminEditarAutorAscenso(); la web oculta esa subsección a quien no la tiene.
 */
function _webAdminAscensosEditables(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var adminListaAsc = _webAuthObtenerAdmin(token);
  var adminListaAscFresco = adminListaAsc ? _webBuscarAdminPorCelular(adminListaAsc.celular) : null;
  if (!adminListaAscFresco || !_webAdminTieneFuncion(adminListaAscFresco.funciones, WEB_FUNCION_CORREGIR_AUTOR)) {
    return { ok: false, error: 'No tienes permiso para corregir el autor de ascensos y descensos.' };
  }

  var ss = _getSs();
  // FIX (24-sep-2026, pedido del usuario -- auditoría Sheet->CSV->JSON, [→ Contexto_Base_Web.md §24B044]
  var lecturaAsc = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.ASCENSOS, 'Backup_Historial_A-D.csv', ASCENSOS_COLS_SIN_PAR);
  if (lecturaAsc.origen === 'vacio') return { ok: true, ascensos: [] };

  var dataAsc = lecturaAsc.filas;
  if (lecturaAsc.origen === 'csv') {
    // Igual que _webAscensosRecientes() (37_Web_API.gs): el CSV guarda [→ Contexto_Base_Web.md §24B045]
    dataAsc = dataAsc.map(function (f) {
      var nueva = f.slice();
      var fechaObj = _parseSpanishDate(nueva[ASC.FECHA - 1]);
      if (fechaObj instanceof Date && !isNaN(fechaObj.getTime())) nueva[ASC.FECHA - 1] = fechaObj;
      return nueva;
    });
  }

  var tz = Session.getScriptTimeZone() || 'America/Lima';

  var lista = dataAsc.map(function (f) {
    var fechaCelda = f[ASC.FECHA - 1];
    var fechaOk = fechaCelda instanceof Date && !isNaN(fechaCelda.getTime());
    var fechaIso = fechaOk ? fechaCelda.toISOString() : '';
    var tagLimpio = String(f[ASC.TAG - 1] || '').trim();
    return {
      id:            tagLimpio + '|' + fechaIso, // ver docblock: clave estable, no la fila física
      tag:           tagLimpio,
      nombre:        String(f[ASC.NOMBRE - 1] || ''),
      clan:          String(f[ASC.CLAN - 1] || ''),
      clanTag:       String(f[ASC.CLAN_TAG - 1] || '').trim(), // §PF417 (tanda 6f): aditivo, junto a clan
      tipo:          String(f[ASC.TIPO - 1] || ''),
      rangoAnterior: String(f[ASC.RANGO - 1] || ''),
      rangoNuevo:    String(f[ASC.RANGO_2 - 1] || ''),
      fechaTxt:      fechaOk ? Utilities.formatDate(fechaCelda, tz, 'dd/MM/yyyy') : '',
      autor:         String(f[ASC.AUTOR - 1] || ''),
      comentario:    String(f[ASC.COMENTARIO - 1] || ''),
      _fechaOrden:   fechaOk ? fechaCelda.getTime() : 0
    };
  })
  .sort(function (a, b) { return b._fechaOrden - a._fechaOrden; })
  .map(function (r) { delete r._fechaOrden; return r; })
  .slice(0, 100); // últimos 100 — de sobra para elegir cuál editar sin mandar la hoja entera

  return { ok: true, ascensos: lista };
}

/**
 * _webAdminEditarAutorAscenso(token, datos) [→ Contexto_Base_Web.md §24B046]
 */
function _webAdminEditarAutorAscenso(token, datos) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var admin = _webAuthObtenerAdmin(token);
  if (!admin) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  // 19-sep-2026 (pedido de Diana): requiere la Función 'Corregir autor'. [→ Contexto_Base_Web.md §24B047]
  var adminFresco = _webBuscarAdminPorCelular(admin.celular);
  if (!adminFresco || !_webAdminTieneFuncion(adminFresco.funciones, WEB_FUNCION_CORREGIR_AUTOR)) {
    return { ok: false, error: 'No tienes permiso para corregir el autor de ascensos y descensos.' };
  }

  if (!datos || !datos.id) return { ok: false, error: 'Falta identificar qué registro editar.' };
  var autorNuevo = String((datos && datos.autorNuevo) || '').trim();
  if (!autorNuevo) return { ok: false, error: 'Ingresa el nuevo autor.' };
  if (autorNuevo.length > 100) return { ok: false, error: 'El autor es muy largo (máximo 100 caracteres).' }; // §PF773 (H-040)

  var idStr = String(datos.id);
  var sepIdx = idStr.indexOf('|');
  var tagBuscado = sepIdx >= 0 ? idStr.slice(0, sepIdx) : '';
  var fechaIsoBuscada = sepIdx >= 0 ? idStr.slice(sepIdx + 1) : '';
  if (!tagBuscado || !fechaIsoBuscada) return { ok: false, error: 'Identificador de registro inválido.' };

  var ss = _getSs();
  var shAsc = ss.getSheetByName(CFG.SHEETS.ASCENSOS);
  if (!shAsc || shAsc.getLastRow() < 2) return { ok: false, error: 'No encontré el historial de ascensos.' };

  var lastRow = shAsc.getLastRow();
  var dataAsc = _leerFilasAscensosHoja_(shAsc);
  var filaEncontrada = -1;
  for (var i = 0; i < dataAsc.length; i++) {
    var fechaCelda = dataAsc[i][ASC.FECHA - 1];
    var fechaIso = (fechaCelda instanceof Date && !isNaN(fechaCelda.getTime())) ? fechaCelda.toISOString() : '';
    var tagFila = String(dataAsc[i][ASC.TAG - 1] || '').trim();
    if (tagFila === tagBuscado && fechaIso === fechaIsoBuscada) { filaEncontrada = i; break; }
  }
  if (filaEncontrada === -1) {
    return { ok: false, error: 'No encontré ese registro (puede que la hoja se haya actualizado mientras tanto). Recarga la lista e intenta de nuevo.' };
  }

  var filaSheet = filaEncontrada + 2; // +2: fila de encabezado (1) + índice 0-based -> 1-based
  var autorAnterior = String(dataAsc[filaEncontrada][ASC.AUTOR - 1] || '').trim();

  if (autorAnterior === autorNuevo) {
    return { ok: false, error: 'Ese ya es el autor actual de este registro.' };
  }

  var quienEdita = (admin.nombre || admin.tag || 'Admin');
  var tz = Session.getScriptTimeZone() || 'America/Lima';
  var ahoraTxt = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm');
  var comentarioAnterior = String(dataAsc[filaEncontrada][ASC.COMENTARIO - 1] || '').trim();
  var lineaAuditoria = '[' + ahoraTxt + '] Autor cambiado de "' + (autorAnterior || 'sin autor') +
    '" a "' + autorNuevo + '" por ' + quienEdita + '.';
  var comentarioNuevo = comentarioAnterior ? (comentarioAnterior + ' | ' + lineaAuditoria) : lineaAuditoria;

  shAsc.getRange(filaSheet, ASC.AUTOR).setValue(/^[=+\-@]/.test(autorNuevo) ? "'" + autorNuevo : autorNuevo); // §PF773 (H-040): un autor escrito a mano («Otro») que empiece con = + - @ no se guarda como fórmula (igual que 62_Justificaciones.gs)
  shAsc.getRange(filaSheet, ASC.COMENTARIO).setValue(comentarioNuevo);

  return { ok: true, autor: autorNuevo, comentario: comentarioNuevo };
}

// CR_Lista — detección automática de "Realizado" (FASE 6, 13-sep-2026, pedido [→ Contexto_Base_Web.md §24B048]

/**
 * _corridaVigenteParaPropuestas_(pares, hoy) — función pura. Último par de CR_Lista cuya ventana ya empezó: { parId, desdeDia }, o null. [→ Contexto_Base_Web.md §PF713]
 */
function _corridaVigenteParaPropuestas_(pares, hoy) {
  var vigente = null;
  (pares || []).forEach(function (p) {
    var desde = _inicioVentanaCR_(p.dia);
    if (desde && desde <= hoy) vigente = { parId: p.idAscenso, desdeDia: desde };
  });
  return vigente;
}

/**
 * _propuestaEsDeCorridaVigente_(parId, diaPropuesta, vigente) — función pura. Con Par_CR manda ese dato; sin él, la fecha de la propuesta. [→ Contexto_Base_Web.md §PF713]
 */
function _propuestaEsDeCorridaVigente_(parId, diaPropuesta, vigente) {
  if (!vigente) return false;
  if (parId) return parId === vigente.parId;
  return !!diaPropuesta && diaPropuesta >= vigente.desdeDia;
}

/**
 * _indexarPropuestasPendientesAscensos(sh) [→ Contexto_Base_Web.md §24B049]
 */
function _indexarPropuestasPendientesAscensos(sh) {
  var mapa = {};
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return mapa;

  var datos = _leerFilasAscensosHoja_(sh);
  // Solo las propuestas de la corrida vigente: un cambio real no se anota sobre una propuesta de una corrida anterior. [→ Contexto_Base_Web.md §PF713]
  var vigente = null;
  try {
    vigente = _corridaVigenteParaPropuestas_(_leerParesCRListaParaHistorial_(), _claveDiaLimaCR_(Date.now()));
  } catch (e) {
    Logger.log('[CR_Lista->Historial] No se pudo leer CR_Lista; no se confirma ninguna propuesta en esta corrida: ' + e.message);
    return mapa;
  }
  for (var i = 0; i < datos.length; i++) {
    var f = datos[i];
    if (String(f[ASC.ESTADO_PROPUESTA - 1] || '').trim() !== 'Planificado') continue;
    var fecha = f[ASC.FECHA - 1];
    var diaProp = (fecha instanceof Date && !isNaN(fecha.getTime())) ? _claveDiaLimaCR_(fecha.getTime()) : '';
    if (!_propuestaEsDeCorridaVigente_(String(f[ASC.PAR_ID - 1] || '').trim(), diaProp, vigente)) continue;

    var tag    = String(f[ASC.TAG - 1] || '').trim();
    var rango  = String(f[ASC.RANGO - 1] || '').trim();
    var rango2 = String(f[ASC.RANGO_2 - 1] || '').trim();
    if (!tag || !rango || !rango2) continue; // 'Expulsión'/'Elegible Admin' -- nunca se resuelven aquí

    var clave = tag + '|' + rango + '|' + rango2;
    if (!mapa[clave]) {
      mapa[clave] = {
        filaSheet:        i + 2, // +2: encabezado (fila 1) + índice 0-based -> 1-based
        comentarioActual: String(f[ASC.COMENTARIO - 1] || '')
      };
    }
  }
  return mapa;
}

/**
 * _resolverPropuestaCRListaComoRealizada(sh, propuestaPendiente, filaDirectorio) [→ Contexto_Base_Web.md §24B050]
 */
function _resolverPropuestaCRListaComoRealizada(sh, propuestaPendiente, filaDirectorio) {
  var tz = Session.getScriptTimeZone() || 'America/Lima';
  var ahoraTxt = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm');
  var lineaAuditoria = '[' + ahoraTxt + '] Confirmado: Supercell reporta el cambio de rango real, coincide con esta propuesta de CR_Lista.';
  var comentarioNuevo = propuestaPendiente.comentarioActual
    ? (propuestaPendiente.comentarioActual + ' | ' + lineaAuditoria)
    : lineaAuditoria;

  sh.getRange(propuestaPendiente.filaSheet, ASC.ESTADO_PROPUESTA).setValue('Realizado');
  sh.getRange(propuestaPendiente.filaSheet, ASC.COMENTARIO).setValue(comentarioNuevo);

  var estadoReal = String(filaDirectorio[DC.ESTADO - 1] || '').trim();
  if (estadoReal) sh.getRange(propuestaPendiente.filaSheet, ASC.ESTADO).setValue(estadoReal);

  Logger.log('[CR_Lista->Historial] Fila ' + propuestaPendiente.filaSheet +
    ': propuesta resuelta como Realizado (confirmada por cambio de rango real detectado en el Directorio).');
}
// --- Corrida más reciente de propuestas de cambio de rango (PF286, 28-oct-2026; la usan los documentos de Cambio de rango, 25 y 29) [→ Contexto_Base_Web.md §PF286] ---

/**
 * _corridaCambioRangoVacia_()
 * Resultado de «no hay corrida»: los documentos de Cambio de rango lo usan cuando todavía no se registró ninguna propuesta del par evaluado.
 */
function _corridaCambioRangoVacia_() {
  return { hayCorrida: false, diaTxt: '', temporada: '', semana: '', dia: '', total: 0, aplicadosN: 0, pendientesN: 0, aplicados: [], rangoPrevioPorTag: {} };
}

/**
 * _leerCorridaCambioRangoHistorial_(desdeMs)
 * Lee Historial_A/D y devuelve la corrida más reciente de propuestas (ver _corridaCambioRangoDesdeRegistros_()).
 * `desdeMs` (opcional) deja fuera las propuestas anteriores a esa marca de tiempo: sirve para no confundir la corrida de un par anterior con la del par que se evalúa.
 * Solo lee la hoja; no escribe nada.
 */
function _leerCorridaCambioRangoHistorial_(desdeMs) {
  var registros = _leerRegistrosHistorialAscensos_();
  if (registros === null) return _corridaCambioRangoVacia_();
  return _corridaCambioRangoDesdeRegistros_(registros, desdeMs, _claveDiaLimaCR_);
}

/**
 * _claveDiaLimaCR_(ms)
 * Día de Lima ('aaaa-mm-dd') de una marca de tiempo: la «clave de día» con la que se agrupan las corridas de propuestas (_corridaCambioRangoDesdeRegistros_()) y se verifican (_verificarCambioRangoDesdeRegistros_()).
 */
function _claveDiaLimaCR_(ms) {
  return Utilities.formatDate(new Date(ms), 'America/Lima', 'yyyy-MM-dd');
}

/**
 * _leerRegistrosHistorialAscensos_()
 * Lee Historial_A/D completo y devuelve una lista de registros { tag, nombre, clan, rango, rango2, tipo, estadoProp, parId, fechaMs, temporada, semana, dia }, o null si la hoja no existe o está vacía.
 * Lo comparten la corrida más reciente (_leerCorridaCambioRangoHistorial_()) y la verificación (_leerVerificacionCambioRangoHistorial_()). Solo lee la hoja; no escribe nada.
 */
function _leerRegistrosHistorialAscensos_() {
  var sh = _getSs().getSheetByName(CFG.SHEETS.ASCENSOS);
  if (!sh || sh.getLastRow() < 2) return null;
  var datos = _leerFilasAscensosHoja_(sh);
  var offset = _getTemporadaOffsetRoyaleApi(); // una sola lectura, igual que _completarTSDEnHoja_()
  var refTemporadas = CFG.REF_DEFAULT;
  return datos.map(function (f, i) {
    var fecha = f[ASC.FECHA - 1];
    // Temporada, Semana y Día salen de la Fecha con la misma función que llena esas columnas de la hoja (_tsdDesdeFecha_): [temporada, RoyaleAPI, Supercell, semana, día].
    var tsd = _tsdDesdeFecha_(fecha, offset, refTemporadas);
    return {
      tag: String(f[ASC.TAG - 1] || '').trim(),
      nombre: (f[ASC.NOMBRE - 1] instanceof Date) ? String(sh.getRange(i + 2, ASC.NOMBRE).getDisplayValue() || '').trim() : String(f[ASC.NOMBRE - 1] || '').trim(), // un nombre como «15/8/2002» lo convierte Sheets en fecha: se usa el texto que muestra la celda
      clan: String(f[ASC.CLAN - 1] || '').trim(),
      clanTag: String(f[ASC.CLAN_TAG - 1] || '').trim(), // 8-dic-2026: para buscar el bloque del clan por Tag
      rango: String(f[ASC.RANGO - 1] || '').trim(),
      rango2: String(f[ASC.RANGO_2 - 1] || '').trim(),
      tipo: String(f[ASC.TIPO - 1] || '').trim(),
      estadoProp: String(f[ASC.ESTADO_PROPUESTA - 1] || '').trim(),
      fila: i + 2, // fila de la hoja (la 1 es el encabezado): la usa el marcado automático de «Realizado» (PF286)
      comentario: String(f[ASC.COMENTARIO - 1] || '').trim(),
      parId: String(f[ASC.PAR_ID - 1] || '').trim(), // PF286: id del Ascenso del par de CR_Lista; vacío en filas sin propuesta y en propuestas anteriores a la columna (ver _asignarParesAPropuestas_())
      fechaMs: (fecha instanceof Date && !isNaN(fecha.getTime())) ? fecha.getTime() : NaN,
      temporada: tsd[0],
      semana: tsd[3],
      dia: tsd[4]
    };
  });
}

/**
 * _historialRangoJugadorDesdeRegistros_(registros, tag, formatearFecha) — función pura (se prueba en Node, sin hojas). [→ Contexto_Base_Web.md §PF286]
 * Historial de cambios de rango de UNA cuenta, para el modal de la tabla de propuestas de la web (pedido de la usuaria del 28-oct-2026, punto 17 (a)).
 * Toma los registros de _leerRegistrosHistorialAscensos_() y deja solo los de esa cuenta (se compara con cleanTag(), mayúsculas y sin #) cuyo Tipo es un
 * cambio real (CR_TIPOS_CAMBIO_REAL_: Ascenso, Degradación, Expulsión, Ascenso de clan) y que no son una propuesta todavía «Planificado» (eso aún no ocurrió).
 * «Elegible Admin» no entra: solo se propone, no cambia el rango. Orden: del más reciente al más antiguo; sin fecha válida van al final.
 * `formatearFecha(ms)` devuelve 'dd/mm/aaaa' (se pasa de fuera para que esta función no dependa de Utilities).
 * Devuelve [{ tipo, rango, rango2, clan, fechaMs, fechaTxt, temporada, semana, dia, deCorrida }]; `deCorrida` es true si salió de una propuesta marcada «Realizado».
 */
function _historialRangoJugadorDesdeRegistros_(registros, tag, formatearFecha) {
  var clave = cleanTag(tag);
  if (!clave) return [];
  var lista = [];
  (registros || []).forEach(function (r) {
    if (!r || cleanTag(r.tag) !== clave) return;
    if (!CR_TIPOS_CAMBIO_REAL_[r.tipo]) return;
    if (r.estadoProp === 'Planificado') return;
    var conFecha = isFinite(r.fechaMs);
    lista.push({
      tipo: r.tipo,
      rango: r.rango || '',
      rango2: r.rango2 || '',
      clan: r.clan || '',
      fechaMs: conFecha ? r.fechaMs : null,
      fechaTxt: conFecha ? formatearFecha(r.fechaMs) : '',
      temporada: r.temporada,
      semana: r.semana,
      dia: r.dia,
      deCorrida: r.estadoProp === 'Realizado'
    });
  });
  lista.sort(function (a, b) {
    if (a.fechaMs === null && b.fechaMs === null) return 0;
    if (a.fechaMs === null) return 1;
    if (b.fechaMs === null) return -1;
    return b.fechaMs - a.fechaMs;
  });
  return lista;
}

/**
 * _leerHistorialRangoJugador_(tag) — lee Historial_A/D (solo lectura) y devuelve el historial de cambios de rango de esa cuenta (ver _historialRangoJugadorDesdeRegistros_()). Sin hoja o sin filas devuelve [].
 */
function _leerHistorialRangoJugador_(tag) {
  var registros = _leerRegistrosHistorialAscensos_();
  if (!registros) return [];
  return _historialRangoJugadorDesdeRegistros_(registros, tag, function (ms) {
    return Utilities.formatDate(new Date(ms), 'America/Lima', 'dd/MM/yyyy');
  });
}

/**
 * _corridaCambioRangoDesdeRegistros_(registros, desdeMs, claveDia) — función pura (se prueba en Node, sin hojas).
 * Una «corrida» son las propuestas (Estado de propuesta «Planificado» o «Realizado») cuya Fecha cae en el mismo día de Lima que la propuesta más reciente: la Fecha
 * es la de creación de la propuesta y no cambia al pasar a «Realizado» (_resolverPropuestaCRListaComoRealizada()), así que todas las de una corrida comparten día.
 * Las filas sin Estado de propuesta (cambios reales sin propuesta) no cuentan. `claveDia(ms)` devuelve el día como 'aaaa-mm-dd'.
 * Devuelve { hayCorrida, diaTxt ('dd/mm/aaaa'), temporada, semana, dia, total, aplicadosN, pendientesN, aplicados (los «Realizado»), rangoPrevioPorTag ({ tag: { rango, rango2 } } solo de Ascenso y Degradación realizados) }.
 */
function _corridaCambioRangoDesdeRegistros_(registros, desdeMs, claveDia) {
  var res = _corridaCambioRangoVacia_();
  var conDia = [];
  (registros || []).forEach(function (r) {
    if (r.estadoProp !== 'Planificado' && r.estadoProp !== 'Realizado') return;
    if (!isFinite(r.fechaMs)) return;
    if (desdeMs !== null && desdeMs !== undefined && r.fechaMs < desdeMs) return;
    conDia.push({ r: r, dia: claveDia(r.fechaMs) });
  });
  if (!conDia.length) return res;

  var ultimoDia = conDia.reduce(function (m, x) { return x.dia > m ? x.dia : m; }, '');
  var corrida = conDia.filter(function (x) { return x.dia === ultimoDia; }).map(function (x) { return x.r; });

  res.hayCorrida = true;
  res.diaTxt = ultimoDia.split('-').reverse().join('/');
  // Temporada, semana y día de la corrida: son los de cualquiera de sus propuestas (todas comparten día; vacíos si el registro no los trae).
  res.temporada = (corrida[0].temporada === undefined) ? '' : corrida[0].temporada;
  res.semana = (corrida[0].semana === undefined) ? '' : corrida[0].semana;
  res.dia = (corrida[0].dia === undefined) ? '' : corrida[0].dia;
  res.total = corrida.length;
  corrida.forEach(function (r) {
    if (r.estadoProp !== 'Realizado') return;
    res.aplicados.push(r);
    if ((r.tipo === 'Ascenso' || r.tipo === 'Degradación') && r.tag) {
      res.rangoPrevioPorTag[r.tag] = { rango: r.rango, rango2: r.rango2 };
    }
  });
  res.aplicadosN = res.aplicados.length;
  res.pendientesN = res.total - res.aplicadosN;
  return res;
}

/**
 * _corridaDePar_(registros, parId, claveDia) — función pura (se prueba en Node, sin hojas). [→ Contexto_Base_Web.md §PF286]
 * Corrida de un par: todas las propuestas (Planificado o Realizado) con ese parId, aunque se hayan generado en días distintos. `diaTxt` es el día de la más antigua (desde ahí se buscan los cambios reales); temporada, semana y día salen de esa misma propuesta.
 * Devuelve { hayCorrida, diaTxt, temporada, semana, dia, total }.
 */
function _corridaDePar_(registros, parId, claveDia) {
  var propias = (registros || []).filter(function (r) {
    return r.parId === parId && (r.estadoProp === 'Planificado' || r.estadoProp === 'Realizado') && isFinite(r.fechaMs);
  });
  if (!propias.length) return { hayCorrida: false, diaTxt: '', temporada: '', semana: '', dia: '', total: 0 };
  var primera = propias.reduce(function (m, r) { return r.fechaMs < m.fechaMs ? r : m; });
  return {
    hayCorrida: true,
    diaTxt: claveDia(primera.fechaMs).split('-').reverse().join('/'),
    temporada: primera.temporada === undefined ? '' : primera.temporada,
    semana: primera.semana === undefined ? '' : primera.semana,
    dia: primera.dia === undefined ? '' : primera.dia,
    total: propias.length
  };
}

// --- Verificar un cambio de rango: propuestas de la corrida más reciente contra lo realmente aplicado (PF286 punto 11 (c), 28-oct-2026; la usa la rama «verificar» de la web) [→ Contexto_Base_Web.md §PF286] ---

/**
 * _leerVerificacionCambioRangoHistorial_()
 * Lee Historial_A/D y compara las propuestas de la corrida más reciente con lo realmente aplicado (ver _verificarCambioRangoDesdeRegistros_()). Solo lee la hoja; no escribe nada.
 */
function _leerVerificacionCambioRangoHistorial_(parId) {
  var prep = _prepararVerificacionCR_(parId);
  var v = _verificarCambioRangoDesdeRegistros_(prep.registros, _claveDiaLimaCR_, prep.opciones);
  _explicarExcepcionalesCR_(v);
  return v;
}

/**
 * _inicioVentanaCR_(diaPar) — función pura. Desde qué día ('aaaa-mm-dd') cuentan los cambios de rango de una corrida: el día anterior a la Fecha de su par en CR_Lista (el domingo de coliseo, en que ya se puede adelantar un Ascenso).
 * No depende de que existan propuestas. [→ Contexto_Base_Web.md §PF696]
 */
function _inicioVentanaCR_(diaPar) {
  var p = String(diaPar || '').split('-');
  if (p.length !== 3) return '';
  return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) - 1)).toISOString().slice(0, 10);
}

/**
 * _ventanaCorridaCR_(pares, parId) — función pura. { desdeDia, hastaDia } de la corrida `parId` (pares de _leerParesCRListaParaHistorial_()); `hastaDia` (excluido) es el inicio de la corrida siguiente, o '' si no hay. null si el par no está.
 */
function _ventanaCorridaCR_(pares, parId) {
  var propio = (pares || []).filter(function (p) { return p.idAscenso === parId; })[0];
  if (!propio) return null;
  var siguiente = (pares || []).filter(function (p) { return p.dia > propio.dia; })[0];
  return { desdeDia: _inicioVentanaCR_(propio.dia), hastaDia: siguiente ? _inicioVentanaCR_(siguiente.dia) : '' };
}

/**
 * _cambiosDeCorridaDesdeRegistros_(registros, claveDia, parId, ventana) — función pura (se prueba en Node, sin hojas).
 * Cambios de rango YA efectuados en la corrida: los cambios reales sin propuesta cuya Fecha (la de detección) cae en la ventana, y las propuestas «Realizado» de ese par. No cuentan «Planificado», «Elegible Admin» ni «Expulsión».
 * Devuelve { <Tag sin # en mayúsculas>: [{ tipo, rango, rango2, clan, clanTag, fechaMs, fechaTxt, comentario }] }, cada lista del cambio más antiguo al más reciente.
 */
function _cambiosDeCorridaDesdeRegistros_(registros, claveDia, parId, ventana) {
  var mapa = {};
  (registros || []).forEach(function (r) {
    if (!r.tag || !isFinite(r.fechaMs)) return;
    if (r.tipo !== 'Ascenso' && r.tipo !== 'Degradación' && r.tipo !== 'Ascenso de clan') return;
    var dia = claveDia(r.fechaMs), fechaMs = r.fechaMs;
    var enVentana = function (d) { return !!ventana && d >= ventana.desdeDia && !(ventana.hastaDia && d >= ventana.hastaDia); };
    if (r.estadoProp === 'Realizado') {
      if (r.parId !== parId) {
        // Propuesta de una corrida anterior que se confirmó ahora: cuenta por el día de la confirmación. [→ Contexto_Base_Web.md §PF713]
        var conf = /\[(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2})\] Confirmado:/.exec(r.comentario || '');
        if (!conf) return;
        dia = conf[3] + '-' + conf[2] + '-' + conf[1];
        if (!enVentana(dia)) return;
        fechaMs = Date.parse(dia + 'T' + conf[4] + ':00-05:00');
      }
    } else {
      if (r.estadoProp || !enVentana(dia)) return;
    }
    var clave = cleanTag(r.tag);
    (mapa[clave] = mapa[clave] || []).push({ tipo: r.tipo, rango: r.rango || '', rango2: r.rango2 || '', clan: r.clan || '', clanTag: r.clanTag || '',
      fechaMs: fechaMs, fechaTxt: dia.split('-').reverse().join('/'), comentario: r.comentario || '' });
  });
  Object.keys(mapa).forEach(function (k) { mapa[k].sort(function (a, b) { return a.fechaMs - b.fechaMs; }); });
  return mapa;
}

/**
 * _resumenCambiosCR_(cambios) — función pura. Resume la lista de una cuenta: `sentido` ('ascenso' | 'descenso', el del último cambio; un «Ascenso de clan» seguido de la baja a Miembro en el clan nuevo sigue siendo ascenso),
 * `rango` y `clanTag` de ANTES del primer cambio, `rango2` y `fechaTxt` del último, `comentario` (los de todos) y `texto` (la lista completa, para mostrar).
 */
function _resumenCambiosCR_(cambios) {
  var primero = cambios[0], ultimo = cambios[cambios.length - 1];
  var subeDeClan = cambios.some(function (c) { return c.tipo === 'Ascenso de clan'; });
  var baja = ultimo.tipo === 'Degradación' && !(subeDeClan && ultimo.rango2 === 'Miembro');
  var comentarios = [];
  cambios.forEach(function (c) { if (c.comentario && comentarios.indexOf(c.comentario) < 0) comentarios.push(c.comentario); });
  return {
    sentido: baja ? 'descenso' : 'ascenso',
    tipo: subeDeClan ? 'Ascenso de clan' : ultimo.tipo,
    rango: primero.rango, rango2: ultimo.rango2, clanTag: primero.clanTag, fechaTxt: ultimo.fechaTxt,
    comentario: comentarios.join(' | '),
    texto: cambios.map(function (c) { return c.fechaTxt + ' ' + c.tipo + ((c.rango && c.rango2) ? ' (' + c.rango + ' → ' + c.rango2 + ')' : ''); }).join('; ')
  };
}

/**
 * _leerCambiosDeCorridaCR_(parId) — solo lee. Cambios de rango ya efectuados en la corrida del par `parId` (id de la fila de Ascenso de CR_Lista), haya o no propuestas registradas.
 * Lo usan _calcularPropuestasCambioRango() (a esas cuentas no les propone otro cambio) y _evaluarCambioRango_() (documentos de calificados y no calificados).
 * Si falla algo registra el motivo y devuelve {} (se evalúa como si no hubiera cambios), sin detener el cálculo.
 */
function _leerCambiosDeCorridaCR_(parId) {
  try {
    var id = String(parId || '').trim();
    if (!id) return {};
    var registros = _leerRegistrosHistorialAscensos_() || [];
    var pares = _leerParesCRListaParaHistorial_();
    _asignarParesAPropuestas_(registros, pares, _claveDiaLimaCR_).forEach(function (a) { registros[a.indice].parId = a.parId; });
    return _cambiosDeCorridaDesdeRegistros_(registros, _claveDiaLimaCR_, id, _ventanaCorridaCR_(pares, id));
  } catch (e) {
    Logger.log('[CambioRango] No se pudieron leer los cambios ya efectuados en la corrida ' + parId + ': ' + e.message);
    return {};
  }
}

/**
 * _anotarMotivosAtaquesCompletosCR_(sh, nuevosRegistros, dirData) — escribe en Comentario de Historial_A/D «Motivo de la excepción: …» en los Ascensos sin propuesta que no cumplían los requisitos de su corrida:
 * «ataques completos de toda la temporada (…)» y «es admin al momento del registro». Lo de admin se toma del Directorio SOLO al crear el registro (nunca en filas ya escritas) y no se actualiza después.
 * Revisa los registros nuevos (antes de escribirse) y, solo para los ataques completos, las filas de los últimos 3 días que aún no lo tengan. Nunca detiene la actualización. [→ Contexto_Base_Web.md §PF696]
 */
function _anotarMotivosAtaquesCompletosCR_(sh, nuevosRegistros, dirData) {
  try {
    var marca = 'ataques completos de toda la temporada';
    var marcaAdmin = 'es admin al momento del registro';
    var limiteMs = Date.now() - 3 * 86400000;
    var candidatos = [];
    function considerar(f, guardar, esNuevo) {
      var tipo = String(f[ASC.TIPO - 1] || '').trim();
      var fecha = f[ASC.FECHA - 1];
      if ((tipo !== 'Ascenso' && tipo !== 'Ascenso de clan') || String(f[ASC.ESTADO_PROPUESTA - 1] || '').trim()) return;
      if (!(fecha instanceof Date) || fecha.getTime() < limiteMs) return;
      var comentario = String(f[ASC.COMENTARIO - 1] || '');
      if (comentario.indexOf(marca) >= 0 || comentario.indexOf(marcaAdmin) >= 0) return;
      candidatos.push({ tag: String(f[ASC.TAG - 1] || '').trim(), rango: String(f[ASC.RANGO - 1] || '').trim(), clanTag: String(f[ASC.CLAN_TAG - 1] || '').trim(),
        dia: _claveDiaLimaCR_(fecha.getTime()), comentario: comentario, guardar: guardar, esNuevo: esNuevo });
    }
    (nuevosRegistros || []).forEach(function (reg) { considerar(reg, function (texto) { reg[ASC.COMENTARIO - 1] = texto; }, true); });
    if (sh.getLastRow() >= 2) {
      _leerFilasAscensosHoja_(sh).forEach(function (f, i) { considerar(f, function (texto) { sh.getRange(i + 2, ASC.COMENTARIO).setValue(texto); }, false); });
    }
    if (!candidatos.length) return 0;

    var pares = _leerParesCRListaParaHistorial_();
    var wspPorTag = {};
    (dirData || []).forEach(function (d) { wspPorTag[cleanTag(d[DC.TAG - 1])] = String(d[DC.WSP_G - 1] || '').trim(); });
    var ventanasHist = _ventanasHistorialParaDescensoCR_();
    var ctxReal = _getCtx();
    var cache = {}, anotados = 0, sinDecidirPorRoster = 0, rosterDudoso = null;
    candidatos.forEach(function (c) {
      var parId = '';
      pares.forEach(function (p) { if (_inicioVentanaCR_(p.dia) <= c.dia) parId = p.idAscenso; });
      if (!parId) return;
      if (!(parId in cache)) {
        var fila = _getFilaCRListaPorId(parId);
        cache[parId] = fila ? { fila: fila, semanasTemporada: _semanasTemporadaCompletaCR_(fila.semanas), porTag: _getTrofeosYAtaquesSemanalesPorTag(fila.semanas, ctxReal, true, true) } : null;
      }
      var info = cache[parId];
      if (!info) return;
      var rolKey = _rolDeRangoCR_(c.rango);
      var bloque = info.fila.porClan[CFG.TERNA_TAGS.indexOf(c.clanTag)];
      if (!rolKey || !bloque) return;
      var dirFila = (dirData || []).filter(function (d) { return cleanTag(d[DC.TAG - 1]) === cleanTag(c.tag); })[0];
      var celdaIng = dirFila ? dirFila[DC.FECHA_ING - 1] : null;
      var fechaIngreso = (celdaIng instanceof Date && !isNaN(celdaIng.getTime())) ? celdaIng : null;
      var blq = _bloqueDescensoDesdeSemanasCompletas((info.porTag[c.tag] || {}).semanasCompletas, fechaIngreso, c.tag, ventanasHist);
      var prom = blq ? _promediosAscensoCompletosCR_(_getPromediosCRParaJugador(c.tag, info.fila.semanas, ctxReal, info.porTag, blq), blq, info.fila.semanas, c.clanTag, ctxReal) : null; // §PF732
      var motivos = [];
      var ataques = _ncMotivoAtaquesCompletos_(prom, info.semanasTemporada);
      if (ataques) motivos.push(ataques);
      if (c.esNuevo && dirFila && _esAdminEnDirectorioCR(dirFila[DC.ADMIN - 1])) motivos.push(marcaAdmin);
      if (!motivos.length) return;
      var miembroVigente = (prom && info.fila.miembroActivo.activo) ? _esMiembroVigenteEnClanesFamilia(c.tag) : false;
      var cumpleCon = function (mv) { return _cumpleRequisitoCR(bloque.minCR[rolKey], bloque.ataques[rolKey], info.fila.barcos, info.fila.miembroActivo, info.fila.whatsapp, prom, mv, wspPorTag[cleanTag(c.tag)] || ''); };
      // §PF731 (10-dic-2026): con «Miembro activo» encendido y el roster dudoso (_rosterFamiliaNoConfiableCR_(), 26_Torneos_Core.gs), si cumplir o no depende de ser miembro vigente no se anota nada:
      // el motivo de ataques completos se reintenta en las próximas corridas (filas de los últimos 3 días). El de admin solo se toma al crear el registro, así que en ese caso se pierde (queda en el registro).
      if (prom && info.fila.miembroActivo.activo) {
        if (rosterDudoso === null) rosterDudoso = _rosterFamiliaNoConfiableCR_().mensaje;
        if (rosterDudoso && cumpleCon(miembroVigente) !== cumpleCon(!miembroVigente)) {
          sinDecidirPorRoster++;
          if (c.esNuevo && motivos.indexOf(marcaAdmin) >= 0) Logger.log('[Ascensos] ' + c.tag + ': no se anota «' + marcaAdmin + '» porque no se sabe si cumplía «Miembro activo».');
          return;
        }
      }
      // Sin ninguna semana contada también es excepción (igual que en los documentos).
      if (prom && cumpleCon(miembroVigente)) return; // cumplía: no es excepción
      c.guardar((c.comentario ? c.comentario + ' | ' : '') + 'Motivo de la excepción: ' + motivos.join('; ') + '.');
      anotados++;
    });
    if (anotados) Logger.log('[Ascensos] Motivo de la excepción anotado en ' + anotados + ' ascenso(s).');
    if (sinDecidirPorRoster) Logger.log('[Ascensos] ' + sinDecidirPorRoster + ' ascenso(s) sin anotar porque dependen de «Miembro activo»: ' + rosterDudoso);
    return anotados;
  } catch (e) {
    Logger.log('[Ascensos] No se pudo anotar el motivo de las excepciones: ' + e.message);
    return 0;
  }
}

/**
 * _prepararVerificacionCR_(parId) [→ Contexto_Base_Web.md §PF286]
 * Lee Historial_A/D y los pares de CR_Lista y deja listos los argumentos de _verificarCambioRangoDesdeRegistros_(): { registros (con el par deducido por fecha donde falta), opciones { parId, hastaDia } }. Solo lee.
 */
function _prepararVerificacionCR_(parId) {
  var registros = _leerRegistrosHistorialAscensos_() || [];
  var pares = _leerParesCRListaParaHistorial_();
  // Las propuestas anteriores a la columna Par_CR se enlazan en memoria por fecha (no escribe nada en la hoja; enlazarPropuestasConParCRHistorialAD() deja ese enlace guardado).
  _asignarParesAPropuestas_(registros, pares, _claveDiaLimaCR_).forEach(function (a) { registros[a.indice].parId = a.parId; });
  var opciones = { parId: String(parId || '').trim() };
  if (opciones.parId) {
    // §PF696: los cambios «excepcionales» van desde el inicio de la ventana de la corrida (aunque las propuestas se generen después) hasta el inicio de la siguiente.
    var ventana = _ventanaCorridaCR_(pares, opciones.parId);
    if (ventana) {
      opciones.desdeDia = ventana.desdeDia;
      if (ventana.hastaDia) opciones.hastaDia = ventana.hastaDia;
    }
  }
  return { registros: registros, opciones: opciones };
}

/**
 * _verificarYMarcarCambioRangoHistorial_(parId) [→ Contexto_Base_Web.md §PF286]
 * Verifica la corrida (igual que _leerVerificacionCambioRangoHistorial_()) y, ANTES, marca «Realizado» en Historial_A/D las propuestas «Planificado» de esa corrida que el Directorio ya muestra cumplidas (ver _decidirPropuestaCRRealizada_()); después vuelve a verificar para que el resultado ya refleje el marcado. ESCRIBE en la hoja (Estado de propuesta y Comentario de esas filas, con una línea de auditoría). Agrega al resultado `marcadas` ({ tag, nombre, tipo, rango, rango2, motivo }) y, en los pendientes que no se pudieron decidir, `nota`.
 */
function _verificarYMarcarCambioRangoHistorial_(parId) {
  var prep = _prepararVerificacionCR_(parId);
  var v = _verificarCambioRangoDesdeRegistros_(prep.registros, _claveDiaLimaCR_, prep.opciones);
  var marcadas = [];
  var notas = {};
  if (v.parId && v.pendientes.length) {
    var tags = {};
    prep.registros.forEach(function (r) { if (r.parId === v.parId && r.estadoProp === 'Planificado' && r.tag) tags[r.tag] = true; });
    var plan = _planificarMarcadoRealizadoCR_(prep.registros, v.parId, _leerCuentasDirectorioParaCR_(tags));
    notas = plan.notas;
    if (plan.marcar.length) {
      var sh = _getSs().getSheetByName(CFG.SHEETS.ASCENSOS);
      _asegurarColumnaParCRAscensos_(sh);
      marcadas = _aplicarMarcadoRealizadoCR_(sh, plan.marcar);
      if (marcadas.length) {
        prep = _prepararVerificacionCR_(v.parId);
        v = _verificarCambioRangoDesdeRegistros_(prep.registros, _claveDiaLimaCR_, prep.opciones);
      }
    }
  }
  v.marcadas = marcadas.map(function (m) {
    return { tag: m.tag, nombre: m.nombre, clan: m.clan, fechaTxt: isFinite(m.fechaMs) ? _claveDiaLimaCR_(m.fechaMs).split('-').reverse().join('/') : '', tipo: m.tipo, rango: m.rango, rango2: m.rango2, motivo: m.motivo };
  });
  v.pendientes.forEach(function (x) {
    var n = notas[x.tag + '|' + x.tipo + '|' + x.rango2];
    if (n) x.nota = n;
  });
  _explicarExcepcionalesCR_(v);
  return v;
}

/**
 * _requisitosIncumplidosCR_(bloque, rolKey, glob, prom, miembroVigente, wspG) — función pura (se prueba en Node, sin hojas). [→ Contexto_Base_Web.md §PF286]
 * De los requisitos (de Ascenso o de Descenso, según el `bloque` que se pase) de un rol y un clan (`bloque` = fila por clan de CR_Lista con minCR[rol] y ataques[rol]; `glob` = { barcos, miembroActivo, whatsapp }), devuelve los que la cuenta NO cumplió con sus promedios `prom`
 * (lo que devuelve _getPromediosCRParaJugador()). Mismo criterio que _cumpleRequisitoCR() (26_Torneos_Core.gs) y mismo texto que _ncTextoRequisitoVsReal() (29_Docs_NoCalificados.gs).
 * Devuelve un arreglo de textos, p. ej. ['Medallas 850 (se pide 1000)', 'Ataques 12 (se pide 16)']; vacío si cumple todos.
 */
function _requisitosIncumplidosCR_(bloque, rolKey, glob, prom, miembroVigente, wspG) {
  var out = [];
  var minCR = bloque.minCR[rolKey], atq = bloque.ataques[rolKey];
  glob = glob || {};
  function num(n) { return String(Math.round((Number(n) || 0) * 10) / 10); }
  if (minCR && minCR.activo && !_fameCumpleRequisito(prom, minCR.qty)) {
    out.push('Medallas ' + num(prom.fameProm) + ' (se pide ' + minCR.qty + _notaMedallasRebajadas_(minCR.qty, _factorMedallasPorExentos_(prom)) + ')'); // PF640
  }
  if (atq && atq.activo && !_ataquesCumplenRequisito(prom, atq.qty)) {
    var exentos = Number(prom.ataquesExentos) > 0 ? ', ' + prom.ataquesExentos + ' exonerados por día opcional' : '';
    out.push('Ataques ' + num(prom.ataquesProm) + ' (se pide ' + atq.qty + exentos + ')');
  }
  if (glob.barcos && glob.barcos.activo && !_barcosCumplenRequisito(prom, glob.barcos.qty)) {
    var barcos = (prom.barcosSuma !== undefined && prom.barcosSuma !== null) ? prom.barcosSuma : prom.barcosProm;
    out.push('Barcos ' + num(barcos) + ' (máximo ' + glob.barcos.qty + ')');
  }
  if (glob.miembroActivo && glob.miembroActivo.activo && !miembroVigente) {
    out.push('Miembro activo (no figura en un clan de la familia)');
  }
  if (glob.whatsapp && glob.whatsapp.activo && String(wspG || '').trim() !== 'Sí') {
    out.push('WhatsApp (se exige «Sí» y figura «' + (String(wspG || '').trim() || 'vacío') + '»)');
  }
  return out;
}

/**
 * _explicarExcepcionalesCR_(v) [→ Contexto_Base_Web.md §PF286]
 * A cada cambio aplicado SIN propuesta en la corrida (`v.excepcionales` con `sinPropuesta`) le agrega contra qué requisitos del par de la corrida se lo compara: `incumple` (arreglo de textos; vacío si cumplía todos), `evaluadoContra` (par, rol y clan) y, cuando no se pudo evaluar
 * o hay algo que aclarar, `requisitoNota`. Siempre con el rango que la cuenta tenía ANTES del cambio (el del registro) y con los promedios de las semanas del par; solo lee.
 *  - Ascenso y Ascenso de clan: requisitos de Ascenso (_explicarAltasCR_()).
 *  - Degradación y Expulsión: requisitos de Descenso con solo las semanas completas de la cuenta, y en la Expulsión además Min_G del clan (_explicarBajasCR_()).
 * Nunca corta la verificación: si algo falla, lo deja en `requisitoNota`.
 */
function _explicarExcepcionalesCR_(v) {
  var TIPOS = { 'Ascenso': true, 'Ascenso de clan': true, 'Degradación': true, 'Expulsión': true };
  var cand = (v.excepcionales || []).filter(function (x) { return x.sinPropuesta && x.tag && TIPOS[x.tipo]; });
  if (!cand.length) return;
  function nota(lista, txt) { lista.forEach(function (x) { if (!x.incumple) x.requisitoNota = txt; }); }
  try {
    if (!/^A_/.test(String(v.parId || ''))) { nota(cand, 'No se pudo evaluar: la corrida no tiene un par de CR_Lista identificado.'); return; }
    var idD = 'D_' + String(v.parId).slice(2);
    var par = _cargarParCambioRango_(v.parId, idD);
    if (!par.ok) { nota(cand, 'No se pudo evaluar contra el par ' + v.parId + ': ' + par.error); return; }
    var ctxReal = _getCtx();
    // Datos del Directorio que piden los requisitos: WhatsApp y fecha de ingreso (solo lee; una cuenta que ya no figura queda sin ellos).
    var dir = {};
    _leerDirectorioFisicoComoDC(_getSs()).forEach(function (fila) {
      var f = fila[DC.FECHA_ING - 1];
      dir[String(fila[DC.TAG - 1] || '').trim()] = { wsp: String(fila[DC.WSP_G - 1] || '').trim(), ing: (f instanceof Date && !isNaN(f.getTime())) ? f : null };
    });
    var altas = cand.filter(function (x) { return x.tipo === 'Ascenso' || x.tipo === 'Ascenso de clan'; });
    var bajas = cand.filter(function (x) { return x.tipo === 'Degradación' || x.tipo === 'Expulsión'; });
    [[altas, _explicarAltasCR_], [bajas, _explicarBajasCR_]].forEach(function (g) {
      if (!g[0].length) return;
      try { g[1](g[0], v, par, ctxReal, dir); } catch (eg) {
        Logger.log('[CambioRango-Verificar] No se pudo explicar los cambios sin propuesta: ' + eg.message);
        nota(g[0], 'No se pudo evaluar: ' + eg.message);
      }
    });
  } catch (e) {
    Logger.log('[CambioRango-Verificar] No se pudo explicar los cambios sin propuesta: ' + e.message);
    nota(cand, 'No se pudo evaluar: ' + e.message);
  }
}

/**
 * _notaSinDatosGuerraCR_(porTag, tag, semanas) — función pura (se prueba en Node, sin hojas). [→ Contexto_Base_Web.md §PF286]
 * Si no hay datos de guerra con los que evaluar a la cuenta en las semanas del par (`porTag` es lo que devuelve _getTrofeosYAtaquesSemanalesPorTag()), devuelve el texto de por qué no se pudo evaluar; si los hay, ''.
 * Sin esto, una cuenta sin filas en esas semanas salía como «Medallas 0 (se pide 2500); Ataques 0 (se pide 16)», que parece un dato real y es solo la ausencia de datos (28-oct-2026: el Backup_Guerra.csv de Drive ya no traía la temporada 24).
 */
function _notaSinDatosGuerraCR_(porTag, tag, semanas) {
  if (porTag && porTag[tag]) return '';
  var etiqueta = (semanas || []).map(function (s) { return 'T' + s.temporada + '_S' + s.semana; }).join(', ');
  if (!porTag || !Object.keys(porTag).length) {
    return 'No se pudo evaluar: no hay datos de guerra de las semanas del par (' + etiqueta + ') en Backup_Guerra.csv ni en la hoja Guerra; los ceros serían falta de datos, no medallas ni ataques reales.';
  }
  return 'No se pudo evaluar: la cuenta no tiene filas de guerra en las semanas del par (' + etiqueta + ').';
}

/**
 * _rolDeRangoCR_(rango) — función pura. 'Miembro'|'Veterano'|'Colíder' (con o sin tilde, en cualquier caja) a 'miembro'|'veterano'|'colider'; '' si no se reconoce.
 */
function _rolDeRangoCR_(rango) {
  var r = String(rango || '').trim().toLowerCase().replace('í', 'i').replace('é', 'e');
  return (r === 'miembro' || r === 'veterano' || r === 'colider') ? r : '';
}

/**
 * _ajustarIncumpleRosterDudosoCR_(x, glob, incumpleCon, mv, roster) -- §PF731 (10-dic-2026, revisión del riesgo 1).
 * Para _explicarAltasCR_() y _explicarBajasCR_(): con «Miembro activo» encendido, si la lista de requisitos incumplidos cambia según la cuenta sea o no miembro vigente y el roster de la familia
 * es dudoso (_rosterFamiliaNoConfiableCR_(), 26_Torneos_Core.gs), deja en x.incumple solo lo que incumple en los dos casos y explica en x.requisitoNota por qué «Miembro activo» no se evaluó.
 * incumpleCon(mv) recalcula la lista; roster = { mensaje: null } compartido en la llamada, para consultar el roster una sola vez y solo si hace falta.
 */
function _ajustarIncumpleRosterDudosoCR_(x, glob, incumpleCon, mv, roster) {
  if (!glob.miembroActivo || !glob.miembroActivo.activo) return;
  var otro = incumpleCon(!mv);
  if (JSON.stringify(otro) === JSON.stringify(x.incumple)) return; // el resultado no depende de ser miembro vigente
  if (roster.mensaje === null) roster.mensaje = _rosterFamiliaNoConfiableCR_().mensaje;
  if (!roster.mensaje) return;
  x.incumple = x.incumple.filter(function (m) { return otro.indexOf(m) >= 0; });
  x.requisitoNota = '«Miembro activo» no se pudo evaluar: ' + roster.mensaje;
}

/**
 * _explicarAltasCR_(altas, v, par, ctxReal, dir) [→ Contexto_Base_Web.md §PF286]
 * Parte de _explicarExcepcionalesCR_() para Ascenso y Ascenso de clan: contra los requisitos de Ascenso del par. `Miembro activo` y `WhatsApp` se miden con el dato de hoy.
 */
function _explicarAltasCR_(altas, v, par, ctxReal, dir) {
  function nota(txt) { altas.forEach(function (x) { if (!x.incumple) x.requisitoNota = txt; }); }
  var semanas = par.filaAscenso.semanas;
  if (!semanas || !semanas.length) { nota('No se pudo evaluar: el par ' + v.parId + ' no tiene semanas.'); return; }
  if (_semanasPendientesCR(semanas, ctxReal).length) { nota('No se pudo evaluar: las semanas del par ' + v.parId + ' todavía no terminan.'); return; }
  var porTag = _getTrofeosYAtaquesSemanalesPorTag(semanas, ctxReal, true, true); // §PF732: con el detalle de semanas completas, para el filtro de presencia y la suma completa
  var ventanas = _ventanasHistorialParaDescensoCR_();
  var glob = { barcos: par.filaAscenso.barcos, miembroActivo: par.filaAscenso.miembroActivo, whatsapp: par.filaAscenso.whatsapp };
  var roster = { mensaje: null }; // §PF731: se consulta solo si hace falta (_ajustarIncumpleRosterDudosoCR_)
  var porClan = {};
  par.filaAscenso.porClan.forEach(function (b) { porClan[b.clan] = b; });
  altas.forEach(function (x) {
    var rolKey = _rolDeRangoCR_(x.rango);
    var bloque = porClan[x.clan];
    if (!rolKey) { x.requisitoNota = 'No se pudo evaluar: el registro no trae el rango que tenía la cuenta antes del cambio.'; return; }
    if (!bloque) { x.requisitoNota = 'No se pudo evaluar: el clan «' + x.clan + '» no figura en el par ' + v.parId + '.'; return; }
    var sinDatos = _notaSinDatosGuerraCR_(porTag, x.tag, semanas);
    if (sinDatos) { x.requisitoNota = sinDatos; return; }
    var dA = dir[x.tag] || {};
    var blqA = _bloqueDescensoDesdeSemanasCompletas((porTag[x.tag] || {}).semanasCompletas, dA.ing || null, x.tag, ventanas);
    if (!blqA) { x.requisitoNota = 'Ninguna de sus semanas cuenta (no tuvo la semana completa): con los datos del par no había nada que evaluar para Ascenso.'; return; }
    // §PF732: igual que _calcularPropuestasCambioRango(): el Ascenso exige la suma completa de la corrida, sin rebaja por ingreso tardío.
    var prom = _promediosAscensoCompletosCR_(_getPromediosCRParaJugador(x.tag, semanas, ctxReal, porTag, blqA), blqA, semanas, x.clanTag, ctxReal);
    var mv = (glob.miembroActivo && glob.miembroActivo.activo) ? _esMiembroVigenteEnClanesFamilia(x.tag) : false;
    x.incumple = _requisitosIncumplidosCR_(bloque, rolKey, glob, prom, mv, (dir[x.tag] || {}).wsp);
    _ajustarIncumpleRosterDudosoCR_(x, glob, function (mvAlt) { return _requisitosIncumplidosCR_(bloque, rolKey, glob, prom, mvAlt, (dir[x.tag] || {}).wsp); }, mv, roster);
    x.evaluadoContra = 'Ascenso ' + v.parId + ', ' + _ncNombreRol(rolKey) + ' de ' + x.clan;
    if (!x.incumple.length && !x.requisitoNota) x.requisitoNota = 'Con los datos de hoy cumplía todos los requisitos de Ascenso del par; revisa por qué la evaluación no lo propuso.';
  });
}

/**
 * _explicarBajasCR_(bajas, v, par, ctxReal, dir) [→ Contexto_Base_Web.md §PF286]
 * Parte de _explicarExcepcionalesCR_() para Degradación y Expulsión: contra los requisitos de Descenso del par (id D_ del mismo par), contando solo las semanas completas de la cuenta (_bloqueDescensoDesdeSemanasCompletas()), igual que _evaluarCambioRango_()
 * (29_Docs_NoCalificados.gs). En la Expulsión suma la comparación con Min_G del clan. Si ninguna semana cuenta para Descenso, no hay nada que evaluar y lo dice.
 */
function _explicarBajasCR_(bajas, v, par, ctxReal, dir) {
  function nota(txt) { bajas.forEach(function (x) { if (!x.incumple) x.requisitoNota = txt; }); }
  var semanas = par.filaDescenso.semanas;
  if (!semanas || !semanas.length) { nota('No se pudo evaluar: el par ' + par.idD + ' no tiene semanas.'); return; }
  if (_semanasPendientesCR(semanas, ctxReal).length) { nota('No se pudo evaluar: las semanas del par ' + par.idD + ' todavía no terminan.'); return; }
  var porTag = _getTrofeosYAtaquesSemanalesPorTag(semanas, ctxReal, true, true);
  var ventanas = _ventanasHistorialParaDescensoCR_();
  var mapasMinG = _getMinGClanMaps(); // 6-nov-2026 (tanda 7b-1): Min_G por Tag del clan (x.clanTag) y, de respaldo, por nombre
  var minG = mapasMinG.byNombre;
  var minGPorTag = mapasMinG.byTag;
  var glob = { barcos: par.filaDescenso.barcos, miembroActivo: par.filaDescenso.miembroActivo, whatsapp: par.filaDescenso.whatsapp };
  var roster = { mensaje: null }; // §PF731: se consulta solo si hace falta (_ajustarIncumpleRosterDudosoCR_)
  var porClan = {};
  par.filaDescenso.porClan.forEach(function (b) { porClan[b.clan] = b; });
  bajas.forEach(function (x) {
    var rolKey = _rolDeRangoCR_(x.rango);
    var bloque = porClan[x.clan];
    if (!rolKey) { x.requisitoNota = 'No se pudo evaluar: el registro no trae el rango que tenía la cuenta antes del cambio.'; return; }
    if (!bloque) { x.requisitoNota = 'No se pudo evaluar: el clan «' + x.clan + '» no figura en el par ' + par.idD + '.'; return; }
    var sinDatos = _notaSinDatosGuerraCR_(porTag, x.tag, semanas);
    if (sinDatos) { x.requisitoNota = sinDatos; return; }
    var d = dir[x.tag] || {};
    var blq = _bloqueDescensoDesdeSemanasCompletas((porTag[x.tag] || {}).semanasCompletas, d.ing || null, x.tag, ventanas);
    if (!blq) { x.requisitoNota = 'Ninguna de sus semanas cuenta para Descenso (no tuvo la semana completa): con los datos del par no había nada que evaluar.'; return; }
    var prom = _getPromediosCRParaJugador(x.tag, semanas, ctxReal, porTag, blq);
    var mv = (glob.miembroActivo && glob.miembroActivo.activo) ? _esMiembroVigenteEnClanesFamilia(x.tag) : false;
    x.incumple = _requisitosIncumplidosCR_(bloque, rolKey, glob, prom, mv, d.wsp);
    _ajustarIncumpleRosterDudosoCR_(x, glob, function (mvAlt) { return _requisitosIncumplidosCR_(bloque, rolKey, glob, prom, mvAlt, d.wsp); }, mv, roster);
    x.evaluadoContra = 'Descenso ' + par.idD + ', ' + _ncNombreRol(rolKey) + ' de ' + x.clan;
    if (x.tipo === 'Expulsión') {
      var tagClanBaja = String(x.clanTag || '').trim().toUpperCase();
      var mg = (tagClanBaja && minGPorTag[tagClanBaja] !== undefined) ? minGPorTag[tagClanBaja] : ((minG[x.clan] !== undefined) ? minG[x.clan] : CFG.MIN_G_DEFAULT);
      var fameC = _fameContableCR_(prom), notaMg = _notaMedallasRebajadas_(mg, _factorMedallasPorExentos_(prom)); // §PF695
      if (!_alcanzaMinGCR_(prom, mg)) x.incumple.push('Medallas promedio ' + _ncFmtNum(fameC) + ', por debajo de Min_G (' + mg + notaMg + ')');
      else x.requisitoNota = (x.requisitoNota ? x.requisitoNota + ' ' : '') + 'Alcanzaba Min_G (' + mg + notaMg + ', con ' + _ncFmtNum(fameC) + ' medallas promedio): con los datos del par correspondía Descenso, no Expulsión.';
    }
    if (!x.incumple.length && !x.requisitoNota) {
      x.requisitoNota = 'Con los datos del par cumplía los requisitos de Descenso: no correspondía ' + (x.tipo === 'Expulsión' ? 'expulsar' : 'degradar') + '.';
    }
  });
}

/**
 * _leerCuentasDirectorioParaCR_(tags) [→ Contexto_Base_Web.md §PF286]
 * De las cuentas del conjunto `tags` ({ '#TAG': true }), lo que el Directorio muestra hoy: { '#TAG': { activo, clan, rango, admin, enInactivos } }. En el Directorio solo se conservan los admins inactivos; el resto de las cuentas inactivas está en la hoja Inactivos, así que lo que no figura en el Directorio se busca ahí (activo:false, enInactivos:true, clan = el último que tuvo). Una cuenta que no figura en ninguna de las dos no aparece en el resultado; si la hoja Inactivos no se puede leer, tampoco aparece (no se marca nada por una lectura fallida). Solo lee.
 */
function _leerCuentasDirectorioParaCR_(tags) {
  var out = {};
  _leerDirectorioFisicoComoDC(_getSs()).forEach(function (fila) {
    var tag = String(fila[DC.TAG - 1] || '').trim();
    if (!tag || !tags[tag]) return;
    out[tag] = {
      activo: String(fila[DC.ESTADO - 1] || '').trim() === 'Activo',
      clan: String(fila[DC.CLAN - 1] || '').trim(),
      clanTag: String(fila[DC.CLAN_TAG - 1] || '').trim(), // §PF731: para comparar el clan por Tag en _decidirPropuestaCRRealizada_()
      rango: String(fila[DC.RANGO - 1] || '').trim(),
      admin: _esAdminEnDirectorioCR(fila[DC.ADMIN - 1]),
      enInactivos: false
    };
  });
  // Lo que no está en el Directorio puede estar en Inactivos (hoja de 29 columnas, IC; encabezado en la fila 1).
  var faltan = {};
  Object.keys(tags || {}).forEach(function (t) { if (!out[t]) faltan[cleanTag(t)] = t; });
  if (Object.keys(faltan).length) {
    try {
      var shInact = _getSs().getSheetByName(CFG.SHEETS.INACTIVOS);
      if (shInact && shInact.getLastRow() >= 2) {
        shInact.getRange(2, 1, shInact.getLastRow() - 1, INACTIVOS_TOTAL_COLS).getValues().forEach(function (fila) {
          var clave = faltan[cleanTag(String(fila[IC.TAG - 1] || '').trim())];
          if (!clave || out[clave]) return;
          out[clave] = { activo: false, clan: String(fila[IC.CLAN - 1] || '').trim(), clanTag: String(fila[IC.CLAN_TAG - 1] || '').trim(), rango: '', admin: false, enInactivos: true };
        });
      }
    } catch (eInact) {
      Logger.log('[CR] _leerCuentasDirectorioParaCR_: no se pudo leer la hoja Inactivos (' + eInact.message + '); las Expulsiones de esas cuentas no se marcan.');
    }
  }
  return out;
}

/**
 * _decidirPropuestaCRRealizada_(prop, cuenta) — función pura (se prueba en Node, sin hojas). [→ Contexto_Base_Web.md §PF286]
 * Decide si una propuesta ya se aplicó, mirando lo que el Directorio muestra hoy de la cuenta (`cuenta` = { activo, clan, rango, admin } o null si no figura):
 *  - Expulsión: realizada solo si la cuenta figura como inactiva: en el Directorio con Estado distinto de «Activo» (los admins inactivos se conservan ahí) o en la hoja Inactivos (donde pasan los demás; llega como `enInactivos`). Regla más estricta, 28-oct-2026. Si no figura en ninguna de las dos, o figura activa en otro clan, NO se marca y se devuelve una nota para revisar a mano.
 *  - Ascenso: realizado si su rango actual es el propuesto o uno más alto.
 *  - Degradación: realizada si su rango actual es el propuesto.
 *  - Elegible Admin: realizada si ya es admin.
 *  - Ascenso de clan: realizado si ya está activa en el clan de destino (se lee del Comentario: «Sube al clan X como miembro.»).
 * Si la cuenta ya no está activa en el clan y la propuesta era Ascenso o Degradación, NO se marca y se devuelve una nota para que se revise a mano; si el Directorio la muestra activa en otro clan Terna, la nota dice «La cuenta se movió del clan A al clan B» (28-oct-2026).
 * Devuelve { realizada, motivo ('' si no), nota ('' si no hay) }.
 */
function _decidirPropuestaCRRealizada_(prop, cuenta) {
  function norm(t) { return String(t || '').trim().toLowerCase(); }
  function normTag(t) { return String(t || '').trim().toUpperCase().replace(/^#/, ''); }
  // §PF731 (10-dic-2026): el clan se compara por Tag cuando la propuesta y la cuenta lo traen; el nombre queda de respaldo (filas viejas sin Clan_Tag). Con el nombre, un clan renombrado
  // hacía que un Ascenso o una Degradación ya aplicados no se marcaran y salía la nota falsa «La cuenta se movió del clan A al clan A'».
  function mismoClan(nombreA, tagA, nombreB, tagB) {
    if (normTag(tagA) && normTag(tagB)) return normTag(tagA) === normTag(tagB);
    return norm(nombreA) === norm(nombreB); // clan-por-nombre-ok: respaldo sin Clan_Tag
  }
  var activaEnClan = !!(cuenta && cuenta.activo && mismoClan(cuenta.clan, cuenta.clanTag, prop.clan, prop.clanTag));
  var idxActual = cuenta ? RANGO_ORDEN.indexOf(cuenta.rango) : -1;
  var idxPropuesto = RANGO_ORDEN.indexOf(prop.rango2);
  var no = { realizada: false, motivo: '', nota: '' };

  if (prop.tipo === 'Expulsión') {
    if (!cuenta) { no.nota = 'La cuenta no figura en el Directorio ni en Inactivos: revisa a mano si se expulsó.'; return no; }
    if (cuenta.activo) {
      if (!activaEnClan) no.nota = 'La cuenta se movió del clan ' + prop.clan + ' al clan ' + cuenta.clan + ': revisa a mano si se expulsó.';
      return no;
    }
    return { realizada: true, motivo: cuenta.enInactivos ? 'la cuenta figura en la hoja Inactivos' : 'la cuenta figura como inactiva en el Directorio', nota: '' };
  }
  if (prop.tipo === 'Ascenso' || prop.tipo === 'Degradación') {
    if (!activaEnClan) {
      // Si el Directorio la muestra activa en otro clan Terna, se dice a cuál se movió; si no (sin clan o en un clan externo), la nota de siempre.
      no.nota = (cuenta && cuenta.activo && cuenta.clan)
        ? 'La cuenta se movió del clan ' + prop.clan + ' al clan ' + cuenta.clan + ': revisa a mano si el cambio se aplicó.'
        : 'La cuenta ya no está en el clan ' + prop.clan + ': revisa a mano si el cambio se aplicó.';
      return no;
    }
    if (idxActual < 0 || idxPropuesto < 0) return no;
    var cumple = (prop.tipo === 'Ascenso') ? (idxActual >= idxPropuesto) : (idxActual === idxPropuesto);
    if (!cumple) return no;
    return { realizada: true, motivo: 'su rango actual es ' + cuenta.rango + ' (propuesto: ' + prop.rango2 + ')', nota: '' };
  }
  if (prop.tipo === 'Elegible Admin') {
    return (cuenta && cuenta.admin) ? { realizada: true, motivo: 'la cuenta ya es admin', nota: '' } : no;
  }
  if (prop.tipo === 'Ascenso de clan') {
    var m = String(prop.comentario || '').match(/Sube al clan (.+?) como miembro\./);
    if (!m) { no.nota = 'No pude leer el clan de destino del comentario: marca a mano cuando se aplique.'; return no; }
    var destino = m[1];
    // §PF731: el destino del comentario es el nombre de CR_Lista, que puede no coincidir con el del Directorio. También vale el Tag: el clan de destino es el anterior al de origen en CFG.TERNA_TAGS
    // (el mismo orden con que _calcularPropuestasCambioRango() elige el destino).
    var tags = (typeof CFG !== 'undefined' && CFG.TERNA_TAGS) ? CFG.TERNA_TAGS.map(normTag) : [];
    var idxOrigen = tags.indexOf(normTag(prop.clanTag));
    var tagDestino = idxOrigen > 0 ? tags[idxOrigen - 1] : '';
    var enDestino = !!(cuenta && cuenta.activo && ((tagDestino && normTag(cuenta.clanTag) === tagDestino) || norm(cuenta.clan) === norm(destino))); // clan-por-nombre-ok: respaldo sin Clan_Tag
    return enDestino ? { realizada: true, motivo: 'la cuenta ya está en el clan ' + destino, nota: '' } : no;
  }
  return no;
}

/**
 * _planificarMarcadoRealizadoCR_(registros, parId, cuentasPorTag) — función pura (se prueba en Node, sin hojas). [→ Contexto_Base_Web.md §PF286]
 * Recorre las propuestas «Planificado» del par y aplica _decidirPropuestaCRRealizada_() con la cuenta de cada una. Devuelve { marcar: [{ fila, tag, nombre, clan, fechaMs, tipo, rango, rango2, motivo }], notas: { 'tag|tipo|rango2': nota } }. No modifica nada.
 */
function _planificarMarcadoRealizadoCR_(registros, parId, cuentasPorTag) {
  var plan = { marcar: [], notas: {} };
  (registros || []).forEach(function (r) {
    if (r.parId !== parId || r.estadoProp !== 'Planificado' || !r.tag || !r.fila) return;
    var d = _decidirPropuestaCRRealizada_(r, (cuentasPorTag || {})[r.tag] || null);
    if (d.realizada) plan.marcar.push({ fila: r.fila, tag: r.tag, nombre: r.nombre, clan: r.clan, fechaMs: r.fechaMs, tipo: r.tipo, rango: r.rango, rango2: r.rango2, motivo: d.motivo });
    else if (d.nota) plan.notas[r.tag + '|' + r.tipo + '|' + r.rango2] = d.nota;
  });
  return plan;
}

/**
 * _aplicarMarcadoRealizadoCR_(sh, marcar) [→ Contexto_Base_Web.md §PF286]
 * Escribe «Realizado» en Estado de propuesta de cada fila del plan y agrega al Comentario una línea de auditoría con la fecha de Lima y el motivo. Antes de escribir comprueba que la fila siga siendo la misma cuenta y siga «Planificado» (si no, la salta). Devuelve las filas que sí marcó.
 */
function _aplicarMarcadoRealizadoCR_(sh, marcar) {
  var hoy = Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy');
  var hechas = [];
  marcar.forEach(function (m) {
    var tag = String(sh.getRange(m.fila, ASC.TAG).getValue() || '').trim();
    var estado = String(sh.getRange(m.fila, ASC.ESTADO_PROPUESTA).getValue() || '').trim();
    if (tag !== m.tag || estado !== 'Planificado') return;
    sh.getRange(m.fila, ASC.ESTADO_PROPUESTA).setValue('Realizado');
    var celda = sh.getRange(m.fila, ASC.COMENTARIO);
    var previo = String(celda.getValue() || '').trim();
    celda.setValue((previo ? previo + ' ' : '') + 'Marcado «Realizado» al verificar (' + hoy + '): ' + m.motivo + '.');
    hechas.push(m);
  });
  return hechas;
}

/**
 * _leerParesCRListaParaHistorial_() [→ Contexto_Base_Web.md §PF286]
 * Pares Ascenso de CR_Lista como [{ idAscenso, dia ('aaaa-mm-dd', día de Lima de su Fecha) }], del más antiguo al más reciente. Los que no tienen una Fecha válida se omiten. Solo lee.
 */
function _leerParesCRListaParaHistorial_() {
  var lectura = _obtenerFilasConFallbackCSV(_getSs(), CFG.SHEETS.CR_LISTA, 'Backup_CR_Lista.csv', CR_TOTAL_COLS, 3);
  var pares = [];
  (lectura.filas || []).forEach(function (f) {
    var id = String(f[CR.ID - 1] || '').trim();
    if (!/^A_/.test(id)) return;
    var celda = f[CR.FECHA - 1];
    var fecha = (celda instanceof Date) ? celda : _parseSpanishDate(celda);
    if (!(fecha instanceof Date) || isNaN(fecha.getTime())) return;
    pares.push({ idAscenso: id, dia: _claveDiaLimaCR_(fecha.getTime()) });
  });
  pares.sort(function (a, b) { return a.dia < b.dia ? -1 : (a.dia > b.dia ? 1 : 0); });
  return pares;
}

/**
 * _asignarParesAPropuestas_(registros, pares, claveDia) — función pura (se prueba en Node, sin hojas).
 * Para cada propuesta (Estado de propuesta «Planificado» o «Realizado») sin parId, deduce su par: el de fecha anterior más cercana (o del mismo día) a la Fecha de la propuesta; `pares` va del más antiguo al más reciente. Es una DEDUCCIÓN: se puede equivocar en propuestas viejas (p. ej. si se generaron con un par que no era el último registrado). Si ningún par es anterior, la propuesta queda sin par y no se incluye.
 * Devuelve [{ indice (posición en `registros`), parId }]; no modifica `registros`.
 */
function _asignarParesAPropuestas_(registros, pares, claveDia) {
  var out = [];
  (registros || []).forEach(function (r, i) {
    if (r.estadoProp !== 'Planificado' && r.estadoProp !== 'Realizado') return;
    if (r.parId || !isFinite(r.fechaMs)) return;
    var dia = claveDia(r.fechaMs), elegido = '';
    for (var k = 0; k < pares.length; k++) {
      if (pares[k].dia <= dia) elegido = pares[k].idAscenso; else break;
    }
    if (elegido) out.push({ indice: i, parId: elegido });
  });
  return out;
}

/**
 * _verificarCambioRangoDesdeRegistros_(registros, claveDia) — función pura (se prueba en Node, sin hojas).
 * Compara, con lo que ya está escrito en Historial_A/D, las propuestas de la corrida más reciente (las mismas que usan los documentos de Cambio de rango, ver _corridaCambioRangoDesdeRegistros_()) con lo realmente aplicado:
 *  - aplicadas: propuestas de la corrida con Estado de propuesta «Realizado».
 *  - pendientes: propuestas de la corrida todavía «Planificado» (falta aplicarlas). Desde el 28-oct-2026 todas se marcan «Realizado» solas al verificar, también Expulsión, Elegible Admin y Ascenso de clan
 *    (_decidirPropuestaCRRealizada_()). `confirmaManual` (true en las que no tienen Rango ni Rango 2) se conserva por compatibilidad, pero la web ya no lo usa: no significa que haya que marcarlas a mano.
 *  - excepcionales: cambios reales (Ascenso, Degradación, Expulsión o Ascenso de clan, sin Estado de propuesta) con Fecha desde el día de la corrida; son los que no coincidieron con ninguna propuesta pendiente. Si la cuenta tenía otra propuesta
 *    en la corrida, el motivo lo dice; si no tenía ninguna, la evaluación de la corrida no la dio por calificada para ese cambio.
 * No vuelve a evaluar los requisitos: usa lo que quedó registrado cuando se generaron las propuestas. Devuelve { hayCorrida, diaTxt, temporada, semana, dia, propuestasN, aplicadas, pendientes, excepcionales }; cada elemento trae
 * { tag, nombre, clan, tipo, rango, rango2, fechaTxt } y los excepcionales además `motivo`, los pendientes `confirmaManual`.
 */
function _verificarCambioRangoDesdeRegistros_(registros, claveDia, opciones) {
  opciones = opciones || {};
  var parId = String(opciones.parId || '').trim();
  // Sin par pedido: el par de la propuesta más reciente que tenga uno; si ninguna lo tiene, la corrida por día de siempre.
  if (!parId) {
    var masReciente = null;
    (registros || []).forEach(function (r) {
      if (!r.parId || !isFinite(r.fechaMs) || (r.estadoProp !== 'Planificado' && r.estadoProp !== 'Realizado')) return;
      if (!masReciente || r.fechaMs > masReciente.fechaMs) masReciente = r;
    });
    if (masReciente) parId = masReciente.parId;
  }
  var corrida;
  if (parId) {
    corrida = _corridaDePar_(registros, parId, claveDia);
  } else {
    corrida = _corridaCambioRangoDesdeRegistros_(registros, null, claveDia);
  }
  var res = {
    parId: parId, hayCorrida: corrida.hayCorrida, diaTxt: corrida.diaTxt, temporada: corrida.temporada, semana: corrida.semana, dia: corrida.dia,
    propuestasN: corrida.total, aplicadas: [], pendientes: [], excepcionales: []
  };
  if (!corrida.hayCorrida) return res;

  var diaCorrida = corrida.diaTxt.split('/').reverse().join('-'); // 'aaaa-mm-dd'
  function item(r, dia) {
    return { tag: r.tag, nombre: r.nombre, clan: r.clan, clanTag: r.clanTag || '', tipo: r.tipo, rango: r.rango, rango2: r.rango2, comentario: r.comentario || '', fechaTxt: dia.split('-').reverse().join('/') }; // 6-nov-2026 (tanda 7b-1): clanTag aditivo, para buscar el Min_G por Tag
  }
  function describir(x) {
    return x.tipo + ((x.rango && x.rango2) ? ' de ' + x.rango + ' a ' + x.rango2 : '');
  }

  var propuestasPorTag = {};
  var reales = [];
  (registros || []).forEach(function (r) {
    if (!isFinite(r.fechaMs)) return;
    var dia = claveDia(r.fechaMs);
    if (dia < ((opciones.desdeDia && opciones.desdeDia < diaCorrida) ? opciones.desdeDia : diaCorrida)) return; // §PF696
    if (opciones.hastaDia && dia >= opciones.hastaDia) return; // PF286: cambios de la corrida siguiente
    var esDeLaCorrida = parId ? (r.parId === parId) : (dia === diaCorrida);
    if ((r.estadoProp === 'Planificado' || r.estadoProp === 'Realizado') && esDeLaCorrida) {
      var it = item(r, dia);
      if (r.estadoProp === 'Realizado') {
        res.aplicadas.push(it);
      } else {
        it.confirmaManual = !(r.rango && r.rango2);
        res.pendientes.push(it);
      }
      if (r.tag) (propuestasPorTag[r.tag] = propuestasPorTag[r.tag] || []).push(it);
    } else if (!r.estadoProp && CR_TIPOS_CAMBIO_REAL_[r.tipo]) {
      reales.push({ r: r, dia: dia });
    }
  });

  reales.forEach(function (x) {
    var it = item(x.r, x.dia);
    var propias = x.r.tag ? propuestasPorTag[x.r.tag] : null;
    if (propias && propias.length) {
      it.motivo = 'Se aplicó ' + describir(it) + ', pero la propuesta de la corrida para esta cuenta era ' +
        propias.map(describir).join(' o ') + '.';
    } else {
      it.motivo = 'No tenía propuesta en la corrida: la evaluación no la dio por calificada para este cambio.';
      it.sinPropuesta = true; // PF286: _explicarExcepcionalesCR_() solo explica estos
    }
    res.excepcionales.push(it);
  });
  return res;
}
