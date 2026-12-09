// ==============================================================================
// 02_Setup_Hojas.gs
// Creacion/estructura de todas las hojas del spreadsheet (encabezados, formato base,
// proteccion). Punto de entrada: setupAllSheets().
// ==============================================================================

// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 29-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Crear y preparar todas las hojas
//    - Reparar los bordes de S_Asistencia
//    - Poner las notas de columna en los encabezados de las hojas
//  Parte 2 — Funciones que no se corren a mano
//    - Ayudas generales de las hojas (crear la hoja y su protección)
//    - Hojas de clan, directorio y guerra (en el orden de setupAllSheets)
//    - Hoja Control (grid de métricas)
//    - Hojas de seguimiento (historial, pendientes, calendarios, inactivos, vetados, mensajes)
//    - Torneos, sorteos y cambio de rango: listas, encabezados y filtros
//    - Torneos y sorteos: asistencia, control y resoluciones
//    - Hojas restantes (jugadores, enlaces, alertas, conflictos, grupo verificado)
//    - Notas de columna: texto de cada nota y mecanismo que las escribe sin pisar las puestas a mano
// Dentro de cada tema, en el orden en que se espera ejecutarlas. Al reordenar no se cambió el código de ninguna función.

// Métricas del grid de Control: nombre, ancho TOTAL de columnas (25 de [→ Contexto_Base_Web.md §02B001]
var CONTROL_METRICAS = [
  { nombre: 'Ataques',           ancho: 27, extras: ['Total', '%'] },
  { nombre: 'Puntaje',           ancho: 27, extras: ['Prom', '%'] },
  { nombre: 'Puntaje acumulado', ancho: 25, extras: [] },
  { nombre: 'Barcos',            ancho: 26, extras: ['Total'] }
];

// Índices de columna (1-based) de la hoja "Inactivos" — ver _setupInactivos(). [→ Contexto_Base_Web.md §02B002]
var IC = {
  NUM:1, TAG:2, NOMBRE:3, JUGADOR:4, NOM_MULTI:5, PRESTAMO:6, MULTICUENTA:7,
  CLAN:8, CLAN_TAG:9, RANGO:10, LIDER:11, PREFIJO:12, CELULAR:13, WSP_G:14,
  ETIQUETA:15, PERMISO:16, INICIALES:17, ESTADO:18, ADMIN:19, VETADO:20,
  RAZON:21, FECHA_ING:22, FECHA_LIM:23, VIGENCIA:24,
  INACTIVIDAD:25, ALERTA:26, RANKING:27, RANKING_P:28, COMENTARIO:29,
  USUARIO_WSP:30 // 3-dic-2026 (pedido de la usuaria): usuario de WhatsApp; va AL FINAL de la hoja ya existente, para no mover ninguna columna (como Clan_Tag en Vetados)
};

var INACTIVOS_TOTAL_COLS = 30; // 29 -> 30 con Usuario_Wsp

// Índices de columna (1-based) de la hoja "Players" — ver _setupPlayers(). [→ Contexto_Base_Web.md §02B003]
var PC = {
  NUM:1, TAG:2, NOMBRE:3, NOM_MULTI:4, PRESTAMO:5, CLAN:6, CLAN_TAG:7, RANGO:8,
  ANTIGUEDAD:9, NIVEL:10, NIVEL2:11, COPAS:12, COPAS_MAX:13, ARENA:14, V_GUERRA:15,
  VICTORIAS:16, DERROTAS:17, BATALLAS:18, RACHA:19,
  CL_LIGA:20, CL_TROFEOS:21, CL_RANGO:22,
  VICTORIAS_3C:23, MAX_VIC_DESAFIOS:24, TORNEOS:25, EMOTES:26, BANNERS:27,
  CARTAS_DESAFIOS:28, CARTAS_TORNEOS:29,
  DON_R:30, DON_D:31
};

var PLAYERS_TOTAL_COLS = 31;

// Índices de columna (1-based) de la hoja "Links" — ver _setupLinks(). [→ Contexto_Base_Web.md §02B004]
var LC = {
  NUM:1, TAG:2, NOMBRE:3, NOM_MULTI:4, PRESTAMO:5, CLAN:6, CLAN_TAG:7, RANGO:8,
  WSP:9, ROYALE_API:10, DECK:11, DECK_2:12, CW_STATS:13, RENDER:14
};

var LINKS_TOTAL_COLS = 14;

// Notas de columna (PF286, punto 17 b; 21-nov-2026, pedido de la usuaria): toda nota que escribe el sistema empieza con este prefijo. Una nota de encabezado SIN el prefijo se considera puesta a mano y nunca se reemplaza; ver _aplicarNotasColumnasHoja_().
var NOTA_COLUMNA_PREFIJO_ = '[Sistema] ';

// =============================================================================
// PARTE 1 — FUNCIONES QUE SE CORREN A MANO
// =============================================================================

// ----- Crear y preparar todas las hojas -----

// SECCIÓN 2: FUNCIONES DE SETUP / INTERNAS (sin cambios de orden respecto de [→ Contexto_Base_Web.md §02B005]
function setupAllSheets() {
  var ss = _getSs();
  Logger.log('[Setup] Iniciando setupAllSheets...');

  _setupExtra(ss);
  _setupClan(ss);
  _setupDirectorio(ss);
  _setupGuerra(ss);
  _setupGuerraLogs(ss);
  _setupControl(ss);
  _setupHistorial(ss);
  _setupPendientes(ss);
  _setupCalendario(ss);
  _setupCalendario2(ss);
  _setupComentarios(ss);
  // Las hojas Plantillas y Menú ya no se crean: Plantillas se eliminó en la [→ Contexto_Base_Web.md §02B006]
  _setupInactivos(ss);
  _setupVetados(ss);
  _setupMulticuentas(ss);
  _setupAscensosSheet(ss);
  _setupAdministradores(ss);
  _setupMensajes(ss);
  // FIX (06-ago-2026): Cards y Cards_2 dejan de vivir en el spreadsheet. [→ Contexto_Base_Web.md §02B007]
  _setupIndice(ss);
  _setupTLista(ss);
  _setupSLista(ss);
  // NUEVO (13-sep-2026, pedido del usuario): CR_Lista -- ver _setupCRLista()
  // más abajo en este mismo archivo y CFG.SHEETS.CR_LISTA (01_Config_Global.gs).
  _setupCRLista(ss);
  _setupTAsistencia(ss);
  _setupTControl(ss);
  _setupTResoluciones(ss);
  // NUEVO (09-sep-2026, pedido usuario): estructura de S_Asistencia (ver [→ Contexto_Base_Web.md §02B008]
  _setupSAsistencia(ss);
  _setupPlayers(ss);
  _setupLinks(ss);
  _setupAlertasHistorialGuerra(ss);
  // FASE 6 (punto 6 del documento — Detección de infiltrados/sabotaje, [→ Contexto_Base_Web.md §02B009]
  _setupConflictos(ss);
  // NUEVO (14-sep-2026, pedido del usuario): "Marcar visto en el grupo" [→ Contexto_Base_Web.md §02B010]
  _setupGrupoVerificado(ss);
  // PF700: faltas de guerra por día y permisos internos (62_Justificaciones.gs).
  _setupJustificaciones(ss);

  // 29-nov-2026 (PF591 A.2): notas de columna de todas las hojas que figuran en _definicionNotasColumnas_() (no pisa las puestas a mano).
  aplicarNotasColumnas();

  // NOTA: aplicarFormatoGlobal NO se llama aquí — _runAllImpl la llama después
  // de todas las cargas de datos para evitar hacerlo dos veces (timeout).
  Logger.log('[Setup] setupAllSheets completado.');
}

// ----- Reparar los bordes de S_Asistencia -----

/**
 * PF231: se puede correr sola desde el editor de Apps Script (no recibe parámetros) para corregir los bordes de S_Asistencia sin ejecutar todo el setup.
 */
function repararBordesSAsistencia() {
  var sh = _getSs().getSheetByName(CFG.SHEETS.S_ASISTENCIA);
  if (!sh) { Logger.log('[Setup] repararBordesSAsistencia: no existe la hoja ' + CFG.SHEETS.S_ASISTENCIA); return; }
  _bordesDatosSAsistencia_(sh);
  Logger.log('[Setup] Bordes de S_Asistencia corregidos (' + Math.max(0, sh.getLastRow() - 1) + ' filas, ' + SA_TOTAL_COLS + ' columnas).');
}

// ----- Poner las notas de columna en los encabezados de las hojas -----

/**
 * aplicarNotasColumnas() — proyecto Base, archivo 02_Setup_Hojas.gs. [→ Contexto_Base_Web.md §PF286]
 * Escribe, en el encabezado de cada columna de las hojas que figuran en _definicionNotasColumnas_(), una nota que dice qué es la columna, quién la escribe y si se puede editar. Cubre las hojas que figuran en _definicionNotasColumnas_() (desde el 29-nov-2026, PF591 A.2, todas las que tienen columnas de datos; la lista exacta la da `node \"Consolidados de cambios/verificar_notas_columnas.js\"`). Nuevos, Control, CR_Lista y T_Control tienen los encabezados en la fila 3 y T_Lista y S_Lista en la 2 (ver _filaEncabezadoNotas_()); una hoja ya existente recibe sus notas al correr esta función. Calendario no tiene notas porque es una cuadrícula sin encabezados por columna.
 * Es idempotente y no toca datos. Una nota que ya tenga el encabezado y NO empiece con «[Sistema] » se considera puesta a mano y se conserva; las del sistema se actualizan si cambió el texto. Si el encabezado de una columna no es el esperado, esa columna se omite y queda en el registro.
 * También la llama setupAllSheets() (por _setupAscensosSheet), así que las notas vuelven solas si se recrea la hoja. Se puede correr aparte, sin ejecutar todo el setup.
 */
function aplicarNotasColumnas() {
  var ss = _getSs();
  var defs = _definicionNotasColumnas_();
  Object.keys(defs).forEach(function (nombreHoja) {
    var sh = ss.getSheetByName(nombreHoja);
    if (!sh) { Logger.log('[Notas] No existe la hoja «' + nombreHoja + '»; se omite.'); return; }
    var r = _aplicarNotasColumnasHoja_(sh, defs[nombreHoja], _filaEncabezadoNotas_(nombreHoja));
    Logger.log('[Notas] ' + nombreHoja + ': ' + r.escritas + ' escrita(s), ' + r.iguales + ' ya estaban igual, ' +
      r.conservadas + ' puesta(s) a mano conservada(s), ' + r.omitidas + ' omitida(s) por encabezado distinto.');
  });
}

// =============================================================================
// PARTE 2 — FUNCIONES QUE NO SE CORREN A MANO
// =============================================================================

// ----- Ayudas generales de las hojas (crear la hoja y su protección) -----

/**
 * _getOrCreateSheet(ss, name) [→ Contexto_Base_Web.md §02B011]
 */
function _getOrCreateSheet(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    Logger.log('[Setup] Hoja creada: ' + name);
  }
  return sh;
}

/**
 * _protegerSoloAdvertencia(sh) [→ Contexto_Base_Web.md §02B018]
 */
function _protegerSoloAdvertencia(sh) {
  var DESC = 'AUTO_SOLO_LECTURA';
  var protecciones = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET);
  for (var i = 0; i < protecciones.length; i++) {
    if (protecciones[i].getDescription() === DESC) protecciones[i].remove();
  }
  var p = sh.protect().setWarningOnly(true);
  p.setDescription(DESC);
}

/**
 * _quitarProteccionAdvertencia(sh) [→ Contexto_Base_Web.md §02B019]
 */
function _quitarProteccionAdvertencia(sh) {
  var DESC = 'AUTO_SOLO_LECTURA';
  var protecciones = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET);
  for (var i = 0; i < protecciones.length; i++) {
    if (protecciones[i].getDescription() === DESC) protecciones[i].remove();
  }
}

// ----- Hojas de clan, directorio y guerra (en el orden de setupAllSheets) -----

function _setupExtra(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.EXTRA);
  // Mostrar_T (antes "Mostrar"): SOLO cambio de nombre — mantiene exactamente [→ Contexto_Base_Web.md §02B016]
  var headers = ['Temporada','Semana','Día','Ref','Primer lunes','# Sem','Mostrar_T',
                 'Mostrar_S','Mostrar_D',
                 'Trofeos','Liga','Rangos','Alerta','Categoría','Subcategoría',
                 'Vigente','Visibilidad','Tipo','Edición',
                 'Torneo_Vigente_ID','Sorteo_Vigente_ID',
                 'Ascenso_Vigente_ID','Descenso_Vigente_ID'];
  // Siempre se reescribe la fila 1 (igual que Directorio) para que columnas [→ Contexto_Base_Web.md §02B017]
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  if (sh.getLastRow() >= 2) {
    applyBorderCenter(sh.getRange(2, 1, 1, headers.length));
  }
  _protegerSoloAdvertencia(sh);
  sh.hideSheet();
  Logger.log('[Setup] Extra OK');
}

function _setupClan(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.CLAN);
  // Min_T ELIMINADA (08/08/2026): ya no vive en esta hoja — ahora se [→ Contexto_Base_Web.md §02B020]
  var headers = ['Orden','ClanTag','Nombre','Líder','Miembros','Trofeos',
                 'Liga','Requerimiento','Copas','Donaciones','Tipo','País',
                 'Descripción','Badge_Id','RoyaleApi','Analytics','CSV','CWStats','App','Render (clans)',
                 'Render (members)','Render (riverrace)','Render (players)','Condición'];
  if (sh.getLastRow() === 0 || sh.getRange(1,1).getValue() === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    var initialData = [
      [1,'#GCRG8L00','','','','','','','','','','','','','','','','','','','','','','Terna'],
      [2,'#GYCU9YRG','','','','','','','','','','','','','','','','','','','','','','Terna'],
      [3,'#GQQPPJGR','','','','','','','','','','','','','','','','','','','','','','Terna'],
      [4,'#GG99LCJY','','','','','','','','','','','','','','','','','','','','','','Terna'],
      // El clan vetado (CFG.VETADO_TAG) ya no se siembra aquí: vive en la hoja Conflictos, como los clanes que se vetan desde la web (§PF369).
    ];
    sh.getRange(2, 1, initialData.length, headers.length).setValues(initialData);
  } else {
    // MIGRACIÓN INVERSA: si la hoja Clan todavía tiene la columna Min_T [→ Contexto_Base_Web.md §02B021]
    var headerCol7 = String(sh.getRange(1, 7).getValue() || '').trim();
    if (headerCol7 === 'Min_T') {
      sh.deleteColumn(7);
      Logger.log('[Setup] Clan: columna Min_T eliminada de la posición 7 (ahora se define por clan vía T_Lista/S_Lista).');
    }
    // MIGRACIÓN INVERSA (11/08/2026, FASE 27): si la hoja Clan todavía [→ Contexto_Base_Web.md §02B022]
    var headerCol6 = String(sh.getRange(1, 6).getValue() || '').trim();
    if (headerCol6 === 'Min_G') {
      sh.deleteColumn(6);
      Logger.log('[Setup] Clan: columna Min_G eliminada de la posición 6 (ahora vive en CR_Lista, categoría Descensos).');
    }
    // MIGRACIÓN (12-ago-2026): si la hoja Clan todavía NO tiene las [→ Contexto_Base_Web.md §02B023]
    var headerCol15 = String(sh.getRange(1, 15).getValue() || '').trim();
    if (headerCol15 !== 'Analytics' && headerCol15 !== 'RoyaleApi') {
      sh.insertColumnsAfter(14, 2);
      Logger.log('[Setup] Clan: columnas "Analytics" y "CSV" insertadas a la derecha de RoyaleApi (posiciones 15-16); CWStats..Condición corridas 2 posiciones a la derecha.');
    }
    // MIGRACIÓN (16-sep-2026, pedido del usuario -- ícono real del clan a [→ Contexto_Base_Web.md §02B024]
    var headerCol14 = String(sh.getRange(1, 14).getValue() || '').trim();
    if (headerCol14 !== 'Badge_Id') {
      sh.insertColumnsAfter(13, 1);
      Logger.log('[Setup] Clan: columna "Badge_Id" insertada a la derecha de Descripción (posición 14); RoyaleApi..Condición corrida 1 posición a la derecha.');
    }
    // Siempre reescribir la fila de encabezados (igual criterio que Extra/
    // Directorio) para que quede al día aunque la hoja ya tuviera datos.
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  applyHeaderStyle(sh, headers.length);
  Logger.log('[Setup] Clan OK');
}

function _setupDirectorio(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.DIRECTORIO);
  // Cat_disp y Clanes_Admin (12/07/2026): YA NO forman parte de la hoja [→ Contexto_Base_Web.md §02B025]
  var headers = [
    'N°','Tag','Nombre','Jugador','Nom_Multi',
    // Préstamo (col 6): edición MANUAL. Registra a quién se prestó esta
    // cuenta. El script NUNCA sobreescribe este campo automáticamente.
    'Préstamo','Multicuenta',
    'Clan','ClanTag','Rango','Líder','Prefijo','Celular','WSP(G)','Etiqueta',
    'Permiso','Iniciales','Estado','Admin','Vetado','Razón',
    'Fecha_ing','Fecha_lim','Vigencia','Inactividad(d)','Alerta','Ranking','Ranking_p',
    'Comentario','Usuario_Wsp' // 3-dic-2026: Usuario_Wsp al final
  ];
  // 3-dic-2026: la hoja puede tener todavia 29 columnas; se agrega la que falta antes de escribir la fila 1
  if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  // Siempre actualizar fila 1 para reflejar columnas nuevas
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  _aplicarNotasColumnasHoja_(sh, _definicionNotasColumnas_()[CFG.SHEETS.DIRECTORIO]); // 21-nov-2026 (PF286 punto 17 b)
  Logger.log('[Setup] Directorio OK (30 cols, mismo layout que Inactivos)');
}

function _setupGuerra(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.GUERRA);
  // PUNTO 1.4/1.5 (Consolidado_Cambios_Pendientes_Guerra.md): Temporada_2 y [→ Contexto_Base_Web.md §02B026]
  // 30-oct-2026 (§PF304): los encabezados salen de GUERRA_HEADERS (17_GuerraSheet.gs, orden nuevo de 23 columnas); ya no se repite la lista aquí.
  // Cada corrida reescribe la fila 1: con la lista vieja habría desordenado los encabezados de una hoja ya reordenada.
  var headers = GUERRA_HEADERS.slice();
  if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  _aplicarFormatoMilesGuerra_(sh); // 31-oct-2026: Fame y Copas con coma de miles, solo visual (17_GuerraSheet.gs)
  Logger.log('[Setup] Guerra OK (' + headers.length + ' cols, incluye Merma_AtaquesHoy/Merma_AtaquesSemana)');
}

function _setupGuerraLogs(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.GUERRA_LOGS);
  // TANDA 1 (20-sep-2026): la lista de encabezados vive ahora en [→ Contexto_Base_Web.md §02B027]
  var headers = GUERRA_LOGS_HEADERS.slice();
  // La hoja necesita tener físicamente esas columnas antes de escribir la fila 1.
  if (sh.getMaxColumns() < headers.length) {
    sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  }
  // Siempre actualizar fila 1 para reflejar columnas nuevas (ej. Min_G [→ Contexto_Base_Web.md §02B028]
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  // Nota en el encabezado de EndOfDayRank: el puesto empieza en 0 (un 2 es el
  // tercer puesto). Ver _notaEndOfDayRankGuerraLogs_(), 17_GuerraSheet.gs.
  _notaEndOfDayRankGuerraLogs_(sh);
  // Notas de las 3 columnas de avance (23-25): VACÍO = día sin cerrar, 0 = dato real.
  _asegurarColumnasGuerraLogs_(sh);
  Logger.log('[Setup] Guerra_Logs OK (' + headers.length + ' cols, incluye ProgressEarned/NumOfDefensesRemaining/ProgressEarnedFromDefenses/Tipo/Estado)');
}

// ----- Hoja Control (grid de métricas) -----

function _setupControl(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.CONTROL);
  if (sh.getLastRow() === 0 || sh.getRange(1,1).getValue() === '') {
    _buildControlHeaders(sh);
  }
  // 21-nov-2026 (PF286, punto 17 b): notas de columna; no pisa las puestas a mano.
  _aplicarNotasColumnasHoja_(sh, _definicionNotasColumnas_()[CFG.SHEETS.CONTROL], _filaEncabezadoNotas_(CFG.SHEETS.CONTROL));
  Logger.log('[Setup] Control OK');
}

function _buildControlHeaders(sh) {
  var maxCols = sh.getMaxColumns();
  var COL_TOTALES = _controlColTotales();

  if (maxCols < COL_TOTALES) {
    sh.insertColumnsAfter(maxCols, COL_TOTALES - maxCols);
  }

  _pintarEncabezadosControl(sh);
  _asegurarColumnasClanTagEstadoControl_(sh); // 13b-1 (17-nov-2026): Clan_Tag y Estado al final (122 y 123), también en una hoja nueva
}

/**
 * _controlColTotales() [→ Contexto_Base_Web.md §02B029]
 */
function _controlColTotales() {
  var COL_INICIO_GRID = 17;
  var total = COL_INICIO_GRID - 1;
  for (var m = 0; m < CONTROL_METRICAS.length; m++) total += CONTROL_METRICAS[m].ancho;
  return total;
}

/**
 * _pintarEncabezadosControl(sh) [→ Contexto_Base_Web.md §02B030]
 */
