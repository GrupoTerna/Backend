// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 31-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Reordenar la hoja y reparar el formato de los encabezados
//  Parte 2 — Funciones que no se corren a mano
//    - Crear la hoja si no existe y pintar los encabezados
//    - Refresco por pasos (lo llaman RUNALL, RUNUPDATE, RUNGUERRARAPIDO y Actualizar roster)
//    - Restaurar desde el CSV de depuración y su punto de control (checkpoint)
//    - Purga y renumeración
//    - Orden y formato de la hoja
//    - Semana actual y bloques de fechas
//    - Importación de candidatos (la web)
//    - Pase a histórico
// Dentro de cada tema, en el orden en que se espera ejecutarlas. Al reordenar no se cambió el código de ninguna función.
// Las ayudas del punto de control de la restauración estaban entre las constantes; ahora están con su tema.

// ==============================================================================
// 14_Nuevos_RoyaleAPI.gs
// Hoja Nuevos: seguimiento de candidatos externos vistos en RoyaleAPI.
// ==============================================================================
// ----- Variables y constantes ----- [→ Contexto_Base_Web.md §14B001]
// NUEVO (15-sep-2026, hallazgo B-35 de Plan_Fases.md): movido a Script [→ Contexto_Base_Web.md §14B002]
var NUEVOS_ROYALEAPI_TOKEN = _scriptToken('NUEVOS_ROYALEAPI_TOKEN');

// Índices de columna (1-based) — hoja "Nuevos". [→ Contexto_Base_Web.md §14B003]
var NC = {
  NUM: 1, TAG: 2, NOMBRE: 3, NOM_MULTI: 4, NIVEL: 5, COPAS: 6,
  V_GUERRA: 7, INACTIVIDAD: 8, CELULAR: 9, ROYALE_API: 10, CLAN: 11
};

var NC_TOTAL_FIJAS = 11;

var NUEVOS_FILA_FECHAS        = 2; // fila donde vive la fecha de cada bloque

var NUEVOS_FILA_HEADERS       = 3; // fila con Clan/Ataques/Fame/Barcos repetido

var NUEVOS_FILA_DATOS_INICIO  = 4; // primera fila de datos

// FIX (13-ago-2026): bloque nuevo "Semana actual" (12 columnas: Ataques/ [→ Contexto_Base_Web.md §14B004]
var COL_INICIO_SEMANA_ACTUAL_NUEVOS = 12; // L

var SEMANA_ACTUAL_ANCHO_NUEVOS      = 12; // Ataques(4)+Puntaje(4)+Barcos(4)

// Offsets 0-based dentro del bloque "Semana actual" (J=0,V=1,S=2,D=3 por métrica).
var OFFSEM = { ATA: 0, PUN: 4, BAR: 8 };

var COL_INICIO_GRID_NUEVOS      = COL_INICIO_SEMANA_ACTUAL_NUEVOS + SEMANA_ACTUAL_ANCHO_NUEVOS; // 24 (X) — antes 12

var GRID_BLOQUE_ANCHO_NUEVOS    = 4;  // Clan, Ataques, Fame, Barcos

var GRID_NUM_BLOQUES_NUEVOS     = 5;  // hasta 5 fechas/semanas

var GRID_WIDTH_NUEVOS           = GRID_BLOQUE_ANCHO_NUEVOS * GRID_NUM_BLOQUES_NUEVOS; // 20

// Offsets 0-based dentro de cada bloque de 4 columnas.
var OFFN = { CLAN: 0, ATAQUES: 1, FAME: 2, BARCOS: 3 };

/**
 * PASTEL_CLANES_NUEVOS_ [→ Contexto_Base_Web.md §14B005]
 */
var PASTEL_CLANES_NUEVOS_ = [
  '#d9ead3', // verde pastel
  '#cfe2f3', // azul pastel
  '#fce5cd', // naranja pastel
  '#d9d2e9', // lila/violeta pastel
  '#fff2cc'  // amarillo pastel
];

// §PF403 (6-nov-2026): mapa nombre de clan -> Tag, guardado durante la ejecucion. Lo llena _mapaNombreClanATagTerna() la primera vez que se pide (los ordenamientos lo llaman muchas veces) y lo borra _reiniciarMapaNombreClanATagTerna_() cuando cambia la hoja Clan.
var _MAPA_NOMBRE_CLAN_TAG_MEMO = null;

// FIX (15-ago-2026, pedido usuario): renombrado de [→ Contexto_Base_Web.md §14B006]
var NOMBRE_CSV_DEBUG_NUEVOS  = 'Correcciones_Nuevos.csv';

// SNAPSHOT DE DEPURACIÓN DE LA IMPORTACIÓN DE NUEVOS [→ Contexto_Base_Web.md §14B007]
var NOMBRE_JSON_DEBUG_NUEVOS = 'ClanSystem_Debug_ImportNuevos.json';

var SEMANAS_MIN_PARA_PURGAR_DEBUG_NUEVOS = 3;

// FIX (02-sep-2026, pedido usuario: "es un error recurrente en tampermonkey... [→ Contexto_Base_Web.md §14B008]
var NUEVOS_RESTORE_PROGRESS_FILE = 'ClanSystem_Progreso_RestaurarNuevos.json';

// Un checkpoint más viejo que esto se descarta como resto de un intento [→ Contexto_Base_Web.md §14B009]
var NUEVOS_RESTORE_PROGRESO_MAX_EDAD_MS = 6 * 60 * 60 * 1000; // 6 horas
// Presupuesto de tiempo PROPIO de la restauración (más chico que [→ Contexto_Base_Web.md §14B010]
var NUEVOS_RESTORE_PRESUPUESTO_MS = 90 * 1000; // 1m30s
// Tope de candidatos por sub-lote enviado a _aplicarImportacionNuevos() [→ Contexto_Base_Web.md §14B011]
// PF311 parte A (31-oct-2026): de 10 a 5. El 30-oct a las 11:19 p. m. un sub-lote de 10 candidatos pasó de 107 s sin terminar y la ejecución se cortó a los 361 s; con 5 cada sub-lote dura la mitad y el paso reparte el resto en la tanda siguiente.
var NUEVOS_RESTORE_LOTE_MAX = 5;
var NUEVOS_RESTORE_SUBLOTE_MIN_MS = 150 * 1000; // §PF604: lo mínimo que se supone que tarda un sub-lote cuando aún no hay medida (piso de _msNecesariosSubLoteNuevos_)

// §PF575 (24-nov-2026): tope de miembros nuevos del Directorio que _sembrarNuevosDesdeDirectorio_() agrega a «Nuevos» en UNA corrida. Cada candidato nuevo cuesta como uno del botón de Nuevos (decenas de segundos por lote de 8, §PF311); lo que pasa del tope queda para la corrida siguiente.
var NUEVOS_SEMBRAR_MAX_POR_CORRIDA = 8;
// §PF731b (10-dic-2026): tiempo que se reserva para sembrar antes de empezar (128,9 s medidos el 10-dic).
var NUEVOS_SIEMBRA_RESERVA_MS = 130 * 1000;
// §PF739 (11-dic-2026): margen que debe quedar, además de la reserva, antes del límite de la plataforma para que la siembra empiece en la tanda actual. Cubre lo que el reloj del motor va atrasado (hasta ~25 s, ver Contexto_Base_Web.md §PF739 punto 8) y un margen para que no la corte la plataforma.
var NUEVOS_SIEMBRA_MARGEN_MS = 90 * 1000;

// §PF580 (24-nov-2026): los tags ya «establecidos» se guardan en CacheService para las peticiones sueltas de Tampermonkey (lista de candidatos y lista de la Corrección de Guerra), que antes leían la hoja Guerra y el CSV cada vez. _csvCacheBorrar_('Backup_Guerra.csv') (05_Backup_CSV.gs) la borra. La purga y la siembra NO leen esta caché: arman el mapa fresco.
var NUEVOS_ESTABLECIDOS_CACHE_KEY = 'NUEVOS_ESTABLECIDOS_v1';
var NUEVOS_ESTABLECIDOS_CACHE_TTL_SEG = 10 * 60;

// ===== PARTE 1 — Funciones que se corren a mano =====

// ----- Reordenar la hoja y reparar el formato de los encabezados -----

// SECCIÓN 1: FUNCIONES MANUALES (entry points de mantenimiento, ejecutar a mano [→ Contexto_Base_Web.md §14B017]
/**
 * reordenarNuevosAhora() [→ Contexto_Base_Web.md §14B018]
 */
function reordenarNuevosAhora() {
  var sh = _getSs().getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh) { Logger.log('[Nuevos] Hoja no encontrada.'); return; }
  _reordenarFilasNuevosPorClanYNombre(sh);
}

// REPARACIÓN MANUAL DE FORMATO DE ENCABEZADOS (filas 1-3) — 09/08/2026 [→ Contexto_Base_Web.md §14B019]
/**
 * repararFormatoEncabezadosNuevos() [→ Contexto_Base_Web.md §14B020]
 */
function repararFormatoEncabezadosNuevos() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh) {
    Logger.log('[Nuevos-RoyaleAPI] repararFormatoEncabezadosNuevos: no existe la hoja "Nuevos". Se omite.');
    return;
  }

  var lastCol = Math.max(sh.getLastColumn(), COL_INICIO_GRID_NUEVOS + GRID_WIDTH_NUEVOS - 1);
  var COLOR_BORDE_HEADER = '#ffffff';

  // 1) Corner A1:C2 — "MIEMBROS NUEVOS" (antes iba vacío), sin bordes.
  sh.getRange(1, 1, 2, 3).breakApart();
  sh.getRange(1, 1, 2, 3).merge()
    .setValue('MIEMBROS NUEVOS')
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(false, false, false, false, false, false);

  // 2) D1:K2 — título dinámico Temporada/Semana/Día. Reportado por el [→ Contexto_Base_Web.md §14B021]
  sh.getRange(1, 4, 2, NC_TOTAL_FIJAS - 3).breakApart();
  sh.getRange(1, 4, 2, NC_TOTAL_FIJAS - 3).merge()
    .setFormula(CFG.NUEVOS_TITULO_FORMULA)
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  // 3) Bloque "Semana actual" (L1:W1 título + Ataques/Puntaje/Barcos en
  //    fila 2 + J/V/S/D en fila 3).
  sh.getRange(1, COL_INICIO_SEMANA_ACTUAL_NUEVOS, 1, SEMANA_ACTUAL_ANCHO_NUEVOS).breakApart();
  sh.getRange(1, COL_INICIO_SEMANA_ACTUAL_NUEVOS, 1, SEMANA_ACTUAL_ANCHO_NUEVOS).merge()
    .setValue('Semana actual')
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  var metricasSemana = ['Ataques', 'Puntaje', 'Barcos'];
  var diasG = ['J', 'V', 'S', 'D'];
  for (var ms = 0; ms < metricasSemana.length; ms++) {
    var colMetrica = COL_INICIO_SEMANA_ACTUAL_NUEVOS + ms * 4;
    sh.getRange(2, colMetrica, 1, 4).breakApart();
    sh.getRange(2, colMetrica, 1, 4).merge()
      .setValue(metricasSemana[ms])
      .setBackground(CFG.COLORES.HEADER_BG)
      .setFontColor(CFG.COLORES.HEADER_FG)
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sh.getRange(NUEVOS_FILA_HEADERS, colMetrica, 1, 4).setValues([diasG])
      .setBackground(CFG.COLORES.HEADER_BG)
      .setFontColor(CFG.COLORES.HEADER_FG)
      .setFontWeight('bold')
      .setHorizontalAlignment('center');
  }

  // FIX (15-ago-2026, pedido usuario): repone también el ancho fijo de [→ Contexto_Base_Web.md §14B022]
  _aplicarAnchoFijoSemanaActualNuevos(sh);

  // 4) Fila 3 — encabezados fijos (Clan al final del bloque).
  var fixedHeaders = ['N°', 'Tag', 'Nombre', 'Nom_Multi', 'Nivel', 'Copas',
                       'V_Guerra', 'Días inactivo', 'Celular', 'RoyaleAPI', 'Clan'];
  sh.getRange(NUEVOS_FILA_HEADERS, 1, 1, fixedHeaders.length).setValues([fixedHeaders])
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center');

  // 5) Cuadrícula del historial: se recorre TODO el ancho real actual [→ Contexto_Base_Web.md §14B023]
  // §PF731b (10-dic-2026): antes cada bloque (76 el 10-dic) hacía unas 15 llamadas a la hoja y el paso tardó 87 s (227 s el 8-dic, §PF704 punto 9a). Ahora las filas 2 y 3 se
  // leen, se escriben y se formatean de una vez para toda la cuadrícula; si las combinaciones de la fila 2 ya son exactamente una por bloque, ni se deshacen ni se rehacen.
  var numBloques = Math.round((lastCol - COL_INICIO_GRID_NUEVOS + 1) / GRID_BLOQUE_ANCHO_NUEVOS);
  var bloqueHeaders = ['Clan', 'Ataques', 'Fame', 'Barcos'];

  if (numBloques > 0) {
    var anchoGridEnc = numBloques * GRID_BLOQUE_ANCHO_NUEVOS;
    var rangoFechasEnc = sh.getRange(NUEVOS_FILA_FECHAS, COL_INICIO_GRID_NUEVOS, 1, anchoGridEnc);
    var rangoHeadersEnc = sh.getRange(NUEVOS_FILA_HEADERS, COL_INICIO_GRID_NUEVOS, 1, anchoGridEnc);

    // ¿Ya hay exactamente una combinación por bloque y ninguna otra? Entonces la fila 2 ya está como la dejaría este código y no se toca.
    var combinadasEnc = rangoFechasEnc.getMergedRanges();
    var colsCombinadasEnc = {};
    var combinadasExactas = 0;
    for (var m = 0; m < combinadasEnc.length; m++) {
      var mr = combinadasEnc[m];
      var colMr = mr.getColumn();
      if (mr.getRow() === NUEVOS_FILA_FECHAS && mr.getNumRows() === 1 && mr.getNumColumns() === GRID_BLOQUE_ANCHO_NUEVOS &&
          (colMr - COL_INICIO_GRID_NUEVOS) % GRID_BLOQUE_ANCHO_NUEVOS === 0 && !colsCombinadasEnc[colMr]) {
        colsCombinadasEnc[colMr] = true;
        combinadasExactas++;
      }
    }
    var fechasYaCombinadas = (combinadasEnc.length === numBloques && combinadasExactas === numBloques);

    if (!fechasYaCombinadas) {
      // Fila 2 (fecha): se lee el valor actual de la primera celda de cada bloque ANTES de tocar [→ Contexto_Base_Web.md §14B024]
      var valoresFechasAntes = rangoFechasEnc.getValues()[0];
      rangoFechasEnc.breakApart();
      var fechasFila = [];
      for (var b = 0; b < numBloques; b++) {
        for (var k = 0; k < GRID_BLOQUE_ANCHO_NUEVOS; k++) {
          fechasFila.push(k === 0 ? valoresFechasAntes[b * GRID_BLOQUE_ANCHO_NUEVOS] : ''); // al combinar solo se conserva la celda superior izquierda
        }
      }
      rangoFechasEnc.setValues([fechasFila]);
      for (var b2 = 0; b2 < numBloques; b2++) {
        sh.getRange(NUEVOS_FILA_FECHAS, COL_INICIO_GRID_NUEVOS + b2 * GRID_BLOQUE_ANCHO_NUEVOS, 1, GRID_BLOQUE_ANCHO_NUEVOS).merge();
      }
    }
    rangoFechasEnc
      .setBackground(CFG.COLORES.HEADER_BG)
      .setFontColor(CFG.COLORES.HEADER_FG)
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');

    // Fila 3 (Clan/Ataques/Fame/Barcos): se reescriben los mismos 4 textos de siempre y se reaplica el formato.
    var headersFila = [];
    for (var b3 = 0; b3 < numBloques; b3++) headersFila = headersFila.concat(bloqueHeaders);
    rangoHeadersEnc.setValues([headersFila])
      .setBackground(CFG.COLORES.HEADER_BG)
      .setFontColor(CFG.COLORES.HEADER_FG)
      .setFontWeight('bold')
      .setHorizontalAlignment('center');
  }


  // 6) Título general de fila 1 sobre TODA la cuadrícula actual (no solo
  //    los primeros 5 bloques) — mismo criterio que _reajustarTituloGridNuevos().
  var totalColsGrid = lastCol - COL_INICIO_GRID_NUEVOS + 1;
  sh.getRange(1, COL_INICIO_GRID_NUEVOS, 1, totalColsGrid).breakApart();
  sh.getRange(1, COL_INICIO_GRID_NUEVOS, 1, totalColsGrid).merge()
    .setValue('Historial RoyaleAPI (últimas ' + numBloques + ' fechas)')
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  // 7) Filas/columnas congeladas + filtro nativo, por si la hoja los [→ Contexto_Base_Web.md §14B025]
  sh.setFrozenRows(NUEVOS_FILA_HEADERS);
  sh.setFrozenColumns(3);
  _ajustarFiltroNuevos_(sh); // §PF581

  // 8) Borde blanco sobre TODO el bloque de encabezado (filas 1 a 3, [→ Contexto_Base_Web.md §14B026]
  sh.getRange(1, 1, NUEVOS_FILA_HEADERS, lastCol)
    .setBorder(true, true, true, true, true, true,
               COLOR_BORDE_HEADER, SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(1, 1, 2, 3).setBorder(false, false, false, false, false, false);

  Logger.log('[Nuevos-RoyaleAPI] repararFormatoEncabezadosNuevos: formato reaplicado a las filas 1-3 (corner, título dinámico, Semana actual, fijos, ' + numBloques + ' bloque(s) de historial, columnas ' + COL_INICIO_GRID_NUEVOS + ' a ' + lastCol + ').');
}

// ===== PARTE 2 — Funciones que no se corren a mano =====

// ----- Crear la hoja si no existe y pintar los encabezados -----

/**
 * _restaurarNuevosSiNoExiste() [→ Contexto_Base_Web.md §14B016]
 */
// SECCIÓN 2: RESTO DE FUNCIONES (helpers internos de la hoja Nuevos) — sin [→ Contexto_Base_Web.md §14B027]
function _restaurarNuevosSiNoExiste() {
  var ss = _getSs();
  if (ss.getSheetByName(CFG.SHEETS.NUEVOS)) return; // ya existe: nunca se toca

  var totalCols = COL_INICIO_GRID_NUEVOS + GRID_WIDTH_NUEVOS - 1;
  var csvText = _loadCSVFromDrive('Backup_Nuevos.csv');
  var sh = ss.insertSheet(CFG.SHEETS.NUEVOS);
  if (sh.getMaxColumns() < totalCols) {
    sh.insertColumnsAfter(sh.getMaxColumns(), totalCols - sh.getMaxColumns());
  }

  if (!csvText) {
    Logger.log('[Nuevos] Hoja recreada desde cero (no existía, y sin Backup_Nuevos.csv previo en Drive — ' +
      'probable primera vez). Los candidatos y su historial los repuebla el userscript de Tampermonkey ' +
      'en su próxima corrida (doPost).');
    _pintarEncabezadosNuevos(sh);
    return;
  }

  try {
    var parsed = _parseCSV(csvText);
    if (!parsed || parsed.length === 0) {
      Logger.log('[Nuevos] Backup_Nuevos.csv vacío o corrupto. Hoja recreada vacía.');
      _pintarEncabezadosNuevos(sh);
      return;
    }

    // No se asume totalCols a secas: si el CSV trae más columnas (no [→ Contexto_Base_Web.md §14B028]
    var numCols = Math.max(totalCols, parsed.reduce(function (max, r) { return Math.max(max, r.length); }, 0));
    if (sh.getMaxColumns() < numCols) {
      sh.insertColumnsAfter(sh.getMaxColumns(), numCols - sh.getMaxColumns());
    }
    var rectData = parsed.map(function (r) {
      var newR = r.slice(0, numCols);
      while (newR.length < numCols) newR.push('');
      return newR;
    });

    sh.getRange(1, 1, rectData.length, numCols).setValues(rectData);

    var filasCandidatos = Math.max(0, rectData.length - (NUEVOS_FILA_DATOS_INICIO - 1));
    Logger.log('[Nuevos] Hoja restaurada desde Backup_Nuevos.csv: ' + filasCandidatos +
      ' fila(s) de candidatos recuperada(s) (probable Demoler previo).');
  } catch (e) {
    Logger.log('[Nuevos] Error restaurando desde Backup_Nuevos.csv: ' + e.message + '. Hoja queda creada, posiblemente vacía.');
  }

  _pintarEncabezadosNuevos(sh);

  // FIX (11-ago-2026): _pintarEncabezadosNuevos() (arriba) solo formatea los [→ Contexto_Base_Web.md §14B029]
  _ordenarBloquesFechaNuevos(sh);
  repararFormatoEncabezadosNuevos();

  // FIX (06-ago-2026): si se restauraron candidatos desde el CSV (no el [→ Contexto_Base_Web.md §14B030]
  _aplicarTodoFormatoCondicionalNuevos(sh);

  // FIX (09-ago-2026): mismo motivo que la llamada equivalente al final de [→ Contexto_Base_Web.md §14B031]
  _limpiarLinksAccidentalesEnHoja(sh, NUEVOS_FILA_HEADERS);
}

/**
 * _pintarEncabezadosNuevos(sh) [→ Contexto_Base_Web.md §14B032]
 */
