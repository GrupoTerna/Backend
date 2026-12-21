// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 31-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Calentar el caché de la guerra en vivo
//  Parte 2 — Funciones que no se corren a mano (las llama el router de 38_Web_Endpoints.gs, otras funciones o un activador)
//    - Acceso: login, sesiones y claves de administradores
//    - Permisos de administradores (hoja y pantalla)
//    - Caché web y lectura del Directorio
//    - Público: roster, clan, rankings, aniversarios, estadísticas e ingresos
//    - Público: perfil del jugador y comparador
//    - Público: cofres, battlelog y torneos del jugador
//    - Público: torneos
//    - Administración: miembros, vetos y cuentas
//    - Administración: contenido, semanas y requisitos
//    - Administración: torneos y sorteos
//    - Administración: listas CR (ascensos y descensos) y vigentes
//    - Guerra en vivo (público) y calentamiento del caché
// Dentro de cada tema, en el orden en que se espera ejecutarlas. Solo calentarCacheGuerraEnVivo no tiene parámetros ni llamadas desde otro lugar, por eso es la única manual (deducción de Claude, a confirmar).
// Al reordenar no se cambió el código de ninguna función; las variables globales que estaban entre las funciones subieron a la zona de constantes y variables.

// 37_Web_API.gs: API del sitio web público de la comunidad (grupoterna.github.io/Web); distinto del dashboard interno (38_Web_Endpoints.gs) y del bot (44_BotWhatsApp.gs), aunque reutiliza funciones de ambos. [→ Contexto_Base_Web.md §37B001]

// Este archivo SOLO define funciones; el enrutamiento (doGet/doPost) vive en 38_Web_Endpoints.gs. Alcance Fases 0-8 (lista de acciones web*: lectura pública, login, admin, torneos, registro/vetado) y decisiones de diseño: Fase 2 = visor de contenido de solo lectura (no hay webGuardarContenido), Fase 3 = sin endpoint de ganadores, Fase 4 = registro y vetado, Fase 5 = login Celular+Clave, Panel de permisos (19-sep-2026, solo PANEL_PERMISOS_CELULAR; Función 'Corregir autor'). Lista completa en el .md. [→ Contexto_Base_Web.md §37B002]

// REGLA DE TRABAJO: alertas/avisos de cada tanda se escriben primero en AVISOS ABIERTOS y se eliminan o actualizan al confirmarse. Contenido: AVISOS A1-A10 del estado 'Inactivo' solo para admins (28-sep-2026, Fase 5b tandas A-D: _webPerfilJugador, cofres/battlelog desde Drive, nomMulti/prestamo y clan rival solo admin, tag oculto en torneos) y AVISOS del fallback a CSV (24-sep-2026: _webLeerDirectorioComoDC, _webBuscarFilaInactivosPorTag, rawClash sin JSON). PENDIENTES abiertos: pruebas en Apps Script real (A1, A10, AVISO 1), frontend perfil.html (A2, A8) y torneos.html (A9), y decisiones por definir (A5 comparador, AVISOS 3-5). Detalle en el .md. [→ Contexto_Base_Web.md §37B003]

// ----- Variables y constantes -----

// FASE 6 — SEGURIDAD (15-sep-2026, B-35): los tokens viven en Script Properties (8: WEB_MEMBER_TOKEN, CONTACTOS_TOKEN, DASHBOARD_TOKEN, CORRECCION_GUERRA_TOKEN, HISTORIAL_GUERRA_TOKEN, NUEVOS_ROYALEAPI_TOKEN, VERIFICAR_RIVERRACE_TOKEN, CLAVE_ADMIN_PEPPER); desde 19-sep-2026 sin literales de respaldo, _scriptToken() corta con error si falta una. [→ Contexto_Base_Web.md §37B004]
// Token público de solo-lectura de las acciones web* de doGet; más débil que DASHBOARD_TOKEN y visible en el JS del repo público. ACTUALIZADO 28-sep-2026: estado 'Inactivo', esRivalTemporada/clanRivalDetectado y nomMulti/prestamo solo salen con sessionToken de admin. No reutilizar el token del dashboard ni el de contactos. [→ Contexto_Base_Web.md §37B005]
var WEB_MEMBER_TOKEN = _scriptToken('WEB_MEMBER_TOKEN');

// Duración de la sesión de admin en segundos; CacheService tiene tope duro de 21600 s (6 h) por entrada. [→ Contexto_Base_Web.md §37B006]
var WEB_SESSION_DURACION_SEG = 21600; // 6 horas

// §PF653 punto 6: cada cuántos segundos _webAuthValidar() vuelve a leer al administrador en la hoja para cerrar la sesión si ya no existe o cambió su clave, y para refrescar sus Funciones y Clanes_Admin. Es el tiempo máximo que tarda en notarse un permiso quitado o una clave cambiada en una sesión abierta.
var WEB_SESSION_REVERIFICAR_SEG = 300; // 5 minutos

// PF125 (03-nov-2026): instantánea de la última guerra de la temporada anterior para «Ingresos recientes». Va en Script Properties (no vence como CacheService, que tiene tope de 6 h); el valor va comprimido porque una propiedad admite ~9 KB. [→ Contexto_Base_Web.md §PF125]
var WEB_ULTIMA_GUERRA_PREVIA_PROP   = 'WEB_ULTIMA_GUERRA_PREVIA_V1';
var WEB_ULTIMA_GUERRA_PREVIA_MAX_MS = 10 * 60 * 1000; // pasados 10 min se recalcula desde el CSV: la usuaria corrige guerra a diario y no debe verse un valor desfasado (cambio del 3-nov-2026; antes 24 h)

// _hashClaveAdmin(clave, tag): FASE 6 (15-sep-2026, B-31) SHA-256 de la Clave con pimienta global + Tag como sal (evita una columna Clave_Salt y hashes iguales entre admins); devuelve hex minúscula de 64 caracteres. [→ Contexto_Base_Web.md §37B007]
var CLAVE_ADMIN_PEPPER = _scriptToken('CLAVE_ADMIN_PEPPER');

// PANEL DE PERMISOS — SOLO PARA DIANA (19-sep-2026): backend de permisos.html (webAdminMisPermisos GET, webPermisosListar GET, webPermisosGuardar POST). Acceso por Celular de la Script Property PANEL_PERMISOS_CELULAR (sin Property, nadie entra); trabaja por Celular y escribe en todas las filas de la multicuenta; sin casillas se guarda '(ninguna)' (una celda vacía se rellena sola); valida contra WEB_FUNCIONES_ADMIN y categorías del índice; Cat_disp SÍ filtra categorías en bot y web (vacía = sin restricción); Vetar/Registrar/Corregir autor releen la hoja; cada guardado deja línea [Permisos]. Detalle en el .md. [→ Contexto_Base_Web.md §37B018]
// Nombre exacto de la Función que permite corregir el Autor de un ascenso/descenso (usada por _webAdminEditarAutorAscenso(), 24_Historial_Ascensos.gs). [→ Contexto_Base_Web.md §37B019]
var WEB_FUNCION_CORREGIR_AUTOR = 'Corregir autor';

// NUEVO 05-oct-2026: Función que permite pedir desde la web la actualización manual del roster y de guerra (runPendientesYMensajes); la usan _webAdminActualizarRoster()/_webAdminEstadoActualizacion() (41_Web_ActualizarRoster.gs); ACTIVA para todos los admin (migrarFuncionActualizarRosterATodosLosAdmins(), 47_Migraciones.gs); se desactiva por admin en permisos.html. [→ Contexto_Base_Web.md §37B020]
var WEB_FUNCION_ACTUALIZAR_ROSTER = 'Actualizar roster';

// NUEVO 03-nov-2026 (§PF347): Función que permite que el botón «Actualizar» consulte además /players de los jugadores de «Ingresos recientes» (V. Guerra, Nivel y demás campos; §PF345). Sin ella el botón funciona igual pero sin /players. NO se da por defecto (ni en _aplicarFuncionesMultiSelect ni en una migración): Diana la da desde permisos.html. La usa _webActRosterExigirFuncion_() (41_Web_ActualizarRoster.gs), que además aplica el tope de consultas por hora y por día. [→ Contexto_Base_Web.md §PF347]
var WEB_FUNCION_ACTUALIZAR_VGUERRA = 'Actualizar V. Guerra';

// PF700: ver las faltas de guerra y decidirlas, y otorgar el permiso de no dejar celular (62_Justificaciones.gs).
var WEB_FUNCION_JUSTIFICACIONES = 'Permisos y justificaciones';

// Catálogo de Funciones del panel: `id` = texto exacto de la celda Funciones (y de _webAdminTieneFuncion()); etiqueta/descripcion solo para mostrar. Para sumar una: agregarla aquí y validarla en el endpoint. 'Corregir autor' no está en los valores por defecto de actualizarDropdownCatDisp() a propósito: Diana la da desde el panel. [→ Contexto_Base_Web.md §37B021]
var WEB_FUNCIONES_ADMIN = [
  {
    id: 'Vetar',
    etiqueta: 'Vetar miembros',
    descripcion: 'Vetar a un jugador desde el panel, solo en los clanes que el admin administra.'
  },
  {
    id: 'Registrar miembro nuevo',
    etiqueta: 'Registrar miembro nuevo',
    descripcion: 'Verificar un Tag y registrar un miembro nuevo desde el panel.'
  },
  {
    id: WEB_FUNCION_CORREGIR_AUTOR,
    etiqueta: 'Corregir autor de ascensos y descensos',
    descripcion: 'Cambiar quién figura como responsable (Autor) de un ascenso o descenso. Cada cambio queda anotado en el Comentario del registro, con quién lo hizo.'
  },
  {
    id: WEB_FUNCION_ACTUALIZAR_ROSTER,
    etiqueta: 'Actualizar roster y datos de guerra',
    descripcion: 'Pedir desde el panel la actualización manual del roster, de Pendientes y de los Mensajes de guerra (consulta la API de Clash Royale). No está disponible entre las 3:40 y las 5:00 a.m. (hora Lima) y hay un tiempo de espera entre una y otra.'
  },
  {
    id: WEB_FUNCION_ACTUALIZAR_VGUERRA,
    etiqueta: 'Actualizar V. Guerra desde «Actualizar»',
    descripcion: 'Hace que el botón «Actualizar» de Ingresos recientes también consulte en la API de Clash Royale el perfil de esos jugadores (V. Guerra y demás datos del perfil). Es lo que más gasta de la cuota gratuita, por eso hay un tope de consultas por hora y por día compartido entre todos los admins. Es todo o nada: sin esta casilla, o con el tope alcanzado, el botón no consulta ningún perfil (ni V. Guerra ni otro dato de jugador) y solo actualiza lo que no sale de los perfiles (clanes, Directorio, Nuevos y Guerra).'
  },
  {
    id: WEB_FUNCION_JUSTIFICACIONES,
    etiqueta: 'Otorgar permisos o justificaciones',
    descripcion: 'Ver las faltas de guerra de cada miembro, justificarlas o marcarlas como incumplimiento, y registrar a quién no se le debe pedir el celular. Es manejo interno: no se muestra a los miembros.'
  }
];

// Texto guardado cuando un admin queda sin casillas ('(ninguna)'); una celda vacía se volvería a llenar sola. [→ Contexto_Base_Web.md §37B022]
var WEB_PERMISOS_SIN_NADA = '(ninguna)';

// Nombre de la Script Property con el Celular (solo dígitos) que puede usar el panel de permisos. [→ Contexto_Base_Web.md §37B023]
var WEB_PERMISOS_PROP_CELULAR = 'PANEL_PERMISOS_CELULAR';

var WEB_PERMISOS_MSG_HOJA_NO_DISPONIBLE = 'La hoja Administradores no está disponible ahora (¿se está reconstruyendo?). Intenta de nuevo en unos minutos.';

// Manual de la web en PDF por administrador (§PF607): prefijo del nombre de cada Doc y PDF, y segundos de freno contra el doble clic en permisos.html. [→ Contexto_Base_Web.md §PF607]
var WEB_MANUAL_PREFIJO_NOMBRE = 'Manual de la web - ';
var WEB_MANUAL_FRENO_SEG = 60;
// §PF613: versión de la web (CACHE_NAME de su sw.js publicado) y formato del manual (súbelo si cambia cómo se dibuja el Doc: _webManualArmarDoc(), _webManualEscribirBloques() o los colores WEB_MANUAL_COLOR). Con cualquiera de los dos distinto, los manuales se regeneran.
var WEB_MANUAL_URL_SW = 'https://grupoterna.github.io/Web/sw.js';
var WEB_MANUAL_FORMATO = 6;
// Paleta del manual (§PF620; colores tomados del PDF que ajustó la usuaria): la usan _webManualArmarDoc() y _webManualEscribirBloques(), para que todos los manuales salgan con el mismo estilo.
var WEB_MANUAL_COLOR = {
  titulo: '#8E7CC3', subtitulo: '#999999', encabezado: '#674EA7',
  tablaCabecera: '#8E7CC3', tablaCabeceraTexto: '#FFFFFF', tablaBorde: '#4A154B', tablaPrimeraCol: '#EFEFEF', tablaPrimeraColTexto: '#4A154B', tablaNota: '#616061',
  ejemploBorde: '#616061', ejemploPrimeraCol: '#F8F8F8', ejemploPrimeraColTexto: '#333333', ejemploValor: '#B4A7D6',
  avisoFondo: '#D9D2E9', avisoBorde: '#9900FF'
};
// Ancho (en puntos) de las dos columnas de cada tabla del manual: suman 450, lo que cabe entre los márgenes de una hoja A4.
// Letra del texto del manual (§PF620): Arial 12; los títulos conservan el tamaño de su estilo.
var WEB_MANUAL_LETRA = { familia: 'Arial', tamano: 12 };
var WEB_MANUAL_ANCHOS = { perfil: [160, 290], paginas: [160, 290], ejemplo: [150, 300] };
var WEB_MANUAL_PROP_VERSION_WEB = 'MANUAL_WEB_VERSION';
var WEB_MANUAL_PROP_TURNOS = 'MANUAL_PROG_TURNOS';
var WEB_MANUAL_TURNOS_MAX = 12;
var WEB_MANUAL_ESPERA_CADENA_MS = 15 * 60 * 1000;

// Ventana de historial de _webHistorialGuerraComparador(): ~6 meses (180 días), suficiente para una gráfica legible etiquetada por mes sin mandar años de historia diaria. [→ Contexto_Base_Web.md §37B170]
var LIMITE_DIAS_HISTORIAL_GUERRA_COMPARADOR = 180;

// _webAdminCategorias(token): FASE 2 (24-ago-2026); visor de contenido de solo lectura; reutiliza _categoriasDisponibles(true) (44_BotWhatsApp.gs); historial de FIX: 30-ago-2026 se ocultan las categorías de FLUJO/ACCIÓN (Gestionar información de miembros, Torneos, Sorteos, Información sobre mí, Información sobre el clan) porque no tienen filas de Menú/Mensajes y el visor no tiene nada que mostrar (las tres primeras tienen sección propia en admin.html); 30-ago-2026 (2ª vuelta) WEB_SECCIONES_CONTENIDO agrupa por temática y la respuesta trae `secciones` y, por compatibilidad, `categorias` plano; 03-sep-2026 (punto 18) las 4 de "Mensajes automáticos" van en orden alfabético y el orden temático ['Bienvenida','Etiqueta de miembro','Día de guerra','Mensaje de Guerra'] queda SIN aplicar hasta que el usuario lo confirme; 03-sep-2026 (punto 20) WEB_ETIQUETAS_CONTENIDO mapea nombre real -> etiqueta del panel sin renombrar la categoría (solo 'Bienvenida' -> 'Bienvenida de miembros' estaba confirmado); 05-sep-2026 `disponibles` se arma con _leerCategoriasDeExtra() sin el filtro de día para poder alternar guerra/entrenamiento (la causa real del mensaje de entrenamiento "faltante" no era un problema de sync), y se suman las etiquetas 'Mensaje de Guerra' -> 'Mensaje de ataques pendientes' y 'Ascensos y descensos' -> 'Cambio de rango'. [→ Contexto_Base_Web.md §37B210]
var WEB_CATEGORIAS_SIN_CONTENIDO_PLANO = [
  'Gestionar información de miembros', 'Torneos', 'Sorteos',
  'Información sobre mí', 'Información sobre el clan'
];

var WEB_ETIQUETAS_CONTENIDO = {
  'Bienvenida':            'Bienvenida de miembros',
  'Mensaje de Guerra':     'Mensaje de ataques pendientes',
  'Ascensos y descensos':  'Cambio de rango'
};

// FIX 05-sep-2026: la agrupación temática real vive hardcodeada en admin.html (estructura curada con tarjetas: toggle Guerra/Entrenamiento/Mazos, toggle Participantes/Ganadores para Torneos y Sorteos); WEB_SECCIONES_CONTENIDO se mantiene solo por compatibilidad con `secciones` (el frontend actual ya no lo consume). [→ Contexto_Base_Web.md §37B211]
var WEB_SECCIONES_CONTENIDO = [
  { titulo: '💬 Guerra, entrenamiento y mazos', categorias: ['Día de guerra', 'Defensas de barcos', 'Mazos', 'Mensaje de Guerra'] },
  { titulo: '🏆 Torneos, sorteos y ascensos',   categorias: ['Participantes calificados (torneo)', 'Ganadores (torneo)', 'Participantes calificados (sorteo)', 'Ganadores (sorteo)', 'Ascensos y descensos'] },
  { titulo: '📨 Mensajes que no suelen enviarse', categorias: ['Bienvenida', 'iPhone', 'Etiqueta de miembro', 'Celular', 'Descripción'] }
];

// _webOcultasIndice_() (17-oct-2026, PF091): { dir: {tagNorm: estadoEnMinusculas}, inact: {tagNorm: true}, inactLeida: bool } armado una sola vez por
// ejecución de Apps Script (la variable global se reinicia en cada ejecución). dir sale de _webLeerDirectorioComoDC() (hoja o Backup_Directorio.csv, como
// la búsqueda original); inact, de la columna Tag de la hoja Inactivos, y solo si la hoja se pudo leer (si no, inactLeida=false y quien llama usa la
// búsqueda original, que prueba Backup_Inactivos.csv). Devuelve null si no se pudo leer el Directorio. Para el primer registro de un tag en Directorio
// vale lo mismo que en la búsqueda original (la primera fila gana).
var _WEB_OCULTAS_IDX_ = null;

// Respuesta unica para "no puedes ver esto" (inactivo o Tag desconocido para un no admin): mismo texto que el estado del perfil, para no delatar la diferencia. [→ Contexto_Base_Web.md §37B281]
var WEB_MSG_SIN_REGISTRO_JSON = 'Sin registro con nosotros.';

var WEB_GUERRA_VIVO_KEY     = 'web_guerra_vivo_v1';

// 19-sep-2026: 120 -> 300 s. En el registro real, cada 3.er refresco (cada 60 s desde guerra.html) caía en una caché vencida y el visitante esperaba ~25 s. Los datos de guerra los actualiza el bot cada ~10 min (cada hora fuera de… [→ Contexto_Base_Web.md §37B360]
var WEB_GUERRA_VIVO_TTL_SEG = 300;

// NUEVO (19-sep-2026, pedido del usuario -- cada 5 min un visitante esperaba 11-18 s mientras se recalculaba el dashboard): el bot deja el caché de webGuerraEnVivo YA CALIENTE al terminar runGuerra() (ver 00_Main.gs), así el… [→ Contexto_Base_Web.md §37B361]
var WEB_GUERRA_VIVO_TTL_CALENTADO_VENTANA_SEG = 660;

var WEB_GUERRA_VIVO_TTL_CALENTADO_FUERA_SEG   = 7200;

// _calentarCacheGuerraEnVivo_(): Recalcula el dashboard (_getDatosDashboard(), el mismo que devuelve _webGuerraEnVivo() a los visitantes) y lo guarda en el MISMO caché (WEB_GUERRA_VIVO_KEY) con `ttlSeg` segundos de vida. Pensada para llamarse desde el bot… [→ Contexto_Base_Web.md §37B362]
// PF311 parte A (31-oct-2026): true si la última llamada a _calentarCacheGuerraEnVivo_() con límite de tiempo dejó sin publicar alguno de los cuatro JSON por falta de tiempo. Lo lee _runGuerraColaHoraria_() (00_Main.gs). [→ Contexto_Base_Web.md §PF311]
var CALENTAR_OMITIO_PUBLICACION_ = false;
var PUBLICAR_CON_AVANCE_ = false; // §PF674: true si _calentarCacheGuerraEnVivo_() cortó el Dashboard por falta de tiempo pero dejó etapas guardadas (la próxima tanda sigue, no empieza de cero)

// ===== PARTE 1 — Funciones que se corren a mano =====

// ----- Calentar el caché de la guerra en vivo -----

// calentarCacheGuerraEnVivo(): Atajo manual (ejecutar desde el editor de Apps Script) para calentar el caché con el TTL de la ventana de guerra y comprobar el resultado con verDiagnosticoGuerraVivo(). [→ Contexto_Base_Web.md §37B363]
function calentarCacheGuerraEnVivo() {
  _calentarCacheGuerraEnVivo_(WEB_GUERRA_VIVO_TTL_CALENTADO_VENTANA_SEG);
}

// ===== PARTE 2 — Funciones que no se corren a mano =====

// ----- Acceso: login, sesiones y claves de administradores -----

function _hashClaveAdmin(clave, tag) {
  var sal = cleanTag(tag) || 'SIN_TAG';
  var texto = CLAVE_ADMIN_PEPPER + ':' + sal + ':' + String(clave || '');
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = (bytes[i] < 0) ? bytes[i] + 256 : bytes[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

// _guardarClaveHashAdmin(celularNorm, hash): escribe el hash en AC.CLAVE_HASH de TODAS las filas con ese Celular (una multicuenta comparte Clave); si la hoja no está disponible no hace nada y la migración queda para el próximo login. [→ Contexto_Base_Web.md §37B008]
function _guardarClaveHashAdmin(celularNorm, hash) {
  var ss = _getSs();
  var shAdm = ss.getSheetByName(CFG.SHEETS.ADMINISTRADORES);
  if (!shAdm || shAdm.getLastRow() < 2) return;

  var lastRow = shAdm.getLastRow();
  var celulares = shAdm.getRange(2, AC.CELULAR, lastRow - 1, 1).getValues();
  for (var i = 0; i < celulares.length; i++) {
    if (soloDigitos(celulares[i][0]) === celularNorm) {
      shAdm.getRange(2 + i, AC.CLAVE_HASH).setValue(hash);
    }
  }
}

// _webBuscarAdminPorCelular(celularNorm): primera fila de Administradores con ese Celular (solo dígitos, ya normalizado); FIX 02-sep-2026: si la hoja no está disponible o está vacía (ej. Demoler + runAll en curso) cae a _webBuscarAdminPorCelularEnCSV(); con la hoja disponible el CSV nunca se consulta; devuelve {tag, nombre, nomMulti, funciones, clanesAdmin, clave, claveHash} o null. [→ Contexto_Base_Web.md §37B009]
function _webBuscarAdminPorCelular(celularNorm) {
  var ss = _getSs();
  var shAdm = ss.getSheetByName(CFG.SHEETS.ADMINISTRADORES);

  if (!shAdm || shAdm.getLastRow() < 2) {
    Logger.log('[Web-Auth] Hoja Administradores no disponible (¿Demoler en curso, esperando a que ' +
               'runAll() la recree/repueble?). Verificando login contra Backup_Administradores.csv.');
    return _webBuscarAdminPorCelularEnCSV(celularNorm);
  }

  var lastRow = shAdm.getLastRow();
  var data = shAdm.getRange(2, 1, lastRow - 1, ADMINISTRADORES_TOTAL_COLS).getValues();
  for (var i = 0; i < data.length; i++) {
    if (soloDigitos(data[i][AC.CELULAR - 1]) === celularNorm) {
      return {
        tag:         String(data[i][AC.TAG - 1] || ''),
        nombre:      String(data[i][AC.NOMBRE - 1] || ''),
        nomMulti:    String(data[i][AC.NOM_MULTI - 1] || ''),
        funciones:   _webPermisosFuncionesDe_(celularNorm, data[i][AC.FUNCIONES - 1]),
        clanesAdmin: String(data[i][AC.CLANES_ADMIN - 1] || ''),
        clave:       String(data[i][AC.CLAVE - 1] || ''),
        // NUEVO 15-sep-2026 (B-31): '' mientras la hoja no tenga la columna 24 (Clave_Hash) o el Celular no haya migrado; _webAuthLogin() cae entonces a `clave`. [→ Contexto_Base_Web.md §37B010]
        claveHash:   String(data[i][AC.CLAVE_HASH - 1] || '')
      };
    }
  }
  return null;
}

// _webBuscarAdminPorCelularEnCSV(celularNorm): fallback de _webBuscarAdminPorCelular() sobre Backup_Administradores.csv (índices AC.*, mismo criterio, incluye multicuenta); null si no hay admin o el CSV aún no existe. [→ Contexto_Base_Web.md §37B011]
function _webBuscarAdminPorCelularEnCSV(celularNorm) {
  var csvText = _loadCSVFromDrive('Backup_Administradores.csv');
  if (!csvText) return null;

  var parsed = _parseCSV(csvText);
  if (!parsed || parsed.length < 2) return null;

  for (var i = 1; i < parsed.length; i++) { // fila 0 = encabezado
    var fila = parsed[i];
    if (soloDigitos(fila[AC.CELULAR - 1]) === celularNorm) {
      return {
        tag:         String(fila[AC.TAG - 1] || ''),
        nombre:      String(fila[AC.NOMBRE - 1] || ''),
        nomMulti:    String(fila[AC.NOM_MULTI - 1] || ''),
        funciones:   _webPermisosFuncionesDe_(celularNorm, fila[AC.FUNCIONES - 1]),
        clanesAdmin: String(fila[AC.CLANES_ADMIN - 1] || ''),
        clave:       String(fila[AC.CLAVE - 1] || ''),
        claveHash:   String(fila[AC.CLAVE_HASH - 1] || '')
      };
    }
  }
  return null;
}

// _webAuthLogin(celular, clave): FASE 5 (26-ago-2026) valida Celular+Clave contra Administradores y guarda en CacheService una sesión con la identidad del admin (token UUID); FASE 6 (15-sep-2026, B-31): compara contra Clave_Hash si existe (única comparación para ese Celular) y, si no, contra la Clave en texto plano con migración perezosa (escribe el hash con _guardarClaveHashAdmin(); la columna Clave no se toca ni se vacía); devuelve {ok, token, admin, error}. [→ Contexto_Base_Web.md §37B012]
function _webAuthLogin(celular, clave) {
  var celularNorm = soloDigitos(celular);
  var claveIngresada = String(clave || '');
  if (!celularNorm || !claveIngresada) {
    return { ok: false, error: 'Celular y clave son obligatorios.' };
  }

  var admin = _webBuscarAdminPorCelular(celularNorm);
  if (!admin) {
    return { ok: false, error: 'Celular o clave incorrectos.' };
  }

  var credencialesOk;
  if (admin.claveHash) {
    credencialesOk = _igualConstante_(_hashClaveAdmin(claveIngresada, admin.tag), admin.claveHash); // §PF653 punto 2: comparación en tiempo constante; claveHash no está vacío en esta rama
  } else {
    credencialesOk = !!admin.clave && _igualConstante_(admin.clave, claveIngresada); // §PF653 punto 2: comparación en tiempo constante (la rama existe a propósito, §11B037: Clave_Hash se crea en el primer login correcto)
    if (credencialesOk) {
      // Migración perezosa del hash: si falla (hoja no disponible) no se corta el login y se reintenta en el siguiente. [→ Contexto_Base_Web.md §37B013]
      try {
        _guardarClaveHashAdmin(celularNorm, _hashClaveAdmin(claveIngresada, admin.tag));
      } catch (eMigra) {
        Logger.log('[Web-Auth] No se pudo migrar Clave_Hash para el Celular ' + celularNorm + ': ' + eMigra);
      }
    }
  }
  if (!credencialesOk) {
    _accesosRegistrarFallo_(celularNorm); // §PF602: solo de administradores que existen; no rompe el login (61_Registro_Accesos.gs)
    return { ok: false, error: 'Celular o clave incorrectos.' };
  }

  var token = Utilities.getUuid();
  var sesion = {
    celular:     celularNorm,
    tag:         admin.tag,
    nombre:      admin.nombre,
    nomMulti:    admin.nomMulti,
    funciones:   admin.funciones,
    clanesAdmin: admin.clanesAdmin,
    emitida:     Date.now(),                         // §PF653 punto 6: para recalcular cuánto le queda al reescribirla
    sello:       _webSelloCredencialAdmin_(admin)    // §PF653 punto 6: huella de la credencial vigente; si cambia, la sesión se cierra
  };
  var cacheLogin = CacheService.getScriptCache();
  cacheLogin.put('WEBSESSION_' + token, JSON.stringify(sesion), WEB_SESSION_DURACION_SEG);
  try { cacheLogin.put('WEBVER_' + token, '1', WEB_SESSION_REVERIFICAR_SEG); } catch (eVer) { /* sin marca, la primera validación relee al administrador */ }
  _accesosRegistrarIngreso_(celularNorm); // §PF602: último ingreso, actividad, contador e historial (61_Registro_Accesos.gs)
  return {
    ok: true,
    token: token,
    admin: {
      nombre:      admin.nombre,
      nomMulti:    admin.nomMulti,
      funciones:   admin.funciones,
      clanesAdmin: admin.clanesAdmin
    }
  };
}

// _webAuthValidar(token): true si el token sigue vigente; no renueva la expiración (dura WEB_SESSION_DURACION_SEG desde el login). §PF653 punto 6: además, cada WEB_SESSION_REVERIFICAR_SEG relee al administrador en la hoja (_webAuthReverificar_()); la marca de «ya verificada» vive en 'WEBVER_'+token, aparte de la sesión, para no reescribir la sesión en cada petición ni resucitarla si se cierra a la vez. [→ Contexto_Base_Web.md §PF653]
function _webAuthValidar(token) {
  if (!token) return false;
  var cache = CacheService.getScriptCache();
  var claveSesion = 'WEBSESSION_' + String(token);
  var claveVer = 'WEBVER_' + String(token);
  var guardado = cache.getAll([claveSesion, claveVer]);
  var raw = guardado[claveSesion];
  if (!raw) return false;
  if (guardado[claveVer]) return true;
  return _webAuthReverificar_(cache, String(token), raw);
}

// _webSelloCredencialAdmin_(admin): §PF653 punto 6. Huella corta de la credencial vigente de un administrador ({ tag, clave, claveHash } de _webBuscarAdminPorCelular()). Usa el hash guardado o, si todavía no hay, el que la migración perezosa va a guardar en el primer login, para que la huella no cambie al migrar. '' si no hay credencial.
function _webSelloCredencialAdmin_(admin) {
  if (!admin) return '';
  var hash = String(admin.claveHash || '') || (admin.clave ? _hashClaveAdmin(admin.clave, admin.tag) : '');
  if (!hash) return '';
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'SELLO:' + hash, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < 8; i++) {
    var b = (bytes[i] < 0) ? bytes[i] + 256 : bytes[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

// _webAdministradoresLegibles_(): §PF653 punto 6. true si hay con qué decidir si un administrador existe: la hoja Administradores con filas o, si no, Backup_Administradores.csv con contenido. Misma cadena de respaldo que _webBuscarAdminPorCelular().
function _webAdministradoresLegibles_() {
  try {
    var shAdm = _getSs().getSheetByName(CFG.SHEETS.ADMINISTRADORES);
    if (shAdm && shAdm.getLastRow() >= 2) return true;
    var csv = _loadCSVFromDrive('Backup_Administradores.csv');
    return !!csv && String(csv).length > 0;
  } catch (e) {
    return false;
  }
}

// _webAuthReverificar_(cache, token, raw): §PF653 punto 6. Contrasta la sesión con la fila vigente de Administradores: si el administrador ya no existe o su credencial cambió, borra la sesión y devuelve false; si cambiaron Funciones, Clanes_Admin, nombre o Tag, reescribe la sesión con lo nuevo conservando el tiempo que le queda. Si la lectura falla no cierra la sesión (un fallo de Drive o de la hoja no debe sacar a todos los administradores) y se reintenta en la próxima petición. Una sesión anterior a este cambio (sin `sello` ni `emitida`) se completa aquí: no se puede saber si su clave cambió antes, pero sí desde ahora.
function _webAuthReverificar_(cache, token, raw) {
  var claveSesion = 'WEBSESSION_' + token;
  var sesion = null;
  try { sesion = JSON.parse(raw); } catch (eParse) { sesion = null; }
  if (!sesion || typeof sesion !== 'object' || !sesion.celular) {
    try { cache.remove(claveSesion); } catch (eRem0) { /* vence sola */ }
    return false;
  }

  var fresco = null;
  try {
    fresco = _webBuscarAdminPorCelular(soloDigitos(sesion.celular));
  } catch (eLee) {
    Logger.log('[Web-Auth] No se pudo releer al administrador para revalidar la sesión (se conserva): ' + eLee);
    return true;
  }

  // Sin hoja ni CSV legibles (por ejemplo Demoler + runAll en curso) no se puede saber si el administrador existe: se conserva la sesión y se reintenta.
  if (!fresco && !_webAdministradoresLegibles_()) {
    Logger.log('[Web-Auth] Administradores no legible (hoja vacía y sin CSV); se conserva la sesión.');
    return true;
  }

  var ahora = Date.now();
  var selloFresco = _webSelloCredencialAdmin_(fresco);
  if (!fresco || !selloFresco || (sesion.sello && sesion.sello !== selloFresco)) {
    try { cache.remove(claveSesion); } catch (eRem) { /* vence sola */ }
    Logger.log('[Web-Auth] Sesión cerrada: ' + (!fresco ? 'el administrador ya no figura en la hoja.' : 'cambió su clave.'));
    return false;
  }

  var cambio = !sesion.sello || !sesion.emitida ||
               String(sesion.funciones || '') !== fresco.funciones ||
               String(sesion.clanesAdmin || '') !== fresco.clanesAdmin ||
               String(sesion.nombre || '') !== fresco.nombre ||
               String(sesion.nomMulti || '') !== fresco.nomMulti ||
               String(sesion.tag || '') !== fresco.tag;
  if (cambio) {
    var emitida = Number(sesion.emitida) || ahora;
    var restante = WEB_SESSION_DURACION_SEG - Math.floor((ahora - emitida) / 1000);
    if (restante <= 0) {
      try { cache.remove(claveSesion); } catch (eRem2) { /* vence sola */ }
      return false;
    }
    sesion.funciones = fresco.funciones;
    sesion.clanesAdmin = fresco.clanesAdmin;
    sesion.nombre = fresco.nombre;
    sesion.nomMulti = fresco.nomMulti;
    sesion.tag = fresco.tag;
    sesion.emitida = emitida;
    sesion.sello = selloFresco;
    try {
      cache.put(claveSesion, JSON.stringify(sesion), Math.min(restante, WEB_SESSION_DURACION_SEG));
    } catch (ePut) {
      Logger.log('[Web-Auth] No se pudo guardar la sesión refrescada (se reintenta): ' + ePut);
      return true;
    }
  }
  try { cache.put('WEBVER_' + token, '1', WEB_SESSION_REVERIFICAR_SEG); } catch (eMarca) { /* sin marca se vuelve a leer en la próxima petición */ }
  return true;
}

// _webAuthLogout(token): FIX B-27 (18-sep-2026) borra 'WEBSESSION_'+token de CacheService para invalidar de verdad la sesión (antes 'Cerrar sesión' solo borraba el localStorage); idempotente, siempre ok:true; solo para el botón explícito 'Cerrar sesión'. [→ Contexto_Base_Web.md §37B015]
function _webAuthLogout(token) {
  if (token) {
    try {
      var admCierre = _webAuthObtenerAdmin(token); // §PF602: se lee antes de borrar la sesión, para saber de quién es el cierre
      if (admCierre && admCierre.celular) _accesosRegistrarCierre_(soloDigitos(admCierre.celular));
    } catch (eCierre) {
      Logger.log('[Web-Auth] Cierre no anotado en el registro de accesos: ' + eCierre.message);
    }
    try {
      CacheService.getScriptCache().removeAll(['WEBSESSION_' + String(token), 'WEBVER_' + String(token)]);
    } catch (e) {
      Logger.log('[Web-Auth] Error al cerrar sesión (se ignora, el token igual vencerá solo): ' + e.message);
    }
  }
  return { ok: true };
}

// _webAuthObtenerAdmin(token): identidad guardada en la sesión (celular, tag, nombre, nomMulti, funciones, clanesAdmin) o null si venció. [→ Contexto_Base_Web.md §37B016]
function _webAuthObtenerAdmin(token) {
  if (!token) return null;
  var raw = CacheService.getScriptCache().get('WEBSESSION_' + String(token));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

// _webAdminTieneFuncion(funcionesStr, funcionBuscada): FIX B-34 (18-sep-2026); separa Funciones por comas y compara por igualdad exacta (antes un indexOf dejaba pasar 'Sin Vetar' o 'Vetar temporal'). [→ Contexto_Base_Web.md §37B017]
function _webAdminTieneFuncion(funcionesStr, funcionBuscada) {
  var lista = String(funcionesStr || '').split(',');
  for (var i = 0; i < lista.length; i++) {
    if (lista[i].trim() === funcionBuscada) return true;
  }
  return false;
}

// ----- Permisos de administradores (hoja y pantalla) -----

// _webPermisosParsearLista(texto): separa una celda Funciones/Cat_disp por comas, sin espacios sobrantes, repetidos ni '(ninguna)'. [→ Contexto_Base_Web.md §37B024]
function _webPermisosParsearLista(texto) {
  var partes = String(texto || '').split(',');
  var lista = [];
  for (var i = 0; i < partes.length; i++) {
    var p = partes[i].trim();
    if (p && p !== WEB_PERMISOS_SIN_NADA && lista.indexOf(p) === -1) lista.push(p);
  }
  return lista;
}

/** _webPermisosIdsFunciones(): los `id` de WEB_FUNCIONES_ADMIN, en orden. */
function _webPermisosIdsFunciones() {
  var ids = [];
  for (var i = 0; i < WEB_FUNCIONES_ADMIN.length; i++) ids.push(WEB_FUNCIONES_ADMIN[i].id);
  return ids;
}

// _webPermisosCelularAutorizado(): Celular (dígitos) de PANEL_PERMISOS_CELULAR, o '' si no existe o no se pudo leer. [→ Contexto_Base_Web.md §37B025]
function _webPermisosCelularAutorizado() {
  try {
    return soloDigitos(PropertiesService.getScriptProperties().getProperty(WEB_PERMISOS_PROP_CELULAR));
  } catch (e) {
    return '';
  }
}

// _webPermisosEsPanel_(celular): true si el Celular es el de PANEL_PERMISOS_CELULAR (quien usa permisos.html). Esa persona SIEMPRE tiene todas las Funciones y todas las categorías, sin depender de lo que diga la hoja (§PF719).
function _webPermisosEsPanel_(celular) {
  var autorizado = _webPermisosCelularAutorizado();
  return !!autorizado && soloDigitos(celular) === autorizado;
}

// _webPermisosFuncionesDe_(celular, textoHoja): texto de la celda Funciones que vale para ese Celular; el dueño del panel recibe todas las del catálogo (también las doradas), cualquier otro su celda tal cual. [→ Contexto_Base_Web.md §PF719]
function _webPermisosFuncionesDe_(celular, textoHoja) {
  if (_webPermisosEsPanel_(celular)) return _webPermisosIdsFunciones().join(', ');
  return String(textoHoja || '');
}

// _webPermisosExigirAcceso(token): puerta de webPermisos*; {ok:true, admin} si hay sesión válida, el Celular coincide con PANEL_PERMISOS_CELULAR y sigue existiendo en Administradores; si no, {ok:false, error} sin dar pistas. [→ Contexto_Base_Web.md §37B026]
function _webPermisosExigirAcceso(token) {
  var msgSesion = 'Sesión inválida o vencida. Vuelve a iniciar sesión.';
  if (!_webAuthValidar(token)) return { ok: false, error: msgSesion };
  var admin = _webAuthObtenerAdmin(token);
  if (!admin) return { ok: false, error: msgSesion };

  var autorizado = _webPermisosCelularAutorizado();
  if (!autorizado || soloDigitos(admin.celular) !== autorizado) {
    return { ok: false, error: 'No tienes acceso a esta sección.' };
  }
  if (!_webBuscarAdminPorCelular(admin.celular)) {
    return { ok: false, error: 'No tienes acceso a esta sección.' };
  }
  return { ok: true, admin: admin };
}

// _webAdminMisPermisos(token): cualquier admin con sesión; devuelve las Funciones del catálogo que tiene HOY (releídas de la hoja) y `panelPermisos` (true solo para el Celular del panel); el backend igual valida cada acción. [→ Contexto_Base_Web.md §37B027]
function _webAdminMisPermisos(token) {
  var msgSesion = 'Sesión inválida o vencida. Vuelve a iniciar sesión.';
  if (!_webAuthValidar(token)) return { ok: false, error: msgSesion };
  var admin = _webAuthObtenerAdmin(token);
  if (!admin) return { ok: false, error: msgSesion };
  var fresco = _webBuscarAdminPorCelular(admin.celular);
  if (!fresco) return { ok: false, error: msgSesion };

  var ids = _webPermisosIdsFunciones();
  var propias = _webPermisosParsearLista(fresco.funciones);
  var funciones = [];
  for (var i = 0; i < ids.length; i++) {
    if (propias.indexOf(ids[i]) !== -1) funciones.push(ids[i]);
  }
  var autorizado = _webPermisosCelularAutorizado();
  return {
    ok: true,
    funciones: funciones,
    panelPermisos: !!autorizado && soloDigitos(admin.celular) === autorizado
  };
}

// _webPermisosLeerHoja(): hoja Administradores + filas hasta Clanes_Admin (Clave y Clave_Hash no se leen); FIX 24-sep-2026: usa _obtenerFilasConFallbackCSV() y devuelve `origen` ('sheet'|'csv'); con CSV `sh` es null y quien escribe debe rechazar el guardado; null solo si ni hoja ni CSV tienen datos. [→ Contexto_Base_Web.md §37B028]
function _webPermisosLeerHoja() {
  var ss = _getSs();
  var lectura = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.ADMINISTRADORES, 'Backup_Administradores.csv', AC.CLANES_ADMIN);
  if (lectura.origen === 'vacio') return null;
  return {
    sh:     lectura.origen === 'sheet' ? ss.getSheetByName(CFG.SHEETS.ADMINISTRADORES) : null,
    data:   lectura.filas,
    origen: lectura.origen
  };
}

// _webPermisosCategoriasCatalogo(filas): categorías del índice de contenido + las que algún admin ya tenga en Cat_disp (para no borrarlas en silencio); omite nombres con coma. [→ Contexto_Base_Web.md §37B029]
function _webPermisosCategoriasCatalogo(filas) {
  var lista = [];
  var vistas = {};
  var agregar = function (c) {
    c = String(c || '').trim();
    if (!c || c === WEB_PERMISOS_SIN_NADA || c.indexOf(',') !== -1 || vistas[c]) return;
    vistas[c] = true;
    lista.push(c);
  };

  try {
    var indice = _getIndiceContenido();
    for (var i = 0; i < indice.length; i++) agregar(indice[i].categoria);
  } catch (e) {
    Logger.log('[Permisos] No se pudo leer el índice de contenido para el catálogo de categorías: ' + e.message);
  }
  for (var f = 0; f < filas.length; f++) {
    var propias = _webPermisosParsearLista(filas[f][AC.CAT_DISP - 1]);
    for (var p = 0; p < propias.length; p++) agregar(propias[p]);
  }
  return lista;
}

// _webPermisosClanesCatalogo(): catálogo de clanes Terna (orden de la hoja Clan) para Clanes_Admin (cierre de conexión 20-sep-2026, permisos.html); mismo texto que _getClanesAdminTexto() y que compara _webAdminVetar(); omite nombres con coma. [→ Contexto_Base_Web.md §37B030]
function _webPermisosClanesCatalogo() {
  var lista = [];
  try {
    var nombres = _getNombresClanesTernaOrdenados();
    for (var i = 0; i < nombres.length; i++) {
      var n = String(nombres[i] || '').trim();
      if (n && n.indexOf(',') === -1 && lista.indexOf(n) === -1) lista.push(n);
    }
  } catch (e) {
    Logger.log('[Permisos] No se pudo leer el catálogo de clanes: ' + e.message);
  }
  return lista;
}

// _webPermisosListar(token): solo Diana; devuelve catálogo (funciones, categorias, clanes) y un registro por administrador agrupado por Celular { id, nombre, celularFin, esTu, funciones, categorias, clanesAdmin, cuentas }; el marcador '(ninguna)' nunca sale al frontend. [→ Contexto_Base_Web.md §37B031]
function _webPermisosListar(token) {
  var acc = _webPermisosExigirAcceso(token);
  if (!acc.ok) return acc;
  return _webPermisosListadoCompleto(soloDigitos(acc.admin.celular));
}

// _webPermisosListadoCompleto(celularPropio): el listado de _webPermisosListar() sin la puerta de acceso (la pone quien llama); `celularPropio` marca `esTu` ('' desde el editor de Apps Script). Lo usan también el manual en PDF y generarManualesAdministradores() (§PF607).
function _webPermisosListadoCompleto(celularPropio) {
  var hoja = _webPermisosLeerHoja();
  if (!hoja) return { ok: false, error: WEB_PERMISOS_MSG_HOJA_NO_DISPONIBLE };

  var data = hoja.data;
  var idsFunciones = _webPermisosIdsFunciones();
  var grupos = [];
  var porClave = {};

  for (var i = 0; i < data.length; i++) {
    var fila = data[i];
    var tag = String(fila[AC.TAG - 1] || '').trim();
    if (!tag) continue;
    var cel = soloDigitos(fila[AC.CELULAR - 1]);
    var clave = cel || ('tag:' + tag);

    var g = porClave[clave];
    if (!g) {
      // Los permisos del grupo son los de su PRIMERA fila (la que lee el login). [→ Contexto_Base_Web.md §37B032]
      var esPanel = !!cel && _webPermisosEsPanel_(cel); // §PF719: permisos siempre completos
      var funcionesFila = esPanel ? idsFunciones.slice() : _webPermisosParsearLista(fila[AC.FUNCIONES - 1]);
      var funcionesOk = [];
      for (var k = 0; k < idsFunciones.length; k++) {
        if (funcionesFila.indexOf(idsFunciones[k]) !== -1) funcionesOk.push(idsFunciones[k]);
      }
      g = porClave[clave] = {
        id:          tag,
        nombre:      '',
        celularFin:  cel ? cel.slice(-3) : '',
        esTu:        !!cel && cel === celularPropio,
        funciones:   funcionesOk,
        categorias:  esPanel ? null : _webPermisosParsearLista(fila[AC.CAT_DISP - 1]), // null = todas; se completa abajo con el catálogo
        clanesAdmin: _webPermisosParsearLista(fila[AC.CLANES_ADMIN - 1]).join(', '),
        permisosFijos: esPanel,
        cuentas:     [],
        permisosDistintos: false // §PF622: true si otra cuenta del mismo celular tiene Funciones distintas a las de la primera fila
      };
      grupos.push(g);
    } else if (!g.permisosDistintos && !g.permisosFijos) {
      var funcionesOtra = _webPermisosParsearLista(fila[AC.FUNCIONES - 1]).filter(function (x) { return idsFunciones.indexOf(x) !== -1; });
      if (funcionesOtra.slice().sort().join('|') !== g.funciones.slice().sort().join('|')) g.permisosDistintos = true;
    }
    // Nom_Multi a veces está cargado solo en una de las cuentas del grupo.
    var nomMulti = String(fila[AC.NOM_MULTI - 1] || '').trim();
    if (nomMulti && !g.nombre) g.nombre = nomMulti;
    g.cuentas.push({
      tag:    tag,
      nombre: String(fila[AC.NOMBRE - 1] || '').trim(),
      clan:   String(fila[AC.CLAN - 1] || '').trim(),
      clanTag: String(fila[AC.CLAN_TAG - 1] || '').trim() // PF405: aditivo, junto a clan
    });
  }
  for (var n = 0; n < grupos.length; n++) {
    if (!grupos[n].nombre) grupos[n].nombre = grupos[n].cuentas[0].nombre || grupos[n].id;
  }

  var catalogoCategorias = _webPermisosCategoriasCatalogo(data);
  for (var q = 0; q < grupos.length; q++) {
    if (grupos[q].categorias === null) grupos[q].categorias = catalogoCategorias.slice();
  }

  var catalogoFunciones = [];
  for (var c = 0; c < WEB_FUNCIONES_ADMIN.length; c++) {
    catalogoFunciones.push({
      id:          WEB_FUNCIONES_ADMIN[c].id,
      etiqueta:    WEB_FUNCIONES_ADMIN[c].etiqueta,
      descripcion: WEB_FUNCIONES_ADMIN[c].descripcion
    });
  }

  return {
    ok: true,
    funciones: catalogoFunciones,
    categorias: catalogoCategorias,
    clanes: _webPermisosClanesCatalogo(),
    admins: grupos
  };
}

// _webPermisosDepurarSeleccion(seleccion, catalogo): deja solo lo del catálogo, sin repetidos y en su orden; lo demás va en `desconocidos` (el llamador rechaza el guardado). [→ Contexto_Base_Web.md §37B033]
function _webPermisosDepurarSeleccion(seleccion, catalogo) {
  var pedidos = {};
  var desconocidos = [];
  for (var i = 0; i < seleccion.length; i++) {
    var s = String(seleccion[i] === null || seleccion[i] === undefined ? '' : seleccion[i]).trim();
    if (!s) continue;
    if (catalogo.indexOf(s) === -1) { desconocidos.push(s); continue; }
    pedidos[s] = true;
  }
  var lista = [];
  for (var k = 0; k < catalogo.length; k++) {
    if (pedidos[catalogo[k]]) lista.push(catalogo[k]);
  }
  return { lista: lista, desconocidos: desconocidos };
}

// _webPermisosGuardar(token, datos): solo Diana; datos = { id, funciones, categorias, clanesAdmin? } (id = Tag de _webPermisosListar()); guarda el estado COMPLETO y escribe en todas las filas con ese Celular; clanesAdmin opcional (ausente = no tocar; [] = '(ninguna)'; formato 'A, B'); si se manda, la respuesta trae `clanesAdmin`; devuelve cuentasActualizadas. [→ Contexto_Base_Web.md §37B034]
function _webPermisosGuardar(token, datos) {
  var acc = _webPermisosExigirAcceso(token);
  if (!acc.ok) return acc;

  if (!datos || !datos.id) return { ok: false, error: 'Falta identificar al administrador.' };
  if (!Array.isArray(datos.funciones) || !Array.isArray(datos.categorias)) {
    return { ok: false, error: 'Faltan las listas de funciones y categorías.' };
  }
  var tagBuscado = cleanTag(datos.id);
  if (!tagBuscado) return { ok: false, error: 'Falta identificar al administrador.' };

  var hoja = _webPermisosLeerHoja();
  if (!hoja) return { ok: false, error: WEB_PERMISOS_MSG_HOJA_NO_DISPONIBLE };
  // FIX 24-sep-2026: si los datos vinieron del CSV (hoja.sh null) se rechaza el guardado: el CSV nunca es destino de escritura y el cambio se perdería sin aviso. [→ Contexto_Base_Web.md §37B035]
  if (hoja.origen !== 'sheet') {
    return { ok: false, error: 'La hoja Administradores no está disponible en este momento (se está leyendo desde el respaldo). No se puede guardar; intenta de nuevo en un momento.' };
  }
  var data = hoja.data;

  var base = -1;
  for (var i = 0; i < data.length; i++) {
    if (cleanTag(data[i][AC.TAG - 1]) === tagBuscado) { base = i; break; }
  }
  if (base === -1) {
    return { ok: false, error: 'No encontré a ese administrador (puede que la hoja se haya actualizado). Recarga la lista e intenta de nuevo.' };
  }

  var selFunciones  = _webPermisosDepurarSeleccion(datos.funciones,  _webPermisosIdsFunciones());
  var selCategorias = _webPermisosDepurarSeleccion(datos.categorias, _webPermisosCategoriasCatalogo(data));
  var desconocidos = selFunciones.desconocidos.concat(selCategorias.desconocidos);

  // Clanes_Admin opcional: catálogo válido = clanes Terna + lo que el admin ya tiene en la celda. [→ Contexto_Base_Web.md §37B036]
  var cambiaClanes = (datos.clanesAdmin !== undefined && datos.clanesAdmin !== null);
  var selClanes = null;
  var clanesAntes = _webPermisosParsearLista(data[base][AC.CLANES_ADMIN - 1]);
  if (cambiaClanes) {
    if (!Array.isArray(datos.clanesAdmin)) {
      return { ok: false, error: 'La lista de clanes no tiene el formato correcto. Recarga la lista e intenta de nuevo.' };
    }
    var catalogoClanes = _webPermisosClanesCatalogo();
    for (var ca = 0; ca < clanesAntes.length; ca++) {
      if (catalogoClanes.indexOf(clanesAntes[ca]) === -1) catalogoClanes.push(clanesAntes[ca]);
    }
    selClanes = _webPermisosDepurarSeleccion(datos.clanesAdmin, catalogoClanes);
    desconocidos = desconocidos.concat(selClanes.desconocidos);
  }
  if (desconocidos.length) {
    return { ok: false, error: 'Hay valores que no reconozco (' + desconocidos.slice(0, 3).join(', ') + '). Recarga la lista e intenta de nuevo.' };
  }

  // Todas las filas del mismo Celular (multicuenta). Sin Celular, solo la fila.
  var cel = soloDigitos(data[base][AC.CELULAR - 1]);
  var filas = [];
  for (var j = 0; j < data.length; j++) {
    if (j === base || (cel && soloDigitos(data[j][AC.CELULAR - 1]) === cel)) filas.push(j);
  }

  if (cel && _webPermisosEsPanel_(cel)) { // §PF719: el dueño del panel conserva siempre todas las Funciones y categorías
    selFunciones.lista  = _webPermisosIdsFunciones();
    selCategorias.lista = _webPermisosCategoriasCatalogo(data);
  }

  var textoFunciones  = selFunciones.lista.length  ? selFunciones.lista.join(', ')  : WEB_PERMISOS_SIN_NADA;
  var textoCategorias = selCategorias.lista.length ? selCategorias.lista.join(', ') : WEB_PERMISOS_SIN_NADA;
  var textoClanes     = (cambiaClanes && selClanes.lista.length) ? selClanes.lista.join(', ') : WEB_PERMISOS_SIN_NADA;
  var funcionesAntes  = String(data[base][AC.FUNCIONES - 1] || '').trim();
  var categoriasAntes = _webPermisosParsearLista(data[base][AC.CAT_DISP - 1]).length;

  for (var f = 0; f < filas.length; f++) {
    var filaSheet = filas[f] + 2; // +2: encabezado (fila 1) + índice 0-based -> 1-based
    hoja.sh.getRange(filaSheet, AC.FUNCIONES).setValue(textoFunciones);
    hoja.sh.getRange(filaSheet, AC.CAT_DISP).setValue(textoCategorias);
    if (cambiaClanes) hoja.sh.getRange(filaSheet, AC.CLANES_ADMIN).setValue(textoClanes);
  }

  Logger.log('[Permisos] ' + (acc.admin.nombre || acc.admin.tag || 'Diana') + ' guardó los permisos de ' +
    String(data[base][AC.TAG - 1]) + ' (' + filas.length + ' cuenta(s) del mismo celular). ' +
    'Funciones: "' + (funcionesAntes || '(vacío)') + '" -> "' + textoFunciones + '". ' +
    'Cat_disp: ' + categoriasAntes + ' -> ' + selCategorias.lista.length + ' categoría(s).' +
    (cambiaClanes
      ? ' Clanes_Admin: \"' + (clanesAntes.join(', ') || WEB_PERMISOS_SIN_NADA) + '\" -> \"' + textoClanes + '\".'
      : ' Clanes_Admin: sin cambios.'));

  return {
    ok: true,
    id: String(data[base][AC.TAG - 1]).trim(),
    funciones: selFunciones.lista,
    categorias: selCategorias.lista,
    // Solo cuando se mandó el cambio: el frontend usa `clanesAdmin === undefined` para detectar un backend que no lo guardó. [→ Contexto_Base_Web.md §37B037]
    clanesAdmin: cambiaClanes ? selClanes.lista.join(', ') : undefined,
    cuentasActualizadas: filas.length
  };
}

// ----- Manual de la web en PDF por administrador (§PF607) -----

// _webManualSecciones(): contenido FIJO del manual; cada sección trae `permiso` (el `id` de WEB_FUNCIONES_ADMIN que la hace visible; '' = la ven todos los administradores). Al agregar una función a WEB_FUNCIONES_ADMIN hay que agregar aquí su sección: `verificar_manual.py` lo comprueba. Los datos de las cajas «EJEMPLO» son inventados a propósito: nunca se escriben usuarios, claves ni correos reales (el repo es público). [→ Contexto_Base_Web.md §PF607]
function _webManualSecciones() {
  return [
    {
      id: 'sesion', permiso: '', titulo: '1. Iniciar sesión en la web',
      bloques: [
        { t: 'p', x: 'Para entrar al panel de administración necesitas un usuario y una clave.' },
        { t: 'n', x: [
          'Abre la web y pulsa «Acceder», el botón de color al final del menú superior (en el celular, primero abre el menú con ☰). Te lleva a admin.html.',
          'En «Celular» escribe tu número sin el prefijo del país ni espacios.',
          'En «Clave» escribe la clave que te dieron.',
          'Pulsa «Ingresar». Se abre el «Panel de administración» y arriba a la derecha aparece «Cerrar sesión».'
        ] },
        { t: 'l', x: [
          'Tu usuario es tu número de celular sin el prefijo del país. Si tu celular es +51 987 654 321, tu usuario es 987654321.',
          'La clave no la eliges tú: te la da un administrador. Pídesela a uno de ellos.',
          'Solo pueden entrar las personas que figuran como administradores. Si te dicen «Celular o clave incorrectos», revisa los dos datos: el mensaje no dice cuál falló.',
          'La sesión dura 6 horas. Pasado ese tiempo, o si te aparece «Sesión inválida o vencida», vuelve a iniciar sesión. Si entras desde otro aparato, la sesión anterior puede cerrarse.',
          'Al terminar, pulsa «Cerrar sesión», sobre todo si usas un teléfono o una computadora que no es tuya.'
        ] },
        { t: 'caja', estilo: 'ejemplo', titulo: 'EJEMPLO', filas: [['Usuario de acceso', '987654321', 'Tu celular sin prefijo de país'], ['Contraseña', 'ClaveDeEjemplo-123', 'Proporcionada por un administrador']] },
        { t: 'aviso', r: 'NOTA DE SEGURIDAD', x: 'Estos datos son referenciales para mostrar la estructura de acceso. Nunca compartas tu contraseña ni la escribas en chats grupales.' }
      ]
    },
    {
      id: 'correo', permiso: '', titulo: '2. El correo comunitario y los contactos del teléfono',
      bloques: [
        { t: 'p', x: 'Un administrador te indicará un correo comunitario y su clave. Con esa cuenta se sincronizan en el teléfono los contactos de los 4 clanes. Úsala solo para eso y no la compartas fuera del clan.' },
        { t: 'caja', estilo: 'ejemplo', titulo: 'EJEMPLO', filas: [['Correo comunitario', 'correo.comunitario@ejemplo.com'], ['Clave del correo', 'OtraClaveDeEjemplo-456']] },
        { t: 'aviso', r: 'NOTA IMPORTANTE', x: 'El correo y la clave reales los proporciona un administrador. Ten en cuenta que la clave del correo comunitario es totalmente independiente de tu clave de acceso a la web.' },
        { t: 'p', n: 'Cómo se lee el nombre de un contacto:', x: 'Jugador (C-1,3). Hay un solo contacto por teléfono, aunque la persona juegue con varias cuentas.', sp: 0 },
        { t: 'p', x: 'El sufijo C-n dice en qué clan está: C-1 es Grupo乂Terna™, C-2 es GrupoXTerna™2, C-3 es GrupoXTerna™3 y C-4 es Mini乂Ternas™. Si tiene cuentas en dos clanes salen los dos números, por ejemplo C-1,4.' },
        { t: 'l', x: [
          'Solo hay contacto de las cuentas Activas, de uno de los 4 clanes y con celular. Si alguien no aparece, revisa esas tres cosas en el Directorio.',
          'No borres ni edites a mano la marca [CLASH ROYALE DATA] de las notas: la próxima sincronización la reescribe.',
          'No agregues contactos de Clash Royale a mano con esa marca: la sincronización borra los que ya no figuran como activos.'
        ] }
      ]
    },
    {
      id: 'uso', permiso: '', titulo: '3. Cómo se usa la web',
      bloques: [
        { t: 'p', x: 'La web tiene varias páginas. Las públicas se ven sin iniciar sesión; el panel de administración (admin.html) exige tu usuario y tu clave.' },
        { t: 'caja', estilo: 'paginas', titulo: 'Páginas principales', cabecera: ['Página / Archivo', 'Descripción y Función'], filas: [
          ['Inicio', 'index.html', 'Portada principal de la comunidad Clash Royale de la Familia Terna.'],
          ['Directorio', 'directorio.html', 'Lista general de jugadores. En modo administrador habilita la sección «Ingresos recientes».'],
          ['Guerra en Vivo', 'guerra.html', 'Seguimiento del avance semanal de guerra y generación de mensajes listos para copiar.'],
          ['Clan', 'clan.html', 'Vista detallada y estado de cada clan de la familia.'],
          ['Perfil', 'perfil.html', 'Información detallada, historial de actividad y batallas del jugador seleccionado.'],
          ['Mensajes', 'mensajes.html', 'Centro de mensajes oficiales del clan.'],
          ['Noticias', 'noticias.html', 'Novedades, avisos e información relevante de la comunidad.'],
          ['Torneos', 'torneos.html', 'Organización, fechas y reglas de los torneos organizados por la Familia Terna.'],
          ['Sorteo', 'sorteo.html', 'Ruleta interactiva para realizar sorteos comunitarios.'],
          ['Comunidad', 'comunidad.html', 'Información institucional y normas generales de la comunidad.'],
          ['Administración', 'admin.html', 'Panel privado con las herramientas de gestión según tus permisos asignados.']
        ] },
        { t: 'p', n: 'Qué hay dentro del panel (admin.html), de arriba hacia abajo:', x: 'Las herramientas que ves dependen de los permisos que te dieron; los siguientes apartados describen solo los tuyos.', sp: 0 },
        { t: 'l', x: [
          '«Cuentas a tu cargo»: copas, victorias de guerra y torneos de cada una de tus cuentas, de un vistazo.',
          '«Buscar miembro»: busca a cualquier jugador con registro en la Familia (activo o inactivo, de cualquier clan) por nombre, Nom_Multi o Tag. Con su ficha abierta ves «Datos de gestión» (prefijo, celular, nombre multicuenta y préstamo) y puedes guardar cambios con «Guardar cambios».',
          '«Buscar clan»: busca un clan por su Tag (con o sin #) y muestra su ficha, si es rival de esta temporada o si está en la lista de conflicto.',
          'Después vienen las secciones de Torneos, Sorteos, Cambio de rango y Extras.'
        ] }
      ]
    },
    {
      id: 'mensajes', permiso: '', titulo: '4. Mensajes de guerra',
      bloques: [
        { t: 'p', x: 'Los mensajes se generan en la hoja Mensajes y se copian desde ahí o desde guerra.html. Cada día de guerra se pide 4 ataques por cuenta.' },
        { t: 'l', x: [
          'Mensaje de Guerra (Particular): uno por clan, para su grupo de WhatsApp, con el resumen de cupos y quiénes faltan.',
          'Mensaje de Guerra (Chat General): un resumen de los 4 clanes juntos.',
          'Guerra en el juego: una fila por clan, en texto plano y sin emojis, para pegar en el chat del clan dentro del juego.',
          'En guerra.html, bajo el título, una línea indica cuándo se elaboraron los mensajes. Si ya son viejos, pueden no incluir los últimos ataques (ver «Actualizar roster y datos de guerra»).',
          'Cuentas fuera del clan: cuentas que atacaron hoy pero ya no figuran como activas del clan.',
          'Un clan que ya cruzó la meta no recibe pedidos de ataque ese día; la meta no se cruza antes del sábado, así que el único día que puede salir sin pedidos es el domingo.'
        ] }
      ]
    },
    {
      id: 'vetar', permiso: 'Vetar', titulo: 'Vetar miembros',
      bloques: [
        { t: 'p', x: 'Con este permiso ves el botón «🚫 Vetar» y puedes vetar a un jugador desde el panel. Solo puedes vetar a miembros de los clanes que tienes asignados (ver «Clanes bajo tu administración»).' },
        { t: 'p', n: 'Vetar desde «Buscar miembro» (lo más común):', x: '', sp: 0 },
        { t: 'n', x: [
          'En admin.html, en la tarjeta «Buscar miembro», escribe el nombre, el Nom_Multi o el Tag del jugador y pulsa «Buscar miembro». También puedes elegir «Buscar en Directorio», escoger el clan y tocar al jugador en la lista (hay filtros por rango y por celular).',
          'En la ficha del jugador, arriba a la derecha, pulsa «🚫 Vetar». Se abre un formulario titulado «Vetar a (nombre) (Tag)».',
          'En «Razón» elige una: NARANJA x, Vetado por clan, Incumplimiento de ataques, Conducta inapropiada, Inactividad prolongada o Solicitud propia. Es obligatoria.',
          'En «Comentario (opcional)» escribe el detalle que quieras dejar en el registro de Comentarios.',
          'Pulsa «Vetar» y, en el aviso «¿Vetar a (Tag)?», acepta. Si cancelas el aviso, no se veta.',
          'Verás «Miembro vetado.» y el botón de la ficha cambia a «🚫 Vetado» y queda bloqueado hasta que busques a otro jugador.'
        ] },
        { t: 'p', n: 'Otros lugares donde sale «🚫 Vetar» (mismo permiso):', x: '', sp: 0 },
        { t: 'l', x: [
          'En directorio.html, en cada tarjeta de «Ingresos recientes»: pulsa «🚫 Vetar», elige la Razón, escribe el comentario si quieres y pulsa «Confirmar veto». La pastilla pasa a «🚫 Vetado».',
          'En la vista de cuentas inactivas, en cada fila, con el mismo formulario de Razón y Comentario.',
          'En «Clanes externos», en la pastilla «Vetar» de un jugador (Razón y Comentario opcional) o de un clan (Motivo).',
          'En «Buscar clan», el botón «🚫 Vetar» agrega al clan a la hoja «Conflictos»: pide un Motivo y se confirma con «Vetar clan».'
        ] },
        { t: 'caja', estilo: 'ejemplo', titulo: 'EJEMPLO', filas: [['Razón', 'Incumplimiento de ataques', 'Elegida de la lista'], ['Comentario', 'No hizo ataques en 3 semanas seguidas.', 'Opcional']] },
        { t: 'aviso', r: 'NO SE PUEDE DESHACER', x: 'Desde la web no hay «desvetar»: un veto se hace en un solo sentido. Antes de confirmar, revisa que el Tag y la Razón sean los correctos.' },
        { t: 'aviso', r: 'RESTRICCIÓN DE VETO', x: 'Si el jugador sigue en uno de los clanes de la Familia, solo puedes vetarlo si ese clan figura en tus clanes asignados; si no, verás «No administras el clan …». Si el jugador ya salió o fue expulsado y no está en ningún clan de la Familia, basta con tener este permiso, para que no pueda volver a entrar.' },
        { t: 'p', n: 'Mensajes que puedes ver:', x: '', sp: 0 },
        { t: 'l', x: [
          '«Elige una Razón.»: falta elegir la razón.',
          '«No tienes permiso para vetar.»: tu cuenta ya no tiene este permiso; pídelo a quien administra los permisos.',
          '«No encontré ese Tag en Directorio ni en Inactivos.»: el jugador no tiene registro con nosotros; no se puede vetar desde aquí.',
          '«Sesión inválida o vencida»: vuelve a iniciar sesión.'
        ] }
      ]
    },
    {
      id: 'registrar', permiso: 'Registrar miembro nuevo', titulo: 'Registrar miembro nuevo',
      bloques: [
        { t: 'p', x: 'Con este permiso puedes registrar en la Familia a un jugador que todavía no tiene ningún registro con nosotros. No hay una pantalla aparte: el registro se hace desde «Buscar miembro».' },
        { t: 'n', x: [
          'En admin.html, en la tarjeta «Buscar miembro», escribe el Tag del jugador (con o sin #) y pulsa «Buscar miembro».',
          'Si el Tag no tiene registro con nosotros pero existe en Clash Royale, aparece el aviso «Encontrado en Clash Royale: (nombre) · (clan) · (Tag). Todavía no tiene registro con nosotros.» y se abre el paso «Registrar miembro nuevo».',
          'En «Nombre multicuenta» elige el nombre de la persona si ya tiene otras cuentas registradas; si es su única cuenta deja «Sin Nombre multicuenta (cuenta única)»; si tiene otras cuentas pero su nombre no está en la lista, elige «Ninguna de las anteriores…» y escribe el nombre de la multicuenta nueva.',
          'En «Prefijo (país)» escribe el código del país (Perú: 51) y en «Celular» el número sin prefijo.',
          'Pulsa «Guardar registro». Verás «Miembro registrado correctamente.» y el buscador queda vacío, listo para registrar a otro.'
        ] },
        { t: 'caja', estilo: 'ejemplo', titulo: 'EJEMPLO', filas: [['Prefijo (país)', '51', 'Perú'], ['Celular', '987654321', 'Sin el prefijo del país'], ['Nombre multicuenta', 'Sin Nombre multicuenta (cuenta única)', 'O el de una multicuenta ya existente']] },
        { t: 'l', x: [
          'Si el Tag no existe en Clash Royale, aparece un aviso de que no se encontró: revisa que esté bien escrito (letras y números tras el #).',
          'Si el Tag ya tiene registro, no se abre el registro nuevo: aparece su ficha para consultarla o editar sus «Datos de gestión».',
          'También puedes llegar al jugador con «Buscar en Directorio» (eliges el clan y tocas a la persona en la lista), pero ese modo solo muestra a quienes ya están registrados; un jugador nuevo se busca por Tag.',
          'Si ves «No tienes permiso para registrar miembros nuevos.», tu cuenta no tiene este permiso.'
        ] }
      ]
    },
    {
      id: 'autor', permiso: WEB_FUNCION_CORREGIR_AUTOR, titulo: 'Corregir autor de ascensos y descensos',
      bloques: [
        { t: 'p', x: 'Con este permiso puedes cambiar quién figura como responsable (Autor) de un ascenso o un descenso ya registrado.' },
        { t: 'n', x: [
          'En admin.html, baja hasta el final del panel, al apartado «Extras», y abre «Editar autor de ascenso».',
          'Aparece la lista de los últimos 100 cambios de rango, del más reciente al más antiguo. Cada uno muestra el jugador con su Tag, el tipo (ascenso o descenso), el rango anterior y el nuevo, el clan, la fecha y «Autor actual».',
          'Para encontrar uno, escribe el nombre o el Tag en «Filtrar por nombre o Tag…». Si acabas de registrar algo y no aparece, pulsa «↻ Refrescar».',
          'En el movimiento que quieres corregir pulsa «Editar autor».',
          'En «Nuevo autor» elige a un administrador de la lista, o «Ninguna de las anteriores» para escribir el nombre de quien corresponde.',
          'Pulsa «Guardar». Verás «Autor actualizado.» y la lista se repinta con el autor nuevo. «Cancelar» cierra el formulario sin cambiar nada.'
        ] },
        { t: 'l', x: [
          'Si eliges el mismo autor que ya figura, el sistema avisa que ya es el autor actual y no cambia nada.',
          'Si no eliges ni escribes a nadie, te pide elegir o escribir un autor.',
          'Solo puedes corregir el autor, no el rango, la fecha ni el clan del movimiento.'
        ] },
        { t: 'aviso', r: 'NOTA', x: 'Cada cambio queda anotado en el Comentario del mismo registro, con el autor anterior, el autor nuevo, quién lo hizo y la fecha y hora.' }
      ]
    },
    {
      id: 'roster', permiso: WEB_FUNCION_ACTUALIZAR_ROSTER, titulo: 'Actualizar roster y datos de guerra',
      bloques: [
        { t: 'p', x: 'Con este permiso puedes pedir desde la web la actualización manual del roster, de Pendientes y de los Mensajes de guerra. Esto consulta la API de Clash Royale.' },
        { t: 'p', n: 'Desde «Ingresos recientes» (directorio.html):', x: '', sp: 0 },
        { t: 'n', x: [
          'Inicia sesión como administrador y abre directorio.html; baja a «Ingresos recientes».',
          'Pulsa «🔄 Actualizar». El botón pasa a «⏳ Actualizando…» y debajo se ve el avance («Consultando el estado…», «Solicitada. Empieza en unos segundos.»).',
          'Espera sin cerrar la página hasta ver «Actualizado a las (hora)» con un resumen de lo nuevo. Esto actualiza el directorio y la guerra de la semana y vuelve a cargar los ingresos.'
        ] },
        { t: 'p', n: 'Desde «Guerra» (guerra.html):', x: '', sp: 0 },
        { t: 'n', x: [
          'En guerra.html, bajo el título, mira la línea «🕒 Mensajes elaborados …»: dice cuándo se hicieron los mensajes. Si son viejos añade «Pueden no incluir los últimos ataques».',
          'Pulsa «↻ Actualizar ahora». Pide datos nuevos del juego y rehace los mensajes; tarda unos minutos y mientras tanto el botón dice «⏳ Actualizando…».',
          'Si los mensajes pasan de 5 minutos de antigüedad, la página los pide sola una vez al abrirla; no hace falta pulsar el botón.'
        ] },
        { t: 'l', x: [
          'No está disponible entre las 3:40 y las 5:00 a. m. (hora de Lima), y hay un tiempo de espera entre una actualización y otra. Si el botón no deja actualizar, el mensaje te dice el motivo.',
          'Si otro administrador ya pidió una actualización, tu página se engancha a esa en vez de pedir otra: espera a que termine.',
          'Si la actualización no se completa, el mensaje lo indica; espera unos minutos antes de volver a intentarlo.'
        ] }
      ]
    },
    {
      id: 'vguerra', permiso: WEB_FUNCION_ACTUALIZAR_VGUERRA, titulo: 'Actualizar V. Guerra desde «Actualizar»',
      bloques: [
        { t: 'p', x: 'Este permiso va junto al de «Actualizar roster y datos de guerra»: no cambia dónde pulsas, sino qué hace el botón «🔄 Actualizar» de «Ingresos recientes» (directorio.html). Con él, además del directorio y la guerra, se consulta el perfil de esos jugadores en la API de Clash Royale (V. Guerra y demás datos del perfil).' },
        { t: 'l', x: [
          'Es lo que más gasta de la cuota gratuita: hay un tope de consultas por hora y por día, compartido entre todos los administradores.',
          'Es todo o nada: si el tope se alcanzó, el botón no consulta ningún perfil y solo actualiza lo demás (clanes, Directorio, Nuevos y Guerra). Al terminar, el aviso de la actualización lo dice.',
          'Úsalo cuando lo necesites, no varias veces seguidas: cada pulsación gasta cuota de todos.',
          'Sin este permiso, el botón sigue funcionando y actualiza todo lo demás, pero los datos del perfil (V. Guerra, etc.) quedan como estaban.'
        ] },
        { t: 'aviso', r: 'NOTA', x: 'Para ver el botón «🔄 Actualizar» necesitas también el permiso «Actualizar roster y datos de guerra».' }
      ]
    },
    {
      id: 'justificaciones', permiso: WEB_FUNCION_JUSTIFICACIONES, titulo: 'Otorgar permisos o justificaciones',
      bloques: [
        { t: 'p', x: 'En «Mi panel» (admin.html), la tarjeta «Faltas y permisos» muestra por clan los días de guerra en que cada miembro no hizo sus 4 ataques, con temporada, semana y fecha.' },
        { t: 'l', x: [
          '«Justificado» vuelve opcional SOLO ese día: no se le exigen sus ataques ni sus medallas. No cubre otros días de la semana. Úsalo en casos de fuerza mayor.',
          '«Incumplimiento» deja constancia; cuenta igual que antes. «Sin revisar» es el estado inicial.',
          'Que otra cuenta haya hecho sus ataques no lo justifica.',
          '«No pedir celular»: el sistema deja de reclamarle ese dato.'
        ] },
        { t: 'aviso', r: 'NOTA', x: 'Es información interna: no la compartas con los miembros.' }
      ]
    },
    {
      id: 'dudas', permiso: '', titulo: 'Si algo no cuadra',
      bloques: [
        { t: 'l', x: [
          'Una persona no aparece en los contactos: mira si su cuenta está Activa y tiene celular en el Directorio.',
          'Un clan no tiene mensaje «Guerra en el juego»: puede que ya haya cruzado la meta o que no tenga pendientes.',
          'No puedes usar una herramienta: puede que no tengas ese permiso. Pídele a quien administra los permisos que te lo habilite; el manual se actualiza después con tus permisos nuevos.',
          'Cualquier otra duda: pregunta a un administrador.'
        ] }
      ]
    }
  ];
}

// _webManualNombreArchivo(admin): nombre del Doc y del PDF en la carpeta de manuales («Manual de la web - Nombre (#TAG)»); quita los caracteres que Drive no admite. [→ Contexto_Base_Web.md §PF607]
function _webManualNombreArchivo(admin) {
  var nombre = String(admin.nombre || admin.id || '').replace(/[\\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return WEB_MANUAL_PREFIJO_NOMBRE + nombre + ' (' + String(admin.id || '').trim() + ')';
}

// _webManualEncabezado_(body, texto): título de sección (Heading 1) con el color del manual. Nada se encadena después de editAsText() ni de setText() (PF615). [→ Contexto_Base_Web.md §PF620]
function _webManualEncabezado_(body, texto) {
  var p = body.appendParagraph(texto);
  p.setHeading(DocumentApp.ParagraphHeading.HEADING1);
  var t = p.editAsText();
  t.setForegroundColor(WEB_MANUAL_COLOR.encabezado);
  t.setBold(true);
  return p;
}

// _webManualTextoNormal_(el): deja un párrafo o una viñeta en texto normal (negro, sin negrita ni cursiva, Arial 12, a la izquierda), para que no herede el color ni la negrita del elemento anterior. [→ Contexto_Base_Web.md §PF620]
function _webManualTextoNormal_(el) {
  if (el.setHeading) el.setHeading(DocumentApp.ParagraphHeading.NORMAL);
  if (el.setAlignment) el.setAlignment(DocumentApp.HorizontalAlignment.LEFT);
  el.setBold(false);
  el.setItalic(false);
  el.setForegroundColor('#000000');
  el.setFontFamily(WEB_MANUAL_LETRA.familia);
  el.setFontSize(WEB_MANUAL_LETRA.tamano);
}

// _webManualCuentasLineas_(admin): una línea por clan con las cuentas del administrador, «Clan — Cuenta 1, Cuenta 2». Orden: primero los clanes de CFG.CLAN_TAGS (C-1 a C-4 y luego el vetado), después cualquier otro clan y al final «Sin clan». Agrupa por Tag del clan; solo si la fila no lo trae, por el nombre. [→ Contexto_Base_Web.md §PF620]
function _webManualCuentasLineas_(admin) {
  var normTag = function (t) {
    var x = String(t || '').trim().toUpperCase();
    return x ? (x.charAt(0) === '#' ? x : '#' + x) : '';
  };
  var orden = (CFG.CLAN_TAGS || []).map(normTag);
  var cuentas = admin.cuentas || [];
  var grupos = [];
  var porClave = {};
  for (var i = 0; i < cuentas.length; i++) {
    var c = cuentas[i];
    var tagClan = normTag(c.clanTag);
    var nombreClan = String(c.clan || '').trim();
    var clave = tagClan || (nombreClan ? 'n:' + nombreClan : ''); // clan-por-nombre-ok: respaldo cuando la fila de Administradores no trae el Tag del clan
    var g = porClave[clave];
    if (!g) {
      var pos = tagClan ? orden.indexOf(tagClan) : -1;
      g = porClave[clave] = {
        etiqueta: nombreClan || tagClan || 'Sin clan',
        peso: clave === '' ? 2000 : (pos !== -1 ? pos : 1000 + grupos.length),
        cuentas: []
      };
      grupos.push(g);
    }
    var nombre = String(c.nombre || '').trim() || String(c.tag || '').trim();
    if (nombre && g.cuentas.indexOf(nombre) === -1) g.cuentas.push(nombre);
  }
  grupos.sort(function (a, b) { return a.peso - b.peso; });
  var lineas = [];
  for (var k = 0; k < grupos.length; k++) {
    if (grupos[k].cuentas.length) lineas.push(grupos[k].etiqueta + ' — ' + grupos[k].cuentas.join(', '));
  }
  return lineas;
}

// _webManualEscribirCaja_(body, b): dibuja una tabla de 2 columnas. `estilo`: 'perfil' (cabecera morada + primera columna gris, la de «Tu cuenta»), 'paginas' (igual, con «Nombre (archivo.html)» en la primera columna: nombre en negrita y archivo en cursiva gris; cada fila trae [nombre, archivo, descripción]) o 'ejemplo' (borde gris; cada fila trae [etiqueta, dato, nota opcional]: dato en negrita lila y nota en cursiva gris). Con `cabecera` ([texto1, texto2]) lleva una primera fila de títulos. [→ Contexto_Base_Web.md §PF620]
function _webManualEscribirCaja_(body, b) {
  var C = WEB_MANUAL_COLOR;
  var estilo = b.estilo || 'perfil';
  var esEjemplo = estilo === 'ejemplo';
  if (b.titulo) {
    var pt = body.appendParagraph(b.titulo);
    _webManualTextoNormal_(pt);
    pt.setSpacingBefore(6);
    pt.setSpacingAfter(3);
    var tt = pt.editAsText();
    tt.setBold(true); // el rótulo «EJEMPLO» queda en Arial 12 como el resto del texto (antes iba en 9)
  }
  var celdas = [];
  var conCabecera = !!b.cabecera;
  if (conCabecera) celdas.push(b.cabecera);
  for (var r = 0; r < b.filas.length; r++) {
    var f = b.filas[r];
    if (estilo === 'paginas') celdas.push([f[0] + ' (' + f[1] + ')', f[2]]);
    else if (esEjemplo) celdas.push([f[0], f[2] ? f[1] + ' (' + f[2] + ')' : f[1]]);
    else celdas.push([f[0], f[1]]);
  }
  var tabla = body.appendTable(celdas);
  tabla.setBorderColor(esEjemplo ? C.ejemploBorde : C.tablaBorde);
  var anchos = WEB_MANUAL_ANCHOS[estilo] || WEB_MANUAL_ANCHOS.perfil;
  tabla.setColumnWidth(0, anchos[0]);
  tabla.setColumnWidth(1, anchos[1]);
  for (var fr = 0; fr < celdas.length; fr++) {
    for (var fc = 0; fc < 2; fc++) {
      var cb = tabla.getCell(fr, fc);
      cb.setFontFamily(WEB_MANUAL_LETRA.familia);
      cb.setFontSize(WEB_MANUAL_LETRA.tamano);
      cb.setBold(false); // las celdas nuevas heredaban la negrita del encabezado anterior; la negrita se pone después, solo donde corresponde
      cb.setItalic(false);
      cb.setForegroundColor('#000000');
    }
  }
  var desde = conCabecera ? 1 : 0;
  if (conCabecera) {
    for (var h = 0; h < 2; h++) {
      var ch = tabla.getCell(0, h);
      ch.setBackgroundColor(C.tablaCabecera);
      ch.setForegroundColor(C.tablaCabeceraTexto);
      ch.setBold(true);
      ch.getChild(0).asParagraph().setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    }
  }
  for (var q = desde; q < celdas.length; q++) {
    var fila = b.filas[q - desde];
    var c0 = tabla.getCell(q, 0);
    var c1 = tabla.getCell(q, 1);
    c0.setBackgroundColor(esEjemplo ? C.ejemploPrimeraCol : C.tablaPrimeraCol);
    c0.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
    var t0 = c0.editAsText();
    t0.setBold(true);
    t0.setForegroundColor(esEjemplo ? C.ejemploPrimeraColTexto : C.tablaPrimeraColTexto);
    if (estilo === 'paginas') {
      var ini = fila[0].length; // « (archivo.html)» empieza justo después del nombre
      var finTxt = t0.getText().length - 1;
      t0.setBold(ini, finTxt, false);
      t0.setItalic(ini, finTxt, true);
      t0.setForegroundColor(ini, finTxt, C.tablaNota);
    }
    if (esEjemplo) {
      var t1 = c1.editAsText();
      var largo = String(fila[1]).length;
      t1.setBold(0, largo - 1, true);
      t1.setForegroundColor(0, largo - 1, C.ejemploValor);
      if (fila[2]) {
        var finDato = t1.getText().length - 1;
        t1.setItalic(largo, finDato, true);
        t1.setForegroundColor(largo, finDato, C.tablaNota);
      }
    }
  }
  var sep = body.appendParagraph('');
  sep.setSpacingAfter(4);
}

// _webManualEscribirAviso_(body, b): recuadro lila con borde morado y «⚠️ RÓTULO:» en negrita (`r` es opcional) seguido del texto `x`. [→ Contexto_Base_Web.md §PF620]
function _webManualEscribirAviso_(body, b) {
  var C = WEB_MANUAL_COLOR;
  var rotulo = '⚠️ ' + (b.r ? b.r + ':' : '');
  var caja = body.appendTable([[b.r ? rotulo + ' ' + b.x : rotulo + b.x]]);
  caja.setBorderColor(C.avisoBorde);
  var cel = caja.getCell(0, 0);
  cel.setFontFamily(WEB_MANUAL_LETRA.familia);
  cel.setFontSize(WEB_MANUAL_LETRA.tamano);
  cel.setBold(false); // todo el recuadro en texto normal: la celda heredaba la negrita del encabezado anterior; solo el rótulo va en negrita (abajo)
  cel.setItalic(false);
  cel.setForegroundColor('#000000');
  cel.setBackgroundColor(C.avisoFondo);
  var t = cel.editAsText();
  if (b.r) t.setBold(0, rotulo.length - 1, true);
  var sep = body.appendParagraph('');
  sep.setSpacingAfter(4);
}

// _webManualEscribirBloques(body, bloques): dibuja los bloques de una sección en el Doc (p = párrafo, con `n` = comienzo en negrita y `sp` = espacio posterior; l = viñetas; n = pasos numerados; caja = tabla de 2 columnas, ver _webManualEscribirCaja_(); aviso = recuadro, ver _webManualEscribirAviso_()). [→ Contexto_Base_Web.md §PF607, §PF620]
function _webManualEscribirBloques(body, bloques) {
  for (var i = 0; i < bloques.length; i++) {
    var b = bloques[i];
    if (b.t === 'p') {
      var par = body.appendParagraph(b.n ? b.n + ' ' + b.x : b.x);
      _webManualTextoNormal_(par);
      par.setSpacingAfter(b.sp === undefined ? 6 : b.sp);
      if (b.n) {
        var tp = par.editAsText();
        tp.setBold(0, b.n.length - 1, true);
      }
    } else if (b.t === 'l' || b.t === 'n') {
      for (var k = 0; k < b.x.length; k++) {
        var it = body.appendListItem(b.x[k]);
        _webManualTextoNormal_(it);
        it.setGlyphType(b.t === 'n' ? DocumentApp.GlyphType.NUMBER : DocumentApp.GlyphType.BULLET);
        it.setSpacingAfter(3);
      }
    } else if (b.t === 'caja') {
      _webManualEscribirCaja_(body, b);
    } else if (b.t === 'aviso') {
      _webManualEscribirAviso_(body, b);
    }
  }
}

// _webManualVersionWeb_(): versión publicada de la web («v353»), leída del CACHE_NAME de su sw.js. Si no se puede leer, devuelve la última conocida (propiedad MANUAL_WEB_VERSION), para que una falla de red no regenere todo; '' si nunca se leyó. [→ Contexto_Base_Web.md §PF613]
function _webManualVersionWeb_() {
  var props = PropertiesService.getScriptProperties();
  try {
    var resp = UrlFetchApp.fetch(WEB_MANUAL_URL_SW + '?t=' + Date.now(), { muteHttpExceptions: true });
    var m = resp.getResponseCode() === 200 ? /CACHE_NAME\s*=\s*'terna-static-(v\d+)'/.exec(resp.getContentText()) : null;
    if (m) {
      props.setProperty(WEB_MANUAL_PROP_VERSION_WEB, m[1]);
      return m[1];
    }
    Logger.log('[Manual] No se pudo leer la versión de la web (respuesta ' + resp.getResponseCode() + '); se usa la última conocida.');
  } catch (e) {
    Logger.log('[Manual] No se pudo leer la versión de la web (' + e.message + '); se usa la última conocida.');
  }
  return props.getProperty(WEB_MANUAL_PROP_VERSION_WEB) || '';
}

// _webManualEdicion_(admin, catalogo, versionWeb): huella de TODO lo que cambia el manual de un administrador: versión de la web, formato, su nombre, funciones, categorías, clanes, sus cuentas (PF620), y el texto de las secciones y funciones que le tocan. La fecha no entra. [→ Contexto_Base_Web.md §PF613]
function _webManualEdicion_(admin, catalogo, versionWeb) {
  var tiene = function (id) { return admin.funciones.indexOf(id) !== -1; };
  var datos = JSON.stringify([
    versionWeb, WEB_MANUAL_FORMATO, admin.nombre,
    admin.funciones.slice().sort(), (admin.categorias || []).slice().sort(),
    String(admin.clanesAdmin || '').split(',').map(function (c) { return c.trim(); }).sort(),
    _webManualCuentasLineas_(admin),
    _webManualSecciones().filter(function (s) { return !s.permiso || tiene(s.permiso); }),
    catalogo.filter(function (c) { return tiene(c.id); })
  ]);
  var h = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, datos, Utilities.Charset.UTF_8);
  return h.slice(0, 4).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

// _webManualArchivoVigente_(carpeta, nombre, mime): primer archivo de la carpeta con ese nombre y tipo que no esté en la papelera, o null.
function _webManualArchivoVigente_(carpeta, nombre, mime) {
  var it = carpeta.getFilesByName(nombre);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed() && f.getMimeType() === mime) return f;
  }
  return null;
}

// _webManualVaciar_(body): deja el cuerpo del Doc con UN solo párrafo vacío y lo devuelve (el título del manual se escribe ahí). Reemplaza a body.clear(), que en un Doc ya generado (cuyo cuerpo termina en tabla o lista) falla con «No se puede eliminar el último párrafo en una sección del documento» (PF615). Un Doc siempre debe terminar en un párrafo: si el último hijo no lo es, se agrega uno antes de quitar nada, y el último párrafo nunca se quita, solo se vacía. [→ Contexto_Base_Web.md §PF615]
function _webManualVaciar_(body) {
  var n = body.getNumChildren();
  if (n === 0 || body.getChild(n - 1).getType() !== DocumentApp.ElementType.PARAGRAPH) body.appendParagraph('');
  for (var i = body.getNumChildren() - 2; i >= 0; i--) {
    var hijo = body.getChild(i);
    try {
      body.removeChild(hijo);
    } catch (eQuitar) {
      if (hijo.getType() === DocumentApp.ElementType.PARAGRAPH) hijo.asParagraph().clear();
      else throw eQuitar;
    }
  }
  var ultimo = body.getChild(0).asParagraph();
  ultimo.clear();
  ultimo.setHeading(DocumentApp.ParagraphHeading.NORMAL);
  ultimo.setBold(false);
  ultimo.setSpacingAfter(0);
  return ultimo;
}

// _webManualArmarDoc(body, admin, catalogo, version): arma TODO el manual de UN administrador: portada, «Tu cuenta» (sus cuentas por clan y sus permisos de hoy), las secciones comunes y las de cada permiso que tiene habilitado, en el orden de _webManualSecciones(). Los colores salen de WEB_MANUAL_COLOR, iguales para todos. Las secciones de función sin texto propio (un permiso nuevo) salen igual, con la etiqueta y descripción del catálogo. [→ Contexto_Base_Web.md §PF607, §PF620]
function _webManualArmarDoc(body, admin, catalogo, version) {
  var C = WEB_MANUAL_COLOR;
  var primero = _webManualVaciar_(body);
  // setText() devuelve null en Apps Script: no se encadena (PF615).
  primero.setText('Manual de la Web — Familia Terna');
  primero.setHeading(DocumentApp.ParagraphHeading.TITLE);
  primero.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  var tTitulo = primero.editAsText();
  tTitulo.setForegroundColor(C.titulo);
  tTitulo.setBold(true);
  var sub = body.appendParagraph('Manual de administración para: ' + admin.nombre);
  sub.setHeading(DocumentApp.ParagraphHeading.SUBTITLE);
  sub.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  var tSub = sub.editAsText();
  tSub.setForegroundColor(C.subtitulo);
  tSub.setBold(true);

  var ahora = Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy HH:mm');
  var pVersion = body.appendParagraph(version);
  _webManualTextoNormal_(pVersion);
  pVersion.setSpacingAfter(0);
  var corte = String(version).indexOf(':');
  if (corte > 0) {
    var tVersion = pVersion.editAsText();
    tVersion.setBold(0, corte, true); // solo «Versión del manual:» va en negrita
  }
  var pGenerado = body.appendParagraph('Generado el ' + ahora + ' (hora de Lima). Este manual se arma con tus permisos de ese momento y se vuelve a generar cuando cambian tus permisos o la web.');
  _webManualTextoNormal_(pGenerado);
  pGenerado.setSpacingAfter(8);

  // Tu cuenta: sus cuentas por clan y sus permisos de hoy.
  var etiquetas = [];
  for (var c = 0; c < catalogo.length; c++) {
    if (admin.funciones.indexOf(catalogo[c].id) !== -1) etiquetas.push(catalogo[c].etiqueta);
  }
  _webManualEncabezado_(body, 'Tu cuenta');
  var lineasCuentas = _webManualCuentasLineas_(admin);
  for (var l = 0; l < lineasCuentas.length; l++) {
    var vineta = body.appendListItem(lineasCuentas[l]);
    _webManualTextoNormal_(vineta);
    vineta.setGlyphType(DocumentApp.GlyphType.BULLET);
    vineta.setSpacingAfter(3);
    var corteClan = lineasCuentas[l].indexOf(' — '); // el nombre del clan va en negrita; las cuentas, normales
    if (corteClan > 0) {
      var tVineta = vineta.editAsText();
      tVineta.setBold(0, corteClan - 1, true);
    }
  }
  if (lineasCuentas.length) {
    var aire = body.appendParagraph('');
    aire.setSpacingAfter(4);
  }
  var clanes = String(admin.clanesAdmin || '').trim();
  var categorias = admin.categorias && admin.categorias.length ? admin.categorias.join(', ') : 'Sin restricción (ves todas las categorías).';
  _webManualEscribirBloques(body, [
    { t: 'caja', estilo: 'perfil', cabecera: ['Información del Perfil', 'Detalles Asignados'], filas: [
      ['Funciones habilitadas', etiquetas.length ? etiquetas.join(' • ') : 'Ninguna: puedes consultar la web, pero no usar las herramientas con permiso.'],
      ['Clanes bajo tu administración', clanes || 'Ninguno marcado: no podrás tomar decisiones sobre jugadores de ningún clan.'],
      ['Categorías disponibles', categorias]
    ] }
  ]);

  var secciones = _webManualSecciones();
  var conTexto = {};
  for (var s = 0; s < secciones.length; s++) {
    var sec = secciones[s];
    if (sec.permiso) {
      conTexto[sec.permiso] = true;
      if (admin.funciones.indexOf(sec.permiso) === -1) continue;
    }
    _webManualEncabezado_(body, sec.titulo);
    _webManualEscribirBloques(body, sec.bloques);
  }
  // Permiso del catálogo que todavía no tiene sección propia: sale con su descripción, para que el manual no lo omita.
  for (var f = 0; f < catalogo.length; f++) {
    if (conTexto[catalogo[f].id] || admin.funciones.indexOf(catalogo[f].id) === -1) continue;
    _webManualEncabezado_(body, catalogo[f].etiqueta);
    var pDesc = body.appendParagraph(catalogo[f].descripcion);
    _webManualTextoNormal_(pDesc);
    pDesc.setSpacingAfter(6);
  }
}

// _webManualGenerar(admin, catalogo, versionWeb, forzar): deja al día el Doc y el PDF del administrador en la carpeta de manuales (DRIVE_FOLDER_ID_MANUALES) y devuelve { nombre, docUrl, pdfUrl, pdfBase64, generado, version, reutilizado }. §PF613: la versión («web vNNN · edición xxxxxxxx») queda en la portada y en la descripción del PDF; si el PDF existente ya tiene esa descripción y está su Doc, no se regenera (salvo `forzar`). Lanza error si Drive falla; quien llama lo captura. [→ Contexto_Base_Web.md §PF607, §PF613]
function _webManualGenerar(admin, catalogo, versionWeb, forzar) {
  var carpeta = DriveApp.getFolderById(DRIVE_FOLDER_ID_MANUALES);
  var nombre = _webManualNombreArchivo(admin);
  var nombrePdf = nombre + '.pdf';
  var version = 'Versión del manual: web ' + (versionWeb || 'sin dato') + ' · edición ' + _webManualEdicion_(admin, catalogo, versionWeb);

  var docArchivo = _webManualArchivoVigente_(carpeta, nombre, MimeType.GOOGLE_DOCS);
  var pdfArchivo = _webManualArchivoVigente_(carpeta, nombrePdf, 'application/pdf');
  var reutilizado = !forzar && !!docArchivo && !!pdfArchivo && pdfArchivo.getDescription() === version;
  var pdfBlob, docId;

  if (reutilizado) {
    docId = docArchivo.getId();
    pdfBlob = pdfArchivo.getBlob();
  } else {
    var doc = docArchivo ? DocumentApp.openById(docArchivo.getId()) : null;
    var crearDoc = function () {
      var nuevo = DocumentApp.create(nombre);
      var archivoNuevo = DriveApp.getFileById(nuevo.getId());
      try {
        archivoNuevo.moveTo(carpeta);
      } catch (eMover) {
        carpeta.addFile(archivoNuevo);
        DriveApp.getRootFolder().removeFile(archivoNuevo);
      }
      return nuevo;
    };
    if (!doc) doc = crearDoc();
    try {
      _webManualArmarDoc(doc.getBody(), admin, catalogo, version);
    } catch (eArmar) {
      // Respaldo (PF615): si un Doc ya generado no se deja vaciar, se manda a la papelera y se arma uno nuevo; el manual es 100 % regenerable.
      if (!docArchivo) throw eArmar;
      Logger.log('[Manual] El Doc de ' + admin.id + ' no se pudo vaciar (' + eArmar.message + '); se crea uno nuevo.');
      try { doc.saveAndClose(); } catch (eCerrar) { /* ya cerrado */ }
      docArchivo.setTrashed(true);
      doc = crearDoc();
      _webManualArmarDoc(doc.getBody(), admin, catalogo, version);
    }
    doc.saveAndClose();

    docId = doc.getId();
    pdfBlob = DriveApp.getFileById(docId).getAs('application/pdf').setName(nombrePdf);
    var viejos = carpeta.getFilesByName(nombrePdf);
    while (viejos.hasNext()) viejos.next().setTrashed(true);
    pdfArchivo = carpeta.createFile(pdfBlob);
    pdfArchivo.setDescription(version); // al final: si algo falla antes, la próxima vez se regenera
  }

  return {
    nombre: nombrePdf,
    docUrl: 'https://docs.google.com/document/d/' + docId + '/edit',
    pdfUrl: pdfArchivo.getUrl(),
    pdfBase64: Utilities.base64Encode(pdfBlob.getBytes()),
    generado: Utilities.formatDate(pdfArchivo.getDateCreated(), 'America/Lima', 'dd/MM/yyyy HH:mm'),
    version: version,
    reutilizado: reutilizado
  };
}

// _webPermisosManual(token, datos): solo quien usa el panel de permisos; datos = { id } (el `id` de _webPermisosListar()); arma el manual de ese administrador con SUS permisos de hoy (releídos de la hoja), lo guarda como Doc y PDF en la carpeta de manuales y devuelve el PDF en base64 para verlo o descargarlo desde permisos.html (el existente si nada cambió, §PF613). Un freno de 60 s por administrador evita doble clic. No usa LockService (lo usan los procesos que escriben las hojas). [→ Contexto_Base_Web.md §PF607]
function _webPermisosManual(token, datos) {
  var acc = _webPermisosExigirAcceso(token);
  if (!acc.ok) return acc;
  var id = String((datos && datos.id) || '').trim();
  if (!id) return { ok: false, error: 'Falta indicar el administrador.' };

  var lista = _webPermisosListadoCompleto(soloDigitos(acc.admin.celular));
  if (!lista.ok) return lista;
  var admin = null;
  for (var i = 0; i < lista.admins.length; i++) {
    if (lista.admins[i].id === id) { admin = lista.admins[i]; break; }
  }
  if (!admin) return { ok: false, error: 'No se encontró a ese administrador.' };

  var cache = CacheService.getScriptCache();
  var claveFreno = 'manual_gen_' + id;
  try {
    if (cache.get(claveFreno)) return { ok: false, error: 'Ya se está generando el manual de este administrador. Espera un minuto y vuelve a intentar.' };
    cache.put(claveFreno, '1', WEB_MANUAL_FRENO_SEG);
  } catch (eCache) { /* sin caché se genera igual */ }

  try {
    var r = _webManualGenerar(admin, lista.funciones, _webManualVersionWeb_(), false);
    Logger.log('[Manual] ' + r.nombre + (r.reutilizado ? ' sin cambios: se entrega el existente' : ' generado') + ' (' + admin.funciones.length + ' función(es), pedido desde permisos.html).');
    return { ok: true, id: id, nombre: admin.nombre, archivo: r.nombre, docUrl: r.docUrl, pdfUrl: r.pdfUrl, pdfBase64: r.pdfBase64, generado: r.generado, version: r.version, reutilizado: r.reutilizado };
  } catch (e) {
    Logger.log('[Manual] Error generando el manual de ' + id + ': ' + e.message);
    return { ok: false, error: 'No se pudo generar el manual. Intenta de nuevo en unos minutos.' };
  } finally {
    try { cache.remove(claveFreno); } catch (eQuitar) { /* el freno vence solo */ }
  }
}

// generarManualesAdministradores(): MANUAL (se corre desde el editor, proyecto Base, archivo 37_Web_API.gs); regenera A LA FUERZA el Doc y el PDF de TODOS los administradores en la carpeta de manuales, hayan cambiado o no. Para el día a día está el activador (generarManualesAdministradoresProgramado()), que solo regenera lo que cambió. Se corta a los 270 s y avisa cuántos quedaron sin hacer. [→ Contexto_Base_Web.md §PF607]
function generarManualesAdministradores() {
  var inicio = Date.now();
  var lista = _webPermisosListadoCompleto('');
  if (!lista.ok) { Logger.log('[Manual] ' + lista.error); return; }
  var versionWeb = _webManualVersionWeb_();
  var hechos = 0;
  var fallos = 0;
  for (var i = 0; i < lista.admins.length; i++) {
    if (Date.now() - inicio > 270000) {
      Logger.log('[Manual] Se agotó el tiempo: ' + hechos + ' de ' + lista.admins.length + ' listos. Vuelve a correr la función o usa los botones de permisos.html para el resto.');
      return;
    }
    try {
      _webManualGenerar(lista.admins[i], lista.funciones, versionWeb, true);
      hechos++;
    } catch (e) {
      fallos++;
      Logger.log('[Manual] Falló ' + lista.admins[i].id + ': ' + e.message);
    }
  }
  Logger.log('[Manual] Terminado: ' + hechos + ' manual(es) generado(s)' + (fallos ? ', ' + fallos + ' con error' : '') + ' en ' + Math.round((Date.now() - inicio) / 1000) + ' s.');
}

// generarManualesAdministradoresProgramado(): la corre el ACTIVADOR diario (08_Activadores.gs, 15:00-15:59 Lima, después de runUpdateProgramado de las 12, que sincroniza Administradores, y de runSincronizarContactos de las 13). Solo regenera los manuales cuya versión cambió (web, permisos, clanes, categorías, nombre o texto del manual). [→ Contexto_Base_Web.md §PF613]
function generarManualesAdministradoresProgramado() {
  PropertiesService.getScriptProperties().deleteProperty(WEB_MANUAL_PROP_TURNOS);
  _borrarTriggersDeContinuacion('_continuarGenerarManualesProgramado');
  _webManualRondaProgramada_();
}

// _continuarGenerarManualesProgramado(): continuación del activador diario (espera a que termine una cadena, o sigue con los que faltaron por tiempo).
function _continuarGenerarManualesProgramado() {
  _borrarTriggersDeContinuacion('_continuarGenerarManualesProgramado');
  _webManualRondaProgramada_();
}

// _webManualRondaProgramada_(): una pasada. Si runUpdate o runAll están a medias espera 15 min (los permisos pueden estar por sincronizarse). Los ya al día se saltan, así que continuar es volver a recorrer la lista. Máximo WEB_MANUAL_TURNOS_MAX turnos por día. [→ Contexto_Base_Web.md §PF613]
function _webManualRondaProgramada_() {
  var inicio = Date.now();
  var props = PropertiesService.getScriptProperties();
  var turno = Number(props.getProperty(WEB_MANUAL_PROP_TURNOS) || 0) + 1;
  props.setProperty(WEB_MANUAL_PROP_TURNOS, String(turno));
  var quedanTurnos = turno < WEB_MANUAL_TURNOS_MAX;
  // §PF786: queda una sola continuación programada. La de respaldo se crea antes de generar, para que un corte de Google por tiempo máximo no deje la revisión sin seguir.
  var seguir = function (ms) {
    _borrarTriggersDeContinuacion('_continuarGenerarManualesProgramado');
    ScriptApp.newTrigger('_continuarGenerarManualesProgramado').timeBased().after(ms).create();
  };

  // A mitad de los turnos se deja de esperar: una cadena cortada que dejó su marca no puede bloquear los manuales para siempre.
  if ((props.getProperty('RUNUPDATE_PASO') !== null || props.getProperty('RUNALL_PASO') !== null) && turno <= WEB_MANUAL_TURNOS_MAX / 2) {
    Logger.log('[Manual] Hay una actualización a medias: se vuelve a intentar en ' + (WEB_MANUAL_ESPERA_CADENA_MS / 60000) + ' min.');
    seguir(WEB_MANUAL_ESPERA_CADENA_MS);
    return;
  }
  var lista = _webPermisosListadoCompleto('');
  if (!lista.ok) {
    Logger.log('[Manual] ' + lista.error);
    if (quedanTurnos) seguir(WEB_MANUAL_ESPERA_CADENA_MS);
    return;
  }
  if (quedanTurnos) seguir(8 * 60 * 1000); // respaldo: pasa el máximo de 6 min, así que nunca se cruza con esta ejecución
  var versionWeb = _webManualVersionWeb_();
  var nuevos = 0, iguales = 0, fallos = 0;
  for (var i = 0; i < lista.admins.length; i++) {
    if (Date.now() - inicio > 270000) {
      Logger.log('[Manual] Se agotó el tiempo: ' + nuevos + ' regenerado(s), faltan ' + (lista.admins.length - i) + ' por revisar' + (quedanTurnos ? '; sigue en 1 min.' : '; quedan para mañana.'));
      if (quedanTurnos) seguir(60 * 1000);
      return;
    }
    try {
      var tManual = Date.now();
      Logger.log('[Manual] ' + (i + 1) + ' de ' + lista.admins.length + ' (' + lista.admins[i].id + '), a los ' + Math.round((tManual - inicio) / 1000) + ' s.');
      if (_webManualGenerar(lista.admins[i], lista.funciones, versionWeb, false).reutilizado) iguales++; else nuevos++;
      Logger.log('[Manual] ' + lista.admins[i].id + ': listo en ' + Math.round((Date.now() - tManual) / 1000) + ' s.');
    } catch (e) {
      fallos++;
      Logger.log('[Manual] Falló ' + lista.admins[i].id + ': ' + e.message);
    }
  }
  props.deleteProperty(WEB_MANUAL_PROP_TURNOS);
  _borrarTriggersDeContinuacion('_continuarGenerarManualesProgramado'); // terminó: se quita el respaldo
  Logger.log('[Manual] Revisión terminada (web ' + (versionWeb || 'sin dato') + '): ' + nuevos + ' regenerado(s), ' + iguales + ' sin cambios' + (fallos ? ', ' + fallos + ' con error' : '') + '.');
}

// ----- Caché web y lectura del Directorio -----

// _webCacheado(key, ttlSeg, fn): FIX 30-ago-2026 (portal lento, cold-start de 1-3 s por llamada); envuelve funciones de solo lectura en CacheService.getScriptCache() por ttlSeg (60 s por defecto, igual que el sessionStorage de apiGet()); si CacheService falla (cuota, valor >100 KB, caché corrupta) ejecuta fn() sin caché sin romper el endpoint. [→ Contexto_Base_Web.md §37B038]
function _webCacheado(key, ttlSeg, fn) {
  var cache = CacheService.getScriptCache();
  try {
    var crudo = cache.get(key);
    if (crudo) return JSON.parse(crudo);
  } catch (e) {
    // Caché corrupta o no disponible: seguir sin caché. [→ Contexto_Base_Web.md §37B039]
  }

  var resultado = fn();

  try {
    cache.put(key, JSON.stringify(resultado), ttlSeg);
  } catch (e) {
    // Valor demasiado grande (>100 KB) o cuota excedida: el endpoint sigue, solo sin cachear. [→ Contexto_Base_Web.md §37B040]
  }

  return resultado;
}

// _webCacheGrandeGuardar_(): CacheService admite máximo 100 KB por valor y la salida de _getDatosDashboard() (historial completo de temporadas) lo supera con holgura, por eso _webCacheado() no sirve aquí: fallaba en silencio y no cacheaba nada. Estas dos… [→ Contexto_Base_Web.md §37B364]
function _webCacheGrandeGuardar_(key, obj, ttlSeg) {
  try {
    var json = JSON.stringify(obj);
    var gz   = Utilities.gzip(Utilities.newBlob(json, 'application/json', 'datos.json'));
    var b64  = Utilities.base64Encode(gz.getBytes());
    var TROZO = 90000;
    var n = Math.ceil(b64.length / TROZO);
    var trozos = {};
    for (var i = 0; i < n; i++) trozos[key + '_' + i] = b64.substr(i * TROZO, TROZO);
    var cache = CacheService.getScriptCache();
    cache.putAll(trozos, ttlSeg);
    cache.put(key + '_n', String(n), ttlSeg);
    _diagGuerraVivo_('[WebGuerraEnVivo] caché guardada: JSON ' + json.length + ' car. -> gzip+base64 ' + b64.length + ' car. en ' + n + ' trozo(s), ' + ttlSeg + ' s.');
    return true;
  } catch (e) {
    _diagGuerraVivo_('[WebGuerraEnVivo] no se pudo guardar en caché (el endpoint sigue funcionando): ' + e);
    return false;
  }
}

function _webCacheGrandeLeer_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var n = Number(cache.get(key + '_n'));
    if (!n || n < 1) return null;
    var claves = [];
    for (var i = 0; i < n; i++) claves.push(key + '_' + i);
    var got = cache.getAll(claves);
    var b64 = '';
    for (var j = 0; j < n; j++) {
      var parte = got[claves[j]];
      if (parte === null || parte === undefined) { _diagGuerraVivo_('[WebGuerraEnVivo] caché incompleta: falta el trozo ' + j + ' de ' + n); return null; } // trozo expirado o evicto: no usar
      b64 += parte;
    }
    var bytes = Utilities.base64Decode(b64);
    var json  = Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip', 'datos.gz')).getDataAsString('UTF-8');
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
}

// _webLeerDirectorioComoDC(): FIX 24-sep-2026; fuente única de filas de Directorio en formato DC (60 columnas) para la web: 1) hoja viva (+ Players + Links) vía _leerDirectorioFisicoComoDC(); 2) si falta, está vacía o lanza excepción (incluido _getSs()), Backup_Directorio.csv con _obtenerFilasConFallbackCSV(), reconstruyendo Vigencia/Fecha_ing con _parseSpanishDate(); no consulta Inactivos; devuelve {filas, origen: 'sheet'|'csv'|'vacio'}. [→ Contexto_Base_Web.md §37B050]
function _webLeerDirectorioComoDC(opciones) { // §PF651: 'opciones' pasa tal cual a _leerDirectorioFisicoComoDC()
  var ss = null;
  try {
    ss = _getSs();
    var shDir = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
    if (shDir && shDir.getLastRow() >= 2) {
      var vivas = _leerDirectorioFisicoComoDC(ss, opciones);
      if (vivas && vivas.length) return { filas: vivas, origen: 'sheet' };
    }
  } catch (eHoja) {
    Logger.log('[WebAPI] _webLeerDirectorioComoDC: la hoja Directorio falló (' + eHoja.message + '); se intenta Backup_Directorio.csv.');
  }

  // ss puede ser null si _getSs() falló: _obtenerFilasConFallbackCSV() lo tolera y sigue al CSV. [→ Contexto_Base_Web.md §37B051]
  var lecturaDir = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.DIRECTORIO, 'Backup_Directorio.csv', DIR_TOTAL_COLS);
  if (lecturaDir.origen !== 'csv') return { filas: [], origen: 'vacio' };

  return { filas: lecturaDir.filas.map(_webFilaCsvConFechas), origen: 'csv' };
}

// _webFilaCsvConFechas(fila): copia una fila de Backup_Directorio.csv/Backup_Inactivos.csv (DC) reconvirtiendo Vigencia y Fecha_ing a Date con _parseSpanishDate() (24-sep-2026); la usan Directorio e Inactivos. [→ Contexto_Base_Web.md §37B052]
function _webFilaCsvConFechas(fila) {
  var f = fila.slice();
  var vig = _parseSpanishDate(f[DC.VIGENCIA - 1]);
  if (vig instanceof Date && !isNaN(vig.getTime())) f[DC.VIGENCIA - 1] = vig;
  var fIng = _parseSpanishDate(f[DC.FECHA_ING - 1]);
  if (fIng instanceof Date && !isNaN(fIng.getTime())) f[DC.FECHA_ING - 1] = fIng;
  return f;
}

// _webBuscarFilaInactivosPorTag(tagNorm): NUEVO 24-sep-2026; busca un Tag en Inactivos y devuelve fila DC de 60 columnas o null; solo si no está en Directorio. 1) hoja Inactivos (29 col., IC) convertida con _reconstruirExistingDesdeInactivos() + 31 columnas extra, buscadas primero en Backup_Inactivos.csv (_extraColsInactivosDesdeCsv()) y, si el tag aún no está, en ClanSystem_Backup_InactivosExtra.json (_cargarExtraColsInactivos()); 2) si la hoja falla o está vacía, Backup_Inactivos.csv en DC (se indexa con DC.*, la hoja con IC.*, sin mezclar); si la hoja se leyó bien y el Tag no está, NO se consulta el CSV. [→ Contexto_Base_Web.md §37B053]
function _webBuscarFilaInactivosPorTag(tagNorm) {
  var ss = null;
  var hojaLeida = false;
  try {
    ss = _getSs();
    var shInact = ss.getSheetByName(CFG.SHEETS.INACTIVOS);
    if (shInact && shInact.getLastRow() >= 2) {
      var datos = shInact.getRange(2, 1, shInact.getLastRow() - 1, INACTIVOS_TOTAL_COLS).getValues();
      hojaLeida = true;
      for (var i = 0; i < datos.length; i++) {
        var tagFila = String(datos[i][IC.TAG - 1] || '').trim();
        if (!tagFila || cleanTag(tagFila) !== tagNorm) continue;
        var extra = null;
        try {
          extra = _extraColsInactivosDesdeCsv(tagNorm);
        } catch (eExtraCsv) {
          Logger.log('[WebAPI] _webBuscarFilaInactivosPorTag: Backup_Inactivos.csv falló para las columnas extra (' + eExtraCsv.message + '); se intenta el JSON.');
        }
        if (!extra) {
          try {
            var extraPorTag = _cargarExtraColsInactivos();
            extra = extraPorTag[tagFila] || extraPorTag['#' + tagNorm] || extraPorTag[tagNorm] || null;
          } catch (eExtra) {
            Logger.log('[WebAPI] _webBuscarFilaInactivosPorTag: no se pudo leer el snapshot de columnas extra (' + eExtra.message + '); la fila sale sin estadísticas.');
          }
        }
        return _reconstruirExistingDesdeInactivos(datos[i], extra);
      }
    }
  } catch (eHoja) {
    Logger.log('[WebAPI] _webBuscarFilaInactivosPorTag: la hoja Inactivos falló (' + eHoja.message + '); se intenta Backup_Inactivos.csv.');
    hojaLeida = false;
  }
  if (hojaLeida) return null;

  var lecturaInact = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.INACTIVOS, 'Backup_Inactivos.csv', DIR_TOTAL_COLS);
  if (lecturaInact.origen !== 'csv') return null;
  for (var j = 0; j < lecturaInact.filas.length; j++) {
    if (cleanTag(lecturaInact.filas[j][DC.TAG - 1]) === tagNorm) {
      Logger.log('[WebAPI] _webBuscarFilaInactivosPorTag: fila de ' + tagNorm + ' servida desde Backup_Inactivos.csv (Sheets no disponible).');
      return _webFilaCsvConFechas(lecturaInact.filas[j]);
    }
  }
  return null;
}

// _webBuscarFilaDirectorioPorTag(tagBuscado): normaliza el tag y busca primero en Directorio y luego en Inactivos; FIX 24-sep-2026: lee vía _webLeerDirectorioComoDC() (hoja, luego Backup_Directorio.csv, que puede estar algo desfasado) y busca también en Inactivos (devuelve el perfil con estado 'Inactivo'); devuelve fila DC o null. [→ Contexto_Base_Web.md §37B054]
function _webBuscarFilaDirectorioPorTag(tagBuscado) {
  var hallazgo = _webBuscarFilaDirectorioPorTagConOrigen(tagBuscado);
  return hallazgo ? hallazgo.fila : null;
}

// _webBuscarFilaDirectorioPorTagConOrigen(tagBuscado): NUEVO 28-sep-2026 (Fase 5b tanda A); misma búsqueda que la anterior (ahora un envoltorio) pero con origen: 'directorio' (incluye admins inactivos) o 'inactivos' (hoja o CSV); null si no está. [→ Contexto_Base_Web.md §37B055]
function _webBuscarFilaDirectorioPorTagConOrigen(tagBuscado) {
  var tagNorm = cleanTag(tagBuscado); // sin '#', mayúsculas — ver 04_Formato_Comun.gs
  if (!tagNorm) return null;
  var lectura = _webLeerDirectorioComoDC();
  var dataDir = lectura.filas;
  for (var i = 0; i < dataDir.length; i++) {
    if (cleanTag(dataDir[i][DC.TAG - 1]) === tagNorm) {
      if (lectura.origen === 'csv') Logger.log('[WebAPI] _webBuscarFilaDirectorioPorTag: fila de ' + tagNorm + ' servida desde Backup_Directorio.csv (Sheets no disponible).');
      return { fila: dataDir[i], origen: 'directorio' };
    }
  }
  var filaInactivos = _webBuscarFilaInactivosPorTag(tagNorm);
  return filaInactivos ? { fila: filaInactivos, origen: 'inactivos' } : null;
}

function _webOcultasIndice_() {
  if (_WEB_OCULTAS_IDX_) return _WEB_OCULTAS_IDX_;
  var idx = { dir: {}, inact: {}, inactLeida: false };
  var filas = _webLeerDirectorioComoDC().filas || [];
  for (var i = 0; i < filas.length; i++) {
    var t = cleanTag(filas[i][DC.TAG - 1]);
    if (t && !idx.dir.hasOwnProperty(t)) idx.dir[t] = String(filas[i][DC.ESTADO - 1] || '').trim().toLowerCase();
  }
  try {
    var shInact = _getSs().getSheetByName(CFG.SHEETS.INACTIVOS);
    if (shInact && shInact.getLastRow() >= 2) {
      var tags = shInact.getRange(2, IC.TAG, shInact.getLastRow() - 1, 1).getValues();
      for (var j = 0; j < tags.length; j++) {
        var ti = cleanTag(String(tags[j][0] || '').trim());
        if (ti) idx.inact[ti] = true;
      }
      idx.inactLeida = true;
    }
  } catch (eInact) { idx.inactLeida = false; }
  _WEB_OCULTAS_IDX_ = idx;
  return idx;
}

// _webCuentaOcultaParaVisitante(): NUEVO (28-sep-2026, Fase 5b tanda A3). true si el Tag es de una cuenta INACTIVA y quien pregunta NO es admin (opciones.esAdmin distinto de true). Mismo criterio exacto que _webPerfilJugador(): la cuenta está en la hoja Inactivos… [→ Contexto_Base_Web.md §37B278]
function _webCuentaOcultaParaVisitante(tagBuscado, opciones) {
  if (opciones && opciones.esAdmin === true) return false;
  // 17-oct-2026 (PF091, opción a): índice en memoria de Directorio e Inactivos, armado UNA vez por ejecución. Antes cada llamada leía la hoja
  // Directorio completa (y, si el tag no estaba, la de Inactivos) y _webHistorialTorneos()/_webTorneos() la llaman por cada participante de cada
  // torneo. Mismo resultado que la búsqueda de abajo; si el índice no se puede armar, se usa esa búsqueda como antes. [→ Contexto_Base_Web.md §PF091]
  try {
    var idxOc = _webOcultasIndice_();
    if (idxOc) {
      var tagOc = cleanTag(tagBuscado);
      if (!tagOc) return false;
      if (idxOc.dir.hasOwnProperty(tagOc)) return idxOc.dir[tagOc] === 'inactivo';
      if (idxOc.inactLeida) return idxOc.inact.hasOwnProperty(tagOc);
    }
  } catch (eIdxOc) {
    Logger.log('[WebAPI] _webCuentaOcultaParaVisitante: el índice falló (' + eIdxOc.message + '); se usa la búsqueda directa.');
  }
  try {
    var hallazgo = _webBuscarFilaDirectorioPorTagConOrigen(tagBuscado);
    if (!hallazgo || !hallazgo.fila) return false;
    return hallazgo.origen === 'inactivos'
      || String(hallazgo.fila[DC.ESTADO - 1] || '').trim().toLowerCase() === 'inactivo';
  } catch (eOculta) {
    Logger.log('[WebAPI] _webCuentaOcultaParaVisitante: la búsqueda falló (' + eOculta.message + '); se oculta por precaución.');
    return true;
  }
}

// _webApiGetRapido(path): FIX 09-sep-2026 ("pedir su perfil al endpoint players, que sí funciona"): la ruta armada era correcta (clash-royale-proxy-2eyr.onrender.com/players/%23<TAG>, probada a mano); el error "Unexpected token '<', "<!DOCTYPE"..." venía de que _apiGet() (09_API_ClashRoyale.gs) reintenta hasta 3 veces con espera creciente (API_GET_MAX_INTENTOS/API_GET_ESPERA_BASE_MS, 07_...gs: 3 s, luego 6 s), pensado para procesos batch; el proxy (plan gratuito de Render) se duerme tras ~15 min sin tráfico y puede tardar 30-60 s en despertar, así que la suma de intentos y esperas puede superar el límite de respuesta de la URL /exec de la Web App (más corto que la cuota de 6 min del script); Google corta la conexión y devuelve su propia página HTML de error (el try/catch de doGet(), 11_...gs, ni llega a correr); por eso este helper, usado SOLO por los 2 endpoints interactivos de esta sección (_webPerfilJugadorSinRegistro() y _webAdminVerificarTag()), hace UN solo intento, sin reintentos ni esperas: si el proxy está dormido falla rápido y el admin ve el mensaje de error normal. @param path (ej. '/players/%23ABCD1234'); @returns objeto JSON parseado o null ante cualquier error. [→ Contexto_Base_Web.md §37B134]
function _webApiGetRapido(path) {
  try {
    var resp = UrlFetchApp.fetch(CFG.API_BASE + path, {
      method: 'get',
      muteHttpExceptions: true,
      headers: { 'Accept': 'application/json' }
    });
    if (resp.getResponseCode() !== 200) return null;
    return JSON.parse(resp.getContentText());
  } catch (e) {
    Logger.log('[WebApiGetRapido] Falló ' + path + ': ' + e.message);
    return null;
  }
}

// _webUrlPerfilExterno(valorCelda, dominio, segmento): el campo de enlaces externos puede ser URL completa o solo el tag; mismo criterio que _respuestaInfoMi() (44_BotWhatsApp.gs). [→ Contexto_Base_Web.md §37B059]
function _webUrlPerfilExterno(valorCelda, dominio, segmento) {
  var v = String(valorCelda || '').trim();
  if (!v) return '';
  if (v.startsWith('http')) return v;
  return 'https://' + dominio + '/' + segmento + '/' + cleanTag(v);
}

// ----- Público: roster, clan, rankings, aniversarios, estadísticas e ingresos -----

// _webRoster(): miembros ACTIVOS agrupados por clan, vía _leerDirectorioFisicoComoDC() (misma fuente que el dashboard); sin celular, prefijo ni contacto (eso va por CONTACTOS_TOKEN); FIX 30-ago-2026: cacheada 60 s, la función original quedó como _webRosterCalcular() y _webRoster() es el wrapper que llama doGet. [→ Contexto_Base_Web.md §37B041]
function _webRoster() {
  return _webCacheado('web_roster_v1', 60, _webRosterCalcular);
}

function _webRosterCalcular() {
  // FIX 24-sep-2026: la lectura hoja-viva-o-Backup_Directorio.csv (con Vigencia/Fecha_ing como Date) pasó a _webLeerDirectorioComoDC(); mismo criterio que la búsqueda de perfil; comportamiento del roster sin cambios. [→ Contexto_Base_Web.md §37B042]
  var tMedRosterDir_ = _medidorEmpieza_('[Roster] _webRosterCalcular: _webLeerDirectorioComoDC (hoja viva o Backup_Directorio.csv)'); // §PF680: el 7-dic 00:08 pasaron 53 s sin una línea antes de leer Backup_Arena.csv
  var dataDir = _webLeerDirectorioComoDC().filas;
  _medidorTermina_('[Roster] _webRosterCalcular: _webLeerDirectorioComoDC', tMedRosterDir_, dataDir.length + ' fila(s)');
  var tMedRosterBucle_ = _medidorEmpieza_('[Roster] _webRosterCalcular: armar los miembros activos por clan'); // §PF680
  var porClan = {}; // nombreClan -> [{tag,nombre,rango,vGuerra,torneos}]
  var tagPorClanNombre = {}; // PF405: nombreClan -> Tag del clan (de la columna DC.CLAN_TAG de la primera fila con ese nombre)
  var arenaMemo = {};

  for (var i = 0; i < dataDir.length; i++) {
    var fila = dataDir[i];
    if (String(fila[DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
    var clanNombre = String(fila[DC.CLAN - 1] || 'Sin clan');
    if (!porClan[clanNombre]) { porClan[clanNombre] = []; tagPorClanNombre[clanNombre] = String(fila[DC.CLAN_TAG - 1] || ''); }
    var arenaKey = String(fila[DC.ARENA - 1]);
    if (!(arenaKey in arenaMemo)) arenaMemo[arenaKey] = _resolverArenaDesdeCatalogo(fila[DC.ARENA - 1]);
    porClan[clanNombre].push({
      tag:     String(fila[DC.TAG    - 1] || ''),
      nombre:  String(fila[DC.NOMBRE - 1] || ''),
      rango:   String(fila[DC.RANGO  - 1] || ''),
      vGuerra: Number(fila[DC.V_GUERRA - 1]) || 0,
      torneos: Number(fila[DC.TORNEOS  - 1]) || 0,
      // FIX 03-sep-2026: se expone Vigencia (DC.VIGENCIA) en webRoster, valor de celda tal cual (Date o ''); el frontend decide el formato. [→ Contexto_Base_Web.md §37B043]
      vigencia: fila[DC.VIGENCIA - 1] || '',
      // FIX 07-sep-2026: directorio.html pedía ranking en el clan, nivel (xp), nivel (cartas), antigüedad, copas y arena; se agregan con el mismo mapeo DC que _webPerfilExtendido(); fechaIngreso tal cual; ranking/copas en 0 si vacío (la tabla necesita valor consistente para ordenar). [→ Contexto_Base_Web.md §37B044]
      ranking:      Number(fila[DC.RANKING - 1]) || 0,
      nivelXp:      String(fila[DC.NIVEL   - 1] || ''),
      nivelCartas:  String(fila[DC.NIVEL2  - 1] || ''),
      copas:        Number(fila[DC.COPAS   - 1]) || 0,
      // FIX 27-sep-2026: la arena se resuelve con _resolverArenaDesdeCatalogo() (09_API_ClashRoyale.gs) contra Backup_Arena.csv: Nombre (español) si está, si no Name (inglés), si no el rawName; mismo criterio que _webPerfilExtendido(). [→ Contexto_Base_Web.md §37B045]
      arena:        arenaMemo[arenaKey],
      fechaIngreso: fila[DC.FECHA_ING - 1] || '',
      // FIX 09-sep-2026: 'Antigüedad' del Directorio es la antigüedad en el JUEGO en años (PC.ANTIGUEDAD de Players, badge YearsPlayed, vía DC.ANTIGUEDAD), no el tiempo en el clan; se manda tal cual ('' si la cuenta no se sincronizó). [→ Contexto_Base_Web.md §37B046]
      antiguedad:   fila[DC.ANTIGUEDAD - 1] === '' || fila[DC.ANTIGUEDAD - 1] === null || fila[DC.ANTIGUEDAD - 1] === undefined
                      ? ''
                      : Number(fila[DC.ANTIGUEDAD - 1]),
      // FIX 17-sep-2026: columna Perfil (íconos RoyaleAPI/CWStats) en directorio.html con _webUrlPerfilExterno() y los mismos campos royaleApi/cwStats que guerra.html; '' si la celda no tiene el link. [→ Contexto_Base_Web.md §37B047]
      royaleApi:    _webUrlPerfilExterno(fila[DC.ROYALE_API - 1], 'royaleapi.com', 'player'),
      cwStats:      _webUrlPerfilExterno(fila[DC.CW_STATS   - 1], 'cwstats.com',   'player')
    });
  }

  _medidorTermina_('[Roster] _webRosterCalcular: armar los miembros activos por clan', tMedRosterBucle_, Object.keys(porClan).length + ' clan(es)'); // §PF680
  // Orden: clanes por CFG.TERNA_TAGS y, dentro de cada clan, por nombre. [→ Contexto_Base_Web.md §37B048]
  var nombresOrdenados = Object.keys(porClan).sort(function (a, b) {
    var tagA = _getClanTagByName(a), tagB = _getClanTagByName(b);
    var oA = CFG.TERNA_TAGS.indexOf(tagA), oB = CFG.TERNA_TAGS.indexOf(tagB);
    if (oA === -1) oA = 999;
    if (oB === -1) oB = 999;
    if (oA !== oB) return oA - oB;
    return a.localeCompare(b);
  });

  // FIX 28-ago-2026: dentro de cada clan, primero por Rango (líder > colíder > veterano > miembro, CFG.RANGO_ORDEN) y luego por nombre. [→ Contexto_Base_Web.md §37B049]
  function _ordenRango(rango) {
    var key = String(rango || '').toLowerCase().replace('í', 'i').replace('é', 'e');
    return CFG.RANGO_ORDEN[key] || 4;
  }

  var resultado = nombresOrdenados.map(function (nombreClan) {
    var miembros = porClan[nombreClan].slice().sort(function (a, b) {
      var rA = _ordenRango(a.rango), rB = _ordenRango(b.rango);
      if (rA !== rB) return rA - rB;
      return String(a.nombre).localeCompare(String(b.nombre));
    });
    return { nombre: nombreClan, clanTag: tagPorClanNombre[nombreClan] || '', miembros: miembros };
  });

  return { clanes: resultado };
}

// _webClanInfo(): FASE 0 (24-ago-2026): index.html tenía las 4 tarjetas de clanes hardcodeadas; reutiliza la MISMA hoja Clan y el MISMO cálculo de mínimo de trofeos de guerra semanal (_getMinGClanMaps(), 10_ClanSheet.gs) que _respuestaInfoClanPorTag() (44_BotWhatsApp.gs), para que la web nunca muestre un número de clan distinto al del bot; IMPORTANTE: recorre CFG.TERNA_TAGS (no ordena por nombre) para respetar el orden de la columna Orden de la hoja Clan (Grupo Terna, Terna 2, Terna 3, Mini Ternas), nunca alfabético; solo devuelve los 4 clanes Terna públicos: el clan vetado (CFG.VETADO_TAG) queda fuera a propósito; FIX 30-ago-2026 (lentitud del portal): cacheada 60 s vía _webCacheado() (ver _webRoster()); la función original quedó renombrada _webClanInfoCalcular(). @returns {{clanes: Array<Object>}} [→ Contexto_Base_Web.md §37B140]
function _webClanInfo() {
  return _webCacheado('web_clan_info_v1', 60, _webClanInfoCalcular);
}

function _webClanInfoCalcular() {
  var ss = _getSs();
  // FASE 15-sep-2026 (fallback web->CSV): antes, si la hoja Clan no estaba disponible o vacía devolvía { clanes: [] }; ahora _obtenerFilasConFallbackCSV() (01_Config_Global.gs) redirige a Backup_Clan.csv, que tiene las columnas en el mismo orden que CC (syncClanCSV(), 05_Backup_CSV.gs) y ya trae las URLs REALES de RoyaleAPI/CWStats (usa _extraerValoresConLinksReales(), que lee RichText), por lo que el bloque getRichTextValues() de más abajo solo corre cuando el origen es la hoja viva. [→ Contexto_Base_Web.md §37B141]
  var lectura = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.CLAN, 'Backup_Clan.csv', CC.CONDICION);
  if (lectura.origen === 'vacio') return { clanes: [] };
  // TANDA 15 (21-sep-2026): con origen 'csv' los números llegan como texto con separador de miles (Trofeos, Requerimiento, Copas y Donaciones tienen formato '#,##0' y el CSV se arma con getDisplayValues()): se leen con _numDesdeCeldaCSV_() (01_Config_Global.gs), no con Number(). [→ Contexto_Base_Web.md §37B142]

  var dataClan = lectura.filas;
  var minGPorTag = _getMinGClanMaps().byTag;

  // FIX 01-sep-2026 ("las celdas no están vacías, tendría que generar algo como https://royaleapi.com/player/..."): CC.ROYALE_API y CC.CW_STATS son texto enriquecido (makeLink() en 01_Config_Global.gs, usada por updateClanSheet()) con texto visible "Link" y la URL real solo en el enlace; getValues() solo trae "Link", así que se leen aparte con getRichTextValues() + getLinkUrl() para las 4 filas de Clan (mismo patrón que _leerLinksRichTextPorTag() de 12_Players_Links.gs); FASE 15-sep-2026: esta relectura solo corre si el origen fue la hoja viva; si vino del CSV (ya con la URL real en texto plano) royaleApiRT/cwStatsRT quedan null y el || de abajo cae al valor de la celda. [→ Contexto_Base_Web.md §37B143]
  var royaleApiRT = null, cwStatsRT = null;
  if (lectura.origen === 'sheet') {
    var shClan = ss.getSheetByName(CFG.SHEETS.CLAN);
    royaleApiRT = shClan.getRange(2, CC.ROYALE_API, shClan.getLastRow() - 1, 1).getRichTextValues();
    cwStatsRT   = shClan.getRange(2, CC.CW_STATS,   shClan.getLastRow() - 1, 1).getRichTextValues();
  }

  var clanes = CFG.TERNA_TAGS.map(function (tagBuscado) {
    for (var i = 0; i < dataClan.length; i++) {
      if (String(dataClan[i][CC.CLAN_TAG - 1]) !== tagBuscado) continue;
      var fila = dataClan[i];
      var minG = minGPorTag[tagBuscado];
      if (minG === undefined) minG = CFG.MIN_G_DEFAULT;

      // Preferir la URL real del enlace; si la celda no tiene enlace (alguien tipeó el tag a mano sin makeLink()), cae al texto de la celda como respaldo. [→ Contexto_Base_Web.md §37B144]
      var royaleApi = (royaleApiRT && royaleApiRT[i][0] && royaleApiRT[i][0].getLinkUrl()) || String(fila[CC.ROYALE_API - 1] || '').trim();
      if (royaleApi && !royaleApi.startsWith('http')) {
        royaleApi = 'https://royaleapi.com/clan/' + cleanTag(royaleApi);
      }

      // FIX 28-ago-2026 (botones RoyaleAPI/CWStats + gráfico "Copas" en la página Clanes): CC.CW_STATS y CC.COPAS ya se leían dentro del rango (CC.CONDICION=23) pero nunca se devolvían; se agregan sin tocar nada más; cwStats sigue el criterio de royaleApi (URL completa o solo el tag del clan). [→ Contexto_Base_Web.md §37B145]
      var cwStats = (cwStatsRT && cwStatsRT[i][0] && cwStatsRT[i][0].getLinkUrl()) || String(fila[CC.CW_STATS - 1] || '').trim();
      if (cwStats && !cwStats.startsWith('http')) {
        cwStats = 'https://cwstats.com/clan/' + cleanTag(cwStats);
      }

      return {
        clanTag:      tagBuscado,
        nombre:       String(fila[CC.NOMBRE        - 1] || ''),
        lider:        String(fila[CC.LIDER         - 1] || ''),
        miembros:     Number(fila[CC.MIEMBROS      - 1]) || 0,
        trofeos:      _numDesdeCeldaCSV_(fila[CC.TROFEOS       - 1]) || 0, // TANDA 15: tolera "5,432" del respaldo CSV
        copas:        _numDesdeCeldaCSV_(fila[CC.COPAS         - 1]) || 0, // TANDA 15
        minGSemanal:  minG,
        liga:         String(fila[CC.LIGA          - 1] || ''),
        requerimiento:_numDesdeCeldaCSV_(fila[CC.REQUERIMIENTO - 1]) || 0, // TANDA 15
        donaciones:   _numDesdeCeldaCSV_(fila[CC.DONACIONES    - 1]) || 0, // TANDA 15
        tipo:         String(fila[CC.TIPO          - 1] || ''),
        pais:         String(fila[CC.PAIS          - 1] || ''),
        descripcion:  String(fila[CC.DESCRIPCION   - 1] || ''),
        // NUEVO 16-sep-2026 (ícono real del clan desde el badgeId de Supercell): CC.BADGE_ID guarda el número crudo de /clans/{tag} (updateClanSheet(), 10_ClanSheet.gs) y se reenvía sin transformar, como pide el docblock de iconoBadgeClanHtml() (common.js, frontend), que lo resuelve a un ícono en el momento. [→ Contexto_Base_Web.md §37B146]
        badgeId:      Number(fila[CC.BADGE_ID      - 1]) || 0,
        royaleApi:    royaleApi,
        cwStats:      cwStats,
        // 6-nov-2026 (§PF393): puesto del clan en los rankings semanales de Perú y globales (copas y guerra); null si no figura en ninguno y entonces clan.html oculta la sección. [→ Contexto_Base_Web.md §PF393]
        ranking:      _rankingsDeClanSeguro_(tagBuscado)
      };
    }
    // Clan de CFG.TERNA_TAGS sin fila todavía en la hoja Clan (recién agregado, esperando la próxima updateClanSheet()): se devuelve un placeholder mínimo en vez de omitirlo, para que el frontend pinte la tarjeta (con guiones) en su posición. [→ Contexto_Base_Web.md §37B147]
    return { clanTag: tagBuscado, nombre: '', lider: '', miembros: 0, trofeos: 0, copas: 0,
             minGSemanal: CFG.MIN_G_DEFAULT, liga: '', requerimiento: 0,
             donaciones: 0, tipo: '', pais: '', descripcion: '', badgeId: 0, royaleApi: '', cwStats: '', ranking: null };
  });

  return { clanes: clanes };
}

/** _rankingsDeClanSeguro_(tag) (§PF393): _rankingsDeClan_() que nunca lanza error; si el índice de rankings no se puede leer devuelve null y la ficha sigue sin esa sección. */
function _rankingsDeClanSeguro_(tag) {
  try {
    return _rankingsDeClan_(tag);
  } catch (e) {
    Logger.log('[WebAPI] _rankingsDeClan_ falló para ' + tag + ': ' + e.message);
    return null;
  }
}

// _webRankings(): FASE 10 (30-ago-2026, sección pública "Rankings"): top 10 de cuatro métricas ya calculadas en el Directorio, solo miembros con Estado = 'Activo' (misma fuente y criterio que _webRoster()): donadores (DC.DON_D, donaciones realizadas), racha (DC.RACHA, racha de guerra), torneos (DC.TORNEOS, el mismo campo que exponen _webRoster()/_webPerfilJugador()) y victorias3c (DC.VICTORIAS_3C, victorias con 3 coronas); cada lista excluye valores en 0/vacío (un top no debe mostrar ceros) y se recorta a 10; lectura pública con el mismo WEB_MEMBER_TOKEN de solo lectura que webRoster. @returns {{donadores, racha, torneos, victorias3c: Array<{tag,nombre,clan,valor}>}} [→ Contexto_Base_Web.md §37B165]
function _webRankings() {
  // FIX 24-sep-2026 (auditoría "fallback web->CSV, funciones web"): antes usaba _leerDirectorioFisicoComoDC(ss) directo, que no tiene fallback propio (devuelve [] en silencio si Directorio no está disponible); ahora usa _webLeerDirectorioComoDC() (más abajo en este archivo), que cae a Backup_Directorio.csv si la hoja falta, está vacía o falla, igual que _webRoster(). [→ Contexto_Base_Web.md §37B166]
  var dataDir = _webLeerDirectorioComoDC().filas;

  var activos = [];
  for (var i = 0; i < dataDir.length; i++) {
    var fila = dataDir[i];
    if (String(fila[DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
    activos.push({
      tag:     String(fila[DC.TAG    - 1] || ''),
      nombre:  String(fila[DC.NOMBRE - 1] || ''),
      clan:    String(fila[DC.CLAN   - 1] || ''),
      clanTag: String(fila[DC.CLAN_TAG - 1] || ''), // PF405
      donD:    Number(fila[DC.DON_D  - 1]) || 0,
      racha:   Number(fila[DC.RACHA  - 1]) || 0,
      torneos: Number(fila[DC.TORNEOS - 1]) || 0,
      v3c:     Number(fila[DC.VICTORIAS_3C - 1]) || 0
    });
  }

  function _webRankingsTopPor(campo) {
    return activos
      .filter(function (m) { return m[campo] > 0; })
      .sort(function (a, b) { return b[campo] - a[campo]; })
      .slice(0, 10)
      .map(function (m) { return { tag: m.tag, nombre: m.nombre, clan: m.clan, clanTag: m.clanTag, valor: m[campo] }; });
  }

  return {
    donadores:   _webRankingsTopPor('donD'),
    racha:       _webRankingsTopPor('racha'),
    torneos:     _webRankingsTopPor('torneos'),
    victorias3c: _webRankingsTopPor('v3c')
  };
}

// _webAniversarios(): FASE 10 (30-ago-2026, "Aniversarios en la Familia"): para cada miembro Activo con Fecha_Ing válida (la misma columna de _webIngresosRecientes()) calcula los días desde su ingreso y su PRÓXIMO hito en múltiplos de ~6 meses (182 días: 182, 364, 546...); si cae dentro de los próximos 14 días entra en la lista (sección rotativa "Próximos aniversarios" en Inicio/Comunidad); 182 días ≈ 6 meses es una aproximación deliberada (evita aritmética de meses calendario con casos límite de fin de mes) y hitoMeses es solo para mostrar ("6 meses", "1 año"...); lectura pública con el mismo WEB_MEMBER_TOKEN de solo lectura que webRoster; FIX 30-ago-2026 (lentitud del portal): cacheada 60 s vía _webCacheado() (ver _webRoster()); la función original quedó renombrada _webAniversariosCalcular(). @returns {{aniversarios: Array<{tag,nombre,clan,fechaIngTxt,hitoMeses,diasFaltantes}>}} [→ Contexto_Base_Web.md §37B167]
function _webAniversarios() {
  return _webCacheado('web_aniversarios_v1', 60, _webAniversariosCalcular);
}

function _webAniversariosCalcular() {
  // FIX 24-sep-2026 (auditoría "fallback web->CSV, funciones web"): mismo cambio que _webRankings(); _leerDirectorioFisicoComoDC(ss) directo no tiene fallback propio. [→ Contexto_Base_Web.md §37B168]
  var dataDir = _webLeerDirectorioComoDC().filas;
  var tz = Session.getScriptTimeZone() || 'America/Lima';
  var hoy = new Date();
  var MS_DIA = 86400000;
  var PACK_DIAS = 182; // ~6 meses

  var aniversarios = [];
  for (var i = 0; i < dataDir.length; i++) {
    var fila = dataDir[i];
    if (String(fila[DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
    var fechaIng = fila[DC.FECHA_ING - 1];
    if (!(fechaIng instanceof Date) || isNaN(fechaIng.getTime())) continue;

    var diasTranscurridos = Math.floor((hoy - fechaIng) / MS_DIA);
    if (diasTranscurridos < PACK_DIAS) continue; // todavía no llega a su primer hito

    var proximoHito = (Math.floor(diasTranscurridos / PACK_DIAS) + 1) * PACK_DIAS;
    var diasFaltantes = proximoHito - diasTranscurridos;
    if (diasFaltantes > 14) continue;

    aniversarios.push({
      tag:           String(fila[DC.TAG    - 1] || ''),
      nombre:        String(fila[DC.NOMBRE - 1] || ''),
      clan:          String(fila[DC.CLAN   - 1] || ''),
      clanTag:       String(fila[DC.CLAN_TAG - 1] || ''), // PF405
      fechaIngTxt:   Utilities.formatDate(fechaIng, tz, 'dd/MM/yyyy'),
      hitoMeses:     (proximoHito / PACK_DIAS) * 6,
      diasFaltantes: diasFaltantes
    });
  }

  aniversarios.sort(function (a, b) { return a.diasFaltantes - b.diasFaltantes; });

  return { aniversarios: aniversarios };
}

// _webEstadisticasCartas(): FASE 10 (30-ago-2026); Top 10 de cartas más usadas en el mazo actual de la Familia, a partir de Backup_Cards_2.csv (Currentdeck 'Sí') y Backup_Cards.csv; depende de PLAYERS_API_ENABLED: sin datos devuelve top10: [] y jugadoresConDatos: 0, que NO es un error y el frontend debe mostrar como estado vacío; solo cuenta Tags hoy Activos en Directorio; lectura pública con WEB_MEMBER_TOKEN; expone rarity, tipo, hasHero/heroIcon y hasEvolution/evolutionIcon (FIX 04-sep-2026); 'name' lee Nombre (español) y cae a Name y a 'Carta <ID>' (CORRECCIÓN 05-sep-2026); los índices de columna ya reflejan los corrimientos por las columnas Nombre y Tipo. @returns {{top10, jugadoresConDatos}} [→ Contexto_Base_Web.md §37B181]
function _webEstadisticasCartas() {
  // FIX 24-sep-2026 (auditoría fallback web->CSV): Directorio se lee con _webLeerDirectorioComoDC() (cae a Backup_Directorio.csv), mismo cambio que _webRankings(). [→ Contexto_Base_Web.md §37B182]
  var dataDir = _webLeerDirectorioComoDC().filas;
  var tagsActivos = {};
  for (var i = 0; i < dataDir.length; i++) {
    if (String(dataDir[i][DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
    var t = cleanTag(dataDir[i][DC.TAG - 1]);
    if (t) tagsActivos[t] = true;
  }

  var cards2 = _leerCards2CSV(); // headers: N°,Tag,ID,Level,EvolutionLevel,Currentdeck,Count
  if (!cards2.rows.length) return { top10: [], jugadoresConDatos: 0 };

  var conteoPorId = {};
  var tagsConDatos = {};
  for (var r = 0; r < cards2.rows.length; r++) {
    var row = cards2.rows[r];
    var tagFila = cleanTag(row[1]);
    if (!tagFila || !tagsActivos[tagFila]) continue;
    tagsConDatos[tagFila] = true;
    var enDeck = String(row[5] || '').trim();
    if (enDeck !== 'Sí') continue;
    var idCarta = String(row[2] || '').trim();
    if (!idCarta) continue;
    // FIX 24-sep-2026 (cartas de torre en Backup_Cards_2.csv): la tropa de torre equipada no cuenta en este Top 10 (_esCartaTorre(), 31_Cards_Mazos.gs). [→ Contexto_Base_Web.md §37B183]
    if (_esCartaTorre(idCarta)) continue;
    conteoPorId[idCarta] = (conteoPorId[idCarta] || 0) + 1;
  }

  var idsTop = Object.keys(conteoPorId)
    .sort(function (a, b) { return conteoPorId[b] - conteoPorId[a]; })
    .slice(0, 10);

  if (!idsTop.length) return { top10: [], jugadoresConDatos: Object.keys(tagsConDatos).length };

  // Catálogo ID -> nombre/rareza/coste/ícono solo para los IDs que se muestran; FIX 04-sep-2026: el ícono sale de la columna Carta de Backup_Cards.csv (iconUrls.medium de Supercell), no de URLs de terceros. [→ Contexto_Base_Web.md §37B184]
  // headers de Backup_Cards.csv (columnas 1 a 11, de N° a Evolución). [→ Contexto_Base_Web.md §37B185]
  var cards1 = _leerCardsCSV();
  var infoPorId = {};
  for (var c = 0; c < cards1.rows.length; c++) {
    var idCat = String(cards1.rows[c][1] || '').trim();
    if (idsTop.indexOf(idCat) === -1) continue;
    infoPorId[idCat] = {
      name:          String(cards1.rows[c][3] || cards1.rows[c][2] || ('Carta ' + idCat)),
      rarity:        String(cards1.rows[c][6] || ''),
      tipo:          String(cards1.rows[c][7] || ''), // Tropa/Hechizo/Estructura (columna manual del usuario)
      elixirCost:    cards1.rows[c][8] !== '' ? Number(cards1.rows[c][8]) : null,
      icon:          String(cards1.rows[c][9] || ''),
      heroIcon:      String(cards1.rows[c][10] || ''),
      evolutionIcon: String(cards1.rows[c][11] || '')
    };
  }

  var top10 = idsTop.map(function (id) {
    var info = infoPorId[id] || { name: 'Carta ' + id, rarity: '', tipo: '', elixirCost: null, icon: '', heroIcon: '', evolutionIcon: '' };
    return {
      id:             id,
      name:           info.name,
      rarity:         info.rarity,
      tipo:           info.tipo,
      elixirCost:     info.elixirCost,
      icon:           info.icon,
      hasHero:        !!info.heroIcon,
      heroIcon:       info.heroIcon || null,
      hasEvolution:   !!info.evolutionIcon,
      evolutionIcon:  info.evolutionIcon || null,
      usos:           conteoPorId[id]
    };
  });

  return { top10: top10, jugadoresConDatos: Object.keys(tagsConDatos).length };
}

// _webAscensosRecientes(): FASE 8 (30-ago-2026, pedido del usuario — sección pública de reconocimiento en Inicio/Comunidad). Lee la hoja Historial_A/D (CFG.SHEETS.ASCENSOS, ver updateAscensosSheet()/ASC en 13_Inactivos_Vetados.gs) y devuelve SOLO los… [→ Contexto_Base_Web.md §37B295]
function _webAscensosRecientes() {
  var ss = _getSs();
  // FASE (15-sep-2026, pedido del usuario -- fallback web->CSV, continuación de las funciones de Torneos más arriba en este archivo): Ascensos ya no se lee con shAsc.getRange() directo -- se usa _obtenerFilasConFallbackCSV()… [→ Contexto_Base_Web.md §37B296]
  var lecturaAsc = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.ASCENSOS, 'Backup_Historial_A-D.csv', ASCENSOS_COLS_SIN_PAR);
  if (lecturaAsc.origen === 'vacio') return { ascensos: [] };

  var dataAsc = lecturaAsc.filas;
  if (lecturaAsc.origen === 'csv') {
    // Igual que con T_Lista/T_Asistencia: el CSV guarda Fecha como texto canónico, no como objeto Date -- hay que reconstruirla antes del ordenamiento/formato de más abajo. [→ Contexto_Base_Web.md §37B297]
    dataAsc = dataAsc.map(function (f) {
      var nueva = f.slice();
      var fechaObj = _parseSpanishDate(nueva[ASC.FECHA - 1]);
      if (fechaObj instanceof Date && !isNaN(fechaObj.getTime())) nueva[ASC.FECHA - 1] = fechaObj;
      return nueva;
    });
  }

  // Tags de administradores VIGENTES (hoja Administradores) — cualquier ascenso/descenso de una de estas cuentas queda fuera del listado público, en cualquier fecha. FIX (24-sep-2026, pedido usuario -- AVISO 6, auditoría): esta… [→ Contexto_Base_Web.md §37B298]
  var tagsAdmin = {};
  var lecturaAdm = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.ADMINISTRADORES, 'Backup_Administradores.csv', ADMINISTRADORES_TOTAL_COLS);
  var dataAdmTags = lecturaAdm.filas;
  for (var a = 0; a < dataAdmTags.length; a++) {
    var tagAdm = cleanTag(dataAdmTags[a][AC.TAG - 1]);
    if (tagAdm) tagsAdmin[tagAdm] = true;
  }

  // Tags con Estado = 'Activo' VIGENTE en el Directorio (misma fuente y mismo criterio que usa _webRoster()) — ver FIX en el docblock: el Estado guardado en cada fila de Historial_A/D es el de ESE momento, no sirve para decidir si la… [→ Contexto_Base_Web.md §37B299]
  var tagsActivos = {};
  var dataDirAsc = _webLeerDirectorioComoDC().filas;
  for (var d = 0; d < dataDirAsc.length; d++) {
    if (String(dataDirAsc[d][DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
    var tagDirAsc = cleanTag(dataDirAsc[d][DC.TAG - 1]);
    if (tagDirAsc) tagsActivos[tagDirAsc] = true;
  }

  var tz = Session.getScriptTimeZone() || 'America/Lima';

  var ascensos = dataAsc
    .filter(function (f) {
      if (String(f[ASC.TIPO - 1] || '').trim() !== 'Ascenso') return false; // nunca degradaciones
      var tagNorm = cleanTag(f[ASC.TAG - 1]);
      if (tagNorm && tagsAdmin[tagNorm]) return false; // nunca cambios de rango de admins
      if (!tagNorm || !tagsActivos[tagNorm]) return false; // solo cuentas HOY activas
      return true;
    })
    .map(function (f) {
      var fechaCelda = f[ASC.FECHA - 1];
      var fechaOk = fechaCelda instanceof Date && !isNaN(fechaCelda.getTime());
      return {
        tag:           String(f[ASC.TAG - 1] || ''),
        nombre:        String(f[ASC.NOMBRE - 1] || ''),
        clan:          String(f[ASC.CLAN - 1] || ''),
        clanTag:       String(f[ASC.CLAN_TAG - 1] || ''), // PF405
        rangoAnterior: String(f[ASC.RANGO - 1] || ''),
        rangoNuevo:    String(f[ASC.RANGO_2 - 1] || ''),
        fecha:         fechaOk ? fechaCelda.toISOString() : null,
        fechaTxt:      fechaOk ? Utilities.formatDate(fechaCelda, tz, 'dd/MM/yyyy') : '',
        _fechaOrden:   fechaOk ? fechaCelda.getTime() : 0
      };
    })
    .sort(function (a, b) { return b._fechaOrden - a._fechaOrden; })
    .map(function (r) { delete r._fechaOrden; return r; })
    .slice(0, 20); // últimos 20 ascensos — suficiente para una sección "recientes" sin sobrecargar

  return { ascensos: ascensos };
}

// _webIngresosRecientes(): FASE 6 (28-ago-2026, pedido del usuario): index.html reemplaza la sección "Torneos" por "Ingresos recientes" — lista pública de miembros que CALIFICAN COMO NUEVOS ahora mismo. No se reinventa ningún criterio de "reciente": se lee… [→ Contexto_Base_Web.md §37B255]
function _webIngresosRecientes(opciones) {
  // CAMBIO (28-sep-2026, Fase 5b tanda B, decisión del usuario: el aviso de clan rival es solo para admins): la caché de 60 s es UNA sola para todos y guarda la respuesta COMPLETA (con esRivalTemporada/clanRivalDetectado). Por eso el… [→ Contexto_Base_Web.md §37B256]
  var completa = _webCacheado('web_ingresos_recientes_v1', 60, _webIngresosRecientesCalcular);
  if (opciones && opciones.esAdmin === true) return completa;
  var copia = {};
  Object.keys(completa || {}).forEach(function (k) { copia[k] = completa[k]; });
  copia.ingresos = ((completa && completa.ingresos) || []).map(function (ing) {
    var limpio = {};
    Object.keys(ing).forEach(function (k) {
      if (k !== 'esRivalTemporada' && k !== 'clanRivalDetectado' && k !== 'clanesRivalesDetectados' && k !== 'esCuentaAdmin' && k !== 'tieneWsp') limpio[k] = ing[k];
    });
    return limpio;
  });
  return copia;
}

function _webIngresosRecientesCalcular() {
  var lista = _construirIngresosRecientesUnificado();
  _adjuntarHistorialGuerraAIngresos_(lista); // §PF590 (28-nov-2026): historial diario de Guerra de cada ingreso, para el promedio general de directorio.html; desde el 9-dic-2026 también marca ing.reingreso.guerra
  _adjuntarSalidasHistorialISAIngresos_(lista); // 9-dic-2026: ing.reingreso.historial (salidas y reingresos de Historial_I/S) para el aviso de reingreso de las tarjetas
  return { ingresos: lista, semanasGuerra: lista.semanasGuerra || [], guerraCongelada: !!lista.guerraCongelada };
}

// _webDiasOpcionalesIngresoGuerra_(clanNombre, ref, memo): PF225 caso (b) de P18 (31-oct-2026, la usuaria dijo «sí»): los días de la semana en que el clan ya había cruzado la meta (atacar era opcional), para que la pastilla «Ocultar sin pendientes» de «Ingresos recientes» no cuente como pendiente a quien no atacó ese día. Devuelve 4 booleanos [jueves, viernes, sábado, domingo]; jueves siempre false. Mismo criterio que `opcional` de _webCompararJugadores() y `metaCruzada` de 'Guerra de hoy' (38_Web_Endpoints.gs): viernes a domingo (pIdx % 7 > 3), no coliseo, y _cruceMetaDesdeGuerraLogs_() === true. `ref` = refGuerraIR (el día que muestra la cuadrícula; en lunes a miércoles es el último domingo jugado). Ante cualquier duda devuelve todo false (lado conservador: no oculta a nadie). `memo` guarda el resultado por clan dentro de una misma corrida. [→ Contexto_Base_Web.md §PF225]
function _webDiasOpcionalesIngresoGuerra_(clanNombre, ref, memo) {
  var res = [false, false, false, false];
  try {
    var clave = String(clanNombre || '');
    if (!clave || !ref) return res;
    if (memo && memo.hasOwnProperty(clave)) return memo[clave];
    var pRef = Number(ref.periodIndex);
    if (isFinite(pRef)) {
      var offRef = (pRef % 7) - 3; // 0=jueves ... 3=domingo
      for (var d = 1; d <= offRef && d <= 3; d++) {
        var pIdx = pRef - offRef + d;
        if (_pIdxPuedeSerDiaOpcional_(pIdx) && !_esPeriodoDeColiseo_(ref.temporada, pIdx) && // PF599: solo el domingo
            _cruceMetaDesdeGuerraLogs_(clave, pIdx, ref.temporada) === true) res[d] = true;
      }
    }
    if (memo) memo[clave] = res;
  } catch (eOpcIR) { /* sin marca: lado conservador */ }
  return res;
}

// _webUltimaGuerraPreviaDesdeFilas_(filas, temporadaActual): PF125 (03-nov-2026, pedido de la usuaria: «¿se puede precachear la última semana de guerra de la temporada anterior? para que no demore consultando»); de un conjunto de filas de Guerra (formato de la hoja, GUERRA_TOTAL_COLS) halla la última guerra de las temporadas ANTERIORES a temporadaActual (el día de guerra con mayor temporada y periodIndex) y devuelve una instantánea compacta con solo los días de guerra (jueves a domingo) de esa semana y solo las columnas que usa «Ingresos recientes»: [periodIndex, Tag, AtaquesHoy, AtaquesSem, Barcos, Fame]; null si no hay ninguna. [→ Contexto_Base_Web.md §PF125]
function _webUltimaGuerraPreviaDesdeFilas_(filas, temporadaActual) {
  var tAct = Number(temporadaActual) || 0;
  var mejorT = -1, mejorP = -1, mejorSem = 1;
  for (var i = 0; i < filas.length; i++) {
    var p = Number(filas[i][GC.PERIOD_IDX - 1]);
    if (!p || !esDiaGuerraIdx(p)) continue;
    var t = Number(filas[i][GC.TEMPORADA - 1]) || 0;
    if (!t || t >= tAct) continue;
    if (t > mejorT || (t === mejorT && p > mejorP)) {
      mejorT = t; mejorP = p; mejorSem = Number(filas[i][GC.SEMANA - 1]) || 1;
    }
  }
  if (mejorT < 0) return null;
  var compactas = [];
  for (var j = 0; j < filas.length; j++) {
    var f = filas[j];
    if ((Number(f[GC.TEMPORADA - 1]) || 0) !== mejorT) continue;
    if ((Number(f[GC.SEMANA - 1]) || 1) !== mejorSem) continue;
    var pj = Number(f[GC.PERIOD_IDX - 1]);
    if (!pj || !esDiaGuerraIdx(pj)) continue;
    compactas.push([
      pj,
      String(f[GC.TAG - 1] || ''),
      Number(f[GC.ATAQUES_HOY - 1]) || 0,
      Number(f[GC.ATAQUES_SEM - 1]) || 0,
      Number(f[GC.BARCOS - 1]) || 0,
      Number(f[GC.FAME - 1]) || 0
    ]);
  }
  return { v: 1, paraTemporada: String(tAct), temporada: String(mejorT), semana: mejorSem, periodIndex: mejorP, filas: compactas };
}

// _webUltimaGuerraPreviaExpandir_(snap): PF125; devuelve las filas de la instantánea en formato de la hoja Guerra (GUERRA_TOTAL_COLS columnas, las no usadas vacías) para que los bucles de _construirIngresosRecientesUnificado() las lean con los mismos índices GC. [→ Contexto_Base_Web.md §PF125]
function _webUltimaGuerraPreviaExpandir_(snap) {
  return snap.filas.map(function (c) {
    var fila = [];
    for (var k = 0; k < GUERRA_TOTAL_COLS; k++) fila.push('');
    fila[GC.TEMPORADA   - 1] = snap.temporada;
    fila[GC.SEMANA      - 1] = snap.semana;
    fila[GC.PERIOD_IDX  - 1] = c[0];
    fila[GC.TAG         - 1] = c[1];
    fila[GC.ATAQUES_HOY - 1] = c[2];
    fila[GC.ATAQUES_SEM - 1] = c[3];
    fila[GC.BARCOS      - 1] = c[4];
    fila[GC.FAME        - 1] = c[5];
    return fila;
  });
}

// _webUltimaGuerraPreviaGuardar_(snap): PF125; guarda la instantánea comprimida (gzip + base64) en Script Properties con la hora; devuelve true si se guardó. Nunca lanza: si no cabe (~9 KB por propiedad) o falla, el endpoint sigue funcionando y solo pierde la ganancia de velocidad. [→ Contexto_Base_Web.md §PF125]
function _webUltimaGuerraPreviaGuardar_(snap) {
  try {
    var json = JSON.stringify({ guardadoEn: Date.now(), snap: snap });
    var gz   = Utilities.gzip(Utilities.newBlob(json, 'application/json', 'ultima_guerra.json'));
    var b64  = Utilities.base64Encode(gz.getBytes());
    if (b64.length > 8500) {
      Logger.log('[UltimaGuerraPrevia] la instantánea comprimida pesa ' + b64.length + ' car. y no cabe en una propiedad (máx. ~9000); no se guarda.');
      return false;
    }
    PropertiesService.getScriptProperties().setProperty(WEB_ULTIMA_GUERRA_PREVIA_PROP, b64);
    Logger.log('[UltimaGuerraPrevia] guardada: T' + snap.temporada + ' semana ' + snap.semana + ', ' + snap.filas.length + ' fila(s), ' + b64.length + ' car. comprimidos.');
    return true;
  } catch (eGuardarUG) {
    Logger.log('[UltimaGuerraPrevia] no se pudo guardar la instantánea: ' + eGuardarUG);
    return false;
  }
}

// _webUltimaGuerraPreviaInvalidar_(): PF125; borra la instantánea guardada para que la siguiente carga de «Ingresos recientes» la recalcule desde Backup_Guerra.csv. La llama _aplicarCorreccionesGuerra() (18_CorreccionGuerra.gs) al terminar, para que una corrección se vea de inmediato; nunca lanza. [→ Contexto_Base_Web.md §PF125]
function _webUltimaGuerraPreviaInvalidar_() {
  try {
    PropertiesService.getScriptProperties().deleteProperty(WEB_ULTIMA_GUERRA_PREVIA_PROP);
  } catch (eInvalidarUG) { /* sin instantánea que borrar */ }
}

// _webUltimaGuerraPreviaFilas_(ctx): PF125; filas (formato de la hoja Guerra) de la última guerra de la temporada anterior, para el congelado de lunes a miércoles de «Ingresos recientes». 1) Instantánea guardada, si es de esta temporada vigente (paraTemporada) y tiene menos de 10 min: lectura de milisegundos. 2) Si no, se arma desde Backup_Guerra.csv (≈4 MB, lo lento) y se guarda para las siguientes. La instantánea también la deja lista _purgarTemporadasAnterioresGuerra() (17_GuerraSheet.gs) en el cambio de temporada, con lo que ni la primera carga lee el CSV. Devuelve [] si no hay ninguna guerra previa. [→ Contexto_Base_Web.md §PF125]
function _webUltimaGuerraPreviaFilas_(ctx) {
  var snap = null;
  try {
    var b64 = PropertiesService.getScriptProperties().getProperty(WEB_ULTIMA_GUERRA_PREVIA_PROP);
    if (b64) {
      var json = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip', 'ultima_guerra.gz')).getDataAsString('UTF-8');
      var obj  = JSON.parse(json);
      if (obj && obj.snap && obj.snap.v === 1 &&
          obj.snap.paraTemporada === String(ctx.temporada) &&
          (Date.now() - Number(obj.guardadoEn)) <= WEB_ULTIMA_GUERRA_PREVIA_MAX_MS) {
        snap = obj.snap;
      }
    }
  } catch (eLeerUG) {
    snap = null; // propiedad ilegible: se recalcula desde el CSV
  }
  if (!snap) {
    var porTempUG = _leerGuerraCsvAgrupado_().porTemporada;
    var previas = [];
    Object.keys(porTempUG).forEach(function (tUG) {
      if (Number(tUG) < Number(ctx.temporada)) previas = previas.concat(porTempUG[tUG]);
    });
    snap = _webUltimaGuerraPreviaDesdeFilas_(previas, ctx.temporada);
    if (snap) _webUltimaGuerraPreviaGuardar_(snap);
  }
  return snap ? _webUltimaGuerraPreviaExpandir_(snap) : [];
}

// §PF580 (24-nov-2026): ÚNICA definición de las piezas del criterio de «ingreso reciente», compartida por la web, la siembra de «Nuevos», la lista de candidatos y la lista de perfiles de la Corrección de Guerra (14_Nuevos_RoyaleAPI.gs). Reciben valores sueltos y no una fila, porque cada llamador lee el Directorio con un diseño distinto (IC o DC). Si cambia el rango, la ventana de días o la marca de Admin, se cambia solo aquí. [→ Contexto_Base_Web.md §PF580]
var INGRESO_RECIENTE_DIAS = 7;

// Rango que puede contar como ingreso reciente: solo Miembro (§PF577).
function _esRangoDeIngresoReciente_(rango) {
  return String(rango || '').trim() === 'Miembro';
}

// true si Fecha_ing es una fecha de hace INGRESO_RECIENTE_DIAS días o menos (una fecha futura, vacía o en texto no cuenta).
function _ingresoDentroDeVentana_(fechaIng, hoy) {
  if (!(fechaIng instanceof Date) || isNaN(fechaIng.getTime())) return false;
  var diasDesdeIngreso = (hoy - fechaIng) / 86400000;
  return diasDesdeIngreso >= 0 && diasDesdeIngreso <= INGRESO_RECIENTE_DIAS;
}

// Criterio de rango y Admin de la hoja «Nuevos»: rango de ingreso reciente y sin Admin. La web NO usa esta función porque sí muestra a los Admin (la pastilla «Ocultar admins» los oculta).
function _cuentaParaNuevos_(rango, admin) {
  return _esRangoDeIngresoReciente_(rango) && String(admin || '').trim() !== 'Sí';
}

// Tag de una fila del Directorio (formato DC) si califica como «ingreso reciente»; '' si no. Criterio de siempre del PASO 1 de _construirIngresosRecientesUnificado(): estado Activo, en un clan Terna vigente y (V. Guerra vacío o Fecha_ing de hace 7 días o menos). Lo reutiliza _getTagsIngresosRecientes() (09_API_ClashRoyale.gs) para que el botón «Actualizar» pida /players de las mismas cuentas que muestra el panel. [→ Contexto_Base_Web.md §PF345]
function _tagIngresoRecienteDeFilaDir_(filaDir, hoy) {
  if (String(filaDir[DC.ESTADO - 1] || '').trim() !== 'Activo') return '';

  var clanTagDir = String(filaDir[DC.CLAN_TAG - 1] || '').trim();
  if (CFG.TERNA_TAGS.indexOf(clanTagDir) < 0) return ''; // ya no está en un clan Terna

  // §PF577 (24-nov-2026, pedido de la usuaria): solo cuenta como ingreso reciente quien tiene rango Miembro (igual que la hoja «Nuevos»); Veterano, Líder y Colíder quedan fuera aunque sean nuevos en el Directorio o tengan V. Guerra vacío.
  if (!_esRangoDeIngresoReciente_(filaDir[DC.RANGO - 1])) return '';

  var vGuerra = String(filaDir[DC.V_GUERRA - 1] || '').trim();
  var esReciente = _ingresoDentroDeVentana_(filaDir[DC.FECHA_ING - 1], hoy);
  if (vGuerra !== '' && !esReciente) return ''; // no califica como "reciente"

  return String(filaDir[DC.TAG - 1] || '').trim();
}

// _ingresosBasicosDeCandidatos_(candidatosBase, tz) - §PF674. Los 7 campos que usa el Dashboard de cada ingreso reciente, con los mismos valores y el mismo orden que arma el bucle completo de _construirIngresosRecientesUnificado() (mismos candidatos, mismo criterio de orden por clan Terna y nombre). No lee Nuevos, Guerra, Control_2, CSV ni JSON individuales de Drive.
function _ingresosBasicosDeCandidatos_(candidatosBase, tz) {
  function urlConFallback(valorCelda, dominio, segmento, tagRaw) { // igual que _urlPerfilConFallback() del bucle completo
    var url = _webUrlPerfilExterno(valorCelda, dominio, segmento);
    if (url) return url;
    var tagSinHash = String(tagRaw || '').trim().replace('#', '');
    return tagSinHash ? ('https://' + dominio + '/' + segmento + '/' + tagSinHash) : '';
  }
  var lista = [];
  for (var i = 0; i < candidatosBase.length; i++) {
    var filaDir = candidatosBase[i].filaDir;
    var fechaIng = filaDir[DC.FECHA_ING - 1];
    lista.push({
      tag:             String(filaDir[DC.TAG - 1] || '').trim(),
      nombre:          String(filaDir[DC.NOMBRE - 1] || ''),
      clan:            String(filaDir[DC.CLAN - 1] || ''),
      clanTag:         String(filaDir[DC.CLAN_TAG - 1] || ''),
      fechaIngresoISO: (fechaIng instanceof Date && !isNaN(fechaIng.getTime())) ? fechaIng.toISOString() : null,
      royaleApi:       urlConFallback(filaDir[DC.ROYALE_API - 1], 'royaleapi.com', 'player', filaDir[DC.TAG - 1]),
      cwstats:         urlConFallback(filaDir[DC.CW_STATS - 1], 'cwstats.com', 'player', filaDir[DC.TAG - 1])
    });
  }
  lista.sort(function (a, b) { // mismo comparador del bucle completo
    var tagA = _getClanTagByName(a.clan), tagB = _getClanTagByName(b.clan); // clan-por-nombre-ok: resuelve el Tag con el resolvedor único; el mismo comparador del bucle completo
    var oA = CFG.TERNA_TAGS.indexOf(tagA); if (oA === -1) oA = 999;
    var oB = CFG.TERNA_TAGS.indexOf(tagB); if (oB === -1) oB = 999;
    if (oA !== oB) return oA - oB;
    return String(a.nombre).localeCompare(String(b.nombre));
  });
  return lista;
}

// _construirIngresosRecientesUnificado(): FIX (01-sep-2026, pedido usuario — "haz que trabajen juntos, primero se usa la información de directorio, eso no es negociable en ambas. luego se verifica, si hay información de tampermonkey, se implementa, sino se queda con lo… [→ Contexto_Base_Web.md §37B257]
function _construirIngresosRecientesUnificado(dataDirPrefetch, ctxPrefetch, dataGuerraPrefetch, tDash, soloBasicos) {
  var ss = _getSs();
  var ctx = ctxPrefetch || _getCtx();
  var tz = Session.getScriptTimeZone() || 'America/Lima';

  // PASO 1 (no negociable): universo de candidatos = Directorio ---- Mismo criterio que usaba _getDatosDashboard() (38_Web_Endpoints.gs) para su lista "nuevos": Activo, en un clan Terna vigente, y (V_Guerra vacío O FechaIngreso… [→ Contexto_Base_Web.md §37B258]
  var dataDir;
  if (dataDirPrefetch) {
    dataDir = dataDirPrefetch;
  } else {
    var shDirIngresos = _hojaConFilas_(ss, CFG.SHEETS.DIRECTORIO, 2); // PF073: null también si Sheets lanza error, y entonces cae al CSV
    if (shDirIngresos) {
      dataDir = _leerDirectorioFisicoComoDC(ss);
    } else {
      var lecturaDirIngresos = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.DIRECTORIO, 'Backup_Directorio.csv', DIR_TOTAL_COLS);
      if (lecturaDirIngresos.origen === 'csv') {
        // Mismo tratamiento de Fecha que _webRosterCalcular(): el CSV trae Vigencia/Fecha_ing como texto, no como objeto Date. [→ Contexto_Base_Web.md §37B259]
        dataDir = lecturaDirIngresos.filas.map(function (fila) {
          var f = fila.slice();
          var vig = _parseSpanishDate(f[DC.VIGENCIA - 1]);
          if (vig instanceof Date && !isNaN(vig.getTime())) f[DC.VIGENCIA - 1] = vig;
          var fIng = _parseSpanishDate(f[DC.FECHA_ING - 1]);
          if (fIng instanceof Date && !isNaN(fIng.getTime())) f[DC.FECHA_ING - 1] = fIng;
          return f;
        });
      } else {
        dataDir = [];
      }
    }
  }
  // 19-oct-2026 (pedido de la usuaria, pastilla «Ocultar admins» de directorio.html): cuentas de administradores = todas las filas del Directorio cuyo Celular es el de un administrador (fila con Admin = 'Sí'), el mismo criterio con que sincronizarAdministradores() arma la hoja Administradores (11_DirectorioSheet.gs). Solo se publica el booleano esCuentaAdmin (y solo con sesión de admin, ver _webIngresosRecientes()); el celular nunca sale.
  var celularesAdminIR = {};
  for (var iAdm = 0; iAdm < dataDir.length; iAdm++) {
    if (String(dataDir[iAdm][DC.ADMIN - 1] || '').trim() !== 'Sí') continue;
    var celAdm = soloDigitos(dataDir[iAdm][DC.CELULAR - 1]);
    if (celAdm) celularesAdminIR[celAdm] = true;
  }
  var hoy = new Date();
  var candidatosBase = [];
  for (var k = 0; k < dataDir.length; k++) {
    var filaDir0 = dataDir[k];
    var tagDir0 = _tagIngresoRecienteDeFilaDir_(filaDir0, hoy); // PF345: el criterio vive en un helper para que el botón «Actualizar» consulte /players de las mismas cuentas
    if (!tagDir0) continue;

    candidatosBase.push({ tagLimpio: cleanTag(tagDir0), filaDir: filaDir0 });
  }

  if (!candidatosBase.length) return [];

  // §PF674 (6-dic-2026): el Dashboard (_getDatosDashboardCalcular_(), 38_Web_Endpoints.gs) solo usa 7 campos de cada ingreso (tag, nombre, clan, clanTag, fechaIngresoISO, royaleApi y cwstats) y descartaba el resto; el historial, los rivales y la lectura de JSON individuales del bucle le costaron ~32 s por candidato en el registro del 6-dic 3:10 a. m. Con `soloBasicos` se devuelven solo esos campos, para los mismos candidatos y en el mismo orden. Inicio sigue pidiendo todo.
  if (soloBasicos === true) {
    var listaBasica = _ingresosBasicosDeCandidatos_(candidatosBase, tz);
    if (tDash) _dashTiempoMarca_(tDash, 'ingresos.basicos');
    return listaBasica;
  }

  // ---- PASO 2 (enriquecimiento opcional): hoja "Nuevos" (Tampermonkey) ----
  var nuevosPorTag = {};
  var fechasGridNuevos = null, gridNuevosData = null, numBloquesReal = 0;
  var shNuevos = _hojaConFilas_(ss, CFG.SHEETS.NUEVOS, NUEVOS_FILA_DATOS_INICIO); // PF073
  if (shNuevos) {
    var numFilasN = shNuevos.getLastRow() - NUEVOS_FILA_DATOS_INICIO + 1;
    var dataNuevos = shNuevos.getRange(NUEVOS_FILA_DATOS_INICIO, 1, numFilasN, NC_TOTAL_FIJAS).getValues();

    // Mismo cálculo de ancho REAL de la cuadrícula que ya usa repararFormatoEncabezadosNuevos() (14_Nuevos_RoyaleAPI.gs) — la hoja "Nuevos" puede tener más de los 5 bloques originales. [→ Contexto_Base_Web.md §37B260]
    var lastColNuevos = shNuevos.getLastColumn();
    var anchoGridReal = Math.max(0, lastColNuevos - COL_INICIO_GRID_NUEVOS + 1);
    numBloquesReal = Math.max(GRID_NUM_BLOQUES_NUEVOS, Math.floor(anchoGridReal / GRID_BLOQUE_ANCHO_NUEVOS));
    var anchoGridNuevos = numBloquesReal * GRID_BLOQUE_ANCHO_NUEVOS;
    fechasGridNuevos = shNuevos.getRange(NUEVOS_FILA_FECHAS, COL_INICIO_GRID_NUEVOS, 1, anchoGridNuevos).getValues()[0];
    gridNuevosData = shNuevos.getRange(NUEVOS_FILA_DATOS_INICIO, COL_INICIO_GRID_NUEVOS, numFilasN, anchoGridNuevos).getValues();
    // 11-oct-2026: ya no se lee la "semana actual" J/V/S/D de "Nuevos" (semanaActualDiasData); el desglose diario de la semana en curso sale SOLO de Guerra (hoja o Backup_Guerra.csv), igual que perfil y tablas. [→ Contexto_Base_Web.md §37B262E]

    for (var n = 0; n < dataNuevos.length; n++) {
      var tagN = cleanTag(String(dataNuevos[n][NC.TAG - 1] || ''));
      if (tagN && !nuevosPorTag.hasOwnProperty(tagN)) nuevosPorTag[tagN] = n; // índice de fila dentro del grid
    }
  }

  if (tDash) _dashTiempoMarca_(tDash, 'ingresos.nuevos');

  var DIAS_GUERRA_NUEVOS = ['Jueves', 'Viernes', 'Sábado', 'Domingo'];
  function _diaValorONull(v) { return (v === '' || v === null || v === undefined) ? null : (Number(v) || 0); }

  // Igual que _webUrlPerfilExterno(), pero con respaldo: si la celda de Directorio todavía no tiene el link guardado, se construye directo desde el Tag (mismo patrón que ya usaba _getDatosDashboard() antes de esta unificación) — así… [→ Contexto_Base_Web.md §37B261]
  function _urlPerfilConFallback(valorCelda, dominio, segmento, tagRaw) {
    var url = _webUrlPerfilExterno(valorCelda, dominio, segmento);
    if (url) return url;
    var tagSinHash = String(tagRaw || '').trim().replace('#', '');
    return tagSinHash ? ('https://' + dominio + '/' + segmento + '/' + tagSinHash) : '';
  }

  // Ataques/Puntaje/Barcos de la SEMANA ACTUAL por Tag (hoja Guerra) ---- Independiente de Tampermonkey: viene de la API de Supercell vía runGuerra()/runGuerraRapido() (17_GuerraSheet.gs). FASE 10 (09-sep-2026, pedido usuario… [→ Contexto_Base_Web.md §37B262]
  var guerraSemanaPorTag = {};
  var guerraDiasPorTag = {}; // 11-oct-2026: { Tag: { offsetDia(0-3): {ataques, puntaje, barcos} } } de la semana en curso, respaldo del desglose diario cuando el Tag no tiene fila en "Nuevos"
  var fechaMasRecientePorSemana = {}; // numSemana -> Date más reciente vista
  // 19-sep-2026 (pedido del usuario -- webGuerraEnVivo lento): si el caller ya leyó la hoja Guerra en esta misma ejecución (dataGuerraPrefetch), se reusa esa lectura en vez de volver a leer 9000+ filas. Solo lectura: este bloque… [→ Contexto_Base_Web.md §37B263]
  var dataGuerra = dataGuerraPrefetch || null;
  if (!dataGuerra) {
    var shGuerra = _hojaConFilas_(ss, CFG.SHEETS.GUERRA, 2); // PF073
    if (shGuerra) {
      dataGuerra = shGuerra.getRange(2, 1, shGuerra.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues();
    }
  }
  // 11-oct-2026 (pedido usuario — "los miembros nuevos siguen siendo miembros: sus datos de guerra se obtienen igual que el resto"): si la hoja Guerra no está disponible o no trae filas de la temporada actual, se leen las de Backup_Guerra.csv (mismo respaldo que usan el perfil y las tablas). [→ Contexto_Base_Web.md §37B262E]
  var hojaTieneTemporadaIR = !!dataGuerra && dataGuerra.some(function (fG) { return String(fG[GC.TEMPORADA - 1] || '') === String(ctx.temporada); });
  if (!hojaTieneTemporadaIR) {
    try {
      var lecturaCsvIR = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.GUERRA, 'Backup_Guerra.csv', GUERRA_TOTAL_COLS);
      if (lecturaCsvIR && lecturaCsvIR.filas && lecturaCsvIR.filas.length) dataGuerra = lecturaCsvIR.filas;
    } catch (eCsvIR) {
      Logger.log('[IngresosRecientes] no se pudo leer el respaldo de Guerra: ' + eCsvIR.message);
    }
  }
  // 19-oct-2026 (pedido de la usuaria): de lunes a miércoles (entrenamiento) la cuadrícula de Ataques, Medallas y Barcos de «Ingresos recientes» queda congelada con lo último obtenido en la guerra (hasta el domingo) y se sigue mostrando hasta que empiece la siguiente (jueves). Antes, en entrenamiento, el desglose diario salía null (no se dibujaba) y los totales de la semana salían en 0 porque se buscaba la semana nueva, que aún no tiene días de guerra. Referencia = última fila de día de guerra (temporada, periodIndex) que no sea futura; en día de guerra la referencia sigue siendo el contexto actual. [→ Contexto_Base_Web.md §PF125]
  var refGuerraIR = { temporada: String(ctx.temporada), sectionIndex: ctx.sectionIndex, periodIndex: ctx.periodIndex };
  var guerraCongeladaIR = false;
  if (dataGuerra && !esDiaGuerraIdx(ctx.periodIndex)) {
    var mejorTempIR = -1, mejorPeriodoIR = -1, mejorFilaIR = null;
    // FIX (03-nov-2026, pedido de la usuaria: «Ingresos recientes» seguía diciendo «Semana actual» un martes): se busca la última fila de día de guerra (no futura) en un conjunto de filas; se usa primero con la hoja Guerra y, si ahí no hay ninguna, con el CSV. [→ Contexto_Base_Web.md §PF125]
    var buscarMejorDiaGuerraIR = function (filas) {
      for (var gRef = 0; gRef < filas.length; gRef++) {
        var pRefIR = Number(filas[gRef][GC.PERIOD_IDX - 1]);
        if (!pRefIR || !esDiaGuerraIdx(pRefIR)) continue;
        var tRefIR = Number(filas[gRef][GC.TEMPORADA - 1]) || 0;
        if (!tRefIR || tRefIR > Number(ctx.temporada)) continue;
        if (tRefIR === Number(ctx.temporada) && pRefIR > ctx.periodIndex) continue; // no futuras
        if (tRefIR > mejorTempIR || (tRefIR === mejorTempIR && pRefIR > mejorPeriodoIR)) {
          mejorTempIR = tRefIR; mejorPeriodoIR = pRefIR; mejorFilaIR = filas[gRef];
        }
      }
    };
    buscarMejorDiaGuerraIR(dataGuerra);
    // La hoja Guerra solo guarda la temporada vigente: el primer lunes de una temporada nueva (T27) tiene filas de entrenamiento pero ningún día de guerra, y la última guerra (T26, hasta el domingo) solo está en Backup_Guerra.csv. Antes el CSV se leía únicamente si la hoja no tenía filas de la temporada vigente, así que aquí no se consultaba, `guerraCongeladaIR` quedaba en falso y la tarjeta seguía rotulando «Semana actual». Mismo criterio que _getDatosDashboardCalcular_() (§38B123). Si se halla en el CSV, se agregan SOLO las filas de esa temporada para que los bucles de abajo encuentren la referencia sin tocar los de la temporada vigente.
    if (!mejorFilaIR) {
      // 03-nov-2026 (pedido de la usuaria: «precachear la última semana de guerra de la temporada anterior»): ya no se lee y parsea Backup_Guerra.csv (≈4 MB) en cada carga; se usa la instantánea guardada de esa semana (_webUltimaGuerraPreviaFilas_()), que solo recurre al CSV si falta, tiene más de 10 min o se aplicó una corrección. [→ Contexto_Base_Web.md §PF125]
      try {
        var filasPreviasIR = _webUltimaGuerraPreviaFilas_(ctx);
        buscarMejorDiaGuerraIR(filasPreviasIR);
        if (mejorFilaIR) dataGuerra = dataGuerra.concat(filasPreviasIR);
      } catch (eCsvRefIR) {
        Logger.log('[IngresosRecientes] no se pudo obtener la última guerra de la temporada anterior: ' + eCsvRefIR.message);
      }
    }
    if (mejorFilaIR) {
      refGuerraIR = {
        temporada:    String(mejorFilaIR[GC.TEMPORADA - 1]),
        sectionIndex: (Number(mejorFilaIR[GC.SEMANA - 1]) || 1) - 1,
        periodIndex:  mejorPeriodoIR
      };
      guerraCongeladaIR = true;
    }
  }
  if (dataGuerra) {
    for (var g = 0; g < dataGuerra.length; g++) {
      if (String(dataGuerra[g][GC.TEMPORADA - 1] || '') === String(ctx.temporada)) {
        var numSemanaG = Number(dataGuerra[g][GC.SEMANA - 1]) || 0;
        var fechaFilaG = dataGuerra[g][GC.FECHA - 1];
        if (numSemanaG && fechaFilaG instanceof Date && !isNaN(fechaFilaG.getTime())) {
          if (!fechaMasRecientePorSemana[numSemanaG] || fechaFilaG > fechaMasRecientePorSemana[numSemanaG]) {
            fechaMasRecientePorSemana[numSemanaG] = fechaFilaG;
          }
        }
      }

      // FIX (11-oct-2026, pedido usuario — "YAHIR tiene ataques pero su cuadrícula aparece vacía"): el desglose diario J/V/S/D solo salía de la hoja "Nuevos" (Tampermonkey); un ingreso sin fila ahí (caso YAHIR, ingresó el sábado) quedaba con guerraSemanaDias = null aunque la hoja Guerra sí tenía sus ataques. Se guardan aquí, por Tag, los valores de CADA día de guerra de la semana en curso, para usarlos de respaldo más abajo. Mismo criterio que _webPerfilJugador() (GC.ATAQUES_HOY / GC.FAME / GC.BARCOS por día). [→ Contexto_Base_Web.md §37B262B]
      var pIdxDiaG = Number(dataGuerra[g][GC.PERIOD_IDX - 1]) || 0;
      if (String(dataGuerra[g][GC.TEMPORADA - 1]) === refGuerraIR.temporada &&
          ((Number(dataGuerra[g][GC.SEMANA - 1]) || 1) - 1) === refGuerraIR.sectionIndex &&
          esDiaGuerraIdx(pIdxDiaG)) {
        var tagDiaG = cleanTag(dataGuerra[g][GC.TAG - 1]);
        if (tagDiaG) {
          if (!guerraDiasPorTag[tagDiaG]) guerraDiasPorTag[tagDiaG] = {};
          guerraDiasPorTag[tagDiaG][(pIdxDiaG % 7) - 3] = {
            ataques: Number(dataGuerra[g][GC.ATAQUES_HOY - 1]) || 0,
            puntaje: Number(dataGuerra[g][GC.FAME        - 1]) || 0,
            barcos:  Number(dataGuerra[g][GC.BARCOS      - 1]) || 0
          };
        }
      }

      if (Number(dataGuerra[g][GC.PERIOD_IDX - 1]) !== refGuerraIR.periodIndex ||
          String(dataGuerra[g][GC.TEMPORADA - 1]) !== refGuerraIR.temporada) continue;
      var tagG = cleanTag(dataGuerra[g][GC.TAG - 1]);
      if (!tagG) continue;
      guerraSemanaPorTag[tagG] = {
        ataques: Number(dataGuerra[g][GC.ATAQUES_SEM - 1]) || 0,
        puntaje: Number(dataGuerra[g][GC.FAME        - 1]) || 0,
        barcos:  Number(dataGuerra[g][GC.BARCOS      - 1]) || 0
      };
    }
  }

  // 11-oct-2026: Fame y barcos de la hoja Guerra son acumulados de la semana; se pasan UNA vez, por Tag, a valor de cada día (YAHIR mostraba 1,000 dos días, imposible: el máximo diario es 900).
  for (var tagAcumIR in guerraDiasPorTag) _diarioDesdeAcumuladoGuerra_(guerraDiasPorTag[tagAcumIR]);

  if (tDash) _dashTiempoMarca_(tDash, 'ingresos.guerra');

  // FASE 7 (Parte A, punto 7 del documento — avisos de competencia en Ingresos recientes) — reusa _getRivalesYConflicto() (FASE 6, 15_DeteccionInfiltrados.gs) para marcar cuando un ingreso reciente estuvo antes en un clan rival de… [→ Contexto_Base_Web.md §37B264]
  var rivalesYConflictoIR = {};
  try {
    rivalesYConflictoIR = _getRivalesYConflicto(true); // 15_DeteccionInfiltrados.gs; true = incluye también al clan vetado fijo (NARANJA x), §PF520
  } catch (eRivalesIR) {
    // Defensivo, mismo criterio que _getClanesRivalesTemporadaActual(): si currentriverrace no trae el campo esperado (cambio de API, proxy caído, etc.), esta fase simplemente no marca a nadie como rival en vez de romper toda la… [→ Contexto_Base_Web.md §37B265]
    Logger.log('[IngresosRecientes] _getRivalesYConflicto() falló, se omite el aviso de rival esta vez: ' + eRivalesIR.message);
  }
  // §PF400 (6-nov-2026): una LISTA por nombre, no un solo clan: dos clanes pueden llamarse igual y el segundo pisaba al primero (caso «Argentina»).
  var rivalesPorNombreIR = {};
  for (var tagRivalIR in rivalesYConflictoIR) {
    var infoRivalIR = rivalesYConflictoIR[tagRivalIR];
    var nombreNormIR = String((infoRivalIR && infoRivalIR.nombre) || '').trim().toUpperCase();
    if (!nombreNormIR) continue;
    if (!rivalesPorNombreIR.hasOwnProperty(nombreNormIR)) rivalesPorNombreIR[nombreNormIR] = [];
    rivalesPorNombreIR[nombreNormIR].push({ tag: cleanTag((infoRivalIR && infoRivalIR.tag) || tagRivalIR), info: infoRivalIR });
  }

  if (tDash) _dashTiempoMarca_(tDash, 'ingresos.rivales');

  // Respaldo de historial: Control_2 (S1..S5, sin fecha real) — solo se usa para un candidato que NO tenga historial usable en "Nuevos". [→ Contexto_Base_Web.md §37B266]
  var historialPorTag = {};
  var shC2 = _hojaConFilas_(ss, 'Control_2', 4); // PF073
  if (shC2) {
    var numFilasC2 = shC2.getLastRow() - 3;
    var tagsC2   = shC2.getRange(4, CC2.TAG,  numFilasC2, 1).getValues();
    var clanesC2 = shC2.getRange(4, CC2.CLAN, numFilasC2, 1).getValues();
    var gridC2   = shC2.getRange(4, COL_INICIO_GRID2, numFilasC2, GRID_WIDTH2).getValues();
    // 17-nov-2026 (tanda 13a): Control_2 tiene una fila por jugador Y por clan (columnas Clan_Tag y Estado al final). Aquí se junta todo en UNA lista por jugador: una entrada por semana,
    // sumando entre clanes, con el clan de la fila «Activo»; con una sola fila por jugador sale exactamente lo de siempre. Hojas viejas sin esas columnas: una fila por jugador, como antes.
    var clanTagsC2 = (shC2.getMaxColumns() >= CC2.CLAN_TAG) ? shC2.getRange(4, CC2.CLAN_TAG, numFilasC2, 1).getValues() : [];
    var estadosC2  = (shC2.getMaxColumns() >= CC2.ESTADO)   ? shC2.getRange(4, CC2.ESTADO,   numFilasC2, 1).getValues() : [];
    var semanasPorTagC2 = {}; // tag -> { sem (0..4): entrada de la semana }
    for (var c2 = 0; c2 < numFilasC2; c2++) {
      var tagC2 = cleanTag(tagsC2[c2][0]);
      if (!tagC2) continue;
      var clanC2 = String(clanesC2[c2][0] || '');
      var clanTagC2 = String((clanTagsC2[c2] && clanTagsC2[c2][0]) || '').trim().toUpperCase() || _getClanTagByName(clanC2); // clan-por-nombre-ok: respaldo para filas de Control_2 aún sin Clan_Tag
      var activoC2 = estadosC2.length ? String(estadosC2[c2][0] || '') === 'Activo' : true;
      if (!semanasPorTagC2[tagC2]) semanasPorTagC2[tagC2] = {};
      for (var sem = 0; sem < 5; sem++) {
        var ataquesSem = gridC2[c2][OFF2.ATA + sem];
        if (ataquesSem === '' || ataquesSem === null) continue; // semana futura, en blanco
        // FIX (17-sep-2026, cierre de conexión pendiente — index.html, renderComparativaSemanal()/gráfica "Barcos por semana"): faltaba `barcos` aquí. OFF2.BAR (23_Control2_GuerraSemanal.gs) ya existe y trae exactamente este dato por… [→ Contexto_Base_Web.md §37B267]
        var entSemC2 = semanasPorTagC2[tagC2][sem];
        if (!entSemC2) {
          semanasPorTagC2[tagC2][sem] = {
            semana:  'Semana ' + (sem + 1),
            clan:    clanC2,
            clanTag: clanTagC2, // PF405: antes salía del nombre; desde la tanda 13a sale de la columna Clan_Tag de la fila
            ataques: Number(ataquesSem) || 0,
            puntaje: Number(gridC2[c2][OFF2.PUN + sem]) || 0,
            barcos:  Number(gridC2[c2][OFF2.BAR + sem]) || 0,
            _activo: activoC2
          };
        } else {
          // Otra fila del mismo jugador (otro clan) con datos esa misma semana: se suma, y el clan informado pasa a ser el de la fila Activo.
          entSemC2.ataques += Number(ataquesSem) || 0;
          entSemC2.puntaje += Number(gridC2[c2][OFF2.PUN + sem]) || 0;
          entSemC2.barcos  += Number(gridC2[c2][OFF2.BAR + sem]) || 0;
          if (activoC2 && !entSemC2._activo) { entSemC2.clan = clanC2; entSemC2.clanTag = clanTagC2; entSemC2._activo = true; }
        }
      }
    }
    for (var tagLstC2 in semanasPorTagC2) {
      var semanasLstC2 = [];
      for (var semLstC2 = 0; semLstC2 < 5; semLstC2++) {
        var entLstC2 = semanasPorTagC2[tagLstC2][semLstC2];
        if (!entLstC2) continue;
        delete entLstC2._activo; // campo interno: la respuesta lleva los mismos campos de siempre
        semanasLstC2.push(entLstC2);
      }
      historialPorTag[tagLstC2] = semanasLstC2;
    }
  }

  if (tDash) _dashTiempoMarca_(tDash, 'ingresos.control2');

  // §PF609 (2-dic-2026): historial semanal COMPLETO de cada ingreso desde Correcciones_Nuevos.csv (la hoja «Nuevos» solo guarda 5 fechas). Una sola lectura para todos los candidatos; si falla, las gráficas siguen con lo de «Nuevos». [→ Contexto_Base_Web.md §PF609]
  var csvNuevosPorTagIR = _historialNuevosCsvPorTags_(candidatosBase);
  if (tDash) _dashTiempoMarca_(tDash, 'ingresos.csvNuevos');

  // ---- PASO 3: armar la lista final — base Directorio + enriquecimiento ----
  var lista = [];
  var memoDiasOpcionalesIR = {}; // PF225 caso (b): un cálculo por clan
  var _tIrBucle = Date.now(); // PF627: medidores del tramo sin detalle (≈136 s de los 153 s de «ingresos» en frío el 3-dic-2026): bucle de candidatos y, dentro, lo que puede ir a Drive o al CSV
  var latIngresos = _latidoCrear_('Dashboard: ingresos (candidatos)', candidatosBase.length); // §PF655
  for (var i = 0; i < candidatosBase.length; i++) {
    _latidoTick_(latIngresos, i, function () { return _dashAcumResumen_(['ing.', 'json.']); }); // §PF672: el latido dice qué parte del bucle pesa
    var cand = candidatosBase[i];
    var filaDir = cand.filaDir;
    var tagLimpio = cand.tagLimpio;

    var fechaIng = filaDir[DC.FECHA_ING - 1];
    var fechaTxt = (fechaIng instanceof Date && !isNaN(fechaIng.getTime()))
      ? Utilities.formatDate(fechaIng, tz, 'dd/MM/yyyy') : '';
    var fechaIso = (fechaIng instanceof Date && !isNaN(fechaIng.getTime())) ? fechaIng.toISOString() : null;

    var historialFila = [];
    var guerraSemanaDiasFila = null;
    var fuenteHistorial = 'ninguna';

    var idxNuevos = nuevosPorTag.hasOwnProperty(tagLimpio) ? nuevosPorTag[tagLimpio] : -1;
    if (idxNuevos >= 0 && gridNuevosData) {
      // Sí hay fila en "Nuevos" para este candidato (Tampermonkey ya lo escaneó al menos una vez): se usa su historial y desglose diario. [→ Contexto_Base_Web.md §37B268]
      var filaGridNuevos = gridNuevosData[idxNuevos];
      for (var b = 0; b < numBloquesReal; b++) {
        var offBloque = b * GRID_BLOQUE_ANCHO_NUEVOS;
        var fechaBloque = fechasGridNuevos[offBloque];
        if (!(fechaBloque instanceof Date) || isNaN(fechaBloque.getTime())) continue; // bloque sin usar
        var ataquesBloque = filaGridNuevos[offBloque + OFFN.ATAQUES];
        if (ataquesBloque === '' || ataquesBloque === null || ataquesBloque === undefined) continue;
        // FIX (17-sep-2026, cierre de conexión pendiente — index.html, renderComparativaSemanal()/gráfica "Barcos por semana"): faltaba `barcos` aquí. OFFN.BARCOS (14_Nuevos_RoyaleAPI.gs) ya existe y trae exactamente este dato por semana en… [→ Contexto_Base_Web.md §37B269]
        var tsBloque = _fechaATemporadaSemana(fechaBloque); // 20-oct-2026 (pedido usuaria): temporada, semana y día para el tooltip de cada punto semanal. [→ Contexto_Base_Web.md §PF133]
        var etiquetaDiaBloque = tsBloque ? _etiquetaTemporadaSemanaDia_(tsBloque.temporadaPropia, tsBloque.semana, tsBloque.periodIndex) : null;
        historialFila.push({
          semana:  Utilities.formatDate(fechaBloque, tz, 'dd/MM/yyyy'),
          temporada:    etiquetaDiaBloque ? etiquetaDiaBloque.temporada    : null,
          semanaGuerra: etiquetaDiaBloque ? etiquetaDiaBloque.semanaGuerra : null,
          diaGuerra:    etiquetaDiaBloque ? etiquetaDiaBloque.diaGuerra    : null,
          clan:    String(filaGridNuevos[offBloque + OFFN.CLAN] || '').trim() || String(filaDir[DC.CLAN - 1] || ''),
          clanTag: String(filaGridNuevos[offBloque + OFFN.CLAN] || '').trim() ? _getClanTagByName(String(filaGridNuevos[offBloque + OFFN.CLAN] || '').trim()) : String(filaDir[DC.CLAN_TAG - 1] || ''), // PF405: el Tag sale del resolvedor por nombre (esa hoja guarda solo el nombre) o de la fila del Directorio
          ataques: Number(ataquesBloque) || 0,
          puntaje: Number(filaGridNuevos[offBloque + OFFN.FAME]) || 0,
          barcos:  Number(filaGridNuevos[offBloque + OFFN.BARCOS]) || 0
        });
      }
      if (historialFila.length) fuenteHistorial = 'nuevos';
    }

    // CAMBIO (11-oct-2026, pedido usuario): el desglose diario de la semana en curso sale SIEMPRE de Guerra (hoja o CSV, guerraDiasPorTag), como el perfil y las tablas; "Nuevos" ya no lo aporta (sigue dando solo el historial semanal de arriba). Un día sin fila del jugador queda null (el frontend lo pinta "—", no 0). [→ Contexto_Base_Web.md §37B262E]
    var diasGuerraRespaldo = guerraDiasPorTag[tagLimpio];
    if (diasGuerraRespaldo) {
      guerraSemanaDiasFila = {
        dias:     DIAS_GUERRA_NUEVOS,
        ataques:  [0, 1, 2, 3].map(function (d) { return diasGuerraRespaldo[d] ? diasGuerraRespaldo[d].ataques : null; }),
        puntaje:  [0, 1, 2, 3].map(function (d) { return diasGuerraRespaldo[d] ? diasGuerraRespaldo[d].puntaje : null; }),
        barcos:   [0, 1, 2, 3].map(function (d) { return diasGuerraRespaldo[d] ? diasGuerraRespaldo[d].barcos : null; })
      };
    }

    // FIX (11-oct-2026, pedido usuario — "Love--Adri ha estado toda la semana sin atacar, debería tener los ceros"): una cuenta sin NINGUNA fila de guerra esta semana (ni en "Nuevos" ni en la hoja Guerra) quedaba con guerraSemanaDias = null y la tarjeta no dibujaba la cuadrícula, mientras otra con filas en 0 sí mostraba ceros. Un miembro actual sin registro no atacó: se rellenan con 0 los días de guerra ya llegados (jueves hasta hoy) y los futuros quedan null ("—"). Fuera de día de guerra (lunes a miércoles) no se rellena. [→ Contexto_Base_Web.md §37B262D]
    var sinNingunDatoDiario = !guerraSemanaDiasFila ||
      !['ataques', 'puntaje', 'barcos'].some(function (k) { return guerraSemanaDiasFila[k].some(function (v) { return v !== null; }); });
    if (sinNingunDatoDiario && esDiaGuerraIdx(ctx.periodIndex)) {
      var offsetHoyIR = (ctx.periodIndex % 7) - 3; // 0=jueves … 3=domingo
      var cerosIR = [0, 1, 2, 3].map(function (d) { return d <= offsetHoyIR ? 0 : null; });
      guerraSemanaDiasFila = {
        dias:     DIAS_GUERRA_NUEVOS,
        ataques:  cerosIR.slice(),
        puntaje:  cerosIR.slice(),
        barcos:   cerosIR.slice()
      };
    }

    // Sin nada de "Nuevos" (todavía no escaneado por Tampermonkey, o sin bloques con fecha usable): se cae al respaldo de Control_2 si hay algo ahí. El candidato NUNCA desaparece por esto — sigue viniendo de Directorio (Paso 1), solo… [→ Contexto_Base_Web.md §37B270]
    if (!historialFila.length && historialPorTag[tagLimpio]) {
      historialFila = historialPorTag[tagLimpio];
      fuenteHistorial = 'control2';
    }

    // FASE 7 (Parte A): ¿alguna semana de historialFila lo tiene en un clan RIVAL en vez de en su clan Terna actual? Se recorre TODO el historial disponible (no solo la semana más antigua) porque un candidato puede tener bloques… [→ Contexto_Base_Web.md §37B271]
    var clanActualNombreNormIR = String(filaDir[DC.CLAN - 1] || '').trim().toUpperCase();
    var esRivalTemporadaIR = false;
    var clanRivalDetectadoIR = null;
    var confirmacionRivalIR = '';
    var nombresYaRevisadosIR = {};
    var detectadosIR = {}, listaDetectadosIR = []; // §PF520: TODOS los clanes rival/vetado en que estuvo (uno por Tag), no solo uno
    for (var hIR = 0; hIR < historialFila.length; hIR++) {
      var nombreHistNormIR = String(historialFila[hIR].clan || '').trim().toUpperCase();
      if (!nombreHistNormIR || nombreHistNormIR === clanActualNombreNormIR) continue;
      if (!rivalesPorNombreIR.hasOwnProperty(nombreHistNormIR) || nombresYaRevisadosIR[nombreHistNormIR]) continue;
      nombresYaRevisadosIR[nombreHistNormIR] = true;
      // §PF400: el nombre solo avisa de una coincidencia; se confirma por Tag con el JSON individual (15_DeteccionInfiltrados.gs). 'no' = otro clan con el mismo nombre: no se avisa. 'sin_dato' = no se puede confirmar: se conserva el aviso, marcado «por nombre».
      var candidatosRivalIR = rivalesPorNombreIR[nombreHistNormIR];
      var _tIrRival = Date.now(); // PF627
      var confIR = _clanRivalConfirmadoPorTag_(tagLimpio, nombreHistNormIR, candidatosRivalIR.map(function (c) { return c.tag; }));
      if (tDash) _dashAcum_('ing.rivalPorTag', _tIrRival);
      if (confIR.estado === 'no') continue;
      var elegidoIR = candidatosRivalIR[0];
      if (confIR.estado === 'si') {
        for (var cIR = 0; cIR < candidatosRivalIR.length; cIR++) if (candidatosRivalIR[cIR].tag === confIR.tag) { elegidoIR = candidatosRivalIR[cIR]; break; }
      }
      esRivalTemporadaIR = true;
      if (!detectadosIR[elegidoIR.tag]) { // §PF520: el mismo clan en varias semanas se anota una sola vez
        detectadosIR[elegidoIR.tag] = true;
        listaDetectadosIR.push({ info: elegidoIR.info, confirmacion: (confIR.estado === 'si') ? 'tag' : 'nombre' });
      }
      // El principal (clanRivalDetectado, el campo de siempre) es el primero confirmado por Tag; si ninguno lo está, el primero hallado.
      if (confIR.estado === 'si' && confirmacionRivalIR !== 'tag') { clanRivalDetectadoIR = elegidoIR.info; confirmacionRivalIR = 'tag'; }
      else if (!clanRivalDetectadoIR) { clanRivalDetectadoIR = elegidoIR.info; confirmacionRivalIR = 'nombre'; }
    }

    // §PF609: la detección de rival de arriba usó solo `historialFila` (lo de «Nuevos»); las semanas viejas del CSV amplían ÚNICAMENTE lo que se dibuja, para no disparar avisos de «clan rival» por clanes de hace años.
    var historialSemanalIR = historialFila;
    if (fuenteHistorial !== 'control2') {
      var _tIrCsv = Date.now(); // PF627
      historialSemanalIR = _completarHistorialSemanalConCsvNuevos_(historialFila, csvNuevosPorTagIR[tagLimpio], tz);
      if (tDash) _dashAcum_('ing.historialCsv', _tIrCsv);
      if (historialSemanalIR.length && fuenteHistorial === 'ninguna') fuenteHistorial = 'nuevos-csv';
    }

    lista.push({
      tag:          String(filaDir[DC.TAG - 1] || '').trim(),
      nombre:       String(filaDir[DC.NOMBRE - 1] || ''),
      clan:         String(filaDir[DC.CLAN   - 1] || ''),
      clanTag:      String(filaDir[DC.CLAN_TAG - 1] || ''), // PF405
      fechaIngreso: fechaTxt,
      fechaIngresoISO: fechaIso,
      royaleApi:    _urlPerfilConFallback(filaDir[DC.ROYALE_API - 1], 'royaleapi.com', 'player', filaDir[DC.TAG - 1]),
      cwstats:      _urlPerfilConFallback(filaDir[DC.CW_STATS   - 1], 'cwstats.com',   'player', filaDir[DC.TAG - 1]),
      copas:            Number(filaDir[DC.COPAS      - 1]) || 0,
      victoriasGuerra:  Number(filaDir[DC.V_GUERRA    - 1]) || 0,
      diasInactivo:     Number(filaDir[DC.INACTIVIDAD - 1]) || 0,
      // FIX (07-sep-2026, pedido usuario — "en el bloque de ingresos recientes agrega V_Guerra, Nivel (xp)"): V_Guerra ya salía como victoriasGuerra (línea de arriba); nivelXp faltaba — directorio.html (nc-stats) ya lo esperaba pero esta… [→ Contexto_Base_Web.md §37B272]
      nivelXp:          String(filaDir[DC.NIVEL       - 1] || ''),
      // FIX (03-sep-2026, pedido usuario — "Vigencia [última conexión] debe mostrarse en Directorio/Ingresos recientes"): mismo criterio que el fix gemelo de _webRosterCalcular más arriba — la columna ya existía en Directorio… [→ Contexto_Base_Web.md §37B273]
      vigencia:         filaDir[DC.VIGENCIA - 1] || '',
      guerraSemana:     guerraSemanaPorTag[tagLimpio] || { ataques: 0, puntaje: 0, barcos: 0 },
      guerraSemanaDias: guerraSemanaDiasFila,
      // PF225 caso (b) (31-oct-2026): campo ADITIVO, 4 booleanos J/V/S/D con los días en que el clan ya había cruzado la meta (atacar era opcional); lo usa solo la pastilla «Ocultar sin pendientes» de directorio.html. [→ Contexto_Base_Web.md §PF225]
      diasOpcionales:   (function () { var _tIrOpc = Date.now(); var rOpc = _webDiasOpcionalesIngresoGuerra_(String(filaDir[DC.CLAN - 1] || '').trim(), refGuerraIR, memoDiasOpcionalesIR); if (tDash) _dashAcum_('ing.diasOpc', _tIrOpc); return rOpc; })(),
      historialSemanal: historialSemanalIR,
      fuenteHistorial:  fuenteHistorial,
      // FASE 7 (Parte A, punto 7 del documento): ver bloque "FASE 7 (Parte A)" más arriba en este mismo archivo para el detalle del cruce (por NOMBRE de clan, no por Tag) y su limitación conocida. [→ Contexto_Base_Web.md §37B274]
      esRivalTemporada: esRivalTemporadaIR,
      esCuentaAdmin: (function () { var celIR = soloDigitos(filaDir[DC.CELULAR - 1]); return !!(celIR && celularesAdminIR[celIR]); })(),
      // 22-oct-2026 (pedido de la usuaria, ícono de WhatsApp en las tarjetas de ingresos recientes): solo confirma SI tenemos el celular de la cuenta (true/false). NUNCA se manda el número ni el link de WhatsApp. Igual que esCuentaAdmin, _webIngresosRecientes() lo quita de la respuesta pública: solo llega con sesión de admin.
      tieneWsp: !!soloDigitos(filaDir[DC.CELULAR - 1]) || !!_limpiarUsuarioWsp_(filaDir[DC.USUARIO_WSP - 1]), // 3-dic-2026: el Usuario_Wsp también cuenta
      clanRivalDetectado: clanRivalDetectadoIR ? {
        nombre:  clanRivalDetectadoIR.nombre || '',
        fuente:  clanRivalDetectadoIR.fuente || '',
        motivo:  clanRivalDetectadoIR.motivo || '',
        confirmacion: confirmacionRivalIR // §PF400: 'tag' (Tag confirmado en su JSON individual) o 'nombre' (solo coincide el nombre; sin dato de Tag)
      } : null,
      // §PF520: lista completa, la principal primero; así la web puede mostrar a la vez un clan vetado y uno rival. Mismo cuidado que clanRivalDetectado: solo con sesión de admin.
      clanesRivalesDetectados: listaDetectadosIR.sort(function (x, y) { return (y.info === clanRivalDetectadoIR ? 1 : 0) - (x.info === clanRivalDetectadoIR ? 1 : 0); }).map(function (d) {
        return { nombre: d.info.nombre || '', fuente: d.info.fuente || '', motivo: d.info.motivo || '', confirmacion: d.confirmacion };
      })
    });
  }

  if (tDash) { _dashAcum_('ing.bucle', _tIrBucle); _dashTiempoMarca_(tDash, 'ingresos.bucle'); } // PF627
  lista.sort(function (a, b) {
    var tagA = _getClanTagByName(a.clan), tagB = _getClanTagByName(b.clan);
    var oA = CFG.TERNA_TAGS.indexOf(tagA); if (oA === -1) oA = 999;
    var oB = CFG.TERNA_TAGS.indexOf(tagB); if (oB === -1) oB = 999;
    if (oA !== oB) return oA - oB;
    return String(a.nombre).localeCompare(String(b.nombre));
  });

  // FASE 10 (09-sep-2026): ver comentario junto a 'fechaMasRecientePorSemana' más arriba. Se ordena de más antigua a más reciente (mismo criterio de fecha real "dd/MM/yyyy" que ya usa historialSemanal cuando viene de "Nuevos") y se… [→ Contexto_Base_Web.md §37B275]
  lista.guerraCongelada = guerraCongeladaIR; // PF125: true en entrenamiento (lunes a miércoles); el frontend rotula «Última guerra»
  lista.semanasGuerra = Object.keys(fechaMasRecientePorSemana)
    .map(Number)
    .sort(function (a, b) { return a - b; })
    .map(function (numSemana) { return Utilities.formatDate(fechaMasRecientePorSemana[numSemana], tz, 'dd/MM/yyyy'); });

  return lista;
}

// ----- Público: perfil del jugador y comparador -----

// AVISOS ABIERTOS — TROFEOS DE GUERRA vs V_GUERRA (27-sep-2026). AVISO 9 RESUELTO: la barra 'Trofeos guerra' de Requisitos usaba DC.V_GUERRA (victorias de guerra, un conteo) en vez de trofeos/fame; ahora recibe `fameSemana` (GC.FAME de la hoja Guerra) y el parámetro se renombró a trofeosGuerra; DC.V_GUERRA no se tocó. AVISO 10 VERIFICACIÓN ABIERTA: el perfil a veces muestra '4 ataques' con '0 trofeos' el mismo día; PENDIENTE capturar Tag, fecha y valores de ATAQUES_HOY/FAME de la hoja Guerra antes de volver a atacar. Detalle en el .md. [→ Contexto_Base_Web.md §37B056]
// _webProgresoRequisitos(clanNombre, ataquesSemana, trofeosGuerra, torneosTotal, ataquesExentos): PF640: con domingo opcional las medallas exigidas bajan al 75 %; compara ataques de la semana y trofeos de guerra contra CR_Lista (Ascensos y Descensos) de SU clan; FIX 27-sep-2026: tercer parámetro renombrado de vGuerra a trofeosGuerra (llamador pasa fameSemana); MIGRADO 14-sep-2026 a _getRequisitosCambioRangoBloqueCategoria() (par vigente de CR_Lista, sin respaldo a T_Requisitos desde 17-sep); `torneos` y `reaccion` eliminados; ataques pasa a ataquesMiembro/Veterano/Colider (perfil.html aún espera `ataques` plano); NUEVO 19-sep-2026: quinto parámetro ataquesExentos (4 por día opcional) que baja `requerido` y agrega `exentos`. Detalle en el .md. [→ Contexto_Base_Web.md §37B057]
function _webProgresoRequisitos(clanNombre, ataquesSemana, trofeosGuerra, torneosTotal, ataquesExentos, ataquesEnOpcionales, fameEnOpcionales) {
  var exentos = Math.max(0, Number(ataquesExentos) || 0);
  // PF641 (3-dic-2026): `actual` es siempre el total real (16/12 si jugó el domingo opcional); `cumple` sale de descontar lo hecho en el día opcional (la exoneración es solo de ese domingo). Quien dejó un día de jueves a sábado y jugó el domingo opcional ve 12/12 pero `cumple:false`. [→ Contexto_Base_Web.md §PF641]
  var ataquesContables = Math.max(0, (Number(ataquesSemana) || 0) - (Number(ataquesEnOpcionales) || 0));
  var medallasContables = Math.max(0, (Number(trofeosGuerra) || 0) - (Number(fameEnOpcionales) || 0));
  // PF640 (3-dic-2026, pedido de la usuaria): las medallas exigidas esta semana bajan al 75 % si el clan cruzó la meta antes del domingo (4 ataques exentos = 1 día de 4 = 1/4). [→ Contexto_Base_Web.md §PF640]
  var factorMedallas = Math.max(0, 1 - exentos / 16);
  function medallasRequeridas(q) { return _medallasExigidas_(q, factorMedallas); }
  // Bloque de un requisito de Ataques ({qty, activo} de CR_Lista) con la exención aplicada.
  function bloqueAtaques(req) {
    var q = Number(req.qty);
    var requerido = (exentos > 0 && isFinite(q) && q > 0) ? Math.max(0, q - exentos) : req.qty;
    return {
      requerido: requerido,
      activo:    req.activo,
      actual:    ataquesSemana,
      exentos:   exentos,
      cumple:    ataquesContables >= (Number(requerido) || 0) // PF641
    };
  }
  function bloqueMedallas(req) { // PF641
    var requerido = medallasRequeridas(req.qty);
    return { requerido: requerido, activo: req.activo, actual: trofeosGuerra, cumple: medallasContables >= (Number(requerido) || 0) };
  }
  function bloqueParaCategoria(nombreCategoria) {
    var bloque = _getRequisitosCambioRangoBloqueCategoria(nombreCategoria);
    var deEsteClan = null;
    for (var i = 0; i < bloque.length; i++) {
      if (String(bloque[i].clan || '').trim() === String(clanNombre || '').trim()) {
        deEsteClan = bloque[i];
        break;
      }
    }
    if (!deEsteClan) return null;
    return {
      minTMiembro:     bloqueMedallas(deEsteClan.minTMiembro),
      minTVeterano:    bloqueMedallas(deEsteClan.minT),
      minTColider:     bloqueMedallas(deEsteClan.minTColider),
      ataquesMiembro:  bloqueAtaques(deEsteClan.ataquesMiembro),
      ataquesVeterano: bloqueAtaques(deEsteClan.ataquesVeterano),
      ataquesColider:  bloqueAtaques(deEsteClan.ataquesColider),
      miembroActivo:   { activo: deEsteClan.miembroActivo.activo }
    };
  }

  return {
    ascensos:  bloqueParaCategoria('Ascensos'),
    descensos: bloqueParaCategoria('Descensos')
  };
}

// _webCaminoLeyendas(liga, trofeos, rango): versión estructurada de _formatearCaminoLeyendas() (44_BotWhatsApp.gs), misma regla en cascada (vacío = 0): Liga 0 -> null; sin trofeos -> {liga}; sin rango -> {liga, trofeos}; todos -> {liga, trofeos, rango}. [→ Contexto_Base_Web.md §37B058]
function _webCaminoLeyendas(liga, trofeos, rango) {
  var ligaNum = Number(liga) || 0;
  if (ligaNum === 0) return null;
  var resultado = { liga: liga };
  var trofeosNum = Number(trofeos) || 0;
  if (trofeosNum === 0) return resultado;
  resultado.trofeos = trofeos;
  var rangoNum = Number(rango) || 0;
  if (rangoNum === 0) return resultado;
  resultado.rango = rango;
  return resultado;
}

// _webPerfilJugador(tagBuscado, opciones): perfil público de un jugador: identidad + stats de guerra de la semana actual + progreso vs requisitos de ascenso/descenso de su clan + extendido (FASE 1.5, ver _webPerfilExtendido()); NO incluye celular ni datos de contacto (exclusivo del endpoint CONTACTOS_TOKEN). FASE 10 (06-sep-2026): incluye mazoActual (mazo real equipado, distinto de las Sugerencias de mazo ext.deck/ext.deck2). FIX 09-sep-2026: un Tag sin fila en Directorio se delega a _webPerfilJugadorSinRegistro() (perfil público de Supercell) en vez de devolver error (los comentarios de admin.html y _webAdminBuscarMiembroSugerencias() ya lo daban por hecho). FIX 23-sep-2026: jugador.guerraSemanaDias = {dias:string[4], ataques, puntaje, puntajeAcumulado, barcos (arrays de 4 con number|null)} | null, desglose diario J/V/S/D de la semana en curso (guerraSemana trae solo el acumulado). CAMBIO 28-sep-2026 (Fase 5b tanda A/A2): 2.º parámetro opcional opciones = {esAdmin}; sin esAdmin una cuenta de la hoja Inactivos o con Estado 'Inactivo' en Directorio responde como un Tag sin registro ('Sin registro con nosotros'); con esAdmin:true sale con estado 'Inactivo'. @param tagBuscado, opciones; @returns {{ok, error?, jugador?}} [→ Contexto_Base_Web.md §37B117]
function _webPerfilJugador(tagBuscado, opciones) {
  var hallazgo = _webBuscarFilaDirectorioPorTagConOrigen(tagBuscado);
  var fila = hallazgo ? hallazgo.fila : null;
  if (!fila) return _webPerfilJugadorSinRegistro(tagBuscado);
  // CAMBIO 28-sep-2026 (Fase 5b tanda A, decisión del usuario): una cuenta de la hoja Inactivos solo se ve como "Inactivo" con sesión de admin (opciones.esAdmin, ver doGet en 38_Web_Endpoints.gs); para el resto sale igual que un Tag sin registro. Ver AVISOS ABIERTOS (A1 a A4) al inicio del archivo. [→ Contexto_Base_Web.md §37B118]
  var esAdminPerfil = !!(opciones && opciones.esAdmin);
  // CAMBIO 28-sep-2026 (Fase 5b tanda A2, "todos los inactivos se ocultan para los no admin"): además de la hoja Inactivos se oculta cualquier fila con Estado 'Inactivo' (administradores inactivos, que viven en Directorio; ver _webAdminCuentasInactivas()), con el mismo criterio de texto (Estado con trim) y sin distinguir mayúsculas. [→ Contexto_Base_Web.md §37B119]
  var esInactivoPerfil = hallazgo.origen === 'inactivos'
    || String(fila[DC.ESTADO - 1] || '').trim().toLowerCase() === 'inactivo';
  if (esInactivoPerfil && !esAdminPerfil) {
    return _webPerfilJugadorSinRegistro(tagBuscado, { sinDatosDrive: true });
  }

  var tag         = String(fila[DC.TAG      - 1] || '');
  var nombre      = String(fila[DC.NOMBRE   - 1] || '');
  var clanNombre  = String(fila[DC.CLAN     - 1] || '');
  var rango       = String(fila[DC.RANGO    - 1] || '');
  var vGuerra     = Number(fila[DC.V_GUERRA - 1]) || 0;
  var torneos     = Number(fila[DC.TORNEOS  - 1]) || 0;
  var copas       = Number(fila[DC.COPAS    - 1]) || 0;
  var estado      = String(fila[DC.ESTADO   - 1] || '');

  // ---- Ataques de la semana en curso + historial de Ranking en el clan, ambos desde la hoja Guerra (una sola pasada) ----; FIX 04-sep-2026 (Ranking del clan de perfil.html): la gráfica esperaba ext.historialRanking = [{semana, ranking}, ...] y el backend solo mandaba ext.rankingClan (el actual); GC.RANKING existe fila por fila en Guerra (un valor por Tag y día, GUERRA_HEADERS en 17_GuerraSheet.gs) y como la hoja solo retiene la TEMPORADA ACTUAL (el resto se purga a Backup_Guerra.csv, _purgarTemporadasAnterioresGuerra()), el historial cubre los días ya jugados de la temporada en curso; ampliarlo a varias temporadas requeriría leer Backup_Guerra.csv y no vale la pena para una vista rápida. FIX 15-sep-2026 (barrido web->CSV): la lectura pasa por _obtenerFilasConFallbackCSV() (01_Config_Global.gs), mismo helper y Backup_Guerra.csv que _construirIngresosRecientesUnificado()/_webAportesRecientes(), para caer al respaldo si la hoja Guerra no está disponible; sigue sin ampliarse a varias temporadas porque el CSV normalmente contiene la misma temporada actual. [→ Contexto_Base_Web.md §37B120]
  var ctx = _getCtx();
  var ataquesSemana = 0, fameSemana = 0, barcosSemana = 0;
  // 03-nov-2026 (pedido usuaria, revisión de secciones que no congelaban): de lunes a miércoles (entrenamiento) la semana nueva todavía no tiene días de guerra, así que guerraSemana salía en 0 y ataquesMax en 0 (el comparador de directorio.html y la cabecera de perfil.html mostraban 0 sin tope). Se congela con la misma idea de §PF125: referencia = el domingo anterior (periodIndex - periodIndex%7 - 1), con la temporada más alta que no sea futura (el periodIndex se repite entre temporadas). Solo cambia lo que se MUESTRA en guerraSemana; ataquesSemana/fameSemana/barcosSemana siguen siendo los de la semana en curso porque alimentan _webProgresoRequisitos() junto con los ataques exentos, que sí son de la semana en curso. [→ Contexto_Base_Web.md §PF125]
  var perfilCongelado = !esDiaGuerraIdx(ctx.periodIndex);
  var perfilPIdxDomingo = Number(ctx.periodIndex) - (Number(ctx.periodIndex) % 7) - 1;
  // FIX (03-nov-2026, pedido de la usuaria: el rótulo de admin.html seguía en «Ataques/sem» con 0 ataques): el primer lunes de una temporada nueva el periodIndex se reinicia (T27 empieza en 0), así que la fórmula de arriba da -1 y no existe esa fila: guerraSemana salía en 0 y ataquesMax en 0. En ese caso el domingo anterior es el último de la temporada previa: 7 × (lunes que tuvo su mes) - 1, igual que _getSemanasTemporada(), y solo vale una fila de esa temporada. [→ Contexto_Base_Web.md §PF125]
  var perfilTempDomingoMax = Number(ctx.temporada);
  var perfilDomingoTempPrevia = false;
  if (perfilCongelado && perfilPIdxDomingo < 0) {
    var plTempPrevia = primerLunesTemporada(CFG.REF_DEFAULT, Number(ctx.temporada) - 1);
    var semanasTempPrevia = (plTempPrevia && !isNaN(plTempPrevia.getTime())) ? (lunesEnMes(plTempPrevia.getFullYear(), plTempPrevia.getMonth()) || 0) : 0;
    if (semanasTempPrevia > 0) {
      perfilPIdxDomingo = semanasTempPrevia * 7 - 1;
      perfilTempDomingoMax = Number(ctx.temporada) - 1;
      perfilDomingoTempPrevia = true;
    }
  }
  var perfilCongTemp = -1, perfilCongAtaques = 0, perfilCongFame = 0, perfilCongBarcos = 0;
  var historialRanking = [];
  var diasGuerraSemana = {}; // 19-sep-2026: { offsetDia(0-3): {pIdx, clan} } de la semana en curso, para los exentos
  // FIX 23-sep-2026 (perfil.html, minigráficos "Ataques de la semana" y "Fame de la semana", eje X J/V/S/D): { offsetDia(0-3): {ataques, puntaje, barcos} } de la semana en curso, valor de CADA día suelto (no el acumulado ataquesSemana/fameSemana/barcosSemana); 'ataques' sale de GC.ATAQUES_HOY (GC.ATAQUES_SEM es acumulado); 'puntaje' (Fame) y 'barcos' de GC.FAME/GC.BARCOS; CORREGIDO 11-oct-2026: esas dos columnas son ACUMULADAS de la semana (no del día), se convierten con _diarioDesdeAcumuladoGuerra_() (antes se decía que eran del día; ver guerra.html "Valores diarios", "Sem 1 Puntaje trae 500 400 700 600", y en _webHistorialGuerraComparador()); mismo filtro "esta semana" (ctx.temporada + ctx.sectionIndex) que diasGuerraSemana, por lo que el dato se ve congelado de lunes a miércoles hasta que empiece la guerra del jueves y ctx.sectionIndex avance. [→ Contexto_Base_Web.md §37B121]
  var guerraSemanaDiasVals = {};
  var ss = _getSs();
  var tz = Session.getScriptTimeZone() || 'America/Lima';
  var lecturaGuerraPerfil = _leerFilasGuerraDeTag_(ss, cleanTag(tag)); // 11-oct-2026: CSV (todas las temporadas) + hoja viva (temporada actual); antes solo la hoja
  var dataGuerra = lecturaGuerraPerfil.filas;
  if (dataGuerra.length) {
    // 21-oct-2026 (pedido usuaria, caso Chistris #2GG8PJ8GC): una fila de un día de guerra con Ranking vacío (las del Origen «Reconstruido», p. ej. el jueves 04/06/2026) se manda también al historial cuando ese día NO tiene otra fila con Ranking > 0. Antes se descartaban todas y el día quedaba sin registro, así que el viernes heredaba los ataques acumulados del jueves y la gráfica mostraba 6. Si el día sí tiene una fila con Ranking, la vacía se sigue descartando: en el Backup (21-oct-2026), de 2 103 filas con Ranking vacío o 0, 104 son hermanas de una fila con Ranking del mismo día y dejarlas pasar haría que la reconstruida pise a la real (el frontend se queda con la última fila de cada día); las otras 1 999 son la única fila de su día y pasan a verse. Clave = Temporada + PeriodIndex (el PeriodIndex se repite entre temporadas). [→ Contexto_Base_Web.md §PF159]
    var diasConRankingPerfil = {};
    for (var iRk = 0; iRk < dataGuerra.length; iRk++) {
      if (cleanTag(dataGuerra[iRk][GC.TAG - 1]) !== cleanTag(tag)) continue;
      if (Number(dataGuerra[iRk][GC.RANKING - 1]) > 0) {
        diasConRankingPerfil[String(dataGuerra[iRk][GC.TEMPORADA - 1]) + '|' + String(Number(dataGuerra[iRk][GC.PERIOD_IDX - 1]))] = true;
      }
    }
    for (var i = 0; i < dataGuerra.length; i++) {
      if (cleanTag(dataGuerra[i][GC.TAG - 1]) !== cleanTag(tag)) continue;

      // Ranking de ESE día puntual si la fila trae uno (0/vacío = sin dato, ej. día de entrenamiento); "semana" en formato fecha real dd/MM/yyyy como historialSemanal en otros endpoints (ver _webIngresosRecientes()), para que el orden alfabético del frontend (renderRankingChart(), perfil.html) coincida con el cronológico dentro de la temporada. [→ Contexto_Base_Web.md §37B122]
      var rankingDia = Number(dataGuerra[i][GC.RANKING - 1]) || 0;
      var pIdxCeldaHist = dataGuerra[i][GC.PERIOD_IDX - 1];
      var pIdxHist = (pIdxCeldaHist === '' || pIdxCeldaHist == null || !isFinite(Number(pIdxCeldaHist))) ? null : Number(pIdxCeldaHist);
      var sinRankingPeroUnicaDelDia = rankingDia <= 0 && pIdxHist !== null && esDiaGuerraIdx(pIdxHist) &&
        !diasConRankingPerfil[String(dataGuerra[i][GC.TEMPORADA - 1]) + '|' + String(pIdxHist)]; // 21-oct-2026 [→ Contexto_Base_Web.md §PF159]
      if (rankingDia > 0 || sinRankingPeroUnicaDelDia) {
        var fechaDia = dataGuerra[i][GC.FECHA - 1];
        var semanaTxt = (fechaDia instanceof Date && !isNaN(fechaDia.getTime()))
          ? Utilities.formatDate(fechaDia, tz, 'dd/MM/yyyy')
          : String(fechaDia || '');
        // FIX 09-sep-2026 (perfil.html, renderMetricaSemanal()/renderMetricasSemanales(): "solo se está mostrando evolución de ranking, falta ataques, puntaje y barcos"): el frontend ya esperaba 'ataques', 'puntaje' y 'barcos' en cada entrada de historialRanking (oculta la tarjeta si no llegan); se agregan con la misma fila/día que 'ranking' (GC.ATAQUES_SEM/GC.FAME/GC.BARCOS, point-in-time de ese día en vez de filtrados al periodIndex actual); 'puntaje' = Fame; un día de entrenamiento sin fila de guerra queda sin entrada (no se inventa un 0). [→ Contexto_Base_Web.md §37B123]
        var etiquetaDiaRK = _etiquetaTemporadaSemanaDia_(dataGuerra[i][GC.TEMPORADA - 1], dataGuerra[i][GC.SEMANA - 1], dataGuerra[i][GC.PERIOD_IDX - 1]); // 20-oct-2026 (pedido usuaria): temporada, semana y día para el tooltip de cada punto. [→ Contexto_Base_Web.md §PF133]
        historialRanking.push({
          semana:  semanaTxt,
          temporada:    etiquetaDiaRK ? etiquetaDiaRK.temporada    : null,
          semanaGuerra: etiquetaDiaRK ? etiquetaDiaRK.semanaGuerra : null,
          diaGuerra:    etiquetaDiaRK ? etiquetaDiaRK.diaGuerra    : null,
          ranking: rankingDia > 0 ? rankingDia : null, // 21-oct-2026: null cuando la fila no tiene Ranking (la gráfica de Ranking ignora esos días). [→ Contexto_Base_Web.md §PF159]
          // 21-oct-2026 (pedido usuaria, caso Chistris #2GG8PJ8GC): PeriodIndex de la fila. perfil.html (_historialDiasGuerra(), _periodIndexRegistro()) ya lo leía pero el backend no lo mandaba; sin él ubica cada día por la fecha, y la captura del jueves tomada de madrugada del viernes (fecha 04/09, PeriodIndex 31) pisaba a la del viernes (04/09, PeriodIndex 32): la gráfica mostraba 8 ataques en vez de 4 y 4. null si la celda está vacía. [→ Contexto_Base_Web.md §PF159]
          periodIndex: pIdxHist,
          ataques: Number(dataGuerra[i][GC.ATAQUES_SEM - 1]) || 0,
          puntaje: Number(dataGuerra[i][GC.FAME - 1]) || 0,
          barcos:  Number(dataGuerra[i][GC.BARCOS - 1]) || 0,
          copas:   Number(dataGuerra[i][GC.COPAS  - 1]) || 0, // 12-oct-2026: copas de ese día (0 = sin dato, filas anteriores a la columna). [→ Contexto_Base_Web.md §PF061]
          clanTag: _getClanTagByName(String(dataGuerra[i][GC.CLAN - 1] || '').trim()), // PF406: aditivo; Guerra guarda solo el nombre, el Tag sale del resolvedor
          clan:    String(dataGuerra[i][GC.CLAN - 1] || '').trim() // 19-oct-2026 (pedido usuaria): clan donde estaba la cuenta ESE día (columna Clan de la fila de Guerra), para que las gráficas de perfil.html no muestren siempre el clan actual. [→ Contexto_Base_Web.md §PF126]
        });
      }

      // 19-sep-2026: se anotan los días de guerra de ESTA semana (temporada real + Semana en curso) para calcular más abajo los ataques exonerados por día opcional; mismo criterio que _getAtaquesYExentosSemanaActualPorTag() (28_Torneos_Docs.gs): un día es opcional cuando el clan ya había cruzado la meta al empezar ese día (_clanYaCruzoMetaEnPeriodo(), 22_ControlCalendario.gs). [→ Contexto_Base_Web.md §37B124]
      var pIdxFilaGuerra = Number(dataGuerra[i][GC.PERIOD_IDX - 1]) || 0;
      if (String(dataGuerra[i][GC.TEMPORADA - 1]) === String(ctx.temporada) &&
          ((Number(dataGuerra[i][GC.SEMANA - 1]) || 1) - 1) === ctx.sectionIndex &&
          esDiaGuerraIdx(pIdxFilaGuerra)) {
        var offsetDiaGuerraSem = (pIdxFilaGuerra % 7) - 3;
        diasGuerraSemana[offsetDiaGuerraSem] = {
          pIdx: pIdxFilaGuerra,
          clan: String(dataGuerra[i][GC.CLAN - 1] || '')
        };
        // FIX 23-sep-2026: ataques/fame/barcos DE ESE día puntual (ver guerraSemanaDiasVals más arriba); no confundir con ataquesSemana/fameSemana/barcosSemana, el acumulado de toda la semana hasta HOY. [→ Contexto_Base_Web.md §37B125]
        guerraSemanaDiasVals[offsetDiaGuerraSem] = {
          ataques: Number(dataGuerra[i][GC.ATAQUES_HOY - 1]) || 0,
          puntaje: Number(dataGuerra[i][GC.FAME        - 1]) || 0,
          barcos:  Number(dataGuerra[i][GC.BARCOS      - 1]) || 0
        };
      }

      if (perfilCongelado && Number(dataGuerra[i][GC.PERIOD_IDX - 1]) === perfilPIdxDomingo) {
        var tempCongPerfil = Number(dataGuerra[i][GC.TEMPORADA - 1]) || 0;
        if (tempCongPerfil && (perfilDomingoTempPrevia ? tempCongPerfil === perfilTempDomingoMax : tempCongPerfil <= perfilTempDomingoMax) && tempCongPerfil >= perfilCongTemp) {
          perfilCongTemp    = tempCongPerfil;
          perfilCongAtaques = Number(dataGuerra[i][GC.ATAQUES_SEM - 1]) || 0;
          perfilCongFame    = Number(dataGuerra[i][GC.FAME        - 1]) || 0;
          perfilCongBarcos  = Number(dataGuerra[i][GC.BARCOS      - 1]) || 0;
        }
      }
      if (Number(dataGuerra[i][GC.PERIOD_IDX - 1]) !== ctx.periodIndex) continue;
      // ATAQUES_SEM ya viene acumulado por el proceso de guerra (17_GuerraSheet.gs): se toma tal cual, sin volver a sumar por día. [→ Contexto_Base_Web.md §37B126]
      ataquesSemana = Number(dataGuerra[i][GC.ATAQUES_SEM - 1]) || 0;
      fameSemana    = Number(dataGuerra[i][GC.FAME        - 1]) || 0;
      barcosSemana  = Number(dataGuerra[i][GC.BARCOS      - 1]) || 0;
    }
  }

  // 19-sep-2026: ataques exonerados de ESTA semana = 4 por cada día opcional (el clan ya había cruzado la meta al empezar ese día); bajan lo EXIGIDO en _webProgresoRequisitos(); lo que hizo el jugador no se infla (12 ataques siguen siendo 12: se muestra 12/12, no 16/16); un día sin fila del jugador en Guerra no cuenta. [→ Contexto_Base_Web.md §37B127]
  var ataquesExentos = 0, ataquesEnOpcPerfil = 0, fameEnOpcPerfil = 0;
  // PF641 (3-dic-2026, pedido de la usuaria): la exoneración es solo de ese domingo opcional; lo que el jugador haga en él no cubre lo que falte de jueves a sábado. Se copia guerraSemanaDiasVals porque aquí todavía trae Fame y barcos acumulados (más abajo se convierte a diario en el original).
  var guerraDiasCopiaOpc = JSON.parse(JSON.stringify(guerraSemanaDiasVals));
  _diarioDesdeAcumuladoGuerra_(guerraDiasCopiaOpc);
  // PF729: el domingo es opcional solo si el clan del jugador (el de su último día antes del domingo) ya había cruzado.
  var filasSemOpc = Object.keys(diasGuerraSemana).map(function (k) { return diasGuerraSemana[k]; });
  for (var offDiaGuerra in diasGuerraSemana) {
    var diaGuerraSem = diasGuerraSemana[offDiaGuerra];
    if (_pIdxPuedeSerDiaOpcional_(diaGuerraSem.pIdx) && _domingoOpcionalJugador_(filasSemOpc, diaGuerraSem.pIdx, function (c) {
      return _clanYaCruzoMetaEnPeriodo(c, diaGuerraSem.pIdx, String(ctx.temporada), true);
    })) {
      ataquesExentos += 4;
      var vDiaOpc = guerraDiasCopiaOpc[offDiaGuerra];
      if (vDiaOpc) {
        ataquesEnOpcPerfil += Math.min(4, Number(vDiaOpc.ataques) || 0);
        fameEnOpcPerfil    += Number(vDiaOpc.puntaje) || 0;
      }
    }
  }

  // FIX 27-sep-2026 (AVISO 9 RESUELTO, confirmado por el usuario): DC.V_GUERRA es "Victorias de guerra" (conteo de batallas ganadas), no trofeos/fame; la barra "Trofeos guerra" de Requisitos compara fameSemana (de GC.FAME, trofeo real de guerra acumulado hasta hoy en la semana en curso) en vez de vGuerra; ver AVISO 9 (37B056). [→ Contexto_Base_Web.md §37B128]
  // PF641 (corregido el mismo día): «actual» es el total real (16/12 si atacó el domingo opcional); lo hecho ese domingo solo se descuenta para decidir `cumple` (12/12 con un jueves sin atacar sale incompleto).
  var progreso = _webProgresoRequisitos(clanNombre, ataquesSemana, fameSemana, torneos, ataquesExentos, ataquesEnOpcPerfil, fameEnOpcPerfil);
  var extendido = _webPerfilExtendido(fila, esAdminPerfil);
  if (historialRanking.length) extendido.historialRanking = historialRanking;
  // 22-nov-2026 (pedido de la usuaria): semanas en clanes externos (total por semana y clan) para las gráficas de perfil.html; solo con sesión de admin. [→ Contexto_Base_Web.md §PF066]
  if (esAdminPerfil) {
    var semanasExternasPerfil = _semanasExternasDeJugadorSeguro_(tag);
    if (semanasExternasPerfil.length) extendido.semanasExternas = semanasExternasPerfil;
  }

  // FIX 23-sep-2026 (perfil.html, minigráficos de ataques y Fame): arma guerraSemanaDias desde guerraSemanaDiasVals; null en un día = todavía no jugado (entrenamiento o día de guerra futuro de esta semana), el frontend lo pinta como hueco, no como 0; 'puntajeAcumulado' es la segunda serie pedida para el gráfico de Fame ("diario y acumulado semanal"): suma corriente de 'puntaje'; un día sin dato repite el acumulado del último día con dato (línea plana) y si ningún día anterior tuvo dato queda null. [→ Contexto_Base_Web.md §37B129]
  var DIAS_GUERRA_PERFIL = ['Jueves', 'Viernes', 'Sábado', 'Domingo'];
  var guerraSemanaDias = null;
  if (Object.keys(guerraSemanaDiasVals).length) {
    _diarioDesdeAcumuladoGuerra_(guerraSemanaDiasVals); // 11-oct-2026: Fame y barcos de la hoja Guerra son acumulados; aquí se pasan a valor de cada día (puntajeAcumulado, abajo, vuelve a ser la suma real)
    var acumFamePerfil = 0, huboFamePerfil = false;
    var puntajeAcumuladoPerfil = [0, 1, 2, 3].map(function (d) {
      var vDia = guerraSemanaDiasVals[d];
      if (vDia) { acumFamePerfil += vDia.puntaje; huboFamePerfil = true; }
      return huboFamePerfil ? acumFamePerfil : null;
    });
    guerraSemanaDias = {
      dias:             DIAS_GUERRA_PERFIL,
      ataques:          [0, 1, 2, 3].map(function (d) { return guerraSemanaDiasVals[d] ? guerraSemanaDiasVals[d].ataques : null; }),
      puntaje:          [0, 1, 2, 3].map(function (d) { return guerraSemanaDiasVals[d] ? guerraSemanaDiasVals[d].puntaje : null; }),
      puntajeAcumulado: puntajeAcumuladoPerfil,
      barcos:           [0, 1, 2, 3].map(function (d) { return guerraSemanaDiasVals[d] ? guerraSemanaDiasVals[d].barcos : null; })
    };
  }

  return {
    ok: true,
    jugador: {
      tag: tag, nombre: nombre, clan: clanNombre, rango: rango, estado: estado,
      clanTag: String(fila[DC.CLAN_TAG - 1] || ''), // PF406: aditivo, junto a clan
      vGuerra: vGuerra, torneos: torneos, copas: copas,
      // FIX 03-sep-2026 ("Vigencia [última conexión] debe mostrarse también en el perfil"): mismo criterio que el fix gemelo en _webRosterCalcular/_construirIngresosRecientesUnificado; la columna ya existía en Directorio (DC.VIGENCIA), solo faltaba exponerla. [→ Contexto_Base_Web.md §37B130]
      vigencia: fila[DC.VIGENCIA - 1] || '',
      // FIX 05-sep-2026 (Cara a cara, ver _calcAtaquesMaxSemana()): ataquesMax es el tope esperado de ataques a estas alturas de la semana de guerra (0 en día de entrenamiento, sin tope que mostrar). [→ Contexto_Base_Web.md §37B131]
      // 03-nov-2026: en entrenamiento (lunes a miércoles) salen los valores del domingo anterior y ataquesMax = 16 (tope de la semana completa); congelada:true le dice al frontend que rotule «Última guerra». Si la cuenta no jugó ese domingo, salen 0 y es correcto. [→ Contexto_Base_Web.md §PF125]
      guerraSemana: perfilCongelado
        ? { ataques: perfilCongAtaques, fame: perfilCongFame, barcos: perfilCongBarcos, ataquesMax: _calcAtaquesMaxSemana(perfilPIdxDomingo), congelada: true }
        : { ataques: ataquesSemana, fame: fameSemana, barcos: barcosSemana, ataquesMax: _calcAtaquesMaxSemana(ctx.periodIndex), congelada: false },
      // FIX 23-sep-2026: desglose diario J/V/S/D para los dos minigráficos nuevos de perfil.html (ver su construcción más arriba); null si esta semana todavía no tiene ningún día de guerra jugado (p. ej. entrenamiento del lunes), el frontend oculta esos cuadritos. [→ Contexto_Base_Web.md §37B132]
      guerraSemanaDias: guerraSemanaDias,
      progreso: progreso,
      extendido: extendido,
      // FASE 10 (06-sep-2026): null si todavía no hay datos de Cards_2 para este Tag; ver docblock de _webMazoActualDesdeCards2(). [→ Contexto_Base_Web.md §37B133]
      mazoActual: _webMazoActualDesdeCards2(tag),
      // 6-nov-2026 (§PF393): puesto en el ranking de Camino de Leyendas de Perú y global (semanal, lunes); null si no figura y perfil.html oculta la sección. [→ Contexto_Base_Web.md §PF393]
      ranking: _rankingsDeJugadorSeguro_(tag)
    }
  };
}

/** _rankingsDeJugadorSeguro_(tag) (§PF393): _rankingsDeJugador_() que nunca lanza error; si el índice no se puede leer devuelve null y el perfil sigue sin esa sección. */
function _rankingsDeJugadorSeguro_(tag) {
  try {
    return _rankingsDeJugador_(tag);
  } catch (e) {
    Logger.log('[WebAPI] _rankingsDeJugador_ falló para ' + tag + ': ' + e.message);
    return null;
  }
}

/**
 * _semanasExternasDeJugadorSeguro_(tag) (22-nov-2026, pedido de la usuaria: «añadir los puntos externos a las gráficas de perfil.html»; solo admins).
 * Devuelve las semanas de guerra que el jugador hizo en un clan EXTERNO (no de CFG.TERNA_TAGS), leídas de las filas `externa: true` de su JSON individual de RoyaleAPI
 * (§PF340: total por semana y clan; nunca están en Backup_Guerra.csv ni en la hoja Guerra). Cada elemento: { temporada, semana, fecha, clan, clanTag, ataques, fame, barcos }
 * (temporada = temporadaInterna; semana = semana de guerra 1-based; un dato ausente va como null). 22-nov-2026: cada elemento trae también `temporadaRoyaleAPI` (null si el registro no la tiene): perfil.html la necesita porque hasta la temporada 104, semana 2, la columna «Decks used» del perfil de RoyaleAPI sumaba también los mazos de los días de entrenamiento (tope 28 en vez de 16) y esas semanas no son anomalías. `fecha` (dd/MM/yyyy) es el DOMINGO de esa semana, que es donde perfil.html pone el punto:
 * esas filas no traen fecha, así que sale de calcDiaGuerraIdx(CFG.REF_DEFAULT, temporada, (semana-1)*7+6), la misma cuenta con la que _fechaATemporadaSemana() etiqueta los puntos de las gráficas
 * (comprobada contra Backup_Guerra.csv: 40 617 filas coinciden y 786 difieren un día porque su Fecha es la de captura); si no se puede calcular va null y el frontend ignora esa semana.
 * Nunca lanza error: si el archivo no existe o falla, devuelve [].
 * Solo la llama _webPerfilJugador() con esAdmin: un no admin nunca recibe estos datos (misma cautela que sinDatosDrive). [→ Contexto_Base_Web.md §PF066]
 */
function _semanasExternasDeJugadorSeguro_(tag) {
  try {
    var historial = _cargarHistorialGuerraIndividual('#' + cleanTag(tag)); // el índice de archivos usa el Tag con # (como en 15_DeteccionInfiltrados.gs)
    if (!historial || !Array.isArray(historial.registros)) return [];
    function _num(v) { return (v === undefined || v === null || v === '' || !isFinite(Number(v))) ? null : Number(v); }
    var tzExt = Session.getScriptTimeZone() || 'America/Lima';
    var refExt = CFG.REF_DEFAULT;
    function _domingoDeSemana(temporada, semana) {
      try {
        var d = calcDiaGuerraIdx(refExt, temporada, (semana - 1) * 7 + 6); // periodIndex 6 = domingo de esa semana
        return (d instanceof Date && !isNaN(d.getTime())) ? Utilities.formatDate(d, tzExt, 'dd/MM/yyyy') : null;
      } catch (e2) { return null; }
    }
    return historial.registros
      .filter(function (r) { return r && r.externa === true && isFinite(Number(r.temporadaInterna)) && isFinite(Number(r.semana)); })
      .map(function (r) {
        return {
          temporada: Number(r.temporadaInterna), temporadaRoyaleAPI: _num(r.temporadaRoyaleAPI), semana: Number(r.semana), fecha: _domingoDeSemana(Number(r.temporadaInterna), Number(r.semana)),
          clan: String(r.clan || ''), clanTag: String(r.clanTag || ''),
          ataques: _num(r.ataques), fame: _num(r.fame), barcos: _num(r.barcos)
        };
      })
      .sort(function (a, b) { return (a.temporada - b.temporada) || (a.semana - b.semana); });
  } catch (e) {
    Logger.log('[WebAPI] _semanasExternasDeJugadorSeguro_ falló para ' + tag + ': ' + e.message);
    return [];
  }
}

/**
 * _semanasRoyaleApiDeJugadorSeguro_(tag) (§PF611, 2-dic-2026, pedido de la usuaria: «que el modal muestre los meses de antes de junio, con un distintivo para no confundir las filas diarias con las de RoyaleAPI»).
 * Devuelve las semanas de guerra del jugador en clanes TERNA leídas de su JSON individual de RoyaleAPI (filas sin `externa`; las de otros clanes no entran: son del ⚠️ de los admins, `_semanasExternasDeJugadorSeguro_`).
 * Cada elemento: { temporada (interna), semana (1-based), fecha ('yyyy-MM-dd', el DOMINGO de esa semana, como en `_semanasExternasDeJugadorSeguro_`), clan, ataques, fame, barcos }. Son totales de la semana, nunca detalle diario.
 * Solo semanas cerradas (`cerrada !== false`) y con `ataques` conocido. Si una semana trae varias filas (el jugador estuvo en dos clanes Terna) se queda con la de más ataques, para que una semana no cuente por ocho días. El nombre del clan sale sin la fecha que RoyaleAPI deja en una segunda línea.
 * Es lo que quita quien llama (_webHistorialGuerraComparador) lo que ya tiene detalle diario. Una lectura de Drive por jugador; se guarda 10 min en la caché del script (el índice de archivos individuales recorre más de 1 000 archivos en cada ejecución nueva). Nunca lanza error: ante cualquier falla devuelve [].
 * [→ Contexto_Base_Web.md §PF611]
 */
function _semanasRoyaleApiDeJugadorSeguro_(tag) {
  try {
    var tagLimpio = cleanTag(tag);
    if (!tagLimpio) return [];
    var guardado = _webCacheado('web_semanas_royaleapi_v2_' + tagLimpio, 600, function () {
      var historial = _cargarHistorialGuerraIndividual('#' + tagLimpio);
      if (!historial || !Array.isArray(historial.registros)) return { semanas: [] };
      var tzApi = Session.getScriptTimeZone() || 'America/Lima';
      function _numApi(v) { return (v === undefined || v === null || v === '' || !isFinite(Number(v))) ? null : Number(v); }
      function _domingoIso(temporada, semana) {
        try {
          var d = calcDiaGuerraIdx(CFG.REF_DEFAULT, temporada, (semana - 1) * 7 + 6); // periodIndex 6 = domingo de esa semana
          return (d instanceof Date && !isNaN(d.getTime())) ? Utilities.formatDate(d, tzApi, 'yyyy-MM-dd') : null;
        } catch (eDom) { return null; }
      }
      var mejorPorSemana = {};
      var ceroSinClub = _cgwFilasCeroSinClubSet_(), offsetRoyale = _getTemporadaOffsetRoyaleApi(); // §PF645
      historial.registros.forEach(function (r) {
        if (!r || r.externa === true || r.cerrada === false) return;
        var t = Number(r.temporadaInterna), s = Number(r.semana), atq = _numApi(r.ataques);
        if (!(isFinite(t) && t > 0 && isFinite(s) && s > 0) || atq === null) return;
        // §PF645: al quitar el detalle diario, esa semana no debe reaparecer como total semanal en cero.
        if (atq === 0 && !_numApi(r.fame) && !_numApi(r.barcos) && ceroSinClub['#' + tagLimpio + '|' + (t + offsetRoyale) + ':' + s] === true) return;
        var k = t + '|' + s, previo = mejorPorSemana[k];
        if (!previo || atq > previo.ataques || (atq === previo.ataques && (_numApi(r.fame) || 0) > (previo.fame || 0))) {
          mejorPorSemana[k] = { temporada: t, semana: s, clan: String(r.clan || '').split('\n')[0].trim(), ataques: atq, fame: _numApi(r.fame) || 0, barcos: _numApi(r.barcos) || 0 };
        }
      });
      var lista = [];
      Object.keys(mejorPorSemana).forEach(function (k) {
        var w = mejorPorSemana[k];
        w.fecha = _domingoIso(w.temporada, w.semana);
        if (w.fecha) lista.push(w); // sin fecha no se puede ordenar en la tabla: se ignora esa semana
      });
      lista.sort(function (a, b) { return (a.temporada - b.temporada) || (a.semana - b.semana); });
      return { semanas: lista };
    });
    return (guardado && Array.isArray(guardado.semanas)) ? guardado.semanas : [];
  } catch (e) {
    Logger.log('[WebAPI] _semanasRoyaleApiDeJugadorSeguro_ falló para ' + tag + ': ' + e.message);
    return [];
  }
}

// _webPerfilJugadorSinRegistro(tagBuscado, opciones): FIX 09-sep-2026 (ver docblock de _webPerfilJugador()): a donde cae _webPerfilJugador() cuando el Tag no tiene fila en Directorio; consulta el perfil PÚBLICO de Supercell (mismo proxy que _webAdminVerificarTag()) para mostrar al menos nombre/clan de cualquier jugador; a propósito sin respaldo de RoyaleAPI (tampoco lo tiene ya _webAdminVerificarTag()): RoyaleAPI bloquea (Cloudflare) las llamadas server-side de Apps Script y solo se puede leer vía el script de Tampermonkey (navegador), ver Tampermonkey.md, y agregarlo sumaba segundos sin posibilidad real de encontrar nada; FIX 09-sep-2026 (mismo día): usaba _apiGet() (3 reintentos), lo que disparaba el error "<!DOCTYPE..." con el proxy dormido, ahora usa _webApiGetRapido() (un solo intento); todo lo que depende de datos internos (guerra, torneos, ascensos, mazo) vuelve en 0/null y renderMiembro() (admin.html) ya lo muestra vacío; sinRegistro:true deja distinguir este caso (hoy el frontend no lo usa). CAMBIO 28-sep-2026 (Fase 5b tanda A): 2.º parámetro opcional opciones = {sinDatosDrive}; si es true no se adjunta extendido.rawClash (lo usa _webPerfilJugador() para las cuentas de Inactivos que ve un no-admin). @param tagBuscado, opciones; @returns {{ok, error?, jugador?}} [→ Contexto_Base_Web.md §37B135]
function _webPerfilJugadorSinRegistro(tagBuscado, opciones) {
  var tagNorm = cleanTag(tagBuscado);
  if (!tagNorm) return { ok: false, error: 'Ingresa un Tag.' };

  var nombrePublico = null, clanPublico = '', clanTagPublico = '';

  // Única fuente: proxy de Supercell, un solo intento (ver _webApiGetRapido()). [→ Contexto_Base_Web.md §37B136]
  var datosApi = _webApiGetRapido('/players/' + encodeTag('#' + tagNorm));
  if (datosApi && datosApi.name) {
    nombrePublico = datosApi.name;
    clanPublico = (datosApi.clan && datosApi.clan.name) || '';
    // PF406: clanTag solo si el clan es Terna (criterio 4 del consolidado: vacío si no es Terna); un clan externo queda con nombre y sin Tag.
    clanTagPublico = (datosApi.clan && datosApi.clan.tag) ? String(datosApi.clan.tag).trim().toUpperCase() : '';
    if (CFG.TERNA_TAGS.indexOf(clanTagPublico) < 0) clanTagPublico = '';
  }

  if (!nombrePublico) {
    return { ok: false, error: 'No encontré ese Tag ni en el Directorio ni en la API de Clash Royale. Verifica que esté bien escrito (incluyendo mayúsculas/minúsculas y los caracteres tras el #), o vuelve a intentar en unos segundos si el proxy se estaba reactivando.' };
  }

  // CONEXIÓN 11-sep-2026: mismo dato de Drive que recibe el flujo con Directorio (ver _webDatosDriveJugador() y su llamada en _webPerfilExtendido()); un jugador sin fila en Directorio igual puede tener snapshot guardado si alguna vez se le consultó /players. FIX 15-sep-2026: mismo renombre .drive -> .rawClash que en _webPerfilExtendido(). [→ Contexto_Base_Web.md §37B137]
  var extendidoSinRegistro = {};
  // CAMBIO 28-sep-2026 (Fase 5b tanda A): con opciones.sinDatosDrive (cuenta de Inactivos vista por un no-admin, ver _webPerfilJugador()) no se adjunta el snapshot de Drive, para que la respuesta no delate que la cuenta tuvo historial con la Familia. [→ Contexto_Base_Web.md §37B138]
  var datosDriveSinRegistro = (opciones && opciones.sinDatosDrive) ? null : _webDatosDriveJugador(tagNorm);
  if (datosDriveSinRegistro) extendidoSinRegistro.rawClash = datosDriveSinRegistro;

  return {
    ok: true,
    jugador: {
      tag: '#' + tagNorm, nombre: nombrePublico, clan: clanPublico, rango: '',
      clanTag: clanTagPublico, // PF406
      estado: 'Sin registro con nosotros', vGuerra: 0, torneos: 0, copas: 0,
      vigencia: '',
      guerraSemana: { ataques: 0, fame: 0, barcos: 0, ataquesMax: 0 },
      // FIX 23-sep-2026: mismo campo nuevo que _webPerfilJugador() (guerraSemanaDias, ver ese docblock); aquí null porque un Tag sin registro en Directorio nunca tiene filas propias en Guerra. [→ Contexto_Base_Web.md §37B139]
      guerraSemanaDias: null,
      progreso: { ascensos: null, descensos: null },
      extendido: extendidoSinRegistro,
      mazoActual: null,
      sinRegistro: true
    }
  };
}

// _webPerfilExtendido(fila): FASE 1.5 (24-ago-2026), paridad de jugadores.html con _respuestaInfoMi(); fila = array DC de 60 columnas; devuelve nivel, copas máx., arena, batallas, racha, Camino de leyendas, logros, coleccionables, donaciones, ranking y enlaces externos; campos numéricos vacíos/0 se omiten. [→ Contexto_Base_Web.md §37B060]
function _webPerfilExtendido(fila, esAdmin) {
  var ext = {
    nivelXp:      String(fila[DC.NIVEL      - 1] || ''),
    nivelCartas:  String(fila[DC.NIVEL2     - 1] || ''),
    copasMax:     Number(fila[DC.COPAS_MAX  - 1]) || 0,
    // FIX 27-sep-2026: la arena pasa por _resolverArenaDesdeCatalogo() (Backup_Arena.csv): Nombre en español, si no Name en inglés, si no el rawName. [→ Contexto_Base_Web.md §37B061]
    arena:        _resolverArenaDesdeCatalogo(fila[DC.ARENA - 1]),
    victorias:    Number(fila[DC.VICTORIAS  - 1]) || 0,
    derrotas:     Number(fila[DC.DERROTAS   - 1]) || 0,
    batallas:     Number(fila[DC.BATALLAS   - 1]) || 0,
    racha:        Number(fila[DC.RACHA      - 1]) || 0,
    caminoLeyendas: _webCaminoLeyendas(fila[DC.CL_LIGA - 1], fila[DC.CL_TROFEOS - 1], fila[DC.CL_RANGO - 1])
  };

  if (fila[DC.VICTORIAS_3C      - 1]) ext.victorias3Coronas   = Number(fila[DC.VICTORIAS_3C      - 1]) || 0;
  if (fila[DC.MAX_VIC_DESAFIOS  - 1]) ext.maxVictoriasDesafios = Number(fila[DC.MAX_VIC_DESAFIOS  - 1]) || 0;
  if (fila[DC.EMOTES            - 1]) ext.emotes               = Number(fila[DC.EMOTES            - 1]) || 0;
  if (fila[DC.BANNERS           - 1]) ext.banners              = Number(fila[DC.BANNERS           - 1]) || 0;
  if (fila[DC.CARTAS_DESAFIOS   - 1]) ext.cartasDesafios       = Number(fila[DC.CARTAS_DESAFIOS   - 1]) || 0;
  if (fila[DC.CARTAS_TORNEOS    - 1]) ext.cartasTorneos        = Number(fila[DC.CARTAS_TORNEOS    - 1]) || 0;
  // FIX 27-sep-2026: el pastel de donaciones había desaparecido para todos porque el guard truthy `if (fila[DC.DON_R - 1])` descartaba el valor real 0; se cambió a 'la celda tiene algo escrito' (las donaciones se resetean semanalmente para todo el clan, de ahí que fallara a todos a la vez); perfil.html exige donacionesRealizadas y donacionesRecibidas != null. [→ Contexto_Base_Web.md §37B062]
  if (fila[DC.DON_R - 1] !== '' && fila[DC.DON_R - 1] !== undefined && fila[DC.DON_R - 1] !== null) {
    ext.donacionesRecibidas = Number(fila[DC.DON_R - 1]) || 0;
  }
  if (fila[DC.DON_D - 1] !== '' && fila[DC.DON_D - 1] !== undefined && fila[DC.DON_D - 1] !== null) {
    ext.donacionesRealizadas = Number(fila[DC.DON_D - 1]) || 0;
  }
  if (fila[DC.RANKING           - 1]) ext.rankingClan          = Number(fila[DC.RANKING           - 1]) || 0;

  var royaleApi = _webUrlPerfilExterno(fila[DC.ROYALE_API - 1], 'royaleapi.com', 'player');
  var cwStats = _webUrlPerfilExterno(fila[DC.CW_STATS - 1], 'cwstats.com', 'player');
  // 24-oct-2026 (PF200, tanda 12): las filas de la hoja Inactivos casi nunca traen esas celdas (1 187 de 1 211 vacías en Backup_Inactivos.csv) y el admin no veía los botones
  // en el perfil de un inactivo. SOLO con `esAdmin` (el visitante no ve inactivos y su respuesta no cambia) se arma el enlace desde el Tag. [→ Contexto_Base_Web.md §PF200]
  if (esAdmin) {
    var tagEnlaces = cleanTag(fila[DC.TAG - 1]);
    if (tagEnlaces) {
      if (!royaleApi) royaleApi = 'https://royaleapi.com/player/' + tagEnlaces;
      if (!cwStats) cwStats = 'https://cwstats.com/player/' + tagEnlaces;
    }
  }
  if (royaleApi) ext.royaleApi = royaleApi;
  if (cwStats) ext.cwStats = cwStats;
  if (fila[DC.DECK   - 1]) ext.deck  = String(fila[DC.DECK   - 1]);
  if (fila[DC.DECK_2 - 1]) ext.deck2 = String(fila[DC.DECK_2 - 1]);
  // Sugerencias de mazo (3) (12-oct-2026): solo cartas con nivel >= máximo entero del nivel promedio ponderado; se arma al vuelo desde Cards_2 (sin columna nueva en Directorio). [→ Contexto_Base_Web.md §PF051]
  // 13-oct-2026: la misma lectura de Cards/Cards_2 también arma ext.mazoCartas (lista compacta de todo el catálogo con el nivel del jugador) para la ventana «Sugerencias de mazo» de perfil.html, que arma la URL en el navegador. ext.deck/deck2/deck3 se conservan mientras no se compruebe esa ventana con un jugador real. [→ Contexto_Base_Web.md §PF070]
  try {
    var mazoPerfil = generarMazoPerfil(fila[DC.TAG - 1]);
    if (mazoPerfil) {
      if (mazoPerfil.mazo3 && mazoPerfil.mazo3.url) {
        ext.deck3 = mazoPerfil.mazo3.url;
        ext.deck3Nivel = mazoPerfil.mazo3.nivelMinimo;
      }
      if (mazoPerfil.cartas && mazoPerfil.cartas.length) ext.mazoCartas = mazoPerfil.cartas;
    }
  } catch (e3) {
    Logger.log('[WebAPI] No se pudo armar la sugerencia de mazo (3) ni la lista de cartas: ' + e3.message);
  }

  // CONEXIÓN 11-sep-2026: campos que Directorio no trae y solo están en el JSON crudo de /players en Drive (ver _webDatosDriveJugador()). FIX 15-sep-2026: se renombra `ext.drive` a `ext.rawClash`, que es lo que perfil.html lee (rawClash(j) busca j.extendido.rawClash); por el desajuste no se mostraba ninguna sección que dependiera de rawClash; cada sección decide sola si mostrarse. [→ Contexto_Base_Web.md §37B063]
  var datosDrive = _webDatosDriveJugador(fila[DC.TAG - 1]);
  if (datosDrive) ext.rawClash = datosDrive;

  // 24-sep-2026: el badge de Camino de Leyendas sale primero del CSV nuevo (temporada actual); si no trae liga queda el valor de Directorio. [→ Contexto_Base_Web.md §37B064]
  try {
    var clNuevo = _webCaminoLeyendasCsv(fila[DC.TAG - 1]);
    if (clNuevo && clNuevo.actual && Number(clNuevo.actual.leagueNumber) > 0) {
      ext.caminoLeyendas = _webCaminoLeyendas(clNuevo.actual.leagueNumber, clNuevo.actual.trophies, clNuevo.actual.rank);
    }
  } catch (eCl) {
    Logger.log('[WebAPI] Camino de Leyendas desde CSV: ' + eCl.message);
  }

  return ext;
}

// _webDatosDriveJugador(tag): conecta el perfil web con la carpeta Drive "Players" (JSON crudo de /players, vía _cargarPlayerDesideDrive() de 09_API_ClashRoyale.gs) y con los CSV web; devuelve un objeto liviano con los MISMOS nombres del JSON de Supercell (rawClash) o null si ninguna fuente trae dato. FIX 15-sep-2026: campos con su nombre original + badges[]; FIX 17-sep-2026: achievements[], cards[], supportCards[], currentDeck[] y currentDeckSupportCards[] (currentDeck es el array CRUDO, no mazoActual), cada campo con su propio if; 21/23-sep-2026: nombreEs (cartas por ID desde Backup_Cards.csv, insignias por Name desde el catálogo Backup_Insignias.csv) y costoOro/cartasSiguienteNivel desde Backup_Cards_3.csv (AVISO 8); trophies, wins, donations, clan, arena, role, etc. no se traen porque ya llegan por Directorio. @param tag; @returns objeto o null. [→ Contexto_Base_Web.md §37B065]
function _webDatosDriveJugador(tag) {
  var tagConNumeral = '#' + cleanTag(tag);
  if (tagConNumeral === '#') return null;

  var datos = _cargarPlayerDesideDrive(tagConNumeral);
  // 24-sep-2026: Camino de Leyendas se lee primero de Backup_CaminoLeyendas.csv (33_CaminoLeyendas.gs); el JSON queda de respaldo. [→ Contexto_Base_Web.md §37B066]
  var clCsv = _webCaminoLeyendasCsv(tagConNumeral);
  // 24-sep-2026: los 5 contadores de la cabecera de estadísticas avanzadas (expLevel/kingTowerLevel/starPoints/expPoints/totalExpPoints) se leen primero de Backup_PerfilWeb.csv (36_PerfilWeb.gs); el JSON queda de respaldo. [→ Contexto_Base_Web.md §37B067]
  var pwCsv = _webPerfilWebCsv(tagConNumeral);
  // 24-sep-2026: progress{} (modos rotativos) se lee primero de Backup_ProgresoEventos.csv (35_ProgresoEventos); a diferencia de Camino de Leyendas/Perfil, el CSV pisa por completo (ver _webAplicarProgresoEventosCsv()); el JSON queda de respaldo. [→ Contexto_Base_Web.md §37B068]
  var peCsv = _webProgresoEventosCsv(tagConNumeral);
  // FIX 24-sep-2026 ("la web no debe depender del JSON"): un JSON ausente equivale a uno vacío y cartas, insignias y logros se arman desde sus CSV aunque no haya JSON (_webCartasCsvPrimero/_webBadgesCsvPrimero/_webLogrosCsvPrimero aceptan respaldo vacío); devuelve null solo si ninguna fuente trae dato. CORRECCIÓN: currentFavouriteCard ya no es solo JSON (_webCartaFavoritaCsvPrimero(), Backup_Cards_2.csv columna Favorita); _fecha y _clan siguen siendo puro JSON. Limitación: sin JSON ni CSV con Favorita no se manda currentFavouriteCard. Costo: un jugador sin JSON ni filas en los CSV chicos lee Cards_2/Insignias_2/Logros_2 antes de devolver null. [→ Contexto_Base_Web.md §37B069]
  if (!datos) datos = {};

  var extra = {};
  // FIX 21-sep-2026: el mapa ID -> nombreEs (Backup_Cards.csv) se arma una sola vez y solo si el JSON trae alguna de las 5 categorías de cartas. 24-sep-2026: las 4 listas de cartas salen primero de Backup_Cards_2.csv y el JSON queda de respaldo; los datos fijos salen de Backup_Cards.csv (39_CartasWeb.gs); si algo falla queda lo del JSON. [→ Contexto_Base_Web.md §37B070]
  var cartasCsv = null;
  try {
    cartasCsv = _webCartasCsvPrimero(tag, datos);
  } catch (eCartasCsv) {
    Logger.log('[WebAPI] _webDatosDriveJugador: listas de cartas desde CSV fallaron (' + eCartasCsv.message + '); se usa el JSON.');
  }
  var listaCartas = function (nombre) {
    if (cartasCsv && Array.isArray(cartasCsv[nombre])) return cartasCsv[nombre];
    return Array.isArray(datos[nombre]) ? datos[nombre] : [];
  };
  // FIX 24-sep-2026: cuál es la carta favorita se busca primero en Backup_Cards_2.csv (columna Favorita, _webCartaFavoritaCsvPrimero() en 39_CartasWeb.gs); datos.currentFavouriteCard del JSON es respaldo si ningún CSV la marca para este tag. [→ Contexto_Base_Web.md §37B071]
  var favoritaCsv = null;
  try {
    favoritaCsv = _webCartaFavoritaCsvPrimero(tag, datos);
  } catch (eFavCsv) {
    Logger.log('[WebAPI] _webDatosDriveJugador: carta favorita desde CSV falló (' + eFavCsv.message + '); se usa el JSON.');
  }
  var cartaFavoritaBase = favoritaCsv || datos.currentFavouriteCard || null;
  var hayCartasParaTraducir = !!cartaFavoritaBase ||
    listaCartas('cards').length || listaCartas('supportCards').length ||
    listaCartas('currentDeck').length || listaCartas('currentDeckSupportCards').length;
  var nombreCartaPorId = hayCartasParaTraducir ? _webMapaNombreCartaPorId() : {};
  var conNombreEs = function (o) { return _webConNombreEs(o, nombreCartaPorId); };
  // FIX 23-sep-2026 (AVISO 8): costos de subida de nivel de Backup_Cards_3.csv, leídos una sola vez y solo si el JSON trae alguna de las 4 listas que los llevan; si el CSV falla o está vacío se sigue sin ellos. [→ Contexto_Base_Web.md §37B072]
  var hayCartasConNivel = !!hayCartasParaTraducir;
  // Catálogo de datos fijos (Backup_Cards.csv), leído una vez por ejecución. [→ Contexto_Base_Web.md §37B073]
  var catalogoCartas = hayCartasConNivel ? _webCatalogoCartasPorId() : {};
  var costosSubida = null;
  if (hayCartasConNivel) {
    try {
      var cs = _construirCostosPorRareza(); // 31_Cards_Mazos.gs, sección E
      if (cs && cs.hayDatos) costosSubida = cs;
    } catch (eCostos) {
      Logger.log('[WebAPI] _webDatosDriveJugador: no se pudo leer Backup_Cards_3.csv (' + eCostos.message + ')');
    }
  }
  // AVISO 7 (24-sep-2026): count, level y evolutionLevel de cada carta salen primero de Backup_Cards_2.csv (por Tag + ID); lo que ese CSV no trae (fila vieja, tag no actualizado, CSV ilegible) queda como venga en el JSON; se lee una vez por jugador; level se manda CRUDO (nivel del CSV menos la diferencia de su rareza) porque perfil.html lo convierte con nivelAppAjustado(); ver _webConCards2Csv(). [→ Contexto_Base_Web.md §37B074]
  var cards2PorId = null;
  if (hayCartasConNivel) {
    try {
      cards2PorId = _webMapaCards2PorId(tag);
    } catch (eCards2) {
      Logger.log('[WebAPI] _webDatosDriveJugador: no se pudo leer Backup_Cards_2.csv (' + eCards2.message + '); se usa el JSON.');
    }
  }
  var conNombreYCosto = function (o) { return _webConCostoSubida(conNombreEs(_webConCards2Csv(_webCartaDesdeCatalogo(o, catalogoCartas), cards2PorId)), costosSubida); };
  // 24-sep-2026: la carta favorita pasa por el mismo cruce que cards[]/supportCards[]/currentDeck[]: nombreEs (Backup_Cards.csv), count/level/evolutionLevel/starLevel (Backup_Cards_2.csv por Tag+ID) y costoOro/cartasSiguienteNivel/costosNiveles (Backup_Cards_3.csv); la API no trae su nivel, pero se obtiene de Cards_2. [→ Contexto_Base_Web.md §37B075]
  if (cartaFavoritaBase) extra.currentFavouriteCard = conNombreYCosto(cartaFavoritaBase);
  // FIX 20-sep-2026: renderCaminoLeyendas() (perfil.html) lee rawClash(j).expLevel y kingTowerLevel (nivel de experiencia y de torre del rey) y no llegaban; se agregan con el criterio "si vino algo, se agrega"; expLevel también llega por Directorio (nivelXp) y no se pisa. 24-sep-2026: estas 5 asignaciones son el respaldo del JSON; Backup_PerfilWeb.csv las pisa al final (_webAplicarPerfilWebCsv(extra, pwCsv)). [→ Contexto_Base_Web.md §37B076]
  if (datos.expLevel                  != null) extra.expLevel                  = Number(datos.expLevel)                  || 0;
  if (datos.kingTowerLevel            != null) extra.kingTowerLevel            = Number(datos.kingTowerLevel)            || 0;
  if (datos.starPoints                != null) extra.starPoints                = Number(datos.starPoints)                || 0;
  if (datos.expPoints                 != null) extra.expPoints                 = Number(datos.expPoints)                 || 0;
  if (datos.totalExpPoints            != null) extra.totalExpPoints            = Number(datos.totalExpPoints)            || 0;
  // ACTUALIZADO 24-sep-2026: legacyTrophyRoadHighScore, current/last/bestPathOfLegendSeasonResult y leagueStatistics también son respaldo del JSON; Backup_CaminoLeyendas.csv (Ladder_Historico, Actual/Anterior/Mejor_* y las 9 columnas Liga_*) las pisa al final (_webAplicarCaminoLeyendasCsv(extra, clCsv), 33_CaminoLeyendas.gs); lo único que sigue siendo JSON puro es _fecha/_clan (metadata del snapshot). [→ Contexto_Base_Web.md §37B077]
  if (datos.legacyTrophyRoadHighScore != null) extra.legacyTrophyRoadHighScore = Number(datos.legacyTrophyRoadHighScore) || 0;
  if (datos.currentPathOfLegendSeasonResult) extra.currentPathOfLegendSeasonResult = datos.currentPathOfLegendSeasonResult;
  if (datos.lastPathOfLegendSeasonResult)    extra.lastPathOfLegendSeasonResult    = datos.lastPathOfLegendSeasonResult;
  if (datos.bestPathOfLegendSeasonResult)    extra.bestPathOfLegendSeasonResult    = datos.bestPathOfLegendSeasonResult;
  if (datos.leagueStatistics) extra.leagueStatistics = datos.leagueStatistics;
  // 24-sep-2026: progress del JSON es respaldo; si Backup_ProgresoEventos.csv trae algo para el jugador lo reemplaza por completo (_webAplicarProgresoEventosCsv(extra, peCsv)). [→ Contexto_Base_Web.md §37B078]
  if (datos.progress && Object.keys(datos.progress).length) extra.progress = datos.progress;
  // FIX 15-sep-2026: badges[] ya no está bloqueado (ver docblock). FIX 21-sep-2026: cada insignia lleva nombreEs si el catálogo Backup_Insignias.csv tiene traducción (CORRECCIÓN 23-sep-2026: antes se leía Backup_Insignias_2.csv). FIX 24-sep-2026: las insignias se arman primero desde Backup_Insignias_2.csv (Tag, Name, Progreso, Nivel) + catálogo (Nivel_max, Objetivo, Ícono por Name+Nivel); lo que el CSV no trae queda del JSON (_webBadgesCsvPrimero()). [→ Contexto_Base_Web.md §37B079]
  var badgesFinal = _webBadgesCsvPrimero(tag, Array.isArray(datos.badges) ? datos.badges : []);
  if (badgesFinal.length) {
    var nombreInsigniaPorName = _webMapaNombreInsigniaPorName();
    // FIX 27-sep-2026: se agrega el mapa por Name+Nivel (_webMapaNombreInsigniaPorNameYNivel()) para que cada insignia use la traducción de SU nivel y no siempre la del nivel 1. [→ Contexto_Base_Web.md §37B080]
    var nombreInsigniaPorNameYNivel = _webMapaNombreInsigniaPorNameYNivel();
    extra.badges = badgesFinal.map(function (b) { return _webConNombreInsigniaEs(b, nombreInsigniaPorName, nombreInsigniaPorNameYNivel); });
  }
  try {
    var badgesBloq = _webInsigniasBloqueadas(badgesFinal);
    if (badgesBloq.length) extra.badgesBloqueadas = badgesBloq;
  } catch (eBloqB) {
    Logger.log('[WebAPI] insignias por desbloquear: ' + eBloqB.message);
  }
  // FIX 17-sep-2026: achievements[], cards[], supportCards[], currentDeck[] y currentDeckSupportCards[] ya no están bloqueados (ver docblock), con el criterio "si vino algo, se agrega". 24-sep-2026: logros CSV primero (Backup_Logros_2.csv por Tag + catálogo Backup_Logros.csv para nombreEs, _webLogrosCsvPrimero() en 34_Logros.gs), JSON de respaldo; si algo del CSV falla se usa el JSON tal cual. [→ Contexto_Base_Web.md §37B081]
  try {
    var logrosFinal = _webLogrosCsvPrimero(tag, Array.isArray(datos.achievements) ? datos.achievements : []);
    if (logrosFinal.length) {
      var nombreLogroPorName = _webMapaNombreLogroPorName();
      extra.achievements = logrosFinal.map(function (a) { return _webConNombreLogroEs(a, nombreLogroPorName); });
    }
  } catch (eLogros) {
    Logger.log('[WebAPI] _webDatosDriveJugador: logros desde CSV falló (' + eLogros.message + '); se usa el JSON.');
    if (Array.isArray(datos.achievements) && datos.achievements.length) extra.achievements = datos.achievements;
  }
  if (listaCartas('cards').length) extra.cards = listaCartas('cards').map(conNombreYCosto);
  if (listaCartas('supportCards').length) extra.supportCards = listaCartas('supportCards').map(conNombreYCosto);
  if (listaCartas('currentDeck').length) extra.currentDeck = listaCartas('currentDeck').map(conNombreYCosto);
  if (listaCartas('currentDeckSupportCards').length) extra.currentDeckSupportCards = listaCartas('currentDeckSupportCards').map(conNombreYCosto);
  if (extra.cards) {
    try {
      var cartasBloq = _webCartasBloqueadas(extra.cards);
      if (cartasBloq.length) extra.cardsBloqueadas = cartasBloq;
    } catch (eBloqC) {
      Logger.log('[WebAPI] cartas por desbloquear: ' + eBloqC.message);
    }
  }
  // NUEVO 29-sep-2026: la colección de cartas de torre también tiene su sección "Por desbloquear": mismo criterio que cardsBloqueadas, con las cartas de torre del catálogo que el jugador no tiene en supportCards[] (perfil.html: pintarTorresBloqueadas()). [→ Contexto_Base_Web.md §37B082]
  if (extra.supportCards) {
    try {
      var torresBloq = _webCartasBloqueadas(extra.supportCards, true);
      if (torresBloq.length) extra.supportCardsBloqueadas = torresBloq;
    } catch (eBloqT) {
      Logger.log('[WebAPI] cartas de torre por desbloquear: ' + eBloqT.message);
    }
  }
  // _fecha/_clan los inyecta _guardarPlayerEnDrive() (09_API_ClashRoyale.gs) al guardar (metadata del snapshot, no de la API); se conservan con su nombre original porque renderSnapshotInfo() (perfil.html) los lee como rawClash(j)._fecha/_clan. [→ Contexto_Base_Web.md §37B083]
  if (datos._fecha) extra._fecha = datos._fecha;
  if (datos._clan)  extra._clan  = datos._clan;
  // FIX 27-sep-2026: perfil.html (renderMiembro(), FIX 26-sep-2026) esperaba rawClash(j).clan.tag (el campo clan estándar de la API, {tag,name,badgeId}, que sí viene en el JSON de Drive) pero nunca se copiaba a extra, así que solo se mostraba el clan sin tag; no es lo mismo que _clan (metadata del exportador, que ya no se pinta, FIX 23-sep-2026). [→ Contexto_Base_Web.md §37B084]
  if (datos.clan && datos.clan.tag) extra.clan = datos.clan;

  // Camino de Leyendas: temporada actual/anterior/mejor + ladder histórico del CSV pisan lo que vino del JSON (_webAplicarCaminoLeyendasCsv()). [→ Contexto_Base_Web.md §37B085]
  _webAplicarCaminoLeyendasCsv(extra, clCsv);
  // 24-sep-2026: los 5 contadores de la cabecera de estadísticas avanzadas del CSV pisan lo que vino del JSON (_webAplicarPerfilWebCsv(), 36_PerfilWeb.gs). [→ Contexto_Base_Web.md §37B086]
  _webAplicarPerfilWebCsv(extra, pwCsv);
  // 24-sep-2026: progress{} (modos rotativos) del CSV reemplaza por completo lo que vino del JSON (_webAplicarProgresoEventosCsv(), 35_ProgresoEventos). [→ Contexto_Base_Web.md §37B087]
  _webAplicarProgresoEventosCsv(extra, peCsv);

  return Object.keys(extra).length ? extra : null;
}

// _webInsigniasBloqueadas(badgesFinal): insignias del catálogo (Backup_Insignias.csv) que el jugador NO tiene, con los datos de su primer nivel (nombre en español e ícono); sale del catálogo, no depende de las filas de relleno de Backup_Insignias_2.csv. [→ Contexto_Base_Web.md §37B088]
function _webInsigniasBloqueadas(badgesFinal) {
  var tengo = {};
  (badgesFinal || []).forEach(function (b) { if (b && b.name) tengo[String(b.name).trim()] = true; });
  var filas = _leerInsigniasCSV().rows; // N°,Name,Nombre,Nivel,Nivel_max,Objetivo,Ícono
  var porName = {};
  for (var i = 0; i < filas.length; i++) {
    var nm = String(filas[i][1] || '').trim();
    if (!nm || tengo[nm]) continue;
    var lvl = Number(filas[i][3]) || 0;
    var o = porName[nm];
    if (!o) o = porName[nm] = { fila: null, lvl: 1e9 };
    if (lvl >= 1 && lvl < o.lvl) { o.fila = filas[i]; o.lvl = lvl; } // primer nivel disponible
  }
  var mapaPorName = _webMapaNombreInsigniaPorName();
  var salida = [];
  Object.keys(porName).sort().forEach(function (nm) {
    var f = porName[nm].fila;
    if (!f) return;
    var icono = String(f[6] || '').trim();
    var b = { name: nm, maxLevel: Number(f[4]) || 0 };
    var es = String(f[2] || '').trim() || mapaPorName[nm];
    if (es) b.nombreEs = es;
    if (icono) b.iconUrls = { large: icono };
    salida.push(b);
  });
  return salida;
}

// _webCartasBloqueadas(cartasDelJugador, soloTorres): cartas del catálogo (Backup_Cards.csv) que el jugador NO tiene; sin soloTorres (cards[]) omite las de torre (_esCartaTorre), con soloTorres = true (supportCards[], 29-sep-2026) solo las de torre; en ambos casos omite las sin ícono; cartasDelJugador nunca trae filas de relleno (Level 0) porque _webCartasCsvPrimero() cuenta Level >= 1; 07-oct-2026: cada carta lleva maxEvolutionLevel (número) cuando el catálogo lo tiene, para que perfil.html muestre el costo de monedas de héroe. [→ Contexto_Base_Web.md §37B089]
function _webCartasBloqueadas(cartasDelJugador, soloTorres) {
  var tengo = {};
  (cartasDelJugador || []).forEach(function (c) { if (c && c.id != null) tengo[String(c.id)] = true; });
  var filas = _leerCardsCSV().rows; // N°,ID,Name,Nombre,Maxlevel,MaxEvo,Rarity,Tipo,Elixircost,Carta,Héroe,Evolución
  var salida = [];
  for (var i = 0; i < filas.length; i++) {
    var id = String(filas[i][1] || '').trim();
    if (!id || tengo[id] || (!!soloTorres !== _esCartaTorre(id))) continue;
    var icono = String(filas[i][9] || '').trim();
    if (!icono) continue;
    var c = {
      id: Number(id),
      name: String(filas[i][2] || ''),
      rarity: String(filas[i][6] || ''),
      elixirCost: filas[i][8] !== '' ? Number(filas[i][8]) : null,
      iconUrls: { medium: icono }
    };
    var es = String(filas[i][3] || '').trim();
    if (es) c.nombreEs = es;
    // NUEVO 07-oct-2026 (costo de 200 monedas de héroe en perfil.html): MaxEvolutionLevel del catálogo (columna 5; vacío = solo base, 1 = base + evolución, 2 = base + héroe, 3 = base + evolución + héroe; los Campeones lo traen vacío); solo se agrega si es un número, para que la web distinga "sin dato" de "sin héroe". [→ Contexto_Base_Web.md §37B090]
    var mxEvo = String(filas[i][5] === undefined || filas[i][5] === null ? '' : filas[i][5]).trim();
    if (mxEvo !== '' && !isNaN(Number(mxEvo))) c.maxEvolutionLevel = Number(mxEvo);
    salida.push(c);
  }
  return salida;
}

// _webBadgesCsvPrimero(tag, badgesJson): AVISO 24-sep-2026 (CSV principal, JSON de respaldo); arma rawClash.badges: por cada insignia del jugador en Backup_Insignias_2.csv (1=Tag, 2=Name, 4=Progreso, 5=Nivel) toma level y progress, y con Name+Nivel completa maxLevel, target e iconUrls.large del catálogo Backup_Insignias.csv (1=Name, 3=Nivel, 4=Nivel_max, 5=Objetivo, 6=Ícono); lo que el CSV no trae queda como mande el JSON; las filas con Nivel=0 son relleno y se ignoran (si el JSON trae una insignia que el CSV solo tiene de relleno, queda la del JSON); las que solo están en el JSON pasan tal cual y las que solo están en el CSV se agregan al final; si algún CSV no se puede leer devuelve el JSON sin tocar; OJO: si el CSV es más viejo que el JSON, la web muestra el del CSV (es lo pedido). @param tag, badgesJson; @returns lista de copias (no muta el caché). [→ Contexto_Base_Web.md §37B091]
function _webBadgesCsvPrimero(tag, badgesJson) {
  var tagLimpio = cleanTag(tag);
  if (!tagLimpio) return badgesJson;
  var filasJugador = [];
  var catalogo = {};
  try {
    var ins2 = _leerInsignias2CSV().rows;
    for (var i = 0; i < ins2.length; i++) {
      if (cleanTag(ins2[i][1]) !== tagLimpio || !String(ins2[i][2] || '').trim()) continue;
      // Nivel=0 explícito = fila de relleno (el jugador no tiene la insignia, AVISO 1 del 24-sep-2026 en 32_Insignias.gs): no es un dato real y no se muestra. [→ Contexto_Base_Web.md §37B092]
      if (String(ins2[i][5]).trim() !== '' && Number(ins2[i][5]) === 0) continue;
      filasJugador.push(ins2[i]);
    }
    if (!filasJugador.length) return badgesJson;
    var cat = _leerInsigniasCSV().rows;
    for (var c = 0; c < cat.length; c++) {
      var nm = String(cat[c][1] || '').trim();
      var lv = String(cat[c][3] || '').trim();
      if (nm && lv) catalogo[nm + '|' + lv] = cat[c];
    }
  } catch (e) {
    Logger.log('[WebAPI] _webBadgesCsvPrimero: no se pudo leer los CSV de insignias (' + e.message + '); se usa el JSON.');
    return badgesJson;
  }
  var num = function (v) {
    if (v === undefined || v === null || String(v).trim() === '') return null;
    var n = Number(v);
    return isNaN(n) ? null : n;
  };
  var csvPorName = {};
  for (var f = 0; f < filasJugador.length; f++) csvPorName[String(filasJugador[f][2]).trim()] = filasJugador[f];

  var armar = function (baseObj, name, fila) {
    var b = {};
    if (baseObj) { for (var k in baseObj) { if (Object.prototype.hasOwnProperty.call(baseObj, k)) b[k] = baseObj[k]; } }
    b.name = name;
    var nivel = num(fila[5]);
    var prog  = num(fila[4]);
    if (nivel !== null) b.level = nivel;
    if (prog  !== null) b.progress = prog;
    var lvKey = nivel !== null ? String(nivel) : (b.level != null ? String(b.level) : '');
    var fc = lvKey ? catalogo[name + '|' + lvKey] : null;
    if (fc) {
      var mx  = num(fc[4]);
      var obj = num(fc[5]);
      var ico = String(fc[6] || '').trim();
      if (mx  !== null) b.maxLevel = mx;
      if (obj !== null) b.target = obj;
      if (ico) {
        var urls = {};
        var uOld = b.iconUrls || {};
        for (var u in uOld) { if (Object.prototype.hasOwnProperty.call(uOld, u)) urls[u] = uOld[u]; }
        urls.large = ico;
        b.iconUrls = urls;
      }
    }
    return b;
  };

  var salida = [];
  var vistos = {};
  for (var j = 0; j < badgesJson.length; j++) {
    var bj = badgesJson[j];
    var nj = bj && bj.name ? String(bj.name).trim() : '';
    if (nj && csvPorName[nj]) {
      salida.push(armar(bj, nj, csvPorName[nj]));
      vistos[nj] = true;
    } else {
      salida.push(bj);
    }
  }
  for (var f2 = 0; f2 < filasJugador.length; f2++) {
    var nf = String(filasJugador[f2][2]).trim();
    // Una fila del CSV sin Nivel ni Progreso y sin insignia equivalente en el JSON no tiene nada que mostrar: se omite en vez de mandar una insignia solo con nombre. [→ Contexto_Base_Web.md §37B093]
    if (!vistos[nf] && (num(filasJugador[f2][5]) !== null || num(filasJugador[f2][4]) !== null)) {
      salida.push(armar(null, nf, filasJugador[f2]));
      vistos[nf] = true;
    }
  }
  return salida;
}

// _webMapaCards2PorId(tag): AVISO 7 (24-sep-2026); arma { idCarta: { count, level, evo, star } } con las columnas de Backup_Cards_2.csv para UN jugador (0=N°, 1=Tag, 2=ID, 3=Level unificado, 4=EvolutionLevel, 5=Currentdeck, 6=Count, 7=StarLevel); cada campo es null si la celda está vacía (fila anterior a la columna Count) o no es número, para que la web caiga al JSON; las filas con Level vacío o 0 (relleno) no entran; lee el CSV completo una vez (miles de filas), igual que _webMazoActualDesdeCards2() y _webEstadisticasCartas(). @returns mapa, vacío si no hay datos. [→ Contexto_Base_Web.md §37B094]
function _webMapaCards2PorId(tag) {
  var mapa = {};
  var tagLimpio = cleanTag(tag);
  if (!tagLimpio) return mapa;
  var num = function (v) {
    if (v === undefined || v === null || String(v).trim() === '') return null;
    var n = Number(v);
    return isNaN(n) ? null : n;
  };
  var cards2 = _leerCards2CSV(); // headers: N°,Tag,ID,Level,EvolutionLevel,Currentdeck,Count
  for (var i = 0; i < cards2.rows.length; i++) {
    var row = cards2.rows[i];
    if (cleanTag(row[1]) !== tagLimpio) continue;
    var idC = String(row[2] || '').trim();
    if (!idC) continue;
    var cnt = num(row[6]);
    var lvl = num(row[3]);
    // Level vacío o 0 = fila de relleno (el jugador no tiene esa carta, con Count 0): no es un dato real, no se usa NINGUNO de sus campos y la web queda con lo que diga el JSON. [→ Contexto_Base_Web.md §37B095]
    if (lvl === null || lvl < 1) continue;
    var est = num(row[7]);
    mapa[idC] = {
      count: (cnt !== null && cnt >= 0) ? cnt : null,
      level: lvl,
      evo:   num(row[4]),
      star:  (est !== null && est >= 0) ? est : null
    };
  }
  return mapa;
}

// _webConCards2Csv(obj, cards2PorId): AVISO 7 (24-sep-2026); devuelve una COPIA de la carta con count, level y evolutionLevel de Backup_Cards_2.csv (ver _webMapaCards2PorId()), o el mismo obj si no hay nada que reemplazar (copia en vez de mutar por el caché compartido, igual que _webConNombreEs()); level: el CSV guarda el nivel UNIFICADO (JSON + diferencia de rareza, AVISO 14) y perfil.html parte del crudo y lo convierte con nivelAppAjustado(), así que se resta esa diferencia (_diferenciaNivelRareza(), 31_Cards_Mazos.gs); no se reemplaza si la rareza no tiene diferencia o si el resultado no cae entre 1 y el maxLevel del JSON (el catálogo cambió después de guardar la fila). [→ Contexto_Base_Web.md §37B096]
function _webConCards2Csv(obj, cards2PorId) {
  if (!obj || typeof obj !== 'object' || !cards2PorId) return obj;
  var reg = cards2PorId[String(obj.id)];
  if (!reg) return obj;
  var copia = null;
  var poner = function (campo, valor) {
    if (obj[campo] === valor) return;
    if (!copia) {
      copia = {};
      for (var k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) copia[k] = obj[k];
      }
    }
    copia[campo] = valor;
  };
  if (reg.count !== null) poner('count', reg.count);
  if (reg.evo !== null) poner('evolutionLevel', reg.evo);
  if (reg.star !== null) poner('starLevel', reg.star); // StarLevel (24-sep-2026), índice 7 de Backup_Cards_2.csv
  if (reg.level !== null) {
    var dif = _diferenciaNivelRareza(obj.rarity);
    if (dif !== null) {
      var crudo = reg.level - dif;
      var mx = Number(obj.maxLevel);
      if (crudo >= 1 && (!(mx >= 1) || crudo <= mx)) poner('level', crudo);
    }
  }
  return copia || obj;
}

// _webConCostoSubida(obj, costos): FIX 23-sep-2026 (AVISO 8); devuelve una COPIA de la carta cruda con costoOro y cartasSiguienteNivel (costo de subirla DESDE su nivel actual), o el mismo obj si no hay dato; busca en Backup_Cards_3.csv por (rareza, level crudo), misma numeración del JSON (ver sección E de 31_Cards_Mazos.gs); no agrega nada si no hay level, si ya está al máximo (costos vacíos) o si el CSV no tiene fila para esa rareza/nivel; siempre copia por el caché _DRIVE_CACHE_MEM compartido. @param obj, costos (resultado de _construirCostosPorRareza() o null). [→ Contexto_Base_Web.md §37B097]
function _webConCostoSubida(obj, costos) {
  if (!obj || typeof obj !== 'object' || !costos || !costos.hayDatos) return obj;
  var nivel = Number(obj.level);
  if (!(nivel >= 1)) return obj;
  var c = _costoSubirNivel(costos, obj.rarity, nivel); // 31_Cards_Mazos.gs
  if (!c || c.esMax || c.oro === null || c.cartas === null) return obj;
  var copia = {};
  for (var k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) copia[k] = obj[k];
  }
  copia.costoOro = c.oro;
  copia.cartasSiguienteNivel = c.cartas;
  // 24-sep-2026: tabla de costos de TODOS los niveles que le faltan a la carta hasta el máximo (para el clic en una carta de perfil.html). [→ Contexto_Base_Web.md §37B098]
  var resto = _webCostosNivelesRestantes(obj, costos, nivel);
  if (resto) {
    copia.costosNiveles = resto.niveles;
    copia.costoTotal = resto.total;
    copia.costoCompleto = resto.completo;
  }
  return copia;
}

// _webCostosNivelesRestantes(obj, costos, nivel): 24-sep-2026; costo de CADA nivel que le falta a una carta hasta el máximo y total acumulado, con Backup_Cards_3.csv (Goldcost/Cardcost = costo de subir DESDE ese nivel, numeración del JSON); niveles: [{desde, hasta, oro, cartas}] en nivel de la app (JSON + diferencia de rareza, AVISO 14); total: {oro, cartas, niveles} solo con niveles con dato; completo: false si a algún nivel del tramo le falta su fila en Cards_3 (entonces total NO lo incluye y la web debe avisarlo); el tramo va hasta el maxLevel del JSON (si no viene, hasta el máximo declarado en Cards_3); devuelve null si no se puede convertir a nivel de la app o no hay tramo. @param obj, costos, nivel (>= 1). [→ Contexto_Base_Web.md §37B099]
function _webCostosNivelesRestantes(obj, costos, nivel) {
  var dif = _diferenciaNivelRareza(obj.rarity); // 31_Cards_Mazos.gs
  if (dif === null) return null;
  var tope = Number(obj.maxLevel);
  if (!(tope > nivel)) {
    var declarado = costos.maxNivel ? costos.maxNivel[String(obj.rarity || '').trim().toLowerCase()] : null;
    tope = Number(declarado);
  }
  if (!(tope > nivel)) return null;
  var niveles = [];
  var oroTotal = 0;
  var cartasTotal = 0;
  var completo = true;
  for (var k = nivel; k < tope; k++) {
    var ck = _costoSubirNivel(costos, obj.rarity, k);
    if (!ck || ck.esMax || ck.oro === null || ck.cartas === null) { completo = false; continue; }
    niveles.push({ desde: k + dif, hasta: k + 1 + dif, oro: ck.oro, cartas: ck.cartas });
    oroTotal += ck.oro;
    cartasTotal += ck.cartas;
  }
  if (!niveles.length) return null;
  return { niveles: niveles, total: { oro: oroTotal, cartas: cartasTotal, niveles: niveles.length }, completo: completo };
}

// _webMapaNombreCartaPorId(): FIX 21-sep-2026 (perfil.html, "PENDIENTE DE BACKEND": las traducciones locales son fallback, no fuente principal); arma una vez el mapa ID -> nombre en español desde Backup_Cards.csv (columna Nombre, índice 3, completada a mano), cruzando por ID (índice 1) y nunca por nombre; solo registra cartas con Nombre no vacío (sin traducción no se copia el inglés, para que perfil.html caiga a su diccionario local cards-es.js); si el CSV no se puede leer devuelve {}. @returns { '26000000': 'Caballero', ... } [→ Contexto_Base_Web.md §37B100]
function _webMapaNombreCartaPorId() {
  var mapa = {};
  try {
    var cards1 = _leerCardsCSV(); // headers: N°,ID,Name,Nombre,Maxlevel,MaxEvolutionLevel,Rarity,Tipo,Elixircost,Carta,Héroe,Evolución
    for (var i = 0; i < cards1.rows.length; i++) {
      var idC = String(cards1.rows[i][1] || '').trim();
      var es  = String(cards1.rows[i][3] || '').trim();
      if (idC && es) mapa[idC] = es;
    }
  } catch (e) {
    Logger.log('[WebAPI] _webMapaNombreCartaPorId: no se pudo leer Backup_Cards.csv (' + e.message + ')');
  }
  return mapa;
}

// _webConNombreEs(obj, mapaNombrePorId): FIX 21-sep-2026; devuelve una COPIA de la carta cruda con nombreEs, o el mismo obj si no hay traducción para su id; nunca reemplaza name; copia en vez de mutar porque _cargarPlayerDesideDrive() deja el JSON en _DRIVE_CACHE_MEM, compartido. [→ Contexto_Base_Web.md §37B101]
function _webConNombreEs(obj, mapaNombrePorId) {
  if (!obj || typeof obj !== 'object' || obj.id == null) return obj;
  var es = mapaNombrePorId[String(obj.id)];
  if (!es) return obj;
  var copia = {};
  for (var k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) copia[k] = obj[k];
  }
  copia.nombreEs = es;
  return copia;
}

// _webMapaNombreInsigniaPorName(): FIX 21-sep-2026 (perfil.html, "PENDIENTE DE BACKEND"); CORRECCIÓN 23-sep-2026: la versión del 21-sep leía la columna Nombre de Backup_Insignias_2.csv (por Tag + Name), que solo se autocompletaba para "Mastery..." y que el usuario nunca escribe; ahora arma el mapa Name -> nombre en español desde el catálogo Backup_Insignias.csv (N°|Name|Nombre|Nivel|Nivel_max|Objetivo|Ícono) vía _construirMapaNombresCatalogo() (32_Insignias.gs): una fila por nivel, primer Nombre no vacío de cada insignia; ya no depende del Tag; una insignia sin Nombre no entra al mapa (perfil.html muestra el nombre crudo); si el CSV no se puede leer devuelve {}. @returns { 'YearsPlayed': 'Años jugando', ... } [→ Contexto_Base_Web.md §37B102]
function _webMapaNombreInsigniaPorName() {
  var mapa = {};
  try {
    var catalogo = _leerInsigniasCSV(); // headers: N°,Name,Nombre,Nivel,Nivel_max,Objetivo,Ícono
    mapa = _construirMapaNombresCatalogo(catalogo.rows);
  } catch (e) {
    Logger.log('[WebAPI] _webMapaNombreInsigniaPorName: no se pudo leer Backup_Insignias.csv (' + e.message + ')');
  }
  return mapa;
}

// _webMapaNombreInsigniaPorNameYNivel(): FIX 27-sep-2026 (bug reportado: en Insignias de perfil.html el ícono mostraba el nivel correcto pero el nombre quedaba pegado al de nivel 1, p. ej. "1 año jugando" en vez de "9 años jugando"); causa: Backup_Insignias.csv tiene una fila por nivel (Name se repite, Nombre cambia) y _webMapaNombreInsigniaPorName() colapsa a un solo Name -> Nombre (el primer Nombre no vacío, casi siempre el de Nivel=1); esa función no se tocó (la usan updateInsigniasSheet()/_resolverNombreInsignia() de 32_Insignias.gs para heredar la traducción al crear filas nuevas; uso intencional); este mapa distingue por nivel con clave compuesta Name|Nivel para que _webConNombreInsigniaEs() busque la fila exacta de b.level; si una fila no tiene Nivel o Nombre no entra. @returns { 'YearsPlayed|9': '9 años jugando', ... } [→ Contexto_Base_Web.md §37B103]
function _webMapaNombreInsigniaPorNameYNivel() {
  var mapa = {};
  try {
    var catalogo = _leerInsigniasCSV(); // headers: N°,Name,Nombre,Nivel,Nivel_max,Objetivo,Ícono
    var rows = catalogo.rows;
    for (var i = 0; i < rows.length; i++) {
      var nm    = String(rows[i][1] || '').trim(); // Name
      var es    = String(rows[i][2] || '').trim(); // Nombre
      var nivel = String(rows[i][3] || '').trim(); // Nivel
      if (nm && es && nivel) mapa[nm + '|' + nivel] = es;
    }
  } catch (e) {
    Logger.log('[WebAPI] _webMapaNombreInsigniaPorNameYNivel: no se pudo leer Backup_Insignias.csv (' + e.message + ')');
  }
  return mapa;
}

// _webConNombreInsigniaEs(b, mapaNombrePorName, mapaNombrePorNameYNivel): FIX 21-sep-2026; igual que _webConNombreEs() pero para insignias (se identifican por name, no por id); devuelve una COPIA con nombreEs o el mismo b si no hay traducción; nunca reemplaza name ni muta el original; FIX 27-sep-2026: busca primero por Name+Nivel exacto y solo si esa fila no tiene traducción (o la insignia no trae b.level) cae al mapa genérico por Name; mapaNombrePorNameYNivel es opcional (sin él el comportamiento es el de antes del 27-sep-2026). [→ Contexto_Base_Web.md §37B104]
function _webConNombreInsigniaEs(b, mapaNombrePorName, mapaNombrePorNameYNivel) {
  if (!b || typeof b !== 'object' || !b.name) return b;
  var es = null;
  if (mapaNombrePorNameYNivel && b.level != null) {
    es = mapaNombrePorNameYNivel[String(b.name) + '|' + String(b.level)] || null;
  }
  if (!es) es = mapaNombrePorName[String(b.name)];
  if (!es) return b;
  var copia = {};
  for (var k in b) {
    if (Object.prototype.hasOwnProperty.call(b, k)) copia[k] = b[k];
  }
  copia.nombreEs = es;
  return copia;
}

// _calcAtaquesMaxSemana(periodIndex): FIX 05-sep-2026 (Cara a cara: mostrar "/tope" junto a los ataques; ej. jueves 4/4, viernes 4/8, sábado 4/12, domingo 4/16); calcula el tope de ataques esperado a esta altura de la semana de guerra (4 por cada día de guerra ya transcurrido, incluyendo hoy) con el mismo criterio de esDiaGuerraIdx()/periodIdxToLetra() (01_Config_Global.gs) según periodIndex%7, sin recalcular por la fecha del calendario; CFG.DIA_LETRAS = ['L','M','X','J','V','S','D'], días de guerra J/V/S/D (índices 3-6, periodIndex%7 >= 3), número de día de guerra = (periodIndex%7) - 2 y tope = ese número x 4; en día de entrenamiento (L/M/X) devuelve 0 y el frontend no agrega "/tope" (extItemAtaques(), jugadores.html). @returns {number} [→ Contexto_Base_Web.md §37B105]
function _calcAtaquesMaxSemana(periodIndex) {
  if (!esDiaGuerraIdx(periodIndex)) return 0;
  var diaGuerraNum = (Number(periodIndex) % 7) - 2; // J=1, V=2, S=3, D=4
  return diaGuerraNum * 4;
}

// _webCartaAlTope(nivelApp, maxLevelJson, rarity, topeApp): FIX 23-sep-2026 (AVISO 15, punto 3); dice si una carta está en su nivel máximo sin escribir ningún 16 a mano; es la comparación level >= maxLevel del JSON que hace pintarColeccion() (perfil.html), calculada desde Backup_Cards_2.csv.Level (nivel del JSON + diferencia de rareza) y Backup_Cards.csv.Maxlevel (numeración del JSON): nivelApp >= maxLevelJson + diferencia <=> level >= maxLevel; si la rareza no está en el catálogo (AVISO 14) o el catálogo no trae Maxlevel para esa carta usa de respaldo topeApp (nivel máximo absoluto de _mapaDiferenciaNivelPorRareza(), 31_Cards_Mazos.gs). @param nivelApp (0 = no desbloqueada), maxLevelJson, rarity, topeApp (0 si no se pudo calcular); @returns {boolean} [→ Contexto_Base_Web.md §37B106]
function _webCartaAlTope(nivelApp, maxLevelJson, rarity, topeApp) {
  if (!(nivelApp > 0)) return false;
  var diff = _diferenciaNivelRareza(rarity); // 31_Cards_Mazos.gs
  if (diff !== null && maxLevelJson !== null && maxLevelJson >= 1) {
    return nivelApp >= maxLevelJson + diff;
  }
  return topeApp > 0 && nivelApp >= topeApp;
}

// _webMazoActualDesdeCards2(tag): FASE 10 (06-sep-2026, punto 10 del documento: mazo actual real); los botones "Sugerencias de mazo" de perfil.html (ext.deck/ext.deck2, generarUrlMazo()/generarUrlMazo2() de 31_Cards_Mazos.gs) arman una búsqueda en RoyaleAPI y nunca fueron el mazo puesto (se renombraron el 04-sep-2026 para dejarlo claro); esta función expone el mazo real: lee la marca Currentdeck='Sí' por (Tag, CardId) que 31_Cards_Mazos.gs persistió en Backup_Cards_2.csv desde pd.currentDeck (updateCards2Sheet()), sin llamar a la API en vivo, y la cruza con Backup_Cards.csv (Nombre en español e ícono), misma fuente que _webEstadisticasCartas(); FIX 23-sep-2026 (AVISO 15, punto 3): nivel es el nivel unificado de la app (Backup_Cards_2.csv.Level = JSON + diferencia de rareza, _nivelUnificadoDeCarta()), no el "normalizado 1-14 (16-Maxlevel+Level)" de la fórmula vieja (AVISO 11), y cada carta trae alTope (boolean) para el borde dorado y ocultar el "×N" en renderMazoActual() sin comparar con 16 (ver _webCartaAlTope()). @param tag; @returns {?{cartas:[{id,name,rarity,tipo,elixirCost,icon,nivel,alTope,evoLevel,hasEvolution,evolutionIcon,hasHero,heroIcon}], elixirPromedio}} o null si el jugador no tiene filas con Currentdeck='Sí' (el frontend no muestra la sección). [→ Contexto_Base_Web.md §37B107]
function _webMazoActualDesdeCards2(tag) {
  var tagClean = cleanTag(tag);
  if (!tagClean) return null;

  var cards2 = _leerCards2CSV(); // headers: N°,Tag,ID,Level,EvolutionLevel,Currentdeck,Count
  var filasDeck = [];
  for (var i = 0; i < cards2.rows.length; i++) {
    var row = cards2.rows[i];
    if (cleanTag(row[1]) !== tagClean) continue;
    if (String(row[5] || '').trim() !== 'Sí') continue;
    // FIX 24-sep-2026: la tropa de torre equipada también trae Currentdeck='Sí' pero no es una de las 8 cartas del mazo (sale aparte por currentDeckSupportCards); ver _esCartaTorre(), 31_Cards_Mazos.gs. [→ Contexto_Base_Web.md §37B108]
    if (_esCartaTorre(row[2])) continue;
    filasDeck.push(row);
  }
  if (!filasDeck.length) return null;

  // Catálogo ID -> nombre/rareza/coste/ícono, con el mismo parseo de columnas que _webEstadisticasCartas() para que las dos secciones no queden desalineadas si el CSV cambia de formato. [→ Contexto_Base_Web.md §37B109]
  var cards1 = _leerCardsCSV(); // headers: N°,ID,Name,Nombre,Maxlevel,MaxEvolutionLevel,Rarity,Tipo,Elixircost,Carta,Héroe,Evolución
  var infoPorId = {};
  for (var c = 0; c < cards1.rows.length; c++) {
    var idCat = String(cards1.rows[c][1] || '').trim();
    if (!idCat) continue;
    infoPorId[idCat] = {
      name:          String(cards1.rows[c][3] || cards1.rows[c][2] || ('Carta ' + idCat)),
      // FIX 23-sep-2026 (AVISO 15, punto 3): Maxlevel del catálogo (numeración del JSON de /players) para calcular alTope (ver _webCartaAlTope()). [→ Contexto_Base_Web.md §37B110]
      maxLevel:      (cards1.rows[c][4] !== '' && cards1.rows[c][4] !== null && cards1.rows[c][4] !== undefined && Number(cards1.rows[c][4]) >= 1) ? Number(cards1.rows[c][4]) : null,
      rarity:        String(cards1.rows[c][6] || ''),
      tipo:          String(cards1.rows[c][7] || ''),
      elixirCost:    cards1.rows[c][8] !== '' ? Number(cards1.rows[c][8]) : null,
      icon:          String(cards1.rows[c][9] || ''),
      heroIcon:      String(cards1.rows[c][10] || ''),
      evolutionIcon: String(cards1.rows[c][11] || '')
    };
  }

  // Tope de la app según el catálogo: nivel máximo absoluto (mayor Maxlevel de todas las rarezas), solo respaldo de _webCartaAlTope() para una carta sin Maxlevel; AVISO 14 (4ta tanda, 23-sep-2026): ahora es la misma fuente que _mapaDiferenciaNivelPorRareza() de 31_Cards_Mazos.gs (memoizado por ejecución) en vez de recalcularse a mano. [→ Contexto_Base_Web.md §37B111]
  var topeApp = _mapaDiferenciaNivelPorRareza().absoluto;

  var cartas = filasDeck.map(function (row) {
    var idCarta = String(row[2] || '').trim();
    var info = infoPorId[idCarta] || { name: 'Carta ' + idCarta, rarity: '', tipo: '', elixirCost: null, icon: '', heroIcon: '', evolutionIcon: '', maxLevel: null };
    var nivelCarta = Number(row[3]) || 0;
    var evoLevelCelda = row[4];
    return {
      id:            idCarta,
      name:          info.name,
      rarity:        info.rarity,
      tipo:          info.tipo,
      elixirCost:    info.elixirCost,
      icon:          info.icon,
      // Nivel unificado de la app (Backup_Cards_2.csv.Level = nivel del JSON + diferencia fija de la rareza, _nivelUnificadoDeCarta() en 31_Cards_Mazos.gs); hoy llega a 16 pero no se compara con 16 a mano. [→ Contexto_Base_Web.md §37B112]
      nivel:         nivelCarta,
      // FIX 23-sep-2026 (AVISO 15, punto 3): true si está en su nivel máximo (borde dorado y sin "×N" en perfil.html); ver _webCartaAlTope(). [→ Contexto_Base_Web.md §37B113]
      alTope:        _webCartaAlTope(nivelCarta, info.maxLevel, info.rarity, topeApp),
      evoLevel:      (evoLevelCelda !== '' && evoLevelCelda !== null && evoLevelCelda !== undefined) ? Number(evoLevelCelda) : 0,
      // FIX 07-oct-2026 (escala de EvolutionLevel): 1 = solo evolución, 2 = solo héroe, 3 = evolución y héroe; antes era "> 0" y contaba "solo héroe" (2) como evolución; evolución desbloqueada = 1 o 3. [→ Contexto_Base_Web.md §37B114]
      hasEvolution:  (evoLevelCelda !== '' && evoLevelCelda !== null && evoLevelCelda !== undefined) && (Number(evoLevelCelda) === 1 || Number(evoLevelCelda) === 3),
      evolutionIcon: info.evolutionIcon || null,
      // FIX 09-sep-2026 (perfil.html, renderMazoActual()): hasHero/heroIcon nunca llegaban a la respuesta final aunque info ya los traía de Backup_Cards.csv (evolutionIcon sí se mandaba); hasHero es "la carta TIENE variante Héroe en el catálogo" (como en _webEstadisticasCartas()), no si el jugador la desbloqueó (a diferencia de hasEvolution, que depende de evoLevel): el Héroe de un Campeón no tiene nivel de desbloqueo separado en Cards_2, así que se resuelve solo con el catálogo. [→ Contexto_Base_Web.md §37B115]
      hasHero:       !!info.heroIcon,
      heroIcon:      info.heroIcon || null
    };
  });

  // Orden por coste de elixir ascendente (empate: alfabético), criterio visual habitual de un mazo; currentDeck no trae un orden oficial que valga la pena conservar. [→ Contexto_Base_Web.md §37B116]
  cartas.sort(function (a, b) {
    var costA = (a.elixirCost === null) ? 99 : a.elixirCost;
    var costB = (b.elixirCost === null) ? 99 : b.elixirCost;
    if (costA !== costB) return costA - costB;
    return a.name.localeCompare(b.name);
  });

  var sumaCostos = 0, cartasConCosto = 0;
  cartas.forEach(function (c) {
    if (c.elixirCost !== null) { sumaCostos += c.elixirCost; cartasConCosto++; }
  });
  var elixirPromedio = cartasConCosto ? Math.round((sumaCostos / cartasConCosto) * 10) / 10 : null;

  return { cartas: cartas, elixirPromedio: elixirPromedio };
}

// _leerFilasGuerraDeTag_(ss, tagLimpio) — 11-oct-2026 (pedido usuario: "las gráficas de perfil solo traen la temporada actual y los primeros días casi no traen nada; cuando Sheets no estaba disponible sí traía bastante"). La hoja Guerra solo guarda la temporada actual; Backup_Guerra.csv es el histórico de TODAS las temporadas. _webPerfilJugador() leía la hoja y solo usaba el CSV si Sheets fallaba, así que con Sheets sano el historial arrancaba de cero cada temporada. Ahora se leen las dos fuentes (mismo criterio que _webHistorialGuerraComparador(): CSV primero y la hoja, más fresca, pisa lo repetido) y se devuelven, en formato de fila de la hoja (GUERRA_TOTAL_COLS), solo las filas de ese Tag. Clave de fila: temporada|periodIndex|Tag|clan. Si una fuente falla o no existe se sigue con la otra. [→ Contexto_Base_Web.md §37B263B]
function _leerFilasGuerraDeTag_(ss, tagLimpio) {
  var porClave = {}, orden = [], nCsv = 0, nHoja = 0, origen = [];
  function _agregar(f, esHoja) {
    if (cleanTag(f[GC.TAG - 1]) !== tagLimpio) return;
    var fila = f.slice(0, GUERRA_TOTAL_COLS);
    while (fila.length < GUERRA_TOTAL_COLS) fila.push('');
    if (!(fila[GC.FECHA - 1] instanceof Date)) {
      var fechaObj = _parseSpanishDate(fila[GC.FECHA - 1]);
      if (fechaObj instanceof Date && !isNaN(fechaObj.getTime())) fila[GC.FECHA - 1] = fechaObj;
    }
    var clave = String(fila[GC.TEMPORADA - 1]) + '|' + (Number(fila[GC.PERIOD_IDX - 1]) || 0) + '|' + tagLimpio + '|' + String(fila[GC.CLAN - 1] || '');
    if (!porClave.hasOwnProperty(clave)) orden.push(clave);
    porClave[clave] = fila;
    if (esHoja) nHoja++; else nCsv++;
  }

  // 1) Backup_Guerra.csv: histórico de todas las temporadas.
  try {
    var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
    if (csvText) {
      var parsed = _parseCSV(csvText);
      if (parsed && parsed.length > 1) {
        for (var i = 1; i < parsed.length; i++) _agregar(parsed[i], false);
      }
    }
  } catch (eCsv) {
    Logger.log('[PerfilGuerra] no se pudo leer Backup_Guerra.csv: ' + eCsv);
  }

  // 2) Hoja Guerra: temporada actual, más fresca que el CSV (pisa la misma clave).
  try {
    var sh = ss ? ss.getSheetByName(CFG.SHEETS.GUERRA) : null;
    if (sh && sh.getLastRow() >= 2) {
      var datos = sh.getRange(2, 1, sh.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues();
      for (var g = 0; g < datos.length; g++) _agregar(datos[g], true);
    }
  } catch (eHoja) {
    Logger.log('[PerfilGuerra] no se pudo leer la hoja Guerra, se sigue con el CSV: ' + eHoja);
  }

  if (nCsv) origen.push('csv');
  if (nHoja) origen.push('sheet');
  return { filas: orden.map(function (k) { return porClave[k]; }), origen: origen.join('+') || 'vacio' };
}

// _leerFilasGuerraDeTags_(ss, mapaTags) — §PF590 (28-nov-2026, pedido de la usuaria, opción A). Versión POR LOTES de _leerFilasGuerraDeTag_(): lee Backup_Guerra.csv y la hoja Guerra UNA sola vez para todos los Tags de mapaTags ({ TagLimpio: true }), con el mismo origen, la misma clave (temporada|periodIndex|Tag|clan) y el mismo criterio (el CSV primero y la hoja, más fresca, pisa lo repetido). Devuelve { TagLimpio: [filas en formato de la hoja] } solo para los Tags que tienen alguna fila. Existe porque llamar a _leerFilasGuerraDeTag_() por ingreso parsearía el CSV (≈4 MB) una vez por tarjeta. No cambia _leerFilasGuerraDeTag_() ni webPerfil. [→ Contexto_Base_Web.md §PF590]
function _leerFilasGuerraDeTags_(ss, mapaTags) {
  var porTag = {};
  function _agregar(f) {
    var tg = cleanTag(f[GC.TAG - 1]);
    if (!tg || !Object.prototype.hasOwnProperty.call(mapaTags, tg)) return;
    var fila = f.slice(0, GUERRA_TOTAL_COLS);
    while (fila.length < GUERRA_TOTAL_COLS) fila.push('');
    if (!(fila[GC.FECHA - 1] instanceof Date)) {
      var fechaObj = _parseSpanishDate(fila[GC.FECHA - 1]);
      if (fechaObj instanceof Date && !isNaN(fechaObj.getTime())) fila[GC.FECHA - 1] = fechaObj;
    }
    var clave = String(fila[GC.TEMPORADA - 1]) + '|' + (Number(fila[GC.PERIOD_IDX - 1]) || 0) + '|' + tg + '|' + String(fila[GC.CLAN - 1] || '');
    var ent = porTag[tg] || (porTag[tg] = { porClave: {}, orden: [] });
    if (!Object.prototype.hasOwnProperty.call(ent.porClave, clave)) ent.orden.push(clave);
    ent.porClave[clave] = fila;
  }
  try {
    var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
    if (csvText) {
      var parsed = _parseCSV(csvText);
      if (parsed && parsed.length > 1) {
        for (var i = 1; i < parsed.length; i++) _agregar(parsed[i]);
      }
    }
  } catch (eCsv) {
    Logger.log('[HistorialGuerraIngresos] no se pudo leer Backup_Guerra.csv: ' + eCsv);
  }
  try {
    var sh = ss ? ss.getSheetByName(CFG.SHEETS.GUERRA) : null;
    if (sh && sh.getLastRow() >= 2) {
      var datos = sh.getRange(2, 1, sh.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues();
      for (var g = 0; g < datos.length; g++) _agregar(datos[g]);
    }
  } catch (eHoja) {
    Logger.log('[HistorialGuerraIngresos] no se pudo leer la hoja Guerra, se sigue con el CSV: ' + eHoja);
  }
  var res = {};
  Object.keys(porTag).forEach(function (tg) {
    res[tg] = porTag[tg].orden.map(function (k) { return porTag[tg].porClave[k]; });
  });
  return res;
}

// _historialNuevosCsvPorTags_(candidatos) — §PF609 (2-dic-2026, pedido de la usuaria: «en Gremory hay un montón de registros pero en mi web casi no se muestra nada»). La hoja «Nuevos» guarda solo las últimas 5 fechas por jugador (GRID_NUM_BLOQUES_NUEVOS) y de ahí salían las gráficas de «Ingresos recientes»; Correcciones_Nuevos.csv (NOMBRE_CSV_DEBUG_NUEVOS, que escribe el snapshot de 14_Nuevos_RoyaleAPI.gs) conserva TODOS los registros de RoyaleAPI de cada tag. Lee ese CSV UNA vez y devuelve { TagLimpio: [{ fecha: Date (domingo), clan, clanTag, ataques, puntaje, barcos }] } solo de los tags de `candidatos` ({ tagLimpio }). Filas placeholder (sin Fecha_TS) se saltan. Sin CSV o si falla: {} y todo sigue como antes. Solo lectura. [→ Contexto_Base_Web.md §PF609]
function _historialNuevosCsvPorTags_(candidatos) {
  var res = {};
  try {
    var mapa = {};
    (candidatos || []).forEach(function (c) { if (c && c.tagLimpio) mapa[c.tagLimpio] = true; });
    var csvText = _loadCSVFromDrive(NOMBRE_CSV_DEBUG_NUEVOS);
    if (!csvText) return res;
    var parsed = _parseCSV(csvText);
    if (!parsed || parsed.length < 2) return res;
    for (var i = 1; i < parsed.length; i++) {
      var f = parsed[i]; // Tag, Temporada, Fecha, Fecha_TS, Clan, Ataques, Fame, Barcos, ClanTag
      var tg = cleanTag(String(f[0] || ''));
      if (!tg || !Object.prototype.hasOwnProperty.call(mapa, tg)) continue;
      var ts = Number(f[3]);
      if (!ts || !isFinite(ts)) continue;
      var fecha = new Date(ts);
      if (isNaN(fecha.getTime())) continue;
      if (!res[tg]) res[tg] = [];
      res[tg].push({
        fecha: fecha,
        clan: String(f[4] || '').trim(),
        clanTag: String(f[8] || '').trim().toUpperCase(),
        ataques: Number(f[5]) || 0,
        puntaje: Number(f[6]) || 0,
        barcos: Number(f[7]) || 0
      });
    }
  } catch (eCsvN) {
    Logger.log('[IngresosRecientes] no se pudo leer ' + NOMBRE_CSV_DEBUG_NUEVOS + ', las gráficas siguen con la hoja Nuevos: ' + eCsvN);
  }
  return res;
}

// _completarHistorialSemanalConCsvNuevos_(historialFila, filasCsv, tz) — §PF609. Suma al historial de «Nuevos» las semanas del CSV que no estén ya (por fecha dd/MM/yyyy; lo de «Nuevos» manda), con los mismos campos que arma _construirIngresosRecientesUnificado (temporada/semanaGuerra/diaGuerra solo si la fecha cae dentro del proyecto), y devuelve la lista ordenada de la más antigua a la más reciente. Tope: las últimas MAX_SEMANAS_HISTORIAL_CSV_NUEVOS_ semanas del CSV, para acotar el tamaño de la respuesta. Sin filas del CSV devuelve `historialFila` tal cual. [→ Contexto_Base_Web.md §PF609]
var MAX_SEMANAS_HISTORIAL_CSV_NUEVOS_ = 156;
function _completarHistorialSemanalConCsvNuevos_(historialFila, filasCsv, tz) {
  if (!filasCsv || !filasCsv.length) return historialFila;
  var vistas = {};
  historialFila.forEach(function (h) { vistas[h.semana] = true; });
  var csvOrdenado = filasCsv.slice().sort(function (a, b) { return b.fecha.getTime() - a.fecha.getTime(); }).slice(0, MAX_SEMANAS_HISTORIAL_CSV_NUEVOS_);
  var extra = [];
  csvOrdenado.forEach(function (r) {
    var semanaTxt = Utilities.formatDate(r.fecha, tz, 'dd/MM/yyyy');
    if (vistas[semanaTxt]) return;
    vistas[semanaTxt] = true;
    var ts = _fechaATemporadaSemana(r.fecha);
    var et = ts ? _etiquetaTemporadaSemanaDia_(ts.temporadaPropia, ts.semana, ts.periodIndex) : null;
    extra.push({
      semana: semanaTxt,
      temporada: et ? et.temporada : null,
      semanaGuerra: et ? et.semanaGuerra : null,
      diaGuerra: et ? et.diaGuerra : null,
      clan: r.clan,
      clanTag: r.clanTag,
      ataques: r.ataques,
      puntaje: r.puntaje,
      barcos: r.barcos
    });
  });
  if (!extra.length) return historialFila;
  var clave = function (h) { var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(h.semana)); return m ? Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1]) : 0; };
  return historialFila.concat(extra).sort(function (a, b) { return clave(a) - clave(b); });
}

// _historialGuerraDeFilas_(filas, tagLimpio, tz) — §PF590. Registros diarios de Guerra de UN Tag en el formato que usa perfil.html para promediar: { semana: 'dd/MM/yyyy', periodIndex, ataques, puntaje, barcos } con ataques/puntaje/barcos = contadores ACUMULADOS de la semana en esa foto (GC.ATAQUES_SEM, GC.FAME, GC.BARCOS), tal como los manda webPerfil en historialRanking. Mismo criterio de qué filas pasan que webPerfil (§PF159): una fila con Ranking > 0 pasa; una sin Ranking pasa solo si es de un día de guerra y ese día (temporada + periodIndex) no tiene otra fila con Ranking. DUPLICA a propósito ese bucle de _webPerfilJugador(), que mezcla este armado con otros cálculos de la misma pasada: si cambia el criterio allí, cambiarlo aquí. No manda ranking, copas, clan ni etiquetas de temporada: el promedio no los usa. [→ Contexto_Base_Web.md §PF590]
function _historialGuerraDeFilas_(filas, tagLimpio, tz) {
  var out = [];
  var diasConRanking = {};
  var i;
  for (i = 0; i < filas.length; i++) {
    if (cleanTag(filas[i][GC.TAG - 1]) !== tagLimpio) continue;
    if (Number(filas[i][GC.RANKING - 1]) > 0) {
      diasConRanking[String(filas[i][GC.TEMPORADA - 1]) + '|' + String(Number(filas[i][GC.PERIOD_IDX - 1]))] = true;
    }
  }
  for (i = 0; i < filas.length; i++) {
    if (cleanTag(filas[i][GC.TAG - 1]) !== tagLimpio) continue;
    var rankingDia = Number(filas[i][GC.RANKING - 1]) || 0;
    var pIdxCelda = filas[i][GC.PERIOD_IDX - 1];
    var pIdx = (pIdxCelda === '' || pIdxCelda == null || !isFinite(Number(pIdxCelda))) ? null : Number(pIdxCelda);
    var sinRankingPeroUnicaDelDia = rankingDia <= 0 && pIdx !== null && esDiaGuerraIdx(pIdx) &&
      !diasConRanking[String(filas[i][GC.TEMPORADA - 1]) + '|' + String(pIdx)];
    if (!(rankingDia > 0 || sinRankingPeroUnicaDelDia)) continue;
    var fechaDia = filas[i][GC.FECHA - 1];
    var semanaTxt = (fechaDia instanceof Date && !isNaN(fechaDia.getTime()))
      ? Utilities.formatDate(fechaDia, tz, 'dd/MM/yyyy')
      : String(fechaDia || '');
    out.push({
      semana: semanaTxt,
      periodIndex: pIdx,
      ataques: Number(filas[i][GC.ATAQUES_SEM - 1]) || 0,
      puntaje: Number(filas[i][GC.FAME - 1]) || 0,
      barcos: Number(filas[i][GC.BARCOS - 1]) || 0
    });
  }
  return out;
}

// _adjuntarHistorialGuerraAIngresos_(lista) — §PF590. Agrega a cada ingreso de «Ingresos recientes» su historial diario de Guerra (todas las temporadas, igual que el perfil) en `historialGuerra`; lo usa directorio.html para los cuadritos «Ataques / Medallas / Barcos» de «Promedio general», con la misma lógica de perfil.html. Un ingreso sin ninguna fila queda sin la propiedad. Si algo falla se anota en el registro y la lista sale como estaba (los cuadritos dicen «—»). Lo llama _webIngresosRecientesCalcular() (el resultado va a la caché de 60 s), no _construirIngresosRecientesUnificado(), para no cargar con esto a Inicio ni a Guerra. [→ Contexto_Base_Web.md §PF590]
function _adjuntarHistorialGuerraAIngresos_(lista) {
  try {
    if (!lista || !lista.length) return;
    var mapa = {};
    lista.forEach(function (ing) { var t = cleanTag(ing.tag); if (t) mapa[t] = true; });
    var tz = Session.getScriptTimeZone() || 'America/Lima';
    var filasPorTag = _leerFilasGuerraDeTags_(_getSs(), mapa);
    lista.forEach(function (ing) {
      var t = cleanTag(ing.tag);
      if (!t || !filasPorTag[t]) return;
      var h = _historialGuerraDeFilas_(filasPorTag[t], t, tz);
      if (h.length) ing.historialGuerra = h;
      // 9-dic-2026 (pedido de la usuaria): con las mismas filas, si ya estuvo en Guerra antes de este ingreso, se marca como reingreso (ver _reingresoDeFilasGuerra_()).
      var rg = _reingresoDeFilasGuerra_(filasPorTag[t], ing.fechaIngresoISO, tz);
      if (rg) (ing.reingreso || (ing.reingreso = {})).guerra = rg;
    });
  } catch (eHG) {
    Logger.log('[HistorialGuerraIngresos] no se pudo armar el historial de los ingresos: ' + eHG);
  }
}

// _reingresoDeFilasGuerra_(filas, fechaIngIso, tz) — 9-dic-2026 (pedido de la usuaria: que las tarjetas de «Ingresos recientes» avisen si el jugador reingresó, como Kildrak y SegBer, para tenerlo de precedente). Mira las filas de Guerra (hoja y Backup_Guerra.csv, todas las temporadas y todos los clanes Terna) de UN Tag y cuenta los días con fila ANTERIORES al día de Fecha_ing (hora de Lima). Fecha_ing marca el inicio de la permanencia actual: el sistema la corrige hacia atrás hasta la primera fila de Guerra y solo la adelanta si detecta que la cuenta salió y volvió (02_Setup_Hojas.gs, nota de Fecha_ing), así que una fila anterior a ella es de una estadía previa. Devuelve { dias, desde, hasta, clanes } (fechas dd/MM/yyyy; clanes = nombres, solo para mostrar) o null si no hay ninguna fila anterior o falta la fecha de ingreso. Función pura salvo Utilities.formatDate.
function _reingresoDeFilasGuerra_(filas, fechaIngIso, tz) {
  if (!fechaIngIso || !filas || !filas.length) return null;
  var fIng = new Date(fechaIngIso);
  if (isNaN(fIng.getTime())) return null;
  var zona = tz || 'America/Lima';
  var claveIng = Utilities.formatDate(fIng, zona, 'yyyy-MM-dd');
  var dias = {}, clanes = [], minK = '', maxK = '';
  for (var i = 0; i < filas.length; i++) {
    var f = filas[i];
    var d = f[GC.FECHA - 1];
    if (!(d instanceof Date) || isNaN(d.getTime())) continue;
    var k = Utilities.formatDate(d, zona, 'yyyy-MM-dd');
    if (k >= claveIng) continue;
    dias[k] = true;
    if (!minK || k < minK) minK = k;
    if (!maxK || k > maxK) maxK = k;
    var clan = String(f[GC.CLAN - 1] || '').trim();
    if (clan && clanes.indexOf(clan) < 0) clanes.push(clan); // clan-por-nombre-ok: solo arma la lista de nombres que se muestra; no identifica clanes
  }
  var n = Object.keys(dias).length;
  if (!n) return null;
  var aTxt = function (k) { var p = k.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; };
  return { dias: n, desde: aTxt(minK), hasta: aTxt(maxK), clanes: clanes };
}

// _adjuntarSalidasHistorialISAIngresos_(lista) — 9-dic-2026 (pedido de la usuaria, mismo aviso de reingreso). Busca en Historial_I/S los movimientos de cada ingreso: como hoy figura activo, una «Salida» registrada (o un «Reingreso») prueba que ya estuvo antes y volvió. Agrega ing.reingreso.historial = { salidas, ultimaSalida (dd/MM/yyyy), reingresos }. Historial_I/S solo tiene lo que detectó runHistoriales() (§PF698): si no corrió entre la salida y la vuelta no queda fila, por eso se combina con las filas de Guerra (_reingresoDeFilasGuerra_()). Si algo falla se anota en el registro y la lista sigue sin esto.
function _adjuntarSalidasHistorialISAIngresos_(lista) {
  try {
    if (!lista || !lista.length) return;
    var porTag = {};
    lista.forEach(function (ing) { var t = cleanTag(ing.tag); if (t) porTag[t] = ing; });
    var sh = _getSs().getSheetByName(CFG.SHEETS.HISTORIAL);
    if (!sh || sh.getLastRow() < 2) return;
    var tz = Session.getScriptTimeZone() || 'America/Lima';
    var datos = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues(); // N°, Fecha, Tag, Nombre, Movimiento
    var acum = {};
    for (var i = 0; i < datos.length; i++) {
      var t = cleanTag(datos[i][2]);
      if (!t || !porTag[t]) continue;
      var mov = String(datos[i][4] || '').trim();
      if (mov !== 'Salida' && mov !== 'Reingreso') continue;
      var a = acum[t] || (acum[t] = { salidas: 0, reingresos: 0, ultimaMs: 0 });
      if (mov === 'Reingreso') { a.reingresos++; continue; }
      a.salidas++;
      var f = datos[i][1] instanceof Date ? datos[i][1] : _parseSpanishDate(datos[i][1]);
      if (f instanceof Date && !isNaN(f.getTime()) && f.getTime() > a.ultimaMs) a.ultimaMs = f.getTime();
    }
    Object.keys(acum).forEach(function (t) {
      var a = acum[t];
      (porTag[t].reingreso || (porTag[t].reingreso = {})).historial = {
        salidas: a.salidas,
        ultimaSalida: a.ultimaMs ? Utilities.formatDate(new Date(a.ultimaMs), tz, 'dd/MM/yyyy') : '',
        reingresos: a.reingresos
      };
    });
  } catch (eRI) {
    Logger.log('[ReingresoIngresos] no se pudo leer Historial_I/S: ' + eRI);
  }
}

// _diarioDesdeAcumuladoGuerra_(porOffset) — 11-oct-2026 (pedido usuario: "las medallas se muestran en valores diarios, no acumulados; a YAHIR se le pone 1000 dos días y es imposible porque el máximo es 900"). En la hoja Guerra, GC.FAME y GC.BARCOS son ACUMULADOS de toda la semana (ver 38_Web_Endpoints.gs, "GC.FAME/GC.BARCOS son acumulados de TODA la semana", y 22_ControlCalendario.gs, "Barcos del día = acumulado de hoy - acumulado de ayer"); solo GC.ATAQUES_HOY es del día. Recibe { offsetDia(0-3): {ataques, puntaje, barcos} } con puntaje/barcos acumulados y los deja en el valor GANADO ESE DÍA (acumulado de hoy - acumulado del último día anterior con fila; sin día anterior, el primer valor tal cual). Nunca baja de 0 y, si el acumulado retrocede por una corrección, el mayor visto sigue de base. Mutar el mismo objeto: llamarla UNA sola vez por jugador/semana. [→ Contexto_Base_Web.md §37B262C]
function _diarioDesdeAcumuladoGuerra_(porOffset) {
  var base = null;
  [0, 1, 2, 3].forEach(function (d) {
    var v = porOffset && porOffset[d];
    if (!v) return;
    var acumP = Number(v.puntaje) || 0, acumB = Number(v.barcos) || 0;
    v.puntaje = base ? Math.max(0, acumP - base.puntaje) : acumP;
    v.barcos  = base ? Math.max(0, acumB - base.barcos)  : acumB;
    base = { puntaje: base ? Math.max(base.puntaje, acumP) : acumP, barcos: base ? Math.max(base.barcos, acumB) : acumB };
  });
  return porOffset;
}

// _etiquetaTemporadaSemanaDia_(temporada, semana, periodIndex): 20-oct-2026 (pedido usuaria: en los tooltips de las gráficas, una línea "Temporada 3, Semana 1, Jueves" en cada punto). Devuelve { temporada, semanaGuerra, diaGuerra } o null si falta algún dato. El día sale de periodIndex % 7 (0=Lunes … 3=Jueves … 6=Domingo, igual que guerra.html y _historialDiasGuerra() de perfil.html). Un registro de LUNES (periodIndex % 7 = 0) es el cierre del domingo anterior (el frontend ya lo trata así): se etiqueta Domingo de la semana anterior; si no hay semana anterior en esa temporada (semana 1), se deja como Lunes de la misma semana. [→ Contexto_Base_Web.md §PF133]
function _etiquetaTemporadaSemanaDia_(temporada, semana, periodIndex) {
  var NOMBRES_DIA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  var t = Number(temporada), s = Number(semana), p = Number(periodIndex);
  if (!isFinite(t) || !isFinite(s) || !isFinite(p) || t < 1 || s < 1 || p < 0) return null;
  var dia = p % 7;
  if (dia === 0 && s > 1) return { temporada: t, semanaGuerra: s - 1, diaGuerra: NOMBRES_DIA[6] };
  return { temporada: t, semanaGuerra: s, diaGuerra: NOMBRES_DIA[dia] };
}

// _webCompararJugadores(tag1, tag2, opciones): FASE 10 (30-ago-2026, comparador de jugadores): envuelve DOS llamadas a _webPerfilJugador() (la misma del buscador de jugadores.html) en un solo round-trip HTTP, sin duplicar lógica de perfil; si un Tag no existe igual se devuelve el lado encontrado más el mensaje de error del otro, para que el frontend muestre el que sí cargó; CAMBIO 28-sep-2026 (Fase 5b tanda A): tercer parámetro opcional opciones ({esAdmin:boolean}) que se pasa tal cual a _webPerfilJugador(). @returns {{a: Object|null, errorA?: string, b: Object|null, errorB?: string}} [→ Contexto_Base_Web.md §37B169]
function _webCompararJugadores(tag1, tag2, opciones) {
  var resultado = { a: null, b: null };

  var pa = _webPerfilJugador(tag1, opciones);
  if (pa.ok) resultado.a = pa.jugador; else resultado.errorA = pa.error;

  var pb = _webPerfilJugador(tag2, opciones);
  if (pb.ok) resultado.b = pb.jugador; else resultado.errorB = pb.error;

  return resultado;
}

// _inicioBloqueHistorialGuerra_(fechaClave, tz): primer día ('yyyy-MM-dd') del bloque de LIMITE_DIAS_HISTORIAL_GUERRA_COMPARADOR días que termina en fechaClave, retrocedido hasta el LUNES de esa semana. Un bloque nunca parte una semana de guerra: Fame y Barcos vienen acumulados de la semana y el frontend los resta contra el día anterior. [→ Contexto_Base_Web.md §PF612]
function _inicioBloqueHistorialGuerra_(fechaClave, tz) {
  var p = String(fechaClave).split('-').map(Number);
  var d = new Date(p[0], p[1] - 1, p[2], 12, 0, 0);
  d.setDate(d.getDate() - LIMITE_DIAS_HISTORIAL_GUERRA_COMPARADOR);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // lunes = 0 días atrás
  return Utilities.formatDate(d, tz, 'yyyy-MM-dd');
}

// _webHistorialGuerraComparador(tag1, tag2, opciones): FASE 25 (02-sep-2026, PDF de torneos, punto 9: "Cara a cara" con gráficas de desempeño de guerra, valores diarios y eje X etiquetado solo por mes): arma el historial DIARIO (AtaquesHoy + Fame de cada fecha, GC.ATAQUES_HOY/GC.FAME) de los dos Tags del comparador para jugadores.html, como gráfica de líneas con dos series (mismo patrón visual que "Ranking en el clan" de perfil.html, renderRankingChart()) y etiqueta de eje solo en los cambios de mes; fuentes con el mismo criterio de temporada actual + histórico que el docblock "HOJA vs CSV" de 17_GuerraSheet.gs: 1) Backup_Guerra.csv (vía _loadCSVFromDrive(), como _construirMapaSemanalPorTagDesdeSupercell() "más arriba en este archivo"; histórico completo de todas las temporadas, solo API de Supercell, sin overlay de Correcciones_Guerra.csv porque interesa el valor bruto de cada día) y 2) hoja Guerra (CFG.SHEETS.GUERRA), que solo conserva la temporada ACTUAL (el resto se purgó a Backup_Guerra.csv, _purgarTemporadasAnterioresGuerra()), se lee DESPUÉS del CSV y pisa fechas repetidas por ser la más fresca; Estado/Activo del Directorio: CAMBIO 28-sep-2026 (Fase 5b tanda A3): ya no es permisivo con cuentas inactivas: para un visitante una cuenta inactiva (hoja Inactivos o Estado 'Inactivo') devuelve arreglo vacío y con opciones.esAdmin sale el historial real; un Tag sin fila en Directorio/Inactivos responde como antes. @param tag1, tag2; @returns {{a: Array<{fecha:string, ataques:number, fame:number}>, b: igual}} con fecha ISO 'yyyy-MM-dd', un registro por día, orden ascendente, recortado a un bloque de LIMITE_DIAS_HISTORIAL_GUERRA_COMPARADOR días (desde el lunes de la semana del límite); un Tag sin registros devuelve arreglo vacío (no es error). §PF612: opciones.antes ('yyyy-MM-dd', opcional) devuelve el bloque anterior a esa fecha, anclado en el día de guerra más reciente que haya antes de ella; la respuesta suma `desde` (inicio del bloque, el `antes` de la siguiente petición) y `hayMas` [→ Contexto_Base_Web.md §37B171]
function _webHistorialGuerraComparador(tag1, tag2, opciones) {
  var tagNorm1 = cleanTag(tag1);
  var tagNorm2 = cleanTag(tag2);
  // CAMBIO 28-sep-2026 (Fase 5b tanda A3, decisión del usuario): para un visitante el lado de una cuenta inactiva se trata como un Tag sin registros (arreglo vacío); con sesión de admin (opciones.esAdmin) sale el historial real; ver _webCuentaOcultaParaVisitante() y aviso A5. [→ Contexto_Base_Web.md §37B172]
  if (tagNorm1 && _webCuentaOcultaParaVisitante(tagNorm1, opciones)) tagNorm1 = '';
  if (tagNorm2 && _webCuentaOcultaParaVisitante(tagNorm2, opciones)) tagNorm2 = '';
  if (!tagNorm1 && !tagNorm2) return { a: [], b: [] };

  var porTag = {};
  if (tagNorm1) porTag[tagNorm1] = {};
  if (tagNorm2) porTag[tagNorm2] = {};

  var tz = Session.getScriptTimeZone() || 'America/Lima';

  // FIX 03-sep-2026 ("Cara a cara: las gráficas deben mostrar solo los días de guerra, no de entrenamiento; agregar también Ataques y Barcos, no solo Fame"): la hoja Guerra/Backup_Guerra.csv registra TODOS los días de la temporada, incluido entrenamiento (Ataques/Fame/Barcos quedan en 0 porque no se puede atacar) y esos ceros distorsionaban la línea; se agrega GC.ETAPA ('GUERRA' o 'ENTRENAMIENTO', el mismo texto de ctx.esDiaGuerra) al registro y se filtra por él antes de devolver el arreglo; también se captura GC.BARCOS para la tercera gráfica. [→ Contexto_Base_Web.md §37B173]
  function _registrar(tagCelda, fechaCelda, ataquesCelda, fameCelda, barcosCelda, etapaCelda, clanCelda, pIdxCelda, tempCelda, semanaCelda) {
    var tagNorm = cleanTag(tagCelda);
    if (!tagNorm || !porTag.hasOwnProperty(tagNorm)) return;
    var fechaObj = (fechaCelda instanceof Date) ? fechaCelda : _parseSpanishDate(fechaCelda);
    if (!(fechaObj instanceof Date) || isNaN(fechaObj.getTime())) return;
    var claveFecha = Utilities.formatDate(fechaObj, tz, 'yyyy-MM-dd');
    // Última escritura gana: Backup_Guerra.csv se procesa primero y la hoja Guerra (más fresca) después, así que si la misma fecha está en las dos queda el valor de la hoja. [→ Contexto_Base_Web.md §37B174]
    porTag[tagNorm][claveFecha] = {
      fecha:   claveFecha,
      ataques: Number(ataquesCelda) || 0,
      fame:    Number(fameCelda) || 0,
      barcos:  Number(barcosCelda) || 0,
      esDiaGuerra: String(etapaCelda || '').trim().toUpperCase() === 'GUERRA',
      // NUEVO 05-oct-2026: datos para decidir si el día fue opcional (meta ya cruzada); no se mandan al frontend. [→ Contexto_Base_Web.md §37B175]
      clan: String(clanCelda || ''), pIdx: Number(pIdxCelda), temporada: tempCelda,
      // NUEVO 23-oct-2026 (tanda 3 del Consolidado_Mini_Historial_y_Perfil.md, columnas Temporada y Semana del mini historial): GC.SEMANA tal como está en la fila (1-based, sectionIndex + 1); si la celda viene vacía se deriva del periodIndex. Se mandan como campos ADITIVOS. [→ Contexto_Base_Web.md §PF178]
      semana: semanaCelda
    };
  }

  // 1) Backup_Guerra.csv — histórico completo de todas las temporadas. [→ Contexto_Base_Web.md §37B176]
  var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
  if (csvText) {
    var parsed = _parseCSV(csvText);
    if (parsed && parsed.length > 1) {
      for (var i = 1; i < parsed.length; i++) {
        var f = parsed[i];
        _registrar(f[GC.TAG - 1], f[GC.FECHA - 1], f[GC.ATAQUES_HOY - 1], f[GC.FAME - 1], f[GC.BARCOS - 1], f[GC.ETAPA - 1], f[GC.CLAN - 1], f[GC.PERIOD_IDX - 1], f[GC.TEMPORADA - 1], f[GC.SEMANA - 1]);
      }
    }
  }

  // 2) Hoja Guerra — temporada actual, pisa el CSV si hay fecha repetida; FIX 24-sep-2026 (auditoría "fallback web->CSV, funciones web"): esta lectura de la hoja viva no tenía try/catch y, si Sheets lanzaba excepción (spreadsheet caído, cuota excedida), el endpoint devolvía error 500 en vez de servir el histórico ya cargado del CSV; ahora la falla se ignora en silencio (queda logueada) y el comparador se sirve solo con el CSV (algo desactualizado en los últimos días de la temporada actual, pero disponible); mismo criterio de try/catch que _webLeerDirectorioComoDC(). [→ Contexto_Base_Web.md §37B177]
  try {
    var ss = _getSs();
    var shGuerra = ss.getSheetByName(CFG.SHEETS.GUERRA);
    if (shGuerra && shGuerra.getLastRow() >= 2) {
      var dataGuerra = shGuerra.getRange(2, 1, shGuerra.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues();
      for (var g = 0; g < dataGuerra.length; g++) {
        var fg = dataGuerra[g];
        _registrar(fg[GC.TAG - 1], fg[GC.FECHA - 1], fg[GC.ATAQUES_HOY - 1], fg[GC.FAME - 1], fg[GC.BARCOS - 1], fg[GC.ETAPA - 1], fg[GC.CLAN - 1], fg[GC.PERIOD_IDX - 1], fg[GC.TEMPORADA - 1], fg[GC.SEMANA - 1]);
      }
    }
  } catch (eGuerraViva) {
    Logger.log('[WebAPI] _webHistorialGuerraComparador: la hoja Guerra falló (' + eGuerraViva.message + '); se usa solo Backup_Guerra.csv.');
  }

  // §PF612: sin `antes` el bloque termina hoy; con `antes` termina en el día de guerra más reciente anterior a esa fecha (así un hueco de meses nunca devuelve un bloque vacío).
  var antes = String((opciones && opciones.antes) || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(antes)) antes = '';
  var fechasGuerra = [];
  Object.keys(porTag).forEach(function (t) {
    Object.keys(porTag[t]).forEach(function (k) { if (porTag[t][k].esDiaGuerra) fechasGuerra.push(k); });
  });
  fechasGuerra.sort();
  var finBloque = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  if (antes) {
    var anteriores = fechasGuerra.filter(function (k) { return k < antes; });
    finBloque = anteriores.length ? anteriores[anteriores.length - 1] : antes;
  }
  var limiteClave = _inicioBloqueHistorialGuerra_(finBloque, tz);

  // PF729: filas { pIdx, clan } de la misma temporada y semana que `r`, para la regla del domingo opcional.
  function _filasSemanaHistorial_(porFecha, r) {
    return Object.keys(porFecha).map(function (k) { return porFecha[k]; }).filter(function (x) {
      return String(x.temporada) === String(r.temporada) && x.pIdx <= r.pIdx && x.pIdx >= r.pIdx - 3;
    });
  }

  function _aArregloOrdenado(tagNorm) {
    if (!tagNorm || !porTag[tagNorm]) return [];
    return Object.keys(porTag[tagNorm])
      .map(function (k) { return porTag[tagNorm][k]; })
      .filter(function (r) { return r.fecha >= limiteClave && (!antes || r.fecha < antes); })
      // FIX 03-sep-2026: solo días de guerra (ver el comentario junto a _registrar()); esDiaGuerra ya cumplió su propósito aquí (decidir el filtro) y no se manda al frontend, porque cada registro que llega es por definición un día de guerra real. [→ Contexto_Base_Web.md §37B178]
      .filter(function (r) { return r.esDiaGuerra; })
      .map(function (r) {
        var o = { fecha: r.fecha, ataques: r.ataques, fame: r.fame, barcos: r.barcos };
        // NUEVO 23-oct-2026 (tanda 3, campos ADITIVOS; ningún consumidor actual los usa): temporada interna (GC.TEMPORADA), semana 1-based (GC.SEMANA; si falta, periodIndex / 7 + 1) y clan de ese día; un dato ausente se omite en vez de mandar NaN. [→ Contexto_Base_Web.md §PF178]
        var tInt = Number(r.temporada);
        if (r.temporada !== '' && r.temporada !== null && isFinite(tInt) && tInt > 0) o.temporada = tInt;
        var sNum = Number(r.semana);
        if (r.semana !== '' && r.semana !== null && r.semana !== undefined && isFinite(sNum) && sNum > 0) o.semana = sNum;
        else if (isFinite(r.pIdx)) o.semana = periodIdxToSectionIndex(r.pIdx) + 1;
        if (r.clan) o.clan = r.clan;
        // NUEVO 05-oct-2026 (los días con meta ya cruzada se muestran como opcionales): campo ADITIVO opcional:true solo cuando el clan ya había cruzado la meta al empezar ese día; nunca el jueves (pIdx % 7 === 3, misma regla que _clanYaCruzoMetaEnPeriodo(), 22_ControlCalendario.gs) ni en semana de coliseo; sin dato de Guerra_Logs no se marca; ataques/fame/barcos no se alteran; usa _cruceMetaDesdeGuerraLogs_() (en memoria, Guerra_Logs leído una vez). [→ Contexto_Base_Web.md §37B179]
        try {
          // 07-oct-2026 (criterio unificado): viernes a domingo (pIdx % 7 > 3) se evalúan con Guerra_Logs; Supercell no confirma desde qué día se puede cruzar la meta. [→ Contexto_Base_Web.md §37B180]
          // PF599 (30-nov-2026): solo el domingo puede ser opcional; viernes y sábado nunca (la meta no se cruza antes de cerrar el sábado). [→ Contexto_Base_Web.md §PF599]
          if (r.clan && isFinite(r.pIdx) && _pIdxPuedeSerDiaOpcional_(r.pIdx) &&
              !_esPeriodoDeColiseo_(r.temporada, r.pIdx) &&
              _domingoOpcionalJugador_(_filasSemanaHistorial_(porTag[tagNorm], r), r.pIdx, function (c) {
                return !!c && _cruceMetaDesdeGuerraLogs_(c, r.pIdx, r.temporada) === true;
              })) o.opcional = true; // PF729
        } catch (eOpc) { /* sin marca: lado conservador */ }
        if (isFinite(r.pIdx) && _juEsJustificado_(tagNorm, r.temporada, r.pIdx)) o.opcional = true; // PF700
        return o;
      })
      .sort(function (a, b) { return a.fecha.localeCompare(b.fecha); });
  }

  // §PF611 (2-dic-2026, pedido de la usuaria: «el modal no muestra los meses de antes de junio»): semanas de RoyaleAPI en clanes Terna, ADITIVO y solo con un único jugador (tag2 vacío: ventana del 📈 y tarjeta del perfil; el Cara a cara y la comparación no las piden ni las pagan). Van aparte de `a` para no mezclar totales semanales con filas diarias.
  function _semanasApiDe(tagNorm) {
    if (!tagNorm || !porTag[tagNorm]) return [];
    var cubiertas = {};
    Object.keys(porTag[tagNorm]).forEach(function (k) {
      var r = porTag[tagNorm][k];
      if (!r.esDiaGuerra) return;
      var tI = Number(r.temporada), sN = Number(r.semana);
      if (!(r.semana !== '' && r.semana !== null && r.semana !== undefined && isFinite(sN) && sN > 0)) sN = isFinite(r.pIdx) ? periodIdxToSectionIndex(r.pIdx) + 1 : 0;
      if (isFinite(tI) && tI > 0 && sN > 0) cubiertas[tI + '|' + sN] = true; // sin límite de 180 días: si hay detalle diario de esa semana, el total de RoyaleAPI sobra
    });
    return _semanasRoyaleApiDeJugadorSeguro_(tagNorm).filter(function (w) { return !cubiertas[w.temporada + '|' + w.semana]; });
  }
  var resultado = { a: _aArregloOrdenado(tagNorm1), b: _aArregloOrdenado(tagNorm2) };
  if (tagNorm1 && !tagNorm2 && !antes) resultado.sa = _semanasApiDe(tagNorm1); // §PF612: las semanas de RoyaleAPI van completas en la primera respuesta; los bloques anteriores no las repiten
  resultado.desde = limiteClave;
  resultado.hayMas = fechasGuerra.length > 0 && fechasGuerra[0] < limiteClave;
  return resultado;
}

// ----- Público: cofres, battlelog y torneos del jugador -----

// _webOpcionesCofresBattlelog(): NUEVO (29-sep-2026, pedido de la usuaria). Arma las opciones que reciben _webCofresJugador() y _webBattlelogJugador() a partir de los parametros de la peticion (e.parameter, ver doGet en 38_Web_Endpoints.gs): - esAdmin: true si… [→ Contexto_Base_Web.md §37B279]
function _webOpcionesCofresBattlelog(parametros) {
  var p = parametros || {};
  var esAdmin = _webAuthValidar(p.sessionToken) === true;
  var pidioForzar = (String(p.forzar || '') === '1' || String(p.forzar || '').toLowerCase() === 'true');
  var forzar = false;
  if (esAdmin && pidioForzar) {
    try {
      forzar = _webPermisosExigirAcceso(p.sessionToken).ok === true;
    } catch (eForzar) {
      Logger.log('[WebAPI] _webOpcionesCofresBattlelog: no se pudo validar el permiso de forzar (' + eForzar.message + '); se ignora forzar.');
      forzar = false;
    }
  }
  return { esAdmin: esAdmin, forzar: forzar };
}

// _webPuedeVerCofresBattlelog(): NUEVO (29-sep-2026, pedido de la usuaria). Un admin (opciones.esAdmin true) puede consultar cofres y battlelog de CUALQUIER Tag, activo o inactivo. Un no admin solo puede consultar miembros ACTIVOS: fila en Directorio (no en… [→ Contexto_Base_Web.md §37B280]
function _webPuedeVerCofresBattlelog(tagNorm, opciones) {
  if (opciones && opciones.esAdmin === true) return true;
  try {
    var hallazgo = _webBuscarFilaDirectorioPorTagConOrigen(tagNorm);
    if (!hallazgo || !hallazgo.fila || hallazgo.origen !== 'directorio') return false;
    return String(hallazgo.fila[DC.ESTADO - 1] || '').trim().toLowerCase() === 'activo';
  } catch (ePuede) {
    Logger.log('[WebAPI] _webPuedeVerCofresBattlelog: la busqueda fallo (' + ePuede.message + '); se niega por precaucion.');
    return false;
  }
}

// _webBuscarArchivoJsonJugador(): NUEVO (29-sep-2026). Busca en la carpeta de Drive (Battlelog o UpcomingChests) el archivo JSON de un Tag (nombre "dd-mm-yyyy HH.mm - Clan - #TAG.json", ver _buildBattlelogFilename(), 09_API_ClashRoyale.gs). Recuerda el id del… [→ Contexto_Base_Web.md §37B282]
function _webBuscarArchivoJsonJugador(folderId, tagNorm) {
  var tagConHash = '#' + tagNorm;
  var cache = null;
  var key = 'JSONJUG_' + folderId + '_' + tagNorm;
  try {
    cache = CacheService.getScriptCache();
    var idGuardado = cache.get(key);
    if (idGuardado) {
      try {
        var fCache = DriveApp.getFileById(idGuardado);
        if (!fCache.isTrashed() && fCache.getName().toUpperCase().indexOf('- ' + tagConHash + '.JSON') > -1) return fCache;
      } catch (eCache) { /* id viejo: se recorre la carpeta */ }
    }
  } catch (eCacheSvc) { cache = null; }

  var re = /-\s(#[0-9A-Z]+)\.json$/i;
  var archivos = DriveApp.getFolderById(folderId).getFiles();
  while (archivos.hasNext()) {
    var f = archivos.next();
    var m = re.exec(f.getName());
    if (m && m[1].toUpperCase() === tagConHash) {
      if (cache) { try { cache.put(key, f.getId(), 21600); } catch (ePut) {} }
      return f;
    }
  }
  return null;
}

// _webObtenerJsonJugadorDelDia(): NUEVO (29-sep-2026, pedido de la usuaria). Fuente unica de cofres y battlelog para la web: SIEMPRE se lee el JSON guardado en Drive. 1. Si el JSON de ese Tag ya se descargo HOY (dia calendario de Lima, segun la ultima… [→ Contexto_Base_Web.md §37B283]
function _webObtenerJsonJugadorDelDia(tipo, tagNorm, forzar) {
  var esCofres = (tipo === 'cofres');
  var folderId = esCofres ? DRIVE_FOLDER_ID_UPCOMINGCHESTS : DRIVE_FOLDER_ID_BATTLELOG;
  var msgFallo = esCofres
    ? 'No se pudo consultar la cola de cofres de ese jugador.'
    : 'No se pudo consultar el historial de batallas de ese jugador.';
  var tzLima = 'America/Lima';
  var hoy = Utilities.formatDate(new Date(), tzLima, 'yyyy-MM-dd');

  var archivo = null;
  try {
    archivo = _webBuscarArchivoJsonJugador(folderId, tagNorm);
  } catch (eBuscar) {
    Logger.log('[WebAPI] _webObtenerJsonJugadorDelDia(' + tipo + '): no se pudo buscar el archivo de ' + tagNorm + ' (' + eBuscar.message + ').');
  }
  var esDeHoy = !!archivo && Utilities.formatDate(archivo.getLastUpdated(), tzLima, 'yyyy-MM-dd') === hoy;

  var descargoAhora = false;
  var actualizacionFallida = false;

  if (!(archivo && esDeHoy && forzar !== true)) {
    var cache = null;
    var flagKey = 'JSONJUG_BUSY_' + tipo + '_' + tagNorm;
    try { cache = CacheService.getScriptCache(); } catch (eSvc) { cache = null; }

    if (cache && cache.get(flagKey)) {
      // Otra consulta ya esta descargando este mismo dato: no se duplica la llamada.
      if (!archivo) return { ok: false, error: 'Se esta descargando este dato en este momento. Vuelve a intentar en unos segundos.' };
    } else {
      if (cache) { try { cache.put(flagKey, '1', 60); } catch (ePutFlag) {} }
      var descargoOk = false;
      try {
        descargoOk = (esCofres ? descargarUpcomingChestsJugador('#' + tagNorm) : descargarBattlelogJugador('#' + tagNorm)) === true;
      } catch (eDesc) {
        Logger.log('[WebAPI] _webObtenerJsonJugadorDelDia(' + tipo + '): la descarga de ' + tagNorm + ' fallo (' + eDesc.message + ').');
      }
      if (cache) { try { cache.remove(flagKey); } catch (eRem) {} }

      if (descargoOk) {
        descargoAhora = true;
        try { archivo = _webBuscarArchivoJsonJugador(folderId, tagNorm); } catch (eRebuscar) { archivo = null; }
        esDeHoy = !!archivo;
      } else {
        actualizacionFallida = true;
      }
    }
  }

  if (!archivo) return { ok: false, error: msgFallo };

  var data;
  try {
    data = JSON.parse(archivo.getBlob().getDataAsString());
  } catch (eParse) {
    Logger.log('[WebAPI] _webObtenerJsonJugadorDelDia(' + tipo + '): el JSON guardado de ' + tagNorm + ' no se pudo leer (' + eParse.message + ').');
    return { ok: false, error: msgFallo };
  }
  var valido = esCofres ? (data && Array.isArray(data.items)) : Array.isArray(data);
  if (!valido) return { ok: false, error: msgFallo };

  return {
    ok: true,
    data: data,
    origen: descargoAhora ? 'api' : (esDeHoy ? 'drive_hoy' : 'drive_anterior'),
    fechaDescarga: Utilities.formatDate(archivo.getLastUpdated(), tzLima, 'dd/MM/yyyy HH:mm'),
    actualizacionFallida: actualizacionFallida
  };
}

// _webCofresJugador(): ACTUALIZADO (29-sep-2026, pedido de la usuaria): esta nota reemplaza los parrafos de mas abajo que dicen "EN VIVO", "llamada en vivo por click" y "NO guarda nada en Drive"; el resto (cruce con Backup_Cofres.csv, campos… [→ Contexto_Base_Web.md §37B284]
function _webCofresJugador(tagBuscado, opciones) {
  var tagNorm = cleanTag(tagBuscado);
  if (!tagNorm) return { ok: false, error: 'Falta el Tag del jugador.' };
  if (!_webPuedeVerCofresBattlelog(tagNorm, opciones)) {
    return { ok: false, error: WEB_MSG_SIN_REGISTRO_JSON, sinRegistro: true };
  }

  // CAMBIO (29-sep-2026): ya no se llama a la API en cada clic. La lectura y la descarga (una por Tag y por dia) viven en _webObtenerJsonJugadorDelDia(). El bug de 27-sep del '#' (encodeTag necesita el '#') queda resuelto porque… [→ Contexto_Base_Web.md §37B285]
  var lectura = _webObtenerJsonJugadorDelDia('cofres', tagNorm, !!(opciones && opciones.forzar === true));
  if (!lectura.ok) return { ok: false, error: lectura.error };
  var data = lectura.data;

  // Backup_Cofres.csv: se busca Name/Nombre/Link por NOMBRE de columna (no por posición fija) — así, si el usuario reordena columnas al editarlo a mano (como ya hizo al agregar "Link" después de "Nombre"), esto sigue encontrándolas… [→ Contexto_Base_Web.md §37B286]
  var csvCofres = _leerCofresCSV();
  var idxName   = csvCofres.headers.indexOf('Name');
  var idxNombre = csvCofres.headers.indexOf('Nombre');
  var idxLink   = csvCofres.headers.indexOf('Link');

  var porName = {};
  if (idxName > -1) {
    for (var i = 0; i < csvCofres.rows.length; i++) {
      var nameFila = String(csvCofres.rows[i][idxName] || '').trim();
      if (!nameFila) continue;
      porName[nameFila] = {
        nombre: (idxNombre > -1) ? String(csvCofres.rows[i][idxNombre] || '').trim() : '',
        link:   (idxLink   > -1) ? String(csvCofres.rows[i][idxLink]   || '').trim() : ''
      };
    }
  }

  var items = data.items.map(function (it) {
    var nameOriginal = String((it && it.name) || '');
    var match = porName[nameOriginal];
    return {
      index:  (it && it.index),
      name:   nameOriginal,
      nombre: (match && match.nombre) ? match.nombre : nameOriginal, // fallback al inglés
      link:   (match && match.link) ? match.link : ''
    };
  });

  return { ok: true, items: items, origen: lectura.origen, fechaDescarga: lectura.fechaDescarga, actualizacionFallida: lectura.actualizacionFallida };
}

// _obtenerArenaCompletaDesdeCatalogo(): NUEVO (27-sep-2026, pedido usuario -- "se debe procesar toda la información, haciendo pasar todos los datos disponibles en los csv", battlelog del perfil web). A diferencia de _resolverArenaDesdeCatalogo()… [→ Contexto_Base_Web.md §37B287]
function _obtenerArenaCompletaDesdeCatalogo(rawName) {
  var rawStr = String(rawName === undefined || rawName === null ? '' : rawName).trim();
  var vacio = { id: null, name: '', rawName: rawStr, nombre: '', nombre2: '' };
  if (!rawStr) return vacio;

  if (!_ARENA_CSV_MEMO) _ARENA_CSV_MEMO = _leerArenaCSV(); // H-017: el catálogo se convierte una vez por ejecución
  var csv = _ARENA_CSV_MEMO; // headers: N°, ID, Name, RawName, Nombre, Nombre_2
  for (var i = 0; i < csv.rows.length; i++) {
    if (String(csv.rows[i][3] || '').trim() === rawStr) {
      var idNum = Number(csv.rows[i][1]);
      return {
        id:      isNaN(idNum) ? null : idNum,
        name:    String(csv.rows[i][2] || '').trim(),
        rawName: rawStr,
        nombre:  String(csv.rows[i][4] || '').trim(),
        nombre2: String(csv.rows[i][5] || '').trim()
      };
    }
  }
  return vacio; // sin match -- el catálogo todavía no vio esta arena
}

// _obtenerModoCompletoDesdeCatalogo(): Mismo criterio que _obtenerArenaCompletaDesdeCatalogo() (justo arriba), pero contra Backup_Modo.csv (headers: N°, ID, Name, Nombre -- sin Nombre_2, ese catálogo no tiene segunda traducción). Solo lectura, no encola filas nuevas… [→ Contexto_Base_Web.md §37B288]
function _obtenerModoCompletoDesdeCatalogo(modoId) {
  var idStr = String(modoId === undefined || modoId === null ? '' : modoId).trim();
  var vacio = { id: null, name: '', nombre: '' };
  if (!idStr) return vacio;

  if (_CATALOGO_MODO_CACHE === null) _CATALOGO_MODO_CACHE = _leerModoCSV(); // H-017: la misma memoria que _resolverModoDesdeCatalogo()
  var csv = _CATALOGO_MODO_CACHE; // headers: N°, ID, Name, Nombre
  for (var i = 0; i < csv.rows.length; i++) {
    if (String(csv.rows[i][1] || '').trim() === idStr) {
      return {
        id:     Number(csv.rows[i][1]),
        name:   String(csv.rows[i][2] || '').trim(),
        nombre: String(csv.rows[i][3] || '').trim()
      };
    }
  }
  return vacio; // sin match -- el catálogo todavía no vio este modo
}

// _webBattlelogJugador(): ACTUALIZADO (29-sep-2026, pedido de la usuaria): esta nota reemplaza lo que dice mas abajo sobre consultar "EN VIVO"; el resto (resumen por batalla, arena/modo, boatBattle, trophyChange) sigue vigente. Mismo criterio que… [→ Contexto_Base_Web.md §37B289]
function _webBattlelogJugador(tagBuscado, opciones) {
  var tagNorm = cleanTag(tagBuscado);
  if (!tagNorm) return { ok: false, error: 'Falta el Tag del jugador.' };
  if (!_webPuedeVerCofresBattlelog(tagNorm, opciones)) {
    return { ok: false, error: WEB_MSG_SIN_REGISTRO_JSON, sinRegistro: true };
  }

  // CAMBIO (29-sep-2026): lectura desde el JSON de Drive, con una descarga por Tag y por dia (ver _webObtenerJsonJugadorDelDia()). Sin llamadas en vivo por clic. [→ Contexto_Base_Web.md §37B290]
  var lectura = _webObtenerJsonJugadorDelDia('battlelog', tagNorm, !!(opciones && opciones.forzar === true));
  if (!lectura.ok) return { ok: false, error: lectura.error };
  var data = lectura.data;

  var tz = Session.getScriptTimeZone() || 'America/Lima';

  var batallas = data.map(function (b) {
    var miEquipo = (b && b.team && b.team[0]) || {};
    var rival    = (b && b.opponent && b.opponent[0]) || {};
    var esBoat   = (b && b.type === 'boatBattle');

    var fechaObj = _parseFechaApiSupercell(b && b.battleTime);
    var fechaTxt = fechaObj ? Utilities.formatDate(fechaObj, tz, 'dd/MM/yyyy HH:mm') : '';

    var resultado;
    if (esBoat) {
      resultado = (b && b.boatBattleWon) ? 'victoria' : 'derrota';
    } else {
      var miCrowns    = Number(miEquipo.crowns) || 0;
      var rivalCrowns = Number(rival.crowns) || 0;
      resultado = miCrowns > rivalCrowns ? 'victoria' : (miCrowns < rivalCrowns ? 'derrota' : 'empate');
    }

    // Catálogos completos (Backup_Arena.csv/Backup_Modo.csv) -- ver docblock.
    var arenaCat = _obtenerArenaCompletaDesdeCatalogo(b && b.arena && b.arena.rawName);
    var modoCat  = _obtenerModoCompletoDesdeCatalogo(b && b.gameMode && b.gameMode.id);

    // Mismo texto ya resuelto que la versión anterior (Nombre -> Name -> dato crudo), reutilizando los resolvers existentes -- no se duplica esa lógica de fallback aquí, solo se manda además el detalle crudo. [→ Contexto_Base_Web.md §37B291]
    var arenaTxt = _resolverArenaDesdeCatalogo(b && b.arena && b.arena.rawName);
    var modoTxt  = _resolverModoDesdeCatalogo(b && b.gameMode && b.gameMode.id) ||
                    String((b && b.gameMode && b.gameMode.name) || '');

    // trophyChange: solo viene en pathOfLegend (Ranked 1v1) -- undefined en el resto de los tipos, se manda null explícito para que el frontend distinga "no aplica" de "0 trofeos". [→ Contexto_Base_Web.md §37B292]
    var trophyChangeRaw = miEquipo.trophyChange;
    var trophyChange = (trophyChangeRaw === undefined || trophyChangeRaw === null)
      ? null
      : Number(trophyChangeRaw);

    var fila = {
      fecha:       fechaTxt,
      fechaOrden:  fechaObj ? fechaObj.getTime() : 0,
      tipo:        String((b && b.type) || ''),
      modo:        modoCat,
      modoTxt:     modoTxt,
      arena:       arenaCat,
      arenaTxt:    arenaTxt,
      resultado:   resultado,
      miCorona:    esBoat ? null : (Number(miEquipo.crowns) || 0),
      rivalCorona: esBoat ? null : (Number(rival.crowns) || 0),
      trophyChange: trophyChange,
      // NUEVO (27-sep-2026, pedido usuario): nombre del jugador TAL COMO figuraba en esa batalla (puede haberse cambiado el nombre después). Archivo 37_Web_API.gs, función _webBattlelogJugador(): antes solo se mandaba miClan; perfil.html… [→ Contexto_Base_Web.md §37B293]
      miNombre:    String(miEquipo.name || ''),
      miClan:      (miEquipo.clan && miEquipo.clan.name) || '',
      miClanTag:   (function () { var t = '#' + cleanTag(miEquipo.clan && miEquipo.clan.tag); return (t !== '#' && CFG.TERNA_TAGS.indexOf(t) >= 0) ? t : ''; })(), // §PF418 (tanda 6g): clanTag aditivo; solo si el clan es Terna (un clan externo queda con '' y enlaza por nombre)
      miClanTagExt: (function () { var t = '#' + cleanTag(miEquipo.clan && miEquipo.clan.tag); return (t !== '#' && CFG.TERNA_TAGS.indexOf(t) < 0) ? t : ''; })(), // §PF428: Tag del clan propio de la batalla cuando NO es Terna (perfil.html lo enlaza a RoyaleAPI); aditivo, miClanTag no cambia
      rivalNombre: String(rival.name || ''),
      rivalClan:   (rival.clan && rival.clan.name) || '',
      rivalClanTag: (function () { var t = '#' + cleanTag(rival.clan && rival.clan.tag); return t !== '#' ? t : ''; })(), // §PF429: Tag del clan del rival (perfil.html lo enlaza a RoyaleAPI); aditivo
      eventTag:    String((b && b.eventTag) || ''),
      deckSelection: String((b && b.deckSelection) || ''),
      mazoBatalla: _webMazoDeBatalla_(miEquipo) // §PF598 (30-nov-2026, pedido de la usuaria): cartas que el jugador USÓ en esa batalla (no «sus mazos»); null si el JSON no las trae
    };
    if (esBoat) {
      fila.barcoLado            = (b && b.boatBattleSide) || '';
      fila.barcoTorresNuevas    = Number(b && b.newTowersDestroyed) || 0;
      fila.barcoTorresRestantes = Number(b && b.remainingTowers) || 0;
    }
    return fila;
  });

  // La API ya entrega battleTime descendente (más reciente primero), pero se reordena explícito por si algún día no lo trae así -- mismo criterio defensivo que _webTorneosJugador() (arriba en este archivo). [→ Contexto_Base_Web.md §37B294]
  batallas.sort(function (a, b) { return b.fechaOrden - a.fechaOrden; });
  batallas.forEach(function (b) { delete b.fechaOrden; });

  return { ok: true, batallas: batallas, origen: lectura.origen, fechaDescarga: lectura.fechaDescarga, actualizacionFallida: lectura.actualizacionFallida };
}

// _webMazoDeBatalla_(equipo) [→ Contexto_Base_Web.md §PF598]
// 30-nov-2026 (pedido de la usuaria: «muestra los mazos en battlelogs, junto a su batalla»; «no lo usado en una batalla» como si fuera un mazo del jugador): arma, a partir de `team[0]` de UNA batalla del JSON del battlelog, las cartas que el jugador usó en esa batalla
// ({ cartas: [...], torres: [...] }, con `torres` = `supportCards`, las tropas de torre) o null si el JSON no trae ninguna. Es SOLO lo usado en esa batalla: un jugador puede tener mazos que no usó o haberlos cambiado después, y esos no salen de aquí.
// No separa los mazos de un duelo (16 o 24 cartas): no está comprobado cómo se reparten, así que se manda el conjunto tal cual. De cada carta manda lo mínimo (id, nombre, nivel, tope, rareza, elixir e ícono `medium`); no manda `evolutionLevel`
// ni los íconos de evolución o héroe porque en el battlelog no está probado que signifiquen «equipada en esa batalla». Aditivo: no suma llamadas a la API (el JSON ya se descarga).
function _webMazoDeBatalla_(equipo) {
  var compactar = function (c) {
    if (!c || c.id === undefined || c.id === null) return null;
    var urls = c.iconUrls || {};
    return {
      id:         c.id,
      name:       String(c.name || ''),
      level:      (c.level === undefined || c.level === null) ? null : Number(c.level),
      maxLevel:   (c.maxLevel === undefined || c.maxLevel === null) ? null : Number(c.maxLevel),
      rarity:     String(c.rarity || ''),
      elixirCost: (c.elixirCost === undefined || c.elixirCost === null) ? null : Number(c.elixirCost),
      iconUrls:   { medium: String(urls.medium || '') }
    };
  };
  var cartas = ((equipo && equipo.cards) || []).map(compactar).filter(function (x) { return x; });
  var torres = ((equipo && equipo.supportCards) || []).map(compactar).filter(function (x) { return x; });
  if (!cartas.length && !torres.length) return null;
  return { cartas: cartas, torres: torres };
}

// _webTorneosJugador(): FASE 7 (29-ago-2026, pedido del usuario — botón "Ver Torneos" del perfil en jugadores.html). A diferencia de _webTorneos() (que solo expone el Top 3 del torneo MÁS RECIENTE, sin indagar en ningún jugador puntual), esta función es… [→ Contexto_Base_Web.md §37B276]
function _webTorneosJugador(tagBuscado, opciones) {
  var tagNorm = cleanTag(tagBuscado);
  if (!tagNorm) return { ok: false, error: 'Falta el Tag del jugador.' };

  // CAMBIO (28-sep-2026, Fase 5b tanda A3, decisión del usuario: "sí" a que torneos responda vacío para inactivos): para un visitante, una cuenta inactiva responde igual que un Tag sin participaciones (ok:true, torneos:[]). Con… [→ Contexto_Base_Web.md §37B277]
  if (_webCuentaOcultaParaVisitante(tagNorm, opciones)) return { ok: true, torneos: [] };

  var ss = _getSs();
  var lecturaTA = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.T_ASISTENCIA, 'Backup_T_Asistencia.csv', TA_TOTAL_COLS);
  var taData = lecturaTA.filas;
  if (!taData.length) return { ok: true, torneos: [] };

  var tz = Session.getScriptTimeZone() || 'America/Lima';

  var torneos = taData
    .filter(function (f) { return cleanTag(f[TA.TAG - 1]) === tagNorm; })
    .map(function (f) {
      var fechaCelda = f[TA.FECHA - 1];
      var fechaTxt = (fechaCelda instanceof Date && !isNaN(fechaCelda.getTime()))
        ? Utilities.formatDate(fechaCelda, tz, 'dd/MM/yyyy') : '';
      return {
        idTorneo:  f[TA.ID - 1],
        fecha:     fechaTxt,
        fechaOrden: (fechaCelda instanceof Date) ? fechaCelda.getTime() : 0,
        puesto:    f[TA.PUESTO - 1],
        victorias: Number(f[TA.VICTORIAS - 1]) || 0,
        clan:      String(f[TA.CLAN - 1] || ''),
        clanTag:   String(f[TA.CLAN_TAG - 1] || '') // PF406: aditivo, junto a clan
      };
    })
    .sort(function (a, b) { return b.fechaOrden - a.fechaOrden; })
    .map(function (t) { delete t.fechaOrden; return t; });

  return { ok: true, torneos: torneos };
}

// ----- Público: torneos -----

// _webTorneos(opciones): FASE 1 (24-ago-2026): listado público de los últimos torneos de T_Lista (id, fecha, clan organizador, link de la app) + ganadores del torneo MÁS RECIENTE, con la misma elegibilidad que actualizarDocGanadoresTorneo() (28_Torneos_Docs.gs: top 3 por Puesto en T_Asistencia, filtrado por el Ataques configurado por clan en T_Lista con exención por domingo opcional y trofeos >= Min_T de su clan), para que la web nunca difiera del doc "Ganadores (torneo)"; no expone Contraseña ni Link_JSON (uso interno del bot), solo Link_app; CAMBIO 28-sep-2026 (Fase 5b tanda D): el listado y los resultados siguen mostrando ex-miembros sin filtrar (registro histórico, confirmado por el usuario); _webGanadoresTorneoMasReciente() recibe opciones y agrega el campo tag a cada participante (top3 y participantes), que sale null si _webCuentaOcultaParaVisitante() lo oculta (criterio A5: Inactivos o Directorio Estado='Inactivo') salvo opciones.esAdmin; torneos.html lo usa para enlazar a perfil.html?tag=...; el Tag nunca se expone de forma incondicional. @param {{esAdmin?:boolean}=} opciones; @returns {{torneos: Array, ganadores: Object|null}} [→ Contexto_Base_Web.md §37B148]
function _webTorneos(opciones) {
  var ss = _getSs();
  // FIX 09-sep-2026 (Consolidado_Cambios_Pendientes_Torneos_Sorteos.md, sección 24): T_Lista tiene encabezado de 2 filas, así que los datos arrancan en la fila 3 (guard < 3, getRange(3, ...), - 2 filas); antes se leía desde la fila 2 y la primera fila real se saltaba; FASE 15-sep-2026 (fallback web->CSV): usa _obtenerFilasConFallbackCSV() con headerRowsHoja=2 y cae a Backup_T_Lista.csv (que ya trae 1 sola fila combinada) en vez de devolver { torneos: [], ganadores: null }; OJO: solo cubre el LISTADO; _webGanadoresTorneoMasReciente() y la cadena _getParticipantesFusionadosPorTorneo()/_aplicarResolucionesTorneo() (26_Torneos_Core.gs, lee T_Resoluciones) seguían sin fallback propio, pendiente como paso aparte. [→ Contexto_Base_Web.md §37B149]
  var lecturaTL = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.T_LISTA, 'Backup_T_Lista.csv', TL_TOTAL_COLS, 2);
  if (lecturaTL.origen === 'vacio') return { torneos: [], ganadores: null };

  var listaData = lecturaTL.filas;
  if (lecturaTL.origen === 'csv') {
    // Igual que en importarTListaDesdeCSV(): el CSV guarda Fecha como texto canónico ("dd/MM/yyyy..."), no como Date; hay que reconstruirla antes del filtro instanceof Date de más abajo o TODAS las filas del fallback se descartarían en silencio. [→ Contexto_Base_Web.md §37B150]
    listaData = listaData.map(function (f) {
      var nueva = f.slice();
      var fechaObj = _parseSpanishDate(nueva[TL.FECHA - 1]);
      if (fechaObj instanceof Date && !isNaN(fechaObj.getTime())) nueva[TL.FECHA - 1] = fechaObj;
      return nueva;
    });
  }

  // PF154 (21-oct-2026, decisión de la usuaria): un torneo con continuación es UN solo torneo en la web. Solo salen las raíces de cada grupo (misma regla que _webHistorialTorneos()); `partes` cuenta la raíz más sus continuaciones (raíz + 1 continuación = 2) e `idsPartes` lista los ids del grupo. Fecha, clan y organizador son los de la raíz. [→ Contexto_Base_Web.md §PF154]
  var grupos = _resolverGruposContinuacionTorneos(ss);
  var torneos = listaData
    .filter(function (f) { return f[TL.FECHA - 1] instanceof Date && f[TL.ID - 1]; })
    .filter(function (f) {
      var id = String(f[TL.ID - 1]);
      var raiz = grupos.raizPorId.hasOwnProperty(id) ? grupos.raizPorId[id] : id;
      return raiz === id; // las continuaciones no salen como torneo aparte
    })
    .map(function (f) {
      var idTxt = String(f[TL.ID - 1]);
      var idsGrupo = grupos.grupoPorRaiz[idTxt] || [idTxt];
      return {
        id:          f[TL.ID - 1],
        fecha:       f[TL.FECHA - 1].toISOString(),
        clan:        String(f[TL.CLAN - 1] || ''),
        clanTag:     String(f[TL.CLAN_TAG - 1] || ''), // PF406: aditivo, junto a clan
        organizador: String(f[TL.ORGANIZADOR - 1] || ''),
        linkApp:     (opciones && opciones.esAdmin) ? String(f[TL.LINK_APP - 1] || '') : '', // §PF775 (H-043): el enlace de inscripción trae la contraseña (joinTournament?id=..&pass=..); solo sale con sesión de administrador. Ninguna página de Web lo muestra.
        partes:      idsGrupo.length,
        idsPartes:   idsGrupo.slice()
      };
    })
    .sort(function (a, b) { return new Date(b.fecha) - new Date(a.fecha); })
    .slice(0, 10); // últimos 10 — listado + resultados sin sobrecargar la página

  return { torneos: torneos, ganadores: _webGanadoresTorneoMasReciente(ss, opciones) };
}

// _webGanadoresTorneoMasReciente(ss, opciones): helper de _webTorneos(); réplica exacta (solo lectura, JSON en vez de Google Doc) de actualizarDocGanadoresTorneo() (28_Torneos_Docs.gs): torneo de mayor Fecha de T_Lista, top 3 (fusionando Victorias/Puesto de todo el grupo de continuación, _getParticipantesFusionadosPorTorneo(), 26_Torneos_Core.gs, FASE 23), filtrado a quienes cumplen los requisitos de "calificado" (Ataques configurado por clan en T_Lista con exención por domingo opcional, FIX 19-sep-2026, antes 16 fijo; trofeos >= Min_T de su clan según la temporada de Extra!Mostrar); si nadie del top 3 real califica, top3 puede salir vacío (nunca se rellena con el 4.°/5.°); FASE 24 (02-sep-2026): top3 y lista completa reflejan las resoluciones vigentes de T_Resoluciones (_aplicarResolucionesTorneo()/_topNTrasResoluciones()): un descalificado sale del top3 pero sigue en participantes con descalificado:true, y "Empate - Reparto de premio" sale con premioRepartido:true; hasta entonces no se exponía el Tag (el panel admin usa _webAdminGanadoresTorneoDetalle() cuando necesita el Tag para registrar una resolución); CAMBIO 28-sep-2026 (Fase 5b tanda D): cada objeto de top3 y participantes trae tag condicional vía _webCuentaOcultaParaVisitante(p.tag, opciones) (null si la cuenta está oculta y opciones.esAdmin no es true; torneos.html lo usa para decidir link a perfil.html o texto plano; mismo patrón que _webTorneosJugador/_webHistorialGuerraComparador). @param {{esAdmin?:boolean}=} opciones; @returns {{idTorneo, fecha:string, top3:Array, participantes:Array}|null} (participantes = lista completa con Victorias > 0, sin el filtro de calificado) [→ Contexto_Base_Web.md §37B151]
function _webGanadoresTorneoMasReciente(ss, opciones) {
  // FASE 15-sep-2026 (fallback web->CSV): ya no se exige T_Asistencia como hoja viva (shTA.getLastRow() >= 2) antes de seguir; _getParticipantesFusionadosPorTorneo() (26_Torneos_Core.gs) cae sola a Backup_T_Asistencia.csv (y devuelve participantes vacíos si tampoco hay CSV, sin romper esta función); exigirla aquí solo bloqueaba el camino antes de que ese fallback pudiera actuar. [→ Contexto_Base_Web.md §37B152]

  // FASE 15-sep-2026 (fallback web->CSV, continuación de _webTorneos()): T_Lista ya no se lee con shTL.getRange() directo sino con _obtenerFilasConFallbackCSV() (01_Config_Global.gs), headerRowsHoja=2 como en _webTorneos(); si T_Lista no está disponible o está vacía, cae a Backup_T_Lista.csv. [→ Contexto_Base_Web.md §37B153]
  var lecturaTL = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.T_LISTA, 'Backup_T_Lista.csv', TL_TOTAL_COLS, 2);
  if (lecturaTL.origen === 'vacio') return null;

  var listaData = lecturaTL.filas;
  if (lecturaTL.origen === 'csv') {
    // Igual que en _webTorneos(): el CSV guarda Fecha como texto canónico ("dd/MM/yyyy..."), no como Date; reconstruirla antes del filtro instanceof Date o todas las filas del fallback se descartarían en silencio. [→ Contexto_Base_Web.md §37B154]
    listaData = listaData.map(function (f) {
      var nueva = f.slice();
      var fechaObj = _parseSpanishDate(nueva[TL.FECHA - 1]);
      if (fechaObj instanceof Date && !isNaN(fechaObj.getTime())) nueva[TL.FECHA - 1] = fechaObj;
      return nueva;
    });
  }

  // FIX 13-sep-2026 (FASE 0 del plan de corrección Torneo/Sorteo): esta función quedó fuera del barrido original y calculaba "mayor Fecha" a mano sin consultar Extra!Torneo_Vigente_ID; ahora sigue el mismo criterio que _getConfigMasRecienteCategoria(). [→ Contexto_Base_Web.md §37B155]
  var idMasReciente = null, fechaMasReciente = null;
  var idVigenteExtraTorneo = _getIdVigenteExtra('Torneo');
  if (idVigenteExtraTorneo) {
    for (var i = 0; i < listaData.length; i++) {
      if (String(listaData[i][TL.ID - 1] || '') === idVigenteExtraTorneo) {
        idMasReciente = listaData[i][TL.ID - 1];
        fechaMasReciente = listaData[i][TL.FECHA - 1];
        break;
      }
    }
  }
  if (!idMasReciente) {
    for (var i = 0; i < listaData.length; i++) {
      var f = listaData[i][TL.FECHA - 1];
      if (f instanceof Date && (!fechaMasReciente || f > fechaMasReciente)) {
        fechaMasReciente = f;
        idMasReciente = listaData[i][TL.ID - 1];
      }
    }
  }
  if (!idMasReciente) return null;

  // FASE 23 (30/08/2026, Tag_Tor_2): mismo fusionado que actualizarDocGanadoresTorneo() (28_Torneos_Docs.gs): si el torneo más reciente pertenece a un grupo de continuación, se fusionan Victorias y Puesto de todo el grupo antes de tomar el top 3; FASE 24 (02-sep-2026): _getParticipantesFusionadosPorTorneo() ya aplica las resoluciones vigentes y _topNTrasResoluciones() arma el top 3 real (excluye descalificados, respeta el Puesto_Final de un desempate) en vez del slice(0,3) de antes. [→ Contexto_Base_Web.md §37B156]
  var _medT0 = Date.now(), _medPaso = Date.now(), _med = []; // 17-oct-2026 (PF091): medición por paso, solo Logger.log; [→ Contexto_Base_Web.md §PF091]
  function _medMarca(n) { var a = Date.now(); _med.push(n + '=' + (a - _medPaso) + 'ms'); _medPaso = a; }
  var participantesGrupo = _getParticipantesFusionadosPorTorneo(ss, idMasReciente).participantes;
  _medMarca('participantes');
  var top3 = _topNTrasResoluciones(participantesGrupo, 3);

  // FIX 02-sep-2026 (PDF de torneos: "mostrar los resultados de T_Control" y de todos los participantes con más de cero victorias, para incentivar la participación): además del top3 calificado (el que decide premio) se expone la lista COMPLETA de participantes de este torneo con Victorias > 0 (el dato que pinta T_Control, sin quienes no ganaron ninguna partida); Puesto ya viene recalculado por _getParticipantesFusionadosPorTorneo() (empates comparten puesto); CAMBIO 28-sep-2026 (Fase 5b tanda D): el Tag deja de excluirse sin condición y sale condicional, igual que en top3Filtrado. [→ Contexto_Base_Web.md §37B159]
  // §PF736 (11-dic-2026, decisión de la usuaria: «decide tú»): lista completa de participantes (Victorias > 0), que no depende de la semana de guerra; se arma antes de la guarda del período.
  var participantes = participantesGrupo
    .filter(function (p) { return p.victorias > 0; })
    .map(function (p) {
      return {
        puesto:          p.puesto,
        nombre:          p.nombre,
        clan:            p.clan,
        clanTag:         p.clanTag || '', // PF406: aditivo, junto a clan
        victorias:       p.victorias,
        descalificado:   !!p.descalificado,
        premioRepartido: !!p.premioRepartido,
        tag:             _webCuentaOcultaParaVisitante(p.tag, opciones) ? null : p.tag
      };
    });

  var ctxReal = _getCtx();
  // §PF736: con el período de la API sospechoso (lectura adelantada, ver _getCtx(), §PF731) los ataques de «la semana actual» saldrían de otra semana y el top 3 calificado quedaría mal o vacío. Misma guarda que
  // actualizarDocGanadoresTorneo() (§PF734 punto 4), pero sin devolver un error: un error haría que torneos.json (53_Publicar_Torneos.gs) se publique SIN la sección «torneos» entera. Se devuelve el torneo y la lista
  // completa con `top3Pendiente: true` y el top 3 vacío; _publicarTorneosEstatico_() conserva entonces el top 3 ya publicado si es del mismo torneo (_conservarGanadoresPublicados_()).
  if (ctxReal && ctxReal.periodIndexSospechoso) {
    Logger.log('[TorneosMed] _webGanadoresTorneoMasReciente: período de la API sospechoso; el top 3 calificado queda pendiente (se conserva el ya publicado).');
    return { idTorneo: idMasReciente, fecha: fechaMasReciente.toISOString(), top3: [], top3Pendiente: true, participantes: participantes };
  }
  var temporadaMostrar = _getTemporadaMostrarExtra(ss, ctxReal);
  var ctx = _clonarCtxParaTemporada(ctxReal, temporadaMostrar);
  _medMarca('ctx');
  // 17-oct-2026 (PF091): los datos de Guerra se leen UNA vez y se pasan a los dos helpers (antes cada uno los leía por su cuenta, ~20 s c/u); [→ Contexto_Base_Web.md §PF091]
  var guerraDataUnica = _getDatosGuerraParaControl(ctx, ctxReal.temporada);
  _medMarca('datosGuerra');
  var ataquesSemanaPorTag = _getAtaquesYExentosSemanaActualPorTag(ctx, ctxReal.temporada, guerraDataUnica); // 19-sep-2026: { ataques, exentos }
  _medMarca('ataquesSemana');
  var factorMedallasPorTag = {}; // PF640
  var medallasOpcPorTag = {};    // PF641
  var trofeosPorTag = _getTrofeosGuerraAcumuladosPorTagParaTemporada(temporadaMostrar, ctxReal, guerraDataUnica, factorMedallasPorTag, medallasOpcPorTag);
  _medMarca('trofeos');
  var minTPorTag = _getMinTClanMaps().byTag;
  _medMarca('minT');
  // FIX 19-sep-2026: este endpoint había quedado fuera del cambio "el 16 fijo debe leer el Ataques configurado por clan en T_Lista" (actualizarDocGanadoresTorneo() ya usaba _ataquesMinTorneoPorTagClan() [antes ...PorNombreClan()]/_cumpleAtaquesTorneoClan()); con Ataques en 16 coincidía, pero con otro valor configurado la web mostraba un top3 distinto al del documento real. [→ Contexto_Base_Web.md §37B157]
  var ataquesMinPorTag = _ataquesMinTorneoPorTagClan(); // PF409: la clave es el Tag del clan

  var top3Filtrado = top3.filter(function (p) {
    var tag = p.tag;
    var clanTag = _clanTagDeFilaORespaldo_(p.clanTag, p.clan); // PF409: por Tag; el nombre solo si la fila no trae Tag
    var trofeos = trofeosPorTag[tag] || 0;
    var minT = minTPorTag[clanTag] !== undefined ? minTPorTag[clanTag] : CFG.MIN_T_DEFAULT;
    return _cumpleAtaquesTorneoClan(ataquesSemanaPorTag[tag], ataquesMinPorTag, clanTag) && Math.max(0, trofeos - (medallasOpcPorTag[tag] || 0)) >= _medallasExigidas_(minT, factorMedallasPorTag[tag]); // 19-sep-2026; PF640: 75 % en la semana con domingo opcional; PF641: sin contar lo hecho ese domingo
  }).map(function (p) {
    return {
      puesto:          p.puesto,
      nombre:          p.nombre,
      clan:            p.clan,
      clanTag:         p.clanTag || '', // PF406: aditivo, junto a clan
      victorias:       p.victorias,
      premioRepartido: !!p.premioRepartido,
      // CAMBIO 28-sep-2026 (Fase 5b tanda D): tag condicional; ver el docblock de la función para el criterio completo. [→ Contexto_Base_Web.md §37B158]
      tag:             _webCuentaOcultaParaVisitante(p.tag, opciones) ? null : p.tag
    };
  });


  _medMarca('top3yLista');
  Logger.log('[TorneosMed] _webGanadoresTorneoMasReciente total=' + (Date.now() - _medT0) + 'ms; ' + _med.join(', '));
  return { idTorneo: idMasReciente, fecha: fechaMasReciente.toISOString(), top3: top3Filtrado, participantes: participantes };
}

// _webHistorialTorneos(opciones): FASE 9 (30-ago-2026, "salón de la fama" en torneos.html): top 3 por Puesto de CADA torneo de T_Lista; a propósito NO aplica el filtro de "calificado" de _webGanadoresTorneoMasReciente() (Ataques por clan + trofeos >= Min_T), porque se apoya en el acumulado de la SEMANA DE GUERRA ACTUAL (_getAtaquesSemanaActualPorTag()/_getTrofeosGuerraAcumuladosPorTagParaTemporada()) y para un torneo de hace semanas o meses daría resultados incorrectos sin avisar (Guerra no guarda un histórico indexable por fecha arbitraria), así que muestra el resultado real ya cerrado de T_Asistencia; tampoco filtra por Admin ni por Estado del Directorio (a diferencia de _webAscensosRecientes()): es un registro de torneos ya jugados y un ganador sigue siéndolo aunque hoy sea admin o ya no esté activo; FASE 23 (30/08/2026, Tag_Tor_2): un torneo de continuación no sale como entrada aparte, se fusiona con la RAÍZ de su grupo (_resolverGruposContinuacionTorneos(), 26_Torneos_Core.gs; mismo criterio que T_Control y Ganadores) con Victorias/Puesto sumados; FASE 24 (02-sep-2026): el top3 usa _topNTrasResoluciones() (excluye descalificados, respeta el Puesto_Final de un desempate); participantes sigue mostrando a los descalificados (descalificado:true) y ambos exponen premioRepartido:true cuando corresponde; lectura pública con el mismo WEB_MEMBER_TOKEN de solo lectura que webTorneos; CAMBIO 28-sep-2026 (Fase 5b tanda D): como en _webGanadoresTorneoMasReciente(), top3 y participantes traen tag condicional (_webCuentaOcultaParaVisitante(p.tag, opciones): null para Inactivos/Estado='Inactivo' salvo opciones.esAdmin); el salón de la fama sigue mostrando a ex-miembros sin ocultar nombre/clan/puesto, solo el Tag es condicional (torneos.html decide enlace o texto plano). @param {{esAdmin?:boolean}=} opciones; @returns {{historial: Array<{idTorneo, fecha:string, top3:Array, participantes:Array}>}} (participantes = lista completa de ese torneo con Victorias > 0) [→ Contexto_Base_Web.md §37B160]
function _webHistorialTorneos(opciones) {
  var ss = _getSs();
  // FASE 15-sep-2026 (fallback web->CSV, continuación de _webTorneos()/_webGanadoresTorneoMasReciente()): T_Lista se lee con _obtenerFilasConFallbackCSV() (01_Config_Global.gs), headerRowsHoja=2 (la hoja tiene 2 filas de encabezado fusionadas, el CSV ya trae 1 combinada), que cae a Backup_T_Lista.csv si la hoja no está disponible o está vacía; T_Asistencia no necesita un shTA propio aquí: su fallback está un nivel más adentro, en _getParticipantesFusionadosPorTorneo() (26_Torneos_Core.gs), que cae sola a Backup_T_Asistencia.csv (o devuelve participantes vacíos sin romper esta función). [→ Contexto_Base_Web.md §37B161]
  var lecturaTL = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.T_LISTA, 'Backup_T_Lista.csv', TL_TOTAL_COLS, 2);
  if (lecturaTL.origen === 'vacio') return { historial: [] };

  var listaData = lecturaTL.filas;
  if (lecturaTL.origen === 'csv') {
    // Igual que en _webTorneos()/_webGanadoresTorneoMasReciente(): el CSV guarda Fecha como texto canónico, no como Date; reconstruirla antes del filtro instanceof Date o todo el historial quedaría vacío en silencio. [→ Contexto_Base_Web.md §37B162]
    listaData = listaData.map(function (f) {
      var nueva = f.slice();
      var fechaObj = _parseSpanishDate(nueva[TL.FECHA - 1]);
      if (fechaObj instanceof Date && !isNaN(fechaObj.getTime())) nueva[TL.FECHA - 1] = fechaObj;
      return nueva;
    });
  }

  var grupos = _resolverGruposContinuacionTorneos(ss);

  var historial = listaData
    .filter(function (f) { return f[TL.FECHA - 1] instanceof Date && f[TL.ID - 1]; })
    .filter(function (f) {
      var id = String(f[TL.ID - 1]);
      var raiz = grupos.raizPorId.hasOwnProperty(id) ? grupos.raizPorId[id] : id;
      return raiz === id; // las continuaciones se fusionan en su raíz, no salen como torneo aparte
    })
    .map(function (f) {
      var id = f[TL.ID - 1];
      var participantesGrupo = _getParticipantesFusionadosPorTorneo(ss, id).participantes;
      var top3 = _topNTrasResoluciones(participantesGrupo, 3).map(function (p) {
        return {
          puesto:          p.puesto,
          nombre:          p.nombre,
          clan:            p.clan,
          clanTag:         p.clanTag || '', // PF406: aditivo, junto a clan
          victorias:       p.victorias,
          premioRepartido: !!p.premioRepartido,
          // CAMBIO 28-sep-2026 (Fase 5b tanda D): tag condicional; ver el docblock de _webHistorialTorneos() para el criterio completo. [→ Contexto_Base_Web.md §37B163]
          tag:             _webCuentaOcultaParaVisitante(p.tag, opciones) ? null : p.tag
        };
      });
      // FIX 02-sep-2026 (PDF de torneos, puntos 12/13: "mostrar los resultados de T_Control" y de todos los participantes con más de cero victorias, no solo el top 3): mismo criterio que el FIX de _webGanadoresTorneoMasReciente(); se expone la lista completa de participantes de ESTE torneo con Victorias > 0 (el dato de T_Control), además del top3 del salón de la fama; CAMBIO 28-sep-2026 (Fase 5b tanda D): mismo tag condicional que en top3. [→ Contexto_Base_Web.md §37B164]
      var participantes = participantesGrupo
        .filter(function (p) { return p.victorias > 0; })
        .map(function (p) {
          return {
            puesto:          p.puesto,
            nombre:          p.nombre,
            clan:            p.clan,
            clanTag:         p.clanTag || '', // PF406: aditivo, junto a clan
            victorias:       p.victorias,
            descalificado:   !!p.descalificado,
            premioRepartido: !!p.premioRepartido,
            tag:             _webCuentaOcultaParaVisitante(p.tag, opciones) ? null : p.tag
          };
        });
      return {
        idTorneo: id,
        participantes: participantes,
        fecha:    f[TL.FECHA - 1].toISOString(),
        clan:     String(f[TL.CLAN - 1] || ''),
        clanTag:  String(f[TL.CLAN_TAG - 1] || ''), // PF406: aditivo, junto a clan
        top3:     top3
      };
    })
    .filter(function (t) { return t.top3.length > 0; }) // sin resultados registrados, no aporta al salón de la fama
    .sort(function (a, b) { return new Date(b.fecha) - new Date(a.fecha); })
    .slice(0, 30); // últimos 30 torneos con ganadores — de sobra para un salón de la fama

  return { historial: historial };
}

// ----- Administración: miembros, vetos y cuentas -----

// _webAdminBuscarMiembro(token, tagBuscado): como _webPerfilJugador() pero exige sesión de admin y agrega los campos editables (prefijo, celular, nomMulti, prestamo) para precargar el formulario de gestión; FIX 09-sep-2026: `fila` puede ser null con perfil.ok true (jugador sin fila en Directorio, vía _webPerfilJugadorSinRegistro()); en ese caso los 4 campos salen vacíos. [→ Contexto_Base_Web.md §37B186]
function _webAdminBuscarMiembro(token, tagBuscado) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var perfil = _webPerfilJugador(tagBuscado, { esAdmin: true }); // sesión ya validada arriba (Fase 5b tanda A: el panel sigue viendo inactivos)
  if (!perfil.ok) return perfil;

  var fila = _webBuscarFilaDirectorioPorTag(tagBuscado);
  perfil.jugador.editable = fila ? {
    prefijo:  String(fila[DC.PREFIJO   - 1] || ''),
    celular:  String(fila[DC.CELULAR   - 1] || ''),
    nomMulti: String(fila[DC.NOM_MULTI - 1] || ''),
    prestamo: String(fila[DC.PRESTAMO  - 1] || ''),
    usuarioWsp: _limpiarUsuarioWsp_(fila[DC.USUARIO_WSP - 1]) // 3-dic-2026
  } : { prefijo: '', celular: '', nomMulti: '', prestamo: '', usuarioWsp: '' };
  return perfil;
}

// _webAdminBuscarMiembroSugerencias(token, q): FIX 09-sep-2026; autocompletado del panel (admin.html, buscarSugerenciasMiembro()); busca por similitud (substring sin mayúsculas ni tildes) en Nombre, Nom_Multi y Tag sobre Directorio e Inactivos (activos o no, estén o no en un clan Terna); un Tag sin ningún registro solo se encuentra por Tag exacto con webAdminBuscarMiembro; no ordena (lo hace _ordenarSugerenciasMiembro() del frontend) ni filtra longitud mínima (2+ caracteres en el frontend); cualquier admin con sesión; FIX 24-sep-2026 (AVISO 6): cada hoja cae a su CSV (Backup_Directorio.csv / Backup_Inactivos.csv) con _obtenerFilasConFallbackCSV(). @returns {{ok, error?, resultados?:[{tag,nombre,nomMulti,clan,estado}]}} [→ Contexto_Base_Web.md §37B187]
function _webAdminBuscarMiembroSugerencias(token, q) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var texto = String(q || '').trim();
  if (texto.length < 2) return { ok: true, resultados: [] };

  // Mismo criterio de normalización (minúsculas, sin tildes) que ordenClanIndex()/_ordenRango(), para que "antonio" encuentre "Antonio" y "jose" encuentre "José". [→ Contexto_Base_Web.md §37B188]
  function _normalizar(v) {
    return String(v || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  var textoNorm = _normalizar(texto);

  // Límite defensivo de 40 sugerencias: alcanza para el dropdown y evita una respuesta enorme si `q` es muy genérico. [→ Contexto_Base_Web.md §37B189]
  var LIMITE_RESULTADOS = 40;

  var ss = _getSs();
  var resultados = [];
  var tagsYaAgregados = {}; // por si un tag apareciera en ambas hojas (no debería, ver diseño de _updateInactivos())

  // FIX 24-sep-2026 (AVISO 6): _procesarHoja() no tenía respaldo CSV y cortaba en silencio si la hoja no estaba disponible; ahora cae a su CSV con _obtenerFilasConFallbackCSV(); como Backup_Directorio.csv y Backup_Inactivos.csv se guardan en formato DC (60 columnas) y no IC (29), `nombreArchivoCsv` es parámetro y los 5 índices (Tag, Nombre, Nom_Multi, Clan, Estado) se resuelven con IC.* o DC.* según el origen. [→ Contexto_Base_Web.md §37B190]
  function _procesarHoja(nombreHoja, totalColsHoja, nombreArchivoCsv, estadoForzado) {
    if (resultados.length >= LIMITE_RESULTADOS) return;

    var sh = ss.getSheetByName(nombreHoja);
    var data, esCsv;
    if (sh && sh.getLastRow() >= 2) {
      data = sh.getRange(2, 1, sh.getLastRow() - 1, totalColsHoja).getValues();
      esCsv = false;
    } else {
      var lectura = _obtenerFilasConFallbackCSV(ss, nombreHoja, nombreArchivoCsv, DIR_TOTAL_COLS);
      if (lectura.origen !== 'csv') return; // sin hoja y sin CSV: esta fuente no aporta nada
      data = lectura.filas;
      esCsv = true;
    }

    var idxTag      = (esCsv ? DC.TAG      : IC.TAG)      - 1;
    var idxNombre   = (esCsv ? DC.NOMBRE   : IC.NOMBRE)   - 1;
    var idxNomMulti = (esCsv ? DC.NOM_MULTI: IC.NOM_MULTI) - 1;
    var idxClan     = (esCsv ? DC.CLAN     : IC.CLAN)     - 1;
    var idxClanTag  = (esCsv ? DC.CLAN_TAG : IC.CLAN_TAG) - 1; // PF407
    var idxEstado   = (esCsv ? DC.ESTADO   : IC.ESTADO)   - 1;

    for (var i = 0; i < data.length; i++) {
      if (resultados.length >= LIMITE_RESULTADOS) return;
      var f = data[i];
      var tag = String(f[idxTag] || '').trim();
      if (!tag) continue;
      var tagKey = cleanTag(tag);
      if (tagsYaAgregados[tagKey]) continue;

      var nombre = String(f[idxNombre] || '');
      var nomMulti = String(f[idxNomMulti] || '');
      var coincide = _normalizar(nombre).indexOf(textoNorm) !== -1
        || _normalizar(nomMulti).indexOf(textoNorm) !== -1
        || _normalizar(tagKey).indexOf(textoNorm.replace(/#/g, '')) !== -1;
      if (!coincide) continue;

      tagsYaAgregados[tagKey] = true;
      resultados.push({
        tag:      tag,
        nombre:   nombre,
        nomMulti: nomMulti,
        clan:     String(f[idxClan] || ''),
        clanTag:  String(f[idxClanTag] || ''), // PF407: aditivo, junto a clan
        estado:   estadoForzado || (String(f[idxEstado] || '').trim() || 'Inactivo')
      });
    }
  }

  // 1) Directorio: cubre Activos y admins Inactivos; no se fuerza `estado`, se lee la celda de cada fila (de la hoja o del CSV). [→ Contexto_Base_Web.md §37B191]
  _procesarHoja(CFG.SHEETS.DIRECTORIO, DIR_SHEET_COLS, 'Backup_Directorio.csv', null);

  // 2) Inactivos: toda fila es una cuenta que salió de los 4 clanes; se fuerza 'Inactivo' sin depender de la celda Estado (hoja o CSV). [→ Contexto_Base_Web.md §37B192]
  _procesarHoja(CFG.SHEETS.INACTIVOS, INACTIVOS_TOTAL_COLS, 'Backup_Inactivos.csv', 'Inactivo');

  return { ok: true, resultados: resultados };
}

// _webAdminGuardarGestion(token, datos): datos = {tag, prefijo, celular, nomMulti, prestamo}; guarda los 4 campos de gestión reutilizando _guardarRegistroNuevoMiembro() (11_DirectorioSheet.gs), la misma función del flujo GESTION_PRESTAMO del bot (44_BotWhatsApp.gs), para que panel y bot escriban igual; requiere sesión de admin. [→ Contexto_Base_Web.md §37B193]
function _webAdminGuardarGestion(token, datos) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!datos || !datos.tag) return { ok: false, error: 'Falta el Tag del jugador.' };
  // 3-dic-2026 (Usuario_Wsp): «Datos de gestión» exige Celular o Usuario_Wsp, salvo que la cuenta ya no tuviera ninguno de los dos (para no bloquear un cambio de Préstamo o Nom_Multi). La bandera la pone el servidor, no el navegador.
  var datosGestion = {};
  for (var kG in datos) datosGestion[kG] = datos[kG];
  datosGestion.soloSiTeniaContacto = true;
  return _guardarRegistroNuevoMiembro(datosGestion);
}

// _webAdminVerificarTag(token, tag): FASE 4 web (arquitectura-web-familia-terna.md, Sección 7.4, Paso 1); verifica el Tag contra la API de Clash Royale antes de completar el registro; única fuente: proxy de Supercell con un solo intento (_webApiGetRapido(), no _apiGet() con 3 reintentos); FIX 09-sep-2026: se quitó el respaldo HTML contra royaleapi.com (Cloudflare devuelve 403 y solo agregaba demora; mismo criterio que _webPerfilJugadorSinRegistro()); requiere la Función "Registrar miembro nuevo". @returns {{ok, error?, fuente?, jugador?:{tag,nombre,clan}}} [→ Contexto_Base_Web.md §37B194]
function _webAdminVerificarTag(token, tag) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var admin = _webAuthObtenerAdmin(token);
  if (!admin || !_webAdminTieneFuncion(admin.funciones, 'Registrar miembro nuevo')) {
    return { ok: false, error: 'No tienes permiso para registrar miembros nuevos.' };
  }

  var tagNorm = cleanTag(tag);
  if (!tagNorm) return { ok: false, error: 'Ingresa un Tag.' };

  // Única fuente: proxy de Supercell, un solo intento (ver _webApiGetRapido()). [→ Contexto_Base_Web.md §37B195]
  var data = _webApiGetRapido('/players/' + encodeTag('#' + tagNorm));
  if (data && data.name) {
    return {
      ok: true,
      fuente: 'Supercell',
      jugador: {
        tag: '#' + tagNorm,
        nombre: data.name,
        clan: (data.clan && data.clan.name) || '',
        // PF407: Tag del clan solo si es Terna (criterio 4: vacío si no es Terna)
        clanTag: (data.clan && data.clan.tag && CFG.TERNA_TAGS.indexOf(String(data.clan.tag).trim().toUpperCase()) >= 0) ? String(data.clan.tag).trim().toUpperCase() : ''
      }
    };
  }

  return { ok: false, error: 'No encontré ese Tag en la API de Clash Royale. Verifica que esté bien escrito (incluyendo mayúsculas/minúsculas y los caracteres tras el #), o vuelve a intentar en unos segundos si el proxy se estaba reactivando.' };
}

// _webAdminRegistrarNuevo(token, datos): FASE 4 web (Sección 7.4, Paso 2); datos = {tag, prefijo, celular, nomMulti, prestamo}; reutiliza _guardarRegistroNuevoMiembro() igual que _webAdminGuardarGestion() y el bot; verificar el Tag (Paso 1) es cosa de _webAdminVerificarTag(); requiere la Función "Registrar miembro nuevo". [→ Contexto_Base_Web.md §37B196]
function _webAdminRegistrarNuevo(token, datos) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var admin = _webAuthObtenerAdmin(token);
  if (!admin) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  // FIX B-32 (auditoría backend, 18-sep-2026): las Funciones se copian a la sesión al hacer login y no se releen hasta 6 h; se releen aquí con _webBuscarAdminPorCelular() para que quitar "Registrar miembro nuevo" surta efecto de inmediato (igual que _webAdminEditarAutorAscenso()). [→ Contexto_Base_Web.md §37B197]
  var adminFresco = _webBuscarAdminPorCelular(admin.celular);
  if (!adminFresco || !_webAdminTieneFuncion(adminFresco.funciones, 'Registrar miembro nuevo')) {
    return { ok: false, error: 'No tienes permiso para registrar miembros nuevos.' };
  }
  if (!datos || !datos.tag) return { ok: false, error: 'Falta el Tag del jugador.' };
  datos.soloSiTeniaContacto = false; // 3-dic-2026 (Usuario_Wsp): un registro nuevo siempre exige Celular o Usuario_Wsp; esa bandera no la decide el navegador
  return _guardarRegistroNuevoMiembro(datos);
}

// _webAdminListaMiembrosClan(token, clan): NUEVO 18-sep-2026; conecta la acción webAdminListaMiembrosClan que admin.html llama desde el 14-sep-2026 (cargarMiembrosClanNM(), modo "Buscar en Directorio" de "Registrar miembro nuevo"); devuelve los miembros ACTIVOS de UN clan leídos con _leerDirectorioFisicoComoDC() (mismo criterio que _webRosterCalcular()), SIN reordenar, porque el usuario pidió el orden de la hoja Directorio y el frontend (_renderListaMiembrosClanNM()) solo filtra; cada miembro = {tag, nombre, rango ('Líder'|'Colíder'|'Veterano'|'Miembro', normalizado porque el <select> del panel compara por igualdad exacta), celular ('' si no tiene)}; exige sesión y la Función "Registrar miembro nuevo"; `clan` obligatorio y uno de los 4 de _getNombresClanesTernaOrdenados() (ignora mayúsculas, tildes y espacios repetidos); GET, solo lectura. @returns {{ok, error?, clan?, miembros?}} [→ Contexto_Base_Web.md §37B198]
function _webAdminListaMiembrosClan(token, clan) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var admin = _webAuthObtenerAdmin(token);
  if (!admin || !_webAdminTieneFuncion(admin.funciones, 'Registrar miembro nuevo')) {
    return { ok: false, error: 'No tienes permiso para registrar miembros nuevos.' };
  }

  // Mismo criterio de normalización (minúsculas, sin tildes) que _webAdminBuscarMiembroSugerencias(). [→ Contexto_Base_Web.md §37B199]
  function _normalizar(v) {
    return String(v || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  var clanNorm = _normalizar(clan);
  if (!clanNorm) return { ok: false, error: 'Falta el clan.' };

  var nombresFamilia = _getNombresClanesTernaOrdenados();
  var nombreClan = '';
  for (var n = 0; n < nombresFamilia.length; n++) {
    if (_normalizar(nombresFamilia[n]) === clanNorm) { nombreClan = String(nombresFamilia[n]); break; }
  }
  if (!nombreClan) return { ok: false, error: 'Ese clan no pertenece a la Familia.' };
  // §PF401 (6-nov-2026): los miembros se filtran por el Tag del clan (columna Clan Tag de Directorio); el nombre solo se usa si la fila no trae Tag.
  var tagClanFiltro = String(_mapaNombreClanATagTerna()[String(nombreClan).trim().toLowerCase()] || '').trim().toUpperCase(); // 14_Nuevos_RoyaleAPI.gs: hoja Clan, no depende de la caché en memoria

  // FIX 24-sep-2026 (auditoría fallback web->CSV): antes leía Directorio directo y devolvía error duro si la hoja fallaba, dejando inutilizable "Registrar miembro nuevo"; ahora usa _webLeerDirectorioComoDC() (cae a Backup_Directorio.csv), igual que _webRoster()/_webRankings(). [→ Contexto_Base_Web.md §37B200]
  var dataDir = _webLeerDirectorioComoDC().filas;

  function _rangoCanonico(v) {
    var key = _normalizar(v).replace(/[\s-]/g, '');
    if (key === 'lider')    return 'Líder';
    if (key === 'colider')  return 'Colíder';
    if (key === 'veterano') return 'Veterano';
    if (key === 'miembro')  return 'Miembro';
    return String(v || '').trim();
  }

  var miembros = [];
  for (var i = 0; i < dataDir.length; i++) {
    var fila = dataDir[i];
    if (String(fila[DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
    var tagClanFila = String(fila[DC.CLAN_TAG - 1] || '').trim().toUpperCase();
    if (tagClanFiltro && tagClanFila) { if (tagClanFila !== tagClanFiltro) continue; }
    else if (_normalizar(fila[DC.CLAN - 1]) !== clanNorm) continue;
    var tag = String(fila[DC.TAG - 1] || '').trim();
    if (!tag) continue;
    miembros.push({
      tag:     tag,
      nombre:  String(fila[DC.NOMBRE - 1] || ''),
      rango:   _rangoCanonico(fila[DC.RANGO - 1]),
      celular: String(fila[DC.CELULAR - 1] || '').trim(),
      usuarioWsp: _limpiarUsuarioWsp_(fila[DC.USUARIO_WSP - 1]) // 3-dic-2026
    });
  }

  return { ok: true, clan: nombreClan, clanTag: tagClanFiltro, miembros: miembros }; // PF407: aditivo, junto a clan
}

// _webAdminNomMultisExistentes(token): FASE 4 web (Sección 7.4, Paso 2); lista de Nom_Multi ya usados para poblar el <select> del registro (el frontend agrega "Ninguna de las anteriores"); reutiliza _obtenerNomMultisDistintos() (11_DirectorioSheet.gs); cualquier admin con sesión, sin exigir la Función puntual (solo lectura). @returns {{ok, error?, nomMultis?}} [→ Contexto_Base_Web.md §37B201]
function _webAdminNomMultisExistentes(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  return { ok: true, nomMultis: _obtenerNomMultisDistintos() };
}

// _webAdminNomMultisAdmins(token): FIX 05-sep-2026 ("dar la opción de registrar al autor del torneo"); envuelve _obtenerNomMultisAdmins() (13_Inactivos_Vetados.gs), la misma lista del dropdown "Autor" de Vetados: solo Nom_Multi de personas con Admin='Sí'; puebla el selector "¿Quién organizó el torneo?" del panel. @returns {{ok, error?, nomMultis?}} [→ Contexto_Base_Web.md §37B202]
function _webAdminNomMultisAdmins(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  return { ok: true, nomMultis: _obtenerNomMultisAdmins() };
}

// _webAdminCuentasDeNomMulti(token, nomMulti): FIX 12-sep-2026; envuelve _obtenerCuentasDeNomMulti() (13_Inactivos_Vetados.gs), wrapper fino como _webAdminNomMultisAdmins(); puebla el segundo <select> ("¿Con cuál cuenta organizó?", admin.html, cargarCuentasDelAutor()/initCuentaOrgBox()) con cada cuenta y su Clan/ClanTag ya resueltos desde Directorio. @returns {{ok, error?, cuentas?:[{tag,nombre,clan,clanTag}]}} [→ Contexto_Base_Web.md §37B203]
function _webAdminCuentasDeNomMulti(token, nomMulti) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var nm = String(nomMulti || '').trim();
  if (!nm) return { ok: false, error: 'Falta el Nom_Multi.' };
  return { ok: true, cuentas: _obtenerCuentasDeNomMulti(nm) };
}

// _webBuscarFilaVetoPorTag(tagNorm): FASE 4 web (Sección 7.5, Paso 3); helper interno de _webAdminVetar(); a diferencia de _webBuscarFilaDirectorioPorTag() (solo lee una fila DC) devuelve la hoja y el número de fila para ESCRIBIR; busca primero en Directorio y luego en Inactivos (el vetado debe poder aplicarse a quien ya pasó a Inactivos); ambas hojas comparten el layout IC de 29 columnas (IC/DIR_SHEET_COLS/INACTIVOS_TOTAL_COLS, 11_DirectorioSheet.gs). @returns {?{sh, row (1-based, con encabezado), cols}} o null si el Tag no está en ninguna. [→ Contexto_Base_Web.md §37B204]
function _webBuscarFilaVetoPorTag(tagNorm) {
  var ss = _getSs();
  var candidatos = [
    { nombre: CFG.SHEETS.DIRECTORIO, cols: DIR_SHEET_COLS },
    { nombre: CFG.SHEETS.INACTIVOS,  cols: INACTIVOS_TOTAL_COLS }
  ];
  for (var h = 0; h < candidatos.length; h++) {
    var sh = ss.getSheetByName(candidatos[h].nombre);
    if (!sh || sh.getLastRow() < 2) continue;
    var lastRow = sh.getLastRow();
    var tags = sh.getRange(2, IC.TAG, lastRow - 1, 1).getValues();
    for (var i = 0; i < tags.length; i++) {
      if (cleanTag(tags[i][0]) === tagNorm) {
        return { sh: sh, row: i + 2, cols: candidatos[h].cols };
      }
    }
  }
  return null;
}

// _webAdminVetar(token, datos): FASE 4 web (Sección 7.5); datos = {tag, razon, comentario}; vetado de un solo sentido (no hay "desvetar" desde la web, ver 13_Inactivos_Vetados.gs); pasos: 1-2 sesión y Función "Vetar"; 3 buscar el Tag con _webBuscarFilaVetoPorTag(); 4-5 el Clan de esa fila debe estar en los Clanes_Admin del admin logueado (nunca se confía en un clan mandado por el cliente), salvo que el jugador ya no esté en ningún clan de la Familia (Clan vacío o clan no Terna; FIX 30-oct-2026), caso en que basta la Función "Vetar"; 5b la Razón debe estar en CFG.RAZON_VALORES_VALIDOS; 6 escribir Vetado='Sí' y Razón; 7 _registrarVetadoConfirmado() (13_Inactivos_Vetados.gs); 8 upsert en Vetados con _upsertVetadoDesdeWeb(); 9 comentario automático con _webAgregarComentarioVeto(); requiere la Función "Vetar". [→ Contexto_Base_Web.md §37B205]
function _webAdminVetar(token, datos) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var admin = _webAuthObtenerAdmin(token);
  if (!admin) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  // FIX B-32 (auditoría backend, 18-sep-2026): como en _webAdminRegistrarNuevo(), se relee al admin por su Celular justo antes de vetar para no confiar en `funciones` ni `clanesAdmin` copiados a la sesión (hasta WEB_SESSION_DURACION_SEG de antigüedad); quitar "Vetar" o cambiar Clanes_Admin aplica de inmediato. [→ Contexto_Base_Web.md §37B206]
  var adminFresco = _webBuscarAdminPorCelular(admin.celular);
  if (!adminFresco || !_webAdminTieneFuncion(adminFresco.funciones, 'Vetar')) {
    return { ok: false, error: 'No tienes permiso para vetar.' };
  }
  if (!datos || !datos.tag) return { ok: false, error: 'Falta el Tag del jugador a vetar.' };

  var tagNorm = cleanTag(datos.tag);
  if (!tagNorm) return { ok: false, error: 'Tag inválido.' };

  // FIX 24-sep-2026 (confirmado con el usuario): _webBuscarFilaVetoPorTag() no tiene fallback a CSV (vetar escribe sobre la hoja viva); antes corría sin try/catch y, si Sheets fallaba, la excepción subía al catch genérico de doPost() ("Ocurrió un error interno"); ahora da un mensaje claro como el resto de funciones del archivo. [→ Contexto_Base_Web.md §37B207]
  var ubicacion;
  try {
    ubicacion = _webBuscarFilaVetoPorTag(tagNorm);
  } catch (errVeto) {
    return { ok: false, error: 'No pudimos conectar con la hoja de Directorio/Inactivos, intenta de nuevo en un momento.' };
  }
  if (!ubicacion) return { ok: false, error: 'No encontré ese Tag en Directorio ni en Inactivos.' };

  var clanDelTag = String(ubicacion.sh.getRange(ubicacion.row, IC.CLAN).getValue() || '').trim();
  var clanTagFilaVeto = String(ubicacion.sh.getRange(ubicacion.row, IC.CLAN_TAG).getValue() || '').trim();
  var clanesAdminLista = String(adminFresco.clanesAdmin || '').split(',').map(function (c) { return c.trim(); });
  // FIX 30-oct-2026 (pedido usuario: "el veto debe ser aunque haya dejado el clan, para evitar que regrese"): quien ya fue expulsado o salió queda sin clan (Clan vacío, o un clan que no es de la Familia) y antes el veto fallaba con «No administras el clan ""»; ahora, si el jugador no está en ningún clan de la Familia, basta que el admin tenga la Función "Vetar" (ya validada arriba y releída de la hoja, no de la sesión). Si sigue en un clan Terna, se exige administrar ESE clan, como antes. [→ Contexto_Base_Web.md §37B205]
  var sinClanTerna = !clanDelTag || (clanTagFilaVeto !== '' && CFG.TERNA_TAGS.indexOf(clanTagFilaVeto) === -1);
  if (!sinClanTerna && clanesAdminLista.indexOf(clanDelTag) === -1) {
    return { ok: false, error: 'No administras el clan "' + clanDelTag + '".' };
  }

  var razon = String((datos && datos.razon) || '').trim();
  if (!esRazonValida(razon)) return { ok: false, error: 'Selecciona una Razón válida.' };

  var tagConHash = String(ubicacion.sh.getRange(ubicacion.row, IC.TAG).getValue() || '').trim();

  ubicacion.sh.getRange(ubicacion.row, IC.VETADO).setValue('Sí');
  ubicacion.sh.getRange(ubicacion.row, IC.RAZON).setValue(razon);

  _registrarVetadoConfirmado(cleanTag(tagConHash));

  var filaOrigenIC = ubicacion.sh.getRange(ubicacion.row, 1, 1, ubicacion.cols).getValues()[0];
  var autor = admin.nomMulti || admin.nombre || '';
  var ahora = new Date();

  _upsertVetadoDesdeWeb(tagConHash, filaOrigenIC, razon, autor, 'Web', ahora);

  var comentario = String((datos && datos.comentario) || '').trim();
  _webAgregarComentarioVeto(filaOrigenIC, autor, ahora, razon, comentario);

  return { ok: true };
}

// _webMisCuentas(token): FIX 03-sep-2026 (punto 17, "mostrar primero la lista de cuentas del admin, por clan y rol, con desempeño/estadísticas"); mismo agrupamiento por clan (orden CFG.TERNA_TAGS primero, resto después) y orden por rango (CFG.RANGO_ORDEN) que el saludo del bot (_msgBienvenidaAdmin(), 44_BotWhatsApp.gs), pero leyendo _leerDirectorioFisicoComoDC() para sumar Copas/V.Guerra/Torneos/Vigencia por cuenta; una cuenta aparece si y solo si el bot también la reconocería para ese número (mismo campo que el login: Prefijo+Celular); NOTA: no incluye Ataques/Puntaje/Barcos de la semana, porque ese bloque de lectura de Guerra está repetido inline en _construirIngresosRecientesUnificado() y aún no es reutilizable. @returns {{ok, error?, nombreAdmin?, clanes?:[{nombre, cuentas}], fueraComunidad?}} [→ Contexto_Base_Web.md §37B208]
function _webMisCuentas(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var admin = _webAuthObtenerAdmin(token);
  if (!admin || !admin.celular) return { ok: false, error: 'No se pudo identificar la sesión.' };

  // FIX 24-sep-2026 (auditoría fallback web->CSV): mismo cambio que _webRankings(); antes leía Directorio directo, sin fallback a Backup_Directorio.csv. [→ Contexto_Base_Web.md §37B209]
  var dataDir = _webLeerDirectorioComoDC({ sinLinks: true }).filas; // §PF651: la respuesta no usa enlaces
  var telLimpio = soloDigitos(admin.celular);

  function _ordenRango(rango) {
    var key = String(rango || '').toLowerCase().replace('í', 'i').replace('é', 'e');
    return CFG.RANGO_ORDEN[key] || 4;
  }

  var porClan = {};   // claveClan -> { nombre, cuentas:[...] }
  var fueraComunidad = [];
  for (var i = 0; i < dataDir.length; i++) {
    var fila = dataDir[i];
    var prefijoCelda  = soloDigitos(fila[DC.PREFIJO - 1]);
    var celCelda      = soloDigitos(fila[DC.CELULAR - 1]);
    var completoCelda = prefijoCelda + celCelda;
    var coincide = (celCelda && celCelda === telLimpio) || (completoCelda && completoCelda === telLimpio);
    if (!coincide) continue;

    var clanTagFila  = String(fila[DC.CLAN_TAG - 1] || '').trim();
    var vetadoFila   = String(fila[DC.VETADO   - 1] || '').trim().toLowerCase();
    var esVetado     = (vetadoFila === 'sí' || vetadoFila === 'si') || (clanTagFila === CFG.VETADO_TAG);

    var cuenta = {
      tag:      String(fila[DC.TAG    - 1] || ''),
      nombre:   String(fila[DC.NOMBRE - 1] || ''),
      rango:    String(fila[DC.RANGO  - 1] || 'Miembro'),
      copas:    Number(fila[DC.COPAS    - 1]) || 0,
      vGuerra:  Number(fila[DC.V_GUERRA - 1]) || 0,
      torneos:  Number(fila[DC.TORNEOS  - 1]) || 0,
      vigencia: fila[DC.VIGENCIA - 1] || ''
    };

    if (esVetado) { fueraComunidad.push(cuenta); continue; }

    var clanNombre = String(fila[DC.CLAN - 1] || 'Sin clan');
    var claveClan  = clanTagFila || 'SIN_CLAN';
    if (!porClan[claveClan]) porClan[claveClan] = { nombre: clanNombre, clanTag: clanTagFila || '', cuentas: [] }; // §PF417 (tanda 6f): clanTag aditivo
    porClan[claveClan].cuentas.push(cuenta);
  }

  var clavesYaUsadas = {};
  var clavesOrdenadas = [];
  for (var t = 0; t < CFG.TERNA_TAGS.length; t++) {
    if (porClan[CFG.TERNA_TAGS[t]]) { clavesOrdenadas.push(CFG.TERNA_TAGS[t]); clavesYaUsadas[CFG.TERNA_TAGS[t]] = true; }
  }
  for (var claveResto in porClan) {
    if (!clavesYaUsadas[claveResto]) clavesOrdenadas.push(claveResto);
  }

  var clanes = clavesOrdenadas.map(function (clave) {
    var info = porClan[clave];
    var cuentasOrd = info.cuentas.slice().sort(function (a, b) {
      var rA = _ordenRango(a.rango), rB = _ordenRango(b.rango);
      if (rA !== rB) return rA - rB;
      return String(a.nombre).localeCompare(String(b.nombre));
    });
    return { nombre: info.nombre, clanTag: info.clanTag || '', cuentas: cuentasOrd };
  });

  return {
    ok: true,
    nombreAdmin: admin.nomMulti || admin.nombre || 'Administrador',
    clanes: clanes,
    fueraComunidad: fueraComunidad
  };
}

// _webAdminCuentasInactivas(): FASE 7 (29-ago-2026, pedido del usuario — tarjeta ADICIONAL a las 4 de clan en Inicio/Clanes, visible SOLO cuando hay un admin logueado en el navegador). Lista completa de la hoja Inactivos (13_Directorio_ Inactivos_Vetados.gs)… [→ Contexto_Base_Web.md §37B300]
function _webAdminCuentasInactivas(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var ss = _getSs();
  var cuentas = [];

  // FASE (15-sep-2026, pedido del usuario -- fallback web->CSV): Players ahora pasa por _obtenerMapaPorTagConFallbackCSV() (01_Config_Global.gs) en vez de _leerHojaComoMapaPorTag() directo. A diferencia de Directorio/ Inactivos… [→ Contexto_Base_Web.md §37B301]
  var lecturaPlayers = _obtenerMapaPorTagConFallbackCSV(ss, CFG.SHEETS.PLAYERS, 'Backup_Players.csv', PC.TAG - 1, PLAYERS_TOTAL_COLS);
  var playersPorTag = lecturaPlayers.mapa;

  function _statsPlayer(tag) {
    var fp = playersPorTag[String(tag || '').trim().toUpperCase()];
    if (!fp) return { nivelXp: '', copas: null };
    var nivel = fp[PC.NIVEL - 1];
    var copas = fp[PC.COPAS - 1];
    return {
      nivelXp: (nivel === '' || nivel === null || nivel === undefined) ? '' : String(nivel),
      // TANDA 15 (21-sep-2026): Backup_Players.csv trae Copas con separador de miles ("5,432", formato '#,##0' de la hoja); Number() daba NaN y la web mostraba las copas vacías cuando la hoja no estaba disponible. [→ Contexto_Base_Web.md §37B302]
      copas:   (copas === '' || copas === null || copas === undefined) ? null : (isNaN(_numDesdeCeldaCSV_(copas)) ? null : _numDesdeCeldaCSV_(copas))
    };
  }

  // 1) Administradores inactivos — viven en Directorio (Estado='Inactivo', Admin='Sí'), NUNCA en Inactivos (ver comentario arriba). FIX (05-sep-2026, pedido usuario — "sigue vacío [Inactivos (Admin) en el panel de admin]"): la… [→ Contexto_Base_Web.md §37B303]
  var shDir = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (shDir && shDir.getLastRow() >= 2) {
    var dataDir = shDir.getRange(2, 1, shDir.getLastRow() - 1, DIR_SHEET_COLS).getValues();
    for (var i = 0; i < dataDir.length; i++) {
      var f = dataDir[i];
      var tagDir = String(f[IC.TAG - 1] || '').trim();
      if (!tagDir) continue;
      var esAdminDir = String(f[IC.ADMIN - 1] || '').trim().toLowerCase() === 'sí';
      var esInactivoDir = String(f[IC.ESTADO - 1] || '').trim() === 'Inactivo';
      if (esAdminDir && esInactivoDir) {
        var statsDir = _statsPlayer(tagDir);
        cuentas.push({
          tag:     String(f[IC.TAG      - 1] || ''),
          nombre:  String(f[IC.NOMBRE   - 1] || ''),
          clan:    String(f[IC.CLAN     - 1] || ''),
          clanTag: String(f[IC.CLAN_TAG - 1] || ''), // PF405
          esAdmin: true,
          nomMulti: String(f[IC.NOM_MULTI - 1] || ''),
          nivelXp:  statsDir.nivelXp,
          copas:    statsDir.copas
        });
      }
    }
  } else {
    var lecturaDirInact = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.DIRECTORIO, 'Backup_Directorio.csv', DIR_TOTAL_COLS);
    if (lecturaDirInact.origen === 'csv') {
      var dataDirCsv = lecturaDirInact.filas;
      for (var iC = 0; iC < dataDirCsv.length; iC++) {
        var fC = dataDirCsv[iC];
        var tagDirCsv = String(fC[DC.TAG - 1] || '').trim();
        if (!tagDirCsv) continue;
        var esAdminDirCsv = String(fC[DC.ADMIN - 1] || '').trim().toLowerCase() === 'sí';
        var esInactivoDirCsv = String(fC[DC.ESTADO - 1] || '').trim() === 'Inactivo';
        if (esAdminDirCsv && esInactivoDirCsv) {
          var statsDirCsv = _statsPlayer(tagDirCsv);
          cuentas.push({
            tag:     String(fC[DC.TAG      - 1] || ''),
            nombre:  String(fC[DC.NOMBRE   - 1] || ''),
            clan:    String(fC[DC.CLAN     - 1] || ''),
            clanTag: String(fC[DC.CLAN_TAG - 1] || ''), // PF405
            esAdmin: true,
            nomMulti: String(fC[DC.NOM_MULTI - 1] || ''),
            nivelXp:  statsDirCsv.nivelXp,
            copas:    statsDirCsv.copas
          });
        }
      }
    }
  }

  // 2) Resto de cuentas inactivas (no-admin) — hoja Inactivos. Por diseño (_updateInactivos()) nunca contiene cuentas Admin='Sí'. FASE (15-sep-2026, pedido del usuario -- fallback web->CSV): mismo criterio que el bloque de Directorio… [→ Contexto_Base_Web.md §37B304]
  var sh = ss.getSheetByName(CFG.SHEETS.INACTIVOS);
  if (sh && sh.getLastRow() >= 2) {
    var data = sh.getRange(2, 1, sh.getLastRow() - 1, INACTIVOS_TOTAL_COLS).getValues();
    for (var r = 0; r < data.length; r++) {
      var fi = data[r];
      var tagInact = String(fi[IC.TAG - 1] || '').trim();
      if (!tagInact) continue;
      var statsInact = _statsPlayer(tagInact);
      cuentas.push({
        tag:     String(fi[IC.TAG      - 1] || ''),
        nombre:  String(fi[IC.NOMBRE   - 1] || ''),
        clan:    String(fi[IC.CLAN     - 1] || ''),
        clanTag: String(fi[IC.CLAN_TAG - 1] || ''), // PF405
        esAdmin: false,
        nomMulti: String(fi[IC.NOM_MULTI - 1] || ''),
        nivelXp:  statsInact.nivelXp,
        copas:    statsInact.copas
      });
    }
  } else {
    var lecturaInactCsv = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.INACTIVOS, 'Backup_Inactivos.csv', DIR_TOTAL_COLS);
    if (lecturaInactCsv.origen === 'csv') {
      var dataInactCsv = lecturaInactCsv.filas;
      for (var rC = 0; rC < dataInactCsv.length; rC++) {
        var fiC = dataInactCsv[rC];
        var tagInactCsv = String(fiC[DC.TAG - 1] || '').trim();
        if (!tagInactCsv) continue;
        var statsInactCsv = _statsPlayer(tagInactCsv);
        cuentas.push({
          tag:     String(fiC[DC.TAG      - 1] || ''),
          nombre:  String(fiC[DC.NOMBRE   - 1] || ''),
          clan:    String(fiC[DC.CLAN     - 1] || ''),
          clanTag: String(fiC[DC.CLAN_TAG - 1] || ''), // PF405
          esAdmin: false,
          nomMulti: String(fiC[DC.NOM_MULTI - 1] || ''),
          nivelXp:  statsInactCsv.nivelXp,
          copas:    statsInactCsv.copas
        });
      }
    }
  }

  // FIX (20-sep-2026, cierre de conexión pendiente -- inactivos.js, _filaInactivoHtml()): el frontend ya pinta los botones "RoyaleAPI" y "CWStats" de cada cuenta inactiva si `c.royaleApi`/`c.cwstats` traen una URL válida, pero esta… [→ Contexto_Base_Web.md §37B305]
  for (var iLk = 0; iLk < cuentas.length; iLk++) {
    var tagLk = cuentas[iLk].tag;
    cuentas[iLk].royaleApi = _webUrlPerfilExterno(tagLk, 'royaleapi.com', 'player');
    cuentas[iLk].cwstats   = _webUrlPerfilExterno(tagLk, 'cwstats.com',   'player');
  }

  cuentas.sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });

  return { ok: true, cuentas: cuentas };
}

// _webAdminParticipacionHoyGuerra(): FASE 3 del plan de cambios web (punto 3 de cambios_web.docx): expone _getParticipacionHoyGuerra() (17_GuerraSheet.gs) al panel de admin — qué cuentas Activas de cada clan Terna ya reservaron sus 4 ataques hoy (AtaquesHoy > 0, ya… [→ Contexto_Base_Web.md §37B306]
function _webAdminParticipacionHoyGuerra(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var ctx = _getCtx();
  return _getParticipacionHoyGuerra(ctx);
}

// _webAdminTagsConWsp(): 22-oct-2026 (pedido de la usuaria, ícono de WhatsApp junto al 📈 del mini historial en todas las tablas): devuelve la lista de Tags (sin #) cuyo Directorio tiene celular registrado, de cualquier Estado. NUNCA manda el número ni el enlace de WhatsApp. Solo admins: las tablas públicas (roster y guerra publicados como JSON estático) no llevan este dato; el frontend lo pide aparte y pinta el ícono por Tag. [→ Contexto_Base_Web.md §PF172]
function _webAdminTagsConWsp(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var ss = _getSs();
  var shDirWsp = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  var dataDirWsp;
  if (shDirWsp && shDirWsp.getLastRow() >= 2) {
    dataDirWsp = _leerDirectorioFisicoComoDC(ss);
  } else {
    var lecturaDirWsp = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.DIRECTORIO, 'Backup_Directorio.csv', DIR_TOTAL_COLS);
    dataDirWsp = (lecturaDirWsp.origen === 'csv') ? lecturaDirWsp.filas : [];
  }

  var tagsWsp = [];
  var vistosWsp = {};
  for (var iw = 0; iw < dataDirWsp.length; iw++) {
    var filaWsp = dataDirWsp[iw];
    var tagWsp = cleanTag(filaWsp[DC.TAG - 1]);
    if (tagWsp && !vistosWsp[tagWsp] && (soloDigitos(filaWsp[DC.CELULAR - 1]) || _limpiarUsuarioWsp_(filaWsp[DC.USUARIO_WSP - 1]))) { // 3-dic-2026: celular o Usuario_Wsp
      vistosWsp[tagWsp] = true;
      tagsWsp.push(tagWsp);
    }
  }
  return { ok: true, tags: tagsWsp };
}

// _webAdminOtrasCuentas(): FASE 7 (29-ago-2026, pedido del usuario — botón "Ver otras cuentas" del perfil en jugadores.html, visible SOLO para admins logueados). Dado el Tag de un jugador, busca su Celular (primero en Directorio activo; si no está ahí, en… [→ Contexto_Base_Web.md §37B307]
function _webAdminOtrasCuentas(token, tag) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var tagNorm = cleanTag(tag);
  if (!tagNorm) return { ok: false, error: 'Falta el Tag del jugador.' };

  var ss = _getSs();
  var shDirOtras = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  var dataDir;
  if (shDirOtras && shDirOtras.getLastRow() >= 2) {
    dataDir = _leerDirectorioFisicoComoDC(ss);
  } else {
    var lecturaDirOtras = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.DIRECTORIO, 'Backup_Directorio.csv', DIR_TOTAL_COLS);
    dataDir = (lecturaDirOtras.origen === 'csv') ? lecturaDirOtras.filas : [];
  }

  var shInact = ss.getSheetByName(CFG.SHEETS.INACTIVOS);
  var dataInact, dataInactOrigen;
  if (shInact && shInact.getLastRow() >= 2) {
    dataInact = shInact.getRange(2, 1, shInact.getLastRow() - 1, INACTIVOS_TOTAL_COLS).getValues();
    dataInactOrigen = 'sheet';
  } else {
    var lecturaInactOtras = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.INACTIVOS, 'Backup_Inactivos.csv', DIR_TOTAL_COLS);
    dataInact = (lecturaInactOtras.origen === 'csv') ? lecturaInactOtras.filas : [];
    dataInactOrigen = lecturaInactOtras.origen;
  }
  // A partir de aquí, dataInact puede venir en formato IC (29 cols, hoja viva) o DC (60 cols, CSV de respaldo) según dataInactOrigen -- los dos usos de abajo (búsqueda de Celular y recorrido final) ya distinguen ambos casos en vez de… [→ Contexto_Base_Web.md §37B308]

  // 3-dic-2026: «otras cuentas» = las de la misma persona (mismo Celular o mismo Usuario_Wsp), en Directorio e Inactivos. [→ Contexto_Base_Web.md §37B309, §PF638]
  var colInact = (dataInactOrigen === 'csv') ? DC : IC;
  var todas = [];
  function juntar(filas, C) {
    for (var i = 0; i < filas.length; i++) {
      var f = filas[i];
      var tagLimpio = cleanTag(f[C.TAG - 1]);
      if (!tagLimpio) continue;
      todas.push({ tag: tagLimpio, celular: f[C.CELULAR - 1], usuarioWsp: f[C.USUARIO_WSP - 1],
        salida: { tag: String(f[C.TAG - 1] || ''), nombre: String(f[C.NOMBRE - 1] || ''), clan: String(f[C.CLAN - 1] || ''), clanTag: String(f[C.CLAN_TAG - 1] || '') } }); // PF405: clanTag aditivo, junto a clan
    }
  }
  juntar(dataDir, DC);
  juntar(dataInact, colInact);

  var personaDeTag = _agruparCuentasPorContacto_(todas);
  var persona = personaDeTag[tagNorm];
  if (!persona) return { ok: true, cuentas: [] };

  var vistos = {};
  var cuentas = [];
  todas.forEach(function (c) {
    if (c.tag === tagNorm || vistos[c.tag] || personaDeTag[c.tag] !== persona) return;
    vistos[c.tag] = true;
    cuentas.push(c.salida);
  });

  cuentas.sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
  return { ok: true, cuentas: cuentas };
}

// _webAdminMarcarVistoEnGrupo(): NUEVO (14-sep-2026, pedido del usuario -- cierre del CONTRATO PENDIENTE "Marcar visto en el grupo" dejado en admin.html el 08-sep-2026, ver docblock junto a _grupoVerificadoTags ahí). Envuelve TAL CUAL… [→ Contexto_Base_Web.md §37B254]
function _webAdminMarcarVistoEnGrupo(token, tag, nombre) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!tag) return { ok: false, error: 'Falta el Tag del ganador.' };

  var admin = _webAuthObtenerAdmin(token);
  var registradoPor = admin ? (admin.nombre || admin.tag || '') : '';

  return _marcarVistoEnGrupoVerificado(tag, nombre, registradoPor);
}

// ----- Administración: contenido, semanas y requisitos -----

function _webAdminCategorias(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var disponibles = _leerCategoriasDeExtra().filter(function (c) {
    return WEB_CATEGORIAS_SIN_CONTENIDO_PLANO.indexOf(c) === -1;
  });

  // NUEVO 19-sep-2026 ("cat_disp sí se debe usar"): la lista se filtra además por el Cat_disp del admin de la sesión, releído FRESCO de Administradores con _catDispDeTelefono() (44_BotWhatsApp.gs; ámbito global compartido entre .gs), nunca de lo copiado a la sesión; Cat_disp vacía o no disponible = sin restricción. [→ Contexto_Base_Web.md §37B212]
  var sesionAdmin = _webAuthObtenerAdmin(token);
  var catDisp = sesionAdmin ? _catDispDeTelefono(sesionAdmin.celular) : [];
  if (catDisp.length > 0) {
    disponibles = disponibles.filter(function (c) { return catDisp.indexOf(c) >= 0; });
  }

  var disponiblesSet = {};
  disponibles.forEach(function (c) { disponiblesSet[c] = true; });

  var mapeadas = {};
  var secciones = WEB_SECCIONES_CONTENIDO.map(function (s) {
    var cats = s.categorias.filter(function (c) {
      mapeadas[c] = true;
      return disponiblesSet[c];
    });
    return { titulo: s.titulo, categorias: cats };
  }).filter(function (s) { return s.categorias.length > 0; });

  var sinSeccion = disponibles.filter(function (c) { return !mapeadas[c]; });
  if (sinSeccion.length) secciones.push({ titulo: 'Otros', categorias: sinSeccion });

  // FIX 03-sep-2026 (punto 20): etiquetas bonitas para el panel en paralelo al nombre real, que sigue viajando en 'categorias'/'secciones' para no romper las llamadas de admin.html a _webAdminContenido(token, categoriaReal). [→ Contexto_Base_Web.md §37B213]
  var etiquetas = {};
  disponibles.forEach(function (c) { etiquetas[c] = WEB_ETIQUETAS_CONTENIDO[c] || c; });

  return { ok: true, categorias: disponibles, secciones: secciones, etiquetas: etiquetas };
}

// _webAdminContenido(token, categoria): FASE 2 (24-ago-2026); visor de solo lectura; reutiliza _obtenerOpcionesClanCategoria() (44_BotWhatsApp.gs) con el mismo orden de fuentes que el bot (FUENTES_CONTENIDO); NO usa _obtenerContenidoMenu()/_obtenerContenidoPlantilla() (30_Mensajes.gs) porque siguen apuntando a la hoja Plantillas, que ya no existe; DELIBERADAMENTE solo lectura: Menú y Mensajes se reconstruyen enteros en cada corrida, así que una edición manual se perdería (lo Estático se edita en los Google Docs de Plantillas en Drive); FIX 30-ago-2026 cacheada 60 s con _webCacheado() por categoría, sin el token en la clave (el contenido no depende del admin); NUEVO 19-sep-2026 valida también aquí que la categoría esté en el Cat_disp del admin de la sesión; NUEVO 05-oct-2026 suma `elaboracion` = {aplica, generadosTs, generadosLima, cantidad, origen} (aplica solo para Mensaje de Guerra, Celular y Etiqueta de miembro, ver TIEMPOS_CATEGORIAS_MENSAJES_GENERADOS en 42_Web_TiemposActualizacion.gs), se lee fresca fuera de la caché de 60 s y puede ser null. @returns {{ok, error?, opciones?, elaboracion?}} [→ Contexto_Base_Web.md §37B214]
function _webAdminContenido(token, categoria, fresco) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!categoria) return { ok: false, error: 'Falta la categoría.' };

  var sesionAdmin = _webAuthObtenerAdmin(token);
  var catDisp = sesionAdmin ? _catDispDeTelefono(sesionAdmin.celular) : [];
  if (catDisp.length > 0 && catDisp.indexOf(categoria) === -1) {
    return { ok: false, error: 'No tienes acceso a esta categoría.' };
  }

  // §PF181: fresco=true (el boton «Copiar» de guerra.html lo pide al hacer clic) descarta la cache de 60 s de ESTA categoria para que el texto copiado salga de la hoja Mensajes de ese momento; la cache se vuelve a llenar con el resultado.
  if (fresco === true) {
    try { CacheService.getScriptCache().remove('web_admin_contenido_v1_' + categoria); }
    catch (eFresco) { Logger.log('[WebContenido] No se pudo descartar la cache de ' + categoria + ': ' + eFresco.message); }
  }
  var opciones = _webCacheado('web_admin_contenido_v1_' + categoria, 60, function () {
    return _obtenerOpcionesClanCategoria(categoria);
  });

  // NUEVO 05-oct-2026: hora de elaboración de los mensajes generados; un fallo (o subir este archivo antes que el "51") deja elaboracion en null y no afecta a `opciones`. [→ Contexto_Base_Web.md §37B215]
  var elaboracion = null;
  try {
    elaboracion = _tiemposMensajesWeb_();
    elaboracion.aplica = _tiemposCategoriaEsGenerada_(categoria);
  } catch (eElab) {
    Logger.log('[WebContenido] No se pudo armar la hora de elaboracion: ' + eElab.message);
    elaboracion = null;
  }
  return { ok: true, opciones: opciones, elaboracion: elaboracion };
}

// _webAdminDocIdsValidos(): FIX 03-sep-2026; lista blanca de TODOS los docId que el backend le ofrece al panel (recorre cada categoría de _categoriasDisponibles(true) y junta el docId de cada opción de _obtenerOpcionesClanCategoria(), las mismas funciones de _webAdminCategorias/_webAdminContenido, así no se desalinea); _webAdminContenidoDocHtml() la exige antes de leer el Doc; cacheada 60 s con _webCacheado() (no depende del admin). @returns {Object} mapa {docId: true} [→ Contexto_Base_Web.md §37B216]
function _webAdminDocIdsValidos() {
  return _webCacheado('web_admin_docids_validos_v1', 60, function () {
    var mapa = {};
    _categoriasDisponibles(true).forEach(function (categoria) {
      (_obtenerOpcionesClanCategoria(categoria) || []).forEach(function (o) {
        if (o.docId) mapa[o.docId] = true;
      });
    });
    return mapa;
  });
}

// _webAdminContenidoDocHtml(token, docId): FIX 03-sep-2026; reemplaza el <iframe .../preview> del botón "Ver original" (siempre pagina con márgenes de impresión y no se puede estilar por ser docs.google.com) por el HTML del Doc, pedido con GET a .../export?format=html y pintado en un <div class="doc-original"> con CSS propio; DELIBERADAMENTE solo lectura (la web no debe modificar los Docs, que el backend reescribe en cada corrida): sin métodos de escritura de DocumentApp/DriveApp, solo getMimeType y el GET, con el mismo ScriptApp.getOAuthToken() que ya usa el proyecto (sin scopes nuevos); cierre de brecha: el docId debe estar en la lista blanca de _webAdminDocIdsValidos() y luego se confirma el MimeType; un docId ajeno devuelve el mismo error genérico que uno inexistente ("No se encontró el documento original"). @returns {{ok, error?, html?}} [→ Contexto_Base_Web.md §37B217]
function _webAdminContenidoDocHtml(token, docId) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  docId = String(docId || '').trim();
  if (!docId) return { ok: false, error: 'Falta el docId.' };
  if (!_webAdminDocIdsValidos()[docId]) {
    return { ok: false, error: 'No se encontró el documento original.' };
  }

  var archivo;
  try {
    archivo = DriveApp.getFileById(docId);
  } catch (err) {
    return { ok: false, error: 'No se encontró el documento original.' };
  }
  if (archivo.getMimeType() !== MimeType.GOOGLE_DOCS) {
    return { ok: false, error: 'El archivo original no es un Google Doc.' };
  }

  try {
    var url = 'https://docs.google.com/document/d/' + encodeURIComponent(docId) + '/export?format=html';
    var resp = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() !== 200) {
      return { ok: false, error: 'Google no devolvió el documento (código ' + resp.getResponseCode() + ').' };
    }
    var htmlCompleto = resp.getContentText();
    // El export de Google trae un <html> completo; solo interesa lo de adentro del <body>: el <head> (clases .cN con ancho/margen de página) y el tag <body> (padding/max-width inline) se descartan a propósito porque causan los márgenes; el panel aplica su CSS (.doc-original) sobre los párrafos/listas internos, que conservan su formato por estilo inline. [→ Contexto_Base_Web.md §37B218]
    var m = htmlCompleto.match(/<body[^>]*>([\s\S]*)<\/body>/i);
    var cuerpo = m ? m[1] : htmlCompleto;
    // Defensa mínima antes de inyectar en el DOM del panel: el export de Google no trae <script>, pero se quita igual por las dudas. [→ Contexto_Base_Web.md §37B219]
    cuerpo = cuerpo.replace(/<script[\s\S]*?<\/script>/gi, '');
    return { ok: true, html: cuerpo };
  } catch (err) {
    Logger.log('[Web] Error interno leyendo el documento: ' + err.toString());
    return { ok: false, error: 'Error leyendo el documento. Intenta de nuevo en unos segundos.' };
  }
}

// _webAdminSemanasRecientes(): FIX (11-sep-2026, pedido usuario — conectar el selector de semanas de admin.html a un backend real): devuelve las semanas (lunes a domingo) con su Temporada/Semana REALES (misma fuente que TL.TEMPORADA --… [→ Contexto_Base_Web.md §37B221]
function _webAdminSemanasRecientes(token, todasSemanasVigente) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var ctx = _getCtx();
  var temporadaAnterior = Number(ctx.temporada) - 1;
  var forzarTodasVigente = !!todasSemanasVigente &&
    String(todasSemanasVigente) !== 'false' && String(todasSemanasVigente) !== '0';

  var semanas = [];
  _agregarSemanasTemporadaAlSelectorRecientes(semanas, ctx, temporadaAnterior, false);
  _agregarSemanasTemporadaAlSelectorRecientes(semanas, ctx, ctx.temporada, forzarTodasVigente);
  semanas.reverse(); // de más reciente a más antigua, igual que antes

  return { ok: true, semanas: semanas };
}

// _agregarSemanasTemporadaAlSelectorRecientes(): Helper de _webAdminSemanasRecientes() (FIX 16-sep-2026, ver docblock de esa función arriba): agrega al array `semanas` (in-place, orden ascendente por semana) las entradas {lunesIso, domingoIso, temporada, semana} de UNA… [→ Contexto_Base_Web.md §37B222]
function _agregarSemanasTemporadaAlSelectorRecientes(semanas, ctx, temporada, forzarTodas) {
  var lista = forzarTodas
    ? _getTodasLasSemanasTemporada(temporada)
    : _getSemanasTemporada(ctx, temporada);
  for (var i = 0; i < lista.length; i++) {
    var rango = _getRangoFechasSemana(temporada, lista[i].sectionIndex);
    if (!rango) continue;
    semanas.push({
      lunesIso: Utilities.formatDate(rango.inicio, 'America/Lima', 'yyyy-MM-dd'),
      domingoIso: Utilities.formatDate(rango.fin, 'America/Lima', 'yyyy-MM-dd'),
      temporada: Number(temporada),
      semana: lista[i].sectionIndex + 1
    });
  }
}

// _getTodasLasSemanasTemporada(): NUEVO (16-sep-2026, pedido del usuario -- selector de semanas de CR_Lista, ver docblock de _webAdminSemanasRecientes() arriba): TODAS las semanas (1..4 o 1..5) de `temporada`, calculadas por CALENDARIO -- reusa TAL CUAL… [→ Contexto_Base_Web.md §37B223]
function _getTodasLasSemanasTemporada(temporada) {
  var numSemanas = _getSemanasDeTemporada(Number(temporada)) || 0;
  var semanas = [];
  for (var s = 0; s < numSemanas; s++) semanas.push({ sectionIndex: s });
  return semanas;
}

// _webAdminSemanasDeTemporada(): NUEVO (07-oct-2026, pedido del usuario -- selector de semanas de CR_Lista en admin.html): TODAS las semanas (4 o 5) de UNA temporada cualquiera, con su rango real lunes-domingo. Sirve para elegir semanas de cualquier temporada ya… [→ Contexto_Base_Web.md §37B224]
function _webAdminSemanasDeTemporada(token, temporada) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var t = Number(temporada);
  if (!isFinite(t) || t < 1 || Math.floor(t) !== t) return { ok: false, error: 'Temporada inválida.' };
  var ctx = _getCtx();
  if (t > Number(ctx.temporada)) return { ok: false, error: 'Esa temporada todavía no existe.' };

  var pl = primerLunesTemporada(CFG.REF_DEFAULT, t);
  if (!pl || isNaN(pl.getTime())) return { ok: true, semanas: [] };
  var numSemanas = _getSemanasDeTemporada(t) || 0;

  var semanas = [];
  for (var s = 0; s < numSemanas; s++) {
    var rango = _getRangoFechasSemana(t, s);
    if (!rango) continue;
    semanas.push({
      lunesIso: Utilities.formatDate(rango.inicio, 'America/Lima', 'yyyy-MM-dd'),
      domingoIso: Utilities.formatDate(rango.fin, 'America/Lima', 'yyyy-MM-dd'),
      temporada: t,
      semana: s + 1
    });
  }
  semanas.reverse(); // de más reciente a más antigua, igual que _webAdminSemanasRecientes()

  return { ok: true, semanas: semanas };
}

// _webAdminClanesFamilia(): NUEVO (12-sep-2026, pedido del usuario -- consolidado sección 5.1, "CLANES_REQUISITOS hardcodeado en admin.html porque no existe todavía un endpoint que los entregue"): endpoint de SOLO LECTURA que devuelve los 4 clanes de la… [→ Contexto_Base_Web.md §37B226]
function _webAdminClanesFamilia(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  return { ok: true, clanes: _getNombresClanesTernaOrdenados() };
}

// _webAdminRequisitosClanes(): NUEVO (12-sep-2026, pedido del usuario -- consolidado sección 5.1, "webAdminRequisitosClanes sigue sin existir"): endpoint de SOLO LECTURA que faltaba para que `cargarRequisitosPorClan()` (admin.html) pueda precargar el… [→ Contexto_Base_Web.md §37B225, §37B227]
function _webAdminRequisitosClanes(token, id) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var bloque = _getConfigMasRecienteCategoria('Torneo', id);
  if (id && !bloque.length) return { ok: false, error: 'No encontré el torneo ' + id + '.' };

  var requisitos = {};
  bloque.forEach(function (b) {
    requisitos[b.clan] = {
      minTrofeosGuerra: b.minT.qty,
      minAtaquesSemana: b.ataques.qty
    };
  });
  if (bloque.length) {
    requisitos.miembroActivo = bloque[0].miembroActivo.activo ? 'Sí' : 'No';
    requisitos.reaccion = bloque[0].reaccion.activo ? 'Sí' : 'No';
    requisitos.presenciaWhatsapp = bloque[0].whatsapp.activo ? 'Sí' : 'No';
    requisitos.barcos = bloque[0].barcos.activo ? String(bloque[0].barcos.qty) : '';
    if (bloque[0].barcos.activo) requisitos.ataquesBarcosSemana = String(bloque[0].barcos.qty); // admin.html lee este nombre (PF099)
  }

  return { ok: true, requisitos: requisitos };
}

// _webAdminRequisitosClanesSorteo(): NUEVO (12-sep-2026, pedido del usuario -- consolidado sección 5.4, panel de Sorteos completo, backend): gemela de _webAdminRequisitosClanes() de arriba, mismo comportamiento exacto (mismo criterio de `id` opcional: puntual para… [→ Contexto_Base_Web.md §37B228, §37B229]
function _webAdminRequisitosClanesSorteo(token, id) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var bloque = _getConfigMasRecienteCategoria('Sorteo', id);
  if (id && !bloque.length) return { ok: false, error: 'No encontré el sorteo ' + id + '.' };

  var requisitos = {};
  bloque.forEach(function (b) {
    requisitos[b.clan] = {
      minTrofeosGuerra: b.minT.qty,
      minAtaquesSemana: b.ataques.qty,
      minTorneosJugados: b.torneos.qty
    };
  });
  if (bloque.length) {
    requisitos.delta = bloque[0].delta;
    requisitos.miembroActivo = bloque[0].miembroActivo.activo ? 'Sí' : 'No';
    requisitos.reaccion = bloque[0].reaccion.activo ? 'Sí' : 'No';
    requisitos.presenciaWhatsapp = bloque[0].whatsapp.activo ? 'Sí' : 'No';
    requisitos.barcos = bloque[0].barcos.activo ? String(bloque[0].barcos.qty) : '';
    if (bloque[0].barcos.activo) requisitos.ataquesBarcosSemana = String(bloque[0].barcos.qty); // admin.html lee este nombre (PF099)
  }

  return { ok: true, requisitos: requisitos };
}

// _webAdminBarcosAnterior(): NUEVO (18-oct-2026, PF105, pedido de la usuaria: el valor inicial de "Ataques a barcos" debe salir del registro anterior y solo caer a 16 si no hay ninguno). Endpoint de SOLO LECTURA. `categoria` = 'Torneo', 'Sorteo', 'CR_Ascenso' o 'CR_Descenso'. Con `id` busca el registro con valor de Barcos inmediatamente anterior a ese registro (por Fecha; a igual Fecha, el de fila anterior), sin contarlo a el; sin `id` devuelve el mas reciente que tenga valor. Una celda en blanco significa "sin requisito" y no cuenta como valor. Devuelve { ok:true, qty:Number|null, idOrigen:String }; qty null = no hay registro anterior con Barcos y el front usa 16. [→ Contexto_Base_Web.md §PF105]
function _webAdminBarcosAnterior(token, categoria, id) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  categoria = String(categoria || '').trim();
  id = String(id || '').trim();
  if (['Torneo', 'Sorteo', 'CR_Ascenso', 'CR_Descenso'].indexOf(categoria) === -1) {
    return { ok: false, error: 'Categoría desconocida: ' + categoria + '.' };
  }

  var ss = _getSs();
  var filas = [];
  var COL_ID, COL_FECHA, COL_BARCOS, prefijo = '';
  if (categoria === 'Torneo' || categoria === 'Sorteo') {
    var esTorneo = (categoria === 'Torneo');
    var sh = _hojaConFilas_(ss, esTorneo ? CFG.SHEETS.T_LISTA : CFG.SHEETS.S_LISTA, 3);
    if (!sh) return { ok: true, qty: null, idOrigen: '' };
    filas = sh.getRange(3, 1, sh.getLastRow() - 2, esTorneo ? TL_TOTAL_COLS : SL_TOTAL_COLS).getValues();
    COL_ID = esTorneo ? TL.ID : SL.ID;
    COL_FECHA = esTorneo ? TL.FECHA : SL.FECHA;
    COL_BARCOS = esTorneo ? TL.BARCOS : SL.BARCOS;
  } else {
    var lecturaCR = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.CR_LISTA, 'Backup_CR_Lista.csv', CR_TOTAL_COLS, 3);
    filas = lecturaCR.filas;
    COL_ID = CR.ID;
    COL_FECHA = CR.FECHA;
    COL_BARCOS = CR.BARCOS;
    prefijo = (categoria === 'CR_Ascenso') ? 'A_' : 'D_';
  }

  function fechaMs(celda) {
    var d = (celda instanceof Date) ? celda : _parseSpanishDate(celda);
    return (d instanceof Date && !isNaN(d.getTime())) ? d.getTime() : 0;
  }

  // Posicion (Fecha, fila) del registro de referencia; sin `id` no hay tope.
  var refFecha = null, refFila = -1;
  if (id) {
    for (var r = 0; r < filas.length; r++) {
      if (String(filas[r][COL_ID - 1] || '').trim() === id) {
        refFecha = fechaMs(filas[r][COL_FECHA - 1]);
        refFila = r;
        break;
      }
    }
  }

  var mejor = null, idMejor = '', mejorFecha = -1, mejorFila = -1;
  for (var i = 0; i < filas.length; i++) {
    var idFila = String(filas[i][COL_ID - 1] || '').trim();
    if (!idFila || idFila === id) continue;
    if (prefijo && idFila.indexOf(prefijo) !== 0) continue;
    var celdaBarcos = filas[i][COL_BARCOS - 1];
    if (celdaBarcos === '' || celdaBarcos === null || celdaBarcos === undefined) continue; // en blanco = sin requisito
    var qty = Number(celdaBarcos);
    if (isNaN(qty)) continue;
    var f = fechaMs(filas[i][COL_FECHA - 1]);
    if (refFila >= 0 && (f > refFecha || (f === refFecha && i > refFila))) continue; // solo registros anteriores al elegido
    if (f > mejorFecha || (f === mejorFecha && i > mejorFila)) {
      mejor = qty;
      idMejor = idFila;
      mejorFecha = f;
      mejorFila = i;
    }
  }
  return { ok: true, qty: mejor, idOrigen: idMejor };
}

// ----- Administración: torneos y sorteos -----

// _webAdminTorneosHoy(): FASE 3 (25-ago-2026, pedido del usuario — gestión de torneos). Envuelve TAL CUAL _listarTorneosDeHoy() (26_Torneos_Core.gs) — la MISMA lista que ve un admin al elegir "Modificar datos de torneo existente" por WhatsApp (solo… [→ Contexto_Base_Web.md §37B220]
function _webAdminTorneosHoy(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  // 18-oct-2026 (PF099): ya no solo los de hoy; también los Planificados y los que no tienen link. [→ Contexto_Base_Web.md §PF099]
  return { ok: true, torneos: _listarTorneosModificables() };
}

// _webAdminTorneoRegistrar(): FASE 3 (25-ago-2026, pedido del usuario — gestión de torneos). Envuelve _registrarTorneoDesdeBot(link, fecha, hora, tagTorneoPrincipal, organizadorInfo) (26_Torneos_Core.gs) — la MISMA función que usa el bot en el paso "Ingresar… [→ Contexto_Base_Web.md §37B230, §37B231]
function _webAdminTorneoRegistrar(token, link, fecha, hora, tagTorneoPrincipal, autor, semanas, requisitos, comentario, tagOrg, clanOrg, clanTagOrg) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!link) return { ok: false, error: 'Falta el link del torneo.' };
  if (!fecha || !hora) return { ok: false, error: 'Falta la fecha u hora del torneo.' };

  var admin = _webAuthObtenerAdmin(token) || {};
  var nomMultiSesion = String(admin.nomMulti || admin.nombre || '').trim();
  var nomMultiElegido = String(autor || '').trim();
  var nomMultiEfectivo = nomMultiElegido || nomMultiSesion;

  var organizadorInfo = null;
  if (nomMultiEfectivo) {
    organizadorInfo = _buscarInfoOrganizadorPorNomMulti(nomMultiEfectivo) ||
      { nombre: nomMultiEfectivo, tag: '#MANUAL', clan: '', clanTag: '' };
    var tagOrgTrim = String(tagOrg || '').trim();
    if (tagOrgTrim) {
      organizadorInfo.tag = tagOrgTrim;
      organizadorInfo.clan = String(clanOrg || '').trim();
      organizadorInfo.clanTag = String(clanTagOrg || '').trim();
    }
  }

  return _registrarTorneoDesdeBot(link, fecha, hora, tagTorneoPrincipal, organizadorInfo, semanas, requisitos, comentario);
}

// _webAdminTorneoPlanificarGuardar(): FIX (05-sep-2026, pedido usuario — "Planificar torneo"): envuelve _planificarTorneoDesdeBot() (26_Torneos_Core.gs) para el paso nuevo "Planificar torneo" del panel web (admin.html) — permite cargar Fecha + Premios de un torneo… [→ Contexto_Base_Web.md §37B232, §37B233]
function _webAdminTorneoPlanificarGuardar(token, fecha, hora, premios, tagTorneoPrincipal, autor, semanas, requisitos, comentario, tagOrg, clanOrg, clanTagOrg) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!fecha || !hora) return { ok: false, error: 'Falta la fecha u hora del torneo.' };
  if (!premios) return { ok: false, error: 'Agrega al menos un premio.' };

  var admin = _webAuthObtenerAdmin(token) || {};
  var nomMultiSesion = String(admin.nomMulti || admin.nombre || '').trim();
  var nomMultiElegido = String(autor || '').trim();
  var nomMultiEfectivo = nomMultiElegido || nomMultiSesion;

  var organizadorInfo = null;
  if (nomMultiEfectivo) {
    organizadorInfo = _buscarInfoOrganizadorPorNomMulti(nomMultiEfectivo) ||
      { nombre: nomMultiEfectivo, tag: '#MANUAL', clan: '', clanTag: '' };
    var tagOrgTrim = String(tagOrg || '').trim();
    if (tagOrgTrim) {
      organizadorInfo.tag = tagOrgTrim;
      organizadorInfo.clan = String(clanOrg || '').trim();
      organizadorInfo.clanTag = String(clanTagOrg || '').trim();
    }
  }

  return _planificarTorneoDesdeBot(fecha, hora, premios, tagTorneoPrincipal, organizadorInfo, semanas, requisitos, comentario);
}

// _webAdminTorneoModificar(): FASE 3 (25-ago-2026, pedido del usuario — gestión de torneos). Envuelve TAL CUAL _modificarFechaHoraTorneo(id, fecha, hora, tagTorneoPrincipal) (26_Torneos_Core.gs) — la MISMA función que usa el bot en el paso "Modificar datos de… [→ Contexto_Base_Web.md §37B234, §37B235, §37B236, §37B237, §37B238, §37B239, §37B240]
function _webAdminTorneoModificar(token, id, fecha, hora, tagTorneoPrincipal, semanas, comentario, requisitos, autor, premios, tagOrg, clanOrg, clanTagOrg, link, tipoTorneo) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!fecha || !hora) return { ok: false, error: 'Falta la fecha u hora nueva.' };

  var nomMultiElegido = String(autor || '').trim();
  var organizadorInfo = null;
  if (nomMultiElegido) {
    organizadorInfo = _buscarInfoOrganizadorPorNomMulti(nomMultiElegido) ||
      { nombre: nomMultiElegido, tag: '#MANUAL', clan: '', clanTag: '' };
    var tagOrgTrim = String(tagOrg || '').trim();
    if (tagOrgTrim) {
      organizadorInfo.tag = tagOrgTrim;
      organizadorInfo.clan = String(clanOrg || '').trim();
      organizadorInfo.clanTag = String(clanTagOrg || '').trim();
    }
  }

  var linkTrim = String(link || '').trim();
  var idTrim = String(id || '').trim();
  var esCentinelaLink = (idTrim === '__link__');
  var esModoLink = esCentinelaLink || !!linkTrim;
  if (esModoLink) {
    if (!linkTrim) return { ok: false, error: 'Pega el link del torneo.' };
    if (!esCentinelaLink && idTrim) {
      var ssMod = _getSs();
      var resultadoCorreccion = _corregirLinkTorneoYaRegistrado(ssMod, idTrim, linkTrim);
      if (!resultadoCorreccion.ok) return resultadoCorreccion;
      if (!resultadoCorreccion.sinLinkPrevio) {
        procesarTListaNuevasFilas(ssMod);
        // 15-nov-2026 (37B234): el link corregido puede cambiar el torneo; se rehace el Doc de Participantes calificados (torneo) como al registrar. Si falla, no se pierde la corrección.
        try { actualizarDocParticipantesCalificadosTorneo(); } catch (eDocPc) { Logger.log('[TorneoModificar] No se pudo actualizar el Doc de Participantes calificados: ' + eDocPc.message); }
        regenerarTControlSheet(ssMod);
        return { ok: true, id: idTrim, corregido: true };
      }
    }
    return _registrarTorneoDesdeBot(linkTrim, fecha, hora, tagTorneoPrincipal, organizadorInfo, semanas, requisitos, comentario);
  }

  if (!id) return { ok: false, error: 'Falta el ID del torneo.' };

  if (nomMultiElegido) {
    var organizadorFuenteActual = _obtenerOrganizadorFuenteTLista(id);
    if (organizadorFuenteActual === 'API') {
      return { ok: false, error: 'El organizador de este torneo ya quedó registrado automáticamente y no se puede editar a mano. Si está mal, corrige el link del torneo.' };
    }
  }

  // PF105: `tipoTorneo` ('principal' | 'continuacion') permite cambiar el tipo en ambos sentidos.
  return _modificarFechaHoraTorneo(id, fecha, hora, tagTorneoPrincipal, semanas, comentario, requisitos, organizadorInfo, premios, tipoTorneo);
}

// _webAdminSorteosHoy(): NUEVO (12-sep-2026, pedido del usuario -- consolidado sección 5.4, panel de Sorteos completo, backend). Envuelve TAL CUAL _listarSorteosDeHoy() (26_Torneos_Core.gs) -- mismo patrón que _webAdminTorneosHoy() de arriba, pero para… [→ Contexto_Base_Web.md §37B241]
function _webAdminSorteosHoy(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  // PF108 (18-oct-2026): «Modificar sorteo» lista los de hoy y los Planificados, no solo los de hoy. [→ Contexto_Base_Web.md §PF108]
  return { ok: true, sorteos: _listarSorteosModificables() };
}

// _webAdminSorteoRegistrar(): NUEVO (12-sep-2026, pedido del usuario -- consolidado sección 5.4, panel de Sorteos completo, backend). Envuelve _registrarSorteoDesdeBot() (26_Torneos_Core.gs) -- mismo patrón EXACTO que _webAdminTorneoRegistrar() de arriba… [→ Contexto_Base_Web.md §37B242]
function _webAdminSorteoRegistrar(token, fecha, hora, idSorteoPrincipal, autor, semanas, requisitos, comentario, tagOrg, clanOrg, clanTagOrg) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!fecha || !hora) return { ok: false, error: 'Falta la fecha u hora del sorteo.' };

  var admin = _webAuthObtenerAdmin(token) || {};
  var nomMultiSesion = String(admin.nomMulti || admin.nombre || '').trim();
  var nomMultiElegido = String(autor || '').trim();
  var nomMultiEfectivo = nomMultiElegido || nomMultiSesion;

  var organizadorInfo = null;
  if (nomMultiEfectivo) {
    organizadorInfo = _buscarInfoOrganizadorPorNomMulti(nomMultiEfectivo) ||
      { nombre: nomMultiEfectivo, tag: '#MANUAL', clan: '', clanTag: '' };
    var tagOrgTrim = String(tagOrg || '').trim();
    if (tagOrgTrim) {
      organizadorInfo.tag = tagOrgTrim;
      organizadorInfo.clan = String(clanOrg || '').trim();
      organizadorInfo.clanTag = String(clanTagOrg || '').trim();
    }
  }

  return _registrarSorteoDesdeBot(fecha, hora, idSorteoPrincipal, organizadorInfo, semanas, requisitos, comentario);
}

// _webAdminSorteoPlanificarGuardar(): NUEVO (12-sep-2026, pedido del usuario -- consolidado sección 5.4, panel de Sorteos completo, backend). Envuelve _planificarSorteoDesdeBot() (26_Torneos_Core.gs) -- mismo patrón EXACTO que _webAdminTorneoPlanificarGuardar() de… [→ Contexto_Base_Web.md §37B243]
function _webAdminSorteoPlanificarGuardar(token, fecha, hora, premios, idSorteoPrincipal, autor, semanas, requisitos, comentario, tagOrg, clanOrg, clanTagOrg) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!fecha || !hora) return { ok: false, error: 'Falta la fecha u hora del sorteo.' };
  if (!premios) return { ok: false, error: 'Agrega al menos un premio.' };

  var admin = _webAuthObtenerAdmin(token) || {};
  var nomMultiSesion = String(admin.nomMulti || admin.nombre || '').trim();
  var nomMultiElegido = String(autor || '').trim();
  var nomMultiEfectivo = nomMultiElegido || nomMultiSesion;

  var organizadorInfo = null;
  if (nomMultiEfectivo) {
    organizadorInfo = _buscarInfoOrganizadorPorNomMulti(nomMultiEfectivo) ||
      { nombre: nomMultiEfectivo, tag: '#MANUAL', clan: '', clanTag: '' };
    var tagOrgTrim = String(tagOrg || '').trim();
    if (tagOrgTrim) {
      organizadorInfo.tag = tagOrgTrim;
      organizadorInfo.clan = String(clanOrg || '').trim();
      organizadorInfo.clanTag = String(clanTagOrg || '').trim();
    }
  }

  return _planificarSorteoDesdeBot(fecha, hora, premios, idSorteoPrincipal, organizadorInfo, semanas, requisitos, comentario);
}

// _webAdminSorteoModificar(): NUEVO (12-sep-2026, pedido del usuario -- consolidado sección 5.4, panel de Sorteos completo, backend). Envuelve _modificarFechaHoraSorteo() (26_Torneos_Core.gs) -- mismo patrón que _webAdminTorneoModificar() de arriba (mismo… [→ Contexto_Base_Web.md §37B244]
function _webAdminSorteoModificar(token, id, fecha, hora, idSorteoPrincipal, semanas, comentario, requisitos, autor, premios, tagOrg, clanOrg, clanTagOrg, tipoSorteo) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!fecha || !hora) return { ok: false, error: 'Falta la fecha u hora nueva.' };
  if (!id) return { ok: false, error: 'Falta el ID del sorteo.' };

  var nomMultiElegido = String(autor || '').trim();
  var organizadorInfo = null;
  if (nomMultiElegido) {
    organizadorInfo = _buscarInfoOrganizadorPorNomMulti(nomMultiElegido) ||
      { nombre: nomMultiElegido, tag: '#MANUAL', clan: '', clanTag: '' };
    var tagOrgTrim = String(tagOrg || '').trim();
    if (tagOrgTrim) {
      organizadorInfo.tag = tagOrgTrim;
      organizadorInfo.clan = String(clanOrg || '').trim();
      organizadorInfo.clanTag = String(clanTagOrg || '').trim();
    }
  }

  // PF107: `tipoSorteo` ('principal' | 'continuacion') permite cambiar el tipo en ambos sentidos, igual que `tipoTorneo` en torneos.
  return _modificarFechaHoraSorteo(id, fecha, hora, idSorteoPrincipal, semanas, comentario, requisitos, organizadorInfo, premios, tipoSorteo);
}

// _webAdminGanadoresTorneoDetalle(): FASE 24 (02-sep-2026, pedido del usuario — descalificaciones y desempates de torneos). Versión de SOLO-ADMIN de _webGanadoresTorneoMasReciente() para la sección "Ganadores del torneo más reciente" del panel (admin.html): el… [→ Contexto_Base_Web.md §37B245]
function _webAdminGanadoresTorneoDetalle(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var ss = _getSs();
  // FASE (15-sep-2026, pedido del usuario -- fallback web->CSV, continuación de _webGanadoresTorneoMasReciente() más arriba en este archivo): T_Lista ya no se lee con shTL.getRange() directo -- se usa _obtenerFilasConFallbackCSV()… [→ Contexto_Base_Web.md §37B246]
  var lecturaTL = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.T_LISTA, 'Backup_T_Lista.csv', TL_TOTAL_COLS, 2);
  if (lecturaTL.origen === 'vacio') {
    return { ok: true, idTorneo: null, fecha: null, top3: [], participantes: [] };
  }

  var listaData = lecturaTL.filas;
  if (lecturaTL.origen === 'csv') {
    // Igual que en _webGanadoresTorneoMasReciente(): el CSV guarda Fecha como texto canónico, no como objeto Date -- hay que reconstruirla antes del filtro `instanceof Date` de más abajo. [→ Contexto_Base_Web.md §37B247]
    listaData = listaData.map(function (f) {
      var nueva = f.slice();
      var fechaObj = _parseSpanishDate(nueva[TL.FECHA - 1]);
      if (fechaObj instanceof Date && !isNaN(fechaObj.getTime())) nueva[TL.FECHA - 1] = fechaObj;
      return nueva;
    });
  }

  // FIX (13-sep-2026, pedido del usuario -- FASE 0 del plan de corrección Torneo/Sorteo): esta función quedó afuera del barrido original y seguía calculando "mayor Fecha" a mano, sin consultar Extra!Torneo_Vigente_ID. Mismo criterio… [→ Contexto_Base_Web.md §37B248]
  var idMasReciente = null, fechaMasReciente = null;
  var idVigenteExtraTorneo = _getIdVigenteExtra('Torneo');
  if (idVigenteExtraTorneo) {
    for (var i = 0; i < listaData.length; i++) {
      if (String(listaData[i][TL.ID - 1] || '') === idVigenteExtraTorneo) {
        idMasReciente = listaData[i][TL.ID - 1];
        fechaMasReciente = listaData[i][TL.FECHA - 1];
        break;
      }
    }
  }
  if (!idMasReciente) {
    for (var i = 0; i < listaData.length; i++) {
      var f = listaData[i][TL.FECHA - 1];
      if (f instanceof Date && (!fechaMasReciente || f > fechaMasReciente)) {
        fechaMasReciente = f;
        idMasReciente = listaData[i][TL.ID - 1];
      }
    }
  }
  if (!idMasReciente) return { ok: true, idTorneo: null, fecha: null, top3: [], participantes: [] };

  var resultado = _getParticipantesFusionadosPorTorneo(ss, idMasReciente);
  var celularPorTag = _webCelularPorTag(ss);
  // NUEVO (14-sep-2026, pedido del usuario -- cierre del CONTRATO PENDIENTE "Marcar visto en el grupo"): mismo criterio que celularPorTag arriba, una sola lectura de Grupo_Verificado para todo el listado en vez de una consulta por… [→ Contexto_Base_Web.md §37B249]
  var tagsVistosEnGrupo = _getTagsVistosEnGrupo();
  var mapear = function (p) { return _webMapearParticipanteAdminResolucion(p, celularPorTag, tagsVistosEnGrupo); };
  var top3 = _topNTrasResoluciones(resultado.participantes, 3).map(mapear);
  var participantes = resultado.participantes
    .filter(function (p) { return p.victorias > 0; })
    .map(mapear);

  return { ok: true, idTorneo: idMasReciente, fecha: fechaMasReciente.toISOString(), top3: top3, participantes: participantes };
}

// _webCelularPorTag(): Helper de _webAdminGanadoresTorneoDetalle() (FIX 09-sep-2026) — arma un mapa Tag (sin '#', mayúsculas) -> { prefijo, celular } leyendo Directorio + Inactivos UNA sola vez (mismas dos hojas físicas, formato IC de 29 columnas, que… [→ Contexto_Base_Web.md §37B250]
function _webCelularPorTag(ss) {
  var mapa = {};

  // §PF597 (30-nov-2026, B.I.1 de §PF591): antes cortaba en silencio si la hoja no estaba disponible y el mapa quedaba vacío; ahora cae a su CSV con _obtenerFilasConFallbackCSV() (los dos CSV están en formato DC de 60 columnas, y la hoja en formato IC; los índices se eligen según el origen, como en _webBuscarSugerenciasJugador).
  function _procesarHoja(nombreHoja, totalCols, nombreArchivoCsv) {
    var sh = ss.getSheetByName(nombreHoja);
    var data, esCsv;
    if (sh && sh.getLastRow() >= 2) {
      data = sh.getRange(2, 1, sh.getLastRow() - 1, totalCols).getValues();
      esCsv = false;
    } else {
      var lectura = _obtenerFilasConFallbackCSV(ss, nombreHoja, nombreArchivoCsv, DIR_TOTAL_COLS);
      if (lectura.origen !== 'csv') return; // sin hoja y sin CSV: esta fuente no aporta nada
      data = lectura.filas;
      esCsv = true;
    }
    var idxTag     = (esCsv ? DC.TAG     : IC.TAG)     - 1;
    var idxCelular = (esCsv ? DC.CELULAR : IC.CELULAR) - 1;
    var idxPrefijo = (esCsv ? DC.PREFIJO : IC.PREFIJO) - 1;
    for (var i = 0; i < data.length; i++) {
      var f = data[i];
      var tag = String(f[idxTag] || '').trim();
      if (!tag) continue;
      var celular = String(f[idxCelular] || '').trim();
      if (!celular) continue;
      mapa[cleanTag(tag)] = {
        prefijo: String(f[idxPrefijo] || ''),
        celular: celular
      };
    }
  }

  _procesarHoja(CFG.SHEETS.DIRECTORIO, DIR_SHEET_COLS, 'Backup_Directorio.csv');
  _procesarHoja(CFG.SHEETS.INACTIVOS, INACTIVOS_TOTAL_COLS, 'Backup_Inactivos.csv');

  return mapa;
}

// _webMapearParticipanteAdminResolucion(): Helper de _webAdminGanadoresTorneoDetalle() — proyecta un participante ya enriquecido por _aplicarResolucionesTorneo() (26_Torneos_Core.gs) al shape que consume admin.html, incluyendo el Tag (por eso vive en un endpoint de… [→ Contexto_Base_Web.md §37B251]
function _webMapearParticipanteAdminResolucion(p, celularPorTag, tagsVistosEnGrupo) {
  var resultado = {
    tag:              p.tag,
    nombre:           p.nombre,
    clan:             p.clan,
    clanTag:          p.clanTag || '', // PF406: aditivo, junto a clan
    victorias:        p.victorias,
    puesto:           p.puesto,
    puestoOriginal:   p.puestoOriginal,
    descalificado:    !!p.descalificado,
    premioRepartido:  !!p.premioRepartido,
    // NUEVO (15-sep-2026, pedido del usuario -- cuentas prestadas en torneos): los 3 campos que admin.html necesita para la pregunta "¿Quién jugó con esta cuenta?" (ver _bloquePrestamo() ahí). - nomMulti / prestamo: los propaga desde… [→ Contexto_Base_Web.md §37B252]
    nomMulti:         p.nomMulti || '',
    prestamo:         p.prestamo || '',
    cuentaPrestada:   !!p.cuentaPrestada,
    tipoResolucion:   p.tipoResolucion || null,
    motivoResolucion: p.motivoResolucion || ''
  };

  var info = celularPorTag && celularPorTag[cleanTag(p.tag)];
  if (info) {
    resultado.celular = info.celular;
    if (info.prefijo) resultado.prefijo = info.prefijo;
  }

  if (tagsVistosEnGrupo && tagsVistosEnGrupo[cleanTag(p.tag)]) {
    resultado.verificadoGrupo = true;
  }

  return resultado;
}

// _webAdminTorneoResolucionGuardar(): FASE 24 (02-sep-2026, pedido del usuario — descalificaciones y desempates de torneos). Envuelve TAL CUAL _registrarResolucionTorneo(idTorneo, tag, tipoResolucion, puestoFinal, motivo, registradoPor) (26_Torneos_Core.gs) — mismo… [→ Contexto_Base_Web.md §37B253]
function _webAdminTorneoResolucionGuardar(token, datos) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  datos = datos || {};
  if (!datos.idTorneo) return { ok: false, error: 'Falta el ID del torneo.' };

  var admin = _webAuthObtenerAdmin(token);
  var registradoPor = admin ? (admin.nombre || admin.tag || '') : '';

  return _registrarResolucionTorneo(datos.idTorneo, datos.tag, datos.tipoResolucion, datos.puestoFinal, datos.motivo, registradoPor);
}

// _webSorteoCalificados(): FASE 8 (30-ago-2026, pedido del usuario — la Ruleta de Sorteo del panel admin [sorteo.html] captaba participantes de forma 100% manual/genérica; este endpoint la autocompleta con los miembros que CALIFICAN según la fuente oficial… [→ Contexto_Base_Web.md §37B311]
function _webSorteoCalificados(token, idSorteoElegido, soloInfo) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  // PF211 (24-oct-2026): idSorteoElegido (opcional) = el sorteo que eligió el admin en el desplegable de sorteo.html; vacío = el vigente/más reciente, como antes. soloInfo = true devuelve solo los datos del sorteo (premios, semanas, WhatsApp) sin calcular quién califica. [→ Contexto_Base_Web.md §PF211]
  var idElegido = String(idSorteoElegido || '').trim();
  var bloque = _getConfigMasRecienteCategoria('Sorteo', idElegido || undefined);
  if (bloque.length === 0) {
    if (idElegido) return { ok: false, error: 'No se encontró el sorteo ' + idElegido + ' en la lista de sorteos. Elige otro del desplegable.' };
    return { ok: false, error: 'La lista de sorteos no tiene ninguna fila con Clan asignado todavía. Agrega participantes a mano mientras tanto.' };
  }

  var ss = _getSs();
  var ctxReal = _getCtx();
  var temporadaActual = _getTemporadaMostrarExtra(ss, ctxReal);

  var necesitaTrofeos = bloque.some(function (b) { return b.minT.activo; });
  var necesitaAtaques = bloque.some(function (b) { return b.ataques.activo; });
  var necesitaTorneos = bloque.some(function (b) { return b.torneos.activo; });
  // FIX (12-sep-2026, pedido del usuario -- requisito "Barcos", calificación real): mismo criterio que necesitaTrofeos/necesitaAtaques/necesitaTorneos -- ver docblock de arriba para la semántica exacta. [→ Contexto_Base_Web.md §37B312]
  var necesitaBarcos  = bloque.some(function (b) { return b.barcos.activo; });
  var avisoReaccion   = bloque.some(function (b) { return b.reaccion.activo; });

  // Semanas (FIX 11-sep-2026, pedido del usuario): mismo valor para los 4 clanes de `bloque` (ver docblock de _getConfigMasRecienteCategoria(), 26_Torneos_Core.gs) -- se toma de cualquiera de sus elementos, igual que `idFila`. Si… [→ Contexto_Base_Web.md §37B313]
  var semanas = bloque[0].semanas || [];

  // PF211: datos del sorteo para mostrarlos en sorteo.html. Premios = la columna Premios de S_Lista separada por comas (el premio N va al ganador N); semanas = «Temporada 6, semana 2 (12 oct - 18 oct)», de menor a mayor; exigeWhatsapp = algún clan del sorteo pide estar en el grupo (no se puede verificar solo: el admin lo coteja a mano).
  var premiosLista = String(bloque[0].premios || '').split(',').map(function (p) { return p.trim(); }).filter(Boolean);
  var semanasEtiquetas = _ordenarSemanasSorteoDoc(semanas).map(_etiquetaSemanaSorteoDoc);
  var exigeWhatsapp = bloque.some(function (b) { return b.whatsapp && b.whatsapp.activo; });
  if (soloInfo) {
    return { ok: true, idSorteo: bloque[0].idFila, premios: premiosLista, semanas: semanasEtiquetas, exigeWhatsapp: exigeWhatsapp };
  }
  // FIX (12-sep-2026): se agrega necesitaBarcos -- Barcos también se promedia sobre las mismas semanas puntuales (ver `barcosProm`, mismo criterio que `ataquesProm`), así que también depende de que Semanas esté configurada. [→ Contexto_Base_Web.md §37B314]
  var necesitaSemanas = necesitaTrofeos || necesitaAtaques || necesitaTorneos || necesitaBarcos;
  if (necesitaSemanas && semanas.length === 0) {
    return { ok: false, error: 'Falta configurar "Semanas" para este sorteo en la lista de sorteos (formato "T{temporada}_S{semana}", separadas por coma).' };
  }

  // §PF736: el sorteo espera a que terminen sus semanas (como Cambio de rango); con alguna en curso los promedios saldrían bajos y quedaría fuera quien sí va a cumplir.
  var motivoPend_ = necesitaSemanas ? _motivoSemanasPendientesSorteo_(semanas, ctxReal) : '';
  if (motivoPend_) return { ok: false, error: motivoPend_ };

  // Trofeos/Ataques/Barcos: PROMEDIO entre las semanas puntuales configuradas (ver _getTrofeosYAtaquesSemanalesPorTag(), 28_Torneos_Docs.gs). Ya NO se usa el acumulado de toda la temporada… [→ Contexto_Base_Web.md §37B315]
  var semanalPorTag = (necesitaTrofeos || necesitaAtaques || necesitaBarcos)
    ? _getTrofeosYAtaquesSemanalesPorTag(semanas, ctxReal)
    : {};
  // Torneos: CONTEO (no promedio) dentro de esas mismas semanas puntuales (ver _contarTorneosPorTagEnSemanas(), 28_Torneos_Docs.gs). [→ Contexto_Base_Web.md §37B316]
  var torneosPorTag = necesitaTorneos ? _contarTorneosPorTagEnSemanas(ss, semanas) : {};

  var reqPorClan = {};
  var reqPorTag = {}; // §PF734: la fila del Directorio se ubica por el Tag de su clan, no por el nombre
  var tagPorNombreBloque = {};
  var ordenClanes = [];
  bloque.forEach(function (b) {
    reqPorClan[b.clan] = b;
    if (b.clanTag) { reqPorTag[_clanTagNorm_(b.clanTag)] = b; tagPorNombreBloque[b.clan] = _clanTagNorm_(b.clanTag); } // clan-por-nombre-ok: el nombre del bloque solo es la clave de porClan para mostrar; se resuelve a su Tag
    ordenClanes.push(b.clan);
  });

  // FIX (24-sep-2026, pedido usuario -- auditoría "fallback web->CSV, funciones web"): antes leía Directorio directo, sin fallback a Backup_Directorio.csv, aunque `ss` se sigue necesitando en esta misma función para otras lecturas… [→ Contexto_Base_Web.md §37B317]
  var dataDir = _webLeerDirectorioComoDC().filas;
  var porClan = {};
  ordenClanes.forEach(function (c) { porClan[c] = []; });

  var rosterVig = _rosterTernaVigente_(); // §PF734: como el documento de calificados (§PF632), quien ya salió de los clanes Terna no entra al sorteo
  for (var i = 0; i < dataDir.length; i++) {
    var fila = dataDir[i];
    if (String(fila[DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
    if (_yaNoEstaEnTerna_(rosterVig, fila[DC.TAG - 1])) continue;

    // §PF734: por el Tag del clan; antes, por nombre, un clan cuyo nombre del Directorio no calzaba con el de la API quedaba fuera entero sin aviso.
    var req = reqPorTag[_clanTagDeFilaORespaldo_(fila[DC.CLAN_TAG - 1], fila[DC.CLAN - 1])];
    if (!req) continue; // clan sin fila de requisitos en "Sorteo": no participa
    var clan = req.clan; // clave de porClan y nombre que se muestra

    var tag = String(fila[DC.TAG - 1] || '').trim();
    // Trofeos/Ataques/Barcos (FIX 11-sep-2026 y 12-sep-2026): promedio entre las semanas puntuales configuradas en SL.SEMANAS -- ver `semanalPorTag` arriba. [→ Contexto_Base_Web.md §37B318]
    var pSem = _ajusteIngresoTardioSorteo_(semanalPorTag[tag], semanas, req.clanTag, ctxReal); // §PF736: ingreso tardío con la misma rebaja que en Cambio de rango (§PF732)
    var trofeos = (pSem && pSem.trofeosProm) || 0;
    var ataques = (pSem && pSem.ataquesProm) || 0;
    var barcosProm = (pSem && pSem.barcosProm) || 0;
    // PF640 (3-dic-2026, pedido de la usuaria): en una semana donde el clan cruzó la meta antes del domingo se exige el 75 % de Min_S; solo esa semana, no las demás evaluadas (ver _factorMedallasPorExentos_(), 28_Torneos_Docs.gs). [→ Contexto_Base_Web.md §PF640]
    var minSExigido = _medallasExigidas_(req.minT.qty, _factorMedallasPorExentos_(pSem));
    // PF641: el promedio que se compara no cuenta las medallas del domingo opcional (la exoneración es solo de ese domingo); los tickets siguen usando el promedio real.
    var trofeosContablesSorteo = (pSem && pSem.trofeosPromContables !== undefined) ? pSem.trofeosPromContables : trofeos;
    if (req.minT.activo && trofeosContablesSorteo < minSExigido) continue;
    // 19-sep-2026: SUMATORIA (no promedio) sobre las semanas evaluadas, con los domingos opcionales exonerados -- ver _ataquesCumplenRequisito(), 28_Torneos_Docs.gs. [→ Contexto_Base_Web.md §37B319]
    if (req.ataques.activo && !_ataquesCumplenRequisito(pSem, req.ataques.qty)) continue;
    if (req.torneos.activo && (torneosPorTag[tag] || 0) < req.torneos.qty) continue;
    // FIX (12-sep-2026, pedido del usuario -- requisito "Barcos", tope MÁXIMO, no un mínimo como los de arriba): se descalifica a quien SUPERE el tope configurado (req.barcos.qty) -- un promedio IGUAL al tope no descalifica (ej. tope=0… [→ Contexto_Base_Web.md §37B320]
    if (req.barcos.activo && barcosProm > req.barcos.qty) continue;

    // Tickets (FASE 10-sep-2026, pedido del usuario, ver consolidado de pendientes sección 1 PASO 2): Min_S es la base (req.minT.qty, mismo valor usado como filtro arriba) y Delta (req.delta, único para los 4 clanes) es el escalón de… [→ Contexto_Base_Web.md §37B321]
    var minS = minSExigido; // PF640: la base de los tickets es el mínimo ya rebajado, para que el clan que cruzó no quede en desventaja
    var delta = req.delta || 0;
    var tickets;
    if (trofeos < minS) {
      tickets = 0; // no debería pasar (ya se filtró arriba si minT.activo)
    } else if (delta <= 0) {
      tickets = 1;
    } else {
      tickets = 1 + Math.floor((trofeos - minS) / delta);
    }

    porClan[clan].push({
      tag:     tag,
      nombre:  String(fila[DC.NOMBRE - 1] || ''),
      puntaje: trofeos,
      tickets: tickets
    });
  }

  // Mismo orden de clanes que el resto del sitio (CFG.TERNA_TAGS), no el orden de filas de la hoja fuente (T_Lista/S_Lista). [→ Contexto_Base_Web.md §37B322]
  ordenClanes.sort(function (a, b) {
    var tagA = tagPorNombreBloque[a] || _getClanTagByName(a), tagB = tagPorNombreBloque[b] || _getClanTagByName(b); // §PF734: el Tag del bloque; clan-por-nombre-ok: respaldo si el bloque no trae Tag
    var oA = CFG.TERNA_TAGS.indexOf(tagA), oB = CFG.TERNA_TAGS.indexOf(tagB);
    if (oA === -1) oA = 999;
    if (oB === -1) oB = 999;
    return oA - oB;
  });

  var clanes = ordenClanes.map(function (c) {
    var lista = porClan[c].slice().sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
    return { nombre: c, clanTag: tagPorNombreBloque[c] || _getClanTagByName(c), calificados: lista }; // PF406: aditivo; §PF734: Tag del bloque; clan-por-nombre-ok: respaldo si el bloque no trae Tag
  });

  // idSorteo (FASE 10-sep-2026, consolidado sección 1, puntos 4 y 6): mismo valor para los 4 clanes de `bloque` (ver docblock de _getConfigMasRecienteCategoria(), 26_Torneos_Core.gs) -- se toma de cualquiera de sus elementos.… [→ Contexto_Base_Web.md §37B323]
  var idSorteo = bloque[0].idFila;

  return { ok: true, clanes: clanes, avisoReaccion: avisoReaccion, temporada: temporadaActual, idSorteo: idSorteo, premios: premiosLista, semanas: semanasEtiquetas, exigeWhatsapp: exigeWhatsapp };
}

// _webAdminSorteoResolucionGuardar(): FASE (10-sep-2026, pedido del usuario -- ver consolidado de pendientes, sección 1, puntos 4 y 6 del "resumen de lo que falta construir"). Envuelve TAL CUAL _registrarResolucionSorteo(idSorteo, tag, nombre, premio, resultado… [→ Contexto_Base_Web.md §37B324]
function _webAdminSorteoResolucionGuardar(token, datos) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  datos = datos || {};
  if (!datos.idSorteo) return { ok: false, error: 'Falta el ID del sorteo.' };

  var admin = _webAuthObtenerAdmin(token);
  var registradoPor = admin ? (admin.nombre || admin.tag || '') : '';

  var resRes = _registrarResolucionSorteo(
    datos.idSorteo, datos.tag, datos.nombre, datos.premio,
    datos.resultado, datos.razon, !!datos.permitirSinTag, registradoPor,
    datos.tickets
  );
  // PF222 (24-oct-2026): con el ganador ya guardado, S_Asistencia completa al resto de participantes del sorteo (Ganó = No). Si esto falla no se
  // pierde el ganador: el error solo se anota en el log y la siguiente resolución lo vuelve a intentar.
  if (resRes && resRes.ok) {
    try {
      // 29-oct-2026 (§PF294 punto 9): los agregados a mano en sorteo.html (sin Tag) también cuentan como participantes. Se limpian aquí: máximo 300, nombre de hasta 100 caracteres.
      var manuales = [];
      (Array.isArray(datos.participantesManuales) ? datos.participantesManuales : []).slice(0, 300).forEach(function (m) {
        var nom = String((m && m.nombre) || '').trim().substring(0, 100);
        var tagMan = String((m && m.tag) || '').trim().toUpperCase().replace(/[^#0-9A-Z]/g, '').substring(0, 20);
        if (nom) manuales.push({ nombre: nom, tag: tagMan, tickets: (m.tickets === '' || m.tickets === null || m.tickets === undefined) ? '' : Number(m.tickets) });
      });
      var calif = _webSorteoCalificados(token, datos.idSorteo, false);
      if (calif && calif.ok) _sincronizarParticipantesSorteoSA(datos.idSorteo, calif.clanes, manuales);
      else {
        Logger.log('[Sorteos] No se listaron los calificados en S_Asistencia: ' + ((calif && calif.error) || 'sin detalle'));
        if (manuales.length) _sincronizarParticipantesSorteoSA(datos.idSorteo, [], manuales);
      }
    } catch (eParts) {
      Logger.log('[Sorteos] Error listando participantes en S_Asistencia: ' + eParts.message);
    }
  }
  return resRes;
}

// _webAdminSorteoActualizarDocGanadores(): FASE (12-sep-2026, pedido del usuario -- consolidado de pendientes, punto 1 "botón Exportar de sorteo.html"): hasta este cambio, el docx real "Ganadores (sorteo)" solo se actualizaba una vez al día, dentro de procesarSorteos() ->… [→ Contexto_Base_Web.md §37B325]
function _webAdminSorteoActualizarDocGanadores(token, extra, descargar) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  try {
    // PF221 (24-oct-2026, pedido de la usuaria): `extra` trae los datos que solo tiene sorteo.html (hora de cada ganador, premios, participantes) y se
    // escriben en el mismo Doc de Drive. Con `descargar` se devuelve ese Doc ya actualizado como Word (base64) para que sorteo.html lo descargue.
    var docId = actualizarDocGanadoresSorteo(extra);
    var resp = { ok: true };
    if (descargar) {
      if (!docId) return { ok: false, error: 'No se encontró el documento «Ganadores (sorteo)» en Drive.' };
      // PF228 (24-oct-2026): antes se usaba DriveApp.getAs(docx), que con un Google Doc suele fallar («Converting from ... is not supported»); se exporta con la
      // misma URL de exportación y el mismo token que ya usa _webAdminContenidoDocHtml() (format=html).
      var urlWord = 'https://docs.google.com/document/d/' + encodeURIComponent(docId) + '/export?format=docx';
      var respWord = UrlFetchApp.fetch(urlWord, {
        method: 'get',
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
        muteHttpExceptions: true
      });
      if (respWord.getResponseCode() !== 200) {
        return { ok: false, error: 'Google no devolvió el documento en Word (código ' + respWord.getResponseCode() + ').' };
      }
      resp.docxBase64 = Utilities.base64Encode(_docxFuenteArial_(respWord.getContent())); // PF230: Google exporta «Arial Unicode MS» en algunos textos; se deja Arial
      resp.nombreArchivo = NOMBRE_DOC_GANADORES_SORTEO + '.docx';
    }
    return resp;
  } catch (errDocGanSorteo) {
    Logger.log('[Web] Error interno actualizando el doc de ganadores: ' + errDocGanSorteo.toString());
    // PF228: endpoint solo para admins con sesión válida; se incluye el motivo para que sorteo.html lo muestre y se pueda corregir.
    return { ok: false, error: 'No se pudo actualizar el documento de ganadores (' + String((errDocGanSorteo && errDocGanSorteo.message) || errDocGanSorteo).slice(0, 160) + ').' };
  }
}

/**
 * PF230 (24-oct-2026, pedido de la usuaria con captura): al exportar a Word, Google escribe «Arial Unicode MS» en los textos con símbolos
 * (°, ™, emojis, letras especiales). Se abre el .docx (es un zip), se cambia esa fuente por «Arial» en los XML de la carpeta word/ y se vuelve a
 * comprimir. Si algo falla, devuelve el contenido original sin tocar. Los caracteres que Arial no tiene (por ejemplo 乂) los sustituye Word.
 */
function _docxFuenteArial_(bytes) {
  try {
    var blobs = Utilities.unzip(Utilities.newBlob(bytes, 'application/zip', 'acta.zip'));
    var cambiado = false;
    var nuevos = blobs.map(function (b) {
      var nombre = b.getName() || '';
      if (/^word\/[^\/]+\.xml$/.test(nombre)) {
        var xml = b.getDataAsString('UTF-8');
        if (xml.indexOf('Arial Unicode MS') !== -1) {
          cambiado = true;
          return Utilities.newBlob(xml.replace(/Arial Unicode MS/g, 'Arial'), b.getContentType() || 'application/xml', nombre);
        }
      }
      return b;
    });
    if (!cambiado) return bytes;
    return Utilities.zip(nuevos, 'acta.docx').getBytes();
  } catch (e) {
    Logger.log('[Ganadores-Sorteo] No se pudo cambiar la fuente del Word a Arial: ' + e.message);
    return bytes;
  }
}

// _webAdminUltimoRegistroTorneoOSorteo(): NUEVO (16-sep-2026, pedido del usuario -- botones "↻ Precargar datos del último torneo/sorteo registrado" de admin.html, ver precargarUltimoRegistroTorneo()/precargarUltimoRegistroSorteo() ahí). Wrapper delgado de… [→ Contexto_Base_Web.md §37B332]
function _webAdminUltimoRegistroTorneoOSorteo(token, categoria) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (categoria !== 'Torneo' && categoria !== 'Sorteo') return { ok: false, error: 'Categoría inválida (debe ser Torneo o Sorteo).' };

  var registro = _getUltimoRegistroTorneoOSorteo(categoria);
  return { ok: true, registro: registro };
}

// ----- Administración: listas CR (ascensos y descensos) y vigentes -----

// CR_Lista — Web: selector de registro + pantalla de propuestas (FASE 7, 13-sep-2026, pedido del usuario, plan de Cambio de Rango). Endpoints para que la administración: (1) vea el listado de pares Ascenso/Descenso ya cargados, (2)… [→ Contexto_Base_Web.md §37B326]
// Extra!Torneo_Vigente_ID / Sorteo_Vigente_ID -- selector web (FASE 0bis, 13-sep-2026, pedido del usuario -- "fase nueva y chica" que la propia Fase 0 del plan de corrección Torneo/Sorteo dejaba anotada para más adelante, ver ese… [→ Contexto_Base_Web.md §37B327]
// _webAdminVigenteListar(): Lista TODOS los registros de T_Lista ('Torneo') o S_Lista ('Sorteo'), del más reciente al más antiguo por Fecha, para poblar el selector de "cuál es el vigente" -- misma idea que _webCRListaListar() (justo abajo), pero para… [→ Contexto_Base_Web.md §37B328]
function _webAdminVigenteListar(token, categoria) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  // NUEVO (28-oct-2026, PF286 punto 11 (d)): categoría 'CambioRango' = el par vigente de CR_Lista (Extra!Ascenso_Vigente_ID y Descenso_Vigente_ID). Devuelve los pares (los mismos de _webCRListaListar()) y el id del Ascenso vigente. [→ Contexto_Base_Web.md §PF286]
  if (categoria === 'CambioRango') {
    var listaCRVig = _webCRListaListar(token);
    if (!listaCRVig.ok) return listaCRVig;
    return { ok: true, pares: listaCRVig.pares, vigenteActual: _getIdVigenteExtraCR('Ascenso') };
  }
  var esTorneo = (categoria === 'Torneo');
  if (!esTorneo && categoria !== 'Sorteo') return { ok: false, error: 'Categoría inválida (debe ser Torneo o Sorteo).' };

  var ss = _getSs();
  // FIX (24-sep-2026, pedido del usuario -- auditoría Sheet->CSV->JSON, Tanda 4 / T_Lista+S_Lista): esta función leía T_Lista/S_Lista con sh.getRange() directo, sin fallback. T_Lista ya tenía su respaldo armado y en uso en otras… [→ Contexto_Base_Web.md §37B329]
  var cols = esTorneo ? TL_TOTAL_COLS : SL_TOTAL_COLS;
  var nombreHoja = esTorneo ? CFG.SHEETS.T_LISTA : CFG.SHEETS.S_LISTA;
  var nombreCsv = esTorneo ? 'Backup_T_Lista.csv' : 'Backup_S_Lista.csv';
  var lectura = _obtenerFilasConFallbackCSV(ss, nombreHoja, nombreCsv, cols, 2);
  if (lectura.origen === 'vacio') return { ok: true, registros: [], vigenteActual: _getIdVigenteExtra(categoria) };

  var datos = lectura.filas;
  var tz = Session.getScriptTimeZone() || 'America/Lima';
  var COL_ID = esTorneo ? TL.ID : SL.ID;
  var COL_FECHA = esTorneo ? TL.FECHA : SL.FECHA;
  var COL_ORG = esTorneo ? TL.ORGANIZADOR : SL.ORGANIZADOR;

  if (lectura.origen === 'csv') {
    // Igual que _webAdminGanadoresTorneoDetalle()/_webTorneos(): el CSV guarda Fecha como texto canónico, no como objeto Date -- hay que reconstruirla antes del formateo de más abajo. [→ Contexto_Base_Web.md §37B330]
    datos = datos.map(function (f) {
      var nueva = f.slice();
      var fechaObj = _parseSpanishDate(nueva[COL_FECHA - 1]);
      if (fechaObj instanceof Date && !isNaN(fechaObj.getTime())) nueva[COL_FECHA - 1] = fechaObj;
      return nueva;
    });
  }

  var registros = datos
    .filter(function (f) { return String(f[COL_ID - 1] || '').trim(); })
    .map(function (f) {
      var fechaCelda = f[COL_FECHA - 1];
      var fechaOk = fechaCelda instanceof Date && !isNaN(fechaCelda.getTime());
      return {
        id: String(f[COL_ID - 1]).trim(),
        organizador: String(f[COL_ORG - 1] || '').trim(),
        fechaTxt: fechaOk ? Utilities.formatDate(fechaCelda, tz, 'dd/MM/yyyy') : 'sin fecha',
        _orden: fechaOk ? fechaCelda.getTime() : 0
      };
    });

  registros.sort(function (a, b) { return b._orden - a._orden; });
  registros.forEach(function (r) { delete r._orden; });

  return { ok: true, registros: registros, vigenteActual: _getIdVigenteExtra(categoria) };
}

// _webAdminVigenteGuardar(): Guarda (o limpia) el ID "vigente" de Torneo/Sorteo en Extra!Torneo_Vigente_ID / Sorteo_Vigente_ID (fila 2, columnas 20/21 -- ver _setupExtra(), 02_Setup_Hojas.gs). `id` vacío = limpiar la celda, con lo que… [→ Contexto_Base_Web.md §37B331]
function _webAdminVigenteGuardar(token, categoria, id) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  // NUEVO (28-oct-2026, PF286 punto 11 (d)): categoría 'CambioRango'. `id` es el de la fila de Ascenso («A_…»); el del Descenso se deduce igual que en _webCRListaListar() («D_» más el resto del id). Vacío = limpiar el par vigente (los documentos de cambio de rango dejan de actualizarse hasta que haya otro). Escribe Extra!Ascenso_Vigente_ID y Descenso_Vigente_ID (columnas 22 y 23, como _autogenerarParCRListaSiCorrespondeInicioTemporada()) y, si el par se fija, actualiza los documentos con _webCRListaRefrescarDocs_(). [→ Contexto_Base_Web.md §PF286]
  if (categoria === 'CambioRango') {
    var idAscVig = String(id || '').trim();
    var idDescVig = '';
    if (idAscVig) {
      if (!/^A_/.test(idAscVig)) return { ok: false, error: 'El id del par debe ser el de la fila de Ascenso (empieza con A_).' };
      idDescVig = 'D_' + idAscVig.slice(2);
      if (!_getFilaCRListaPorId(idAscVig) || !_getFilaCRListaPorId(idDescVig)) {
        return { ok: false, error: 'El par ' + idAscVig + ' / ' + idDescVig + ' está incompleto en CR_Lista (falta la fila de Ascenso o la de Descenso). Complétalo antes de fijarlo como vigente.' };
      }
    }
    var shExtraCRVig = _getSs().getSheetByName(CFG.SHEETS.EXTRA);
    if (!shExtraCRVig) return { ok: false, error: 'La hoja Extra no existe.' };
    shExtraCRVig.getRange(2, 22, 1, 2).setValues([[idAscVig, idDescVig]]); // Ascenso_Vigente_ID / Descenso_Vigente_ID, ver _setupExtra()
    var docsOk = idAscVig ? _webCRListaRefrescarDocs_(idAscVig, idDescVig) : false;
    return { ok: true, idAscenso: idAscVig, idDescenso: idDescVig, docsActualizados: docsOk === true };
  }
  if (categoria !== 'Torneo' && categoria !== 'Sorteo') return { ok: false, error: 'Categoría inválida (debe ser Torneo o Sorteo).' };

  var ss = _getSs();
  var shExtra = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (!shExtra) return { ok: false, error: 'La hoja Extra no existe.' };

  var col = (categoria === 'Torneo') ? 20 : 21; // Torneo_Vigente_ID / Sorteo_Vigente_ID, ver _setupExtra()
  shExtra.getRange(2, col).setValue(String(id || '').trim());
  return { ok: true };
}

// _webCRListaListar(): Lista TODOS los pares Ascenso/Descenso ya cargados en CR_Lista, del más reciente al más antiguo por Fecha -- para poblar el selector de la pantalla de Cambio de Rango (elegir un par existente, ver propuestas, o editarlo). Recorre… [→ Contexto_Base_Web.md §37B333]
function _webCRListaListar(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };

  var ss = _getSs();
  var lecturaCR = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.CR_LISTA, 'Backup_CR_Lista.csv', CR_TOTAL_COLS, 3);
  var datos = lecturaCR.filas;
  if (!datos.length) return { ok: true, pares: [] };

  var tz = Session.getScriptTimeZone() || 'America/Lima';

  // Set de IDs de Descenso presentes, para poder marcar `existeDescenso` sin tener que recorrer `datos` de nuevo por cada par encontrado. [→ Contexto_Base_Web.md §37B334]
  var idsDescenso = {};
  datos.forEach(function (f) {
    var idFila = String(f[CR.ID - 1] || '').trim();
    if (/^D_/.test(idFila)) idsDescenso[idFila] = true;
  });

  var offsetRoyaleApi = _getTemporadaOffsetRoyaleApi(); // se lee una sola vez, no por fila (§PF242)
  var pares = [];
  datos.forEach(function (f) {
    var idAscenso = String(f[CR.ID - 1] || '').trim();
    if (!/^A_/.test(idAscenso)) return; // solo Ascenso -- ver docblock de arriba

    var idDescenso = 'D_' + idAscenso.slice(2);
    // FASE (15-sep-2026, fallback web->CSV): mismo criterio que _webIngresosRecientes()/_webTorneos() en este archivo — Backup_CR_Lista.csv guarda Fecha como texto canónico, no como objeto Date, así que hace falta reconstruirla con… [→ Contexto_Base_Web.md §37B335]
    var fechaCelda = f[CR.FECHA - 1];
    var fechaObj = (fechaCelda instanceof Date) ? fechaCelda : _parseSpanishDate(fechaCelda);
    var fechaOk = fechaObj instanceof Date && !isNaN(fechaObj.getTime());

    // Mes de Supercell («AAAA-MM») de cada temporada que nombra la etiqueta: la del id y las evaluadas. [→ Contexto_Base_Web.md §PF687]
    var mesesSupercell = {};
    var temporadas = (String(f[CR.SEMANAS - 1] || '').match(/T\d+(?=_S)/gi) || []).map(function (t) { return Number(t.slice(1)); });
    var mId = idAscenso.match(/^A_(\d+)_/);
    if (mId) temporadas.push(Number(mId[1]));
    temporadas.forEach(function (t) { mesesSupercell[t] = _cgwTemporadaSupercellTexto_(t, offsetRoyaleApi); });

    pares.push({
      idAscenso:      idAscenso,
      mesesSupercell: mesesSupercell,
      idDescenso:     idDescenso,
      existeDescenso: !!idsDescenso[idDescenso],
      fechaIso:       fechaOk ? fechaObj.toISOString() : '',
      fechaTxt:       fechaOk ? Utilities.formatDate(fechaObj, tz, 'dd/MM/yyyy') : '',
      semanas:        String(f[CR.SEMANAS - 1] || '').trim(),
      organizador:    String(f[CR.ORGANIZADOR - 1] || '').trim(),
      _fechaOrden:    fechaOk ? fechaObj.getTime() : 0
    });
  });

  pares.sort(function (a, b) { return b._fechaOrden - a._fechaOrden; });
  pares.forEach(function (p) { delete p._fechaOrden; });

  return { ok: true, pares: pares };
}

// _webCRListaFilaPorId(): Wrapper de _getFilaCRListaPorId() (26_Torneos_Core.gs) para precargar UNA fila puntual (Ascenso o Descenso) en el panel -- ej. al abrir "Editar" sobre un par ya existente, o para mostrar el detalle de una sola mitad del par. Ver… [→ Contexto_Base_Web.md §37B336]
function _webCRListaFilaPorId(token, id) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!id) return { ok: false, error: 'Falta el ID de CR_Lista.' };

  var fila = _getFilaCRListaPorId(id);
  if (!fila) return { ok: false, error: 'No encontré ninguna fila de CR_Lista con ID ' + id + '.' };
  return { ok: true, fila: fila };
}

// _webCRListaPropuestas(): Wrapper de _calcularPropuestasCambioRango() (26_Torneos_Core.gs, Fase 4): calcula y devuelve la tabla de propuestas de un par SIN escribir nada en Historial_A/D -- pensado para que el admin revise antes de confirmar (ver… [→ Contexto_Base_Web.md §37B337]
function _webCRListaPropuestas(token, idAscenso, idDescenso) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!idAscenso || !idDescenso) return { ok: false, error: 'Falta elegir el par de Cambio de Rango (Ascenso/Descenso).' };

  return _calcularPropuestasCambioRango(idAscenso, idDescenso);
}

// _webCRListaGenerarPropuestas(): Botón "Generar propuestas" del panel: dispara la escritura real en Historial_A/D -- wrapper de _registrarPropuestasCRListaEnHistorial() (24_Historial_Ascensos.gs, Fase 5). El admin normalmente llama primero a… [→ Contexto_Base_Web.md §37B338]
function _webCRListaGenerarPropuestas(token, idAscenso, idDescenso) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!idAscenso || !idDescenso) return { ok: false, error: 'Falta elegir el par de Cambio de Rango (Ascenso/Descenso).' };

  return _registrarPropuestasCRListaEnHistorial(idAscenso, idDescenso);
}

// _webCRListaVerificar(): rama «verificar» de Cambio de Rango (PF286 punto 11 (c)): GET que solo lee Historial_A/D y compara las propuestas de la corrida más reciente con lo realmente aplicado (_leerVerificacionCambioRangoHistorial_(), 24_Historial_Ascensos.gs). No escribe nada ni pide el par: la corrida sale de las fechas del historial. [→ Contexto_Base_Web.md §PF286]
function _webCRListaVerificar(token, idAscenso) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  // PF286: `idAscenso` (opcional) elige la corrida; sin él se verifica la del par de la propuesta más reciente.
  var verificacion = _leerVerificacionCambioRangoHistorial_(idAscenso);
  verificacion.ok = true;
  // Los pares de CR_Lista (los mismos de «Ver propuestas», del más reciente al más antiguo) para llenar el selector de corrida sin otro pedido.
  var lista = _webCRListaListar(token);
  verificacion.pares = (lista && lista.ok) ? lista.pares : [];
  return verificacion;
}

// _webCRHistorialJugador(): modal «Historial de cambios de rango» de la tabla de propuestas de admin.html (PF286 punto 17 (a)). GET que solo lee Historial_A/D (_leerHistorialRangoJugador_(), 24_Historial_Ascensos.gs); exige sesión de admin igual que el resto del panel. [→ Contexto_Base_Web.md §PF286]
function _webCRHistorialJugador(token, tag) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (!cleanTag(tag)) return { ok: false, error: 'Falta el Tag de la cuenta.' };
  return { ok: true, tag: cleanTag(tag), cambios: _leerHistorialRangoJugador_(tag) };
}

// _webCRListaVerificarYMarcar(): versión de la rama «verificar» que ESCRIBE (por eso es POST): igual que _webCRListaVerificar(), pero antes marca «Realizado» en Historial_A/D las propuestas que el Directorio ya muestra cumplidas (_verificarYMarcarCambioRangoHistorial_(), 24_Historial_Ascensos.gs; PF286). Devuelve además `marcadas` y los `pares` para el selector.
function _webCRListaVerificarYMarcar(token, idAscenso) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var verificacion = _verificarYMarcarCambioRangoHistorial_(idAscenso);
  verificacion.ok = true;
  var lista = _webCRListaListar(token);
  verificacion.pares = (lista && lista.ok) ? lista.pares : [];
  return verificacion;
}

/**
 * _webCRListaRefrescarDocs_(idAscenso, idDescenso) [→ Contexto_Base_Web.md §PF286]
 * Después de guardar un par de CR_Lista o de generar sus propuestas desde la web, actualiza los documentos de
 * cambio de rango (procesarCambioRango(), 26_Torneos_Core.gs) solo si ese par es el vigente de Extra: los
 * documentos siempre muestran el vigente, así que con otro par no habría nada que cambiar. Nunca corta la respuesta
 * de la web: si algo falla, lo deja en el registro y sigue.
 */
function _webCRListaRefrescarDocs_(idAscenso, idDescenso) {
  try {
    var vigenteAscenso  = _getIdVigenteExtraCR('Ascenso');
    var vigenteDescenso = _getIdVigenteExtraCR('Descenso');
    if (!vigenteAscenso || !vigenteDescenso) return false;
    var esVigente = (idAscenso && String(idAscenso) === String(vigenteAscenso)) ||
                    (idDescenso && String(idDescenso) === String(vigenteDescenso));
    if (!esVigente) return false;
    procesarCambioRango();
    return true; // 28-oct-2026 (PF286 punto 11 (d)): devuelve true solo si llegó a correr procesarCambioRango(); los demás llamadores lo ignoran.
  } catch (eRefrescar) {
    Logger.log('[Web][CR_Lista] No se pudieron actualizar los documentos de cambio de rango (se continúa): ' + eRefrescar.message);
    return false;
  }
}

// _construirFilaCRLista(): Helper interno de _webCRListaGuardar() (justo abajo): arma UN array de CR_TOTAL_COLS elementos (formato CR.*, 26_Torneos_Core.gs) para una sola mitad del par (Ascenso o Descenso) a partir del payload recibido desde la web -- ver… [→ Contexto_Base_Web.md §37B339]
function _construirFilaCRLista(comunes, tipo, id, bloque) {
  var fila = new Array(CR_TOTAL_COLS).fill('');
  bloque = bloque || {};
  var porClan = bloque.porClan || [];

  fila[CR.NUM - 1]         = comunes.numFila;
  fila[CR.TEMPORADA - 1]   = comunes.temporada;
  fila[CR.SEMANAS - 1]     = comunes.semanas;
  fila[CR.FECHA - 1]       = comunes.fecha;
  // FIX (16-sep-2026, pedido del usuario -- "en CR_Lista columna hora se debe guardar el valor como (20:00:00) y el formato de visualización (8:00:00 p.m.)"): antes `comunes.hora` (el string "HH:mm" que manda la web) se escribía tal… [→ Contexto_Base_Web.md §37B340]
  fila[CR.HORA - 1]        = _horaStringADate(comunes.fecha, comunes.hora) || '';
  fila[CR.ID - 1]          = id;
  fila[CR.ORGANIZADOR - 1] = comunes.organizador;
  fila[CR.TAG_ORG - 1]     = comunes.tagOrg;
  fila[CR.CLAN - 1]        = comunes.clan;
  fila[CR.CLAN_TAG - 1]    = comunes.clanTag;
  fila[CR.TIPO - 1]        = tipo;

  CFG.TERNA_TAGS.forEach(function (tag, idx) {
    var bloqueClan = porClan[idx] || {};
    var minCR   = bloqueClan.minCR   || {};
    var ataques = bloqueClan.ataques || {};
    fila[CR_MIN_CR_COLS.MIEMBRO[idx]  - 1] = Number(minCR.miembro)    || 0;
    fila[CR_MIN_CR_COLS.VETERANO[idx] - 1] = Number(minCR.veterano)   || 0;
    fila[CR_MIN_CR_COLS.COLIDER[idx]  - 1] = Number(minCR.colider)    || 0;
    fila[CR_ATAQUES_COLS.MIEMBRO[idx]  - 1] = Number(ataques.miembro)  || 0;
    fila[CR_ATAQUES_COLS.VETERANO[idx] - 1] = Number(ataques.veterano) || 0;
    fila[CR_ATAQUES_COLS.COLIDER[idx]  - 1] = Number(ataques.colider)  || 0;
  });

  // Barcos: mismo criterio "0 es tope válido, vacío es 'sin configurar'" que _getFilaCRListaPorId() espera al leer (ver ese docblock) -- si el payload no trae el campo en absoluto (undefined), se deja la celda vacía en vez de forzar… [→ Contexto_Base_Web.md §37B341]
  if (bloque.barcos !== undefined && bloque.barcos !== null && bloque.barcos !== '') {
    fila[CR.BARCOS - 1] = Number(bloque.barcos) || 0;
  }
  fila[CR.MIEMBRO_ACTIVO - 1] = (bloque.miembroActivo === 'Sí') ? 'Sí' : 'No';
  fila[CR.WHATSAPP - 1]       = (bloque.whatsapp === 'Sí') ? 'Sí' : 'No';
  fila[CR.ESTADO - 1]         = String(bloque.estado || '').trim();
  fila[CR.COMENTARIO - 1]     = String(bloque.comentario || comunes.comentario || '').trim();

  return fila;
}

// _webCRListaGuardar(): Formulario único de registro/edición de una corrida de CR_Lista -- pensado para poder abrirse YA PRECARGADO con los valores del par más reciente (`_webCRListaListar()` + `_webCRListaFilaPorId()` para las dos mitades), editable en… [→ Contexto_Base_Web.md §37B342]
function _webCRListaGuardar(token, datos) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  datos = datos || {};
  if (!datos.fecha) return { ok: false, error: 'Falta la fecha de la corrida.' };

  var fecha = new Date(datos.fecha + 'T00:00:00');
  if (isNaN(fecha.getTime())) return { ok: false, error: 'Fecha inválida.' };

  // Organizador -- mismo criterio EXACTO que _webAdminTorneoModificar() (más arriba en este archivo): '' = no resolver nada; con valor, se resuelve por Nom_Multi y se puede pisar con overrides manuales. [→ Contexto_Base_Web.md §37B343]
  var nomMultiElegido = String(datos.organizador || '').trim();
  var organizadorInfo = null;
  if (nomMultiElegido) {
    organizadorInfo = _buscarInfoOrganizadorPorNomMulti(nomMultiElegido) ||
      { nombre: nomMultiElegido, tag: '#MANUAL', clan: '', clanTag: '' };
    var tagOrgTrim = String(datos.tagOrg || '').trim();
    if (tagOrgTrim) {
      organizadorInfo.tag = tagOrgTrim;
      organizadorInfo.clan = String(datos.clanOrg || '').trim();
      organizadorInfo.clanTag = String(datos.clanTagOrg || '').trim();
    }
  }

  var ss = _getSs();
  // FASE (16-sep-2026, fallback web->CSV, escritura): ya NO se corta aquí con "La hoja CR_Lista no existe" -- ni el MODO CREAR ni el MODO EDITAR (ambos más abajo) necesitan `sh` para arrancar: los dos caen a Backup_CR_Lista.csv cuando… [→ Contexto_Base_Web.md §37B344]
  var sh = ss.getSheetByName(CFG.SHEETS.CR_LISTA);

  var semanas = String(datos.semanas || '').trim();
  var comentarioComun = String(datos.comentario || '').trim();

  var idExistente = String(datos.idExistente || '').trim();

  if (!idExistente) {
    // ----- MODO CREAR: par nuevo -----
    var idsNuevos = _generarParIdsCRLista(fecha, ss); // ya con fallback a CSV para el correlativo, ver su docblock
    var comunes = {
      fecha: fecha,
      hora: datos.hora || '',
      semanas: semanas,
      temporada: idsNuevos.temporada,
      organizador: organizadorInfo ? organizadorInfo.nombre : nomMultiElegido,
      tagOrg: organizadorInfo ? organizadorInfo.tag : '',
      clan: organizadorInfo ? organizadorInfo.clan : '',
      clanTag: organizadorInfo ? organizadorInfo.clanTag : '',
      comentario: comentarioComun
    };

    var filaAscenso  = _construirFilaCRLista(comunes, 'Ascenso',  idsNuevos.idAscenso,  datos.ascenso);
    var filaDescenso = _construirFilaCRLista(comunes, 'Descenso', idsNuevos.idDescenso, datos.descenso);

    if (sh) {
      // ----- Camino normal: la hoja está disponible -----
      var filaBaseSheet = Math.max(sh.getLastRow() + 1, 4);
      filaAscenso[CR.NUM - 1]  = filaBaseSheet - 3;   // N° = posición dentro de los datos (fila 4 = N°1)
      filaDescenso[CR.NUM - 1] = filaBaseSheet - 2;

      sh.getRange(filaBaseSheet, 1, 2, CR_TOTAL_COLS).setValues([filaAscenso, filaDescenso]);
      _setDateCell(sh, filaBaseSheet,     CR.FECHA, fecha, 'dd/MM/yyyy');
      _setDateCell(sh, filaBaseSheet + 1, CR.FECHA, fecha, 'dd/MM/yyyy');
      // FIX (16-sep-2026): número de formato de CR.HORA -- ver docblock de _horaStringADate() (26_Torneos_Core.gs) y de _construirFilaCRLista(), más arriba en este archivo. [→ Contexto_Base_Web.md §37B345]
      _trySetFmt(sh, filaBaseSheet,     CR.HORA, 'h:mm:ss AM/PM');
      _trySetFmt(sh, filaBaseSheet + 1, CR.HORA, 'h:mm:ss AM/PM');
      applyBorderCenter(sh.getRange(filaBaseSheet, 1, 2, CR_TOTAL_COLS));
      _aplicarDropdownTipoCRLista(ss); // reaplica sobre TODA la columna, ver su docblock
      _aplicarDropdownEstadoCRLista(ss); // idem, ver su docblock (02_Setup_Hojas.gs)
      // NUEVO (16-sep-2026, pedido del usuario -- "las filas se deben ordenar de más reciente a más antiguo según la columna Fecha"): ver _reordenarCRListaPorFecha() (26_Torneos_Core.gs). [→ Contexto_Base_Web.md §37B346]
      _reordenarCRListaPorFecha(ss);

      Logger.log('[CR_Lista] Par nuevo creado: ' + idsNuevos.idAscenso + ' / ' + idsNuevos.idDescenso + '.');
      return { ok: true, idAscenso: idsNuevos.idAscenso, idDescenso: idsNuevos.idDescenso };
    }

    // Fallback: la hoja no está disponible, se escribe en el CSV ----- Ver docblock de la función para el criterio completo. Backup_CR_Lista.csv debe existir de antes (ya sincronizado al menos una vez) -- si no, no hay encabezado de… [→ Contexto_Base_Web.md §37B347]
    var csvExistenteCrear = _loadCSVFromDrive('Backup_CR_Lista.csv');
    if (!csvExistenteCrear) {
      return { ok: false, error: 'La hoja CR_Lista no existe y tampoco hay un respaldo Backup_CR_Lista.csv del cual partir.' };
    }
    var parseadoCrear   = _parseCSV(csvExistenteCrear);
    var headerCrear      = (parseadoCrear && parseadoCrear[0]) || [];
    var filasCsvCrear     = (parseadoCrear && parseadoCrear.length > 1) ? parseadoCrear.slice(1) : [];

    var numFilaCsv = filasCsvCrear.length + 1; // mismo criterio que filaBaseSheet-3 de arriba, pero sobre las filas del CSV
    filaAscenso[CR.NUM - 1]  = numFilaCsv;
    filaDescenso[CR.NUM - 1] = numFilaCsv + 1;
    // Fecha se guarda como texto canónico en el CSV (nunca como objeto Date) -- mismo criterio que _extraerValoresConLinksReales() al sincronizar desde la hoja, así importarCRListaDesdeCSV()/ _webCRListaListar() la pueden reconstruir… [→ Contexto_Base_Web.md §37B348]
    filaAscenso[CR.FECHA - 1]  = _formatFechaCanonica(fecha);
    filaDescenso[CR.FECHA - 1] = _formatFechaCanonica(fecha);
    // Hora: mismo criterio que Fecha justo arriba -- se guarda como texto canónico "HH:mm:ss" (ver _formatHoraCanonica(), 26_Torneos_Core.gs) en vez del objeto Date que armó _construirFilaCRLista(), para que _getFilaCRListaPorId() la… [→ Contexto_Base_Web.md §37B349]
    filaAscenso[CR.HORA - 1]  = _formatHoraCanonica(filaAscenso[CR.HORA - 1]);
    filaDescenso[CR.HORA - 1] = _formatHoraCanonica(filaDescenso[CR.HORA - 1]);

    filasCsvCrear.push(filaAscenso, filaDescenso);
    _saveCSVToDrive('Backup_CR_Lista.csv', _encodeCSV([headerCrear].concat(filasCsvCrear)));

    Logger.log('[CR_Lista] Hoja no disponible -- par nuevo ' + idsNuevos.idAscenso + ' / ' + idsNuevos.idDescenso +
               ' guardado directo en Backup_CR_Lista.csv (se restaura a la hoja con importarCRListaDesdeCSV() cuando vuelva a estar disponible).');
    return { ok: true, idAscenso: idsNuevos.idAscenso, idDescenso: idsNuevos.idDescenso };
  }

  // MODO EDITAR: par existente ----- _getParCRListaPorId() (justo abajo) YA localiza el par aunque la hoja no esté disponible (fallback a Backup_CR_Lista.csv, ver su docblock en 26_Torneos_Core.gs). GUARDAR el cambio ahora también… [→ Contexto_Base_Web.md §37B350]
  var par = _getParCRListaPorId(idExistente);
  if (!par.ascenso && !par.descenso) {
    return { ok: false, error: 'No encontré el par de CR_Lista con ID ' + idExistente + '.' };
  }

  var idAscensoPar  = par.ascenso  ? par.ascenso.idFila  : idExistente.replace(/^D_/, 'A_');
  var idDescensoPar = par.descenso ? par.descenso.idFila : idExistente.replace(/^A_/, 'D_');

  if (sh) {
    // ----- Camino normal: la hoja está disponible -----
    var lastRow = sh.getLastRow();
    if (lastRow < 4) return { ok: false, error: 'CR_Lista está vacía, no hay nada que editar.' };
    var todosDatos = sh.getRange(4, 1, lastRow - 3, CR_TOTAL_COLS).getValues();

    var filaFisicaAscenso = -1, filaFisicaDescenso = -1, temporadaExistente = null;
    for (var i = 0; i < todosDatos.length; i++) {
      var idFila = String(todosDatos[i][CR.ID - 1] || '').trim();
      if (idFila === idAscensoPar)  { filaFisicaAscenso  = i + 4; temporadaExistente = todosDatos[i][CR.TEMPORADA - 1]; }
      if (idFila === idDescensoPar) { filaFisicaDescenso = i + 4; temporadaExistente = todosDatos[i][CR.TEMPORADA - 1]; }
    }

    var comunesEdit = {
      fecha: fecha,
      hora: datos.hora || '',
      semanas: semanas,
      temporada: temporadaExistente !== null ? temporadaExistente : _calcularTemporadaParaFecha(fecha),
      organizador: organizadorInfo ? organizadorInfo.nombre : nomMultiElegido,
      tagOrg: organizadorInfo ? organizadorInfo.tag : '',
      clan: organizadorInfo ? organizadorInfo.clan : '',
      clanTag: organizadorInfo ? organizadorInfo.clanTag : '',
      comentario: comentarioComun
    };

    if (filaFisicaAscenso > 0) {
      var filaAscensoEdit = _construirFilaCRLista(comunesEdit, 'Ascenso', idAscensoPar, datos.ascenso);
      filaAscensoEdit[CR.NUM - 1] = sh.getRange(filaFisicaAscenso, CR.NUM).getValue(); // N° no se toca
      sh.getRange(filaFisicaAscenso, 1, 1, CR_TOTAL_COLS).setValues([filaAscensoEdit]);
      _setDateCell(sh, filaFisicaAscenso, CR.FECHA, fecha, 'dd/MM/yyyy');
      _trySetFmt(sh, filaFisicaAscenso, CR.HORA, 'h:mm:ss AM/PM'); // ver docblock de _horaStringADate()
    }
    if (filaFisicaDescenso > 0) {
      var filaDescensoEdit = _construirFilaCRLista(comunesEdit, 'Descenso', idDescensoPar, datos.descenso);
      filaDescensoEdit[CR.NUM - 1] = sh.getRange(filaFisicaDescenso, CR.NUM).getValue();
      sh.getRange(filaFisicaDescenso, 1, 1, CR_TOTAL_COLS).setValues([filaDescensoEdit]);
      _setDateCell(sh, filaFisicaDescenso, CR.FECHA, fecha, 'dd/MM/yyyy');
      _trySetFmt(sh, filaFisicaDescenso, CR.HORA, 'h:mm:ss AM/PM');
    }

    // NUEVO (16-sep-2026, pedido del usuario): la Fecha pudo haber cambiado en esta edición -- se reordena la hoja por si esta corrida ahora corresponde en otra posición (ver _reordenarCRListaPorFecha(), 26_Torneos_Core.gs). [→ Contexto_Base_Web.md §37B351]
    _reordenarCRListaPorFecha(ss);

    Logger.log('[CR_Lista] Par ' + idAscensoPar + ' / ' + idDescensoPar + ' editado.');
    return { ok: true, idAscenso: idAscensoPar, idDescenso: idDescensoPar };
  }

  // Fallback: la hoja no está disponible, se edita directo en el CSV ----- Mismo criterio que el fallback del MODO CREAR (más arriba): Backup_CR_Lista.csv debe existir de antes (ya sincronizado al menos una vez) -- si no, no hay… [→ Contexto_Base_Web.md §37B352]
  var csvExistenteEditar = _loadCSVFromDrive('Backup_CR_Lista.csv');
  if (!csvExistenteEditar) {
    return { ok: false, error: 'La hoja CR_Lista no existe y tampoco hay un respaldo Backup_CR_Lista.csv del cual partir.' };
  }
  var parseadoEditar = _parseCSV(csvExistenteEditar);
  var headerEditar  = (parseadoEditar && parseadoEditar[0]) || [];
  var filasCsvEditar = (parseadoEditar && parseadoEditar.length > 1) ? parseadoEditar.slice(1) : [];

  var idxAscensoCsv = -1, idxDescensoCsv = -1, temporadaExistenteCsv = null;
  for (var j = 0; j < filasCsvEditar.length; j++) {
    var idFilaCsv = String(filasCsvEditar[j][CR.ID - 1] || '').trim();
    if (idFilaCsv === idAscensoPar)  { idxAscensoCsv  = j; temporadaExistenteCsv = filasCsvEditar[j][CR.TEMPORADA - 1]; }
    if (idFilaCsv === idDescensoPar) { idxDescensoCsv = j; temporadaExistenteCsv = filasCsvEditar[j][CR.TEMPORADA - 1]; }
  }
  if (idxAscensoCsv < 0 && idxDescensoCsv < 0) {
    return { ok: false, error: 'No encontré el par de CR_Lista con ID ' + idExistente + ' en el respaldo Backup_CR_Lista.csv.' };
  }

  var comunesEditCsv = {
    fecha: fecha,
    hora: datos.hora || '',
    semanas: semanas,
    temporada: (temporadaExistenteCsv !== null && temporadaExistenteCsv !== undefined && temporadaExistenteCsv !== '')
      ? Number(temporadaExistenteCsv) : _calcularTemporadaParaFecha(fecha),
    organizador: organizadorInfo ? organizadorInfo.nombre : nomMultiElegido,
    tagOrg: organizadorInfo ? organizadorInfo.tag : '',
    clan: organizadorInfo ? organizadorInfo.clan : '',
    clanTag: organizadorInfo ? organizadorInfo.clanTag : '',
    comentario: comentarioComun
  };

  if (idxAscensoCsv >= 0) {
    var filaAscensoEditCsv = _construirFilaCRLista(comunesEditCsv, 'Ascenso', idAscensoPar, datos.ascenso);
    filaAscensoEditCsv[CR.NUM - 1]   = filasCsvEditar[idxAscensoCsv][CR.NUM - 1]; // N° no se toca
    filaAscensoEditCsv[CR.FECHA - 1] = _formatFechaCanonica(fecha); // texto canónico, igual que MODO CREAR
    filaAscensoEditCsv[CR.HORA - 1]  = _formatHoraCanonica(filaAscensoEditCsv[CR.HORA - 1]); // idem, ver MODO CREAR
    filasCsvEditar[idxAscensoCsv] = filaAscensoEditCsv;
  }
  if (idxDescensoCsv >= 0) {
    var filaDescensoEditCsv = _construirFilaCRLista(comunesEditCsv, 'Descenso', idDescensoPar, datos.descenso);
    filaDescensoEditCsv[CR.NUM - 1]   = filasCsvEditar[idxDescensoCsv][CR.NUM - 1];
    filaDescensoEditCsv[CR.FECHA - 1] = _formatFechaCanonica(fecha);
    filaDescensoEditCsv[CR.HORA - 1]  = _formatHoraCanonica(filaDescensoEditCsv[CR.HORA - 1]);
    filasCsvEditar[idxDescensoCsv] = filaDescensoEditCsv;
  }

  _saveCSVToDrive('Backup_CR_Lista.csv', _encodeCSV([headerEditar].concat(filasCsvEditar)));

  Logger.log('[CR_Lista] Hoja no disponible -- par ' + idAscensoPar + ' / ' + idDescensoPar +
             ' editado directo en Backup_CR_Lista.csv (se restaura a la hoja con importarCRListaDesdeCSV() cuando vuelva a estar disponible).');
  return { ok: true, idAscenso: idAscensoPar, idDescenso: idDescensoPar };
}

// ----- Guerra en vivo (público) y calentamiento del caché -----

// _webGuerraEnVivo(): FIX (30-ago-2026, pedido usuario — revisión de seguridad): endpoint PÚBLICO (gateado con WEB_MEMBER_TOKEN, ver doGet() en 38_Web_Endpoints.gs) para que guerra.html deje de depender de DASHBOARD_TOKEN — ese token está pensado para… [→ Contexto_Base_Web.md §37B353]
function _webGuerraEnVivo(opciones) {
  // CAMBIO (28-sep-2026, Fase 5b tanda C, decisión del usuario): nomMulti y prestamo de cada pendiente son solo para admins. La caché grande (WEB_GUERRA_VIVO_KEY) es UNA sola para todos y la llena también el bot… [→ Contexto_Base_Web.md §37B354]
  var completa = _webGuerraEnVivoCompleta_();
  if (opciones && opciones.esAdmin === true) return completa;
  return _webGuerraQuitarCamposAdmin_(completa);
}

// _webGuerraQuitarCamposAdmin_(): NUEVO (08-oct-2026): el recorte de nomMulti/prestamo que antes estaba dentro de _webGuerraEnVivo(), sacado a una función para que _publicarGuerraEstatico_() (39_Publicar_Guerra.gs) use EXACTAMENTE el mismo recorte. No cambia… [→ Contexto_Base_Web.md §37B355]
function _webGuerraQuitarCamposAdmin_(completa) {
  var copia = {};
  Object.keys(completa || {}).forEach(function (k) { copia[k] = completa[k]; });
  copia.pendientes = ((completa && completa.pendientes) || []).map(function (p) {
    var limpio = {};
    Object.keys(p).forEach(function (k) {
      if (k !== 'nomMulti' && k !== 'prestamo') limpio[k] = p[k];
    });
    return limpio;
  });
  return copia;
}

// _webGuerraEnVivoCompleta_(): Cuerpo original de _webGuerraEnVivo() (caché compartida + anti-estampida + _getDatosDashboard()), sin ningún recorte por rol. Solo la llama _webGuerraEnVivo(), que decide qué campos ve cada quien. Separada el 28-sep-2026 (Fase 5b… [→ Contexto_Base_Web.md §37B356]
function _webGuerraEnVivoCompleta_() {
  // 19-sep-2026 (pedido del usuario -- webGuerraEnVivo seguía lento): la salida completa se comparte entre TODOS los visitantes durante WEB_GUERRA_VIVO_TTL_SEG segundos. Antes cada visita (y cada auto-refresco de guerra.html) volvía… [→ Contexto_Base_Web.md §37B357]
  var t0Vivo = Date.now();
  var hit = _webCacheGrandeLeer_(WEB_GUERRA_VIVO_KEY);
  if (hit) {
    _diagGuerraVivo_('[WebGuerraEnVivo] caché HIT en ' + (Date.now() - t0Vivo) + 'ms');
    return hit;
  }

  var cache = CacheService.getScriptCache();
  var claveCalc = WEB_GUERRA_VIVO_KEY + '_calc';

  // Anti-estampida sin usar LockService: el bloqueo de script lo usan los procesos que escriben las hojas (runAll, sincronizaciones...) y no debe quedar retenido ~30 s por una simple lectura. Si otro visitante ya está recalculando… [→ Contexto_Base_Web.md §37B358]
  try {
    if (cache.get(claveCalc)) {
      _diagGuerraVivo_('[WebGuerraEnVivo] otro visitante está calculando; se espera su resultado');
      // 19-sep-2026 (registro real): el cálculo tarda 25-31 s y el tope anterior (12 x 2 s = 24 s) hacía que el segundo visitante se rindiera justo antes de que el primero terminara, y recalculara otros ~28 s (53 s en total). Ahora se… [→ Contexto_Base_Web.md §37B359]
      for (var i = 0; i < 60; i++) {
        Utilities.sleep(1000);
        hit = _webCacheGrandeLeer_(WEB_GUERRA_VIVO_KEY);
        if (hit) {
          _diagGuerraVivo_('[WebGuerraEnVivo] caché HIT tras esperar ' + (Date.now() - t0Vivo) + 'ms');
          return hit;
        }
        if (!cache.get(claveCalc)) break;
      }
    }
    cache.put(claveCalc, '1', 90); // 19-sep-2026: 60 -> 90 s, el cálculo real ronda los 30 s y puede alargarse con carga
  } catch (e) {
    // Caché no disponible: se sigue calculando sin coordinación.
  }

  try {
    _diagGuerraVivo_('[WebGuerraEnVivo] caché MISS, se calcula (esperó ' + (Date.now() - t0Vivo) + 'ms antes de calcular)');
    var datos = _getDatosDashboard();
    _webCacheGrandeGuardar_(WEB_GUERRA_VIVO_KEY, datos, WEB_GUERRA_VIVO_TTL_SEG);
    _diagGuerraVivo_('[WebGuerraEnVivo] listo, total desde que entró la petición=' + (Date.now() - t0Vivo) + 'ms');
    return datos;
  } finally {
    try { cache.remove(claveCalc); } catch (e2) { /* nada que hacer */ }
  }
}

// PF311 parte A: ¿queda tiempo para otra publicación a GitHub (15 a 35 s cada una en el registro del 24 al 31-oct)? Sin límite (limiteMs vacío) siempre devuelve true, como antes.
function _calentarHayTiempoParaPublicar_(limiteMs, nombre) {
  if (!limiteMs) return true;
  var quedaMs = limiteMs - Date.now();
  if (quedaMs > 40000) return true;
  CALENTAR_OMITIO_PUBLICACION_ = true;
  _diagGuerraVivo_('[Publicaciones] Se omite ' + nombre + ': quedan ' + Math.max(0, Math.round(quedaMs / 1000)) + ' s antes del límite de la ejecución. Se publica en la continuación.');
  return false;
}

// PF537 (20-nov-2026): `soloGuerra` en true calcula el Dashboard, calienta el caché y publica solo guerra.json; roster.json, home.json y torneos.json los publica cada uno su propio paso de la cadena RUNGUERRA (_runGuerraPasoPublicar_(), 00_Main.gs). Sin ese tercer argumento hace lo de siempre (cuatro publicaciones). [→ Contexto_Base_Web.md §PF537]
function _calentarCacheGuerraEnVivo_(ttlSeg, limiteMs, soloGuerra) {
  var t0 = Date.now();
  CALENTAR_OMITIO_PUBLICACION_ = false;
  PUBLICAR_CON_AVANCE_ = false;
  var ttl = Number(ttlSeg) || WEB_GUERRA_VIVO_TTL_SEG;
  var cache = CacheService.getScriptCache();
  var claveCalc = WEB_GUERRA_VIVO_KEY + '_calc';
  try { cache.put(claveCalc, '1', 90); } catch (e0) { /* sin coordinación: se calienta igual */ }
  try {
    var datos = (soloGuerra === true && limiteMs) ? _getDatosDashboard({ etapas: true, limiteMs: limiteMs }) : _getDatosDashboard(); // §PF674: solo el paso 8 de la cadena guarda etapas
    if (datos === null) { // §PF674: no cupo; las etapas hechas quedaron guardadas
      CALENTAR_OMITIO_PUBLICACION_ = true;
      PUBLICAR_CON_AVANCE_ = true;
      _diagGuerraVivo_('[WebGuerraEnVivo] el Dashboard no cabe en esta tanda (' + (Date.now() - t0) + 'ms): se guardaron las etapas hechas y sigue en la próxima. No se publica guerra.json todavía.');
      return false;
    }
    _diagGuerraVivo_('[WebGuerraEnVivo] datos del dashboard calculados en ' + (Date.now() - t0) + 'ms');
    var ok = _webCacheGrandeGuardar_(WEB_GUERRA_VIVO_KEY, datos, ttl);
    if (_calentarHayTiempoParaPublicar_(limiteMs, 'guerra.json')) try { _publicarGuerraEstatico_(datos); } catch (ePub) { _diagGuerraVivo_('[GuerraEstatico] error inesperado (no afecta al bot): ' + ePub); } // NUEVO 08-oct-2026: copia pública en GitHub, ver 39_Publicar_Guerra.gs
    if (soloGuerra === true) {
      _diagGuerraVivo_('[WebGuerraEnVivo] caché CALENTADA por el bot (solo guerra.json) en ' + (Date.now() - t0) + 'ms, TTL ' + ttl + ' s' + (ok ? '' : ' (NO se pudo guardar)'));
      return ok;
    }
    if (_calentarHayTiempoParaPublicar_(limiteMs, 'roster.json')) try { _publicarRosterEstatico_(); } catch (eRos) { _diagGuerraVivo_('[RosterEstatico] error inesperado (no afecta al bot): ' + eRos); }
    if (_calentarHayTiempoParaPublicar_(limiteMs, 'home.json')) try { _publicarHomeEstatico_(); } catch (eHome) { _diagGuerraVivo_('[HomeEstatico] error inesperado (no afecta al bot): ' + eHome); }
    if (_calentarHayTiempoParaPublicar_(limiteMs, 'torneos.json')) try { _publicarTorneosEstatico_(); } catch (eTor) { _diagGuerraVivo_('[TorneosEstatico] error inesperado (no afecta al bot): ' + eTor); }
    _diagGuerraVivo_('[WebGuerraEnVivo] caché CALENTADA por el bot en ' + (Date.now() - t0) + 'ms, TTL ' + ttl + ' s' + (ok ? '' : ' (NO se pudo guardar)'));
    return ok;
  } finally {
    try { cache.remove(claveCalc); } catch (e1) { /* nada que hacer */ }
  }
}