function _pintarEncabezadosControl(sh) {
  var COL_INICIO_GRID = 17; // FIX (03-ago-2026): 18 -> 17 (Jugador eliminada, ver fixedHeaders)
  var SEMANAS = ['Sem 1','Sem 2','Sem 3','Sem 4','Sem 5'];
  var DIAS_G  = ['J','V','S','D'];
  var COL_TOTALES = _controlColTotales();

  // A1:C2 queda vacío, combinado y centrado, SIN bordes — permite [→ Contexto_Base_Web.md §02B031]
  sh.getRange(1, 1, 2, 3).merge()
    .setValue('')
    .setBackground(CFG.COLORES.HEADER_BG)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(false, false, false, false, false, false);

  // D1:P2 combinado y centrado: título con Temporada, Semana y Día [→ Contexto_Base_Web.md §02B032]
  sh.getRange(1, 4, 2, 13).merge()
    .setFormula(CFG.CONTROL_TITULO_FORMULA)
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  // Fila 1: nombre de cada métrica, ocupando TODO su ancho (incluye las [→ Contexto_Base_Web.md §02B033]
  var col = COL_INICIO_GRID;
  for (var m = 0; m < CONTROL_METRICAS.length; m++) {
    sh.getRange(1, col, 1, CONTROL_METRICAS[m].ancho).merge()
      .setValue(CONTROL_METRICAS[m].nombre)
      .setBackground(CFG.COLORES.HEADER_BG)
      .setFontColor(CFG.COLORES.HEADER_FG)
      .setFontWeight('bold')
      .setHorizontalAlignment('center');
    col += CONTROL_METRICAS[m].ancho;
  }

  // Fila 2: "Sem N" combinado cada 5 columnas (bloque de días), y luego, [→ Contexto_Base_Web.md §02B034]
  col = COL_INICIO_GRID;
  for (var m = 0; m < CONTROL_METRICAS.length; m++) {
    for (var s = 0; s < SEMANAS.length; s++) {
      sh.getRange(2, col, 1, 5).merge()
        .setValue(SEMANAS[s])
        .setBackground(CFG.COLORES.HEADER_BG)
        .setFontColor(CFG.COLORES.HEADER_FG)
        .setFontWeight('bold')
        .setHorizontalAlignment('center');
      col += 5;
    }
    // Columnas agregadas (Total/%/Prom): fila 2 ya NO lleva el rótulo de [→ Contexto_Base_Web.md §02B035]
    var extras = CONTROL_METRICAS[m].extras;
    if (extras.length > 0) {
      var celdaResumen = (extras.length > 1)
        ? sh.getRange(2, col, 1, extras.length).merge()
        : sh.getRange(2, col, 1, 1);
      celdaResumen.setValue('Resumen')
        .setBackground(CFG.COLORES.HEADER_BG)
        .setFontColor(CFG.COLORES.HEADER_FG)
        .setFontWeight('bold')
        .setHorizontalAlignment('center')
        .setVerticalAlignment('middle');
      col += extras.length;
    }
  }

  // Fila 3: encabezados fijos [→ Contexto_Base_Web.md §02B036]
  var fixedHeaders = ['N°','Tag','Nombre','Nom_Multi','Clan','Rango','Iniciales',
                      'Celular','Nivel','Copas','V_Guerra','Permiso',
                      'Días inactivo','Alerta','Ataques pendientes','Ascenso'];
  sh.getRange(3, 1, 1, fixedHeaders.length).setValues([fixedHeaders])
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center');

  // Fila 3: día de cada columna del bloque de semanas (J/V/S/D/Tsem), y [→ Contexto_Base_Web.md §02B037]
  col = COL_INICIO_GRID;
  for (var m = 0; m < CONTROL_METRICAS.length; m++) {
    for (var s = 0; s < SEMANAS.length; s++) {
      for (var d = 0; d < 5; d++) {
        var valorDia = (d < 4) ? DIAS_G[d] : ('Tₛ' + (s + 1));
        sh.getRange(3, col)
          .setValue(valorDia)
          .setBackground(CFG.COLORES.HEADER_BG)
          .setFontColor(CFG.COLORES.HEADER_FG)
          .setFontWeight('bold')
          .setHorizontalAlignment('center');
        col++;
      }
    }
    var extrasFila3 = CONTROL_METRICAS[m].extras;
    for (var e3 = 0; e3 < extrasFila3.length; e3++) {
      sh.getRange(3, col)
        .setValue(extrasFila3[e3])
        .setBackground(CFG.COLORES.HEADER_BG)
        .setFontColor(CFG.COLORES.HEADER_FG)
        .setFontWeight('bold')
        .setHorizontalAlignment('center');
      col++;
    }
  }

  sh.setFrozenRows(3);

  // Borde blanco en todas las celdas de las filas de encabezado (1-3)
  // para que los headers tengan el mismo aspecto que el resto de hojas
  var COLOR_BORDE_HEADER = '#ffffff';
  sh.getRange(1, 1, 3, COL_TOTALES)
    .setBorder(true, true, true, true, true, true,
               COLOR_BORDE_HEADER, SpreadsheetApp.BorderStyle.SOLID);

  // A1:C2 debe quedar SIN bordes (ver comentario más arriba) — se limpia
  // aquí, después del borde general, para que no lo sobreescriba.
  sh.getRange(1, 1, 2, 3).setBorder(false, false, false, false, false, false);
}

// ----- Hojas de seguimiento (historial, pendientes, calendarios, inactivos, vetados, mensajes) -----

// Historial: N°|Fecha|Tag|Nombre|Movimiento|Clan|ClanTag (7 columnas propias + 5 de Temporada/Semana/Día desde el 26-oct-2026, §PF267) - Nombre = nombre en juego del jugador [→ Contexto_Base_Web.md §02B038]
function _setupHistorial(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.HISTORIAL);
  var headers = ['N°','Fecha','Tag','Nombre','Movimiento','Clan','ClanTag'];
  if (sh.getLastRow() === 0 || sh.getRange(1,1).getValue() === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  applyHeaderStyle(sh, headers.length);
  // 26-oct-2026 (pedido de la usuaria, §PF267): 5 columnas más al final (Temporada, Temporada RoyaleAPI, Temporada Supercell, Semana, Día), calculadas desde Fecha.
  // Se completan también las filas que ya existían (la hoja puede venir de antes de este cambio).
  _completarTSDEnHoja_(sh, 2, HISTORIAL_TSD_COL);
  Logger.log('[Setup] Historial OK (12 cols)');
}

function _setupPendientes(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.PENDIENTES);
  // Nom_Multi (agregada 06-ago-2026, a la derecha de Nombre): mismo campo [→ Contexto_Base_Web.md §02B039]
  var headers = ['N°','Tag','Nombre','Nom_Multi','Préstamo','Clan','Faltantes','Celular','WSP','RoyaleAPI'];
  if (sh.getLastRow() === 0 || sh.getRange(1,1).getValue() === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else {
    // MIGRACIÓN: si la hoja ya existía SIN la columna Nom_Multi, se [→ Contexto_Base_Web.md §02B040]
    var headerCol4 = String(sh.getRange(1, 4).getValue() || '').trim();
    if (headerCol4 !== 'Nom_Multi') {
      sh.insertColumnsAfter(3, 1);
      Logger.log('[Setup] Pendientes: columna Nom_Multi insertada en la posición 4 (migración).');
    }
    // MIGRACIÓN: si la hoja ya existía SIN la columna Préstamo, se inserta [→ Contexto_Base_Web.md §02B041]
    var headerCol5 = String(sh.getRange(1, 5).getValue() || '').trim();
    if (headerCol5 !== 'Préstamo') {
      sh.insertColumnsAfter(4, 1);
      Logger.log('[Setup] Pendientes: columna Préstamo insertada en la posición 5 (migración).');
    }
    // MIGRACIÓN (13-ago-2026): si la hoja ya existía SIN la columna [→ Contexto_Base_Web.md §02B042]
    var headerCol10 = String(sh.getRange(1, 10).getValue() || '').trim();
    if (headerCol10 !== 'RoyaleAPI') {
      sh.insertColumnsAfter(9, 1);
      Logger.log('[Setup] Pendientes: columna RoyaleAPI insertada en la posición 10 (migración).');
    }
    // Siempre reescribir la fila de encabezados (igual criterio que [→ Contexto_Base_Web.md §02B043]
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  applyHeaderStyle(sh, headers.length);
  // Ocultas por defecto: ver comentarios de las columnas más arriba.
  try { sh.hideColumns(4); } catch (e) {}
  try { sh.hideColumns(5); } catch (e) {}
  // 21-nov-2026 (PF286, punto 17 b): notas de columna; no pisa las puestas a mano.
  _aplicarNotasColumnasHoja_(sh, _definicionNotasColumnas_()[CFG.SHEETS.PENDIENTES]);
  Logger.log('[Setup] Pendientes OK');
}

function _setupCalendario(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.CALENDARIO);
  if (sh.getLastRow() === 0) {
    sh.getRange(2, 2, 1, 9).merge().setValue('Calendario de temporada')
      .setBackground(null)
      .setFontColor('#000000')
      .setFontWeight('bold')
      .setFontStyle('italic')
      .setFontSize(14)
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
  }
  Logger.log('[Setup] Calendario OK');
}

function _setupCalendario2(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.CALENDARIO2);
  var headers = ['N°','Fecha','Temporada','Semana','Día','Nota'];
  if (sh.getLastRow() === 0 || sh.getRange(1,1).getValue() === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  applyHeaderStyle(sh, headers.length);
  Logger.log('[Setup] Calendario_2 OK');
}

function _setupComentarios(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.COMENTARIOS);
  // FIX (26-ago-2026, pedido explícito del usuario): la columna 5 vuelve de [→ Contexto_Base_Web.md §02B044]
  var headers = ['N°','Fecha','Tag','Nombre','Nom_Multi','ClanTag','Clan','Rango','Líder','Comentario'];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  // 26-oct-2026 (pedido de la usuaria, §PF267): 5 columnas más al final (Temporada, Temporada RoyaleAPI, Temporada Supercell, Semana, Día), calculadas desde Fecha.
  _completarTSDEnHoja_(sh, CMC.FECHA, CMC.TSD);
  Logger.log('[Setup] Comentarios OK (15 cols)');
}

function _setupInactivos(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.INACTIVOS);
  // Inactivos: 30 columnas propias (ver IC arriba), el mismo set de campos [→ Contexto_Base_Web.md §02B045]
  var headers = [
    'N°','Tag','Nombre','Jugador','Nom_Multi','Préstamo','Multicuenta',
    'Clan','ClanTag','Rango','Líder','Prefijo','Celular','WSP(G)','Etiqueta',
    'Permiso','Iniciales','Estado','Admin','Vetado','Razón',
    'Fecha_ing','Fecha_lim','Vigencia','Inactividad(d)','Alerta','Ranking','Ranking_p',
    'Comentario','Usuario_Wsp' // 3-dic-2026: Usuario_Wsp al final
  ];
  if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns()); // 3-dic-2026: la hoja puede tener aun 29 columnas
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  // Jugador (col 4): se oculta automáticamente (el dato se sigue guardando
  // en la hoja, solo se oculta la columna visualmente).
  sh.hideColumns(IC.JUGADOR);
  Logger.log('[Setup] Inactivos OK (30 cols, Jugador oculta)');
}

function _setupVetados(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.VETADOS);
  // FIX (26-ago-2026, pedido explícito del usuario): la columna 4 vuelve de [→ Contexto_Base_Web.md §02B046]
  var headers = ['N°','Tag','Nombre','Nom_Multi','Clan','Rango','Iniciales','Permiso','Estado','Razón','Autor','Vía','Fecha','Clan_Tag']; // 6-nov-2026 (tanda 7, Clanes por Tag): Clan_Tag al final
  if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  // Se reescriben SIEMPRE las 14 columnas (headers.length === VETADOS_TOTAL_COLS) [→ Contexto_Base_Web.md §02B047]
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);

  // Formato de fecha visible dd/mm/yyyy HH:mm:ss (24h) para la columna [→ Contexto_Base_Web.md §02B048]
  var numFilasVet = sh.getLastRow() - 1;
  if (numFilasVet >= 1) {
    sh.getRange(2, VC.FECHA, numFilasVet, 1).setNumberFormat('dd/mm/yyyy hh:mm:ss');
  }

  Logger.log('[Setup] Vetados OK (14 cols)');
}

// Multicuentas: 15 columnas [→ Contexto_Base_Web.md §02B049]
function _setupMulticuentas(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.MULTICUENTAS);
  var headers = ['N°','Tag','Nombre','Nom_Multi','Préstamo','Clan','Rango',
                 'Nivel','Copas','V_Guerra','Iniciales','Permiso',
                 'Inactividad(d)','Alerta','Estado'];
  if (sh.getLastRow() === 0 || sh.getRange(1,1).getValue() === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  applyHeaderStyle(sh, headers.length);
  Logger.log('[Setup] Multicuentas OK (15 cols)');
}

// Ascensos (hoja física "Historial_A/D", ver CFG.SHEETS.ASCENSOS): 18 (más 5 de Temporada/Semana/Día desde el 26-oct-2026, §PF267, y la columna 24 Par_CR desde el 28-oct-2026, §PF286) [→ Contexto_Base_Web.md §02B052]
function _setupAscensosSheet(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.ASCENSOS);
  // FASE 5 (13-sep-2026, pedido del usuario, plan de Cambio de Rango): se [→ Contexto_Base_Web.md §02B053]
  var headers = ['N°','Tag','Nombre','Nom_Multi','Iniciales','Permiso',
                 'Inactividad(d)','Fecha','Clan','ClanTag','Líder','Autor',
                 'Rango','Rango_2','Tipo','Estado','Comentario','Estado_Propuesta'];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  sh.setColumnWidth(8, 180);   // Fecha
  sh.setColumnWidth(17, 260);  // Comentario
  // 26-oct-2026 (pedido de la usuaria, §PF267): 5 columnas más al final (Temporada, Temporada RoyaleAPI, Temporada Supercell, Semana, Día), calculadas desde Fecha.
  _completarTSDEnHoja_(sh, ASC.FECHA, ASC.TSD);
  // 28-oct-2026 (PF286): columna 24 con el id del par de CR_Lista que generó cada propuesta.
  _asegurarColumnaParCRAscensos_(sh);
  // 21-nov-2026 (PF286, punto 17 b): notas de columna; no pisa las puestas a mano.
  _aplicarNotasColumnasHoja_(sh, _definicionNotasColumnas_()[CFG.SHEETS.ASCENSOS]);
  Logger.log('[Setup] Ascensos OK (24 cols)');
}

function _setupAdministradores(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.ADMINISTRADORES);
  // Administradores (12/07/2026): DEJÓ de ser un espejo de Directorio. [→ Contexto_Base_Web.md §02B054]
  var headers = [
    'N°','Tag','Nombre','Nom_Multi','Préstamo','Clan','ClanTag','Rango','Líder',
    'Prefijo','Celular','WSP(G)','Estado','Admin','Vetado','Razón',
    'Vigencia','Inactividad(d)','Alerta','Cat_disp','Funciones',
    // Clanes_Admin (col 22): CALCULADA. Ver _getClanesAdminTexto() en
    // 01_Config_Global.gs y ADMIN_FAMILIA_JSON (Script Property). No editar a mano.
    'Clanes_Admin',
    // Clave (col 23): contraseña de login web EN TEXTO PLANO, autogenerada [→ Contexto_Base_Web.md §02B055]
    'Clave',
    // Clave_Hash (col 24): NUEVO (15-sep-2026). Hash SHA-256 de la Clave [→ Contexto_Base_Web.md §02B056]
    'Clave_Hash'
  ];
  // Siempre actualizar fila 1 (13/07/2026, reorden Estado/Admin/Vetado/Razón [→ Contexto_Base_Web.md §02B057]
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  sh.protect().setWarningOnly(true);
  Logger.log('[Setup] Administradores OK (24 cols)');
}

function _setupMensajes(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.MENSAJES);
  // Nueva estructura: N° | Fecha | Temporada | Semana | Dia | PeriodIndex |
  //                  N1° | Categoría | N2° | Subcategoría | N3° | Clan | Rango | Tipo | Contenido
  var headers = ['N°','Fecha','Temporada','Semana','Dia','PeriodIndex',
                 'N1°','Categoría','N2°','Subcategoría','N3°','Clan','Rango','Tipo','Contenido','Clan_Tag']; // 6-nov-2026 (tanda 7, Clanes por Tag): Clan_Tag despues de Contenido
  if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  // FIX (28-sep-2026, pedido del usuario -- "en la hoja Mensajes se borro el encabezado de la [→ Contexto_Base_Web.md §02B058]
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  _aplicarSubindiceEncabezados(sh);
  sh.setColumnWidth(MC.CONTENIDO, 428); // Contenido: ancho fijo, texto largo (428px, pedido usuario 14-ago-2026); 6-nov-2026 (tanda 7, Clanes por Tag): antes headers.length (Contenido era la ultima)
  // 21-nov-2026 (PF286, punto 17 b): notas de columna; no pisa las puestas a mano.
  _aplicarNotasColumnasHoja_(sh, _definicionNotasColumnas_()[CFG.SHEETS.MENSAJES]);
  Logger.log('[Setup] Mensajes OK (16 cols, encabezados al dia)');
}

// ----- Torneos, sorteos y cambio de rango: listas, encabezados y filtros -----

/**
 * _setupTLista(ss) [→ Contexto_Base_Web.md §02B066]
 */
function _setupTLista(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.T_LISTA);
  // FASE 2 (25-sep-2026, rediseño T_Lista -- ver docblock del objeto TL en [→ Contexto_Base_Web.md §02B067]
  var columnas = [
    { label: 'Planificación, registro y modificación de torneos', subs: [
        // Orden nuevo (29-oct-2026, pedido de la usuaria); debe coincidir con TL en 26_Torneos_Core.gs
        'N°', 'Temporada', 'Fecha', 'Hora', 'ID', 'Creación', 'Semanas',
        'Tag_Tor', 'Tag_Tor_2', 'Nombre_Org', 'Nom_Multi_Org', 'Tag_org',
        'Clan', 'ClanTag', 'Organizador_Fuente', 'Nombre', 'Tipo', 'Contraseña',
        'Nivel_tope', 'Participantes', 'Capacidad', 'Modo_ID', 'Modo',
        'Preparación', 'Duración', 'Premios', 'Estado'
    ] },
    { label: 'Min_T', subs: ['C1', 'C2', 'C3', 'C4'] },
    { label: 'Ataques', subs: ['C1', 'C2', 'C3', 'C4'] },
    { label: 'Otros requisitos', subs: [
        // FIX (12-sep-2026, pedido del usuario -- requisito nuevo "Barcos"): [→ Contexto_Base_Web.md §02B068]
        'Barcos', 'Miembro activo', 'Reacción', 'WhatsApp', 'Descripción', 'Comentario', 'Link_app', 'Link_json', 'Link_json_2'
    ] }
  ];
  var totalCols = _aplicarHeaderDosFilas(sh, columnas);
  // FIX (31/08/2026, pedido del usuario — sugerencia #1 de la lista de [→ Contexto_Base_Web.md §02B069]
  sh.getRange(2, TL.ID).setNote('No editar a mano. El ID se genera automáticamente al procesar el torneo (ver procesarTListaNuevasFilas(), 26_Torneos_Core.gs). Al agregar un torneo nuevo, dejar esta columna en blanco — igual que Tag_Tor, Contraseña, Organizador, Tag_org, Clan, ClanTag y Link_json.');
  _protegerSoloAdvertencia(sh);
  // Desplegable fijo de Estado ("Planificado"/"Realizado") — ver [→ Contexto_Base_Web.md §02B070]
  _aplicarDropdownEstadoTLista(ss);
  // FIX (08-sep-2026, corrección de desincronización): faltaban estas 2 [→ Contexto_Base_Web.md §02B071]
  _aplicarDropdownMiembroActivoTLista(ss);
  _aplicarDropdownReaccionTLista(ss);
  // FIX (12-sep-2026, pedido del usuario -- consolidado, sección 1 cierre [→ Contexto_Base_Web.md §02B072]
  _aplicarDropdownWhatsappTLista(ss);
  // FIX (09-sep-2026, pedido usuario): filtro nativo en fila 2 (nunca en
  // la 1) -- ver _aplicarFiltroFila2() más arriba en este archivo.
  _aplicarFiltroFila2(sh, 'T_Lista');
  _aplicarFormatoMilesHoja_(sh, 3, TL_COLS_MILES); // separador de miles solo de visualización (29-oct-2026)
  Logger.log('[Setup] T_Lista OK (' + totalCols + ' columnas, header 2 filas, filtro en fila 2)');
}

/**
 * _setupSLista(ss) [→ Contexto_Base_Web.md §02B073]
 */
function _setupSLista(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.S_LISTA);
  var columnas = [
    { label: 'Planificación, registro y modificación de Sorteos', subs: [
        'N°', 'Temporada', 'Fecha', 'Hora', 'ID', 'ID_2', 'Organizador',
        'Tag_org', 'Clan', 'ClanTag', 'Premios', 'Semanas'
    ] },
    { label: 'Min_S', subs: ['C1', 'C2', 'C3', 'C4', 'Delta'] },
    { label: 'Ataques', subs: ['C1', 'C2', 'C3', 'C4'] },
    { label: 'Torneos', subs: ['C1', 'C2', 'C3', 'C4'] },
    { label: 'Otros requisitos', subs: [
        // FIX (12-sep-2026, pedido del usuario -- requisito nuevo "Barcos"): [→ Contexto_Base_Web.md §02B074]
        'Barcos', 'Miembro activo', 'Reacción', 'WhatsApp', 'Estado', 'Comentario'
    ] }
  ];
  var totalCols = _aplicarHeaderDosFilas(sh, columnas);
  _protegerSoloAdvertencia(sh);
  // PF109 (18-oct-2026): la columna Hora de S_Lista queda como hora sin fecha (antes nadie le ponía formato y aparecía «30/12/1899 20:00:00»). [→ Contexto_Base_Web.md §PF109]
  _normalizarHoraSLista(sh);
  // Desplegables fijo/dinámico — ver docblocks de las 4 funciones [→ Contexto_Base_Web.md §02B075]
  _aplicarDropdownId2SLista(ss);
  _aplicarDropdownEstadoSLista(ss);
  _aplicarDropdownMiembroActivoSLista(ss);
  _aplicarDropdownReaccionSLista(ss);
  // FIX (12-sep-2026, pedido del usuario -- consolidado, sección 1 cierre [→ Contexto_Base_Web.md §02B076]
  _aplicarDropdownWhatsappSLista(ss);
  // FIX (09-sep-2026, pedido usuario): filtro nativo en fila 2 (nunca en
  // la 1) -- ver _aplicarFiltroFila2() más arriba en este archivo.
  _aplicarFiltroFila2(sh, 'S_Lista');
  _aplicarFormatoMilesHoja_(sh, 3, SL_COLS_MILES); // separador de miles solo de visualización (29-oct-2026)
  Logger.log('[Setup] S_Lista OK (' + totalCols + ' columnas, header 2 filas, filtro en fila 2)');
}

/**
 * _setupCRLista(ss) [→ Contexto_Base_Web.md §02B077]
 */
function _setupCRLista(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.CR_LISTA);
  var columnas = [
    { label: 'Planificación, registro y modificación de cambio de rango', headers: [
        'N°', 'Temporada', 'Semanas', 'Fecha', 'Hora', 'ID', 'Organizador',
        'Tag_org', 'Clan', 'ClanTag', 'Tipo'
    ] },
    { label: 'Min_CR', grupos: [
        { sub: 'Miembro',  subs: ['C1', 'C2', 'C3', 'C4'] },
        { sub: 'Veterano', subs: ['C1', 'C2', 'C3', 'C4'] },
        { sub: 'Colider',  subs: ['C1', 'C2', 'C3', 'C4'] }
    ] },
    { label: 'Ataques', grupos: [
        { sub: 'Miembro',  subs: ['C1', 'C2', 'C3', 'C4'] },
        { sub: 'Veterano', subs: ['C1', 'C2', 'C3', 'C4'] },
        { sub: 'Colider',  subs: ['C1', 'C2', 'C3', 'C4'] }
    ] },
    { label: 'Otros requisitos', headers: [
        'Barcos', 'Miembro activo', 'WhatsApp', 'Estado', 'Comentario'
    ] }
  ];
  var totalCols = _aplicarHeaderTresFilas(sh, columnas);
  _protegerSoloAdvertencia(sh);
  _aplicarDropdownTipoCRLista(ss);
  _aplicarDropdownEstadoCRLista(ss);
  _aplicarFiltroFila3(sh, 'CR_Lista');
  _aplicarFormatoMilesHoja_(sh, 4, CR_COLS_MILES); // separador de miles solo de visualización (29-oct-2026)
  Logger.log('[Setup] CR_Lista OK (' + totalCols + ' columnas, header 3 filas, filtro en fila 3)');
}