function _pintarEncabezadosNuevos(sh) {
  var totalCols = COL_INICIO_GRID_NUEVOS + GRID_WIDTH_NUEVOS - 1;

  // Fila 1-2, A1:C2: "MIEMBROS NUEVOS" (antes iba vacío).
  sh.getRange(1, 1, 2, 3).merge()
    .setValue('MIEMBROS NUEVOS')
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(false, false, false, false, false, false);

  // Fila 1-2, D1:K2: título dinámico Temporada/Semana/Día (misma lógica
  // que Control, ver CFG.NUEVOS_TITULO_FORMULA).
  sh.getRange(1, 4, 2, NC_TOTAL_FIJAS - 3).merge()
    .setFormula(CFG.NUEVOS_TITULO_FORMULA)
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  // Fila 1, bloque "Semana actual" (L1:W1, 12 columnas).
  sh.getRange(1, COL_INICIO_SEMANA_ACTUAL_NUEVOS, 1, SEMANA_ACTUAL_ANCHO_NUEVOS).merge()
    .setValue('Semana actual')
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  // Fila 2, nombre de cada métrica dentro del bloque (Ataques/Puntaje/Barcos).
  var metricasSemana = ['Ataques', 'Puntaje', 'Barcos'];
  for (var ms = 0; ms < metricasSemana.length; ms++) {
    sh.getRange(2, COL_INICIO_SEMANA_ACTUAL_NUEVOS + ms * 4, 1, 4).merge()
      .setValue(metricasSemana[ms])
      .setBackground(CFG.COLORES.HEADER_BG)
      .setFontColor(CFG.COLORES.HEADER_FG)
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
  }

  // Fila 1, cuadrícula del historial RoyaleAPI (ahora empieza en X).
  sh.getRange(1, COL_INICIO_GRID_NUEVOS, 1, GRID_WIDTH_NUEVOS).merge()
    .setValue('Historial RoyaleAPI (últimas ' + GRID_NUM_BLOQUES_NUEVOS + ' fechas)')
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  // Fila 2, una celda combinada por bloque (4 columnas): vacía, la fecha
  // real la escribe _aplicarImportacionNuevos() al recibir datos.
  for (var b = 0; b < GRID_NUM_BLOQUES_NUEVOS; b++) {
    var colBloque = COL_INICIO_GRID_NUEVOS + b * GRID_BLOQUE_ANCHO_NUEVOS;
    sh.getRange(NUEVOS_FILA_FECHAS, colBloque, 1, GRID_BLOQUE_ANCHO_NUEVOS).merge()
      .setBackground(CFG.COLORES.HEADER_BG)
      .setFontColor(CFG.COLORES.HEADER_FG)
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
  }

  // Fila 3: encabezados fijos (Clan ahora al final del bloque fijo).
  var fixedHeaders = ['N°', 'Tag', 'Nombre', 'Nom_Multi', 'Nivel', 'Copas',
                       'V_Guerra', 'Días inactivo', 'Celular', 'RoyaleAPI', 'Clan'];
  sh.getRange(NUEVOS_FILA_HEADERS, 1, 1, fixedHeaders.length).setValues([fixedHeaders])
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center');

  // Fila 3, bloque "Semana actual": J/V/S/D repetido por cada métrica.
  var diasG = ['J', 'V', 'S', 'D'];
  for (var ms2 = 0; ms2 < 3; ms2++) {
    sh.getRange(NUEVOS_FILA_HEADERS, COL_INICIO_SEMANA_ACTUAL_NUEVOS + ms2 * 4, 1, 4)
      .setValues([diasG])
      .setBackground(CFG.COLORES.HEADER_BG)
      .setFontColor(CFG.COLORES.HEADER_FG)
      .setFontWeight('bold')
      .setHorizontalAlignment('center');
  }

  // Fila 3, historial: Clan|Ataques|Fame|Barcos por bloque.
  var bloqueHeaders = ['Clan', 'Ataques', 'Fame', 'Barcos'];
  for (var b2 = 0; b2 < GRID_NUM_BLOQUES_NUEVOS; b2++) {
    var colBase = COL_INICIO_GRID_NUEVOS + b2 * GRID_BLOQUE_ANCHO_NUEVOS;
    sh.getRange(NUEVOS_FILA_HEADERS, colBase, 1, GRID_BLOQUE_ANCHO_NUEVOS).setValues([bloqueHeaders])
      .setBackground(CFG.COLORES.HEADER_BG)
      .setFontColor(CFG.COLORES.HEADER_FG)
      .setFontWeight('bold')
      .setHorizontalAlignment('center');
  }

  // FIX (15-ago-2026, pedido usuario): ancho fijo para las columnas de [→ Contexto_Base_Web.md §14B033]
  _aplicarAnchoFijoSemanaActualNuevos(sh);

  sh.setFrozenRows(NUEVOS_FILA_HEADERS);
  sh.setFrozenColumns(3);

  // Filtro nativo desde la fila de encabezados, igual que Control/Control_2/T_Control.
  _ajustarFiltroNuevos_(sh); // §PF581

  // Borde blanco sobre todo el bloque de encabezado (mismo criterio que [→ Contexto_Base_Web.md §14B034]
  var COLOR_BORDE_HEADER = '#ffffff';
  sh.getRange(1, 1, NUEVOS_FILA_HEADERS, totalCols)
    .setBorder(true, true, true, true, true, true,
               COLOR_BORDE_HEADER, SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(1, 1, 2, 3).setBorder(false, false, false, false, false, false);

  // 21-nov-2026 (PF286, punto 17 b): notas de columna en los encabezados fijos; no pisa las puestas a mano.
  _aplicarNotasColumnasHoja_(sh, _definicionNotasColumnas_()[CFG.SHEETS.NUEVOS], _filaEncabezadoNotas_(CFG.SHEETS.NUEVOS));
}

/**
 * _aplicarAnchoFijoSemanaActualNuevos(sh) [→ Contexto_Base_Web.md §14B035]
 */
function _aplicarAnchoFijoSemanaActualNuevos(sh) {
  var ANCHO_PX_SAB_DOM = 37;
  var metricasOffsets = [OFFSEM.ATA, OFFSEM.PUN, OFFSEM.BAR]; // Ataques, Puntaje, Barcos
  for (var m = 0; m < metricasOffsets.length; m++) {
    var colSabado  = COL_INICIO_SEMANA_ACTUAL_NUEVOS + metricasOffsets[m] + 2; // día índice 2 = Sábado
    var colDomingo = COL_INICIO_SEMANA_ACTUAL_NUEVOS + metricasOffsets[m] + 3; // día índice 3 = Domingo
    sh.setColumnWidth(colSabado, ANCHO_PX_SAB_DOM);
    sh.setColumnWidth(colDomingo, ANCHO_PX_SAB_DOM);
  }
}

// ----- Refresco por pasos (lo llaman RUNALL, RUNUPDATE, RUNGUERRARAPIDO y Actualizar roster) -----

/**
 * _refrescarColumnasFijasNuevos() [→ Contexto_Base_Web.md §14B103]
 */
function _refrescarColumnasFijasNuevos() {
  _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado();
  _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas();
  _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato();
}

/**
 * _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado() - §PF704 (8-dic-2026): ahora solo llama a las dos mitades de siempre, en el mismo orden:
 * Paso1a (formato de los encabezados) y Paso1b (Directorio, purgado y altas). Lo siguen usando RUNALL, RUNUPDATE y Actualizar roster, que no cambian.
 * runGuerraRapido las pone como dos pasos distintos de su lista (PASOS_RUNGUERRARAPIDO, 00_Main.gs) para que el motor de tandas pueda aplazar la segunda
 * a otra tanda: el 8-dic 10:59 a. m. el formato tardó 227 s siendo el primer paso, y el Directorio, el purgado y las altas quedaron cortados a los 361 s.
 * [→ Contexto_Base_Web.md §PF704]
 */
function _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado() {
  _refrescarColumnasFijasNuevos_Paso1a_Formato();
  _refrescarColumnasFijasNuevos_Paso1b_Purgado();
  _refrescarColumnasFijasNuevos_Paso1c_Altas();
}

/**
 * _refrescarColumnasFijasNuevos_Paso1a_Formato() - primera mitad del Paso1 (§PF704): ordena los bloques de fecha y reaplica el formato de las filas 1 a 3.
 * Es la parte lenta (≈227 s el 8-dic con 76 bloques de historial). No necesita el Directorio. [→ Contexto_Base_Web.md §PF704]
 */
function _refrescarColumnasFijasNuevos_Paso1a_Formato() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh) return;

  var tMedN1a_ = _medidorEmpieza_('Nuevos (formato y purgado): ordenar los bloques de fecha y reparar los encabezados'); // §PF630
  _ordenarBloquesFechaNuevos(sh);
  repararFormatoEncabezadosNuevos();
  _medidorTermina_('Nuevos (formato y purgado): ordenar bloques y reparar encabezados', tMedN1a_);
}

/**
 * _refrescarColumnasFijasNuevos_Paso1b_Purgado() - segunda parte del Paso1 (§PF704): lee el Directorio, purga establecidos y expulsados, restaura desde el CSV
 * si hace falta. Es independiente de Paso1a: si Paso1a falla, esta parte puede correr igual. [→ Contexto_Base_Web.md §PF704]
 */
function _refrescarColumnasFijasNuevos_Paso1b_Purgado() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh) return;

  // FIX (20-ago-2026, pedido usuario): dirPorTag se construye AQUÍ ARRIBA [→ Contexto_Base_Web.md §14B104]
  var tMedN1b_ = _medidorEmpieza_('Nuevos (formato y purgado): leer el Directorio'); // §PF630
  var dirData = _leerDirectorioFisicoComoDC(ss);
  _medidorTermina_('Nuevos (formato y purgado): leer el Directorio', tMedN1b_, dirData.length + ' fila(s)');
  var dirPorTag = {};
  for (var j = 0; j < dirData.length; j++) {
    var tg = String(dirData[j][DC.TAG - 1] || '').trim().toUpperCase();
    if (tg) dirPorTag[tg] = dirData[j];
  }

  // FIX (14-ago-2026, pedido usuario): autolimpieza de candidatos ya [→ Contexto_Base_Web.md §14B105]
  var tMedN1c_ = _medidorEmpieza_('Nuevos (formato y purgado): purgar establecidos y expulsados'); // §PF630: _purgarNuevosEstablecidos lee la guerra de Terna completa
  var purgadosEstablecidos = _purgarNuevosEstablecidos(sh);
  var purgadosExpulsados = _purgarNuevosExpulsados(sh, dirPorTag);
  if (purgadosEstablecidos > 0 || purgadosExpulsados > 0) _renumerarNuevos(sh);
  _medidorTermina_('Nuevos (formato y purgado): purgar', tMedN1c_, purgadosEstablecidos + ' establecido(s) y ' + purgadosExpulsados + ' expulsado(s) quitados');

  var lastRow = sh.getLastRow();
  // FIX (02-sep-2026, ver docblock de NUEVOS_RESTORE_PROGRESS_FILE más [→ Contexto_Base_Web.md §14B106]
  if (lastRow < NUEVOS_FILA_DATOS_INICIO || _hayRestauracionNuevosPendiente()) {
    // PEDIDO DEL USUARIO (22-ago-2026): antes de rendirse por "no hay [→ Contexto_Base_Web.md §14B107]
    try {
      var tMedN1d_ = _medidorEmpieza_('Nuevos (formato y purgado): restaurar desde el CSV de respaldo'); // §PF630
      var resultadoRestauracion = _restaurarNuevosDesdeCsvDebug();
      _medidorTermina_('Nuevos (formato y purgado): restaurar desde el CSV', tMedN1d_);
      if (resultadoRestauracion && resultadoRestauracion.ok) {
        Logger.log('[Nuevos-RoyaleAPI] Restauración desde ' + NOMBRE_CSV_DEBUG_NUEVOS + ': ' +
          (resultadoRestauracion.procesados || 0) + ' candidato(s) en esta corrida' +
          (resultadoRestauracion.completo ? ' (respaldo completo, sin pendientes).' :
            ' (quedan ' + (resultadoRestauracion.pendientes || 0) + ' candidato(s) más -- continúa en la próxima corrida).'));
      }
    } catch (eRestore) {
      Logger.log('[Nuevos-RoyaleAPI] _restaurarNuevosDesdeCsvDebug() falló: ' + eRestore.message);
    }
  }

}

/**
 * _refrescarColumnasFijasNuevos_Paso1c_Altas(opciones) - tercera parte del Paso1 (§PF731b): agrega los ingresos recientes (§PF575). Va aparte del purgado para que runGuerraRapido la mida
 * y la aplace sola. opciones.puedeAplazar(): si devuelve true y hay candidatos, no se siembra y devuelve { aplazado: true }. [→ Contexto_Base_Web.md §PF704]
 */
function _refrescarColumnasFijasNuevos_Paso1c_Altas(opciones) {
  var ss = _getSs();
  if (!ss.getSheetByName(CFG.SHEETS.NUEVOS)) return null;

  // §PF575 (24-nov-2026): los ingresos recientes del Directorio que todavía no tienen fila en «Nuevos» se agregan aquí, sin esperar a Tampermonkey. No se siembra mientras una restauración desde el CSV siga a medias. Un fallo no corta el refresco.
  try {
    if (!_hayRestauracionNuevosPendiente()) {
      var tMedN1f_ = _medidorEmpieza_('Nuevos (altas): leer el Directorio');
      var dirData = _leerDirectorioFisicoComoDC(ss);
      _medidorTermina_('Nuevos (altas): leer el Directorio', tMedN1f_, dirData.length + ' fila(s)');
      var tMedN1e_ = _medidorEmpieza_('Nuevos (formato y purgado): agregar los ingresos recientes del Directorio'); // §PF630
      var resSiembra = _sembrarNuevosDesdeDirectorio_(dirData, opciones);
      _medidorTermina_('Nuevos (formato y purgado): agregar ingresos recientes', tMedN1e_);
      return resSiembra;
    }
  } catch (eSembrar) {
    Logger.log('[Nuevos-RoyaleAPI] AVISO: _sembrarNuevosDesdeDirectorio_() falló (' + (eSembrar.message || eSembrar) + '). El refresco de «Nuevos» continúa.');
  }
  return null;
}

/**
 * _sembrarNuevosDesdeDirectorio_(dirData) (§PF575, 24-nov-2026; sin probar en Apps Script real)
 * Agrega a la hoja «Nuevos» una fila vacía (solo columnas fijas del Directorio y semana en curso desde Guerra; sin historial de RoyaleAPI) por cada
 * miembro del Directorio que cuenta como ingreso reciente y todavía no tiene fila. El historial lo llena después el botón de Nuevos o el de
 * Corrección de Guerra de Tampermonkey: la fila ya existe y la lista de candidatos la marca yaEnNuevos.
 * Criterio (el mismo del panel «Ingresos recientes» de la web, _tagIngresoRecienteDeFilaDir_(): Activo, en un clan Terna por TAG y V. Guerra vacío
 * o Fecha_ing de hace 7 días o menos) más el de la lista de candidatos de Nuevos: rango Miembro y sin Admin. Se saltan los que ya tienen
 * 3+ semanas de guerra en Terna (los mismos que _purgarNuevosEstablecidos() borraría enseguida). Tope por corrida: NUEVOS_SEMBRAR_MAX_POR_CORRIDA.
 * Escribe con _aplicarImportacionNuevos() con registros vacíos y sin snapshot de depuración, solo para tags SIN fila: con registros vacíos esa
 * función borra la cuadrícula de la fila, así que nunca se le pasa un tag que ya está en la hoja.
 * dirData: filas del Directorio en formato DC (las que Paso1 ya leyó). Devuelve { candidatos, establecidos, sembrados, pendientes }.
 */
function _sembrarNuevosDesdeDirectorio_(dirData, opciones) {
  var res = { candidatos: 0, establecidos: 0, sembrados: 0, pendientes: 0 };
  if (!dirData || !dirData.length) return res;
  var ss = _getSs();
  if (!ss.getSheetByName(CFG.SHEETS.NUEVOS)) return res;

  var tMedTags_ = _medidorEmpieza_('Nuevos (siembra): leer los tags de la hoja Nuevos'); // §PF731b
  var tagsEnHoja = _obtenerTagsEnHojaNuevos(ss);
  _medidorTermina_('Nuevos (siembra): leer los tags de la hoja Nuevos', tMedTags_);
  var hoy = new Date();
  var faltan = [];
  var vistos = {};
  for (var i = 0; i < dirData.length; i++) {
    var fila = dirData[i];
    var tagReciente = _tagIngresoRecienteDeFilaDir_(fila, hoy);
    if (!tagReciente) continue;
    if (!_cuentaParaNuevos_(fila[DC.RANGO - 1], fila[DC.ADMIN - 1])) continue;
    var clave = String(tagReciente).trim().toUpperCase();
    if (!clave || vistos[clave] || tagsEnHoja[clave] === true) continue;
    vistos[clave] = true;
    faltan.push(clave);
  }
  res.candidatos = faltan.length;
  if (!faltan.length) return res;

  var tMedSem_ = _medidorEmpieza_('Nuevos (siembra): semanas de guerra en Terna'); // §PF731b
  var mapaSemanas = _construirMapaSemanasGuerraTerna();
  _medidorTermina_('Nuevos (siembra): semanas de guerra en Terna', tMedSem_, faltan.length + ' candidato(s)');
  var aSembrar = faltan.filter(function (tg) {
    return !_esEstablecidoEnTerna_(tg, mapaSemanas);
  });
  res.establecidos = faltan.length - aSembrar.length;
  if (!aSembrar.length) return res;

  var lote = aSembrar.slice(0, NUEVOS_SEMBRAR_MAX_POR_CORRIDA);
  res.pendientes = aSembrar.length - lote.length;
  if (opciones && opciones.puedeAplazar && opciones.puedeAplazar()) {
    res.aplazado = true;
    Logger.log('[Nuevos-RoyaleAPI] Siembra aplazada a la próxima tanda: ' + lote.length + ' ingreso(s) por agregar y no queda tiempo suficiente en esta.');
    return res;
  }
  var r = _aplicarImportacionNuevos(lote.map(function (tg) { return { tag: tg, registros: [] }; }), { sinSnapshot: true });
  if (!r || !r.ok) {
    Logger.log('[Nuevos-RoyaleAPI] _sembrarNuevosDesdeDirectorio_(): no se pudo escribir en «Nuevos» (' + ((r && r.error) || 'respuesta inválida') + ').');
    return res;
  }
  res.sembrados = r.filasNuevas || 0;
  Logger.log('[Nuevos-RoyaleAPI] _sembrarNuevosDesdeDirectorio_(): ' + faltan.length + ' ingreso(s) reciente(s) sin fila, ' + res.establecidos +
    ' ya establecido(s), ' + res.sembrados + ' fila(s) agregada(s)' + (res.pendientes ? ', ' + res.pendientes + ' para la próxima corrida' : '') +
    (r.errores && r.errores.length ? ', ' + r.errores.length + ' error(es) individual(es)' : '') + '.');
  return res;
}

function _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh) return;

  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return; // hoja vacía: nada que refrescar
  var numFilas = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;

  var tMedN2a_ = _medidorEmpieza_('Nuevos (columnas fijas): leer el Directorio'); // §PF630
  var dirData = _leerDirectorioFisicoComoDC(ss);
  _medidorTermina_('Nuevos (columnas fijas): leer el Directorio', tMedN2a_, dirData.length + ' fila(s)');
  var dirPorTag = {};
  for (var j = 0; j < dirData.length; j++) {
    var tg = String(dirData[j][DC.TAG - 1] || '').trim().toUpperCase();
    if (tg) dirPorTag[tg] = dirData[j];
  }

  var tMedN2b_ = _medidorEmpieza_('Nuevos (columnas fijas): leer las 9 columnas de la hoja Nuevos (' + numFilas + ' fila(s))'); // §PF630
  var tags        = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.TAG,         numFilas, 1).getValues();
  var nombres      = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NOMBRE,      numFilas, 1).getValues();
  var nomMultis     = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NOM_MULTI,   numFilas, 1).getValues();
  var clanes        = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.CLAN,        numFilas, 1).getValues();
  var niveles        = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NIVEL,       numFilas, 1).getValues();
  var copasArr        = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.COPAS,       numFilas, 1).getValues();
  var vGuerras          = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.V_GUERRA,    numFilas, 1).getValues();
  var inactividades      = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.INACTIVIDAD, numFilas, 1).getValues();
  var celulares = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.CELULAR, numFilas, 1).getValues();
  var royaleLinks = [];
  _medidorTermina_('Nuevos (columnas fijas): leer las columnas', tMedN2b_);

  for (var i = 0; i < numFilas; i++) {
    var tag = String(tags[i][0] || '').trim().toUpperCase();
    if (!tag) { royaleLinks.push([makeLink('', '')]); continue; }

    var dRow = dirPorTag[tag];
    if (dRow) {
      nombres[i][0]       = dRow[DC.NOMBRE      - 1];
      nomMultis[i][0]     = dRow[DC.NOM_MULTI    - 1];
      clanes[i][0]        = dRow[DC.CLAN         - 1];
      niveles[i][0]       = dRow[DC.NIVEL        - 1];
      copasArr[i][0]      = dRow[DC.COPAS        - 1];
      vGuerras[i][0]      = dRow[DC.V_GUERRA     - 1];
      inactividades[i][0] = dRow[DC.INACTIVIDAD  - 1];
      celulares[i][0]     = dRow[DC.CELULAR      - 1];
    }
    royaleLinks.push([makeLink('Link', 'https://royaleapi.com/player/' + cleanTag(tag) + '/')]);
  }

  var tMedN2c_ = _medidorEmpieza_('Nuevos (columnas fijas): escribir las columnas en la hoja (' + numFilas + ' fila(s))'); // §PF630
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NOMBRE,      numFilas, 1).setValues(nombres);
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NOM_MULTI,   numFilas, 1).setValues(nomMultis);
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.CLAN,        numFilas, 1).setValues(clanes);
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NIVEL,       numFilas, 1).setValues(niveles);
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.COPAS,       numFilas, 1).setValues(copasArr);
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.V_GUERRA,    numFilas, 1).setValues(vGuerras);
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.INACTIVIDAD, numFilas, 1).setValues(inactividades);
  // Formato numérico consistente con el resto del proyecto (mismo criterio
  // que ya usaba _aplicarImportacionNuevos() para estas columnas).
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NIVEL,       numFilas, 1).setNumberFormat('#,##0');
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.COPAS,       numFilas, 1).setNumberFormat('#,##0');
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.V_GUERRA,    numFilas, 1).setNumberFormat('#,##0');
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.INACTIVIDAD, numFilas, 1).setNumberFormat('#,##0');

  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.CELULAR, numFilas, 1).setValues(celulares);
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.CELULAR, numFilas, 1).setNumberFormat('### ### ### ###');
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.ROYALE_API, numFilas, 1).setRichTextValues(royaleLinks);
  _medidorTermina_('Nuevos (columnas fijas): escribir las columnas', tMedN2c_);

  Logger.log('[Nuevos-RoyaleAPI] _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas(): Nombre/Nom_Multi/Clan/Nivel/Copas/V_Guerra/Días inactivo/Celular/RoyaleAPI refrescados en ' + numFilas + ' fila(s).');
}

function _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh) return;

  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return; // hoja vacía: nada que ordenar/formatear

  // FIX (09-ago-2026): ver docblock de _refrescarColumnasFijasNuevos() más [→ Contexto_Base_Web.md §14B108]
  var tMedN3_ = _medidorEmpieza_('Nuevos (orden y formato condicional): semana actual'); // §PF630
  _actualizarSemanaActualNuevos(sh);
  _medidorTermina_('Nuevos (orden y formato condicional): semana actual', tMedN3_);
  tMedN3_ = _medidorEmpieza_('Nuevos (orden y formato condicional): reordenar las filas por clan y nombre');
  _reordenarFilasNuevosPorClanYNombre(sh);
  _medidorTermina_('Nuevos (orden y formato condicional): reordenar las filas', tMedN3_);
  tMedN3_ = _medidorEmpieza_('Nuevos (orden y formato condicional): formato condicional');
  _aplicarTodoFormatoCondicionalNuevos(sh);
  _medidorTermina_('Nuevos (orden y formato condicional): formato condicional', tMedN3_);
  tMedN3_ = _medidorEmpieza_('Nuevos (orden y formato condicional): limpiar enlaces accidentales');
  _limpiarLinksAccidentalesEnHoja(sh, NUEVOS_FILA_HEADERS);
  _medidorTermina_('Nuevos (orden y formato condicional): limpiar enlaces accidentales', tMedN3_);
  tMedN3_ = _medidorEmpieza_('Nuevos (orden y formato condicional): ajustar el filtro');
  _ajustarFiltroNuevos_(sh); // §PF581
  _medidorTermina_('Nuevos (orden y formato condicional): ajustar el filtro', tMedN3_);

  Logger.log('[Nuevos-RoyaleAPI] _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato(): semana actual/orden/formato reaplicados.');
}

// ----- Restaurar desde el CSV de depuración y su punto de control (checkpoint) -----

/**
 * _hayRestauracionNuevosPendiente() [→ Contexto_Base_Web.md §14B015]
 */
function _hayRestauracionNuevosPendiente() {
  var tags = _cargarProgresoRestaurarNuevos();
  return Array.isArray(tags) && tags.length > 0;
}

/**
 * _restaurarNuevosDesdeCsvDebug() [→ Contexto_Base_Web.md §14B111]
 */
