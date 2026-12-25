// =============================================================================
// 12_Datos_Drive_GitHub.gs
// Copia automática de los CSV de guerra y de la carpeta de informes de Drive a
// GitHub (repo GrupoTerna/Backend, carpeta «Datos descargados/CSV/»), para que
// Claude pueda leerlos sin que la usuaria los suba a mano.
// [→ Contexto_Base_Web.md §PF241]
//
// QUÉ COPIA (ver DATOS_GH_FUENTES_):
//   - Tampermonkey/ (CSV/Tampermonkey de Drive): TODOS los archivos de texto de la carpeta (desde el 1-nov-2026, §PF324; antes una lista de nombres más un filtro, y por eso
//     HistorialGuerra_Grupal.csv, que se mudó a esta carpeta, no llegaba)   → Datos descargados/CSV/Tampermonkey/
//     Excepción de tamaño (§PF554, 21-nov-2026): Correcciones_Guerra.csv tiene su propia fuente con tope de 30 MB (el de la carpeta es de 8 MB); pesaba 15 MB y se subía a mano.
//     Hoy: Correcciones_Guerra.csv, Correcciones_Nuevos.csv, Backup_Guerra_Semanal.csv, HistorialGuerra_Grupal.csv, Correcciones_RiverRace_Pendientes.csv y los Log_Tampermonkey_*.csv.
//   - Carpeta Seasons: Cache_Seasons.json (respuesta cruda de descargarSeasons(), ids de
//     temporada de Supercell)  → Datos descargados/JSON/Endpoints/Seasons/
//   - Backup_Guerra.csv, Backup_Guerra_Logs.csv y Guerra_Desglose.csv (desde el 10-nov-2026, §PF443; formato ancho de §PF442) → Datos descargados/CSV/Hojas/
//     Más Backup_Historial_I-S.csv y Backup_Historial_A-D.csv (desde el 19-nov-2026, §PF518). Siguen sin copiarse Backup_Comentarios.csv, Backup_Directorio.csv y Backup_Inactivos.csv
//     (§PF241, decisión del 25-oct-2026): el Directorio puede traer celulares y los otros son datos por jugador sin relación con la guerra.
//   - Subcarpeta Jugador de la carpeta CSV de Drive: solo Battlelog_Capturas.csv (desde el 10-nov-2026, §PF443; lo escribe generarGuerraDesglose() de Base) → Datos descargados/CSV/Jugador/
//   - Carpeta Grupal de RoyaleAPI (desde el 1-nov-2026, §PF321): los «Grupal - <clan>.json» → Datos descargados/JSON/RoyaleAPI/Grupal/
//   - Carpeta Individual de RoyaleAPI (JSON por jugador; desde el 25-oct-2026, §PF276): todos los .json
//     → Datos descargados/JSON/RoyaleAPI/Individual/. Se omiten los nombres con una fecha AAAA-MM-DD pegada
//     antes del tag (el defecto que corrige _buildHistorialGuerraFilename, §PF275): el repo ya tiene esos
//     archivos con el nombre limpio y no se quiere repetirlos.
//   - Carpeta de informes: TODOS los archivos de texto que haya (CSV, TXT, JSON,
//     MD, PY), también los que cree una función nueva, porque se recorre la
//     carpeta y no una lista de nombres  → Datos descargados/CSV/Informes/
//     Se omiten las copias «Backup_Guerra ANTES de ...» (pesan unos 2 MB cada
//     una y son copias de Backup_Guerra.csv).
//   - Subcarpeta Informes/Cruce_Meta de Drive (Cruce_* y Cotejo_*, §PF185; desde el 31-oct-2026, §PF315): todos los archivos de texto
//     → Datos descargados/CSV/Informes/Cruce_Meta/. La carpeta de informes se recorre sin entrar en sus subcarpetas, y desde §PF185 el cruce
//     de CurrentRiverRace contra Backup_Guerra (Cruce_CRR_*) y sus hallazgos viven allí, por eso no llegaban a GitHub.
//
// REGLAS DE SEGURIDAD (el repo es público):
//   - Un archivo con posible token o clave se omite (reutiliza _githubRevisarSecretos_).
//   - Un archivo con posible número de teléfono se omite. Solo se informa el número
//     de línea, nunca el valor. Los números de 13 cifras que empiezan con 15 a 19
//     (marcas de tiempo en milisegundos) no cuentan.
//   - Un archivo omitido no frena a los demás.
//   - Solo agrega o actualiza archivos: nunca borra nada del repo.
//
// CUÁNDO: un activador diario (instalarActivadorDatosDriveGithub) o a mano
// (subirDatosDriveAGithub). Solo se leen los archivos cuya fecha de modificación, tamaño o carpeta de destino cambió desde la última copia (propiedades del script DATOS_GH_...;
// §PF324: la memoria incluye el destino, así que la primera corrida tras este cambio revisa todos los archivos una vez y se continúa sola).
//
// TOKEN: el mismo GITHUB_TOKEN del Generador (repo Backend, Contents: Read and write).
// Desde el 25-oct-2026 (§PF272, pedido de la usuaria) el registro de la corrida lista los archivos subidos agrupados por carpeta de destino,
// con el total por carpeta (_datosGhLineasPorCarpeta_); el modo revisión lo muestra igual.
// Desde el 25-oct-2026 (§PF276) si una corrida se queda sin tiempo, la continuación se programa sola (un activador a 1 minuto, que se repite hasta terminar),
// también cuando se corre a mano o forzada; antes solo lo hacía el activador diario.
// Desde el 25-oct-2026 (§PF278) si GitHub frena por exceso de escrituras (HTTP 403 «rate limit»/429) la continuación se programa a 10 minutos; y
// _githubCommitArchivos_ sube el contenido dentro de los árboles cuando son muchos archivos (no un blob por archivo).
// Sin probar en Apps Script real al escribir este archivo.
// =============================================================================

// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 27-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Copia de Drive a GitHub: ejecución (subir, forzado, revisar sin subir; la que lanza el activador y su continuación)
//    - Activador diario: instalar y quitar
//  Parte 2 — Funciones que no se corren a mano
//    - Copia de Drive a GitHub: lógica y ayudas (en el orden en que las llama _datosDriveAGithub_)
//    - Activador diario: ayuda
// Dentro de cada tema, en el orden en que se espera ejecutarlas. Al reordenar no se cambió el código de ninguna función.

var DATOS_GH_CARPETA_TAMPERMONKEY_ = '1rYAHT0dCpAPFT6BYXDncpuo9ZY780LFt';
var DATOS_GH_CARPETA_HOJAS_        = '1emYkDZMEzYgO5lwmtY-NMhFc5JJd2I3R';
var DATOS_GH_CARPETA_INFORMES_     = '17Mv2oQFTMIdSKlGyHNnrBiApYoHfHg4X';
var DATOS_GH_CARPETA_INDIVIDUAL_   = '1U11RBaJJLdqJST9wJF4z_ExcLE92TjO7';   // = DRIVE_FOLDER_ID_ROYALEAPI_INDIVIDUAL de Base (01_Config_Global.gs)
var DATOS_GH_CARPETA_SEASONS_      = '1oIMkaJS6ElqXD9Z8xRA5jn0YVaz3l01d';   // = DRIVE_FOLDER_ID_SEASONS de Base (01_Config_Global.gs)
var DATOS_GH_CARPETA_GRUPAL_       = '1T8PhxVVRZ-p7o2A_U6ARP-LsC3Zg7ObL';   // = DRIVE_FOLDER_ID_ROYALEAPI_GRUPAL de Base (01_Config_Global.gs): los JSON grupales por clan (§PF321)
var DATOS_GH_CARPETA_CSV_          = '1rTp5gXQ0ydnkM3eg6wy2vfOrpUp9GOsR';   // = DRIVE_FOLDER_ID_CSV de Base (01_Config_Global.gs): raíz de la carpeta CSV; de aquí solo se copia Battlelog_Capturas.csv de la subcarpeta Jugador (§PF443)
var DATOS_GH_CARPETA_CRR_          = '1xZr_GxHbuG_Y4gzPHZQxduhzkF8CeFPg';   // = DRIVE_FOLDER_ID_CURRENTRIVERRACE de Base (01_Config_Global.gs): raíz de CurrentRiverRace; de aquí solo se copia la subcarpeta Capturas_Continuas (§PF426)

var DATOS_GH_MAX_CORRECCIONES_GUERRA_ = 30 * 1024 * 1024;   // §PF554: tope de Correcciones_Guerra.csv (sube con el tiempo); por debajo de los 50 MB en que GitHub empieza a avisar

var DATOS_GH_FUENTES_ = [
  { carpetaId: DATOS_GH_CARPETA_TAMPERMONKEY_,   // 1-nov-2026 (§PF324, pedido de la usuaria): TODA la carpeta, sin lista de nombres ni filtro; así un archivo nuevo (como HistorialGuerra_Grupal.csv al mudarse aquí) llega solo
    todos: true,
    omitir: /^Correcciones_Guerra(\.csv$|_antes_)/,   // §PF554: Correcciones_Guerra.csv pesa más de 8 MB y tiene su propia fuente, justo debajo; §PF705: las copias «_antes_» (17 MB) no se copian
    destino: 'Datos descargados/CSV/Tampermonkey/', maxBytes: 8 * 1024 * 1024 },
  { carpetaId: DATOS_GH_CARPETA_TAMPERMONKEY_,   // §PF554 (21-nov-2026, pedido de la usuaria): excepción de tamaño solo para Correcciones_Guerra.csv (15 MB el 21-nov; la subía a mano). El tope de 8 MB era nuestro, no de GitHub (GitHub avisa a los 50 MB y rechaza a los 100 MB)
    nombres: ['Correcciones_Guerra.csv'],
    destino: 'Datos descargados/CSV/Tampermonkey/', maxBytes: DATOS_GH_MAX_CORRECCIONES_GUERRA_ },
  { carpetaId: DATOS_GH_CARPETA_SEASONS_,
    nombres: ['Cache_Seasons.json'],
    destino: 'Datos descargados/JSON/Endpoints/Seasons/', maxBytes: 1 * 1024 * 1024 },
  { carpetaId: DATOS_GH_CARPETA_HOJAS_,
    nombres: ['Backup_Guerra.csv', 'Backup_Guerra_Logs.csv', 'Guerra_Desglose.csv', 'Backup_Historial_I-S.csv', 'Backup_Historial_A-D.csv'],   // §PF443: Guerra_Desglose.csv (unos 3 MB) lo escribe generarGuerraDesglose() de Base en esta misma carpeta; §PF518 (19-nov-2026, pedido de la usuaria): los dos Historial (Backup_Comentarios.csv, Backup_Directorio.csv y Backup_Inactivos.csv siguen fuera)
    destino: 'Datos descargados/CSV/Hojas/', maxBytes: DATOS_GH_MAX_CORRECCIONES_GUERRA_ }, // PF816: Backup_Guerra.csv crece y con 8 MB se habría dejado de copiar
  { carpetaId: DATOS_GH_CARPETA_CSV_,   // §PF443: Battlelog_Capturas.csv (qué cubre cada captura de battlelog; unos 126 filas) está en la subcarpeta Jugador, que se busca por nombre
    subcarpeta: 'Jugador',
    nombres: ['Battlelog_Capturas.csv'],
    destino: 'Datos descargados/CSV/Jugador/', maxBytes: 1 * 1024 * 1024 },
  { carpetaId: DATOS_GH_CARPETA_INDIVIDUAL_,
    todos: true,
    omitir: /\d{4}-\d{2}-\d{2} - #/,
    destino: 'Datos descargados/JSON/RoyaleAPI/Individual/', maxBytes: 1 * 1024 * 1024 },
  { carpetaId: DATOS_GH_CARPETA_GRUPAL_,   // §PF321: un JSON por clan con lo que trae su Log (Grupal - <clan>.json); el CSV grupal ya no está en esta carpeta
    todos: true,
    solo: /^Grupal - .*\.json$/i,
    destino: 'Datos descargados/JSON/RoyaleAPI/Grupal/', maxBytes: 4 * 1024 * 1024 },
  { carpetaId: DATOS_GH_CARPETA_INFORMES_,
    todos: true,
    omitir: /^Backup_Guerra ANTES de /i,
    destino: 'Datos descargados/CSV/Informes/', maxBytes: 3 * 1024 * 1024 },
  { carpetaId: DATOS_GH_CARPETA_CRR_,   // §PF426: capturas continuas de currentriverrace (04:45 a 07:00 Lima, un archivo nuevo por captura y clan); solo esa subcarpeta, no las carpetas por clan
    subcarpeta: 'Capturas_Continuas',
    todos: true,
    destino: 'Datos descargados/JSON/Endpoints/CurrentRiverRace/Capturas_Continuas/', maxBytes: 1 * 1024 * 1024 },
  { carpetaId: DATOS_GH_CARPETA_INFORMES_,   // §PF315: subcarpeta Cruce_Meta de Informes (se busca por nombre dentro de esa carpeta)
    subcarpeta: 'Cruce_Meta',
    todos: true,
    destino: 'Datos descargados/CSV/Informes/Cruce_Meta/', maxBytes: 4 * 1024 * 1024 }
];

