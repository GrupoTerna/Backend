// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 31-oct-2026): primero las constantes y variables globales; luego, por partes. En cada grupo, por temática y en el orden en que se ejecutarían:
//  Parte 1 — Funciones que se corren a mano: 1.1 Reenumeración de temporadas (uso ocasional); 1.2 migraciones de una sola vez, por hoja: Directorio, Links, Control, Extra, Guerra y Permiso; 1.3 ids de eventos L_TT_S_SS_N_NN (repetible); 1.4 temporada de T_Lista según la fecha (repetible); la semana forzada de un id va en 1.3 (forzarSemanaIdEvento); 1.5 T_Asistencia alineada con T_Lista (repetible); 1.6 lo mismo para T, S, CR y sus asistencias (repetible; lo usa la reenumeración); 1.7 fecha, hora y fichas de Semanas limpias en las listas (repetible). 1.8 numeración de lo grupal (CSV y JSON por clan) alineada con la vigente (repetible).
//  Parte 2 — Funciones que no se corren a mano: 2.1 Reenumeración de temporadas (motor, ayudas del detector y pasos); 2.2 Directorio (ayuda de la migración de Préstamo); 2.3 ids de eventos (plan y escritura); 2.4 temporada de T_Lista (envoltorio y escritura); 2.5 semana forzada de un id (ayuda); 2.6 T_Asistencia alineada con T_Lista (plan, envoltorio y escritura; ahora para T, S y CR); 2.7 envoltorio de las herramientas 1.6; 2.8 fecha, hora y fichas de Semanas limpias (ayudas y escritura). 2.9 numeración de lo grupal alineada (lectura, alineación y escritura).
// Al reordenar no se cambió el código de ninguna función; la variable SEMANAS_FORZADAS_PROP_ subió a la zona de constantes.
// 1.9 (5-nov-2026, §PF369): clan vetado de la hoja Clan a la hoja Conflictos, herramienta MANUAL y repetible (en la Parte 1, después de 1.8).

// ==============================================================================
// 47_Migraciones.gs
// Migraciones de una sola vez (migrarX), conservadas por trazabilidad; incluye la herramienta manual de reenumeración de temporadas (antes en 52_ReenumerarTemporadas.gs). [→ Contexto_Base_Web.md §47B001]
// ==============================================================================

// ----- Variables y constantes -----

// (Antes en 52_ReenumerarTemporadas.gs)
var PASOS_REENUMERAR_TEMPORADAS = [
  function () { return _reenumerarCSV('Backup_Guerra.csv', GC, GUERRA_TOTAL_COLS, GC.TEMPORADA); },
  function () { return _reenumerarCSV('Backup_Guerra_Logs.csv', GLC, GUERRA_LOGS_TOTAL_COLS, GLC.TEMPORADA); },
  function () { _reenumerarHoja(CFG.SHEETS.GUERRA, GC, GUERRA_TOTAL_COLS, GC.TEMPORADA); },
  function () { _reenumerarHoja(CFG.SHEETS.GUERRA_LOGS, GLC, GUERRA_LOGS_TOTAL_COLS, GLC.TEMPORADA); },
  // FIX (09-sep-2026): T_Lista tiene header de 2 filas, los datos arrancan
  // en la fila 3 -- ver docblock de _reenumerarHoja() más abajo.
  function () { _reenumerarHoja(CFG.SHEETS.T_LISTA, TL, TL_TOTAL_COLS, TL.TEMPORADA, 3); },
  function () { return _reenumerarCSV('Backup_T_Lista.csv', TL, TL_TOTAL_COLS, TL.TEMPORADA); },
  function () { _reenumerarHoja(CFG.SHEETS.T_ASISTENCIA, TA, TA_TOTAL_COLS, TA.TEMPORADA); },
  function () { return _reenumerarCSV('Backup_T_Asistencia.csv', TA, TA_TOTAL_COLS, TA.TEMPORADA); },
  function () { _reenumerarCalendario2Hoja(); },
  function () { return _reenumerarCSV('Backup_Calendario_2.csv', null, 6, 3); }, // Calendario_2 no tiene un CC dedicado; col 3 = Temporada
  function () { return _reenumerarCorreccionesGuerraCSV(); },
  // PF254 (25-oct-2026, etapa C, tanda 1): sorteos, asistencia de sorteos y registros de cambio de rango. S_Lista tiene encabezado de
  // 2 filas (datos desde la fila 3), como T_Lista; CR_Lista de 3 (datos desde la fila 4); S_Asistencia de 1. Los respaldos aplanan el encabezado a 1 fila.
  function () { _reenumerarHoja(CFG.SHEETS.S_LISTA, SL, SL_TOTAL_COLS, SL.TEMPORADA, 3); },
  function () { return _reenumerarCSV('Backup_S_Lista.csv', SL, SL_TOTAL_COLS, SL.TEMPORADA); },
  function () { _reenumerarHoja(CFG.SHEETS.S_ASISTENCIA, SA, SA_TOTAL_COLS, SA.TEMPORADA); },
  function () { return _reenumerarCSV('Backup_S_Asistencia.csv', SA, SA_TOTAL_COLS, SA.TEMPORADA); },
  function () { _reenumerarHoja(CFG.SHEETS.CR_LISTA, CR, CR_TOTAL_COLS, CR.TEMPORADA, 4); },
  function () { return _reenumerarCSV('Backup_CR_Lista.csv', CR, CR_TOTAL_COLS, CR.TEMPORADA); },
  // PF255 (25-oct-2026, etapa C, tanda 2): Revision_Guerra.csv acumula filas con Temporada interna (col. 3) y su clave de deduplicación
  // (_registrarRevisionGuerra_) incluye la temporada; sin reenumerarla se duplicarían las revisiones. Sin mapa de columnas propio: col. 3, 10 columnas.
  function () { return _reenumerarCSV(REVISION_GUERRA_CSV, null, REVISION_GUERRA_ENCABEZADO.length, 3); },
  // PF255: Correcciones_RiverRace_Pendientes.csv es una cola con Temporada interna (col. 2) que se cruza con Guerra por la clave
  // temporada|semana|tag (19_CorreccionRiverRace.gs); si Guerra se reenumera y la cola no, una aprobación apuntaría a otra semana.
  function () { return _reenumerarCSV(CORRECCIONES_RIVERRACE_PENDIENTES_CSV, null, CRC_TOTAL_COLS, CRC.TEMPORADA); },
  // PF257 (25-oct-2026, etapa C, tanda 3): histórico de guerra por jugador (20_HistorialGuerraJugador.gs), reenumerado como UNA unidad: JSON individuales,
  // CSV grupal (carpeta Grupal, no CSV/Informes) y la hoja Alertas_HistorialGuerra con su CSV. TemporadaRoyaleAPI no cambia.
  function () { return _reenumerarHistorialGuerraIndividual(); },
  function () { return _reenumerarHistorialGuerraGrupalCSV(); },
  function () { _reenumerarHoja(CFG.SHEETS.ALERTAS_HISTORIAL_GUERRA, AHG, AHG_TOTAL_COLS, AHG.TEMPORADA_INTERNA); },
  function () { return _reenumerarCSV('Alertas_HistorialGuerra.csv', AHG, AHG_TOTAL_COLS, AHG.TEMPORADA_INTERNA); },
  // PF258 (25-oct-2026, etapa C, tanda 4): informes y respaldos con fecha en CSV/Informes y CSV/Tampermonkey. Se detecta la columna por encabezado EXACTO
  // «Temporada»/«temporada» (no toca Temporada_2, Temporada RoyaleAPI, Temporada Supercell ni Id_RoyaleAPI); si el informe trae la columna ID, se recalcula.
  function () { return _reenumerarInformesCSV(); },
  // PF260 (25-oct-2026): nombres de los JSON de Drive (Endpoints, Anomalías, Otros; incluye los clanes bloqueados como NARANJA x). Va ANTES de _finalizarReenumeracion() para no mover los índices de los pasos anteriores.
  function () { return _reenumerarNombresJsonDrive(); },
  function () { _finalizarReenumeracion(); },
  // PF267 (26-oct-2026): Historial_I/S, Historial_A/D y Comentarios llevan Temporada/Semana/Día calculadas desde Fecha. Se recalculan DESPUÉS de _finalizarReenumeracion(),
  // porque ahí cambian CFG_REF_ACTIVO y CFG_OFFSET_ROYALEAPI; antes saldría la numeración vieja. No se les suma el delta. Va al FINAL para no mover los índices de los pasos anteriores.
  function () { completarTemporadaSemanaDiaHojas(); },
  // PF268 (26-oct-2026): fichas «T<n>_S<m>» de las columnas «Semanas» de T_Lista, S_Lista y CR_Lista (y sus Backup_*.csv). Al FINAL por el mismo motivo que el paso anterior (no mover índices).
  function () { return _reenumerarTokensSemanasTorneos_(); },
  // PF270 (25-oct-2026): nombres de los informes históricos con la temporada interna («…_T5S4 …», «…_T2_PI34_T3_PI27 …») en CSV/Informes y CSV/Tampermonkey. Al FINAL para no mover índices.
  function () { return _reenumerarNombresInformes_(); },
  // PF286b (29-oct-2026): lo que ya venía desfasado antes de la reenumeración (la suma del delta conserva el desfase). Se recalcula por fecha la Temporada de T_Lista, S_Lista y CR_Lista (y la ficha de Semanas si repetía el mismo valor equivocado),
  // con la referencia nueva ya fijada por _finalizarReenumeracion(); omite la guarda de «mayo = T21». VA ANTES de los ids porque estos toman la temporada de la fila.
  function () { _corregirTemporadaListas_(true, true); },
  // PF286 (28-oct-2026): los ids de evento L_TT_S_SS_N_NN llevan la temporada y la suma del delta solo toca la columna Temporada. Se rehacen DESPUÉS de todos los pasos anteriores, con las listas ya reenumeradas. Al FINAL para no mover índices.
  function () { _migrarIdsEventoPaso_(); },
  // PF286b (29-oct-2026): DESPUÉS de los ids (sirven de llave): T_Asistencia y S_Asistencia toman Temporada y Fecha de su torneo o sorteo.
  function () { _alinearAsistencias_(true); },
  // PF322 (1-nov-2026): JSON grupales por clan (JSON/RoyaleAPI/Grupal, PF321). Al FINAL para no mover los índices de los pasos anteriores; no depende de la Ref ni del offset (solo suma el delta a temporadaInterna), y mientras dura la reenumeración los endpoints están bloqueados.
  function () { return _reenumerarJsonGrupal_(); },
  // PF378 (6-nov-2026): archivos por clan externo (carpeta Clanes_Externos de Otros): suma el delta a la temporada interna de cada semana. Al FINAL para no mover los índices de los pasos anteriores.
  function () { return _reenumerarClanesExternos_(); },
  // PF286 punto 40 (21-nov-2026): Guerra_Desglose.csv (CSV/Hojas, §PF437) tiene Temporada y su clave de «día comprobado» (Temporada|Semana|Tag|ClanTag, _gdsIndiceComprobadas_) la usa; sin este paso los avisos dejarían de coincidir hasta correr generarGuerraDesglose() (manual y pesado). La columna sale del encabezado GDS_HEADERS. Al FINAL para no mover índices.
  function () { return _reenumerarCSV(GDS_CSV_NOMBRE, null, GDS_HEADERS.length, GDS_HEADERS.indexOf('Temporada') + 1); }
];

// PF269 (25-oct-2026): qué hace cada paso y qué se espera al terminarlo; _ejecutarPorTandas lo imprime («Ejecutando paso N/M: …»). MISMO ORDEN que PASOS_REENUMERAR_TEMPORADAS (si se añade un paso, añadir su texto al final).
var NOMBRES_PASOS_REENUMERAR_TEMPORADAS = [
  'Backup_Guerra.csv: suma el delta a la columna Temporada de cada fila → todas las filas con la numeración nueva',
  'Backup_Guerra_Logs.csv: suma el delta a Temporada → todas las filas con la numeración nueva',
  'Hoja Guerra: suma el delta a Temporada (solo esa columna) → todas las filas con la numeración nueva',
  'Hoja Guerra_Logs: suma el delta a Temporada → todas las filas con la numeración nueva',
  'Hoja T_Lista (datos desde la fila 3): suma el delta a Temporada → torneos con la numeración nueva',
  'Backup_T_Lista.csv: suma el delta a Temporada → copia igual a la hoja',
  'Hoja T_Asistencia: suma el delta a Temporada → asistencia con la numeración nueva',
  'Backup_T_Asistencia.csv: suma el delta a Temporada → copia igual a la hoja',
  'Hoja Calendario_2: suma el delta a Temporada (columna 3) → calendario con la numeración nueva',
  'Backup_Calendario_2.csv: suma el delta a Temporada → copia igual a la hoja',
  'Correcciones_Guerra.csv: suma el delta a Temporada y reconstruye la clave, el ID y las columnas de RoyaleAPI y Supercell → overlay coherente con la hoja Guerra',
  'Hoja S_Lista (datos desde la fila 3): suma el delta a Temporada → sorteos con la numeración nueva',
  'Backup_S_Lista.csv: suma el delta a Temporada → copia igual a la hoja',
  'Hoja S_Asistencia: suma el delta a Temporada → asistencia de sorteos con la numeración nueva',
  'Backup_S_Asistencia.csv: suma el delta a Temporada → copia igual a la hoja',
  'Hoja CR_Lista (datos desde la fila 4): suma el delta a Temporada → registros de cambio de rango con la numeración nueva',
  'Backup_CR_Lista.csv: suma el delta a Temporada → copia igual a la hoja',
  'Revision_Guerra.csv: suma el delta a Temporada (columna 3) → revisiones sin duplicarse',
  'Correcciones_RiverRace_Pendientes.csv: suma el delta a Temporada → cola alineada con la hoja Guerra',
  'HistorialGuerra, JSON individuales (Drive): suma el delta a temporadaInterna de cada registro → todos los JSON marcados con esta corrida',
  'HistorialGuerra_Grupal.csv: suma el delta a TemporadaInterna → todas las filas con la numeración nueva',
  'Hoja Alertas_HistorialGuerra: suma el delta a Temporada interna → alertas con la numeración nueva',
  'Alertas_HistorialGuerra.csv: suma el delta a Temporada interna → copia igual a la hoja',
  'Informes CSV de CSV/Informes, CSV/Tampermonkey y CSV/Informes/Cruce_Meta: suma el delta a la columna Temporada y recalcula ID → todos los informes con columna Temporada actualizados',
  'Nombres de JSON y carpetas T-NN de Drive: suma el delta al número de temporada del nombre → todos los T-NN renombrados',
  'Finalizar: cambia la Ref y el offset de RoyaleAPI, sube la versión de la caché del cruce de meta y mueve NUEVOS_CIERRE_SEMANA_T<n> → numeración nueva activa',
  'Historial_I/S, Historial_A/D y Comentarios: recalcula Temporada, Semana y Día desde la Fecha (no suma delta) → columnas con la numeración nueva',
  'Fichas T<n>_S<m> de la columna Semanas de T_Lista, S_Lista y CR_Lista y sus Backup_*.csv: suma el delta → fichas apuntando a la semana correcta',
  'Nombres de informes históricos con T<n>S<m> o T<n>_PI<m> (CSV/Informes, CSV/Tampermonkey y CSV/Informes/Cruce_Meta): suma el delta al número de temporada del nombre → nombres con la numeración nueva',
  'Temporada de T_Lista, S_Lista y CR_Lista recalculada por fecha (y ficha de Semanas si repetía el valor equivocado) y sus respaldos → filas que ya venían desfasadas quedan con la temporada de su fecha',
  'Ids de evento de T_Lista, S_Lista y CR_Lista: rehace cada id con la temporada de su fila y reescribe las citas en T_Asistencia, S_Asistencia, T_Resoluciones y Extra, y sus respaldos → ids con la numeración nueva en todas las hojas',
  'Temporada y Fecha de T_Asistencia y S_Asistencia tomadas de su torneo o sorteo (el id es la llave) y sus respaldos → asistencias coherentes con sus listas',
  'HistorialGuerra, JSON grupales por clan (Drive): suma el delta a la temporada interna de cada semana, junta las semanas repetidas y quita las alternativas ya resueltas → todos los JSON grupales con la numeración nueva',
  'Clanes_Externos (Otros, un archivo por clan): suma el delta a la temporada interna de cada semana de cada jugador → archivos de clan con la numeración nueva',
  'Guerra_Desglose.csv: suma el delta a la columna Temporada de cada fila → avisos de «día comprobado» que siguen coincidiendo con la hoja Guerra'
];

// PF286b (29-oct-2026): propiedad de script donde se guarda la semana forzada de un id de evento (tema 2.5, forzarSemanaIdEvento).
var SEMANAS_FORZADAS_PROP_ = 'IDS_EVENTO_SEMANA_FORZADA';

// =============================================================================
// PARTE 1 — FUNCIONES QUE SE CORREN A MANO (proyecto Base)
// =============================================================================

// ----- 1.1 Reenumeración de temporadas (antes 52_ReenumerarTemporadas.gs): herramienta MANUAL de uso ocasional, no es una migración de una sola vez -----
// En el orden en que se espera usarlas:
// 1) detectarTemporadaMasAntiguaConPresenciaTerna(): revisar (no cambia datos).
// 2) iniciarReenumerarTemporadas(): arrancar la reenumeración (usa el detector del punto 1).
// 3) ejecutarReenumeracionSugerida(): alternativa a 2) con la última sugerencia guardada.
// 4) reanudarReenumerarTemporadas(): solo si una corrida quedó a medias.
// 5) liberarLockEjecucionManual(): solo si una función falló sin soltar el candado.
// 6) sugerirFechaRefDesdeCorreccionesGuerra(): autónoma, solo para ver lo de Correcciones_Guerra.csv.

// Sistema de reenumeración de temporadas: cambia UNA fecha Ref (y el Offset de RoyaleAPI) y propaga el delta de meses a toda "Temporada" guardada; manual; incluye qué no se toca. [→ Contexto_Base_Web.md §47B020]

// detectarTemporadaMasAntiguaConPresenciaTerna(): manual, solo sugerencia; cruza Backup_Guerra.csv, la hoja Nuevos y (§PF253, por tag de clan) Correcciones_Guerra.csv; nunca modifica datos. PF285 (27-oct-2026): devuelve la fecha Ref 'AAAA-MM-DD' (primer lunes del mes Supercell más antiguo) o '' si no hay nada que reenumerar, e indica la variación de la T1 actual, la T1 sugerida y la temporada actual; la usa iniciarReenumerarTemporadas(). [→ Contexto_Base_Web.md §47B023]
function detectarTemporadaMasAntiguaConPresenciaTerna() {
  var props = PropertiesService.getScriptProperties();
  var pasoPendiente = props.getProperty('REENUM_PASO');
  if (pasoPendiente !== null) {
    Logger.log('[Detección Reenumeración] NO se calculó: hay una reenumeración sin terminar (REENUM_PASO = ' + pasoPendiente + '). Termínala con reanudarReenumerarTemporadas() y vuelve a correr esta función.');
    return '';
  }
  var nombresTerna = _getNombresClanesTernaOrdenados();

  var evGuerra = _evidenciaMasAntiguaTernaEnBackupGuerra_(nombresTerna);
  var evNuevos = _evidenciaMasAntiguaTernaEnNuevos_(nombresTerna);
  var evCorrecciones = _buscarSemanaMasAntiguaTernaEnCorreccionesGuerra_(); // §PF253: por TAG de clan
  var fechaGuerra = evGuerra ? evGuerra.fecha : null;
  var fechaNuevos = evNuevos ? evNuevos.fecha : null;
  var fechaCorrecciones = (evCorrecciones && evCorrecciones.fecha) ? evCorrecciones.fecha : null;

  var candidatos = [];
  if (fechaGuerra) candidatos.push({ fecha: fechaGuerra, fuente: 'Backup_Guerra.csv', clave: 'guerra', ev: evGuerra });
  if (fechaNuevos) candidatos.push({ fecha: fechaNuevos, fuente: 'hoja Nuevos (historial RoyaleAPI)', clave: 'nuevos', ev: evNuevos });
  if (fechaCorrecciones) candidatos.push({ fecha: fechaCorrecciones, fuente: 'Correcciones_Guerra.csv (por tag de clan)', clave: 'correcciones', ev: evCorrecciones });

  if (!candidatos.length) {
    Logger.log('[Detección Reenumeración] No se encontró ninguna fila/bloque con presencia confirmada ' +
      'de un clan Terna, ni en Backup_Guerra.csv, ni en la hoja Nuevos ni en Correcciones_Guerra.csv. Nada que sugerir.');
    return '';
  }

  candidatos.sort(function (a, b) { return a.fecha.getTime() - b.fecha.getTime(); });
  var elegido = candidatos[0];
  var tz = Session.getScriptTimeZone() || 'GMT-5';
  var v = _variacionTemporadas_(elegido.fecha); // PF285: la fecha Ref es el primer lunes del mes Supercell de la fecha más antigua
  var fechaStr = Utilities.formatDate(v.refNueva, tz, 'yyyy-MM-dd');

  var detalleOtras = '';
  if (candidatos.length > 1) {
    detalleOtras = ' Otra(s) fuente(s) evaluada(s): ' + candidatos.slice(1).map(function (c) {
      return c.fuente + ' (' + Utilities.formatDate(c.fecha, tz, 'yyyy-MM-dd') + ', Supercell ' + _etiquetaMesTemporada_(_primerLunesDelMesEfectivoDe_(c.fecha)) + ')';
    }).join(', ') + '.';
  }
  var cabecera = '[Detección Reenumeración] Fecha más antigua con presencia Terna: ' + Utilities.formatDate(elegido.fecha, tz, 'yyyy-MM-dd') +
    ' (determinada por: ' + elegido.fuente + ').' + detalleOtras + ' ' + _textoVariacionTemporadas_(v) + ' ';

  if (v.deltaMeses <= 0) {
    // Una fecha igual o más reciente que la Ref actual nunca se guarda ni se devuelve: reenumerar con ella correría las temporadas hacia el otro lado.
    props.deleteProperty('REENUM_SUGERENCIA_FECHA');
    props.deleteProperty('REENUM_SUGERENCIA_FUENTE');
    Logger.log(cabecera + 'Esta función SOLO sugiere. No se guardó ninguna sugerencia.');
    _registrarEvidenciaPresenciaTerna_(candidatos, elegido, tz);
    return '';
  }

  props.setProperty('REENUM_SUGERENCIA_FECHA', fechaStr);
  props.setProperty('REENUM_SUGERENCIA_FUENTE', elegido.fuente);
  Logger.log(cabecera + 'FECHA REF A USAR: ' + fechaStr + '. Esta función SOLO sugiere -- no reenumera nada. Para aplicar, correr ' +
    'iniciarReenumerarTemporadas() (la usa), ejecutarReenumeracionSugerida() (usa esta fecha) o ' +
    'runReenumerarTemporadas(\'YYYY-MM-DD\') con la fecha que prefieras.');
  _registrarEvidenciaPresenciaTerna_(candidatos, elegido, tz); // PF286 punto 41: tags de jugador y enlaces para comprobar la fecha
  return fechaStr;
}

// _enlaceRoyaleApiJugador_(tag) y _enlaceRoyaleApiClan_(tag): PF286 punto 41; direcciones de RoyaleAPI para comprobar a mano un jugador o la guerra de un clan.
function _enlaceRoyaleApiJugador_(tag) { return 'https://royaleapi.com/player/' + String(tag || '').replace('#', '').trim() + '/'; }
function _enlaceRoyaleApiClan_(tag) { return 'https://royaleapi.com/clan/' + String(tag || '').replace('#', '').trim() + '/war/analytics'; }

// _registrarEvidenciaPresenciaTerna_(candidatos, elegido, tz): PF286 punto 41. Escribe en el registro, por cada fuente evaluada, qué fila o bloque dio su fecha más antigua con el tag de uno o varios jugadores (y el clan)
// y un enlace a RoyaleAPI, para comprobar que es presencia Terna real y no una fila suelta de un jugador en un clan externo. Para Backup_Guerra.csv compara además por el ClanTag de la fila (no por el nombre del clan): si la fila
// más antigua no tiene un ClanTag Terna, lo avisa y dice qué fecha y qué variación saldría con la fila más antigua confirmada por ClanTag. Solo escribe en el registro.
function _registrarEvidenciaPresenciaTerna_(candidatos, elegido, tz) {
  var L = '[Detección Reenumeración] ';
  var ternaTags = {};
  CFG.TERNA_TAGS.forEach(function (t) { ternaTags[_normalizarClanTagCorreccion(t)] = true; });
  function dia(f) { return Utilities.formatDate(f, tz, 'yyyy-MM-dd'); }
  function jugadorTxt(j) { return (j.nombre ? j.nombre + ' ' : '') + j.tag + ' → ' + _enlaceRoyaleApiJugador_(j.tag); }
  Logger.log(L + 'COMPROBACIÓN DE LA FECHA (abre los enlaces en RoyaleAPI y mira que el jugador estuviera en un clan Terna en esa fecha):');
  candidatos.forEach(function (c) {
    var marca = (c === elegido) ? ' ← ES LA FECHA ELEGIDA' : '';
    var ev = c.ev;
    if (!ev) { Logger.log(L + '  · ' + c.fuente + ' (' + dia(c.fecha) + ')' + marca + ': sin detalle de jugador.'); return; }
    if (c.clave === 'guerra') {
      var f = ev.fila;
      var estadoTag = !f.clanTag ? 'SIN ClanTag (coincide solo por el nombre del clan; no se puede confirmar por tag)'
        : (ternaTags[f.clanTag] ? 'ClanTag ' + f.clanTag + ' = clan Terna ✓' : 'ClanTag ' + f.clanTag + ' NO es de un clan Terna ✗ (coincidió solo por el nombre)');
      Logger.log(L + '  · Backup_Guerra.csv' + marca + ': fila más antigua del ' + dia(f.fecha) + ' (Temporada ' + f.temporada + ', semana ' + f.semana + (f.origen ? ', origen ' + f.origen : '') + '). Jugador: ' + jugadorTxt(f) + '. Clan: ' + (f.clan || '(vacío)') + '; ' + estadoTag + '.');
      Logger.log(L + '      Ese día hay ' + ev.filasEnEsaFecha + ' fila(s) de clanes con nombre Terna de ' + ev.jugadoresEnEsaFecha + ' jugador(es) (con ClanTag Terna: ' + ev.filasConTagTerna + '; sin ClanTag: ' + ev.filasSinClanTag + '; con ClanTag de otro clan: ' + (ev.filasEnEsaFecha - ev.filasConTagTerna - ev.filasSinClanTag) + ').');
      ev.jugadores.forEach(function (j) { if (j.tag !== f.tag) Logger.log(L + '      Otro jugador de ese día: ' + jugadorTxt(j) + ' (clan ' + (j.clan || '(vacío)') + (j.clanTag ? ', ' + j.clanTag : '') + ').'); });
      if (f.clanTag) Logger.log(L + '      Guerra del clan en RoyaleAPI: ' + _enlaceRoyaleApiClan_(f.clanTag));
      if (!ev.porTag) {
        Logger.log(L + '      AVISO: ninguna fila de Backup_Guerra.csv tiene un ClanTag Terna; la fecha de esta fuente depende solo del nombre del clan.');
      } else if (dia(ev.porTag.fecha) !== dia(f.fecha)) {
        var dTag = null;
        try { dTag = _variacionTemporadas_(ev.porTag.fecha).deltaMeses; } catch (eV) { /* sin variación */ }
        Logger.log(L + '      AVISO: la fila más antigua confirmada por ClanTag Terna es del ' + dia(ev.porTag.fecha) + ' (Temporada ' + ev.porTag.temporada + ', semana ' + ev.porTag.semana + '; jugador ' + jugadorTxt(ev.porTag) + '; clan ' + ev.porTag.clan + ' ' + ev.porTag.clanTag + ')' +
          (dTag !== null ? ' y con esa fecha la variación sería de ' + dTag + ' temporada(s)' : '') + '. La fecha elegida por nombre es anterior: compruébala con los enlaces de arriba antes de reenumerar.');
      } else {
        Logger.log(L + '      La fila más antigua confirmada por ClanTag Terna es del mismo día: la fecha de esta fuente está respaldada por el tag del clan.');
      }
    } else if (c.clave === 'nuevos') {
      Logger.log(L + '  · Hoja Nuevos' + marca + ': bloque del ' + dia(ev.fecha) + ' (columna ' + ev.columna + '), con ' + ev.totalEnBloque + ' fila(s) cuyo clan tiene nombre Terna (esta hoja no guarda el tag del clan, solo el nombre).');
      ev.jugadores.forEach(function (j) { Logger.log(L + '      Jugador: ' + jugadorTxt(j) + ' (clan ' + j.clan + ').'); });
    } else if (c.clave === 'correcciones') {
      Logger.log(L + '  · Correcciones_Guerra.csv' + marca + ': Temporada ' + ev.temporada + ', semana ' + ev.semana + ' (lunes ' + dia(ev.fecha) + '); clan ' + ev.clanTag + ' (' + (ev.via === 'perfil' ? 'por el perfil de RoyaleAPI del jugador, sin fila de clan' : 'por la fila del clan') + ', confirmado por TAG de clan).');
      (ev.tags || []).forEach(function (j) { Logger.log(L + '      Jugador: ' + jugadorTxt(j) + (j.clanTag ? ' (clan ' + j.clanTag + ')' : '') + '.'); });
      if (ev.clanTag) Logger.log(L + '      Guerra del clan en RoyaleAPI: ' + _enlaceRoyaleApiClan_(ev.clanTag));
    }
  });
}

