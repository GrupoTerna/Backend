/**
 * 57_ReconstruirSemanaPorDias.gs
 *
 * Reconstruye, por jugador y clan, los ataques, barcos y fame de CADA día de una semana de guerra (jueves a domingo) en
 * Backup_Guerra.csv a partir de lo registrado, del total semanal de RoyaleAPI y, si existe, de CurrentRiverRace.
 * Reemplaza a la escritura de «AplicarTotalesSemana_Historial» (que solo ponía el total en la última fila). Contexto_Base_Web.md §PF139.
 *
 * Entradas (Drive):
 *   aplicarTotalesSemanaDesdeHistorialInforme() -> SOLO INFORMA: CSV de series y CSV del plan. No escribe nada en el Backup.
 *   aplicarTotalesSemanaDesdeHistorialAplicar() -> respaldo previo, escribe, y verifica releyendo el CSV.
 *   (las dos llaman a _totSemanaPorDias_(aplicar); sus nombres se mantienen y están en 48_Herramientas_Debug.gs)
 *
 * El modelo (decisiones de la usuaria, 21-oct-2026):
 *  - Cada día es una terna (ataques, barcos, fame) de la tabla de fame (_fameTablaDia_()). No se editan por separado.
 *  - El acumulado de la semana al final del domingo es el total CERRADO de RoyaleAPI (los JSON que ya lee completarDomingoDesdeJsonRoyaleApi; una semana sin cerrar no se toca).
 *  - Cada fila registrada es un acumulado al momento de registrarla. Si el registro fue temprano, le faltan ataques o medallas: el verdadero
 *    acumulado de ese día es MAYOR que el registrado. Si no, es igual. Se sabe cuál es el caso por las diferencias:
 *    AtaquesSemana - AtaquesHoy de una fila = ataques hechos hasta el día anterior (jueves = viernes, y así).
 *  - Una fila puede traer el acumulado de un día POSTERIOR (el total puesto en la última fila que existía, como pasó en T3 S1 a S3): se prueba
 *    que cada fila corresponda a su día o a uno de los días siguientes hasta la próxima fila (primero lo menos desplazado).
 *  - Se buscan TODAS las combinaciones de ternas de los cuatro días que cumplan eso y sumen el total. Con una sola, es definitiva
 *    («Solución única»). Con varias, se elige la que menos cambia lo registrado y, a igualdad, la que reparte de domingo a jueves
 *    («Solución estimada»). Los días con la misma terna en todas las soluciones se marcan «única» aunque la semana sea ambigua.
 *  - CurrentRiverRace (módulo 56), si hay, fija los ataques y la fame de cada día que tenga dato. Si con eso no hay solución, se avisa
 *    y se reparte sin él (misma decisión de las tandas anteriores de §PF139).
 *    §PF183 (2-nov-2026; desde el 3-nov-2026 también Aplicar): las capturas se separan por clan y CurrentRiverRace se prueba primero entre los estrictos, luego lo estricto sin él y solo después los relajados, con CurrentRiverRace primero (RS_NIVELES_CRR_PRIMERO).
 *    §PF183 (2-nov-2026; desde el 3-nov-2026 también Aplicar): en las series de RS_CRR_MANDA (decididas una a una por la usuaria) CurrentRiverRace manda sobre las filas de la hoja (RS_NIVEL_CRR_MANDA): las filas ya no limitan el reparto.
 *  - Se corrigen las filas existentes que no coinciden y se CREAN las que faltan (Origen 'Reconstruido - Solución ...').
 *  - Si ningún reparto cumple los registros y el total, no se escribe y la serie queda en el informe y en Revision_Guerra.csv.
 * Reutiliza de 55_Reparar_DiasConExceso.gs la agrupación, la creación de filas, la aplicación del plan y la verificación.
 *
 * Pasadas (21-oct-2026, Contexto_Base_Web.md §PF139, tanda 5): en Apps Script no alcanza el tiempo para todas las series en una corrida. Se recorre por
 * semanas; al pasar RS_MS_LIMITE (o RS_FILAS_CORTE filas a escribir, §PF183) se corta al empezar otra semana y el avance queda en la propiedad RS_CURSOR_INFORME o RS_CURSOR_APLICAR. Se vuelve a
 * correr la misma función hasta que el log diga TERMINADO. Lo leído de los JSON queda 6 horas en Cache_TotalesSemana_Objetivos.csv.
 * totalesSemanaPorDiasReiniciar() borra el avance y esa caché.
 */

// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 28-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Reinicio del avance y de la caché de totales (las dos que aplican la reconstrucción, aplicarTotalesSemanaDesdeHistorialInforme() y aplicarTotalesSemanaDesdeHistorialAplicar(), están en 48_Herramientas_Debug.gs)
//  Parte 2 — Funciones que no se corren a mano
//    - Entrada (Drive): _totSemanaPorDias_, que llaman las dos funciones de 48_Herramientas_Debug.gs
//    - Totales objetivo de cada semana (JSON de RoyaleAPI y su caché)
//    - Series que no se tocan y clave de semana
//    - Plan del reparto por día (planificar, resolver por niveles y comparar soluciones)
//    - Avance entre corridas
// Dentro de cada tema, en el orden en que se espera ejecutarlas. Al reordenar no se cambió el código de ninguna función.

var RS_MAX_FILAS = 4500;     // tope de filas a modificar + crear en una escritura (si se pasa, no se escribe nada); 3-nov-2026: subido de 2 500 para la tanda de T21 S2 a T26 S1 (3 742 filas); la de T1 a T21 S1 trae más de 7 800 por crear y sigue bloqueada hasta revisarla
var RS_MS_LIMITE = 150000;   // tiempo máximo desde que empieza la corrida (ms) para EMPEZAR otra semana; lo que falte se hace en la corrida siguiente (queda margen para escribir y verificar)
// §PF183 (3-nov-2026): corte por filas. La pasada también se corta al empezar otra semana cuando ya lleva RS_FILAS_CORTE filas a modificar o crear, para que ninguna pase de RS_MAX_FILAS (con el corte solo por tiempo,
// una pasada llegó a 6 437 filas y Aplicar se habría negado a escribir sin guardar el avance). Queda margen de 1 500 filas para la semana que se estaba recorriendo (la mayor vista trae 720).
var RS_FILAS_CORTE = 3000;
var RS_CACHE_ARCHIVO = 'Cache_TotalesSemana_Objetivos.csv';   // totales cerrados leidos de los JSON de RoyaleAPI (se reutilizan para no releer 231 archivos en cada corrida)
var RS_CACHE_MS = 6 * 3600 * 1000;   // vigencia de ese archivo (6 horas)
var RS_HANDLER_CONT_INFORME = '_continuarTotalesSemanaInforme';   // activador de una sola vez que sigue el informe en la tanda siguiente (§PF183)
var RS_AUTO_PROP = 'RS_AUTO_TANDAS';   // tandas automáticas seguidas del informe (se reinicia al empezar a mano)
var RS_VIGILANTE_MS = 8 * 60 * 1000;   // si una tanda muere por tiempo, este activador la retoma (pasa del máximo de 6 minutos de una ejecución)
var RS_AUTO_SIN_AVANCE = 'RS_AUTO_SIN_AVANCE';   // { c: semana de arranque, n: veces seguidas que arrancó en la misma }; con 3 se detiene
var RS_AUTO_MAX = 60;   // tope de tandas automáticas seguidas: si se pasa, se detiene y se sigue a mano
var RS_CURSOR_PROP = 'RS_CURSOR_';   // propiedad del script: ultima semana ya recorrida (sufijo INFORME o APLICAR)

var RS_NIVELES = [
  { nombre: 'estricto con AtaquesHoy y CurrentRiverRace', estricto: true, hoy: true, crr: true },
  { nombre: 'estricto con AtaquesHoy', estricto: true, hoy: true, crr: false },
  { nombre: 'estricto sin AtaquesHoy', estricto: true, hoy: false, crr: false },
  { nombre: 'relajado con AtaquesHoy', estricto: false, hoy: true, crr: false },
  { nombre: 'relajado sin AtaquesHoy', estricto: false, hoy: false, crr: false }
];

// §PF183 (2-nov-2026): niveles con CurrentRiverRace PRIMERO dentro de cada rigor, como decidió la usuaria en §PF303 (los JSON crudos pesan más que las filas ya reconstruidas del Backup).
// Con RS_NIVELES, si el AtaquesHoy de una fila ya registrada chocaba con la captura, se descartaba CurrentRiverRace entero. Orden decidido el 2-nov-2026: primero los estrictos con
// CurrentRiverRace, luego los estrictos sin él y solo después los relajados (primero con CurrentRiverRace). Así una captura de un solo día no reescribe una serie que ya cuadra en un
// nivel estricto, y lo relajado solo se usa cuando ningún estricto tiene reparto. Lo usan el informe y Aplicar (opciones.crrNuevo, desde el 3-nov-2026); RS_NIVELES queda para la comparación «CRR CAMBIA».
var RS_NIVELES_CRR_PRIMERO = [
  { nombre: 'estricto con AtaquesHoy y CurrentRiverRace', estricto: true, hoy: true, crr: true },
  { nombre: 'estricto sin AtaquesHoy y CurrentRiverRace', estricto: true, hoy: false, crr: true },
  { nombre: 'estricto con AtaquesHoy', estricto: true, hoy: true, crr: false },
  { nombre: 'estricto sin AtaquesHoy', estricto: true, hoy: false, crr: false },
  { nombre: 'relajado con AtaquesHoy y CurrentRiverRace', estricto: false, hoy: true, crr: true },
  { nombre: 'relajado sin AtaquesHoy y CurrentRiverRace', estricto: false, hoy: false, crr: true },
  { nombre: 'relajado con AtaquesHoy', estricto: false, hoy: true, crr: false },
  { nombre: 'relajado sin AtaquesHoy', estricto: false, hoy: false, crr: false }
];