// §PF317 (31-oct-2026, pedido de la usuaria): archivos cuyas columnas numéricas no se revisan en busca de teléfonos. Nombre del archivo → cuántas columnas
// del principio se revisan (las de texto libre); el resto son rangos calculados y pueden traer cifras largas que no son teléfonos. Cruce_CRR_Restricciones.csv
// (módulo 59): ID, Temporada, Semana, Clan, Tag, Nombre, Capturas, Estado, Métricas utilizables y Notas son las columnas 0 a 9 (se revisan 10); desde la 10 son rangos.
var DATOS_GH_EXCEPCION_TELEFONOS_ = { 'Cruce_CRR_Restricciones.csv': 10 };

// §PF451 (14-nov-2026, pedido de la usuaria): nombres de clan reales que parecen un celular (9 o más cifras seguidas) y no lo son; los nombres de clan son públicos.
// Solo cuenta el nombre COMPLETO y exacto: una cifra pegada antes («2987660457 xd») o una letra pegada después («987660457 xdd») ya no coincide. Cualquier otro número de la
// misma línea sigue revisándose, así que un celular que llegara por un error de índice de columnas se seguiría detectando. Se usa en _datosGhBuscarTelefonos_ y en la subida
// puntual de 08_GitHub.gs. Para agregar otro nombre: una línea más en esta lista, con el texto completo y exacto.
var DATOS_GH_NOMBRES_PERMITIDOS_ = ['987660457 xd'];       // clan «987660457 xd» (#L22JLJYL), RoyaleAPI

var DATOS_GH_PREFIJO_ESTADO_   = 'DATOS_GH_';
var DATOS_GH_HANDLER_AUTO_     = 'subirDatosDriveAGithubAuto';
var DATOS_GH_HANDLER_SEGUIR_   = 'subirDatosDriveAGithubContinuar';
var DATOS_GH_LOTE_BYTES_       = 8 * 1024 * 1024;   // tamaño máximo de contenido por commit; un archivo más grande que el lote (Correcciones_Guerra.csv, §PF554) va solo en su propio commit
var DATOS_GH_TIEMPO_MAX_MS_    = 4 * 60 * 1000;     // a los 4 min deja lo que falte para la corrida siguiente
var DATOS_GH_PROP_FALLOS_      = 'DATOS_GH_FALLOS_SEGUIDOS';   // §PF705: continuaciones seguidas programadas por un fallo pasajero de GitHub
var DATOS_GH_PROP_CORTES_      = 'DATOS_GH_CORTES_SEGUIDOS';   // PF809: corridas seguidas que no llegaron a terminar
var DATOS_GH_PROP_GENERACION_  = 'DATOS_GH_GENERACION';       // PF812: sube con cada corrida forzada
var DATOS_GH_MEMORIA_NOMBRE_    = 'Memoria_Copia_GitHub.json'; // PF814: en la carpeta CSV de Drive (su raíz no se copia a GitHub)
var DATOS_GH_MIGRAR_MAX_MS_     = 90 * 1000;                   // tiempo por corrida para borrar las propiedades viejas
var DATOS_GH_MAX_CORTES_       = 3;                           // pasado este número no se programa más respaldo
var DATOS_GH_RESPALDO_MS_      = 8 * 60 * 1000;               // después del límite de 6 min de Apps Script
var DATOS_GH_MAX_FALLOS_       = 3;                           // pasado este número, la corrida termina con error y no se reprograma

// =============================================================================
// PARTE 1 — FUNCIONES QUE SE CORREN A MANO
// =============================================================================

// ----- Copia de Drive a GitHub: ejecución -----

