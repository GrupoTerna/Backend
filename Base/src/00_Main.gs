// ==============================================================================
// 00_Main.gs
// Punto de entrada del proyecto. Funciones manuales/orquestación por temática: control de
// ejecucion, actualizacion de datos, sincronizacion, calendario/formato, mensajeria, torneos,
// reparaciones puntuales, y el motor interno de locks/tandas que las hace posible.
// ==============================================================================

// ----- Variables y constantes -----

// CONTEXTO: VENTANA DE GUERRA PROTEGIDA 4:00-4:59 a.m. Lima. En esa hora solo corre runGuerra() ligera; ninguna otra ejecución pesada empieza ni continúa (desde 20 min antes). [→ Contexto_Base_Web.md §B001]

// CONTEXTO: VERSIONES PROGRAMADA / MANUAL (runPendientesYMensajes, runGuerraRapido y, desde el 17-oct-2026, runUpdate). Programada = lee checkpoint sin API (runUpdateProgramado sigue pidiendo /players); Manual (SIN sufijo desde el 17-oct-2026) = roster fresco + API. [→ Contexto_Base_Web.md §B002]

// FIX (22-ago-2026): "runGuerraRapido se cancela por excederse en el [→ Contexto_Base_Web.md §B003]
var PASOS_RUNGUERRARAPIDO = [
  function () {
    // CAMBIO (05-oct-2026, pedido usuario): este primer paso depende de la VERSION con la que arranco la cadena [→ Contexto_Base_Web.md §B004]
    SUPRIMIR_PLAYERS_TEMPORAL = true;
    if (PropertiesService.getScriptProperties().getProperty('RUNGUERRARAPIDO_SIN_API') === '1') {
      _fetchClanesBasicoSinApi();
    } else {
      forzarRosterFrescoAhora();
      capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'runGuerraRapido paso 0');
    }
  },
  // Directorio (sin /players) — roster 100% fresco desde aquí en adelante.
  function () { updateDirectorioSheet(); },
  // FIX (20-ago-2026, pedido usuario): "expulsé miembros, corrí [→ Contexto_Base_Web.md §B005]
  // §PF704 (8-dic-2026): el antiguo paso único «Paso1_FormatoYPurgado» se partió en dos para que el motor pueda aplazar la segunda mitad a otra tanda
  // (el formato tardó 227 s el 8-dic 10:59 a. m. y el resto quedó cortado a los 361 s). Cada mitad tiene su propio try/catch: si el formato falla, el purgado corre igual.
  // Las duraciones medidas (<ID>_DURS) van por índice: con el paso nuevo se corren un lugar y se corrigen solas en 3 corridas.
  function () {
    try { _refrescarColumnasFijasNuevos_Paso1a_Formato(); }
    catch (eNuevos1a) { Logger.log('[PASOS_RUNGUERRARAPIDO] _refrescarColumnasFijasNuevos_Paso1a_Formato() falló: ' + eNuevos1a.message); }
  },
  function () {
    try { _refrescarColumnasFijasNuevos_Paso1b_Purgado(); }
    catch (eNuevos1b) { Logger.log('[PASOS_RUNGUERRARAPIDO] _refrescarColumnasFijasNuevos_Paso1b_Purgado() falló: ' + eNuevos1b.message); }
  },
  // §PF731b: la siembra de ingresos es un paso propio; devuelve false (sigue en otra tanda) si hay candidatos y no queda tiempo.
  function () { return _runGuerraRapidoPasoAltasNuevos_(); },
  function () {
    try { _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas(); }
    catch (eNuevos2) { Logger.log('[PASOS_RUNGUERRARAPIDO] _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas() falló: ' + eNuevos2.message); }
  },
  function () {
    try { _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato(); }
    catch (eNuevos3) { Logger.log('[PASOS_RUNGUERRARAPIDO] _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato() falló: ' + eNuevos3.message); }
  },
  // FIX (02-sep-2026): se agrega `return` — updateGuerraSheet() ahora puede [→ Contexto_Base_Web.md §B006]
  function () { return updateGuerraSheet(); },      // Hoja Guerra
  function () { updateControlSheet(); },     // Hoja Control
  function () {
    try { actualizarControl2(); }
    catch (eCtrl2) { Logger.log('[PASOS_RUNGUERRARAPIDO] actualizarControl2() falló: ' + eCtrl2.message); }
  },
  function () { updatePendientesSheet(); },  // Hoja Pendientes
  function () { runGenerarMensajes(); },     // Hoja Mensajes (reconstruida desde Pendientes)
  // FIX (desfase Menú/Mensajes): runGenerarMensajes() regenera Mensajes, [→ Contexto_Base_Web.md §B007]
  function () { _actualizarMenuDinamico(); },
];

var NOMBRES_PASOS_RUNGUERRARAPIDO = [
  'Clanes: cargar los datos básicos de los clanes, sin /players (de la API, o de lo ya guardado si se corre sin API) → datos de clanes cargados',
  'Hoja Directorio: actualizar → hoja Directorio al día',
  'Nuevos (formato de los encabezados): reaplicar → filas 1 a 3 de Nuevos con su formato',
  'Nuevos (purgado): leer el Directorio y purgar → hoja Nuevos sin establecidos ni expulsados',
  'Nuevos (altas): agregar los ingresos recientes del Directorio → hoja Nuevos con sus ingresos',
  'Nuevos (columnas fijas): refrescar → columnas fijas de Nuevos al día',
  'Nuevos (orden y formato condicional): aplicar → hoja Nuevos ordenada y con su formato condicional',
  'Hoja Guerra: actualizar → hoja Guerra al día (puede necesitar varias tandas)',
  'Hoja Control: actualizar → hoja Control al día',
  'Hoja Control_2: actualizar → hoja Control_2 al día',
  'Hoja Pendientes: actualizar → hoja Pendientes al día',
  'Hoja Mensajes: generar a partir de Pendientes → hoja Mensajes al día',
  'Menú dinámico: actualizar las entradas Dinámico → menú al día',
];

// §PF731b: presupuesto por paso (mismo orden que PASOS_RUNGUERRARAPIDO; 0 = sin presupuesto). Solo la siembra de «Nuevos» (paso 5) lo declara.
var PRESUPUESTOS_PASOS_RUNGUERRARAPIDO = [0, 0, 0, 0, 130 * 1000];

/**
 * _runGuerraRapidoPasoAltasNuevos_() - §PF731b. Siembra de «Nuevos». Si hay ingresos por agregar y la tanda ya no tiene margen, devuelve false para que corra en la siguiente;
 * solo se aplaza una vez (la marca <ID>_REINTENTO del motor indica que ya se aplazó), así siempre hay avance.
 */
function _runGuerraRapidoPasoAltasNuevos_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var yaAplazado = props.getProperty('RUNGUERRARAPIDO_REINTENTO') === '1';
    // Al reintentar el mismo paso, el motor no reconstruye el cache de clanes.
    if (typeof CACHE_CLAN_DATA === 'undefined' || CACHE_CLAN_DATA === null) {
      if (props.getProperty('RUNGUERRARAPIDO_SIN_API') === '1') _fetchClanesBasicoSinApi();
      else capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'tandas');
    }
    var res = _refrescarColumnasFijasNuevos_Paso1c_Altas({
      puedeAplazar: function () {
        if (yaAplazado || !INICIO_TANDA_MS_) return false;
        return (Date.now() - INICIO_TANDA_MS_) + NUEVOS_SIEMBRA_RESERVA_MS > CFG.PLATAFORMA_LIMITE_EJECUCION_MS - NUEVOS_SIEMBRA_MARGEN_MS; // §PF739: contra el límite de la plataforma (antes contra presupuesto + holgura: aplazaba con 87 y 106 s usados y costaba una tanda)
      }
    });
    if (res && res.aplazado) {
      _anotarProgresoPaso_('siembra de Nuevos aplazada a la próxima tanda', 0);
      return false;
    }
  } catch (e) {
    Logger.log('[PASOS_RUNGUERRARAPIDO] La siembra de Nuevos falló: ' + e.message);
  }
}

// PF311 parte B (31-oct-2026): cadena por tandas de la corrida horaria completa de runGuerra() (fuera de la ventana de las 4 a 5 a. m.; la ventana ligera no la usa). Antes era una sola ejecución de 6 min más una cola aparte
// (_continuarRunGuerra, PF143) y se cortaba a los 361 s en 12 corridas del 24 al 31-oct. Se inicia desde runGuerra() con CFG.RUNGUERRA_POR_TANDAS y sigue en _continuarRunGuerraCadena(). [→ Contexto_Base_Web.md §PF311]
var PASOS_RUNGUERRA = [
  function () { capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS_GUERRA, 'hora'); },
  // updateGuerraSheet() puede devolver false (FIX 02-sep-2026, igual que en PASOS_RUNGUERRARAPIDO): se pasa tal cual para que el motor reintente el mismo paso.
  function () { return updateGuerraSheet(); },
  function () { updateGuerraLogsSheet(); },
  function () { updateControlSheet(); },
  function () { updatePendientesSheet(); },
  function () {
    try { _cerrarSemanaActualNuevos(); }
    catch (eCierreNuevos) { Logger.log('[PASOS_RUNGUERRA] _cerrarSemanaActualNuevos() falló: ' + eCierreNuevos.message); }
  },
  function () { return _runGuerraPasoRespaldoCsv_(); },
  // PF537 (20-nov-2026): el paso único «Caché y publicaciones» se partió en cuatro, para que el motor mire el reloj entre una publicación y la siguiente (antes empezaba con ~134 s de tanda gastados y no se podía interrumpir; PF536 punto 5).
  function () { return _runGuerraPasoCalentarGuerra_(); },
  function () { return _runGuerraPasoPublicar_('roster', 'roster.json', CFG.RUNGUERRA_PUBLICAR_MARGEN_MIN_MS, function () { _publicarRosterEstatico_(); }); },
  function () { return _runGuerraPasoPublicar_('home', 'home.json', CFG.RUNGUERRA_PUBLICAR_MARGEN_MIN_MS, function () { _publicarHomeEstatico_(); return !HOME_ESTATICO_SIN_TIEMPO_; }); }, // §PF743: false = quedó incompleto por falta de tiempo y se reintenta en la tanda siguiente
  function () { return _runGuerraPasoPublicar_('torneos', 'torneos.json', CFG.RUNGUERRA_PUBLICAR_MARGEN_MIN_MS, function () { _publicarTorneosEstatico_(); }); },
];

var NOMBRES_PASOS_RUNGUERRA = [
  'Clanes: capturar los datos de los clanes (API, o lo ya guardado si es reciente) → datos de clanes cargados',
  'Hoja Guerra: actualizar → hoja Guerra al día (puede necesitar varias tandas)',
  'Hoja Guerra_Logs: actualizar → hoja Guerra_Logs al día',
  'Hoja Control: actualizar → hoja Control al día',
  'Hoja Pendientes: actualizar → hoja Pendientes al día',
  'Nuevos: cerrar la semana actual → semana de Nuevos cerrada si correspondía',
  'Respaldo CSV de Guerra: guardar la hoja Guerra en Backup_Guerra.csv → respaldo al día',
  'Caché y guerra.json: calcular el Dashboard, calentar la guerra en vivo y publicar guerra.json → caché caliente y guerra.json publicado',
  'roster.json: publicar el roster → roster.json publicado',
  'home.json: publicar la portada → home.json publicado',
  'torneos.json: publicar los torneos → torneos.json publicado',
];

// §PF679 (7-dic-2026): presupuesto de cada paso de RUNGUERRA en ms (mismo orden que PASOS_RUNGUERRA). Es el tope que se le declara al paso EN UNA LLAMADA: sirve de duración esperada mientras no hay medida, limita las llamadas extra del mismo paso en la tanda y, si el paso lo pasa, queda un aviso en el registro. Apps Script no puede interrumpir un paso: no lo corta.
var PRESUPUESTOS_PASOS_RUNGUERRA = [
  90000,  // 1 Clanes (captura)
  150000, // 2 Hoja Guerra (puede necesitar varias tandas)
  60000,  // 3 Guerra_Logs
  150000, // 4 Control (llegó a 175 s; PF806)
  60000,  // 5 Pendientes
  30000,  // 6 Nuevos: cerrar la semana
  60000,  // 7 Respaldo CSV de Guerra
  240000, // 8 Caché y guerra.json (en frío llegó a 300 s)
  180000, // 9 roster.json (llegó a 169 s)
  150000, // 10 home.json (llegó a 107 s)
  150000  // 11 torneos.json
];

var PASOS_RUNALL = [
  // FIX (06-ago-2026): _limpiarHojasCardsObsoletas() se agrega aquí, mismo [→ Contexto_Base_Web.md §B008]
  function () { _renombrarHojasHistorialLegacy(); },
  function () { setupAllSheets(); },
  // Se suma _limpiarHojaMenuObsoleta(): borra la hoja Menú (reemplazada por el [→ Contexto_Base_Web.md §B009]
  function () { _limpiarHojaTerrenoLimpio(); _limpiarHojasCardsObsoletas(); _limpiarHojaMenuObsoleta(); _limpiarHojaTRequisitosObsoleta(); },
  // _restaurarNuevosSiNoExiste() (14_Nuevos_RoyaleAPI.gs) va en este paso: [→ Contexto_Base_Web.md §B010]
  function () {
    importarDirectorioDesdeCSV(); importarAcumulativosDesdeCSV(); importarBackupCelulares(); importarIndiceDesdeCSV(); importarTListaDesdeCSV(); importarSListaDesdeCSV(); importarCRListaDesdeCSV(); importarExtraDesdeCSV();
    // FIX (02-sep-2026, reportado por el usuario -- "T_Control, T_Asistencia [→ Contexto_Base_Web.md §B011]
    importarTAsistenciaDesdeCSV();
    importarTResolucionesDesdeCSV();
    importarSAsistenciaDesdeCSV();
    importarJustificacionesDesdeCSV(); // PF700
  },
  function () {
    // GUARD (05-ago-2026): se envuelve la restauración opcional con [→ Contexto_Base_Web.md §B012]
    if (typeof _restaurarNuevosSiNoExiste === 'function') {
      try { _restaurarNuevosSiNoExiste(); }
      catch (e) { Logger.log('[PASOS_RUNALL] _restaurarNuevosSiNoExiste() falló: ' + e.message); }
    } else {
      Logger.log('[PASOS_RUNALL] AVISO: _restaurarNuevosSiNoExiste no está definida en este momento de ejecución (revisar si 14_Nuevos_RoyaleAPI.gs está guardado/actualizado en este proyecto, o si se está ejecutando una versión de Biblioteca vieja).');
    }
  },
  // FIX (22-ago-2026): _refrescarColumnasFijasNuevos() iba metida en el [→ Contexto_Base_Web.md §B013]
  function () {
    if (typeof _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado === 'function') {
      try { _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado(); }
      catch (e1) { Logger.log('[PASOS_RUNALL] _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado() falló: ' + e1.message); }
    }
  },
  function () {
    if (typeof _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas === 'function') {
      try { _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas(); }
      catch (e2) { Logger.log('[PASOS_RUNALL] _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas() falló: ' + e2.message); }
    }
  },
  function () {
    if (typeof _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato === 'function') {
      try { _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato(); }
      catch (e3) { Logger.log('[PASOS_RUNALL] _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato() falló: ' + e3.message); }
    }
  },
  // FIX (15-ago-2026): _fetchAllClanData() y guardarApiDump() iban en el [→ Contexto_Base_Web.md §B014]
  function () { return _fetchAllClanData(); },
  function () { guardarApiDump(); },
  // FIX (03-ago-2026): _restaurarControl2SiNoExiste() se saca del paso [→ Contexto_Base_Web.md §B015]
  function () { _restaurarControl2SiNoExiste(); },
  // Extra y Clan van en pasos SEPARADOS (antes iban juntos en una sola [→ Contexto_Base_Web.md §B016]
  function () { updateExtraSheet(); },
  function () { updateClanSheet(); },
  // Cards/Cards_2 van ANTES de Directorio: generarUrlMazo() (llamado al [→ Contexto_Base_Web.md §B017]
  function () { updateCardsSheet(); },
  function () { updateCards2Sheet(); },
  // NUEVO (27-sep-2026, pedido del usuario): battlelog + upcomingchests, uno [→ Contexto_Base_Web.md §B018]
  function () { return _descargarBattlelogYCofresParaTodos(); },
  // FASE 5(a) del plan de fases (23-sep-2026, pedido del usuario): Insignias [→ Contexto_Base_Web.md §B019]
  function () { updateInsigniasSheet(); },
  function () { updateInsignias2Sheet(); },
  // 24-sep-2026 (pedido usuario): Camino de Leyendas en su propio CSV [→ Contexto_Base_Web.md §B020]
  function () { updateCaminoLeyendasSheet(); },
  // 24-sep-2026 (pedido usuario): Logros (catálogo) y Logros_2 (por jugador) en [→ Contexto_Base_Web.md §B021]
  function () { updateLogrosSheet(); },
  function () { updateLogros2Sheet(); },
  // 24-sep-2026 (pedido usuario): los 5 contadores de la cabecera de [→ Contexto_Base_Web.md §B022]
  function () { updatePerfilWebSheet(); },
  // 24-sep-2026 (pedido usuario): progress{} (modos rotativos -- Táctica [→ Contexto_Base_Web.md §B023]
  function () { updateProgresoEventosSheet(); },
  function () { updateDirectorioSheet(); },
  // FIX (20-ago-2026): corregido el tag del log (decía "[PASOS_RUNUPDATE]" [→ Contexto_Base_Web.md §B024]
  function () {
    if (typeof _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado === 'function') {
      try { _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado(); }
      catch (e1) { Logger.log('[PASOS_RUNALL] _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado() falló: ' + e1.message); }
    }
  },
  function () {
    if (typeof _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas === 'function') {
      try { _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas(); }
      catch (e2) { Logger.log('[PASOS_RUNALL] _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas() falló: ' + e2.message); }
    }
  },
  function () {
    if (typeof _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato === 'function') {
      try { _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato(); }
      catch (e3) { Logger.log('[PASOS_RUNALL] _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato() falló: ' + e3.message); }
    }
  },
  // Torneos (T_Lista/T_Asistencia/T_Control, ver 26_Torneos_Core.gs): va después [→ Contexto_Base_Web.md §B025]
  function () { return procesarTorneos(); },
  // FIX (09-sep-2026, pedido usuario -- "_continuarRunSorteos() / [→ Contexto_Base_Web.md §B026]
  function () { return procesarSorteos(); },
  // PF286 (28-oct-2026, pedido de la usuaria): Cambio de rango, igual que Torneos y Sorteos: actualiza con el par vigente de Extra los documentos
  // «Cambio de rango» y «Ascensos y descensos» (ver procesarCambioRango(), 26_Torneos_Core.gs). [→ Contexto_Base_Web.md §PF286]
  function () { return procesarCambioRango(); },
  // Guerra y Guerra_Logs van en pasos SEPARADOS (mismo motivo que [→ Contexto_Base_Web.md §B027]
  function () { return updateGuerraSheet(); },
  function () { updateGuerraLogsSheet(); },
  // FASE 11 (punto 4 del Consolidado_Cambios_Pendientes_Guerra.md): cierre [→ Contexto_Base_Web.md §B028]
  function () {
    try { _cerrarSemanaActualNuevos(); }
    catch (eCierreNuevos) { Logger.log('[PASOS_RUNALL] _cerrarSemanaActualNuevos() falló: ' + eCierreNuevos.message); }
  },
  // FIX (20-ago-2026, pedido usuario): se agrega actualizarControl2() aquí, [→ Contexto_Base_Web.md §B029]
  // PF700: antes de Control, para que las faltas nuevas y los días justificados se vean en la misma corrida.
  function () {
    try { actualizarJustificaciones(); }
    catch (eJu) { Logger.log('[PASOS_RUNALL] actualizarJustificaciones() falló: ' + eJu.message); }
  },
  function () { updateControlSheet(); },
  function () { updateVistasDerivadas(); },
  function () {
    try { actualizarControl2(); }
    catch (e) { Logger.log('[PASOS_RUNALL] actualizarControl2() falló: ' + e.message); }
  },
  // Plantillas va ANTES de _pendientesYMensajesNucleo_(): generarTodosMensajes() [→ Contexto_Base_Web.md §B030]
  function () { syncPlantillasDesdeDrive(); },
  // FIX (22-ago-2026, parte 2): runPendientesYMensajes() + runCalendario() [→ Contexto_Base_Web.md §B031]
  function () { _pendientesYMensajesNucleo_(); },
  function () { runCalendario(); },
  // Menú (parte Dinámico) va DESPUÉS de runPendientesYMensajes, porque [→ Contexto_Base_Web.md §B032]
  function () { _actualizarMenuDinamico(); },
  // FIX (22-ago-2026, parte 2): actualizarDropdownCatDisp() + [→ Contexto_Base_Web.md §B033]
  function () { sincronizarAdministradores(); },
  function () { actualizarDropdownCatDisp(); },
  // FIX (22-ago-2026, parte 2): actualizarIndiceSheet() +
  // _reordenarYOcultarHojasSegunIndice() separados, mismo criterio.
  function () { actualizarIndiceSheet(); },
  function () { _reordenarYOcultarHojasSegunIndice(); },
  // FASE (01/08/2026): limpia enlaces accidentales en columnas Nombre/ [→ Contexto_Base_Web.md §B034]
  function () { return limpiarLinksAccidentalesDeNombres(); },
  // El respaldo CSV completo (syncAllCSV() + respaldarHojasRestantesCSV()) [→ Contexto_Base_Web.md §B035]
  function () { syncDirectorioCSV(); syncClanCSV(); },
  // FIX (02-sep-2026): se agrega `return` — syncAcumulativosCSV() ahora es [→ Contexto_Base_Web.md §B036]
  function () { return syncAcumulativosCSV(); },
  // FIX (16-ago-2026): _syncGuerraCSV(shGuerra) + exportarBackupCelulares() [→ Contexto_Base_Web.md §B037]
  function () {
    var ss = _getSs();
    var shGuerra = ss.getSheetByName(CFG.SHEETS.GUERRA);
    if (shGuerra) _syncGuerraCSV(shGuerra);
    Logger.log('[Backup] syncAllCSV (parte 1/2): Directorio + Clan + Guerra + Acumulativos sincronizados.');
  },
  function () {
    exportarBackupCelulares();
    Logger.log('[Backup] syncAllCSV (parte 2/2): celulares (JSON) sincronizado.');
  },
  function () { respaldarIndiceYProtegidasCSV(); },
  function () { return respaldarHojasDerivadasCSV(); },
  // FIX (22-ago-2026, parte 2): aplicarFormatoGlobal() + aplicarClipGlobal() [→ Contexto_Base_Web.md §B038]
  function () { aplicarFormatoGlobal(); },
  function () { aplicarClipGlobal(); },
  function () { _aplicarTablasYGridlines(); },
  // FIX (20-ago-2026, pedido usuario): se reemplaza autoajustarAnchoColumnas() [→ Contexto_Base_Web.md §B039]
  function () { restaurarAnchosColumnasFijos(); },
  // FIX (18-sep-2026, pedido usuario -- "Conflictos, T_Resoluciones, Grupo [→ Contexto_Base_Web.md §B040]
  function () { return autoajustarHojasSinAnchosGuardados(); },
];

// Descripciones cortas alineadas 1 a 1 con PASOS_RUNALL (mismo orden, 42 [→ Contexto_Base_Web.md §B041]
var NOMBRES_PASOS_RUNALL = [
  'Hojas de historial: renombrar las de versiones anteriores → hojas con los nombres actuales',
  'Hojas: crear o completar todas con su estructura → todas las hojas listas',
  'Hojas obsoletas (Terreno limpio, Cards, Menú, T_Requisitos): borrar → ninguna hoja obsoleta',
  'CSV de respaldo: importar Directorio, Acumulativos, celulares, Índice, listas de Torneos y Sorteos, CR_Lista, Extra, asistencias y resoluciones → hojas cargadas desde Drive',
  // FIX (22-ago-2026): esta entrada ya NO incluye "columnas fijas" — [→ Contexto_Base_Web.md §B042]
  'Hoja Nuevos: restaurar si no existe → hoja Nuevos presente',
  // FIX (22-ago-2026): 3 entradas nuevas, corresponden a las 3 partes en [→ Contexto_Base_Web.md §B043]
  'Nuevos (formato y purgado): aplicar → hoja Nuevos con su formato y purgada',
  'Nuevos (columnas fijas): refrescar → columnas fijas de Nuevos al día',
  'Nuevos (orden y formato condicional): aplicar → hoja Nuevos ordenada y con su formato condicional',
  'Clanes: pedir a la API los datos de todos los clanes (y /players si está activo) → datos de clanes y jugadores cargados',
  // FIX (15-ago-2026): nombre nuevo, corresponde al paso de guardarApiDump()
  // recién separado del fetch de arriba (ver PASOS_RUNALL).
  'Dump de API: guardar los JSON de clanes y currentriverrace → JSON guardados en Drive',
  'Hoja Control_2: restaurar si no existe → hoja Control_2 presente',
  'Hoja Extra: actualizar → hoja Extra al día',
  'Hoja Clan: actualizar → hoja Clan al día',
  'Hoja Cards: actualizar → hoja Cards al día',
  'Hoja Cards_2: actualizar → hoja Cards_2 al día',
  // 27-sep-2026: corresponde al paso _descargarBattlelogYCofresParaTodos()
  // de PASOS_RUNALL, recién agregado (ver comentario FIX ahí).
  'Battlelog y UpcomingChests: descargar por jugador (atado al interruptor de /players) → datos por jugador descargados (puede necesitar varias tandas)',
  // FASE 5(a) del plan de fases (23-sep-2026): 2 entradas nuevas, [→ Contexto_Base_Web.md §B044]
  'Hoja Insignias: actualizar → hoja Insignias al día',
  'Hoja Insignias_2: actualizar → hoja Insignias_2 al día',
  // 24-sep-2026: corresponde al paso updateCaminoLeyendasSheet() de PASOS_RUNALL.
  'CSV Camino de Leyendas: actualizar → CSV al día',
  // 24-sep-2026: corresponden a updateLogrosSheet()/updateLogros2Sheet() de PASOS_RUNALL.
  'CSV Logros (catálogo): actualizar → CSV al día',
  'CSV Logros_2 (por jugador): actualizar → CSV al día',
  // 24-sep-2026: corresponde al paso updatePerfilWebSheet() de PASOS_RUNALL.
  'CSV Perfil (XP y torre del rey): actualizar → CSV al día',
  // 24-sep-2026: corresponde al paso updateProgresoEventosSheet() de PASOS_RUNALL.
  'CSV Progreso en eventos rotativos: actualizar → CSV al día',
  'Hoja Directorio: actualizar → hoja Directorio al día',
  // FIX (22-ago-2026): 3 entradas nuevas (segunda vez que se divide
  // _refrescarColumnasFijasNuevos() en PASOS_RUNALL, ver arriba).
  'Nuevos (formato y purgado, 2.ª pasada): aplicar → hoja Nuevos con su formato y purgada',
  'Nuevos (columnas fijas, 2.ª pasada): refrescar → columnas fijas de Nuevos al día',
  'Nuevos (orden y formato condicional, 2.ª pasada): aplicar → hoja Nuevos ordenada y con su formato condicional',
  'Torneos: procesar T_Lista, T_Asistencia y T_Control → torneos procesados (puede necesitar varias tandas)',
  // FIX (09-sep-2026): antes 2 entradas sueltas ('Sincronizar requisitos de [→ Contexto_Base_Web.md §B045]
  'Sorteos: procesar S_Lista, requisitos y participantes calificados → sorteos procesados',
  'Cambio de rango: actualizar los documentos del par vigente → documentos de cambio de rango y de ascensos y descensos al día',
  'Hoja Guerra: actualizar → hoja Guerra al día (puede necesitar varias tandas)',
  'Hoja Guerra_Logs: actualizar → hoja Guerra_Logs al día',
  // FASE 11 (punto 4 del Consolidado): entrada nueva, corresponde al paso [→ Contexto_Base_Web.md §B046]
  'Nuevos (cierre semanal): pasar la semana actual al histórico → histórico de Nuevos al día',
  // FIX (22-ago-2026): entradas separadas en 3 (antes una sola "Actualizar [→ Contexto_Base_Web.md §B047]
  'Justificaciones: detectar faltas de guerra y respaldar la hoja → hoja Justificaciones al día',
  'Hoja Control: actualizar → hoja Control al día',
  'Vistas derivadas (Inactivos, Vetados, Multicuentas, Historial, Ascensos): actualizar → vistas al día',
  'Hoja Control_2: actualizar → hoja Control_2 al día',
  'Plantillas: sincronizar desde Drive → índice de plantillas al día',
  'Pendientes y Mensajes: generar → hojas Pendientes y Mensajes al día',
  'Calendario: generar el calendario del mes actual → calendario del mes al día',
  'Menú dinámico: actualizar las entradas Dinámico → menú al día',
  'Administradores: sincronizar → lista de administradores al día',
  'Desplegable Cat_disp: actualizar → desplegable al día',
  'Hoja Índice: actualizar → hoja Índice al día',
  'Hojas: reordenar y ocultar según el Índice → hojas con el orden y la visibilidad del Índice',
  'Nombres: quitar enlaces accidentales, hoja por hoja → ninguna hoja con enlaces accidentales (puede necesitar varias tandas)',
  'Backup CSV Directorio y Clan: sincronizar → CSV en Drive al día',
  'Backup CSV Acumulativos: sincronizar Inactivos y hojas acumulativas → CSV al día (puede necesitar varias tandas)',
  // FIX (16-ago-2026): entrada nueva, corresponde al paso de [→ Contexto_Base_Web.md §B048]
  'Backup CSV Guerra: sincronizar → CSV al día',
  'Backup de celulares: exportar el JSON → JSON en Drive al día',
  'Backup CSV Índice y protegidas: sincronizar → CSV en Drive al día',
  'Backup CSV de hojas derivadas: guardar de una en una → CSV de cada hoja derivada en Drive (puede necesitar varias tandas)',
  'Formato global: aplicar → formato de todas las hojas aplicado',
  'Formato: aplicar CLIP global → texto recortado según la configuración',
  'Tablas y líneas de cuadrícula: aplicar → tablas y gridlines aplicados',
  // FIX (20-ago-2026): entrada actualizada -- este paso ahora llama a [→ Contexto_Base_Web.md §B049]
  'Anchos de columna: restaurar los fijos → hojas con sus anchos fijos',
  // FIX (18-sep-2026): entrada nueva, corresponde al paso de [→ Contexto_Base_Web.md §B050]
  'Anchos de columna: autoajustar las hojas sin anchos guardados → hojas sin anchos guardados autoajustadas (puede necesitar varias tandas)',
];