// iniciarReenumerarTemporadas(): PF258; punto de entrada para correr DESDE EL EDITOR (el editor no pasa argumentos). Escribe la fecha Ref nueva en FECHA_REF_NUEVA, guarda y corre esta función.
function iniciarReenumerarTemporadas() {
  var FECHA_REF_NUEVA = 'AAAA-MM-DD'; // <- déjala así para usar la fecha que calcula detectarTemporadaMasAntiguaConPresenciaTerna() (la más antigua entre Backup_Guerra.csv, la hoja Nuevos y Correcciones_Guerra.csv), o escribe una fecha (por ejemplo '2024-09-02') para forzarla
  var fecha = FECHA_REF_NUEVA;
  if (fecha === 'AAAA-MM-DD') {
    fecha = detectarTemporadaMasAntiguaConPresenciaTerna(); // PF285 (antes PF261 usaba solo Correcciones_Guerra.csv): calcula y registra en el log la fecha, la fuente y la variación; '' si no hay nada que reenumerar
    if (!fecha) { Logger.log('[Reenumeración] NO se inició: no hay una fecha Ref más antigua que sugerir (ver el mensaje de arriba).'); return; }
    Logger.log('[Reenumeración] Se usa la fecha sugerida ' + fecha + '.');
  }
  runReenumerarTemporadas(fecha);
}

// ejecutarReenumeracionSugerida(fechaRefStr): MANUAL, tras revisar la sugerencia en el log; sin argumento usa la última sugerencia guardada. [→ Contexto_Base_Web.md §47B026]
function ejecutarReenumeracionSugerida(fechaRefStr) {
  var props = PropertiesService.getScriptProperties();
  var fecha = fechaRefStr;
  var fuente = 'fecha indicada explícitamente por el usuario';

  if (!fecha) {
    fecha = props.getProperty('REENUM_SUGERENCIA_FECHA');
    fuente = 'última sugerencia guardada (' + (props.getProperty('REENUM_SUGERENCIA_FUENTE') || 'fuente desconocida') + ')';
    if (!fecha) {
      Logger.log('[Reenumeración] ABORT: no se pasó una fecha y no hay ninguna sugerencia guardada todavía. ' +
        'Correr primero detectarTemporadaMasAntiguaConPresenciaTerna(), o pasar la fecha a mano: ' +
        'ejecutarReenumeracionSugerida(\'YYYY-MM-DD\').');
      return;
    }
  }

  Logger.log('[Reenumeración] ejecutarReenumeracionSugerida(): aplicando fecha Ref ' + fecha + ' (' + fuente + ').');
  runReenumerarTemporadas(fecha);
}

// reanudarReenumerarTemporadas(): PF258; sigue una reenumeración que se cortó por un error, SIN volver a sumar en los pasos ya hechos. Usa el REENUM_PASO guardado; si se perdió (versión anterior del código, que lo borraba al fallar),
// toma PASO_DONDE_SEGUIR. Exige que sigan guardados REENUM_DELTA_MESES y REENUM_NUEVA_REF (se borran al terminar, así que una corrida completa nunca se reanuda por error).
function reanudarReenumerarTemporadas() {
  var PASO_DONDE_SEGUIR = 6; // 25-oct-2026: la corrida de las 6:21 p.m. terminó los pasos 0 a 5 y falló en el 6 (T_Asistencia). Solo se usa si REENUM_PASO se perdió.
  var props = PropertiesService.getScriptProperties();
  var delta = Number(props.getProperty('REENUM_DELTA_MESES'));
  if (!isFinite(delta) || delta === 0 || !props.getProperty('REENUM_NUEVA_REF') || props.getProperty('REENUM_OFFSET_VIEJO') === null) {
    Logger.log('[Reenumeración] No hay nada que reanudar (faltan REENUM_DELTA_MESES, REENUM_NUEVA_REF o REENUM_OFFSET_VIEJO). No se hizo nada.');
    return;
  }
  props.setProperty('REENUM_BLOQUEO', '1'); // 14-nov-2026: si la corrida empezó antes de existir la bandera, se pone al reanudar
  var guardado = props.getProperty('REENUM_PASO');
  if (guardado === null) {
    props.setProperty('REENUM_PASO', String(PASO_DONDE_SEGUIR));
    Logger.log('[Reenumeración] REENUM_PASO no estaba guardado; se retoma en el paso ' + PASO_DONDE_SEGUIR + '.');
  }
  if (!_adquirirLockEjecucion('reanudarReenumerarTemporadas')) return;
  _continuarRunReenumerarTemporadas();
}

// reanudarReenumerarTemporadasExcepcional(): 22-nov-2026; MANUAL. Igual que reanudarReenumerarTemporadas(), pero deja pasar el bloqueo de la ventana de guerra protegida (4:00-5:00 a.m. Lima y su margen previo) UNA sola vez.
// La reenumeración nunca se aborta por la ventana; solo el lock de entrada la rechazaba. Mientras corre, runGuerra() queda bloqueado por REENUM_BLOQUEO, así que úsala solo si la usuaria acepta que esa guerra no se ejecute hasta que termine.
function reanudarReenumerarTemporadasExcepcional() {
  PropertiesService.getScriptProperties().setProperty('REENUM_EXCEPCION_VENTANA', String(Date.now()));
  Logger.log('[Reenumeración] Reanudación EXCEPCIONAL: se autoriza una sola vez entrar en la ventana de guerra protegida.');
  try {
    reanudarReenumerarTemporadas();
  } finally {
    PropertiesService.getScriptProperties().deleteProperty('REENUM_EXCEPCION_VENTANA');
  }
}

// liberarLockEjecucionManual(): PF258; libera a mano el lock de ejecución (EJECUCION_EN_CURSO) que dejó tomado una función que falló antes de liberarlo. Si hay una reenumeración a medias (REENUM_PASO) NO toca nada.
function liberarLockEjecucionManual() {
  var props = PropertiesService.getScriptProperties();
  if (_reenumeracionEnCurso_()) { // 14-nov-2026: también la bandera REENUM_BLOQUEO
    Logger.log('[Lock] Hay una reenumeración a medias (REENUM_PASO = ' + props.getProperty('REENUM_PASO') + ', REENUM_BLOQUEO = ' + props.getProperty('REENUM_BLOQUEO') + '). No se libera nada: se continúa con _continuarRunReenumerarTemporadas() o se revisa primero qué pasos llegaron a escribirse.');
    return;
  }
  var raw = props.getProperty('EJECUCION_EN_CURSO');
  _liberarLockEjecucion();
  if (props.getProperty('REENUM_DELTA_MESES') === 'NaN') props.deleteProperty('REENUM_DELTA_MESES'); // basura del intento sin fecha (25-oct-2026)
  Logger.log('[Lock] Liberado. Lo que había: ' + (raw || '(nada)'));
}

// AUTÓNOMA (PF285, 27-oct-2026): NO forma parte de ningún proceso ni la llama otra función; solo se corre a mano desde el editor. Útil para verificar únicamente lo que dice Correcciones_Guerra.csv. iniciarReenumerarTemporadas() ya no la usa: usa detectarTemporadaMasAntiguaConPresenciaTerna(), que cruza las tres fuentes.
// sugerirFechaRefDesdeCorreccionesGuerra(): devuelve la fecha 'AAAA-MM-DD' sugerida, o '' si no hay nada que hacer (PF261). §PF259 (25-oct-2026); MANUAL, solo sugiere (no reenumera). Lee la semana más antigua con clan Terna de Correcciones_Guerra.csv y dice la fecha EXACTA que se escribe en iniciarReenumerarTemporadas().
// La fecha es el primer lunes del mes Supercell de esa temporada: T1 pasa a ser esa temporada. Si ya hay una reenumeración a medias (REENUM_PASO) NO calcula: el CSV puede estar a medias y la fecha saldría mal.
// Si después aparece un registro más antiguo, se vuelve a correr y da la fecha nueva; la reenumeración suma meses hacia atrás a toda Temporada guardada. Guarda la sugerencia para ejecutarReenumeracionSugerida().
function sugerirFechaRefDesdeCorreccionesGuerra() {
  var props = PropertiesService.getScriptProperties();
  var pasoPendiente = props.getProperty('REENUM_PASO');
  if (pasoPendiente !== null) {
    Logger.log('[Sugerir fecha Ref] NO se calculó: hay una reenumeración sin terminar (REENUM_PASO = ' + pasoPendiente + '). Termínala con reanudarReenumerarTemporadas() y vuelve a correr esta función.');
    return '';
  }
  var r = _buscarSemanaMasAntiguaTernaEnCorreccionesGuerra_();
  if (!r || !r.fecha) {
    Logger.log('[Sugerir fecha Ref] No hay ninguna fila de Correcciones_Guerra.csv con un clan Terna confirmado (por ClanTag o por «Clan RoyaleAPI» del perfil). Nada que sugerir.');
    return '';
  }
  var tz = Session.getScriptTimeZone() || 'GMT-5';
  var ref = CFG.REF_DEFAULT;
  var offset = _getTemporadaOffsetRoyaleApi();
  var plTemporada = primerLunesTemporada(ref, r.temporada);
  var fechaStr = Utilities.formatDate(plTemporada, tz, 'yyyy-MM-dd');
  var supercell = Utilities.formatDate(plTemporada, tz, 'yyyy-MM');
  var royaleApi = r.temporada + offset;
  var deltaMeses = (ref.getFullYear() * 12 + ref.getMonth()) - (plTemporada.getFullYear() * 12 + plTemporada.getMonth());
  var resumen = 'Registro más antiguo con clan Terna: semana RoyaleAPI ' + royaleApi + '-' + r.semana + ' (temporada Supercell ' + supercell + '; propia hoy T' + r.temporada + ' S' + r.semana +
    '), clan ' + r.clanTag + ', leído del ' + (r.via === 'perfil' ? 'perfil del jugador' : 'log/analytics del clan') + '. Filas con clan Terna: ' + r.filasTerna +
    (r.perfilesSinClan ? '. Perfiles sin clan conocido (no cuentan): ' + r.perfilesSinClan : '') + '. ';

  var variacion = _textoVariacionTemporadas_(_variacionTemporadas_(plTemporada)); // PF285: T1 actual, T1 sugerida y temporada actual
  if (deltaMeses <= 0) {
    Logger.log('[Sugerir fecha Ref] ' + resumen + variacion + ' La Ref actual (' + Utilities.formatDate(ref, tz, 'yyyy-MM-dd') + ') ya es igual o más antigua: no hace falta reenumerar por este archivo.');
    return '';
  }
  props.setProperty('REENUM_SUGERENCIA_FECHA', fechaStr);
  props.setProperty('REENUM_SUGERENCIA_FUENTE', 'Correcciones_Guerra.csv, semana RoyaleAPI ' + royaleApi + '-' + r.semana);
  Logger.log('[Sugerir fecha Ref] ' + resumen + 'FECHA A ESCRIBIR en iniciarReenumerarTemporadas(): ' + fechaStr + ' (primer lunes del mes de la temporada ' + supercell + '). Suma ' + deltaMeses +
    ' mes(es) a toda Temporada guardada; el offset de RoyaleAPI pasa de ' + offset + ' a ' + (offset - deltaMeses) + ' (T1 = RoyaleAPI ' + royaleApi + '). ' + variacion + ' ' +
    'Esta función SOLO sugiere. Sugerencia guardada: también sirve ejecutarReenumeracionSugerida().');
  return fechaStr; // PF261: iniciarReenumerarTemporadas() la usa
}

// ----- 1.2 Migraciones de una sola vez (conservadas por trazabilidad), por hoja y en orden de ejecución -----

// ----- Tema: Directorio y Administradores -----
// Orden deducido del layout: Préstamo parte del Directorio de 60 columnas (Préstamo en la 59); luego se borran Cat_disp y Clanes_Admin (12/07/2026) y quedan 58.

// migrarDirectorioColumnaPrestamo(): UNA vez; mueve Préstamo (col. 59) a la posición 6 en Directorio y Administradores con layout viejo y reescribe los encabezados. [→ Contexto_Base_Web.md §47B006]
function migrarDirectorioColumnaPrestamo() { _ejecutarConLockManual_('migrarDirectorioColumnaPrestamo', _migrarDirectorioColumnaPrestamo_); } // H-048: con la marca de ejecución

function _migrarDirectorioColumnaPrestamo_() {
  var ss = _getSs();
  var headers = [
    'N°','Tag','Nombre','Jugador','Nom_Multi','Préstamo','Multicuenta','Permiso',
    'Antigüedad','Nivel','Nivel2','Copas','Copas_max','Arena','V_Guerra',
    'Victorias','Derrotas','Batallas','Racha',
    'Camino de leyendas_Liga','Camino de leyendas_Trofeos','Camino de leyendas_Rango',
    'Victorias de tres coronas','Max_victorias_desafíos','Torneos','Emotes','Banners',
    'Cartas_desafíos','Cartas_torneos',
    'Donaciones_r','Donaciones_d',
    'Ranking','Ranking_p','Rango','Clan','ClanTag','Líder',
    'Iniciales','Prefijo','Celular','WSP(G)','Etiqueta',
    'WSP','RoyaleAPI','Mazo','Mazo2','CWStats','Render',
    'Fecha_ing','Fecha_lim','Vigencia','Inactividad(d)',
    'Alerta','Estado','Comentario','Vetado','Razón','Admin','Cat_disp',
    'Clanes_Admin'
  ];
  _migrarColumnaPrestamoEnHoja(ss.getSheetByName(CFG.SHEETS.DIRECTORIO), 'Directorio', headers);
  _migrarColumnaPrestamoEnHoja(ss.getSheetByName(CFG.SHEETS.ADMINISTRADORES), 'Administradores', headers);
}

// migrarAgregarUsuarioWsp(): 3-dic-2026 (pedido de la usuaria). Agrega la columna Usuario_Wsp (col. 30, al final) a Directorio e Inactivos. Es idempotente: si ya está, no hace nada. Correrla UNA vez justo después de subir el código de Base, antes de cualquier descarga o actualización. No mueve ni borra datos.
function migrarAgregarUsuarioWsp() {
  var ss = _getSs();
  var nombres = [CFG.SHEETS.DIRECTORIO, CFG.SHEETS.INACTIVOS];
  for (var i = 0; i < nombres.length; i++) {
    var sh = ss.getSheetByName(nombres[i]);
    if (!sh) { Logger.log('[Migración Usuario_Wsp] Hoja ' + nombres[i] + ' no encontrada, se omite.'); continue; }
    var ok = _asegurarColumnaUsuarioWsp_(sh);
    if (ok) sh.getRange(2, IC.USUARIO_WSP, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@');
    Logger.log('[Migración Usuario_Wsp] ' + nombres[i] + ': ' + (ok ? 'columna lista' : 'NO se pudo, revisa el encabezado de la col. ' + IC.USUARIO_WSP));
  }
}

// migrarQuitarCatDispClanesAdminDeDirectorio(): UNA vez (12/07/2026); Cat_disp y Clanes_Admin dejan Directorio (queda en 58 columnas). [→ Contexto_Base_Web.md §47B004]
function migrarQuitarCatDispClanesAdminDeDirectorio() { _ejecutarConLockManual_('migrarQuitarCatDispClanesAdminDeDirectorio', _migrarQuitarCatDispClanesAdminDeDirectorio_); } // H-048: con la marca de ejecución

function _migrarQuitarCatDispClanesAdminDeDirectorio_() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (!sh) { Logger.log('[Migración Cat_disp/Clanes_Admin] Directorio no encontrado.'); return; }

  var lastCol = sh.getLastColumn();
  if (lastCol < 59) {
    Logger.log('[Migración Cat_disp/Clanes_Admin] Directorio ya tiene ' + lastCol + ' columnas (<59), no hay nada que borrar.');
    return;
  }
  var h59 = String(sh.getRange(1, 59).getValue() || '').trim();
  var h60 = lastCol >= 60 ? String(sh.getRange(1, 60).getValue() || '').trim() : '';
  if (h59 !== 'Cat_disp') {
    Logger.log('[Migración Cat_disp/Clanes_Admin] ABORT: la columna 59 no dice "Cat_disp" (dice "' + h59 + '"). No se reconoce el layout esperado, no se borra nada.');
    return;
  }
  var numABorrar = (h60 === 'Clanes_Admin') ? 2 : 1;
  sh.deleteColumns(59, numABorrar);
  Logger.log('[Migración Cat_disp/Clanes_Admin] Directorio: ' + numABorrar + ' columna(s) borrada(s) desde la posición 59. Directorio ahora tiene ' + sh.getLastColumn() + ' columnas.');
}

// ----- Tema: Links -----
// 12/07/2026.

// migrarLinksQuitarJugador(): UNA vez (12/07/2026); borra la columna "Jugador" de Links si tiene el layout viejo (15 columnas). [→ Contexto_Base_Web.md §47B005]
function migrarLinksQuitarJugador() { _ejecutarConLockManual_('migrarLinksQuitarJugador', _migrarLinksQuitarJugador_); } // H-048: con la marca de ejecución

function _migrarLinksQuitarJugador_() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.LINKS);
  if (!sh) { Logger.log('[Migración Links] Hoja no encontrada.'); return; }

  var h4 = String(sh.getRange(1, 4).getValue() || '').trim();
  if (h4 !== 'Jugador') {
    Logger.log('[Migración Links] La columna 4 no dice "Jugador" (dice "' + h4 + '"), no hay nada que migrar.');
    return;
  }
  sh.deleteColumn(4);
  Logger.log('[Migración Links] Columna "Jugador" eliminada. Links ahora tiene ' + sh.getLastColumn() + ' columnas.');
}

// ----- Tema: Control -----
// Orden deducido del layout: 116 columnas sin Total/%/Prom, luego 16 fijas sin Ascenso, luego 17 fijas con Jugador (03-ago-2026).

// migrarControlColumnasExtra(): UNA vez; inserta en la hoja Control existente (116 columnas) las columnas nuevas Total/%/Prom sin perder datos. [→ Contexto_Base_Web.md §47B010]
function migrarControlColumnasExtra() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.CONTROL);
  if (!sh) { Logger.log('[Migración Control] Hoja no encontrada'); return; }

  // H-047: el layout viejo tiene exactamente 116 columnas con datos (16 fijas + 4 métricas x 25).
  if (sh.getLastColumn() !== 116) {
    Logger.log('[Migración Control] ABORT: la hoja no tiene exactamente 116 columnas; ' +
      'no parece tener el layout viejo esperado (4 métricas x 25 columnas). ' +
      'Si la hoja ya tiene el layout nuevo, no ejecutes esta función de nuevo.');
    return;
  }

  // Layout ANTES de la migración: COL_INICIO_GRID=17, 4 métricas x 25 columnas (Ataques 17-41, Puntaje 42-66, Acumulado 67-91, Barcos 92-116). [→ Contexto_Base_Web.md §47B011]

  // 1) Total y % de Ataques, a la derecha de la col 41 (Tsem5 de Ataques).
  sh.insertColumnsAfter(41, 2);

  // 2) Prom y % de Puntaje: el Tsem5 de Puntaje, que estaba en 66, ahora
  //    está en 68 (+2 por la inserción anterior).
  sh.insertColumnsAfter(68, 2);

  // 3) Total de Barcos: el Tsem5 de Barcos, que estaba en 116, ahora está
  //    en 120 (+4 por las dos inserciones anteriores).
  sh.insertColumnsAfter(120, 1);

  _pintarEncabezadosControl(sh);

  Logger.log('[Migración Control] Columnas insertadas (Ataques +2, Puntaje +2, ' +
    'Barcos +1) y encabezados repintados. Ejecuta updateControlSheet() para ' +
    'repoblar los valores de las columnas nuevas.');
}

// migrarControlColumnaAscenso(): UNA vez; inserta la columna "Ascenso" en la posición 17 de Control (layout de 16 columnas fijas) sin perder datos. [→ Contexto_Base_Web.md §47B012]
function migrarControlColumnaAscenso() { _ejecutarConLockManual_('migrarControlColumnaAscenso', _migrarControlColumnaAscenso_); } // H-048: con la marca de ejecución

function _migrarControlColumnaAscenso_() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.CONTROL);
  if (!sh) { Logger.log('[Migración Ascenso] Hoja Control no encontrada'); return; }

  var encabezadoCol16 = String(sh.getRange(3, 16).getValue() || '').trim();
  var encabezadoCol17 = String(sh.getRange(3, 17).getValue() || '').trim();
  if (encabezadoCol16 !== 'Ataques pendientes') {
    Logger.log('[Migración Ascenso] ABORT: la columna 16 no dice "Ataques pendientes" ' +
      '(dice "' + encabezadoCol16 + '"); la hoja no parece tener el layout de 16 ' +
      'columnas fijas esperado.');
    return;
  }
  if (encabezadoCol17 === 'Ascenso') {
    Logger.log('[Migración Ascenso] ABORT: la columna 17 ya dice "Ascenso"; ' +
      'esta migración ya se aplicó antes, no ejecutar de nuevo.');
    return;
  }

  sh.insertColumnsAfter(16, 1);
  _pintarEncabezadosControl(sh);

  Logger.log('[Migración Ascenso] Columna "Ascenso" insertada en la posición 17 y ' +
    'encabezados repintados. Ejecuta updateControlSheet() para repoblar sus valores.');
}

// migrarControlQuitarJugador(): UNA vez (03-ago-2026); borra la columna "Jugador" de Control con layout viejo (17 fijas); mismo patrón que migrarLinksQuitarJugador(). [→ Contexto_Base_Web.md §47B013]
function migrarControlQuitarJugador() { _ejecutarConLockManual_('migrarControlQuitarJugador', _migrarControlQuitarJugador_); } // H-048: con la marca de ejecución

function _migrarControlQuitarJugador_() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.CONTROL);
  if (!sh) { Logger.log('[Migración Control] Hoja Control no encontrada.'); return; }

  var h4 = String(sh.getRange(3, 4).getValue() || '').trim();
  if (h4 !== 'Jugador') {
    Logger.log('[Migración Control] La columna 4 (fila 3) no dice "Jugador" ' +
      '(dice "' + h4 + '"), no hay nada que migrar.');
    return;
  }

  sh.deleteColumn(4);
  _pintarEncabezadosControl(sh);

  var numJugadores = Math.max(0, sh.getLastRow() - 3);
  _aplicarFmtCondicionalControl(sh, numJugadores);

  Logger.log('[Migración Control] Columna "Jugador" eliminada, encabezados ' +
    'repintados y formato condicional reaplicado. Control ahora tiene ' +
    sh.getLastColumn() + ' columnas. No hace falta correr updateControlSheet() ' +
    'aparte — los datos y la cuadrícula ya quedaron corridos junto con la columna.');
}

// ----- Tema: Extra -----

// migrarPosicionCategoriaAscensosDescensosEnExtra(): UNA vez; corrige la posición de "Ascensos y descensos" en la columna Categoría de Extra (justo después de los torneos). [→ Contexto_Base_Web.md §47B016]
function migrarPosicionCategoriaAscensosDescensosEnExtra() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (!sh) { Logger.log('[Migración Extra] Hoja Extra no encontrada.'); return; }

  var COL_CATEGORIA = _colCategoriaExtra_(sh); // PF141 (21-oct-2026): antes fija en 12 (L = Rangos); ver 30_Mensajes.gs
  var categoria = 'Ascensos y descensos';
  var categoriaLower = categoria.toLowerCase();

  var lastRowSheet = sh.getLastRow();
  var valoresActuales = [];
  if (lastRowSheet >= 2) {
    var colVals = sh.getRange(2, COL_CATEGORIA, lastRowSheet - 1, 1).getValues();
    for (var k = 0; k < colVals.length; k++) {
      var vv = String(colVals[k][0] || '').trim();
      if (vv !== '') valoresActuales.push(vv);
    }
  }

  var posActual = -1;
  for (var i = 0; i < valoresActuales.length; i++) {
    if (valoresActuales[i].toLowerCase() === categoriaLower) { posActual = i; break; }
  }
  if (posActual === -1) {
    Logger.log('[Migración Extra] "Ascensos y descensos" no está en la columna L de Extra todavía. Nada que migrar (se agregará en su posición correcta la próxima vez que generarTodosMensajes() la encuentre).');
    return;
  }

  // Quitarla de su posición actual para calcular dónde debería ir SIN
  // contarse a sí misma como ancla (por si acaso).
  valoresActuales.splice(posActual, 1);

  var posDeseada = valoresActuales.length; // fallback: al final
  var anclas = CATEGORIAS_ANCLA_EXTRA[categoriaLower];
  if (anclas) {
    for (var ai = 0; ai < valoresActuales.length; ai++) {
      if (anclas.indexOf(valoresActuales[ai].toLowerCase()) >= 0) posDeseada = ai + 1;
    }
  }

  if (posDeseada === posActual) {
    Logger.log('[Migración Extra] "Ascensos y descensos" ya está en la posición correcta (justo después de los torneos). No se toca nada.');
    return;
  }

  valoresActuales.splice(posDeseada, 0, categoria);

  var nuevaColumna = valoresActuales.map(function (v) { return [v]; });
  sh.getRange(2, COL_CATEGORIA, nuevaColumna.length, 1).setValues(nuevaColumna);
  Logger.log('[Migración Extra] "Ascensos y descensos" movida de la posición ' + (posActual + 1) + ' a la ' + (posDeseada + 1) + ' (justo después de los torneos) en la columna L de Extra.');
}

// ----- Tema: Guerra -----
// 12-oct-2026.

// migrarAgregarCopasAGuerra(): UNA vez (12-oct-2026, pedido usuario: gráfica de copas en perfil y clan). Agrega la columna «Copas» (col. 21, GC.COPAS) a la hoja Guerra y al encabezado de Backup_Guerra.csv; las filas viejas quedan con la celda vacía (no hay historial anterior de copas). Idempotente. Ejecutar a mano justo después de subirBaseDesdeGithub(). OBSOLETA desde el 30-oct-2026 (§PF304): la hoja y el CSV ya tienen 23 columnas en el orden nuevo; hoy solo comprueba la estructura y no cambia datos. [→ Contexto_Base_Web.md §PF061]
function migrarAgregarCopasAGuerra() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.GUERRA);
  if (!sh) { Logger.log('[Migración Copas Guerra] Hoja Guerra no encontrada.'); return; }
  _asegurarColumnaCopasGuerra_(sh);
  Logger.log('[Migración Copas Guerra] Hoja Guerra con ' + sh.getMaxColumns() + ' columnas y encabezado «Copas» en la columna ' + GC.COPAS + '.');

  var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
  if (!csvText) { Logger.log('[Migración Copas Guerra] Backup_Guerra.csv no existe todavía; se creará con la columna en la próxima fusión.'); return; }
  var parsed = _parseCSV(csvText);
  if (!parsed || !parsed.length) return;
  if (parsed[0].length >= GUERRA_TOTAL_COLS) { Logger.log('[Migración Copas Guerra] Backup_Guerra.csv ya tiene ' + parsed[0].length + ' columnas; nada que hacer.'); return; }
  for (var i = 0; i < parsed.length; i++) {
    while (parsed[i].length < GUERRA_TOTAL_COLS) parsed[i].push(i === 0 ? 'Copas' : '');
  }
  _saveCSVToDrive('Backup_Guerra.csv', _encodeCSV(parsed));
  Logger.log('[Migración Copas Guerra] Backup_Guerra.csv actualizado a ' + GUERRA_TOTAL_COLS + ' columnas (' + (parsed.length - 1) + ' filas).');
}

// ----- Tema: Permisos de administradores (ejecutar UNA vez a mano; Corregir autor antes de abrir el panel de permisos) -----

// (Antes en 37_Web_API.gs)
// migrarFuncionCorregirAutorATodosLosAdmins(): UNA vez, antes de abrir el panel de permisos; agrega la Función 'Corregir autor' a todos los admins que ya tienen alguna Función. [→ Contexto_Base_Web.md §47B018]
function migrarFuncionCorregirAutorATodosLosAdmins() { _ejecutarConLockManual_('migrarFuncionCorregirAutorATodosLosAdmins', _migrarFuncionCorregirAutorATodosLosAdmins_); } // H-048: con la marca de ejecución