// §PF183 (2-nov-2026; desde el 3-nov-2026 también Aplicar): nivel para las series en que la usuaria decidió que mandan las capturas de CurrentRiverRace sobre las filas de la hoja (regla 1 de los consolidados).
// Con ignorarFilas las filas registradas no limitan el reparto (solo se usan para contar cuántas cambian). Se prueba PRIMERO y solo en las series de RS_CRR_MANDA; el criterio general no cambia.
// Motivo: una fila de la hoja actúa como cota mínima del acumulado, así que si la hoja tiene un ataque de más ningún nivel con CurrentRiverRace tiene solución y se repartía sin él.
var RS_NIVEL_CRR_MANDA = { nombre: 'CurrentRiverRace manda sobre las filas de la hoja', estricto: false, hoy: false, crr: true, ignorarFilas: true };
// Series decididas. Clave: temporada|semana|tag del jugador|tag del clan de la serie. Contrastación y motivo: Contexto_Base_Web.md §PF183.
var RS_CRR_MANDA = {
  '24|5|#J8V9PQJP9|#GQQPPJGR': true,   // GrupoXTerna™3: el ataque es del viernes (la fila J de la hoja se leyó ya cambiado el día)
  '24|5|#829GQP0JL|#GCRG8L00': true    // Grupo乂Terna™: viernes 3, sábado 4, domingo 4 según las capturas (V, S y D de la hoja son «Corregido»)
};

// §PF183 (2-nov-2026): series que Aplicar NO escribe aunque el informe las resuelva; quedan como alarma en Revision_Guerra.csv para revisarlas a mano (decisión de la usuaria: «sí»).
// Motivo: o llevan mucha estimación (3 a 512 soluciones y días sin captura propia) o pisarían una fila «Original» de la hoja, que puede estar leída con el día de juego cambiado.
// Clave: temporada|semana|tag del jugador|tag del clan de la serie. Solo la usa Aplicar (opciones.excluirLista); el informe las sigue mostrando como se escribirían.
var RS_EXCLUIR_APLICAR = {
  '22|5|#V0UJ0RPVP|#GQQPPJGR': 'estimada: 30 soluciones y solo la captura del domingo',
  '23|2|#PGLYYV9Q0|#GYCU9YRG': 'estimada: 9 soluciones y dias sin captura propia',
  '23|2|#V20GJRC9Y|#GCRG8L00': 'estimada: 3 soluciones y dias sin captura propia',
  '23|3|#GLPC8YQGV|#GCRG8L00': 'estimada: 512 soluciones, hoja vacia y ninguna captura del clan',
  '24|4|#22C090RVJ|#GCRG8L00': 'estimada: 33 soluciones y solo la captura del domingo',
  '24|4|#JCUPQ88J|#GCRG8L00': 'pisaria una fila Original de la hoja (dia S)',
  '24|5|#2C982888C|#GCRG8L00': 'pisaria una fila Original de la hoja (dia J)',
  '24|2|#2C982888C|#GCRG8L00': 'sin filas en la hoja y una sola captura; el reparto depende de la regla del domingo sin fame',
  '24|1|#VCLRVUCLG|#GG99LCJY': 'la verificacion de Aplicar la rechazo (3-nov-2026): el dia D quedaba con 2 ataques, 0 barcos y 0 de fame, que no estan en la tabla de fame'
};

var _rsCatalogo_ = null;
var _rsCatalogoSinFame_ = null;
var _rsTagPorNombre_ = null;
var _rsNombreSinTag_ = {};   // nombres de clan de la hoja sin tag, para avisar una sola vez por ejecución

// =============================================================================
// PARTE 1 — FUNCIONES QUE SE CORREN A MANO
// =============================================================================

// ---------------------------------------------------------------------------------------------------------------
// REINICIO DEL AVANCE Y DE LA CACHÉ DE TOTALES
// ---------------------------------------------------------------------------------------------------------------

/** Borra el avance de las dos funciones y el archivo de totales leidos de los JSON: la proxima corrida empieza desde cero y relee los JSON. */
function totalesSemanaPorDiasReiniciar() {
  var p = PropertiesService.getScriptProperties();
  _borrarTriggersDeContinuacion(RS_HANDLER_CONT_INFORME); p.deleteProperty(RS_AUTO_PROP); p.deleteProperty(RS_AUTO_SIN_AVANCE);
  p.deleteProperty(RS_CURSOR_PROP + 'INFORME'); p.deleteProperty(RS_CURSOR_PROP + 'APLICAR');
  try { if (_csvBuscarArchivo_(RS_CACHE_ARCHIVO)) _saveCSVToDrive(RS_CACHE_ARCHIVO, 'Creado\n'); } catch (e) { Logger.log('[Semana por dias] No se pudo vaciar ' + RS_CACHE_ARCHIVO + ': ' + e.message); }
  Logger.log('[Semana por dias] Avance borrado. La proxima corrida empieza desde la primera semana y vuelve a leer los JSON de RoyaleAPI.');
}

// =============================================================================
// PARTE 2 — FUNCIONES QUE NO SE CORREN A MANO
// =============================================================================

// ---------------------------------------------------------------------------------------------------------------
// ENTRADA (Drive)
// ---------------------------------------------------------------------------------------------------------------

function _totSemanaPorDias_(aplicar, esContinuacion) {
  // §PF764 (H-032): al aplicar toma la marca de ejecución que respeta runGuerra() (no solo el candado del script, que runGuerra no mira); el informe y sus continuaciones no escriben datos y quedan como estaban.
  if (aplicar) return _ejecutarConLockManual_('aplicarTotalesSemanaDesdeHistorialAplicar', function () { return _totSemanaPorDiasImpl_(aplicar, esContinuacion); });
  return _totSemanaPorDiasImpl_(aplicar, esContinuacion);
}