/**
 * _aplicarHeaderDosFilas(sh, columnas) [→ Contexto_Base_Web.md §02B059]
 */
function _aplicarHeaderDosFilas(sh, columnas) {
  var fila1 = [];
  var fila2 = [];
  var mergesGrupo = []; // {col, span} -- merge horizontal en fila 1
  var mergesSimple = []; // {col} -- merge vertical (fila1:fila2) en columnas simples
  var col = 1;

  columnas.forEach(function (c) {
    if (typeof c === 'string') {
      fila1.push(c);
      fila2.push('');
      mergesSimple.push(col);
      col += 1;
    } else {
      fila1.push(c.label);
      for (var k = 1; k < c.subs.length; k++) fila1.push('');
      c.subs.forEach(function (s) { fila2.push(s); });
      mergesGrupo.push({ col: col, span: c.subs.length });
      col += c.subs.length;
    }
  });

  var totalCols = fila1.length;
  // FASE 2 (25-sep-2026, rediseño T_Lista): rompe CUALQUIER merge existente [→ Contexto_Base_Web.md §02B060]
  var anchoActual = Math.max(totalCols, sh.getMaxColumns());
  sh.getRange(1, 1, 2, anchoActual).breakApart();
  sh.getRange(1, 1, 1, totalCols).setValues([fila1]);
  sh.getRange(2, 1, 1, totalCols).setValues([fila2]);

  mergesGrupo.forEach(function (m) {
    sh.getRange(1, m.col, 1, m.span).merge();
  });
  mergesSimple.forEach(function (c) {
    sh.getRange(1, c, 2, 1).merge();
  });

  // Estilo: mismo criterio visual que applyHeaderStyle() (04_Formato_Comun.gs), [→ Contexto_Base_Web.md §02B061]
  var rangoHeader = sh.getRange(1, 1, 2, totalCols);
  rangoHeader.setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#ffffff', SpreadsheetApp.BorderStyle.SOLID);
  sh.setFrozenRows(2);

  return totalCols;
}

/**
 * _aplicarHeaderTresFilas(sh, columnas) [→ Contexto_Base_Web.md §02B062]
 */
function _aplicarHeaderTresFilas(sh, columnas) {
  var fila1 = [];
  var fila2 = [];
  var fila3 = [];
  var mergesFila1 = [];   // {col, span} -- merge horizontal en fila 1 (bloques de 2 niveles)
  var mergesSimple = [];  // {col, span} -- merge horizontal+vertical fila1:fila2 (bloques simples)
  var mergesSub = [];     // {col, span} -- merge horizontal en fila 2 (cada `sub` de un bloque de 2 niveles)
  var col = 1;

  columnas.forEach(function (c) {
    if (c.headers) {
      // Bloque simple: label fusionado 2x(headers.length), headers reales en fila 3.
      fila1.push(c.label);
      for (var k = 1; k < c.headers.length; k++) fila1.push('');
      c.headers.forEach(function () { fila2.push(''); });
      c.headers.forEach(function (h) { fila3.push(h); });
      mergesSimple.push({ col: col, span: c.headers.length });
      col += c.headers.length;
    } else {
      // Bloque de 2 niveles: label en fila 1 (ancho total), sub-rótulos en
      // fila 2 (uno por grupo), subs (C1-C4) en fila 3.
      var anchoTotal = 0;
      c.grupos.forEach(function (g) { anchoTotal += g.subs.length; });
      fila1.push(c.label);
      for (var j = 1; j < anchoTotal; j++) fila1.push('');
      mergesFila1.push({ col: col, span: anchoTotal });

      var colSub = col;
      c.grupos.forEach(function (g) {
        fila2.push(g.sub);
        for (var m = 1; m < g.subs.length; m++) fila2.push('');
        g.subs.forEach(function (s) { fila3.push(s); });
        mergesSub.push({ col: colSub, span: g.subs.length });
        colSub += g.subs.length;
      });
      col += anchoTotal;
    }
  });

  var totalCols = fila1.length;
  sh.getRange(1, 1, 1, totalCols).setValues([fila1]);
  sh.getRange(2, 1, 1, totalCols).setValues([fila2]);
  sh.getRange(3, 1, 1, totalCols).setValues([fila3]);

  mergesSimple.forEach(function (m) {
    sh.getRange(1, m.col, 2, m.span).merge();
  });
  mergesFila1.forEach(function (m) {
    sh.getRange(1, m.col, 1, m.span).merge();
  });
  mergesSub.forEach(function (m) {
    sh.getRange(2, m.col, 1, m.span).merge();
  });

  // Mismo criterio visual que _aplicarHeaderDosFilas(), pero sobre 3 filas [→ Contexto_Base_Web.md §02B063]
  var rangoHeader = sh.getRange(1, 1, 3, totalCols);
  rangoHeader.setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#ffffff', SpreadsheetApp.BorderStyle.SOLID);
  sh.setFrozenRows(3);

  return totalCols;
}

/**
 * _aplicarFiltroFila2(sh, nombreHoja) [→ Contexto_Base_Web.md §02B064]
 */
function _aplicarFiltroFila2(sh, nombreHoja) {
  try {
    if (sh.getFilter()) { sh.getFilter().remove(); }
    var lastRow = Math.max(sh.getLastRow(), 2);
    var lastCol = sh.getLastColumn();
    if (lastCol < 1) return;
    sh.getRange(2, 1, lastRow - 1, lastCol).createFilter();
    Logger.log('[Filtros] Filtro aplicado en fila 2: ' + nombreHoja);
  } catch (e) {
    Logger.log('[Filtros] Error al crear el filtro en fila 2 de ' + nombreHoja + ': ' + e.message);
  }
}

/**
 * _aplicarFiltroFila3(sh, nombreHoja) [→ Contexto_Base_Web.md §02B065]
 */
function _aplicarFiltroFila3(sh, nombreHoja) {
  try {
    if (sh.getFilter()) { sh.getFilter().remove(); }
    var lastRow = Math.max(sh.getLastRow(), 3);
    var lastCol = sh.getLastColumn();
    if (lastCol < 1) return;
    sh.getRange(3, 1, lastRow - 2, lastCol).createFilter();
    Logger.log('[Filtros] Filtro aplicado en fila 3: ' + nombreHoja);
  } catch (e) {
    Logger.log('[Filtros] Error al crear el filtro en fila 3 de ' + nombreHoja + ': ' + e.message);
  }
}

/**
 * _aplicarDropdownTipoCRLista(ss) [→ Contexto_Base_Web.md §02B078]
 */
function _aplicarDropdownTipoCRLista(ss) {
  try {
    var sh = ss.getSheetByName(CFG.SHEETS.CR_LISTA);
    if (!sh) return;
    var colTipo = 11; // K: N°(1) Temporada(2) Semanas(3) Fecha(4) Hora(5) ID(6) Organizador(7) Tag_org(8) Clan(9) ClanTag(10) Tipo(11)
    var lastRow = Math.max(sh.getMaxRows(), 4);
    var regla = SpreadsheetApp.newDataValidation()
      .requireValueInList(['Ascenso', 'Descenso'], true)
      .setAllowInvalid(false)
      .build();
    sh.getRange(4, colTipo, lastRow - 3, 1).setDataValidation(regla);
    Logger.log('[Setup] CR_Lista: dropdown de Tipo (Ascenso/Descenso) aplicado.');
  } catch (e) {
    Logger.log('[Setup] Error al aplicar dropdown de Tipo en CR_Lista: ' + e.message);
  }
}

/**
 * _aplicarDropdownEstadoCRLista(ss) [→ Contexto_Base_Web.md §02B079]
 */
function _aplicarDropdownEstadoCRLista(ss) {
  try {
    var sh = ss.getSheetByName(CFG.SHEETS.CR_LISTA);
    if (!sh) return;
    var colEstado = 39; // Barcos(36) Miembro_activo(37) WhatsApp(38) Estado(39) Comentario(40)
    var lastRow = Math.max(sh.getMaxRows(), 4);
    var regla = SpreadsheetApp.newDataValidation()
      .requireValueInList(['Planificado', 'Realizado'], true)
      .setAllowInvalid(false)
      .build();
    sh.getRange(4, colEstado, lastRow - 3, 1).setDataValidation(regla);
    Logger.log('[Setup] CR_Lista: dropdown de Estado (Planificado/Realizado) aplicado.');
  } catch (e) {
    Logger.log('[Setup] Error al aplicar dropdown de Estado en CR_Lista: ' + e.message);
  }
}

// ----- Torneos y sorteos: asistencia, control y resoluciones -----

/**
 * _setupTAsistencia(ss) [→ Contexto_Base_Web.md §02B080]
 */
function _setupTAsistencia(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.T_ASISTENCIA);
  var headers = ['N°', 'Fecha', 'ID', 'Temporada', 'Tag', 'Nombre', 'Nom_Multi',
                  'Préstamo', 'ClanTag', 'Clan', 'Puesto', 'Victorias'];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  _protegerSoloAdvertencia(sh);
  Logger.log('[Setup] T_Asistencia OK');
}

/**
 * _setupTControl(ss) [→ Contexto_Base_Web.md §02B084]
 */
function _setupTControl(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.T_CONTROL);
  sh.clearContents();

  var headers = ['N°', 'Tag', 'Nombre', 'Nom_Multi', 'Préstamo', 'ClanTag', 'Clan'];
  var rangoHeaders = sh.getRange(3, 1, 1, headers.length);
  rangoHeaders.setValues([headers])
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setBorder(true, true, true, true, true, true, '#ffffff', SpreadsheetApp.BorderStyle.SOLID);
  sh.setFrozenRows(3);

  // Filas 1 y 2 (supercategoría "Torneos" y categorías "T_"&Temporada) se [→ Contexto_Base_Web.md §02B085]

  _protegerSoloAdvertencia(sh);
  Logger.log('[Setup] T_Control OK');
}

/**
 * _setupTResoluciones(ss) [→ Contexto_Base_Web.md §02B086]
 */
function _setupTResoluciones(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.T_RESOLUCIONES);
  var headers = ['IdTorneo', 'Tag', 'Nombre', 'Puesto_Original', 'Tipo_Resolucion',
                  'Puesto_Final', 'Motivo', 'Registrado_Por', 'Fecha_Registro'];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  sh.getRange(1, TR.NOMBRE).setNote('Informativa. Se refresca sola desde el Directorio cada vez que se guarda una resolución — no editar a mano.');
  sh.getRange(1, TR.PUESTO_ORIGINAL).setNote('El puesto que le tocaba por Victorias crudas, antes de esta resolución. Se calcula solo, no editar a mano.');
  _protegerSoloAdvertencia(sh);
  Logger.log('[Setup] T_Resoluciones OK');
}

/**
 * _setupSAsistencia(ss) [→ Contexto_Base_Web.md §02B081]
 */
function _setupSAsistencia(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.S_ASISTENCIA);
  var headers = ['N°', 'Fecha', 'ID', 'Temporada', 'Tag', 'Nombre', 'Nom_Multi',
                  'Préstamo', 'ClanTag', 'Clan', 'Tickets', 'Premio', 'Resultado', 'Razón', 'Ganó'];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);

  // Dropdown de Resultado (columna 13, SA.RESULTADO en 26_Torneos_Core.gs) -- [→ Contexto_Base_Web.md §02B082]
  var ultimaFila = Math.max(sh.getLastRow(), 200);
  var valoresResultado = [CFG.SORTEOS_RESULTADO_TIPOS.CALIFICA, CFG.SORTEOS_RESULTADO_TIPOS.NO_CALIFICA];
  var dvResultado = SpreadsheetApp.newDataValidation().requireValueInList(valoresResultado, true).setAllowInvalid(false).build();
  sh.getRange(2, SA.RESULTADO, ultimaFila - 1, 1).setDataValidation(dvResultado);

  // Razón (columna 14, SA.RAZON): dropdown RESUELTO (10-sep-2026, ver [→ Contexto_Base_Web.md §02B083]
  var valoresRazon = [
    CFG.SORTEOS_RAZON_TIPOS.NO_WHATSAPP,
    CFG.SORTEOS_RAZON_TIPOS.NO_REACCION,
    CFG.SORTEOS_RAZON_TIPOS.NO_MIEMBRO_ACTIVO
  ];
  var dvRazon = SpreadsheetApp.newDataValidation().requireValueInList(valoresRazon, true).setAllowInvalid(false).build();
  sh.getRange(2, SA.RAZON, ultimaFila - 1, 1).setDataValidation(dvRazon);
  sh.getRange(1, SA.RAZON).clearNote();

  // PF222 (24-oct-2026): columna «Ganó» (15). Dropdown Sí/No; las filas que ya existían eran solo de ganadores, así que su Ganó vacío pasa a «Sí» (idempotente).
  var dvGano = SpreadsheetApp.newDataValidation().requireValueInList([SA_GANO_SI, SA_GANO_NO], true).setAllowInvalid(false).build();
  sh.getRange(2, SA.GANO, ultimaFila - 1, 1).setDataValidation(dvGano);
  if (sh.getLastRow() >= 2) {
    var rngId = sh.getRange(2, SA.ID, sh.getLastRow() - 1, 1).getValues();
    var rngGano = sh.getRange(2, SA.GANO, sh.getLastRow() - 1, 1);
    var valGano = rngGano.getValues();
    var cambio = false;
    for (var g = 0; g < valGano.length; g++) {
      if (String(valGano[g][0] || '').trim() === '' && String(rngId[g][0] || '').trim() !== '') { valGano[g][0] = SA_GANO_SI; cambio = true; }
    }
    if (cambio) rngGano.setValues(valGano);
  }

  _bordesDatosSAsistencia_(sh); // PF231: la columna «Ganó» (15) de las filas que ya existían no tenía bordes
  _ordenarYColorearSAsistencia_(ss); // 29-oct-2026: más reciente primero y un color por sorteo, como T_Asistencia

  _protegerSoloAdvertencia(sh);
  Logger.log('[Setup] S_Asistencia OK (estructura + dropdown de Resultado y de Razón)');
}

/**
 * PF231 (24-oct-2026, pedido de la usuaria): bordes y centrado en todas las filas de datos de S_Asistencia, columna «Ganó» incluida. Las filas nuevas ya
 * los reciben al escribirse (applyBorderCenter sobre SA_TOTAL_COLS), pero las que existían antes de PF222 tenían solo 14 columnas con bordes.
 */
function _bordesDatosSAsistencia_(sh) {
  var ultima = sh.getLastRow();
  if (ultima >= 2) applyBorderCenter(sh.getRange(2, 1, ultima - 1, SA_TOTAL_COLS));
}

// ----- Hojas restantes (jugadores, enlaces, alertas, conflictos, grupo verificado) -----

/**
 * _setupPlayers(ss) [→ Contexto_Base_Web.md §02B050]
 */
function _setupPlayers(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.PLAYERS);
  var headers = [
    'N°','Tag','Nombre','Nom_Multi','Préstamo','Clan','ClanTag','Rango',
    'Antigüedad','Nivel','Nivel2','Copas','Copas_max','Arena','V_Guerra',
    'Victorias','Derrotas','Batallas','Racha',
    'Camino de leyendas_Liga','Camino de leyendas_Trofeos','Camino de leyendas_Rango',
    'Victorias de tres coronas','Max_victorias_desafíos','Torneos','Emotes','Banners',
    'Cartas_desafíos','Cartas_torneos',
    'Donaciones_r','Donaciones_d'
  ];
  if (sh.getLastRow() === 0 || sh.getRange(1,1).getValue() === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  applyHeaderStyle(sh, headers.length);
  Logger.log('[Setup] Players OK (31 cols)');
}

/**
 * _setupLinks(ss) [→ Contexto_Base_Web.md §02B051]
 */
function _setupLinks(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.LINKS);
  var headers = [
    'N°','Tag','Nombre','Nom_Multi','Préstamo','Clan','ClanTag','Rango',
    'WSP','RoyaleAPI','Mazo','Mazo2','CWStats','Render'
  ];
  if (sh.getLastRow() === 0 || sh.getRange(1,1).getValue() === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  applyHeaderStyle(sh, headers.length);
  Logger.log('[Setup] Links OK (14 cols)');
}

/**
 * _setupAlertasHistorialGuerra(ss) [→ Contexto_Base_Web.md §02B012]
 */
function _setupAlertasHistorialGuerra(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.ALERTAS_HISTORIAL_GUERRA);
  var encabezados = AHG_ENCABEZADOS; // 20_HistorialGuerraJugador.gs
  if (sh.getMaxColumns() < encabezados.length) sh.insertColumnsAfter(sh.getMaxColumns(), encabezados.length - sh.getMaxColumns()); // 6-nov-2026 (tanda 7, Clanes por Tag)
  sh.getRange(1, 1, 1, encabezados.length).setValues([encabezados]);
  // FIX (23-ago-2026, pedido del usuario): mismo estilo que T_Lista — antes [→ Contexto_Base_Web.md §02B013]
  applyHeaderStyle(sh, encabezados.length);

  // Bordes grises + centrado sobre las filas de datos que ya existan (p.ej. [→ Contexto_Base_Web.md §02B014]
  if (sh.getLastRow() >= 2) {
    applyBorderCenter(sh.getRange(2, 1, sh.getLastRow() - 1, encabezados.length));
  }

  var opsEstado = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Pendiente', 'Resuelto'], true).setAllowInvalid(false).build();
  // Rango amplio (hasta fila 2000) para que la validación ya cubra filas que [→ Contexto_Base_Web.md §02B015]
  sh.getRange(2, AHG.ESTADO, 1999, 1).setDataValidation(opsEstado);
}

/**
 * _setupConflictos(ss) [→ Contexto_Base_Web.md §02B087]
 */
function _setupConflictos(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.CONFLICTOS);
  var headers = ['Tag', 'Nombre', 'Motivo'];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  // FIX (04-sep-2026): usaba CC.NOMBRE/CC.MOTIVO (variable global de la hoja [→ Contexto_Base_Web.md §02B088]
  sh.getRange(1, CFC.NOMBRE).setNote('Solo informativo, no se usa para el match (el match es por Tag).');
  sh.getRange(1, CFC.MOTIVO).setNote('Texto libre: por qué se agregó este clan a la lista de conflicto.');
  if (sh.getLastRow() >= 2) {
    applyBorderCenter(sh.getRange(2, 1, sh.getLastRow() - 1, headers.length));
  }
  Logger.log('[Setup] Conflictos OK');
}

/**
 * _setupGrupoVerificado(ss) [→ Contexto_Base_Web.md §02B089]
 */
function _setupGrupoVerificado(ss) {
  var sh = _getOrCreateSheet(ss, CFG.SHEETS.GRUPO_VERIFICADO);
  var headers = ['Tag', 'Nombre', 'Fecha_Registro', 'Registrado_Por'];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
  sh.getRange(1, GV.NOMBRE).setNote('Informativa, para auditar a simple vista. Se refresca sola al confirmar -- no editar a mano.');
  sh.getRange(1, GV.TAG).setNote('Estar en esta hoja YA ES la confirmación (no hay columna Sí/No). Para "desverificar" a alguien, borrar su fila.');
  _protegerSoloAdvertencia(sh);
  Logger.log('[Setup] Grupo_Verificado OK');
}

// ----- Notas de columna: texto de cada nota y mecanismo que las escribe -----

/**
 * _definicionNotasColumnas_() [→ Contexto_Base_Web.md §PF286]
 * Devuelve { nombre de hoja: [ { col, enc, texto } ] }. `col` sale de las constantes de columnas (ASC, etc.) para que la nota siga a su columna si se reordenan; `enc` es el encabezado que debe tener esa columna (si no coincide, la nota no se escribe); `texto` es lo que ve la usuaria, sin el prefijo.
 * Es una función y no una variable porque ASC vive en 13_Inactivos_Vetados.gs, que Apps Script carga después de este archivo. Para agregar otra hoja, sumar una clave aquí y llamar a _aplicarNotasColumnasHoja_() desde su _setup…() (o correr aplicarNotasColumnas()).
 * Cada afirmación del texto se contrastó con el código el 21-nov-2026 (24_Historial_Ascensos.gs, 37_Web_API.gs, 40_Web_Noticias.gs); si cambia cómo se escribe una columna, hay que cambiar también su nota.
 */