var PASOS_RUNUPDATE = [
  // FIX (15-ago-2026): ver comentario equivalente en PASOS_RUNALL — [→ Contexto_Base_Web.md §B051]
  function () { return _fetchAllClanData(); },
  // PF091 etapa 4 (17-oct-2026): en la version programada se omite: la captura que dejo el checkpoint ya escribio los JSON de
  // clans y currentriverrace, y reescribirlos desde el checkpoint solo les cambiaria la hora del nombre sin datos nuevos.
  function () {
    if (PropertiesService.getScriptProperties().getProperty('RUNUPDATE_SIN_API') === '1') {
      Logger.log('[ApiDump] OMITIDO en la version programada de runUpdate: los JSON de clans y currentriverrace ya los escribio la captura que dejo el checkpoint.');
    } else {
      guardarApiDump();
    }
  },
  // Ver comentario equivalente en PASOS_RUNALL: Extra y Clan van separados
  // para dar un punto de control de presupuesto entre ambos.
  function () { updateExtraSheet(); },
  function () { updateClanSheet(); },
  // Ver comentario equivalente en PASOS_RUNALL: Cards/Cards_2 deben [→ Contexto_Base_Web.md §B052]
  function () { updateCardsSheet(); },
  function () { updateCards2Sheet(); },
  // FASE 5(a) del plan de fases (23-sep-2026): ver comentario completo en [→ Contexto_Base_Web.md §B053]
  function () { updateInsigniasSheet(); },
  function () { updateInsignias2Sheet(); },
  // 24-sep-2026 (pedido usuario): Camino de Leyendas en su propio CSV [→ Contexto_Base_Web.md §B054]
  function () { updateCaminoLeyendasSheet(); },
  // 24-sep-2026 (pedido usuario): Logros (catálogo) y Logros_2 (por jugador) en [→ Contexto_Base_Web.md §B055]
  function () { updateLogrosSheet(); },
  function () { updateLogros2Sheet(); },
  // 24-sep-2026 (pedido usuario): los 5 contadores de la cabecera de [→ Contexto_Base_Web.md §B056]
  function () { updatePerfilWebSheet(); },
  // 24-sep-2026 (pedido usuario): progress{} (modos rotativos -- Táctica [→ Contexto_Base_Web.md §B057]
  function () { updateProgresoEventosSheet(); },
  function () { updateDirectorioSheet(); },
  // FIX (20-ago-2026, pedido usuario): FALTABA POR COMPLETO en [→ Contexto_Base_Web.md §B058]
  function () {
    if (typeof _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado === 'function') {
      try { _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado(); }
      catch (e1) { Logger.log('[PASOS_RUNUPDATE] _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado() falló: ' + e1.message); }
    }
  },
  function () {
    if (typeof _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas === 'function') {
      try { _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas(); }
      catch (e2) { Logger.log('[PASOS_RUNUPDATE] _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas() falló: ' + e2.message); }
    }
  },
  function () {
    if (typeof _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato === 'function') {
      try { _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato(); }
      catch (e3) { Logger.log('[PASOS_RUNUPDATE] _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato() falló: ' + e3.message); }
    }
  },
  // Torneos (T_Lista/T_Asistencia/T_Control, ver 26_Torneos_Core.gs): ver [→ Contexto_Base_Web.md §B059]
  function () { return procesarTorneos(); },
  // FIX (09-sep-2026): ver el comentario FIX completo en PASOS_RUNALL, mismo [→ Contexto_Base_Web.md §B060]
  function () { return procesarSorteos(); },
  // PF286 (28-oct-2026, pedido de la usuaria): Cambio de rango, igual que Torneos y Sorteos: actualiza con el par vigente de Extra los documentos
  // «Cambio de rango» y «Ascensos y descensos» (ver procesarCambioRango(), 26_Torneos_Core.gs). [→ Contexto_Base_Web.md §PF286]
  function () { return procesarCambioRango(); },
  // Ver comentario equivalente en PASOS_RUNALL: Guerra y Guerra_Logs van [→ Contexto_Base_Web.md §B061]
  function () { return updateGuerraSheet(); },
  function () { updateGuerraLogsSheet(); },
  // Ver comentario equivalente en PASOS_RUNALL (justo después de [→ Contexto_Base_Web.md §B062]
  function () {
    try { _cerrarSemanaActualNuevos(); }
    catch (eCierreNuevos) { Logger.log('[PASOS_RUNUPDATE] _cerrarSemanaActualNuevos() falló: ' + eCierreNuevos.message); }
  },
  // FIX (20-ago-2026, pedido usuario): se agrega actualizarControl2() aquí — [→ Contexto_Base_Web.md §B063]
  // PF700: antes de Control, para que las faltas nuevas y los días justificados se vean en la misma corrida.
  function () {
    try { actualizarJustificaciones(); }
    catch (eJu) { Logger.log('[PASOS_RUNUPDATE] actualizarJustificaciones() falló: ' + eJu.message); }
  },
  function () { updateControlSheet(); },
  function () {
    try { actualizarControl2(); }
    catch (e) { Logger.log('[PASOS_RUNUPDATE] actualizarControl2() falló: ' + e.message); }
  },
  // FASE 4 (05-ago-2026, plan de migración Plantillas -> Menú): igual que [→ Contexto_Base_Web.md §B064]
  function () { syncPlantillasDesdeDrive(); },
  // PF091 (17-oct-2026): en la version programada (bandera RUNUPDATE_SIN_API) no se vuelve a pasar por la captura.
  function () { _pendientesYMensajesNucleo_(PropertiesService.getScriptProperties().getProperty('RUNUPDATE_SIN_API') === '1'); },
  // FIX (23-ago-2026, pedido usuario): "escribí una nota en el calendario, [→ Contexto_Base_Web.md §B065]
  function () {
    try { updateCalendario2(); }
    catch (eCal2) { Logger.log('[PASOS_RUNUPDATE] updateCalendario2() falló: ' + eCal2.message); }
  },
  // Menú (parte Dinámico) sigue yendo DESPUÉS de runPendientesYMensajes [→ Contexto_Base_Web.md §B066]
  function () { _actualizarMenuDinamico(); },
  // FIX (22-ago-2026, parte 2): separados, mismo criterio que en PASOS_RUNALL. [→ Contexto_Base_Web.md §B067]
  function () { sincronizarAdministradores(); },
  function () { actualizarDropdownCatDisp(); },
  function () { actualizarIndiceSheet(); },
  function () { _reordenarYOcultarHojasSegunIndice(); },
  function () { updateVistasDerivadas(); },
  // FASE (01/08/2026): ver comentario equivalente en PASOS_RUNALL — limpia [→ Contexto_Base_Web.md §B068]
  function () { return limpiarLinksAccidentalesDeNombres(); },
  // FIX (22-ago-2026, parte 2): syncAllCSV() llamaba de un tirón a [→ Contexto_Base_Web.md §B069]
  function () { syncDirectorioCSV(); syncClanCSV(); },
  // FIX (02-sep-2026): se agrega `return`, mismo motivo que en PASOS_RUNALL [→ Contexto_Base_Web.md §B070]
  function () { return syncAcumulativosCSV(); },
  function () {
    var ss = _getSs();
    var shGuerra = ss.getSheetByName(CFG.SHEETS.GUERRA);
    if (shGuerra) _syncGuerraCSV(shGuerra);
    Logger.log('[Backup] syncAllCSV (parte 1/2, vía PASOS_RUNUPDATE): Directorio + Clan + Guerra + Acumulativos sincronizados.');
  },
  function () {
    exportarBackupCelulares();
    Logger.log('[Backup] syncAllCSV (parte 2/2, vía PASOS_RUNUPDATE): celulares (JSON) sincronizado.');
  },
  // FIX (22-ago-2026, parte 2): las 4 llamadas finales iban en un solo paso,
  // mismo criterio de la barrida general.
  function () { aplicarClipGlobal(); },
  function () { _restaurarFiltros(); },
  function () { _limpiarBordesFilasVacias(); },
  function () { _aplicarBordesComentarios(); },
];

// PF285 (27-oct-2026, pedido de la usuaria): nombres de los pasos de RUNUPDATE, en el mismo orden que PASOS_RUNUPDATE (42 pasos). Cada texto dice objeto: acción → resultado esperado
// (regla 0.10 de la skill). Si se agrega, quita o mueve un paso de PASOS_RUNUPDATE, se hace lo mismo aquí. [→ Contexto_Base_Web.md §PF285]
var NOMBRES_PASOS_RUNUPDATE = [
  'Clanes: pedir a la API los datos de todos los clanes (y /players si está activo) → datos de clanes y jugadores cargados',
  'Dump de API: guardar los JSON de clanes y currentriverrace (se omite en la versión programada) → JSON guardados en Drive',
  'Hoja Extra: actualizar → hoja Extra al día',
  'Hoja Clan: actualizar → hoja Clan al día',
  'Hoja Cards: actualizar → hoja Cards al día',
  'Hoja Cards_2: actualizar → hoja Cards_2 al día',
  'Hoja Insignias: actualizar → hoja Insignias al día',
  'Hoja Insignias_2: actualizar → hoja Insignias_2 al día',
  'CSV Camino de Leyendas: actualizar → CSV al día',
  'CSV Logros (catálogo): actualizar → CSV al día',
  'CSV Logros_2 (por jugador): actualizar → CSV al día',
  'CSV Perfil (XP y torre del rey): actualizar → CSV al día',
  'CSV Progreso en eventos rotativos: actualizar → CSV al día',
  'Hoja Directorio: actualizar → hoja Directorio al día',
  'Nuevos (formato y purgado): aplicar → hoja Nuevos con su formato y purgada',
  'Nuevos (columnas fijas): refrescar → columnas fijas de Nuevos al día',
  'Nuevos (orden y formato condicional): aplicar → hoja Nuevos ordenada y con su formato condicional',
  'Torneos: procesar T_Lista, T_Asistencia y T_Control → torneos procesados (puede necesitar varias tandas)',
  'Sorteos: procesar S_Lista, requisitos y participantes calificados → sorteos procesados',
  'Cambio de rango: actualizar los documentos del par vigente → documentos de cambio de rango y de ascensos y descensos al día',
  'Hoja Guerra: actualizar (antes restaura desde el CSV si está vacía) → hoja Guerra al día (puede necesitar varias tandas)',
  'Hoja Guerra_Logs: actualizar → hoja Guerra_Logs al día',
  'Nuevos (cierre semanal): pasar la semana actual al histórico → histórico de Nuevos al día',
  'Justificaciones: detectar faltas de guerra y respaldar la hoja → hoja Justificaciones al día',
  'Hoja Control: actualizar → hoja Control al día',
  'Hoja Control_2: actualizar → hoja Control_2 al día',
  'Plantillas: sincronizar desde Drive → índice de plantillas al día',
  'Pendientes y Mensajes: generar (sin nueva captura de la API en la versión programada) → hojas Pendientes y Mensajes al día',
  'Hoja Calendario_2: actualizar → hoja Calendario_2 al día',
  'Menú dinámico: actualizar las entradas Dinámico → menú al día',
  'Administradores: sincronizar → lista de administradores al día',
  'Desplegable Cat_disp: actualizar → desplegable al día',
  'Hoja Índice: actualizar → hoja Índice al día',
  'Hojas: reordenar y ocultar según el Índice → hojas con el orden y la visibilidad del Índice',
  'Vistas derivadas (Inactivos, Vetados, Multicuentas, Historial, Ascensos): actualizar → vistas al día',
  'Nombres: quitar enlaces accidentales, hoja por hoja → ninguna hoja con enlaces accidentales (puede necesitar varias tandas)',
  'Backup CSV Directorio y Clan: sincronizar → CSV en Drive al día',
  'Backup CSV Acumulativos: sincronizar Inactivos y hojas acumulativas → CSV al día (puede necesitar varias tandas)',
  'Backup CSV Guerra: sincronizar → CSV al día',
  'Backup de celulares: exportar el JSON → JSON en Drive al día',
  'Formato: aplicar CLIP global → texto recortado según la configuración',
  'Filtros: restaurar → filtros de las hojas restaurados',
  'Bordes: limpiar los de filas vacías → sin bordes en filas vacías',
  'Bordes de comentarios: aplicar → bordes de comentarios aplicados',
];

/**
 * runSyncCSV() - Sincroniza todos los CSV con Drive.
 */
/**
 * PASOS_RUNSYNCCSV — mismo desglose que ya usa PASOS_RUNALL para el [→ Contexto_Base_Web.md §B071]
 */
var PASOS_RUNSYNCCSV = [
  function () { syncDirectorioCSV(); syncClanCSV(); },
  // FIX (02-sep-2026): se agrega `return`, mismo motivo que en PASOS_RUNALL/ [→ Contexto_Base_Web.md §B072]
  function () { return syncAcumulativosCSV(); },
  // FIX (16-ago-2026): mismo desdoblamiento aplicado en PASOS_RUNALL (ver [→ Contexto_Base_Web.md §B073]
  function () {
    var ss = _getSs();
    var shGuerra = ss.getSheetByName(CFG.SHEETS.GUERRA);
    if (shGuerra) _syncGuerraCSV(shGuerra);
    Logger.log('[Backup] syncAllCSV (parte 1/2): Directorio + Clan + Guerra + Acumulativos sincronizados.');
  },
  function () {
    exportarBackupCelulares();
    Logger.log('[Backup] syncAllCSV (parte 2/2): celulares (JSON) sincronizado.');
  },
  // PF146 (21-oct-2026): antes este paso era UN solo respaldarIndiceYProtegidasCSV() (5 respaldos de 15-52 s cada uno, ~200 s
  // sin poder cortarse; el 21-oct a las 7:51 la corrida llego a 361 s). Ahora cada respaldo es un paso, para que
  // _ejecutarPorTandas revise el presupuesto entre uno y otro. Las claves son las de PROTEGIDAS_CSV_CLAVES (05_Backup_CSV.gs).
  // La cadena pasa de 7 a 14 pasos. [→ Contexto_Base_Web.md §PF146]
  function () { respaldarIndiceYProtegidasCSV('INDICE'); },
  function () { respaldarIndiceYProtegidasCSV('VETADOS'); },
  function () { respaldarIndiceYProtegidasCSV('T_LISTA'); },
  function () { respaldarIndiceYProtegidasCSV('S_LISTA'); },
  function () { respaldarIndiceYProtegidasCSV('CR_LISTA'); },
  function () { respaldarIndiceYProtegidasCSV('T_ASISTENCIA'); },
  function () { respaldarIndiceYProtegidasCSV('S_ASISTENCIA'); },
  function () { respaldarIndiceYProtegidasCSV('EXTRA'); },
  function () { respaldarIndiceYProtegidasCSV('JUSTIFICACIONES'); },
  // PF282 (26-oct-2026): presupuesto de 15 s por ejecucion (antes 60 s; el 25-oct Links sola tardo ~299 s). Con 0 (una hoja por ejecucion) la prueba del 26-oct mostro ~2 min de espera entre continuaciones. [→ Contexto_Base_Web.md §PF282]
  function () { return respaldarHojasDerivadasCSV(CFG.RESPALDO_DERIVADAS_SYNC_BUDGET_MS); },
  // NUEVO (2-oct-2026, pregunta 51, hoja Battlelogs; decision de la usuaria): [→ Contexto_Base_Web.md §B074]
  function () {
    if (typeof actualizarHojaBattlelogs !== 'function') {
      Logger.log('[PASOS_RUNSYNCCSV] actualizarHojaBattlelogs() no existe (falta 07_Battlelogs_Hoja.gs). Se omite el paso.');
      return;
    }
    try { actualizarHojaBattlelogs(); }
    catch (eBlh) { Logger.log('[PASOS_RUNSYNCCSV] actualizarHojaBattlelogs() falló: ' + eBlh.message); }
  },
];

// PF285 (27-oct-2026, pedido de la usuaria): nombres de los pasos de RUNSYNCCSV, en el mismo orden que PASOS_RUNSYNCCSV (14 pasos). Cada texto dice objeto: acción → resultado esperado
// (regla 0.10 de la skill). Si se agrega, quita o mueve un paso de PASOS_RUNSYNCCSV, se hace lo mismo aquí. [→ Contexto_Base_Web.md §PF285]
var NOMBRES_PASOS_RUNSYNCCSV = [
  'Backup CSV Directorio y Clan: sincronizar → CSV en Drive al día',
  'Backup CSV Acumulativos: sincronizar Inactivos y hojas acumulativas → CSV al día (puede necesitar varias tandas)',
  'Backup CSV Guerra: sincronizar → CSV al día',
  'Backup de celulares: exportar el JSON → JSON en Drive al día',
  'Respaldo de Índice: guardar INDICE → copia en Drive',
  'Respaldo de Vetados: guardar VETADOS → copia en Drive',
  'Respaldo de T_Lista: guardar T_LISTA → copia en Drive',
  'Respaldo de S_Lista: guardar S_LISTA → copia en Drive',
  'Respaldo de CR_Lista: guardar CR_LISTA → copia en Drive',
  'Respaldo de T_Asistencia: guardar T_ASISTENCIA → copia en Drive',
  'Respaldo de S_Asistencia: guardar S_ASISTENCIA → copia en Drive',
  'Respaldo de Extra: guardar EXTRA → copia en Drive',
  'Respaldo de hojas derivadas: guardar de una en una → CSV de cada hoja derivada en Drive (puede necesitar varias tandas)',
  'Hoja Battlelogs: actualizar (se omite si falta 07_Battlelogs_Hoja.gs) → hoja Battlelogs al día',
];

// §PF697 (8-dic-2026, pedido de la usuaria): cadena corta para dejar al día Historial_I/S e Historial_A/D sin correr runUpdate(). Sin /players.
// §PF698 (8-dic-2026): cada historial es su propio paso, con presupuesto declarado (PRESUPUESTOS_PASOS_RUNHISTORIALES) y medidores. Historial_I/S corre en fases que se reanudan solas dentro del paso (_correrFasesDePaso_()).
var PASOS_RUNHISTORIALES = [
  function () {
    var t0 = _medidorEmpieza_('runHistoriales: pedir los clanes a la API');
    forzarRosterFrescoAhora();
    capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'runHistoriales paso 0');
    _medidorTermina_('runHistoriales: pedir los clanes a la API', t0);
  },
  function () {
    if (typeof CACHE_CLAN_DATA === 'undefined' || CACHE_CLAN_DATA === null) capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'runHistoriales paso 1');
    // updateDirectorioSheet() solo anota el fallo y vuelve; aquí se corta para no registrar historiales con datos viejos.
    CFG.TERNA_TAGS.forEach(function (tag) { if (!_getClanCache(tag)) throw new Error('La API no devolvió el clan ' + tag + '; no se registró ningún historial. Vuelve a correr runHistoriales().'); });
    var t0 = _medidorEmpieza_('runHistoriales: actualizar la hoja Directorio');
    updateDirectorioSheet();
    _medidorTermina_('runHistoriales: actualizar la hoja Directorio', t0);
  },
  function () { return _pasoRunHistorialesIS_(); },
  function () { return _pasoRunHistorialesAD_(); },
  // Va después de los historiales: Historial_I/S compara contra este CSV solo la primera vez (después usa su registro propio), pero guardarlo antes seguiría perdiendo las entradas y salidas de esa primera vez.
  function () {
    var t0 = _medidorEmpieza_('runHistoriales: sincronizar Backup_Directorio.csv');
    syncDirectorioCSV();
    _medidorTermina_('runHistoriales: sincronizar Backup_Directorio.csv', t0);
  }
];
var NOMBRES_PASOS_RUNHISTORIALES = [
  'Clanes: pedir a la API los miembros actuales → datos de clanes cargados',
  'Hoja Directorio: actualizar → rangos y clanes al día',
  'Historial_I/S: registrar entradas y salidas, ordenar la hoja y calcular temporada, semana y día → historial de ingreso y salida al día (puede necesitar varias tandas)',
  'Historial_A/D: registrar cambios de rango y ordenar la hoja → historial de ascensos y descensos al día',
  'Backup CSV Directorio: sincronizar → CSV en Drive al día'
];
// §PF698: tope de tiempo de cada paso en una llamada, en ms (mismo orden que PASOS_RUNHISTORIALES). Sirve de duración esperada mientras no hay medida y limita las llamadas extra del mismo paso; Apps Script no puede cortar un paso por dentro.
var PRESUPUESTOS_PASOS_RUNHISTORIALES = [
  90000,  // 1 Clanes
  170000, // 2 Directorio (llegó a 159 s)
  120000, // 3 Historial_I/S (cuatro fases)
  150000, // 4 Historial_A/D
  60000   // 5 Backup CSV Directorio
];

/**
 * _pasoRunHistorialesIS_() - §PF698. Paso 3 de runHistoriales(): Historial_I/S en cuatro fases (registrar, ordenar, formato, temporada/semana/día). Devuelve true si terminó y false si quedó alguna fase pendiente.
 * El Directorio se lee sin la hoja Links: estas fases solo usan Tag, Estado, Nombre, Clan y Clan_Tag.
 */
function _pasoRunHistorialesIS_() {
  var ss = _getSs();
  return _correrFasesDePaso_('Historial_I/S', 'RUNHISTORIALES_IS', [
    { nombre: 'registrar entradas y salidas', estimadoMs: 45000, fn: function () {
      var t0 = _medidorEmpieza_('Historial_I/S: leer el Directorio');
      var dirData = _leerDirectorioFisicoComoDC(ss, { sinLinks: true });
      _medidorTermina_('Historial_I/S: leer el Directorio', t0, dirData.length + ' fila(s)');
      var r = _historialISRegistrar_(ss, dirData, { conPresupuesto: true });
      return r.completo ? true : { incompleto: true, avance: r.escritas, texto: 'filas nuevas escritas: ' + r.escritas + ' de ' + r.total + ' en esta llamada' };
    } },
    { nombre: 'ordenar la hoja', estimadoMs: 60000, fn: function () { _historialISOrdenar_(ss); return true; } },
    { nombre: 'dar formato por movimiento', estimadoMs: 20000, fn: function () { _historialISFormato_(ss); return true; } },
    { nombre: 'calcular temporada, semana y día', estimadoMs: 30000, fn: function () { _historialISTSD_(ss); return true; } }
  ]);
}

/**
 * _pasoRunHistorialesAD_() - §PF698. Paso 4 de runHistoriales(): Historial_A/D. Compara los rangos del Directorio con el registro propio de rangos (PF404) y deja la hoja ordenada. Se corre entero: si se cortara en medio
 * después de resolver una propuesta, el cambio de rango se repetiría como un registro nuevo; por eso el motor solo lo empieza cuando le queda tiempo según su presupuesto y sus duraciones medidas.
 */
function _pasoRunHistorialesAD_() {
  var ss = _getSs();
  var t0 = _medidorEmpieza_('Historial_A/D: leer el Directorio');
  var dirData = _leerDirectorioFisicoComoDC(ss);
  _medidorTermina_('Historial_A/D: leer el Directorio', t0, dirData.length + ' fila(s)');
  var t1 = _medidorEmpieza_('Historial_A/D: registrar cambios de rango');
  updateAscensosSheet(ss, dirData);
  _medidorTermina_('Historial_A/D: registrar cambios de rango', t1);
  return true;
}

// ----- Funciones manuales / punto de entrada -----

// Define todas las funciones ejecutables por el usuario o por triggers automáticos. [→ Contexto_Base_Web.md §B075]

// CONTROL DE EJECUCIÓN: lock auto-expirable + continuación por tandas [→ Contexto_Base_Web.md §B076]


// SECCIÓN 1: FUNCIONES MANUALES (entry points del usuario y de triggers) [→ Contexto_Base_Web.md §B077]

// PUNTOS DE ENTRADA PRINCIPALES (orden de lectura recomendado) [→ Contexto_Base_Web.md §B078]

/**
 * verRegistroTandas() - §PF655 (5-dic-2026). Función MANUAL de solo lectura: escribe en el registro cuántas tandas anotó cada cadena (RUNALL, RUNGUERRA, RUNUPDATE…), cuántas terminaron,
 * cuántas siguieron en otra, cuántas dieron error y cuántas la plataforma cortó por tiempo (y en qué paso), con la duración mediana y máxima de las que no se cortaron; y después las últimas 15 tandas.
 * Guarda las últimas 120 tandas (TANDAS_REGISTRO). No cambia nada. [→ Contexto_Base_Web.md §PF655]
 */
function verRegistroTandas() {
  var filas = _tandasRegistroLeer_(PropertiesService.getScriptProperties());
  Logger.log('=== Registro de tandas: ' + filas.length + ' anotada(s)' + (filas.length ? ' (de ' + _horaLimaCortaMs_(filas[0][0]) + ' a ' + _horaLimaCortaMs_(filas[filas.length - 1][0]) + ', hora de Lima)' : '') + ' ===');
  _tandasResumenTexto_(filas).forEach(function (l) { Logger.log(l); });
  filas.slice(-15).forEach(function (f) {
    Logger.log('  ' + _horaLimaCortaMs_(f[0]) + ' | ' + f[1] + ' | ' + _tandasEstadoTexto_(f[2]) + ' | ' + f[3] + ' s | paso ' + f[4] + ' a ' + f[5] + (f[6] ? ' | cortada en el paso ' + f[6] : ''));
  });
}

/**
 * cancelarEjecucion() - Función PÚBLICA para detener manualmente runAll()/ [→ Contexto_Base_Web.md §B079]
 */