/** Sube lo que cambió en Drive desde la última copia. Para correr a mano. */
function subirDatosDriveAGithub() {
  return _datosDriveAGithub_({ forzar: false, soloRevisar: false });
}

/** Igual, pero ignora la memoria de lo ya copiado y revisa todos los archivos. */
function subirDatosDriveAGithubForzado() {
  return _datosDriveAGithub_({ forzar: true, soloRevisar: false });
}

/** Prueba sin escribir nada en GitHub: dice qué subiría y qué omitiría y por qué. */
function revisarDatosDriveAGithubSinSubir() {
  return _datosDriveAGithub_({ forzar: true, soloRevisar: true });
}

/** Lo que ejecuta el activador diario. Nunca lanza error. */
function subirDatosDriveAGithubAuto() {
  try {
    PropertiesService.getScriptProperties().deleteProperty(DATOS_GH_PROP_CORTES_); // PF809: cada día vuelve a tener sus reintentos
    return _datosDriveAGithub_({ forzar: false, soloRevisar: false, auto: true });
  } catch (e) {
    console.error('[DatosDriveGitHub] ' + (e && e.message ? e.message : e));
  }
}

/** Continuación de una corrida que se quedó sin tiempo (la crea la propia función). */
function subirDatosDriveAGithubContinuar() {
  _datosGhQuitarActivadores_(DATOS_GH_HANDLER_SEGUIR_);
  try {
    return _datosDriveAGithub_({ forzar: false, soloRevisar: false, auto: true });
  } catch (e) {
    console.error('[DatosDriveGitHub] ' + (e && e.message ? e.message : e));
  }
}

// ----- Activador diario: instalar y quitar -----

/** Crea el activador diario (hora de Lima): atHour(5) + nearMinute(30) = entre las 5:15 y las 5:45; antes 4:00 a 5:00 (§PF279) y 5:00 a 5:59 (§PF279), cambiado el 26-oct-2026 (§PF280) para que no caiga mientras Base hace su primera corrida completa y la cola del respaldo CSV (5:00 a ~5:12). Se corre una sola vez. */
function instalarActivadorDatosDriveGithub() {
  _datosGhQuitarActivadores_(DATOS_GH_HANDLER_AUTO_);
  ScriptApp.newTrigger(DATOS_GH_HANDLER_AUTO_)
    .timeBased().everyDays(1).atHour(5).nearMinute(30).inTimezone('America/Lima').create();
  console.log('Activador diario creado: ' + DATOS_GH_HANDLER_AUTO_ + ' (entre las 5:15 y las 5:45, hora de Lima).');
}

/** Quita el activador diario y cualquier continuación pendiente. */
function quitarActivadorDatosDriveGithub() {
  var n = _datosGhQuitarActivadores_(DATOS_GH_HANDLER_AUTO_) + _datosGhQuitarActivadores_(DATOS_GH_HANDLER_SEGUIR_);
  console.log('Activadores eliminados: ' + n + '.');
}

// =============================================================================
// PARTE 2 — FUNCIONES QUE NO SE CORREN A MANO
// =============================================================================

// ----- Copia de Drive a GitHub: lógica y ayudas -----

// PF808: medidores. Cada tramo deja EMPIEZA y TERMINÓ; en una ejecución cortada, el último EMPIEZA sin TERMINÓ es el tramo lento.
function _datosGhMedir_(t0, etiqueta, tramo) {
  var ini = Date.now();
  console.log('[Medidor] EMPIEZA ' + etiqueta + ' | la ejecución lleva ' + Math.round((ini - t0) / 1000) + ' s de 360');
  var res = tramo();
  console.log('[Medidor] TERMINÓ ' + etiqueta + ' en ' + (Math.round((Date.now() - ini) / 100) / 10) + ' s | la ejecución lleva ' + Math.round((Date.now() - t0) / 1000) + ' s de 360');
  return res;
}

