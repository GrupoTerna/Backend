// ==============================================================================
// 62_Justificaciones.gs
// Hoja «Justificaciones»: faltas de guerra por día (para justificar o marcar incumplimiento) y permisos internos de «no dejar celular».
// [→ Contexto_Base_Web.md §PF700]
// ==============================================================================

// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Detectar las faltas y actualizar la hoja
//  Parte 2 — Funciones que no se corren a mano
//    - Crear la hoja, respaldarla y restaurarla
//    - Detección de faltas
//    - Efecto de un día justificado y permiso de «no dejar celular»
//    - Decisiones (edición en la hoja y desde la web)
//    - Panel web (lectura y escritura)

// Columnas (1-based) de la hoja «Justificaciones».
var JU = {
  NUMERO: 1, TIPO: 2, TAG: 3, NOMBRE: 4, CLAN: 5, CLAN_TAG: 6, TEMPORADA: 7, SEMANA: 8, DIA: 9, FECHA: 10,
  ATAQUES: 11, DECISION: 12, MOTIVO: 13, DECIDIDO_POR: 14, FECHA_DECISION: 15
};
var JU_TOTAL_COLS = 15;
var JU_HEADERS = ['N°', 'Tipo', 'Tag', 'Nombre', 'Clan', 'Clan_Tag', 'Temporada', 'Semana', 'Día', 'Fecha', 'Ataques', 'Decisión', 'Motivo', 'Decidido_Por', 'Fecha_Decisión'];
var JU_TIPO_FALTA = 'Falta';
var JU_TIPO_CELULAR = 'Sin celular';
var JU_SIN_REVISAR = 'Sin revisar';
var JU_INCUMPLIMIENTO = 'Incumplimiento';
var JU_JUSTIFICADO = 'Justificado';
var JU_DECISIONES = [JU_SIN_REVISAR, JU_INCUMPLIMIENTO, JU_JUSTIFICADO];
var JU_DIAS = ['Jueves', 'Viernes', 'Sábado', 'Domingo'];
var JU_SIN_REGISTRO = 'Sin registro';
var JU_CSV = 'Backup_Justificaciones.csv';

// Memo por ejecución de lo que la hoja ya decidió; null = sin leer. Se vacía cada vez que este archivo escribe la hoja.
var _JU_MEMO_ = null;

// =============================================================================
// PARTE 1 — FUNCIONES QUE SE CORREN A MANO
// =============================================================================

// ----- Detectar las faltas y actualizar la hoja -----

/**
 * actualizarJustificaciones() — proyecto Base, archivo 62_Justificaciones.gs. También es un paso de runAll() y runUpdate().
 * Agrega las faltas de la temporada actual y de la anterior como «Sin revisar» y retira las «Sin revisar» que dejaron de ser falta.
 * Nunca cambia ni borra una fila que ya tenga una decisión.
 */