function _migrarFuncionCorregirAutorATodosLosAdmins_() {
  var hoja = _webPermisosLeerHoja();
  if (!hoja) { Logger.log('[Permisos] ' + WEB_PERMISOS_MSG_HOJA_NO_DISPONIBLE); return; }
  // FIX (24-sep-2026): ver docblock de _webPermisosLeerHoja() -- si los datos
  // vinieron del respaldo CSV (hoja.sh === null), esta migración manual no
  // tiene dónde escribir. Se aborta con un mensaje claro en vez de reventar
  // con un TypeError al llamar hoja.sh.getRange(...).
  if (hoja.origen !== 'sheet') {
    Logger.log('[Permisos] La hoja Administradores no está disponible en este momento (se está leyendo desde el respaldo). Reintenta esta migración más tarde.');
    return;
  }

  var rango = hoja.sh.getRange(2, AC.FUNCIONES, hoja.data.length, 1);
  var valores = rango.getValues();
  var agregadas = 0, yaLaTenian = 0, vacias = 0, sinNada = 0;

  for (var i = 0; i < valores.length; i++) {
    var actual = String(valores[i][0] || '').trim();
    if (!actual) { vacias++; continue; }
    if (actual === WEB_PERMISOS_SIN_NADA) { sinNada++; continue; }
    if (_webPermisosParsearLista(actual).indexOf(WEB_FUNCION_CORREGIR_AUTOR) !== -1) { yaLaTenian++; continue; }
    valores[i][0] = actual + ', ' + WEB_FUNCION_CORREGIR_AUTOR;
    agregadas++;
  }
  if (agregadas > 0) rango.setValues(valores);

  Logger.log('[Permisos] "' + WEB_FUNCION_CORREGIR_AUTOR + '" agregada en ' + agregadas + ' fila(s). ' +
    'Ya la tenían: ' + yaLaTenian + '. Celdas vacías (sin tocar): ' + vacias + '. En "' + WEB_PERMISOS_SIN_NADA + '" (sin tocar): ' + sinNada + '.');
}

// (Antes en 41_Web_ActualizarRoster.gs)
// migrarFuncionActualizarRosterATodosLosAdmins(): UNA vez; agrega 'Actualizar roster' a los admins con Función escrita; no toca '(ninguna)'; idempotente. [→ Contexto_Base_Web.md §47B019]
function migrarFuncionActualizarRosterATodosLosAdmins() { _ejecutarConLockManual_('migrarFuncionActualizarRosterATodosLosAdmins', _migrarFuncionActualizarRosterATodosLosAdmins_); } // H-048: con la marca de ejecución

function _migrarFuncionActualizarRosterATodosLosAdmins_() {
  var hoja = _webPermisosLeerHoja();
  if (!hoja) { Logger.log('[Permisos] ' + WEB_PERMISOS_MSG_HOJA_NO_DISPONIBLE); return; }
  if (hoja.origen !== 'sheet') {
    Logger.log('[Permisos] La hoja Administradores no esta disponible en este momento (se esta leyendo desde el respaldo). Reintenta mas tarde.');
    return;
  }

  var rango = hoja.sh.getRange(2, AC.FUNCIONES, hoja.data.length, 1);
  var valores = rango.getValues();
  var agregadas = 0, yaLaTenian = 0, vacias = 0, sinNada = 0;

  for (var i = 0; i < valores.length; i++) {
    var actual = String(valores[i][0] || '').trim();
    if (!actual) { vacias++; continue; }
    if (actual === WEB_PERMISOS_SIN_NADA) { sinNada++; continue; }
    if (_webPermisosParsearLista(actual).indexOf(WEB_FUNCION_ACTUALIZAR_ROSTER) !== -1) { yaLaTenian++; continue; }
    valores[i][0] = actual + ', ' + WEB_FUNCION_ACTUALIZAR_ROSTER;
    agregadas++;
  }
  if (agregadas > 0) rango.setValues(valores);

  Logger.log('[Permisos] "' + WEB_FUNCION_ACTUALIZAR_ROSTER + '" agregada en ' + agregadas + ' fila(s). Ya la tenian: ' + yaLaTenian +
    '. Celdas vacias (se llenan solas con la lista por defecto): ' + vacias + '. En "' + WEB_PERMISOS_SIN_NADA + '" (sin tocar): ' + sinNada + '.');
}

// ----- Notas históricas de las migraciones (con sus referencias al contexto) -----

// =============================================================================
// SECCIÓN 1: funciones manuales de mantenimiento (ejecutar a mano), reordenadas el 23-ago-2026; ninguna tiene _continuarX. [→ Contexto_Base_Web.md §47B003]
// =============================================================================

// =============================================================================
// SECCIÓN 1: funciones manuales (reordenado 23-ago-2026); sin _continuarX. [→ Contexto_Base_Web.md §47B009]
// =============================================================================

// _getOrdenMensajesCategoria(): FIX 19-ago-2026; orden de categorías EXCLUSIVO de generarTodosMensajes(), desde CFG.MENSAJES_ORDEN_CATEGORIAS (ya no de la hoja Extra). [→ Contexto_Base_Web.md §47B014]
// =============================================================================
// SECCIÓN 1: funciones manuales (reordenado 23-ago-2026); sin _continuarX. [→ Contexto_Base_Web.md §47B015]
// =============================================================================

// BAJA DEFINITIVA 14-sep-2026: se quitó migrarOrdenCategoriasTRequisitos() (migración ya ejecutada; operaba sobre T_Requisitos, dada de baja). [→ Contexto_Base_Web.md §47B017]

// ----- 1.3 Ids de eventos L_TT_S_SS_N_NN (PF286, 28-oct-2026): herramienta MANUAL y repetible, no es una migración de una sola vez -----

// migrarIdsEventoRevisar(): NO escribe nada. Deja en el registro qué ids cambiarían (viejo → nuevo), cuáles se renumerarían por choque y qué celdas de otras hojas los citan. Córrela primero. [→ Contexto_Base_Web.md §PF286]
function migrarIdsEventoRevisar() {
  _correrMigracionIdsEvento_('migrarIdsEventoRevisar', false);
}

// migrarIdsEvento(): reescribe los ids de T_Lista, S_Lista y CR_Lista al formato L_TT_S_SS_N_NN (temporada tomada de la columna Temporada de cada fila) y actualiza lo que los cita: T_Asistencia, S_Asistencia, T_Resoluciones,
// S_Lista!ID_2 y Extra (los cuatro *_Vigente_ID). Después rehace los respaldos CSV de las hojas protegidas. Es REPETIBLE: con los ids ya al día no cambia nada (y rehace los respaldos). La reenumeración de temporadas la corre sola como último paso (_migrarIdsEventoPaso_); a mano solo hace falta para ids que no pasaron por una reenumeración. [→ Contexto_Base_Web.md §PF286]
// Córrela con ninguna cadena en curso (el registro dice «Completada»). Los ids de un par de CR_Lista (A y D) conservan el mismo sufijo.
function migrarIdsEvento() {
  _correrMigracionIdsEvento_('migrarIdsEvento', true);
}

// ----- 1.4 Temporada de T_Lista según la fecha (29-oct-2026): herramienta MANUAL y repetible -----
// Orden: 1) corregirTemporadaTListaRevisar(): NO escribe nada; deja en el registro, fila por fila, la temporada actual y la que corresponde a la fecha.
// 2) corregirTemporadaTLista(): escribe SOLO la columna Temporada de T_Lista (y la ficha «T<n>_S<m>» de Semanas cuando ella y Temporada repetían el mismo valor equivocado) y rehace Backup_T_Lista.csv.
// 3) migrarIdsEventoRevisar() y migrarIdsEvento(): rehacen los ids con la temporada corregida y reescriben sus citas. NO cambia la semana ni el número del id (los avisos del registro dicen dónde la semana del id no coincide con la de la fecha).
// Seguridad: se niega a escribir si la referencia de temporadas del proyecto (CFG_REF_ACTIVO) no da T21 para el 04/05/2026 (mayo = 21 … octubre = 26). Los ids de S_Lista y CR_Lista no se tocan aquí.
function corregirTemporadaTListaRevisar() {
  _correrCorregirTemporadaTLista_('corregirTemporadaTListaRevisar', false);
}

function corregirTemporadaTLista() {
  _correrCorregirTemporadaTLista_('corregirTemporadaTLista', true);
}

// forzarSemanaIdEvento(id, semana): ORDEN DE UN SOLO USO para que migrarIdsEvento() ponga a ese evento otra semana en su id (por ejemplo forzarSemanaIdEvento('T_22_S_02_N_01', 3)). Solo guarda la orden en la propiedad
// IDS_EVENTO_SEMANA_FORZADA (no escribe hojas); migrarIdsEventoRevisar() la muestra, migrarIdsEvento() la aplica junto con las citas y la borra al terminar sin errores. El id va como está en la hoja AHORA. [→ Contexto_Base_Web.md §PF286]
function forzarSemanaIdEvento(id, semana) {
  var texto = String(id || '').trim();
  var p = _idEventoParsear_(texto);
  var sem = Math.floor(Number(semana));
  if (!p) { Logger.log('[Ids evento] forzarSemanaIdEvento(): «' + texto + '» no es un id de evento; no se guardó nada.'); return; }
  if (!isFinite(sem) || sem < 1 || sem > 6) { Logger.log('[Ids evento] forzarSemanaIdEvento(): la semana debe ser de 1 a 6 (llegó «' + semana + '»); no se guardó nada.'); return; }
  var actual = _leerSemanasForzadasIdEvento_();
  actual[texto] = sem;
  PropertiesService.getScriptProperties().setProperty(SEMANAS_FORZADAS_PROP_, JSON.stringify(actual));
  Logger.log('[Ids evento] Orden guardada: el id ' + texto + ' pasará a la semana ' + sem + '. Corre migrarIdsEventoRevisar() para verla y migrarIdsEvento() para aplicarla.');
}

// ----- 1.5 T_Asistencia alineada con T_Lista (29-oct-2026): herramienta MANUAL y repetible -----
// alinearTAsistenciaConTListaRevisar(): NO escribe nada; por cada torneo (id) deja en el registro cuántas filas de T_Asistencia tienen otra Temporada o otra Fecha que la de su fila de T_Lista.
// alinearTAsistenciaConTLista(): escribe SOLO las columnas Temporada y Fecha de T_Asistencia (el id sirve de llave y no se toca) y rehace Backup_T_Asistencia.csv. Se corre DESPUÉS de corregirTemporadaTLista() y migrarIdsEvento().
// Los ids que no están en T_Lista (o están repetidos) no se tocan y se avisan. [→ Contexto_Base_Web.md §PF286]
function alinearTAsistenciaConTListaRevisar() {
  _correrAlinearTAsistencia_('alinearTAsistenciaConTListaRevisar', false);
}

function alinearTAsistenciaConTLista() {
  _correrAlinearTAsistencia_('alinearTAsistenciaConTLista', true);
}

// ----- 1.6 Todas las listas y asistencias (29-oct-2026): lo mismo que 1.4 y 1.5, sobre T_Lista, S_Lista, CR_Lista y sus asistencias; son las que usa la reenumeración -----
// corregirTemporadaListasPorFechaRevisar() / corregirTemporadaListasPorFecha(): Temporada (y ficha de Semanas) de T_Lista, S_Lista y CR_Lista según la fecha de cada fila. Corre antes migrarIdsEvento().
// alinearAsistenciasConListasRevisar() / alinearAsistenciasConListas(): Temporada y Fecha de T_Asistencia y S_Asistencia según su torneo o sorteo (el id es la llave). Corre después de migrarIdsEvento(). [→ Contexto_Base_Web.md §PF286]
function corregirTemporadaListasPorFechaRevisar() {
  _correrHerramientaTemporada_('corregirTemporadaListasPorFechaRevisar', false, function (aplicar) { return _corregirTemporadaListas_(aplicar, false); });
}

function corregirTemporadaListasPorFecha() {
  _correrHerramientaTemporada_('corregirTemporadaListasPorFecha', true, function (aplicar) { return _corregirTemporadaListas_(aplicar, false); });
}

function alinearAsistenciasConListasRevisar() {
  _correrHerramientaTemporada_('alinearAsistenciasConListasRevisar', false, _alinearAsistencias_);
}

function alinearAsistenciasConListas() {
  _correrHerramientaTemporada_('alinearAsistenciasConListas', true, _alinearAsistencias_);
}

// ----- 1.7 Fecha, Hora y fichas de Semanas limpias en T_Lista, S_Lista y CR_Lista (29-oct-2026): herramienta MANUAL y repetible -----
// normalizarFechaHoraListasRevisar(): NO escribe nada; lista las celdas que cambiarían. normalizarFechaHoraListas(): escribe SOLO esas celdas (una por una, nunca columnas enteras) y rehace los respaldos de las listas que cambió.
// Qué corrige: (1) Hora que trae una fecha completa (p. ej. «18/10/2026 21:00:00») → solo la hora, como las demás filas; (2) Fecha que trae hora → solo el día; (3) fichas «T<n>_S<m>» de Semanas en desorden (T26_S2,T26_S1) → en orden ascendente.
// No toca ids, temporadas ni semanas de los ids. [→ Contexto_Base_Web.md §PF286]
function normalizarFechaHoraListasRevisar() {
  _correrHerramientaTemporada_('normalizarFechaHoraListasRevisar', false, _normalizarFechaHoraListas_);
}

function normalizarFechaHoraListas() {
  _correrHerramientaTemporada_('normalizarFechaHoraListas', true, _normalizarFechaHoraListas_);
}

// ----- 1.8 Numeración de lo grupal alineada con la vigente (1-nov-2026): herramienta MANUAL y repetible -----
// alinearNumeracionGrupalRevisar(): NO escribe nada; lee HistorialGuerra_Grupal.csv (CSV/Tampermonkey) y los «Grupal - <clan>.json» (JSON/RoyaleAPI/Grupal) y deja en el registro cuántas filas o semanas tienen otra numeración,
// cuántas se juntarían y cuántos valores distintos irían a revisión. Córrela primero: también sirve para contrastar la copia viva de Drive.
// alinearNumeracionGrupal(): pone en cada fila o semana TemporadaInterna = TemporadaRoyaleAPI - offset vigente (la temporada de RoyaleAPI no cambia con la reenumeración, así que no suma ni resta meses y NO duplica nada si se corre dos veces).
// Si dos filas o semanas quedan iguales las junta (gana la que ya tenía la numeración vigente) y un valor distinto no se pierde: va a Revision_Guerra.csv (Pendiente). Lo que no trae TemporadaRoyaleAPI no se toca.
// Cuándo: después de una reenumeración, para dejar al día lo grupal que esa reenumeración no alcanzó, y ANTES de reconstruirJsonGrupalDesdeIndividuales() (proyecto Base, 20_HistorialGuerraJugador.gs). [→ Contexto_Base_Web.md §PF323]
function alinearNumeracionGrupalRevisar() {
  _correrHerramientaTemporada_('alinearNumeracionGrupalRevisar', false, _alinearNumeracionGrupal_);
}

function alinearNumeracionGrupal() {
  _correrHerramientaTemporada_('alinearNumeracionGrupal', true, _alinearNumeracionGrupal_);
}

// ----- 1.9 Clan vetado de la hoja Clan a la hoja Conflictos (5-nov-2026, pedido de la usuaria): herramienta MANUAL y repetible -----
// moverClanVetadoAConflictos(): el clan vetado de siempre (CFG.VETADO_TAG, NARANJA x) estaba como una fila «Vetado» de la hoja Clan, mientras que los clanes que se vetan desde la web («Buscar clan», §PF368) van a Conflictos. Esto los deja guardados igual: agrega NARANJA x a Conflictos (con el nombre que tenía en Clan) y quita su fila de la hoja Clan y de Backup_Clan.csv.
// Primero escribe en Conflictos y solo después borra de Clan: si algo falla en el primer paso, la hoja Clan queda intacta. Se puede correr otra vez sin duplicar nada. Con la fila fuera de Clan, la web, el bot y los mensajes ya no ven NARANJA x como clan de la Familia ni como «Vetado» de la hoja Clan; NARANJA x sigue en CFG.CLAN_TAGS y se detecta por su Tag como antes. [→ Contexto_Base_Web.md §PF369]
function moverClanVetadoAConflictos() {
  // §PF764 (H-031): agrega a Conflictos y borra de Clan; con la marca de ejecución no se cruza con otras cadenas.
  _ejecutarConLockManual_('moverClanVetadoAConflictos', _moverClanVetadoAConflictosImpl_);
}

function _moverClanVetadoAConflictosImpl_() {
  var ss = _getSs();
  var tagVet = cleanTag(CFG.VETADO_TAG);
  if (!tagVet) { Logger.log('[ClanVetado] CFG.VETADO_TAG está vacío: no hay nada que mover.'); return; }

  var shClan = ss.getSheetByName(CFG.SHEETS.CLAN);
  var filaClan = 0, nombre = '';
  if (shClan && shClan.getLastRow() >= 2) {
    var datos = shClan.getRange(2, 1, shClan.getLastRow() - 1, CC.CONDICION).getValues();
    for (var i = 0; i < datos.length; i++) {
      if (cleanTag(datos[i][CC.CLAN_TAG - 1]) === tagVet) { filaClan = i + 2; nombre = String(datos[i][CC.NOMBRE - 1] || '').trim(); break; }
    }
  }

  var shConf = ss.getSheetByName(CFG.SHEETS.CONFLICTOS);
  if (!shConf) { _setupConflictos(ss); shConf = ss.getSheetByName(CFG.SHEETS.CONFLICTOS); }
  if (!shConf) { Logger.log('[ClanVetado] No se pudo abrir la hoja Conflictos. No se tocó la hoja Clan.'); return; }

  var yaEnConflictos = false;
  var ultimaConf = shConf.getLastRow();
  if (ultimaConf >= 2) {
    var tagsConf = shConf.getRange(2, CFC.TAG, ultimaConf - 1, 1).getValues();
    for (var c = 0; c < tagsConf.length; c++) { if (cleanTag(tagsConf[c][0]) === tagVet) { yaEnConflictos = true; break; } }
  }
  if (!yaEnConflictos) {
    var fecha = Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy');
    shConf.appendRow(['#' + tagVet, nombre || 'NARANJA x', 'Clan vetado (pasado desde la hoja Clan el ' + fecha + ')']);
    try { applyBorderCenter(shConf.getRange(shConf.getLastRow(), 1, 1, CFC_TOTAL_COLS)); } catch (eFmt) { Logger.log('[ClanVetado] No se pudo dar formato a la fila de Conflictos: ' + eFmt.message); }
    Logger.log('[ClanVetado] #' + tagVet + ' agregado a Conflictos.');
  } else {
    Logger.log('[ClanVetado] #' + tagVet + ' ya estaba en Conflictos: no se duplica.');
  }

  if (!filaClan) { Logger.log('[ClanVetado] La hoja Clan ya no tiene la fila de #' + tagVet + '. Nada que quitar.'); return; }
  if (cleanTag(shClan.getRange(filaClan, CC.CLAN_TAG).getValue()) !== tagVet) { Logger.log('[ClanVetado] La fila ' + filaClan + ' de la hoja Clan cambió mientras se corría. No se borró nada; vuelve a correrla.'); return; }
  shClan.deleteRow(filaClan);
  syncClanCSV();
  Logger.log('[ClanVetado] Fila ' + filaClan + ' (#' + tagVet + ') quitada de la hoja Clan y de Backup_Clan.csv.');
}

// =============================================================================
// PARTE 2 — FUNCIONES QUE NO SE EJECUTAN A MANO (las llaman las anteriores o el activador)
// =============================================================================

// ----- 2.1 Reenumeración de temporadas: motor, ayudas del detector y pasos -----

// ----- Motor: arranque con fecha y continuación por tandas -----

// runReenumerarTemporadas(nuevaFechaRefStr): punto de entrada MANUAL (YYYY-MM-DD); reusa el motor de tandas de _ejecutarPorTandas(). [→ Contexto_Base_Web.md §47B021]
function runReenumerarTemporadas(nuevaFechaRefStr) {
  // PF258 (25-oct-2026): validar ANTES de tomar el lock. Desde el editor de Apps Script no se pueden pasar argumentos: la función llegaba con
  // nuevaFechaRefStr undefined, guardaba REENUM_DELTA_MESES = «NaN» y fallaba en setProperty dejando el lock tomado. Desde el editor, usar iniciarReenumerarTemporadas().
  var textoFecha = String(nuevaFechaRefStr === undefined || nuevaFechaRefStr === null ? '' : nuevaFechaRefStr).trim();
  var mFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(textoFecha);
  var fechaValida = mFecha && new Date(Number(mFecha[1]), Number(mFecha[2]) - 1, Number(mFecha[3])).getMonth() === Number(mFecha[2]) - 1;
  if (!fechaValida) {
    Logger.log('[Reenumeración] NO se inició: falta la fecha Ref nueva o no tiene el formato AAAA-MM-DD (recibido: «' + textoFecha + '»). Desde el editor de Apps Script no se pueden pasar argumentos: escribe la fecha dentro de iniciarReenumerarTemporadas() y corre esa función. No se guardó ni se cambió nada.');
    return;
  }
  nuevaFechaRefStr = textoFecha;
  var pasoPendiente = PropertiesService.getScriptProperties().getProperty('REENUM_PASO');
  if (_reenumeracionEnCurso_()) { // 14-nov-2026: también la bandera REENUM_BLOQUEO, por si REENUM_PASO se perdió
    Logger.log('[Reenumeración] NO se inició: hay una reenumeración sin terminar (REENUM_PASO = ' + pasoPendiente + ', REENUM_BLOQUEO = ' + PropertiesService.getScriptProperties().getProperty('REENUM_BLOQUEO') + '). Empezar de nuevo sumaría el delta otra vez en los pasos ya hechos. Usa reanudarReenumerarTemporadas().');
    return;
  }
  if (_reenumClanesExternosPendiente_()) { // 22-nov-2026: otra reenumeración sumaría otro delta encima de archivos que aún tienen la numeración de antes
    Logger.log('[Reenumeración] NO se inició: quedaron archivos de Clanes_Externos aplazados de la reenumeración anterior. Termínalos primero con reenumerarClanesExternosPendientes().');
    return;
  }
  if (!_adquirirLockEjecucion('runReenumerarTemporadas')) return;

  var refVieja = CFG.REF_DEFAULT; // getter, ya resuelve el valor activo
  var p = String(nuevaFechaRefStr).split('-');
  var refNueva = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));

  var deltaMeses = (refVieja.getFullYear() * 12 + refVieja.getMonth())
                  - (refNueva.getFullYear() * 12 + refNueva.getMonth());

  if (deltaMeses === 0) {
    Logger.log('[Reenumeración] La nueva fecha Ref no cambia el mes efectivo respecto a la actual. No se hace nada.');
    _liberarLockEjecucion();
    return;
  }

  var props = PropertiesService.getScriptProperties();
  props.setProperty('REENUM_DELTA_MESES', String(deltaMeses));
  props.setProperty('REENUM_NUEVA_REF', nuevaFechaRefStr);
  props.setProperty('REENUM_OFFSET_VIEJO', String(_getTemporadaOffsetRoyaleApi()));
  props.setProperty('REENUM_PASO', '0');
  props.setProperty('REENUM_BLOQUEO', '1'); // 14-nov-2026: segunda guarda, independiente de REENUM_PASO; solo se borra al terminar completa
  props.setProperty('REENUM_RUN_ID', String(Date.now())); // PF257: marca de esta corrida dentro de los JSON de HistorialGuerra (evita sumar dos veces)
  props.deleteProperty('REENUM_HG_IDX');
  props.deleteProperty('REENUM_INF_IDX'); // PF258: índice del paso de informes
  props.deleteProperty('REENUM_JSON_IDX'); // PF260: índice del paso de nombres de JSON
  Object.keys(props.getProperties()).forEach(function (k) { if (k.indexOf('REENUM_TOK_') === 0) props.deleteProperty(k); }); // PF268: marcas del paso de fichas «Semanas»
  try { _descartarAvanceIndiceClanes_(); } catch (eIdx) { Logger.log('[Reenumeración] AVISO: no se pudo descartar el avance del índice de clanes externos (' + (eIdx.message || eIdx) + '). Borra a mano Indice_Clanes_Externos_Parcial.json de la carpeta Otros antes de que corra el índice.'); } // §PF286 punto 43: su avance guarda numeración vieja

  Logger.log('[Reenumeración] Ref vieja: ' + refVieja.toDateString() +
             ' | Ref nueva: ' + refNueva.toDateString() +
             ' | deltaMeses: ' + deltaMeses +
             ' (se sumará a toda Temporada guardada; offset RoyaleAPI se ajustará en -' + deltaMeses + ').');

  _continuarRunReenumerarTemporadas();
}

// _continuarRunReenumerarTemporadas(): entrada de runReenumerarTemporadas() y del trigger de continuación; no llamar para iniciar una corrida nueva (no adquiere el lock). [→ Contexto_Base_Web.md §47B027]
function _continuarRunReenumerarTemporadas() {
  var paso = parseInt(PropertiesService.getScriptProperties().getProperty('REENUM_PASO') || '0', 10);
  Logger.log(paso === 0 ? '[Reenumeración] INICIO' : '[Reenumeración] CONTINÚA desde el paso ' + (paso + 1) + '/' + PASOS_REENUMERAR_TEMPORADAS.length);
  try {
    var completo = _ejecutarPorTandas('REENUM', PASOS_REENUMERAR_TEMPORADAS, CFG.REENUM_TANDA_PRESUPUESTO_MS, '_continuarRunReenumerarTemporadas', NOMBRES_PASOS_REENUMERAR_TEMPORADAS);
    if (completo) {
      PropertiesService.getScriptProperties().deleteProperty('REENUM_DELTA_MESES');
      PropertiesService.getScriptProperties().deleteProperty('REENUM_NUEVA_REF');
      PropertiesService.getScriptProperties().deleteProperty('REENUM_OFFSET_VIEJO');
      try { _descartarAvanceIndiceClanes_(); } catch (eIdx2) { /* solo es limpieza: una pasada del índice que estuviera en vuelo al iniciar pudo dejar su avance */ } // §PF286 punto 43
      PropertiesService.getScriptProperties().deleteProperty('REENUM_BLOQUEO'); // 14-nov-2026: recién aquí se levanta la segunda guarda
      _liberarLockEjecucion();
      Logger.log('[Reenumeración] FIN — completa.');
    }
    // Si no está completo, el lock NO se libera: _ejecutarPorTandas ya
    // refrescó su timestamp y programó la continuación automática.
  } catch (e) {
    // PF258 (25-oct-2026): REENUM_PASO NO se borra. Antes se borraba y un nuevo inicio empezaba en el paso 0, sumando otra vez el delta en los pasos que ya habían terminado.
    // Queda el índice del paso que falló (los anteriores terminaron). Para seguir: reanudarReenumerarTemporadas(). No correr iniciarReenumerarTemporadas() de nuevo.
    var pasoFallido = PropertiesService.getScriptProperties().getProperty('REENUM_PASO');
    _borrarTriggersDeContinuacion('_continuarRunReenumerarTemporadas');
    _liberarLockEjecucion();
    var numFallido = isNaN(parseInt(pasoFallido, 10)) ? pasoFallido : (parseInt(pasoFallido, 10) + 1); // PF274: el registro muestra el número (índice + 1); REENUM_PASO guarda el índice
    Logger.log('[Reenumeración] ERROR en el paso ' + numFallido + ': ' + e.message + ' — lock liberado. Los pasos anteriores ya escribieron su parte; el paso ' + numFallido + ' puede haber escrito algo si hace varias escrituras. Corrige la causa y corre reanudarReenumerarTemporadas() (NO vuelvas a iniciar: sumaría el delta de nuevo).');
    throw e;
  }
}

// ----- Ayudas del detector de temporada -----
// PUNTO 2 (Consolidado_Cambios_Pendientes_Guerra.md): detección automática SOLO SUGERENCIA de la temporada más antigua con presencia Terna; nunca dispara la reenumeración. [→ Contexto_Base_Web.md §47B022]

// _primerLunesDelMesEfectivoDe_(fecha): PF285 (27-oct-2026); primer lunes del mes Supercell al que pertenece una fecha real (si cae antes del primer lunes de su mes, cuenta como el mes anterior; mismo criterio que _fechaATemporadaSemana()). Es la fecha Ref que deja esa fecha dentro de la T1.
function _primerLunesDelMesEfectivoDe_(fecha) {
  var anio = fecha.getFullYear();
  var mes = fecha.getMonth();
  if (fecha < primerLunesDelMes(anio, mes)) {
    mes--;
    if (mes < 0) { mes = 11; anio--; }
  }
  return primerLunesDelMes(anio, mes);
}

// _etiquetaMesTemporada_(d): PF285; id de temporada Supercell ('AAAA-MM', un mes por temporada) de una fecha Ref, sin pasar por la zona horaria.
function _etiquetaMesTemporada_(d) {
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
}

// _variacionTemporadas_(fechaRefNueva): PF285; compara la T1 actual, la T1 sugerida y la temporada actual (la de hoy). Solo calcula, no escribe nada.
// deltaMeses > 0: la sugerida es más antigua (hay que reenumerar); 0: es la misma; < 0: es más reciente (no hace falta). El Id de RoyaleAPI de una semana no cambia al reenumerar: cambian Ref y offset a la vez.
function _variacionTemporadas_(fechaRefNueva) {
  var ref = CFG.REF_DEFAULT;
  var offset = _getTemporadaOffsetRoyaleApi();
  var refNueva = _primerLunesDelMesEfectivoDe_(fechaRefNueva);
  var deltaMeses = (ref.getFullYear() * 12 + ref.getMonth()) - (refNueva.getFullYear() * 12 + refNueva.getMonth());
  var mesHoy = _calcularMesEfectivoRealDeHoy();
  var tHoy = calcTemporadaDesdeMesEfectivo(ref, mesHoy);
  return {
    refNueva: refNueva,
    deltaMeses: deltaMeses,
    t1ActualMes: _etiquetaMesTemporada_(ref),
    t1ActualRoyale: 1 + offset,
    t1SugeridaMes: _etiquetaMesTemporada_(refNueva),
    t1SugeridaRoyale: 1 + offset - deltaMeses,
    mesHoy: mesHoy.anio + '-' + ('0' + (mesHoy.mes + 1)).slice(-2),
    tHoyAntes: tHoy,
    tHoyDespues: tHoy + deltaMeses,
    hoyRoyale: tHoy + offset
  };
}