function _datosDriveAGithub_(op) {
  var t0 = Date.now();
  if (!_githubToken_()) throw 'Falta GITHUB_TOKEN: Configuración del proyecto → Propiedades del script.';

  var lock = LockService.getScriptLock();
  if (!_datosGhMedir_(t0, 'esperar el candado', function() { return lock.tryLock(10000); })) {
    console.log('[DatosDriveGitHub] Otra corrida está en curso; no se hace nada.');
    return 'Otra corrida en curso.';
  }
  var respaldo = false, continuacionProgramada = false;
  try {
    var props = PropertiesService.getScriptProperties();
    // PF809: si la plataforma corta esta ejecución no corre nada más, así que la continuación se programa antes de empezar y se quita al terminar.
    if (!op.soloRevisar) respaldo = _datosGhProgramarRespaldo_(props);
    // PF812: una corrida forzada abre una generación nueva, así ninguna huella anterior coincide. Lo que falte (por tiempo o por un corte) lo retoma la continuación, que no es forzada.
    if (op.forzar && !op.soloRevisar) props.setProperty(DATOS_GH_PROP_GENERACION_, String(Number(props.getProperty(DATOS_GH_PROP_GENERACION_) || 0) + 1));
    var generacion = Number(props.getProperty(DATOS_GH_PROP_GENERACION_) || 0);
    console.log(_datosGhResumenMemoria_(props.getProperties())); // PF813
    // PF814: la memoria (DATOS_GH_<idArchivo>@<carpeta de destino> = '<modificado ms>_<tamaño>', §PF324) vive en un archivo de Drive.
    var memoria = _datosGhMedir_(t0, 'leer la memoria de lo ya copiado', function() { return _datosGhLeerMemoria_(props, !op.soloRevisar); });
    var estado = memoria.mapa;
    var lista = _datosGhListarCandidatos_(t0);
    var omitidos = lista.problemas.slice();
    var sinCambios = 0;
    var porSubir = [];            // { entrada, clave, huella, bytes }
    var pendientes = 0;
    var revisados = [];

    for (var i = 0; i < lista.candidatos.length; i++) {
      var c = lista.candidatos[i];
      if (i % 100 === 0) console.log('[Medidor] revisando el archivo ' + (i + 1) + ' de ' + lista.candidatos.length + ' | la ejecución lleva ' + Math.round((Date.now() - t0) / 1000) + ' s de 360');
      var f = c.archivo;
      var nombre = f.getName();
      var huella = (f.getLastUpdated().getTime() + generacion) + '_' + f.getSize(); // PF812/PF813: la generación va sumada a la fecha para no alargar la memoria
      var clave = DATOS_GH_PREFIJO_ESTADO_ + f.getId() + '@' + c.destino; // §PF324: con el destino, un archivo que cambia de carpeta (mismo ID y misma fecha) se vuelve a copiar a la nueva ruta

      if (!op.forzar && estado[clave] === huella) { sinCambios++; continue; }
      if (Date.now() - t0 > DATOS_GH_TIEMPO_MAX_MS_) {
        pendientes++;
        continue;
      }

      var bytesDrive = f.getSize();
      if (bytesDrive > c.maxBytes) {
        omitidos.push(nombre + ' → pesa ' + bytesDrive + ' bytes y el máximo es ' + c.maxBytes);
        continue;
      }
      if (bytesDrive > c.maxBytes * 0.8) console.log('[DatosDriveGitHub] AVISO: ' + nombre + ' pesa ' + bytesDrive + ' bytes, más del 80 % de su tope (' + c.maxBytes + '); al pasarlo deja de copiarse.'); // PF816
      var contenido = _datosGhMedir_(t0, 'leer de Drive ' + nombre + ' (' + bytesDrive + ' bytes)', function() { return f.getBlob().getDataAsString('UTF-8'); });
      var bytesTexto = _datosGhBytesUtf8_(contenido);   // §PF554: sin getBytes() (un arreglo de millones de números en los CSV grandes)
      if (bytesTexto !== bytesDrive) {
        omitidos.push(nombre + ' → Drive dice ' + bytesDrive + ' bytes y el texto leído da ' + bytesTexto + ' (no es UTF-8 limpio); no se copia para no alterarlo');
        continue;
      }
      var rev = _datosGhMedir_(t0, 'buscar secretos en ' + nombre, function() { return _githubRevisarSecretos_([{ name: nombre, source: contenido }]); });
      if (rev.bloqueos.length) {
        omitidos.push(nombre + ' → posible secreto: ' + rev.bloqueos.join(', '));
        continue;
      }
      var tel = _datosGhMedir_(t0, 'buscar teléfonos en ' + nombre, function() { return _datosGhBuscarTelefonos_(_datosGhTextoParaTelefonos_(nombre, contenido)); });
      if (tel.length) {
        omitidos.push(nombre + ' → posible teléfono: ' + tel.join(', ') + '. Revisa el archivo; no se copió a un repo público');
        continue;
      }
      var ruta = c.destino + nombre.replace(/[\/\\]/g, '_');
      porSubir.push({ entrada: { path: ruta, content: contenido }, clave: clave, huella: huella, bytes: bytesTexto });
      revisados.push(ruta);
    }

    console.log('════════════════════════════════════════════');
    console.log('Copia de Drive a GitHub (Datos descargados): ' + lista.candidatos.length + ' archivos vistos, ' +
                sinCambios + ' sin cambios desde la última copia, ' + porSubir.length + ' por subir, ' +
                omitidos.length + ' omitidos, ' + pendientes + ' para la próxima corrida.');
    console.log('════════════════════════════════════════════');
    omitidos.forEach(function(o) { console.log('  ✗ ' + o); });

    if (op.soloRevisar) {
      if (revisados.length) console.log('Subiría, por carpeta (' + revisados.length + ' archivos):');
      _datosGhLineasPorCarpeta_(revisados).forEach(function(l) { console.log(l); });
      console.log('Modo revisión: no se escribió nada en GitHub.');
      return 'Revisión: ' + porSubir.length + ' por subir, ' + omitidos.length + ' omitidos.';
    }

    // Se sube en lotes para no pasar de unos 8 MB de contenido por commit.
    var subidos = 0, commits = [], sinCambioGit = 0;
    var rutasSubidas = [];      // PF272: rutas que de verdad entraron en un commit
    var lote = [], bytesLote = 0;
    var marca = Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy HH:mm:ss');
    var vaciar = function() {
      if (!lote.length) return;
      var mensaje = 'Datos descargados: copia automática desde Drive - ' + marca + ' (Lima) - ' + lote.length + ' archivos';
      var res = _datosGhMedir_(t0, 'commit en GitHub de ' + lote.length + ' archivos (' + bytesLote + ' bytes)', function() {
        return _githubCommitArchivos_(lote.map(function(x) { return x.entrada; }), '(sin borrar)/', [], mensaje);
      });
      if (res.sinCambios) sinCambioGit += lote.length;
      else { subidos += lote.length; commits.push(res.commit.substring(0, 7)); lote.forEach(function(x) { rutasSubidas.push(x.entrada.path); }); }
      // Recién ahora, con el commit hecho (o GitHub ya igual), se recuerda la huella.
      lote.forEach(function(x) { memoria.mapa[x.clave] = x.huella; });
      _datosGhMedir_(t0, 'guardar la memoria de ' + lote.length + ' archivos', function() { _datosGhGuardarMemoria_(memoria); });
      lote = []; bytesLote = 0;
    };
    // §PF278: si GitHub frena por exceso de escrituras (HTTP 403 «rate limit» o 429), no se termina con error:
    // lo que ya se subió queda hecho, lo del lote que falló no guardó su huella (se repite) y se programa la continuación a 10 minutos.
    // §PF705: lo mismo ante un fallo pasajero que siguió tras los reintentos (HTTP 5xx, conexión o rama movida), hasta DATOS_GH_MAX_FALLOS_ seguidos.
    var frenoGithub = false, falloPasajero = false;
    try {
      porSubir.forEach(function(x) {
        if (bytesLote + x.bytes > DATOS_GH_LOTE_BYTES_ && lote.length) vaciar();
        lote.push(x); bytesLote += x.bytes;
      });
      vaciar();
      props.deleteProperty(DATOS_GH_PROP_FALLOS_);
    } catch (eSubida) {
      if (_ghEsLimiteDeGithub_(eSubida)) {
        frenoGithub = true;
        console.log('GitHub frenó las escrituras por exceso de peticiones: ' + String(eSubida).substring(0, 120));
      } else {
        var fallos = Number(props.getProperty(DATOS_GH_PROP_FALLOS_) || 0) + 1;
        if (!_ghEsFalloPasajero_(eSubida) || fallos > DATOS_GH_MAX_FALLOS_) {
          props.deleteProperty(DATOS_GH_PROP_FALLOS_);
          throw eSubida;
        }
        props.setProperty(DATOS_GH_PROP_FALLOS_, String(fallos));
        falloPasajero = true;
        console.log('Fallo pasajero de GitHub (' + fallos + ' de ' + DATOS_GH_MAX_FALLOS_ + ' seguidos): ' + String(eSubida).substring(0, 160));
      }
      pendientes += porSubir.length - subidos - sinCambioGit;   // incluye el lote que falló
    }

    var texto = 'Copia a GitHub: ' + subidos + ' archivos subidos' + (commits.length ? ' (commit ' + commits.join(', ') + ')' : '') +
                ', ' + sinCambioGit + ' ya estaban idénticos en GitHub, ' + sinCambios + ' sin cambios en Drive, ' +
                omitidos.length + ' omitidos, ' + pendientes + ' pendientes.';
    console.log(texto);
    if (rutasSubidas.length) {
      console.log('Archivos subidos, por carpeta de Datos descargados (' + rutasSubidas.length + '):');
      _datosGhLineasPorCarpeta_(rutasSubidas).forEach(function(l) { console.log(l); });
    }

    // Si falta algo por falta de tiempo, se programa sola la continuación (también en corridas a mano o forzadas; no en la revisión).
    if (pendientes && !op.soloRevisar) {
      _datosGhQuitarActivadores_(DATOS_GH_HANDLER_SEGUIR_);
      var esperaMin = (frenoGithub || falloPasajero) ? 10 : 1;
      ScriptApp.newTrigger(DATOS_GH_HANDLER_SEGUIR_).timeBased().after(esperaMin * 60 * 1000).create();
      continuacionProgramada = true;
      console.log('Quedaron ' + pendientes + ' archivos ' + (frenoGithub ? 'porque GitHub frenó las escrituras' : (falloPasajero ? 'por un fallo pasajero de GitHub' : 'por falta de tiempo')) +
                  '; se continúa sola en ' + esperaMin + (esperaMin === 1 ? ' minuto' : ' minutos') + ' (no hace falta volver a correrla).');
    }
    return texto;
  } finally {
    // PF809: se llegó al final (bien o con error), así que no hubo corte.
    if (respaldo) {
      props.deleteProperty(DATOS_GH_PROP_CORTES_);
      if (!continuacionProgramada) _datosGhQuitarActivadores_(DATOS_GH_HANDLER_SEGUIR_);
    }
    lock.releaseLock();
  }
}