function _totSemanaPorDiasImpl_(aplicar, esContinuacion) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('[Semana por dias] Hay otra ejecucion en curso; se cancela para no pisar datos. Reintentar en unos minutos.'); return; }
  try {
    if (!aplicar && !esContinuacion) { try { var pAuto = PropertiesService.getScriptProperties(); pAuto.deleteProperty(RS_AUTO_PROP); pAuto.deleteProperty(RS_AUTO_SIN_AVANCE); } catch (eAuto) { /* sin contador: el tope de tandas se cuenta desde cero */ } }
    if (!aplicar) _rsVigilanteInforme_();
    var t0 = Date.now();
    var marca = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH.mm.ss');
    var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
    if (!csvText) { Logger.log('[Semana por dias] No se encontro Backup_Guerra.csv; no se hace nada.'); return; }
    var parsed = _parseCSV(csvText);
    if (!parsed || parsed.length < 2) { Logger.log('[Semana por dias] Backup_Guerra.csv esta vacio; no se hace nada.'); return; }
    var encabezado = parsed[0], filas = parsed.slice(1);
    for (var a = 0; a < filas.length; a++) { while (filas[a].length < GUERRA_TOTAL_COLS) filas[a].push(''); }
    var copiaAntes = filas.map(function (r) { return r.slice(); });

    var objetivos = _rsObjetivos(filas, _rsClavesHoja());
    if (!objetivos) { Logger.log('[Semana por dias] ABORT: se agoto el tiempo leyendo los JSON de RoyaleAPI. No se escribio nada.'); return; }
    var tipoCursor = aplicar ? 'APLICAR' : 'INFORME';
    // §PF183: el catálogo del domingo sin fame solo se usa en el informe (aplicar = false) hasta comparar Revision_Guerra.csv antes y después.
    // §PF183: lo nuevo de CurrentRiverRace (capturas por clan y niveles con CurrentRiverRace primero) va solo en el informe, igual que el domingo sin fame, hasta comparar cuántas series cambian.
    // §PF183 (3-nov-2026): las reglas nuevas (capturas de clan vacío fuera, capturas por clan, niveles con CurrentRiverRace primero y domingo sin fame) pasan también a Aplicar, con RS_EXCLUIR_APLICAR apartada.
    _CRR_DESCARTAR_CLAN_VACIO_ = true;
    var plan = _rsPlanificar(filas, objetivos, { usarCrr: true, usarCierre: true, crrNuevo: true, excluirLista: !!aplicar, t0: t0, desde: _rsCursorLeer_(tipoCursor) });
    var idxDe = new Map();
    for (var q = 0; q < filas.length; q++) idxDe.set(filas[q], q);
    plan.casos.forEach(function (c) { c.ops.forEach(function (op) { if (op.existe) op.idxAntes = idxDe.get(op.fila); }); });
    var nCrear = 0, nModificar = 0, cuenta = {};
    plan.series.forEach(function (s) { nCrear += s.nCrear; nModificar += s.nMod; var k = s.clase + ' / ' + s.accion; cuenta[k] = (cuenta[k] || 0) + 1; });
    var resumenSeries = Object.keys(cuenta).sort().map(function (k) { return k + ': ' + cuenta[k]; }).join(' | ');
    var nCrrCambian = plan.series.filter(function (s) { return s.crrCambia; }).length;   // §PF183: series donde lo nuevo de CurrentRiverRace cambia el reparto

    var nombresCsv = [];
    var series = [['Temporada', 'Semana', 'Tag', 'Nombre', 'Clan', 'Filas existentes', 'Total RoyaleAPI ataques/barcos/fame', 'Nivel', 'Soluciones', 'Clase', 'Accion', 'Filas a modificar', 'Filas a crear', 'Notas',
      'Confianza del reparto', 'Prioridad de revision', 'Evidencia de otro clan esa semana', 'Dudas']];   // §PF573: las cuatro ultimas columnas son solo analisis; Aplicar no las lee
    var analisisTxt = '';
    if (!aplicar) analisisTxt = _rsAnalizarSeries_(plan, objetivos, filas);
    plan.series.forEach(function (s) {
      var g = s.grupo;
      series.push([g.temporada, g.semana, g.tag, g.nombre, g.clan, s.patron, s.tot.a + '/' + s.tot.b + '/' + s.tot.f, s.nivel, s.soluciones, s.clase, s.accion, s.nMod, s.nCrear, s.notas,
        s.confianza || '', s.prioridad || '', s.otroClan || '', s.dudas || '']);
    });
    if (!aplicar && series.length > 1) {
      var nomSeries = 'AplicarTotalesSemana_Historial ' + marca + ' (informe).csv';
      _saveCSVToDrive(nomSeries, _encodeCSVInforme(series)); nombresCsv.push(nomSeries);
    }
    var detalle = [['Temporada', 'Semana', 'Tag', 'Nombre', 'Clan', 'Clase', 'Dia', 'PeriodIndex', 'Accion',
      'AtaquesHoy anterior', 'AtaquesHoy nuevo', 'AtaquesSemana anterior (acumulado)', 'AtaquesSemana nueva (acumulado)',
      'Fame del dia anterior', 'Fame del dia nueva', 'Fame anterior (acumulado)', 'Fame nueva (acumulado)',
      'Barcos del dia anterior', 'Barcos del dia nuevo', 'Barcos anterior (acumulado)', 'Barcos nuevo (acumulado)',
      'Origen anterior', 'Origen nuevo', 'Solucion']];
    plan.casos.forEach(function (c) {
      var g = c.grupo;
      c.ops.forEach(function (op) {
        var an = op.ant;
        detalle.push([g.temporada, g.semana, g.tag, g.nombre, g.clan, c.clase, EXC_DIAS_LETRAS.charAt(op.dia), (Number(g.semana) - 1) * 7 + 3 + op.dia,
          !op.existe ? 'Crear' : (op.sinCambio ? 'Sin cambio' : 'Modificar'), an ? an.hoy : '', op.nuevo.hoy, an ? an.sem : '', op.nuevo.sem,
          op.antDia ? op.antDia.f : '', op.nuevo.fameDia, an ? an.fame : '', op.nuevo.fame,
          op.antDia ? op.antDia.b : '', op.nuevo.barcosDia, an ? an.barcos : '', op.nuevo.barcos,
          an ? an.origen : '', op.nuevo.origen, op.estimadoDia ? 'estimada (varias ternas validas)' : 'unica']);
      });
    });
    var nomDetalle = 'AplicarTotalesSemana_Historial ' + marca + ' (' + (aplicar ? 'aplicado' : 'plan') + ').csv';
    if (detalle.length > 1) { _saveCSVToDrive(nomDetalle, _encodeCSVInforme(detalle)); nombresCsv.push(nomDetalle); }

    var verificacion = '', revisionTxt = '', avanzar = true;
    if (aplicar && (nCrear + nModificar) > RS_MAX_FILAS) {
      avanzar = false;
      verificacion = 'NO SE ESCRIBIO NADA: ' + (nCrear + nModificar) + ' fila(s) a modificar o crear pasan el tope de ' + RS_MAX_FILAS + '. Revisar el CSV del plan (corre primero el informe).';
    } else if (aplicar && plan.casos.length > 0) {
      _saveCSVToDrive('Backup_Guerra ANTES de aplicar TotalesSemanaDesdeHistorial ' + marca + '.csv', csvText);
      var res = _excDiasAplicarPlan(filas, plan);
      _saveCSVToDrive('Backup_Guerra.csv', _encodeCSV([encabezado].concat(filas)));
      var problemas = [];
      var despues = _loadCSVFromDrive('Backup_Guerra.csv');
      var parsedDespues = despues ? _parseCSV(despues) : null;
      if (!parsedDespues || parsedDespues.length < 2) {
        problemas.push('No se pudo releer Backup_Guerra.csv');
      } else {
        var filasDespues = parsedDespues.slice(1);
        for (var b = 0; b < filasDespues.length; b++) { while (filasDespues[b].length < GUERRA_TOTAL_COLS) filasDespues[b].push(''); }
        problemas = _excDiasVerificar(copiaAntes, filasDespues, plan, res.creadas);
      }
      if (problemas.length) avanzar = false;
      verificacion = problemas.length
        ? 'VERIFICACION FALLO (' + problemas.length + '): ' + problemas.slice(0, 5).join('; ') + '. Restaurar con el respaldo "Backup_Guerra ANTES de aplicar TotalesSemanaDesdeHistorial ' + marca + '.csv".'
        : 'Verificacion OK (' + res.modificadas + ' fila(s) modificadas, ' + res.creadas + ' creadas).';
      var entradas = [];
      plan.omitidos.forEach(function (o) {
        if (!o.alarma) return;
        entradas.push({ temporada: o.grupo.temporada, semana: o.grupo.semana, tag: o.grupo.tag, nombre: o.grupo.nombre, tipo: 'alarma',
          motivo: 'totales semanales: no se escribio', detalle: o.grupo.clan + ': ' + o.motivo });
      });
      if (entradas.length) { var rr = _registrarRevisionGuerra_(entradas); revisionTxt = 'Revision_Guerra.csv: ' + rr.nuevas + ' nuevas, ' + rr.actualizadas + ' actualizadas. '; }
    }
    var avance = '';
    if (avanzar) {
      _rsCursorGuardar_(tipoCursor, plan);
      avance = plan.semanas.length ? 'Semanas de esta pasada: ' + plan.semanas[0] + ' a ' + plan.semanas[plan.semanas.length - 1] + ' (' + plan.semanas.length + '). ' : 'No habia semanas por recorrer. ';
      avance += plan.terminado
        ? 'TERMINADO: ya se recorrieron todas las semanas; la proxima corrida empieza otra vez desde el principio. '
        : 'FALTAN ' + plan.pendientes + ' serie(s) en ' + plan.semanasPendientes + ' semana(s): vuelve a correr la misma funcion para seguir. ';
    } else {
      avance = 'El avance NO se guardo: al volver a correr se repite esta misma tanda de semanas. ';
    }
    Logger.log('[Semana por dias] ' + (aplicar ? 'APLICAR' : 'SOLO INFORMAR') + ' (' + Math.round((Date.now() - t0) / 1000) + ' s). Backup_Guerra.csv: ' + filas.length + ' filas. ' + avance +
      'Series del informe: ' + plan.series.length + ' (' + resumenSeries + '). ' + 'Series que CAMBIAN con CurrentRiverRace por clan y niveles nuevos (§PF183): ' + nCrrCambian + '. ' +
      'Filas a modificar: ' + nModificar + ', a crear: ' + nCrear + '. ' + (analisisTxt ? analisisTxt + ' ' : '') + revisionTxt +
      (verificacion ? verificacion + ' ' : '') + (nombresCsv.length ? 'Detalle en Drive: ' + nombresCsv.join(' y ') + '.' : 'Nada que escribir.') +
      (aplicar ? '' : ' (No se escribio nada en el Backup ni en Guerra.)'));
    if (!aplicar) _rsContinuacionInforme_(avanzar && !plan.terminado);
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// ANALISIS DE LAS SERIES POR ESCRIBIR (§PF573, 24-nov-2026) — solo informa; no cambia que se crea ni que se escribe
// ---------------------------------------------------------------------------------------------------------------

/**
 * Anota en cada serie con Accion 'Escribir' cuanto se puede confiar en lo que se crearia y si hay motivos para dudar de que la fila deba existir:
 *  - serie.confianza: 'Firme (reparto unico)', 'Cero (total 0)', 'Estimada (hasta 10 repartos)', 'Estimada (11 a 200 repartos)' o 'Estimada (mas de 200 repartos)'.
 *    Con mas de 200 repartos posibles solo el total de la semana es firme: el dia por dia lo elige el codigo.
 *  - serie.otroClan: otros clanes (por Tag) donde el mismo jugador tiene ataques esa semana, segun los JSON (objetivos) y segun el Backup.
 *  - serie.dudas y serie.prioridad ('Alta', 'Media', 'Baja'): Alta = mas de 200 repartos, o fila en cero con ataques del jugador en otro clan (el caso que §PF568 borro);
 *    Media = 11 a 200 repartos, cero sin ninguna otra evidencia, clan sin Tag o semana de la temporada mas reciente.
 * No modifica filas, ops ni plan.casos. Devuelve una frase para el registro con el reparto de las series por confianza y prioridad.
 */
function _rsAnalizarSeries_(plan, objetivos, filas) {
  var llave = function (t, sm, tag) { return Number(t) + '|' + Number(sm) + '|' + String(tag || '').trim().toUpperCase(); };
  var porObj = {}, porBk = {}, maxTemp = 0;
  (objetivos || []).forEach(function (ob) {
    if (Number(ob.temporada) > maxTemp) maxTemp = Number(ob.temporada);
    var k = llave(ob.temporada, ob.semana, ob.tag);
    if (!porObj[k]) porObj[k] = [];
    porObj[k].push(ob);
  });
  (filas || []).forEach(function (f) {
    if (String(f[GC.ETAPA - 1] || '').trim() !== 'Guerra') return;
    var ataques = Number(String(f[GC.ATAQUES_HOY - 1] || '').trim()) || 0;
    var ct = String(f[GC.CLAN_TAG - 1] || '').trim().toUpperCase();
    if (ataques <= 0 || !ct) return;
    var k = llave(f[GC.TEMPORADA - 1], f[GC.SEMANA - 1], f[GC.TAG - 1]);
    if (!porBk[k]) porBk[k] = {};
    porBk[k][ct] = (porBk[k][ct] || 0) + ataques;
  });
  var porConf = {}, porPrio = { Alta: 0, Media: 0, Baja: 0 }, nEscribir = 0;
  plan.series.forEach(function (s) {
    s.confianza = ''; s.prioridad = ''; s.otroClan = ''; s.dudas = '';
    if (s.accion !== 'Escribir') return;
    nEscribir++;
    var a = Number(s.tot.a) || 0, f = Number(s.tot.f) || 0, n = Number(s.soluciones) || 0;
    var propio = String(s.grupo.clanTag || (s.ob && s.ob.clanTag) || '').trim().toUpperCase();
    var k = llave(s.grupo.temporada, s.grupo.semana, s.grupo.tag);
    var otros = {};
    (porObj[k] || []).forEach(function (ob) {
      var ct = String(ob.clanTag || '').trim().toUpperCase();
      if (!ct || !propio || ct === propio || !(Number(ob.jsonAtaques) > 0)) return;
      if (!otros[ct]) otros[ct] = [];
      otros[ct].push('JSON ' + ob.jsonAtaques);
    });
    var bk = porBk[k] || {};
    Object.keys(bk).forEach(function (ct) {
      if (!propio || ct === propio) return;
      if (!otros[ct]) otros[ct] = [];
      otros[ct].push('Backup ' + bk[ct]);
    });
    var lista = Object.keys(otros).sort().map(function (ct) { return ct + ' (' + otros[ct].join(', ') + ' ataques)'; });
    s.otroClan = lista.join('; ');
    var dudas = [], prio = 'Baja', esCero = a === 0 && f === 0;
    var subir = function (nivel) { if (nivel === 'Alta' || (nivel === 'Media' && prio === 'Baja')) prio = nivel; };
    if (esCero) s.confianza = 'Cero (total 0)';
    else if (n === 1) s.confianza = 'Firme (reparto unico)';
    else if (n >= 2 && n <= 10) s.confianza = 'Estimada (hasta 10 repartos)';
    else if (n > 10 && n <= 200) s.confianza = 'Estimada (11 a 200 repartos)';
    else if (n > 200) s.confianza = 'Estimada (mas de 200 repartos)';
    else s.confianza = 'Sin dato de repartos';
    if (n > 200) { dudas.push('el dia por dia es una eleccion entre ' + n + ' repartos; solo el total de la semana es firme'); subir('Alta'); }
    else if (n > 10) { dudas.push('reparto elegido entre ' + n + ' posibles'); subir('Media'); }
    if (esCero && lista.length) { dudas.push('fila en cero en este clan y el jugador tiene ataques en otro clan esa semana (el caso que borro §PF568)'); subir('Alta'); }
    else if (esCero && !s.patron) { dudas.push('cero sin ninguna fila en este clan ni evidencia de otro: no se sabe si el jugador estaba en el clan'); subir('Media'); }
    if (!propio) { dudas.push('clan sin Tag: no se pudo buscar al jugador en otros clanes'); subir('Media'); }
    if (maxTemp && Number(s.grupo.temporada) === maxTemp) { dudas.push('semana de la temporada mas reciente'); subir('Media'); }
    s.dudas = dudas.join('; '); s.prioridad = prio;
    if (!porConf[s.confianza]) porConf[s.confianza] = { series: 0, filas: 0 };
    porConf[s.confianza].series++; porConf[s.confianza].filas += s.nCrear + s.nMod;
    porPrio[prio]++;
  });
  if (!nEscribir) return 'Analisis de las series por escribir (§PF573): ninguna serie por escribir en esta pasada.';
  return 'Analisis de las series por escribir (§PF573): ' + nEscribir + ' serie(s) (' +
    Object.keys(porConf).sort().map(function (c) { return c + ': ' + porConf[c].series + ' serie(s), ' + porConf[c].filas + ' fila(s)'; }).join(' | ') +
    '). Prioridad de revision: Alta ' + porPrio.Alta + ', Media ' + porPrio.Media + ', Baja ' + porPrio.Baja + '.';
}

// ---------------------------------------------------------------------------------------------------------------
// TOTALES OBJETIVO DE CADA SEMANA (JSON de RoyaleAPI y su caché de 6 horas)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Objetivos = una serie (jugador, clan, temporada, semana) por cada total semanal CERRADO de los JSON de RoyaleAPI de los jugadores que aparecen en el
 * Backup (mismo origen que completarDomingoDesdeJsonRoyaleApi: _cdjCargarRegistrosJsonDrive_ y _cdjIndexarRegistrosJson_), con o sin filas en el Backup.
 * Cada objetivo trae omitir (texto) si no se puede usar: JSON sin cerrar, JSON inconsistente, sin total de barcos o serie de la hoja Guerra.
 * Devuelve null si se agotó el tiempo leyendo los JSON (no se escribe nada).
 */
function _rsObjetivos(filas, claveHoja) {
  var objetivos = _rsObjetivosDeCache_();
  if (!objetivos) {
    objetivos = _rsObjetivosDeJson_(filas);
    if (!objetivos) return null;
    _rsObjetivosGuardarCache_(objetivos);
  }
  objetivos.forEach(function (ob) {
    if (!ob.omitir && claveHoja && claveHoja[ob.clave]) ob.omitir = 'SERIE_EN_LA_HOJA_GUERRA (no se toca)';
  });
  objetivos.sort(function (a, b) {
    return (_rsClaveSem_(a.temporada, a.semana) - _rsClaveSem_(b.temporada, b.semana)) || (a.clan < b.clan ? -1 : (a.clan > b.clan ? 1 : 0)) || (a.tag < b.tag ? -1 : (a.tag > b.tag ? 1 : 0));
  });
  return objetivos;
}

/** Devuelve los objetivos guardados si tienen menos de 6 horas; si no, null (hay que leer los JSON). */
function _rsObjetivosDeCache_() {
  try {
    var txt = _loadCSVFromDrive(RS_CACHE_ARCHIVO);
    if (!txt) return null;
    var rows = _parseCSV(txt);
    if (!rows || rows.length < 2) return null;
    var creado = Number(rows[1][0]);
    if (!(creado > 0) || Date.now() - creado > RS_CACHE_MS) return null;
    var num = function (v) { return (v === '' || v === undefined || v === null) ? null : Number(v); };
    var out = [];
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      var ob = { temporada: Number(r[1]), semana: Number(r[2]), tag: String(r[3]), nombre: '', clan: String(r[4]),
        jsonAtaques: num(r[5]), jsonFame: num(r[6]), jsonBarcos: num(r[7]), omitir: String(r[8] || '') };
      ob.clanTag = _rsTagDeClanSerie_('', ob.clan);
      ob.clave = _rsClaveSerie_(ob.tag, ob.temporada, ob.semana, ob.clanTag, ob.clan);
      out.push(ob);
    }
    Logger.log('[Semana por dias] Totales de los JSON tomados de ' + RS_CACHE_ARCHIVO + ' (' + out.length + ' series, de hace ' + Math.round((Date.now() - creado) / 60000) + ' min).');
    return out;
  } catch (e) { Logger.log('[Semana por dias] No se pudo leer ' + RS_CACHE_ARCHIVO + ': ' + e.message); return null; }
}