function _restaurarNuevosDesdeCsvDebug() {
  var csvText = _loadCSVFromDrive(NOMBRE_CSV_DEBUG_NUEVOS);
  if (!csvText) { _borrarProgresoRestaurarNuevos(); return null; }
  var parsed = _parseCSV(csvText);
  if (!parsed || parsed.length < 2) { _borrarProgresoRestaurarNuevos(); return null; }

  var ss = _getSs();
  var dirData = _leerDirectorioFisicoComoDC(ss);
  var dirPorTag = {};
  for (var j = 0; j < dirData.length; j++) {
    var tg = String(dirData[j][DC.TAG - 1] || '').trim().toUpperCase();
    if (tg) dirPorTag[tg] = dirData[j];
  }
  var tz = Session.getScriptTimeZone() || 'GMT-5';

  var filas = parsed.slice(1); // Tag, Temporada, Fecha, Fecha_TS, Clan, Ataques, Fame, Barcos, ClanTag (la 9.ª es de §PF253; los CSV anteriores no la tienen)
  var porTag = {};
  var tagsDescartadosPorMembresia = {};

  // FIX (22-ago-2026): mapa de semanas construido UNA sola vez en vez de [→ Contexto_Base_Web.md §14B112]
  var mapaSemanas = _construirMapaSemanasGuerraTerna();

  for (var i = 0; i < filas.length; i++) {
    var f = filas[i];
    var tag = String(f[0] || '').trim().toUpperCase();
    if (!tag) continue;

    // Filtro de membresía -- "que siguen en el clan" (mismo criterio que
    // _purgarNuevosExpulsados()).
    var dRow = dirPorTag[tag];
    var sigueActivoEnTerna = dRow &&
      String(dRow[DC.ESTADO - 1]) === 'Activo' &&
      CFG.TERNA_TAGS.indexOf(String(dRow[DC.CLAN_TAG - 1])) >= 0;
    if (!sigueActivoEnTerna) { tagsDescartadosPorMembresia[tag] = true; continue; }

    // Filtro de "ya establecido" -- mismo criterio que _purgarNuevosEstablecidos().
    if (_esEstablecidoEnTerna_(tag, mapaSemanas)) continue;

    // Fecha_TS (numérico, epoch ms) -- ver docblock de esta función. [→ Contexto_Base_Web.md §14B113]
    var fechaTs = Number(f[3]);
    if (!fechaTs) continue; // fila "placeholder" (tag sin registros) o Fecha_TS ausente (CSV de antes de este fix)

    // Domingo (guardado en Fecha_TS) -> Lunes (formato crudo que espera
    // _parseFechaISONuevos(), que le vuelve a restar 1 día).
    var fechaDomingo = new Date(fechaTs);
    fechaDomingo.setDate(fechaDomingo.getDate() + 1);
    var fechaCruda = Utilities.formatDate(fechaDomingo, tz, 'yyyy-MM-dd');

    if (!porTag[tag]) porTag[tag] = [];
    porTag[tag].push({
      temporada: f[1] || '',
      fecha: fechaCruda,
      clan: f[4] || '',
      ataques: Number(f[5]) || 0,
      fame: Number(f[6]) || 0,
      barcos: Number(f[7]) || 0,
      clanTag: String(f[8] || '').trim().toUpperCase() // §PF253: vacío en los CSV anteriores
    });
  }

  var candidatosPayload = [];
  for (var t in porTag) {
    candidatosPayload.push({ tag: t, registros: porTag[t] });
  }

  var totalDescartados = Object.keys(tagsDescartadosPorMembresia).length;
  if (totalDescartados > 0) {
    Logger.log('[Nuevos-Restaurar] ' + totalDescartados + ' Tag(s) del respaldo NO se restauraron ' +
      'por ya no ser miembros Activos de un clan Terna: ' + Object.keys(tagsDescartadosPorMembresia).join(', ') + '.');
  }
  if (!candidatosPayload.length) {
    Logger.log('[Nuevos-Restaurar] Nada que restaurar desde ' + NOMBRE_CSV_DEBUG_NUEVOS +
      ' (vacío, o ningún Tag califica tras el filtro de membresía/semanas).');
    _borrarProgresoRestaurarNuevos();
    return null;
  }

  // --- Descartar del payload los Tags que un intento anterior YA restauró
  //     (checkpoint) -- ver docblock de esta función.
  var tagsYaRestaurados = _cargarProgresoRestaurarNuevos() || [];
  var yaRestauradoSet = {};
  for (var k = 0; k < tagsYaRestaurados.length; k++) yaRestauradoSet[tagsYaRestaurados[k]] = true;

  var candidatosPendientes = candidatosPayload.filter(function (c) {
    return !yaRestauradoSet.hasOwnProperty(c.tag);
  });

  if (!candidatosPendientes.length) {
    // Todo lo que califica del respaldo ya se restauró en un intento
    // anterior -- checkpoint cumplido, se limpia.
    Logger.log('[Nuevos-Restaurar] Los ' + candidatosPayload.length +
      ' candidato(s) que califican del respaldo ya estaban restaurados (checkpoint). Nada pendiente.');
    _borrarProgresoRestaurarNuevos();
    return { ok: true, procesados: 0, filasNuevas: 0, filasEliminadas: 0, errores: [], completo: true, pendientes: 0 };
  }

  Logger.log('[Nuevos-Restaurar] ' + candidatosPendientes.length + ' candidato(s) pendiente(s) de restaurar desde ' +
    NOMBRE_CSV_DEBUG_NUEVOS + (tagsYaRestaurados.length ? ' (' + tagsYaRestaurados.length + ' ya restaurado(s) en un intento anterior).' : '.'));

  // --- Procesar en sub-lotes acotados por tiempo, guardando checkpoint [→ Contexto_Base_Web.md §14B114]
  var inicio = Date.now();
  var totalProcesados = 0, totalFilasNuevas = 0, totalFilasEliminadas = 0;
  var erroresAcumulados = [];
  var indice = 0;
  var seAgotoElPresupuesto = false;
  var msSubLoteAnterior = 0; // PF311 parte A: duración del sub-lote anterior (0 = todavía no hubo ninguno)

  while (indice < candidatosPendientes.length) {
    // PF311 parte A: además del presupuesto propio, se mira cuánto le queda a la ejecución. Un sub-lote nuevo solo empieza si le alcanza el tiempo
    // (1,5 veces lo que tardó el anterior, o 60 s si es el primero) más 45 s para cerrar el paso; si no, lo que falta queda para la continuación.
    var msNecesariosSubLote = _msNecesariosSubLoteNuevos_(msSubLoteAnterior);
    if ((Date.now() - inicio) > NUEVOS_RESTORE_PRESUPUESTO_MS || _msRestantesDeEjecucion_() < msNecesariosSubLote) {
      seAgotoElPresupuesto = true;
      break;
    }

    var subLote = candidatosPendientes.slice(indice, indice + NUEVOS_RESTORE_LOTE_MAX);
    var tSubLote = Date.now();
    var resultadoSubLote = _aplicarImportacionNuevos(subLote);
    msSubLoteAnterior = Date.now() - tSubLote;
    Logger.log('[Nuevos-Restaurar] Sub-lote de ' + subLote.length + ' candidato(s) terminado en ' + Math.round(msSubLoteAnterior / 1000) + ' s (' +
      Math.min(indice + subLote.length, candidatosPendientes.length) + ' de ' + candidatosPendientes.length + ' pendientes de esta corrida).');

    if (resultadoSubLote && resultadoSubLote.ok) {
      totalProcesados += resultadoSubLote.procesados || 0;
      totalFilasNuevas += resultadoSubLote.filasNuevas || 0;
      totalFilasEliminadas += resultadoSubLote.filasEliminadas || 0;
      if (resultadoSubLote.errores && resultadoSubLote.errores.length) {
        erroresAcumulados = erroresAcumulados.concat(resultadoSubLote.errores);
      }
      // Sub-lote aplicado con éxito -- sus Tags pasan a "ya restaurados", [→ Contexto_Base_Web.md §14B115]
      for (var s = 0; s < subLote.length; s++) tagsYaRestaurados.push(subLote[s].tag);
    } else {
      Logger.log('[Nuevos-Restaurar] Sub-lote (' + subLote.length + ' candidato(s)) falló: ' +
        (resultadoSubLote && resultadoSubLote.error || 'respuesta inválida de _aplicarImportacionNuevos()') +
        ' -- se reintentará en la próxima corrida (no se marca como restaurado).');
    }

    indice += NUEVOS_RESTORE_LOTE_MAX;
    _guardarProgresoRestaurarNuevos(tagsYaRestaurados);
  }

  // pendientesReales: cuántos Tags del payload total (que califican por [→ Contexto_Base_Web.md §14B116]
  var pendientesReales = candidatosPayload.length - tagsYaRestaurados.length;
  if (pendientesReales < 0) pendientesReales = 0;

  if (pendientesReales === 0) {
    Logger.log('[Nuevos-Restaurar] Restauración completa: ' + tagsYaRestaurados.length + ' candidato(s) en total.');
    _borrarProgresoRestaurarNuevos();
  } else {
    Logger.log('[Nuevos-Restaurar] Presupuesto de tiempo (' + (NUEVOS_RESTORE_PRESUPUESTO_MS / 1000) +
      's) alcanzado -- ' + tagsYaRestaurados.length + ' candidato(s) restaurado(s) hasta ahora, ' +
      pendientesReales + ' pendiente(s) para la próxima corrida.');
  }

  return {
    ok: true,
    procesados: totalProcesados,
    filasNuevas: totalFilasNuevas,
    filasEliminadas: totalFilasEliminadas,
    errores: erroresAcumulados,
    completo: pendientesReales === 0,
    pendientes: pendientesReales
  };
}

/**
 * _msNecesariosSubLoteNuevos_(msSubLoteAnterior) (§PF604, 1-dic-2026; pura)
 * Tiempo de ejecución que debe quedar para empezar un sub-lote de la restauración de «Nuevos»: 1,5 veces lo que tardó el anterior, con un piso de NUEVOS_RESTORE_SUBLOTE_MIN_MS, más 45 s para cerrar el paso. El 30-nov el piso era de 60 s: con la hoja recién recreada (tras Demoler) quedaban 159 s, el primer sub-lote de 5 candidatos pasó de ese tiempo (en una corrida normal tarda 68 a 74 s) y _continuarRunAll terminó «En tiempo de espera» sin cerrar el paso. Con el piso de 150 s ese sub-lote no empieza si quedan menos de 195 s y se hace en la tanda siguiente, donde el paso arranca con la tanda casi entera.
 */
function _msNecesariosSubLoteNuevos_(msSubLoteAnterior) {
  return Math.max(Math.round((Number(msSubLoteAnterior) || 0) * 1.5), NUEVOS_RESTORE_SUBLOTE_MIN_MS) + 45000;
}

/**
 * _cargarProgresoRestaurarNuevos() [→ Contexto_Base_Web.md §14B013]
 */
function _cargarProgresoRestaurarNuevos() {
  try {
    var folder = DriveApp.getFolderById(DRIVE_FOLDER_ID_OTROS);
    var files = folder.getFilesByName(NUEVOS_RESTORE_PROGRESS_FILE);
    if (!files.hasNext()) return null;
    var file = files.next();
    var parsed = JSON.parse(file.getBlob().getDataAsString('UTF-8'));
    if (!parsed || !parsed._ts) return null;

    var edadMs = Date.now() - Number(parsed._ts);
    if (edadMs > NUEVOS_RESTORE_PROGRESO_MAX_EDAD_MS) {
      Logger.log('[Nuevos-Restaurar] Checkpoint de restauración en Drive tiene ' + Math.round(edadMs / 60000) +
        ' min -- se descarta como resto de un intento abandonado, se reinicia desde cero.');
      file.setTrashed(true);
      return null;
    }
    return Array.isArray(parsed.tags) ? parsed.tags : null;
  } catch (e) {
    Logger.log('[Nuevos-Restaurar] Error cargando progreso de restauración desde Drive: ' + e.message);
    return null;
  }
}

/**
 * _guardarProgresoRestaurarNuevos(tagsYaRestaurados) [→ Contexto_Base_Web.md §14B012]
 */
function _guardarProgresoRestaurarNuevos(tagsYaRestaurados) {
  try {
    var folder = DriveApp.getFolderById(DRIVE_FOLDER_ID_OTROS);
    var content = JSON.stringify({ _ts: Date.now(), tags: tagsYaRestaurados || [] });
    _guardarArchivoProgresoVerificado_(folder, NUEVOS_RESTORE_PROGRESS_FILE, content); // PF291
  } catch (e) {
    Logger.log('[Nuevos-Restaurar] Error guardando progreso de restauración en Drive: ' + e.message);
  }
}

/**
 * _borrarProgresoRestaurarNuevos() [→ Contexto_Base_Web.md §14B014]
 */
function _borrarProgresoRestaurarNuevos() {
  try {
    var folder = DriveApp.getFolderById(DRIVE_FOLDER_ID_OTROS);
    var files = folder.getFilesByName(NUEVOS_RESTORE_PROGRESS_FILE);
    while (files.hasNext()) files.next().setTrashed(true);
  } catch (e) {
    Logger.log('[Nuevos-Restaurar] Error borrando progreso de restauración en Drive: ' + e.message);
  }
}

// ----- Purga y renumeración -----

/**
 * _purgarNuevosEstablecidos(sh) [→ Contexto_Base_Web.md §14B096]
 */
function _purgarNuevosEstablecidos(sh) {
  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return 0;
  var numFilas = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;
  var tags = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.TAG, numFilas, 1).getValues();

  // FIX (22-ago-2026): mapa de semanas construido UNA sola vez (una sola [→ Contexto_Base_Web.md §14B097]
  var mapaSemanas = _construirMapaSemanasGuerraTerna();

  var filasABorrar = [];
  var tagsPurgados = [];
  for (var i = 0; i < numFilas; i++) {
    var tag = String(tags[i][0] || '').trim();
    if (!tag) continue;
    if (_esEstablecidoEnTerna_(tag, mapaSemanas)) {
      filasABorrar.push(NUEVOS_FILA_DATOS_INICIO + i);
      tagsPurgados.push(tag);
    }
  }
  if (filasABorrar.length === 0) return 0;

  // Borrar de abajo hacia arriba: borrar una fila de arriba primero [→ Contexto_Base_Web.md §14B098]
  for (var b = filasABorrar.length - 1; b >= 0; b--) {
    sh.deleteRow(filasABorrar[b]);
  }

  Logger.log('[Nuevos] _purgarNuevosEstablecidos(): ' + filasABorrar.length +
    ' candidato(s) purgado(s) por alcanzar ' + SEMANAS_MIN_PARA_PURGAR_DEBUG_NUEVOS +
    '+ semanas de guerra real en un clan Terna (no necesariamente el mismo clan): ' +
    tagsPurgados.join(', ') + '.');
  return filasABorrar.length;
}

/**
 * _purgarNuevosExpulsados(sh, dirPorTag) [→ Contexto_Base_Web.md §14B099]
 */
function _purgarNuevosExpulsados(sh, dirPorTag) {
  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return 0;
  var numFilas = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;
  var tags = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.TAG, numFilas, 1).getValues();

  var filasABorrar = [];
  var tagsPurgados = [];
  for (var i = 0; i < numFilas; i++) {
    var tag = String(tags[i][0] || '').trim().toUpperCase();
    if (!tag) continue;
    var dRow = dirPorTag[tag];
    var sigueActivoEnTerna = dRow &&
      String(dRow[DC.ESTADO - 1]) === 'Activo' &&
      CFG.TERNA_TAGS.indexOf(String(dRow[DC.CLAN_TAG - 1])) >= 0;
    if (!sigueActivoEnTerna) {
      filasABorrar.push(NUEVOS_FILA_DATOS_INICIO + i);
      tagsPurgados.push(tag);
    }
  }
  if (filasABorrar.length === 0) return 0;

  // Borrar de abajo hacia arriba: borrar una fila de arriba primero [→ Contexto_Base_Web.md §14B100]
  for (var b = filasABorrar.length - 1; b >= 0; b--) {
    sh.deleteRow(filasABorrar[b]);
  }

  Logger.log('[Nuevos] _purgarNuevosExpulsados(): ' + filasABorrar.length +
    ' candidato(s) purgado(s) por ya no ser miembro Activo de ningún clan Terna ' +
    '(expulsado/retirado): ' + tagsPurgados.join(', ') + '.');

  // FIX (20-ago-2026, pedido usuario): si la purga deja la hoja en 0 filas [→ Contexto_Base_Web.md §14B101]
  var filasRestantes = sh.getLastRow() - NUEVOS_FILA_DATOS_INICIO + 1;
  if (filasRestantes <= 0) {
    Logger.log('[Nuevos] AVISO: tras la purga de arriba, "Nuevos" quedó SIN ningún candidato ' +
      '(0 filas de datos). Es el comportamiento esperado si se purgó a TODOS los candidatos ' +
      'existentes (revisar la lista de arriba) — si en cambio esperabas ver candidatos que no ' +
      'están en esa lista, el problema está en otro punto (ej. _aplicarImportacionNuevos() no los ' +
      'escribió, o el userscript de Tampermonkey no envió datos en esta corrida).');
  }

  return filasABorrar.length;
}

/**
 * _renumerarNuevos(sh) [→ Contexto_Base_Web.md §14B109]
 */
function _renumerarNuevos(sh) {
  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return;
  var numFilas = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;
  var numCol = [];
  for (var n = 0; n < numFilas; n++) numCol.push([n + 1]);
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NUM, numFilas, 1).setValues(numCol);
}

/**
 * _construirMapaSemanasGuerraTerna() [→ Contexto_Base_Web.md §14B064]
 */
function _construirMapaSemanasGuerraTerna() {
  var mapa = {};
  var ss = _getSs();
  var nombresTerna = _getNombresClanesTernaOrdenados();

  var semanasPorTag = {}; // TAG -> { 'temporada-semana': true, ... }

  // 1) Hoja Guerra (fuente de siempre).
  var sh = ss.getSheetByName(CFG.SHEETS.GUERRA);
  if (sh && sh.getLastRow() >= 2) {
    var lastRow = sh.getLastRow();
    var data = sh.getRange(2, 1, lastRow - 1, GUERRA_TOTAL_COLS).getValues();
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var tg = String(r[GC.TAG - 1] || '').trim().toUpperCase();
      if (!tg) continue;

      var clanNombre = String(r[GC.CLAN - 1] || '').trim();
      if (nombresTerna.indexOf(clanNombre) < 0) continue;

      var ataques = Number(r[GC.ATAQUES_SEM - 1]) || 0;
      if (ataques <= 0) continue;

      var clave = String(r[GC.TEMPORADA - 1]) + '-' + String(r[GC.SEMANA - 1]);
      if (!semanasPorTag[tg]) semanasPorTag[tg] = {};
      semanasPorTag[tg][clave] = true;
    }
  }

  // 2) §PF579 (24-nov-2026, pedido de la usuaria): también Backup_Guerra.csv, por si la hoja Guerra todavía no se actualizó o le faltan filas. Se unen las semanas de las dos fuentes (una semana cuenta una sola vez aunque salga en las dos).
  var semanasCsv = _semanasGuerraTernaDesdeCsv_(nombresTerna);
  for (var tgC in semanasCsv) {
    if (!semanasPorTag[tgC]) semanasPorTag[tgC] = {};
    for (var claveC in semanasCsv[tgC]) semanasPorTag[tgC][claveC] = true;
  }

  for (var tag in semanasPorTag) {
    mapa[tag] = Object.keys(semanasPorTag[tag]).length;
  }
  // §PF580: solo se guarda en CacheService un mapa armado con el CSV bien leído (la caché en memoria solo se llena en ese caso).
  if (_CACHE_SEMANAS_CSV_ && _CACHE_SEMANAS_CSV_.datos === semanasCsv) _guardarEstablecidosEnCache_(mapa);
  return mapa;
}

/**
 * _obtenerEstablecidosTerna_() (§PF580, 24-nov-2026; sin probar en Apps Script real)
 * Devuelve { tags: { TAG: true }, desdeCache: bool } con los jugadores «ya establecidos» (_esEstablecidoEnTerna_()). Lee CacheService (hasta 10 minutos) y,
 * si no hay nada guardado o no se puede leer, arma el mapa de semanas (que vuelve a llenar la caché). Es solo para consultas que no borran filas: con un
 * dato atrasado, lo peor es ofrecer o visitar a alguien que acaba de volverse establecido, y la purga lo retira después.
 */
function _obtenerEstablecidosTerna_() {
  try {
    var crudo = CacheService.getScriptCache().get(NUEVOS_ESTABLECIDOS_CACHE_KEY);
    var lista = crudo ? JSON.parse(crudo) : null;
    if (Array.isArray(lista)) {
      var guardados = {};
      for (var i = 0; i < lista.length; i++) guardados[lista[i]] = true;
      return { tags: guardados, desdeCache: true };
    }
  } catch (eCache) { /* sin caché: se calcula */ }
  var mapa = _construirMapaSemanasGuerraTerna();
  var tags = {};
  for (var tag in mapa) {
    if (_esEstablecidoEnTerna_(tag, mapa)) tags[tag] = true;
  }
  return { tags: tags, desdeCache: false };
}

// §PF580: guarda en CacheService solo los tags establecidos del mapa de semanas; ante cualquier fallo no hace nada.
function _guardarEstablecidosEnCache_(mapa) {
  try {
    var lista = Object.keys(mapa).filter(function (tg) { return _esEstablecidoEnTerna_(tg, mapa); });
    var json = JSON.stringify(lista);
    if (json.length > 90000) return; // tope de CacheService: 100 KB por valor
    CacheService.getScriptCache().put(NUEVOS_ESTABLECIDOS_CACHE_KEY, json, NUEVOS_ESTABLECIDOS_CACHE_TTL_SEG);
  } catch (e) { /* sin caché: no pasa nada */ }
}

// §PF579: caché de las semanas leídas de Backup_Guerra.csv dentro de una misma ejecución (la purga, la siembra y la lista piden el mapa una tras otra; leer y analizar el CSV cada vez sería lento). Vence a los 2 minutos.
var _CACHE_SEMANAS_CSV_ = null;
var CACHE_SEMANAS_CSV_TTL_MS = 120000;

/**
 * _semanasGuerraTernaDesdeCsv_(nombresTerna) (§PF579, 24-nov-2026; sin probar en Apps Script real)
 * Lee Backup_Guerra.csv (mismo formato de columnas que la hoja Guerra) y devuelve { TAG: { 'temporada-semana': true } } con las semanas en que el
 * jugador hizo al menos un ataque (AtaquesHoy o AtaquesSemana mayor que 0) en un clan Terna. El clan se identifica por su Tag (ClanTag); solo si la
 * fila no lo trae (filas viejas, anteriores al 7-nov-2026) se compara el nombre. Si el archivo no existe o no se puede leer devuelve {} y deja un aviso
 * en el registro: el mapa sigue saliendo de la hoja Guerra. Usa una caché de 2 minutos.
 */
function _semanasGuerraTernaDesdeCsv_(nombresTerna) {
  var ahora = Date.now();
  if (_CACHE_SEMANAS_CSV_ && (ahora - _CACHE_SEMANAS_CSV_.ts) < CACHE_SEMANAS_CSV_TTL_MS) return _CACHE_SEMANAS_CSV_.datos;
  var out = {};
  var leyoBien = false; // si la lectura falla, el resultado vacío NO se guarda en la caché (un fallo pasajero no debe durar 2 minutos)
  try {
    var texto = _loadCSVFromDrive('Backup_Guerra.csv');
    var filas = texto ? _parseCSV(texto) : null;
    if (filas && filas.length >= 2) {
      for (var i = 1; i < filas.length; i++) {
        var f = filas[i];
        var tg = String(f[GC.TAG - 1] || '').trim().toUpperCase();
        if (!tg) continue;
        var tagClan = String(f[GC.CLAN_TAG - 1] || '').trim().toUpperCase();
        var esTerna = tagClan
          ? (CFG.TERNA_TAGS.indexOf(tagClan) >= 0)
          : (nombresTerna.indexOf(String(f[GC.CLAN - 1] || '').trim()) >= 0); // clan-por-nombre-ok: filas anteriores al 7-nov-2026 sin ClanTag
        if (!esTerna) continue;
        if ((Number(f[GC.ATAQUES_HOY - 1]) || 0) <= 0 && (Number(f[GC.ATAQUES_SEM - 1]) || 0) <= 0) continue;
        var temporada = String(f[GC.TEMPORADA - 1] || '').trim();
        var semana = String(f[GC.SEMANA - 1] || '').trim();
        if (!temporada || !semana) continue;
        if (!out[tg]) out[tg] = {};
        out[tg][temporada + '-' + semana] = true;
      }
      leyoBien = true;
    }
  } catch (e) {
    Logger.log('[Nuevos-RoyaleAPI] AVISO: no se pudo leer Backup_Guerra.csv para contar semanas (' + (e.message || e) + '). Se usa solo la hoja Guerra.');
    out = {};
  }
  if (leyoBien) _CACHE_SEMANAS_CSV_ = { ts: Date.now(), datos: out };
  return out;
}