function actualizarJustificaciones() {
  var ss = _getSs();
  var sh = _setupJustificaciones(ss);
  var ctxReal = _getCtx();
  var temporada = Number(ctxReal.temporada);
  if (!isFinite(temporada) || temporada < 1) { Logger.log('[Justificaciones] Sin temporada vigente; no se hace nada.'); return; }

  var activos = _juActivosTerna_(ss);
  var nombresClan = {};
  try { nombresClan = _mapaNombresClanTerna_(CFG.TERNA_TAGS.slice()); } catch (e) { nombresClan = {}; }

  var detectadas = [];
  var evaluadas = {}; // temporadas que sí se pudieron leer: solo en ellas se retiran filas «Sin revisar»
  [temporada, temporada - 1].forEach(function (t) {
    if (t < 1) return;
    var ctxT = _clonarCtxParaTemporada(ctxReal, t);
    var mapa = _getDatosGuerraParaControl(ctxT, ctxReal.temporada);
    var filas = _getFilasGuerraTemporadaParaControl_(ctxT, ctxReal.temporada);
    if (!filas || !filas.length || !mapa || !Object.keys(mapa).length) return;
    evaluadas[String(t)] = true;
    var info = _juInfoPorTagYDia_(filas, t);
    var hasta = (t === temporada) ? Number(ctxReal.periodIndex) : 35; // el día en curso aún no es falta
    var faltas = _juDetectarFaltas_(mapa, info, hasta, function (clanTag, pIdx) {
      return _pIdxPuedeSerDiaOpcional_(pIdx) && _clanYaCruzoMetaEnPeriodo(clanTag, pIdx, String(t), t === temporada);
    });
    faltas.forEach(function (f) {
      if (!activos[f.tag] || CFG.TERNA_TAGS.indexOf(f.clanTag) < 0) return;
      f.temporada = t;
      detectadas.push(f);
    });
  });

  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) { Logger.log('[Justificaciones] Hoja ocupada; se reintenta en la próxima corrida.'); return; }
  try {
    var actuales = _juLeerFilas_(sh);
    var porClave = {};
    actuales.forEach(function (r) { porClave[_juClave_(r)] = r; });
    var vigentes = {};
    var nuevas = 0;
    detectadas.forEach(function (f) {
      var fila = new Array(JU_TOTAL_COLS);
      for (var i = 0; i < JU_TOTAL_COLS; i++) fila[i] = '';
      fila[JU.TIPO - 1] = JU_TIPO_FALTA;
      fila[JU.TAG - 1] = f.tag;
      fila[JU.NOMBRE - 1] = f.nombre || (activos[f.tag] && activos[f.tag].nombre) || '';
      fila[JU.CLAN - 1] = nombresClan[f.clanTag] || ''; // clan-por-nombre-ok: solo texto de pantalla
      fila[JU.CLAN_TAG - 1] = f.clanTag;
      fila[JU.TEMPORADA - 1] = f.temporada;
      fila[JU.SEMANA - 1] = f.sIdx + 1;
      fila[JU.DIA - 1] = JU_DIAS[f.d];
      fila[JU.FECHA - 1] = _juFechaDelDia_(f.temporada, f.sIdx, f.d);
      fila[JU.ATAQUES - 1] = (f.ataques === null) ? JU_SIN_REGISTRO : f.ataques;
      fila[JU.DECISION - 1] = JU_SIN_REVISAR;
      var clave = _juClave_(fila);
      vigentes[clave] = true;
      var previa = porClave[clave];
      if (!previa) { porClave[clave] = fila; actuales.push(fila); nuevas++; return; }
      if (!_juEstaDecidida_(previa)) previa[JU.ATAQUES - 1] = fila[JU.ATAQUES - 1];
    });
    var retiradas = 0;
    var salida = actuales.filter(function (r) {
      var sobra = String(r[JU.TIPO - 1]) === JU_TIPO_FALTA && !_juEstaDecidida_(r) && !String(r[JU.MOTIVO - 1] || '').trim() &&
        evaluadas[String(r[JU.TEMPORADA - 1])] && activos[String(r[JU.TAG - 1]).trim()] && !vigentes[_juClave_(r)];
      if (sobra) retiradas++;
      return !sobra;
    });
    _juEscribirFilas_(sh, salida);
    Logger.log('[Justificaciones] ' + nuevas + ' falta(s) nueva(s), ' + retiradas + ' retirada(s), ' + salida.length + ' fila(s) en la hoja.');
  } finally {
    lock.releaseLock();
  }
  respaldarJustificacionesCSV();
}

// =============================================================================
// PARTE 2 — FUNCIONES QUE NO SE CORREN A MANO
// =============================================================================

// ----- Crear la hoja, respaldarla y restaurarla -----

function _setupJustificaciones(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.JUSTIFICACIONES);
  _juMigrarColumnaNumero_(sh);
  sh.getRange(1, 1, 1, JU_TOTAL_COLS).setValues([JU_HEADERS]);
  applyHeaderStyle(sh, JU_TOTAL_COLS);
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, JU_TOTAL_COLS).setNotes([[
    'Número de fila. Lo llena el sistema.',
    '«Falta»: un día de guerra sin los 4 ataques. «Sin celular»: permiso interno para no pedirle el celular (basta escribir Tipo, Tag y Decisión «Justificado»).',
    'Tag de la cuenta. En una fila escrita a mano es obligatorio.',
    'Nombre de la cuenta. Lo llena el sistema.',
    'Clan de ese día (solo para leer). Lo llena el sistema.',
    'Tag del clan de ese día. Lo llena el sistema; no lo edites.',
    'Temporada de la falta. Con Tag, Semana y Día identifica la fila: no lo edites.',
    'Semana de la temporada (1 a 5). No la edites.',
    'Día de guerra (jueves a domingo). No lo edites.',
    'Fecha de ese día. La llena el sistema.',
    'Ataques hechos ese día. «Sin registro»: no estaba en el clan al tomar los datos de ese día.',
    '«Justificado» vuelve opcional SOLO ese día (no se exigen sus ataques ni sus medallas). Para deshacer, pon «Sin revisar»; no borres la fila.',
    'Texto libre. Es interno: no se muestra a los miembros.',
    'Quién decidió: «Hoja» o el nombre del administrador de la web. Lo llena el sistema.',
    'Cuándo se decidió. Lo llena el sistema.'
  ].map(function (t) { return NOTA_COLUMNA_PREFIJO_ + t; })]);
  var n = Math.max(sh.getMaxRows() - 1, 1);
  sh.getRange(2, JU.DECISION, n, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(JU_DECISIONES, true).setAllowInvalid(false).build());
  sh.getRange(2, JU.TIPO, n, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList([JU_TIPO_FALTA, JU_TIPO_CELULAR], true).setAllowInvalid(false).build());
  _juAsegurarFiltro_(sh);
  return sh;
}