function cancelarEjecucion() {
  // PF311 parte C (31-oct-2026): ANTES de borrar nada, se deja la hora de la cancelación de cada cadena que esta función cancela. Una tanda que ya estaba corriendo
  // no se puede interrumpir, pero al terminar su paso mira esta marca (_cancelacionPedidaDuranteTanda_) y no vuelve a guardar el paso ni programa otra continuación.
  // Sin la marca, esa tanda volvía a escribir <ID>_PASO y a programar un activador justo después de cancelar. [→ Contexto_Base_Web.md §PF311]
  try {
    var horaCancelar = String(Date.now());
    var propsCancelar = PropertiesService.getScriptProperties();
    ['RUNALL', 'RUNUPDATE', 'RUNGUERRARAPIDO', 'RUNGUERRA', 'RUNSORTEOS', 'RUNSYNCCSV', 'CORRGUERRA', 'RUNHISTORIALES'].forEach(function(idCadena) { propsCancelar.setProperty(idCadena + '_CANCELADA_TS', horaCancelar); }); // PF354 (4-nov-2026, decidido por la usuaria): RUNSORTEOS y RUNSYNCCSV también se cancelan. [→ Contexto_Base_Web.md §PF354]
  } catch (eMarcaCancelar) {
    Logger.log('[Cancelar] AVISO: no se pudo dejar la marca de cancelación (' + eMarcaCancelar.message + '). Si hay una tanda corriendo, puede volver a programar su continuación.');
  }
  _borrarTriggersDeContinuacion('_continuarRunAll');
  _borrarTriggersDeContinuacion('_continuarRunUpdate');
  // FIX (22-ago-2026): runGuerraRapido() ahora también usa el motor de [→ Contexto_Base_Web.md §B080]
  _borrarTriggersDeContinuacion('_continuarRunGuerraRapido');
  _borrarTriggersDeContinuacion('_continuarRunHistoriales'); // §PF697
  _borrarTriggersDeContinuacion('_continuarRunGuerraCadena'); _borrarTriggersDeContinuacion('_continuarRunSorteos'); _borrarTriggersDeContinuacion('_continuarRunSyncCSV'); _borrarTriggersDeContinuacion('_continuarAplicarCorreccionGuerraATodas'); _borrarTriggersDeContinuacion('_continuarGenerarManualesProgramado'); // PF311 parte B; PF354 (dos de ellas); PF358; §PF613 (manuales)

  var props = PropertiesService.getScriptProperties();
  var pasoRunGuerraCadena = props.getProperty('RUNGUERRA_PASO'); // PF311 parte B
  _limpiarCadenaRunGuerra_(props, true); // PF311 parte B: borra el avance de la cadena horaria de runGuerra y devuelve la marca de hora para que el próximo disparo la reintente
  var pasoRunAll    = props.getProperty('RUNALL_PASO');
  var pasoRunUpdate = props.getProperty('RUNUPDATE_PASO');
  var pasoRunGuerraRapido = props.getProperty('RUNGUERRARAPIDO_PASO'), pasoRunSorteos = props.getProperty('RUNSORTEOS_PASO'), pasoRunSyncCSV = props.getProperty('RUNSYNCCSV_PASO'); // PF354 (los dos últimos)
  props.deleteProperty('RUNALL_PASO');
  props.deleteProperty('RUNUPDATE_PASO');
  props.deleteProperty('RUNALL_REINTENTO');
  props.deleteProperty('RUNUPDATE_REINTENTO');
  _limpiarEstadoRunHistoriales_(props); // §PF697; §PF698: también la marca del paso, el progreso, los rescates y la fase de Historial_I/S
  props.deleteProperty('RUNGUERRARAPIDO_PASO');
  props.deleteProperty('RUNGUERRARAPIDO_REINTENTO'); ['RUNSORTEOS_PASO', 'RUNSORTEOS_REINTENTO', 'RUNSYNCCSV_PASO', 'RUNSYNCCSV_REINTENTO'].forEach(function(k) { props.deleteProperty(k); }); // PF354
  ['CORRGUERRA_PASO', 'CORRGUERRA_PASO_NOMBRE', 'CORRGUERRA_REINTENTO', 'CORRGUERRA_TANDAS_PASO', 'CORRGUERRA_PROGRESO_PASO', 'CORRGUERRA_ESTADO'].forEach(function(k) { props.deleteProperty(k); }); // PF358: cadena de aplicarCorreccionGuerraATodasLasTemporadas()
  // NUEVO (05-oct-2026): bandera de la version programada de runGuerraRapido y candado propio de la version
  // programada de Pendientes/Mensajes.
  props.deleteProperty('RUNGUERRARAPIDO_SIN_API');
  props.deleteProperty('RUNGUERRARAPIDO_SIN_API_TS');
  // PF091 (17-oct-2026): bandera de la version programada de runUpdate.
  props.deleteProperty('RUNUPDATE_SIN_API');
  props.deleteProperty('RUNUPDATE_SIN_API_TS');
  props.deleteProperty('PYM_PROGRAMADO_EN_CURSO');

  // Borra también el progreso de /players guardado en Drive (ver [→ Contexto_Base_Web.md §B081]
  _borrarProgresoPlayers();
  // FIX (06-ago-2026): idem para el checkpoint de clanes/currentriverrace.
  _borrarProgresoClanes();
  // NUEVO (27-sep-2026): idem para el checkpoint de battlelog+upcomingchests [→ Contexto_Base_Web.md §B082]
  _borrarProgresoBattlelogChests();

  _liberarLockEjecucion();

  Logger.log('[Cancelar] Ejecución cancelada manualmente.' +
    (pasoRunAll    ? ' RUNALL_PASO eliminado (estaba en ' + pasoRunAll + ').' : '') +
    (pasoRunUpdate ? ' RUNUPDATE_PASO eliminado (estaba en ' + pasoRunUpdate + ').' : '') +
    (pasoRunGuerraRapido ? ' RUNGUERRARAPIDO_PASO eliminado (estaba en ' + pasoRunGuerraRapido + ').' : '') +
    (pasoRunGuerraCadena ? ' RUNGUERRA_PASO eliminado (estaba en ' + pasoRunGuerraCadena + ').' : '') + (pasoRunSorteos ? ' RUNSORTEOS_PASO eliminado (estaba en ' + pasoRunSorteos + ').' : '') + (pasoRunSyncCSV ? ' RUNSYNCCSV_PASO eliminado (estaba en ' + pasoRunSyncCSV + ').' : '') +
    ' Triggers de continuación borrados. Progreso de /players, de clanes y de battlelog/upcomingchests borrado. Lock liberado. Ya puedes ejecutar runAll()/runUpdate()/runGuerraRapido()/runSorteos()/runSyncCSV() desde cero.');
}

// demolerTodoElSpreadsheet() — MOVIDA desde 48_Herramientas_Debug.gs a este archivo, justo [→ Contexto_Base_Web.md §B083]

function demolerTodoElSpreadsheet() {
  // §PF757 / §PF758: confirmación en dos pasos SIN interfaz (Regla 1 de Reglas Globales: prohibido getUi(), alert() y toast()).
  // Este primer paso no borra nada: deja una solicitud con vigencia de 5 minutos y pide confirmarla con otra función.
  PropertiesService.getScriptProperties().setProperty('DEMOLER_PEDIDO_TS', String(Date.now()));
  Logger.log('[Demoler] No se borró nada. Se registró la solicitud. Para borrar TODAS las hojas, corre ' +
    'confirmarDemolerTodoElSpreadsheet() (proyecto Base, archivo 00_Main.gs) en los próximos 5 minutos.');
}

// §PF758: segundo paso de la confirmación. Solo borra si demolerTodoElSpreadsheet() dejó una solicitud de hace menos de 5 minutos.
function confirmarDemolerTodoElSpreadsheet() {
  var props = PropertiesService.getScriptProperties();
  var ts = Number(props.getProperty('DEMOLER_PEDIDO_TS'));
  props.deleteProperty('DEMOLER_PEDIDO_TS');
  if (!ts || Date.now() - ts > 5 * 60 * 1000) {
    Logger.log('[Demoler] No hay una solicitud vigente (o venció): no se borró nada. Corre primero demolerTodoElSpreadsheet().');
    return;
  }
  _demolerConCandado_();
}

function _demolerConCandado_() {
  if (!_adquirirLockEjecucion('demolerTodoElSpreadsheet')) { Logger.log('[Demoler] Hay otra ejecución en curso: no se borró nada. Inténtalo en unos minutos.'); return; }
  try {
    _demolerHojas_();
  } finally {
    _liberarLockEjecucion();
  }
}

function _demolerHojas_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Logger.log('Iniciando la limpieza del terreno (Modo Blindado)...');

  // FIX (11-sep-2026, pedido del usuario -- "T_Lista/S_Lista quedan vacías [→ Contexto_Base_Web.md §B084]
  try {
    Logger.log('[Demoler] Borrando checkpoint de continuación de runAll()/runUpdate() (forzar que la próxima corrida empiece desde el primer paso)...');
    var propsCheckpoint = PropertiesService.getScriptProperties();
    propsCheckpoint.deleteProperty('RUNALL_PASO');
    propsCheckpoint.deleteProperty('RUNALL_REINTENTO');
    propsCheckpoint.deleteProperty('RUNUPDATE_PASO');
    propsCheckpoint.deleteProperty('RUNUPDATE_REINTENTO');
    propsCheckpoint.deleteProperty('RUNUPDATE_SIN_API');     // PF091 (17-oct-2026)
    propsCheckpoint.deleteProperty('RUNUPDATE_SIN_API_TS');
    Logger.log('[Demoler] Checkpoint de runAll()/runUpdate() borrado.');
  } catch (e) {
    Logger.log('[Demoler] AVISO: no se pudo borrar el checkpoint de runAll()/runUpdate() (' + e.message + '). Se continúa igual.');
  }

  // FIX (12-ago-2026, pedido del usuario): "Visibilidad/Tipo/Edición de la [→ Contexto_Base_Web.md §B085]
  try {
    Logger.log('[Demoler] Respaldando Índice (Visibilidad/Tipo/Edición) antes de borrar...');
    respaldarIndiceYProtegidasCSV();
    Logger.log('[Demoler] Respaldo de Índice completado.');
  } catch (e) {
    // Si el respaldo falla (ej. hoja Índice no existe todavía, primera vez [→ Contexto_Base_Web.md §B086]
    Logger.log('[Demoler] AVISO: no se pudo respaldar Índice antes de demoler (' + e.message + '). Se continúa igual.');
  }

  // FIX (14-ago-2026, pedido usuario): "expulsé miembros del clan y tras [→ Contexto_Base_Web.md §B087]
  try {
    Logger.log('[Demoler] Borrando checkpoints de clanes/jugadores en Drive (forzar datos 100% frescos en el próximo runAll)...');
    _borrarProgresoClanes();
    _borrarProgresoPlayers();
    Logger.log('[Demoler] Checkpoints borrados.');
  } catch (e) {
    Logger.log('[Demoler] AVISO: no se pudieron borrar los checkpoints de clanes/jugadores (' + e.message + '). Se continúa igual — runAll() los recreará si hace falta.');
  }

  // 1. Verificamos si ya existe la hoja temporal para no chocar si lo corres dos veces
  var hojaTemporal = ss.getSheetByName('Terreno_Limpio');
  if (!hojaTemporal) {
    hojaTemporal = ss.insertSheet('Terreno_Limpio');
  }

  // 2. Obligamos a que la hoja temporal sea la activa.
  // (Borrar la hoja que Sheets tiene en primer plano a veces causa el crasheo)
  ss.setActiveSheet(hojaTemporal);

  // 3. Extraemos SOLO LOS NOMBRES de las hojas.
  // No guardamos los objetos completos para que no se "caduquen".
  var nombresHojas = [];
  var hojas = ss.getSheets();
  for (var i = 0; i < hojas.length; i++) {
    nombresHojas.push(hojas[i].getName());
  }

  // 4. Iteramos y borramos buscando por nombre fresco en cada vuelta
  for (var j = 0; j < nombresHojas.length; j++) {
    var nombre = nombresHojas[j];

    if (nombre !== 'Terreno_Limpio') {
      try {
        var hojaParaBorrar = ss.getSheetByName(nombre);
        if (hojaParaBorrar) {
          ss.deleteSheet(hojaParaBorrar);
          Logger.log('Hoja eliminada exitosamente: ' + nombre);
        }
      } catch(e) {
        // Si hay algún error fantasma, lo reporta pero NO detiene la ejecución
        Logger.log('Ignorado - No se pudo borrar la hoja: ' + nombre + ' | Detalle: ' + e.message);
      }
    }
  }

  Logger.log('¡Demolición completada al 100%! Tu archivo está en blanco y listo para ejecutar runAll().');
}

// FORZAR ROSTER 100% FRESCO (14-ago-2026, pedido usuario) [→ Contexto_Base_Web.md §B088]
function forzarRosterFrescoAhora() {
  try {
    // FIX (02-oct-2026): el checkpoint de clanes se INVALIDA (no se borra)
    // para conservar un respaldo de roster si la API falla justo después.
    _invalidarProgresoClanes();
    _borrarProgresoPlayers();
    Logger.log('[Utilidades] forzarRosterFrescoAhora: checkpoints de clanes/jugadores invalidados. La próxima corrida pedirá datos 100% frescos a la API.');
  } catch (e) {
    Logger.log('[Utilidades] forzarRosterFrescoAhora: ERROR al borrar checkpoints — ' + e.message);
  }
}

/**
 * _pendientesYMensajesNucleo_(sinApi) [→ Contexto_Base_Web.md §B089]
 */
function _pendientesYMensajesNucleo_(sinApi) {
  if (sinApi !== true) capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'pendientesYMensajesNucleo');  // Asegura el cache básico actualizado (Pendientes/Mensajes no usan /players)
  updatePendientesSheet();   // Reconstruye Pendientes desde Guerra + cache
  runGenerarMensajes();      // Reconstruye Mensajes desde Pendientes
}

/**
 * _actualizarIndiceTrasPendientes_() [→ Contexto_Base_Web.md §B090]
 */
function _actualizarIndiceTrasPendientes_() {
  if (typeof PENDIENTES_ABORTADO_POR_API !== 'undefined' && PENDIENTES_ABORTADO_POR_API) {
    Logger.log('[Indice] Pendientes aborto por falta de datos de la API: no hay mensajes nuevos, se omite actualizar el indice.');
    return;
  }
  try {
    _actualizarMenuDinamico();
  } catch (e) {
    Logger.log('[Indice] ERROR al actualizar el indice tras Pendientes/Mensajes: ' + e.message + '. La web y el bot siguen viendo el indice anterior.');
  }
}

/**
 * runPendientesYMensajesProgramado() - VERSION PARA EL DISPARADOR (05-oct-2026, pedido usuario). [→ Contexto_Base_Web.md §B091]
 */
function runPendientesYMensajesProgramado() {
  var t0 = Date.now();
  var props = PropertiesService.getScriptProperties();

  // 1) Otra ejecucion pesada activa (candado global vigente): no se compite con ella.
  try {
    var rawGlobal = props.getProperty('EJECUCION_EN_CURSO');
    if (rawGlobal) {
      var infoG = JSON.parse(rawGlobal);
      var antG = Date.now() - infoG.inicio;
      if (antG < CFG.LOCK_MAX_DURACION_MS) {
        Logger.log('[runPendientesYMensajesProgramado] OMITIDO: hay otra ejecucion en curso (' + infoG.fn +
          ', iniciada hace ' + Math.round(antG / 1000) + 's). Se reintenta en el proximo disparo.');
        return;
      }
    }
  } catch (eG) { /* propiedad corrupta: se ignora, el candado propio protege de todos modos */ }

  // 2) Candado propio (no es EJECUCION_EN_CURSO): evita que dos disparos de ESTA funcion se solapen.
  var tMedPymLock_ = _medidorEmpieza_('[PYM] candado propio (_adquirirLockPYMProgramado_)'); // §PF682: el 7-dic 3:15 p. m. la ejecución duró 480 s sin una sola línea
  if (!_adquirirLockPYMProgramado_()) return;
  _medidorTermina_('[PYM] candado propio', tMedPymLock_);
  try {
    // 3) Datos de clanes: solo del checkpoint, sin API.
    var tMedPymCk_ = _medidorEmpieza_('[PYM] _fetchClanesBasicoSinApi (checkpoint de Drive)'); // §PF682
    var okCkPym_ = _fetchClanesBasicoSinApi();
    _medidorTermina_('[PYM] _fetchClanesBasicoSinApi', tMedPymCk_, okCkPym_ ? 'ok' : 'sin checkpoint');
    if (!okCkPym_) {
      Logger.log('[runPendientesYMensajesProgramado] ABORTADO: no hay un checkpoint de clanes utilizable. ' +
        'No se toco Pendientes ni Mensajes; se reintenta en el proximo disparo.');
      return;
    }

    // 4) Sin captura nueva desde la ultima corrida exitosa: nada que recalcular.
    var tsCaptura = CLANES_SIN_API_TS_CARGADO;
    var tsUltimo = Number(props.getProperty('PYM_PROGRAMADO_ULTIMO_TS')) || 0;
    if (tsCaptura > 0 && tsCaptura === tsUltimo) {
      Logger.log('[runPendientesYMensajesProgramado] Sin captura nueva desde la ultima vez (captura de ' +
        _horaLimaCortaMs_(tsCaptura) + ' Lima). Sin accion.');
      return;
    }

    Logger.log('=== runPendientesYMensajesProgramado INICIO (sin API) ===');
    _pendientesYMensajesNucleo_(true);
    _actualizarIndiceTrasPendientes_();  // NUEVO 05-oct-2026 (AVISO 7): consolida los mensajes en el indice que lee la web

    // Solo se marca como procesada si Pendientes no aborto (ver PENDIENTES_ABORTADO_POR_API, 17_GuerraSheet.gs).
    if (PENDIENTES_ABORTADO_POR_API) {
      Logger.log('[runPendientesYMensajesProgramado] Pendientes aborto por falta de datos de guerra: NO se marca la captura como procesada.');
    } else {
      props.setProperty('PYM_PROGRAMADO_ULTIMO_TS', String(tsCaptura));
    }
    Logger.log('=== runPendientesYMensajesProgramado FIN (' + Math.round((Date.now() - t0) / 1000) + 's) ===');
  } finally {
    try { _revisarCsvAlSalir_(t0); } catch (eRevPym) { Logger.log('[runPendientesYMensajesProgramado] Revisión posterior de los CSV falló: ' + eRevPym.message); } // PF291
    _liberarLockPYMProgramado_();
  }
}

/**
 * runPendientesYMensajes() - VERSION PARA CORRER A MANO, SIN SUFIJO (17-oct-2026, pedido usuario; antes se llamaba
 * runPendientesYMensajesManual() y esta era solo su alias). Fuerza el roster fresco y usa la API. Devuelve true si
 * corrio y false si no pudo empezar (ventana protegida u otra ejecucion): 41_Web_ActualizarRoster.gs usa ese valor.
 * NO debe tener activador: el del disparador es runPendientesYMensajesProgramado(). [→ Contexto_Base_Web.md §PF091]
 */
function runPendientesYMensajes() {
  var t0 = Date.now();
  if (!_adquirirLockEjecucion('runPendientesYMensajes')) return false;
  try {
    Logger.log('=== runPendientesYMensajes INICIO (manual: roster fresco, con API) ===');
    forzarRosterFrescoAhora();
    _pendientesYMensajesNucleo_(false);
    _actualizarIndiceTrasPendientes_();  // NUEVO 05-oct-2026 (AVISO 7)
    Logger.log('=== runPendientesYMensajes FIN ===');
    return true;
  } finally {
    try { _revisarCsvAlSalir_(t0); } catch (eRevPymM) { Logger.log('[runPendientesYMensajes] Revisión posterior de los CSV falló: ' + eRevPymM.message); } // PF291
    _liberarLockEjecucion();
  }
}

/** Candado propio de runPendientesYMensajesProgramado(): auto-expira a los CFG.LOCK_MAX_DURACION_MS. */
function _adquirirLockPYMProgramado_() {
  var mini = LockService.getScriptLock();
  if (!mini.tryLock(5000)) {
    Logger.log('[runPendientesYMensajesProgramado] No se pudo verificar el candado propio (lock corto ocupado). Se omite este disparo.');
    return false;
  }
  try {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty('PYM_PROGRAMADO_EN_CURSO');
    if (raw) {
      try {
        var ant = Date.now() - JSON.parse(raw).inicio;
        if (ant < CFG.LOCK_MAX_DURACION_MS) {
          Logger.log('[runPendientesYMensajesProgramado] Ya hay otra corrida de esta misma funcion (hace ' + Math.round(ant / 1000) + 's). Se omite este disparo.');
          return false;
        }
        Logger.log('[runPendientesYMensajesProgramado] Candado propio vencido (hace ' + Math.round(ant / 1000) + 's): se asume una corrida cortada y se libera.');
      } catch (e) { /* propiedad corrupta: se sobrescribe */ }
    }
    props.setProperty('PYM_PROGRAMADO_EN_CURSO', JSON.stringify({ inicio: Date.now() }));
    return true;
  } finally {
    mini.releaseLock();
  }
}

function _liberarLockPYMProgramado_() {
  try { PropertiesService.getScriptProperties().deleteProperty('PYM_PROGRAMADO_EN_CURSO'); } catch (e) {}
}

/** Hora corta de Lima (dd/MM HH:mm:ss) para los logs de las versiones programadas. */
function _horaLimaCortaMs_(ms) {
  return Utilities.formatDate(new Date(ms), 'America/Lima', 'dd/MM HH:mm:ss');
}

/**
 * runGuerraRapidoProgramado() - VERSION PARA EL DISPARADOR (05-oct-2026, pedido usuario). [→ Contexto_Base_Web.md §B093]
 */
function runGuerraRapidoProgramado() {
  var props = PropertiesService.getScriptProperties();

  // 1) Datos de clanes: solo del checkpoint, sin API. Se lee ANTES de pedir el candado global: si no hay nada
  //    que hacer, esta funcion ni lo toca (no puede demorar ni cancelar a runGuerra()).
  if (!_fetchClanesBasicoSinApi()) {
    Logger.log('[runGuerraRapidoProgramado] ABORTADO: no hay un checkpoint de clanes utilizable. ' +
      'No se toco ninguna hoja; se reintenta en el proximo disparo.');
    return;
  }

  // 2) Sin captura nueva desde la ultima cadena completada con exito: no se hace nada (mismo criterio que
  //    runPendientesYMensajesProgramado()). La hora de captura procesada se guarda al TERMINAR la cadena.
  var tsCaptura = CLANES_SIN_API_TS_CARGADO;
  var tsUltimo = Number(props.getProperty('RUNGUERRARAPIDO_PROGRAMADO_ULTIMO_TS')) || 0;
  if (tsCaptura > 0 && tsCaptura === tsUltimo) {
    Logger.log('[runGuerraRapidoProgramado] Sin captura nueva desde la ultima vez (captura de ' +
      _horaLimaCortaMs_(tsCaptura) + ' Lima). Sin accion.');
    return;
  }

  // 3) Candado global (esta cadena escribe Guerra, Control, etc.): bloqueado en la ventana protegida.
  if (!_adquirirLockEjecucion('runGuerraRapido')) return;
  SUPRIMIR_PLAYERS_TEMPORAL = true;
  props.setProperty('RUNGUERRARAPIDO_SIN_API', '1');
  props.setProperty('RUNGUERRARAPIDO_SIN_API_TS', String(tsCaptura));
  props.setProperty('RUNGUERRARAPIDO_PASO', '0');
  _continuarRunGuerraRapido();
}

/**
 * runGuerraRapido() - VERSION PARA CORRER A MANO, SIN SUFIJO (17-oct-2026, pedido usuario; antes se llamaba
 * runGuerraRapidoManual() y esta era solo su alias). NO debe tener activador: el del disparador es
 * runGuerraRapidoProgramado(). [→ Contexto_Base_Web.md §PF091]
 */
function runGuerraRapido() {
  if (!_adquirirLockEjecucion('runGuerraRapido')) return;
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('RUNGUERRARAPIDO_SIN_API');
  props.setProperty('RUNGUERRARAPIDO_PASO', '0');
  _continuarRunGuerraRapido();
}

/**
 * _continuarRunGuerraRapido() - punto de entrada tanto de las dos versiones de runGuerraRapido [→ Contexto_Base_Web.md §B095]
 */
function _continuarRunGuerraRapido() {
  var props = PropertiesService.getScriptProperties();
  var paso = parseInt(props.getProperty('RUNGUERRARAPIDO_PASO') || '0', 10);
  var sinApi = props.getProperty('RUNGUERRARAPIDO_SIN_API') === '1';
  Logger.log((paso === 0 ? '=== runGuerraRapido INICIO' : '=== runGuerraRapido CONTINÚA desde el paso ' + (paso + 1) + '/' + PASOS_RUNGUERRARAPIDO.length) +
    (sinApi ? ' [programada, sin API]' : ' [manual, roster fresco]') + ' ===');
  // SUPRIMIR_PLAYERS_TEMPORAL es una variable global en memoria (no se [→ Contexto_Base_Web.md §B096]
  SUPRIMIR_PLAYERS_TEMPORAL = true;
  try {
    var completo = _ejecutarPorTandas('RUNGUERRARAPIDO', PASOS_RUNGUERRARAPIDO, CFG.RUNGUERRARAPIDO_PRESUPUESTO_MS, '_continuarRunGuerraRapido', NOMBRES_PASOS_RUNGUERRARAPIDO, PRESUPUESTOS_PASOS_RUNGUERRARAPIDO);
    if (completo) {
      SUPRIMIR_PLAYERS_TEMPORAL = false;
      // Version programada: se marca la captura como procesada (salvo que Pendientes haya abortado por falta de
      // datos de guerra: PENDIENTES_ABORT_TS lo pone/borra updatePendientesSheet() en cada corrida).
      if (sinApi) {
        var tsProc = props.getProperty('RUNGUERRARAPIDO_SIN_API_TS');
        if (tsProc && !props.getProperty('PENDIENTES_ABORT_TS')) props.setProperty('RUNGUERRARAPIDO_PROGRAMADO_ULTIMO_TS', tsProc);
        else Logger.log('[runGuerraRapido] Pendientes abortó por falta de datos: NO se marca la captura como procesada, se reintenta.');
      }
      props.deleteProperty('RUNGUERRARAPIDO_SIN_API');
      props.deleteProperty('RUNGUERRARAPIDO_SIN_API_TS');
      _liberarLockEjecucion();
      Logger.log('=== runGuerraRapido FIN ===');
    }
    // Si no está completo, el lock NO se libera y SUPRIMIR_PLAYERS_TEMPORAL [→ Contexto_Base_Web.md §B097]
  } catch (e) {
    SUPRIMIR_PLAYERS_TEMPORAL = false;
    props.deleteProperty('RUNGUERRARAPIDO_PASO');
    props.deleteProperty('RUNGUERRARAPIDO_SIN_API');
    props.deleteProperty('RUNGUERRARAPIDO_SIN_API_TS');
    _borrarTriggersDeContinuacion('_continuarRunGuerraRapido');
    _liberarLockEjecucion();
    Logger.log('[runGuerraRapido] ERROR: ' + e.message + ' — lock liberado.');
    throw e;
  }
}

/**
 * runAll() - Setup inicial y primera carga completa. [→ Contexto_Base_Web.md §B098]
 */
function runAll() {
  if (!_adquirirLockEjecucion('runAll')) return;
  PropertiesService.getScriptProperties().setProperty('RUNALL_PASO', '0');
  // PF091 etapa 4 (17-oct-2026, decision de Claude): runAll() es manual (no tiene activador), asi que, como las otras manuales sin
  // sufijo, fuerza el roster fresco: invalida el checkpoint de clanes (no lo borra, queda de respaldo si la API falla) y borra el
  // progreso de /players.
  forzarRosterFrescoAhora();
  _continuarRunAll();
}

/**
 * _continuarRunAll() - punto de entrada tanto de runAll() como del trigger [→ Contexto_Base_Web.md §B099]
 */
function _continuarRunAll() {
  var paso = parseInt(PropertiesService.getScriptProperties().getProperty('RUNALL_PASO') || '0', 10);
  Logger.log(paso === 0 ? '=== Sistema Clanes INICIO ===' : '=== Sistema Clanes CONTINÚA desde el paso ' + (paso + 1) + '/' + PASOS_RUNALL.length + ' ===');
  try {
    var completo = _ejecutarPorTandas('RUNALL', PASOS_RUNALL, CFG.RUNALL_PRESUPUESTO_MS, '_continuarRunAll', NOMBRES_PASOS_RUNALL);
    if (completo) {
      // FASE 21 (01/08/2026): el progreso de /players (Drive) ya NO se [→ Contexto_Base_Web.md §B100]
      _borrarProgresoPlayers();
      // FIX (06-ago-2026): mismo criterio que _borrarProgresoPlayers() — [→ Contexto_Base_Web.md §B101]
      // PF091 etapa 4 (17-oct-2026): YA NO se borra el checkpoint de clanes al terminar (lo dejo recien capturado runAll() y lo leen
      // las versiones programadas); la frescura de la proxima corrida la garantiza forzarRosterFrescoAhora() al empezar.
      // NUEVO (27-sep-2026): mismo criterio que las 2 líneas de arriba — [→ Contexto_Base_Web.md §B102]
      _borrarProgresoBattlelogChests();
      _liberarLockEjecucion();
      Logger.log('=== Sistema Clanes FIN ===');
    }
    // Si no está completo, el lock NO se libera: _ejecutarPorTandas ya
    // refrescó su timestamp y programó la continuación automática.
  } catch (e) {
    PropertiesService.getScriptProperties().deleteProperty('RUNALL_PASO');
    _borrarTriggersDeContinuacion('_continuarRunAll');
    _liberarLockEjecucion();
    Logger.log('[runAll] ERROR: ' + e.message + ' — lock liberado.');
    throw e;
  }
}

/**
 * runUpdateProgramado() - VERSION PARA EL DISPARADOR (17-oct-2026, pedido usuario; PF091). Mismo patron que
 * runGuerraRapidoProgramado(): lee los clanes SOLO del checkpoint que dejo la captura (edad maxima
 * CLANES_SIN_API_MAX_EDAD_MS) y NO pide /clans ni /currentriverrace a la API. /players SI se sigue pidiendo (es otro trabajo,
 * por tandas). Si no hay checkpoint utilizable, avisa y no corre (se reintenta en el proximo disparo). Si no hubo captura nueva
 * desde la ultima cadena completada con exito, no hace nada. Al terminar NO borra el checkpoint de clanes (lo siguen leyendo
 * las otras versiones programadas); solo borra el progreso de /players. [→ Contexto_Base_Web.md §PF091]
 */