// _textoVariacionTemporadas_(v): PF285; frase para el registro con la variación de la T1 actual, la T1 sugerida y la temporada actual (v sale de _variacionTemporadas_()).
function _textoVariacionTemporadas_(v) {
  var n = Math.abs(v.deltaMeses);
  var plural = (n === 1) ? 'temporada' : 'temporadas';
  var comparacion;
  if (v.deltaMeses === 0) {
    comparacion = 'La temporada detectada es la MISMA que la T1 actual: 0 temporadas de diferencia, no hay nada que reenumerar.';
  } else if (v.deltaMeses > 0) {
    comparacion = 'La temporada detectada es ' + n + ' ' + plural + ' MÁS ANTIGUA que la T1 actual: se suman ' + n + ' a toda Temporada guardada.';
  } else {
    comparacion = 'La temporada detectada es ' + n + ' ' + plural + ' MÁS RECIENTE que la T1 actual: la T1 actual ya la cubre, no hace falta reenumerar.';
  }
  var actual = 'Temporada actual (Supercell ' + v.mesHoy + ', RoyaleAPI ' + v.hoyRoyale + '): hoy es T' + v.tHoyAntes +
    (v.deltaMeses > 0 ? ' y pasaría a ser T' + v.tHoyDespues : ' y seguiría siendo T' + v.tHoyAntes) + '.';
  var relacion = (v.deltaMeses > 0 && v.tHoyDespues === 1)
    ? ' La temporada detectada es también la temporada actual.'
    : (v.deltaMeses > 0 ? ' La temporada actual quedaría a ' + (v.tHoyDespues - 1) + ' ' + ((v.tHoyDespues - 1) === 1 ? 'temporada' : 'temporadas') + ' de la nueva T1.' : '');
  return 'VARIACIÓN: T1 actual = Supercell ' + v.t1ActualMes + ' (RoyaleAPI ' + v.t1ActualRoyale + '); T1 sugerida = Supercell ' + v.t1SugeridaMes + ' (RoyaleAPI ' + v.t1SugeridaRoyale + '). ' +
    comparacion + ' ' + actual + relacion;
}

// _evidenciaMasAntiguaTernaEnBackupGuerra_(nombresTerna): fuente 1 de la detección, con la evidencia para comprobarla (PF286 punto 41). Devuelve null si no hay fila Terna, o
// { fecha, fila: {fecha, tag, nombre, clan, clanTag, temporada, semana, origen}, jugadores: [hasta 5 {tag, nombre, clan, clanTag}] de ese mismo día, filasEnEsaFecha, jugadoresEnEsaFecha,
// filasConTagTerna, filasSinClanTag, porTag: la fila más antigua cuyo ClanTag (no el nombre) es de CFG.TERNA_TAGS, o null }. La decisión sigue siendo por nombre de clan (como antes); porTag sirve para comprobarla. Solo lee.
function _evidenciaMasAntiguaTernaEnBackupGuerra_(nombresTerna) {
  var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
  if (!csvText) return null;
  var parsed = _parseCSV(csvText);
  if (!parsed || parsed.length < 2) return null;

  var nombresSet = {};
  for (var n = 0; n < nombresTerna.length; n++) {
    nombresSet[String(nombresTerna[n]).trim().toLowerCase()] = true;
  }
  var ternaTags = {};
  for (var t = 0; t < CFG.TERNA_TAGS.length; t++) ternaTags[_normalizarClanTagCorreccion(CFG.TERNA_TAGS[t])] = true;
  var tz = Session.getScriptTimeZone() || 'GMT-5';

  function infoDe(fila, fecha) {
    return {
      fecha: fecha, tag: String(fila[GC.TAG - 1] || '').trim(), nombre: String(fila[GC.NOMBRE - 1] || '').trim(),
      clan: String(fila[GC.CLAN - 1] || '').trim(), clanTag: _normalizarClanTagCorreccion(fila[GC.CLAN_TAG - 1]),
      temporada: fila[GC.TEMPORADA - 1], semana: fila[GC.SEMANA - 1], origen: String(fila[GC.ORIGEN - 1] || '').trim()
    };
  }
  var masAntigua = null, porTag = null;
  for (var i = 1; i < parsed.length; i++) {
    var fila = parsed[i];
    var fechaObj = _comoFechaComparable(fila[GC.FECHA - 1]);
    if (!fechaObj) continue;
    var clanTagFila = _normalizarClanTagCorreccion(fila[GC.CLAN_TAG - 1]);
    if (clanTagFila && ternaTags[clanTagFila] && (!porTag || fechaObj < porTag.fecha)) porTag = infoDe(fila, fechaObj);
    var clanFila = String(fila[GC.CLAN - 1] || '').trim().toLowerCase();
    if (!clanFila || !nombresSet[clanFila]) continue;
    if (!masAntigua || fechaObj < masAntigua.fecha) masAntigua = infoDe(fila, fechaObj);
  }
  if (!masAntigua) return null;

  var diaClave = Utilities.formatDate(masAntigua.fecha, tz, 'yyyy-MM-dd');
  var vistos = {}, jugadores = [], filasEnEsaFecha = 0, conTagTerna = 0, sinClanTag = 0;
  for (var j = 1; j < parsed.length; j++) {
    var f = parsed[j];
    var fo = _comoFechaComparable(f[GC.FECHA - 1]);
    if (!fo || Utilities.formatDate(fo, tz, 'yyyy-MM-dd') !== diaClave) continue;
    var cn = String(f[GC.CLAN - 1] || '').trim().toLowerCase();
    if (!cn || !nombresSet[cn]) continue;
    filasEnEsaFecha++;
    var ct = _normalizarClanTagCorreccion(f[GC.CLAN_TAG - 1]);
    if (!ct) sinClanTag++; else if (ternaTags[ct]) conTagTerna++;
    var tg = String(f[GC.TAG - 1] || '').trim();
    if (tg && !vistos[tg]) { vistos[tg] = true; if (jugadores.length < 5) jugadores.push(infoDe(f, fo)); }
  }
  return { fecha: masAntigua.fecha, fila: masAntigua, jugadores: jugadores, filasEnEsaFecha: filasEnEsaFecha, jugadoresEnEsaFecha: Object.keys(vistos).length,
           filasConTagTerna: conTagTerna, filasSinClanTag: sinClanTag, porTag: porTag };
}

// _buscarFechaMasAntiguaTernaEnBackupGuerra(nombresTerna): fuente 1 de la detección; devuelve Date o null. Usa _evidenciaMasAntiguaTernaEnBackupGuerra_(). [→ Contexto_Base_Web.md §47B024]
function _buscarFechaMasAntiguaTernaEnBackupGuerra(nombresTerna) {
  var ev = _evidenciaMasAntiguaTernaEnBackupGuerra_(nombresTerna);
  return ev ? ev.fecha : null;
}

// _evidenciaMasAntiguaTernaEnNuevos_(nombresTerna): fuente 2 de la detección, con evidencia (PF286 punto 41); recorre los bloques de fecha de la hoja Nuevos. Devuelve null o
// { fecha, columna, jugadores: [hasta 5 {tag, nombre, clan}] de ese bloque con clan Terna, totalEnBloque }. Aquí solo hay el NOMBRE del clan (el bloque no guarda su tag). Solo lee.
function _evidenciaMasAntiguaTernaEnNuevos_(nombresTerna) {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.NUEVOS);
  if (!sh) return null;

  var lastRow = sh.getLastRow();
  if (lastRow < NUEVOS_FILA_DATOS_INICIO) return null;

  var nombresSet = {};
  for (var n = 0; n < nombresTerna.length; n++) {
    nombresSet[String(nombresTerna[n]).trim().toLowerCase()] = true;
  }

  var bloques = _leerBloquesFechaNuevos(sh);
  var numFilasDatos = lastRow - NUEVOS_FILA_DATOS_INICIO + 1;
  var mejor = null;

  for (var b = 0; b < bloques.length; b++) {
    var bloque = bloques[b];
    if (!bloque.date) continue; // bloque sin fecha asignada todavía
    if (mejor && bloque.date >= mejor.fecha) continue;

    var valoresClan = sh.getRange(NUEVOS_FILA_DATOS_INICIO, bloque.col, numFilasDatos, 1).getValues();
    var filasTerna = [];
    for (var r = 0; r < valoresClan.length; r++) {
      var clanTxt = String(valoresClan[r][0] || '').trim().toLowerCase();
      if (clanTxt && nombresSet[clanTxt]) filasTerna.push({ idx: r, clan: String(valoresClan[r][0]).trim() });
    }
    if (filasTerna.length) mejor = { fecha: bloque.date, columna: bloque.col, filasTerna: filasTerna };
  }
  if (!mejor) return null;

  var tags = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.TAG, numFilasDatos, 1).getValues();
  var nombres = sh.getRange(NUEVOS_FILA_DATOS_INICIO, NC.NOMBRE, numFilasDatos, 1).getValues();
  var jugadores = [];
  for (var k = 0; k < mejor.filasTerna.length && jugadores.length < 5; k++) {
    var ix = mejor.filasTerna[k].idx;
    var tg = String(tags[ix][0] || '').trim();
    if (!tg) continue;
    jugadores.push({ tag: tg, nombre: String(nombres[ix][0] || '').trim(), clan: mejor.filasTerna[k].clan });
  }
  return { fecha: mejor.fecha, columna: mejor.columna, jugadores: jugadores, totalEnBloque: mejor.filasTerna.length };
}

// _buscarFechaMasAntiguaTernaEnNuevos(nombresTerna): fuente 2 de la detección; recorre los bloques de fecha de la hoja Nuevos. Usa _evidenciaMasAntiguaTernaEnNuevos_(). [→ Contexto_Base_Web.md §47B025]
function _buscarFechaMasAntiguaTernaEnNuevos(nombresTerna) {
  var ev = _evidenciaMasAntiguaTernaEnNuevos_(nombresTerna);
  return ev ? ev.fecha : null;
}

// _buscarSemanaMasAntiguaTernaEnCorreccionesGuerra_(): §PF259 (25-oct-2026); semana más antigua de Correcciones_Guerra.csv con un clan Terna CONFIRMADO. Devuelve { temporada, semana, clanTag, via, fecha, filasTerna, perfilesSinClan } o null.
// Cuenta (1) una fila con ClanTag de CFG.TERNA_TAGS (Log o Analytics) y (2) la fila del perfil de RoyaleAPI (sin ClanTag) cuyo «Clan RoyaleAPI» es de CFG.TERNA_TAGS (via = 'perfil'): es el caso de las semanas
// anteriores al sistema, que solo se conocen por el perfil del jugador. NO cuenta la fila de perfil de un clan externo ni la de perfil sin clan conocido (se informa en perfilesSinClan). «fecha» = lunes de esa semana (primer lunes de la
// temporada + (semana - 1) * 7). Compara por (temporada, semana) propias, que son las que usa el overlay. Solo lee.
function _buscarSemanaMasAntiguaTernaEnCorreccionesGuerra_() {
  var overlay;
  try {
    overlay = _cargarOverlayCorreccionesGuerraPorClan();
  } catch (e) {
    Logger.log('[Detección Reenumeración] No se pudo leer Correcciones_Guerra.csv: ' + e.message);
    return null;
  }
  var claves = Object.keys(overlay || {});
  if (!claves.length) return null;

  var ternaSet = {};
  for (var t = 0; t < CFG.TERNA_TAGS.length; t++) {
    ternaSet[_normalizarClanTagCorreccion(CFG.TERNA_TAGS[t])] = true;
  }

  var mejor = null, filasTerna = 0, perfilesSinClan = 0, confirmadas = [];
  for (var i = 0; i < claves.length; i++) {
    var p = claves[i].split('|'); // temporada | semana | clantag | tag
    var e = overlay[claves[i]];
    var temporada = Number(p[0]);
    var semana = Number(p[1]);
    if (isNaN(temporada) || !semana || semana < 1) continue;

    var clanTag = p[2], via = '';
    if (clanTag) {
      if (!ternaSet[clanTag]) continue;
      via = 'clan';
    } else {
      var clanPerfil = e && e.clanPerfil ? _normalizarClanTagCorreccion(e.clanPerfil) : '';
      if (!clanPerfil) { perfilesSinClan++; continue; }
      if (!ternaSet[clanPerfil]) continue; // perfil de clan externo
      clanTag = clanPerfil;
      via = 'perfil';
    }
    filasTerna++;
    confirmadas.push({ temporada: temporada, semana: semana, clanTag: clanTag, via: via, tag: p[3] || '' });
    if (!mejor || temporada < mejor.temporada || (temporada === mejor.temporada && semana < mejor.semana)) {
      mejor = { temporada: temporada, semana: semana, clanTag: clanTag, via: via, tag: p[3] || '' };
    }
  }
  if (!mejor) return null;
  // PF286 punto 41: tags de jugador (hasta 5, distintos) de esa misma temporada y semana, para comprobarlos en RoyaleAPI.
  var vistosTags = {};
  mejor.tags = [];
  confirmadas.forEach(function (c) {
    if (c.temporada !== mejor.temporada || c.semana !== mejor.semana || !c.tag || vistosTags[c.tag]) return;
    vistosTags[c.tag] = true;
    if (mejor.tags.length < 5) mejor.tags.push({ tag: c.tag, clanTag: c.clanTag, via: c.via });
  });

  var pl = primerLunesTemporada(CFG.REF_DEFAULT, mejor.temporada);
  mejor.fecha = (pl && !isNaN(pl.getTime())) ? new Date(pl.getTime()) : null;
  if (mejor.fecha) mejor.fecha.setDate(mejor.fecha.getDate() + (mejor.semana - 1) * 7);
  mejor.filasTerna = filasTerna;
  mejor.perfilesSinClan = perfilesSinClan;
  return mejor;
}

// _buscarFechaMasAntiguaTernaEnCorreccionesGuerra(): fuente 3 de la detección (§PF253, 25-oct-2026; §PF259: ahora cuenta también el perfil con clan Terna); devuelve Date o null. Usa _buscarSemanaMasAntiguaTernaEnCorreccionesGuerra_().
function _buscarFechaMasAntiguaTernaEnCorreccionesGuerra() {
  var r = _buscarSemanaMasAntiguaTernaEnCorreccionesGuerra_();
  return r && r.fecha ? r.fecha : null;
}

// ----- Pasos de la reenumeración (orden de PASOS_REENUMERAR_TEMPORADAS) y su ayuda de progreso -----
// HELPERS GENÉRICOS — suman/restan deltaMeses a UNA columna "Temporada",
// nunca tocan DiaGuerra, Fecha ni PeriodIndex.

// _reenumProgreso_(nombre, previas, estaTanda, total, unidad): PF269; dos líneas de progreso al estilo de /players: acumulado (tandas anteriores + esta) de total, y lo hecho en esta tanda.
function _reenumProgreso_(nombre, previas, estaTanda, total, unidad) {
  var acum = previas + estaTanda;
  var pct = total > 0 ? Math.round(acum * 100 / total) : 100;
  Logger.log('[Reenumeración]   ' + nombre + ': acumulado ' + acum + ' de ' + total + ' ' + unidad + ' (' + pct + ' %); en tandas anteriores: ' + previas + '; faltan ' + Math.max(total - acum, 0) + '.');
  Logger.log('[Reenumeración]   ' + nombre + ': en esta tanda: ' + estaTanda + ' ' + unidad + '.');
  _anotarProgresoPaso_(nombre + ': ' + acum + ' de ' + total + ' ' + unidad, acum); // PF283
}

// _reenumerarCSV(filename, colMap, totalCols, colTemporada): suma REENUM_DELTA_MESES a Temporada en todas las filas del CSV; reanudable con presupuesto interno; devuelve false si queda incompleto. [→ Contexto_Base_Web.md §47B028]
function _reenumerarCSV(filename, colMap, totalCols, colTemporada) {
  var deltaMeses = Number(PropertiesService.getScriptProperties().getProperty('REENUM_DELTA_MESES'));

  var csvText = _loadCSVFromDrive(filename);
  if (!csvText) {
    Logger.log('[Reenumeración] ' + filename + ': no existe todavía, se omite.');
    return true;
  }
  var parsed = _parseCSV(csvText);
  if (!parsed || parsed.length < 2) {
    Logger.log('[Reenumeración] ' + filename + ': vacío, se omite.');
    return true;
  }

  var encabezado = parsed[0];
  var filas = parsed.slice(1);

  var props    = PropertiesService.getScriptProperties();
  var claveIdx = 'REENUM_CSV_IDX_' + filename;
  var idxInicio = parseInt(props.getProperty(claveIdx) || '0', 10);
  if (idxInicio >= filas.length) idxInicio = 0; // por si el archivo cambió de tamaño entre corridas

  var inicio = Date.now();
  var i;
  for (i = idxInicio; i < filas.length; i++) {
    var actual = Number(filas[i][colTemporada - 1]) || 0;
    filas[i][colTemporada - 1] = actual + deltaMeses;

    var quedanFilas = (i + 1) < filas.length;
    if (quedanFilas && (Date.now() - inicio) > CFG.RESPALDO_DERIVADAS_BUDGET_MS) {
      // Guarda lo ya sumado hasta aquí (incluida la fila i) para no perder
      // progreso ni tener que recalcular desde cero en la continuación.
      _saveCSVToDrive(filename, _encodeCSV([encabezado].concat(filas)));
      props.setProperty(claveIdx, String(i + 1));
      Logger.log('[Reenumeración] ' + filename + ': presupuesto interno agotado. Se reintenta el mismo paso en la próxima continuación.');
      _reenumProgreso_(filename, idxInicio, i + 1 - idxInicio, filas.length, 'filas');
      return false;
    }
  }

  _saveCSVToDrive(filename, _encodeCSV([encabezado].concat(filas)));
  props.deleteProperty(claveIdx);
  Logger.log('[Reenumeración] ' + filename + ': terminado (Temporada += ' + deltaMeses + ').');
  _reenumProgreso_(filename, idxInicio, filas.length - idxInicio, filas.length, 'filas');
  return true;
}

// _reenumerarHoja(...): suma REENUM_DELTA_MESES a Temporada en la hoja; filaInicio (FIX 09-sep-2026: T_Lista tiene datos desde la fila 3); sin presupuesto propio. [→ Contexto_Base_Web.md §47B029]
function _reenumerarHoja(sheetName, colMap, totalCols, colTemporada, filaInicio) {
  var deltaMeses = Number(PropertiesService.getScriptProperties().getProperty('REENUM_DELTA_MESES'));
  var primeraFila = filaInicio || 2;

  var ss = _getSs();
  var sh = ss.getSheetByName(sheetName);
  if (!sh) { Logger.log('[Reenumeración] Hoja ' + sheetName + ' no encontrada, se omite.'); return; }

  var lastRow = sh.getLastRow();
  if (lastRow < primeraFila) { Logger.log('[Reenumeración] Hoja ' + sheetName + ' sin filas de datos, se omite.'); return; }

  var numFilas = lastRow - primeraFila + 1;
  // PF258 (25-oct-2026): se lee y se escribe SOLO la columna Temporada. Antes se reescribía la hoja entera (totalCols columnas) y una celda de otra
  // columna con un valor fuera de su lista desplegable (T_Asistencia, U3) hacía fallar setValues por la validación de datos; además reescribir todo
  // convertía en valores fijos cualquier fórmula de las demás columnas. totalCols se conserva en la firma, pero ya no se usa.
  var rango = sh.getRange(primeraFila, colTemporada, numFilas, 1);
  var columna = rango.getValues();
  for (var i = 0; i < columna.length; i++) {
    var actual = Number(columna[i][0]) || 0;
    columna[i][0] = actual + deltaMeses;
  }
  rango.setValues(columna);

  Logger.log('[Reenumeración] Hoja ' + sheetName + ': terminado (Temporada += ' + deltaMeses + ').');
  _reenumProgreso_('Hoja ' + sheetName, 0, columna.length, columna.length, 'filas');
}

// _reenumerarCalendario2Hoja(): caso especial de _reenumerarHoja(); Calendario_2 no tiene mapa CC; Temporada en la columna 3. [→ Contexto_Base_Web.md §47B030]
function _reenumerarCalendario2Hoja() {
  var deltaMeses = Number(PropertiesService.getScriptProperties().getProperty('REENUM_DELTA_MESES'));

  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.CALENDARIO2);
  if (!sh) { Logger.log('[Reenumeración] Hoja ' + CFG.SHEETS.CALENDARIO2 + ' no encontrada, se omite.'); return; }

  var lastRow = sh.getLastRow();
  if (lastRow < 2) { Logger.log('[Reenumeración] Hoja ' + CFG.SHEETS.CALENDARIO2 + ' sin filas de datos, se omite.'); return; }

  var COL_TEMPORADA_CAL2 = 3;
  // PF258 (25-oct-2026): solo la columna Temporada (ver _reenumerarHoja: evita la validación de datos de otras columnas y no convierte fórmulas en valores).
  var rangoTemp = sh.getRange(2, COL_TEMPORADA_CAL2, lastRow - 1, 1);
  var data = rangoTemp.getValues();
  for (var i = 0; i < data.length; i++) {
    var actual = Number(data[i][0]) || 0;
    data[i][0] = actual + deltaMeses;
  }
  rangoTemp.setValues(data);

  Logger.log('[Reenumeración] Hoja ' + CFG.SHEETS.CALENDARIO2 + ': terminado (Temporada += ' + deltaMeses + ').');
  _reenumProgreso_('Hoja ' + CFG.SHEETS.CALENDARIO2, 0, data.length, data.length, 'filas');
}

// _reenumerarCorreccionesGuerraCSV(): en Correcciones_Guerra.csv Temporada es parte de la clave del overlay (desde 29-sep-2026); reconstruye cada clave. [→ Contexto_Base_Web.md §47B031]
function _reenumerarCorreccionesGuerraCSV() {
  var deltaMeses = Number(PropertiesService.getScriptProperties().getProperty('REENUM_DELTA_MESES'));

  // FIX (29-sep-2026, Fase 15 tanda 1): se usa el mapa POR CLAN (claves de 4
  // partes "temporada|semana|clantag|tag"); la vista sumada perdería las filas
  // por clan al reescribir el CSV.
  var mapaViejo = _cargarOverlayCorreccionesGuerraPorClan();
  var claves = Object.keys(mapaViejo);
  if (!claves.length) {
    Logger.log('[Reenumeración] Correcciones_Guerra.csv: no existe o está vacío, se omite.');
    return true;
  }

  var mapaNuevo = {};
  for (var i = 0; i < claves.length; i++) {
    var partes = claves[i].split('|');
    var temporadaNueva = Number(partes[0]) + deltaMeses;
    var claveNueva = temporadaNueva + '|' + partes[1] + '|' + partes[2] + '|' + partes[3];
    mapaNuevo[claveNueva] = mapaViejo[claves[i]];
  }

  _guardarOverlayCorreccionesGuerra(mapaNuevo);
  Logger.log('[Reenumeración] Correcciones_Guerra.csv: terminado (Temporada += ' + deltaMeses + ').');
  _reenumProgreso_('Correcciones_Guerra.csv (claves)', 0, claves.length, claves.length, 'claves');
  return true;
}

// _reenumerarHistorialGuerraIndividual(): PF257; suma REENUM_DELTA_MESES a registros[].temporadaInterna de cada JSON de la carpeta individual de HistorialGuerra; reanudable (índice + marca de corrida); devuelve false si queda incompleto.
function _reenumerarHistorialGuerraIndividual() {
  var props = PropertiesService.getScriptProperties();
  var deltaMeses = Number(props.getProperty('REENUM_DELTA_MESES'));
  var runId = props.getProperty('REENUM_RUN_ID') ||
    (props.getProperty('REENUM_NUEVA_REF') + '|' + props.getProperty('REENUM_OFFSET_VIEJO') + '|' + deltaMeses);
  var claveIdx = 'REENUM_HG_IDX';

  var folder;
  try { folder = DriveApp.getFolderById(DRIVE_FOLDER_ID_ROYALEAPI_INDIVIDUAL); }
  catch (e) { Logger.log('[Reenumeración] HistorialGuerra individual: carpeta no accesible (' + e.message + '), se omite.'); return true; }

  var archivos = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (/\.json$/i.test(f.getName())) archivos.push(f);
  }
  archivos.sort(function (a, b) { return a.getName() < b.getName() ? -1 : (a.getName() > b.getName() ? 1 : 0); });

  var idxInicio = parseInt(props.getProperty(claveIdx) || '0', 10);
  if (idxInicio >= archivos.length) idxInicio = 0; // por si la carpeta cambió de tamaño entre corridas
  var inicio = Date.now();
  var cambiados = 0, yaHechos = 0, omitidos = 0;

  for (var i = idxInicio; i < archivos.length; i++) {
    var archivo = archivos[i];
    try {
      var obj = JSON.parse(archivo.getBlob().getDataAsString('UTF-8'));
      if (!obj || !Array.isArray(obj.registros)) { omitidos++; }
      else if (obj.reenumeracionId === runId) { yaHechos++; }
      else {
        for (var r = 0; r < obj.registros.length; r++) {
          var reg = obj.registros[r];
          if (!reg || reg.temporadaInterna === null || reg.temporadaInterna === undefined || reg.temporadaInterna === '') continue;
          var n = Number(reg.temporadaInterna);
          if (isFinite(n)) reg.temporadaInterna = n + deltaMeses;
        }
        if (obj.ultimaTemporadaCubierta !== null && obj.ultimaTemporadaCubierta !== undefined && obj.ultimaTemporadaCubierta !== '' &&
            isFinite(Number(obj.ultimaTemporadaCubierta))) {
          obj.ultimaTemporadaCubierta = Number(obj.ultimaTemporadaCubierta) + deltaMeses;
        }
        obj.reenumeracionId = runId;
        _setContentConConteo_(archivo, JSON.stringify(obj, null, 2));
        if (typeof _olvidarMemoHistorialGuerraIndividual_ === 'function') _olvidarMemoHistorialGuerraIndividual_(); // §PF675: escribe sin pasar por el guardado: se vacía la memoria de JSON individuales
        cambiados++;
      }
    } catch (eArch) {
      Logger.log('[Reenumeración] HistorialGuerra individual: error en ' + archivo.getName() + ' (' + eArch.message + '); se omite.');
      omitidos++;
    }
    props.setProperty(claveIdx, String(i + 1));
    if ((i + 1) < archivos.length && _reenumSinTiempo_(inicio)) {
      Logger.log('[Reenumeración] HistorialGuerra individual: presupuesto agotado. Se reintenta en la próxima continuación.');
      _reenumProgreso_('HistorialGuerra individual', idxInicio, i + 1 - idxInicio, archivos.length, 'archivos');
      return false;
    }
  }
  props.deleteProperty(claveIdx);
  _reenumProgreso_('HistorialGuerra individual', idxInicio, archivos.length - idxInicio, archivos.length, 'archivos');
  Logger.log('[Reenumeración] HistorialGuerra individual: ' + archivos.length + ' archivo(s) revisados en esta corrida de la carpeta (cambiados en esta pasada: ' + cambiados +
             ', ya hechos: ' + yaHechos + ', omitidos: ' + omitidos + ') (temporadaInterna += ' + deltaMeses + ').');
  return true;
}

// _reenumerarHistorialGuerraGrupalCSV(): PF257; suma REENUM_DELTA_MESES a TemporadaInterna (columna 3) de HistorialGuerra_Grupal.csv, que vive en la carpeta Grupal (no en CSV/Informes); lectura y escritura con las funciones de 20_HistorialGuerraJugador.gs.
function _reenumerarHistorialGuerraGrupalCSV() {
  var deltaMeses = Number(PropertiesService.getScriptProperties().getProperty('REENUM_DELTA_MESES'));
  var colTemp = HISTORIAL_GUERRA_GRUPAL_ENCABEZADOS.indexOf('TemporadaInterna');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('[Reenumeración] HistorialGuerra_Grupal.csv: no se obtuvo el lock; se reintenta en la próxima continuación.'); return false; }
  try {
    var texto = _loadHistorialGuerraGrupalCSV();
    if (!texto) { Logger.log('[Reenumeración] HistorialGuerra_Grupal.csv: no existe todavía, se omite.'); return true; }
    var filas = _parseCSV(texto);
    if (!filas || filas.length < 2) { Logger.log('[Reenumeración] HistorialGuerra_Grupal.csv: vacío, se omite.'); return true; }
    var n = 0;
    for (var i = 1; i < filas.length; i++) {
      if (filas[i].length <= colTemp) continue;
      var v = String(filas[i][colTemp]).trim();
      if (v === '' || !isFinite(Number(v))) continue;
      filas[i][colTemp] = Number(v) + deltaMeses;
      n++;
    }
    _saveHistorialGuerraGrupalCSV(_encodeCSV(filas));
    Logger.log('[Reenumeración] HistorialGuerra_Grupal.csv: terminado (TemporadaInterna += ' + deltaMeses + ').');
    _reenumProgreso_('HistorialGuerra_Grupal.csv', 0, n, filas.length - 1, 'filas');
    return true;
  } finally {
    lock.releaseLock();
  }
}