/**
 * _esEstablecidoEnTerna_(tag, mapaSemanas) (§PF578, 24-nov-2026; sin probar en Apps Script real)
 * ÚNICA regla de «ya establecido» para la hoja «Nuevos»: true si el tag acumula SEMANAS_MIN_PARA_PURGAR_DEBUG_NUEVOS (3) o más semanas de guerra con al
 * menos un ataque en un clan Terna (semanas distintas, seguidas o no, con la semana en curso). La usan la purga, la siembra, la lista de candidatos del
 * botón de Tampermonkey, el filtro de _importarNuevosYPerfiles_ y la depuración del CSV. Antes la lista de candidatos usaba otra regla (las 3 últimas
 * semanas cerradas con ataques y fame; _tagTieneParticipacionEstablecidaEnTerna()) y podía ofrecer a quien la purga acababa de borrar.
 * mapaSemanas: el de _construirMapaSemanasGuerraTerna() (se arma una vez por corrida).
 */
function _esEstablecidoEnTerna_(tag, mapaSemanas) {
  return _contarSemanasGuerraTerna(tag, mapaSemanas) >= SEMANAS_MIN_PARA_PURGAR_DEBUG_NUEVOS;
}

/**
 * _contarSemanasGuerraTerna(tag, mapaPrecomputado) [→ Contexto_Base_Web.md §14B066]
 */
function _contarSemanasGuerraTerna(tag, mapaPrecomputado) {
  var tagNorm = String(tag || '').trim().toUpperCase();
  if (!tagNorm) return 0;

  if (mapaPrecomputado) return mapaPrecomputado[tagNorm] || 0;

  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.GUERRA);
  if (!sh || sh.getLastRow() < 2) return 0;

  var nombresTerna = _getNombresClanesTernaOrdenados();
  var lastRow = sh.getLastRow();
  var data = sh.getRange(2, 1, lastRow - 1, GUERRA_TOTAL_COLS).getValues();

  var semanas = {};
  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    var tg = String(r[GC.TAG - 1] || '').trim().toUpperCase();
    if (tg !== tagNorm) continue;

    var clanNombre = String(r[GC.CLAN - 1] || '').trim();
    if (nombresTerna.indexOf(clanNombre) < 0) continue;

    var ataques = Number(r[GC.ATAQUES_SEM - 1]) || 0;
    if (ataques <= 0) continue;

    var clave = String(r[GC.TEMPORADA - 1]) + '-' + String(r[GC.SEMANA - 1]);
    semanas[clave] = true;
  }
  return Object.keys(semanas).length;
}

// ----- Orden y formato de la hoja -----

/**
 * _ajustarFiltroNuevos_(sh) (§PF581, 24-nov-2026; sin probar en Apps Script real)
 * Deja el filtro nativo de «Nuevos» desde la fila de encabezados hasta la última fila y columna con datos. Antes el filtro solo se creaba si faltaba, y las
 * filas agregadas después quedaban debajo de él (no se filtraban ni se ordenaban). Si el filtro ya cubre todo, no hace nada; si no, lo recrea y repone los
 * criterios que tuviera cada columna. Un fallo solo se anota en el registro. Devuelve true solo si creó o recreó el filtro.
 */
function _ajustarFiltroNuevos_(sh) {
  try {
    var lastCol = sh.getLastColumn();
    var ultimaFila = Math.min(Math.max(sh.getLastRow(), NUEVOS_FILA_DATOS_INICIO), sh.getMaxRows());
    if (lastCol < 1 || ultimaFila < NUEVOS_FILA_HEADERS) return false;
    var filtro = sh.getFilter();
    var criterios = [];
    if (filtro) {
      var rango = filtro.getRange();
      if (rango.getRow() === NUEVOS_FILA_HEADERS && rango.getColumn() === 1 &&
          rango.getLastRow() >= ultimaFila && rango.getLastColumn() >= lastCol) return false;
      for (var c = rango.getColumn(); c <= rango.getLastColumn(); c++) {
        var criterio = filtro.getColumnFilterCriteria(c);
        if (criterio) criterios.push({ col: c, criterio: criterio });
      }
      filtro.remove();
    }
    var nuevo = sh.getRange(NUEVOS_FILA_HEADERS, 1, ultimaFila - NUEVOS_FILA_HEADERS + 1, lastCol).createFilter();
    for (var i = 0; i < criterios.length; i++) {
      if (criterios[i].col <= lastCol) nuevo.setColumnFilterCriteria(criterios[i].col, criterios[i].criterio);
    }
    Logger.log('[Filtros] Nuevos: filtro ajustado hasta la fila ' + ultimaFila + ' y la columna ' + lastCol + '.');
    return true;
  } catch (e) {
    Logger.log('[Filtros] No se pudo ajustar el filtro de Nuevos: ' + (e.message || e));
    return false;
  }
}

/**
 * _reordenarFilasNuevosPorClanYNombre(sh) [→ Contexto_Base_Web.md §14B110]
 */
function _reordenarFilasNuevosPorClanYNombre(sh) {
  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return;
  var lastCol = sh.getLastColumn();
  var numFilas = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;
  if (numFilas < 2) return;

  var rango = sh.getRange(NUEVOS_FILA_DATOS_INICIO, 1, numFilas, lastCol);
  var valores = rango.getValues();
  var royaleLinks = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.ROYALE_API, numFilas, 1).getRichTextValues();

  var ordenClan = _getOrdenClanHoja(sh.getParent());

  var indices = valores.map(function (_, i) { return i; });
  indices.sort(function (a, b) {
    var clanA = String(valores[a][NC.CLAN - 1] || '').trim().toLowerCase();
    var clanB = String(valores[b][NC.CLAN - 1] || '').trim().toLowerCase();
    var ordA = (clanA && ordenClan[clanA] !== undefined) ? ordenClan[clanA] : 999;
    var ordB = (clanB && ordenClan[clanB] !== undefined) ? ordenClan[clanB] : 999;
    if (ordA !== ordB) return ordA - ordB;

    var nomA = String(valores[a][NC.NOM_MULTI - 1] || valores[a][NC.NOMBRE - 1] || '').trim().toLowerCase();
    var nomB = String(valores[b][NC.NOM_MULTI - 1] || valores[b][NC.NOMBRE - 1] || '').trim().toLowerCase();
    return nomA.localeCompare(nomB, 'es');
  });

  var yaOrdenado = indices.every(function (v, i) { return v === i; });
  if (yaOrdenado) return;

  var valoresOrdenados = indices.map(function (i) { return valores[i]; });
  var linksOrdenados    = indices.map(function (i) { return [royaleLinks[i][0]]; });

  rango.setValues(valoresOrdenados);
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.ROYALE_API, numFilas, 1).setRichTextValues(linksOrdenados);

  var numCol = [];
  for (var n = 0; n < numFilas; n++) numCol.push([n + 1]);
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NUM, numFilas, 1).setValues(numCol);

  Logger.log('[Nuevos-RoyaleAPI] Filas reordenadas por Clan -> Nombre (' + numFilas + ' fila(s)).');
}

/**
 * _aplicarTodoFormatoCondicionalNuevos(sh) [→ Contexto_Base_Web.md §14B057]
 */
function _aplicarTodoFormatoCondicionalNuevos(sh) {
  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return;
  var numFilas = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;
  var rules = [];
  rules = rules.concat(_construirReglasSemanaActualNuevos(sh, numFilas));
  rules = rules.concat(_construirReglasClanesNuevos(sh, numFilas));
  _tryCondFmt(sh, rules);
}

/**
 * _construirReglasSemanaActualNuevos(sh, numFilas) [→ Contexto_Base_Web.md §14B065]
 */
function _construirReglasSemanaActualNuevos(sh, numFilas) {
  var rules = [];
  var colClanL = colLetter(NC.CLAN);
  var fila0 = NUEVOS_FILA_DATOS_INICIO;

  var ctx = _getCtx();
  var vigente = _getDiaActualYSeccionVigente(ctx);
  if (!vigente) return rules;

  var minG = _buildMinGSwitchFormula(colClanL);

  for (var d = 0; d < 4; d++) {
    if (d > vigente.diaActual) continue; // dia futuro: sin regla, queda "tal cual"

    var colAta = COL_INICIO_SEMANA_ACTUAL_NUEVOS + OFFSEM.ATA + d;
    var colPun = COL_INICIO_SEMANA_ACTUAL_NUEVOS + OFFSEM.PUN + d;
    var colBar = COL_INICIO_SEMANA_ACTUAL_NUEVOS + OFFSEM.BAR + d;
    var rangoAta = sh.getRange(fila0, colAta, numFilas, 1);
    var rangoPun = sh.getRange(fila0, colPun, numFilas, 1);
    var rangoBar = sh.getRange(fila0, colBar, numFilas, 1);
    var lA = colLetter(colAta);
    var lP = colLetter(colPun);
    var lB = colLetter(colBar);

    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($'+lA+fila0+'<>"", $'+lA+fila0+'=4)').setBackground(CFG.COLORES.ATAQUE_4).setRanges([rangoAta]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($'+lA+fila0+'<>"", $'+lA+fila0+'>=1, $'+lA+fila0+'<=3)').setBackground(CFG.COLORES.ATAQUE_1_3).setRanges([rangoAta]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($'+lA+fila0+'<>"", $'+lA+fila0+'=0)').setBackground(CFG.COLORES.ATAQUE_0).setRanges([rangoAta]).build());

    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($'+lP+fila0+'<>"", $'+lP+fila0+'=0)').setBackground(CFG.COLORES.PUNTAJE_DIARIO_BG).setRanges([rangoPun]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($'+lP+fila0+'<>"", $'+lP+fila0+'>=1, $'+lP+fila0+'<1600)').setBackground(CFG.COLORES.PUNTAJE_BAJO_BG).setRanges([rangoPun]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($'+lP+fila0+'<>"", $'+lP+fila0+'>=1600, $'+lP+fila0+'<'+minG+')').setBackground(CFG.COLORES.PUNTAJE_MEDIO_BG).setRanges([rangoPun]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($'+lP+fila0+'<>"", $'+lP+fila0+'>='+minG+')').setBackground(CFG.COLORES.CUMPLE_MING_BG).setFontColor(CFG.COLORES.CUMPLE_MING_FG).setBold(true).setRanges([rangoPun]).build());

    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($'+lB+fila0+'<>"", $'+lB+fila0+'>0)').setBackground(CFG.COLORES.BARCO_POS).setRanges([rangoBar]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($'+lB+fila0+'<>"", $'+lB+fila0+'=0)').setBackground(CFG.COLORES.BARCO_CERO_BG).setRanges([rangoBar]).build());
  }

  return rules;
}

/**
 * _construirReglasClanesNuevos(sh, numFilas) [→ Contexto_Base_Web.md §14B036]
 */
function _construirReglasClanesNuevos(sh, numFilas) {
  var nombresClanes = _getNombresClanesTernaOrdenados();
  if (!nombresClanes.length) return [];
  var totalCols = Math.max(sh.getLastColumn(), COL_INICIO_GRID_NUEVOS + GRID_WIDTH_NUEVOS - 1);
  var dataRange = sh.getRange(NUEVOS_FILA_DATOS_INICIO, 1, numFilas, totalCols);
  var colClan   = colLetter(NC.CLAN);
  var rules = [];
  for (var i = 0; i < nombresClanes.length; i++) {
    var nombreClan = String(nombresClanes[i] || '').trim();
    if (!nombreClan) continue;
    var color = PASTEL_CLANES_NUEVOS_[i % PASTEL_CLANES_NUEVOS_.length];
    var nombreEscapado = nombreClan.replace(/"/g, '""'); // por si algún nombre trajera comillas
    rules.push(
      SpreadsheetApp.newConditionalFormatRule()
        .whenFormulaSatisfied('=$' + colClan + NUEVOS_FILA_DATOS_INICIO + '="' + nombreEscapado + '"')
        .setBackground(color)
        .setRanges([dataRange])
        .build()
    );
  }
  return rules;
}

/**
 * _actualizarFormatoGridNuevos(sh) [→ Contexto_Base_Web.md §14B037]
 */
function _actualizarFormatoGridNuevos(sh) {
  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return;
  var numFilas = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;

  var bloques = _leerBloquesFechaNuevos(sh);
  if (bloques.length === 0) return;

  var a1Ataques = [], a1Fame = [], a1Barcos = [];
  for (var i = 0; i < bloques.length; i++) {
    var col = bloques[i].col;
    a1Ataques.push(sh.getRange(NUEVOS_FILA_DATOS_INICIO, col + OFFN.ATAQUES, numFilas, 1).getA1Notation());
    a1Fame.push(sh.getRange(NUEVOS_FILA_DATOS_INICIO, col + OFFN.FAME, numFilas, 1).getA1Notation());
    a1Barcos.push(sh.getRange(NUEVOS_FILA_DATOS_INICIO, col + OFFN.BARCOS, numFilas, 1).getA1Notation());
  }

  sh.getRangeList(a1Ataques).setNumberFormat('#,##0');
  sh.getRangeList(a1Fame).setNumberFormat('#,##0');
  sh.getRangeList(a1Barcos).setNumberFormat('#,##0');
}

/**
 * _formatearBloqueFechaNuevos(sh, col, fecha) [→ Contexto_Base_Web.md §14B067]
 */
function _formatearBloqueFechaNuevos(sh, col, fecha) {
  sh.getRange(NUEVOS_FILA_FECHAS, col, 1, GRID_BLOQUE_ANCHO_NUEVOS).merge()
    .setValue(fecha)
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  var bloqueHeaders = ['Clan', 'Ataques', 'Fame', 'Barcos'];
  sh.getRange(NUEVOS_FILA_HEADERS, col, 1, GRID_BLOQUE_ANCHO_NUEVOS).setValues([bloqueHeaders])
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center');

  var COLOR_BORDE_HEADER = '#ffffff';
  sh.getRange(1, col, NUEVOS_FILA_HEADERS, GRID_BLOQUE_ANCHO_NUEVOS)
    .setBorder(true, true, true, true, true, true,
               COLOR_BORDE_HEADER, SpreadsheetApp.BorderStyle.SOLID);
}

/**
 * _reajustarTituloGridNuevos(sh) [→ Contexto_Base_Web.md §14B102]
 */
function _reajustarTituloGridNuevos(sh) {
  var totalColsGrid = sh.getLastColumn() - COL_INICIO_GRID_NUEVOS + 1;
  if (totalColsGrid < 1) return;

  var numBloques = Math.round(totalColsGrid / GRID_BLOQUE_ANCHO_NUEVOS);
  sh.getRange(1, COL_INICIO_GRID_NUEVOS, 1, totalColsGrid).merge()
    .setValue('Historial RoyaleAPI (últimas ' + numBloques + ' fechas)')
    .setBackground(CFG.COLORES.HEADER_BG)
    .setFontColor(CFG.COLORES.HEADER_FG)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  _ajustarFiltroNuevos_(sh); // §PF581
}

// ----- Semana actual y bloques de fechas -----

/**
 * _getDiaActualYSeccionVigente(ctx) [→ Contexto_Base_Web.md §14B068]
 */
function _getDiaActualYSeccionVigente(ctx) {
  if (ctx.periodIndexSospechoso) return null;

  if (esDiaGuerraIdx(ctx.periodIndex)) {
    return {
      diaActual:    ctx.periodIndex - (ctx.sectionIndex * 7 + 3), // 0=J,1=V,2=S,3=D
      sectionIndex: ctx.sectionIndex
    };
  }

  var seccionAnterior = ctx.sectionIndex - 1;
  if (seccionAnterior < 0) return null; // sin semana previa que mostrar

  return { diaActual: 3, sectionIndex: seccionAnterior };
}

/**
 * _actualizarSemanaActualNuevos(sh) [→ Contexto_Base_Web.md §14B038]
 */
function _actualizarSemanaActualNuevos(sh) {
  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return;

  var ctx = _getCtx();
  var vigente = _getDiaActualYSeccionVigente(ctx);
  if (!vigente) return;

  var numFilas = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;
  var tags = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.TAG, numFilas, 1).getValues();
  var tMedSa_ = _medidorEmpieza_('Nuevos: leer los datos de guerra de la semana actual'); // §PF630
  var guerraData = _getDatosGuerraParaControl(ctx, ctx.temporada);
  _medidorTermina_('Nuevos: leer los datos de guerra de la semana actual', tMedSa_);

  var salida = [];
  for (var i = 0; i < numFilas; i++) {
    var tag = String(tags[i][0] || '').trim();
    var fila = new Array(SEMANA_ACTUAL_ANCHO_NUEVOS).fill('');
    var gd = tag ? guerraData[tag] : null;
    var semData = gd ? gd[vigente.sectionIndex] : null;

    for (var d = 0; d <= vigente.diaActual; d++) {
      var dData = semData ? semData['dia_' + d] : null;
      if (dData) {
        fila[OFFSEM.ATA + d] = dData.ataques;
        fila[OFFSEM.PUN + d] = dData.puntaje;
        fila[OFFSEM.BAR + d] = dData.barcos;
      }
    }
    salida.push(fila);
  }

  var tMedSb_ = _medidorEmpieza_('Nuevos: escribir la semana actual (' + numFilas + ' fila(s))'); // §PF630
  sh.getRange(NUEVOS_FILA_DATOS_INICIO, COL_INICIO_SEMANA_ACTUAL_NUEVOS, numFilas, SEMANA_ACTUAL_ANCHO_NUEVOS)
    .setValues(salida);

  for (var d2 = 0; d2 < 4; d2++) {
    sh.getRange(NUEVOS_FILA_DATOS_INICIO, COL_INICIO_SEMANA_ACTUAL_NUEVOS + OFFSEM.ATA + d2, numFilas, 1).setNumberFormat('#,##0');
    sh.getRange(NUEVOS_FILA_DATOS_INICIO, COL_INICIO_SEMANA_ACTUAL_NUEVOS + OFFSEM.PUN + d2, numFilas, 1).setNumberFormat('#,##0');
    sh.getRange(NUEVOS_FILA_DATOS_INICIO, COL_INICIO_SEMANA_ACTUAL_NUEVOS + OFFSEM.BAR + d2, numFilas, 1).setNumberFormat('#,##0');
  }
  _medidorTermina_('Nuevos: escribir la semana actual', tMedSb_);
}

/**
 * _cerrarSemanaActualNuevos() [→ Contexto_Base_Web.md §14B039]
 */
function _cerrarSemanaActualNuevos() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh) return;

  var ctx = _getCtx();
  if (ctx.periodIndexSospechoso) return;
  if (esDiaGuerraIdx(ctx.periodIndex)) return; // nada que cerrar en día de guerra, solo en entrenamiento

  var vigente = _getDiaActualYSeccionVigente(ctx);
  if (!vigente) return; // entrenamiento de la sección 0: sin semana previa que cerrar (ver docblock)

  var temporadaPropia = ctx.temporada;
  var semana = vigente.sectionIndex + 1; // GC.SEMANA es 1-based, igual que _procesarFilasGuerraParaControl()

  var props = PropertiesService.getScriptProperties();
  var propKey = 'NUEVOS_CIERRE_SEMANA_T' + temporadaPropia;
  var marcaActual = String(semana);
  if (props.getProperty(propKey) === marcaActual) return; // esta semana ya se cerró en una corrida anterior

  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) {
    props.setProperty(propKey, marcaActual);
    return;
  }
  var numFilas = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;
  var tMedCs_ = _medidorEmpieza_('Nuevos (cierre semanal): leer los Tags de la hoja Nuevos (' + numFilas + ' fila(s))'); // §PF630
  var tags = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.TAG, numFilas, 1).getValues();
  _medidorTermina_('Nuevos (cierre semanal): leer los Tags', tMedCs_);

  // Misma fuente que _actualizarSemanaActualNuevos() (ver docblock arriba:
  // no depender del orden entre pasos de PASOS_RUNALL/PASOS_RUNUPDATE).
  tMedCs_ = _medidorEmpieza_('Nuevos (cierre semanal): leer los datos de guerra de la temporada');
  var guerraData = _getDatosGuerraParaControl(ctx, ctx.temporada);
  _medidorTermina_('Nuevos (cierre semanal): leer los datos de guerra', tMedCs_);

  tMedCs_ = _medidorEmpieza_('Nuevos (cierre semanal): cargar la fuente de la hoja Guerra');
  var fuente = _cargarFuenteGuerraParaTemporada(temporadaPropia, ctx.temporada);
  _medidorTermina_('Nuevos (cierre semanal): cargar la fuente de la hoja Guerra', tMedCs_, fuente ? 'cargada' : 'no se pudo cargar');
  if (!fuente) {
    Logger.log('[Nuevos-RoyaleAPI] _cerrarSemanaActualNuevos(): no se pudo cargar la fuente de Guerra (hoja Guerra no encontrada) para temporada ' +
      temporadaPropia + '. Se reintenta en la próxima corrida (no se marca como cerrada).');
    return;
  }
  tMedCs_ = _medidorEmpieza_('Nuevos (cierre semanal): construir los desplazamientos de la hoja Guerra');
  var offsetsPorClave = _construirOffsetsPorClave(fuente.filas, temporadaPropia);
  _medidorTermina_('Nuevos (cierre semanal): construir los desplazamientos', tMedCs_);

  var tMedCsB_ = _medidorEmpieza_('Nuevos (cierre semanal): revisar los jugadores y pasar los que faltan a la hoja Guerra'); // §PF630
  var stats = {};
  var candidatosConDatos = 0, migrados = 0, yaExistian = 0;
  var huboCambio = false;
  var tagsVistos = {}; // por si Nuevos tuviera alguna fila de Tag repetido, no procesarlo dos veces

  for (var i = 0; i < numFilas; i++) {
    var tag = String(tags[i][0] || '').trim().toUpperCase();
    if (!tag || tagsVistos[tag]) continue;
    tagsVistos[tag] = true;

    var gd = guerraData[tag];
    var semData = gd ? gd[vigente.sectionIndex] : null;
    if (!semData) continue; // sin datos de guerra esa semana (nunca estuvo en Terna, o no jugó) -- nada que migrar

    var ataquesSemana = 0, fame = 0, barcosSemana = 0, huboDia = false;
    for (var d = 0; d < 4; d++) {
      var dData = semData['dia_' + d];
      if (!dData) continue;
      huboDia = true;
      ataquesSemana += Number(dData.ataques) || 0;
      fame          += Number(dData.puntaje) || 0;
      barcosSemana  += Number(dData.barcos)  || 0;
    }
    if (!huboDia) continue;
    candidatosConDatos++;

    var clave = tag + '|' + semana;
    if (offsetsPorClave[clave]) {
      // REGLA DE NO PISADO (ver docblock arriba): ya migrada/corregida por
      // otro mecanismo (punto 1 o punto 3) -- este cierre solo llena huecos.
      yaExistian++;
      continue;
    }

    _aplicarCorreccionAGuerraConReparto(
      fuente, offsetsPorClave, temporadaPropia, semana, tag,
      { ataquesSemana: ataquesSemana, fame: fame, barcos: barcosSemana },
      {}, stats
    );
    huboCambio = true;
    migrados++;
  }

  _medidorTermina_('Nuevos (cierre semanal): revisar los jugadores', tMedCsB_, candidatosConDatos + ' con datos, ' + migrados + ' migrado(s)');
  if (huboCambio) {
    var tMedCg_ = _medidorEmpieza_('Nuevos (cierre semanal): guardar la hoja Guerra'); // §PF630
    _guardarFuenteGuerra(fuente);
    _medidorTermina_('Nuevos (cierre semanal): guardar la hoja Guerra', tMedCg_);
  }

  props.setProperty(propKey, marcaActual);

  Logger.log('[Nuevos-RoyaleAPI] _cerrarSemanaActualNuevos(): temporada ' + temporadaPropia +
    ', semana ' + semana + ' cerrada -- candidatos con datos: ' + candidatosConDatos +
    ', migrados: ' + migrados + ', ya existían (no pisados): ' + yaExistian + '.');
}

// BLOQUES DE FECHA — lectura y crecimiento dinámico de la cuadrícula [→ Contexto_Base_Web.md §14B078]
/**
 * _leerBloquesFechaNuevos(sh) [→ Contexto_Base_Web.md §14B079]
 */