function _definicionNotasColumnas_() {
  var copia = 'Se copia del Directorio al crear la fila. Puede quedar vacío si la cuenta no estaba en el Directorio.';
  var defs = {};
  defs[CFG.SHEETS.ASCENSOS] = [
    { col: ASC.NUM, enc: 'N°',
      texto: 'Número de fila. Lo reasigna el sistema cada vez que ordena la hoja (por clan y luego por fecha), así que cambia con el tiempo. No lo edites.' },
    { col: ASC.TAG, enc: 'Tag',
      texto: 'Tag de la cuenta, copiado del Directorio al crear la fila. Con la Fecha forma el identificador con que la web busca esta fila: no lo edites.' },
    { col: ASC.NOMBRE, enc: 'Nombre',
      texto: 'Nombre de la cuenta. Se copia del Directorio al crear la fila.' },
    { col: ASC.NOM_MULTI, enc: 'Nom_Multi', texto: copia },
    { col: ASC.INICIALES, enc: 'Iniciales', texto: copia },
    { col: ASC.PERMISO, enc: 'Permiso', texto: copia },
    { col: ASC.INACTIVIDAD, enc: 'Inactividad(d)',
      texto: 'Días de inactividad que mostraba el Directorio al crear la fila. Puede quedar vacío si la cuenta no estaba en el Directorio.' },
    { col: ASC.FECHA, enc: 'Fecha',
      texto: 'Momento en que se registró el cambio o se creó la propuesta. Ordena las filas dentro de cada clan y de ella se calculan Temporada, Semana y Día. Con el Tag identifica la fila en la web: si la cambias a mano, esa fila deja de poder editarse desde la web. Edítala solo para corregir un error.' },
    { col: ASC.CLAN, enc: 'Clan',
      texto: 'Clan de la cuenta al crear la fila (en una propuesta, el que trae CR_Lista).' },
    { col: ASC.CLAN_TAG, enc: 'ClanTag', texto: copia },
    { col: ASC.LIDER, enc: 'Líder', texto: copia },
    { col: ASC.AUTOR, enc: 'Autor',
      texto: 'Quién generó la fila: el sistema escribe «Diana». Un admin con la función «Corregir autor» puede cambiarlo desde la web y entonces se agrega una línea de auditoría al Comentario. No lo edites a mano.' },
    { col: ASC.RANGO, enc: 'Rango',
      texto: 'Rango que tenía la cuenta antes del cambio. En una propuesta, el rango actual de la cuenta. La lista desplegable solo advierte: no bloquea otros valores.' },
    { col: ASC.RANGO_2, enc: 'Rango_2',
      texto: 'Rango que tiene la cuenta después del cambio, o al que se propone pasarla. Queda vacío en las expulsiones, en «Elegible Admin» y en «Ascenso de clan». La lista desplegable solo advierte: no bloquea otros valores.' },
    { col: ASC.TIPO, enc: 'Tipo',
      texto: 'Ascenso o Degradación en los cambios que el sistema detecta; Restitución cuando alguien que salió vuelve (en 7 días) al rango que tenía; en las propuestas de Cambio de rango también Expulsión, Elegible Admin y Ascenso de clan. Lo escribe el sistema; solo puedes cambiar a mano un Ascenso a «Restitución» (por ejemplo, si volvió pasados los 7 días) y se deja de contar como ascenso.' },
    { col: ASC.ESTADO, enc: 'Estado',
      texto: 'Estado de la cuenta en el Directorio al crear la fila. Cuando una propuesta se marca como Realizado, el sistema lo actualiza con el estado de ese momento. La fila se pinta de otro color si es Inactivo.' },
    { col: ASC.COMENTARIO, enc: 'Comentario',
      texto: 'Texto libre. En un cambio detectado el sistema escribe «Ascenso de X a Y en el clan Z»; en una propuesta, el detalle de los requisitos. Al confirmar una propuesta o corregir el autor agrega una línea de auditoría entre corchetes. También se copia a la hoja Comentarios al crear la fila. Puedes editarlo.' },
    { col: ASC.ESTADO_PROPUESTA, enc: 'Estado_Propuesta',
      texto: 'Solo en las filas que vienen de una propuesta de Cambio de rango: Planificado (aún sin aplicar) o Realizado (el Directorio ya muestra el cambio). El sistema la marca Realizado al verificar; también puedes elegirla de la lista. Vacía en los cambios que el sistema detecta solo.' },
    { col: ASC.TSD, enc: TSD_ENCABEZADOS[0],
      texto: 'Número de temporada de la Fecha. Se calcula sola desde la Fecha; no la edites.' },
    { col: ASC.TSD + 1, enc: TSD_ENCABEZADOS[1],
      texto: 'Temporada según el calendario de RoyaleAPI, calculada desde la Fecha. No la edites.' },
    { col: ASC.TSD + 2, enc: TSD_ENCABEZADOS[2],
      texto: 'Temporada según el calendario de Supercell (año y mes, como 2026-05), calculada desde la Fecha. No la edites.' },
    { col: ASC.TSD + 3, enc: TSD_ENCABEZADOS[3],
      texto: 'Semana de guerra de la temporada en que cae la Fecha, calculada desde ella. No la edites.' },
    { col: ASC.TSD + 4, enc: TSD_ENCABEZADOS[4],
      texto: 'Día de la semana de la Fecha (de Domingo a Sábado), calculado desde ella. No lo edites.' },
    { col: ASC.PAR_ID, enc: ASC_PAR_ENCABEZADO,
      texto: 'Id del par de CR_Lista (el del Ascenso, «A_…») que generó la propuesta. Sirve para saber contra qué requisitos evaluarla y a qué corrida pertenece. Vacío en los cambios que el sistema detecta solo. No lo edites a mano.' }
  ];

  // Pendientes (21-nov-2026): la escribe updatePendientesSheet() (17_GuerraSheet.gs). Las columnas son fijas; el encabezado `enc` evita poner una nota en otra columna.
  var borra = 'Esta hoja se borra y se reescribe entera en cada actualización: lo que escribas a mano se pierde. En un día sin guerra solo dice «No es día de guerra».';
  defs[CFG.SHEETS.PENDIENTES] = [
    { col: 1, enc: 'N°', texto: 'Número de fila de esta lista. ' + borra },
    { col: 2, enc: 'Tag',
      texto: 'Tag de la cuenta. Solo salen los miembros de los clanes Terna que hoy todavía tienen ataques por usar.' },
    { col: 3, enc: 'Nombre',
      texto: 'Nombre en el juego, tomado de la lista de miembros del clan (si no aparece ahí, el que trae la guerra).' },
    { col: 4, enc: 'Nom_Multi',
      texto: 'Se copia del Directorio. Esta columna se oculta por defecto.' },
    { col: 5, enc: 'Préstamo',
      texto: 'Se copia del Directorio. Esta columna se oculta por defecto.' },
    { col: 6, enc: 'Clan',
      texto: 'Clan en el que está hoy la cuenta, con el nombre que trae la API.' },
    { col: 7, enc: 'Faltantes',
      texto: 'Ataques que le faltan hoy: 4 menos los ataques usados (se toma el mayor entre la caché de la API y la hoja Guerra). Solo salen cuentas con 1 o más. Las filas van ordenadas por clan, luego por más faltantes y luego por nombre, y se pintan según la cantidad (4, de 2 a 3, y 1).' },
    { col: 8, enc: 'Celular',
      texto: 'Celular del Directorio, solo con dígitos. Queda vacío si la cuenta no tiene.' },
    { col: 9, enc: 'WSP',
      texto: 'Enlace de WhatsApp armado con el prefijo y el celular del Directorio. Solo aparece si la cuenta tiene celular.' },
    { col: 10, enc: 'RoyaleAPI',
      texto: 'Enlace al perfil de la cuenta en RoyaleAPI.' }
  ];

  // Mensajes (21-nov-2026): la escribe generarTodosMensajes() (30_Mensajes.gs).
  var regenera = 'Esta hoja se borra y se reescribe entera cada vez que se generan los mensajes: lo que escribas a mano se pierde.';
  defs[CFG.SHEETS.MENSAJES] = [
    { col: MC.NUM, enc: 'N°', texto: 'Número de fila, según el orden final de los mensajes. ' + regenera },
    { col: MC.FECHA, enc: 'Fecha',
      texto: 'Momento en que se generaron los mensajes. Todas las filas de una misma corrida llevan la misma fecha.' },
    { col: MC.TEMPORADA, enc: 'Temporada', texto: 'Temporada que estaba en curso al generar los mensajes.' },
    { col: MC.SEMANA, enc: 'Semana', texto: 'Semana de guerra de esa temporada al generar los mensajes.' },
    { col: MC.DIA, enc: 'Dia',
      texto: 'Día de guerra en que se generaron, como letra: L lunes, M martes, X miércoles, J jueves, V viernes, S sábado, D domingo.' },
    { col: MC.PERIOD, enc: 'PeriodIndex',
      texto: 'Contador de días de guerra que da la API; cada 7 forman una semana.' },
    { col: MC.N1, enc: 'N1°', texto: 'Número de la categoría, por orden de aparición en la hoja.' },
    { col: MC.CATEGORIA, enc: 'Categoría',
      texto: 'Categoría del mensaje. Las dinámicas se arman con datos del momento; las estáticas vienen de plantillas de Google Docs.' },
    { col: MC.N2, enc: 'N2°', texto: 'Número de la subcategoría dentro de su categoría.' },
    { col: MC.SUBCATEGORIA, enc: 'Subcategoría', texto: 'Subcategoría del mensaje dentro de su categoría.' },
    { col: MC.N3, enc: 'N3°', texto: 'Número del mensaje dentro de su subcategoría.' },
    { col: MC.CLAN, enc: 'Clan',
      texto: 'Clan al que va el mensaje. Los mensajes generales van al Chat General, que se llama «' + CLAN_CHAT_GENERAL + '».' },
    { col: MC.RANGO, enc: 'Rango',
      texto: 'Solo lo llenan los mensajes que se ordenan por el rango de la cuenta en el Directorio (por ejemplo, los de pendientes de guerra). En el resto queda vacío.' },
    { col: MC.TIPO, enc: 'Tipo',
      texto: 'Dinámico (armado con datos del momento) o Estático (texto de una plantilla de Google Docs).' },
    { col: MC.CONTENIDO, enc: 'Contenido',
      texto: 'Texto del mensaje, listo para copiar y enviar.' },
    { col: MC.CLAN_TAG, enc: 'Clan_Tag',
      texto: 'Tag del clan de la columna Clan. Queda vacío en el Chat General y en lo que no es un clan Terna. El clan se identifica por este Tag, no por el nombre.' }
  ];

  // Nuevos (21-nov-2026): encabezados en la fila 3. Contrastado con 14_Nuevos_RoyaleAPI.gs (_refrescarColumnasFijasNuevos_Paso2_ColumnasFijas, _aplicarImportacionNuevos, _renumerarNuevos) y 11_DirectorioSheet.gs (_leerDirectorioFisicoComoDC).
  var delDir = ' Se copia del Directorio en cada refresco de la hoja si el Tag está en el Directorio; un cambio a mano se pierde, así que edítalo en el Directorio.';
  defs[CFG.SHEETS.NUEVOS] = [
    { col: NC.NUM, enc: 'N°',
      texto: 'Número de fila. Lo reasigna el sistema (1, 2, 3…) cada vez que importa, purga o reordena la hoja, así que cambia con el tiempo. No lo edites.' },
    { col: NC.TAG, enc: 'Tag',
      texto: 'Tag de la cuenta, con #. Lo escribe el sistema al crear la fila, con lo que envía Tampermonkey o con las correcciones de guerra, y después se conserva. Es la clave con que se busca la fila: no lo edites.' },
    { col: NC.NOMBRE, enc: 'Nombre', texto: 'Nombre de la cuenta.' + delDir },
    { col: NC.NOM_MULTI, enc: 'Nom_Multi', texto: 'Nombre de multicuenta. Puede quedar vacío.' + delDir },
    { col: NC.NIVEL, enc: 'Nivel',
      texto: 'Nivel de la cuenta. Sale de la hoja Players (dato de la API de Clash Royale) a través del Directorio. Puede quedar vacío si Players no tiene la cuenta. Un cambio a mano se pierde.' },
    { col: NC.COPAS, enc: 'Copas',
      texto: 'Copas (trofeos) de la cuenta. Sale de la hoja Players (API de Clash Royale) a través del Directorio. Puede quedar vacío si Players no tiene la cuenta. Un cambio a mano se pierde.' },
    { col: NC.V_GUERRA, enc: 'V_Guerra',
      texto: 'Victorias de guerra de clanes de la cuenta. Sale de la hoja Players (API de Clash Royale) a través del Directorio. Puede quedar vacío si no hay dato. Un cambio a mano se pierde.' },
    { col: NC.INACTIVIDAD, enc: 'Días inactivo',
      texto: 'Días desde la última conexión de la cuenta. Los calcula el Directorio con la API de Clash Royale; aquí solo se copian. Puede quedar vacío. Un cambio a mano se pierde.' },
    { col: NC.CELULAR, enc: 'Celular',
      texto: 'Celular de la cuenta, solo dígitos.' + delDir + ' Puede quedar vacío.' },
    { col: NC.ROYALE_API, enc: 'RoyaleAPI',
      texto: 'Enlace «Link» al perfil de la cuenta en RoyaleAPI, armado con el Tag. El sistema lo vuelve a escribir en cada refresco e importación; un cambio a mano se pierde.' },
    { col: NC.CLAN, enc: 'Clan',
      texto: 'Clan actual de la cuenta, copiado del Directorio. No es el clan de cada semana del historial: ese está en la columna Clan de cada bloque de fecha. Con esta columna se ordena la hoja y se colorean las filas. Puede quedar vacío si la cuenta no está en el Directorio.' }
  ];

  // Control (21-nov-2026): encabezados en la fila 3. Contrastado con updateControlSheet(), _asegurarColumnasClanTagEstadoControl_(), _calcAlerta() y _getAscensoPorTag_() (22_ControlCalendario.gs, 11_DirectorioSheet.gs).
  var ctl = ' Control se borra y se reescribe entera en cada corrida: para cambiar el dato edita la hoja de origen, no esta.';
  defs[CFG.SHEETS.CONTROL] = [
    { col: 1, enc: 'N°', texto: 'Número de fila. Se reinicia en cada corrida.' + ctl },
    { col: 2, enc: 'Tag', texto: 'Tag de la cuenta, tomado del Directorio. Se repite en cada fila del jugador si tiene registros en más de un clan Terna.' },
    { col: 3, enc: 'Nombre', texto: 'Nombre de la cuenta, tomado del Directorio.' },
    { col: 4, enc: 'Nom_Multi', texto: 'Nombre de multicuenta. Se escribe a mano en el Directorio; aquí solo se copia. Puede quedar vacío.' },
    { col: 5, enc: 'Clan',
      texto: 'Clan de los registros de esa fila. Si el jugador tiene registros en varios clanes Terna hay una fila por clan: la del clan actual va primero (Estado «Activo») y las demás quedan como «Inactivo».' },
    { col: 6, enc: 'Rango', texto: 'Rango de la cuenta en el clan, tomado del Directorio (dato de la API de Clash Royale). Es el rango que usa la columna Ascenso. Puede quedar vacío.' },
    { col: 7, enc: 'Iniciales', texto: '«Sí» si el nombre de la cuenta empieza con el prefijo de los clanes Terna; «No» si no. Lo calcula el Directorio.' },
    { col: 8, enc: 'Celular', texto: 'Celular de la cuenta, solo dígitos. Se escribe a mano en el Directorio; aquí solo se copia. Puede quedar vacío.' },
    { col: 9, enc: 'Nivel', texto: 'Nivel de la cuenta (API de Clash Royale y hoja Players). Queda vacío si no hay dato.' },
    { col: 10, enc: 'Copas', texto: 'Copas (trofeos) de la cuenta según la API del clan. Queda en 0 si no hay dato.' },
    { col: 11, enc: 'V_Guerra', texto: 'Victorias de guerra de clanes de la cuenta (API de Clash Royale, con respaldo en Players). Puede quedar vacío si ninguna fuente tiene el dato.' },
    { col: 12, enc: 'Permiso', texto: 'Sí o No. Se escribe a mano en el Directorio; aquí solo se copia. Puede quedar vacío.' },
    { col: 13, enc: 'Días inactivo',
      texto: 'Días desde la última conexión de la cuenta, calculados con la API de Clash Royale. Vale 999 si la API no entregó la última conexión. Se repite igual en todas las filas del jugador.' },
    { col: 14, enc: 'Alerta',
      texto: 'La calcula el Directorio y puede juntar varias: «Candidato a expulsión» (cuenta activa con 3 o más días de inactividad), «Reactivado» (estaba inactiva y volvió a estar activa) y «Pendiente» (falta el celular o las Iniciales están en «No»). Queda vacía si no aplica ninguna.' },
    { col: 15, enc: 'Ataques pendientes',
      texto: 'Vale «Si» (sin tilde) solo en día de guerra y solo en la fila activa del jugador, cuando tiene menos de 4 ataques hoy (se toma el mayor entre la API y la hoja Guerra). En las demás filas y fuera de los días de guerra queda vacía.' },
    { col: 16, enc: 'Ascenso',
      texto: '«Sí» o «No» según los requisitos de Ascenso de Cambio de rango (en un Colíder, «Sí» es subir de clan o ser elegible para administración), sobre la temporada que muestra la hoja: con la corrida de esa temporada de CR_Lista o, si no tiene, con los criterios de la corrida vigente. Usa el mismo filtro de presencia de Cambio de rango: no cuentan las semanas reconstruidas sin actividad, anteriores al ingreso o de cuando no estaba en Terna, y el promedio se divide solo entre las semanas contadas. Queda vacía en el Líder, si no tiene ninguna semana contada y mientras la corrida tenga semanas sin terminar, salvo el domingo de coliseo para quien ya hizo sus 4 ataques o tiene ese día «Justificado». «Ya cambió» = ya tuvo un cambio de rango en esa corrida y, como en Cambio de rango, no se lo vuelve a evaluar. Se repite igual en todas las filas del jugador.' },
    { col: CONTROL_COL_CLAN_TAG, enc: 'Clan_Tag',
      texto: 'Tag del clan de esa fila. El clan se identifica por este Tag, no por el nombre.' },
    { col: CONTROL_COL_ESTADO, enc: 'Estado',
      texto: '«Activo» si el clan de la fila es el clan actual del jugador en el Directorio; «Inactivo» en las demás filas del jugador (clanes donde tuvo registros y ya no está).' }
  ];

  // Directorio (21-nov-2026, PF286 punto 17 b): encabezados en la fila 1. Contrastado con updateDirectorioSheet(), _construirFila(), _construirFilasDirectorio(), _calcJugador(), _calcAlerta(), moverComentarioFila() (11_DirectorioSheet.gs), _construirFilaInactiva() (13_Inactivos_Vetados.gs), _obtenerDatosSinEtiqueta() (30_Mensajes.gs) y onEditTrigger() (00_Main.gs).
  var dirBorra = ' La hoja se borra y se reescribe entera en cada actualización: un cambio a mano en esta columna se pierde.';
  var dirManual = ' Se escribe a mano y el sistema la conserva en cada actualización.';
  var dirCsv = ' Si la dejas vacía y Backup_Directorio.csv todavía tiene el dato, el sistema lo restaura.';
  defs[CFG.SHEETS.DIRECTORIO] = [
    { col: IC.NUM, enc: 'N°', texto: 'Número de fila. Se reasigna en cada actualización según el orden de la hoja: primero las cuentas activas (por clan, rango y copas) y después los administradores que ya no están en ningún clan.' + dirBorra },
    { col: IC.TAG, enc: 'Tag', texto: 'Tag de la cuenta en Clash Royale. Viene de la lista de miembros de la API; con él el sistema reconoce a la cuenta en todas las hojas, así que no lo edites.' },
    { col: IC.NOMBRE, enc: 'Nombre', texto: 'Nombre de la cuenta. Se toma de la API en cada actualización; en un administrador que ya no está en un clan queda el último que se guardó.' + dirBorra },
    { col: IC.JUGADOR, enc: 'Jugador', texto: 'Lo calcula el sistema: el Nom_Multi con el nombre de la cuenta entre paréntesis, o solo el nombre si no hay Nom_Multi. Si varias cuentas comparten celular, junta los nombres del grupo.' + dirBorra },
    { col: IC.NOM_MULTI, enc: 'Nom_Multi', texto: 'Nombre de la persona dueña de varias cuentas.' + dirManual + dirCsv },
    { col: IC.PRESTAMO, enc: 'Préstamo', texto: 'A quién se prestó la cuenta.' + dirManual + ' Si borras el dato a propósito, se respeta (solo se restaura desde el CSV cuando la cuenta no tiene fila en la hoja).' },
    { col: IC.MULTICUENTA, enc: 'Multicuenta', texto: 'Sí si otra cuenta comparte el mismo celular o el mismo Usuario_Wsp; No en los demás casos. La calcula el sistema aunque la celda tenga lista Sí/No: no sirve cambiarla a mano.' },
    { col: IC.CLAN, enc: 'Clan', texto: 'Nombre del clan donde está la cuenta hoy (API). En un administrador que ya no está en un clan del sistema queda vacío.' + dirBorra },
    { col: IC.CLAN_TAG, enc: 'ClanTag', texto: 'Tag del clan donde está la cuenta hoy (API). Con este Tag, y no con el nombre, se identifica al clan. En un administrador que ya no está en un clan del sistema queda vacío.' + dirBorra },
    { col: IC.RANGO, enc: 'Rango', texto: 'Rango en el clan según la API: Líder, Colíder, Veterano o Miembro. Para cambiarlo hay que hacerlo en el juego; aquí se refleja en la siguiente actualización.' + dirBorra },
    { col: IC.LIDER, enc: 'Líder', texto: 'Líder del clan de la cuenta, tomado de la lista de miembros del clan en la API.' + dirBorra },
    { col: IC.PREFIJO, enc: 'Prefijo', texto: 'Prefijo telefónico del país del celular, solo dígitos.' + dirManual + ' Si queda vacío se usa el prefijo por defecto de la configuración (CFG.PREFIJO_DEFAULT).' },
    { col: IC.CELULAR, enc: 'Celular', texto: 'Celular de la cuenta, solo dígitos (mínimo 7; si tiene menos, se descarta). Se escribe a mano. Si queda vacío se intenta restaurar desde Backup_Directorio.csv y, si tampoco está allí, desde la propiedad de respaldo CELULARES_RESPALDO_MANUAL_JSON. Con él se detectan las multicuentas y se arma el enlace de WhatsApp. Hay que llenar al menos uno de los dos: Celular o Usuario_Wsp.' },
    { col: IC.WSP_G, enc: 'WSP(G)', texto: 'Sí si el jugador está en el grupo de WhatsApp de su clan; No si no está. Se escribe a mano (lista Sí/No); el sistema solo acepta Sí o No y la conserva.' + dirCsv },
    { col: IC.ETIQUETA, enc: 'Etiqueta', texto: 'Sí si la cuenta ya puso su nombre de Clash Royale como etiqueta de miembro en el grupo de WhatsApp. Se escribe a mano (lista Sí/No). Los mensajes piden la etiqueta a las cuentas activas de los clanes Terna que no tienen Sí y que tienen Celular o Usuario_Wsp.' + dirCsv },
    { col: IC.PERMISO, enc: 'Permiso', texto: 'Sí o No, a mano (lista desplegable). El sistema la conserva y otras hojas (Control e Historial_A/D) la copian de aquí.' + dirCsv },
    { col: IC.INICIALES, enc: 'Iniciales', texto: 'Sí si el nombre de la cuenta empieza con el prefijo de los clanes Terna; No en los demás casos. La calcula el sistema aunque la celda tenga lista Sí/No: no sirve cambiarla a mano.' },
    { col: IC.ESTADO, enc: 'Estado', texto: 'Activo si la cuenta está hoy en la lista de miembros de un clan que el sistema sigue; Inactivo si es un administrador que ya no está. Las cuentas inactivas que no son administradoras no se muestran aquí: quedan en la hoja Inactivos.' },
    { col: IC.ADMIN, enc: 'Admin', texto: 'Sí si la cuenta es de un administrador. Se escribe a mano (lista Sí/No) y el sistema la conserva. Un administrador que sale del clan sigue apareciendo en esta hoja; al cambiarla, la hoja Administradores se sincroniza.' },
    { col: IC.VETADO, enc: 'Vetado', texto: 'Sí si la cuenta está vetada. Se escribe a mano (lista Sí/No). El sistema la fuerza a Sí si la cuenta está en el clan de vetados o en el registro de vetados confirmados, aunque la celda llegue vacía o con No.' },
    { col: IC.RAZON, enc: 'Razón', texto: 'Razón del veto o de la salida; solo acepta las de la lista desplegable (cualquier otro valor se borra). Al editarla, el cambio se copia a la hoja Vetados. Si la cuenta está en el clan de vetados y la dejas vacía, el sistema pone el nombre de ese clan.' },
    { col: IC.FECHA_ING, enc: 'Fecha_ing', texto: 'Fecha de ingreso de la cuenta. Se conserva lo que haya, y una cuenta nueva sin historial recibe la fecha de la actualización. Aun así el sistema la puede corregir con la primera fila real de la hoja Guerra: hacia atrás siempre, y hacia adelante solo si detecta que la cuenta salió y reingresó.' },
    { col: IC.FECHA_LIM, enc: 'Fecha_lim', texto: 'Plazo para ponerse las iniciales del clan: 7 días después de la Fecha_ing. Queda vacía si la cuenta ya tiene las iniciales o no tiene Fecha_ing.' + dirBorra },
    { col: IC.VIGENCIA, enc: 'Vigencia', texto: 'Fecha y hora de la última conexión de la cuenta según la API.' + dirBorra },
    { col: IC.INACTIVIDAD, enc: 'Inactividad(d)', texto: 'Días desde la última conexión, contados con la Vigencia. Vale 999 si la API no entrega esa fecha.' + dirBorra },
    { col: IC.ALERTA, enc: 'Alerta', texto: 'Lo calcula el sistema y puede juntar varias separadas por coma: «Candidato a expulsión» (cuenta activa con 3 o más días de inactividad), «Reactivado» (estaba Inactivo y ahora está Activo) y «Pendiente» (sin celular o sin iniciales).' + dirBorra },
    { col: IC.RANKING, enc: 'Ranking', texto: 'Puesto de la cuenta dentro de su clan según la API.' + dirBorra },
    { col: IC.RANKING_P, enc: 'Ranking_p', texto: 'Puesto anterior de la cuenta dentro de su clan (campo previousClanRank de la API).' + dirBorra },
    { col: IC.COMENTARIO, enc: 'Comentario', texto: 'Escribe aquí un comentario sobre la cuenta. Al guardar la celda, el sistema lo copia a la hoja Comentarios (con fecha, Tag, nombre, clan, rango y líder) y deja esta celda vacía.' },
    { col: IC.USUARIO_WSP, enc: 'Usuario_Wsp', texto: 'Usuario de WhatsApp de la cuenta, tal como lo escribe la persona (sin espacios). Es una alternativa al Celular: hay que llenar al menos uno de los dos, y si la cuenta tiene Usuario_Wsp el Celular es opcional.' + dirManual + ' Si la cuenta no tiene fila en la hoja y Backup_Directorio.csv todavía tiene el dato, el sistema lo restaura; si borras la celda a propósito, se respeta.' }
  ];

  // 29-nov-2026 (PF591 A.2): el resto de las hojas, una función por tema; las notas sin `col` buscan su columna por el encabezado.
  _notasColumnasRegistros_(defs);
  _notasColumnasDerivadasDirectorio_(defs);
  _notasColumnasAdminLinksPlayers_(defs);
  _notasColumnasClanExtra_(defs);
  _notasColumnasGuerra_(defs);
  _notasColumnasAlertasIndice_(defs);
  _notasColumnasTorneosSorteos_(defs);
  _notasColumnasTLista_(defs);
  _notasColumnasControlGrid_(defs);
  _notasColumnasSLista_(defs);
  _notasColumnasCRLista_(defs);
  return defs;
}