// PF814: lee la memoria del archivo de Drive y, si quedan propiedades de antes, las pasa al archivo y las borra (por tandas).
// Primero se guarda el archivo y recién después se borra: un corte en medio no pierde nada.
function _datosGhLeerMemoria_(props, limpiar) {
  var carpeta = DriveApp.getFolderById(DATOS_GH_CARPETA_CSV_);
  var it = carpeta.getFilesByName(DATOS_GH_MEMORIA_NOMBRE_), archivo = null;
  while (it.hasNext() && !archivo) { var f = it.next(); if (!f.isTrashed()) archivo = f; }
  var memoria = { carpeta: carpeta, archivo: archivo, mapa: archivo ? JSON.parse(archivo.getBlob().getDataAsString('UTF-8')) : {} };

  var viejas = props.getProperties(), borrar = [];
  Object.keys(viejas).forEach(function(k) {
    if (k.indexOf(DATOS_GH_PREFIJO_ESTADO_) !== 0) return;
    if (k.indexOf('@') !== -1) {
      if (!memoria.mapa[k]) memoria.mapa[k] = viejas[k];
      borrar.push(k);
    } else if (/^DATOS_GH_[A-Za-z0-9_-]{25,}$/.test(k)) {
      borrar.push(k); // formato anterior a §PF324 (sin la carpeta de destino): ya nadie lo lee
    }
  });
  if (!limpiar || !borrar.length) return memoria;

  _datosGhGuardarMemoria_(memoria);
  var ini = Date.now(), n = 0;
  while (n < borrar.length && Date.now() - ini < DATOS_GH_MIGRAR_MAX_MS_) props.deleteProperty(borrar[n++]);
  console.log('[DatosDriveGitHub] Propiedades viejas borradas: ' + n + ' de ' + borrar.length + (n < borrar.length ? ' (el resto, en la próxima corrida).' : '.'));
  return memoria;
}