function _leerBloquesFechaNuevos(sh) {
  var lastCol = sh.getLastColumn();
  var bloques = [];
  if (lastCol < COL_INICIO_GRID_NUEVOS) return bloques;
  // §PF731b (10-dic-2026): la fila de fechas se lee de una sola vez; antes era un getValue() por bloque (76 el 10-dic) en cada llamada.
  var fila = sh.getRange(NUEVOS_FILA_FECHAS, COL_INICIO_GRID_NUEVOS, 1, lastCol - COL_INICIO_GRID_NUEVOS + 1).getValues()[0];
  for (var col = COL_INICIO_GRID_NUEVOS; col <= lastCol; col += GRID_BLOQUE_ANCHO_NUEVOS) {
    var val = fila[col - COL_INICIO_GRID_NUEVOS];
    var d = (val instanceof Date && !isNaN(val.getTime())) ? val : null;
    bloques.push({ date: d, col: col });
  }
  return bloques;
}

/**
 * _ordenarBloquesFechaNuevos(sh) [→ Contexto_Base_Web.md §14B092]
 */
function _ordenarBloquesFechaNuevos(sh) {
  var lastCol = sh.getLastColumn();
  var totalColsGrid = lastCol - COL_INICIO_GRID_NUEVOS + 1;
  var numBloques = Math.floor(totalColsGrid / GRID_BLOQUE_ANCHO_NUEVOS);
  if (numBloques < 2) return; // nada que reordenar con 0 o 1 bloque

  var bloques = _leerBloquesFechaNuevos(sh);

  var conFecha = [], sinFecha = [];
  for (var i = 0; i < bloques.length; i++) {
    if (bloques[i].date) conFecha.push(bloques[i]); else sinFecha.push(bloques[i]);
  }
  conFecha.sort(function (a, b) { return b.date.getTime() - a.date.getTime(); });
  var ordenDeseado = conFecha.concat(sinFecha); // partición estable: los sin fecha conservan su orden relativo

  // ¿Ya está en el orden correcto? Compara, posición a posición, la
  // columna que DEBERÍA estar ahí contra la que está físicamente ahí hoy.
  var yaOrdenado = true;
  for (var p = 0; p < ordenDeseado.length; p++) {
    if (ordenDeseado[p].col !== bloques[p].col) { yaOrdenado = false; break; }
  }
  if (yaOrdenado) return;

  // FIX (11-ago-2026) — BUG REAL ENCONTRADO: la versión anterior leía y [→ Contexto_Base_Web.md §14B093]
  var lastRowHoja = Math.max(sh.getLastRow(), NUEVOS_FILA_DATOS_INICIO - 1);
  var filasRestoDelBloque = lastRowHoja - (NUEVOS_FILA_FECHAS + 1) + 1; // desde la fila de Headers hasta la última con datos

  var fechaPorCol = {};   // fila NUEVOS_FILA_FECHAS (merge), un valor por bloque
  var restoPorCol = {};   // filas NUEVOS_FILA_FECHAS+1 en adelante (headers + datos)
  for (var b = 0; b < bloques.length; b++) {
    var colB = bloques[b].col;
    fechaPorCol[colB] = sh.getRange(NUEVOS_FILA_FECHAS, colB).getValue();
    if (filasRestoDelBloque > 0) {
      restoPorCol[colB] = sh.getRange(NUEVOS_FILA_FECHAS + 1, colB, filasRestoDelBloque, GRID_BLOQUE_ANCHO_NUEVOS).getValues();
    }
  }

  for (var d = 0; d < ordenDeseado.length; d++) {
    var colDestino = COL_INICIO_GRID_NUEVOS + d * GRID_BLOQUE_ANCHO_NUEVOS;
    var colOrigen = ordenDeseado[d].col;

    // Fila de Fecha: setValue() SOLO sobre la celda ancla del merge [→ Contexto_Base_Web.md §14B094]
    sh.getRange(NUEVOS_FILA_FECHAS, colDestino).setValue(fechaPorCol[colOrigen]);

    // Resto del bloque (headers + datos, celdas normales): setValues() en
    // un solo llamado, como antes.
    if (filasRestoDelBloque > 0) {
      sh.getRange(NUEVOS_FILA_FECHAS + 1, colDestino, filasRestoDelBloque, GRID_BLOQUE_ANCHO_NUEVOS)
        .setValues(restoPorCol[colOrigen]);
    }
  }

  Logger.log('[Nuevos-RoyaleAPI] Cuadrícula reordenada por Fecha (más reciente a la izquierda, ' + numBloques + ' bloque(s)).');
}

/**
 * _buscarBloquePorFechaNuevos(fechasHeader, fecha) [→ Contexto_Base_Web.md §14B062]
 */
function _buscarBloquePorFechaNuevos(fechasHeader, fecha) {
  for (var i = 0; i < fechasHeader.length; i++) {
    var h = fechasHeader[i];
    if (!h.date) continue;
    if (h.date.getFullYear() === fecha.getFullYear() &&
        h.date.getMonth()    === fecha.getMonth() &&
        h.date.getDate()     === fecha.getDate()) {
      return h;
    }
  }
  return null;
}

/**
 * _asegurarBloquesParaFechas(sh, fechasNecesarias) [→ Contexto_Base_Web.md §14B117]
 */
function _asegurarBloquesParaFechas(sh, fechasNecesarias) {
  var bloques = _leerBloquesFechaNuevos(sh);
  var bloquesCreados = 0, bloquesReutilizados = 0;

  function mismoDia(d1, d2) {
    return d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();
  }

  // 1) Fechas realmente faltantes (sin bloque ya asignado), deduplicadas [→ Contexto_Base_Web.md §14B058]
  var faltantes = [];
  for (var i = 0; i < fechasNecesarias.length; i++) {
    var fecha = fechasNecesarias[i];
    if (!fecha) continue;
    var yaExiste = bloques.some(function (bk) { return bk.date && mismoDia(bk.date, fecha); });
    if (yaExiste) continue;
    var yaEnFaltantes = faltantes.some(function (f) { return mismoDia(f, fecha); });
    if (!yaEnFaltantes) faltantes.push(fecha);
  }
  if (faltantes.length === 0) return;

  // 2) CASO DE ARRANQUE: si la cuadrícula todavía no tiene NINGÚN bloque [→ Contexto_Base_Web.md §14B059]
  var hayFechaExistente = bloques.some(function (bk) { return !!bk.date; });
  if (!hayFechaExistente) {
    faltantes.sort(function (a, b) { return b.getTime() - a.getTime(); }); // más reciente primero
    var quedan = [];
    for (var q = 0; q < faltantes.length; q++) {
      var vacioBoot = null;
      for (var vb = 0; vb < bloques.length; vb++) {
        if (!bloques[vb].date) { vacioBoot = bloques[vb]; break; }
      }
      if (vacioBoot) {
        sh.getRange(NUEVOS_FILA_FECHAS, vacioBoot.col).setValue(faltantes[q]);
        vacioBoot.date = faltantes[q];
        bloquesReutilizados++;
      } else {
        quedan.push(faltantes[q]);
      }
    }
    faltantes = quedan; // lo que no alcanzó bloque vacío sigue el flujo normal de abajo
  }
  if (faltantes.length === 0) {
    Logger.log('[Nuevos-RoyaleAPI] Bloques de fecha: ' + bloquesReutilizados + ' reutilizado(s) en el arranque.');
    return;
  }

  // 3) FIX (06-ago-2026): las fechas MÁS RECIENTES que cualquier bloque ya [→ Contexto_Base_Web.md §14B060]
  var maxFechaExistente = null;
  for (var m = 0; m < bloques.length; m++) {
    if (bloques[m].date && (!maxFechaExistente || bloques[m].date.getTime() > maxFechaExistente.getTime())) {
      maxFechaExistente = bloques[m].date;
    }
  }

  var masRecientes = [], relleno = [];
  for (var f = 0; f < faltantes.length; f++) {
    if (!maxFechaExistente || faltantes[f].getTime() > maxFechaExistente.getTime()) {
      masRecientes.push(faltantes[f]);
    } else {
      relleno.push(faltantes[f]);
    }
  }

  // masRecientes se inserta de la MÁS ANTIGUA (de este lote) a la MÁS [→ Contexto_Base_Web.md §14B061]
  masRecientes.sort(function (a, b) { return a.getTime() - b.getTime(); });
  for (var r1 = 0; r1 < masRecientes.length; r1++) {
    sh.insertColumnsBefore(COL_INICIO_GRID_NUEVOS, GRID_BLOQUE_ANCHO_NUEVOS);
    _formatearBloqueFechaNuevos(sh, COL_INICIO_GRID_NUEVOS, masRecientes[r1]);
    bloquesCreados++;
  }

  if (relleno.length > 0) {
    // Se relee la cuadrícula: las inserciones de arriba pudieron desplazar
    // las columnas de los bloques ya existentes.
    var bloquesActuales = _leerBloquesFechaNuevos(sh);
    for (var r2 = 0; r2 < relleno.length; r2++) {
      var bloqueVacio = null;
      for (var j = 0; j < bloquesActuales.length; j++) {
        if (!bloquesActuales[j].date) { bloqueVacio = bloquesActuales[j]; break; }
      }
      if (bloqueVacio) {
        sh.getRange(NUEVOS_FILA_FECHAS, bloqueVacio.col).setValue(relleno[r2]);
        bloqueVacio.date = relleno[r2];
        bloquesReutilizados++;
        continue;
      }
      var ultimaColGrid = sh.getLastColumn();
      sh.insertColumnsAfter(ultimaColGrid, GRID_BLOQUE_ANCHO_NUEVOS);
      var colNuevoBloque = ultimaColGrid + 1;
      _formatearBloqueFechaNuevos(sh, colNuevoBloque, relleno[r2]);
      bloquesActuales.push({ date: relleno[r2], col: colNuevoBloque });
      bloquesCreados++;
    }
  }

  if (bloquesCreados > 0) {
    _reajustarTituloGridNuevos(sh);
  }

  if (bloquesCreados > 0 || bloquesReutilizados > 0) {
    Logger.log('[Nuevos-RoyaleAPI] Bloques de fecha: ' + bloquesReutilizados +
      ' reutilizado(s) (vacío -> con fecha), ' + bloquesCreados +
      ' nuevo(s) agregado(s) (más recientes a la izquierda, relleno/backfill al final).');
  }
}

/**
 * _seleccionarFechasNuevasNecesariasNuevos(sh, candidatosPayload) [→ Contexto_Base_Web.md §14B118]
 */
function _seleccionarFechasNuevasNecesariasNuevos(sh, candidatosPayload) {
  var bloques = _leerBloquesFechaNuevos(sh);

  function mismoDia(d1, d2) {
    return d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();
  }
  function existeBloque(fecha) {
    return bloques.some(function (bk) { return bk.date && mismoDia(bk.date, fecha); });
  }

  // FIX (12-ago-2026): bug reportado — "no está agregando la última semana [→ Contexto_Base_Web.md §14B119]
  var maxFechaExistente = null;
  for (var m = 0; m < bloques.length; m++) {
    if (bloques[m].date && (!maxFechaExistente || bloques[m].date.getTime() > maxFechaExistente.getTime())) {
      maxFechaExistente = bloques[m].date;
    }
  }

  var fechasNuevasNecesarias = [];
  function agregarSiFalta(fecha) {
    var yaEsta = fechasNuevasNecesarias.some(function (f) { return mismoDia(f, fecha); });
    if (!yaEsta) fechasNuevasNecesarias.push(fecha);
  }

  for (var c = 0; c < candidatosPayload.length; c++) {
    var registros = (candidatosPayload[c] || {}).registros || [];

    // Fechas del candidato, parseadas y deduplicadas por día.
    var fechasCand = [];
    for (var r = 0; r < registros.length; r++) {
      var f = _parseFechaISONuevos((registros[r] || {}).fecha);
      if (!f) continue;
      if (!fechasCand.some(function (ff) { return mismoDia(ff, f); })) fechasCand.push(f);
    }
    if (fechasCand.length === 0) continue;

    // a) Semana(s) nueva(s) — más reciente(s) que cualquier bloque ya
    //    existente en la hoja: SIEMPRE se agregan, incondicionalmente.
    var masRecientesQueTodo = fechasCand.filter(function (f) {
      return !maxFechaExistente || f.getTime() > maxFechaExistente.getTime();
    });
    for (var mr = 0; mr < masRecientesQueTodo.length; mr++) {
      agregarSiFalta(masRecientesQueTodo[mr]);
    }

    // b) Resto (nunca más nuevas que lo que ya hay en la hoja): mismo
    //    criterio de mínimo 5 que antes, aplicado solo sobre este subgrupo.
    var candidatasBackfill = fechasCand.filter(function (f) {
      return maxFechaExistente && f.getTime() <= maxFechaExistente.getTime();
    });

    var coincidentes = candidatasBackfill.filter(existeBloque);
    if (coincidentes.length >= GRID_NUM_BLOQUES_NUEVOS) continue; // ya cumple el mínimo: no crea nada más

    var sinBloque = candidatasBackfill.filter(function (f) { return !existeBloque(f); });
    sinBloque.sort(function (a, b) { return b.getTime() - a.getTime(); }); // más reciente primero

    var faltan = GRID_NUM_BLOQUES_NUEVOS - coincidentes.length;
    for (var k = 0; k < sinBloque.length && k < faltan; k++) {
      agregarSiFalta(sinBloque[k]);
    }
  }

  return fechasNuevasNecesarias;
}

/**
 * _parseFechaISONuevos(texto) [→ Contexto_Base_Web.md §14B095]
 */
function _parseFechaISONuevos(texto) {
  if (!texto) return null;
  var m = String(texto).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  var fechaRoyaleApi = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  fechaRoyaleApi.setDate(fechaRoyaleApi.getDate() - 1); // Lunes (RoyaleAPI) -> Domingo (convención del proyecto)
  return fechaRoyaleApi;
}

// ----- Importación de candidatos (la web) -----

// GET — lista de candidatos para el userscript [→ Contexto_Base_Web.md §14B080]
/**
 * _obtenerListaCandidatosNuevos() [→ Contexto_Base_Web.md §14B081]
 */
function _obtenerListaCandidatosNuevos() {
  var tIni = Date.now(); // PF043: tiempos en el log para ver dónde se va la espera [→ Contexto_Base_Web.md §PF043]
  var ss = _getSs();
  // FIX (24-sep-2026, pedido del usuario -- auditoría Sheet->CSV->JSON, [→ Contexto_Base_Web.md §14B082]
  var shDirNuevos = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  var dirData;
  var ix; // PF043: índices 0-based según el layout de las filas leídas (IC si viene de la hoja, DC si viene del CSV) [→ Contexto_Base_Web.md §PF043]
  if (shDirNuevos && shDirNuevos.getLastRow() >= 2) {
    // PF043: solo el rango físico del Directorio; ya no se leen Players ni Links ni se arman filas de 60 columnas. Los ocho campos que usa esta lista salen de la hoja Directorio y Players/Links no los pisan. [→ Contexto_Base_Web.md §PF043]
    dirData = shDirNuevos.getRange(2, 1, shDirNuevos.getLastRow() - 1, DIR_SHEET_COLS).getValues();
    ix = { estado: IC.ESTADO - 1, clanTag: IC.CLAN_TAG - 1, rango: IC.RANGO - 1, admin: IC.ADMIN - 1, tag: IC.TAG - 1, nomMulti: IC.NOM_MULTI - 1, nombre: IC.NOMBRE - 1, clan: IC.CLAN - 1 };
  } else {
    var lecturaDirNuevos = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.DIRECTORIO, 'Backup_Directorio.csv', DIR_TOTAL_COLS);
    dirData = (lecturaDirNuevos.origen === 'csv') ? lecturaDirNuevos.filas : [];
    ix = { estado: DC.ESTADO - 1, clanTag: DC.CLAN_TAG - 1, rango: DC.RANGO - 1, admin: DC.ADMIN - 1, tag: DC.TAG - 1, nomMulti: DC.NOM_MULTI - 1, nombre: DC.NOMBRE - 1, clan: DC.CLAN - 1 };
  }
  var tDir = Date.now();
  var candidatos = [];

  // FIX (06-ago-2026): cada candidato ahora informa si YA está siendo [→ Contexto_Base_Web.md §14B083]
  var tagsEnNuevos = _obtenerTagsEnHojaNuevos(ss);
  var tTags = Date.now();

  // §PF578 (24-nov-2026): la lista usa la misma regla de «establecido» que la purga y la siembra (_esEstablecidoEnTerna_()). Antes usaba el mapa de Backup_Guerra.csv y las 3 últimas semanas cerradas con ataques y fame (§14B084, §14B085, §14B089). §PF580: el resultado sale de CacheService si hay uno reciente.
  var establecidos = _obtenerEstablecidosTerna_();
  var tMapa = Date.now();
  var ultimasVisitas = _leerUltimaVisitaPerfilPorTag_(); // PF601: null si Visitas_Perfil.csv no se pudo leer

  for (var i = 0; i < dirData.length; i++) {
    var r = dirData[i];
    if (String(r[ix.estado]) !== 'Activo') continue;

    var clanTag = String(r[ix.clanTag] || '').trim();
    if (CFG.TERNA_TAGS.indexOf(clanTag) < 0) continue;

    if (!_cuentaParaNuevos_(r[ix.rango], r[ix.admin])) continue; // §PF580

    var tag = String(r[ix.tag] || '').trim();
    if (!tag) continue;

    // §PF578: ya establecido en Terna (3 o más semanas de guerra con ataques; misma regla que la purga) → no se envía a Tampermonkey. [→ Contexto_Base_Web.md §14B086]
    if (establecidos.tags[tag.toUpperCase()]) continue;

    candidatos.push({
      tag: tag,
      nombre: String(r[ix.nomMulti] || r[ix.nombre] || ''),
      clan: String(r[ix.clan] || ''),
      royaleApiUrl: 'https://royaleapi.com/player/' + tag.replace('#', '') + '/',
      yaEnNuevos: tagsEnNuevos.hasOwnProperty(tag.toUpperCase())
    });
    if (ultimasVisitas) { // PF601: dias completos desde la ultima visita al perfil; null = sin visita registrada
      var msVisita = ultimasVisitas[tag.toUpperCase()];
      candidatos[candidatos.length - 1].diasSinVisita = msVisita ? Math.floor((Date.now() - msVisita) / 86400000) : null;
    }
  }

  Logger.log('[Nuevos][Lista] ' + candidatos.length + ' candidato(s) · directorio ' + (tDir - tIni) + ' ms · hoja Nuevos ' + (tTags - tDir) + ' ms · mapa semanal ' + (tMapa - tTags) + ' ms' + (establecidos.desdeCache ? ' (caché)' : '') + ' · filtrado ' + (Date.now() - tMapa) + ' ms · total ' + (Date.now() - tIni) + ' ms');

  var sinGuerra = _clanesTernaSinGuerraAbierta_(); // PF601: «Miembros nuevos» incluye «Verificar semana» y omite los clanes sin guerra abierta
  return {
    ok: true,
    clanesSinGuerra: sinGuerra.tags,
    clanesTerna: _getNombresClanesTernaOrdenados(),
    clanTagsTerna: CFG.TERNA_TAGS.slice(), // v3.12 de Tampermonkey: «cuenta como nuevo» se decide por tag de clan, no por nombre
    candidatos: candidatos,
    // FIX (11-sep-2026, pedido usuario): objeto vacío a propósito — ver [→ Contexto_Base_Web.md §14B087]
    coberturaPorTag: {}
  };
}

/**
 * _obtenerTagsEnHojaNuevos(ss) [→ Contexto_Base_Web.md §14B091]
 */
function _obtenerTagsEnHojaNuevos(ss) {
  var mapa = {};
  var sh = ss.getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh) return mapa;
  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return mapa;
  var tags = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.TAG, lastRow - NUEVOS_FILA_DATOS_INICIO + 1, 1).getValues();
  for (var i = 0; i < tags.length; i++) {
    var t = String(tags[i][0] || '').trim().toUpperCase();
    if (t) mapa[t] = true;
  }
  return mapa;
}

/**
 * _construirMapaSemanalPorTagDesdeSupercell() [→ Contexto_Base_Web.md §14B088]
 */
function _construirMapaSemanalPorTagDesdeSupercell() {
  var mapa = {};
  var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
  if (!csvText) return mapa;

  var parsed = _parseCSV(csvText);
  if (!parsed || parsed.length < 2) return mapa;

  // Agrupar por Temporada|Semana|Tag (mismo criterio que
  // generarBackupGuerraSemanalCSV(), sin el paso de overlay).
  var grupos = {};
  var ordenClaves = [];
  for (var i = 1; i < parsed.length; i++) {
    var f = parsed[i];
    var temporada = String(f[GC.TEMPORADA - 1] || '').trim();
    var semana    = String(f[GC.SEMANA - 1]    || '').trim();
    var tag       = String(f[GC.TAG - 1]       || '').trim();
    if (!temporada || !semana || !tag) continue;

    var clave = temporada + '|' + semana + '|' + tag;
    if (!grupos[clave]) { grupos[clave] = []; ordenClaves.push(clave); }
    grupos[clave].push(f);
  }

  for (var g = 0; g < ordenClaves.length; g++) {
    var partes = ordenClaves[g].split('|');
    var grupo  = grupos[ordenClaves[g]];

    var sumaAtaques = 0, maxFame = 0, maxBarcos = 0;
    for (var k = 0; k < grupo.length; k++) {
      sumaAtaques += Number(grupo[k][GC.ATAQUES_HOY - 1]) || 0;
      var fameK   = Number(grupo[k][GC.FAME   - 1]) || 0;
      var barcosK = Number(grupo[k][GC.BARCOS - 1]) || 0;
      if (fameK   > maxFame)   maxFame   = fameK;
      if (barcosK > maxBarcos) maxBarcos = barcosK;
    }

    var tagGrupo = partes[2];
    if (!mapa[tagGrupo]) mapa[tagGrupo] = [];
    mapa[tagGrupo].push({
      temporada: Number(partes[0]) || 0,
      semana:    Number(partes[1]) || 0,
      ataques:   sumaAtaques,
      fame:      maxFame,
      barcos:    maxBarcos
    });
  }

  for (var t in mapa) {
    mapa[t].sort(function (a, b) {
      if (a.temporada !== b.temporada) return b.temporada - a.temporada;
      return b.semana - a.semana;
    });
  }
  return mapa;
}

/**
 * _tagTieneParticipacionEstablecidaEnTerna(tag, mapaSemanalPorTag, ctx) [→ Contexto_Base_Web.md §14B089]
 */
function _tagTieneParticipacionEstablecidaEnTerna(tag, mapaSemanalPorTag, ctx) {
  var registros = mapaSemanalPorTag[tag];
  if (!registros || !registros.length) return false;

  // FIX (16-sep-2026, ver docblock arriba): descartar la semana de guerra [→ Contexto_Base_Web.md §14B090]
  var semanaVigente = ctx ? (Number(ctx.sectionIndex) + 1) : null;
  var temporadaVigente = ctx ? Number(ctx.temporada) : null;
  var registrosCerrados = registros;
  if (ctx) {
    registrosCerrados = [];
    for (var j = 0; j < registros.length; j++) {
      var reg = registros[j];
      if (reg.temporada === temporadaVigente && reg.semana === semanaVigente) continue; // semana en curso, se ignora
      registrosCerrados.push(reg);
    }
  }

  if (registrosCerrados.length < 3) return false;

  var ultimas3 = registrosCerrados.slice(0, 3); // ya vienen ordenadas desc al construir el mapa
  for (var i = 0; i < ultimas3.length; i++) {
    var r = ultimas3[i];
    if (r.ataques <= 0 || r.fame <= 0) return false;
  }
  return true;
}