/**
 * Hoja creada antes de la columna «N°» (empezaba en «Tipo»): se inserta a la izquierda y se numera, sin mover los datos entre sí. true si la insertó.
 * Sheets le copia a la columna nueva el desplegable de «Tipo»: se quita siempre que esté, también en una hoja ya migrada.
 */
function _juMigrarColumnaNumero_(sh) {
  var migrar = String(sh.getRange(1, 1).getValue()).trim() === 'Tipo';
  if (migrar) {
    sh.insertColumnBefore(1);
    sh.getRange(1, JU.NUMERO).setValue(JU_HEADERS[0]);
  }
  if (migrar || sh.getRange(2, JU.NUMERO).getDataValidation()) {
    sh.getRange(1, JU.NUMERO, sh.getMaxRows(), 1).clearDataValidations();
  }
  var n = sh.getLastRow() - 1;
  if (migrar && n > 0) {
    var numeros = [];
    for (var i = 1; i <= n; i++) numeros.push([i]);
    sh.getRange(2, JU.NUMERO, n, 1).setValues(numeros);
    applyBorderCenter(sh.getRange(2, JU.NUMERO, n, 1));
  }
  if (migrar) _juAsegurarFiltro_(sh);
  return migrar;
}

/** Filtro en los encabezados. Solo se rehace si falta o no cubre toda la hoja, para no borrar lo que alguien tenga filtrado. */
function _juAsegurarFiltro_(sh) {
  var filtro = sh.getFilter();
  if (filtro) {
    var r = filtro.getRange();
    if (r.getRow() === 1 && r.getColumn() === 1 && r.getNumColumns() === JU_TOTAL_COLS && r.getNumRows() === sh.getMaxRows()) return;
    filtro.remove();
  }
  sh.getRange(1, 1, sh.getMaxRows(), JU_TOTAL_COLS).createFilter();
}

/** Respalda la hoja en Drive. No pisa el CSV si en la hoja falta alguna fila que el CSV tiene decidida (hoja recién demolida o fila borrada). */
function respaldarJustificacionesCSV() {
  var sh = _getSs().getSheetByName(CFG.SHEETS.JUSTIFICACIONES);
  if (!sh) return;
  var filas = _juLeerFilas_(sh);
  var enHoja = {};
  filas.forEach(function (r) { enHoja[_juClave_(r)] = true; });
  var perdidas = _juLeerCsv_().filter(function (r) { return _juEstaDecidida_(r) && !enHoja[_juClave_(r)]; });
  if (perdidas.length) {
    Logger.log('[ALERTA PROTECCIÓN] SKIP sobreescritura de ' + JU_CSV + ': en la hoja faltan ' + perdidas.length + ' fila(s) que el CSV tiene decididas. No se guardó.');
    return;
  }
  var valores = [JU_HEADERS].concat(filas.map(function (r) {
    return r.map(function (v, i) { return (v instanceof Date) ? Utilities.formatDate(v, 'America/Lima', i === JU.FECHA - 1 ? 'dd/MM/yyyy' : 'dd/MM/yyyy HH:mm') : v; });
  }));
  _saveCSVToDrive(JU_CSV, _encodeCSV(valores));
  Logger.log('[Backup] ' + JU_CSV + ' sincronizado (' + filas.length + ' filas de dato).');
}

/** Paso de runAll() tras demoler: si la hoja está vacía, la rellena desde el CSV. */
function importarJustificacionesDesdeCSV() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.JUSTIFICACIONES) || _setupJustificaciones(ss);
  if (sh.getLastRow() >= 2) { Logger.log('[Justificaciones] La hoja ya tiene datos; se omite el import desde CSV.'); return; }
  var filas = _juLeerCsv_();
  if (!filas.length) { Logger.log('[Justificaciones] No hay ' + JU_CSV + ' para restaurar.'); return; }
  _juEscribirFilas_(sh, filas);
  Logger.log('[Justificaciones] Restaurada desde CSV: ' + filas.length + ' fila(s).');
}

/** Filas del CSV en el orden de columnas de JU (por encabezado), con las fechas convertidas. */
function _juLeerCsv_() {
  var csv = _loadCSVFromDrive(JU_CSV);
  if (!csv) return [];
  var p = _parseCSV(csv);
  if (p.length < 2) return [];
  var idx = JU_HEADERS.map(function (h) { return p[0].indexOf(h); });
  return p.slice(1).map(function (r) {
    var f = idx.map(function (i) { return (i >= 0 && r[i] !== undefined) ? r[i] : ''; });
    [JU.FECHA, JU.FECHA_DECISION].forEach(function (c) {
      var d = f[c - 1] ? _parseSpanishDate(f[c - 1]) : null;
      if (d instanceof Date && !isNaN(d.getTime())) f[c - 1] = d;
    });
    return f;
  });
}