function _datosGhGuardarMemoria_(memoria) {
  var texto = JSON.stringify(memoria.mapa);
  if (memoria.archivo) memoria.archivo.setContent(texto);
  else memoria.archivo = memoria.carpeta.createFile(DATOS_GH_MEMORIA_NOMBRE_, texto, 'application/json');
}

// PF813: Apps Script admite 500 KB de propiedades por proyecto; al llenarse, guardar la memoria de lo copiado falla.
function _datosGhResumenMemoria_(props) {
  var claves = Object.keys(props), bytes = 0, huellas = 0;
  claves.forEach(function(k) {
    bytes += _datosGhBytesUtf8_(k) + _datosGhBytesUtf8_(String(props[k]));
    if (k.indexOf(DATOS_GH_PREFIJO_ESTADO_) === 0 && k.indexOf('@') !== -1) huellas++;
  });
  var kb = Math.round(bytes / 1024);
  return '[DatosDriveGitHub] ' + (kb >= 400 ? 'AVISO: ' : '') + 'propiedades del proyecto: ' + kb + ' KB de 500 (' + claves.length + ' claves, ' + huellas + ' de archivos copiados).';
}

// PF809: deja programada la continuación por si la ejecución se corta. Devuelve true si la dejó.
function _datosGhProgramarRespaldo_(props) {
  var cortes = Number(props.getProperty(DATOS_GH_PROP_CORTES_) || 0) + 1;
  _datosGhQuitarActivadores_(DATOS_GH_HANDLER_SEGUIR_);
  if (cortes > DATOS_GH_MAX_CORTES_) {
    console.log('[DatosDriveGitHub] ' + DATOS_GH_MAX_CORTES_ + ' corridas seguidas sin terminar: no se programa otro respaldo.');
    return false;
  }
  try {
    props.setProperty(DATOS_GH_PROP_CORTES_, String(cortes));
  } catch (e) { // PF814: con las propiedades llenas no se puede contar; se sigue sin respaldo para que la corrida llegue a liberar espacio.
    console.log('[DatosDriveGitHub] No se pudo programar el respaldo: ' + e.message);
    return false;
  }
  ScriptApp.newTrigger(DATOS_GH_HANDLER_SEGUIR_).timeBased().after(DATOS_GH_RESPALDO_MS_).create();
  return true;
}

/** Lista los archivos candidatos: { archivo, destino, maxBytes } o { problema }. */
function _datosGhListarCandidatos_(t0) {
  t0 = t0 || Date.now();
  var candidatos = [];
  var problemas = [];
  DATOS_GH_FUENTES_.forEach(function(fuente, n) {
    _datosGhMedir_(t0, 'listar fuente ' + (n + 1) + '/' + DATOS_GH_FUENTES_.length + ' → ' + fuente.destino, function() {
    var carpeta;
    try { carpeta = DriveApp.getFolderById(fuente.carpetaId); }
    catch (e) { problemas.push('carpeta ' + fuente.destino + ' → no se pudo abrir en Drive'); return; }
    if (fuente.subcarpeta) { // §PF315: la fuente es una subcarpeta (por nombre) de la carpeta indicada
      var itSub = carpeta.getFoldersByName(fuente.subcarpeta);
      if (!itSub.hasNext()) { problemas.push('subcarpeta ' + fuente.subcarpeta + ' → no existe todavía en la carpeta de Drive (se crea al guardar el primer Cruce_ o Cotejo_)'); return; }
      carpeta = itSub.next();
    }

    if (fuente.nombres) {
      fuente.nombres.forEach(function(nombre) {
        var it = carpeta.getFilesByName(nombre);
        var encontrados = [];
        while (it.hasNext()) encontrados.push(it.next());
        if (encontrados.length === 0) { problemas.push(nombre + ' → no está en la carpeta de Drive'); return; }
        if (encontrados.length > 1) { problemas.push(nombre + ' → hay ' + encontrados.length + ' archivos con ese nombre en la carpeta; no sé cuál copiar'); return; }
        candidatos.push({ archivo: encontrados[0], destino: fuente.destino, maxBytes: fuente.maxBytes });
      });
    } else if (fuente.todos) {
      var it2 = carpeta.getFiles();
      while (it2.hasNext()) {
        var f = it2.next();
        if (fuente.omitir && fuente.omitir.test(f.getName())) continue;
        if (fuente.solo && !fuente.solo.test(f.getName())) continue;
        var mime = f.getMimeType();
        if (mime.indexOf('text/') !== 0 && mime !== 'application/json') continue;
        candidatos.push({ archivo: f, destino: fuente.destino, maxBytes: fuente.maxBytes });
      }
    }
    });
  });
  return { candidatos: candidatos, problemas: problemas };
}

/**
 * _datosGhBytesUtf8_(texto): §PF554. Cuántos bytes ocupa el texto en UTF-8, contando los caracteres (sin armar el arreglo de bytes). Reemplaza a
 * Utilities.newBlob(texto).getBytes().length, que con un CSV de 15 MB crea un arreglo de 15 millones de números. Función pura. Un carácter suelto
 * incompleto (par sustituto roto) cuenta 3 bytes, igual que el carácter de reemplazo U+FFFD con que se lee un UTF-8 dañado, así que sigue sin coincidir con Drive.
 */
function _datosGhBytesUtf8_(texto) {
  var t = String(texto), n = 0, c, d;
  for (var i = 0; i < t.length; i++) {
    c = t.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xD800 && c <= 0xDBFF) {
      d = (i + 1 < t.length) ? t.charCodeAt(i + 1) : 0;
      if (d >= 0xDC00 && d <= 0xDFFF) { n += 4; i++; } else n += 3;
    } else n += 3;
  }
  return n;
}