// _reenumerarJsonGrupal_(): PF322 (1-nov-2026); suma REENUM_DELTA_MESES a la temporadaInterna de cada semana de los JSON grupales por clan («Grupal - <clan>.json», carpeta JSON/RoyaleAPI/Grupal, PF321). temporadaRoyaleAPI y temporadaSupercell no cambian.
// Si dos semanas quedan con la misma temporada interna y semana las junta, y quita las alternativas que ya coinciden con el valor guardado (conflicto resuelto). Reanudable y sin sumar dos veces: cada archivo ya hecho lleva reenumeracionId = REENUM_RUN_ID y se salta.
// Un valor distinto que aparezca al juntar se conserva como alternativa y va a Revision_Guerra.csv (Pendiente). Devuelve false si queda incompleto. Sin probar en Apps Script real.
function _reenumerarJsonGrupal_() {
  var props = PropertiesService.getScriptProperties();
  var deltaMeses = Number(props.getProperty('REENUM_DELTA_MESES'));
  var runId = props.getProperty('REENUM_RUN_ID') ||
    (props.getProperty('REENUM_NUEVA_REF') + '|' + props.getProperty('REENUM_OFFSET_VIEJO') + '|' + deltaMeses);
  var nombrePaso = 'JSON grupal por clan';

  var folder;
  try { folder = _getHistorialGuerraGrupalJsonFolder_(); }
  catch (e) { Logger.log('[Reenumeración] ' + nombrePaso + ': carpeta no accesible (' + e.message + '), se omite.'); return true; }

  var archivos = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (/^Grupal - .+\.json$/i.test(f.getName())) archivos.push(f);
  }
  archivos.sort(function (a, b) { return a.getName() < b.getName() ? -1 : (a.getName() > b.getName() ? 1 : 0); });
  if (!archivos.length) { Logger.log('[Reenumeración] ' + nombrePaso + ': no hay JSON grupales todavía, se omite.'); return true; }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('[Reenumeración] ' + nombrePaso + ': no se obtuvo el lock; se reintenta en la próxima continuación.'); return false; }
  var ahora = Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd HH:mm:ss');
  var inicio = Date.now(), cambiados = 0, yaHechos = 0, omitidos = 0, fusionadas = 0, quitadas = 0, cerradas = 0, conflictos = [], incompleto = false;
  try {
    for (var i = 0; i < archivos.length; i++) {
      var archivo = archivos[i];
      try {
        var doc = JSON.parse(archivo.getBlob().getDataAsString('UTF-8'));
        if (!doc || !Array.isArray(doc.semanas)) { omitidos++; }
        else if (doc.reenumeracionId === runId) { yaHechos++; }
        else {
          var r = _jsonGrupalReenumerarDoc_(doc, deltaMeses, ahora);
          doc.reenumeracionId = runId;
          _setContentConConteo_(archivo, JSON.stringify(doc, null, 2));
          cambiados++; fusionadas += r.fusionadas; quitadas += r.alternativasQuitadas; cerradas += r.revisionesCerradas;
          conflictos = conflictos.concat(r.conflictos);
        }
      } catch (eArch) {
        Logger.log('[Reenumeración] ' + nombrePaso + ': AVISO: no se pudo procesar «' + archivo.getName() + '» (' + eArch.message + '); queda sin reenumerar.');
        omitidos++;
      }
      if ((i + 1) < archivos.length && _reenumSinTiempo_(inicio)) { incompleto = true; break; }
    }
  } finally {
    lock.releaseLock();
  }
  if (conflictos.length) {
    try { _registrarRevisionGuerraConCandado_(conflictos.map(function (c) { return _entradaRevisionJsonGrupal_(c, ahora); })); }
    catch (eRev) { Logger.log('[Reenumeración] ' + nombrePaso + ': AVISO: no se pudo escribir Revision_Guerra.csv (' + (eRev.message || eRev) + '); los conflictos quedan en los JSON (revision: pendiente).'); }
  }
  _reenumProgreso_(nombrePaso, yaHechos, cambiados, archivos.length, 'archivos');
  Logger.log('[Reenumeración] ' + nombrePaso + ': ' + (incompleto ? 'presupuesto agotado, se reintenta en la próxima continuación. ' : '') + 'cambiados en esta pasada: ' + cambiados + ', ya hechos: ' + yaHechos + ', omitidos: ' + omitidos +
    '; semanas repetidas juntadas: ' + fusionadas + '; alternativas resueltas quitadas: ' + quitadas + ' (revisiones cerradas: ' + cerradas + '); valores distintos enviados a revisión: ' + conflictos.length + ' (temporadaInterna += ' + deltaMeses + ').');
  return !incompleto;
}

// _clanExternoReenumerarDoc_(doc, deltaMeses): PF378 (6-nov-2026); función pura (sin Drive). Suma deltaMeses a la temporada interna de cada semana de un archivo de clan externo («Clan - #TAG.json», carpeta Clanes_Externos de Otros) y a la de `refNombre`.
// La clave de cada semana es temporadaRoyaleApi + semana y no cambia; solo si una semana no trae temporadaRoyaleApi su clave usa la interna, así que cada lista se vuelve a unir con _unirSemanasClan_() (nunca quita una semana). Devuelve el mismo doc, ya modificado.
function _clanExternoReenumerarDoc_(doc, deltaMeses) {
  var suma = function (v) { return (v === null || v === undefined || isNaN(Number(v))) ? v : Number(v) + deltaMeses; };
  var pj = (doc && doc.jugadores && typeof doc.jugadores === 'object') ? doc.jugadores : {};
  for (var tag in pj) {
    var lista = [];
    for (var i = 0; i < (pj[tag] || []).length; i++) {
      var w = pj[tag][i];
      lista.push({ temporadaRoyaleApi: w.temporadaRoyaleApi, temporada: suma(w.temporada), semana: w.semana });
    }
    pj[tag] = _unirSemanasClan_(lista, null);
  }
  if (doc && doc.refNombre && typeof doc.refNombre === 'object') doc.refNombre.temporada = suma(doc.refNombre.temporada);
  return doc;
}

// _reenumerarClanesExternos_(): PF378 (6-nov-2026); aplica _clanExternoReenumerarDoc_() a cada «Clan - #TAG.json» de la carpeta Clanes_Externos. Las semanas de esos archivos son históricas y guardan la temporada interna (para mostrar «T5 S3»); si un JSON individual del jugador ya se limpió, nada las corregiría solo en la corrida del índice.
// Reanudable y sin sumar dos veces: cada archivo ya hecho lleva reenumeracionId = REENUM_RUN_ID y se salta (la fusión del índice, _clanExternoFusionar_(), conserva esa marca). Las alertas (Alertas_Clanes_Sospechosos.json) se recalculan en la siguiente corrida del índice, o a mano con actualizarAlertasClanesSospechosos(). Devuelve false si queda incompleto. Sin probar en Apps Script real.
function _reenumerarClanesExternos_() {
  var props = PropertiesService.getScriptProperties();
  // 22-nov-2026: si la usuaria aplazó este paso (aplazarReenumClanesExternos()), se salta y la reenumeración sigue con el paso 35; los archivos que falten los termina reenumerarClanesExternosPendientes().
  if (_reenumClanesExternosPendiente_()) { Logger.log('[Reenumeración] Clanes externos: APLAZADO por la usuaria; se salta este paso. Queda para reenumerarClanesExternosPendientes().'); return true; }
  var deltaMeses = Number(props.getProperty('REENUM_DELTA_MESES'));
  var runId = props.getProperty('REENUM_RUN_ID') ||
    (props.getProperty('REENUM_NUEVA_REF') + '|' + props.getProperty('REENUM_OFFSET_VIEJO') + '|' + deltaMeses);
  return _reenumerarClanesExternosCore_(deltaMeses, runId);
}

// _reenumerarClanesExternosCore_(deltaMeses, runId): 22-nov-2026; el recorrido de los archivos de Clanes_Externos, separado para que lo use tanto el paso 34 de la reenumeración como la corrida aplazada. Devuelve false si queda incompleto.
function _reenumerarClanesExternosCore_(deltaMeses, runId) {
  var props = PropertiesService.getScriptProperties();
  var nombrePaso = 'Clanes externos';

  var folder = null;
  try { folder = _clanesExternosCarpeta_(false); }
  catch (e) { Logger.log('[Reenumeración] ' + nombrePaso + ': carpeta no accesible (' + e.message + '), se omite.'); return true; }
  if (!folder) { Logger.log('[Reenumeración] ' + nombrePaso + ': la carpeta ' + CLANES_EXTERNOS_CARPETA + ' no existe todavía, se omite.'); return true; }

  // 22-nov-2026: ya NO se lista y ordena toda la carpeta en cada tanda (7287 archivos: el solo listado agotaba los 6 min antes de procesar casi nada y la tanda moría sin programar su continuación; iban 183 tras 6 tandas).
  // Se recorre con el iterador de Drive y su token de continuación (REENUM_CLANESEXT_TOKEN): cada tanda sigue donde quedó la anterior y revisa el tiempo después de cada archivo. Si el token se pierde, se empieza de nuevo sin riesgo: los archivos ya hechos llevan reenumeracionId y se saltan.
  // 22-nov-2026: el candado de script ya no se toma durante toda la tanda (5 min): bloqueaba las escrituras de la web. Se toma por archivo; si no se consigue, la tanda termina y ese archivo se reintenta (el token se guarda ANTES de leerlo).
  var lock = LockService.getScriptLock();
  var claveToken = 'REENUM_CLANESEXT_TOKEN', claveVistos = 'REENUM_CLANESEXT_VISTOS';
  var token = props.getProperty(claveToken);
  var vistosPrevios = token ? (Number(props.getProperty(claveVistos)) || 0) : 0;
  var it = null;
  if (token) { try { it = DriveApp.continueFileIterator(token); } catch (eTok) { Logger.log('[Reenumeración] ' + nombrePaso + ': el token de continuación ya no sirve (' + eTok.message + '); se empieza de nuevo (los ya hechos se saltan).'); it = null; vistosPrevios = 0; } }
  if (!it) it = folder.getFiles();
  var inicio = Date.now(), cambiados = 0, yaHechos = 0, omitidos = 0, incompleto = false;
  try {
    var tokenAntes = null;
    while (it.hasNext()) {
      tokenAntes = it.getContinuationToken();
      var archivo = it.next();
      var nombreArchivo = archivo.getName();
      if (!/^Clan - #[0-9A-Z]+\.json$/i.test(nombreArchivo)) continue;
      var tieneLock = false;
      try {
        tieneLock = lock.tryLock(15000);
        if (!tieneLock) { incompleto = true; break; }
        var doc = JSON.parse(archivo.getBlob().getDataAsString('UTF-8'));
        if (!doc || !doc.jugadores || typeof doc.jugadores !== 'object') { omitidos++; }
        else if (doc.reenumeracionId === runId) { yaHechos++; }
        else {
          _clanExternoReenumerarDoc_(doc, deltaMeses);
          doc.reenumeracionId = runId;
          var texto = JSON.stringify(doc);
          archivo.setContent(texto);
          _asegurarEscrituraCompleta_(archivo, texto, nombreArchivo);
          cambiados++;
        }
      } catch (eArch) {
        Logger.log('[Reenumeración] ' + nombrePaso + ': AVISO: no se pudo procesar «' + nombreArchivo + '» (' + eArch.message + '); queda sin reenumerar.');
        omitidos++;
      } finally {
        if (tieneLock) lock.releaseLock();
      }
      if (_reenumSinTiempo_(inicio)) { incompleto = it.hasNext(); tokenAntes = incompleto ? it.getContinuationToken() : tokenAntes; break; }
    }
    if (incompleto) { props.setProperty(claveToken, tokenAntes || it.getContinuationToken()); props.setProperty(claveVistos, String(vistosPrevios + yaHechos + cambiados + omitidos)); }
    else { props.deleteProperty(claveToken); props.deleteProperty(claveVistos); }
  } finally {
    /* el candado de script se toma y se suelta por archivo */
  }
  var acumVistos = vistosPrevios + yaHechos + cambiados + omitidos;
  Logger.log('[Reenumeración]   ' + nombrePaso + ': recorridos ' + acumVistos + ' archivos en total (en tandas anteriores: ' + vistosPrevios + '; en esta tanda: ' + (yaHechos + cambiados + omitidos) + ').');
  _anotarProgresoPaso_(nombrePaso + ': ' + acumVistos + ' archivos recorridos', acumVistos);
  Logger.log('[Reenumeración] ' + nombrePaso + ': ' + (incompleto ? 'presupuesto agotado, se reintenta en la próxima continuación. ' : '') + 'cambiados en esta pasada: ' + cambiados + ', ya hechos: ' + yaHechos + ', omitidos: ' + omitidos + ' (temporada interna += ' + deltaMeses + ').');
  return !incompleto;
}

// destrabarReenumeracionTerminada(): 22-nov-2026; MANUAL. Quita las marcas que dejan bloqueados runGuerra() y todo lo demás cuando la reenumeración YA terminó pero quedó REENUM_PASO (o REENUM_BLOQUEO) suelto.
// Solo actúa si no queda nada por reanudar: faltan REENUM_DELTA_MESES, REENUM_NUEVA_REF y REENUM_OFFSET_VIEJO, que solo se borran al terminar la reenumeración completa (_continuarRunReenumerarTemporadas()). Si queda alguno, NO toca nada: hay una reenumeración a medias y se reanuda con reanudarReenumerarTemporadas().
// Caso real del 22-nov-2026: quedó REENUM_PASO = 6 (el valor de reserva de reanudarReenumerarTemporadas()) con la reenumeración ya terminada, y runGuerra() decía «hay una reenumeración en curso».
function destrabarReenumeracionTerminada() {
  var props = PropertiesService.getScriptProperties();
  var pendientesDeReanudar = props.getProperty('REENUM_DELTA_MESES') !== null || props.getProperty('REENUM_NUEVA_REF') !== null || props.getProperty('REENUM_OFFSET_VIEJO') !== null;
  if (pendientesDeReanudar) {
    Logger.log('[Destrabar] NO se tocó nada: todavía hay datos de una reenumeración por reanudar (REENUM_DELTA_MESES = ' + props.getProperty('REENUM_DELTA_MESES') + ', REENUM_NUEVA_REF = ' + props.getProperty('REENUM_NUEVA_REF') + ', REENUM_OFFSET_VIEJO = ' + props.getProperty('REENUM_OFFSET_VIEJO') + '). Usa reanudarReenumerarTemporadas().');
    return;
  }
  if (!_reenumeracionEnCurso_()) { Logger.log('[Destrabar] No hay nada que destrabar: no queda ninguna marca de reenumeración.'); return; }
  Logger.log('[Destrabar] Marcas sueltas de una reenumeración ya terminada: REENUM_PASO = ' + props.getProperty('REENUM_PASO') + ', REENUM_BLOQUEO = ' + props.getProperty('REENUM_BLOQUEO') + '. Se borran.');
  props.deleteProperty('REENUM_PASO');
  props.deleteProperty('REENUM_BLOQUEO');
  props.deleteProperty('REENUM_PASO_NOMBRE');
  props.deleteProperty('REENUM_REINTENTO');
  props.deleteProperty('REENUM_TANDAS_PASO');
  props.deleteProperty('REENUM_PROGRESO_PASO');
  try { _borrarTriggersDeContinuacion('_continuarRunReenumerarTemporadas'); } catch (eT) { /* sin activador */ }
  var raw = props.getProperty('EJECUCION_EN_CURSO');
  if (raw) { try { if (/Reenumerar/i.test(JSON.parse(raw).fn || '')) { _liberarLockEjecucion(); Logger.log('[Destrabar] Candado de ejecución liberado (era de la reenumeración).'); } } catch (eL) { /* candado ilegible: se deja */ } }
  Logger.log('[Destrabar] LISTO. runGuerra() y las demás funciones ya pueden correr.' + (_reenumClanesExternosPendiente_() ? ' Quedan archivos de Clanes_Externos aplazados: termínalos después con reenumerarClanesExternosPendientes().' : ''));
}

// diagnosticarReenumeracion(): 22-nov-2026; MANUAL y de SOLO LECTURA (no cambia nada). Escribe en el registro el estado que bloquea o retiene la reenumeración y la guerra: propiedades REENUM_*, candado de ejecución y su antigüedad, ventana de guerra, aplazado de Clanes_Externos y activadores de continuación.
function diagnosticarReenumeracion() {
  var props = PropertiesService.getScriptProperties();
  var L = function (t) { Logger.log('[Diagnóstico] ' + t); };
  var todas = props.getProperties();
  Object.keys(todas).sort().forEach(function (k) {
    if (k.indexOf('REENUM_') === 0 || k.indexOf('CLANESEXT') === 0 || k === 'RUNGUERRA_ULTIMA_HORA') {
      var v = String(todas[k]); L(k + ' = ' + (v.length > 160 ? v.slice(0, 160) + '…' : v));
    }
  });
  var raw = props.getProperty('EJECUCION_EN_CURSO');
  if (raw) {
    try { var info = JSON.parse(raw); var seg = Math.round((Date.now() - info.inicio) / 1000); L('EJECUCION_EN_CURSO: ' + info.fn + ', iniciada hace ' + seg + ' s (vence a los ' + Math.round(CFG.LOCK_MAX_DURACION_MS / 1000) + ' s' + (seg * 1000 >= CFG.LOCK_MAX_DURACION_MS ? '; YA VENCIÓ y el siguiente la libera sola' : '') + ').'); }
    catch (e) { L('EJECUCION_EN_CURSO ilegible: ' + raw); }
  } else { L('EJECUCION_EN_CURSO: libre.'); }
  L('_reenumeracionEnCurso_() = ' + _reenumeracionEnCurso_() + '; aplazado de Clanes_Externos: ' + (_reenumClanesExternosPendiente_() ? 'SÍ' : 'no'));
  try { var v = _estadoVentanaGuerra_(); L('Ventana de guerra protegida ahora: ' + v.protegida + ' (en ventana: ' + v.enVentana + ').'); } catch (eV) { L('No se pudo leer la ventana de guerra: ' + eV.message); }
  var ts = ScriptApp.getProjectTriggers(), n = 0;
  ts.forEach(function (t) { var h = t.getHandlerFunction(); if (/Reenum|runGuerra|RunGuerra|ClanesExt/i.test(h)) { n++; L('Activador: ' + h + ' (' + t.getEventType() + ').'); } });
  if (!n) L('No hay ningún activador de continuación de la reenumeración ni de runGuerra.');
}

// ----- Clanes_Externos aplazado (22-nov-2026) -----
// El paso 34 de la reenumeración escribe unos 7 300 archivos de Drive (unos 200 por tanda de 5 min, varias horas) y mientras dura runGuerra() queda bloqueada. La usuaria puede aplazarlo: la reenumeración termina sin él y los archivos que falten se reenumeran después, sin bloquear la guerra.
// La marca REENUM_CLANESEXT_PENDIENTE guarda { runId, delta } porque REENUM_DELTA_MESES y las demás propiedades se borran al terminar la reenumeración. Mientras exista, el índice de clanes externos y las alertas no escriben en esos archivos: mezclarían semanas con numeración nueva en archivos aún con la vieja y luego el delta se sumaría otra vez.

// _reenumClanesExternosPendiente_(): devuelve { runId, delta } si hay archivos de Clanes_Externos aplazados, o null.
function _reenumClanesExternosPendiente_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('REENUM_CLANESEXT_PENDIENTE');
    if (!raw) return null;
    var o = JSON.parse(raw);
    return (o && o.runId && isFinite(Number(o.delta))) ? { runId: String(o.runId), delta: Number(o.delta) } : null;
  } catch (e) { return null; }
}

// aplazarReenumClanesExternos(): MANUAL (proyecto Base). Deja el paso 34 de la reenumeración para después. Solo vale con una reenumeración en curso que todavía no pasó el paso 34. Se puede correr con la reenumeración en marcha.
function aplazarReenumClanesExternos() {
  var props = PropertiesService.getScriptProperties();
  if (_reenumClanesExternosPendiente_()) { Logger.log('[Reenumeración] Clanes externos: ya estaba aplazado. No se hizo nada.'); return; }
  var paso = props.getProperty('REENUM_PASO');
  var delta = Number(props.getProperty('REENUM_DELTA_MESES'));
  if (paso === null || !isFinite(delta) || delta === 0 || !props.getProperty('REENUM_NUEVA_REF') || props.getProperty('REENUM_OFFSET_VIEJO') === null) {
    Logger.log('[Reenumeración] No se aplazó nada: no hay una reenumeración en curso (faltan REENUM_PASO, REENUM_DELTA_MESES, REENUM_NUEVA_REF o REENUM_OFFSET_VIEJO).');
    return;
  }
  var indicePaso = parseInt(paso, 10);
  // H-055: el paso se ubica por su nombre, no contando desde el final de la lista.
  var indiceClanes = -1;
  NOMBRES_PASOS_REENUMERAR_TEMPORADAS.forEach(function (nombre, i) { if (nombre.indexOf('Clanes_Externos') === 0) indiceClanes = i; });
  if (indiceClanes < 0) { Logger.log('[Reenumeración] No se aplazó nada: no se encontró el paso de Clanes_Externos en la lista.'); return; }
  if (!isFinite(indicePaso) || indicePaso > indiceClanes) { Logger.log('[Reenumeración] No se aplazó nada: la reenumeración ya pasó el paso de Clanes_Externos (REENUM_PASO = ' + paso + ').'); return; }
  var runId = props.getProperty('REENUM_RUN_ID') || (props.getProperty('REENUM_NUEVA_REF') + '|' + props.getProperty('REENUM_OFFSET_VIEJO') + '|' + delta);
  props.setProperty('REENUM_CLANESEXT_PENDIENTE', JSON.stringify({ runId: runId, delta: delta }));
  Logger.log('[Reenumeración] Clanes_Externos APLAZADO (delta ' + delta + '). La próxima tanda salta ese paso y sigue con el siguiente; si hay una tanda corriendo ahora, termina la suya. Cuando la reenumeración termine, corre reenumerarClanesExternosPendientes(). Hasta entonces el índice de clanes externos no escribe en esos archivos.');
}

var PASOS_CLANESEXT_PENDIENTES = [
  function () { return _reenumerarClanesExternosPendientes_(); }
];
var NOMBRES_PASOS_CLANESEXT_PENDIENTES = [
  'Clanes_Externos aplazado: suma el delta a la temporada interna de los archivos que faltan → archivos de clan con la numeración nueva'
];

// _reenumerarClanesExternosPendientes_(): paso de la cadena CLANESEXT; sigue con los archivos que faltan y, al terminar, borra la marca de aplazado. Devuelve false si queda incompleto.
function _reenumerarClanesExternosPendientes_() {
  var pend = _reenumClanesExternosPendiente_();
  if (!pend) return true;
  var completo = _reenumerarClanesExternosCore_(pend.delta, pend.runId);
  if (completo) {
    var props = PropertiesService.getScriptProperties();
    props.deleteProperty('REENUM_CLANESEXT_PENDIENTE');
    props.deleteProperty('REENUM_CLANESEXT_TOKEN');
    props.deleteProperty('REENUM_CLANESEXT_VISTOS');
    Logger.log('[Reenumeración] Clanes_Externos aplazado: TERMINADO. Se levanta la marca; el índice de clanes externos vuelve a escribir en esos archivos. Si quieres las alertas al día, corre actualizarAlertasClanesSospechosos().');
  }
  return completo;
}

// reenumerarClanesExternosPendientes(): MANUAL (proyecto Base). Termina, por tandas y con continuación automática, los archivos de Clanes_Externos que quedaron aplazados. No corre con una reenumeración en curso ni en la ventana de guerra protegida (4:00-5:00 a. m. Lima y su margen previo).
function reenumerarClanesExternosPendientes() {
  if (!_reenumClanesExternosPendiente_()) { Logger.log('[Reenumeración] No hay Clanes_Externos aplazado. No se hizo nada.'); return; }
  PropertiesService.getScriptProperties().setProperty('CLANESEXT_PASO', '0');
  _continuarReenumClanesExternos();
}

// _programarContinuacionClanesExtEn_(ms): activador de una sola vez para _continuarReenumClanesExternos() dentro de `ms` milisegundos (reemplaza al que hubiera).
function _programarContinuacionClanesExtEn_(ms) {
  _borrarTriggersDeContinuacion('_continuarReenumClanesExternos');
  ScriptApp.newTrigger('_continuarReenumClanesExternos').timeBased().after(ms).create();
}

// _continuarReenumClanesExternos(): entrada de reenumerarClanesExternosPendientes() y de su activador de continuación.
// 22-nov-2026: NO retiene el candado global entre tandas. Antes lo dejaba tomado durante las ~3 horas que dura la cadena y runGuerra(), runPendientes y las demás respondían «ya hay otra ejecución en curso». Ahora toma el candado por tanda, lo suelta al terminarla y, si otra función lo tiene, espera 3 minutos y reintenta.
function _continuarReenumClanesExternos() {
  var props = PropertiesService.getScriptProperties();
  if (!_reenumClanesExternosPendiente_()) { _borrarTriggersDeContinuacion('_continuarReenumClanesExternos'); return; }
  try { // un candado propio que dejó la versión anterior de esta cadena se retoma; el de otra función se respeta
    var raw = props.getProperty('EJECUCION_EN_CURSO');
    var fnLock = raw ? String(JSON.parse(raw).fn || '') : '';
    if (fnLock === 'CLANESEXT' || fnLock === 'reenumerarClanesExternosPendientes') _liberarLockEjecucion();
  } catch (eRaw) { /* candado ilegible: lo trata _adquirirLockEjecucion() */ }
  if (!_adquirirLockEjecucion('reenumerarClanesExternosPendientes')) {
    var esperaMs = LOCK_ULTIMO_RECHAZO_ === 'ocupado' ? 3 * 60 * 1000 : 10 * 60 * 1000;
    _programarContinuacionClanesExtEn_(esperaMs);
    Logger.log('[Reenumeración] Clanes_Externos aplazado: otra función tiene el candado' + (LOCK_ULTIMO_RECHAZO_ === 'ocupado' ? '' : ' (o es la ventana de guerra / hay una reenumeración)') + '; se reintenta en ' + Math.round(esperaMs / 60000) + ' min.');
    return;
  }
  try {
    var completo = _ejecutarPorTandas('CLANESEXT', PASOS_CLANESEXT_PENDIENTES, CFG.REENUM_TANDA_PRESUPUESTO_MS, '_continuarReenumClanesExternos', NOMBRES_PASOS_CLANESEXT_PENDIENTES);
    _liberarLockEjecucion(); // termine o no, el candado se suelta: runGuerra() y las demás pueden entrar entre tandas
    if (completo) Logger.log('[Reenumeración] Clanes_Externos aplazado: FIN de la cadena.');
  } catch (e) {
    _borrarTriggersDeContinuacion('_continuarReenumClanesExternos');
    _liberarLockEjecucion();
    Logger.log('[Reenumeración] Clanes_Externos aplazado: ERROR (' + e.message + '). Lock liberado; vuelve a correr reenumerarClanesExternosPendientes(): sigue donde quedó y no suma dos veces.');
    throw e;
  }
}

// _subcarpetasInformesReenum_(): PF286 punto 40. Rutas de CSV que recorren los dos pasos de informes (_reenumerarInformesCSV y _reenumerarNombresInformes_): Informes, Tampermonkey y cada subcarpeta de Informes (CSV_INFORMES_SUBCARPETAS_, hoy Cruce_Meta, donde _csvInformesSubDe_() manda los Cruce_* y Cotejo_*). getFiles() no entra en subcarpetas, por eso hay que nombrarlas.
function _subcarpetasInformesReenum_() {
  var rutas = ['Informes', 'Tampermonkey'];
  for (var k = 0; k < CSV_INFORMES_SUBCARPETAS_.length; k++) rutas.push('Informes/' + CSV_INFORMES_SUBCARPETAS_[k]);
  return rutas;
}