/**
 * _notasTSD_(fuente) [→ Contexto_Base_Web.md §PF591]
 * Las 5 notas de las columnas Temporada, Temporada RoyaleAPI, Temporada Supercell, Semana y Día que _completarTSDEnHoja_() (24_Historial_Ascensos.gs) calcula desde la Fecha de la fila. `fuente` es el nombre de la columna de la que salen (siempre «Fecha» en las hojas que la usan).
 */
function _notasTSD_(fuente) {
  return [
    { enc: TSD_ENCABEZADOS[0], texto: 'Número de temporada de la ' + fuente + '. Se calcula sola desde la ' + fuente + ' (se recalcula entera al reordenar la hoja); no la edites.' },
    { enc: TSD_ENCABEZADOS[1], texto: 'Temporada según el calendario de RoyaleAPI, calculada desde la ' + fuente + '. No la edites.' },
    { enc: TSD_ENCABEZADOS[2], texto: 'Temporada según el calendario de Supercell (año y mes, como 2026-05), calculada desde la ' + fuente + '. No la edites.' },
    { enc: TSD_ENCABEZADOS[3], texto: 'Semana de guerra de la temporada en que cae la ' + fuente + ', calculada desde ella. No la edites.' },
    { enc: TSD_ENCABEZADOS[4], texto: 'Día de la semana de la ' + fuente + ' (de Domingo a Sábado), calculado desde ella. No lo edites.' }
  ];
}

// ----- Notas de columna: hojas de registro (Historial_I/S, Comentarios, Calendario_2) -----

/**
 * _notasColumnasRegistros_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega a `defs` las notas de Historial_I/S (la escribe _updateHistorial(), 24_Historial_Ascensos.gs), Comentarios (moverComentarioFila(), 11_DirectorioSheet.gs; _webAgregarComentarioVeto(), 13_Inactivos_Vetados.gs; _copiarComentarioAscensoAComentarios(), 24_Historial_Ascensos.gs) y Calendario_2 (updateCalendario2(), 22_ControlCalendario.gs). Contrastado con ese código el 29-nov-2026.
 */
function _notasColumnasRegistros_(defs) {
  defs[CFG.SHEETS.HISTORIAL] = [
    { enc: 'N°', texto: 'Número de fila. Lo reasigna el sistema (1, 2, 3…) cada vez que reordena la hoja (por clan, fecha, Tag y movimiento). No lo edites.' },
    { enc: 'Fecha', texto: 'Momento de la corrida en que el sistema detectó el movimiento, no la hora exacta del cambio en el juego. De ella se calculan Temporada, Semana y Día.' },
    { enc: 'Tag', texto: 'Tag de la cuenta (con #).' },
    { enc: 'Nombre', texto: 'Nombre de la cuenta en el momento del movimiento: en un ingreso sale del Directorio y en una salida, del último Backup_Directorio.csv. No cambia después.' },
    { enc: 'Movimiento', texto: 'Lo escribe el sistema: Ingreso (primera vez que la cuenta figura en ese clan), Reingreso (vuelve a un clan donde ya había estado) o Salida (dejó de estar activa en ese clan, por irse o por pasar a otro). «Expulsión» tiene color propio y se trata como salida, pero la detección automática no la escribe. Solo se registran movimientos de los clanes Terna.' },
    { enc: 'Clan', texto: 'Clan donde ocurrió el movimiento. En una salida, el clan del que salió la cuenta. Las filas se ordenan por este clan, en el orden de la hoja Clan.' },
    { enc: 'ClanTag', texto: 'Tag del clan de la columna Clan. Con este Tag, y no con el nombre, el sistema evita repetir un ingreso o una salida del mismo clan.' }
  ].concat(_notasTSD_('Fecha'));

  defs[CFG.SHEETS.COMENTARIOS] = [
    { enc: 'N°', texto: 'Número correlativo: el sistema lo escribe al agregar la fila (el número de la última fila ocupada en ese momento). No lo edites.' },
    { enc: 'Fecha', texto: 'Momento en que se registró el comentario. De ella se calculan Temporada, Semana y Día.' },
    { enc: 'Tag', texto: 'Tag de la cuenta a la que se refiere el comentario, copiado del Directorio (o de Historial_A/D si el comentario nació de un ascenso o una degradación).' },
    { enc: 'Nombre', texto: 'Nombre de la cuenta en el momento de guardar el comentario. No se actualiza después.' },
    { enc: 'Nom_Multi', texto: 'Nombre de multicuenta de la cuenta al guardar el comentario (en los comentarios de Historial_A/D, el Nom_Multi o, si no tiene, el nombre). No se actualiza después.' },
    { enc: 'ClanTag', texto: 'Tag del clan de la cuenta al guardar el comentario.' },
    { enc: 'Clan', texto: 'Clan de la cuenta al guardar el comentario. No se actualiza después.' },
    { enc: 'Rango', texto: 'Rango de la cuenta al guardar el comentario; en los comentarios de ascensos y degradaciones, el rango nuevo.' },
    { enc: 'Líder', texto: 'Líder del clan de la cuenta al guardar el comentario.' },
    { enc: 'Comentario', texto: 'Texto del comentario. Lo que alguien escribe en la columna Comentario del Directorio se copia aquí y esa celda queda vacía; el sistema también agrega aquí el comentario de cada cambio de rango detectado y el aviso de cada veto hecho desde la web.' }
  ].concat(_notasTSD_('Fecha'));

  defs[CFG.SHEETS.CALENDARIO2] = [
    { enc: 'N°', texto: 'Número correlativo de la fila. Lo escribe el sistema al crearla.' },
    { enc: 'Fecha', texto: 'Día en que la nota se copió por primera vez a esta hoja. No cambia cuando la nota se actualiza.' },
    { enc: 'Temporada', texto: 'Temporada en curso cuando se copió la nota. Con la Semana y el Día identifica la fila: updateCalendario2() actualiza la fila que ya existe para esa combinación en vez de crear otra.' },
    { enc: 'Semana', texto: 'Semana de la temporada (1 a 5) de la fila de tareas del Calendario donde está la nota.' },
    { enc: 'Día', texto: 'Día de la semana de la nota, como letra: L lunes, M martes, X miércoles, J jueves, V viernes, S sábado, D domingo.' },
    { enc: 'Nota', texto: 'Texto de la nota escrito en la fila de tareas de esa semana del Calendario. Cuando el texto cambia en el Calendario, el sistema lo actualiza aquí en la siguiente sincronización; las notas vacías no se copian.' }
  ];
}

// ----- Notas de columna: hojas que se arman a partir del Directorio (Inactivos, Vetados, Multicuentas) -----

/**
 * _notasColumnasDerivadasDirectorio_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega las notas de Inactivos (_updateInactivos() y _construirFilaInactiva(), 13_Inactivos_Vetados.gs), Vetados (_updateVetados(), _upsertVetadoDesdeWeb() y sincronizarRazonHaciaDirectorio(), mismo archivo) y Multicuentas (_updateMulticuentas(), mismo archivo). Contrastado con ese código el 29-nov-2026.
 */
function _notasColumnasDerivadasDirectorio_(defs) {
  var inaCopia = ' Se proyecta desde el Directorio cada vez que se actualiza la hoja.';
  var inaManual = ' Se puede escribir aquí a mano: el sistema lo conserva mientras el Directorio y el respaldo no traigan ese dato.';
  defs[CFG.SHEETS.INACTIVOS] = [
    { enc: 'N°', texto: 'Número de fila. Lo reasigna el sistema (1, 2, 3…) en cada actualización, con la hoja ordenada por Jugador y luego por Nombre. No lo edites.' },
    { enc: 'Tag', texto: 'Tag de la cuenta. Aquí van las cuentas inactivas que no son administradoras ni están vetadas, y las no administradoras que están activas en el clan de vetados.' },
    { enc: 'Nombre', texto: 'Nombre de la cuenta.' + inaCopia },
    { enc: 'Jugador', texto: 'Nom_Multi con el nombre de la cuenta entre paréntesis, o solo el nombre si no hay Nom_Multi. Lo calcula el Directorio.' + inaCopia },
    { enc: 'Nom_Multi', texto: 'Nombre de la persona dueña de varias cuentas.' + inaCopia + inaManual },
    { enc: 'Préstamo', texto: 'A quién se prestó la cuenta.' + inaCopia + inaManual },
    { enc: 'Multicuenta', texto: 'Sí si otra cuenta comparte el mismo celular o el mismo Usuario_Wsp; No en los demás casos. La calcula el sistema.' + inaCopia },
    { enc: 'Clan', texto: 'Último clan registrado de la cuenta.' + inaCopia },
    { enc: 'ClanTag', texto: 'Tag del clan de la columna Clan. Con este Tag, y no con el nombre, se identifica al clan.' + inaCopia },
    { enc: 'Rango', texto: 'Último rango registrado de la cuenta en ese clan.' + inaCopia },
    { enc: 'Líder', texto: 'Líder del clan de la columna Clan.' + inaCopia },
    { enc: 'Prefijo', texto: 'Prefijo telefónico del país del celular, solo dígitos.' + inaCopia + inaManual },
    { enc: 'Celular', texto: 'Celular de la cuenta, solo dígitos (mínimo 7).' + inaCopia + inaManual },
    { enc: 'WSP(G)', texto: 'Sí si el jugador está en el grupo de WhatsApp de su clan; No si no está.' + inaCopia },
    { enc: 'Etiqueta', texto: 'Sí si la cuenta puso su nombre de Clash Royale como etiqueta de miembro en el grupo de WhatsApp.' + inaCopia },
    { enc: 'Permiso', texto: 'Sí o No (lista desplegable).' + inaCopia },
    { enc: 'Iniciales', texto: 'Sí si el nombre de la cuenta empieza con el prefijo de los clanes Terna; No en los demás casos.' + inaCopia },
    { enc: 'Estado', texto: 'Inactivo en casi todas las filas; Activo solo en las cuentas que están activas en el clan de vetados.' + inaCopia },
    { enc: 'Admin', texto: 'Los administradores nunca se muestran en esta hoja (siempre permanecen en el Directorio), así que aquí queda vacía o en No.' + inaCopia },
    { enc: 'Vetado', texto: 'Sí si la cuenta está vetada.' + inaCopia + inaManual },
    { enc: 'Razón', texto: 'Razón del veto o de la salida, de la lista de razones válidas.' + inaCopia + inaManual },
    { enc: 'Fecha_ing', texto: 'Fecha de ingreso de la cuenta, tal como la tenía el Directorio.' + inaCopia },
    { enc: 'Fecha_lim', texto: 'Plazo para ponerse las iniciales del clan (7 días después de la Fecha_ing), tal como lo tenía el Directorio.' + inaCopia },
    { enc: 'Vigencia', texto: 'Fecha y hora de la última conexión de la cuenta según la API, tal como la tenía el Directorio.' + inaCopia },
    { enc: 'Inactividad(d)', texto: 'Días desde la última conexión, calculados por el Directorio con la Vigencia (999 si la API no la entrega).' + inaCopia },
    { enc: 'Alerta', texto: 'Alerta calculada por el Directorio (por ejemplo «Candidato a expulsión» o «Pendiente»).' + inaCopia },
    { enc: 'Ranking', texto: 'Puesto de la cuenta dentro de su clan la última vez que se vio, según la API.' + inaCopia },
    { enc: 'Ranking_p', texto: 'Puesto anterior de la cuenta dentro de su clan (campo previousClanRank de la API).' + inaCopia },
    { enc: 'Comentario', texto: 'Comentario de la cuenta, tal como lo tenía el Directorio.' + inaCopia },
    { enc: 'Usuario_Wsp', texto: 'Usuario de WhatsApp de la cuenta; alternativa al Celular (hay que tener al menos uno de los dos).' + inaCopia + inaManual }
  ];

  var vetCopia = ' Se copia del Directorio cada vez que se actualiza la hoja (o de Inactivos si la cuenta está allí).';
  defs[CFG.SHEETS.VETADOS] = [
    { enc: 'N°', texto: 'Número de fila. Lo reasigna el sistema en cada actualización, con la hoja ordenada por Razón, luego por Clan y luego por Nombre. No lo edites.' },
    { enc: 'Tag', texto: 'Tag de la cuenta vetada. Aquí salen las cuentas con Vetado = Sí en el Directorio o en Inactivos. Con el Tag el sistema reconoce la fila: no lo edites.' },
    { enc: 'Nombre', texto: 'Nombre de la cuenta.' + vetCopia },
    { enc: 'Nom_Multi', texto: 'Nombre de multicuenta.' + vetCopia },
    { enc: 'Clan', texto: 'Clan de la cuenta.' + vetCopia },
    { enc: 'Rango', texto: 'Rango de la cuenta.' + vetCopia },
    { enc: 'Iniciales', texto: 'Sí si el nombre de la cuenta empieza con el prefijo de los clanes Terna.' + vetCopia },
    { enc: 'Permiso', texto: 'Sí o No.' + vetCopia },
    { enc: 'Estado', texto: 'Estado de la cuenta (Activo o Inactivo).' + vetCopia },
    { enc: 'Razón', texto: 'Razón del veto. Lo que escribas aquí tiene prioridad: el sistema lo conserva y lo copia a la columna Razón del Directorio. Si la dejas vacía, se usa la razón del Directorio.' },
    { enc: 'Autor', texto: 'Quién registró el veto. Lo escribe la web al vetar (en los demás casos, a mano); la lista desplegable ofrece los administradores, pero acepta otro valor (un veto antiguo puede tener un autor que ya no es admin). El sistema conserva el último valor no vacío.' },
    { enc: 'Vía', texto: 'Por dónde se registró el veto: Web, Bot o Sheet (lista desplegable). El sistema conserva el último valor no vacío.' },
    { enc: 'Fecha', texto: 'Fecha y hora en que se registró el veto (la web la escribe al vetar). El sistema conserva el último valor no vacío; puede estar vacía en vetos anteriores a esta columna.' },
    { enc: 'Clan_Tag', texto: 'Tag del clan de la cuenta. El clan se identifica por este Tag, no por el nombre.' + vetCopia }
  ];

  var mulCopia = ' Se copia del Directorio cada vez que se actualiza la hoja, que se borra y se reescribe entera: un cambio a mano se pierde.';
  defs[CFG.SHEETS.MULTICUENTAS] = [
    { enc: 'N°', texto: 'Número de fila (1, 2, 3…). Lo reasigna el sistema en cada actualización. No lo edites.' },
    { enc: 'Tag', texto: 'Tag de la cuenta. Solo salen las cuentas con Multicuenta = Sí (comparten celular con otra cuenta); una cuenta inactiva solo se muestra si ese celular tiene al menos una cuenta activa en un clan Terna.' },
    { enc: 'Nombre', texto: 'Nombre de la cuenta.' + mulCopia },
    { enc: 'Nom_Multi', texto: 'Nombre de la persona dueña de varias cuentas.' + mulCopia },
    { enc: 'Préstamo', texto: 'A quién se prestó la cuenta.' + mulCopia },
    { enc: 'Clan', texto: 'Clan de la cuenta.' + mulCopia },
    { enc: 'Rango', texto: 'Rango de la cuenta en el clan.' + mulCopia },
    { enc: 'Nivel', texto: 'Nivel de la cuenta.' + mulCopia },
    { enc: 'Copas', texto: 'Copas (trofeos) de la cuenta.' + mulCopia },
    { enc: 'V_Guerra', texto: 'Victorias de guerra de clanes de la cuenta.' + mulCopia },
    { enc: 'Iniciales', texto: 'Sí si el nombre de la cuenta empieza con el prefijo de los clanes Terna.' + mulCopia },
    { enc: 'Permiso', texto: 'Sí o No.' + mulCopia },
    { enc: 'Inactividad(d)', texto: 'Días desde la última conexión de la cuenta.' + mulCopia },
    { enc: 'Alerta', texto: 'Alerta que calculó el Directorio para la cuenta.' + mulCopia },
    { enc: 'Estado', texto: 'Estado de la cuenta (Activo o Inactivo).' + mulCopia }
  ];
}

// ----- Notas de columna: Administradores, Links y Players -----

/**
 * _notasColumnasAdminLinksPlayers_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega las notas de Administradores (sincronizarAdministradores(), 11_DirectorioSheet.gs), Players y Links (_escribirPlayers() y _escribirLinks(), 12_Players_Links.gs; los datos del jugador salen de _construirFilaDirectorio() y de la API de Clash Royale). Contrastado con ese código el 29-nov-2026.
 */