/**
 * _importarNuevosYPerfiles_(candidatosPayload) [→ Contexto_Base_Web.md §PF243]
 * §PF253: desde Tampermonkey v3.13 cada candidato trae cand.ultimasSemanas (las 3 últimas filas del perfil, con clanTag) y el backend decide por tag si
 * cuenta como nuevo (_esNuevoPorTagClan_()); sin ese campo se usa cand.esNuevo como antes.
 *
 * Punto de entrada de accion=importarNuevos desde PF243 (Tampermonkey v3.8). El botón de miembros nuevos manda TODO lo que
 * leyó de cada perfil visitado y el backend decide qué guarda y dónde:
 *   - Hoja «Nuevos» (_aplicarImportacionNuevos): solo los candidatos con esNuevo distinto de false, o que ya tienen fila en
 *     la hoja (así su cuadrícula no se congela). Un candidato que ya no cuenta como nuevo y no está en la hoja NO se agrega.
 *   - Correcciones_Guerra.csv (_aplicarCorreccionesGuerra): las filas de cand.filasPerfil de TODOS los candidatos, como filas de
 *     perfil (fuente 'perfil', sin ClanTag), con la misma regla de conservación de PF236 (una fila igual a la guardada no se
 *     reescribe). La semana en curso se descarta aquí (es provisional; la cubre River Race, PF237).
 * Compatibilidad: una versión anterior de Tampermonkey (sin esNuevo ni filasPerfil) se comporta como antes: todo va a «Nuevos»
 * y nada a Correcciones_Guerra.csv. Un fallo al guardar las correcciones no hace fallar la importación de «Nuevos»: se informa
 * en resultado.correcciones.error.
 */
function _importarNuevosYPerfiles_(candidatosPayload) {
  if (!candidatosPayload || !candidatosPayload.length) {
    return { ok: false, error: 'Sin candidatos en el payload.', procesados: 0 };
  }

  var tagsEnHoja = {};
  try {
    tagsEnHoja = _obtenerTagsEnHojaNuevos(_getSs());
  } catch (eTags) {
    Logger.log('[Nuevos-RoyaleAPI] AVISO: no se pudo leer la lista de tags de «Nuevos» (' + (eTags.message || eTags) +
      '); se envían a «Nuevos» todos los candidatos recibidos.');
    tagsEnHoja = null;
  }

  // Semana en curso de RoyaleAPI (misma cuenta que _obtenerListaCorreccionGuerra()): las filas del perfil de esa semana no se guardan.
  var temporadaEnCurso = null, semanaEnCurso = null;
  try {
    var ctxNv = _getCtx();
    if (!ctxNv.periodIndexSospechoso) {
      temporadaEnCurso = ctxNv.temporada + _getTemporadaOffsetRoyaleApi();
      semanaEnCurso = ctxNv.sectionIndex + 1;
    }
  } catch (eCtxNv) {
    Logger.log('[Nuevos-RoyaleAPI] AVISO: no se pudo calcular la semana en curso (' + (eCtxNv.message || eCtxNv) +
      '); no se descarta ninguna fila de perfil por ese motivo.');
  }

  var nombresTernaNv = [];
  try {
    nombresTernaNv = _getNombresClanesTernaOrdenados(); // solo para las filas del perfil sin enlace de clan (respaldo por nombre, §PF248)
  } catch (eNomNv) {
    Logger.log('[Nuevos-RoyaleAPI] AVISO: no se pudieron leer los nombres de los clanes Terna (' + (eNomNv.message || eNomNv) + ').');
  }

  var paraNuevos = [];
  var correcciones = [];
  var sombra = { comparados: 0, difieren: 0, casos: [] }; // §PF434: «en sombra» de §PF432 punto 2 (compara el cálculo por tag del backend con el esNuevo de Tampermonkey)
  var candidatosConPerfil = 0, filasEnCurso = 0;
  var tagsSinFilas = []; // PF601: perfiles visitados que no aportan ninguna fila a las correcciones
  for (var i = 0; i < candidatosPayload.length; i++) {
    var cand = candidatosPayload[i] || {};
    var tag = String(cand.tag || '').trim().toUpperCase();
    if (!tag) continue;

    // §PF253: «cuenta como nuevo» lo decide el backend por TAG de clan con las últimas tres filas del perfil (cand.ultimasSemanas, Tampermonkey v3.13). Sin ese campo (Tampermonkey anterior) se usa el esNuevo que mandó.
    var esNuevoCand = Array.isArray(cand.ultimasSemanas) ? _esNuevoPorTagClan_(cand.ultimasSemanas, nombresTernaNv) : (cand.esNuevo !== false);
    if (Array.isArray(cand.ultimasSemanas) && typeof cand.esNuevo === 'boolean') {
      sombra.comparados++;
      if (cand.esNuevo !== esNuevoCand) {
        sombra.difieren++;
        if (sombra.casos.length < 20) sombra.casos.push({ tag: tag, tampermonkey: cand.esNuevo, backend: esNuevoCand });
      }
    }
    var cuentaComoNuevo = (tagsEnHoja === null) || esNuevoCand || (tagsEnHoja[tag] === true);
    if (cuentaComoNuevo) paraNuevos.push(cand);

    var filas = (cand.filasPerfil && cand.filasPerfil.length) ? cand.filasPerfil : [];
    if (filas.length) candidatosConPerfil++;
    var correccionesAntes = correcciones.length;
    for (var f = 0; f < filas.length; f++) {
      var fp = filas[f] || {};
      if (temporadaEnCurso !== null && Number(fp.temporadaRoyaleApi) === Number(temporadaEnCurso) && Number(fp.semana) === Number(semanaEnCurso)) {
        filasEnCurso++;
        continue;
      }
      correcciones.push({
        tag: tag,
        temporadaRoyaleApi: fp.temporadaRoyaleApi,
        semana: fp.semana,
        ataquesSemana: fp.ataquesSemana,
        fame: fp.fame,
        barcos: fp.barcos,
        fuente: 'perfil',
        clanPerfil: fp.clanPerfil || undefined
      });
    }
    if (correcciones.length === correccionesAntes) tagsSinFilas.push(tag);
  }
  _registrarVisitasPerfilSinFilas_(tagsSinFilas); // PF601

  var resultado = paraNuevos.length
    ? _aplicarImportacionNuevos(paraNuevos, { desdeEnvio: true }) // PF794
    : { ok: true, procesados: 0, filasNuevas: 0, registrosOmitidos: 0, errores: [] };
  resultado.recibidos = candidatosPayload.length;
  resultado.noContaronComoNuevos = candidatosPayload.length - paraNuevos.length;
  resultado.sombraPF243 = sombra;
  if (sombra.difieren > 0) {
    Logger.log('[Nuevos-RoyaleAPI] [Sombra PF243] ' + sombra.difieren + ' de ' + sombra.comparados + ' candidato(s) con «cuenta como nuevo» distinto entre el backend (por tag) y Tampermonkey: ' +
      sombra.casos.map(function (x) { return x.tag + ' (TM ' + (x.tampermonkey ? 'sí' : 'no') + ', backend ' + (x.backend ? 'sí' : 'no') + ')'; }).join(', '));
  }

  if (correcciones.length) {
    try {
      var rc = _aplicarCorreccionesGuerra(correcciones);
      resultado.correcciones = {
        ok: !!(rc && rc.ok), candidatos: candidatosConPerfil, recibidas: correcciones.length, enCursoDescartadas: filasEnCurso,
        aplicadas: (rc && rc.aplicadas) || 0, sinCambios: (rc && rc.sinCambios) || 0, omitidas: (rc && rc.omitidas) || 0,
        anterioresT1: (rc && rc.anterioresT1) || 0 // §PF247
      };
      if (rc && rc.error) resultado.correcciones.error = rc.error;
      if (rc && rc.cambiosPerfil) resultado.correcciones.cambiosPerfil = rc.cambiosPerfil;
      if (rc && rc.avisoControl2) resultado.correcciones.avisoControl2 = rc.avisoControl2;
    } catch (eCorr) {
      Logger.log('[Nuevos-RoyaleAPI] Error guardando las filas de perfil en Correcciones_Guerra.csv: ' + (eCorr.message || eCorr));
      resultado.correcciones = { ok: false, candidatos: candidatosConPerfil, recibidas: correcciones.length, error: (eCorr.message || String(eCorr)) };
    }
  } else if (filasEnCurso > 0) {
    resultado.correcciones = { ok: true, candidatos: candidatosConPerfil, recibidas: 0, enCursoDescartadas: filasEnCurso, aplicadas: 0, sinCambios: 0, omitidas: 0 };
  }

  Logger.log('[Nuevos-RoyaleAPI] Reparto PF243: ' + candidatosPayload.length + ' candidato(s) recibido(s), ' + paraNuevos.length +
    ' a «Nuevos»; ' + correcciones.length + ' fila(s) de perfil a Correcciones_Guerra.csv' +
    (resultado.correcciones ? ' (aplicadas ' + resultado.correcciones.aplicadas + ', sin cambios ' + resultado.correcciones.sinCambios + ')' : '') + '.');
  return resultado;
}

/**
 * _esNuevoPorTagClan_(ultimasSemanas, nombresTerna) (§PF253, 25-oct-2026)
 * «Cuenta como nuevo» = alguna de las TRES últimas filas del historial del perfil (la más reciente primero, como las manda Tampermonkey
 * v3.13 en cand.ultimasSemanas: [{clanTag, clan}]) es de un clan que NO es Terna (criterio de siempre; §PF249 punto 1: ahora lo calcula el
 * backend y por tag). Sin filas devuelve false, como antes.
 */
function _esNuevoPorTagClan_(ultimasSemanas, nombresTerna) {
  var n = Math.min(3, (ultimasSemanas || []).length);
  for (var i = 0; i < n; i++) {
    var fila = ultimasSemanas[i];
    if (!fila) continue;
    if (!_clanDeFilaEsTerna_(fila.clanTag, fila.clan, nombresTerna)) return true;
  }
  return false;
}

/**
 * _clanDeFilaEsTerna_(clanTag, nombreClan, nombresTerna) (§PF253)
 * ¿La fila del perfil es de un clan Terna? Con tag de clan, SOLO cuenta el tag (CFG.TERNA_TAGS). Sin tag (la celda de RoyaleAPI no traía
 * enlace) se usa el nombre como antes (§PF248), con la misma comparación flexible de Tampermonkey (solo letras y números, minúsculas,
 * «contiene» en cualquiera de los dos sentidos).
 */
function _clanDeFilaEsTerna_(clanTag, nombreClan, nombresTerna) {
  var tag = String(clanTag || '').trim().toUpperCase();
  if (tag) {
    if (tag.charAt(0) !== '#') tag = '#' + tag;
    return CFG.TERNA_TAGS.indexOf(tag) >= 0;
  }
  var norm = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  var n = norm(nombreClan);
  for (var i = 0; i < (nombresTerna || []).length; i++) {
    var nt = norm(nombresTerna[i]);
    if (n.indexOf(nt) >= 0 || nt.indexOf(n) >= 0) return true;
  }
  return false;
}

/**
 * _tagsNuevosParaPerfil_(infoJugadores) (§PF576, 24-nov-2026; sin probar en Apps Script real)
 * Tags cuyo PERFIL de RoyaleAPI debe visitar el botón «Corrección de Guerra» de Tampermonkey aunque se corra SIN backfill y aunque Log o Analytics ya los hayan
 * cubierto, para que _alimentarNuevosDesdeCorrecciones_() reciba filas de perfil suyas y llene la hoja «Nuevos». Sin esto, un ingreso reciente (que sí sale en el Log de su
 * clan) no recibía visita de perfil y su fila, sembrada vacía por _sembrarNuevosDesdeDirectorio_() (§PF575), se quedaba sin historial.
 * infoJugadores: los jugadores de la lista de la corrección (todos Activos en un clan Terna por tag), cada uno { tag, rango, admin, fechaIng } con los valores de la hoja
 * física del Directorio (fechaIng es un Date si la celda es una fecha). Entran los que:
 *   (a) tienen fila en «Nuevos» que todavía no está al día (§PF580: vacía, o sin la última semana cerrada ni en la cuadrícula ni en el histórico de Guerra;
 *       _filasNuevosAlDia_()); no se pide rango ni Admin, porque si la fila sigue en la hoja es que _purgarNuevosEstablecidos() y _purgarNuevosExpulsados() todavía no la borraron; o
 *   (b) no tienen fila e ingresaron hace INGRESO_RECIENTE_DIAS días o menos (Fecha_ing), con rango Miembro y sin Admin (_cuentaParaNuevos_() e _ingresoDentroDeVentana_(), §PF580).
 * No se usa _tagIngresoRecienteDeFilaDir_() porque pide V_Guerra, que está en Players y no en la hoja física del Directorio que lee esa lista (§PF042); por eso la rama (b)
 * mira solo la fecha. §PF580: en la rama (b) se excluye a los ya establecidos (_obtenerEstablecidosTerna_(), con caché; se calcula solo si hay algún candidato en esa rama).
 * Devuelve los tags tal como vienen en infoJugadores (los mismos de jugadores[].tag, que Tampermonkey compara tal cual), sin repetidos y en el mismo orden. Si no se puede
 * leer la hoja «Nuevos», solo cuenta la rama (b); no lanza error por eso.
 */
function _tagsNuevosParaPerfil_(infoJugadores, coberturaPorTag, ctx) {
  var salida = [];
  if (!infoJugadores || !infoJugadores.length) return salida;
  var tagsEnHoja = {};
  try {
    tagsEnHoja = _obtenerTagsEnHojaNuevos(_getSs());
  } catch (eTags) {
    Logger.log('[Nuevos-Perfil] AVISO: no se pudo leer la lista de tags de «Nuevos» (' + (eTags.message || eTags) + '); solo se consideran los ingresos recientes por fecha.');
    tagsEnHoja = {};
  }
  // §PF580: filas que ya no necesitan visita. Si no se puede saber, no se salta ninguna.
  var alDia = {};
  try {
    alDia = _filasNuevosAlDia_(_getSs(), ctx, coberturaPorTag);
  } catch (eAlDia) {
    Logger.log('[Nuevos-Perfil] AVISO: no se pudo revisar qué filas de «Nuevos» están al día (' + (eAlDia.message || eAlDia) + '); se visitan todas.');
    alDia = {};
  }
  var hoy = new Date();
  var vistos = {};
  var establecidos = null; // §PF580: se pide solo si algún ingreso reciente sin fila lo necesita
  for (var i = 0; i < infoJugadores.length; i++) {
    var j = infoJugadores[i] || {};
    var tag = String(j.tag || '').trim();
    var clave = tag.toUpperCase();
    if (!tag || vistos[clave]) continue;
    var tieneFila = tagsEnHoja[clave] === true;
    var entra = tieneFila && alDia[clave] !== true;
    if (!tieneFila && _cuentaParaNuevos_(j.rango, j.admin) && _ingresoDentroDeVentana_(j.fechaIng, hoy)) {
      if (establecidos === null) {
        try { establecidos = _obtenerEstablecidosTerna_().tags; }
        catch (eEst) {
          Logger.log('[Nuevos-Perfil] AVISO: no se pudo saber quién ya está establecido (' + (eEst.message || eEst) + '); no se excluye a nadie por ese motivo.');
          establecidos = {};
        }
      }
      entra = !establecidos[clave]; // §PF580: un regresado ya establecido no se visita (la siembra tampoco lo agrega)
    }
    if (!entra) continue;
    vistos[clave] = true;
    salida.push(tag);
  }
  return salida;
}

/**
 * _filasNuevosAlDia_(ss, ctx, coberturaPorTag) (§PF580, 24-nov-2026; sin probar en Apps Script real)
 * Devuelve { TAG: true } con las filas de «Nuevos» cuyo perfil no hace falta volver a leer: tienen algún dato en la cuadrícula Y la última semana de guerra
 * cerrada ya está resuelta, porque (1) su bloque de fecha (domingo de esa semana) tiene datos en la fila, o (2) esa semana está en el histórico de Guerra
 * del jugador (coberturaPorTag, de _construirCoberturaPorTag(): _alimentarNuevosDesdeCorrecciones_() no la escribe en la cuadrícula).
 * Una fila vacía nunca está al día. No exige las 5 semanas: quien tiene poco historial se visitaría siempre. Sin ctx fiable (periodIndexSospechoso) devuelve {}.
 * ctx: el de _getCtx().
 */
function _filasNuevosAlDia_(ss, ctx, coberturaPorTag) {
  var alDia = {};
  if (!ctx || ctx.periodIndexSospechoso) return alDia;
  var pl = primerLunesTemporada(ctx.ref, ctx.temporada);
  if (!pl || isNaN(pl.getTime())) return alDia;
  var inicioEnCurso = new Date(pl.getFullYear(), pl.getMonth(), pl.getDate() + Number(ctx.sectionIndex) * 7); // lunes de la semana en curso
  var inicioCerrada = new Date(inicioEnCurso.getFullYear(), inicioEnCurso.getMonth(), inicioEnCurso.getDate() - 7);
  var domingoCerrado = new Date(inicioEnCurso.getFullYear(), inicioEnCurso.getMonth(), inicioEnCurso.getDate() - 1);
  var ts = _fechaATemporadaSemana(domingoCerrado);
  var etiqueta = ts ? (ts.temporadaPropia + _getTemporadaOffsetRoyaleApi()) + '-' + ts.semana : '';

  var sh = ss.getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh || sh.getLastRow() < NUEVOS_FILA_DATOS_INICIO) return alDia;
  var anchoGrid = sh.getLastColumn() - COL_INICIO_GRID_NUEVOS + 1;
  if (anchoGrid < GRID_BLOQUE_ANCHO_NUEVOS) return alDia; // sin cuadrícula: todas las filas están vacías
  var numFilas = sh.getLastRow() - NUEVOS_FILA_DATOS_INICIO + 1;
  var tags = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.TAG, numFilas, 1).getValues();
  var fechas = sh.getRange(NUEVOS_FILA_FECHAS, COL_INICIO_GRID_NUEVOS, 1, anchoGrid).getValues()[0];
  var grid = sh.getRange(NUEVOS_FILA_DATOS_INICIO, COL_INICIO_GRID_NUEVOS, numFilas, anchoGrid).getValues();

  var cubiertos = {};
  Object.keys(coberturaPorTag || {}).forEach(function (k) {
    if (etiqueta && (coberturaPorTag[k] || []).indexOf(etiqueta) >= 0) cubiertos[String(k).trim().toUpperCase()] = true;
  });

  var pendientes = {}; // un tag repetido está al día solo si todas sus filas lo están
  for (var i = 0; i < numFilas; i++) {
    var tag = String(tags[i][0] || '').trim().toUpperCase();
    if (!tag) continue;
    var tieneDatos = false, tieneCerrada = false;
    for (var c = 0; c < anchoGrid; c++) {
      if (grid[i][c] === '' || grid[i][c] === null) continue;
      tieneDatos = true;
      var fecha = fechas[c - (c % GRID_BLOQUE_ANCHO_NUEVOS)]; // la fecha vive en la primera columna del bloque
      if (fecha instanceof Date && fecha >= inicioCerrada && fecha < inicioEnCurso) { tieneCerrada = true; break; }
    }
    if (tieneDatos && (tieneCerrada || cubiertos[tag] === true)) alDia[tag] = true;
    else pendientes[tag] = true;
  }
  Object.keys(pendientes).forEach(function (tg) { delete alDia[tg]; });
  return alDia;
}

/**
 * _filasPerfilPorTag_(correcciones) (§PF312, 31-oct-2026)
 * Agrupa por jugador las filas del PERFIL de una lista de correcciones del botón de Correcciones_Guerra: solo las de fuente 'perfil' y sin
 * ClanTag (las de Log y Analytics no dicen en qué clan estuvo el jugador). Cada fila: { temporada (RoyaleAPI), semana, clanTag (normalizado,
 * '' si la celda no traía enlace), clanNombre, fecha (YYYY-MM-DD, '' si no vino; Tampermonkey v3.16), ataques, fame, barcos (null si no vino) }.
 * Una semana repetida cuenta una vez y cada lista queda de la más reciente a la más antigua.
 */
function _filasPerfilPorTag_(correcciones) {
  var porTag = {};
  for (var i = 0; i < (correcciones || []).length; i++) {
    var c = correcciones[i] || {};
    if (String(c.fuente || '').trim().toLowerCase() !== CGW_ORIGEN_PERFIL) continue;
    if (String(c.clanTag || '').trim() !== '') continue; // fila de clan (Log o Analytics), no del perfil
    var tag = String(c.tag || '').trim().toUpperCase();
    var temporada = Number(c.temporadaRoyaleApi);
    var semana = Number(c.semana);
    if (!tag || !temporada || !semana) continue;
    var barcosNum = (c.barcos === undefined || c.barcos === null || c.barcos === '') ? null : Number(c.barcos);
    if (!porTag[tag]) porTag[tag] = {};
    porTag[tag][temporada + '|' + semana] = {
      temporada: temporada, semana: semana,
      clanTag: _normalizarClanTagCorreccion(c.clanPerfil),
      clanNombre: String(c.clanPerfilNombre || '').trim(),
      fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(c.fecha || '').trim()) ? String(c.fecha).trim() : '',
      ataques: Number(c.ataquesSemana), fame: Number(c.fame),
      barcos: (barcosNum === null || isNaN(barcosNum)) ? null : barcosNum
    };
  }
  var salida = {};
  Object.keys(porTag).forEach(function (tg) {
    var filas = Object.keys(porTag[tg]).map(function (k) { return porTag[tg][k]; });
    filas.sort(function (a, b) { return (b.temporada - a.temporada) || (b.semana - a.semana); });
    salida[tg] = filas;
  });
  return salida;
}

/**
 * _decidirNuevosDeFilas_(porTag) (§PF307 punto 3; 31-oct-2026)
 * «Cuenta como nuevo» con el mismo criterio de _esNuevoPorTagClan_(): alguna de las TRES filas más recientes del perfil (porTag, de
 * _filasPerfilPorTag_()) es de un clan que NO es Terna, decidido por TAG de clan (CFG.TERNA_TAGS).
 *   - Diferencia con el botón de Nuevos: Tampermonkey no manda la semana en curso desde el perfil (v3.6, §PF237), así que aquí las tres
 *     filas son las tres últimas semanas CERRADAS. Para quien ya lleva la semana en curso en un clan Terna la decisión puede variar en una semana.
 *   - Una fila sin enlace de clan (clanTag vacío) se trata como Terna, igual que el overlay (§PF164): no hay dato para decir otra cosa y
 *     no debe marcar a nadie como nuevo por falta de enlace.
 * Devuelve { nuevos: [tags], evaluados: n (jugadores con filas de perfil), sinEnlace: n (jugadores con alguna fila sin enlace entre las tres) }.
 */
function _decidirNuevosDeFilas_(porTag) {
  var nuevos = [], evaluados = 0, sinEnlace = 0;
  Object.keys(porTag || {}).forEach(function (tg) {
    evaluados++;
    var ultimas = porTag[tg].slice(0, 3);
    var esNuevo = false, faltaEnlace = false;
    for (var j = 0; j < ultimas.length; j++) {
      if (ultimas[j].clanTag === '') { faltaEnlace = true; continue; }
      if (!_clanDeFilaEsTerna_(ultimas[j].clanTag, '', [])) esNuevo = true;
    }
    if (faltaEnlace) sinEnlace++;
    if (esNuevo) nuevos.push(tg);
  });
  return { nuevos: nuevos, evaluados: evaluados, sinEnlace: sinEnlace };
}

/**
 * _nuevosDesdeFilasPerfil_(correcciones) (§PF307 punto 3, pieza 1; SOLO DECIDE, no escribe): atajo de _decidirNuevosDeFilas_(_filasPerfilPorTag_(...)).
 */
function _nuevosDesdeFilasPerfil_(correcciones) {
  return _decidirNuevosDeFilas_(_filasPerfilPorTag_(correcciones));
}