// _reenumerarInformesCSV(): PF258; recorre los .csv de CSV/Informes, CSV/Tampermonkey y las subcarpetas de Informes como Cruce_Meta (menos los de _nombreInformeExcluidoReenum_) y les suma REENUM_DELTA_MESES a «Temporada».
// Reanudable: guarda el índice en REENUM_INF_IDX y NO suma dos veces porque un archivo modificado después del inicio de la corrida (REENUM_RUN_ID) se salta. Devuelve false si queda incompleto.
function _reenumerarInformesCSV() {
  var props = PropertiesService.getScriptProperties();
  var deltaMeses = Number(props.getProperty('REENUM_DELTA_MESES'));
  var inicioCorrida = Number(props.getProperty('REENUM_RUN_ID'));
  var hayMarca = isFinite(inicioCorrida) && inicioCorrida > 0;
  if (!hayMarca) Logger.log('[Reenumeración] Informes: no hay REENUM_RUN_ID; solo se evita sumar dos veces con el índice (REENUM_INF_IDX).');
  var claveIdx = 'REENUM_INF_IDX';

  var lista = [];
  var subcarpetas = _subcarpetasInformesReenum_();
  for (var s = 0; s < subcarpetas.length; s++) {
    var carpeta = _getCsvSubcarpeta_(subcarpetas[s], false);
    if (!carpeta) { Logger.log('[Reenumeración] Informes: no existe CSV/' + subcarpetas[s] + ', se omite.'); continue; }
    var it = carpeta.getFiles();
    while (it.hasNext()) {
      var f = it.next(), nombre = f.getName();
      if (!/\.csv$/i.test(nombre) || _nombreInformeExcluidoReenum_(nombre)) continue;
      lista.push({ clave: subcarpetas[s] + '/' + nombre, nombre: nombre, file: f });
    }
  }
  lista.sort(function (a, b) { return a.clave < b.clave ? -1 : (a.clave > b.clave ? 1 : 0); });

  var idxInicio = parseInt(props.getProperty(claveIdx) || '0', 10);
  if (idxInicio >= lista.length) idxInicio = 0; // por si las carpetas cambiaron de tamaño entre corridas
  var inicio = Date.now();
  var cambiados = 0, yaHechos = 0, sinColumna = 0, errores = 0, filasSumadas = 0;

  for (var i = idxInicio; i < lista.length; i++) {
    var item = lista[i];
    try {
      if (hayMarca && item.file.getLastUpdated().getTime() >= inicioCorrida) { yaHechos++; }
      else {
        var blob = item.file.getBlob();
        var bytes = blob.getBytes();
        var tieneBom = bytes.length >= 3 && bytes[0] === -17 && bytes[1] === -69 && bytes[2] === -65;
        var texto = blob.getDataAsString('UTF-8');
        if (texto.charCodeAt(0) === 0xFEFF) texto = texto.slice(1);
        var res = _reenumerarTextoInformeCSV_(texto, deltaMeses);
        if (res.cambiado) {
          _setContentConConteo_(item.file, (tieneBom ? '\uFEFF' : '') + res.texto);
          try { _csvCacheBorrar_(item.nombre); } catch (eCache) { /* sin caché que borrar */ }
          cambiados++; filasSumadas += res.cambiadas;
        } else { sinColumna++; }
      }
    } catch (eArch) {
      Logger.log('[Reenumeración] Informes: error en ' + item.clave + ' (' + eArch.message + '); se omite.');
      errores++;
    }
    props.setProperty(claveIdx, String(i + 1));
    if ((i + 1) < lista.length && _reenumSinTiempo_(inicio)) {
      Logger.log('[Reenumeración] Informes: presupuesto agotado. Se reintenta en la próxima continuación.');
      _reenumProgreso_('Informes', idxInicio, i + 1 - idxInicio, lista.length, 'archivos');
      return false;
    }
  }
  props.deleteProperty(claveIdx);
  _reenumProgreso_('Informes', idxInicio, lista.length - idxInicio, lista.length, 'archivos');
  Logger.log('[Reenumeración] Informes: ' + lista.length + ' archivo(s) en la carpeta (cambiados en esta pasada: ' + cambiados + ' con ' + filasSumadas + ' fila(s), ya hechos: ' + yaHechos +
             ', sin columna Temporada o sin filas enteras: ' + sinColumna + ', con error: ' + errores + ') (Temporada += ' + deltaMeses + ').');
  return true;
}

// _nombreInformeExcluidoReenum_(nombre): PF258; true si un CSV de CSV/Informes o CSV/Tampermonkey NO debe pasar por _reenumerarInformesCSV (tiene su propio paso, es derivado o usa otra numeración).
function _nombreInformeExcluidoReenum_(nombre) {
  var n = String(nombre || '');
  // Espejos de hoja (Backup_Guerra.csv, etc.): tienen su paso propio. Los «Backup_Guerra ANTES de …» son fotos con fecha y SÍ se reenumeran (decisión de la usuaria, §PF257 punto 1).
  if (/^Backup_/.test(n) && !/^Backup_Guerra ANTES de /.test(n)) return true;
  if (/^Log_Tampermonkey_/.test(n)) return true;
  var exactos = [
    REVISION_GUERRA_CSV,                       // paso propio (PF255)
    CORRECCIONES_RIVERRACE_PENDIENTES_CSV,     // paso propio (PF255)
    CORRECCIONES_GUERRA_CSV,                   // paso propio (_reenumerarCorreccionesGuerraCSV): reconstruye también ID y las columnas de RoyaleAPI y Supercell
    'Alertas_HistorialGuerra.csv',             // paso propio (PF257)
    'HistorialGuerra_Grupal.csv',              // paso propio (PF257), vive en la carpeta Grupal
    'Correcciones_Nuevos.csv',                 // su Temporada es la de RoyaleAPI («136-2»), no cambia
    'Cache_TotalesSemana_Objetivos.csv'        // caché que se regenera (57_ReconstruirSemanaPorDias.gs)
  ];
  return exactos.indexOf(n) >= 0;
}

// _reenumerarTextoInformeCSV_(texto, deltaMeses): PF258; función pura (sin Drive). Suma deltaMeses a la columna de encabezado exacto «Temporada»/«temporada» (solo celdas enteras),
// recalcula «ID» (T_NN_S_NN_#TAG) en las filas cambiadas si la primera columna es «ID», y conserva el fin de línea y el salto final del archivo. Devuelve {texto, cambiado, filas, cambiadas, saltadas, motivo}.
function _reenumerarTextoInformeCSV_(texto, deltaMeses) {
  var res = { texto: texto, cambiado: false, filas: 0, cambiadas: 0, saltadas: 0, motivo: '' };
  var finLinea = texto.indexOf('\r\n') >= 0 ? '\r\n' : '\n';
  var terminaEnSalto = /\n$/.test(texto);
  var filas = _parseCSV(texto);
  if (!filas || filas.length < 2) { res.motivo = 'vacío'; return res; }

  var enc = filas[0], iT = -1, iS = -1, iG = -1;
  for (var c = 0; c < enc.length; c++) {
    var h = String(enc[c]).trim();
    if ((h === 'Temporada' || h === 'temporada') && iT < 0) iT = c;
    else if (h.toLowerCase() === 'semana' && iS < 0) iS = c;
    else if (h.toLowerCase() === 'tag' && iG < 0) iG = c;
  }
  if (iT < 0) { res.motivo = 'sin columna Temporada'; return res; }
  var conId = String(enc[0]).trim() === 'ID' && iS >= 0;

  for (var r = 1; r < filas.length; r++) {
    var fila = filas[r];
    res.filas++;
    if (!fila || fila.length <= iT) { res.saltadas++; continue; }
    var celda = String(fila[iT]).trim();
    if (!/^-?\d+$/.test(celda)) { if (celda !== '') res.saltadas++; continue; }
    fila[iT] = String(Number(celda) + deltaMeses);
    res.cambiadas++;
    if (conId) fila[0] = _idSemanaInforme_(fila[iT], fila[iS], iG >= 0 ? fila[iG] : '');
  }
  if (!res.cambiadas) { res.motivo = 'ninguna fila con Temporada entera'; return res; }

  res.texto = filas.map(function (fila) { return _encodeCSV([fila]); }).join(finLinea) + (terminaEnSalto ? finLinea : '');
  res.cambiado = true;
  return res;
}

// _reenumSinTiempo_(inicioPaso): PF263; true si el paso ya gastó CFG.REENUM_PRESUPUESTO_PASO_MS o si la ejecución completa (INICIO_TANDA_MS_, fijado en _ejecutarPorTandas) pasó de CFG.REENUM_VENTANA_MS.
// Así un paso que arranca tarde dentro de la tanda recibe solo el tiempo que queda y nunca se pasa de los 6 min de Apps Script; un paso que arranca primero puede usar toda la ventana.
function _reenumSinTiempo_(inicioPaso) {
  var ahora = Date.now();
  if (ahora - inicioPaso > CFG.REENUM_PRESUPUESTO_PASO_MS) return true;
  if (INICIO_TANDA_MS_ > 0 && ahora - INICIO_TANDA_MS_ > CFG.REENUM_VENTANA_MS) return true;
  return false;
}

// _reenumerarNombresJsonDrive(): PF260 (25-oct-2026); suma REENUM_DELTA_MESES al número de temporada que llevan en el NOMBRE los archivos y carpetas de JSON de Drive: archivos «T-NN  S-NN P.I-NN… - clans.json» (y currentriverrace) y carpetas «T-NN» de cada clan, incluidos los clanes
// bloqueados (por ejemplo NARANJA x: se recorren todas las subcarpetas, no solo CFG.TERNA_TAGS). Raíces: DRIVE_FOLDER_ID_ENDPOINTS y, dentro de DRIVE_FOLDER_ID_JSON, las carpetas «Anomalías» y «Otros». Solo cambia el número; fecha, hora, semana y P.I. quedan igual.
// Reanudable y sin sumar dos veces: recorre las carpetas en un orden fijo (por ID) y guarda en REENUM_JSON_IDX cuántas ya terminó; cada archivo o carpeta lleva en su descripción una marca por corrida (ANTES:<nombre viejo> y luego OK), así que un corte entre renombrar y marcar no duplica la suma.
// Devuelve false si se agotó el presupuesto (se reintenta). Las descripciones que tuvieran esos archivos se reemplazan por la marca. Sin probar en Apps Script real.
function _reenumerarNombresJsonDrive() {
  var props = PropertiesService.getScriptProperties();
  var delta = Number(props.getProperty('REENUM_DELTA_MESES'));
  var runId = props.getProperty('REENUM_RUN_ID') ||
    (props.getProperty('REENUM_NUEVA_REF') + '|' + props.getProperty('REENUM_OFFSET_VIEJO') + '|' + delta);
  var claveIdx = 'REENUM_JSON_IDX';

  var raices = [];
  try { raices.push(DriveApp.getFolderById(DRIVE_FOLDER_ID_ENDPOINTS)); }
  catch (e) { Logger.log('[Reenumeración] JSON Drive: carpeta Endpoints no accesible (' + e.message + ').'); }
  try {
    var jsonRaiz = DriveApp.getFolderById(DRIVE_FOLDER_ID_JSON);
    var nombresExtra = ['Anomalías', 'Otros'];
    for (var n = 0; n < nombresExtra.length; n++) {
      var itN = jsonRaiz.getFoldersByName(nombresExtra[n]);
      if (itN.hasNext()) raices.push(itN.next());
    }
  } catch (e2) { Logger.log('[Reenumeración] JSON Drive: carpeta JSON no accesible (' + e2.message + ').'); }

  var carpetas = [];
  for (var r = 0; r < raices.length; r++) _listarCarpetasOrdenadas_(raices[r], carpetas);

  var idxInicio = parseInt(props.getProperty(claveIdx) || '0', 10);
  if (idxInicio >= carpetas.length) idxInicio = 0;
  var inicio = Date.now();
  var reRaiz = /^T-(\d+)(\s[\s\S]*)$/;  // archivos: «T-05  S-02 P.I-07-L 13-09-2026 12.26 - Clan - clans.json»
  var reCarpeta = /^T-(\d+)$/;           // carpetas de temporada dentro de la carpeta del clan
  var cambiados = 0, saltadosNegativo = 0;

  for (var i = idxInicio; i < carpetas.length; i++) {
    var carpeta = carpetas[i];
    var it = carpeta.getFiles();
    while (it.hasNext()) {
      var f = it.next();
      if (!reRaiz.test(f.getName())) continue;
      var rf = _reenumRenombrarItem_(f, reRaiz, delta, runId);
      if (rf === 1) cambiados++; else if (rf === -1) saltadosNegativo++;
      if (_reenumSinTiempo_(inicio)) {
        Logger.log('[Reenumeración] JSON Drive: presupuesto agotado (renombrados en esta pasada: ' + cambiados + '). Se reintenta en la próxima continuación.');
        _reenumProgreso_('JSON Drive', idxInicio, i - idxInicio, carpetas.length, 'carpetas');
        props.setProperty(claveIdx, String(i)); // esta carpeta se vuelve a mirar; los ya marcados se saltan
        return false;
      }
    }
    if (reCarpeta.test(carpeta.getName())) {
      var rc = _reenumRenombrarItem_(carpeta, reCarpeta, delta, runId);
      if (rc === 1) cambiados++; else if (rc === -1) saltadosNegativo++;
    }
    props.setProperty(claveIdx, String(i + 1));
  }
  props.deleteProperty(claveIdx);
  _reenumProgreso_('JSON Drive', idxInicio, carpetas.length - idxInicio, carpetas.length, 'carpetas');
  Logger.log('[Reenumeración] JSON Drive: ' + carpetas.length + ' carpeta(s) recorridas (renombrados en esta pasada: ' + cambiados + ', sin renombrar por quedar negativos: ' + saltadosNegativo + ') (T-NN += ' + delta + ').');
  return true;
}

// _listarCarpetasOrdenadas_(carpeta, salida): PF260; agrega la carpeta y, en profundidad, sus subcarpetas ordenadas por ID (el orden no cambia al renombrar).
function _listarCarpetasOrdenadas_(carpeta, salida) {
  salida.push(carpeta);
  var hijas = [];
  var it = carpeta.getFolders();
  while (it.hasNext()) hijas.push(it.next());
  hijas.sort(function (a, b) { var x = a.getId(), y = b.getId(); return x < y ? -1 : (x > y ? 1 : 0); });
  for (var i = 0; i < hijas.length; i++) _listarCarpetasOrdenadas_(hijas[i], salida);
}

// _reenumRenombrarItem_(item, regex, delta, runId): PF260; renombra un archivo o carpeta sumando delta al número de temporada (grupo 1 de regex; grupo 2 = resto del nombre). Devuelve 1 si lo renombró, 0 si ya estaba hecho, -1 si el número quedaría negativo.
function _reenumRenombrarItem_(item, regex, delta, runId) {
  var nombre = item.getName();
  var m = regex.exec(nombre);
  if (!m) return 0;
  var ok = 'REENUM:' + runId + ':OK';
  var pre = 'REENUM:' + runId + ':ANTES:';
  var desc = item.getDescription() || '';
  if (desc === ok) return 0;
  if (desc.indexOf(pre) === 0) {
    // Se cortó entre renombrar y marcar: si el nombre ya no es el que se anotó, ya estaba renombrado.
    if (nombre !== desc.substring(pre.length)) { item.setDescription(ok); return 0; }
  } else {
    item.setDescription(pre + nombre);
  }
  var nuevoNumero = Number(m[1]) + delta;
  if (nuevoNumero < 0) { item.setDescription(''); return -1; }
  item.setName('T-' + _pad2_(nuevoNumero) + (m[2] || ''));
  item.setDescription(ok);
  return 1;
}

// _finalizarReenumeracion(): último paso; activa la nueva Ref y el Offset de RoyaleAPI y refresca Extra y Calendario. [→ Contexto_Base_Web.md §47B032]
function _finalizarReenumeracion() {
  var props = PropertiesService.getScriptProperties();
  var deltaMeses    = Number(props.getProperty('REENUM_DELTA_MESES'));
  var nuevaRefStr   = props.getProperty('REENUM_NUEVA_REF');
  var offsetViejo   = Number(props.getProperty('REENUM_OFFSET_VIEJO'));
  var offsetNuevo   = offsetViejo - deltaMeses;

  props.setProperty('CFG_REF_ACTIVO', nuevaRefStr);
  _limpiarMemoSemanasTemporada_(); // PF091: la Ref cambió; se descarta el memo de semanas por temporada
  props.setProperty('CFG_OFFSET_ROYALEAPI', String(offsetNuevo));
  _OFFSET_ROYALEAPI_MEMO = null; // H-015

  // PF264: lo que guarda la numeración vieja y no es hoja ni archivo. Se hace una sola vez por corrida (marca REENUM_PROPS_NUMERACION_HECHO), por si este paso se reintenta.
  var runIdFin = props.getProperty('REENUM_RUN_ID') || (nuevaRefStr + '|' + offsetViejo + '|' + deltaMeses);
  if (props.getProperty('REENUM_PROPS_NUMERACION_HECHO') !== runIdFin) {
    // (a) Índice en caché del cruce de meta (22_ControlCalendario.gs, PF144): sus claves 'T|S|P' apuntan a archivos que acaban de cambiar de nombre; subir la versión lo descarta.
    props.setProperty('CRUCE_META_IDX_V', String((Number(props.getProperty('CRUCE_META_IDX_V')) || 0) + 1));
    // (b) NUEVOS_CIERRE_SEMANA_T<n> (14_Nuevos_RoyaleAPI.gs): la semana cerrada de cada temporada; pasa a la temporada con el número nuevo para no cerrarla otra vez.
    var todas = props.getProperties(), movidas = [];
    Object.keys(todas).forEach(function (k) {
      var m = /^NUEVOS_CIERRE_SEMANA_T(\d+)$/.exec(k);
      if (m) movidas.push({ viejo: k, nuevo: 'NUEVOS_CIERRE_SEMANA_T' + (Number(m[1]) + deltaMeses), valor: todas[k] });
    });
    movidas.forEach(function (x) { props.deleteProperty(x.viejo); });
    movidas.forEach(function (x) { props.setProperty(x.nuevo, x.valor); });
    // (c) Avance de verificarCrrVsBackup* (59_Verificar_CRR_vs_Backup.gs): VCRR_ESTADO guarda la lista de semanas con pares temporada/semana en la numeración vieja; reanudar con ella buscaría carpetas que ya no existen.
    // Se descarta: la próxima corrida arma la lista de nuevo y omite las semanas ya verificadas por huella del JSON.
    props.deleteProperty('VCRR_ESTADO');
    // (d) §PF359: avance de aplicarCorreccionGuerraATodasLasTemporadas() (18_CorreccionGuerra.gs, cadena CORRGUERRA): CORRGUERRA_ESTADO guarda la última temporada terminada y la temporada a medias
    // con la numeración vieja. Normalmente no queda nada (la cadena tiene el candado y se limpia al terminar, al fallar o al cancelar), pero una cadena cortada por la plataforma puede dejarlo.
    // Se descarta: sin estado, la cadena vuelve a empezar desde la primera temporada y es segura (lo ya aplicado no cambia). Las filas «Reconstruido» y Revision_Guerra.csv ya los cubren sus pasos.
    props.deleteProperty('CORRGUERRA_ESTADO');
    // (e) 21-nov-2026 (PF286 punto 48): propiedades de clave literal que guardan una temporada o una clave temporada*1000+semana en la numeración vieja.
    // RS_CURSOR_INFORME y RS_CURSOR_APLICAR (57_ReconstruirSemanaPorDias.gs): última semana ya recorrida como temporada*1000+semana; con la numeración nueva el corte `ks <= desde` saltaría semanas sin recorrer. Se descartan (es lo que hace totalesSemanaPorDiasReiniciar() con ellas): la próxima corrida empieza de nuevo.
    props.deleteProperty('RS_CURSOR_INFORME');
    props.deleteProperty('RS_CURSOR_APLICAR');
    props.deleteProperty('RS_AUTO_TANDAS');
    props.deleteProperty('RS_AUTO_SIN_AVANCE');
    // WEB_ULTIMA_GUERRA_PREVIA_V1 (37_Web_API.gs): instantánea con `paraTemporada` y la temporada de la última guerra; vale 10 minutos y se recalcula desde Backup_Guerra.csv, pero se borra para que no coincida por casualidad con un número nuevo.
    _webUltimaGuerraPreviaInvalidar_();
    // PRIMERA_CONSULTA_RR (09_API_ClashRoyale.gs): mapa 'temporada|periodIndex|clanTag' → hora de la primera consulta. Se pasa a la numeración nueva (T += deltaMeses) para conservar las horas; sin esto una clave vieja coincidiría con una semana nueva y _registrarPrimeraConsultaRR_() (que nunca reemplaza) dejaría una hora ajena.
    // Marca propia (REENUM_PRIMERA_CONSULTA_HECHO) para no sumar el delta dos veces si el paso se reintenta.
    var movidasRR = 0;
    if (props.getProperty('REENUM_PRIMERA_CONSULTA_HECHO') !== runIdFin) {
      try {
        var txtRR = props.getProperty('PRIMERA_CONSULTA_RR');
        if (txtRR) {
          var mapaRR = JSON.parse(txtRR) || {}, mapaRRNuevo = {};
          Object.keys(mapaRR).forEach(function (kRR) {
            var pRR = kRR.split('|');
            if (pRR.length === 3 && isFinite(Number(pRR[0]))) { pRR[0] = String(Number(pRR[0]) + deltaMeses); movidasRR++; }
            mapaRRNuevo[pRR.join('|')] = mapaRR[kRR];
          });
          props.setProperty('PRIMERA_CONSULTA_RR', JSON.stringify(mapaRRNuevo));
        }
      } catch (eRR) {
        Logger.log('[Reenumeración] PRIMERA_CONSULTA_RR ilegible, se descarta: ' + eRR.message);
        props.deleteProperty('PRIMERA_CONSULTA_RR');
      }
      props.setProperty('REENUM_PRIMERA_CONSULTA_HECHO', runIdFin);
    }
    _PRIMERA_CONSULTA_RR_MEM = null; // la copia en memoria de 09_API_ClashRoyale.gs ya no vale
    props.setProperty('REENUM_PROPS_NUMERACION_HECHO', runIdFin);
    Logger.log('[Reenumeración] Avance de verificarCrrVsBackup* (VCRR_ESTADO) y de la corrección de Guerra (CORRGUERRA_ESTADO) descartados.');
    Logger.log('[Reenumeración] Cursores de Semana por días (RS_CURSOR_*), instantánea de la última guerra previa descartados y ' + movidasRR + ' clave(s) de PRIMERA_CONSULTA_RR pasadas a la numeración nueva (T += ' + deltaMeses + ').');
    Logger.log('[Reenumeración] Índice de cruce de meta descartado y ' + movidas.length + ' marca(s) NUEVOS_CIERRE_SEMANA_T<n> pasadas a la numeración nueva (T += ' + deltaMeses + ').');
  }

  // Refresco inmediato en pantalla, sin esperar el próximo runAll/runUpdate.
  updateExtraSheet();
  runCalendario(); // ya llama a updateCalendario2() y resaltarDiaActual() internamente

  Logger.log('[Reenumeración] Ref activo actualizado a ' + nuevaRefStr +
             ' | Offset RoyaleAPI actualizado de ' + offsetViejo + ' a ' + offsetNuevo +
             ' | Extra y Calendario refrescados.');
}

// _reenumerarTokensSemanasTorneos_(): PF268; las columnas «Semanas» de T_Lista, S_Lista y CR_Lista (y sus Backup_*.csv) guardan fichas «T<n>_S<m>» con la temporada INTERNA
// (_parseSemanasSorteo, _extraerIsosDesdeSemanasCsv en 26_Torneos_Core.gs). Sin sumarles el delta, esas fichas apuntarían a otra semana con la numeración nueva. Reanudable: marca por destino
// (REENUM_TOK_<nombre> = id de la corrida), así que un reintento no suma dos veces. Va al FINAL de PASOS_REENUMERAR_TEMPORADAS para no mover los índices de los pasos anteriores.
function _reenumerarTokensSemanasTorneos_() {
  var props = PropertiesService.getScriptProperties();
  var delta = Number(props.getProperty('REENUM_DELTA_MESES'));
  var runId = props.getProperty('REENUM_RUN_ID') ||
    (props.getProperty('REENUM_NUEVA_REF') + '|' + props.getProperty('REENUM_OFFSET_VIEJO') + '|' + delta);
  var destinos = [
    { tipo: 'hoja', nombre: CFG.SHEETS.T_LISTA,  col: TL.SEMANAS, fila: 3 },
    { tipo: 'csv',  nombre: 'Backup_T_Lista.csv',  col: TL.SEMANAS },
    { tipo: 'hoja', nombre: CFG.SHEETS.S_LISTA,  col: SL.SEMANAS, fila: 3 },
    { tipo: 'csv',  nombre: 'Backup_S_Lista.csv',  col: SL.SEMANAS },
    { tipo: 'hoja', nombre: CFG.SHEETS.CR_LISTA, col: CR.SEMANAS, fila: 4 },
    { tipo: 'csv',  nombre: 'Backup_CR_Lista.csv', col: CR.SEMANAS }
  ];
  for (var d = 0; d < destinos.length; d++) {
    var dest = destinos[d];
    var clave = 'REENUM_TOK_' + dest.nombre;
    if (props.getProperty(clave) === runId) continue; // ya hecho en esta corrida
    var cambiados = 0, saltados = 0;
    if (dest.tipo === 'hoja') {
      var sh = _getSs().getSheetByName(dest.nombre);
      if (!sh || sh.getLastRow() < dest.fila) {
        Logger.log('[Reenumeración] Fichas «Semanas» de ' + dest.nombre + ': hoja ausente o sin datos, se omite.');
      } else {
        var rango = sh.getRange(dest.fila, dest.col, sh.getLastRow() - dest.fila + 1, 1);
        var valores = rango.getValues();
        for (var i = 0; i < valores.length; i++) {
          var r = _reenumerarTokensSemanasTexto_(valores[i][0], delta);
          if (r.cambiados > 0) { valores[i][0] = r.texto; cambiados += r.cambiados; }
          saltados += r.saltados;
        }
        if (cambiados > 0) rango.setValues(valores); // solo esta columna (PF258: no se reescribe el resto de la hoja)
      }
    } else {
      var csvText = _loadCSVFromDrive(dest.nombre);
      var parsed = csvText ? _parseCSV(csvText) : null;
      if (!parsed || parsed.length < 2) {
        Logger.log('[Reenumeración] Fichas «Semanas» de ' + dest.nombre + ': no existe o está vacío, se omite.');
      } else {
        for (var j = 1; j < parsed.length; j++) {
          if (parsed[j].length < dest.col) continue;
          var rc = _reenumerarTokensSemanasTexto_(parsed[j][dest.col - 1], delta);
          if (rc.cambiados > 0) { parsed[j][dest.col - 1] = rc.texto; cambiados += rc.cambiados; }
          saltados += rc.saltados;
        }
        if (cambiados > 0) _saveCSVToDrive(dest.nombre, _encodeCSV(parsed));
      }
    }
    props.setProperty(clave, runId);
    Logger.log('[Reenumeración] Fichas «Semanas» de ' + dest.nombre + ': terminado (T += ' + delta + ')' + (saltados ? ', ' + saltados + ' sin tocar por quedar negativas' : '') + '.');
    _reenumProgreso_('Fichas «Semanas» de ' + dest.nombre + ' (destino ' + (d + 1) + ' de ' + destinos.length + ')', 0, cambiados, cambiados, 'fichas');
  }
  return true;
}

// _reenumerarTokensSemanasTexto_(texto, deltaMeses): PF268; función pura. En una lista «T3_S1,T3_S2» suma deltaMeses al número de temporada de cada ficha; lo que no tenga esa forma queda igual. Devuelve {texto, cambiados, saltados} (saltados = fichas que quedarían con temporada negativa).
function _reenumerarTokensSemanasTexto_(texto, deltaMeses) {
  var s = String(texto === null || texto === undefined ? '' : texto);
  var cambiados = 0, saltados = 0;
  if (s === '') return { texto: s, cambiados: 0, saltados: 0 };
  var partes = s.split(',').map(function (tok) {
    var t = tok.trim();
    var m = /^T(\d+)_S(\d+)$/i.exec(t);
    if (!m) return tok;
    var nuevo = Number(m[1]) + deltaMeses;
    if (nuevo < 0) { saltados++; return tok; }
    cambiados++;
    return tok.replace(t, 'T' + nuevo + '_S' + m[2]);
  });
  return { texto: partes.join(','), cambiados: cambiados, saltados: saltados };
}

// _reenumerarNombresInformes_(): PF270; renombra los archivos de CSV/Informes, CSV/Tampermonkey y las subcarpetas de Informes (Cruce_Meta, PF286 punto 40) cuyo nombre lleva la temporada interna (informes de reparación de domingo y sus respaldos). El contenido no cambia.
// Sin sumar dos veces: marca en la descripción del archivo («REENUM:<corrida>:ANTES:<nombre viejo>» y luego «…:OK»), igual que _reenumRenombrarItem_ (PF260). Son pocos archivos, se hace entero en una pasada.
function _reenumerarNombresInformes_() {
  var props = PropertiesService.getScriptProperties();
  var delta = Number(props.getProperty('REENUM_DELTA_MESES'));
  var runId = props.getProperty('REENUM_RUN_ID') ||
    (props.getProperty('REENUM_NUEVA_REF') + '|' + props.getProperty('REENUM_OFFSET_VIEJO') + '|' + delta);
  var ok = 'REENUM:' + runId + ':OK', pre = 'REENUM:' + runId + ':ANTES:';
  var subcarpetas = _subcarpetasInformesReenum_();
  var vistos = 0, renombrados = 0, yaHechos = 0, negativos = 0;
  for (var s = 0; s < subcarpetas.length; s++) {
    var carpeta = _getCsvSubcarpeta_(subcarpetas[s], false);
    if (!carpeta) { Logger.log('[Reenumeración] Nombres de informes: no existe CSV/' + subcarpetas[s] + ', se omite.'); continue; }
    var it = carpeta.getFiles();
    while (it.hasNext()) {
      var f = it.next(), nombre = f.getName();
      var desc = f.getDescription() || '';
      if (desc === ok) { vistos++; yaHechos++; continue; }
      if (desc.indexOf(pre) === 0 && nombre !== desc.substring(pre.length)) { f.setDescription(ok); vistos++; yaHechos++; continue; } // se cortó entre renombrar y marcar
      var r = _reenumerarNombreInformeTexto_(nombre, delta);
      if (r.cambios === 0 && r.negativos === 0) continue;
      vistos++;
      if (r.negativos > 0) { negativos++; continue; }
      if (desc.indexOf(pre) !== 0) f.setDescription(pre + nombre);
      f.setName(r.nombre);
      f.setDescription(ok);
      try { _csvCacheBorrar_(nombre); } catch (eCache) { /* sin caché que borrar */ }
      renombrados++;
    }
  }
  Logger.log('[Reenumeración] Nombres de informes: ' + vistos + ' archivo(s) con temporada en el nombre (renombrados ahora: ' + renombrados + ', ya hechos: ' + yaHechos + ', sin tocar por quedar negativos: ' + negativos + ') (T += ' + delta + ').');
  _reenumProgreso_('Nombres de informes', yaHechos, renombrados, vistos, 'archivos');
  return true;
}