function runUpdateProgramado() {
  var props = PropertiesService.getScriptProperties();

  // 1) Datos de clanes: solo del checkpoint, sin API. Se lee ANTES de pedir el candado global: si no hay nada que hacer,
  //    esta funcion ni lo toca (no puede demorar ni cancelar a runGuerra()).
  if (!_fetchClanesBasicoSinApi()) {
    Logger.log('[runUpdateProgramado] ABORTADO: no hay un checkpoint de clanes utilizable. ' +
      'No se toco ninguna hoja; se reintenta en el proximo disparo.');
    return;
  }

  // 2) Sin captura nueva desde la ultima cadena completada con exito: no se hace nada (mismo criterio que
  //    runGuerraRapidoProgramado()). La hora de captura procesada se guarda al TERMINAR la cadena.
  var tsCaptura = CLANES_SIN_API_TS_CARGADO;
  var tsUltimo = Number(props.getProperty('RUNUPDATE_PROGRAMADO_ULTIMO_TS')) || 0;
  if (tsCaptura > 0 && tsCaptura === tsUltimo) {
    Logger.log('[runUpdateProgramado] Sin captura nueva desde la ultima vez (captura de ' +
      _horaLimaCortaMs_(tsCaptura) + ' Lima). Sin accion.');
    return;
  }

  // 3) Candado global (esta cadena escribe casi todas las hojas): bloqueado en la ventana protegida.
  if (!_adquirirLockEjecucion('runUpdate')) { _reintentarDiarioSiCandadoOcupado_('_reintentarRunUpdateProgramado'); return; } // PF281
  props.setProperty('RUNUPDATE_SIN_API', '1');
  props.setProperty('RUNUPDATE_SIN_API_TS', String(tsCaptura));
  props.setProperty('RUNUPDATE_PASO', '0');
  _continuarRunUpdate();
}

/**
 * runUpdate() - VERSION PARA CORRER A MANO, SIN SUFIJO (17-oct-2026, pedido usuario; antes era la que usaba el activador diario,
 * que ahora apunta a runUpdateProgramado()). Fuerza el roster fresco (forzarRosterFrescoAhora()) y pide los clanes a la API a
 * traves de capturarApiClanes_(), ademas de /players. NO debe tener activador. Al terminar ya no borra el checkpoint de clanes
 * (etapa 4, 17-oct-2026). [→ Contexto_Base_Web.md §B103]
 */
function runUpdate() {
  if (!_adquirirLockEjecucion('runUpdate')) return;
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('RUNUPDATE_SIN_API');
  props.deleteProperty('RUNUPDATE_SIN_API_TS');
  props.setProperty('RUNUPDATE_PASO', '0');
  forzarRosterFrescoAhora();
  _continuarRunUpdate();
}

/**
 * _continuarRunUpdate() - punto de entrada de las dos versiones de runUpdate (manual y programada) y de su trigger
 * de continuación automática (ver _continuarRunAll() para el mismo patrón).
 */
function _continuarRunUpdate() {
  var props = PropertiesService.getScriptProperties();
  var paso = parseInt(props.getProperty('RUNUPDATE_PASO') || '0', 10);
  var sinApi = props.getProperty('RUNUPDATE_SIN_API') === '1';
  Logger.log((paso === 0 ? '=== Actualización periódica INICIO' : '=== Actualización periódica CONTINÚA desde el paso ' + (paso + 1) + '/' + PASOS_RUNUPDATE.length) +
    (sinApi ? ' [programada, sin /clans ni /currentriverrace]' : ' [manual, roster fresco]') + ' ===');
  try {
    var completo = _ejecutarPorTandas('RUNUPDATE', PASOS_RUNUPDATE, CFG.RUNUPDATE_PRESUPUESTO_MS, '_continuarRunUpdate', NOMBRES_PASOS_RUNUPDATE);
    if (completo) {
      // Ver comentario equivalente en _continuarRunAll(): el progreso de [→ Contexto_Base_Web.md §B104]
      _borrarProgresoPlayers();
      if (sinApi) {
        // Version programada: se marca la captura como procesada (salvo que Pendientes haya abortado por falta de datos de
        // guerra: PENDIENTES_ABORT_TS lo pone/borra updatePendientesSheet() en cada corrida). El checkpoint de clanes NO se
        // borra: lo leen runPendientesYMensajesProgramado() y runGuerraRapidoProgramado() hasta la siguiente captura.
        var tsProc = props.getProperty('RUNUPDATE_SIN_API_TS');
        if (tsProc && !props.getProperty('PENDIENTES_ABORT_TS')) props.setProperty('RUNUPDATE_PROGRAMADO_ULTIMO_TS', tsProc);
        else Logger.log('[runUpdate] Pendientes abortó por falta de datos: NO se marca la captura como procesada, se reintenta.');
        props.deleteProperty('RUNUPDATE_SIN_API');
        props.deleteProperty('RUNUPDATE_SIN_API_TS');
      }
      // PF091 etapa 4 (17-oct-2026): la manual tampoco borra ya el checkpoint de clanes (ver el comentario equivalente en
      // _continuarRunAll()): lo capturo recien con forzarRosterFrescoAhora() + capturarApiClanes_() y las programadas lo leen.
      _liberarLockEjecucion();
      Logger.log('=== Actualización periódica FIN ===');
    }
  } catch (e) {
    props.deleteProperty('RUNUPDATE_PASO');
    props.deleteProperty('RUNUPDATE_SIN_API');
    props.deleteProperty('RUNUPDATE_SIN_API_TS');
    _borrarTriggersDeContinuacion('_continuarRunUpdate');
    _liberarLockEjecucion();
    Logger.log('[runUpdate] ERROR: ' + e.message + ' — lock liberado.');
    throw e;
  }
}

/**
 * runSorteos() - Corrida INDEPENDIENTE del módulo de sorteos, fuera de [→ Contexto_Base_Web.md §B105]
 */
var PASOS_RUNSORTEOS = [
  function () {
    var idsResueltos = procesarSListaNuevasFilas(_getSs());
    if (idsResueltos.length > 0) {
      Logger.log('[Sorteos] Resuelto Organizador/Tag_org/Clan/ClanTag en ' + idsResueltos.length + ' fila(s) de S_Lista: ' + idsResueltos.join(', '));
    }
  },
  function () { sincronizarRequisitosSorteo(); },
  function () { actualizarDocParticipantesCalificados(); },
];

var NOMBRES_PASOS_RUNSORTEOS = [
  'S_Lista: resolver Organizador, Tag_org, Clan y ClanTag de las filas nuevas → filas nuevas de S_Lista con esos datos',
  'Requisitos de sorteo: sincronizar → requisitos al día',
  'Doc de participantes calificados: actualizar → Doc al día',
];

function runSorteos() {
  if (!_adquirirLockEjecucion('runSorteos')) return;
  PropertiesService.getScriptProperties().setProperty('RUNSORTEOS_PASO', '0');
  _continuarRunSorteos();
}

/**
 * _continuarRunSorteos() - punto de entrada tanto de runSorteos() como [→ Contexto_Base_Web.md §B106]
 */
function _continuarRunSorteos() {
  var paso = parseInt(PropertiesService.getScriptProperties().getProperty('RUNSORTEOS_PASO') || '0', 10);
  Logger.log(paso === 0 ? '=== Sorteos INICIO ===' : '=== Sorteos CONTINÚA desde el paso ' + (paso + 1) + '/' + PASOS_RUNSORTEOS.length + ' ===');
  try {
    var completo = _ejecutarPorTandas('RUNSORTEOS', PASOS_RUNSORTEOS, CFG.RUNSORTEOS_PRESUPUESTO_MS, '_continuarRunSorteos', NOMBRES_PASOS_RUNSORTEOS);
    if (completo) {
      _liberarLockEjecucion();
      Logger.log('=== Sorteos FIN ===');
    }
    // Si no está completo, el lock NO se libera: _ejecutarPorTandas ya
    // refrescó su timestamp y programó la continuación automática.
  } catch (e) {
    PropertiesService.getScriptProperties().deleteProperty('RUNSORTEOS_PASO');
    _borrarTriggersDeContinuacion('_continuarRunSorteos');
    _liberarLockEjecucion();
    Logger.log('[runSorteos] ERROR: ' + e.message + ' — lock liberado.');
    throw e;
  }
}

/**
 * runSincronizarContactos() - Sincroniza Google Contacts con el Directorio.
 */
function runSincronizarContactos() {
  if (_bloquearSiReenumerando_('runSincronizarContactos')) return; // PF260
  // VENTANA DE GUERRA PROTEGIDA (05-oct-2026): se penso que este disparo diario caia a las 4:xx a.m. Lima (atHour(9) [→ Contexto_Base_Web.md §B107]
  if (CFG.VENTANA_GUERRA_BLOQUEAR_OTROS && _estadoVentanaGuerra_().protegida) {
    Logger.log('[Contactos] OMITIDO: ventana de guerra protegida (4:00-5:00 a.m. Lima). Se ejecuta en su proximo horario.');
    return;
  }
  Logger.log('[Contactos] Iniciando sincronización...');
  SincronizarContactosNube();
  Logger.log('[Contactos] Completado.');
}

/**
 * runSyncCSV() - Sincroniza todos los CSV con Drive. [→ Contexto_Base_Web.md §B108]
 */
function runSyncCSV() {
  if (!_adquirirLockEjecucion('runSyncCSV')) { _reintentarDiarioSiCandadoOcupado_('_reintentarRunSyncCSV'); return; } // PF281
  PropertiesService.getScriptProperties().setProperty('RUNSYNCCSV_PASO', '0');
  _continuarRunSyncCSV();
}

/**
 * _continuarRunSyncCSV() - punto de entrada tanto de runSyncCSV() como del [→ Contexto_Base_Web.md §B109]
 */
function _continuarRunSyncCSV() {
  var paso = parseInt(PropertiesService.getScriptProperties().getProperty('RUNSYNCCSV_PASO') || '0', 10);
  Logger.log(paso === 0 ? '[CSV] Iniciando sincronización...' : '[CSV] CONTINÚA desde el paso ' + (paso + 1) + '/' + PASOS_RUNSYNCCSV.length);
  try {
    var completo = _ejecutarPorTandas('RUNSYNCCSV', PASOS_RUNSYNCCSV, CFG.RUNSYNCCSV_PRESUPUESTO_MS, '_continuarRunSyncCSV', NOMBRES_PASOS_RUNSYNCCSV);
    if (completo) {
      _liberarLockEjecucion();
      Logger.log('[CSV] Completado.');
    }
    // Si no está completo, el lock NO se libera: _ejecutarPorTandas ya
    // refrescó su timestamp y programó la continuación automática.
  } catch (e) {
    PropertiesService.getScriptProperties().deleteProperty('RUNSYNCCSV_PASO');
    _borrarTriggersDeContinuacion('_continuarRunSyncCSV');
    _liberarLockEjecucion();
    Logger.log('[runSyncCSV] ERROR: ' + e.message + ' — lock liberado.');
    throw e;
  }
}

/**
 * runActualizarIndiceManual() - Botón manual para ejecutar, de una sola vez [→ Contexto_Base_Web.md §B110]
 */
function runActualizarIndiceManual() {
  if (!_adquirirLockEjecucion('runActualizarIndiceManual')) return;
  try {
    Logger.log('[Índice] Actualización manual: iniciando...');
    actualizarIndiceSheet();
    _reordenarYOcultarHojasSegunIndice();
    respaldarIndiceYProtegidasCSV();
    Logger.log('[Índice] Actualización manual: completa (Índice actualizado, pestañas reordenadas/ocultadas según Visibilidad, respaldo en CSV).');
  } catch (e) {
    Logger.log('[Índice] Actualización manual: ERROR: ' + e.message);
    throw e;
  } finally {
    _liberarLockEjecucion();
  }
}

/**
 * runDirectorio() - Actualización manual solo del Directorio y sus vistas.
 */
function runDirectorio() {
  var t0 = Date.now();
  Logger.log('=== Actualización Directorio INICIO ===');
  _fetchAllClanData();
  updateDirectorioSheet();
  // §PF577 (24-nov-2026): igual que las demás cadenas que escriben el Directorio, «Nuevos» se purga y se siembra con los ingresos recientes (PF575). Antes esta ruta manual dejaba a un miembro en «Ingresos recientes» sin su fila en «Nuevos» hasta la siguiente cadena.
  if (typeof _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado === 'function') {
    try { _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado(); }
    catch (eNuevos1) { Logger.log('[runDirectorio] _refrescarColumnasFijasNuevos_Paso1_FormatoYPurgado() falló: ' + eNuevos1.message); }
  }
  if (typeof _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas === 'function') {
    try { _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas(); }
    catch (eNuevos2) { Logger.log('[runDirectorio] _refrescarColumnasFijasNuevos_Paso2_ColumnasFijas() falló: ' + eNuevos2.message); }
  }
  if (typeof _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato === 'function') {
    try { _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato(); }
    catch (eNuevos3) { Logger.log('[runDirectorio] _refrescarColumnasFijasNuevos_Paso3_OrdenYFormato() falló: ' + eNuevos3.message); }
  }
  updateVistasDerivadas();
  syncDirectorioCSV();
  exportarBackupCelulares();
  _revisarCsvAlSalir_(t0); // PF291
  Logger.log('=== Actualización Directorio FIN ===');
}

/**
 * runHistoriales() - A MANO. Actualiza el Directorio e Historial_I/S e Historial_A/D, por tandas y sin /players. Para tener registros frescos antes de las propuestas de cambio de rango. [→ Contexto_Base_Web.md §PF697]
 * §PF698 (8-dic-2026): cada paso tiene presupuesto de tiempo y medidores, Historial_I/S se reanuda por fases dentro del paso, y cada tanda deja un activador de respaldo que retoma la cadena sola si la plataforma la corta.
 */
function runHistoriales() {
  if (!_adquirirLockEjecucion('runHistoriales')) return;
  var props = PropertiesService.getScriptProperties();
  _limpiarEstadoRunHistoriales_(props); // una corrida nueva no hereda avance, reintento ni fases de una que se abortó
  props.setProperty('RUNHISTORIALES_PASO', '0');
  _continuarRunHistoriales();
}

/**
 * _limpiarEstadoRunHistoriales_(props) - §PF698. Borra todo el avance guardado de la cadena runHistoriales(): paso, marca del paso, reintento, tandas del paso, progreso, marca de arranque, rescates y fase de Historial_I/S.
 * No toca las duraciones medidas (<ID>_DURS): sirven para planear las corridas siguientes.
 */
function _limpiarEstadoRunHistoriales_(props) {
  ['RUNHISTORIALES_PASO', 'RUNHISTORIALES_PASO_NOMBRE', 'RUNHISTORIALES_REINTENTO', 'RUNHISTORIALES_TANDAS_PASO', 'RUNHISTORIALES_PROGRESO_PASO',
   'RUNHISTORIALES_ARRANQUE', 'RUNHISTORIALES_RESCATES', 'FASES_RUNHISTORIALES_IS'].forEach(function (k) { props.deleteProperty(k); });
}

/**
 * _programarRespaldoRunHistoriales_() - §PF698. Deja un activador que retoma la cadena si esta tanda no llega a programar la siguiente (la plataforma corta la ejecución a los 360 s y entonces nadie la continúa).
 * Salta a los 360 s más 90 s; la continuación normal (_programarContinuacion(), 10 s) lo reemplaza y el fin de la cadena lo borra. Un error al programarlo no detiene la cadena.
 */
function _programarRespaldoRunHistoriales_() {
  try {
    _borrarTriggersDeContinuacion('_continuarRunHistoriales');
    ScriptApp.newTrigger('_continuarRunHistoriales').timeBased().after(CFG.PLATAFORMA_LIMITE_EJECUCION_MS + 90 * 1000).create();
  } catch (e) {
    Logger.log('[Historiales] No se pudo programar la continuación de respaldo (' + (e && e.message ? e.message : e) + '); si la plataforma corta esta tanda, vuelve a correr runHistoriales().');
  }
}

/**
 * _continuarRunHistoriales() - punto de entrada de runHistoriales() y de su continuación automática (la normal y la de respaldo).
 * §PF698: si la tanda anterior se cortó dentro de un paso (quedó su marca de arranque), esta llamada es un rescate: toma el candado, cuenta el rescate y, pasados 3 rescates seguidos, abandona la cadena en vez de repetir el mismo corte.
 */
function _continuarRunHistoriales() {
  var props = PropertiesService.getScriptProperties();
  var paso = parseInt(props.getProperty('RUNHISTORIALES_PASO') || '0', 10);
  if (props.getProperty('RUNHISTORIALES_ARRANQUE')) { // la tanda anterior no devolvió el control: la plataforma la cortó
    var rescates = (parseInt(props.getProperty('RUNHISTORIALES_RESCATES') || '0', 10) || 0) + 1;
    props.setProperty('RUNHISTORIALES_RESCATES', String(rescates));
    if (rescates > 3) {
      Logger.log('[Historiales] ABANDONADA: la cadena se cortó por tiempo ' + (rescates - 1) + ' veces seguidas en el paso ' + (paso + 1) + '/' + PASOS_RUNHISTORIALES.length + '. Se descarta el avance; revisa el registro del paso y vuelve a correr runHistoriales().');
      _borrarTriggersDeContinuacion('_continuarRunHistoriales');
      _limpiarEstadoRunHistoriales_(props);
      _liberarLockEjecucion();
      return;
    }
    Logger.log('[Historiales] RESCATE ' + rescates + ' de 3: la tanda anterior se cortó dentro del paso ' + (paso + 1) + '/' + PASOS_RUNHISTORIALES.length + '; se retoma ese paso.');
    if (!_adquirirLockEjecucion('runHistoriales')) {
      Logger.log('[Historiales] RESCATE ' + rescates + ' de 3: hay otra ejecución en curso; se reintenta más tarde.');
      _programarRespaldoRunHistoriales_();
      return;
    }
  }
  Logger.log(paso === 0 ? '=== Historiales INICIO ===' : '=== Historiales CONTINÚA desde el paso ' + (paso + 1) + '/' + PASOS_RUNHISTORIALES.length + ' ===');
  SUPRIMIR_PLAYERS_TEMPORAL = true; // en memoria: se pone en cada tanda
  _programarRespaldoRunHistoriales_();
  try {
    var completo = _ejecutarPorTandas('RUNHISTORIALES', PASOS_RUNHISTORIALES, CFG.RUNGUERRARAPIDO_PRESUPUESTO_MS, '_continuarRunHistoriales', NOMBRES_PASOS_RUNHISTORIALES, PRESUPUESTOS_PASOS_RUNHISTORIALES);
    SUPRIMIR_PLAYERS_TEMPORAL = false;
    if (completo) {
      _borrarTriggersDeContinuacion('_continuarRunHistoriales');
      props.deleteProperty('RUNHISTORIALES_RESCATES');
      props.deleteProperty('FASES_RUNHISTORIALES_IS');
      _liberarLockEjecucion();
      Logger.log('=== Historiales FIN ===');
    } else {
      props.deleteProperty('RUNHISTORIALES_RESCATES'); // esta tanda terminó por sí sola: el corte anterior no se repitió
    }
  } catch (e) {
    SUPRIMIR_PLAYERS_TEMPORAL = false;
    _limpiarEstadoRunHistoriales_(props);
    _borrarTriggersDeContinuacion('_continuarRunHistoriales');
    _liberarLockEjecucion();
    Logger.log('[runHistoriales] ERROR: ' + e.message + ' — lock liberado.');
    throw e;
  }
}

/**
 * runGuerra() - Actualización de guerra. [→ Contexto_Base_Web.md §B111]
 */
function runGuerra() {
  var now     = new Date();
  var horaUtc = now.getUTCHours();
  var minUtc  = now.getUTCMinutes();

  // FIX (02-sep-2026): runGuerra() es monolítica (no usa _ejecutarPorTandas(), PF311 parte B (31-oct-2026): con CFG.RUNGUERRA_POR_TANDAS = true la corrida horaria completa ya delega en la cadena RUNGUERRA (_iniciarRunGuerraPorTandas_()); este cuerpo solo corre en la ventana ligera de 4 a 5 a. m. o con ese interruptor en false. [→ Contexto_Base_Web.md §B112]
  var _tRunGuerra0 = Date.now();

  var enVentanaGuerra = _estadoVentanaGuerra_(now).enVentana;
  var props = PropertiesService.getScriptProperties();
  var claveHora = Utilities.formatDate(now, 'UTC', 'yyyyMMddHH');

  // NUEVO (05-oct-2026, pedido del usuario): vigilante de UptimeRobot (45_Vigilante_UptimeRobot.gs). Si UptimeRobot… [→ Contexto_Base_Web.md §B113]
  _vigilarUptimeRobotSeguro_();

  // §PF426 (8-nov-2026): captura continua de currentriverrace (04:00 a 07:00 Lima desde el 22-nov-2026, antes 04:45; archivos nuevos en Capturas_Continuas) para medir el criterio 13 de §PF160. Antes del candado y dentro de un try: nunca frena ni cambia lo demás de runGuerra.
  try { _capturaContinuaCRR_(); } catch (eCapCont) { Logger.log('[CapturaContinua] ' + eCapCont.message); }

  // Fuera de la ventana: trabajo completo 1 vez por hora UTC. Se compara con la última hora hecha en vez de
  // "minuto < 10", que dependía de en qué minuto exacto caía el disparo.
  var esPrimerDisparoDeHora = false;
  if (!enVentanaGuerra) {
    if (props.getProperty('RUNGUERRA_ULTIMA_HORA') === claveHora) {
      Logger.log('=== runGuerra: fuera de la ventana 4-5am y ya se hizo el trabajo de esta hora, sin acción. ===');
      return;
    }
    esPrimerDisparoDeHora = true;
  }

  Logger.log('=== Actualización Guerra INICIO | UTC ' + horaUtc + ':' + minUtc +
             ' | Ventana ligera (4-5am): ' + enVentanaGuerra + ' ===');

  if (!_adquirirLockEjecucion('runGuerra')) return;
  // PF311 parte B: la corrida horaria completa sigue como cadena por tandas (el candado lo libera la cadena al terminar, no este return). La ventana ligera (enVentanaGuerra) no entra aquí y sigue como antes.
  if (!enVentanaGuerra && CFG.RUNGUERRA_POR_TANDAS) {
    _iniciarRunGuerraPorTandas_(props, claveHora);
    return;
  }
  // PF073: la hora se marca antes del trabajo (evita corridas simultáneas), pero si el trabajo falla se restaura la marca previa para que el siguiente disparo reintente en vez de esperar a la hora siguiente. [→ Contexto_Base_Web.md §PF073]
  var _marcaHoraPrevia = props.getProperty('RUNGUERRA_ULTIMA_HORA');
  var _trabajoHoraCompleto = false;
  try {
    if (!enVentanaGuerra) props.setProperty('RUNGUERRA_ULTIMA_HORA', claveHora);

    if (enVentanaGuerra) {
      _runGuerraVentanaLigera_(_tRunGuerra0);
      return; // el finally libera el candado
    }

    // Guerra/Guerra_Logs/Control/Pendientes no leen perfiles de /players [→ Contexto_Base_Web.md §B114]
    capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS_GUERRA, 'hora');
    updateGuerraSheet();
    updateGuerraLogsSheet();
    updateControlSheet();
    updatePendientesSheet();

    // FASE 11 (punto 4 del Consolidado_Cambios_Pendientes_Guerra.md, 14_Nuevos_RoyaleAPI.gs): [→ Contexto_Base_Web.md §B115]
    try { _cerrarSemanaActualNuevos(); }
    catch (eCierreNuevos) { Logger.log('[runGuerra] _cerrarSemanaActualNuevos() falló: ' + eCierreNuevos.message); }

    // PF143 (21-oct-2026): el respaldo a Backup_Guerra.csv y el calentamiento del caché (Dashboard + guerra.json, roster.json, home.json, torneos.json) ya NO corren aquí. Con Guerra + Control + Pendientes (180-230 s) más ese tramo (100-180 s) la corrida pasaba de 360 s y la plataforma la cortaba casi cada hora. Se programa una continuación con su propio presupuesto de 6 min. [→ Contexto_Base_Web.md §PF143]
    var _colaProgramada = false;
    try {
      props.setProperty('RUNGUERRA_COLA_PENDIENTE', claveHora);
      props.deleteProperty('RUNGUERRA_COLA_INTENTOS');
      _programarContinuacion('_continuarRunGuerra');
      _colaProgramada = true;
      Logger.log('[runGuerra] Respaldo CSV y calentamiento del caché pasan a la continuación _continuarRunGuerra (arranca en ~10 s, con su propio presupuesto).');
    } catch (eCola) {
      Logger.log('[runGuerra] No se pudo programar _continuarRunGuerra: ' + eCola.message + '. Se hace el respaldo y el calentamiento aquí, como antes.');
    }
    if (!_colaProgramada) {
      try { _runGuerraColaHoraria_(_tRunGuerra0); }
      catch (eColaEnLinea) { Logger.log('[runGuerra] El tramo final (respaldo CSV y caché) falló: ' + eColaEnLinea.message); }
    }

    _trabajoHoraCompleto = true;
    Logger.log('=== Actualización Guerra FIN (actualización horaria) ===');
  } finally {
    if (!enVentanaGuerra && !_trabajoHoraCompleto) {
      try {
        if (_marcaHoraPrevia) props.setProperty('RUNGUERRA_ULTIMA_HORA', _marcaHoraPrevia);
        else props.deleteProperty('RUNGUERRA_ULTIMA_HORA');
        Logger.log('[runGuerra] El trabajo de la hora no terminó: se restauró la marca de hora para reintentar en el próximo disparo.');
      } catch (eMarca) {
        Logger.log('[runGuerra] No se pudo restaurar la marca de hora: ' + eMarca.message);
      }
    }
    // PF291: segunda revisión de los CSV que esta ejecución escribió fuera de la cola (por ejemplo, la fusión que hace la purga de temporadas anteriores). La ventana ligera ya la hace en _runGuerraVentanaLigera_().
    if (!enVentanaGuerra) {
      try { _revisarCsvAlSalir_(_tRunGuerra0); }
      catch (eRevGuerra) { Logger.log('[runGuerra] Revisión posterior de los CSV falló: ' + eRevGuerra.message); }
    }
    _liberarLockEjecucion();
  }
}

/**
 * _runGuerraColaHoraria_(t0) - Tramo final de la actualización horaria de guerra (PF143, 21-oct-2026): respaldo a Backup_Guerra.csv y
 * calentamiento del caché de guerra.html (Dashboard y publicaciones estáticas). Antes estaba al final de runGuerra(); ahora lo ejecuta
 * _continuarRunGuerra() en una ejecución nueva (o runGuerra(), solo si no pudo programar la continuación). t0 = inicio de la
 * ejecución que lo llama, para respetar el margen contra el límite duro de la plataforma. No depende de variables en memoria de
 * runGuerra(): _syncGuerraCSV() recibe la hoja y _calentarCacheGuerraEnVivo_() lee todo por su cuenta. [→ Contexto_Base_Web.md §PF143]
 */