/** Lee los JSON de RoyaleAPI de Drive (lento: unos 160 s). Devuelve null si se agoto el tiempo. No aplica lo de la hoja Guerra (eso se hace despues, siempre al dia). */
function _rsObjetivosDeJson_(filas) {
  var tagsSet = {};
  filas.forEach(function (f) {
    if (String(f[GC.ETAPA - 1] || '').trim() !== 'Guerra') return;
    var tg = String(f[GC.TAG - 1] || '').trim().toUpperCase();
    if (tg) tagsSet[tg] = true;
  });
  var lectura = _cdjCargarRegistrosJsonDrive_(tagsSet, COMPLETAR_DOMINGO_JSON_PRESUPUESTO_LECTURA_MS);
  if (!lectura.ok) return null;
  var indice = _cdjIndexarRegistrosJson_(lectura.porTag), objetivos = [];
  Object.keys(indice.series).sort().forEach(function (k) {
    var p = k.split('|');
    var js = _cdjJsonDeSerie_(indice.series[k]);
    var ob = { temporada: Number(p[2]), semana: Number(p[3]), tag: tot_tag_(p[0]), nombre: '', clan: tot_clan_(p[1]),
      jsonAtaques: js.ataques, jsonFame: js.fame, jsonBarcos: js.barcos, omitir: '' };
    ob.clanTag = _rsTagDeClanSerie_('', ob.clan);
    ob.clave = _rsClaveSerie_(ob.tag, ob.temporada, ob.semana, ob.clanTag, ob.clan);
    if (js.estado === 'json_inconsistente') ob.omitir = 'JSON_INCONSISTENTE';
    else if (js.estado !== 'ok') return;
    else if (!js.cerrado) ob.omitir = 'JSON_SIN_CERRAR';
    else if (js.barcos === null) ob.omitir = 'JSON_SIN_TOTAL_DE_BARCOS';
    objetivos.push(ob);
  });
  return objetivos;
}

/** Totales leidos de los JSON, guardados en Drive (un CSV). Sirve 6 horas: las corridas siguientes ya no releen los 231 archivos. */
function _rsObjetivosGuardarCache_(objetivos) {
  try {
    var ahora = String(Date.now());
    var filas = [['Creado', 'Temporada', 'Semana', 'Tag', 'Clan', 'Ataques', 'Fame', 'Barcos', 'Omitir']];
    objetivos.forEach(function (ob) {
      filas.push([ahora, ob.temporada, ob.semana, ob.tag, ob.clan,
        ob.jsonAtaques === null || ob.jsonAtaques === undefined ? '' : ob.jsonAtaques,
        ob.jsonFame === null || ob.jsonFame === undefined ? '' : ob.jsonFame,
        ob.jsonBarcos === null || ob.jsonBarcos === undefined ? '' : ob.jsonBarcos, ob.omitir]);
    });
    _saveCSVToDrive(RS_CACHE_ARCHIVO, _encodeCSV(filas));
  } catch (e) { Logger.log('[Semana por dias] No se pudo guardar ' + RS_CACHE_ARCHIVO + ': ' + e.message); }
}

// ---------------------------------------------------------------------------------------------------------------
// SERIES QUE NO SE TOCAN Y CLAVE DE SEMANA
// ---------------------------------------------------------------------------------------------------------------

/** Claves (tag|temporada|semana|clan) de las series que tienen filas en la hoja Guerra (temporada vigente): esas no se tocan aqui. */
var _rsTagClanSerieCache_ = {};

/**
 * _rsTagDeClanSerie_(clanTag, clanNombre) [tanda 7b-2]
 * Tag del clan de una serie: el que ya traiga la fila o, si no, el que corresponde al nombre (el mismo resolvedor que usa _excDiasAgrupar() de 55_, para que las dos claves coincidan). '' si el clan no tiene Tag.
 */
function _rsTagDeClanSerie_(clanTag, clanNombre) {
  var ct = String(clanTag || '').trim().toUpperCase();
  if (ct) return ct;
  var nom = String(clanNombre === null || clanNombre === undefined ? '' : clanNombre);
  if (!_rsTagClanSerieCache_.hasOwnProperty(nom)) _rsTagClanSerieCache_[nom] = String(_clanTagDeFilaORespaldo_('', nom) || '').trim().toUpperCase();
  return _rsTagClanSerieCache_[nom];
}

/**
 * _rsClaveSerie_(tag, temporada, semana, clanTag, clanNombre) [tanda 7b-2]
 * Clave de una serie jugador/semana/clan: la de tot_clave_(), pero el clan se identifica por su Tag y solo si no tiene Tag por su nombre (igual que _excDiasClaveGrupo_() de 55_).
 */
function _rsClaveSerie_(tag, temporada, semana, clanTag, clanNombre) {
  var ct = _rsTagDeClanSerie_(clanTag, clanNombre);
  return tot_clave_(tot_tag_(tag), tot_num_(temporada), tot_num_(semana), ct || tot_clan_(clanNombre));
}

