// ==============================================================================
// 08_Activadores.gs
// TODOS los activadores (triggers) del proyecto en un solo archivo, con una sola funcion para activarlos
// (activarTodosLosActivadores) y una sola para desactivarlos (desactivarTodosLosActivadores).
// Cada activador lleva su propio horario en ACTIVADORES_CONFIG.
// ==============================================================================

// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 27-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Activadores: instalar y quitar todos
//  Parte 2 — Funciones que no se corren a mano
//    - Activadores: ayudas (en el orden en que las usa activarTodosLosActivadores)
// Dentro de cada tema, en el orden en que se espera ejecutarlas. Al reordenar no se cambió el código de ninguna función.

// EXCEPCIONES (torneo en vivo, continuaciones de tandas) y AVISOS ABIERTOS 1-8 (frecuencias, cuota diaria, colisiones, UptimeRobot) [→ Contexto_Base_Web.md §08B001]

// Tipos admitidos: [→ Contexto_Base_Web.md §08B002]
var ACTIVADORES_CONFIG = [
  // ---- Captura de guerra (la unica que consulta la API a diario) ---- [→ Contexto_Base_Web.md §08B003]
  { handler: 'runGuerra',                    tipo: 'minutos', cada: 5,  activo: true },

  // ---- Versiones PROGRAMADAS (leen el checkpoint que deja runGuerra; no llaman a la API) ----
  { handler: 'runPendientesYMensajesProgramado', tipo: 'minutos', cada: 5,  activo: true },  // ver AVISOS 1, 6 y 7
  { handler: 'runGuerraRapidoProgramado',    tipo: 'horas',   cada: 2,  activo: true },  // ver AVISOS 2 y 6

  // ---- Mantenimiento diario (horas conservadas de installTriggers()) ----
  { handler: 'runUpdateProgramado',          tipo: 'diario',  hora: 12, activo: true },  // 17-oct-2026 (PF091): antes 'runUpdate'; lee el checkpoint, sin /clans ni /currentriverrace
  { handler: 'runResaltarDia',               tipo: 'diario',  hora: 5,  activo: true },
  { handler: 'runFormato',                   tipo: 'diario',  hora: 11, activo: true },
  { handler: 'runSyncCSV',                   tipo: 'diario',  hora: 7,  activo: true },
  { handler: 'runSincronizarContactos',      tipo: 'diario',  hora: 13, activo: true },

  // ---- Utilitarios ----
  { handler: 'onEditTrigger',                tipo: 'edicion',             activo: true },
  { handler: 'pingProxyRender',              tipo: 'minutos', cada: 10, activo: false },  // redundante con UptimeRobot (AVISO 8b); el respaldo lo hace 45_Vigilante_UptimeRobot.gs solo si UptimeRobot falla

  // ---- Antes de instalacion manual (ver AVISO 3) ----
  { handler: 'descargarCards',               tipo: 'semanal', dia: 1, hora: 5, activo: true },
  { handler: 'resolverAlertasHistorialGuerra', tipo: 'diario', hora: 6, activo: true },
  { handler: 'generarIndiceClanesExternosProgramado', tipo: 'semanal', dia: 2, hora: 9, activo: true },  // 5-nov-2026 (PF376): índice de clanes externos cada martes a las 9 (Lima); si queda incompleto se continúa solo
  { handler: 'descargarRankingsSemanal', tipo: 'semanal', dia: 1, hora: 8, activo: true },  // 6-nov-2026 (PF393): rankings de Perú y globales, una sola descarga a la semana (lunes, entre las 8:00 y las 8:59; fuera de la ventana de guerra de 4:00 a 4:59); 6 llamadas a la API, ~1 a 2 min
  { handler: '_autogenerarParCRListaSiCorrespondeInicioTemporada', tipo: 'diario', hora: 6, activo: true },
  { handler: 'generarManualesAdministradoresProgramado', tipo: 'diario', hora: 15, activo: true },  // §PF613: manuales en PDF, despues de runUpdateProgramado (12) y runSincronizarContactos (13); solo regenera lo que cambio
  { handler: 'actualizarControlMedallasWeb', tipo: 'semanal', dia: 3, hora: 23, activo: true },  // 25-nov-2026 (PF584): control de medallas contra la web, cada miércoles entre las 23:00 y las 23:59 (Lima); para entonces las capturas de entrenamiento de lunes a miércoles ya guardaron el cierre del domingo en Control_Medallas_API.csv. Solo lee y escribe CSV de Drive (no llama a la API)
  { handler: 'vigilarJugadoresProgramado', tipo: 'horas', cada: 1, activo: true }  // 8-dic-2026 (PF711): revisa clan y rol de los jugadores vigilados cada hora; sin vigilados no escribe nada (63_Jugadores_Vigilados.gs)
];

// Nombres que NO deben tener activador y que, si alguno sigue instalado, se retira al activar/desactivar. Desde el 17-oct-2026
// son las versiones MANUALES (sin sufijo); los activadores usan las versiones ...Programado (antes eran disparadores de versiones
// anteriores del proyecto). [-> Contexto_Base_Web.md §PF091]
var ACTIVADORES_HANDLERS_LEGADOS_ = ['runGuerraRapido', 'runPendientesYMensajes', 'runUpdate'];

var _ACTIVADORES_DIAS_ = null;

// =============================================================================
// PARTE 1 — FUNCIONES QUE SE CORREN A MANO
// =============================================================================

// ----- Activadores: instalar y quitar todos -----

/**
 * activarTodosLosActivadores() [→ Contexto_Base_Web.md §08B004]
 */