function _notasColumnasAdminLinksPlayers_(defs) {
  var adCopia = ' Se copia del Directorio cada vez que corre sincronizarAdministradores(); la hoja se borra y se reescribe, así que un cambio a mano aquí se pierde.';
  defs[CFG.SHEETS.ADMINISTRADORES] = [
    { enc: 'N°', texto: 'Número de fila. Lo reasigna el sistema en cada sincronización. La hoja se ordena por Nom_Multi (o por Celular si no lo hay), luego por Clan en el orden de la hoja Clan y luego por Copas de mayor a menor. No lo edites.' },
    { enc: 'Tag', texto: 'Tag de la cuenta. Aquí salen todas las cuentas cuyo Celular coincide con el de un administrador (Admin = Sí en el Directorio), no solo la cuenta del admin. Con el Tag el sistema recupera Cat_disp, Funciones y Clanes_Admin al reescribir la hoja: no lo cambies.' },
    { enc: 'Nombre', texto: 'Nombre de la cuenta.' + adCopia },
    { enc: 'Nom_Multi', texto: 'Nombre de la persona dueña de varias cuentas; agrupa las cuentas de un mismo celular.' + adCopia },
    { enc: 'Préstamo', texto: 'A quién se prestó la cuenta.' + adCopia },
    { enc: 'Clan', texto: 'Clan de la cuenta.' + adCopia },
    { enc: 'ClanTag', texto: 'Tag del clan de la columna Clan.' + adCopia },
    { enc: 'Rango', texto: 'Rango de la cuenta en el clan.' + adCopia },
    { enc: 'Líder', texto: 'Líder del clan de la cuenta.' + adCopia },
    { enc: 'Prefijo', texto: 'Prefijo telefónico del país del celular.' + adCopia },
    { enc: 'Celular', texto: 'Celular de la cuenta. Es el dato que agrupa las cuentas de una misma persona y, junto con la Clave, el que se usa para entrar al panel web.' + adCopia },
    { enc: 'WSP(G)', texto: 'Sí si el jugador está en el grupo de WhatsApp de su clan; No si no está (lista desplegable).' + adCopia },
    { enc: 'Estado', texto: 'Estado de la cuenta (Activo o Inactivo).' + adCopia },
    { enc: 'Admin', texto: 'Sí si la cuenta es de un administrador (lista desplegable). Se define en el Directorio.' + adCopia },
    { enc: 'Vetado', texto: 'Sí si la cuenta está vetada (lista desplegable).' + adCopia },
    { enc: 'Razón', texto: 'Razón del veto o de la salida de la cuenta.' + adCopia },
    { enc: 'Vigencia', texto: 'Fecha y hora de la última conexión de la cuenta según la API.' + adCopia },
    { enc: 'Inactividad(d)', texto: 'Días desde la última conexión de la cuenta.' + adCopia },
    { enc: 'Alerta', texto: 'Alerta que calculó el Directorio para la cuenta.' + adCopia },
    { enc: 'Cat_disp', texto: 'Se edita a mano. Categorías del contenido (las del índice de contenido) que este administrador puede usar en el panel web; se eligen de una lista de selección múltiple. El sistema lo conserva por Tag al reescribir la hoja.' },
    { enc: 'Funciones', texto: 'Se edita a mano. Funciones del panel web que este administrador puede usar (por ejemplo Vetar o Registrar miembro nuevo), elegidas de una lista de selección múltiple. El sistema lo conserva por Tag al reescribir la hoja.' },
    { enc: 'Clanes_Admin', texto: 'Clanes que este administrador gestiona en el panel web. Solo se llena en las filas de cuentas administradoras. Se puede editar a mano: el sistema lo conserva por Tag y solo lo calcula cuando la celda llega vacía.' },
    { enc: 'Clave', texto: 'Clave en texto plano con la que el administrador entra al panel web junto con su Celular. La genera el sistema una sola vez por Celular, y todas las cuentas de ese celular comparten la misma. No se vuelve a generar sola. Es secreta: no la compartas.' },
    { enc: 'Clave_Hash', texto: 'Huella de la Clave. No la escribe esta sincronización: el inicio de sesión web la completa en el primer ingreso correcto de ese Celular, y el sistema la conserva después. No la edites.' }
  ];

  var plCopia = ' Se copia del Directorio cada vez que se actualiza; la hoja se borra y se reescribe, así que un cambio a mano aquí se pierde.';
  var plApi = ' Viene de la consulta del jugador a la API; si esa consulta no trae el dato, se conserva el valor anterior.';
  defs[CFG.SHEETS.PLAYERS] = [
    { enc: 'N°', texto: 'Número de fila, igual al N° de la misma cuenta en el Directorio. No lo edites.' },
    { enc: 'Tag', texto: 'Tag de la cuenta. Hay una fila por cada cuenta que el Directorio escribe en su última actualización.' },
    { enc: 'Nombre', texto: 'Nombre de la cuenta.' + plCopia },
    { enc: 'Nom_Multi', texto: 'Nombre de la persona dueña de varias cuentas.' + plCopia },
    { enc: 'Préstamo', texto: 'A quién se prestó la cuenta.' + plCopia },
    { enc: 'Clan', texto: 'Clan de la cuenta.' + plCopia },
    { enc: 'ClanTag', texto: 'Tag del clan de la columna Clan.' + plCopia },
    { enc: 'Rango', texto: 'Rango de la cuenta en el clan. De él depende el color de la fila.' + plCopia },
    { enc: 'Antigüedad', texto: 'Años jugados, según la insignia YearsPlayed de la API (su nivel).' + plApi },
    { enc: 'Nivel', texto: 'Nivel de experiencia de la cuenta (expLevel de la API).' + plApi },
    { enc: 'Nivel2', texto: 'Nivel de colección, según el avance de la insignia CollectionLevel de la API.' + plApi },
    { enc: 'Copas', texto: 'Copas (trofeos) actuales de la cuenta, tomadas de la lista de miembros del clan.' + plCopia },
    { enc: 'Copas_max', texto: 'Máximo de copas que alcanzó la cuenta (bestTrophies de la API).' + plApi },
    { enc: 'Arena', texto: 'Arena actual de la cuenta (nombre que entrega la API).' + plApi },
    { enc: 'V_Guerra', texto: 'Victorias de guerra de clanes, según el avance de la insignia ClanWarWins de la API.' + plApi },
    { enc: 'Victorias', texto: 'Total de victorias en batallas (wins de la API).' + plApi },
    { enc: 'Derrotas', texto: 'Total de derrotas en batallas (losses de la API).' + plApi },
    { enc: 'Batallas', texto: 'Total de batallas jugadas (battleCount de la API).' + plApi },
    { enc: 'Racha', texto: 'Racha actual de victorias o derrotas seguidas (currentWinLoseStreak de la API).' + plApi },
    { enc: 'Camino de leyendas_Liga', texto: 'Número de liga del Camino de leyendas en la temporada actual.' + plApi },
    { enc: 'Camino de leyendas_Trofeos', texto: 'Trofeos del Camino de leyendas en la temporada actual.' + plApi },
    { enc: 'Camino de leyendas_Rango', texto: 'Posición en el ranking del Camino de leyendas en la temporada actual (campo rank de la API).' + plApi },
    { enc: 'Victorias de tres coronas', texto: 'Total de victorias por tres coronas (threeCrownWins de la API).' + plApi },
    { enc: 'Max_victorias_desafíos', texto: 'Máximo de victorias que la cuenta logró en un desafío (challengeMaxWins de la API).' + plApi },
    { enc: 'Torneos', texto: 'Cantidad de batallas jugadas en torneos (tournamentBattleCount de la API).' + plApi },
    { enc: 'Emotes', texto: 'Avance de la insignia de colección de emotes (EmoteCollection de la API).' + plApi },
    { enc: 'Banners', texto: 'Avance de la insignia de colección de banners (BannerCollection de la API).' + plApi },
    { enc: 'Cartas_desafíos', texto: 'Cartas ganadas en desafíos (challengeCardsWon de la API).' + plApi },
    { enc: 'Cartas_torneos', texto: 'Cartas ganadas en torneos (tournamentCardsWon de la API).' + plApi },
    { enc: 'Donaciones_r', texto: 'Donaciones recibidas, según la lista de miembros del clan.' + plCopia },
    { enc: 'Donaciones_d', texto: 'Donaciones hechas, según la lista de miembros del clan.' + plCopia }
  ];

  var lkCopia = ' Se copia del Directorio cada vez que se actualiza; la hoja se borra y se reescribe, así que un cambio a mano aquí se pierde.';
  defs[CFG.SHEETS.LINKS] = [
    { enc: 'N°', texto: 'Número de fila, igual al N° de la misma cuenta en el Directorio. No lo edites.' },
    { enc: 'Tag', texto: 'Tag de la cuenta. Hay una fila por cada cuenta que el Directorio escribe en su última actualización.' },
    { enc: 'Nombre', texto: 'Nombre de la cuenta.' + lkCopia },
    { enc: 'Nom_Multi', texto: 'Nombre de la persona dueña de varias cuentas.' + lkCopia },
    { enc: 'Préstamo', texto: 'A quién se prestó la cuenta.' + lkCopia },
    { enc: 'Clan', texto: 'Clan de la cuenta.' + lkCopia },
    { enc: 'ClanTag', texto: 'Tag del clan de la columna Clan.' + lkCopia },
    { enc: 'Rango', texto: 'Rango de la cuenta en el clan. De él depende el color de la fila.' + lkCopia },
    { enc: 'WSP', texto: 'Enlace para abrir un chat de WhatsApp con el celular de la cuenta (wa.me con el prefijo y el celular del Directorio). Queda vacío si la cuenta no tiene celular.' },
    { enc: 'RoyaleAPI', texto: 'Enlace al perfil de la cuenta en royaleapi.com, armado con su Tag.' },
    { enc: 'Mazo', texto: 'Enlace a la búsqueda de mazos populares de RoyaleAPI (últimos 7 días, ordenados por victorias), filtrada con las cartas de la cuenta según la hoja Cards_2: exige las cartas que tiene y excluye las que no tiene, con sus evoluciones y héroes. Si no hay datos de cartas de la cuenta, se conserva el enlace anterior.' },
    { enc: 'Mazo2', texto: 'Igual que Mazo, pero solo excluye las cartas (evoluciones y héroes incluidos) que la cuenta no tiene, sin exigir las que sí tiene. Si no hay datos de cartas de la cuenta, se conserva el enlace anterior.' },
    { enc: 'CWStats', texto: 'Enlace al perfil de la cuenta en cwstats.com, armado con su Tag.' },
    { enc: 'Render', texto: 'Enlace a la consulta de ese jugador en la API que usa el proyecto (la dirección base configurada en CFG.API_BASE), armado con su Tag.' }
  ];
}

// ----- Notas de columna: Clan y Extra -----

/**
 * _notasColumnasClanExtra_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega las notas de Clan (updateClanSheet(), 10_ClanSheet.gs) y Extra (updateExtraSheet(), 22_ControlCalendario.gs; sus lectores están en 18_CorreccionGuerra.gs, 26_Torneos_Core.gs, 30_Mensajes.gs, 37_Web_API.gs y 43_Menu_Dinamico.gs). Contrastado con ese código el 29-nov-2026.
 */
function _notasColumnasClanExtra_(defs) {
  var clApi = ' Lo escribe updateClanSheet() desde los datos del clan que entrega la API; si la API falla para ese clan, se conserva el valor anterior.';
  defs[CFG.SHEETS.CLAN] = [
    { enc: 'Orden', texto: 'Número de orden del clan. Se escribe a mano. El orden que usan otras hojas (por ejemplo Administradores) es la posición de la fila en esta hoja, de arriba hacia abajo.' },
    { enc: 'ClanTag', texto: 'Tag del clan, con #. Se escribe a mano y es la clave de la fila: updateClanSheet() busca con él los datos del clan. Los clanes se identifican siempre por este Tag y no por el nombre.' },
    { enc: 'Nombre', texto: 'Nombre actual del clan.' + clApi + ' Si Supercell cambia el nombre, el sistema lo actualiza también en las demás hojas por ClanTag.' },
    { enc: 'Líder', texto: 'Nombre del miembro con rango de líder en la lista de miembros del clan.' + clApi },
    { enc: 'Miembros', texto: 'Cantidad de miembros del clan.' + clApi },
    { enc: 'Trofeos', texto: 'Trofeos de guerra del clan (clanWarTrophies de la API).' + clApi },
    { enc: 'Liga', texto: 'Liga de guerra del clan, calculada con los Trofeos y la tabla de ligas del script (de Bronce I a Legendaria III). No la edites.' },
    { enc: 'Requerimiento', texto: 'Trofeos mínimos que pide el clan para entrar (requiredTrophies de la API).' + clApi },
    { enc: 'Copas', texto: 'Puntaje del clan (clanScore de la API).' + clApi },
    { enc: 'Donaciones', texto: 'Donaciones por semana del clan (donationsPerWeek de la API).' + clApi },
    { enc: 'Tipo', texto: 'Tipo de ingreso al clan que informa la API (abierto, solo por invitación o cerrado).' + clApi },
    { enc: 'País', texto: 'País o región del clan.' + clApi },
    { enc: 'Descripción', texto: 'Descripción del clan.' + clApi },
    { enc: 'Badge_Id', texto: 'Número del emblema del clan (badgeId de la API); sirve para mostrar su imagen.' + clApi },
    { enc: 'RoyaleApi', texto: 'Enlace al clan en royaleapi.com, armado con el ClanTag.' },
    { enc: 'Analytics', texto: 'Enlace al análisis de guerras del clan en royaleapi.com, armado con el ClanTag.' },
    { enc: 'CSV', texto: 'Enlace al CSV del análisis de guerras del clan en royaleapi.com, armado con el ClanTag.' },
    { enc: 'CWStats', texto: 'Enlace al clan en cwstats.com, armado con el ClanTag.' },
    { enc: 'App', texto: 'Enlace para abrir el clan en la app de Clash Royale, armado con el ClanTag.' },
    { enc: 'Render (clans)', texto: 'Enlace a la consulta de los datos del clan en la API que usa el proyecto (CFG.API_BASE).' },
    { enc: 'Render (members)', texto: 'Enlace a la consulta de los miembros del clan en la API que usa el proyecto.' },
    { enc: 'Render (riverrace)', texto: 'Enlace a la consulta de la guerra de clanes en curso (currentriverrace) en la API que usa el proyecto.' },
    { enc: 'Render (players)', texto: 'Enlace a la consulta del líder del clan en la API que usa el proyecto; el texto del enlace es el nombre del líder.' },
    { enc: 'Condición', texto: 'Terna si el ClanTag figura en la lista de clanes Terna del script (CFG.TERNA_TAGS); Vetado en los demás. La escribe updateClanSheet(); no se edita aquí.' }
  ];

  var exFija = ' Lista fija del script: updateExtraSheet() la reescribe, así que un cambio a mano aquí se pierde.';
  defs[CFG.SHEETS.EXTRA] = [
    { enc: 'Temporada', texto: 'Temporada en curso (fila 2). La escribe updateExtraSheet().' },
    { enc: 'Semana', texto: 'Semana de la temporada en curso: el índice de sección de la guerra más 1 (fila 2). La escribe updateExtraSheet().' },
    { enc: 'Día', texto: 'Letra del día de la semana en curso, como en el Calendario (L, M, X, J, V, S, D) (fila 2). La escribe updateExtraSheet().' },
    { enc: 'Ref', texto: 'Fecha de referencia desde la que se numeran las temporadas (CFG.REF_DEFAULT). La escribe updateExtraSheet().' },
    { enc: 'Primer lunes', texto: 'Primer lunes del mes efectivo de la temporada en curso. La escribe updateExtraSheet().' },
    { enc: '# Sem', texto: 'Cantidad de lunes del mes efectivo de la temporada en curso. La escribe updateExtraSheet().' },
    { enc: 'Mostrar_T', texto: 'Temporada que muestra la hoja Control. Para ver otra temporada, escribe aquí su número: Control y Control_2 se redibujan solos (cerca de 2 minutos); updateExtraSheet() la devuelve a la temporada actual en su siguiente corrida. Las funciones de reparto de guerra también la usan.' },
    { enc: 'Mostrar_S', texto: 'Reservada para mostrar una semana concreta. Hoy el sistema no la escribe ni la lee.' },
    { enc: 'Mostrar_D', texto: 'Reservada para mostrar un día concreto. Hoy el sistema no la escribe ni la lee.' },
    { enc: 'Trofeos', texto: 'Trofeos de guerra mínimos de cada liga (de Bronce I a Legendaria III), en la fila de la liga de la columna siguiente.' + exFija },
    { enc: 'Liga', texto: 'Nombre de la liga que corresponde a los Trofeos de su fila.' + exFija },
    { enc: 'Rangos', texto: 'Rangos de clan válidos (Líder, Colíder, Veterano, Miembro); sirve de referencia para las listas desplegables.' + exFija },
    { enc: 'Alerta', texto: 'Alertas posibles de un jugador (Vetado, Reactivado, Pendiente, Candidato a expulsión); sirve de referencia para las listas desplegables.' + exFija },
    { enc: 'Categoría', texto: 'Categorías del contenido, en el orden en que se muestran. El Índice y los menús las ordenan con esta columna; el sistema agrega aquí las categorías nuevas que aparecen en la hoja Mensajes.' },
    { enc: 'Subcategoría', texto: 'Subcategorías del contenido, en el orden en que se muestran. El Índice y los menús las ordenan con esta columna.' },
    { enc: 'Vigente', texto: 'Opciones (Sí, No) de la lista desplegable de la columna Vigente de la hoja Índice.' + exFija },
    { enc: 'Visibilidad', texto: 'Opciones (Sí, No) de la lista desplegable de la columna Visibilidad de la hoja Índice.' + exFija },
    { enc: 'Tipo', texto: 'Opciones (Raíz, Secundario, Respaldo) de la lista desplegable de la columna Tipo de la hoja Índice.' + exFija },
    { enc: 'Edición', texto: 'Opciones (Editable, Solo Lectura) de la lista desplegable de la columna Edición de la hoja Índice.' + exFija },
    { enc: 'Torneo_Vigente_ID', texto: 'ID del torneo vigente (fila 2). Se guarda desde el panel web (o a mano); cuando tiene valor, los informes y la web usan ese torneo en lugar del de fecha más reciente. Vacío = se usa el más reciente.' },
    { enc: 'Sorteo_Vigente_ID', texto: 'ID del sorteo vigente (fila 2). Se guarda desde el panel web (o a mano); cuando tiene valor, los informes y la web usan ese sorteo en lugar del de fecha más reciente. Vacío = se usa el más reciente.' },
    { enc: 'Ascenso_Vigente_ID', texto: 'ID del ascenso vigente (fila 2). Lo escribe la generación automática de las filas de ascenso y descenso en CR_Lista; los informes lo leen para saber cuál es el vigente.' },
    { enc: 'Descenso_Vigente_ID', texto: 'ID del descenso vigente (fila 2). Lo escribe la generación automática de las filas de ascenso y descenso en CR_Lista; los informes lo leen para saber cuál es el vigente.' }
  ];
}

// ----- Notas de columna: Guerra y Guerra_Logs -----

/**
 * _notasColumnasGuerra_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega las notas de Guerra (updateGuerraSheet(), 17_GuerraSheet.gs) y las de Guerra_Logs que no tienen nota propia (updateGuerraLogsSheet(), mismo archivo; las notas de PointsEarned, ProgressStartOfDay, ProgressEndOfDay, EndOfDayRank, ProgressEarned, NumOfDefensesRemaining, ProgressEarnedFromDefenses, Tipo y Estado ya las pone ese archivo y no se tocan). Contrastado con ese código el 29-nov-2026.
 */
function _notasColumnasGuerra_(defs) {
  defs[CFG.SHEETS.GUERRA] = [
    { enc: 'N°', texto: 'Número de fila. Lo asigna el sistema al agregar la fila. No lo edites.' },
    { enc: 'Fecha', texto: 'Momento de la PRIMERA consulta a la API de ese día de guerra (periodIndex) para ese clan; no cambia al actualizar la fila.' },
    { enc: 'DiaGuerra', texto: 'Fecha del calendario del día de guerra: el primer lunes de la temporada más el PeriodIndex.' },
    { enc: 'Etapa', texto: 'Entrenamiento o Guerra, según el tipo de periodo (periodType) que entrega la API para ese clan.' },
    { enc: 'Temporada', texto: 'Número de temporada del clan en ese día. Se calcula por clan, porque un clan puede cambiar de temporada antes que otro.' },
    { enc: 'Temporada_2', texto: 'La Temporada más el desfase con la numeración de RoyaleAPI, para poder comparar con esa página.' },
    { enc: 'Semana', texto: 'Semana de la temporada (el índice de sección de la API más 1).' },
    { enc: 'Día', texto: 'Letra del día de la semana de guerra (L, M, X, J, V, S, D), según el PeriodIndex. Los días de guerra son jueves a domingo.' },
    { enc: 'PeriodIndex', texto: 'Número de periodo (día) de la API (periodIndex). El resto de dividir entre 7 da el día de la semana y el cociente da la sección o semana.' },
    { enc: 'Clan', texto: 'Nombre del clan de la fila. Para identificar el clan usa Clan_Tag, no este nombre.' },
    { enc: 'Tag', texto: 'Tag del JUGADOR (con #). Es el Tag del clan en la columna Clan_Tag.' },
    { enc: 'Nombre', texto: 'Nombre del jugador: se prefiere el que trae la lista de miembros del clan; si no hay, el de la guerra.' },
    { enc: 'AtaquesHoy', texto: 'Ataques (mazos) que el jugador usó ese día (decksUsedToday de la API). Una fila existente solo sube; si la API reinicia el contador del día, se conserva el valor ya guardado.' },
    { enc: 'AtaquesSemana', texto: 'Ataques (mazos) que el jugador usó en la semana hasta ese día (decksUsed de la API).' },
    { enc: 'Merma_AtaquesHoy', texto: 'Ataques desperdiciados ese día: 4 (los mazos por día) menos AtaquesHoy, nunca negativa. Solo se calcula en días de Guerra con AtaquesHoy; la calcula el sistema.' },
    { enc: 'Merma_AtaquesSemana', texto: 'Suma de la Merma_AtaquesHoy de los días de la semana hasta ese día, por jugador y clan. Si faltan filas de algún día, solo suma los días que existen; la calcula el sistema.' },
    { enc: 'Barcos', texto: 'Ataques del jugador a barcos en la semana, hasta ese día (boatAttacks de la API).' },
    { enc: 'Fame', texto: 'Medallas (fama) del jugador en la semana, hasta ese día, tal como las entrega la API; se acumulan durante la semana. Si la API manda 0 y la fila ya tenía fama, se conserva la de la hoja. Se muestra con coma de miles, pero la celda guarda el número.' },
    { enc: 'Copas', texto: 'Copas (trofeos) del jugador ese día, tomadas de la lista de miembros del clan. Si la API no las manda, no se pisa el valor ya guardado. Se muestra con coma de miles.' },
    { enc: 'Ranking', texto: 'Puesto del jugador dentro de su clan ese día (clanRank de la lista de miembros).' },
    { enc: 'Donaciones_r', texto: 'Donaciones recibidas por el jugador, según la lista de miembros del clan ese día.' },
    { enc: 'Donaciones_d', texto: 'Donaciones hechas por el jugador, según la lista de miembros del clan ese día.' },
    { enc: 'Origen', texto: 'Cómo nació el dato de la fila: Original (tal cual lo entregó la API), Corregido (el sistema lo corrigió con una captura posterior o con otro dato) o Reconstruido (se armó de nuevo); puede llevar un sufijo, como «Corregido - CurrentRiverRace».' },
    { enc: 'Clan_Tag', texto: 'Tag del clan de la fila (por ejemplo #GCRG8L00). Es la clave de identidad del clan; la columna Clan es solo el nombre.' },
    { enc: 'Comprobada', texto: 'Vacía = sin comprobar. «Valores» = la semana del jugador coincide con el total de RoyaleAPI y todos sus días tienen desglose; «Valores + Battlelog» = además se comprobó con el battlelog. La escribe generarGuerraDesglose(); updateGuerraSheet() la vacía si cambia AtaquesHoy, AtaquesSemana, Fame o Barcos.' }
  ];

  defs[CFG.SHEETS.GUERRA_LOGS] = [
    { enc: 'N°', texto: 'Número de fila. Lo asigna el sistema al agregar la fila. No lo edites.' },
    { enc: 'Fecha', texto: 'Momento de la PRIMERA consulta a la API de ese día (periodIndex) para ese clan; no cambia al actualizar la fila.' },
    { enc: 'Temporada', texto: 'Número de temporada del clan en ese día.' },
    { enc: 'Semana', texto: 'Semana de la temporada (el índice de sección de la API más 1).' },
    { enc: 'Día', texto: 'Letra del día de la semana de guerra (L, M, X, J, V, S, D), según el PeriodIndex.' },
    { enc: 'DiaGuerra', texto: 'Fecha del calendario del día de guerra: el primer lunes de la temporada más el PeriodIndex.' },
    { enc: 'Clan', texto: 'Nombre del clan de la fila: un clan Terna o un rival de la misma carrera (ver la columna Tipo).' },
    { enc: 'Tag', texto: 'Tag del CLAN de la fila (con #), no de un jugador. El Tag del líder está en Tag(L).' },
    { enc: 'PeriodIndex', texto: 'Número de periodo (día) de la API (periodIndex). El resto de dividir entre 7 da el día de la semana y el cociente da la sección o semana.' },
    { enc: 'Líder', texto: 'Nombre del líder del clan. Queda vacío en las filas de rivales.' },
    { enc: 'Tag(L)', texto: 'Tag del líder del clan. Queda vacío en las filas de rivales.' },
    { enc: 'Donaciones', texto: 'Donaciones por semana del clan (donationsPerWeek de la API). Solo sube al actualizar la fila. Vacía en las filas de rivales.' },
    { enc: 'Trofeos', texto: 'Trofeos de guerra del clan (clanWarTrophies de la API). Vacía en las filas de rivales.' },
    { enc: 'Copas', texto: 'Puntaje del clan (clanScore de la API). También se guarda en las filas de rivales.' },
    { enc: 'Miembros', texto: 'Cantidad de miembros del clan. Vacía en las filas de rivales.' },
    { enc: 'RepairPoints', texto: 'Puntos de reparación del clan (repairPoints del JSON de currentriverrace). Solo sube al actualizar la fila.' },
    { enc: 'PeriodPoints', texto: 'Puntos del periodo del clan (periodPoints del JSON de currentriverrace). Solo sube al actualizar la fila.' },
    { enc: 'Min_G', texto: 'Mínimo de medallas por guerra (Min_G) vigente para el clan, tomado de CR_Lista (Descensos, Miembro); si no hay, el valor por defecto del script. Solo se actualiza en la fila de la semana actual. Vacía en las filas de rivales.' }
  ];
}

// ----- Notas de columna: Alertas_HistorialGuerra e Índice -----