function _runGuerraColaHoraria_(t0, soloCalentar) {
  var msTranscurridos = Date.now() - t0;
  var msLimiteParaSyncCsv = CFG.PLATAFORMA_LIMITE_EJECUCION_MS - CFG.RUNGUERRA_SYNC_CSV_MARGEN_MIN_MS;
  if (soloCalentar) {
    Logger.log('[runGuerraCola] El respaldo del CSV de Guerra ya se hizo en la ejecución anterior; aquí solo se calienta el caché y se publican los JSON.');
  } else if (msTranscurridos > msLimiteParaSyncCsv) {
    Logger.log('[runGuerra] _syncGuerraCSV() SALTADO esta hora: ya van ' +
      Math.round(msTranscurridos / 1000) + 's de corrida, sin margen suficiente ' +
      '(' + Math.round(msLimiteParaSyncCsv / 1000) + 's) antes del límite duro de la plataforma. ' +
      'Se reintenta en el próximo disparo horario.');
  } else {
    var shGuerraBackup = _getSs().getSheetByName(CFG.SHEETS.GUERRA);
    var tSyncCola = Date.now();
    if (shGuerraBackup) _syncGuerraCSV(shGuerraBackup);
    // PF311 parte A: el registro callaba entre el inicio de la cola y el corte; esta línea y las de abajo dejan ver qué tramo se come el tiempo.
    Logger.log('[runGuerraCola] Respaldo del CSV de Guerra terminado en ' + Math.round((Date.now() - tSyncCola) / 1000) + ' s (la cola lleva ' + Math.round((Date.now() - t0) / 1000) + ' s).');
  }

  try {
    var msRestantesCalentar = CFG.PLATAFORMA_LIMITE_EJECUCION_MS - (Date.now() - t0);
    // PF311 parte A: el calentamiento tardó entre 108 y 163 s en el registro del 28-oct y se cortó 10 veces a los 361 s. Se exige tiempo para lo que tardó la última vez (guardado en GUERRA_CALENTADO_ULT_MS) con un 30 % de holgura, y no menos que el margen fijo de antes.
    var msUltimoCalentado = 0;
    try { msUltimoCalentado = Number(PropertiesService.getScriptProperties().getProperty('GUERRA_CALENTADO_ULT_MS')) || 0; } catch (eUlt) { msUltimoCalentado = 0; }
    var msNecesariosCalentar = Math.max(CFG.RUNGUERRA_SYNC_CSV_MARGEN_MIN_MS, Math.round(msUltimoCalentado * 1.3));
    var calentadoCompleto = false;
    if (msRestantesCalentar < msNecesariosCalentar) {
      Logger.log('[runGuerra] Calentamiento del caché de guerra.html SALTADO en esta ejecución: quedan ' +
        Math.round(msRestantesCalentar / 1000) + ' s y se necesitan unos ' + Math.round(msNecesariosCalentar / 1000) + ' s.');
    } else {
      var tCalentar = Date.now();
      _calentarCacheGuerraEnVivo_(WEB_GUERRA_VIVO_TTL_CALENTADO_FUERA_SEG, t0 + CFG.PLATAFORMA_LIMITE_EJECUCION_MS - 45000);
      var msCalentar = Date.now() - tCalentar;
      Logger.log('[runGuerraCola] Calentamiento del caché terminado en ' + Math.round(msCalentar / 1000) + ' s' + (CALENTAR_OMITIO_PUBLICACION_ ? ' (quedaron publicaciones sin hacer por falta de tiempo)' : '') + '.');
      if (!CALENTAR_OMITIO_PUBLICACION_) {
        calentadoCompleto = true;
        try { PropertiesService.getScriptProperties().setProperty('GUERRA_CALENTADO_ULT_MS', String(msCalentar)); } catch (eGuardaUlt) { /* solo una referencia */ }
      }
    }
    // PF311 parte A: lo que no cupo se hace en una sola continuación más (con las 6 min enteras), nunca en cadena: la continuación de solo calentamiento no programa otra.
    if (!calentadoCompleto && !soloCalentar) {
      try {
        var propsCola = PropertiesService.getScriptProperties();
        propsCola.setProperty('RUNGUERRA_COLA_PENDIENTE', 'calentar');
        propsCola.setProperty('RUNGUERRA_COLA_SOLO_CALENTAR', '1');
        propsCola.deleteProperty('RUNGUERRA_COLA_INTENTOS');
        _programarContinuacion('_continuarRunGuerra');
        Logger.log('[runGuerraCola] Se programa una continuación solo para el calentamiento del caché y las publicaciones.');
      } catch (eReprogramar) {
        Logger.log('[runGuerraCola] No se pudo programar la continuación del calentamiento: ' + eReprogramar.message + '. Se hará en la próxima hora.');
      }
    }
  } catch (eCalentar) {
    Logger.log('[runGuerra] _calentarCacheGuerraEnVivo_() falló: ' + eCalentar.message);
  }

  // PF291: segunda revisión del CSV de guerra, minutos después de escribirlo (el 28-oct quedó en 0 B a los pocos segundos de una escritura correcta).
  if (CFG.PLATAFORMA_LIMITE_EJECUCION_MS - (Date.now() - t0) > 30000) { // basta con medir; reescribir 2,4 MB tarda unos segundos
    _reverificarCsvEscritos_(0);
  } else {
    Logger.log('[runGuerra] Revisión posterior de los CSV SALTADA: quedan menos de 30 s de presupuesto.');
  }
}

/**
 * _continuarRunGuerra() - Handler de la continuación que programa runGuerra() al terminar Pendientes (PF143, 21-oct-2026).
 * Corre _runGuerraColaHoraria_() en una ejecución nueva de 6 min. Reglas:
 *  - Una sola vez por programación: borra su propio activador al empezar, así que si la plataforma la corta no se repite en bucle;
 *    el siguiente runGuerra() horario vuelve a programarla.
 *  - Si entra la ventana de guerra protegida (4:00-5:00 a. m. Lima y su margen previo) no corre y descarta la tarea.
 *  - Si hay otra ejecución con el candado, reintenta cada CFG.RUNGUERRA_COLA_REINTENTO_MS hasta CFG.RUNGUERRA_COLA_REINTENTOS_MAX veces
 *    y luego se descarta (la próxima hora vuelve a intentarlo).
 * [→ Contexto_Base_Web.md §PF143]
 */
function _continuarRunGuerra() {
  if (_bloquearSiReenumerando_('_continuarRunGuerra')) return; // PF260
  var props = PropertiesService.getScriptProperties();
  _borrarTriggersDeContinuacion('_continuarRunGuerra');
  if (!props.getProperty('RUNGUERRA_COLA_PENDIENTE')) {
    Logger.log('[runGuerraCola] Sin tarea pendiente (ya se hizo o se descartó). No se hace nada.');
    return;
  }
  if (CFG.VENTANA_GUERRA_BLOQUEAR_OTROS && _estadoVentanaGuerra_().protegida) {
    Logger.log('[runGuerraCola] ABORTADA: la ventana de guerra protegida está activa. Se descarta; el próximo runGuerra() horario la vuelve a programar.');
    props.deleteProperty('RUNGUERRA_COLA_PENDIENTE');
    props.deleteProperty('RUNGUERRA_COLA_INTENTOS');
    props.deleteProperty('RUNGUERRA_COLA_SOLO_CALENTAR'); // PF311 parte A
    return;
  }
  if (!_adquirirLockEjecucion('runGuerraCola')) {
    var intentos = Number(props.getProperty('RUNGUERRA_COLA_INTENTOS')) || 0;
    if (intentos < CFG.RUNGUERRA_COLA_REINTENTOS_MAX) {
      props.setProperty('RUNGUERRA_COLA_INTENTOS', String(intentos + 1));
      ScriptApp.newTrigger('_continuarRunGuerra').timeBased().after(CFG.RUNGUERRA_COLA_REINTENTO_MS).create();
      Logger.log('[runGuerraCola] Hay otra ejecución en curso: se reintenta en ' + Math.round(CFG.RUNGUERRA_COLA_REINTENTO_MS / 1000) +
        ' s (intento ' + (intentos + 1) + ' de ' + CFG.RUNGUERRA_COLA_REINTENTOS_MAX + ').');
    } else {
      Logger.log('[runGuerraCola] Se agotaron los reintentos con otra ejecución en curso. Se descarta; la próxima hora vuelve a intentarlo.');
      props.deleteProperty('RUNGUERRA_COLA_PENDIENTE');
      props.deleteProperty('RUNGUERRA_COLA_INTENTOS');
      props.deleteProperty('RUNGUERRA_COLA_SOLO_CALENTAR'); // PF311 parte A
    }
    return;
  }
  var t0 = Date.now();
  try {
    var soloCalentarCola = props.getProperty('RUNGUERRA_COLA_SOLO_CALENTAR') === '1'; // PF311 parte A
    props.deleteProperty('RUNGUERRA_COLA_PENDIENTE'); // antes del trabajo: si la plataforma corta esta ejecución, no se repite en bucle
    props.deleteProperty('RUNGUERRA_COLA_INTENTOS');
    props.deleteProperty('RUNGUERRA_COLA_SOLO_CALENTAR');
    Logger.log('[runGuerraCola] INICIO (' + (soloCalentarCola ? 'solo calentamiento del caché y publicaciones' : 'respaldo CSV + calentamiento del caché') + ')');
    _runGuerraColaHoraria_(t0, soloCalentarCola);
    Logger.log('[runGuerraCola] FIN (' + Math.round((Date.now() - t0) / 1000) + ' s)');
  } finally {
    _liberarLockEjecucion();
  }
}

/**
 * _iniciarRunGuerraPorTandas_(props, claveHora) - PF311 parte B (31-oct-2026). Arranca la cadena RUNGUERRA desde runGuerra() (ya con el candado tomado). Guarda la marca de hora anterior en
 * RUNGUERRA_MARCA_PREVIA para devolverla si la cadena no termina (así el siguiente disparo reintenta en vez de esperar a la hora siguiente, PF073), deja limpios los contadores de una cadena anterior
 * y llama a _continuarRunGuerraCadena(). Si falla al preparar, libera el candado y relanza el error. [→ Contexto_Base_Web.md §PF311]
 */
function _iniciarRunGuerraPorTandas_(props, claveHora) {
  try {
    var marcaPrevia = props.getProperty('RUNGUERRA_ULTIMA_HORA');
    props.setProperty('RUNGUERRA_MARCA_PREVIA', marcaPrevia === null ? '' : marcaPrevia);
    props.setProperty('RUNGUERRA_ULTIMA_HORA', claveHora);
    props.setProperty('RUNGUERRA_PASO', '0');
    ['RUNGUERRA_REINTENTO', 'RUNGUERRA_PASO_NOMBRE', 'RUNGUERRA_TANDAS_PASO', 'RUNGUERRA_PROGRESO_PASO', 'RUNGUERRA_CALENTAR_INTENTOS', 'RUNGUERRA_PUBLICAR_INTENTOS_guerra', 'RUNGUERRA_PUBLICAR_INTENTOS_roster', 'RUNGUERRA_PUBLICAR_INTENTOS_home', 'RUNGUERRA_PUBLICAR_INTENTOS_torneos'].forEach(function(clave) { props.deleteProperty(clave); });
    _borrarTriggersDeContinuacion('_continuarRunGuerraCadena');
  } catch (e) {
    _liberarLockEjecucion();
    Logger.log('[runGuerra] No se pudo preparar la cadena por tandas: ' + e.message + ' — candado liberado.');
    throw e;
  }
  _continuarRunGuerraCadena();
}

/**
 * _continuarRunGuerraCadena() - PF311 parte B. Punto de entrada de la cadena RUNGUERRA, tanto de la primera tanda (la llama _iniciarRunGuerraPorTandas_) como de las continuaciones programadas.
 * Sin RUNGUERRA_MARCA_PREVIA no hay cadena en curso (la cancelaron o terminó): un activador atrasado no hace nada. Al terminar libera el candado; si la cadena se abortó (ventana de guerra protegida,
 * reenumeración o cancelación) o falló, devuelve la marca de hora para que el siguiente disparo reintente. Una cancelación no toca el candado: ya lo liberó cancelarEjecucion() (PF311 parte C).
 */
function _continuarRunGuerraCadena() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('RUNGUERRA_MARCA_PREVIA') === null) {
    Logger.log('[runGuerra] Sin cadena en curso (ya terminó o se canceló). No se hace nada.');
    _borrarTriggersDeContinuacion('_continuarRunGuerraCadena');
    return;
  }
  var paso = parseInt(props.getProperty('RUNGUERRA_PASO') || '0', 10);
  var esReintento = props.getProperty('RUNGUERRA_REINTENTO') === '1';
  Logger.log((paso === 0 && !esReintento ? '=== runGuerra (horaria) INICIO' : '=== runGuerra (horaria) CONTINÚA desde el paso ' + (paso + 1) + '/' + PASOS_RUNGUERRA.length) + ' ===');
  try {
    var completo = _ejecutarPorTandas('RUNGUERRA', PASOS_RUNGUERRA, CFG.RUNGUERRA_PRESUPUESTO_MS, '_continuarRunGuerraCadena', NOMBRES_PASOS_RUNGUERRA, PRESUPUESTOS_PASOS_RUNGUERRA);
    if (completo) {
      _limpiarCadenaRunGuerra_(props, false);
      _liberarLockEjecucion();
      Logger.log('=== runGuerra (horaria) FIN ===');
    } else if (props.getProperty('RUNGUERRA_PASO') === null) {
      // Sin paso guardado y sin continuación: la cadena se abortó o se canceló.
      var canceladaAhora = _cancelacionPedidaDuranteTanda_('RUNGUERRA');
      _limpiarCadenaRunGuerra_(props, true);
      if (!canceladaAhora) _liberarLockSiEsDeRunGuerra_();
      Logger.log('[runGuerra] La cadena horaria no terminó: se devolvió la marca de hora para que el próximo disparo reintente.');
    }
    // Si no está completo y hay paso guardado, hay una continuación programada y el candado sigue tomado.
  } catch (e) {
    _limpiarCadenaRunGuerra_(props, true);
    _borrarTriggersDeContinuacion('_continuarRunGuerraCadena');
    _liberarLockEjecucion();
    Logger.log('[runGuerra] ERROR en la cadena horaria: ' + e.message + ' — candado liberado y marca de hora devuelta para reintentar.');
    throw e;
  }
}

/**
 * _limpiarCadenaRunGuerra_(props, restaurarMarca) - PF311 parte B. Borra el estado de la cadena RUNGUERRA. Con restaurarMarca devuelve RUNGUERRA_ULTIMA_HORA a su valor anterior (guardado en RUNGUERRA_MARCA_PREVIA;
 * vacío = no había marca), para que el siguiente disparo reintente la hora. La llaman la cadena y cancelarEjecucion().
 */
function _limpiarCadenaRunGuerra_(props, restaurarMarca) {
  var previa = props.getProperty('RUNGUERRA_MARCA_PREVIA');
  if (restaurarMarca && previa !== null) {
    if (previa) props.setProperty('RUNGUERRA_ULTIMA_HORA', previa);
    else props.deleteProperty('RUNGUERRA_ULTIMA_HORA');
  }
  ['RUNGUERRA_MARCA_PREVIA', 'RUNGUERRA_CALENTAR_INTENTOS', 'RUNGUERRA_PUBLICAR_INTENTOS_guerra', 'RUNGUERRA_PUBLICAR_INTENTOS_roster', 'RUNGUERRA_PUBLICAR_INTENTOS_home', 'RUNGUERRA_PUBLICAR_INTENTOS_torneos', 'RUNGUERRA_PASO', 'RUNGUERRA_PASO_NOMBRE', 'RUNGUERRA_REINTENTO', 'RUNGUERRA_TANDAS_PASO', 'RUNGUERRA_PROGRESO_PASO'].forEach(function(clave) { props.deleteProperty(clave); });
}

/** _liberarLockSiEsDeRunGuerra_() - PF311 parte B. Libera el candado solo si lo tiene runGuerra o su cadena (no pisa el de otra ejecución). */
function _liberarLockSiEsDeRunGuerra_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty('EJECUCION_EN_CURSO');
    var info = raw ? JSON.parse(raw) : null;
    if (info && (info.fn === 'runGuerra' || info.fn === 'RUNGUERRA')) props.deleteProperty('EJECUCION_EN_CURSO');
  } catch (e) { /* propiedad corrupta: se deja como está */ }
}

/**
 * _guerraSyncCsvUltMs_() / _guerraSyncCsvAnotarMs_(ms) - PF148 (31-oct-2026). Lo que tardó la última vez _syncGuerraCSV() (propiedad de script GUERRA_SYNC_CSV_ULT_MS). La anotan el paso de respaldo de la cadena RUNGUERRA y la ventana ligera; la ventana ligera la lee para no empezar un respaldo que no le cabe.
 */
function _guerraSyncCsvUltMs_() {
  try { return Number(PropertiesService.getScriptProperties().getProperty('GUERRA_SYNC_CSV_ULT_MS')) || 0; } catch (e) { return 0; }
}

function _guerraSyncCsvAnotarMs_(ms) {
  try { PropertiesService.getScriptProperties().setProperty('GUERRA_SYNC_CSV_ULT_MS', String(Math.round(ms))); } catch (e) { /* solo informativo */ }
}

/**
 * _runGuerraPasoRespaldoCsv_() - PF311 parte B. Paso «Respaldo CSV de Guerra» de la cadena RUNGUERRA: _syncGuerraCSV() sobre la hoja Guerra. Exige CFG.RUNGUERRA_SYNC_CSV_MARGEN_MIN_MS de tiempo en la ejecución;
 * si no queda, devuelve false (el motor lo repite en la tanda siguiente, que arranca con el tiempo completo).
 */
function _runGuerraPasoRespaldoCsv_() {
  var sh = _getSs().getSheetByName(CFG.SHEETS.GUERRA);
  if (!sh) {
    Logger.log('[runGuerra] Respaldo CSV de Guerra: no hay hoja Guerra, no hay nada que respaldar.');
    return true;
  }
  var quedaMs = _msRestantesDeEjecucion_();
  // PF148 (31-oct-2026): igual que la ventana ligera, además del margen fijo se exige lo que tardó el último respaldo con 30 % de holgura (con tope de lo que cabe en una tanda nueva, para que nunca quede imposible).
  var msNecesarios = Math.min(Math.max(CFG.RUNGUERRA_SYNC_CSV_MARGEN_MIN_MS, Math.round(_guerraSyncCsvUltMs_() * 1.3)), CFG.PLATAFORMA_LIMITE_EJECUCION_MS - 60000);
  if (quedaMs < msNecesarios) {
    Logger.log('[runGuerra] Respaldo CSV de Guerra: quedan ' + Math.round(quedaMs / 1000) + ' s y se necesitan unos ' + Math.round(msNecesarios / 1000) + ' s (el último tardó ' + Math.round(_guerraSyncCsvUltMs_() / 1000) + ' s). Se hace en la próxima tanda.');
    _anotarProgresoPaso_('Respaldo CSV de Guerra: 0 de 1 respaldos', 0);
    return false;
  }
  var t = Date.now();
  _syncGuerraCSV(sh);
  _guerraSyncCsvAnotarMs_(Date.now() - t); // PF148
  Logger.log('[runGuerra] Respaldo CSV de Guerra terminado en ' + Math.round((Date.now() - t) / 1000) + ' s.');
  return true;
}

/**
 * _runGuerraPasoCalentarGuerra_() - PF537 (20-nov-2026). Primer paso de lo que antes era «Caché y publicaciones» (PF311 parte B) en la cadena RUNGUERRA: calcula el Dashboard, calienta el caché de la guerra en vivo y publica guerra.json.
 * Las otras tres publicaciones (roster.json, home.json, torneos.json) ya no van aquí: son pasos propios (_runGuerraPasoPublicar_()). Exige 1 m 30 s de margen como mínimo, o lo que tardó la última vez por 1,5, con tope de lo que cabe en una tanda nueva.
 */
function _runGuerraPasoCalentarGuerra_() {
  return _runGuerraPasoPublicar_('guerra', 'Caché y guerra.json', CFG.RUNGUERRA_SYNC_CSV_MARGEN_MIN_MS, function () {
    var limiteMs = Date.now() + _msRestantesDeEjecucion_() - 45000;
    _calentarCacheGuerraEnVivo_(WEB_GUERRA_VIVO_TTL_CALENTADO_FUERA_SEG, limiteMs, true);
    return !CALENTAR_OMITIO_PUBLICACION_;
  });
}

/**
 * _runGuerraPasoPublicar_(clave, nombre, margenMinMs, trabajo) - PF537 (20-nov-2026). Ejecuta UNA publicación de la cadena RUNGUERRA como paso propio. Antes las cuatro iban juntas en un solo paso que empezaba con unos 134 s de tanda gastados y no se podía interrumpir:
 * el 17-nov roster.json tardó 169 s, home.json 107 s y el Dashboard 189 s con el mismo código, y la ejecución se cortó a los 361 s (6 veces del 14 al 19-nov, PF536 punto 5). Con un paso por publicación, el motor mira el reloj entre una y otra y manda la siguiente a una tanda nueva.
 * Antes de empezar exige tiempo según lo que tardó la última vez que terminó bien (propiedad RUNGUERRA_PUBLICAR_ULT_MS_<clave>) por 1,5, y como mínimo `margenMinMs`, con tope de lo que cabe en una tanda nueva. Si no hay tiempo, o `trabajo` devuelve false (incompleto), devuelve false y el motor lo repite en la tanda siguiente;
 * tras 2 repeticiones se deja para la próxima hora, para no encadenar tandas sin fin. Un error de la publicación se anota y también se deja para la próxima hora, como antes. [→ Contexto_Base_Web.md §PF537]
 */
function _runGuerraPasoPublicar_(clave, nombre, margenMinMs, trabajo) {
  var props = PropertiesService.getScriptProperties();
  var claveIntentos = 'RUNGUERRA_PUBLICAR_INTENTOS_' + clave;
  var claveUlt = 'RUNGUERRA_PUBLICAR_ULT_MS_' + clave;
  var intentos = Number(props.getProperty(claveIntentos)) || 0;
  var msUltimo = Number(props.getProperty(claveUlt)) || 0;
  // §PF655: si la ejecución anterior se cortó DENTRO de esta publicación, su marca de arranque sigue puesta. Hasta ahora solo se guardaba lo que tardó la última vez que terminó bien (en caliente: 22 s el Dashboard que en frío tarda 300 s), y el paso se volvía a empezar sin tiempo.
  var claveArr = 'RUNGUERRA_PUBLICAR_ARR_' + clave;
  try {
    var crudoArr = props.getProperty(claveArr);
    if (crudoArr) {
      props.deleteProperty(claveArr);
      var oArr = JSON.parse(crudoArr);
      var minArrMs = Math.max(CFG.PLATAFORMA_LIMITE_EJECUCION_MS - (Number(oArr.t0) - Number(oArr.te)), 0);
      if (minArrMs > msUltimo) {
        msUltimo = minArrMs;
        props.setProperty(claveUlt, String(msUltimo));
        Logger.log('[runGuerra] ' + nombre + ': la ejecución anterior se cortó por tiempo dentro de este paso; se anota que tarda al menos ' + Math.round(msUltimo / 1000) + ' s.');
      }
    }
  } catch (eArr) { /* la marca es solo una ayuda */ }
  var msNecesarios = Math.min(Math.max(margenMinMs, Math.round(msUltimo * 1.5)), CFG.PLATAFORMA_LIMITE_EJECUCION_MS - 60000);
  var quedaMs = _msRestantesDeEjecucion_();
  if (quedaMs < msNecesarios) {
    if (intentos >= 2) {
      props.deleteProperty(claveIntentos);
      Logger.log('[runGuerra] ' + nombre + ': sin tiempo tras ' + (intentos + 1) + ' tandas. Se deja para la próxima hora.');
      return true;
    }
    props.setProperty(claveIntentos, String(intentos + 1));
    Logger.log('[runGuerra] ' + nombre + ': quedan ' + Math.round(quedaMs / 1000) + ' s y se necesitan unos ' + Math.round(msNecesarios / 1000) + ' s (la última vez tardó ' + Math.round(msUltimo / 1000) + ' s). Se hace en la próxima tanda.');
    _anotarProgresoPaso_(nombre + ': 0 de 1 publicaciones', 0);
    return false;
  }
  var t = Date.now();
  var completo = true;
  PUBLICAR_CON_AVANCE_ = false; // §PF674
  try { props.setProperty(claveArr, JSON.stringify({ t0: t, te: MEDIDOR_T0_MS_ })); } catch (eMarcaArr) { /* la marca es solo una ayuda */ } // §PF655
  try {
    completo = trabajo() !== false;
  } catch (eTrabajo) {
    try { props.deleteProperty(claveArr); } catch (eBorraArr1) { /* ayuda */ }
    Logger.log('[runGuerra] ' + nombre + ': falló: ' + eTrabajo.message + '. Se reintenta en la próxima hora.');
    props.deleteProperty(claveIntentos);
    return true;
  }
  try { props.deleteProperty(claveArr); } catch (eBorraArr2) { /* la marca es solo una ayuda */ } // §PF655: terminó o quedó incompleto sin que la plataforma lo cortara
  var ms = Date.now() - t;
  Logger.log('[runGuerra] ' + nombre + ' terminado en ' + Math.round(ms / 1000) + ' s' + (completo ? '' : ' (quedó incompleto por falta de tiempo)') + '.');
  if (completo) {
    try { props.setProperty(claveUlt, String(ms)); } catch (eUlt) { /* solo una referencia */ }
    props.deleteProperty(claveIntentos);
    return true;
  }
  if (intentos >= (PUBLICAR_CON_AVANCE_ ? 5 : 2)) { // §PF674: si cada tanda deja etapas guardadas, hay avance real y se permiten más tandas
    props.deleteProperty(claveIntentos);
    Logger.log('[runGuerra] ' + nombre + ': quedó incompleto tras ' + (intentos + 1) + ' tandas. Se deja para la próxima hora.');
    return true;
  }
  props.setProperty(claveIntentos, String(intentos + 1));
  _anotarProgresoPaso_(nombre + ': incompleto, 0 de 1 publicaciones', 0);
  return false;
}

/**
 * capturarApiClanes_(maxEdadMs, origen) - FUNCION DE CAPTURA (17-oct-2026, pedido usuario; PF091). Es lo UNICO que pide a la API
 * /clans/{tag} y /clans/{tag}/currentriverrace de los 5 clanes y guarda el resultado (checkpoint Cache_Clanes_Progreso.json,
 * que escribe _fetchClanesBasico() solo si llegaron los 5 clanes completos). No toca hojas, Dashboard, Web, Pendientes ni
 * Mensajes: eso se hace despues, con lo que esta funcion deja guardado. La llaman runGuerra() (fuera de la ventana,
 * 1 vez por hora UTC) y _runGuerraVentanaLigera_() (de 4:00 a 4:59 a. m. Lima, cada 5 min). No toma candado propio: corre
 * dentro del de runGuerra(), asi que la ventana protegida no la bloquea. maxEdadMs = cuanto puede tener el checkpoint para
 * reutilizarlo en vez de pedir a la API (en la ventana, 90 s: con disparos de 5 min nunca se reutiliza).
 * Devuelve lo mismo que _fetchClanesBasico(). [→ Contexto_Base_Web.md §PF091]
 */
function capturarApiClanes_(maxEdadMs, origen) {
  var t0 = Date.now();
  Logger.log('[Captura] INICIO (' + (origen || 'sin origen') + ', edad maxima del checkpoint ' + Math.round(maxEdadMs / 1000) + ' s)');
  var datos = _fetchClanesBasico(maxEdadMs);
  // PF091 (17-oct-2026): primera consulta de cada clan y periodo (todas las corridas, tambien la ventana: solo una propiedad
  // de script) y, FUERA de la ventana, los JSON de clans y currentriverrace con las mismas respuestas (sin API).
  _registrarPrimeraConsultaDesdeCaptura_();
  // PF194 (23-oct-2026): foto de la fama acumulada de cada clan (propios y rivales) para poder mostrar la fama de HOY en el pronóstico de guerra. Solo una propiedad de script; si falla, la captura sigue. [→ Contexto_Base_Web.md §PF194]
  try { _pronosticoRegistrarFotoDia_(); }
  catch (eFotoDia) { Logger.log('[Captura] No se pudo guardar la foto diaria de fama: ' + eFotoDia.message); }
  if (origen !== 'ventana') _guardarJsonClanesDesdeCaptura_();
  // PF375 (5-nov-2026): si apareció un clan sospechoso nuevo (rival de la semana, Conflictos o vetado), se actualizan las alertas de clanes sospechosos. Casi siempre no hace nada (compara una firma) y nunca lanza error. [→ Contexto_Base_Web.md §PF375]
  if (origen !== 'ventana') _alertasClanesDesdeCaptura_();
  Logger.log('[Captura] FIN (' + (origen || 'sin origen') + ', ' + Math.round((Date.now() - t0) / 1000) + ' s)');
  return datos;
}

/**
 * _runGuerraVentanaLigera_(t0) [→ Contexto_Base_Web.md §B118]
 */
function _runGuerraVentanaLigera_(t0) {
  capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS_GUERRA_VENTANA, 'ventana');
  var resultadoGuerra = updateGuerraSheet();

  if (CFG.RUNGUERRA_VENTANA_SYNC_CSV) {
    if (resultadoGuerra === false) {
      Logger.log('[runGuerra][ventana] CSV omitido: la restauración de la hoja Guerra quedó incompleta; se reintenta en la próxima corrida.');
    } else {
      var msUsados = Date.now() - t0;
      var msLimite = CFG.PLATAFORMA_LIMITE_EJECUCION_MS - CFG.RUNGUERRA_SYNC_CSV_MARGEN_MIN_MS;
      // PF148 (31-oct-2026): además del margen fijo, se compara lo que queda con lo que tardó el último respaldo (con 30 % de holgura). El 20-oct el respaldo empezó con tiempo «suficiente» según el margen y la ejecución se cortó a los 361 s.
      var msUltSync = _guerraSyncCsvUltMs_();
      var msNecesariosSync = Math.max(CFG.RUNGUERRA_SYNC_CSV_MARGEN_MIN_MS, Math.round(msUltSync * 1.3));
      var msQuedanVentana = CFG.PLATAFORMA_LIMITE_EJECUCION_MS - msUsados;
      if (msUsados > msLimite) {
        Logger.log('[runGuerra][ventana] _syncGuerraCSV() SALTADO: ya van ' + Math.round(msUsados / 1000) +
          's, sin margen (' + Math.round(msLimite / 1000) + 's). La hoja Guerra ya quedó actualizada; el CSV se pone al día en la próxima corrida.');
      } else if (msQuedanVentana < msNecesariosSync) {
        Logger.log('[runGuerra][ventana] _syncGuerraCSV() SALTADO: quedan ' + Math.round(msQuedanVentana / 1000) + ' s y el último respaldo tardó ' + Math.round(msUltSync / 1000) +
          ' s (se piden ' + Math.round(msNecesariosSync / 1000) + ' s con holgura). La hoja Guerra ya quedó actualizada; el CSV se pone al día en la corrida horaria.');
      } else {
        var shG = _getSs().getSheetByName(CFG.SHEETS.GUERRA);
        if (shG) {
          var tSyncV = Date.now();
          _syncGuerraCSV(shG);
          _guerraSyncCsvAnotarMs_(Date.now() - tSyncV);
        }
        _revisarCsvAlSalir_(t0); // PF291
      }
    }
  }
  Logger.log('=== Actualización Guerra FIN (ventana ligera 4-5am, ' + Math.round((Date.now() - t0) / 1000) + 's) ===');
}