// _reenumerarNombreInformeTexto_(nombre, deltaMeses): PF270; función pura. Suma deltaMeses al número de temporada de cada ficha «T<n>» que va seguida de «S<m>» o «_PI<m>» y precedida por inicio, espacio o «_» (por ejemplo «Reparacion_Domingo_T5S4 …» o «…_T2_PI34_T3_PI27 …»). No toca fechas ni otros números. Devuelve {nombre, cambios, negativos}.
function _reenumerarNombreInformeTexto_(nombre, deltaMeses) {
  var cambios = 0, negativos = 0;
  var nuevo = String(nombre || '').replace(/(^|[ _])T(\d+)(?=S\d|_PI\d)/g, function (todo, pre, num) {
    var n = Number(num) + deltaMeses;
    if (n < 0) { negativos++; return todo; }
    cambios++;
    return pre + 'T' + n;
  });
  return { nombre: nuevo, cambios: cambios, negativos: negativos };
}

// ----- 2.2 Directorio: ayuda de migrarDirectorioColumnaPrestamo() -----

function _migrarColumnaPrestamoEnHoja(sh, nombreHoja, headers) {
  if (!sh) { Logger.log('[Migración Préstamo] Hoja ' + nombreHoja + ' no encontrada, se omite.'); return; }

  var totalCols = 60;
  var lastCol = sh.getLastColumn();

  // Si la col 6 YA dice "Préstamo", asumir que esta hoja ya fue migrada
  // (evita mover los datos dos veces si se corre por accidente otra vez).
  var headerCol6 = String(sh.getRange(1, 6).getValue() || '').trim();
  if (headerCol6 === 'Préstamo') {
    Logger.log('[Migración Préstamo] ' + nombreHoja + ' ya migrada (col 6 = "Préstamo"), se omite.');
    return;
  }

  var lastRow = sh.getLastRow();
  if (lastRow >= 2) {
    // Verificar que la columna 59 (posición vieja) efectivamente diga
    // "Préstamo" antes de mover nada — si no coincide, la hoja no tiene el
    // layout esperado y es más seguro abortar que mover datos a ciegas.
    var headerCol59 = lastCol >= 59 ? String(sh.getRange(1, 59).getValue() || '').trim() : '';
    if (headerCol59 !== 'Préstamo') {
      Logger.log('[Migración Préstamo] ABORT en ' + nombreHoja + ': la columna 59 no dice ' +
        '"Préstamo" (dice "' + headerCol59 + '"). No se reconoce el layout esperado, no se mueve nada.');
      return;
    }

    var data = sh.getRange(2, 1, lastRow - 1, totalCols).getValues();
    var nuevaData = new Array(data.length);
    for (var i = 0; i < data.length; i++) {
      var old = data[i];
      // old (0-indexed): [0..4]=Num..Nom_Multi (5) | [5..57]=Multicuenta..Cat_disp (53) |
      //                  [58]=Préstamo (1) | [59]=Clanes_Admin (1)  →  total 60
      nuevaData[i] = old.slice(0, 5)          // col 1-5, sin cambios
        .concat([old[58]])                    // col 6 = Préstamo (antes col 59)
        .concat(old.slice(5, 58))             // col 7-59 = antes col 6-58 (Multicuenta..Cat_disp)
        .concat([old[59]]);                   // col 60 = Clanes_Admin, sin cambios
    }
    sh.getRange(2, 1, nuevaData.length, totalCols).setValues(nuevaData);
    Logger.log('[Migración Préstamo] ' + nombreHoja + ': ' + nuevaData.length + ' filas reordenadas.');
  } else {
    Logger.log('[Migración Préstamo] ' + nombreHoja + ' sin filas de datos, solo se reescribe el encabezado.');
  }

  // Reescribir encabezados YA (Administradores solo los reescribe si la
  // celda A1 está vacía — aquí se fuerza para no depender de eso).
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  applyHeaderStyle(sh, headers.length);
}

// ----- 2.3 Ids de eventos L_TT_S_SS_N_NN: plan (función pura) y escritura -----