function _rsClavesHoja() {
  var set = {};
  // PF803 (H-084): sin try/catch a propósito. Si la hoja no se puede leer, la corrida se detiene: seguir sin las claves dejaría reescribir series de la hoja.
  var sh = _getSs().getSheetByName(CFG.SHEETS.GUERRA);
  if (!sh || sh.getLastRow() < 2) return set;
  var datos = sh.getRange(2, 1, sh.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues();
  datos.forEach(function (f) {
    if (String(f[GC.ETAPA - 1] || '').trim() !== 'Guerra') return;
    set[_rsClaveSerie_(f[GC.TAG - 1], f[GC.TEMPORADA - 1], f[GC.SEMANA - 1], f[GC.CLAN_TAG - 1], f[GC.CLAN - 1])] = true;
  });
  return set;
}

/** Clave numerica para ordenar y comparar semanas: temporada * 1000 + semana. */
function _rsClaveSem_(temporada, semana) { return Number(temporada) * 1000 + Number(semana); }

// ---------------------------------------------------------------------------------------------------------------
// PLAN DEL REPARTO POR DÍA
// ---------------------------------------------------------------------------------------------------------------

/**
 * Planifica la escritura. NO modifica filas. objetivos = [{ temporada, semana, tag, nombre, clan, jsonAtaques, jsonFame, jsonBarcos, omitir }]
 * (omitir = motivo de texto si el Historial no confirma el total). opciones = { usarCrr, usarCierre, crrNuevo, excluirLista, t0, desde }; crrNuevo = capturas por clan y niveles con CurrentRiverRace primero (§PF183, solo el informe).
 * Devuelve { casos: [{ grupo, clase, estimado, ops, finalAntes }], omitidos: [{ grupo, clase, motivo, alarma }], series: [...] } (mismo formato de ops que
 * _excDiasPlanificar(), para reutilizar _excDiasAplicarPlan() y _excDiasVerificar()).
 */
// PF804 (H-085): motivo por el que la serie en curso tiene la evidencia incompleta ('' = completa).
var _rsFalloEvidencia_ = '';

function _rsPlanificar(filas, objetivos, opciones) {
  opciones = opciones || {};
  var grupos = _excDiasAgrupar(filas), porClave = {}, porSemana = {};
  Object.keys(grupos).forEach(function (k) {
    var g = grupos[k];
    porClave[_rsClaveSerie_(g.tag, g.temporada, g.semana, g.clanTag, g.clan)] = g;
    var ks = g.temporada + '|' + g.semana + '|' + g.tag;
    if (!porSemana[ks]) porSemana[ks] = [];
    porSemana[ks].push(g);
  });
  var plan = { casos: [], omitidos: [], series: [], semanas: [], pendientes: 0, semanasPendientes: 0, cursor: null, terminado: true };
  var t0 = opciones.t0 || Date.now();
  var desde = Number(opciones.desde) || 0, semActual = null, parado = false, pendSet = {};

  objetivos.forEach(function (ob) {
    // Se recorre por semanas (ya vienen ordenadas): la lectura de CurrentRiverRace de cada semana se hace una sola vez. Si se acaba el tiempo
    // se corta SOLO al empezar otra semana y se guarda hasta donde se llego; la siguiente corrida sigue desde ahi.
    var ks = _rsClaveSem_(ob.temporada, ob.semana);
    if (ks <= desde) return;
    if (parado) { plan.pendientes++; pendSet[ks] = true; return; }
    if (ks !== semActual) {
      if (semActual !== null && (Date.now() - t0 > RS_MS_LIMITE || _rsFilasPlan_(plan) >= RS_FILAS_CORTE)) { parado = true; plan.pendientes++; pendSet[ks] = true; return; }
      semActual = ks;
      plan.semanas.push('T' + ob.temporada + ' S' + ob.semana);
    }
    var clave = ob.clave;
    var g = porClave[clave] || { temporada: String(ob.temporada), semana: String(ob.semana), tag: ob.tag, clan: ob.clan, clanTag: ob.clanTag || '', nombre: ob.nombre || '', dias: {} };
    var patron = Object.keys(g.dias).map(Number).sort(function (a, b) { return a - b; }).map(function (o) { return EXC_DIAS_LETRAS.charAt(o); }).join('');
    var tot = { a: ob.jsonAtaques, b: ob.jsonBarcos, f: ob.jsonFame };
    var serie = { grupo: g, ob: ob, patron: patron, tot: tot, clase: '', nivel: '', soluciones: '', accion: '', nMod: 0, nCrear: 0, notas: '' };
    plan.series.push(serie);
    _rsFalloEvidencia_ = '';
    var omitir = function (motivo, alarma) {
      serie.clase = 'omitida'; serie.accion = 'OMITIDA'; serie.notas = motivo;
      plan.omitidos.push({ grupo: g, clase: 'omitida', motivo: motivo, alarma: !!alarma });
    };
    if (ob.omitir) { omitir(ob.omitir, false); return; }
    if (tot.a > 16 || tot.a < 0) { omitir('total de ataques fuera de 0 a 16 (' + tot.a + ')', true); return; }
    if (opciones.excluirLista) {   // §PF183: solo Aplicar; la serie queda como alarma en Revision_Guerra.csv (ver RS_EXCLUIR_APLICAR)
      var tcEx = _rsTagDeClanNombre_(ob.clan), motivoEx = tcEx ? RS_EXCLUIR_APLICAR[ob.temporada + '|' + ob.semana + '|' + ob.tag + '|' + tcEx] : '';
      if (motivoEx) { omitir('serie apartada de la escritura para revisarla a mano (' + motivoEx + ')', true); return; }
    }

    // §PF183 (2-nov-2026): con opciones.crrNuevo (informe y Aplicar) las capturas se separan por clan y CurrentRiverRace se prueba en todos los niveles antes de descartarlo.
    var nuevo = !!opciones.crrNuevo && opciones.usarCrr !== false;
    var tagClan = nuevo ? _rsTagDeClanNombre_(ob.clan) : null;
    var niveles = nuevo ? RS_NIVELES_CRR_PRIMERO : RS_NIVELES;
    var manda = nuevo && !!tagClan && !!RS_CRR_MANDA[ob.temporada + '|' + ob.semana + '|' + ob.tag + '|' + tagClan];   // §PF183 (2-nov-2026): serie decidida, mandan las capturas
    if (manda) niveles = [RS_NIVEL_CRR_MANDA].concat(niveles);
    var crr = opciones.usarCrr === false ? null : _rsCrrRestricciones(ob.temporada, ob.semana, ob.tag, tot, tagClan);
    var sinFame = opciones.usarCierre ? _rsSinFameDeSerie(ob.temporada, ob.semana, ob.clan) : null;   // §PF183: domingo sin fame en un clan que ya cruzó
    if (_rsFalloEvidencia_) { omitir(_rsFalloEvidencia_, true); return; }   // PF804
    var res = _rsResolver(g.dias, tot, crr, sinFame, niveles);
    if (res.nSol === 0) {
      omitir('ningun reparto de ternas cumple los registros y el total de RoyaleAPI (' + tot.a + '/' + tot.b + '/' + tot.f + ')', true);
      return;
    }
    serie.nivel = res.nivel; serie.soluciones = res.nSol;
    var notas = [];
    if (res.crrIgnorado) {
      // §PF183 (2-nov-2026): con el orden nuevo un nivel estricto sin CurrentRiverRace resuelve antes de probar los relajados con él. Solo es «no cuadra» si ningún nivel con CurrentRiverRace que aún no se probó tiene reparto.
      var cuadraDespues = false;
      if (nuevo) {
        var iNivel = -1;
        for (var kn = 0; kn < niveles.length; kn++) if (niveles[kn].nombre === res.nivel) iNivel = kn;
        var restantes = niveles.slice(iNivel + 1).filter(function (n) { return n.crr; });
        if (iNivel >= 0 && restantes.length) cuadraDespues = _rsResolver(g.dias, tot, crr, sinFame, restantes).nSol > 0;
      }
      if (cuadraDespues) notas.push('CurrentRiverRace no se uso: se eligio un nivel estricto sin el, aunque en un nivel relajado con el tambien hay reparto');
      else { notas.push('CurrentRiverRace no cuadra con los registros y el total: no se uso'); Logger.log('[Semana por dias] AVISO ' + ob.tag + ' T' + ob.temporada + ' S' + ob.semana + ': CurrentRiverRace no cuadra; se repartio sin el.'); }
    }
    if (manda && res.nivel === RS_NIVEL_CRR_MANDA.nombre) notas.push('CurrentRiverRace manda sobre las filas de la hoja (decision de la usuaria, regla 1; §PF183)');
    if (sinFame) {
      // §PF183: comparación en el mismo informe. Sin la regla, ¿había reparto y era el mismo? (solo informa; no cambia lo que se elige)
      var resSin = _rsResolver(g.dias, tot, crr, null, niveles);
      var txtSin = resSin.nSol === 0 ? 'sin la regla no había ningún reparto'
        : (_rsMismoReparto_(resSin.mejor, res.mejor) ? 'sin la regla el reparto elegido era el mismo (' + resSin.nSol + ' soluciones)' : 'CAMBIA: sin la regla había ' + resSin.nSol + ' soluciones y el reparto elegido era otro');
      notas.push('domingo sin fame: el clan ya había cruzado la meta (§PF183); ' + txtSin);
    }
    if (nuevo && (crr || _rsCrrRestricciones(ob.temporada, ob.semana, ob.tag, tot, null))) {
      // §PF183: comparación en el mismo informe con el criterio de la escritura (RS_NIVELES y capturas de todos los clanes juntas). Solo informa; no cambia lo que se elige.
      var crrAnt = _rsCrrRestricciones(ob.temporada, ob.semana, ob.tag, tot, null);
      var resAnt = _rsResolver(g.dias, tot, crrAnt, sinFame, RS_NIVELES);
      if (resAnt.nSol === 0) { serie.crrCambia = true; notas.push('CRR CAMBIA: con el criterio anterior no había ningún reparto'); }
      else if (!_rsMismoReparto_(resAnt.mejor, res.mejor)) {
        serie.crrCambia = true;
        notas.push('CRR CAMBIA: con el criterio anterior (' + resAnt.nivel + (resAnt.crrIgnorado ? ', sin CurrentRiverRace' : '') + ', ' + resAnt.nSol + ' soluciones) el reparto elegido era otro');
      }
    }
    if (res.desplazadas) notas.push('fila(s) con el acumulado de un dia posterior: ' + res.desplazadas);
    if (res.nivel.indexOf('sin AtaquesHoy') >= 0) notas.push('AtaquesHoy no cuadra con los acumulados: no se uso');
    if (res.nivel.indexOf('relajado') === 0) notas.push('nivel relajado: se acepto que una fila con todos sus ataques tuviera barcos o fame mayores (revisar)');

    var reg = _excDiasRegistradoPorDia(g.dias), sol = res.mejor, cumA = 0, cumB = 0, cumF = 0, ops = [], estimado = false;
    for (var d = 0; d < 4; d++) {
      var e = sol[d];
      cumA += e.n; cumB += e.b; cumF += e.f;
      var fila = g.dias[d] || null, estDia = res.porDia[d] > 1;
      if (estDia) estimado = true;
      ops.push({ dia: d, existe: !!fila, fila: fila, estimadoDia: estDia,
        ant: fila ? { hoy: _excDiasNum(fila[GC.ATAQUES_HOY - 1]), sem: _excDiasNum(fila[GC.ATAQUES_SEM - 1]), fame: _excDiasNum(fila[GC.FAME - 1]), barcos: _excDiasNum(fila[GC.BARCOS - 1]), origen: String(fila[GC.ORIGEN - 1] || '') } : null,
        antDia: reg[d] || null,
        nuevo: { hoy: e.n, sem: cumA, fame: cumF, barcos: cumB, fameDia: e.f, barcosDia: e.b, origen: '' } });
    }
    // Comprobacion entre clanes: tope de 4 por dia y de 16 por semana sumando los demas clanes del jugador.
    var otros = (porSemana[g.temporada + '|' + g.semana + '|' + g.tag] || []).filter(function (o) { return !_excDiasMismoClan_(o, g); });   // §PF410: por Tag (respaldo: nombre)
    var excede = '';
    ops.forEach(function (op) {
      var suma = op.nuevo.hoy;
      otros.forEach(function (o) { if (o.dias[op.dia]) suma += _excDiasNum(o.dias[op.dia][GC.ATAQUES_HOY - 1]); });
      if (suma > 4) excede = 'el dia ' + EXC_DIAS_LETRAS.charAt(op.dia) + ' quedaria con ' + suma + ' ataques sumando clanes';
    });
    var semanaOtros = 0;
    otros.forEach(function (o) { semanaOtros += _excDiasFinalDe(o.dias).a; });
    if (!excede && cumA + semanaOtros > 16) excede = 'la semana quedaria con ' + (cumA + semanaOtros) + ' ataques sumando clanes';
    if (excede) {
      // §PF183 (3-nov-2026): la serie ya quedó marcada con crrCambia (cuenta en el log); omitir() reemplaza las notas, así que se conserva aquí la de «CRR CAMBIA» para que el CSV y el log coincidan.
      var notaCrrOmitida = notas.filter(function (n) { return n.indexOf('CRR CAMBIA') === 0; }).join('; ');
      omitir(excede + (notaCrrOmitida ? '; ' + notaCrrOmitida : ''), true); return;
    }

    // §PF563 (23-nov-2026; pedido de la usuaria): un día en cero solo se crea si el jugador ESTABA en este clan. Los días anteriores a la primera fila real de la serie (su ingreso)
    // que salen en cero no se crean cuando hay registro de que estuvo en otro clan esos días: sin esto, quien entra el domingo quedaba con ceros de jueves a sábado, que la web
    // pinta como «no atacó» (0 = estuvo y no atacó; vacío = no estuvo, Contexto_Base_Web.md §PF563). Las ops de esos días se quitan del plan: no se crean ni se verifican.
    var previos = _rsDiasAnterioresAlIngreso_(g, ops, otros, ob);
    if (_rsFalloEvidencia_) { omitir(_rsFalloEvidencia_, true); return; }   // PF804
    if (previos.dias.length) {
      ops = ops.filter(function (op) { return previos.dias.indexOf(op.dia) < 0; });
      notas.push('no se crean las filas de ' + previos.dias.map(function (d) { return EXC_DIAS_LETRAS.charAt(d); }).join('') + ': el jugador no estaba en este clan esos días (' + previos.motivo + ')');
    }

    ops.forEach(function (op) {
      op.nuevo.origen = _excDiasOrigenNuevo(op.existe ? op.ant.origen : '', op.existe, op.estimadoDia);
      if (op.existe && op.ant.hoy === op.nuevo.hoy && op.ant.sem === op.nuevo.sem && op.ant.fame === op.nuevo.fame && op.ant.barcos === op.nuevo.barcos) {
        op.sinCambio = true; op.nuevo.origen = op.ant.origen;
      }
      if (!op.existe) serie.nCrear++; else if (!op.sinCambio) serie.nMod++;
    });
    serie.clase = res.nSol === 1 ? 'unica' : 'estimada';
    serie.notas = notas.join('; ');
    if (serie.nMod === 0 && serie.nCrear === 0) { serie.accion = 'Sin cambios'; return; }
    serie.accion = 'Escribir';
    plan.casos.push({ grupo: g, clase: serie.clase, estimado: estimado, ops: ops, finalAntes: { a: tot.a, b: tot.b, f: tot.f }, sinFame: sinFame });   // sinFame (§PF183, 3-nov-2026): días sin fame del clan que ya cruzó; la verificación los acepta
  });
  plan.cursor = semActual;
  plan.terminado = !parado;
  plan.semanasPendientes = Object.keys(pendSet).length;
  return plan;
}

/**
 * _rsDiasAnterioresAlIngreso_(g, ops, otros, ob) [→ Contexto_Base_Web.md §PF563]
 * Días de la serie que NO se deben crear porque el jugador todavía no estaba en este clan. Candidatos: los días que no tienen fila, son ANTERIORES al primer día con actividad en este clan
 * (una fila real, o un día reconstruido con ataques, fame o barcos: el ingreso) y salen en cero (0 ataques, 0 fame y 0 barcos). Una serie sin ninguna fila no tiene ingreso que mirar: no se toca. Un candidato se descarta si hay evidencia
 * de que estuvo en otro clan: (1) otro clan del mismo jugador y semana tiene una fila de dato real ese día (con ataques, fame u origen que no sea «Reconstruido»), o (2) el JSON
 * individual de RoyaleAPI trae esa semana en otro clan (también uno externo) con ataques, y caben en los días previos al ingreso (a lo más 4 por día; si no caben, el jugador
 * cambió de clan más de una vez y no se decide). Devuelve { dias: [offsets 0..3], motivo: texto }.
 */
function _rsDiasAnterioresAlIngreso_(g, ops, otros, ob) {
  var vacio = { dias: [], motivo: '' };
  if (!Object.keys(g.dias).length) return vacio;
  // Primer día con actividad en este clan: una fila real, o un día reconstruido con ataques, fame o barcos (ahí ya estaba en el clan; los ceros que vengan después son «no atacó»).
  var primero = 4;
  ops.forEach(function (op) {
    if ((op.existe || op.nuevo.hoy > 0 || op.nuevo.fameDia > 0 || op.nuevo.barcosDia > 0) && op.dia < primero) primero = op.dia;
  });
  var candidatos = ops.filter(function (op) {
    return !op.existe && op.dia < primero && op.nuevo.hoy === 0 && op.nuevo.fameDia === 0 && op.nuevo.barcosDia === 0;
  });
  if (!candidatos.length) return vacio;
  var dias = [], motivos = [], pendientes = [];
  candidatos.forEach(function (op) {
    var enOtro = (otros || []).some(function (o) { var f = o.dias[op.dia]; return !!f && _rsFilaEsDatoReal_(f); });
    if (enOtro) dias.push(op.dia); else pendientes.push(op.dia);
  });
  if (dias.length) motivos.push('otro clan de la hoja tiene dato real esos días');
  if (pendientes.length) {
    var ataquesOtros = _rsAtaquesEnOtrosClanes_(g, ob);
    if (ataquesOtros > 0 && ataquesOtros <= 4 * primero) {
      pendientes.forEach(function (d) { dias.push(d); });
      motivos.push('el JSON de RoyaleAPI trae ' + ataquesOtros + ' ataques de esa semana en otro clan');
    }
  }
  dias.sort(function (a, b) { return a - b; });
  return { dias: dias, motivo: motivos.join('; ') };
}

/** ¿La fila de un clan es un dato real del día (y no un cero que puso la propia reconstrucción)? Con ataques o fame, o con un origen que no sea «Reconstruido». §PF563 */
function _rsFilaEsDatoReal_(fila) {
  if (_excDiasNum(fila[GC.ATAQUES_HOY - 1]) > 0 || _excDiasNum(fila[GC.FAME - 1]) > 0) return true;
  return String(fila[GC.ORIGEN - 1] || '').indexOf('Reconstruido') !== 0;
}

var _rsJsonRegistrosCache_ = {};   // registros del JSON individual por Tag de jugador, leídos una sola vez por ejecución (§PF563)

/**
 * _rsAtaquesEnOtrosClanes_(g, ob) [→ Contexto_Base_Web.md §PF563]
 * Suma los ataques que el JSON individual del jugador (RoyaleAPI) trae para esa temporada y semana en clanes DISTINTOS al de la serie (Terna o externos, filas `externa`).
 * El clan se compara por Tag (el del registro, o el que corresponde a su nombre); solo si alguno de los dos no tiene Tag se compara por nombre. 0 si no hay JSON o falla la lectura.
 * §PF572: (1) el nombre del clan se corta en el primer salto de línea antes de resolver el Tag o compararlo (en el perfil de RoyaleAPI a veces trae una fecha de rascado y sin esto el propio clan contaba
 * como «otro clan»); (2) cada otro clan cuenta UNA vez, con el mayor de sus registros (perfil, log y riverrace de una misma semana no se suman entre sí).
 */
function _rsAtaquesEnOtrosClanes_(g, ob) {
  var tag = String(g.tag || '').trim().toUpperCase();
  if (!tag) return 0;
  if (_rsJsonRegistrosCache_[tag] === undefined) {
    var regs = [], fallo = false;
    try {
      var hist = _cargarHistorialGuerraIndividual(tag);
      regs = (hist && hist.registros) ? hist.registros : [];
      // null sirve para «no tiene JSON» y para «no se pudo leer»: el índice distingue los dos.
      if (!hist) fallo = !!_getHistorialGuerraDriveIndexPorTag(_carpetaPorId_(DRIVE_FOLDER_ID_ROYALEAPI_INDIVIDUAL))[tag];
    } catch (e) { fallo = true; }
    if (fallo) { _rsFalloEvidencia_ = 'no se pudo leer el historial JSON del jugador'; return 0; }   // no se memoriza: otra serie lo reintenta
    _rsJsonRegistrosCache_[tag] = regs;
  }
  var tagSerie = String(g.clanTag || '').trim().toUpperCase().replace(/^#/, '');
  var nombreSerie = _cdjNormalizarClan_(g.clan).toLowerCase();
  var porClan = {};   // ataques por otro clan (el mayor de sus registros), con clave Tag o, si no tiene, nombre (§PF572)
  _rsJsonRegistrosCache_[tag].forEach(function (r) {
    if (!r || Number(r.temporadaInterna) !== Number(ob.temporada) || Number(r.semana) !== Number(ob.semana)) return;
    var nombreReg = _cdjNormalizarClan_(r.clan);
    var tagReg = String(r.clanTag || _clanTagDeFilaORespaldo_('', nombreReg) || '').trim().toUpperCase().replace(/^#/, '');
    var mismo = (tagSerie && tagReg) ? tagSerie === tagReg : nombreReg.toLowerCase() === nombreSerie;   // clan-por-nombre-ok: respaldo cuando alguno de los dos clanes no tiene Tag
    if (mismo) return;
    var ataques = Number(r.ataques) > 0 ? Number(r.ataques) : 0;
    var clave = tagReg || ('N:' + nombreReg.toLowerCase());
    if (ataques > (porClan[clave] || 0)) porClan[clave] = ataques;
  });
  var total = 0;
  Object.keys(porClan).forEach(function (k) { total += porClan[k]; });
  return total;
}

/** Filas a modificar o crear que lleva el plan (la misma cuenta que se compara con RS_MAX_FILAS). §PF183 */
function _rsFilasPlan_(plan) {
  var n = 0;
  plan.series.forEach(function (s) { n += s.nCrear + s.nMod; });
  return n;
}

/** Restricciones de CurrentRiverRace por día ([{ n, f }|null] x 4) o null si no hay capturas, se contradicen o no se puede leer Drive. clanTag (opcional, §PF183): solo las capturas de ese clan. */
function _rsCrrRestricciones(temporada, semana, tag, tot, clanTag) {
  if (typeof _crrDiasDeJugador_ !== 'function') return null;
  try {
    var r = _crrDiasDeJugador_(temporada, semana, tag, tot.a, tot.f, clanTag || null);
    if (typeof _CRR_SEMANAS_INCOMPLETAS_ !== 'undefined' && _CRR_SEMANAS_INCOMPLETAS_[Number(temporada) + '|' + Number(semana)]) _rsFalloEvidencia_ = 'no se pudieron leer todas las capturas de CurrentRiverRace de esa semana';
    if (!r || !r.hayCapturas || (r.notas && r.notas.length)) return null;
    var fd = _crrFameDia_(r.fameAcum), out = [], hay = false;
    for (var d = 0; d < 4; d++) {
      var n = (r.ataques[d] === undefined) ? null : r.ataques[d];
      var f = (fd[d] === undefined) ? null : fd[d];
      if (n === null && f === null) { out.push(null); continue; }
      out.push({ n: n, f: f }); hay = true;
    }
    return hay ? out : null;
  } catch (e) {
    Logger.log('[Semana por dias] No se pudo leer CurrentRiverRace (' + tag + '): ' + e.message + '. Se sigue sin el.');
    _rsFalloEvidencia_ = 'fallo la lectura de CurrentRiverRace';
    return null;
  }
}

/**
 * Resuelve una serie: de lo más estricto a lo más relajado, y con las filas en su día antes que desplazadas, la primera
 * forma que tenga solución. Devuelve { nSol, porDia, mejor, nivel, desplazadas, crrIgnorado } o { nSol: 0 } si no hay ninguna.
 * niveles (opcional, §PF183): la lista de niveles a probar, en orden; sin él, RS_NIVELES (el criterio de la escritura).
 */
function _rsResolver(dias, tot, crr, sinFame, niveles) {
  var rec = _rsRegistros(dias), mp = _rsMapeos(rec);
  niveles = niveles || RS_NIVELES;
  for (var n = 0; n < niveles.length; n++) {
    var nivel = niveles[n];
    if (nivel.crr && !crr) continue;
    for (var c = 0; c < mp.combos.length; c++) {
      var mapeo = { offs: mp.offs, m: mp.combos[c] };
      var res = _rsResolverNivel(tot, rec, mapeo, nivel.crr ? crr : null, nivel, sinFame);
      if (res.nSol > 0) {
        var despl = [];
        mapeo.offs.forEach(function (o, i) { if (mapeo.m[i] !== o) despl.push(EXC_DIAS_LETRAS.charAt(o) + '->' + EXC_DIAS_LETRAS.charAt(mapeo.m[i])); });
        res.nivel = nivel.nombre; res.desplazadas = despl.join(' '); res.crrIgnorado = !!crr && !nivel.crr;
        return res;
      }
    }
  }
  return { nSol: 0, porDia: [0, 0, 0, 0], mejor: null, nivel: '', desplazadas: '', crrIgnorado: !!crr };
}

/** Lo registrado por día (acumulados de la fila): arreglo de 4 con { a, b, f, hoy } o null. */
function _rsRegistros(dias) {
  var rec = [null, null, null, null];
  for (var d = 0; d < 4; d++) {
    var r = dias[d];
    if (r) rec[d] = { a: _excDiasNum(r[GC.ATAQUES_SEM - 1]), b: _excDiasNum(r[GC.BARCOS - 1]), f: _excDiasNum(r[GC.FAME - 1]), hoy: _excDiasNum(r[GC.ATAQUES_HOY - 1]) };
  }
  return rec;
}

/**
 * A qué día puede corresponder cada fila registrada: a su propio día o a uno de los siguientes hasta la próxima fila.
 * Devuelve { offs: [días con fila], combos: [[día al que corresponde cada fila]] } con los menos desplazados primero.
 */
function _rsMapeos(rec) {
  var offs = [];
  for (var d = 0; d < 4; d++) if (rec[d]) offs.push(d);
  var combos = [[]];
  offs.forEach(function (d, i) {
    var hi = (i + 1 < offs.length) ? offs[i + 1] - 1 : 3;
    var nuevos = [];
    combos.forEach(function (c) { for (var m = d; m <= hi; m++) nuevos.push(c.concat([m])); });
    combos = nuevos;
  });
  var desp = function (c) { var s = 0; for (var i = 0; i < c.length; i++) s += c[i] - offs[i]; return s; };
  combos.sort(function (u, v) { return desp(u) - desp(v); });
  return { offs: offs, combos: combos };
}

/**
 * Busca todas las soluciones (t0, t1, t2, t3) de un nivel y una correspondencia fila -> día.
 *  tot = { a, b, f } total de la semana; rec = _rsRegistros(); mapeo = { offs, m: [día al que corresponde cada fila] };
 *  restr = restricciones de CurrentRiverRace por día ([{ n, f }|null] o null).
 * Devuelve { nSol, porDia: [cantidad de ternas distintas por día], mejor: [4 ternas] | null }.
 */
function _rsResolverNivel(tot, rec, mapeo, restr, nivel, sinFame) {
  var cat = _rsCatalogo(), catSF = sinFame ? _rsCatalogoSinFameDomingo() : null;
  var cand = [], sets = [], d, i;
  for (d = 0; d < 4; d++) {
    var rs = restr ? restr[d] : null, lst = [], st = {};
    var base = (catSF && sinFame[d]) ? catSF : cat;   // §PF183: el día sin fame usa su propio catálogo
    for (i = 0; i < base.lista.length; i++) {
      var e = base.lista[i];
      if (rs && ((rs.n !== null && e.n !== rs.n) || (rs.f !== null && e.f !== rs.f))) continue;
      lst.push(e); st[e.k] = true;
    }
    cand.push(lst); sets.push(st);
  }
  var rowAt = [null, null, null, null], K = [null, null, null, tot.a];
  for (i = 0; !nivel.ignorarFilas && i < mapeo.offs.length; i++) {   // §PF183: con ignorarFilas (RS_NIVEL_CRR_MANDA) las filas no limitan el reparto
    var dEn = mapeo.offs[i], dMap = mapeo.m[i], r = rec[dEn];
    rowAt[dMap] = r;
    // Ataques hechos hasta el dia anterior = AtaquesSemana - AtaquesHoy (solo si la fila corresponde a su propio dia).
    if (nivel.hoy && dMap === dEn && dEn >= 1 && r.hoy <= r.a) {
      var v = r.a - r.hoy;
      if (v <= 4 * dEn && K[dEn - 1] === null) K[dEn - 1] = v;
    }
  }
  function chk(dia, a, b, f) {
    if (K[dia] !== null && a !== K[dia]) return false;
    var rr = rowAt[dia];
    if (!rr) return true;
    if (a < rr.a || b < rr.b || f < rr.f) return false;
    if (nivel.estricto && a === rr.a && (b !== rr.b || f !== rr.f)) return false;
    return true;
  }
  var vacio = { nSol: 0, porDia: [0, 0, 0, 0], mejor: null };
  if (!chk(3, tot.a, tot.b, tot.f)) return vacio;

  var nSol = 0, mejor = null, mejorCosto = Infinity, claves = [{}, {}, {}, {}];
  var l0 = cand[0], l1 = cand[1], l3 = cand[3], s2 = sets[2];
  for (var i3 = 0; i3 < l3.length; i3++) {
    var t3 = l3[i3];
    var a2 = tot.a - t3.n, b2 = tot.b - t3.b, f2 = tot.f - t3.f;           // acumulado al cierre del sabado
    if (a2 < 0 || b2 < 0 || f2 < 0 || !chk(2, a2, b2, f2)) continue;
    for (var i0 = 0; i0 < l0.length; i0++) {
      var t0 = l0[i0];
      if (t0.n > a2 || t0.b > b2 || t0.f > f2 || !chk(0, t0.n, t0.b, t0.f)) continue;
      for (var i1 = 0; i1 < l1.length; i1++) {
        var t1 = l1[i1];
        var a1 = t0.n + t1.n, b1 = t0.b + t1.b, f1 = t0.f + t1.f;           // acumulado al cierre del viernes
        if (a1 > a2 || b1 > b2 || f1 > f2 || !chk(1, a1, b1, f1)) continue;
        var k2 = (a2 - a1) + ',' + (b2 - b1) + ',' + (f2 - f1);
        if (!s2[k2]) continue;
        nSol++;
        claves[0][t0.k] = true; claves[1][t1.k] = true; claves[2][k2] = true; claves[3][t3.k] = true;
        // Costo = campos de las filas registradas que cambian.
        var costo = 0;
        for (i = 0; i < mapeo.offs.length; i++) {
          var dd = mapeo.offs[i], rg = rec[dd];
          var ca = dd === 0 ? t0.n : (dd === 1 ? a1 : (dd === 2 ? a2 : tot.a));
          var cb = dd === 0 ? t0.b : (dd === 1 ? b1 : (dd === 2 ? b2 : tot.b));
          var cf = dd === 0 ? t0.f : (dd === 1 ? f1 : (dd === 2 ? f2 : tot.f));
          costo += (ca !== rg.a ? 1 : 0) + (cb !== rg.b ? 1 : 0) + (cf !== rg.f ? 1 : 0);
        }
        if (costo > mejorCosto) continue;
        var p = k2.split(',');
        var cand4 = [t0, t1, { n: Number(p[0]), b: Number(p[1]), f: Number(p[2]), k: k2 }, t3];
        if (mejor === null || costo < mejorCosto || _rsMenor(cand4, mejor)) { mejor = cand4; mejorCosto = costo; }
      }
    }
  }
  return { nSol: nSol, porDia: claves.map(function (c) { return Object.keys(c).length; }), mejor: mejor };
}

/** Las 77 ternas posibles de un día: { lista: [{ n, b, f, k }], claves: { 'n,b,f': true } }. */
function _rsCatalogo() {
  if (_rsCatalogo_) return _rsCatalogo_;
  var o = _excDiasOpciones(), lista = [], claves = {};
  for (var i = 0; i < o.length; i++) {
    var e = { n: o[i][0], b: o[i][1], f: o[i][2], k: o[i][0] + ',' + o[i][1] + ',' + o[i][2] };
    lista.push(e); claves[e.k] = true;
  }
  _rsCatalogo_ = { lista: lista, claves: claves };
  return _rsCatalogo_;
}

/** ¿Dos repartos de cuatro días (listas de { n, b, f }) son iguales? Solo para el informe de §PF183. */
function _rsMismoReparto_(x, y) {
  if (!x || !y) return false;
  for (var d = 0; d < 4; d++) if (x[d].n !== y[d].n || x[d].b !== y[d].b || x[d].f !== y[d].f) return false;
  return true;
}

/**
 * Catálogo del día en un clan que ya cruzó la meta (§PF183, regla de la usuaria del 2-nov-2026): los ataques de ese clan no dan fame, así que cada terna es
 * (n ataques, 0 barcos, 0 de fame) con n de 0 a 4. Con el clan ya cruzado no aparece la opción de atacar barcos (la usuaria, 22-nov-2026; §PF183 actualización 52); hasta ese día se admitían de 0 a n barcos.
 * Una serie con barcos en ese día no tiene reparto y la omite el planificador (queda como caso a revisar).
 * Si el mismo jugador ataca ese día en OTRO clan Terna que no cruzó, esos ataques son de la serie de ese otro clan y dan fame como siempre.
 */
function _rsCatalogoSinFameDomingo() {
  if (_rsCatalogoSinFame_) return _rsCatalogoSinFame_;
  var lista = [], claves = {};
  for (var n = 0; n <= 4; n++) {
    var b = 0;   // 22-nov-2026 (§PF183 actualización 52): sin barcos tras el cruce
    var e = { n: n, b: b, f: 0, k: n + ',' + b + ',0' };
    lista.push(e); claves[e.k] = true;
  }
  _rsCatalogoSinFame_ = { lista: lista, claves: claves };
  return _rsCatalogoSinFame_;
}

/** Tag del clan Terna a partir del nombre que figura en la hoja (null si no coincide con ninguno). Arma el mapa una sola vez por ejecución (§PF183). */
function _rsTagDeClanNombre_(clanNombre) {
  if (!_rsTagPorNombre_) {   // una sola vez por ejecución: _resolverNombreClan() consulta la caché del clan y se llamaría miles de veces
    _rsTagPorNombre_ = {};
    for (var i = 0; i < CFG.TERNA_TAGS.length; i++) {
      _rsTagPorNombre_[_resolverNombreClan(CFG.TERNA_TAGS[i])] = CFG.TERNA_TAGS[i];
      // Sin caché del clan (p. ej. en la tanda automática) _resolverNombreClan() devuelve el tag; el nombre de respaldo evita que el clan quede sin tag (2-nov-2026, §PF183).
      var respaldo = CFG.CLAN_NOMBRES_FALLBACK[CFG.TERNA_TAGS[i]];
      if (respaldo) _rsTagPorNombre_[respaldo] = CFG.TERNA_TAGS[i];
    }
  }
  return _rsTagPorNombre_[clanNombre] || null;
}

/** [false, false, false, true] si el clan de la serie ya había cruzado la meta antes del domingo (módulo 56, _crrDomingoSinFame_); null si no. clanNombre = nombre del clan de la hoja. */
function _rsSinFameDeSerie(temporada, semana, clanNombre) {
  if (typeof _crrDomingoSinFame_ !== 'function') return null;
  var tag = _rsTagDeClanNombre_(clanNombre);
  if (!tag && clanNombre && !_rsNombreSinTag_[clanNombre]) {
    _rsNombreSinTag_[clanNombre] = true;
    Logger.log('[Semana por dias] AVISO: el clan "' + clanNombre + '" de la hoja no coincide con ningun clan Terna; no se aplica la regla del domingo sin fame (§PF183).');
  }
  return (tag && _crrDomingoSinFame_(temporada, semana, tag)) ? [false, false, false, true] : null;
}

/** ¿La solución a es mejor que b a igualdad de cambios? Reparte de domingo a jueves: más ataques, luego más fame, luego más barcos, mirando primero el domingo. */
function _rsMenor(a, b) {
  var d;
  for (d = 3; d >= 0; d--) if (a[d].n !== b[d].n) return a[d].n > b[d].n;
  for (d = 3; d >= 0; d--) if (a[d].f !== b[d].f) return a[d].f > b[d].f;
  for (d = 3; d >= 0; d--) if (a[d].b !== b[d].b) return a[d].b > b[d].b;
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// AVANCE ENTRE CORRIDAS (última semana recorrida)
// ---------------------------------------------------------------------------------------------------------------

/**
 * El informe se continúa solo (§PF183, pedido de la usuaria del 2-nov-2026): si quedan semanas por recorrer, programa un activador de una sola vez a los 10 s que vuelve a
 * llamar a _totSemanaPorDias_(false). Con seguir = false (terminó o no se guardó el avance) borra el activador y el contador. Tope: RS_AUTO_MAX tandas seguidas.
 * Solo el informe: la versión que escribe en el Backup (aplicar) se sigue corriendo a mano. Nunca lanza error.
 */
function _rsContinuacionInforme_(seguir) {
  try {
    var p = PropertiesService.getScriptProperties();
    if (!seguir) { _borrarTriggersDeContinuacion(RS_HANDLER_CONT_INFORME); p.deleteProperty(RS_AUTO_PROP); p.deleteProperty(RS_AUTO_SIN_AVANCE); return; }
    var n = (Number(p.getProperty(RS_AUTO_PROP)) || 0) + 1;
    if (n > RS_AUTO_MAX) {
      _borrarTriggersDeContinuacion(RS_HANDLER_CONT_INFORME); p.deleteProperty(RS_AUTO_PROP);
      Logger.log('[Semana por dias] Se llegó al tope de ' + RS_AUTO_MAX + ' tandas automáticas seguidas. El avance queda guardado: vuelve a correr aplicarTotalesSemanaDesdeHistorialInforme() para seguir.');
      return;
    }
    p.setProperty(RS_AUTO_PROP, String(n));
    _programarContinuacion(RS_HANDLER_CONT_INFORME);
    Logger.log('[Semana por dias] Continuación programada en 10 s (tanda automática ' + n + ' de ' + RS_AUTO_MAX + '). No hace falta volver a correr la función.');
  } catch (e) {
    Logger.log('[Semana por dias] No se pudo programar la continuación (' + e.message + '). El avance queda guardado: vuelve a correr aplicarTotalesSemanaDesdeHistorialInforme() para seguir.');
  }
}

/** Handler del activador de _rsContinuacionInforme_: borra su propio activador, se pausa si hay una reenumeración o la ventana de guerra protegida, y sigue el informe. */
function _continuarTotalesSemanaInforme() {
  _borrarTriggersDeContinuacion(RS_HANDLER_CONT_INFORME);
  if (_reenumeracionEnCurso_() || (CFG.VENTANA_GUERRA_BLOQUEAR_OTROS && _estadoVentanaGuerra_().protegida)) {
    Logger.log('[Semana por dias] Pausado: hay una reenumeración en curso o la ventana de guerra protegida está activa. El avance queda guardado: vuelve a correr aplicarTotalesSemanaDesdeHistorialInforme() después.');
    return;
  }
  var p = PropertiesService.getScriptProperties(), cur = String(_rsCursorLeer_('INFORME')), est = null;
  try { est = JSON.parse(p.getProperty(RS_AUTO_SIN_AVANCE) || 'null'); } catch (eJson) { est = null; }
  var n = (est && est.c === cur) ? (Number(est.n) || 0) + 1 : 1;
  p.setProperty(RS_AUTO_SIN_AVANCE, JSON.stringify({ c: cur, n: n }));
  if (n >= 3) {
    p.deleteProperty(RS_AUTO_SIN_AVANCE); p.deleteProperty(RS_AUTO_PROP);
    Logger.log('[Semana por dias] Se detiene: la tanda arrancó 3 veces seguidas en la misma semana sin avanzar (se agota el tiempo o falla la lectura). Revisa el registro anterior y vuelve a correr aplicarTotalesSemanaDesdeHistorialInforme().');
    return;
  }
  _totSemanaPorDias_(false, true);
}

/** Vigilante: al empezar una tanda del informe deja un activador a RS_VIGILANTE_MS. Si la tanda termina bien, _rsContinuacionInforme_() lo reemplaza o lo borra; si muere por tiempo, retoma el informe. */
function _rsVigilanteInforme_() {
  try {
    _borrarTriggersDeContinuacion(RS_HANDLER_CONT_INFORME);
    ScriptApp.newTrigger(RS_HANDLER_CONT_INFORME).timeBased().after(RS_VIGILANTE_MS).create();
  } catch (e) { Logger.log('[Semana por dias] No se pudo dejar el activador de respaldo: ' + e.message); }
}

/** Ultima semana ya recorrida (0 = empezar desde el principio). tipo: 'INFORME' o 'APLICAR'. */
function _rsCursorLeer_(tipo) {
  try { return Number(PropertiesService.getScriptProperties().getProperty(RS_CURSOR_PROP + tipo)) || 0; }
  catch (e) { return 0; }
}

/** Guarda hasta que semana se llego; con terminado = true (o sin semana) borra el avance y la proxima corrida empieza de nuevo. */
function _rsCursorGuardar_(tipo, plan) {
  try {
    var p = PropertiesService.getScriptProperties();
    if (plan.terminado || plan.cursor === null) p.deleteProperty(RS_CURSOR_PROP + tipo);
    else p.setProperty(RS_CURSOR_PROP + tipo, String(plan.cursor));
  } catch (e) { Logger.log('[Semana por dias] No se pudo guardar el avance: ' + e.message); }
}