/**
 * runGenerarMensajes() - Genera todos los mensajes de WhatsApp.
 */
function runGenerarMensajes() {
  // FIX (02-oct-2026): si Pendientes abortó por API caída, no se regeneran
  // mensajes a partir de una hoja desactualizada.
  var abortTs = 0;
  try { abortTs = Number(PropertiesService.getScriptProperties().getProperty('PENDIENTES_ABORT_TS')) || 0; } catch (eA) {}
  var abortReciente = abortTs > 0 && (Date.now() - abortTs) < 30 * 60 * 1000;
  if ((typeof PENDIENTES_ABORTADO_POR_API !== 'undefined' && PENDIENTES_ABORTADO_POR_API) || abortReciente) {
    Logger.log('[Mensajes] OMITIDO: Pendientes no se actualizó por falla de la API en esta corrida.');
    return;
  }
  Logger.log('[Mensajes] Generando mensajes...');
  generarTodosMensajes();
  Logger.log('[Mensajes] Completado.');
}

/**
 * runCalendario() - Genera el calendario del mes actual.
 */
function runCalendario() {
  Logger.log('[Calendario] Generando calendario del mes actual...');
  GenerarCalendario();
  Logger.log('[Calendario] Completado.');
}

/**
 * runResaltarDia() - Resalta el día actual en el Calendario.
 */
function runResaltarDia() {
  if (_bloquearSiReenumerando_('runResaltarDia')) return; // PF260
  Logger.log('[Calendario] Resaltando día actual...');

  // FIX (13-ago-2026, pedido del usuario): "el calendario trae la fecha [→ Contexto_Base_Web.md §B119]
  capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'runResaltarDia');
  resaltarDiaActual();
  Logger.log('[Calendario] Completado.');
}

/**
 * runSyncPlantillas() - Sincroniza las plantillas (Google Docs de Drive) hacia el índice de contenido.
 */
function runSyncPlantillas() {
  Logger.log('[Plantillas] Iniciando sincronización...');
  syncPlantillasDesdeDrive();
  Logger.log('[Plantillas] Completado.');
}

/**
 * runFormato() - Aplica formato global bajo demanda o por trigger diario.
 */
function runFormato() {
  if (_bloquearSiReenumerando_('runFormato')) return; // PF260
  Logger.log('[Formato] Ejecutando aplicarFormatoGlobal...');
  aplicarFormatoGlobal();
  Logger.log('[Formato] Completado.');
}

/**
 * runRepararTelefonos() - Ejecutar manualmente UNA VEZ para corregir el bug [→ Contexto_Base_Web.md §B120]
 */
function runRepararTelefonos() {
  Logger.log('[Reparación] Iniciando reparación de formato de teléfonos...');
  repararFormatoTelefonos();
  Logger.log('[Reparación] Completado.');
}

/**
 * runRepararRazon() - Ejecutar manualmente UNA VEZ para limpiar valores [→ Contexto_Base_Web.md §B121]
 */
function runRepararRazon() {
  Logger.log('[Reparación] Iniciando reparación de la columna Razón...');
  repararRazonInvalida();
  Logger.log('[Reparación] Completado.');
}

/**
 * runLimpiarHistorialDuplicado() - Ejecutar manualmente cuando se necesite [→ Contexto_Base_Web.md §B122]
 */
function runLimpiarHistorialDuplicado() {
  Logger.log('[Limpieza Historial] Iniciando...');
  _ejecutarConLockManual_('runLimpiarHistorialDuplicado', limpiarDuplicadosHistorial); // §PF764 (H-031): borra filas por número; con la marca de ejecución no se cruza con la cadena que agrega al Historial
  Logger.log('[Limpieza Historial] Completado.');
}

/**
 * runRenombrarHistorialLegacy() - Ejecutar manualmente UNA VEZ para migrar [→ Contexto_Base_Web.md §B123]
 */
function runRenombrarHistorialLegacy() {
  Logger.log('[Setup] Renombrado manual Ascensos/Historial: iniciando...');
  _renombrarHojasHistorialLegacy();
  Logger.log('[Setup] Renombrado manual Ascensos/Historial: completado.');
}

/**
 * repararEncabezadosDuplicadosControl() [→ Contexto_Base_Web.md §B124]
 */
function repararEncabezadosDuplicadosControl() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.CONTROL);
  if (!sh) { Logger.log('[Fase 6] Hoja ' + CFG.SHEETS.CONTROL + ' no encontrada.'); return []; }

  var COL_INICIO_GRID = 17; // FIX (03-ago-2026): 18 -> 17 (Jugador eliminada)
  var corregidas = [];
  var col = COL_INICIO_GRID;

  for (var m = 0; m < CONTROL_METRICAS.length; m++) {
    var metrica = CONTROL_METRICAS[m];
    var colExtrasInicio = col + (metrica.ancho - metrica.extras.length);

    for (var e = 0; e < metrica.extras.length; e++) {
      var colExtra = colExtrasInicio + e;
      var valorEsperado = metrica.extras[e];
      var celdaArriba = sh.getRange(2, colExtra);
      var celdaFila3  = sh.getRange(3, colExtra);

      var valorArriba = String(celdaArriba.getValue() || '').trim();
      var valorFila3  = String(celdaFila3.getValue() || '').trim();

      var tocada = false;

      if (valorFila3 !== valorEsperado) {
        celdaFila3.setValue(valorEsperado);
        tocada = true;
      }
      // Solo borra "arriba" si tiene justo el rótulo esperado (evita tocar
      // una celda con contenido inesperado, para revisión manual puntual).
      if (valorArriba === valorEsperado) {
        celdaArriba.setValue('');
        tocada = true;
      }

      if (tocada) corregidas.push(celdaFila3.getA1Notation() + ' ("' + valorEsperado + '")');
    }

    col += metrica.ancho;
  }

  if (corregidas.length > 0) {
    Logger.log('[Fase 6] repararEncabezadosDuplicadosControl(): rótulo reubicado en fila 3 (arriba en blanco) en: ' +
               corregidas.join(', ') + '.');
  } else {
    Logger.log('[Fase 6] repararEncabezadosDuplicadosControl(): nada que corregir (ya estaba en el estado correcto).');
  }

  return corregidas;
}

/**
 * repararResumenExtrasControl() [→ Contexto_Base_Web.md §B125]
 */
function repararResumenExtrasControl() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.CONTROL);
  if (!sh) { Logger.log('[Resumen] Hoja ' + CFG.SHEETS.CONTROL + ' no encontrada.'); return []; }

  var COL_INICIO_GRID = 17; // FIX (03-ago-2026): 18 -> 17 (Jugador eliminada)
  var corregidas = [];
  var col = COL_INICIO_GRID;

  for (var m = 0; m < CONTROL_METRICAS.length; m++) {
    var metrica = CONTROL_METRICAS[m];
    var extras = metrica.extras;
    var colExtrasInicio = col + (metrica.ancho - extras.length);

    if (extras.length > 1) {
      var primeraCelda = sh.getRange(2, colExtrasInicio);
      var mergesActuales = primeraCelda.getMergedRanges();
      var yaOk = String(primeraCelda.getValue() || '').trim() === 'Resumen' &&
                 mergesActuales.length > 0 &&
                 mergesActuales[0].getNumColumns() === extras.length;

      if (!yaOk) {
        var rango = sh.getRange(2, colExtrasInicio, 1, extras.length);
        var mergesPrevios = rango.getMergedRanges();
        for (var mp = 0; mp < mergesPrevios.length; mp++) mergesPrevios[mp].breakApart();

        rango.merge()
          .setValue('Resumen')
          .setBackground(CFG.COLORES.HEADER_BG)
          .setFontColor(CFG.COLORES.HEADER_FG)
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle');
        corregidas.push(rango.getA1Notation() + ' ("Resumen", combinada)');
      }
    } else if (extras.length === 1) {
      var celda = sh.getRange(2, colExtrasInicio);
      if (String(celda.getValue() || '').trim() !== 'Resumen') {
        celda.setValue('Resumen')
          .setBackground(CFG.COLORES.HEADER_BG)
          .setFontColor(CFG.COLORES.HEADER_FG)
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle');
        corregidas.push(celda.getA1Notation() + ' ("Resumen", sin combinar)');
      }
    }

    col += metrica.ancho;
  }

  if (corregidas.length > 0) {
    Logger.log('[Resumen] repararResumenExtrasControl(): "Resumen" escrito en: ' + corregidas.join(', ') + '.');
  } else {
    Logger.log('[Resumen] repararResumenExtrasControl(): nada que corregir (ya estaba en el estado correcto).');
  }

  return corregidas;
}

/**
 * installTriggers() - ALIAS de activarTodosLosActivadores() (08_Activadores.gs). Conservado para no romper llamadas [→ Contexto_Base_Web.md §B126]
 */
function installTriggers() {
  activarTodosLosActivadores();
}

/**
 * removeTriggers() - ALIAS de desactivarTodosLosActivadores() (08_Activadores.gs). OJO, cambio de comportamiento [→ Contexto_Base_Web.md §B127]
 */
function removeTriggers() {
  desactivarTodosLosActivadores();
}

/**
 * iniciarTorneoEnVivo(inicio) [→ Contexto_Base_Web.md §B128]
 */
function iniciarTorneoEnVivo(inicio) {
  iniciarActualizacionTorneoEnVivo(inicio);
}

/**
 * detenerTorneoEnVivo() [→ Contexto_Base_Web.md §B129]
 */
function detenerTorneoEnVivo() {
  detenerActualizacionTorneoEnVivo();
}

// ----- Funciones internas / helpers ----- [→ Contexto_Base_Web.md §B130]

// SECCIÓN 2: FUNCIONES INTERNAS (helpers — no pensadas para correr a mano; [→ Contexto_Base_Web.md §B131]

// RESTO DE FUNCIONES [→ Contexto_Base_Web.md §B132]
/**
 * _estadoVentanaGuerra_(ahora) [→ Contexto_Base_Web.md §B133]
 */
function _estadoVentanaGuerra_(ahora) {
  var d = ahora || new Date();
  var m = d.getUTCHours() * 60 + d.getUTCMinutes();
  var ini = CFG.VENTANA_GUERRA_INI_UTC_MIN, fin = CFG.VENTANA_GUERRA_FIN_UTC_MIN;
  var pre = CFG.VENTANA_GUERRA_PRE_MARGEN_MIN || 0;
  return {
    enVentana: (m >= ini && m < fin),
    protegida: (m >= ini - pre && m < fin)
  };
}

/**
 * _liberarLockSiNoEsRunGuerra_() [→ Contexto_Base_Web.md §B134]
 */
function _liberarLockSiNoEsRunGuerra_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty('EJECUCION_EN_CURSO');
    var info = raw ? JSON.parse(raw) : null;
    if (info && info.fn === 'runGuerra') return;
    props.deleteProperty('EJECUCION_EN_CURSO');
  } catch (e) { /* propiedad corrupta: se deja como esta */ }
}

// _reenumeracionEnCurso_(): PF260 (25-oct-2026); true si hay una reenumeración de temporadas sin terminar. Mientras sea true NO debe correr nada que lea o escriba numeración propia: una corrida a medias mezclaría la numeración vieja y la nueva.
// 14-nov-2026 (segunda guarda): ya no depende solo de REENUM_PASO. La bandera REENUM_BLOQUEO ('1') se pone al iniciar o reanudar la reenumeración y solo se borra cuando termina completa (_continuarRunReenumerarTemporadas()), así que runGuerra, runUpdate y el resto siguen bloqueados aunque REENUM_PASO se pierda o el paso falle.
function _reenumeracionEnCurso_() {
  var props = PropertiesService.getScriptProperties();
  return props.getProperty('REENUM_PASO') !== null || props.getProperty('REENUM_BLOQUEO') === '1';
}

// _bloquearSiReenumerando_(nombreFn): PF260; devuelve true (y lo anota en el log) si hay reenumeración en curso; el llamador debe salir sin hacer nada. No toma ni libera ningún lock.
function _bloquearSiReenumerando_(nombreFn) {
  if (!_reenumeracionEnCurso_()) return false;
  Logger.log('[Reenumeración] ' + nombreFn + '(): NO se ejecuta, hay una reenumeración de temporadas en curso (REENUM_PASO = ' +
    PropertiesService.getScriptProperties().getProperty('REENUM_PASO') + ', REENUM_BLOQUEO = ' + PropertiesService.getScriptProperties().getProperty('REENUM_BLOQUEO') + '). Se retoma sola cuando termine.');
  return true;
}

// PF281 (26-oct-2026): motivo por el que _adquirirLockEjecucion() devolvió false en ESTA ejecución: 'ocupado' (lock corto ocupado u otra ejecución en curso: vale la pena reintentar) o 'otro' (reenumeración o ventana de guerra: no se reintenta). Vacío si no fue rechazada.
var LOCK_ULTIMO_RECHAZO_ = '';

// _consumirExcepcionVentanaReenum_(nombreFn): 22-nov-2026; excepción MANUAL a la ventana de guerra protegida, solo para reanudarReenumerarTemporadas(). Solo vale si reanudarReenumerarTemporadasExcepcional() (47_Migraciones.gs)
// dejó la marca REENUM_EXCEPCION_VENTANA hace menos de 2 minutos; la marca se borra al leerla (sirve una sola vez) y cualquier otra función sigue bloqueada. Ante cualquier duda devuelve false y la protección queda como siempre.
function _consumirExcepcionVentanaReenum_(nombreFn) {
  if (nombreFn !== 'reanudarReenumerarTemporadas') return false;
  try {
    var props = PropertiesService.getScriptProperties();
    var marca = Number(props.getProperty('REENUM_EXCEPCION_VENTANA'));
    props.deleteProperty('REENUM_EXCEPCION_VENTANA');
    if (!isFinite(marca) || marca <= 0 || Date.now() - marca > 120000) return false;
    Logger.log('[Lock] reanudarReenumerarTemporadas(): EXCEPCION MANUAL a la ventana de guerra protegida (autorizada hace ' + Math.round((Date.now() - marca) / 1000) + ' s).');
    return true;
  } catch (e) { return false; }
}

function _adquirirLockEjecucion(nombreFn) {
  LOCK_ULTIMO_RECHAZO_ = '';
  // PF260: con una reenumeración en curso solo pueden tomar el lock las funciones de la propia reenumeración (runGuerra incluida: escribiría con numeración mezclada).
  if (nombreFn !== 'runReenumerarTemporadas' && nombreFn !== 'reanudarReenumerarTemporadas' && _bloquearSiReenumerando_(nombreFn)) { LOCK_ULTIMO_RECHAZO_ = 'otro'; return false; }
  // VENTANA DE GUERRA PROTEGIDA (05-oct-2026): fuera de runGuerra() nada puede empezar desde
  // CFG.VENTANA_GUERRA_PRE_MARGEN_MIN minutos antes de las 4:00 a.m. Lima hasta las 5:00 a.m.
  if (nombreFn !== 'runGuerra' && CFG.VENTANA_GUERRA_BLOQUEAR_OTROS && _estadoVentanaGuerra_().protegida && !_consumirExcepcionVentanaReenum_(nombreFn)) {
    Logger.log('[Lock] ' + nombreFn + '(): NO se inicia, esta dentro de la ventana de guerra protegida (' +
      Math.floor(CFG.VENTANA_GUERRA_INI_UTC_MIN / 60 - 5) + ':00-' + Math.floor(CFG.VENTANA_GUERRA_FIN_UTC_MIN / 60 - 5) +
      ':00 Lima, mas ' + CFG.VENTANA_GUERRA_PRE_MARGEN_MIN + ' min de margen previo). Solo runGuerra() puede correr ahora; ' +
      'reintentar despues de las 5:00 a.m.');
    LOCK_ULTIMO_RECHAZO_ = 'otro';
    return false;
  }
  var miniLock = LockService.getScriptLock();
  if (!miniLock.tryLock(5000)) {
    Logger.log('[Lock] ' + nombreFn + '(): no se pudo verificar el estado de ejecución (lock corto ocupado). Se cancela esta ejecución.');
    LOCK_ULTIMO_RECHAZO_ = 'ocupado';
    return false;
  }
  try {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty('EJECUCION_EN_CURSO');
    var ahora = Date.now();
    if (raw) {
      try {
        var info = JSON.parse(raw);
        var antiguedad = ahora - info.inicio;
        if (antiguedad < CFG.LOCK_MAX_DURACION_MS) {
          Logger.log('[Lock] ' + nombreFn + '(): ya hay otra ejecución en curso (' + info.fn + ', iniciada hace ' + Math.round(antiguedad / 1000) + 's). Se cancela esta ejecución para evitar duplicados.');
          LOCK_ULTIMO_RECHAZO_ = 'ocupado';
          return false;
        }
        Logger.log('[Lock] ' + nombreFn + '(): se encontró un lock vencido de ' + info.fn + ' (iniciado hace ' + Math.round(antiguedad / 1000) + 's, > ' + (CFG.LOCK_MAX_DURACION_MS / 1000) + 's). Se asume una ejecución colgada/cortada por timeout y se libera automáticamente.');
      } catch (e) {
        // Propiedad corrupta: se ignora y se sobreescribe.
      }
    }
    props.setProperty('EJECUCION_EN_CURSO', JSON.stringify({ fn: nombreFn, inicio: ahora }));
    return true;
  } finally {
    miniLock.releaseLock();
  }
}

function _refrescarLockEjecucion(nombreFn) {
  PropertiesService.getScriptProperties().setProperty('EJECUCION_EN_CURSO', JSON.stringify({ fn: nombreFn, inicio: Date.now() }));
}

function _liberarLockEjecucion() {
  PropertiesService.getScriptProperties().deleteProperty('EJECUCION_EN_CURSO');
}

function _borrarTriggersDeContinuacion(nombreHandler) {
  // §PF685 (7-dic-2026): ScriptApp.getProjectTriggers() lanzó «Lo sentimos, se produjo un error en el servidor» (3-dic 12:15 p. m., `_reintentarRunUpdateProgramado`) y «No se puede hablar para activar el servicio»
  // (4-dic 12:09 a. m., `_continuarRunGuerraCadena`), y como esta función se llama sin protección al empezar cada tanda, la ejecución entera quedó «Fallida». Son fallos pasajeros de Google: se reintenta hasta
  // 3 veces y, si sigue fallando, se sigue sin borrar (borrar es solo limpieza; un activador sobrante lo vuelve a borrar la tanda siguiente y los candados evitan tandas simultáneas).
  for (var intento = 1; intento <= 3; intento++) {
    try {
      var triggers = ScriptApp.getProjectTriggers();
      for (var i = 0; i < triggers.length; i++) {
        if (triggers[i].getHandlerFunction() === nombreHandler) ScriptApp.deleteTrigger(triggers[i]);
      }
      return;
    } catch (e) {
      Logger.log('[Continuación] ' + nombreHandler + ': borrar los activadores falló en el intento ' + intento + ' de 3 (' + (e && e.message ? e.message : e) + ')' + (intento < 3 ? '; se reintenta.' : '; se sigue sin borrarlos.'));
      if (intento < 3) Utilities.sleep(1500 * intento);
    }
  }
}

function _programarContinuacion(nombreHandler) {
  // §PF604 (1-dic-2026): el 30-nov a las 10:54 p.m. ScriptApp.newTrigger(...).create() lanzó «Lo sentimos, se produjo un error en el servidor» (fallo pasajero de Google) y runAll quedó «Fallida» sin continuación. Ahora se reintenta hasta 4 veces con espera creciente (2, 4 y 6 s). Cada intento borra antes los activadores de ese handler, así que si el error llegó después de crearse el activador no quedan dos. Si los 4 intentos fallan, se relanza el último error como antes.
  var ultimoError = null;
  for (var intento = 1; intento <= 4; intento++) {
    try {
      _borrarTriggersDeContinuacion(nombreHandler);
      ScriptApp.newTrigger(nombreHandler).timeBased().after(10 * 1000).create();
      if (intento > 1) Logger.log('[Continuación] ' + nombreHandler + ': activador creado en el intento ' + intento + ' de 4.');
      return;
    } catch (e) {
      ultimoError = e;
      Logger.log('[Continuación] ' + nombreHandler + ': intento ' + intento + ' de 4 falló (' + (e && e.message ? e.message : e) + ')' + (intento < 4 ? '; se reintenta.' : '; se rinde.'));
      if (intento < 4) Utilities.sleep(2000 * intento);
    }
  }
  throw ultimoError;
}

/**
 * _reintentarDiarioSiCandadoOcupado_(handlerReintento) - PF281 (26-oct-2026). Los diarios que toman el candado (runUpdateProgramado, runSyncCSV)
 * se cancelaban sin reintento si el candado estaba ocupado (el 25-oct runUpdateProgramado perdió su corrida porque una ráfaga de doPost de correcciones
 * tenía el candado de script). Si el rechazo fue por candado ocupado (LOCK_ULTIMO_RECHAZO_ === 'ocupado'), programa UNA ejecución única a
 * CFG.DIARIO_REINTENTO_MS por medio de un handler propio (_reintentarRunUpdateProgramado / _reintentarRunSyncCSV; nunca el mismo handler del
 * activador diario, porque _borrarTriggersDeContinuacion() lo borraría). Máximo CFG.DIARIO_REINTENTO_MAX intentos por día (Lima) y por handler.
 * No reintenta si el rechazo fue por reenumeración o ventana de guerra. Nunca lanza error. [→ Contexto_Base_Web.md §PF281]
 */
function _reintentarDiarioSiCandadoOcupado_(handlerReintento) {
  try {
    if (LOCK_ULTIMO_RECHAZO_ !== 'ocupado') return;
    var props = PropertiesService.getScriptProperties();
    var clave = 'REINTENTO_DIARIO_' + handlerReintento;
    var hoy = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMMdd');
    var n = 0;
    try {
      var g = JSON.parse(props.getProperty(clave) || 'null');
      if (g && g.dia === hoy) n = Number(g.n) || 0;
    } catch (eJson) { n = 0; }
    if (n >= CFG.DIARIO_REINTENTO_MAX) {
      Logger.log('[Reintento diario] ' + handlerReintento + ': se agotaron los ' + CFG.DIARIO_REINTENTO_MAX + ' reintentos de hoy con el candado ocupado. Se vuelve a intentar en el próximo horario.');
      return;
    }
    props.setProperty(clave, JSON.stringify({ dia: hoy, n: n + 1 }));
    _borrarTriggersDeContinuacion(handlerReintento);
    ScriptApp.newTrigger(handlerReintento).timeBased().after(CFG.DIARIO_REINTENTO_MS).create();
    Logger.log('[Reintento diario] ' + handlerReintento + ': el candado estaba ocupado; se reintenta en ' + Math.round(CFG.DIARIO_REINTENTO_MS / 60000) + ' min (intento ' + (n + 1) + ' de ' + CFG.DIARIO_REINTENTO_MAX + ').');
  } catch (e) {
    Logger.log('[Reintento diario] ' + handlerReintento + ': no se pudo programar el reintento: ' + e.message);
  }
}

/** Handler del reintento de runUpdateProgramado (PF281). Borra su propio activador y vuelve a llamar a la función diaria. */
function _reintentarRunUpdateProgramado() {
  _borrarTriggersDeContinuacion('_reintentarRunUpdateProgramado');
  runUpdateProgramado();
}

/** Handler del reintento de runSyncCSV (PF281). Borra su propio activador y vuelve a llamar a la función diaria. */
function _reintentarRunSyncCSV() {
  _borrarTriggersDeContinuacion('_reintentarRunSyncCSV');
  runSyncCSV();
}

// PF283 (26-oct-2026): progreso por tanda en las cadenas de _ejecutarPorTandas. Un paso que puede necesitar varias tandas (hojas derivadas, /players, reenumeración)
// anota su avance con _anotarProgresoPaso_(texto, acumulado) justo antes de devolver false; el motor lo guarda en <ID>_PROGRESO_PASO y en la tanda siguiente dice
// si AVANZÓ o hubo SIN AVANCE. Al empezar cada tanda el motor escribe una línea «ESTADO al empezar» (paso por empezar o en curso). [→ Contexto_Base_Web.md §PF283]
var PROGRESO_PASO_ = null;
function _anotarProgresoPaso_(texto, acumulado) {
  PROGRESO_PASO_ = { texto: String(texto || ''), acum: Number(acumulado) };
}

// PF285 (27-oct-2026): ayuda genérica del detalle de avance de un paso (regla 0.10 de la skill), con el mismo patrón de _reenumProgreso_() (47_Migraciones.gs).
// Escribe dos líneas en el registro (acumulado de un total con porcentaje, tandas anteriores y lo que falta; y lo hecho en esta tanda) y anota el avance para el motor.
// Se llama justo antes de devolver false. etiqueta: tag del registro (sin corchetes); nombre: qué se cuenta; previas: hecho en tandas anteriores; estaTanda: hecho en esta; unidad: p. ej. 'hojas'. [→ Contexto_Base_Web.md §PF285]
function _logProgresoPaso_(etiqueta, nombre, previas, estaTanda, total, unidad) {
  var acum = previas + estaTanda;
  var pct = total > 0 ? Math.round(acum * 100 / total) : 100;
  Logger.log('[' + etiqueta + ']   ' + nombre + ': acumulado ' + acum + ' de ' + total + ' ' + unidad + ' (' + pct + ' %); en tandas anteriores: ' + previas + '; faltan ' + Math.max(total - acum, 0) + '.');
  Logger.log('[' + etiqueta + ']   ' + nombre + ': en esta tanda: ' + estaTanda + ' ' + unidad + '.');
  _anotarProgresoPaso_(nombre + ': ' + acum + ' de ' + total + ' ' + unidad, acum);
}

/**
 * _correrFasesDePaso_(etiqueta, clave, fases) - §PF698 (8-dic-2026). Corre un paso largo como una lista de fases que se reanuda sola: la fase por la que va se guarda en la propiedad FASES_<clave>.
 * fases: [{ nombre, estimadoMs, fn }]. fn devuelve true al terminar, o { incompleto: true, avance: n, texto } si quedó a medias y puede continuar (por ejemplo, filas escritas hasta ahora).
 * Una fase que no es la primera de la llamada solo empieza si al paso (según su presupuesto) y a la ejecución les queda el tiempo que declara su estimadoMs (_haySuficienteTiempoParaFase_()); la primera siempre
 * empieza, así que cada llamada avanza. Devuelve true si todas las fases terminaron (y borra la propiedad) o false si quedó alguna pendiente; en ese caso anota el avance para el motor (_anotarProgresoPaso_()):
 * fase * 1.000.000 + unidades de la fase en curso, así el motor ve que avanzó y puede volver a llamar al mismo paso en la misma tanda o programar la continuación.
 * Quien inicia la cadena debe borrar la propiedad (_limpiarEstadoRunHistoriales_() lo hace) para que una corrida nueva no salte fases de una abortada.
 */
function _correrFasesDePaso_(etiqueta, clave, fases) {
  var props = PropertiesService.getScriptProperties();
  var prop = 'FASES_' + clave;
  var est = { fase: 0, u: 0 };
  try {
    var g = JSON.parse(props.getProperty(prop) || 'null');
    if (g && Number(g.fase) >= 0 && Number(g.fase) < fases.length) est = { fase: Math.floor(Number(g.fase)), u: Number(g.u) || 0 };
  } catch (eFase) { est = { fase: 0, u: 0 }; }
  var previas = est.fase, hechasLlamada = 0;
  for (var i = est.fase; i < fases.length; i++) {
    var f = fases[i];
    if (hechasLlamada > 0 && !_haySuficienteTiempoParaFase_(f.estimadoMs)) {
      Logger.log('[' + etiqueta + '] La fase ' + (i + 1) + '/' + fases.length + ' (' + f.nombre + ') no empieza ahora: necesita unos ' + Math.round(f.estimadoMs / 1000) + ' s y al paso le quedan ' +
        (PRESUPUESTO_PASO_MS_ > 0 ? Math.max(Math.round(_msRestantesDePaso_() / 1000), 0) + ' s de su presupuesto' : 'pocos segundos') + ' y a la ejecución ' + Math.max(Math.round(_msRestantesDeEjecucion_() / 1000), 0) + ' s. Sigue en la llamada siguiente.');
      break;
    }
    var nombreFase = etiqueta + ' (fase ' + (i + 1) + '/' + fases.length + '): ' + f.nombre;
    var t0 = _medidorEmpieza_(nombreFase);
    var r = f.fn();
    _medidorTermina_(nombreFase, t0);
    if (r && r.incompleto) {
      est.u += Number(r.avance) || 0;
      props.setProperty(prop, JSON.stringify(est));
      Logger.log('[' + etiqueta + '] Fase ' + (i + 1) + '/' + fases.length + ' (' + f.nombre + ') incompleta: ' + (r.texto || 'quedó a medias') + '. Se retoma ahí en la llamada siguiente.');
      _anotarProgresoPaso_(etiqueta + ': fase ' + (i + 1) + ' de ' + fases.length + ' (' + f.nombre + '), ' + (r.texto || 'a medias'), est.fase * 1000000 + est.u);
      return false;
    }
    est = { fase: i + 1, u: 0 };
    hechasLlamada++;
    if (est.fase < fases.length) props.setProperty(prop, JSON.stringify(est));
  }
  if (est.fase >= fases.length) {
    props.deleteProperty(prop);
    return true;
  }
  _logProgresoPaso_(etiqueta, 'Fases terminadas', previas, hechasLlamada, fases.length, 'fases');
  _anotarProgresoPaso_(etiqueta + ': ' + est.fase + ' de ' + fases.length + ' fases terminadas', est.fase * 1000000); // misma escala que arriba, para que el motor compare bien
  return false;
}