/**
 * _notasColumnasAlertasIndice_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega las notas de Alertas_HistorialGuerra (_registrarAlertaHistorialGuerra() y resolverAlertasHistorialGuerra(), 20_HistorialGuerraJugador.gs) e Índice (actualizarIndiceSheet() y _reordenarYOcultarHojasSegunIndice(), 03_Indice_Sheet.gs). Contrastado con ese código el 29-nov-2026.
 */
function _notasColumnasAlertasIndice_(defs) {
  defs[CFG.SHEETS.ALERTAS_HISTORIAL_GUERRA] = [
    { enc: 'Tag', texto: 'Tag del jugador (con #) al que se refiere la alerta.' },
    { enc: 'Nombre', texto: 'Nombre del jugador cuando se detectó la discrepancia.' },
    { enc: 'TemporadaInterna', texto: 'Temporada con la numeración interna del proyecto.' },
    { enc: 'TemporadaRoyaleAPI', texto: 'La misma temporada con la numeración de RoyaleAPI. Puede quedar vacía si el registro no la trae.' },
    { enc: 'Semana', texto: 'Semana de la temporada a la que se refiere la alerta.' },
    { enc: 'Clan', texto: 'Nombre del clan donde el jugador tiene esa semana. Para identificar el clan se usa Clan_Tag.' },
    { enc: 'FuenteNueva', texto: 'Fuente del dato nuevo que chocó con el guardado: perfil, analytics o log.' },
    { enc: 'Ataques_RiverRace', texto: 'Ataques que ya estaban guardados en el historial del jugador para esa semana (el valor de RiverRace).' },
    { enc: 'Ataques_Nuevo', texto: 'Ataques que trae la fuente nueva (columna FuenteNueva) para esa semana.' },
    { enc: 'Fame_RiverRace', texto: 'Fama (medallas) que ya estaba guardada en el historial del jugador para esa semana (el valor de RiverRace).' },
    { enc: 'Fame_Nuevo', texto: 'Fama (medallas) que trae la fuente nueva para esa semana.' },
    { enc: 'Barcos_RiverRace', texto: 'Ataques a barcos que ya estaban guardados en el historial del jugador para esa semana (el valor de RiverRace).' },
    { enc: 'Barcos_Nuevo', texto: 'Ataques a barcos que trae la fuente nueva para esa semana.' },
    { enc: 'FechaDetectado', texto: 'Momento en que el sistema detectó la discrepancia y creó la alerta.' },
    { enc: 'Estado', texto: 'Pendiente al crearse. Cuando decidas el valor correcto, cámbiala a Resuelto (lista desplegable) y corre resolverAlertasHistorialGuerra(): guarda el registro corregido y quita la fila de esta hoja.' },
    { enc: 'ValorCorrecto_Ataques', texto: 'Se escribe a mano al resolver. Si la dejas vacía, se guarda el valor de Ataques_Nuevo; si escribes un número, se guarda ese.' },
    { enc: 'ValorCorrecto_Fame', texto: 'Se escribe a mano al resolver. Si la dejas vacía, se guarda el valor de Fame_Nuevo; si escribes un número, se guarda ese.' },
    { enc: 'ValorCorrecto_Barcos', texto: 'Se escribe a mano al resolver. Si la dejas vacía, se guarda el valor de Barcos_Nuevo; si escribes un número, se guarda ese.' },
    { enc: 'Notas', texto: 'Espacio libre para tus apuntes sobre la alerta. Nace vacía y el sistema no la usa.' },
    { enc: 'Clan_Tag', texto: 'Tag del clan de la alerta. Queda vacío si el clan es externo y no se pudo identificar.' }
  ];

  defs[CFG.SHEETS.INDICE] = [
    { enc: 'N°', texto: 'Número de fila. Lo reasigna el sistema cada vez que actualiza el Índice. No lo edites.' },
    { enc: 'Nombre', texto: 'Nombre actual de la hoja. Si renombras la hoja, el Índice lo actualiza solo, porque reconoce la fila por su ID.' },
    { enc: 'ID', texto: 'Identificador interno de la hoja (sheetId), que no cambia al renombrarla. El sistema lo usa para reconocer cada fila. No lo edites.' },
    { enc: 'Vigente', texto: 'Sí si la hoja existe; No si la fila quedó huérfana (la hoja ya no existe). La calcula el sistema en cada actualización, aunque tenga lista desplegable; las filas No se ordenan al final y se ocultan.' },
    { enc: 'Visibilidad', texto: 'Sí = la pestaña se muestra; No = se oculta (nunca se oculta la última pestaña visible). Se elige de la lista y se aplica al correr el reordenamiento de pestañas. Las hojas nuevas entran con el valor por defecto de CFG.INDICE_DEFAULTS, o con No si no figuran ahí.' },
    { enc: 'Tipo', texto: 'Raíz, Secundario o Respaldo (lista desplegable). Ordena las filas del Índice y las pestañas, después de Vigente y Visibilidad: primero Raíz, luego Secundario y Respaldo.' },
    { enc: 'Edición', texto: 'Editable o Solo Lectura (lista desplegable). Solo Lectura pone en la hoja una protección que solo advierte al editar; Editable la quita. Se aplica al correr el reordenamiento de pestañas.' }
  ];
}

// ----- Notas de columna: asistencias, resoluciones y listas de torneos y sorteos -----

/**
 * _notasColumnasTorneosSorteos_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega las notas de T_Asistencia (_generarAsistenciaParaTorneo()), S_Asistencia (_registrarResolucionSorteo() y _sincronizarParticipantesSorteoSA()), T_Control (regenerarTControlSheet()), T_Resoluciones (_registrarResolucionTorneo()), Conflictos (vetarClan de la web de admin, 15_DeteccionInfiltrados.gs) y Grupo_Verificado (_marcarVistoEnGrupoVerificado()), todo en 26_Torneos_Core.gs salvo Conflictos. Contrastado con ese código el 29-nov-2026. Las notas que esas hojas ya traen puestas a mano (Nombre y Puesto_Original en T_Resoluciones, Nombre y Motivo en Conflictos, Nombre y Tag en Grupo_Verificado) no se repiten ni se tocan.
 */
function _notasColumnasTorneosSorteos_(defs) {
  var taCopia = ' Se copia del Directorio (por Tag) al escribir las filas del torneo. Queda vacío si la cuenta no estaba en el Directorio.';
  var saCopia = ' Se copia del Directorio (por Tag) al guardar la fila. Queda vacío si la fila no tiene Tag o la cuenta no está en el Directorio.';

  defs[CFG.SHEETS.T_ASISTENCIA] = [
    { enc: 'N°', texto: 'Número de fila. Lo asigna el sistema al agregar las filas de un torneo y lo reasigna cuando la hoja se ordena por fecha (más reciente primero). No lo edites.' },
    { enc: 'Fecha', texto: 'Fecha del torneo, tomada de la fila de T_Lista con ese ID. Con ella se ordena la hoja, de la más reciente a la más antigua.' },
    { enc: 'ID', texto: 'ID del torneo (el mismo de T_Lista). Todas las filas de un torneo llevan el mismo ID y el mismo color. Al registrar o refrescar el torneo, el sistema borra todas sus filas y las vuelve a escribir, así que lo que cambies a mano en ellas se pierde.' },
    { enc: 'Temporada', texto: 'Número de temporada del torneo, tomado de T_Lista.' },
    { enc: 'Tag', texto: 'Tag del jugador (con #), tal como lo da la API de Clash Royale en la lista de participantes del torneo.' },
    { enc: 'Nombre', texto: 'Nombre del jugador en el torneo, según la API de Clash Royale.' },
    { enc: 'Nom_Multi', texto: 'Nombre de la persona dueña de varias cuentas.' + taCopia },
    { enc: 'Préstamo', texto: 'A quién se prestó la cuenta.' + taCopia },
    { enc: 'ClanTag', texto: 'Tag del clan que la API muestra para el jugador en ese torneo. Queda vacío si no trae clan.' },
    { enc: 'Clan', texto: 'Nombre del clan del jugador en ese torneo, según la API. Para identificar el clan se usa ClanTag.' },
    { enc: 'Puesto', texto: 'Puesto del jugador en el torneo, tal como lo da la API (rank). Queda vacío si la API no lo trae.' },
    { enc: 'Victorias', texto: 'Victorias del jugador en el torneo: el valor «score» que entrega la API. Queda vacío si la API no lo trae.' }
  ];

  defs[CFG.SHEETS.S_ASISTENCIA] = [
    { enc: 'N°', texto: 'Número de fila. Lo asigna el sistema al agregar la fila y lo reasigna cuando la hoja se ordena por fecha (más reciente primero). Al actualizar una fila ya existente se conserva. No lo edites.' },
    { enc: 'Fecha', texto: 'Fecha del sorteo, copiada de la fila de S_Lista con ese ID. Con ella se ordena la hoja, de la más reciente a la más antigua.' },
    { enc: 'ID', texto: 'ID del sorteo (el mismo de S_Lista). Con el Tag identifica la fila: guardar otra resolución del mismo sorteo y el mismo Tag actualiza esa fila en vez de agregar otra. Todas las filas de un sorteo comparten color.' },
    { enc: 'Temporada', texto: 'Número de temporada del sorteo, copiado de S_Lista.' },
    { enc: 'Tag', texto: 'Tag de la cuenta que participó o ganó (con #). Queda vacío si la cuenta es externa a los clanes y se guardó sin Tag.' },
    { enc: 'Nombre', texto: 'Nombre de la persona que participó o ganó, como se escribió al guardar la resolución o como vino de la lista de calificados del sorteo.' },
    { enc: 'Nom_Multi', texto: 'Nombre de la persona dueña de varias cuentas.' + saCopia },
    { enc: 'Préstamo', texto: 'A quién se prestó la cuenta.' + saCopia },
    { enc: 'ClanTag', texto: 'Tag del clan de la cuenta según el Directorio al guardar la fila. Queda vacío si la fila no tiene Tag o la cuenta no está en el Directorio.' },
    { enc: 'Clan', texto: 'Nombre del clan de la cuenta según el Directorio al guardar la fila; en quienes vienen de la lista de calificados y no están en el Directorio, el nombre del clan de esa lista. Para identificar el clan se usa ClanTag.' },
    { enc: 'Tickets', texto: 'Tickets que tenía la persona en el sorteo. Es opcional: queda vacío si no se indicó, y si se indica tiene que ser un número igual o mayor que 0.' },
    { enc: 'Premio', texto: 'Premio que ganó. Lo escribe el sistema al guardar la resolución del ganador; queda vacío en quienes participaron y no ganaron.' },
    { enc: 'Resultado', texto: 'Califica o No califica (lista desplegable que no admite otros valores). Lo escribe el sistema al guardar la resolución del ganador; queda vacío en quienes participaron y no ganaron.' },
    { enc: 'Razón', texto: 'Solo cuando el Resultado es No califica: «No está en el grupo de WhatsApp», «No reaccionó a la publicación» o «No se encuentra en el clan» (lista desplegable que no admite otros valores). En los demás casos queda vacía.' },
    { enc: 'Ganó', texto: 'Sí = salió sorteado y tiene resolución; No = participó en el sorteo pero no ganó (lista desplegable). Las filas antiguas con esta celda vacía eran de ganadores, porque antes la hoja solo guardaba ganadores: al preparar la hoja el sistema les pone Sí.' }
  ];

  var tcBorra = ' T_Control se borra y se reescribe entera cada vez que se regenera: lo que edites aquí se pierde.';
  defs[CFG.SHEETS.T_CONTROL] = [
    { enc: 'N°', texto: 'Número de fila (1, 2, 3…). Se reinicia en cada regeneración.' + tcBorra },
    { enc: 'Tag', texto: 'Tag del jugador, tomado del Directorio. Solo salen las cuentas Activas de los clanes Terna que aparecen en T_Asistencia, es decir, que participaron en algún torneo.' + tcBorra },
    { enc: 'Nombre', texto: 'Nombre de la cuenta, tomado del Directorio.' },
    { enc: 'Nom_Multi', texto: 'Nombre de la persona dueña de varias cuentas. Se escribe a mano en el Directorio; aquí solo se copia. Puede quedar vacío.' },
    { enc: 'Préstamo', texto: 'A quién se prestó la cuenta. Se escribe a mano en el Directorio; aquí solo se copia. Puede quedar vacío.' },
    { enc: 'ClanTag', texto: 'Tag del clan actual de la cuenta en el Directorio.' },
    { enc: 'Clan', texto: 'Nombre del clan actual de la cuenta en el Directorio. Para identificar el clan se usa ClanTag.' }
  ];

  defs[CFG.SHEETS.T_RESOLUCIONES] = [
    { enc: 'IdTorneo', texto: 'ID del torneo (el de T_Lista). Si el torneo tuvo continuación, se guarda el ID del primero. Con el Tag identifica la fila: registrar otra resolución para la misma cuenta y el mismo torneo actualiza esta fila.' },
    { enc: 'Tag', texto: 'Tag de la cuenta afectada, en mayúsculas. Con el IdTorneo identifica la fila. La cuenta tiene que haber participado en ese torneo.' },
    { enc: 'Tipo_Resolucion', texto: 'Descalificado, Empate - Reparto de premio o Empate - Partida de desempate. Lo escribe el sistema al registrar la resolución y no acepta otros valores.' },
    { enc: 'Puesto_Final', texto: 'Solo en Empate - Partida de desempate: el puesto que la persona obtuvo en esa partida (número igual o mayor que 1). En los otros tipos queda vacío.' },
    { enc: 'Motivo', texto: 'Texto libre obligatorio: por qué se registró la resolución.' },
    { enc: 'Registrado_Por', texto: 'Quién registró la resolución. Lo escribe el sistema; queda vacío si no se indicó.' },
    { enc: 'Fecha_Registro', texto: 'Momento en que se guardó la resolución. Se vuelve a escribir cada vez que se actualiza la fila.' }
  ];

  defs[CFG.SHEETS.CONFLICTOS] = [
    { enc: 'Tag', texto: 'Tag del clan en conflicto (con #). El cruce contra los miembros se hace por este Tag, no por el nombre. Se agrega a mano o con el veto de «Buscar clan» en la web de admin, que no repite un Tag que ya está en la lista.' }
  ];

  defs[CFG.SHEETS.GRUPO_VERIFICADO] = [
    { enc: 'Fecha_Registro', texto: 'Momento en que se confirmó la cuenta en el grupo. Lo escribe el sistema al agregar la fila y no se actualiza después.' },
    { enc: 'Registrado_Por', texto: 'Quién confirmó la cuenta. Lo escribe el sistema; queda vacío si no se indicó.' }
  ];
}

// ----- Notas de columna: T_Lista -----

/**
 * _notasColumnasTLista_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega las notas de T_Lista (encabezados en la fila 2). La hoja la llenan procesarTListaNuevasFilas() y sus reparaciones (datos de la API de Clash Royale), _registrarTorneoDesdeBot(), _planificarTorneoDesdeBot() y _modificarFechaHoraTorneo(), todas en 26_Torneos_Core.gs, y _getConfigMasRecienteCategoria() la lee para los requisitos. Contrastado con ese código el 29-nov-2026. El ID ya tenía su nota. Los encabezados C1 a C4 aparecen dos veces: las cuatro primeras notas son las de Min_T y las cuatro siguientes las de Ataques (el aplicador asigna las notas repetidas en orden).
 */
function _notasColumnasTLista_(defs) {
  var clanN = ['el primero de CFG.TERNA_TAGS (el clan principal)', 'el segundo de CFG.TERNA_TAGS', 'el tercero de CFG.TERNA_TAGS', 'el cuarto de CFG.TERNA_TAGS'];
  var minT = [], ataques = [];
  for (var i = 0; i < 4; i++) {
    minT.push({ enc: 'C' + (i + 1), texto: 'Mínimo de medallas de guerra que el torneo exige a los jugadores del clan C' + (i + 1) + ' (' + clanN[i] + ', el mismo orden de la hoja Clan). Vacío o 0 = no hay requisito para ese clan. Los requisitos vigentes se leen de la fila más reciente.' });
  }
  for (var j = 0; j < 4; j++) {
    ataques.push({ enc: 'C' + (j + 1), texto: 'Ataques semanales mínimos que el torneo exige a los jugadores del clan C' + (j + 1) + ' (' + clanN[j] + ', el mismo orden de la hoja Clan). Vacío o 0 = no hay requisito para ese clan. Los requisitos vigentes se leen de la fila más reciente.' });
  }
  var lista = [
    { enc: 'N°', texto: 'Número de fila. Lo reasigna el sistema cada vez que ordena la hoja por fecha (más reciente primero), así que cambia con el tiempo. No lo edites.' },
    { enc: 'Temporada', texto: 'Número de temporada de la Fecha del torneo. Lo calcula el sistema al procesar la fila; no lo edites.' },
    { enc: 'Fecha', texto: 'Día del torneo (solo la fecha). Con ella se ordena la hoja, se calcula la Temporada y T_Asistencia la copia a las filas de ese torneo.' },
    { enc: 'Hora', texto: 'Hora del torneo (solo la hora; la fecha está en la columna Fecha).' },
    { enc: 'Creación', texto: 'Momento en que se creó el torneo en el juego, según la API (createdTime). Si el torneo se registró desde la web, queda provisionalmente con el momento del registro hasta que el sistema lo reemplaza por el de la API. No lo edites.' },
    { enc: 'Semanas', texto: 'Semanas de guerra que se evalúan para este torneo, escritas como T<temporada>_S<semana> separadas por comas (por ejemplo T27_S1,T27_S2). Se llena al registrar o planificar el torneo desde la web o el bot.' },
    { enc: 'Tag_Tor', texto: 'Tag del torneo (con #). Lo escribe el sistema al procesar una fila nueva, tomándolo del Link_app. No lo edites.' },
    { enc: 'Tag_Tor_2', texto: 'Solo en un torneo de continuación: Tag_Tor del torneo al que continúa. Sus participantes se fusionan con los del torneo principal y no abre columna propia en T_Control. En un torneo principal queda vacía.' },
    { enc: 'Nombre_Org', texto: 'Nombre del organizador del torneo. Si la API informa quién lo creó (creatorTag), el sistema lo busca en el Directorio o en Inactivos; si no, se deduce de la lista de participantes, o se respeta lo que escribas a mano. Mira Organizador_Fuente.' },
    { enc: 'Nom_Multi_Org', texto: 'Nombre de multicuenta del organizador, tomado del Directorio cuando el organizador se resuelve por el creatorTag de la API o al registrar el torneo desde la web. Puede quedar vacío.' },
    { enc: 'Tag_org', texto: 'Tag del organizador (con #). Si la API informa quién creó el torneo, este valor siempre se reemplaza por el del creador. Si no, un Tag_org escrito a mano se respeta y el sistema solo completa lo que falta.' },
    { enc: 'Clan', texto: 'Clan del organizador. Se completa solo a partir del Tag_org cuando la celda está vacía; si ya tiene un valor escrito a mano, se respeta.' },
    { enc: 'ClanTag', texto: 'Tag del clan del organizador. Se completa solo a partir del Tag_org cuando la celda está vacía; si ya tiene un valor escrito a mano, se respeta.' },
    { enc: 'Organizador_Fuente', texto: 'De dónde salió el organizador: API (el creador que informa la API), Web (el torneo se registró desde la web y aún no hay creador de la API) o Manual (escrito a mano o deducido de los participantes). Lo escribe el sistema; no lo edites.' },
    { enc: 'Nombre', texto: 'Nombre del torneo, según la API de Clash Royale.' },
    { enc: 'Tipo', texto: 'Abierto o Cerrado (con contraseña), según la API. Queda vacío si la API entrega un tipo que el sistema no conoce.' },
    { enc: 'Contraseña', texto: 'Contraseña del torneo, tomada del Link_app (el valor que sigue a pass=). En un torneo abierto queda vacía.' },
    { enc: 'Nivel_tope', texto: 'Nivel máximo de cartas que permite el torneo (levelCap de la API).' },
    { enc: 'Participantes', texto: 'Cantidad de participantes del torneo según la API (capacity). Si la API no la entrega, la cantidad de miembros de la lista descargada.' },
    { enc: 'Capacidad', texto: 'Máximo de participantes que admite el torneo (maxCapacity de la API).' },
    { enc: 'Modo_ID', texto: 'Identificador del modo de juego del torneo (gameMode.id de la API).' },
    { enc: 'Modo', texto: 'Nombre del modo de juego, que el sistema busca en su catálogo a partir del Modo_ID.' },
    { enc: 'Preparación', texto: 'Minutos de preparación del torneo. La API los da en segundos y el sistema los guarda en minutos.' },
    { enc: 'Duración', texto: 'Minutos de duración del torneo. La API los da en segundos y el sistema los guarda en minutos.' },
    { enc: 'Premios', texto: 'Premios del torneo en texto libre, separados por comas (por ejemplo «Pass Royale, S/ 20»). Se escriben al planificar o registrar el torneo desde la web o el bot, o a mano.' },
    { enc: 'Estado', texto: 'Planificado, En progreso o Realizado (lista desplegable que no admite otros valores). Con la API se completa según el estado del torneo: en preparación = Planificado, en curso = En progreso y terminado = Realizado.' }
  ].concat(minT, ataques, [
    { enc: 'Barcos', texto: 'Tope máximo del promedio semanal de ataques a barcos que permite el torneo. Vacío = sin tope; 0 = no se permite ningún ataque a barcos. Es una sola celda para los cuatro clanes.' },
    { enc: 'Miembro activo', texto: 'Sí = el requisito aplica: los jugadores expulsados o sancionados no participan (lista Sí/No). Cualquier otro valor lo deja sin aplicar.' },
    { enc: 'Reacción', texto: 'Sí = el requisito aplica: hay que reaccionar a la publicación del comunicado en redes sociales (lista Sí/No). Cualquier otro valor lo deja sin aplicar.' },
    { enc: 'WhatsApp', texto: 'Sí = el requisito aplica: hay que formar parte del grupo de WhatsApp del clan (lista Sí/No). Cualquier otro valor lo deja sin aplicar.' },
    { enc: 'Descripción', texto: 'Descripción del torneo, tal como la entrega la API. Puede quedar vacía.' },
    { enc: 'Comentario', texto: 'Texto libre. Se llena con el comentario que se escribe al registrar, planificar o modificar el torneo desde la web o el bot, o a mano.' },
    { enc: 'Link_app', texto: 'Enlace para abrir el torneo en el juego. De él saca el sistema el Tag_Tor y la Contraseña (los valores que siguen a id= y pass=): la fila se procesa a partir de este enlace, así que no lo cambies si no quieres que la fila apunte a otro torneo.' },
    { enc: 'Link_json', texto: 'Enlace a la lista de miembros del torneo en RoyaleAPI, armado con el Tag_Tor. Lo escribe el sistema al procesar una fila nueva; no lo edites.' },
    { enc: 'Link_json_2', texto: 'Enlace a los datos del torneo en la API de Clash Royale, armado con el Tag_Tor. Lo escribe el sistema; no lo edites.' }
  ]);
  defs[CFG.SHEETS.T_LISTA] = lista;
}