function _juLeerFilas_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  _juMigrarColumnaNumero_(sh);
  return sh.getRange(2, 1, sh.getLastRow() - 1, JU_TOTAL_COLS).getValues()
    .filter(function (r) { return String(r[JU.TAG - 1] || '').trim() !== ''; });
}

/** Escribe todas las filas: primero las faltas (más recientes arriba) y al final los permisos de celular. */
function _juEscribirFilas_(sh, filas) {
  var orden = filas.slice().sort(_juComparar_);
  orden.forEach(function (r, i) { r[JU.NUMERO - 1] = i + 1; });
  if (orden.length > sh.getMaxRows() - 1) sh.insertRowsAfter(sh.getMaxRows(), orden.length - (sh.getMaxRows() - 1) + 20);
  var previas = sh.getLastRow() - 1;
  if (previas > 0) sh.getRange(2, 1, previas, JU_TOTAL_COLS).clearContent();
  if (orden.length) {
    // §PF754: getValues() devuelve sin el apóstrofo el texto que empieza con = + - @; se vuelve a poner para que Sheets no lo tome como fórmula al reescribir.
    var seguras = orden.map(function (r) {
      return r.map(function (v, i) {
        var texto = i === JU.NOMBRE - 1 || i === JU.MOTIVO - 1 || i === JU.DECIDIDO_POR - 1;
        return (texto && typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : v;
      });
    });
    sh.getRange(2, 1, orden.length, JU_TOTAL_COLS).setValues(seguras);
    sh.getRange(2, JU.FECHA, orden.length, 1).setNumberFormat('dd/mm/yyyy');
    sh.getRange(2, JU.FECHA_DECISION, orden.length, 1).setNumberFormat('dd/mm/yyyy hh:mm');
    applyBorderCenter(sh.getRange(2, 1, orden.length, JU_TOTAL_COLS));
  }
  _setupJustificaciones(sh.getParent()); // desplegables hasta la última fila, incluidas las recién insertadas
  _JU_MEMO_ = null;
}

function _juComparar_(a, b) {
  var fa = String(a[JU.TIPO - 1]) === JU_TIPO_CELULAR ? 1 : 0;
  var fb = String(b[JU.TIPO - 1]) === JU_TIPO_CELULAR ? 1 : 0;
  if (fa !== fb) return fa - fb;
  return (Number(b[JU.TEMPORADA - 1]) || 0) - (Number(a[JU.TEMPORADA - 1]) || 0) ||
    (Number(b[JU.SEMANA - 1]) || 0) - (Number(a[JU.SEMANA - 1]) || 0) ||
    JU_DIAS.indexOf(String(b[JU.DIA - 1])) - JU_DIAS.indexOf(String(a[JU.DIA - 1])) ||
    CFG.TERNA_TAGS.indexOf(String(a[JU.CLAN_TAG - 1])) - CFG.TERNA_TAGS.indexOf(String(b[JU.CLAN_TAG - 1])) ||
    String(a[JU.NOMBRE - 1]).localeCompare(String(b[JU.NOMBRE - 1]));
}

// ----- Detección de faltas -----

function _juClave_(r) {
  var tag = String(r[JU.TAG - 1] || '').trim().toUpperCase();
  if (String(r[JU.TIPO - 1]) === JU_TIPO_CELULAR) return JU_TIPO_CELULAR + '|' + tag;
  return JU_TIPO_FALTA + '|' + tag + '|' + Number(r[JU.TEMPORADA - 1]) + '|' + Number(r[JU.SEMANA - 1]) + '|' + String(r[JU.DIA - 1]).trim();
}

function _juEstaDecidida_(r) {
  var d = String(r[JU.DECISION - 1] || '').trim();
  return d === JU_INCUMPLIMIENTO || d === JU_JUSTIFICADO;
}

/** { tag: { nombre, clanTag } } de las cuentas activas en un clan Terna según el Directorio. */
function _juActivosTerna_(ss) {
  var res = {};
  var sh = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (!sh || sh.getLastRow() < 2) return res;
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, DIR_SHEET_COLS).getValues();
  for (var i = 0; i < data.length; i++) {
    var tag = String(data[i][IC.TAG - 1] || '').trim();
    var clanTag = String(data[i][IC.CLAN_TAG - 1] || '').trim();
    if (!tag || String(data[i][IC.ESTADO - 1]) !== 'Activo' || CFG.TERNA_TAGS.indexOf(clanTag) < 0) continue;
    // §PF735: tieneContacto = ya dejó celular o usuario de WhatsApp (mismo criterio que _obtenerCelularPorTag(), 30_Mensajes.gs); a esa cuenta no hace falta darle el permiso.
    var tieneContacto = String(data[i][IC.CELULAR - 1] || '').trim() !== '' || !!_limpiarUsuarioWsp_(data[i][IC.USUARIO_WSP - 1]);
    res[tag] = { nombre: String(data[i][IC.NOMBRE - 1]), clanTag: clanTag, tieneContacto: tieneContacto };
  }
  return res;
}