// _marcaTiempoEvento_(fecha, hora): PURA. Devuelve los milisegundos (UTC) de fecha + hora para ordenar eventos, o NaN si la fecha no sirve. La hora que falta o no sirve cuenta como 00:00.
// Acepta fecha como Date o texto dd/mm/aaaa o aaaa-mm-dd, y hora como Date, fracción del día (hora real de la hoja) o texto HH:mm. [→ Contexto_Base_Web.md §PF286]
function _marcaTiempoEvento_(fecha, hora) {
  var ms = NaN, m;
  if (fecha instanceof Date && !isNaN(fecha.getTime())) {
    ms = Date.UTC(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  } else if (typeof fecha === 'string') {
    var tf = fecha.trim();
    if ((m = tf.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) ms = Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    else if ((m = tf.match(/^(\d{4})-(\d{2})-(\d{2})/))) ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  if (isNaN(ms)) return NaN;
  var minutos = 0;
  if (hora instanceof Date && !isNaN(hora.getTime())) minutos = hora.getHours() * 60 + hora.getMinutes();
  else if (typeof hora === 'number' && hora >= 0 && hora < 1) minutos = Math.round(hora * 1440);
  else if (typeof hora === 'string' && (m = hora.trim().match(/(\d{1,2}):(\d{2})/))) minutos = Number(m[1]) * 60 + Number(m[2]);
  return ms + minutos * 60000;
}

// _planIdsEventoLista_(filas): PURA (no lee ni escribe hojas). filas = [{ indice: fila de la hoja, id: 'T_027_1_01', temporada: valor de la columna Temporada, fecha, hora }, ...] de UNA hoja, en el orden de la hoja.
// Devuelve { cambios: [{ indice, viejo, nuevo, renumerado }], avisos: [texto] }. Reglas (PF286, decisión de la usuaria del 28-oct-2026): la temporada del id sale de la columna Temporada (si está vacía o no es positiva se conserva la del id);
// la semana y el número salen del id; un par A/D de CR_Lista (misma temporada, semana y número en el id) es UN evento y SIEMPRE conserva el mismo sufijo: si un lado choca con otro evento, se renumera el par entero aunque el otro lado no choque, y si solo existe una fila del par se cambia esa y se avisa;
// si dos eventos distintos quedan con la misma temporada, semana y número, el que ya tiene el formato nuevo conserva su número y, entre los demás, cede (recibe el siguiente número libre de ese grupo) el de fecha y hora más recientes (de un par cuenta su fila más reciente); si falta la fecha, cede el que está más abajo.
// Ids repetidos en la misma hoja o que no son ids de evento no se tocan. [→ Contexto_Base_Web.md §PF286]
function _planIdsEventoLista_(filas) {
  var avisos = [], cambios = [];
  var cuenta = {};
  for (var i = 0; i < filas.length; i++) {
    var idI = String(filas[i].id === undefined || filas[i].id === null ? '' : filas[i].id).trim();
    if (idI) cuenta[idI] = (cuenta[idI] || 0) + 1;
  }
  var eventos = {}, listaEventos = [], avisadoDuplicado = {};
  for (var j = 0; j < filas.length; j++) {
    var f = filas[j];
    var idTxt = String(f.id === undefined || f.id === null ? '' : f.id).trim();
    if (!idTxt) continue;
    var p = _idEventoParsear_(idTxt);
    if (!p) { avisos.push('fila ' + f.indice + ': «' + idTxt + '» no es un id de evento; se deja igual'); continue; }
    if (cuenta[idTxt] > 1) {
      if (!avisadoDuplicado[idTxt]) { avisos.push('el id ' + idTxt + ' está repetido en la hoja; no se reescribe ninguna de sus filas'); avisadoDuplicado[idTxt] = true; }
      continue;
    }
    var tTxt = String(f.temporada === undefined || f.temporada === null ? '' : f.temporada).trim();
    var t = Number(tTxt);
    if (tTxt === '' || !isFinite(t) || t <= 0) { t = p.temporada; avisos.push('fila ' + f.indice + ' (' + idTxt + '): la columna Temporada no sirve («' + tTxt + '»); se conserva la temporada del id'); }
    var semanaEv = (Number(f.semana) > 0) ? Math.floor(Number(f.semana)) : p.semana; // semana forzada con forzarSemanaIdEvento(); sin ella, la del id
    var clave = p.temporada + '|' + p.semana + '|' + p.numero;
    var ev = eventos[clave];
    var k = 0;
    while (ev && ev.letras[p.letra] !== undefined) { k++; ev = eventos[clave + '#' + k]; }
    var claveFinal = k ? clave + '#' + k : clave;
    if (!ev) { ev = { t: t, semana: semanaEv, numero: p.numero, primeraFila: f.indice, yaNuevo: p.nuevo, tiempo: NaN, letras: {}, filas: [] }; eventos[claveFinal] = ev; listaEventos.push(ev); }
    else if (ev.t !== t) avisos.push('fila ' + f.indice + ' (' + idTxt + '): la columna Temporada (' + t + ') difiere de la de su pareja (' + ev.t + '); el par usa la temporada ' + ev.t);
    if (p.nuevo) ev.yaNuevo = true;
    var tiempoFila = _marcaTiempoEvento_(f.fecha, f.hora);
    if (isFinite(tiempoFila) && (!isFinite(ev.tiempo) || tiempoFila > ev.tiempo)) ev.tiempo = tiempoFila;
    ev.letras[p.letra] = f.indice;
    ev.filas.push({ indice: f.indice, letra: p.letra, viejo: idTxt });
  }
  var grupos = {}, ordenGrupos = [];
  listaEventos.forEach(function (ev) {
    var g = ev.t + '|' + ev.semana;
    if (!grupos[g]) { grupos[g] = []; ordenGrupos.push(g); }
    grupos[g].push(ev);
  });
  ordenGrupos.forEach(function (g) {
    var evs = grupos[g];
    // Primero los eventos que ya tienen el formato nuevo (su id puede estar citado y conservan su número), luego por número; con el mismo número conserva el de fecha y hora más antiguas (cede el más reciente) y, sin fecha, el que está más arriba.
    evs.sort(function (a, b) {
      var porTiempo = (isFinite(a.tiempo) && isFinite(b.tiempo)) ? (a.tiempo - b.tiempo) : 0;
      return (Number(b.yaNuevo) - Number(a.yaNuevo)) || (a.numero - b.numero) || porTiempo || (a.primeraFila - b.primeraFila);
    });
    var max = 0;
    evs.forEach(function (ev) { if (ev.numero > max) max = ev.numero; });
    var usados = {};
    evs.forEach(function (ev) {
      ev.nuevoNumero = ev.numero;
      ev.renumerado = false;
      if (usados[ev.nuevoNumero]) { max++; ev.nuevoNumero = max; ev.renumerado = true; }
      usados[ev.nuevoNumero] = true;
      if (ev.renumerado && ev.filas.length === 1 && (ev.filas[0].letra === 'A' || ev.filas[0].letra === 'D')) {
        avisos.push('el par ' + ev.filas[0].viejo + ' está incompleto (solo la fila ' + ev.filas[0].indice + '); se cambió esa fila al número ' + ev.nuevoNumero);
      }
      ev.filas.forEach(function (fi) {
        var nuevo = _idEventoConstruir_(fi.letra, ev.t, ev.semana, ev.nuevoNumero);
        if (nuevo !== fi.viejo) cambios.push({ indice: fi.indice, viejo: fi.viejo, nuevo: nuevo, renumerado: ev.renumerado });
      });
    });
  });
  cambios.sort(function (a, b) { return a.indice - b.indice; });
  return { cambios: cambios, avisos: avisos };
}

// _correrMigracionIdsEvento_(nombreFn, aplicar): envoltorio de migrarIdsEventoRevisar() y migrarIdsEvento(). Solo la versión que escribe toma el candado de ejecución. [→ Contexto_Base_Web.md §PF286]
function _correrMigracionIdsEvento_(nombreFn, aplicar) {
  if (aplicar && !_adquirirLockEjecucion(nombreFn)) {
    Logger.log('[Ids evento] ' + nombreFn + '(): NO se inicia (hay otra ejecución en curso o una reenumeración). Reintenta cuando el registro diga «Completada».');
    return;
  }
  try {
    _migrarIdsEvento_(aplicar);
  } catch (e) {
    Logger.log('[Ids evento] ERROR en ' + nombreFn + '(): ' + e.message + (aplicar ? ' — puede haber quedado a medias: vuelve a correr migrarIdsEventoRevisar() para ver qué falta (la herramienta es repetible).' : ''));
  } finally {
    if (aplicar) _liberarLockEjecucion();
  }
}

// _migrarIdsEvento_(aplicar): devuelve la cantidad de errores (0 = todo bien). Lee los ids de las tres listas, arma el plan con _planIdsEventoLista_(), y con aplicar = true escribe SOLO la columna de ids de cada hoja (nunca la hoja entera), actualiza las citas y rehace los respaldos. [→ Contexto_Base_Web.md §PF286]
function _migrarIdsEvento_(aplicar) {
  var ss = _getSs();
  var tag = aplicar ? '[Ids evento]' : '[Ids evento · solo revisar]';
  var listas = [
    { nombre: CFG.SHEETS.T_LISTA,  primera: 3, colId: TL.ID, colTemp: TL.TEMPORADA, colFecha: TL.FECHA, colHora: TL.HORA },
    { nombre: CFG.SHEETS.S_LISTA,  primera: 3, colId: SL.ID, colTemp: SL.TEMPORADA, colFecha: SL.FECHA, colHora: SL.HORA },
    { nombre: CFG.SHEETS.CR_LISTA, primera: 4, colId: CR.ID, colTemp: CR.TEMPORADA, colFecha: CR.FECHA, colHora: CR.HORA }
  ];
  var mapa = {}, planes = [], totalCambios = 0, errores = 0;
  var forzadas = _leerSemanasForzadasIdEvento_();
  var nForzadas = Object.keys(forzadas).length;
  if (nForzadas) Logger.log(tag + ' Semanas forzadas pendientes: ' + JSON.stringify(forzadas));
  listas.forEach(function (l) {
    var sh = ss.getSheetByName(l.nombre);
    if (!sh) { Logger.log(tag + ' Hoja ' + l.nombre + ' no encontrada; se omite.'); return; }
    var ultima = sh.getLastRow();
    if (ultima < l.primera) { Logger.log(tag + ' ' + l.nombre + ': sin filas de datos.'); return; }
    var n = ultima - l.primera + 1;
    var ids = sh.getRange(l.primera, l.colId, n, 1).getValues();
    var temps = sh.getRange(l.primera, l.colTemp, n, 1).getValues();
    var fechas = sh.getRange(l.primera, l.colFecha, n, 1).getValues();
    var horas = sh.getRange(l.primera, l.colHora, n, 1).getValues();
    var filas = [];
    for (var i = 0; i < n; i++) filas.push({ indice: l.primera + i, id: ids[i][0], temporada: temps[i][0], fecha: fechas[i][0], hora: horas[i][0], semana: forzadas[String(ids[i][0] || '').trim()] });
    var plan = _planIdsEventoLista_(filas);
    plan.cambios.forEach(function (c) { mapa[c.viejo] = c.nuevo; });
    totalCambios += plan.cambios.length;
    var renum = plan.cambios.filter(function (c) { return c.renumerado; }).length;
    Logger.log(tag + ' ' + l.nombre + ': ' + n + ' fila(s), ' + plan.cambios.length + ' id(s) a reescribir (' + renum + ' con número nuevo por choque), ' + plan.avisos.length + ' aviso(s).');
    plan.cambios.slice(0, 15).forEach(function (c) { Logger.log(tag + '   fila ' + c.indice + ': ' + c.viejo + ' → ' + c.nuevo + (c.renumerado ? ' (número nuevo por choque)' : '')); });
    if (plan.cambios.length > 15) Logger.log(tag + '   … y ' + (plan.cambios.length - 15) + ' más.');
    plan.avisos.slice(0, 15).forEach(function (a) { Logger.log(tag + '   AVISO: ' + a); });
    planes.push({ lista: l, sh: sh, ids: ids, plan: plan });
  });

  // Citas en otras hojas (se leen y, si aplica, se escriben SOLO esas columnas).
  var citas = [
    { nombre: CFG.SHEETS.T_ASISTENCIA,  primera: 2, col: TA.ID },
    { nombre: CFG.SHEETS.S_ASISTENCIA,  primera: 2, col: SA.ID },
    { nombre: CFG.SHEETS.T_RESOLUCIONES, primera: 2, col: TR.ID_TORNEO },
    { nombre: CFG.SHEETS.S_LISTA,        primera: 3, col: SL.ID_2 },
    // Par_CR (PF286 punto 40): id A_… del par de CR_Lista que generó cada propuesta. Sin esta cita, «Verificar» y «Realizado» no encontrarían las propuestas tras reenumerar.
    { nombre: CFG.SHEETS.ASCENSOS,       primera: 2, col: ASC.PAR_ID }
  ];

  var tocadas = totalCambios > 0;
  citas.forEach(function (c) {
    try {
      var sh = ss.getSheetByName(c.nombre);
      if (!sh) { Logger.log(tag + ' Hoja ' + c.nombre + ' no encontrada; se omiten sus citas.'); return; }
      var ultima = sh.getLastRow();
      if (ultima < c.primera) return;
      if (sh.getMaxColumns() < c.col) { Logger.log(tag + ' ' + c.nombre + ': la hoja aún no tiene la columna ' + c.col + '; se omite su cita.'); return; }
      var rango = sh.getRange(c.primera, c.col, ultima - c.primera + 1, 1);
      var vals = rango.getValues();
      var r = _aplicarMapaIdsEnColumna_(vals, mapa);
      Logger.log(tag + ' ' + c.nombre + ' (columna ' + c.col + '): ' + r.cambiadas + ' cita(s) a reescribir, ' + r.huerfanas.length + ' sin id correspondiente.');
      r.huerfanas.slice(0, 10).forEach(function (h) { Logger.log(tag + '   AVISO: «' + h + '» no coincide con ningún id de la lista; se deja igual'); });
      if (aplicar && r.cambiadas) { rango.setValues(vals); }
    } catch (e) {
      errores++;
      Logger.log(tag + ' ERROR en las citas de ' + c.nombre + ': ' + e.message);
    }
  });

  try {
    var shExtra = ss.getSheetByName(CFG.SHEETS.EXTRA);
    if (shExtra && shExtra.getLastRow() >= 2) {
      var rangoE = shExtra.getRange(2, 20, 1, 4); // Torneo/Sorteo/Ascenso/Descenso _Vigente_ID (ver _getIdVigenteExtra y _getIdVigenteExtraCR)
      var valsE = rangoE.getValues();
      var rE = _aplicarMapaIdsEnColumna_([[valsE[0][0]], [valsE[0][1]], [valsE[0][2]], [valsE[0][3]]], mapa, true);
      for (var q = 0; q < 4; q++) valsE[0][q] = rE.valores[q][0];
      Logger.log(tag + ' Extra (Vigente_ID): ' + rE.cambiadas + ' valor(es) a reescribir.');
      if (aplicar && rE.cambiadas) rangoE.setValues(valsE);
    }
  } catch (eE) {
    errores++;
    Logger.log(tag + ' ERROR en Extra: ' + eE.message);
  }

  // Las listas se escriben AL FINAL: son el punto de confirmación. Si la ejecución se corta antes, las listas siguen con los ids viejos, el plan se recalcula igual al repetir
  // y las citas que ya estaban reescritas no se tocan (ya tienen el formato nuevo). Escribirlas primero dejaría citas viejas sin mapa para corregirlas.
  if (aplicar && errores > 0) {
    Logger.log(tag + ' NO se reescriben las listas porque falló la escritura de ' + errores + ' cita(s) o de Extra; las listas siguen con los ids viejos. Repite la migración.');
    return errores;
  }
  if (aplicar) {
    planes.forEach(function (pl) {
      if (!pl.plan.cambios.length) return;
      pl.plan.cambios.forEach(function (c) { pl.ids[c.indice - pl.lista.primera][0] = c.nuevo; });
      pl.sh.getRange(pl.lista.primera, pl.lista.colId, pl.ids.length, 1).setValues(pl.ids);
      Logger.log(tag + ' ' + pl.lista.nombre + ': columna de ids reescrita (' + pl.plan.cambios.length + ' celda(s)).');
    });
  }

  if (!aplicar) {
    Logger.log(tag + ' Fin de la revisión: no se escribió nada. Si el plan es correcto, corre migrarIdsEvento().');
    return errores;
  }
  // La protección por claves de los respaldos de asistencia bloquearía este caso (las claves viejas ya no están en la hoja): se omite SOLO durante estos respaldos.
  _BACKUP_OMITIR_CHECK_CLAVES_ = true;
  try {
    ['T_LISTA', 'S_LISTA', 'CR_LISTA', 'T_ASISTENCIA', 'S_ASISTENCIA', 'EXTRA'].forEach(function (clave) {
      try { respaldarIndiceYProtegidasCSV(clave); }
      catch (eB) { errores++; Logger.log(tag + ' ERROR rehaciendo el respaldo ' + clave + ': ' + eB.message + ' (repite la migración).'); }
    });
  } finally {
    _BACKUP_OMITIR_CHECK_CLAVES_ = false;
  }
  if (errores === 0 && nForzadas) {
    var restantes = _leerSemanasForzadasIdEvento_();
    planes.forEach(function (pl) { pl.plan.cambios.forEach(function (c) { delete restantes[c.viejo]; }); });
    PropertiesService.getScriptProperties().setProperty(SEMANAS_FORZADAS_PROP_, JSON.stringify(restantes));
    Logger.log(tag + ' Semanas forzadas aplicadas y quitadas de la propiedad.');
  }
  Logger.log(tag + ' Terminado: ' + totalCambios + ' id(s) reescrito(s)' + (errores ? ' con ' + errores + ' error(es)' : '') + '. Backup_T_Resoluciones.csv se rehace con la sincronización diaria de respaldos.');
  return errores;
}

// _migrarIdsEventoPaso_(): último paso de la reenumeración de temporadas (PASOS_REENUMERAR_TEMPORADAS). La reenumeración ya tiene el candado de ejecución, así que no lo pide; si algo falla lanza el error para que la cadena no se dé por completa con ids viejos (la migración es repetible). [→ Contexto_Base_Web.md §PF286]
function _migrarIdsEventoPaso_() {
  var errores = _migrarIdsEvento_(true);
  if (errores > 0) throw new Error('[Ids evento] la migración de ids terminó con ' + errores + ' error(es); repite la reenumeración o corre migrarIdsEvento() cuando el registro diga «Completada».');
}

// _aplicarMapaIdsEnColumna_(vals, mapa, sinHuerfanas): PURA. vals = [[valor], ...] (se modifica en sitio con los ids nuevos). Devuelve { cambiadas, huerfanas, valores }.
// Un valor es «huérfano» si no está vacío, no está en el mapa y no tiene ya el formato nuevo (puede ser el id de un evento borrado de la lista). [→ Contexto_Base_Web.md §PF286]
function _aplicarMapaIdsEnColumna_(vals, mapa, sinHuerfanas) {
  var cambiadas = 0, huerfanas = [];
  for (var i = 0; i < vals.length; i++) {
    var v = String(vals[i][0] === undefined || vals[i][0] === null ? '' : vals[i][0]).trim();
    if (!v) continue;
    if (Object.prototype.hasOwnProperty.call(mapa, v)) { vals[i][0] = mapa[v]; cambiadas++; continue; }
    if (sinHuerfanas) continue;
    var p = _idEventoParsear_(v);
    if (p && !p.nuevo) huerfanas.push(v);
  }
  return { cambiadas: cambiadas, huerfanas: huerfanas, valores: vals };
}


// ----- 2.4 Temporada de T_Lista según la fecha (29-oct-2026): envoltorio y escritura -----

// _correrCorregirTemporadaTLista_(nombreFn, aplicar): envoltorio de corregirTemporadaTListaRevisar() y corregirTemporadaTLista(). Solo la versión que escribe toma el candado de ejecución.
function _correrCorregirTemporadaTLista_(nombreFn, aplicar) {
  if (aplicar && !_adquirirLockEjecucion(nombreFn)) {
    Logger.log('[Temporada T_Lista] ' + nombreFn + '(): NO se inicia (hay otra ejecución en curso o una reenumeración). Reintenta cuando el registro diga «Completada».');
    return;
  }
  try {
    _corregirTemporadaTLista_(aplicar);
  } catch (e) {
    Logger.log('[Temporada T_Lista] ERROR en ' + nombreFn + '(): ' + e.message + (aplicar ? ' — vuelve a correr corregirTemporadaTListaRevisar() para ver qué falta (la herramienta es repetible).' : ''));
  } finally {
    if (aplicar) _liberarLockEjecucion();
  }
}

// _fechaLocalDeCelda_(valor): PURA. Fecha (sin hora) de una celda Date o de un texto dd/mm/aaaa o aaaa-mm-dd; null si no sirve.
function _fechaLocalDeCelda_(valor) {
  var ms = _marcaTiempoEvento_(valor, null);
  if (isNaN(ms)) return null;
  var d = new Date(ms);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

// _corregirTemporadaFichaSemanas_(texto, actual, esperada): PURA. Cambia el número de temporada de cada ficha «T<n>_S<m>» de Semanas a `esperada`, pero SOLO si todas las fichas repiten el valor equivocado `actual`
// (si las fichas ya tienen otra temporada, se respetan: pueden ser semanas evaluadas de la temporada anterior). Devuelve { texto, cambiado }.
function _corregirTemporadaFichaSemanas_(texto, actual, esperada) {
  var original = String(texto || '');
  var fichas = original.match(/T\d+_S\d+/g);
  if (!fichas || !fichas.length) return { texto: original, cambiado: false };
  for (var i = 0; i < fichas.length; i++) {
    if (Number(fichas[i].match(/^T(\d+)_/)[1]) !== actual) return { texto: original, cambiado: false };
  }
  return { texto: original.replace(/T\d+_S(\d+)/g, 'T' + esperada + '_S$1'), cambiado: true };
}

// _cfgListasTemporada_(): las tres listas de eventos cuya Temporada debe salir de la fecha de cada fila (primera = primera fila de datos). T_Lista y S_Lista tienen encabezado de 2 filas; CR_Lista, de 3.
function _cfgListasTemporada_() {
  return [
    { clave: 'T_LISTA',  etiqueta: 'T_Lista',  hoja: CFG.SHEETS.T_LISTA,  M: TL, primera: 3 },
    { clave: 'S_LISTA',  etiqueta: 'S_Lista',  hoja: CFG.SHEETS.S_LISTA,  M: SL, primera: 3 },
    { clave: 'CR_LISTA', etiqueta: 'CR_Lista', hoja: CFG.SHEETS.CR_LISTA, M: CR, primera: 4 }
  ];
}

// _guardaReferenciaTemporadas_(tag): true si la referencia actual de temporadas (CFG_REF_ACTIVO) da T21 para el 04/05/2026 (mayo = 21 … octubre = 26). OJO: este control describe la numeración vigente al 29-oct-2026;
// después de la próxima reenumeración habrá que actualizar la fecha y la temporada de control (por eso la reenumeración, que acaba de fijar la referencia, la omite).
function _guardaReferenciaTemporadas_(tag) {
  var controlMayo = _calcularTemporadaParaFecha(new Date(2026, 4, 4));
  if (controlMayo !== 21) {
    Logger.log(tag + ' ERROR: con la referencia actual (CFG_REF_ACTIVO), el 04/05/2026 da T' + controlMayo + ' y debería dar T21 (mayo = 21 … octubre = 26). No se escribe nada: revisa esa propiedad.');
    return false;
  }
  return true;
}

// _corregirTemporadaTLista_(aplicar): T_Lista sola (herramienta manual corregirTemporadaTLista*). Devuelve la cantidad de errores (0 = todo bien).
function _corregirTemporadaTLista_(aplicar) {
  var tag = aplicar ? '[Temporada T_Lista]' : '[Temporada T_Lista · solo revisar]';
  if (!_guardaReferenciaTemporadas_(tag)) return 1;
  return _corregirTemporadaListaPorFecha_(aplicar, _cfgListasTemporada_()[0]);
}

// _corregirTemporadaListas_(aplicar, omitirGuarda): T_Lista, S_Lista y CR_Lista (herramienta manual corregirTemporadaListasPorFecha* y paso de la reenumeración, que omite la guarda). Devuelve la cantidad de errores.
function _corregirTemporadaListas_(aplicar, omitirGuarda) {
  var tag = aplicar ? '[Temporada listas]' : '[Temporada listas · solo revisar]';
  if (!omitirGuarda && !_guardaReferenciaTemporadas_(tag)) return 1;
  var errores = 0;
  _cfgListasTemporada_().forEach(function (cfg) { errores += _corregirTemporadaListaPorFecha_(aplicar, cfg); });
  return errores;
}

// _corregirTemporadaListaPorFecha_(aplicar, cfg): devuelve la cantidad de errores (0 = todo bien). Lee Temporada, Fecha, Semanas e ID de UNA lista (cfg de _cfgListasTemporada_()), calcula la temporada de cada fecha con
// _calcularTemporadaParaFecha() y, con aplicar = true, escribe solo las columnas Temporada y Semanas (nunca la hoja entera) y rehace el respaldo CSV de esa lista.
function _corregirTemporadaListaPorFecha_(aplicar, cfg) {
  var M = cfg.M;
  var tag = (aplicar ? '[Temporada ' : '[Temporada ') + cfg.etiqueta + (aplicar ? ']' : ' · solo revisar]');
  var errores = 0;

  var sh = _getSs().getSheetByName(cfg.hoja);
  if (!sh) { Logger.log(tag + ' Hoja ' + cfg.hoja + ' no encontrada.'); return 1; }
  var primera = cfg.primera;
  var ultima = sh.getLastRow();
  if (ultima < primera) { Logger.log(tag + ' ' + cfg.etiqueta + ' sin filas de datos.'); return 0; }
  var n = ultima - primera + 1;
  var rTemp = sh.getRange(primera, M.TEMPORADA, n, 1);
  var rSem = sh.getRange(primera, M.SEMANAS, n, 1);
  var temps = rTemp.getValues();
  var sems = rSem.getValues();
  var fechas = sh.getRange(primera, M.FECHA, n, 1).getValues();
  var ids = sh.getRange(primera, M.ID, n, 1).getValues();

  var cambiosTemp = 0, cambiosSem = 0, avisos = 0;
  for (var i = 0; i < n; i++) {
    var fila = primera + i;
    var f = _fechaLocalDeCelda_(fechas[i][0]);
    if (!f) {
      if (String(fechas[i][0] || '').trim() !== '' || String(ids[i][0] || '').trim() !== '') { avisos++; Logger.log(tag + ' Fila ' + fila + ': la fecha no sirve («' + fechas[i][0] + '»); no se toca.'); }
      continue;
    }
    var esperada = _calcularTemporadaParaFecha(f);
    var actual = Number(temps[i][0]) || 0;
    var txt = Utilities.formatDate(f, 'America/Lima', 'dd/MM/yyyy');
    var detalle = tag + ' Fila ' + fila + ' (' + txt + ', id ' + (ids[i][0] || '—') + '): ';
    if (actual !== esperada) {
      temps[i][0] = esperada;
      cambiosTemp++;
      detalle += 'Temporada ' + actual + ' → ' + esperada;
      var rf = _corregirTemporadaFichaSemanas_(sems[i][0], actual, esperada);
      if (rf.cambiado) { detalle += '; Semanas «' + sems[i][0] + '» → «' + rf.texto + '»'; sems[i][0] = rf.texto; cambiosSem++; }
    } else {
      detalle += 'Temporada ' + actual + ' ya correcta';
    }
    var p = _idEventoParsear_(ids[i][0]);
    if (p) {
      var semanaFecha = _calcularSemanaTorneo(f, esperada);
      if (p.semana !== semanaFecha) { avisos++; detalle += ' · AVISO: la semana del id es la ' + p.semana + ' y la de la fecha es la ' + semanaFecha + ' (no se cambia aquí; si es lo que quieres, corre forzarSemanaIdEvento(\'' + ids[i][0] + '\', ' + semanaFecha + '))'; }
      detalle += ' · id esperado con migrarIdsEvento(): ' + _idEventoConstruir_(p.letra, esperada, p.semana, p.numero);
    }
    Logger.log(detalle);
  }

  Logger.log(tag + ' Resumen: ' + cambiosTemp + ' temporada(s) por corregir, ' + cambiosSem + ' ficha(s) de Semanas, ' + avisos + ' aviso(s).');
  if (!aplicar) {
    Logger.log(tag + ' Fin de la revisión: no se escribió nada.');
    return errores;
  }
  if (cambiosTemp > 0) {
    rTemp.setValues(temps); // solo la columna Temporada (PF258: nunca la hoja entera)
    if (cambiosSem > 0) rSem.setValues(sems);
    Logger.log(tag + ' Escrito: ' + cambiosTemp + ' temporada(s) y ' + cambiosSem + ' ficha(s) de Semanas.');
  }
  try { respaldarIndiceYProtegidasCSV(cfg.clave); Logger.log(tag + ' Respaldo CSV de ' + cfg.etiqueta + ' rehecho desde la hoja.'); }
  catch (eB) { errores++; Logger.log(tag + ' ERROR rehaciendo el respaldo de ' + cfg.etiqueta + ': ' + eB.message + ' (repite la herramienta).'); }
  Logger.log(tag + ' Terminado.');
  return errores;
}


// ----- 2.5 Semana forzada de un id de evento (29-oct-2026) -----

// _leerSemanasForzadasIdEvento_(): devuelve { 'T_22_S_02_N_01': 3, … } desde la propiedad (objeto vacío si no hay o está dañada). Solo cuentan los valores enteros de 1 a 6.
function _leerSemanasForzadasIdEvento_() {
  var crudo = PropertiesService.getScriptProperties().getProperty(SEMANAS_FORZADAS_PROP_);
  var salida = {};
  if (!crudo) return salida;
  try {
    var obj = JSON.parse(crudo);
    Object.keys(obj || {}).forEach(function (k) {
      var v = Math.floor(Number(obj[k]));
      if (isFinite(v) && v >= 1 && v <= 6) salida[k] = v;
    });
  } catch (e) { Logger.log('[Ids evento] La propiedad ' + SEMANAS_FORZADAS_PROP_ + ' está dañada; se ignora: ' + e.message); }
  return salida;
}


// ----- 2.6 T_Asistencia alineada con T_Lista (29-oct-2026): plan (función pura), envoltorio y escritura -----

// _claveDiaCelda_(valor): PURA. 'aaaa-mm-dd' del día de una celda Date o de un texto dd/mm/aaaa o aaaa-mm-dd; '' si no sirve.
function _claveDiaCelda_(valor) {
  var d = _fechaLocalDeCelda_(valor);
  if (!d) return '';
  var dos = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate());
}

// _planAlinearAsistencia_(torneos, filas): PURA. torneos = { id: { temporada: Number, dia: 'aaaa-mm-dd', repetido: bool } } (de T_Lista); filas = [{ indice, id, temporada, dia }] (de T_Asistencia).
// Devuelve { cambios: [{ indice, id, temporada (nueva o null si no cambia), dia (nuevo o null) }], resumen: { id: { filas, cambiaTemporada, cambiaFecha, temporadaVieja, temporadaNueva, diaViejo, diaNuevo } }, sinTorneo: [id], repetidos: [id] }.
function _planAlinearAsistencia_(torneos, filas) {
  var cambios = [], resumen = {}, sinTorneo = [], repetidos = [], visto = {};
  filas.forEach(function (f) {
    var id = String(f.id || '').trim();
    if (!id) return;
    var t = torneos[id];
    if (!t) { if (!visto[id]) { sinTorneo.push(id); visto[id] = true; } return; }
    if (t.repetido) { if (!visto[id]) { repetidos.push(id); visto[id] = true; } return; }
    var nuevaTemp = (Number(f.temporada) !== t.temporada && t.temporada > 0) ? t.temporada : null;
    var nuevoDia = (t.dia && f.dia !== t.dia) ? t.dia : null;
    if (nuevaTemp === null && nuevoDia === null) return;
    cambios.push({ indice: f.indice, id: id, temporada: nuevaTemp, dia: nuevoDia });
    var r = resumen[id] || (resumen[id] = { filas: 0, cambiaTemporada: 0, cambiaFecha: 0 });
    r.filas++;
    if (nuevaTemp !== null) { r.cambiaTemporada++; r.temporadaVieja = f.temporada; r.temporadaNueva = nuevaTemp; }
    if (nuevoDia !== null) { r.cambiaFecha++; r.diaViejo = f.dia || '(vacía)'; r.diaNuevo = nuevoDia; }
  });
  return { cambios: cambios, resumen: resumen, sinTorneo: sinTorneo, repetidos: repetidos };
}

// _correrAlinearTAsistencia_(nombreFn, aplicar): envoltorio de las dos funciones públicas; solo la que escribe toma el candado de ejecución.
function _correrAlinearTAsistencia_(nombreFn, aplicar) {
  if (aplicar && !_adquirirLockEjecucion(nombreFn)) {
    Logger.log('[Asistencia T] ' + nombreFn + '(): NO se inicia (hay otra ejecución en curso o una reenumeración). Reintenta cuando el registro diga «Completada».');
    return;
  }
  try {
    _alinearTAsistenciaConTLista_(aplicar);
  } catch (e) {
    Logger.log('[Asistencia T] ERROR en ' + nombreFn + '(): ' + e.message + (aplicar ? ' — vuelve a correr alinearTAsistenciaConTListaRevisar() para ver qué falta (la herramienta es repetible).' : ''));
  } finally {
    if (aplicar) _liberarLockEjecucion();
  }
}

// _cfgAsistenciasTemporada_(): las asistencias que citan un evento por id (T_Asistencia y S_Asistencia, encabezado de 1 fila); lista = lista de _cfgListasTemporada_() de donde sale la Temporada y la Fecha de cada id.
function _cfgAsistenciasTemporada_() {
  var listas = _cfgListasTemporada_();
  return [
    { clave: 'T_ASISTENCIA', etiqueta: 'T_Asistencia', hoja: CFG.SHEETS.T_ASISTENCIA, M: TA, lista: listas[0] },
    { clave: 'S_ASISTENCIA', etiqueta: 'S_Asistencia', hoja: CFG.SHEETS.S_ASISTENCIA, M: SA, lista: listas[1] }
  ];
}

// _alinearTAsistenciaConTLista_(aplicar): T_Asistencia sola (herramienta manual alinearTAsistenciaConTLista*). Devuelve la cantidad de errores.
function _alinearTAsistenciaConTLista_(aplicar) {
  return _alinearAsistenciaConLista_(aplicar, _cfgAsistenciasTemporada_()[0]);
}

// _alinearAsistencias_(aplicar): T_Asistencia y S_Asistencia (herramienta manual alinearAsistenciasConListas* y paso de la reenumeración). Devuelve la cantidad de errores.
function _alinearAsistencias_(aplicar) {
  var errores = 0;
  _cfgAsistenciasTemporada_().forEach(function (cfg) { errores += _alinearAsistenciaConLista_(aplicar, cfg); });
  return errores;
}

// _alinearAsistenciaConLista_(aplicar, cfg): devuelve la cantidad de errores (0 = todo bien). Lee la lista (id, Temporada, Fecha) y la asistencia de cfg y, con aplicar = true, escribe SOLO las columnas Temporada y Fecha de la asistencia
// (nunca la hoja entera) y rehace su respaldo CSV.
function _alinearAsistenciaConLista_(aplicar, cfg) {
  var tag = '[Asistencia ' + cfg.etiqueta + (aplicar ? ']' : ' · solo revisar]');
  var errores = 0;
  var ss = _getSs();
  var L = cfg.lista, ML = L.M, MA = cfg.M;
  var shL = ss.getSheetByName(L.hoja);
  var shA = ss.getSheetByName(cfg.hoja);
  if (!shL || !shA) { Logger.log(tag + ' Falta la hoja ' + L.hoja + ' o ' + cfg.hoja + '.'); return 1; }
  var ultL = shL.getLastRow(), ultA = shA.getLastRow();
  if (ultL < L.primera || ultA < 2) { Logger.log(tag + ' ' + L.etiqueta + ' o ' + cfg.etiqueta + ' sin filas de datos.'); return 0; }

  var nL = ultL - L.primera + 1;
  var idsL = shL.getRange(L.primera, ML.ID, nL, 1).getValues();
  var tempsL = shL.getRange(L.primera, ML.TEMPORADA, nL, 1).getValues();
  var fechasL = shL.getRange(L.primera, ML.FECHA, nL, 1).getValues();
  var torneos = {}, fechaValor = {};
  for (var i = 0; i < nL; i++) {
    var id = String(idsL[i][0] || '').trim();
    if (!id) continue;
    if (torneos[id]) { torneos[id].repetido = true; continue; }
    torneos[id] = { temporada: Number(tempsL[i][0]) || 0, dia: _claveDiaCelda_(fechasL[i][0]), repetido: false };
    fechaValor[id] = fechasL[i][0];
  }

  var nA = ultA - 1;
  var rTemp = shA.getRange(2, MA.TEMPORADA, nA, 1), rFecha = shA.getRange(2, MA.FECHA, nA, 1);
  var temps = rTemp.getValues(), fechas = rFecha.getValues();
  var idsA = shA.getRange(2, MA.ID, nA, 1).getValues();
  var filas = [];
  for (var j = 0; j < nA; j++) filas.push({ indice: 2 + j, id: idsA[j][0], temporada: temps[j][0], dia: _claveDiaCelda_(fechas[j][0]) });

  var plan = _planAlinearAsistencia_(torneos, filas);
  Object.keys(plan.resumen).forEach(function (id) {
    var r = plan.resumen[id], partes = [];
    if (r.cambiaTemporada) partes.push('Temporada ' + r.temporadaVieja + ' → ' + r.temporadaNueva + ' (' + r.cambiaTemporada + ' fila(s))');
    if (r.cambiaFecha) partes.push('Fecha ' + r.diaViejo + ' → ' + r.diaNuevo + ' (' + r.cambiaFecha + ' fila(s))');
    Logger.log(tag + ' ' + id + ': ' + r.filas + ' fila(s) por corregir: ' + partes.join('; '));
  });
  plan.sinTorneo.forEach(function (id) { Logger.log(tag + ' AVISO: el id ' + id + ' de ' + cfg.etiqueta + ' no está en ' + L.etiqueta + '; no se toca.'); });
  plan.repetidos.forEach(function (id) { Logger.log(tag + ' AVISO: el id ' + id + ' está repetido en ' + L.etiqueta + '; no se toca.'); });
  Logger.log(tag + ' Resumen: ' + plan.cambios.length + ' fila(s) de ' + cfg.etiqueta + ' por corregir en ' + Object.keys(plan.resumen).length + ' torneo(s), ' + plan.sinTorneo.length + ' id(s) sin torneo, ' + plan.repetidos.length + ' repetido(s).');

  if (!aplicar) {
    Logger.log(tag + ' Fin de la revisión: no se escribió nada.');
    return errores;
  }
  if (plan.cambios.length) {
    var cambiaT = false, cambiaF = false;
    plan.cambios.forEach(function (c) {
      var k = c.indice - 2;
      if (c.temporada !== null) { temps[k][0] = c.temporada; cambiaT = true; }
      if (c.dia !== null) {
        var v = fechaValor[c.id];
        fechas[k][0] = (v instanceof Date) ? v : _fechaLocalDeCelda_(v);
        cambiaF = true;
      }
    });
    if (cambiaT) rTemp.setValues(temps); // solo esa columna (PF258: nunca la hoja entera)
    if (cambiaF) rFecha.setValues(fechas);
    Logger.log(tag + ' Escrito: ' + plan.cambios.length + ' fila(s) de ' + cfg.etiqueta + '.');
  }
  try { respaldarIndiceYProtegidasCSV(cfg.clave); Logger.log(tag + ' Respaldo CSV de ' + cfg.etiqueta + ' rehecho desde la hoja.'); }
  catch (eB) { errores++; Logger.log(tag + ' ERROR rehaciendo el respaldo de ' + cfg.etiqueta + ': ' + eB.message + ' (repite la herramienta).'); }
  Logger.log(tag + ' Terminado.');
  return errores;
}


// _correrHerramientaTemporada_(nombreFn, aplicar, fn): envoltorio de las herramientas 1.6; solo la versión que escribe toma el candado de ejecución. fn(aplicar) devuelve la cantidad de errores.
function _correrHerramientaTemporada_(nombreFn, aplicar, fn) {
  if (aplicar && !_adquirirLockEjecucion(nombreFn)) {
    Logger.log('[Temporada] ' + nombreFn + '(): NO se inicia (hay otra ejecución en curso o una reenumeración). Reintenta cuando el registro diga «Completada».');
    return;
  }
  try {
    var errores = fn(aplicar);
    Logger.log('[Temporada] ' + nombreFn + '(): ' + (errores ? 'terminó con ' + errores + ' error(es); revisa el registro.' : 'terminó sin errores.') + (aplicar ? '' : ' No se escribió nada.'));
  } catch (e) {
    Logger.log('[Temporada] ERROR en ' + nombreFn + '(): ' + e.message + (aplicar ? ' — vuelve a correr la versión «Revisar» para ver qué falta (la herramienta es repetible).' : ''));
  } finally {
    if (aplicar) _liberarLockEjecucion();
  }
}


// ----- 2.8 Fecha, Hora y fichas de Semanas limpias (29-oct-2026): ayudas puras y escritura -----

// _normalizarHoraCelda_(v): PURA salvo Utilities. Si v es un Date con año distinto de 1899 (fecha completa en una columna que debería traer solo la hora), devuelve { cambia: true, valor: fracción del día (0 a <1), texto: 'HH:mm' };
// en cualquier otro caso { cambia: false }. La fracción (21:00 = 0.875) es el valor de «solo hora» de la hoja, sin el desfase horario de 1899.
function _normalizarHoraCelda_(v) {
  if (!(v instanceof Date) || isNaN(v.getTime())) return { cambia: false };
  if (Utilities.formatDate(v, 'America/Lima', 'yyyy') === '1899') return { cambia: false };
  var h = Number(Utilities.formatDate(v, 'America/Lima', 'HH')), m = Number(Utilities.formatDate(v, 'America/Lima', 'mm')), sg = Number(Utilities.formatDate(v, 'America/Lima', 'ss'));
  return { cambia: true, valor: (h * 3600 + m * 60 + sg) / 86400, texto: Utilities.formatDate(v, 'America/Lima', 'HH:mm') };
}

// _normalizarFechaCelda_(v): PURA salvo Utilities. Si v es un Date con hora distinta de 00:00 (en Lima), devuelve { cambia: true, valor: Date del mismo día a las 00:00 }; si no, { cambia: false }.
function _normalizarFechaCelda_(v) {
  if (!(v instanceof Date) || isNaN(v.getTime())) return { cambia: false };
  if (Utilities.formatDate(v, 'America/Lima', 'HH:mm:ss') === '00:00:00') return { cambia: false };
  return { cambia: true, valor: Utilities.parseDate(Utilities.formatDate(v, 'America/Lima', 'yyyy-MM-dd'), 'America/Lima', 'yyyy-MM-dd') }; // medianoche de Lima, sin depender de la zona del proyecto
}

// _ordenarFichasSemanas_(texto): PURA. Si el texto son solo fichas «T<n>_S<m>» separadas por coma y no están en orden ascendente (temporada y luego semana), devuelve { cambia: true, texto: ordenado }; si no, { cambia: false }.
function _ordenarFichasSemanas_(texto) {
  var original = String(texto || '').trim();
  if (!original) return { cambia: false };
  var partes = original.split(',').map(function (x) { return x.trim(); });
  for (var i = 0; i < partes.length; i++) if (!/^T\d+_S\d+$/.test(partes[i])) return { cambia: false };
  var ordenadas = partes.slice().sort(function (a, b) {
    var ma = a.match(/^T(\d+)_S(\d+)$/), mb = b.match(/^T(\d+)_S(\d+)$/);
    return (Number(ma[1]) - Number(mb[1])) || (Number(ma[2]) - Number(mb[2]));
  });
  var nuevo = ordenadas.join(',');
  return (nuevo === partes.join(',')) ? { cambia: false } : { cambia: true, texto: nuevo };
}

// _normalizarFechaHoraListas_(aplicar): devuelve la cantidad de errores. Recorre T_Lista, S_Lista y CR_Lista (_cfgListasTemporada_()); con aplicar = true escribe solo las celdas que cambian y rehace el respaldo de cada lista cambiada.
function _normalizarFechaHoraListas_(aplicar) {
  var errores = 0;
  _cfgListasTemporada_().forEach(function (cfg) {
    var tag = '[Fecha/Hora ' + cfg.etiqueta + (aplicar ? ']' : ' · solo revisar]');
    var sh = _getSs().getSheetByName(cfg.hoja);
    if (!sh) { Logger.log(tag + ' Hoja ' + cfg.hoja + ' no encontrada.'); errores++; return; }
    var ultima = sh.getLastRow(), primera = cfg.primera;
    if (ultima < primera) { Logger.log(tag + ' sin filas de datos.'); return; }
    var n = ultima - primera + 1, M = cfg.M;
    var fechas = sh.getRange(primera, M.FECHA, n, 1).getValues();
    var horas = sh.getRange(primera, M.HORA, n, 1).getValues();
    var semanas = sh.getRange(primera, M.SEMANAS, n, 1).getValues();
    var ids = sh.getRange(primera, M.ID, n, 1).getValues();
    var cambios = [];
    for (var i = 0; i < n; i++) {
      var fila = primera + i, idTxt = (ids[i][0] || '—');
      var rf = _normalizarFechaCelda_(fechas[i][0]);
      if (rf.cambia) { cambios.push({ fila: fila, col: M.FECHA, valor: rf.valor }); Logger.log(tag + ' Fila ' + fila + ' (id ' + idTxt + '): Fecha con hora → solo el día ' + Utilities.formatDate(rf.valor, 'America/Lima', 'dd/MM/yyyy')); }
      var rh = _normalizarHoraCelda_(horas[i][0]);
      if (rh.cambia) { cambios.push({ fila: fila, col: M.HORA, valor: rh.valor }); Logger.log(tag + ' Fila ' + fila + ' (id ' + idTxt + '): Hora con fecha completa → solo la hora ' + rh.texto); }
      var rs = _ordenarFichasSemanas_(semanas[i][0]);
      if (rs.cambia) { cambios.push({ fila: fila, col: M.SEMANAS, valor: rs.texto }); Logger.log(tag + ' Fila ' + fila + ' (id ' + idTxt + '): Semanas «' + semanas[i][0] + '» → «' + rs.texto + '»'); }
    }
    Logger.log(tag + ' Resumen: ' + cambios.length + ' celda(s) por corregir.');
    if (!aplicar || !cambios.length) return;
    cambios.forEach(function (c) { sh.getRange(c.fila, c.col).setValue(c.valor); }); // celda por celda: no se reescriben columnas enteras (las horas de 1899 sufrirían desfase horario)
    Logger.log(tag + ' Escrito: ' + cambios.length + ' celda(s).');
    try { respaldarIndiceYProtegidasCSV(cfg.clave); Logger.log(tag + ' Respaldo CSV de ' + cfg.etiqueta + ' rehecho desde la hoja.'); }
    catch (eB) { errores++; Logger.log(tag + ' ERROR rehaciendo el respaldo de ' + cfg.etiqueta + ': ' + eB.message + ' (repite la herramienta).'); }
  });
  return errores;
}

// ----- 2.9 Numeración de lo grupal alineada con la vigente (1-nov-2026): lectura, alineación y escritura -----

// _alinearNumeracionGrupal_(aplicar): herramienta alinearNumeracionGrupal*. Devuelve la cantidad de errores (0 = todo bien). Las partes puras son _historialGuerraGrupalAlinearFilas_() y _jsonGrupalAlinearDoc_() (20_HistorialGuerraJugador.gs). [→ Contexto_Base_Web.md §PF323]
// Seguridad: se niega si hay una reenumeración sin terminar (el offset todavía no es el final) o si la referencia de temporadas no pasa _guardaReferenciaTemporadas_().
function _alinearNumeracionGrupal_(aplicar) {
  var tag = aplicar ? '[Numeración grupal]' : '[Numeración grupal · solo revisar]';
  if (_reenumeracionEnCurso_()) {
    Logger.log(tag + ' ERROR: hay una reenumeración de temporadas sin terminar (REENUM_PASO). Termínala primero con reanudarReenumerarTemporadas(); no se hace nada.');
    return 1;
  }
  if (!_guardaReferenciaTemporadas_(tag)) return 1;
  var offset = _getTemporadaOffsetRoyaleApi();
  var errores = 0, conflictos = [];
  var ahora = Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd HH:mm:ss');
  Logger.log(tag + ' Offset de RoyaleAPI vigente = ' + offset + ': TemporadaInterna = TemporadaRoyaleAPI - ' + offset + '.');

  // 1) HistorialGuerra_Grupal.csv
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    errores++;
    Logger.log(tag + ' ERROR: no se obtuvo el lock para HistorialGuerra_Grupal.csv; vuelve a correr la herramienta.');
  } else {
    try {
      var texto = _loadHistorialGuerraGrupalCSV();
      if (!texto) {
        Logger.log(tag + ' HistorialGuerra_Grupal.csv: no existe todavía en CSV/Tampermonkey; se omite.');
      } else {
        var filas = _parseCSV(texto);
        var r = _historialGuerraGrupalAlinearFilas_(filas, offset);
        Logger.log(tag + ' HistorialGuerra_Grupal.csv: ' + Math.max(0, filas.length - 1) + ' fila(s); con otra numeración: ' + r.cambiadas + '; sin TemporadaRoyaleAPI (no se tocan): ' + r.sinReferencia +
          '; filas repetidas juntadas: ' + r.fusionadas + '; valores distintos para revisión: ' + r.conflictos.length + '.');
        var conflictosCsv = r.conflictos.map(function (c) { return _entradaRevisionCsvGrupal_(c, ahora); });
        if (!aplicar) conflictos = conflictos.concat(conflictosCsv);
        if (aplicar && (r.cambiadas > 0 || r.fusionadas > 0)) {
          if (conflictosCsv.length) { // primero la revisión: el valor que se descarta del CSV solo queda guardado ahí; si falla, no se escribe el CSV
            var rc = _registrarRevisionGuerra_(conflictosCsv);
            Logger.log(tag + ' Revision_Guerra.csv (CSV grupal): ' + rc.nuevas + ' nueva(s), ' + rc.actualizadas + ' actualizada(s), ' + rc.sinCambio + ' sin cambio.');
          }
          _saveHistorialGuerraGrupalCSV(_encodeCSV(r.filas));
          Logger.log(tag + ' HistorialGuerra_Grupal.csv: escrito (' + (r.filas.length - 1) + ' fila(s)).');
        }
      }
    } catch (eCsv) {
      errores++;
      Logger.log(tag + ' ERROR en HistorialGuerra_Grupal.csv: ' + eCsv.message);
    } finally {
      lock.releaseLock();
    }
  }

  // 2) JSON grupales por clan
  try {
    var it = _getHistorialGuerraGrupalJsonFolder_().getFiles();
    var archivos = [];
    while (it.hasNext()) { var f = it.next(); if (/^Grupal - .+\.json$/i.test(f.getName())) archivos.push(f); }
    archivos.sort(function (a, b) { return a.getName() < b.getName() ? -1 : (a.getName() > b.getName() ? 1 : 0); });
    if (!archivos.length) Logger.log(tag + ' JSON grupales por clan: no hay ninguno todavía; se omite.');
    archivos.forEach(function (archivo) {
      try {
        var doc = JSON.parse(archivo.getBlob().getDataAsString('UTF-8'));
        if (!doc || !Array.isArray(doc.semanas)) { Logger.log(tag + ' «' + archivo.getName() + '»: no tiene semanas; se omite.'); return; }
        var rj = _jsonGrupalAlinearDoc_(doc, offset, ahora);
        Logger.log(tag + ' «' + archivo.getName() + '»: semanas con otra numeración: ' + rj.semanas + '; sin temporadaRoyaleAPI (no se tocan): ' + rj.sinReferencia + '; semanas repetidas juntadas: ' + rj.fusionadas +
          '; valores distintos para revisión: ' + rj.conflictos.length + '.');
        rj.conflictos.forEach(function (c) { conflictos.push(_entradaRevisionJsonGrupal_(c, ahora)); });
        if (aplicar && rj.cambioDoc) {
          _setContentConConteo_(archivo, JSON.stringify(doc, null, 2));
          Logger.log(tag + ' «' + archivo.getName() + '»: escrito.');
        }
      } catch (eArch) {
        errores++;
        Logger.log(tag + ' ERROR en «' + archivo.getName() + '»: ' + eArch.message + '; queda sin alinear.');
      }
    });
  } catch (eJson) {
    errores++;
    Logger.log(tag + ' ERROR leyendo la carpeta de los JSON grupales: ' + eJson.message);
  }

  // 3) Valores distintos de los JSON a Revision_Guerra.csv (en el CSV ya se registraron antes de escribirlo; nada se pierde en silencio)
  if (conflictos.length) {
    if (!aplicar) {
      Logger.log(tag + ' Irían a Revision_Guerra.csv (Pendiente): ' + conflictos.length + ' valor(es) distinto(s).');
    } else {
      try {
        var rr = _registrarRevisionGuerraConCandado_(conflictos);
        Logger.log(tag + ' Revision_Guerra.csv: ' + rr.nuevas + ' nueva(s), ' + rr.actualizadas + ' actualizada(s), ' + rr.sinCambio + ' sin cambio.');
      } catch (eRev) {
        errores++;
        Logger.log(tag + ' ERROR escribiendo Revision_Guerra.csv: ' + eRev.message + '. Los valores quedan en los JSON (campo alternativas); vuelve a correr la herramienta.');
      }
    }
  }
  return errores;
}