/**
 * _alimentarNuevosDesdeCorrecciones_(correcciones) (§PF307 punto 3, pieza 2; 31-oct-2026; sin probar en Apps Script real)
 * El botón de Correcciones_Guerra (cuentas completas o jugadores elegidos) alimenta la hoja «Nuevos». Se llama desde el endpoint
 * accion=corregirGuerra DESPUÉS de _aplicarCorreccionesGuerra() (fuera de su candado) y NO reenvía nada a Correcciones_Guerra.csv: esas filas ya
 * se guardaron. No se llama desde _importarNuevosYPerfiles_() (el botón de Nuevos), para que un botón no alimente al otro dos veces.
 * Candidatos: los jugadores que cuentan como nuevos por tag (_decidirNuevosDeFilas_) y, además, los que ya tienen fila en «Nuevos» (para que su
 * cuadrícula no se congele, igual que el botón de Nuevos). Un nuevo que NO esté Activo en un clan Terna del Directorio no se agrega (por ejemplo un
 * jugador elegido que ya salió: _purgarNuevosExpulsados() lo borraría después).
 * Registros: todas las semanas CERRADAS del perfil que Tampermonkey v3.16 mandó con fecha, menos las que ya están en el histórico de Guerra
 * (_construirCoberturaPorTag(), como filtra Tampermonkey en el botón de Nuevos). Es necesario mandar todas: _aplicarImportacionNuevos() borra
 * la cuadrícula del candidato y la reescribe con lo recibido. Un candidato sin ningún registro con fecha (Tampermonkey anterior a v3.16, o todas
 * las semanas ya en el histórico) NO se envía: no se borra su cuadrícula. La semana en curso no se toca: es un bloque aparte de «Nuevos».
 * Nombre del clan de cada registro: el que mandó Tampermonkey (clanPerfilNombre); si no vino, el de la hoja Clan por tag (clanes Terna); si
 * tampoco, el propio tag.
 * Sin candado propio, como el endpoint de Nuevos: si ambos botones corren a la vez sobre los mismos jugadores, gana la última escritura.
 * Devuelve { nuevos, evaluados, sinEnlace, candidatos, procesados, filasNuevas, noActivos, sinFecha, sinRegistros, errores[, error] }.
 */
function _alimentarNuevosDesdeCorrecciones_(correcciones) {
  var porTag = _filasPerfilPorTag_(correcciones);
  var det = _decidirNuevosDeFilas_(porTag);
  var resumen = {
    nuevos: det.nuevos, evaluados: det.evaluados, sinEnlace: det.sinEnlace,
    candidatos: 0, procesados: 0, filasNuevas: 0, noActivos: 0, sinFecha: 0, sinRegistros: 0, errores: []
  };
  if (!det.evaluados) return resumen;

  var ss = _getSs();
  var tagsEnHoja = {};
  try {
    tagsEnHoja = _obtenerTagsEnHojaNuevos(ss);
  } catch (eTags) {
    Logger.log('[Nuevos-Correcciones] AVISO: no se pudo leer la lista de tags de «Nuevos» (' + (eTags.message || eTags) + '); solo se consideran los nuevos detectados.');
    tagsEnHoja = {};
  }

  var tagsCand = Object.keys(porTag).filter(function (tg) { return det.nuevos.indexOf(tg) >= 0 || tagsEnHoja[tg] === true; });
  if (!tagsCand.length) return resumen;

  // Los nuevos que todavía no tienen fila solo entran si siguen Activos en un clan Terna.
  var hayNuevoSinFila = tagsCand.some(function (tg) { return tagsEnHoja[tg] !== true; });
  var dirPorTag = null;
  if (hayNuevoSinFila) {
    try {
      dirPorTag = {};
      var dirData = _leerDirectorioFisicoComoDC(ss);
      for (var d = 0; d < dirData.length; d++) {
        var tgD = String(dirData[d][DC.TAG - 1] || '').trim().toUpperCase();
        if (tgD) dirPorTag[tgD] = dirData[d];
      }
    } catch (eDir) {
      resumen.error = 'No se pudo leer el Directorio (' + (eDir.message || eDir) + '); no se agregó ningún nuevo a «Nuevos».';
      Logger.log('[Nuevos-Correcciones] ' + resumen.error);
      return resumen;
    }
  }

  var cobertura = {};
  try {
    var cobBruta = _construirCoberturaPorTag();
    Object.keys(cobBruta).forEach(function (k) { cobertura[String(k).trim().toUpperCase()] = cobBruta[k]; });
  } catch (eCob) {
    // Sin la cobertura se escribirían en la cuadrícula semanas ya migradas al histórico: mejor no tocar «Nuevos».
    resumen.error = 'No se pudo calcular la cobertura de Guerra (' + (eCob.message || eCob) + '); no se escribió en «Nuevos».';
    Logger.log('[Nuevos-Correcciones] ' + resumen.error);
    return resumen;
  }

  var nombresTerna = {};
  try { nombresTerna = _mapaNombresClanTerna_(CFG.TERNA_TAGS); } catch (eNom) { nombresTerna = {}; }

  var candidatos = [];
  tagsCand.forEach(function (tg) {
    if (tagsEnHoja[tg] !== true) {
      var dRow = dirPorTag && dirPorTag[tg];
      var activoEnTerna = dRow && String(dRow[DC.ESTADO - 1]) === 'Activo' && CFG.TERNA_TAGS.indexOf(String(dRow[DC.CLAN_TAG - 1])) >= 0;
      if (!activoEnTerna) { resumen.noActivos++; return; }
    }
    var cubiertas = {};
    (cobertura[tg] || []).forEach(function (et) { cubiertas[et] = true; });
    var registros = [];
    porTag[tg].forEach(function (f) {
      if (cubiertas[f.temporada + '-' + f.semana]) return;
      if (!f.fecha) { resumen.sinFecha++; return; }
      registros.push({
        temporada: f.temporada + '-' + f.semana, fecha: f.fecha,
        clan: f.clanNombre || nombresTerna[f.clanTag] || f.clanTag || '', clanTag: f.clanTag,
        ataques: f.ataques, fame: f.fame, barcos: (f.barcos === null ? '' : f.barcos)
      });
    });
    if (!registros.length) { resumen.sinRegistros++; return; }
    candidatos.push({ tag: tg, registros: registros });
  });

  resumen.candidatos = candidatos.length;
  if (candidatos.length) {
    var r = _aplicarImportacionNuevos(candidatos, { desdeEnvio: true }); // PF794
    resumen.procesados = (r && r.procesados) || 0;
    resumen.filasNuevas = (r && r.filasNuevas) || 0;
    if (r && r.errores && r.errores.length) resumen.errores = r.errores.slice(0, 20);
    if (r && r.ok === false && r.error) resumen.error = r.error;
  }
  Logger.log('[Nuevos-Correcciones] ' + det.evaluados + ' jugador(es) con perfil, ' + det.nuevos.length + ' nuevo(s) por tag, ' + candidatos.length +
    ' candidato(s) enviados a «Nuevos» (procesados ' + resumen.procesados + ', filas nuevas ' + resumen.filasNuevas + '); sin fecha: ' + resumen.sinFecha +
    ', sin registros: ' + resumen.sinRegistros + ', no activos: ' + resumen.noActivos + '.');
  return resumen;
}

/**
 * _aplicarImportacionNuevos(candidatosPayload) [→ Contexto_Base_Web.md §14B073]
 */
function _aplicarImportacionNuevos(candidatosPayload, opciones) {
  if (opciones && opciones.desdeEnvio) return _importarNuevosDesdeEnvio_(candidatosPayload); // PF797
  var migracionPendiente = false;
  if (!candidatosPayload || !candidatosPayload.length) {
    return { ok: false, error: 'Sin candidatos en el payload.', procesados: 0 };
  }

  // FIX (06-ago-2026, puntos 4 y 5 del pedido): respaldo crudo de cada [→ Contexto_Base_Web.md §14B040]
  // §PF575 (24-nov-2026): opciones.sinSnapshot lo pone _sembrarNuevosDesdeDirectorio_(): sus filas nacen sin registros de RoyaleAPI y no deben quedar en el respaldo crudo (Correcciones_Nuevos.csv / ClanSystem_Debug_ImportNuevos.json). El resto de los llamadores no pasa opciones y todo sigue igual.
  if (!(opciones && opciones.sinSnapshot)) _guardarSnapshotDebugImportacionNuevos(candidatosPayload);

  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh) return { ok: false, error: 'Hoja "Nuevos" no encontrada.', procesados: 0 };

  var tMedAp_ = _medidorEmpieza_('Nuevos (importación): bloques de fecha, Directorio e inserción de filas'); // §PF731b
  // 1) FIX (09-ago-2026): en vez de recolectar TODAS las fechas del payload [→ Contexto_Base_Web.md §14B041]
  var fechasNecesarias = _seleccionarFechasNuevasNecesariasNuevos(sh, candidatosPayload);
  _asegurarBloquesParaFechas(sh, fechasNecesarias);
  var fechasHeader = _leerBloquesFechaNuevos(sh);

  // El ancho real de la cuadrícula puede ser mayor a GRID_WIDTH_NUEVOS (20 = [→ Contexto_Base_Web.md §14B042]
  var anchoGridActual = sh.getLastColumn() - COL_INICIO_GRID_NUEVOS + 1;

  // 2) Mapa Tag -> fila existente (desde NUEVOS_FILA_DATOS_INICIO).
  var lastRow = sh.getLastRow();
  var tagAFila = {};
  if (lastRow >= NUEVOS_FILA_DATOS_INICIO) {
    var tagsExistentes = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.TAG,
      lastRow - NUEVOS_FILA_DATOS_INICIO + 1, 1).getValues();
    for (var i = 0; i < tagsExistentes.length; i++) {
      var t = String(tagsExistentes[i][0] || '').trim().toUpperCase();
      if (t) tagAFila[t] = NUEVOS_FILA_DATOS_INICIO + i;
    }
  }

  // 3) Datos frescos del Directorio, para refrescar las columnas fijas
  //    (Nombre, Nom_Multi, Clan, Nivel, Copas, V_Guerra, Inactividad).
  var dirData = _leerDirectorioFisicoComoDC(ss);
  var dirPorTag = {};
  for (var j = 0; j < dirData.length; j++) {
    var tg = String(dirData[j][DC.TAG - 1] || '').trim().toUpperCase();
    if (tg) dirPorTag[tg] = dirData[j];
  }

  // FIX (13-ago-2026, pedido del usuario): "los nuevos se agregan al final [→ Contexto_Base_Web.md §14B043]
  var tagsNuevos = _insertarNuevosCandidatosOrdenadosPorClan(sh, candidatosPayload, tagAFila, dirPorTag);

  _medidorTermina_('Nuevos (importación): bloques, Directorio e inserción', tMedAp_, tagsNuevos.length + ' fila(s) nueva(s)');
  tMedAp_ = _medidorEmpieza_('Nuevos (importación): escribir las filas de los candidatos (' + candidatosPayload.length + ')');

  var procesados = 0, filasNuevas = tagsNuevos.length, celdasEscritas = 0, registrosOmitidos = 0;
  // FIX (06-ago-2026): errores individuales por candidato — ver comentario [→ Contexto_Base_Web.md §14B044]
  var errores = [];

  for (var c = 0; c < candidatosPayload.length; c++) {
    var cand = candidatosPayload[c] || {};
    var tag = String(cand.tag || '').trim().toUpperCase();
    if (!tag) continue;
    var registros = cand.registros || [];

    // FIX (06-ago-2026): cada candidato se procesa en su propio try/catch. [→ Contexto_Base_Web.md §14B045]
    try {
      var fila = tagAFila[tag];
      if (!fila) {
        // Red de seguridad: no debería pasar, _insertarNuevosCandidatosOrdenadosPorClan() [→ Contexto_Base_Web.md §14B046]
        fila = Math.max(sh.getLastRow() + 1, NUEVOS_FILA_DATOS_INICIO);
        tagAFila[tag] = fila;
      }

      // --- Columnas fijas: refrescar desde Directorio si el tag sigue [→ Contexto_Base_Web.md §14B047]
      var dRow = dirPorTag[tag];
      var fijasActuales = (fila <= sh.getLastRow())
        ? sh.getRange(fila, 1, 1, NC_TOTAL_FIJAS).getValues()[0]
        : new Array(NC_TOTAL_FIJAS).fill('');

      var fijas = fijasActuales.slice();
      fijas[NC.TAG - 1] = tag;
      if (dRow) {
        fijas[NC.NOMBRE - 1]      = dRow[DC.NOMBRE - 1];
        fijas[NC.NOM_MULTI - 1]   = dRow[DC.NOM_MULTI - 1];
        fijas[NC.CLAN - 1]        = dRow[DC.CLAN - 1];
        fijas[NC.NIVEL - 1]       = dRow[DC.NIVEL - 1];
        fijas[NC.COPAS - 1]       = dRow[DC.COPAS - 1];
        fijas[NC.V_GUERRA - 1]    = dRow[DC.V_GUERRA - 1];
        fijas[NC.INACTIVIDAD - 1] = dRow[DC.INACTIVIDAD - 1];
        fijas[NC.CELULAR - 1]     = dRow[DC.CELULAR - 1];
      }
      // NC.ROYALE_API se deja tal cual venía en fijasActuales aquí (no se [→ Contexto_Base_Web.md §14B048]
      sh.getRange(fila, 1, 1, NC_TOTAL_FIJAS).setValues([fijas]);

      // --- RoyaleAPI: enlace clicable generado directo desde el Tag, [→ Contexto_Base_Web.md §14B049]
      sh.getRange(fila, NC.ROYALE_API).setRichTextValue(
        makeLink('Link', 'https://royaleapi.com/player/' + cleanTag(tag) + '/')
      );

      // --- Cuadrícula: limpiar el bloque completo de esta fila ANTES de [→ Contexto_Base_Web.md §14B050]
      sh.getRange(fila, COL_INICIO_GRID_NUEVOS, 1, anchoGridActual).clearContent();

      for (var r = 0; r < registros.length; r++) {
        var reg = registros[r] || {};
        var fechaReg = _parseFechaISONuevos(reg.fecha);
        if (!fechaReg) { registrosOmitidos++; continue; }

        // Con _asegurarBloquesParaFechas() ya corrido arriba, esto en la [→ Contexto_Base_Web.md §14B051]
        var bloque = _buscarBloquePorFechaNuevos(fechasHeader, fechaReg);
        if (!bloque) { registrosOmitidos++; continue; }

        var colBase = bloque.col;
        var clanVal    = (reg.clan !== undefined && reg.clan !== null) ? String(reg.clan) : '';
        var ataquesVal = (reg.ataques === '' || reg.ataques === null || reg.ataques === undefined) ? '' : Number(reg.ataques);
        var fameVal    = (reg.fame    === '' || reg.fame    === null || reg.fame    === undefined) ? '' : Number(reg.fame);
        var barcosVal  = (reg.barcos  === '' || reg.barcos  === null || reg.barcos  === undefined) ? '' : Number(reg.barcos);

        sh.getRange(fila, colBase + OFFN.CLAN,    1, 1).setValue(clanVal);
        sh.getRange(fila, colBase + OFFN.ATAQUES, 1, 1).setValue(ataquesVal);
        sh.getRange(fila, colBase + OFFN.FAME,    1, 1).setValue(fameVal);
        sh.getRange(fila, colBase + OFFN.BARCOS,  1, 1).setValue(barcosVal);
        celdasEscritas += 4;
      }

      procesados++;
    } catch (errCand) {
      errores.push({ tag: tag, error: errCand.message || String(errCand) });
      Logger.log('[Nuevos-RoyaleAPI] Error procesando ' + tag + ': ' + (errCand.message || errCand));
    }
  }

  _medidorTermina_('Nuevos (importación): escribir las filas de los candidatos', tMedAp_);
  tMedAp_ = _medidorEmpieza_('Nuevos (importación): migrar a histórico');

  // FASE 9 (Consolidado_Cambios_Pendientes_Guerra.md, punto 3): migra a [→ Contexto_Base_Web.md §14B052]
  try {
    var statsMigracion = _migrarNuevosAHistorico(candidatosPayload);
    migracionPendiente = !!statsMigracion.pausadasPorRestauracion; // PF797: la cola la reintenta
    if (statsMigracion.clavesMigradas > 0 || statsMigracion.descartadosPorMembresia > 0) {
      Logger.log('[Nuevos-RoyaleAPI] Migración a histórico: ' + statsMigracion.clavesMigradas +
        ' semana(s) nueva(s) agregada(s) a Guerra/Backup_Guerra.csv en ' +
        statsMigracion.temporadasProcesadas + ' temporada(s) (' +
        statsMigracion.clavesYaExistian + ' ya existían, sin tocar; ' +
        // FIX (30-ago-2026): visibilidad de la verificación cruzada contra
        // Historial_I/S — ver docblock de _migrarNuevosAHistorico().
        statsMigracion.descartadosPorMembresia + ' descartado(s) por Historial_I/S (nombre de clan ' +
        'coincidía con Terna pero el Tag no estuvo ahí esa fecha); ' +
        statsMigracion.sinHistorialParaVerificar + ' migrado(s) sin poder verificar por falta de Historial_I/S).');
    }
  } catch (errMigracion) {
    migracionPendiente = true;
    Logger.log('[Nuevos-RoyaleAPI] AVISO: _migrarNuevosAHistorico() falló (' +
      (errMigracion.message || errMigracion) + '). La importación de "Nuevos" continúa igual.');
  }

  _medidorTermina_('Nuevos (importación): migrar a histórico', tMedAp_);
  tMedAp_ = _medidorEmpieza_('Nuevos (importación): purgar establecidos');

  // FIX (14-ago-2026, pedido usuario): autolimpieza de candidatos ya [→ Contexto_Base_Web.md §14B053]
  _purgarNuevosEstablecidos(sh);
  _medidorTermina_('Nuevos (importación): purgar establecidos', tMedAp_);
  tMedAp_ = _medidorEmpieza_('Nuevos (importación): numeración, bordes, formatos y enlaces');

  var lastRowFinal = sh.getLastRow();
  if (lastRowFinal >= NUEVOS_FILA_DATOS_INICIO) {
    // Renumerar N° de forma continua.
    var numFilas = lastRowFinal - NUEVOS_FILA_DATOS_INICIO + 1;
    var numCol = [];
    for (var n = 0; n < numFilas; n++) numCol.push([n + 1]);
    sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NUM, numFilas, 1).setValues(numCol);
    applyBorderCenter(sh.getRange(NUEVOS_FILA_DATOS_INICIO, 1, numFilas,
      sh.getLastColumn()));

    // FIX (06-ago-2026): mismo formato numérico que ya usa el resto del [→ Contexto_Base_Web.md §14B054]
    var COLS_NUMERICAS_NUEVOS_ = [NC.NIVEL, NC.COPAS, NC.V_GUERRA, NC.INACTIVIDAD];
    for (var cn = 0; cn < COLS_NUMERICAS_NUEVOS_.length; cn++) {
      sh.getRange(NUEVOS_FILA_DATOS_INICIO, COLS_NUMERICAS_NUEVOS_[cn], numFilas, 1)
        .setNumberFormat('#,##0');
    }
    sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.CELULAR, numFilas, 1)
      .setNumberFormat('### ### ### ###');

    // FIX (09-ago-2026): mismo caso que Control (ver _limpiarLinksAccidentalesEnHoja(sh,3) [→ Contexto_Base_Web.md §14B055]
    _limpiarLinksAccidentalesEnHoja(sh, NUEVOS_FILA_HEADERS);

    // FIX (pedido usuario): antes, el formato numérico de la cuadrícula [→ Contexto_Base_Web.md §14B056]
    _medidorTermina_('Nuevos (importación): numeración, bordes, formatos y enlaces', tMedAp_);
    _actualizarSemanaActualNuevos(sh);
    tMedAp_ = _medidorEmpieza_('Nuevos (importación): reordenar las filas'); // §PF731b
    _reordenarFilasNuevosPorClanYNombre(sh);
    _medidorTermina_('Nuevos (importación): reordenar las filas', tMedAp_);
    tMedAp_ = _medidorEmpieza_('Nuevos (importación): formato condicional, orden de bloques y formato de la cuadrícula');
    _aplicarTodoFormatoCondicionalNuevos(sh);
    _ordenarBloquesFechaNuevos(sh);
    _actualizarFormatoGridNuevos(sh);
    _medidorTermina_('Nuevos (importación): formato condicional, orden de bloques y cuadrícula', tMedAp_);
  }

  tMedAp_ = _medidorEmpieza_('Nuevos (importación): ajustar el filtro');
  _ajustarFiltroNuevos_(sh); // §PF581: las filas agregadas al final quedan dentro del filtro
  _medidorTermina_('Nuevos (importación): ajustar el filtro', tMedAp_);

  Logger.log('[Nuevos-RoyaleAPI] Procesados: ' + procesados + ', filas nuevas: ' + filasNuevas +
    ', celdas escritas: ' + celdasEscritas + ', registros omitidos (fecha inválida): ' + registrosOmitidos +
    ', errores individuales: ' + errores.length + '.');

  return { ok: true, procesados: procesados, filasNuevas: filasNuevas, registrosOmitidos: registrosOmitidos, errores: errores, migracionPendiente: migracionPendiente };
}

/**
 * _guardarSnapshotDebugImportacionNuevos(candidatosPayload) [→ Contexto_Base_Web.md §14B069]
 */