/** { tag: { periodIndex: { clanTag, nombre } } } desde las filas crudas de Guerra de una temporada. */
function _juInfoPorTagYDia_(filas, temporada) {
  var info = {};
  var cache = {};
  for (var i = 0; i < filas.length; i++) {
    var f = filas[i];
    if (String(f[GC.TEMPORADA - 1] || '') !== String(temporada)) continue;
    var tag = String(f[GC.TAG - 1] || '').trim();
    var pIdx = Number(f[GC.PERIOD_IDX - 1]);
    if (!tag || !esDiaGuerraIdx(pIdx)) continue;
    if (!info[tag]) info[tag] = {};
    info[tag][pIdx] = { clanTag: _clanTagDeFilaGuerraControl_(f, cache), nombre: String(f[GC.NOMBRE - 1] || '') };
  }
  return info;
}

/**
 * _juDetectarFaltas_(mapa, info, hasta, esOpcionalSinFila) — función pura.
 * mapa: { tag: { sIdx: { dia_0..dia_3: { ataques, opcional, justificado, soloReconstruido } } } }. info: ver _juInfoPorTagYDia_().
 * hasta: solo cuentan los días con periodIndex menor. esOpcionalSinFila(clanTag, pIdx): ¿era opcional para el clan un día sin fila?
 * Falta = día no opcional con menos de 4 ataques. También el día sin fila de quien tiene filas antes y después (a lo más 4 días de guerra
 * de distancia): salió del clan y volvió. No hay faltas en una semana con los 16 ataques hechos.
 * Devuelve [{ tag, nombre, clanTag, sIdx, d, ataques (null = sin fila) }].
 */
function _juDetectarFaltas_(mapa, info, hasta, esOpcionalSinFila) {
  var conDatos = {};
  Object.keys(mapa).forEach(function (tag) {
    Object.keys(mapa[tag]).forEach(function (s) {
      for (var d = 0; d < 4; d++) {
        var dd = mapa[tag][s]['dia_' + d];
        if (dd && !dd.sinFila) conDatos[Number(s) * 4 + d] = true;
      }
    });
  });
  var salida = [];
  Object.keys(mapa).forEach(function (tag) {
    var dias = {}; // índice de día de guerra (0 a 19) -> dato
    Object.keys(mapa[tag]).forEach(function (s) {
      for (var d = 0; d < 4; d++) {
        var dd = mapa[tag][s]['dia_' + d];
        if (dd && !dd.sinFila) dias[Number(s) * 4 + d] = dd;
      }
    });
    for (var g = 0; g < 20; g++) {
      var sIdx = Math.floor(g / 4), d = g % 4, pIdx = sIdx * 7 + 3 + d;
      if (pIdx >= hasta || !conDatos[g]) continue;
      var semana = mapa[tag][sIdx];
      if (semana && _juAtaquesDeSemana_(semana) >= 16) continue;
      var dia = dias[g];
      if (dia) {
        if (dia.opcional && !dia.justificado) continue;
        var atq = Number(dia.ataques) || 0;
        if (atq >= 4 || (dia.soloReconstruido && atq === 0)) continue;
        var inf = info[tag] && info[tag][pIdx];
        if (!inf) continue;
        salida.push({ tag: tag, nombre: inf.nombre, clanTag: inf.clanTag, sIdx: sIdx, d: d, ataques: atq });
      } else {
        var antes = null, despues = false;
        for (var k = 1; k <= 4; k++) {
          if (antes === null && dias[g - k]) antes = g - k;
          if (dias[g + k]) despues = true;
        }
        if (antes === null || !despues) continue;
        var infA = info[tag] && info[tag][Math.floor(antes / 4) * 7 + 3 + (antes % 4)];
        if (!infA || esOpcionalSinFila(infA.clanTag, pIdx)) continue;
        salida.push({ tag: tag, nombre: infA.nombre, clanTag: infA.clanTag, sIdx: sIdx, d: d, ataques: null });
      }
    }
  });
  return salida;
}

/** Ataques de una semana: el mayor contador acumulado visto o, si no hay, la suma de los días. */
function _juAtaquesDeSemana_(semana) {
  var acum = 0, suma = 0;
  for (var d = 0; d < 4; d++) {
    var dd = semana['dia_' + d];
    if (!dd) continue;
    suma += Number(dd.ataques) || 0;
    acum = Math.max(acum, Number(dd.ataquesAcum) || 0);
  }
  return Math.max(acum, suma);
}

function _juFechaDelDia_(temporada, sIdx, d) {
  try {
    var r = _getRangoFechasSemana(temporada, sIdx);
    if (!r) return '';
    var f = new Date(r.inicio.getTime());
    f.setDate(f.getDate() + 3 + d);
    return f;
  } catch (e) {
    return '';
  }
}