/** _haySuficienteTiempoParaFase_(estimadoMs) - §PF698. true si al paso (según su presupuesto declarado, si lo tiene) y a la ejecución les queda el tiempo de la fase; el margen de la ejecución es el de _debeAplazarPaso_(). */
function _haySuficienteTiempoParaFase_(estimadoMs) {
  if (PRESUPUESTO_PASO_MS_ > 0 && _msRestantesDePaso_() < estimadoMs) return false;
  return !_debeAplazarPaso_(estimadoMs, _msRestantesDeEjecucion_());
}

function _logEstadoTanda_(id, paso, total, reintento, tandasPaso, progPrevio, nombresPasos) {
  var etiq = '[' + id + '] ';
  var nombre = (nombresPasos && nombresPasos[paso]) ? ': ' + nombresPasos[paso] : '';
  if (paso === 0 && !reintento) {
    Logger.log(etiq + 'ESTADO al empezar: cadena nueva. Ningún paso cerrado; paso 1/' + total + ' POR EMPEZAR' + nombre + '.');
  } else if (reintento) {
    Logger.log(etiq + 'ESTADO al empezar: pasos cerrados ' + paso + '/' + total + '; paso ' + (paso + 1) + '/' + total + ' EN CURSO' + nombre +
      ' (la tanda anterior lo dejó incompleto; esta es la tanda ' + (tandasPaso + 1) + ' de este paso).' +
      (progPrevio && progPrevio.texto ? ' Progreso guardado al cierre de la tanda anterior: ' + progPrevio.texto + '.' : ' Ese paso no informa su avance interno.'));
  } else {
    Logger.log(etiq + 'ESTADO al empezar: pasos cerrados ' + paso + '/' + total + '; paso ' + (paso + 1) + '/' + total + ' POR EMPEZAR' + nombre +
      ' (la tanda anterior cerró el paso ' + paso + ' y se quedó sin tiempo).');
  }
}

function _logAvanceTanda_(id, paso, total, tandaDelPaso, progPrevio, prog) {
  var etiq = '[' + id + ']   Avance del paso ' + (paso + 1) + '/' + total + ' (tanda ' + tandaDelPaso + ' de este paso): ';
  if (!prog || !prog.texto) {
    Logger.log(etiq + 'este paso no informa su avance interno, así que no se puede saber si avanzó respecto a la tanda anterior; revisa las líneas del paso más arriba.');
    return;
  }
  if (!progPrevio || progPrevio.acum === null || progPrevio.acum === undefined || isNaN(Number(progPrevio.acum)) || isNaN(prog.acum)) {
    Logger.log(etiq + 'al cierre: ' + prog.texto + '. (Sin tanda anterior comparable de este paso.)');
    return;
  }
  var previo = Number(progPrevio.acum);
  if (prog.acum > previo) {
    Logger.log(etiq + 'AVANZÓ. Tanda anterior: ' + progPrevio.texto + '. Ahora: ' + prog.texto + '.');
  } else if (prog.acum === previo) {
    Logger.log(etiq + 'SIN AVANCE respecto a la tanda anterior (sigue en: ' + prog.texto + '). Si se repite en la tanda siguiente, hay algo que impide avanzar.');
  } else {
    Logger.log(etiq + 'RETROCEDIÓ. Tanda anterior: ' + progPrevio.texto + '. Ahora: ' + prog.texto + '.');
  }
}

/**
 * _ejecutarPorTandas(idEjecucion, pasos, presupuestoMs, nombreHandlerContinuacion, nombresPasos) [→ Contexto_Base_Web.md §B135]
 * §PF655 (5-dic-2026): envoltorio del motor (_ejecutarPorTandasMotor_, que es el cuerpo de siempre). Después de cada tanda anota una fila en el registro completo de tandas
 * (propiedad TANDAS_REGISTRO, ver _tandasRegistroAnotar_()): inicio, cadena, estado (C = la cadena terminó, S = la tanda terminó y sigue en otra, E = lanzó un error), segundos,
 * paso con que empezó y paso con que terminó. Las tandas que la plataforma corta no pueden anotarse a sí mismas: las anota la tanda siguiente (estado X) a partir de la marca de arranque.
 * Así se puede medir cuántas tandas se cuelgan sobre el total y en qué paso (verRegistroTandas()), no solo mirar las fallidas. Un error al anotar nunca detiene la cadena.
 */
function _ejecutarPorTandas(idEjecucion, pasos, presupuestoMs, nombreHandlerContinuacion, nombresPasos, presupuestosPasosMs) {
  var inicioMs = Date.now();
  var props = null, pasoIni = 0;
  try {
    props = PropertiesService.getScriptProperties();
    pasoIni = parseInt(props.getProperty(idEjecucion + '_PASO') || '0', 10) || 0;
  } catch (eIni) { props = null; }
  var resultado = false, errorTanda = null;
  try {
    resultado = _ejecutarPorTandasMotor_(idEjecucion, pasos, presupuestoMs, nombreHandlerContinuacion, nombresPasos, presupuestosPasosMs);
  } catch (eTanda) {
    errorTanda = eTanda;
  }
  if (props) {
    try {
      var pasoFin = resultado === true ? pasos.length : (parseInt(props.getProperty(idEjecucion + '_PASO') || '0', 10) || 0);
      var estadoTanda = errorTanda ? 'E' : (resultado === true ? 'C' : 'S');
      var durSeg = Math.round((Date.now() - inicioMs) / 1000);
      _tandasRegistroAnotar_(props, [inicioMs, idEjecucion, estadoTanda, durSeg, pasoIni + 1, Math.min(pasoFin + (resultado === true ? 0 : 1), pasos.length), 0]);
      Logger.log('[' + idEjecucion + '] Registro de tanda: ' + _tandasEstadoTexto_(estadoTanda) + ' en ' + durSeg + ' s; empezó en el paso ' + (pasoIni + 1) + '/' + pasos.length +
        (resultado === true ? ' y la cadena terminó.' : ' y quedó en el paso ' + Math.min(pasoFin + 1, pasos.length) + '/' + pasos.length + '.'));
    } catch (eReg) { /* el registro es solo una ayuda */ }
  }
  if (errorTanda) throw errorTanda;
  return resultado;
}

/**
 * _ejecutarPorTandasMotor_(idEjecucion, pasos, presupuestoMs, nombreHandlerContinuacion, nombresPasos) - el motor de tandas (cuerpo de siempre de _ejecutarPorTandas()). [→ Contexto_Base_Web.md §B135]
 */
var PRESUPUESTO_PASO_MS_ = 0; // §PF679: presupuesto declarado del paso en curso (0 = sin presupuesto)
var INICIO_PASO_MS_ = 0;      // §PF679: instante en que empezó la llamada actual del paso en curso
var INICIO_TANDA_MS_ = 0; // PF263: instante en que empezó la ejecución actual de _ejecutarPorTandas(); lo usa _reenumSinTiempo_() (47_Migraciones.gs) para repartir los 6 min entre los pasos de una misma tanda
function _ejecutarPorTandasMotor_(idEjecucion, pasos, presupuestoMs, nombreHandlerContinuacion, nombresPasos, presupuestosPasosMs) {
  INICIO_TANDA_MS_ = Date.now();
  var props = PropertiesService.getScriptProperties();

  // VENTANA DE GUERRA PROTEGIDA (05-oct-2026): una continuacion programada antes de la ventana no debe [→ Contexto_Base_Web.md §B136]
  // PF260: una cadena que NO es la reenumeración se descarta mientras haya reenumeración en curso; y la reenumeración NUNCA se aborta por la ventana de guerra
  // (abortar borraba REENUM_PASO y obligaba a empezar de cero, sumando el delta dos veces).
  if (idEjecucion !== 'REENUM' && _reenumeracionEnCurso_()) {
    Logger.log('[' + idEjecucion + '] DESCARTADA: hay una reenumeración de temporadas en curso. La próxima corrida normal empieza de cero cuando termine.');
    props.deleteProperty(idEjecucion + '_PASO');
    props.deleteProperty(idEjecucion + '_REINTENTO');
    props.deleteProperty(idEjecucion + '_SIN_API');
    props.deleteProperty(idEjecucion + '_SIN_API_TS');
    _borrarTriggersDeContinuacion(nombreHandlerContinuacion);
    return false;
  }
  if (idEjecucion !== 'REENUM' && CFG.VENTANA_GUERRA_BLOQUEAR_OTROS && _estadoVentanaGuerra_().protegida) {
    Logger.log('[' + idEjecucion + '] ABORTADA: la ventana de guerra protegida (4:00-5:00 a.m. Lima, mas ' +
      CFG.VENTANA_GUERRA_PRE_MARGEN_MIN + ' min previos) esta activa. Se descarta el avance y la continuacion ' +
      'pendiente; la proxima corrida normal empieza de cero despues de las 5:00 a.m.');
    props.deleteProperty(idEjecucion + '_PASO');
    props.deleteProperty(idEjecucion + '_REINTENTO');
    props.deleteProperty(idEjecucion + '_SIN_API');
    props.deleteProperty(idEjecucion + '_SIN_API_TS');
    _borrarTriggersDeContinuacion(nombreHandlerContinuacion);
    _liberarLockSiNoEsRunGuerra_();
    return false;
  }

  var inicioTanda = Date.now();
  var paso = parseInt(props.getProperty(idEjecucion + '_PASO') || '0', 10);
  var reintentoMismoPaso = props.getProperty(idEjecucion + '_REINTENTO') === '1';

  // PF286 punto 14: si se subió una versión nueva de Base con la lista de pasos cambiada mientras la cadena estaba a medias, el número guardado ya no
  // apunta al mismo paso. Junto al número se guarda el nombre del paso pendiente (<ID>_PASO_NOMBRE); si no coincide con el de la lista actual, se sigue en el
  // paso con ese nombre, o se descarta el avance si ya no existe. Una cadena iniciada antes de esta versión no trae nombre guardado y sigue como siempre.
  // REENUM queda fuera: se retoma desde un índice que se puede fijar a mano y nunca se aborta (PF260).
  if (idEjecucion !== 'REENUM' && (paso > 0 || reintentoMismoPaso)) {
    var marcaGuardada = props.getProperty(idEjecucion + '_PASO_NOMBRE');
    var marcaActual = _marcaDePasoDeCadena_(pasos, nombresPasos, paso);
    if (marcaGuardada !== null && marcaGuardada !== marcaActual) {
      var pasoNuevo = _buscarPasoDeCadenaPorMarca_(nombresPasos, marcaGuardada, paso);
      if (pasoNuevo < 0) {
        Logger.log('[' + idEjecucion + '] DESCARTADA: la lista de pasos cambió y el paso que quedaba pendiente' +
          (marcaGuardada.charAt(0) === '#' ? '' : ' («' + marcaGuardada + '»)') + ' ya no está. Se descarta el avance y la continuación pendiente; la próxima corrida normal empieza de cero.');
        props.deleteProperty(idEjecucion + '_PASO');
        props.deleteProperty(idEjecucion + '_PASO_NOMBRE');
        props.deleteProperty(idEjecucion + '_REINTENTO');
        props.deleteProperty(idEjecucion + '_TANDAS_PASO');
        props.deleteProperty(idEjecucion + '_PROGRESO_PASO');
        props.deleteProperty(idEjecucion + '_SIN_API');
        props.deleteProperty(idEjecucion + '_SIN_API_TS');
        _borrarTriggersDeContinuacion(nombreHandlerContinuacion);
        _liberarLockSiNoEsRunGuerra_();
        return false;
      }
      Logger.log('[' + idEjecucion + '] La lista de pasos cambió desde la tanda anterior: el paso pendiente «' + marcaGuardada + '» pasó del lugar ' + (paso + 1) +
        ' al ' + (pasoNuevo + 1) + ' de ' + pasos.length + '. Se retoma ahí.');
      paso = pasoNuevo;
      props.setProperty(idEjecucion + '_PASO', String(paso));
    }
  }

  // PF283: contador de tandas del paso en curso y progreso que dejó la tanda anterior.
  var tandasPaso = parseInt(props.getProperty(idEjecucion + '_TANDAS_PASO') || '0', 10);
  var progPrevio = null;
  try { progPrevio = JSON.parse(props.getProperty(idEjecucion + '_PROGRESO_PASO') || 'null'); } catch (eProgPrevio) { progPrevio = null; }
  if (paso === 0 && !reintentoMismoPaso) { // cadena nueva: no heredar contadores de una cadena que se abortó
    tandasPaso = 0;
    progPrevio = null;
    props.deleteProperty(idEjecucion + '_TANDAS_PASO');
    props.deleteProperty(idEjecucion + '_PROGRESO_PASO');
  }
  if (progPrevio && progPrevio.paso !== paso) progPrevio = null;
  _logEstadoTanda_(idEjecucion, paso, pasos.length, reintentoMismoPaso, tandasPaso, progPrevio, nombresPasos);

  // IMPORTANTE: CACHE_CLAN_DATA es una variable global en memoria (no se [→ Contexto_Base_Web.md §B137]
  // PF091 (17-oct-2026): en una cadena PROGRAMADA (bandera <ID>_SIN_API) el cache se reconstruye del checkpoint aunque el paso se
  // reintente o sea el 0 (runUpdateProgramado: su primer paso, _fetchAllClanData(), pediria la API si el checkpoint tiene mas de 45 min).
  var cadenaSinApi = props.getProperty(idEjecucion + '_SIN_API') === '1';
  if (((paso > 0 && !reintentoMismoPaso) || cadenaSinApi) &&
      (typeof CACHE_CLAN_DATA === 'undefined' || CACHE_CLAN_DATA === null)) {
    // CAMBIO (05-oct-2026): si la cadena es de una version PROGRAMADA (bandera <ID>_SIN_API = 1), el cache se [→ Contexto_Base_Web.md §B138]
    if (props.getProperty(idEjecucion + '_SIN_API') === '1') {
      Logger.log('[' + idEjecucion + '] Reanudando en el paso ' + (paso + 1) + ' (version programada): se reconstruye el cache de clanes desde el checkpoint de Drive, SIN API.');
      if (!_fetchClanesBasicoSinApi()) {
        Logger.log('[' + idEjecucion + '] ABORTADA: ya no hay un checkpoint de clanes utilizable para reanudar sin API. ' +
          'Se descarta el avance; la proxima corrida programada empieza de cero.');
        props.deleteProperty(idEjecucion + '_PASO');
        props.deleteProperty(idEjecucion + '_REINTENTO');
        props.deleteProperty(idEjecucion + '_SIN_API');
        props.deleteProperty(idEjecucion + '_SIN_API_TS');
        _borrarTriggersDeContinuacion(nombreHandlerContinuacion);
        _liberarLockSiNoEsRunGuerra_();
        return false;
      }
    } else {
      Logger.log('[' + idEjecucion + '] Reanudando en el paso ' + (paso + 1) + ': cache de clanes vacío (ejecución nueva), se reconstruye la parte básica antes de continuar.');
      capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'tandas');
    }
  }

  // PF274 (25-oct-2026): internamente `paso` es el ÍNDICE (desde 0) y es lo que se guarda en <ID>_PASO; en los textos del registro se muestra el NÚMERO (paso + 1),
  // así «paso 29/29» es el último. Tras completar el paso `paso` (índice), quedan hechos `paso` pasos. [→ Contexto_Base_Web.md §PF274]
  // §PF605 (1-dic-2026): duración de cada paso en las últimas corridas (propiedad <ID>_DURS) y cuántos pasos lleva esta tanda. Un paso que NO es el primero de la tanda no empieza si el tiempo que queda hasta el límite de la plataforma no le alcanza según esas duraciones: se deja para la tanda siguiente (donde sí es el primero y no se aplaza nunca, así que siempre hay avance).
  var duracionesPasos = _leerDuracionesPasos_(props, idEjecucion);
  var cortadoPrevio = _leerPasoCortado_(props, idEjecucion, pasos, nombresPasos, duracionesPasos); // §PF655
  if (cortadoPrevio) {
    _tandasRegistroAnotar_(props, [cortadoPrevio.te, idEjecucion, 'X', Math.round(CFG.PLATAFORMA_LIMITE_EJECUCION_MS / 1000), cortadoPrevio.paso + 1, cortadoPrevio.paso + 1, cortadoPrevio.paso + 1]);
    Logger.log('[' + idEjecucion + '] La ejecución anterior se cortó por tiempo dentro del paso ' + (cortadoPrevio.paso + 1) + '/' + pasos.length +
      (nombresPasos && nombresPasos[cortadoPrevio.paso] ? ' (' + nombresPasos[cortadoPrevio.paso] + ')' : '') + ': ' +
      (cortadoPrevio.mismo ? 'se anota que ese paso tarda al menos ' + Math.round(cortadoPrevio.minMs / 1000) + ' s, para que el planificador no lo empiece sin ese tiempo disponible.' : 'la lista de pasos cambió desde entonces, así que no se anota su duración.'));
  }
  var pasosEnTanda = 0;
  while (paso < pasos.length) {
  if (pasosEnTanda > 0) {
    var estPasoMs = _estimarDuracionPaso_(duracionesPasos, paso);
    var presPasoNuevoMs = _presupuestoDePaso_(presupuestosPasosMs, paso); // §PF679
    if (!estPasoMs && presPasoNuevoMs) estPasoMs = presPasoNuevoMs; // sin medida: se supone el presupuesto declarado
    estPasoMs = Math.max(estPasoMs, _pisoEstimacionPaso_(idEjecucion, paso)); // PF806
    var restanteMs = _msRestantesDeEjecucion_();
    var usadoTandaMs = Date.now() - inicioTanda;
    var sobrePresupuestoTanda = estPasoMs > 0 && presupuestoMs > 0 && (usadoTandaMs + estPasoMs) > (presupuestoMs + CFG.TANDA_HOLGURA_PASO_MS); // §PF679
    if (_debeAplazarPaso_(estPasoMs, restanteMs) || sobrePresupuestoTanda) {
      if (sobrePresupuestoTanda) Logger.log('[' + idEjecucion + '] §PF679: la tanda lleva ' + Math.round(usadoTandaMs / 1000) + ' s de ' + Math.round(presupuestoMs / 1000) + ' s de presupuesto y el paso ' + (paso + 1) + '/' + pasos.length + ' esperaría unos ' + Math.round(estPasoMs / 1000) + ' s (holgura ' + Math.round(CFG.TANDA_HOLGURA_PASO_MS / 1000) + ' s).');
      Logger.log('[' + idEjecucion + '] Paso ' + (paso + 1) + '/' + pasos.length + ' NO empieza en esta tanda: se le reservan ' + Math.round(estPasoMs / 1000) + ' s (' + (estPasoMs === _pisoEstimacionPaso_(idEjecucion, paso) ? 'mínimo fijado para este paso' : 'según sus últimas corridas o su presupuesto') + ') y a la ejecución le quedan ' + Math.round(restanteMs / 1000) + ' s. Queda POR EMPEZAR; se programa continuación automática en 10s.');
      _revisarCsvAlSalir_(INICIO_TANDA_MS_); // PF291
      _programarContinuacion(nombreHandlerContinuacion);
      return false;
    }
  }
  Logger.log('[' + idEjecucion + '] Ejecutando paso ' + (paso + 1) + '/' + pasos.length +
    (nombresPasos && nombresPasos[paso] ? ': ' + nombresPasos[paso] : ''));
  PROGRESO_PASO_ = null;
  var tInicioLlamada = Date.now();
  var tInicioPaso = tInicioLlamada; // §PF679: primera llamada del paso en esta tanda
  var presPasoMs = _presupuestoDePaso_(presupuestosPasosMs, paso);
  PRESUPUESTO_PASO_MS_ = presPasoMs;
  INICIO_PASO_MS_ = tInicioLlamada;
  if (presPasoMs > 0) Logger.log('[' + idEjecucion + '] Presupuesto del paso ' + (paso + 1) + '/' + pasos.length + ': ' + Math.round(presPasoMs / 1000) + ' s (la tanda lleva ' + Math.round((Date.now() - inicioTanda) / 1000) + ' s de ' + Math.round(presupuestoMs / 1000) + ' s).');
  var resultado = _llamarPasoMarcado_(props, idEjecucion, pasos, nombresPasos, paso);

    // PF292: si el paso quedó incompleto pero avanzó y a la tanda aún le sobra tiempo, se vuelve a llamar al MISMO paso en esta misma tanda (cada llamada trae su propio presupuesto interno) en vez de cortar y esperar la continuación. [→ Contexto_Base_Web.md §PF292]
    var rellamadasPaso = 0;
    var acumBasePaso = (progPrevio && progPrevio.acum !== null && progPrevio.acum !== undefined && !isNaN(Number(progPrevio.acum))) ? Number(progPrevio.acum) : 0;
    while (resultado === false) {
      if (_cancelacionPedidaDuranteTanda_(idEjecucion)) break; // PF311 parte C: no se vuelve a llamar al paso si se canceló
      var decision = _decidirRellamadaPaso_(idEjecucion, presupuestoMs, inicioTanda, Date.now() - tInicioLlamada, rellamadasPaso, acumBasePaso, PROGRESO_PASO_, presPasoMs, Date.now() - tInicioPaso);
      if (!decision.si) {
        if (decision.motivo) Logger.log('[' + idEjecucion + '] No se vuelve a llamar al paso ' + (paso + 1) + '/' + pasos.length + ' en esta tanda: ' + decision.motivo + '.');
        break;
      }
      rellamadasPaso++;
      acumBasePaso = PROGRESO_PASO_.acum;
      Logger.log('[' + idEjecucion + '] Paso ' + (paso + 1) + '/' + pasos.length + ' incompleto tras la llamada ' + rellamadasPaso + ' de esta tanda (' + PROGRESO_PASO_.texto + '). La tanda lleva ' +
        Math.round((Date.now() - inicioTanda) / 1000) + ' s de ' + Math.round(presupuestoMs / 1000) + ' s: se vuelve a llamar al mismo paso.');
      _refrescarLockEjecucion(idEjecucion);
      PROGRESO_PASO_ = null;
      tInicioLlamada = Date.now();
      INICIO_PASO_MS_ = tInicioLlamada;
      resultado = _llamarPasoMarcado_(props, idEjecucion, pasos, nombresPasos, paso);
    }
    PRESUPUESTO_PASO_MS_ = 0;
    INICIO_PASO_MS_ = 0;
    if (presPasoMs > 0 && (Date.now() - tInicioPaso) > presPasoMs) { // §PF679: solo aviso; Apps Script no puede interrumpir un paso
      Logger.log('[' + idEjecucion + '] §PF679: el paso ' + (paso + 1) + '/' + pasos.length + ' pasó su presupuesto: tardó ' + Math.round((Date.now() - tInicioPaso) / 1000) + ' s y tenía ' + Math.round(presPasoMs / 1000) + ' s. Revisa si hay que subir el presupuesto o partir el paso.');
    }

    // §PF605: las escrituras que el paso dejó en cola se aplican aquí y no en la primera lectura del paso siguiente (el 25 al 30-nov unas 15 corridas se cortaron en «_syncGuerraCSV: leyendo la hoja» justo después de Control y Pendientes, que terminan en 1 a 3 s). Así el tiempo cuenta en el paso que lo causó y queda en el registro. Un error aquí no detiene nada.
    // §PF678 (7-dic-2026): el 7-dic 00:07 la cadena calló 207 s entre el fin de «roster.json» y el aviso «Paso 9/11: terminado»; este aviso dice si el corte cae antes o dentro del flush.
    Logger.log('[' + idEjecucion + '] Paso ' + (paso + 1) + '/' + pasos.length + ': el paso devolvió el control tras ' + Math.round((Date.now() - tInicioLlamada) / 1000) + ' s; se aplican las escrituras pendientes de la hoja (flush). La ejecución lleva ' + Math.round((Date.now() - MEDIDOR_T0_MS_) / 1000) + ' s.');
    try {
      var tFlushMs = Date.now();
      SpreadsheetApp.flush();
      var msFlush = Date.now() - tFlushMs;
      if (msFlush >= 5000) Logger.log('[' + idEjecucion + '] Paso ' + (paso + 1) + '/' + pasos.length + ': aplicar las escrituras pendientes de la hoja tardó ' + Math.round(msFlush / 1000) + ' s.');
    } catch (eFlushPaso) {
      Logger.log('[' + idEjecucion + '] AVISO: SpreadsheetApp.flush() tras el paso ' + (paso + 1) + ' falló (' + (eFlushPaso && eFlushPaso.message ? eFlushPaso.message : eFlushPaso) + '); sigue la cadena.');
    }

    // PF311 parte A: cuánto tardó el paso (con sus llamadas repetidas) y cuánto lleva la tanda; sin esto el registro callaba justo donde se cortaba. [→ Contexto_Base_Web.md §PF311]
    Logger.log('[' + idEjecucion + '] Paso ' + (paso + 1) + '/' + pasos.length + ': ' + (resultado === false ? 'incompleto' : 'terminado') + ' tras ' + Math.round((Date.now() - tInicioLlamada) / 1000) + ' s en su última llamada; la tanda lleva ' +
      Math.round((Date.now() - inicioTanda) / 1000) + ' s de ' + Math.round(presupuestoMs / 1000) + ' s.');

    // PF311 parte C: si la usuaria canceló mientras esta tanda corría, no se guarda nada del avance, no se toca el lock ni se programa otra continuación.
    if (_cancelacionPedidaDuranteTanda_(idEjecucion)) {
      Logger.log('[' + idEjecucion + '] CANCELADA: se pidió cancelar mientras esta tanda corría. Termina el paso ' + (paso + 1) + '/' + pasos.length +
        ', no se guarda el avance y no se programa otra continuación. Ya puedes ejecutar la cadena desde cero.');
      return false;
    }

    if (resultado === false) {
      Logger.log('[' + idEjecucion + '] Paso ' + (paso + 1) + '/' + pasos.length + ' quedó incompleto (presupuesto interno agotado). ' +
                 'Se reintenta el MISMO paso en la próxima continuación, retomando el progreso ya guardado.');
      tandasPaso++;
      _logAvanceTanda_(idEjecucion, paso, pasos.length, tandasPaso, progPrevio, PROGRESO_PASO_);
      props.setProperty(idEjecucion + '_TANDAS_PASO', String(tandasPaso));
      props.setProperty(idEjecucion + '_PROGRESO_PASO', JSON.stringify({ paso: paso, texto: PROGRESO_PASO_ ? PROGRESO_PASO_.texto : '', acum: PROGRESO_PASO_ ? PROGRESO_PASO_.acum : null }));
      _guardarPasoDeCadena_(props, idEjecucion, paso, pasos, nombresPasos);
      props.setProperty(idEjecucion + '_REINTENTO', '1');
      _refrescarLockEjecucion(idEjecucion);
      _revisarCsvAlSalir_(INICIO_TANDA_MS_); // PF291
      _programarContinuacion(nombreHandlerContinuacion);
      return false;
    }

    _anotarDuracionPaso_(props, idEjecucion, duracionesPasos, paso, Date.now() - tInicioLlamada); // §PF605: solo pasos completos
    pasosEnTanda++;
    if (tandasPaso > 0) Logger.log('[' + idEjecucion + '] Paso ' + (paso + 1) + '/' + pasos.length + ' COMPLETO tras ' + (tandasPaso + 1) + ' tandas.');
    tandasPaso = 0;
    progPrevio = null;
    props.deleteProperty(idEjecucion + '_TANDAS_PASO');
    props.deleteProperty(idEjecucion + '_PROGRESO_PASO');
    props.deleteProperty(idEjecucion + '_REINTENTO');
    paso++;
    _guardarPasoDeCadena_(props, idEjecucion, paso, pasos, nombresPasos);
    _refrescarLockEjecucion(idEjecucion);

    if (paso < pasos.length && _debeCortarTandaTrasPaso_(idEjecucion, Date.now() - inicioTanda, presupuestoMs, Math.max(_estimarDuracionPaso_(duracionesPasos, paso) || _presupuestoDePaso_(presupuestosPasosMs, paso), _pisoEstimacionPaso_(idEjecucion, paso)))) { // §PF739, PF806
      Logger.log('[' + idEjecucion + '] Presupuesto de tiempo agotado tras completar el paso ' + paso + '/' + pasos.length + '. Queda: paso ' + (paso + 1) + '/' + pasos.length + ' POR EMPEZAR. Se programa continuación automática en 10s.');
      _revisarCsvAlSalir_(INICIO_TANDA_MS_); // PF291
      _programarContinuacion(nombreHandlerContinuacion);
      return false;
    }
  }

  props.deleteProperty(idEjecucion + '_PASO');
  props.deleteProperty(idEjecucion + '_PASO_NOMBRE');
  props.deleteProperty(idEjecucion + '_REINTENTO');
  props.deleteProperty(idEjecucion + '_TANDAS_PASO');
  props.deleteProperty(idEjecucion + '_PROGRESO_PASO');
  _revisarCsvAlSalir_(INICIO_TANDA_MS_); // PF291
  _borrarTriggersDeContinuacion(nombreHandlerContinuacion);
  return true;
}