/**
 * _notasColumnasControlGrid_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega a las notas de Control las de la cuadrícula (columnas 17 a 121: Ataques, Puntaje, Puntaje acumulado y Barcos, 5 semanas de J, V, S, D y Tₛ cada una, más Total, %, Prom). Las columnas se ubican por CONTROL_OFF_ (22_ControlCalendario.gs, cargado después de este archivo: por eso se lee al llamar y no al cargar) y los textos salen de _calcularGridControl_() y _procesarFilasGuerraParaControl() (mismo archivo). Cada nota lleva su columna explícita porque J, V, S, D y Tₛn se repiten.
 */
function _notasColumnasControlGrid_(defs) {
  var INI = 17; // primera columna de la cuadrícula (ver _pintarEncabezadosControl())
  var OFF = CONTROL_OFF_;
  var DIAS = ['Jueves', 'Viernes', 'Sábado', 'Domingo'];
  var LETRAS = ['J', 'V', 'S', 'D'];
  var pie = ' La calcula el sistema en cada actualización de Control; un cambio a mano se pierde. Si el jugador tiene varias filas (una por clan), cada una muestra los valores de su propio clan.';
  var ocultas = ' Las columnas de una semana permanecen ocultas hasta que esa semana empieza.';
  var metricas = [
    { off: OFF.ATA,
      dia: function (d, n) { return 'Ataques que hizo la cuenta el ' + d + ' de la semana ' + n + ' de guerra, según la hoja Guerra (se toma el mayor valor registrado ese día). Queda vacía si ese día aún no ocurre o la cuenta no tiene registro.'; },
      tot: function (n) { return 'Total de ataques de la semana ' + n + ': suma de sus cuatro días (J a D). Queda vacío si ningún día tiene dato.'; } },
    { off: OFF.PUN,
      dia: function (d, n) { return 'Medallas que ganó la cuenta el ' + d + ' de la semana ' + n + ' de guerra: las medallas acumuladas de ese día menos las del día anterior, nunca menos de 0 ni más de 900. Queda vacía si ese día aún no ocurre o la cuenta no tiene registro.'; },
      tot: function (n) { return 'Total de medallas de la semana ' + n + ': suma de sus cuatro días (J a D). Queda vacío si ningún día tiene dato.'; } },
    { off: OFF.ACU,
      dia: function (d, n) { return 'Medallas acumuladas por la cuenta en la semana ' + n + ' de guerra al cierre del ' + d + ' (el mayor valor registrado ese día en la hoja Guerra). Queda vacía si ese día aún no ocurre o la cuenta no tiene registro. Las columnas de Puntaje acumulado están siempre ocultas: son la base de las medallas por día.'; },
      tot: function (n) { return 'Medallas acumuladas al final de la semana ' + n + ': el mayor de sus cuatro días (J a D), no la suma. Queda vacío si ningún día tiene dato. Columna siempre oculta.'; } },
    { off: OFF.BAR,
      dia: function (d, n) { return 'Ataques a barcos que hizo la cuenta el ' + d + ' de la semana ' + n + ' de guerra: los acumulados de la semana ese día menos los del día anterior, nunca negativos. Queda vacía si ese día aún no ocurre o la cuenta no tiene registro.'; },
      tot: function (n) { return 'Total de ataques a barcos de la semana ' + n + ': suma de sus cuatro días (J a D). Queda vacío si ningún día tiene dato.'; } }
  ];
  var lista = [];
  metricas.forEach(function (m) {
    for (var sem = 0; sem < 5; sem++) {
      for (var d = 0; d < 4; d++) {
        lista.push({ col: INI + m.off + sem * 5 + d, enc: LETRAS[d],
          texto: m.dia(DIAS[d], sem + 1) + (d === 0 ? ocultas : '') + pie });
      }
      lista.push({ col: INI + m.off + sem * 5 + 4, enc: 'Tₛ' + (sem + 1), texto: m.tot(sem + 1) + pie });
    }
  });
  lista.push({ col: INI + OFF.ATA_TOTAL, enc: 'Total', texto: 'Total de ataques de la temporada: suma de los totales semanales (Tₛ) de las semanas que ya tienen dato, hasta las semanas que tiene la temporada. Queda vacío si ninguna semana tiene dato.' + pie });
  lista.push({ col: INI + OFF.ATA_PCT, enc: '%', texto: 'Porcentaje de ataques exigidos, como en Cambio de rango: mínimo semanal (los de Ascenso de la corrida de la temporada que muestra la hoja, o de la vigente si esa temporada no tiene, para el clan de la fila y el rango de la cuenta; 16 si no hay) por cada semana terminada: la semana en curso no cuenta, salvo el domingo de coliseo para quien ya hizo sus 4 ataques. En un domingo opcional (clan que ya cruzó la meta) lo atacado no cuenta y sus 4 ataques se dan por cumplidos. Tope de 100 %.' + pie });
  lista.push({ col: INI + OFF.PUN_PROM, enc: 'Prom', texto: 'Promedio de medallas por semana terminada, como en Cambio de rango: la semana en curso no cuenta (salvo el domingo de coliseo para quien ya hizo sus 4 ataques) y las del domingo opcional tampoco.' + pie });
  lista.push({ col: INI + OFF.PUN_PCT, enc: '%', texto: 'Cumplimiento del mínimo de medallas, como en Cambio de rango: mínimo semanal (los de Ascenso de la corrida de la temporada que muestra la hoja, o de la vigente si esa temporada no tiene, para el clan de la fila y el rango de la cuenta; Min_G si no hay), solo sobre semanas terminadas (más la excepción del domingo de coliseo), rebajado al 75 % en las semanas con domingo opcional. Las medallas de ese domingo no cuentan. Tope de 100 %.' + pie });
  lista.push({ col: INI + OFF.BAR_TOTAL, enc: 'Total', texto: 'Total de ataques a barcos de la temporada: suma de los totales semanales (Tₛ) de las semanas que ya tienen dato. Queda vacío si ninguna semana tiene dato.' + pie });
  defs[CFG.SHEETS.CONTROL] = defs[CFG.SHEETS.CONTROL].concat(lista);
}

/**
 * _notasColumnasSLista_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega las notas de S_Lista (encabezados en la fila 2; ver _filaEncabezadoNotas_()). La hoja la llenan _registrarSorteoDesdeBot(), _planificarSorteoDesdeBot() y la modificación de sorteos (26_Torneos_Core.gs), procesarSListaNuevasFilas() asigna Temporada, ID y N° a las filas con Fecha, y _webSorteoCalificados() (37_Web_API.gs) lee los requisitos. Los C1 a C4 se ubican por SL_MIN_S_COLS, SL_ATAQUES_COLS y SL_TORNEOS_COLS (26_Torneos_Core.gs; se leen al llamar).
 */
function _notasColumnasSLista_(defs) {
  var clanN = ['el primero de CFG.TERNA_TAGS (el clan principal)', 'el segundo de CFG.TERNA_TAGS', 'el tercero de CFG.TERNA_TAGS', 'el cuarto de CFG.TERNA_TAGS'];
  var vacio = ' Vacío o 0 = no hay requisito para ese clan.';
  var lista = [
    { col: SL.NUM, enc: 'N°', texto: 'Número de fila. Lo asigna el sistema (al dar ID a una fila nueva y al ordenar la hoja por fecha, más reciente primero), así que cambia con el tiempo. No lo edites.' },
    { col: SL.TEMPORADA, enc: 'Temporada', texto: 'Número de temporada de la Fecha del sorteo. El sistema la calcula al asignar el ID; si escribes una a mano antes de eso, la respeta.' },
    { col: SL.FECHA, enc: 'Fecha', texto: 'Día y hora del sorteo (dd/mm/aaaa hh:mm). Al registrar un sorteo, si ya había una fila Planificado con esa misma fecha y hora, esa fila pasa a Realizado en vez de crear otra. Con ella se ordena la hoja y se calculan la Temporada y el ID.' },
    { col: SL.HORA, enc: 'Hora', texto: 'Hora del sorteo (solo la hora, en formato h:mm:ss AM/PM). El sistema corrige las horas escritas como texto.' },
    { col: SL.ID, enc: 'ID', texto: 'Identificador del sorteo, con la forma S_TT_S_SS_N_NN (S = sorteo, TT = temporada, SS = semana y NN = número del sorteo en esa semana). Lo asigna el sistema a las filas con Fecha válida; no lo edites, porque otras hojas y documentos lo usan para encontrar el sorteo.' },
    { col: SL.ID_2, enc: 'ID_2', texto: 'Solo en un sorteo de continuación: ID del sorteo principal al que continúa (lista desplegable con los ID de esta hoja). En un sorteo principal queda vacía.' },
    { col: SL.ORGANIZADOR, enc: 'Organizador', texto: 'Nombre de quien organiza el sorteo. Se escribe al registrar o planificar el sorteo desde la web o el bot.' },
    { col: SL.TAG_ORG, enc: 'Tag_org', texto: 'Tag del organizador (con #). Se escribe junto con el Organizador.' },
    { col: SL.CLAN, enc: 'Clan', texto: 'Clan del organizador. Se escribe junto con el Organizador.' },
    { col: SL.CLAN_TAG, enc: 'ClanTag', texto: 'Tag del clan del organizador. Se escribe junto con el Organizador.' },
    { col: SL.PREMIOS, enc: 'Premios', texto: 'Premios del sorteo en texto libre, separados por comas. Se escriben al planificar el sorteo (la web y el bot exigen al menos uno) o a mano.' },
    { col: SL.SEMANAS, enc: 'Semanas', texto: 'Semanas de guerra que se evalúan para este sorteo, escritas como T<temporada>_S<semana> separadas por comas (por ejemplo T27_S1,T27_S2). Las medallas, los ataques y los barcos se miden sobre estas semanas.' }
  ];
  for (var i = 0; i < 4; i++) {
    lista.push({ col: SL_MIN_S_COLS[i], enc: 'C' + (i + 1), texto: 'Mínimo de medallas de guerra que el sorteo exige a los jugadores del clan C' + (i + 1) + ' (' + clanN[i] + ', el mismo orden de la hoja Clan): se compara con su promedio semanal en las semanas de la columna Semanas.' + vacio + ' También es la base de los tickets (ver Delta).' });
  }
  lista.push({ col: SL.MIN_S_DELTA, enc: 'Delta', texto: 'Escalón de medallas por ticket, único para los 4 clanes: tickets = 1 + parte entera de ((medallas − Min_S) ÷ Delta). Con Delta en 0 o vacío, todos los que llegan al Min_S reciben 1 ticket fijo.' });
  for (var j = 0; j < 4; j++) {
    lista.push({ col: SL_ATAQUES_COLS[j], enc: 'C' + (j + 1), texto: 'Ataques mínimos que el sorteo exige a los jugadores del clan C' + (j + 1) + ' (' + clanN[j] + ', el mismo orden de la hoja Clan). Se cuentan sumados entre las semanas de la columna Semanas, sin exigir los domingos opcionales.' + vacio });
  }
  for (var k = 0; k < 4; k++) {
    lista.push({ col: SL_TORNEOS_COLS[k], enc: 'C' + (k + 1), texto: 'Torneos jugados que el sorteo exige como mínimo a los jugadores del clan C' + (k + 1) + ' (' + clanN[k] + ', el mismo orden de la hoja Clan).' + vacio });
  }
  lista = lista.concat([
    { col: SL.BARCOS, enc: 'Barcos', texto: 'Tope máximo del promedio semanal de ataques a barcos que permite el sorteo: queda fuera quien lo supere (igual al tope no descalifica). Vacío = sin tope; 0 = no se permite ningún ataque a barcos. Es una sola celda para los cuatro clanes.' },
    { col: SL.MIEMBRO_ACTIVO, enc: 'Miembro activo', texto: 'Sí = el requisito aplica: solo participan las cuentas activas del clan (lista Sí/No). Cualquier otro valor lo deja sin aplicar.' },
    { col: SL.REACCION, enc: 'Reacción', texto: 'Sí = el requisito aplica: hay que reaccionar a la publicación del comunicado en redes sociales (lista Sí/No). Cualquier otro valor lo deja sin aplicar.' },
    { col: SL.WHATSAPP, enc: 'WhatsApp', texto: 'Sí = el requisito aplica: hay que formar parte del grupo de WhatsApp del clan (lista Sí/No). Cualquier otro valor lo deja sin aplicar.' },
    { col: SL.ESTADO, enc: 'Estado', texto: 'Planificado o Realizado (lista desplegable que no admite otros valores). Una fila nace Planificado al planificar el sorteo y pasa a Realizado al registrarlo.' },
    { col: SL.COMENTARIO, enc: 'Comentario', texto: 'Texto libre. Se llena con el comentario que se escribe al registrar, planificar o modificar el sorteo desde la web o el bot, o a mano.' }
  ]);
  defs[CFG.SHEETS.S_LISTA] = lista;
}

/**
 * _notasColumnasCRLista_(defs) [→ Contexto_Base_Web.md §PF591]
 * Agrega las notas de CR_Lista (encabezados en la fila 3). Cada cambio de rango crea un par de filas, Ascenso y Descenso (_generarParIdsCRLista() y _construirFilaCRLista(), 26_Torneos_Core.gs y 37_Web_API.gs); _getFilaCRListaPorId() lee los requisitos. Los C1 a C4 se ubican por CR_MIN_CR_COLS y CR_ATAQUES_COLS (26_Torneos_Core.gs; se leen al llamar).
 */
function _notasColumnasCRLista_(defs) {
  var clanN = ['el primero de CFG.TERNA_TAGS (el clan principal)', 'el segundo de CFG.TERNA_TAGS', 'el tercero de CFG.TERNA_TAGS', 'el cuarto de CFG.TERNA_TAGS'];
  var vacio = ' Vacío o 0 = no hay requisito para ese clan y rol.';
  // Confirmado por la usuaria el 30-nov-2026: Min_CR es un mínimo de medallas y cada rol tiene su propio significado; cada clan (C1 a C4) tiene su propio requisito.
  var roles = [
    { k: 'MIEMBRO', n: 'Miembros', min: 'Mínimo de medallas que debe tener un Miembro del clan C#N para no ser expulsado.' },
    { k: 'VETERANO', n: 'Veteranos', min: 'Mínimo de medallas que debe tener un Miembro del clan C#N para pasar a Veterano.' },
    { k: 'COLIDER', n: 'Colíderes', min: 'Mínimo de medallas que debe tener un Veterano del clan C#N para pasar a Colíder.' }
  ];
  var lista = [
    { col: CR.NUM, enc: 'N°', texto: 'Número de fila. Lo asigna el sistema al crear el par Ascenso y Descenso y al ordenar la hoja por fecha (más reciente primero), así que cambia con el tiempo. No lo edites.' },
    { col: CR.TEMPORADA, enc: 'Temporada', texto: 'Número de temporada del cambio de rango. Lo escribe el sistema al crear la fila (o al completar una fila que la tenga vacía).' },
    { col: CR.SEMANAS, enc: 'Semanas', texto: 'Semanas de guerra que se evalúan para este cambio de rango, escritas como T<temporada>_S<semana> separadas por comas (por ejemplo T4_S1,T4_S2). Es la misma en las dos filas del par.' },
    { col: CR.FECHA, enc: 'Fecha', texto: 'Fecha del cambio de rango. Con ella se ordena la hoja. Es la misma en las dos filas del par.' },
    { col: CR.HORA, enc: 'Hora', texto: 'Hora del cambio de rango (solo la hora; la fecha está en la columna Fecha).' },
    { col: CR.ID, enc: 'ID', texto: 'Identificador de la fila, con la forma A_TT_S_SS_N_NN para el Ascenso y D_TT_S_SS_N_NN para el Descenso (TT = temporada, SS = semana y NN = número del par en esa semana). Las dos filas de un par comparten los números y cambian solo la letra. Lo asigna el sistema; no lo edites.' },
    { col: CR.ORGANIZADOR, enc: 'Organizador', texto: 'Nombre de quien organiza el cambio de rango. Se escribe al guardarlo desde la web y es el mismo en las dos filas del par.' },
    { col: CR.TAG_ORG, enc: 'Tag_org', texto: 'Tag del organizador (con #). Se escribe junto con el Organizador.' },
    { col: CR.CLAN, enc: 'Clan', texto: 'Clan del organizador. Se escribe junto con el Organizador.' },
    { col: CR.CLAN_TAG, enc: 'ClanTag', texto: 'Tag del clan del organizador. Se escribe junto con el Organizador.' },
    { col: CR.TIPO, enc: 'Tipo', texto: 'Ascenso o Descenso (lista desplegable que no admite otros valores). Cada cambio de rango tiene una fila de cada tipo, con requisitos propios.' }
  ];
  roles.forEach(function (r) {
    for (var i = 0; i < 4; i++) {
      lista.push({ col: CR_MIN_CR_COLS[r.k][i], enc: 'C' + (i + 1), texto: r.min.replace('C#N', 'C' + (i + 1) + ' (' + clanN[i] + ', el mismo orden de la hoja Clan)') + ' Cada clan tiene su propio requisito (C = clan) y cada fila, Ascenso o Descenso según el Tipo, trae sus valores.' + vacio + (r.k === 'MIEMBRO' ? ' En la fila de Descenso, este valor es el Min_G que muestra la hoja Clan.' : '') });
    }
  });
  roles.forEach(function (r) {
    for (var j = 0; j < 4; j++) {
      lista.push({ col: CR_ATAQUES_COLS[r.k][j], enc: 'C' + (j + 1), texto: 'Ataques mínimos que se exigen a los ' + r.n + ' del clan C' + (j + 1) + ' (' + clanN[j] + ', el mismo orden de la hoja Clan) en esta fila (Ascenso o Descenso, según el Tipo).' + vacio });
    }
  });
  lista = lista.concat([
    { col: CR.BARCOS, enc: 'Barcos', texto: 'Tope máximo de ataques a barcos que permite esta fila. Vacío = sin tope; 0 = no se permite ningún ataque a barcos. Es una sola celda para los cuatro clanes y los tres roles.' },
    { col: CR.MIEMBRO_ACTIVO, enc: 'Miembro activo', texto: 'Sí = el requisito aplica: solo se evalúa a las cuentas activas del clan (lista Sí/No). Cualquier otro valor lo deja sin aplicar.' },
    { col: CR.WHATSAPP, enc: 'WhatsApp', texto: 'Sí = el requisito aplica: hay que formar parte del grupo de WhatsApp del clan (lista Sí/No). Cualquier otro valor lo deja sin aplicar.' },
    { col: CR.ESTADO, enc: 'Estado', texto: 'Planificado o Realizado (lista desplegable que no admite otros valores).' },
    { col: CR.COMENTARIO, enc: 'Comentario', texto: 'Texto libre. Se llena con el comentario que se escribe al guardar el cambio de rango desde la web, o a mano.' }
  ]);
  defs[CFG.SHEETS.CR_LISTA] = lista;
}

/**
 * _filaEncabezadoNotas_(nombreHoja) [→ Contexto_Base_Web.md §PF286]
 * Fila donde están los encabezados de la hoja, que es donde van las notas de columna: 3 en Nuevos y en Control (las filas 1 y 2 son el título combinado), 1 en las demás.
 */
function _filaEncabezadoNotas_(nombreHoja) {
  if (nombreHoja === CFG.SHEETS.NUEVOS || nombreHoja === CFG.SHEETS.CONTROL || nombreHoja === CFG.SHEETS.CR_LISTA || nombreHoja === CFG.SHEETS.T_CONTROL) return 3;
  if (nombreHoja === CFG.SHEETS.T_LISTA || nombreHoja === CFG.SHEETS.S_LISTA) return 2; // 29-nov-2026 (PF591 A.2): la fila 1 es el título y los grupos
  return 1;
}

/**
 * _aplicarNotasColumnasHoja_(sh, notas, fila) [→ Contexto_Base_Web.md §PF286]
 * Escribe en la fila `fila` (1 si no se indica; 3 en Nuevos y Control, ver _filaEncabezadoNotas_()) de `sh` las notas de `notas` (ver _definicionNotasColumnas_()) con UNA lectura y, solo si algo cambió, UNA escritura de toda la fila de notas (por eso es barata dentro de setupAllSheets()).
 * Reglas por columna: (1) si el encabezado no es el esperado (`enc`), se omite y se avisa en el registro, para no poner la nota en otra columna si alguien movió columnas; (2) si la celda no tiene nota o la nota empieza con NOTA_COLUMNA_PREFIJO_, se escribe/actualiza; (3) si tiene una nota sin ese prefijo, es de la usuaria y se conserva. Las columnas fuera de la lista no se tocan.
 * Devuelve { escritas, iguales, conservadas, omitidas }.
 */
function _aplicarNotasColumnasHoja_(sh, notas, fila) {
  fila = fila || 1; // 21-nov-2026: Nuevos y Control tienen los encabezados en la fila 3
  var res = { escritas: 0, iguales: 0, conservadas: 0, omitidas: 0 };
  if (!sh || !notas || !notas.length) return res;

  var ancho = 0;
  var hayPorNombre = false;
  notas.forEach(function (n) { if (n.col > ancho) ancho = n.col; if (!n.col) hayPorNombre = true; });
  if (hayPorNombre) ancho = Math.max(ancho, sh.getLastColumn()); // 29-nov-2026 (PF591 A.2): las notas sin `col` buscan su columna por el encabezado
  ancho = Math.min(ancho, sh.getMaxColumns());
  if (ancho < 1) return res;

  var rango = sh.getRange(fila, 1, 1, ancho);
  var encabezados = rango.getValues()[0];
  var actuales = rango.getNotes()[0];
  var nuevas = actuales.slice();

  var ultimaPorNombre = {}; // encabezado repetido (C1 a C4, J/V/S/D): cada nota sin `col` toma la siguiente columna con ese nombre
  notas.forEach(function (n) {
    var col = n.col;
    if (!col) {
      var desde = ultimaPorNombre[n.enc] || 0;
      for (var k = desde; k < encabezados.length; k++) {
        if (String(encabezados[k] || '').trim() === n.enc) { col = k + 1; break; }
      }
      if (!col) {
        res.omitidas++;
        Logger.log('[Notas] ' + sh.getName() + ': no hay una columna con el encabezado «' + n.enc + '»; no se escribe la nota.');
        return;
      }
      ultimaPorNombre[n.enc] = col; // la siguiente nota con el mismo encabezado busca desde la columna siguiente
    }
    if (col > ancho) { res.omitidas++; return; }
    var encReal = String(encabezados[col - 1] || '').trim();
    if (encReal !== n.enc) {
      res.omitidas++;
      Logger.log('[Notas] ' + sh.getName() + ' col ' + col + ': el encabezado es «' + encReal + '» y se esperaba «' + n.enc + '»; no se escribe la nota.');
      return;
    }
    var previa = String(actuales[col - 1] || '');
    var nueva = NOTA_COLUMNA_PREFIJO_ + n.texto;
    if (previa === nueva) { res.iguales++; return; }
    if (previa === '' || previa.indexOf(NOTA_COLUMNA_PREFIJO_) === 0) {
      nuevas[col - 1] = nueva;
      res.escritas++;
    } else {
      res.conservadas++;
    }
  });

  if (res.escritas > 0) rango.setNotes([nuevas]);
  return res;
}