// ----- Efecto de un día justificado y permiso de «no dejar celular» -----

/** { dias: { temporada: { tag: [ { sIdx, d, clanTag } ] } }, sinCelular: { TAG: true } }. Ante cualquier error devuelve vacío. */
function _juDecisiones_() {
  if (_JU_MEMO_) return _JU_MEMO_;
  var res = { dias: {}, sinCelular: {} };
  try {
    var sh = _getSs().getSheetByName(CFG.SHEETS.JUSTIFICACIONES);
    var filas = (sh && sh.getLastRow() >= 2) ? _juLeerFilas_(sh) : _juLeerCsv_();
    res = _juIndexarDecisiones_(filas);
  } catch (e) {
    Logger.log('[Justificaciones] No se pudieron leer las decisiones: ' + e.message);
  }
  _JU_MEMO_ = res;
  return res;
}

/** Función pura: índice de las filas «Justificado». */
function _juIndexarDecisiones_(filas) {
  var res = { dias: {}, sinCelular: {} };
  filas.forEach(function (r) {
    if (String(r[JU.DECISION - 1] || '').trim() !== JU_JUSTIFICADO) return;
    var tag = String(r[JU.TAG - 1] || '').trim().toUpperCase();
    if (!tag) return;
    if (String(r[JU.TIPO - 1]) === JU_TIPO_CELULAR) { res.sinCelular[tag] = true; return; }
    var t = String(Number(r[JU.TEMPORADA - 1]));
    var sIdx = Number(r[JU.SEMANA - 1]) - 1;
    var d = JU_DIAS.indexOf(String(r[JU.DIA - 1] || '').trim());
    if (!(sIdx >= 0) || d < 0) return;
    if (!res.dias[t]) res.dias[t] = {};
    if (!res.dias[t][tag]) res.dias[t][tag] = [];
    res.dias[t][tag].push({ sIdx: sIdx, d: d, clanTag: String(r[JU.CLAN_TAG - 1] || '').trim().toUpperCase() });
  });
  return res;
}

/**
 * _juAplicarJustificados_(mapa, temporada, clanTag) — marca como opcional SOLO cada día justificado del mapa de guerra.
 * Un día sin fila se agrega en cero (marcado «sinFila») si el jugador tiene datos esa semana. clanTag (opcional): el mapa es de un solo clan.
 */
function _juAplicarJustificados_(mapa, temporada, clanTag, cruceEvaluado) {
  var deTemporada = _juDecisiones_().dias[String(Number(temporada))];
  if (!deTemporada) return mapa;
  Object.keys(mapa).forEach(function (tag) {
    (deTemporada[String(tag).toUpperCase()] || []).forEach(function (j) {
      var semana = mapa[tag][j.sIdx];
      if (!semana) return;
      var clave = 'dia_' + j.d;
      if (!semana[clave]) {
        if (clanTag && j.clanTag !== String(clanTag).toUpperCase()) return;
        semana[clave] = { ataques: 0, ataquesAcum: 0, fameAcum: 0, barcos: 0, puntaje: 0, sinFila: true };
      }
      // §PF696: en el domingo, lo atacado en un clan que no había cruzado la meta cuenta. Solo si el cruce se evaluó en esta lectura.
      if (cruceEvaluado && j.d === 3) {
        var dia = semana[clave];
        if (!dia.opcional) { dia.ataquesOpc = 0; dia.puntajeOpc = 0; }
        dia.justificadoCuenta = true;
      }
      semana[clave].opcional = true;
      semana[clave].justificado = true;
    });
  });
  return mapa;
}