/**
 * §PF655 (5-dic-2026). Marca de arranque de un paso, para que el planificador de §PF605 aprenda también de los pasos que la plataforma CORTA.
 * Hasta ahora solo se anotaba la duración de los pasos que terminaban; un paso que se pasaba de los 360 s nunca dejaba medida, así que el planificador nunca supo que tardaba
 * (4-dic-2026 11:17 p.m.: el paso 8 empezó con 96 s gastados porque su última medida era de una corrida en caliente, 22 s, y tardaba 300 s en frío).
 * _llamarPasoMarcado_(props, id, pasos, nombresPasos, paso): escribe <id>_ARRANQUE antes de llamar al paso y lo borra al volver o al lanzar un error; si la plataforma corta la ejecución, la marca queda.
 * _leerPasoCortado_(props, id, pasos, nombresPasos, durs): la lee al empezar la tanda siguiente, la borra y, si el paso sigue siendo el mismo de esa posición, anota como duración el tiempo mínimo que
 * llevaba (los 360 s del límite menos lo que la ejecución ya había gastado cuando el paso empezó). Devuelve { paso, minMs, mismo } o null si no hubo corte.
 * Un error al leer o escribir la marca se ignora: nunca detiene la cadena. [→ Contexto_Base_Web.md §PF655]
 */
function _llamarPasoMarcado_(props, idEjecucion, pasos, nombresPasos, paso) {
  try {
    props.setProperty(idEjecucion + '_ARRANQUE', JSON.stringify({ p: paso, m: _marcaDePasoDeCadena_(pasos, nombresPasos, paso), t0: Date.now(), te: MEDIDOR_T0_MS_ }));
  } catch (eMarca) { /* la marca es solo una ayuda */ }
  try {
    return pasos[paso]();
  } finally {
    try { props.deleteProperty(idEjecucion + '_ARRANQUE'); } catch (eBorra) { /* la marca es solo una ayuda */ }
  }
}
function _leerPasoCortado_(props, idEjecucion, pasos, nombresPasos, durs) {
  try {
    var crudo = props.getProperty(idEjecucion + '_ARRANQUE');
    if (!crudo) return null;
    props.deleteProperty(idEjecucion + '_ARRANQUE');
    var o = JSON.parse(crudo);
    if (!o || typeof o.p !== 'number' || !o.t0 || !o.te) return null;
    var minMs = Math.max(CFG.PLATAFORMA_LIMITE_EJECUCION_MS - (o.t0 - o.te), 0);
    var mismo = o.p < pasos.length && o.m === _marcaDePasoDeCadena_(pasos, nombresPasos, o.p);
    if (mismo && minMs > 0) _anotarDuracionPaso_(props, idEjecucion, durs, o.p, minMs);
    return { paso: o.p, minMs: minMs, mismo: mismo, te: o.te };
  } catch (e) { return null; }
}

/**
 * §PF655 (5-dic-2026). Registro completo de las tandas de las cadenas por tandas, para medir qué tan seguido se cuelgan.
 * Hasta ahora solo quedaban a la vista las ejecuciones fallidas (el archivo del 29-nov al 4-dic traía 24 cortadas y ninguna buena), así que no se podía calcular qué proporción se corta ni si
 * las cortadas se parecían a las buenas. Cada tanda deja una fila [inicioMs, cadena, estado, segundos, pasoInicial, pasoFinal, pasoCortado]:
 * estado C = la cadena terminó en esa tanda; S = la tanda terminó y la cadena sigue en otra; E = lanzó un error; X = la plataforma la cortó por tiempo (la anota la tanda siguiente, con pasoCortado
 * = el paso en que iba, y 360 s). Se guardan en la propiedad TANDAS_REGISTRO las últimas TANDAS_REGISTRO_MAX_ filas (unos 50 caracteres cada una, muy por debajo de los 9 KB de una propiedad).
 * _tandasRegistroAnotar_(props, fila): agrega la fila y recorta; _tandasRegistroLeer_(props): devuelve las filas; _tandasEstadoTexto_(estado): el nombre del estado;
 * _tandasResumenTexto_(filas): arma el resumen por cadena (función pura, sin leer nada); verRegistroTandas() (manual) lo escribe en el registro. Un error aquí nunca detiene una cadena. [→ Contexto_Base_Web.md §PF655]
 */
var TANDAS_REGISTRO_MAX_ = 120;
function _tandasRegistroLeer_(props) {
  try {
    var a = JSON.parse(props.getProperty('TANDAS_REGISTRO') || '[]');
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
}
function _tandasRegistroAnotar_(props, fila) {
  try {
    var a = _tandasRegistroLeer_(props);
    a.push(fila);
    if (a.length > TANDAS_REGISTRO_MAX_) a = a.slice(a.length - TANDAS_REGISTRO_MAX_);
    props.setProperty('TANDAS_REGISTRO', JSON.stringify(a));
  } catch (e) { /* el registro es solo una ayuda */ }
}
function _tandasEstadoTexto_(estado) {
  return { C: 'tanda completa (la cadena terminó)', S: 'tanda terminada (la cadena sigue en otra)', E: 'tanda con error', X: 'tanda CORTADA por tiempo' }[estado] || String(estado);
}
function _tandasResumenTexto_(filas) {
  var lineas = [];
  if (!filas || !filas.length) return ['Todavía no hay tandas anotadas.'];
  var porCadena = {}, orden = [];
  filas.forEach(function (f) {
    var id = String(f[1]);
    if (!porCadena[id]) { porCadena[id] = { n: 0, C: 0, S: 0, E: 0, X: 0, durs: [], cortes: {} }; orden.push(id); }
    var c = porCadena[id];
    c.n++;
    c[f[2]] = (c[f[2]] || 0) + 1;
    if (f[2] === 'X') c.cortes[f[6]] = (c.cortes[f[6]] || 0) + 1; else c.durs.push(Number(f[3]) || 0);
  });
  orden.forEach(function (id) {
    var c = porCadena[id];
    c.durs.sort(function (a, b) { return a - b; });
    var mediana = c.durs.length ? c.durs[Math.floor((c.durs.length - 1) / 2)] : 0;
    var maximo = c.durs.length ? c.durs[c.durs.length - 1] : 0;
    var pasosCortados = Object.keys(c.cortes).sort(function (a, b) { return c.cortes[b] - c.cortes[a]; }).map(function (k) { return 'paso ' + k + ': ' + c.cortes[k]; });
    lineas.push(id + ': ' + c.n + ' tanda(s); ' + c.C + ' completa(s), ' + c.S + ' que siguieron en otra, ' + c.E + ' con error y ' + c.X + ' cortada(s) por tiempo (' + Math.round(c.X * 100 / c.n) + ' %). ' +
      'Las que no se cortaron duraron ' + mediana + ' s de mediana y ' + maximo + ' s como máximo.' + (pasosCortados.length ? ' Cortes por paso: ' + pasosCortados.join(', ') + '.' : ''));
  });
  return lineas;
}

/**
 * _cancelacionPedidaDuranteTanda_(idEjecucion) - PF311 parte C. Devuelve true si cancelarEjecucion() dejó su marca (<ID>_CANCELADA_TS) DESPUÉS de que empezó la tanda actual
 * (INICIO_TANDA_MS_). Una cancelación anterior al inicio de la tanda no cuenta, así que la marca no hace falta borrarla y una corrida nueva no se ve afectada. REENUM nunca se
 * cancela por aquí (PF260). Ante cualquier error al leer devuelve false y todo sigue como antes. [→ Contexto_Base_Web.md §PF311]
 */
function _cancelacionPedidaDuranteTanda_(idEjecucion) {
  if (idEjecucion === 'REENUM') return false;
  try {
    var hora = Number(PropertiesService.getScriptProperties().getProperty(idEjecucion + '_CANCELADA_TS') || '0');
    return hora > 0 && hora >= INICIO_TANDA_MS_;
  } catch (e) { return false; }
}

/**
 * §PF605 (1-dic-2026). Duraciones de los pasos de una cadena, para no empezar un paso que no cabe en lo que queda de la ejecución.
 * _leerDuracionesPasos_(props, id): lee la propiedad <id>_DURS ({ "índice del paso": [ms, ms, ms] }); si falta o está dañada devuelve {}.
 * _estimarDuracionPaso_(durs, paso): el mayor de los últimos 3 tiempos del paso (0 si no hay medida: entonces nunca se aplaza).
 * _anotarDuracionPaso_(props, id, durs, paso, ms): agrega la medida, conserva solo las 3 últimas y guarda; un error al guardar se ignora.
 * _debeAplazarPaso_(estMs, restanteMs): true si hay medida y lo que queda es menos de 1,15 veces la medida más 30 s.
 */
function _leerDuracionesPasos_(props, id) {
  try {
    var o = JSON.parse(props.getProperty(id + '_DURS') || '{}');
    return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
  } catch (e) { return {}; }
}
function _estimarDuracionPaso_(durs, paso) {
  var a = durs && durs[String(paso)];
  if (!a || !a.length) return 0;
  var m = 0;
  for (var i = 0; i < a.length; i++) { var v = Number(a[i]); if (v > m) m = v; }
  return m;
}
function _anotarDuracionPaso_(props, id, durs, paso, ms) {
  try {
    var a = (durs[String(paso)] || []).slice();
    a.push(Math.round(ms));
    if (a.length > 3) a = a.slice(a.length - 3);
    durs[String(paso)] = a;
    props.setProperty(id + '_DURS', JSON.stringify(durs));
  } catch (e) { /* la medida es solo una ayuda */ }
}
/**
 * _debeCortarTandaTrasPaso_(idEjecucion, usadoMs, presupuestoMs, estSiguienteMs) - §PF739 (11-dic-2026). Decide, justo después de completar un paso, si la tanda se cierra ya.
 * Antes el motor cerraba siempre que lo usado pasaba del presupuesto de la tanda (150 s), aunque el paso siguiente cupiera sin problema: la holgura de §PF679
 * (CFG.TANDA_HOLGURA_PASO_MS) solo se miraba al EMPEZAR un paso, así que no valía cuando el paso anterior terminaba justo pasados los 150 s. El 11-dic-2026 las dos tandas
 * de runGuerra cerraron a 151 s (de 360 s de plataforma) por 1 o 2 s de diferencia y la cadena necesitó una tercera tanda para 43 s de trabajo (cada tanda extra cuesta ~100 s de espera).
 * Regla: si no pasó el presupuesto, no se corta. Si lo pasó y la cadena NO está en CFG.TANDA_SIN_CORTE_TEMPRANO_CADENAS, o no hay estimación del paso siguiente (sin medida ni presupuesto
 * declarado), se corta como siempre. Si está en la lista y hay estimación, se corta solo pasado presupuesto + holgura; antes de ese punto decide la compuerta del bucle
 * (_debeAplazarPaso_ y lo usado más lo esperado contra presupuesto + holgura), que además protege el límite de la plataforma. [→ Contexto_Base_Web.md §PF739]
 */
function _debeCortarTandaTrasPaso_(idEjecucion, usadoMs, presupuestoMs, estSiguienteMs) {
  if (!(usadoMs > presupuestoMs)) return false;
  var cadenas = CFG.TANDA_SIN_CORTE_TEMPRANO_CADENAS || [];
  if (!(estSiguienteMs > 0) || cadenas.indexOf(idEjecucion) < 0) return true;
  return usadoMs > presupuestoMs + CFG.TANDA_HOLGURA_PASO_MS;
}

/**
 * §PF679 (7-dic-2026). Presupuestos de tiempo de los pasos.
 * _presupuestoDePaso_(arr, paso): presupuesto declarado (ms) del paso en la lista opcional de la cadena; 0 si la cadena no declara o el valor no es válido.
 * _msRestantesDePaso_(): ms que le quedan a la llamada actual del paso según su presupuesto, o -1 si el paso no tiene presupuesto. Un paso puede consultarla para repartir su trabajo; el motor no lo corta.
 */
function _presupuestoDePaso_(arr, paso) {
  var v = arr && Number(arr[paso]);
  return (v && v > 0) ? Math.round(v) : 0;
}
function _pisoEstimacionPaso_(idEjecucion, paso) { // PF806
  var pisos = (CFG.TANDA_PISOS_ESTIMACION_MS || {})[idEjecucion];
  return (pisos && Number(pisos[paso])) || 0;
}
function _msRestantesDePaso_() {
  if (!PRESUPUESTO_PASO_MS_ || !INICIO_PASO_MS_) return -1;
  return PRESUPUESTO_PASO_MS_ - (Date.now() - INICIO_PASO_MS_);
}
function _debeAplazarPaso_(estMs, restanteMs) {
  return estMs > 0 && restanteMs < Math.round(estMs * 1.15) + 30000;
}

/**
 * _msRestantesDeEjecucion_() - PF311 parte A. Milisegundos que le quedan a la ejecución actual antes del corte de la plataforma (CFG.PLATAFORMA_LIMITE_EJECUCION_MS), medidos desde el
 * inicio de la tanda de _ejecutarPorTandas() (INICIO_TANDA_MS_). Fuera de una cadena por tandas (INICIO_TANDA_MS_ en 0) no se conoce el inicio y devuelve el límite entero.
 * Sirve para que un paso largo decida, antes de empezar una unidad de trabajo, si le alcanza el tiempo. [→ Contexto_Base_Web.md §PF311]
 */
function _msRestantesDeEjecucion_() {
  if (!INICIO_TANDA_MS_) return CFG.PLATAFORMA_LIMITE_EJECUCION_MS;
  // PF806: se cuenta desde la carga del script (no desde la tanda), más el arranque que no se puede medir.
  var desdeMs = Math.min(INICIO_TANDA_MS_, MEDIDOR_T0_MS_ || INICIO_TANDA_MS_);
  return CFG.PLATAFORMA_LIMITE_EJECUCION_MS - (Date.now() - desdeMs) - (CFG.PLATAFORMA_ARRANQUE_NO_MEDIDO_MS || 0);
}

/**
 * Medidores de tiempo comunes (§PF630, 3-dic-2026). SOLO escriben en el registro; no cambian ningún resultado.
 * Motivo: en las 43 ejecuciones «Excedió el tiempo máximo» del 26-nov al 2-dic (fallas.txt) el registro callaba entre la última línea y el corte (de 2 a 6 min),
 * y sin una línea «EMPIEZA» no se sabe qué llamada estaba corriendo cuando llegó el corte. Regla de uso: antes de una llamada que puede colgarse (hoja, Drive, candado,
 * lectura o escritura de un CSV grande) se llama a _medidorEmpieza_(); al volver, a _medidorTermina_(). Entre pasos sin llamada lenta se usa _medidorMarca_().
 * MEDIDOR_T0_MS_ se evalúa al cargar el script, es decir, una vez por ejecución (igual que TORNEOS_ESTATICO_EJEC_INICIO_MS_ en 53_Publicar_Torneos.gs).
 * [→ Contexto_Base_Web.md §PF630]
 */
var MEDIDOR_T0_MS_ = Date.now();
var MEDIDOR_ULT_MS_ = MEDIDOR_T0_MS_;
function _medidorSeg_(ms) { return Math.round(ms / 100) / 10; }
function _medidorEjec_() {
  return 'la ejecución lleva ' + _medidorSeg_(Date.now() - MEDIDOR_T0_MS_) + ' s de ' + Math.round(CFG.PLATAFORMA_LIMITE_EJECUCION_MS / 1000);
}

/**
 * _avisarUnaVezPorDia_(clave, texto) - §PF658. Escribe `texto` en el registro solo la primera vez en el día (hora de Lima) que se pide esa `clave`; las siguientes veces del mismo día no escribe nada.
 * Sirve para avisos que se repiten idénticos en cada corrida (el 2-dic el de Min_G salió 37 veces). Devuelve true si escribió. Guarda las claves del día en la propiedad AVISOS_UNA_VEZ_DIA
 * (se reinicia al cambiar de día y guarda como máximo 150 claves); si la propiedad falla, escribe el aviso como siempre. [→ Contexto_Base_Web.md §PF658]
 */
var _AVISOS_DIA_MEM_ = null;
function _avisarUnaVezPorDia_(clave, texto) {
  var nueva = false;
  try {
    var hoy = Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd');
    var props = PropertiesService.getScriptProperties();
    if (!_AVISOS_DIA_MEM_ || _AVISOS_DIA_MEM_.fecha !== hoy) {
      var guardado = null;
      try { guardado = JSON.parse(props.getProperty('AVISOS_UNA_VEZ_DIA') || 'null'); } catch (eJs) { guardado = null; }
      _AVISOS_DIA_MEM_ = (guardado && guardado.fecha === hoy && Array.isArray(guardado.claves)) ? guardado : { fecha: hoy, claves: [] };
    }
    if (_AVISOS_DIA_MEM_.claves.indexOf(clave) >= 0) return false;
    if (_AVISOS_DIA_MEM_.claves.length < 150) {
      _AVISOS_DIA_MEM_.claves.push(clave);
      props.setProperty('AVISOS_UNA_VEZ_DIA', JSON.stringify(_AVISOS_DIA_MEM_));
    }
    nueva = true;
  } catch (e) {
    nueva = true; // sin propiedad no se puede recordar: se avisa como siempre
  }
  Logger.log(texto);
  return nueva;
}
/** _medidorMarca_(etiqueta): una línea con lo que pasó desde la marca anterior y lo que lleva la ejecución. */
function _medidorMarca_(etiqueta) {
  try {
    var ahora = Date.now();
    var desde = ahora - MEDIDOR_ULT_MS_;
    MEDIDOR_ULT_MS_ = ahora;
    Logger.log('[Medidor] ' + etiqueta + ' | +' + _medidorSeg_(desde) + ' s desde la marca anterior | ' + _medidorEjec_());
  } catch (e) { /* el medidor nunca debe detener nada */ }
}
/** _medidorEmpieza_(etiqueta): escribe «EMPIEZA» y devuelve el instante, para pasárselo a _medidorTermina_(). */
function _medidorEmpieza_(etiqueta) {
  var t0 = Date.now();
  try { Logger.log('[Medidor] EMPIEZA ' + etiqueta + ' | ' + _medidorEjec_()); } catch (e) { /* solo registro */ }
  return t0;
}
/** _medidorTermina_(etiqueta, t0, detalle): escribe «TERMINÓ» con lo que tardó la llamada; detalle es opcional. */
function _medidorTermina_(etiqueta, t0, detalle) {
  try {
    MEDIDOR_ULT_MS_ = Date.now();
    Logger.log('[Medidor] TERMINÓ ' + etiqueta + ' en ' + _medidorSeg_(Date.now() - t0) + ' s' + (detalle ? ' (' + detalle + ')' : '') + ' | ' + _medidorEjec_());
  } catch (e) { /* solo registro */ }
}

/**
 * Latido de progreso (§PF655, 5-dic-2026). Una línea cada 15 s dentro de un bucle largo, escrita en el momento en que se cumple el plazo (no al terminar el tramo).
 * Motivo: en las 24 ejecuciones «En tiempo de espera» del 29-nov al 4-dic (§PF654) hubo tramos de 200 a 350 s sin una sola línea (conversión de fechas del respaldo,
 * subtramos del Dashboard), y con el registro de entonces no se podía saber si el corte llegó por exceso de trabajo o por lentitud de Drive u Hojas: el latido dice en qué
 * elemento iba y cuánto había pasado. SOLO escribe en el registro; no cambia ningún resultado.
 * _latidoCrear_(etiqueta, total): crea el latido (total = cuántos elementos tiene el bucle; 0 si no se sabe). _latidoTick_(l, hecho, detalle): se llama en cada vuelta;
 * casi siempre solo compara dos números, y cada 15 s escribe «[Latido] etiqueta: hecho de total (x %) | lleva N s en este tramo | la ejecución lleva N s de 361». Un error aquí nunca detiene nada.
 * §PF672: `detalle` puede ser un texto o una función sin argumentos; una función se llama solo cuando el latido va a escribir, así que armar el detalle no cuesta nada en las vueltas silenciosas.
 * [→ Contexto_Base_Web.md §PF655]
 */
var LATIDO_CADA_MS_ = 15000;
function _latidoCrear_(etiqueta, total) {
  var ahora = Date.now();
  return { etiqueta: String(etiqueta || ''), total: Number(total) || 0, t0: ahora, ult: ahora, n: 0 };
}
function _latidoTick_(l, hecho, detalle) {
  if (!l) return;
  try {
    var ahora = Date.now();
    if (ahora - l.ult < LATIDO_CADA_MS_) return;
    l.ult = ahora;
    l.n++;
    var pct = l.total > 0 ? ' (' + Math.round(hecho * 100 / l.total) + ' %)' : '';
    if (typeof detalle === 'function') detalle = detalle(); // §PF672
    Logger.log('[Latido] ' + l.etiqueta + ': ' + hecho + (l.total > 0 ? ' de ' + l.total : '') + pct + ' | lleva ' + _medidorSeg_(ahora - l.t0) + ' s en este tramo' +
      (detalle ? ' | ' + detalle : '') + ' | ' + _medidorEjec_());
  } catch (e) { /* el latido nunca debe detener nada */ }
}

/**
 * _decidirRellamadaPaso_(idEjecucion, presupuestoMs, inicioTanda, duracionUltimaMs, rellamadas, acumBase, prog) - Decide si _ejecutarPorTandas() vuelve a llamar, en la misma tanda,
 * a un paso que acaba de devolver false (PF292). Devuelve { si: boolean, motivo: string }; el motivo (vacío en la reenumeración, que reparte su propio tiempo) se imprime cuando no se vuelve a llamar.
 * Solo vuelve a llamar si se cumplen TODAS: (1) el paso anotó su avance y este subió respecto de la llamada anterior (o, en la primera, es mayor que 0 o que lo guardado por la tanda anterior);
 * (2) no se pasó el tope de llamadas extra por tanda (CFG.TANDA_RELLAMADAS_MAX); (3) la tanda no agotó su presupuesto (el mismo criterio con que decide empezar un paso nuevo);
 * (4) queda tiempo seguro antes del límite de la plataforma: la duración de la llamada anterior por 1,5 (mínimo CFG.TANDA_RELLAMADA_MIN_MS) más CFG.TANDA_RELLAMADA_RESERVA_MS para el cierre;
 * (5) no está por empezar la ventana de guerra protegida. Ante cualquier duda no vuelve a llamar y todo sigue como antes (corta y programa la continuación). [→ Contexto_Base_Web.md §PF292]
 */
function _decidirRellamadaPaso_(idEjecucion, presupuestoMs, inicioTanda, duracionUltimaMs, rellamadas, acumBase, prog, topePasoMs, usadoPasoMs) {
  if (idEjecucion === 'REENUM') return { si: false, motivo: '' };
  if (rellamadas >= CFG.TANDA_RELLAMADAS_MAX) {
    return { si: false, motivo: 'ya se hicieron ' + rellamadas + ' llamadas extra de este paso en la tanda (tope)' };
  }
  if (!prog || !prog.texto || isNaN(prog.acum)) {
    return { si: false, motivo: 'el paso no informa su avance, así que no se sabe si avanzó' };
  }
  if (!(prog.acum > acumBase)) {
    return { si: false, motivo: 'el paso no avanzó en la última llamada (' + prog.texto + ')' };
  }
  var ahora = Date.now();
  var usadoMs = ahora - inicioTanda;
  if (usadoMs >= presupuestoMs) {
    return { si: false, motivo: 'la tanda ya usó ' + Math.round(usadoMs / 1000) + ' s de los ' + Math.round(presupuestoMs / 1000) + ' s de su presupuesto' };
  }
  // §PF679: presupuesto del mismo paso. Otra llamada solo cabe si lo ya gastado en el paso más lo que tardaría (la última por 1,5) no pasa del tope declarado.
  if (topePasoMs > 0 && (usadoPasoMs || 0) + Math.round(duracionUltimaMs * 1.5) > topePasoMs) {
    return { si: false, motivo: 'el paso ya usó ' + Math.round((usadoPasoMs || 0) / 1000) + ' s de sus ' + Math.round(topePasoMs / 1000) + ' s de presupuesto y otra llamada no cabe' };
  }
  var restantePlataformaMs = CFG.PLATAFORMA_LIMITE_EJECUCION_MS - (ahora - INICIO_TANDA_MS_);
  var necesarioMs = Math.max(Math.round(duracionUltimaMs * 1.5), CFG.TANDA_RELLAMADA_MIN_MS) + CFG.TANDA_RELLAMADA_RESERVA_MS;
  if (restantePlataformaMs < necesarioMs) {
    return { si: false, motivo: 'no queda tiempo seguro: faltan ' + Math.round(restantePlataformaMs / 1000) + ' s para el límite y otra llamada necesitaría unos ' + Math.round(necesarioMs / 1000) + ' s' };
  }
  try {
    if (CFG.VENTANA_GUERRA_BLOQUEAR_OTROS && _estadoVentanaGuerra_().protegida) {
      return { si: false, motivo: 'la ventana de guerra protegida está activa' };
    }
  } catch (eVentana) { return { si: false, motivo: 'no se pudo comprobar la ventana de guerra' }; }
  return { si: true, motivo: '' };
}

// PF286 punto 14: ayudas de _ejecutarPorTandas() para reconocer el paso pendiente aunque la lista de pasos cambie entre tandas (la pareja principal-continuación no aplica: no son continuaciones).

// Marca que identifica el paso en la posición `paso`: su nombre; si la cadena no tiene nombres, la cantidad de pasos de la lista (empieza con «#»).
function _marcaDePasoDeCadena_(pasos, nombresPasos, paso) {
  if (nombresPasos && nombresPasos[paso]) return String(nombresPasos[paso]);
  return '#' + pasos.length;
}

// Guarda el índice del paso pendiente y su marca. Si ya no queda ningún paso pendiente, borra la marca.
function _guardarPasoDeCadena_(props, idEjecucion, paso, pasos, nombresPasos) {
  props.setProperty(idEjecucion + '_PASO', String(paso));
  if (paso < pasos.length) props.setProperty(idEjecucion + '_PASO_NOMBRE', _marcaDePasoDeCadena_(pasos, nombresPasos, paso));
  else props.deleteProperty(idEjecucion + '_PASO_NOMBRE');
}

// Índice, en la lista actual, del paso con esa marca (si hay varios con el mismo nombre, el más cercano a `cercaDe`). -1 si no está o si la marca es solo una cantidad.
function _buscarPasoDeCadenaPorMarca_(nombresPasos, marca, cercaDe) {
  if (!nombresPasos || !marca || marca.charAt(0) === '#') return -1;
  var mejor = -1;
  for (var i = 0; i < nombresPasos.length; i++) {
    if (String(nombresPasos[i]) !== marca) continue;
    if (mejor < 0 || Math.abs(i - cercaDe) < Math.abs(mejor - cercaDe)) mejor = i;
  }
  return mejor;
}

function onEditTrigger(e) {
  if (!e || !e.range) return;

  var sh     = e.range.getSheet(); // §PF760 (H-003): la hoja editada, no la activa
  var shName = sh.getName();
  var col    = e.range.getColumn();
  var row    = e.range.getRow();

  if (row < 2) return;

  // Extra!Mostrar_T (G2): redibuja Control y Control_2 con la temporada escrita. [→ Contexto_Base_Web.md §PF688]
  if (shName === CFG.SHEETS.EXTRA && row === 2 && col === 7) {
    _redibujarPorEdicionMostrarT_(e.source);
  }

  // FIX (05-ago-2026): estas 3 comparaciones usaban DC.COMENTARIO (55), [→ Contexto_Base_Web.md §B139]
  if (shName === CFG.SHEETS.DIRECTORIO && col === IC.COMENTARIO) {
    moverComentarioFila(sh, row);
  }

  if (shName === CFG.SHEETS.DIRECTORIO && col === IC.RAZON) {
    sincronizarRazonHaciaVetados(sh, row);
  }

  // FIX (25-ago-2026): antes col === 10 (número mágico). Vetados.Razón [→ Contexto_Base_Web.md §B140]
  if (shName === CFG.SHEETS.VETADOS && col === VC.RAZON) {
    sincronizarRazonHaciaDirectorio(sh, row);
  }

  // Admin/Cat_disp (12/07/2026): Directorio y Administradores ya NO [→ Contexto_Base_Web.md §B141]
  var esEdicionAdminCatDisp =
    (shName === CFG.SHEETS.DIRECTORIO && col === IC.ADMIN) ||
    (shName === CFG.SHEETS.ADMINISTRADORES && (col === AC.ADMIN || col === AC.CAT_DISP));
  if (esEdicionAdminCatDisp) {
    sincronizarEdicionAdminCatDisp(sh, row);
  }

  // PF700: decisión escrita a mano en la hoja Justificaciones.
  if (shName === CFG.SHEETS.JUSTIFICACIONES) {
    _juAlEditarHoja_(sh, e.range);
  }
}