/**
 * _datosGhQuitarNombresPermitidos_(texto): §PF451. Cambia por un espacio cada aparición exacta de los nombres de DATOS_GH_NOMBRES_PERMITIDOS_ (sin cifra pegada antes ni letra,
 * cifra o guion bajo pegados después), para que el detector de teléfonos no los tome por un celular. No quita ni agrega saltos de línea, así que el número de línea de los avisos no cambia.
 * Función pura.
 */
function _datosGhQuitarNombresPermitidos_(texto) {
  var t = String(texto);
  DATOS_GH_NOMBRES_PERMITIDOS_.forEach(function(nombre) {
    var esc = String(nombre).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp('(^|[^\\d])' + esc + '(?![\\w])', 'g'), '$1 ');
  });
  return t;
}

/**
 * Devuelve una lista de textos tipo «línea 12 (teléfono con +)». Nunca incluye el valor.
 * Reglas (probadas contra 99 CSV del repo sin falsos positivos):
 *   A) «+» seguido de 8 o más cifras (con espacios, guiones o paréntesis);
 *   B) tres grupos de cifras separados por espacio o guion (999 999 999);
 *   C) 9 a 15 cifras seguidas, salvo marcas de tiempo (13 cifras que empiezan con 15 a 19,
 *      o 10 cifras que empiezan con 15 a 19).
 */
function _datosGhBuscarTelefonos_(texto) {
  var lineas = _datosGhQuitarNombresPermitidos_(texto).split('\n');   // §PF451: sin los nombres de clan permitidos
  var hallazgos = [];
  var reA = /\+\d[\d ()-]{7,}\d/;
  var reB = /(^|[^\d-])\d{3}[ -]\d{3}[ -]\d{3,4}(?![\d-])/;
  for (var i = 0; i < lineas.length; i++) {
    var l = lineas[i];
    if (reA.test(l)) { hallazgos.push('línea ' + (i + 1) + ' (teléfono con +)'); }
    else if (reB.test(l)) { hallazgos.push('línea ' + (i + 1) + ' (cifras separadas)'); }
    else {
      var reC = /(^|\D)(\d{9,15})(?!\d)/g;
      var m;
      while ((m = reC.exec(l)) !== null) {
        var d = m[2];
        var marcaTiempo = /^1[5-9]/.test(d) && (d.length === 13 || d.length === 10);
        if (!marcaTiempo) { hallazgos.push('línea ' + (i + 1) + ' (' + d.length + ' cifras seguidas)'); break; }
      }
    }
    if (hallazgos.length >= 5) break;
  }
  return hallazgos;
}

/**
 * _datosGhTextoParaTelefonos_(nombre, contenido): §PF317. Devuelve el texto que se revisa en busca de teléfonos. Casi siempre es el contenido entero; solo para los archivos de
 * DATOS_GH_EXCEPCION_TELEFONOS_ se devuelven únicamente las primeras N columnas de cada registro (una línea por registro, el número de línea del aviso es el del registro).
 * Lee el CSV con comillas (una celda con comas, comillas o saltos de línea no parte el registro). Función pura.
 */
function _datosGhTextoParaTelefonos_(nombre, contenido) {
  var n = DATOS_GH_EXCEPCION_TELEFONOS_[nombre];
  if (!n) return contenido;
  var texto = String(contenido), registros = [], fila = [], celda = '', entre = false;
  for (var i = 0; i < texto.length; i++) {
    var ch = texto.charAt(i);
    if (entre) {
      if (ch === '"') { if (texto.charAt(i + 1) === '"') { celda += '"'; i++; } else entre = false; }
      else celda += ch;
    } else if (ch === '"') { entre = true; }
    else if (ch === ',') { fila.push(celda); celda = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto.charAt(i + 1) === '\n') i++;
      fila.push(celda); celda = '';
      registros.push(fila.slice(0, n).join(' , ').replace(/[\r\n]+/g, ' '));
      fila = [];
    } else celda += ch;
  }
  if (celda !== '' || fila.length) { fila.push(celda); registros.push(fila.slice(0, n).join(' , ').replace(/[\r\n]+/g, ' ')); }
  return registros.join('\n');
}

/**
 * _datosGhLineasPorCarpeta_(rutas): PF272 (25-oct-2026). Agrupa rutas «carpeta/archivo» por carpeta de destino y devuelve las líneas
 * del registro: una por carpeta con su total y debajo sus archivos. Función pura (sin Drive ni GitHub); carpetas y archivos en orden alfabético.
 * Una ruta sin «/» se agrupa bajo «(raíz)».
 */
function _datosGhLineasPorCarpeta_(rutas) {
  var grupos = {};
  (rutas || []).forEach(function(r) {
    var k = String(r).lastIndexOf('/');
    var carpeta = k >= 0 ? String(r).substring(0, k + 1) : '(raíz)';
    var nombre = k >= 0 ? String(r).substring(k + 1) : String(r);
    (grupos[carpeta] = grupos[carpeta] || []).push(nombre);
  });
  var lineas = [];
  Object.keys(grupos).sort().forEach(function(carpeta) {
    var nombres = grupos[carpeta].sort();
    lineas.push('  ▸ ' + carpeta + ' → ' + nombres.length + (nombres.length === 1 ? ' archivo' : ' archivos'));
    nombres.forEach(function(n) { lineas.push('      · ' + n); });
  });
  return lineas;
}

// ----- Activador diario: ayuda -----

function _datosGhQuitarActivadores_(handler) {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === handler) { ScriptApp.deleteTrigger(t); n++; }
  });
  return n;
}