/** true si ese día de guerra de la cuenta está «Justificado». El tag puede venir con o sin '#'. */
function _juEsJustificado_(tag, temporada, pIdx) {
  var t = '#' + String(tag || '').replace(/#/g, '').trim().toUpperCase();
  var lista = (_juDecisiones_().dias[String(Number(temporada))] || {})[t] || [];
  var sIdx = Math.floor(Number(pIdx) / 7), d = (Number(pIdx) % 7) - 3;
  return lista.some(function (j) { return j.sIdx === sIdx && j.d === d; });
}

/** true si la cuenta tiene el permiso interno de no dejar celular. */
function _juNoPedirCelular_(tag) {
  return !!_juDecisiones_().sinCelular[String(tag || '').trim().toUpperCase()];
}

// ----- Decisiones (edición en la hoja y desde la web) -----

/** La llama onEditTrigger(): sella quién y cuándo, completa las filas escritas a mano y respalda. */
function _juAlEditarHoja_(sh, range) {
  // §PF760 (H-020): mismo candado de documento que las otras escrituras de la hoja. Si está ocupado, se sigue igual para no perder el sello.
  var lock = LockService.getDocumentLock();
  var conCandado = lock.tryLock(20000);
  if (!conCandado) Logger.log('[Justificaciones] Hoja ocupada; la edición manual se procesa sin candado.');
  try {
    var corrimiento = _juMigrarColumnaNumero_(sh) ? 1 : 0; // la edición llegó con las columnas de antes
    var col1 = range.getColumn() + corrimiento, col2 = col1 + range.getNumColumns() - 1;
    if (col1 > JU.MOTIVO) return;
    var desde = Math.max(2, range.getRow()), hasta = range.getRow() + range.getNumRows() - 1;
    if (hasta < desde) return;
    var filas = sh.getRange(desde, 1, hasta - desde + 1, JU_TOTAL_COLS).getValues();
    var activos = null;
    for (var i = 0; i < filas.length; i++) {
      var r = filas[i];
      var tag = String(r[JU.TAG - 1] || '').trim().toUpperCase();
      if (!tag) continue;
      if (r[JU.NUMERO - 1] === '') sh.getRange(desde + i, JU.NUMERO).setValue(desde + i - 1);
      if (tag.charAt(0) !== '#') tag = '#' + tag;
      if (tag !== r[JU.TAG - 1]) sh.getRange(desde + i, JU.TAG).setValue(tag);
      if (!String(r[JU.NOMBRE - 1] || '').trim()) {
        activos = activos || _juActivosTerna_(sh.getParent());
        if (activos[tag]) sh.getRange(desde + i, JU.NOMBRE, 1, 3).setValues([[activos[tag].nombre, _juNombreClan_(activos[tag].clanTag), activos[tag].clanTag]]);
      }
      if (col2 >= JU.DECISION) sh.getRange(desde + i, JU.DECIDIDO_POR, 1, 2).setValues([['Hoja', new Date()]]);
    }
  } finally {
    if (conCandado) lock.releaseLock();
  }
  _JU_MEMO_ = null;
  respaldarJustificacionesCSV();
}

function _juNombreClan_(clanTag) {
  try { return _mapaNombresClanTerna_(CFG.TERNA_TAGS.slice())[clanTag] || ''; } catch (e) { return ''; }
}

// ----- Panel web (lectura y escritura) -----

/** { admin } si la sesión es válida y tiene la función; si no, { ok:false, error }. */
function _juAdminAutorizado_(token) {
  var sinSesion = { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!_webAuthValidar(token)) return sinSesion;
  var admin = _webAuthObtenerAdmin(token);
  if (!admin) return sinSesion;
  var fresco = _webBuscarAdminPorCelular(admin.celular);
  if (!fresco || !_webAdminTieneFuncion(fresco.funciones, WEB_FUNCION_JUSTIFICACIONES)) {
    return { ok: false, error: 'No tienes permiso para otorgar permisos o justificaciones.' };
  }
  return { admin: fresco };
}

/**
 * _webAdminFaltas(token, params) — params.temporada (opcional; por defecto la más reciente con faltas).
 * params.soloPermisos === '1' (§PF737, aditivo): no arma las faltas (`faltas` sale vacío); lo usa la tarjeta «No pedir celular» de la web, que ya no comparte carga con «Faltas».
 * Devuelve { ok, temporada, temporadas, clanes: [{ tag, nombre }], faltas: [...], miembros: [{ tag, nombre, clanTag, sinCelular, motivo, tieneContacto }] }.
 * Solo cuentas activas en un clan Terna.
 */
function _webAdminFaltas(token, params) {
  var aut = _juAdminAutorizado_(token);
  if (!aut.admin) return aut;
  var ss = _getSs();
  var filas = _juLeerFilas_(ss.getSheetByName(CFG.SHEETS.JUSTIFICACIONES));
  var activos = _juActivosTerna_(ss);
  var temporadas = {};
  filas.forEach(function (r) { if (String(r[JU.TIPO - 1]) === JU_TIPO_FALTA) temporadas[Number(r[JU.TEMPORADA - 1])] = true; });
  var lista = Object.keys(temporadas).map(Number).sort(function (a, b) { return b - a; });
  var temporada = Number(params && params.temporada) || lista[0] || 0;
  var permisos = {};
  var faltas = [];
  var soloPermisos = !!params && String(params.soloPermisos) === '1'; // §PF737
  filas.forEach(function (r) {
    var tag = String(r[JU.TAG - 1]).trim();
    if (String(r[JU.TIPO - 1]) === JU_TIPO_CELULAR) {
      if (String(r[JU.DECISION - 1]) === JU_JUSTIFICADO) permisos[tag] = String(r[JU.MOTIVO - 1] || '');
      return;
    }
    if (soloPermisos || Number(r[JU.TEMPORADA - 1]) !== temporada || !activos[tag]) return;
    var fecha = r[JU.FECHA - 1];
    faltas.push({
      tag: tag, nombre: String(r[JU.NOMBRE - 1]), clanTag: String(r[JU.CLAN_TAG - 1]), temporada: temporada,
      semana: Number(r[JU.SEMANA - 1]), dia: String(r[JU.DIA - 1]),
      fecha: (fecha instanceof Date) ? Utilities.formatDate(fecha, 'America/Lima', 'dd/MM/yyyy') : String(fecha || ''),
      ataques: r[JU.ATAQUES - 1] === JU_SIN_REGISTRO ? null : Number(r[JU.ATAQUES - 1]),
      decision: String(r[JU.DECISION - 1] || JU_SIN_REVISAR), motivo: String(r[JU.MOTIVO - 1] || ''),
      decididoPor: String(r[JU.DECIDIDO_POR - 1] || '')
    });
  });
  var nombresClan = {};
  try { nombresClan = _mapaNombresClanTerna_(CFG.TERNA_TAGS.slice()); } catch (e) { nombresClan = {}; }
  return {
    ok: true, temporada: temporada, temporadas: lista,
    clanes: CFG.TERNA_TAGS.map(function (t) { return { tag: t, nombre: nombresClan[t] || t }; }),
    faltas: faltas,
    miembros: Object.keys(activos).map(function (t) {
      return { tag: t, nombre: activos[t].nombre, clanTag: activos[t].clanTag, sinCelular: permisos.hasOwnProperty(t), motivo: permisos[t] || '', tieneContacto: !!activos[t].tieneContacto }; // §PF735: aditivo
    })
  };
}

/**
 * _webAdminFaltasDecidir(token, datos)
 * Faltas: datos = { items: [{ tag, temporada, semana, dia }], decision, motivo }.
 * Celular: datos = { tag, sinCelular: true|false, motivo }.
 */
function _webAdminFaltasDecidir(token, datos) {
  var aut = _juAdminAutorizado_(token);
  if (!aut.admin) return aut;
  var autor = String(aut.admin.nombre || aut.admin.id || 'Web');
  var motivo = String((datos && datos.motivo) || '').trim().replace(/\s+/g, ' ');
  if (motivo.length > 200) return { ok: false, error: 'El motivo es muy largo (máximo 200 caracteres).' };
  if (/^[=+\-@]/.test(motivo)) motivo = "'" + motivo; // que Sheets no lo tome como fórmula
  var esCelular = !!datos && typeof datos.sinCelular === 'boolean';
  if (!esCelular && (!datos || !Array.isArray(datos.items) || !datos.items.length || datos.items.length > 100 || JU_DECISIONES.indexOf(datos.decision) < 0)) {
    return { ok: false, error: 'Faltan datos de la decisión.' };
  }

  var ss = _getSs();
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'La hoja está ocupada. Intenta de nuevo en unos segundos.' };
  var cambiadas = 0;
  try {
    var sh = ss.getSheetByName(CFG.SHEETS.JUSTIFICACIONES) || _setupJustificaciones(ss);
    _juMigrarColumnaNumero_(sh);
    var n = sh.getLastRow() - 1;
    var filas = n > 0 ? sh.getRange(2, 1, n, JU_TOTAL_COLS).getValues() : [];
    var porClave = {};
    filas.forEach(function (r, i) { porClave[_juClave_(r)] = i + 2; });
    var sellar = function (fila, decision) {
      sh.getRange(fila, JU.DECISION, 1, 4).setValues([[decision, motivo, autor, new Date()]]);
      cambiadas++;
    };
    if (esCelular) {
      var tag = '#' + String(datos.tag || '').replace(/#/g, '').trim().toUpperCase();
      var activos = _juActivosTerna_(ss);
      var fila = porClave[JU_TIPO_CELULAR + '|' + tag];
      if (!fila) {
        if (!activos[tag]) return { ok: false, error: 'No encontré a ese miembro activo.' };
        if (datos.sinCelular) {
          sh.appendRow([sh.getLastRow(), JU_TIPO_CELULAR, tag, activos[tag].nombre, _juNombreClan_(activos[tag].clanTag), activos[tag].clanTag, '', '', '', '', '', JU_JUSTIFICADO, motivo, autor, new Date()]);
          cambiadas++;
        }
      } else {
        sellar(fila, datos.sinCelular ? JU_JUSTIFICADO : JU_SIN_REVISAR);
      }
    } else {
      datos.items.forEach(function (it) {
        var clave = JU_TIPO_FALTA + '|' + String(it.tag || '').trim().toUpperCase() + '|' + Number(it.temporada) + '|' + Number(it.semana) + '|' + String(it.dia || '').trim();
        if (porClave[clave]) sellar(porClave[clave], datos.decision);
      });
      if (!cambiadas) return { ok: false, error: 'Esa falta ya no está en la hoja. Actualiza la lista.' };
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  _JU_MEMO_ = null;
  respaldarJustificacionesCSV();
  return { ok: true, cambiadas: cambiadas };
}