function _guardarSnapshotDebugImportacionNuevos(candidatosPayload) {
  try {
    var mapa = _cargarSnapshotDebugNuevos();
    var ahoraISO = new Date().toISOString();

    // 1) Fusionar lo recibido en este envío.
    for (var i = 0; i < (candidatosPayload || []).length; i++) {
      var cand = candidatosPayload[i] || {};
      var tag = String(cand.tag || '').trim().toUpperCase();
      if (!tag) continue;
      mapa[tag] = {
        tag: tag,
        fechaImportacion: ahoraISO,
        registros: cand.registros || []
      };
    }

    // 2) Purgar Tags ya establecidos (>= 3 semanas de guerra Terna). [→ Contexto_Base_Web.md §14B070]
    var mapaSemanas = _construirMapaSemanasGuerraTerna();
    var purgados = 0;
    for (var t in mapa) {
      if (_esEstablecidoEnTerna_(t, mapaSemanas)) {
        delete mapa[t];
        purgados++;
      }
    }

    // 3a) Guardar JSON completo.
    var folder = DriveApp.getFolderById(DRIVE_FOLDER_ID_OTROS);
    var filesJson = folder.getFilesByName(NOMBRE_JSON_DEBUG_NUEVOS);
    var contentJson = JSON.stringify(mapa, null, 2);
    if (filesJson.hasNext()) {
      _setContentConConteo_(filesJson.next(), contentJson);
    } else {
      _createFileConConteo_(folder, NOMBRE_JSON_DEBUG_NUEVOS, contentJson, MimeType.PLAIN_TEXT);
    }

    // 3b) Guardar CSV aplanado (una fila por registro individual, para [→ Contexto_Base_Web.md §14B071]
    // §PF253 (25-oct-2026): columna 9 «ClanTag» (tag del clan del registro; vacío si la celda de RoyaleAPI no tenía enlace). Va AL FINAL para no mover las 8 que lee _restaurarNuevosDesdeCsvDebug(). La hoja «Nuevos» sigue mostrando solo el nombre del clan.
    var filasCsv = [['Tag', 'Temporada', 'Fecha', 'Fecha_TS', 'Clan', 'Ataques', 'Fame', 'Barcos', 'ClanTag']];
    for (var t2 in mapa) {
      var entrada = mapa[t2];
      var registros = entrada.registros || [];
      if (registros.length === 0) {
        filasCsv.push([t2, '', '', '', '', '', '', '', '']);
        continue;
      }
      for (var r = 0; r < registros.length; r++) {
        var reg = registros[r] || {};
        var fechaAjustada = _parseFechaISONuevos(reg.fecha);
        var fechaTexto = fechaAjustada ? Utilities.formatDate(fechaAjustada, Session.getScriptTimeZone(), 'dd/MM/yyyy') : (reg.fecha || '');
        var fechaTs = fechaAjustada ? fechaAjustada.getTime() : '';
        filasCsv.push([t2, reg.temporada || '', fechaTexto, fechaTs, reg.clan || '', reg.ataques, reg.fame, reg.barcos, String(reg.clanTag || '').trim().toUpperCase()]);
      }
    }
    var contentCsv = filasCsv.map(function (fila) {
      return fila.map(function (v) {
        var s = (v === undefined || v === null) ? '' : String(v);
        if (s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0) {
          return '"' + s.replace(/"/g, '""') + '"';
        }
        return s;
      }).join(',');
    }).join('\r\n');
    _saveCSVToDrive(NOMBRE_CSV_DEBUG_NUEVOS, contentCsv);

    Logger.log('[Nuevos-Debug] Snapshot actualizado: ' + Object.keys(mapa).length +
      ' Tag(s) vigentes, ' + purgados + ' purgado(s) por alcanzar ' +
      SEMANAS_MIN_PARA_PURGAR_DEBUG_NUEVOS + '+ semanas de guerra Terna.');
  } catch (e) {
    Logger.log('[Nuevos-Debug] Error guardando snapshot de depuración: ' + e.message);
  }
}

/**
 * _cargarSnapshotDebugNuevos() [→ Contexto_Base_Web.md §14B063]
 */
function _cargarSnapshotDebugNuevos() {
  var mapa = {};
  try {
    var folder = DriveApp.getFolderById(DRIVE_FOLDER_ID_OTROS);
    var files = folder.getFilesByName(NOMBRE_JSON_DEBUG_NUEVOS);
    if (files.hasNext()) {
      mapa = JSON.parse(files.next().getBlob().getDataAsString('UTF-8')) || {};
    }
  } catch (e) {
    Logger.log('[Nuevos-Debug] Error leyendo ' + NOMBRE_JSON_DEBUG_NUEVOS + ': ' + e.message);
  }
  return mapa;
}

// POST — aplicar lo que el userscript detectó como "nuevo" [→ Contexto_Base_Web.md §14B072]
/**
 * _insertarNuevosCandidatosOrdenadosPorClan(sh, candidatosPayload, tagAFila, dirPorTag) [→ Contexto_Base_Web.md §14B074]
 */
function _insertarNuevosCandidatosOrdenadosPorClan(sh, candidatosPayload, tagAFila, dirPorTag) {
  var ss = sh.getParent();
  var ordenClan = _getOrdenClanHoja(ss);

  // 1) Candidatos realmente nuevos (sin fila todavía), sin duplicados
  //    dentro del propio payload.
  var nuevosTags = [];
  var vistos = {};
  for (var i = 0; i < candidatosPayload.length; i++) {
    var tag = String((candidatosPayload[i] || {}).tag || '').trim().toUpperCase();
    if (!tag || vistos[tag] || tagAFila[tag]) continue;
    vistos[tag] = true;
    nuevosTags.push(tag);
  }
  if (nuevosTags.length === 0) return [];

  function _claveOrden(tag) {
    var d = dirPorTag[tag];
    var nombreClan = d ? String(d[DC.CLAN - 1] || '').trim().toLowerCase() : '';
    var clanOrden  = (nombreClan && ordenClan[nombreClan] !== undefined) ? ordenClan[nombreClan] : 999;
    var nombre     = d ? String(d[DC.NOM_MULTI - 1] || d[DC.NOMBRE - 1] || '').trim().toLowerCase() : '';
    return { clanOrden: clanOrden, nombre: nombre };
  }

  // 2) Ordenar los candidatos nuevos entre sí: Clan (orden de la hoja
  //    Clan) -> Nombre.
  nuevosTags.sort(function (a, b) {
    var ca = _claveOrden(a), cb = _claveOrden(b);
    if (ca.clanOrden !== cb.clanOrden) return ca.clanOrden - cb.clanOrden;
    if (ca.nombre !== cb.nombre) return ca.nombre < cb.nombre ? -1 : 1;
    return 0;
  });

  // 3) Insertar cada candidato en su posición correcta, comparando contra [→ Contexto_Base_Web.md §14B075]
  var proximaFilaAlFinal = sh.getLastRow() + 1;
  for (var n = 0; n < nuevosTags.length; n++) {
    var tagNuevo = nuevosTags[n];
    var claveNuevo = _claveOrden(tagNuevo);

    var lastRow = sh.getLastRow();
    var filaDestino = Math.max(proximaFilaAlFinal, lastRow + 1); // por defecto, al final de todo
    var vaAlFinal = true;
    if (lastRow >= NUEVOS_FILA_DATOS_INICIO) {
      var numFilasExistentes = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;
      var datosExistentes = sh.getRange(NUEVOS_FILA_DATOS_INICIO, 1, numFilasExistentes, NC_TOTAL_FIJAS).getValues();
      for (var r = 0; r < datosExistentes.length; r++) {
        var clanExistente = String(datosExistentes[r][NC.CLAN - 1] || '').trim().toLowerCase();
        var ordenExistente = (clanExistente && ordenClan[clanExistente] !== undefined) ? ordenClan[clanExistente] : 999;
        var nombreExistente = String(datosExistentes[r][NC.NOM_MULTI - 1] || datosExistentes[r][NC.NOMBRE - 1] || '').trim().toLowerCase();

        var vaDespues = (ordenExistente > claveNuevo.clanOrden) ||
          (ordenExistente === claveNuevo.clanOrden && nombreExistente > claveNuevo.nombre);
        if (vaDespues) {
          filaDestino = NUEVOS_FILA_DATOS_INICIO + r;
          vaAlFinal = false;
          break;
        }
      }
    }

    if (vaAlFinal) {
      // Al final de todo: todavía no hay nada físico que insertar (la fila [→ Contexto_Base_Web.md §14B076]
      proximaFilaAlFinal = filaDestino + 1;
    } else {
      sh.insertRowBefore(filaDestino);
      // Cualquier tag cuya fila ya asignada (de una vuelta anterior de [→ Contexto_Base_Web.md §14B077]
      for (var tagShift in tagAFila) {
        if (tagAFila[tagShift] >= filaDestino) tagAFila[tagShift]++;
      }
      if (proximaFilaAlFinal >= filaDestino) proximaFilaAlFinal++;
    }
    tagAFila[tagNuevo] = filaDestino;
  }

  return nuevosTags;
}

// ----- Pase a histórico -----

// PF794/PF797 (H-080): un envío web no escribe las hojas «Nuevos» ni Guerra mientras otra ejecución tiene la marca (runGuerra, cadenas). Se guarda en una cola
// de Drive y se importa en una continuación. Repetir una importación actualiza la fila del tag y no duplica Guerra. [→ Contexto_Base_Web.md §PF797]
var COLA_MIGRACION_NUEVOS_ARCHIVO = 'Cola_Migracion_Nuevos.json';
var COLA_MIGRACION_NUEVOS_MAX_INTENTOS = 30;

function _importarNuevosDesdeEnvio_(candidatosPayload) {
  if (!candidatosPayload || !candidatosPayload.length) return _aplicarImportacionNuevos(candidatosPayload);
  // PF798: con envíos en cola, el nuevo va detrás; si entrara antes, el más antiguo pisaría sus datos al importarse.
  var hayCola = _colaMigracionNuevos_().length > 0;
  if (hayCola || !_adquirirLockEjecucion('_importarNuevosDesdeEnvio_')) {
    _colaMigracionNuevos_(function (cola) { cola.push({ id: Utilities.getUuid(), candidatos: candidatosPayload }); return cola; });
    PropertiesService.getScriptProperties().deleteProperty('COLA_MIGRACION_NUEVOS_INTENTOS');
    _programarContinuacion('_migrarNuevosPendientes_');
    Logger.log('[Nuevos-RoyaleAPI] Hay otra ejecución en curso o envíos en cola: ' + candidatosPayload.length + ' candidato(s) quedaron en cola y se importan después.');
    return { ok: true, procesados: 0, filasNuevas: 0, registrosOmitidos: 0, errores: [], enCola: candidatosPayload.length };
  }
  try {
    return _aplicarImportacionNuevos(candidatosPayload);
  } finally {
    _liberarLockEjecucion();
  }
}

// Lee la cola y, si se pasa «cambiar», la reescribe; todo con el candado del script para que dos envíos no se pisen.
function _colaMigracionNuevos_(cambiar) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var carpeta = _getCsvSubcarpeta_('Tampermonkey', true);
    var it = carpeta.getFilesByName(COLA_MIGRACION_NUEVOS_ARCHIVO);
    var archivo = it.hasNext() ? it.next() : null;
    var cola = archivo ? JSON.parse(archivo.getBlob().getDataAsString('UTF-8') || '[]') : [];
    if (cambiar) {
      cola = cambiar(cola);
      var texto = JSON.stringify(cola);
      if (archivo) _setContentConConteo_(archivo, texto);
      else _createFileConConteo_(carpeta, COLA_MIGRACION_NUEVOS_ARCHIVO, texto, 'application/json');
    }
    return cola;
  } finally {
    lock.releaseLock();
  }
}

function _migrarNuevosPendientes_() {
  _borrarTriggersDeContinuacion('_migrarNuevosPendientes_');
  var props = PropertiesService.getScriptProperties();
  var cola = _colaMigracionNuevos_();
  if (!cola.length) return;
  var falla = false, hechos = {};
  if (_adquirirLockEjecucion('_migrarNuevosPendientes_')) {
    var t0 = Date.now();
    var tagsRetenidos = {}; // PF799: tags de envíos que fallaron; los posteriores con esos tags esperan para no adelantarse
    var tagsDe = function (x) { return x.candidatos.map(function (c) { return String((c && c.tag) || '').trim().toUpperCase(); }); };
    var retener = function (x) { falla = true; tagsDe(x).forEach(function (t) { tagsRetenidos[t] = true; }); };
    try {
      for (var i = 0; i < cola.length && Date.now() - t0 < 240000; i++) {
        if (tagsDe(cola[i]).some(function (t) { return tagsRetenidos[t]; })) { retener(cola[i]); continue; }
        try {
          var r = _aplicarImportacionNuevos(cola[i].candidatos);
          if (!r.ok || r.migracionPendiente || (r.errores && r.errores.length)) retener(cola[i]);
          else {
            hechos[cola[i].id] = true;
            // Se quita de la cola al momento: si la ejecución se corta, no se repite lo ya importado.
            _colaMigracionNuevos_(function (actual) { return actual.filter(function (x) { return !hechos[x.id]; }); });
          }
        } catch (e) {
          retener(cola[i]);
          Logger.log('[Nuevos-RoyaleAPI] Cola de importación: falló un envío (' + (e.message || e) + '); se conserva.');
        }
        _refrescarLockEjecucion('_migrarNuevosPendientes_');
      }
    } finally {
      _liberarLockEjecucion();
    }
  } // PF795: con el sistema ocupado no se gasta un reintento; se vuelve a programar hasta que se libere
  var quedan = _colaMigracionNuevos_(function (actual) { return actual.filter(function (x) { return !hechos[x.id]; }); }).length;
  Logger.log('[Nuevos-RoyaleAPI] Cola de importación: ' + Object.keys(hechos).length + ' envío(s) aplicado(s), ' + quedan + ' pendiente(s).');
  var previos = Number(props.getProperty('COLA_MIGRACION_NUEVOS_INTENTOS') || 0);
  var intentos = falla ? previos + 1 : (Object.keys(hechos).length ? 0 : previos);
  if (quedan && intentos < COLA_MIGRACION_NUEVOS_MAX_INTENTOS) {
    props.setProperty('COLA_MIGRACION_NUEVOS_INTENTOS', String(intentos));
    _programarContinuacion('_migrarNuevosPendientes_');
  } else {
    props.deleteProperty('COLA_MIGRACION_NUEVOS_INTENTOS');
    if (quedan) Logger.log('[Nuevos-RoyaleAPI] Cola de importación: se dejó de reintentar; tras ' + intentos + ' errores; el próximo envío que encuentre el sistema ocupado la reprograma.');
  }
}

/**
 * _migrarNuevosAHistorico(candidatosPayload) [→ Contexto_Base_Web.md §14B124]
 */
function _migrarNuevosAHistorico(candidatosPayload) {
  var statsGlobal = {
    temporadasProcesadas: 0, clavesMigradas: 0, clavesYaExistian: 0,
    descartadosPorMembresia: 0, sinHistorialParaVerificar: 0, pausadasPorRestauracion: 0
  };
  if (!candidatosPayload || !candidatosPayload.length) return statsGlobal;
  // §PF731b (10-dic-2026): sin ningún registro (la siembra desde el Directorio) no hay nada que migrar; no se leen la hoja Clan ni Historial_I/S.
  if (!candidatosPayload.some(function (c) { return c && c.registros && c.registros.length; })) return statsGlobal;

  var ctxReal = _getCtx();
  var offsetRoyaleApi = _getTemporadaOffsetRoyaleApi();
  var nombreClanATag = _mapaNombreClanATagTerna();
  // FIX (30-ago-2026): verificación cruzada e independiente del nombre de [→ Contexto_Base_Web.md §14B125]
  var ventanasPorTag = _construirVentanasMembresiaTernaPorTag();

  // 1) Agrupar registros -> por Temporada(propia), lista de entradas a
  //    migrar { tag, semana, ataquesSemana, fame, barcos, temporadaRoyaleApi }.
  var porTemporada = {};
  for (var c = 0; c < candidatosPayload.length; c++) {
    var cand = candidatosPayload[c] || {};
    var tag = String(cand.tag || '').trim().toUpperCase();
    if (!tag) continue;
    var registros = cand.registros || [];

    for (var r = 0; r < registros.length; r++) {
      var reg = registros[r] || {};

      // Punto 3: SOLO clanes Terna. reg.clan es el nombre tal cual lo [→ Contexto_Base_Web.md §14B126]
      // §PF401 (6-nov-2026): los clanes se comparan por TAG; el nombre solo se usa si el registro no trae clanTag (CSV anteriores a §PF253). Antes un clan de afuera con el mismo nombre que uno Terna se aceptaba como Terna.
      var clanNombreReg = String(reg.clan || '').trim().toLowerCase();
      var clanTagReg = null;
      var tagCrudoReg = String(reg.clanTag || '').trim().toUpperCase();
      if (tagCrudoReg) {
        if (tagCrudoReg.charAt(0) !== '#') tagCrudoReg = '#' + tagCrudoReg;
        clanTagReg = (CFG.TERNA_TAGS.indexOf(tagCrudoReg) >= 0) ? tagCrudoReg : null;
      } else if (clanNombreReg) {
        clanTagReg = nombreClanATag[clanNombreReg] || null;
      }
      if (!clanTagReg) continue;

      var fechaReg = _parseFechaISONuevos(reg.fecha);
      if (!fechaReg) continue;

      // FIX (30-ago-2026): el nombre de clan ya no alcanza por sí solo —
      // se cruza contra Historial_I/S antes de aceptar el registro.
      var verificacionMembresia = _tagEstuvoEnTernaEnFecha(tag, fechaReg, ventanasPorTag);
      if (verificacionMembresia === false) {
        statsGlobal.descartadosPorMembresia++;
        Logger.log('[Nuevos-RoyaleAPI] _migrarNuevosAHistorico(): descartado Tag=' + tag +
          ' Fecha=' + fechaReg + ' ClanReportado="' + reg.clan + '" — Historial_I/S confirma que ' +
          'este Tag NO estuvo en ningún clan Terna esa fecha (posible bug de Tampermonkey o ' +
          'coincidencia de nombre con un clan rival). No se reconstruye.');
        continue;
      }
      if (verificacionMembresia === null) statsGlobal.sinHistorialParaVerificar++;

      var ts = _fechaATemporadaSemana(fechaReg);
      if (!ts) continue; // fecha fuera de rango de CFG.REF_DEFAULT, o inválida

      var ataquesVal = (reg.ataques === '' || reg.ataques === null || reg.ataques === undefined) ? null : Number(reg.ataques);
      var fameVal    = (reg.fame    === '' || reg.fame    === null || reg.fame    === undefined) ? null : Number(reg.fame);
      var barcosVal  = (reg.barcos  === '' || reg.barcos  === null || reg.barcos  === undefined) ? null : Number(reg.barcos);
      if (ataquesVal === null && fameVal === null && barcosVal === null) continue; // registro totalmente vacío, nada que migrar

      if (!porTemporada[ts.temporadaPropia]) porTemporada[ts.temporadaPropia] = [];
      porTemporada[ts.temporadaPropia].push({
        tag: tag,
        semana: ts.semana,
        ataquesSemana: ataquesVal || 0,
        fame: fameVal || 0,
        barcos: barcosVal, // null se preserva tal cual -- _reconstruirSemanaDesdeCero() ya sabe tratarlo como "sin dato"
        clanTag: clanTagReg, // 31-oct-2026: clan que reporta Nuevos; la fila de Guerra es única por día, Tag y clan
        temporadaRoyaleApi: ts.temporadaPropia + offsetRoyaleApi
      });
    }
  }

  // 2) Por cada temporada distinta presente en el lote: cargar la fuente [→ Contexto_Base_Web.md §14B127]
  var temporadasKeys = Object.keys(porTemporada);
  for (var t = 0; t < temporadasKeys.length; t++) {
    var temporadaPropia = Number(temporadasKeys[t]);
    var entradas = porTemporada[temporadasKeys[t]];

    var fuente = _cargarFuenteGuerraParaTemporada(temporadaPropia, ctxReal.temporada);
    if (!fuente) {
      Logger.log('[Nuevos-RoyaleAPI] _migrarNuevosAHistorico(): no se pudo cargar la fuente de Guerra para temporada ' +
        temporadaPropia + ' (hoja Guerra no encontrada). Se omite esa temporada.');
      continue;
    }

    // 31-oct-2026: si la temporada es la de la hoja Guerra y la hoja aún no terminó de restaurarse desde Backup_Guerra.csv (por ejemplo,
    // justo después de un Demoler), no se escribe nada ahora: la regla de no pisado solo mira lo que ya hay en la hoja y no vería lo que
    // todavía falta restaurar, así que las semanas se escribirían antes y la restauración las dejaría repetidas o fuera de orden.
    if (fuente.tipo === 'hoja') {
      var faltantesRestauracion = _contarFilasGuerraFaltantesDesdeCSV_(fuente.sh, temporadaPropia);
      if (faltantesRestauracion > 0) {
        statsGlobal.pausadasPorRestauracion++;
        Logger.log('[Nuevos-RoyaleAPI] Migración a histórico omitida para la temporada ' + temporadaPropia +
          ': la hoja Guerra todavía no termina de restaurarse desde Backup_Guerra.csv (faltan ' + faltantesRestauracion +
          ' fila(s)). Las semanas de Nuevos de esa temporada no se migraron en esta corrida.');
        continue;
      }
    }

    var offsetsPorClave = _construirOffsetsPorClave(fuente.filas, temporadaPropia);
    var statsLocal = {};
    var huboCambioTemporada = false;

    for (var e = 0; e < entradas.length; e++) {
      var entrada = entradas[e];
      // 31-oct-2026: la fila de Guerra es única por día, Tag y clan. La existencia se mira en el clan que reporta Nuevos: si ese
      // jugador ya tiene filas de la semana en ese clan (reales o ya migradas), manda lo que hay en la hoja y no se escribe nada.
      // Solo si no hay ninguna fila en ese clan se crea la semana, y con el clan de Nuevos (no el del Directorio), para que la
      // fila coincida con el id que luego usa updateGuerraSheet() y se actualice en vez de duplicarse.
      var clanNombreEntrada = _resolverNombreClan(entrada.clanTag) || '';
      var porClanSemana = _indexarFilasJugadorSemanaPorClan_(fuente.filas, temporadaPropia, entrada.semana, entrada.tag);
      if (porClanSemana[String(clanNombreEntrada).trim()]) {
        // YA existe -- regla de no pisado (ver docblock de sección arriba): [→ Contexto_Base_Web.md §14B128]
        statsGlobal.clavesYaExistian++;
        continue;
      }

      var clave = entrada.tag + '|' + entrada.semana;
      delete offsetsPorClave[clave]; // la reconstrucción es de este clan: no se ajustan filas de otro clan
      _aplicarCorreccionAGuerraConReparto(
        fuente, offsetsPorClave, temporadaPropia, entrada.semana, entrada.tag,
        { ataquesSemana: entrada.ataquesSemana, fame: entrada.fame, barcos: entrada.barcos },
        { temporadaRoyaleApi: entrada.temporadaRoyaleApi, clanNombre: clanNombreEntrada, clanTag: entrada.clanTag }, // 7-nov-2026 (tanda 7): el Tag del clan que reporta Nuevos
        statsLocal
      );
      huboCambioTemporada = true;
      statsGlobal.clavesMigradas++;
    }

    if (huboCambioTemporada) {
      _guardarFuenteGuerra(fuente);
    }
    statsGlobal.temporadasProcesadas++;
  }

  return statsGlobal;
}

/**
 * _mapaNombreClanATagTerna() [→ Contexto_Base_Web.md §14B123]
 */
function _mapaNombreClanATagTerna() {
  if (_MAPA_NOMBRE_CLAN_TAG_MEMO) return _MAPA_NOMBRE_CLAN_TAG_MEMO; // §PF403: una sola lectura de la hoja Clan por ejecucion
  var mapa = {};
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.CLAN);
  if (sh && sh.getLastRow() >= 2) {
    var data = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues(); // Orden, ClanTag, Nombre
    for (var i = 0; i < data.length; i++) {
      var tag = String(data[i][1] || '').trim();
      var nombre = String(data[i][2] || '').trim();
      if (nombre && CFG.TERNA_TAGS.indexOf(tag) >= 0) {
        mapa[nombre.toLowerCase()] = tag;
      }
    }
  }
  // Respaldo (hoja Clan sin datos todavía, ej. corrida muy temprana): usa
  // el mismo fallback que _getNombresClanesTernaOrdenados()/_resolverNombreClan().
  if (Object.keys(mapa).length === 0) {
    for (var j = 0; j < CFG.TERNA_TAGS.length; j++) {
      var tagJ = CFG.TERNA_TAGS[j];
      var nombreJ = _resolverNombreClan(tagJ);
      if (nombreJ) mapa[String(nombreJ).trim().toLowerCase()] = tagJ;
    }
  }
  if (Object.keys(mapa).length > 0) _MAPA_NOMBRE_CLAN_TAG_MEMO = mapa; // §PF403: un mapa vacio no se guarda, para no dejarlo fijo
  return mapa;
}

/**
 * _reiniciarMapaNombreClanATagTerna_() [→ Contexto_Base_Web.md §PF403]
 * Borra el mapa nombre -> Tag guardado en memoria; la siguiente llamada a _mapaNombreClanATagTerna() vuelve a leer la hoja Clan. Se llama cuando la hoja Clan cambia durante la misma ejecucion.
 */
function _reiniciarMapaNombreClanATagTerna_() {
  _MAPA_NOMBRE_CLAN_TAG_MEMO = null;
}

// FASE 9 (Consolidado_Cambios_Pendientes_Guerra.md, punto 3): MIGRACIÓN DE [→ Contexto_Base_Web.md §14B120]
/**
 * _fechaATemporadaSemana(fecha) [→ Contexto_Base_Web.md §14B121]
 */
function _fechaATemporadaSemana(fecha) {
  if (!(fecha instanceof Date) || isNaN(fecha.getTime())) return null;
  var ref = CFG.REF_DEFAULT;
  if (!ref || isNaN(ref.getTime())) return null;

  // Mismo ajuste de "mes efectivo" que _calcularMesEfectivoRealDeHoy(), [→ Contexto_Base_Web.md §14B122]
  var anio = fecha.getFullYear();
  var mes  = fecha.getMonth();
  var primerLunesFechaMes = primerLunesDelMes(anio, mes);
  if (fecha < primerLunesFechaMes) {
    mes--;
    if (mes < 0) { mes = 11; anio--; }
  }
  var mesEfectivo = { anio: anio, mes: mes };
  var temporadaPropia = calcTemporadaDesdeMesEfectivo(ref, mesEfectivo);
  if (temporadaPropia < 1) return null; // fecha anterior a CFG.REF_DEFAULT, fuera de rango del proyecto

  var pl = primerLunesTemporada(ref, temporadaPropia);
  if (!pl || isNaN(pl.getTime())) return null;

  var periodIndex = Math.round((fecha.getTime() - pl.getTime()) / 86400000);
  if (periodIndex < 0) return null; // no debería pasar tras el ajuste de mes efectivo, red de seguridad
  var semana = Math.floor(periodIndex / 7) + 1;

  return { temporadaPropia: temporadaPropia, semana: semana, periodIndex: periodIndex };
}