function activarTodosLosActivadores() {
  // §PF760 (H-004): los días se validan antes de retirar nada, para no dejar la instalación a medias.
  ACTIVADORES_CONFIG.forEach(function (c) {
    if (c.activo !== false && c.tipo === 'semanal' && [1, 2, 3, 4, 5, 6, 7].indexOf(c.dia) < 0) {
      throw new Error('[Activadores] Día inválido para ' + c.handler + ': ' + c.dia + ' (1 = lunes … 7 = domingo). No se cambió ningún activador.');
    }
  });
  var retirados = _retirarActivadoresAdministrados_();
  var creados = [], omitidos = [];
  for (var i = 0; i < ACTIVADORES_CONFIG.length; i++) {
    var c = ACTIVADORES_CONFIG[i];
    if (c.activo === false) { omitidos.push(c.handler); continue; }
    _crearActivador_(c);
    creados.push(c.handler + ' (' + _describirActivador_(c) + ')');
  }
  Logger.log('[Activadores] Retirados antes de instalar: ' + retirados + '. Instalados: ' + creados.length +
    ' -> ' + creados.join(' | ') +
    (omitidos.length ? '. Omitidos (activo:false): ' + omitidos.join(', ') : '') +
    '. El torneo en vivo y las continuaciones automaticas no se tocaron.');
  _avisarCuotaActivadores_();
}

/**
 * desactivarTodosLosActivadores() [→ Contexto_Base_Web.md §08B005]
 */
function desactivarTodosLosActivadores() {
  var retirados = _retirarActivadoresAdministrados_();
  var quedan = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  Logger.log('[Activadores] Retirados: ' + retirados + '. Siguen instalados (no administrados aqui): ' +
    (quedan.length ? quedan.join(', ') : 'ninguno') + '.');
}

// =============================================================================
// PARTE 2 — FUNCIONES QUE NO SE CORREN A MANO
// =============================================================================

// ----- Activadores: ayudas (en el orden en que las usa activarTodosLosActivadores) -----

// Helpers internos [→ Contexto_Base_Web.md §08B006]

/** Borra los activadores cuyo handler esta en ACTIVADORES_CONFIG o en los legados. Devuelve cuantos borro. */
function _retirarActivadoresAdministrados_() {
  var handlers = ACTIVADORES_HANDLERS_LEGADOS_.slice();
  for (var i = 0; i < ACTIVADORES_CONFIG.length; i++) handlers.push(ACTIVADORES_CONFIG[i].handler);
  var triggers = ScriptApp.getProjectTriggers();
  var borrados = 0;
  for (var j = 0; j < triggers.length; j++) {
    if (handlers.indexOf(triggers[j].getHandlerFunction()) >= 0) {
      ScriptApp.deleteTrigger(triggers[j]);
      borrados++;
    }
  }
  return borrados;
}

/** Crea un activador segun su entrada de ACTIVADORES_CONFIG. */
function _crearActivador_(c) {
  var b = ScriptApp.newTrigger(c.handler);
  switch (c.tipo) {
    case 'minutos': b.timeBased().everyMinutes(c.cada).create(); break;
    case 'horas':   b.timeBased().everyHours(c.cada).create(); break;
    case 'diario':  b.timeBased().everyDays(1).atHour(c.hora).create(); break;
    case 'semanal':
      if (!_ACTIVADORES_DIAS_) {
        _ACTIVADORES_DIAS_ = [null, ScriptApp.WeekDay.MONDAY, ScriptApp.WeekDay.TUESDAY, ScriptApp.WeekDay.WEDNESDAY,
          ScriptApp.WeekDay.THURSDAY, ScriptApp.WeekDay.FRIDAY, ScriptApp.WeekDay.SATURDAY, ScriptApp.WeekDay.SUNDAY];
      }
      if (!_ACTIVADORES_DIAS_[c.dia]) throw new Error('[Activadores] Día inválido para ' + c.handler + ': ' + c.dia + ' (1 = lunes … 7 = domingo).');
      b.timeBased().onWeekDay(_ACTIVADORES_DIAS_[c.dia]).atHour(c.hora).create();
      break;
    case 'edicion': b.forSpreadsheet(_getSs()).onEdit().create(); break;
    default: throw new Error('[Activadores] Tipo de activador desconocido para ' + c.handler + ': ' + c.tipo);
  }
}

/**
 * _avisarCuotaActivadores_() [§PF759, H-001]
 * Apps Script permite 20 activadores por proyecto y usuario. Los permanentes de ACTIVADORES_CONFIG ocupan 17; los dinámicos (torneo en vivo,
 * continuaciones) usan el resto. Escribe en el registro cuántos hay y avisa al pasar de 17. Devuelve el texto (para el diagnóstico).
 */
function _avisarCuotaActivadores_() {
  var n = ScriptApp.getProjectTriggers().length;
  var txt = '[Activadores] ' + n + ' de 20 activadores en uso.' +
    (n > 17 ? ' AVISO: quedan ' + (20 - n) + ' de margen; con 20, Apps Script rechaza crear continuaciones y el torneo en vivo.' : '');
  Logger.log(txt);
  return txt;
}

/** Texto corto del horario de un activador, para el log. */
function _describirActivador_(c) {
  switch (c.tipo) {
    case 'minutos': return 'cada ' + c.cada + ' min';
    case 'horas':   return 'cada ' + c.cada + ' h';
    case 'diario':  return 'diario, hora ' + c.hora;
    case 'semanal': return 'semanal, dia ' + c.dia + ', hora ' + c.hora;
    case 'edicion': return 'al editar la hoja';
    default:        return c.tipo;
  }
}
