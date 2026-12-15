// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 31-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Pruebas de los endpoints (contactos y dashboard)
//    - Diagnóstico de la guerra en vivo
//  Parte 2 — Funciones que no se corren a mano
//    - Puntos de entrada del Web App (doGet y doPost) y límite de peticiones
//    - Contactos (JSON protegido por token)
//    - Dashboard de administradores: HTML y armado de los datos
//    - Dashboard de administradores: lectura de hojas, temporadas y semanas
//    - Diagnóstico de la guerra en vivo: ayudas
// Dentro de cada tema, en el orden en que se espera ejecutarlas. doGet y doPost los llama la web, no se corren a mano (deducción de Claude, a confirmar).
// Al reordenar no se cambió el código de ninguna función; las variables globales que estaban entre las funciones subieron a la zona de constantes y variables.

// ==============================================================================
// 38_Web_Endpoints.gs
// Routers web globales de Apps Script (doGet/doPost). Cada accion delega a la
// funcion de su dominio; este archivo solo enruta + implementa dashboard y contactos, que no
// tenian un dominio propio.
// ==============================================================================

// AVISOS ABIERTOS (28-sep-2026, Fase 3): VERIFICAR en guerra.html el orden Líder/Colíderes/Veteranos/Miembros (Fase 3b, _ordenRango); PENDIENTE DE DEFINIR Fase 3a (cuentas sin ceros); PRUEBA PENDIENTE en Apps Script real de sesionVencida:true (_webMarcarSesionVencida, 03-oct-2026). [→ Contexto_Base_Web.md §38B001]


// ----- Variables y constantes -----

// Texto de cabecera de 09_API_ClashRoyale.gs que quedó pegado aquí: cache de API en Drive (carpetas, nombre de archivo T-/S-/P.I-, un archivo vigente por /players) y endpoint seguro de contactos (doGet). [→ Contexto_Base_Web.md §38B002]
// Token de seguridad del endpoint de contactos: vive en Script Properties vía _scriptToken() (B-35, 15-sep-2026); sin literal de respaldo en el código (19-sep-2026). [→ Contexto_Base_Web.md §38B003]
var CONTACTOS_TOKEN = _scriptToken('CONTACTOS_TOKEN');

// Token del dashboard de administradores (?dashboard=1): solo en Script Properties; el valor anterior se expuso en el repo (B-29), ya no hay literal; se rota editando la Property. [→ Contexto_Base_Web.md §38B004]
var DASHBOARD_TOKEN = _scriptToken('DASHBOARD_TOKEN');

// Token de corrección de guerra (Tampermonkey): GET ?accion=listaCorreccionGuerra, POST corregirGuerra; movido a Script Properties (B-35). [→ Contexto_Base_Web.md §38B005]
var CORRECCION_GUERRA_TOKEN = _scriptToken('CORRECCION_GUERRA_TOKEN');

// Rate limit básico de acciones web* (CacheService): tope GLOBAL por minuto, no por IP, porque Apps Script no expone la IP del cliente; WEB_MEMBER_TOKEN es visible en el JS del sitio (30-ago-2026). [→ Contexto_Base_Web.md §38B006]
var WEB_RATE_LIMIT_MAX_POR_MINUTO = 180; // FIX B-30 (18-sep-2026): tope subido de 90 a 180 por minuto. [→ Contexto_Base_Web.md §38B007]

// FIX B-30: contador aparte (tope 240/min) para pedidos con sessionToken de admin válido, para que el tráfico público no bloquee el panel. [→ Contexto_Base_Web.md §38B008]
var WEB_RATE_LIMIT_ADMIN_MAX_POR_MINUTO = 240;

// Rate limit específico del login de admin (webLogin, doPost): por Celular, no por IP, para frenar fuerza bruta dirigida (30-ago-2026). [→ Contexto_Base_Web.md §38B011]
var WEB_LOGIN_RATE_LIMIT_MAX = 5;          // intentos máximos por celular...

var WEB_LOGIN_RATE_LIMIT_VENTANA_SEG = 300; // ...en esta ventana (5 min)

// _DASH_MEMO / _getMinGClanMapsDash_(): 19-sep-2026, calcula _getMinGClanMaps() UNA vez por ejecución del dashboard (antes lo leía por cada temporada); fuera del dashboard llama directo. [→ Contexto_Base_Web.md §38B109]
var _DASH_MEMO = null;

// _DASH_T / _dashAcum_(etiqueta, desde): 19-sep-2026, suma ms y veces por etiqueta dentro de las etapas; se imprime como `detalle` en la línea [Dashboard]; solo mide. [→ Contexto_Base_Web.md §38B113]
var _DASH_T = null;
var _DASH_ETAPAS_ = null; // §PF674: solo en la cadena RUNGUERRA (paso 8): { limiteMs, ctxClave, hechas, reusadas }; null = el Dashboard se calcula entero, como siempre

// _diagGuerraVivo_(texto) / verDiagnosticoGuerraVivo(): 19-sep-2026, diagnóstico de webGuerraEnVivo por Logger.log, console.log y lista corta en CacheService (15 líneas, 6 h); 'caché HIT' no entra a la lista; la última línea [Dashboard] tiene clave propia; nunca lanza error; no cambia resultados. [→ Contexto_Base_Web.md §38B114]
var DIAG_GUERRA_VIVO_KEY      = 'diag_guerra_vivo_v1';

var DIAG_GUERRA_VIVO_DASH_KEY = 'diag_guerra_vivo_dash_v1';

// _MESES_ES_ / _MESES_ABREV_ES_ (FIX 09-sep-2026): nombres de mes en español fijos, índice 0-based, sin depender de Intl (evita el punto final de 'sept.'). [→ Contexto_Base_Web.md §38B145]
var _MESES_ES_ = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

var _MESES_ABREV_ES_ = ['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'];

// FIX (02-oct-2026): memo por ejecución { tagLimpio: nombre } leído del checkpoint de clanes.
var _NOMBRES_CLAN_CHECKPOINT = null;

// ===== PARTE 1 — Funciones que se corren a mano =====

// ----- Pruebas de los endpoints (contactos y dashboard) -----

// testContactosEndpoint(): prueba manual, imprime el JSON de contactos en el Logger. [→ Contexto_Base_Web.md §38B068]
function testContactosEndpoint() {
  var contactos = _generarJsonContactos();
  Logger.log('[Test] Total contactos: ' + contactos.length);
  Logger.log(JSON.stringify(contactos, null, 2));
}

// testDashboardEndpoint(): prueba manual de la generación del dashboard sin pasar por el Web App (descarta un despliegue desactualizado). [→ Contexto_Base_Web.md §38B069]
function testDashboardEndpoint() {
  var datos = _getDatosDashboard();
  Logger.log('[Test] Temporada ' + datos.ctx.temporada + ' | Semana ' + (datos.ctx.sectionIndex + 1) +
             ' | Día ' + datos.ctx.diaLetra + ' | esDiaGuerra: ' + datos.ctx.esDiaGuerra);
  Logger.log('[Test] Clanes con datos de guerra hoy: ' + Object.keys(datos.guerraPorClan).length);
  Logger.log('[Test] Pendientes de atacar: ' + datos.pendientes.length);
  Logger.log('[Test] Clanes en resumen de Directorio: ' + Object.keys(datos.resumenClanes).length);
  Logger.log('[Test] Miembros nuevos: ' + datos.nuevos.length);

  var html = _generarDashboardHtml();
  Logger.log('[Test] HTML generado OK (' + html.length + ' caracteres).');
}

// ----- Diagnóstico de la guerra en vivo -----

// testTamanioGuerraEnVivo(): NUEVO 08-oct-2026, diagnostico (solo Logger.log, no cambia resultados); mide cuanto tarda y cuanto pesa el JSON de webGuerraEnVivo, y cuanto aporta cada clave de primer nivel, para ver si el 404 del redirect 'echo' es por tamaño de respuesta.
function testTamanioGuerraEnVivo() {
  // 08-oct-2026: la pagina manda sessionToken (esAdmin puede ser true), asi que se mide tambien esa variante; la 2da pasada puede salir de cache.
  [false, true].forEach(function (admin) {
    Logger.log('[Tamaño] ===== esAdmin: ' + admin + ' =====');
    _testTamanioGuerraEnVivoUna_(admin);
  });
}

function verDiagnosticoGuerraVivo() {
  var cache = CacheService.getScriptCache();
  var dash = cache.get(DIAG_GUERRA_VIVO_DASH_KEY);
  var txt  = cache.get(DIAG_GUERRA_VIVO_KEY);
  var salida = [];
  try { salida.push(_avisarCuotaActivadores_()); } catch (eCuota) {} // §PF759 (H-001)
  if (dash) salida.push('Última medición [Dashboard]:\n' + dash);
  if (txt)  salida.push('Últimas líneas, sin "caché HIT" (la más reciente primero):\n' + txt);
  Logger.log(salida.length ? salida.join('\n\n')
                           : 'Sin registros todavía: abre guerra.html una vez (o espera a que venza la caché de 5 min) y vuelve a ejecutar esta función.');
}

// ===== PARTE 2 — Funciones que no se corren a mano =====

// ----- Puntos de entrada del Web App (doGet y doPost) y límite de peticiones -----

// Endpoint seguro de contactos (doGet sin ?dashboard): JSON con tag, nombre y teléfono de activos Terna con celular, protegido por CONTACTOS_TOKEN; lo consume admingrupoterna@gmail.com. [→ Contexto_Base_Web.md §38B015]
// doGet(e): handler GET del Web App; sin ?dashboard=1 devuelve contactos (CONTACTOS_TOKEN), con ?dashboard=1 el dashboard HTML (DASHBOARD_TOKEN). [→ Contexto_Base_Web.md §38B016]
function doGet(e) {
  // Verificación del webhook de WhatsApp (Meta hace este GET una vez): devuelve hub.challenge si hub.verify_token coincide con Script Properties. [→ Contexto_Base_Web.md §38B017]
  if (e && e.parameter && e.parameter['hub.mode'] === 'subscribe') {
    var verifyToken = PropertiesService.getScriptProperties().getProperty('WHATSAPP_VERIFY_TOKEN');
    // §PF653 punto 1: además del verify_token, si hay WHATSAPP_WEBHOOK_SECRET la URL del callback debe traer ?k=<secreto>; sin verify_token configurado nunca se acepta.
    if (verifyToken && _igualConstante_(e.parameter['hub.verify_token'], verifyToken) && _whatsappSecretoValido_(e)) {
      return ContentService.createTextOutput(e.parameter['hub.challenge']);
    }
    return ContentService.createTextOutput('Verify token incorrecto');
  }

  // Modo ?dashboard=json (24-ago-2026): mismo token y fuente que el dashboard HTML pero devuelve JSON crudo; se resuelve antes del modo HTML. [→ Contexto_Base_Web.md §38B018]
  if (e && e.parameter && e.parameter.dashboard === 'json') {
    if (!_igualConstante_(e.parameter.token, DASHBOARD_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_getDatosDashboard()))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  if (e && e.parameter && e.parameter.dashboard) {
    if (!_igualConstante_(e.parameter.token, DASHBOARD_TOKEN)) {
      return HtmlService.createHtmlOutput('<p style="font-family:sans-serif;padding:24px">🔒 No autorizado.</p>');
    }
    try {
      return HtmlService.createHtmlOutput(_generarDashboardHtml())
        .setTitle('Dashboard - Familia Terna')
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
    } catch (err) {
      Logger.log('[Web] Error interno generando el dashboard: ' + err.toString());
      return HtmlService.createHtmlOutput('<p style="font-family:sans-serif;padding:24px">⚠️ Ocurrió un error generando el dashboard. Revisa los logs del proyecto para el detalle.</p>');
    }
  }

  // Endpoint de corrección de guerra (Tampermonkey, 18_CorreccionGuerra.gs): va antes del token de contactos porque usa CORRECCION_GUERRA_TOKEN. [→ Contexto_Base_Web.md §38B019]
  if (e && e.parameter && e.parameter.accion === 'listaCorreccionGuerra') {
    if (!_igualConstante_(_tokenPeticion_(e), CORRECCION_GUERRA_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_obtenerListaCorreccionGuerra({ soloClanes: e.parameter.modo === 'clanes' }))) // PF041: modo=clanes lo usa Verificar semana en curso [→ Contexto_Base_Web.md §PF041]
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
 // Endpoint de candidatos "Nuevos" (Tampermonkey) — ver 14_Nuevos_RoyaleAPI.gs.
  // Mismo patrón que listaCorreccionGuerra, con su propio token.
  if (e && e.parameter && e.parameter.accion === 'listaNuevosRoyaleAPI') {
    if (!_igualConstante_(_tokenPeticion_(e), NUEVOS_ROYALEAPI_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_obtenerListaCandidatosNuevos()))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // Portal web público (37_Web_API.gs), acciones GET web*: se resuelven antes del token de contactos; un solo chequeo de rate limit aquí arriba, con bucket aparte si hay sessionToken de admin válido (FIX B-30). [→ Contexto_Base_Web.md §38B020]
  if (e && e.parameter && typeof e.parameter.accion === 'string' && e.parameter.accion.indexOf('web') === 0) {
    var esAdminValidoGet = !!(e.parameter.sessionToken && _webAuthValidar(e.parameter.sessionToken));
    if (_webRateLimitExcedido(esAdminValidoGet)) return _webRespuesta429();
    if (esAdminValidoGet) _accesosRegistrarActividad_(e.parameter.sessionToken); // §PF602: «última actividad» del administrador, limitada a una escritura cada 2 min por sesión
  }
  if (e && e.parameter && e.parameter.accion === 'webRoster') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webRoster()))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 0 (24-ago-2026): webClanInfo, info real de los 4 clanes Terna (_webClanInfo). [→ Contexto_Base_Web.md §38B021]
  if (e && e.parameter && e.parameter.accion === 'webClanInfo') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webClanInfo()))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX 30-ago-2026 (seguridad): webGuerraEnVivo, endpoint público de guerra.html con WEB_MEMBER_TOKEN para dejar de usar DASHBOARD_TOKEN; misma fuente _getDatosDashboard(). CORRECCIÓN 28-sep-2026: sessionToken opcional; sin sesión admin los pendientes salen sin nomMulti ni prestamo. [→ Contexto_Base_Web.md §38B022]
  if (e && e.parameter && e.parameter.accion === 'webGuerraEnVivo') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida(_webGuerraEnVivo({ esAdmin: _webAuthValidar(e.parameter.sessionToken) }), e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // webGuerraPendientes (NUEVO 08-oct-2026): solo la lista de pendientes, para que guerra.html lea lo demás del archivo estático (GitHub) y un admin con sesión complete nomMulti/prestamo sin bajar los ~920 KB de webGuerraEnVivo. Mismo token público; sin sesión admin válida sale la versión de visitante.
  if (e && e.parameter && e.parameter.accion === 'webGuerraPendientes') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      var resPend = _webGuerraEnVivo({ esAdmin: _webAuthValidar(e.parameter.sessionToken) });
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida({ pendientes: (resPend && resPend.pendientes) || [] }, e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // webPronosticoGuerra (19-sep-2026): techo de fame de cada clan con los mazos que le quedan (21_Pronostico_Guerra.gs); mismo token público que webGuerraEnVivo. [→ Contexto_Base_Web.md §38B023]
  if (e && e.parameter && e.parameter.accion === 'webPronosticoGuerra') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webPronosticoGuerra()))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // CAMBIO 28-sep-2026 (Fase 5b A): webPerfil acepta sessionToken opcional; con sesión válida una cuenta de Inactivos sale 'Inactivo', si no 'Sin registro con nosotros'. [→ Contexto_Base_Web.md §38B024]
  if (e && e.parameter && e.parameter.accion === 'webPerfil') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida(_webPerfilJugador(e.parameter.tag, { esAdmin: _webAuthValidar(e.parameter.sessionToken) }), e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 1 (24-ago-2026): webTorneos, listado y ganadores del más reciente. CAMBIO 28-sep-2026 (Fase 5b D, A9): se pasa {esAdmin} para decidir si el Tag de un participante oculto sale real o null. [→ Contexto_Base_Web.md §38B025]
  if (e && e.parameter && e.parameter.accion === 'webTorneos') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida(_webTorneos({ esAdmin: _webAuthValidar(e.parameter.sessionToken) }), e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 9 (30-ago-2026): webHistorialTorneos, top 3 de cada torneo (salón de la fama); mismo {esAdmin} que webTorneos (Fase 5b D, A9). [→ Contexto_Base_Web.md §38B026]
  if (e && e.parameter && e.parameter.accion === 'webHistorialTorneos') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida(_webHistorialTorneos({ esAdmin: _webAuthValidar(e.parameter.sessionToken) }), e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 10 (30-ago-2026): webRankings, top 10 de donadores/racha/torneos/victorias (_webRankings). [→ Contexto_Base_Web.md §38B027]
  if (e && e.parameter && e.parameter.accion === 'webRankings') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webRankings()))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 10 (30-ago-2026): webAniversarios, aniversarios en la Familia (_webAniversarios). [→ Contexto_Base_Web.md §38B028]
  if (e && e.parameter && e.parameter.accion === 'webAniversarios') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAniversarios()))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 10 (30-ago-2026): webCompararJugadores (tag1/tag2); sessionToken opcional desde el 28-sep-2026 (Fase 5b A). [→ Contexto_Base_Web.md §38B029]
  if (e && e.parameter && e.parameter.accion === 'webCompararJugadores') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida(_webCompararJugadores(e.parameter.tag1, e.parameter.tag2, { esAdmin: _webAuthValidar(e.parameter.sessionToken) }), e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 25 (02-sep-2026): webHistorialGuerraComparador, historial diario de Ataques y Fame de los dos Tags; sessionToken opcional (Fase 5b A3), sin sesión admin el lado inactivo sale vacío; `antes` opcional pide el bloque de días anterior (§PF612). [→ Contexto_Base_Web.md §38B030]
  if (e && e.parameter && e.parameter.accion === 'webHistorialGuerraComparador') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida(_webHistorialGuerraComparador(e.parameter.tag1, e.parameter.tag2, { esAdmin: _webAuthValidar(e.parameter.sessionToken), antes: e.parameter.antes }), e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 13 (07-sep-2026): webGuerraLog, histórico Temporada→Semana→Rank/Boat/Trophy desde Guerra_Logs (fallback Backup_Guerra_Logs.csv, FIX 15-sep-2026); tag opcional, uno no Terna devuelve clanes:[] (_webGuerraLog, 17_GuerraSheet.gs). [→ Contexto_Base_Web.md §38B031]
  if (e && e.parameter && e.parameter.accion === 'webGuerraLog') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webGuerraLog(e.parameter.tag)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // webClanCopas (12-oct-2026): copas del clan por día desde Guerra_Logs, para la gráfica de clan.html; tag obligatorio y Terna (_webClanCopas). [→ Contexto_Base_Web.md §PF062]
  if (e && e.parameter && e.parameter.accion === 'webClanCopas') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webClanCopas(e.parameter.tag)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // webGuerraPuestosDia (19-sep-2026): puesto de cada clan Terna al cierre de cada día Jue-Dom de la última semana en Guerra_Logs; el día en curso queda en 0 y guerra.html lo toma de webPronosticoGuerra. [→ Contexto_Base_Web.md §38B032]
  if (e && e.parameter && e.parameter.accion === 'webGuerraPuestosDia') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webGuerraPuestosDia()))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 10 (30-ago-2026): webEstadisticasCartas, top 10 de cartas más usadas; depende de PLAYERS_API_ENABLED (puede devolver top10 vacío). [→ Contexto_Base_Web.md §38B033]
  if (e && e.parameter && e.parameter.accion === 'webEstadisticasCartas') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webEstadisticasCartas()))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 6 (28-ago-2026): webIngresosRecientes, reemplaza la sección Torneos de index.html; sessionToken opcional (Fase 5b B): sin sesión admin no salen esRivalTemporada ni clanRivalDetectado. [→ Contexto_Base_Web.md §38B034]
  if (e && e.parameter && e.parameter.accion === 'webIngresosRecientes') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida(_webIngresosRecientes({ esAdmin: _webAuthValidar(e.parameter.sessionToken) }), e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 8 (30-ago-2026): webAscensosRecientes, solo Ascensos (nunca Degradaciones ni cambios de cuentas Administradoras). [→ Contexto_Base_Web.md §38B035]
  if (e && e.parameter && e.parameter.accion === 'webAscensosRecientes') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAscensosRecientes()))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 7 (29-ago-2026): webTorneosJugador, torneos de un jugador (botón Ver Torneos); sessionToken opcional (Fase 5b A3), una cuenta inactiva sin sesión admin responde torneos:[]. [→ Contexto_Base_Web.md §38B036]
  if (e && e.parameter && e.parameter.accion === 'webTorneosJugador') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida(_webTorneosJugador(e.parameter.tag, { esAdmin: _webAuthValidar(e.parameter.sessionToken) }), e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 27-sep-2026: webCofresJugador, ciclo de cofres de un jugador. CAMBIO 29-sep-2026: lee el JSON de Drive (una descarga por Tag y por día, Lima), no la API en vivo; un no admin solo ve miembros activos; admin con panel de permisos puede mandar forzar=1 (AVISO A8, 37_Web_API.gs). [→ Contexto_Base_Web.md §38B037]
  if (e && e.parameter && e.parameter.accion === 'webCofresJugador') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida(_webCofresJugador(e.parameter.tag, _webOpcionesCofresBattlelog(e.parameter)), e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 27-sep-2026: webBattlelogJugador, batallas recientes de un jugador. El comentario original decía que llamaba en vivo a la API; desde el 29-sep-2026 lee el JSON de Drive igual que webCofresJugador (ver nota en el .md). [→ Contexto_Base_Web.md §38B038]
  if (e && e.parameter && e.parameter.accion === 'webBattlelogJugador') {
    if (!_igualConstante_(e.parameter.token, WEB_MEMBER_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMarcarSesionVencida(_webBattlelogJugador(e.parameter.tag, _webOpcionesCofresBattlelog(e.parameter)), e.parameter.sessionToken, esAdminValidoGet)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  if (e && e.parameter && e.parameter.accion === 'webAdminBuscarMiembro') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminBuscarMiembro(e.parameter.sessionToken, e.parameter.tag)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX 09-sep-2026: webAdminBuscarMiembroSugerencias (parámetro q), sugerencias por nombre/Nom_Multi/Tag; sesión validada dentro. [→ Contexto_Base_Web.md §38B039]
  if (e && e.parameter && e.parameter.accion === 'webAdminBuscarMiembroSugerencias') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminBuscarMiembroSugerencias(e.parameter.sessionToken, e.parameter.q)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 2 (04-sep-2026): webHistorialGuerraJugador, historial completo de guerra de un jugador, solo admin (20_HistorialGuerraJugador.gs); parámetro opcional limite (semanas más recientes), re-aplicado 19-sep-2026. [→ Contexto_Base_Web.md §38B040]
  if (e && e.parameter && e.parameter.accion === 'webHistorialGuerraJugador') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webHistorialGuerraJugador(e.parameter.sessionToken, e.parameter.tag, e.parameter.limite)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX 03-sep-2026 (punto 17): webMisCuentas, lista de cuentas del admin; sesión validada dentro de _webMisCuentas(). [→ Contexto_Base_Web.md §38B041]
  if (e && e.parameter && e.parameter.accion === 'webMisCuentas') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webMisCuentas(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 2 (24-ago-2026): webAdminCategorias, visor SOLO LECTURA del contenido por categoría (Menú/Mensajes se reconstruyen en cada corrida, no hay guardado). [→ Contexto_Base_Web.md §38B042]
  if (e && e.parameter && e.parameter.accion === 'webAdminCategorias') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminCategorias(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  if (e && e.parameter && e.parameter.accion === 'webAdminContenido') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminContenido(e.parameter.sessionToken, e.parameter.categoria, e.parameter.fresco === '1')))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX 05-sep-2026: webAportesInactivos, panel 'Aportes de Inactivos a la Guerra' de guerra.html; sesión validada dentro; a propósito NO va en _getDatosDashboard/webGuerraEnVivo porque quién es Inactivo es información de gestión interna. [→ Contexto_Base_Web.md §38B043]
  if (e && e.parameter && e.parameter.accion === 'webAportesInactivos') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAportesInactivos(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX 03-sep-2026: webAdminContenidoDocHtml, HTML del Doc para pintarlo en un <div> propio (el iframe /preview pagina con márgenes); SOLO LECTURA (_webAdminContenidoDocHtml, 37_Web_API.gs). [→ Contexto_Base_Web.md §38B044]
  if (e && e.parameter && e.parameter.accion === 'webAdminContenidoDocHtml') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminContenidoDocHtml(e.parameter.sessionToken, e.parameter.docId)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 3 (25-ago-2026): webAdminTorneosHoy, gestión de torneos desde el panel. FASE 24 (02-sep-2026): 'Ver ganadores' pasó a webAdminGanadoresTorneoDetalle (solo admin, con Tag). [→ Contexto_Base_Web.md §38B045]
  if (e && e.parameter && e.parameter.accion === 'webAdminTorneosHoy') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminTorneosHoy(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX 11-sep-2026: webAdminSemanasRecientes, selector de semanas con backend real (_webAdminSemanasRecientes). FIX 16-sep-2026: parámetro opcional todasSemanasVigente ('1' solo para el selector de CR_Lista). [→ Contexto_Base_Web.md §38B046]
  if (e && e.parameter && e.parameter.accion === 'webAdminSemanasRecientes') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminSemanasRecientes(e.parameter.sessionToken, e.parameter.todasSemanasVigente)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 07-oct-2026: webAdminSemanasDeTemporada, todas las semanas de una temporada con su rango de fechas (parámetro temporada), para el selector de CR_Lista. [→ Contexto_Base_Web.md §38B047]
  if (e && e.parameter && e.parameter.accion === 'webAdminSemanasDeTemporada') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminSemanasDeTemporada(e.parameter.sessionToken, e.parameter.temporada)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 12-sep-2026: webAdminRequisitosClanes, requisitos por clan del torneo más reciente de T_Lista para precargar admin.html. FIX 12-sep-2026: parámetro opcional id (caso Modificar). [→ Contexto_Base_Web.md §38B048]
  if (e && e.parameter && e.parameter.accion === 'webAdminRequisitosClanes') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminRequisitosClanes(e.parameter.sessionToken, e.parameter.id)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 16-sep-2026: webAdminUltimoRegistro (categoria 'Torneo'|'Sorteo'), precarga Organizador/Cuenta organizadora/Comentario del último registro; Cambio de Rango reutiliza webCRListaListar/webCRListaFilaPorId. [→ Contexto_Base_Web.md §38B049]
  if (e && e.parameter && e.parameter.accion === 'webAdminUltimoRegistro') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminUltimoRegistroTorneoOSorteo(e.parameter.sessionToken, e.parameter.categoria)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 12-sep-2026: webAdminClanesFamilia, los 4 clanes de la Familia para quitar CLANES_REQUISITOS hardcodeado de admin.html. [→ Contexto_Base_Web.md §38B050]
  if (e && e.parameter && e.parameter.accion === 'webAdminClanesFamilia') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminClanesFamilia(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 18-sep-2026: webAdminListaMiembrosClan, miembros ACTIVOS de un clan para 'Buscar en Directorio' de Registrar miembro nuevo; requiere esa Función. [→ Contexto_Base_Web.md §38B051]
  if (e && e.parameter && e.parameter.accion === 'webAdminListaMiembrosClan') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminListaMiembrosClan(e.parameter.sessionToken, e.parameter.clan)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 13-sep-2026: enrutamiento de webCRListaListar / webCRListaFilaPorId / webCRListaPropuestas (Cambio de Rango, Fase 7); las funciones existían pero doGet no las reconocía y fallaban en silencio. [→ Contexto_Base_Web.md §38B052]
  if (e && e.parameter && e.parameter.accion === 'webCRListaListar') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webCRListaListar(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  if (e && e.parameter && e.parameter.accion === 'webCRListaFilaPorId') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webCRListaFilaPorId(e.parameter.sessionToken, e.parameter.id)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  if (e && e.parameter && e.parameter.accion === 'webCRListaPropuestas') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webCRListaPropuestas(e.parameter.sessionToken, e.parameter.idAscenso, e.parameter.idDescenso)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 28-oct-2026 (PF286 punto 11 (c)): rama «verificar» de Cambio de Rango; solo lee Historial_A/D, por eso es GET. [→ Contexto_Base_Web.md §PF286]
  if (e && e.parameter && e.parameter.accion === 'webCRListaVerificar') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webCRListaVerificar(e.parameter.sessionToken, e.parameter.idAscenso)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 21-nov-2026 (PF286 punto 17 (a)): historial de cambios de rango de una cuenta para el modal de la tabla de propuestas; solo lee Historial_A/D, por eso es GET. [→ Contexto_Base_Web.md §PF286]
  if (e && e.parameter && e.parameter.accion === 'webCRHistorialJugador') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webCRHistorialJugador(e.parameter.sessionToken, e.parameter.tag)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 13-sep-2026: webAdminVigenteListar, parámetro categoria 'Torneo'|'Sorteo' en el query string. [→ Contexto_Base_Web.md §38B053]
  if (e && e.parameter && e.parameter.accion === 'webAdminVigenteListar') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminVigenteListar(e.parameter.sessionToken, e.parameter.categoria)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 12-sep-2026 (sección 5.4): webAdminRequisitosClanesSorteo, gemela de webAdminRequisitosClanes para Sorteos, con id opcional. [→ Contexto_Base_Web.md §38B054]
  if (e && e.parameter && e.parameter.accion === 'webAdminRequisitosClanesSorteo') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminRequisitosClanesSorteo(e.parameter.sessionToken, e.parameter.id)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 18-oct-2026 (PF105): webAdminBarcosAnterior, Barcos del registro anterior (Torneo, Sorteo, CR_Ascenso, CR_Descenso) para el valor inicial de «Ataques a barcos». [→ Contexto_Base_Web.md §PF105]
  if (e && e.parameter && e.parameter.accion === 'webAdminBarcosAnterior') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminBarcosAnterior(e.parameter.sessionToken, e.parameter.categoria, e.parameter.id)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 12-sep-2026 (sección 5.4): webAdminSorteosHoy, puebla el selector 'Modificar' del panel de Sorteos. [→ Contexto_Base_Web.md §38B055]
  if (e && e.parameter && e.parameter.accion === 'webAdminSorteosHoy') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminSorteosHoy(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 24 (02-sep-2026): webAdminGanadoresTorneoDetalle, ganadores del más reciente con Tag (solo admin) para descalificaciones y desempates. [→ Contexto_Base_Web.md §38B056]
  if (e && e.parameter && e.parameter.accion === 'webAdminGanadoresTorneoDetalle') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminGanadoresTorneoDetalle(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 4 (26-ago-2026): webAdminVerificarTag, Paso 1 del registro de miembro nuevo (verifica el Tag contra la API); GET porque no escribe. [→ Contexto_Base_Web.md §38B057]
  if (e && e.parameter && e.parameter.accion === 'webAdminVerificarTag') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminVerificarTag(e.parameter.sessionToken, e.parameter.tag)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 4: lista de Nom_Multi existentes para el <select> del Paso 2 del
  // registro — ver _webAdminNomMultisExistentes() en 37_Web_API.gs.
  if (e && e.parameter && e.parameter.accion === 'webAdminNomMultisExistentes') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminNomMultisExistentes(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX 05-sep-2026: webAdminNomMultisAdmins, Nom_Multi solo de ADMINS para '¿Quién organizó el torneo?'. [→ Contexto_Base_Web.md §38B058]
  if (e && e.parameter && e.parameter.accion === 'webAdminNomMultisAdmins') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminNomMultisAdmins(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX 12-sep-2026: webAdminCuentasDeNomMulti, cuentas de un Nom_Multi con Clan/ClanTag desde Directorio ('¿Con cuál cuenta organizó?'). [→ Contexto_Base_Web.md §38B059]
  if (e && e.parameter && e.parameter.accion === 'webAdminCuentasDeNomMulti') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminCuentasDeNomMulti(e.parameter.sessionToken, e.parameter.nomMulti)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 7 (29-ago-2026): webAdminCuentasInactivas, tarjeta de cuentas inactivas en Inicio/Clanes, solo con sesión de admin. [→ Contexto_Base_Web.md §38B060]
  if (e && e.parameter && e.parameter.accion === 'webAdminCuentasInactivas') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminCuentasInactivas(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 7 (29-ago-2026): webAdminOtrasCuentas, botón 'Ver otras cuentas' del perfil, solo admins. [→ Contexto_Base_Web.md §38B061]
  if (e && e.parameter && e.parameter.accion === 'webAdminOtrasCuentas') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminOtrasCuentas(e.parameter.sessionToken, e.parameter.tag)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 3 (plan de cambios web): webAdminParticipacionHoyGuerra, cuentas reservadas vs disponibles por clan Terna y un mismo Tag atacando en más de un clan; GET, sesión de admin. [→ Contexto_Base_Web.md §38B062]
  if (e && e.parameter && e.parameter.accion === 'webAdminParticipacionHoyGuerra') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminParticipacionHoyGuerra(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // 22-oct-2026 (pedido de la usuaria, ícono de WhatsApp en todas las tablas con 📈): webAdminTagsConWsp, lista de Tags con celular registrado (sin números); GET, sesión de admin. [→ Contexto_Base_Web.md §PF172]
  if (e && e.parameter && e.parameter.accion === 'webAdminTagsConWsp') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminTagsConWsp(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // §PF375: webAdminTagsClanesSospechosos (Tags con ⚠️: estuvieron en clanes vetados o rivales) y webAdminClanesSospechososJugador (semanas por clan, para el modal del ⚠️); GET, sesión de admin. [→ Contexto_Base_Web.md §PF375]
  if (e && e.parameter && e.parameter.accion === 'webAdminTagsClanesSospechosos') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminTagsClanesSospechosos(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  if (e && e.parameter && e.parameter.accion === 'webAdminClanesSospechososJugador') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminClanesSospechososJugador(e.parameter.sessionToken, e.parameter.tag)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 8 (30-ago-2026): webSorteoCalificados, autocompleta la Ruleta de Sorteo con los calificados según la fila más reciente de cada clan en S_Lista; GET, sesión de admin. [→ Contexto_Base_Web.md §38B063]
  if (e && e.parameter && e.parameter.accion === 'webSorteoCalificados') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webSorteoCalificados(e.parameter.sessionToken, e.parameter.idSorteo, e.parameter.soloInfo === '1')))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // §PF368: webAdminBuscarClan, ficha de un clan para «Buscar clan» de admin.html (una consulta a /clans más rivales y conflicto; 15_DeteccionInfiltrados.gs); GET, sesión de admin. [→ Contexto_Base_Web.md §PF368]
  if (e && e.parameter && e.parameter.accion === 'webAdminBuscarClan') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminBuscarClan(e.parameter.sessionToken, e.parameter.tag)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errClan) {
      Logger.log('[Web] Error interno: ' + errClan.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // §PF508: webAdminClanesExternos, lista de clanes externos, vetados y rivales con los jugadores nuestros que estuvieron ahí, para la tarjeta «Clanes externos» de admin.html (solo lee Drive; 15_DeteccionInfiltrados.gs); GET, sesión de admin. [→ Contexto_Base_Web.md §PF508]
  if (e && e.parameter && e.parameter.accion === 'webAdminClanesExternos') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminClanesExternos(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errCExt) {
      Logger.log('[Web] Error interno: ' + errCExt.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 6: webAdminBuscarInfiltrado, coincidencias de un Tag contra Directorio/Inactivos/Vetados, clanes rivales de la temporada y lista manual de conflicto (15_DeteccionInfiltrados.gs); GET, sesión de admin. [→ Contexto_Base_Web.md §38B064]
  if (e && e.parameter && e.parameter.accion === 'webAdminBuscarInfiltrado') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminBuscarInfiltrado(e.parameter.sessionToken, e.parameter.tag, e.parameter.soloClan)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  // FASE 7 Parte B (06-sep-2026): webAdminAscensosEditables, últimos registros de Historial_A/D con Autor y Comentario (24_Historial_Ascensos.gs); GET, sesión de admin. [→ Contexto_Base_Web.md §38B065]
  if (e && e.parameter && e.parameter.accion === 'webAdminAscensosEditables') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminAscensosEditables(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  // NUEVO 05-oct-2026 (Fase 9 e): webAdminNoticiasSemana, resumen de una semana (parámetro lunesIso); GET solo lectura, sesión de admin (40_Web_Noticias.gs). [→ Contexto_Base_Web.md §38B066]
  if (e && e.parameter && e.parameter.accion === 'webAdminNoticiasSemana') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminNoticiasSemana(e.parameter.sessionToken, e.parameter.lunesIso)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  // PANEL DE PERMISOS (19-sep-2026): webAdminMisPermisos (cualquier admin con sesión) y webPermisosListar (solo el Celular de la Script Property PANEL_PERMISOS_CELULAR); ambas GET. [→ Contexto_Base_Web.md §38B067]
  if (e && e.parameter && e.parameter.accion === 'webAdminMisPermisos') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminMisPermisos(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // PF700: faltas de guerra y permisos internos (GET; exige la función «Permisos y justificaciones»), ver 62_Justificaciones.gs.
  if (e && e.parameter && e.parameter.accion === 'webAdminFaltas') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminFaltas(e.parameter.sessionToken, e.parameter)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errFaltas) {
      Logger.log('[Web] Error interno: ' + errFaltas.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // §PF715: jugadores vigilados (GET; exige la función «Vetar»), ver 63_Jugadores_Vigilados.gs. Estaba por error dentro de doPost(): webLeer vuelve a llamar a doGet(), no la encontraba y respondía «No autorizado» a todos. [→ Contexto_Base_Web.md §PF715]
  if (e && e.parameter && e.parameter.accion === 'webAdminVigilados') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminVigilados(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errVig) {
      Logger.log('[Web] Error interno: ' + errVig.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  if (e && e.parameter && e.parameter.accion === 'webPermisosListar') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webPermisosListar(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  // §PF602 (30-nov-2026): registro de accesos de administradores. webAccesosListar (GET, solo el Celular del panel de permisos) y webAdminPing (GET, latido de la web para el estado «en línea»). Ver 61_Registro_Accesos.gs.
  if (e && e.parameter && e.parameter.accion === 'webAccesosListar') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAccesosListar(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  if (e && e.parameter && e.parameter.accion === 'webAdminPing') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminPing(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  // NUEVO (05-oct-2026): estado de la actualizacion manual de roster pedida desde la web. GET, SOLO LECTURA, requiere
  // sesion de admin con la Funcion 'Actualizar roster'. Ver _webAdminEstadoActualizacion() en 41_Web_ActualizarRoster.gs.
  if (e && e.parameter && e.parameter.accion === 'webAdminEstadoActualizacion') {
    try {
      return ContentService
        .createTextOutput(JSON.stringify(_webAdminEstadoActualizacion(e.parameter.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      Logger.log('[Web] Error interno: ' + err.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  // 1. Validar token
  if (!e || !e.parameter || !_igualConstante_(_tokenPeticion_(e), CONTACTOS_TOKEN)) {
    return ContentService
      .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  try {
    var contactos = _generarJsonContactos();
    return ContentService
      .createTextOutput(JSON.stringify(contactos, null, 2))
      .setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    Logger.log('[Web] Error interno: ' + err.toString());
    return ContentService
      .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// doPost(e): router POST del Web App (webhook de Cloud API de WhatsApp, acciones web* del portal y endpoints Tampermonkey); el envío real a graph.facebook.com necesita token y Phone Number ID. El bot hoy está inactivo (sin chip), código conservado. [→ Contexto_Base_Web.md §38B070]
function doPost(e) {
  // §PF630: entrada de doPost. Los 17 cortes de «corregirGuerra» del 30-nov y 2-dic no dejaban ninguna línea antes del primer paso; esta marca dice qué acción llegó (solo el nombre, recortado y sin el token) y cuánto lleva la ejecución.
  var accionMedPost_ = '';
  try { accionMedPost_ = String((e && e.parameter && e.parameter.accion) || 'sin acción').slice(0, 40).replace(/[^A-Za-z0-9_.-]/g, '_'); } catch (eAcMed) { accionMedPost_ = 'sin acción'; }
  _medidorMarca_('doPost: llega la petición «' + accionMedPost_ + '»');
  // §PF651: webLeer = lectura de admin por POST. El sessionToken viaja en el cuerpo y no en la URL del GET (la URL queda en historial, registros y cabeceras Referer). Va ANTES de la reenumeración (solo lee, así que no debe bloquearse con el 503) y antes del límite de peticiones de doPost: doGet() ya lo cuenta una vez, y contarlo aquí también lo contaría doble. Ver _webLeerPorPost_().
  if (e && e.parameter && e.parameter.accion === 'webLeer') {
    return _webLeerPorPost_(e);
  }
  // §PF652: varias lecturas de admin en una sola petición; va aquí por los mismos dos motivos que webLeer.
  if (e && e.parameter && e.parameter.accion === 'webLeerVarias') {
    return _webLeerVariasPorPost_(e);
  }
  // §PF653 punto 5 (paso 1): lecturas protegidas por token (lista de corrección de guerra, lista de nuevos y contactos) con el token en el cuerpo y no en la URL del GET. Mismo lugar y mismas razones que webLeer: solo lee. Ver _leerProtegidoPorPost_().
  if (e && e.parameter && e.parameter.accion === 'leerProtegido') {
    return _leerProtegidoPorPost_(e);
  }
  // PF260 (25-oct-2026): con una reenumeración de temporadas en curso, doPost no escribe nada (Tampermonkey, correcciones, administración web): grabaría con numeración mezclada. Login y logout siguen.
  var tMedRe_ = _medidorEmpieza_('doPost «' + accionMedPost_ + '»: comprobar si hay una reenumeración en curso'); // §PF630
  var reenumMedPost_ = _reenumeracionEnCurso_();
  _medidorTermina_('doPost «' + accionMedPost_ + '»: comprobar la reenumeración', tMedRe_, reenumMedPost_ ? 'en curso' : 'no hay');
  if (reenumMedPost_ && !(e && e.parameter && (e.parameter.accion === 'webLogin' || e.parameter.accion === 'webAuthLogout'))) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: 'Se están reenumerando las temporadas del sistema. Vuelve a intentarlo en unos minutos.', reenumeracion: true, code: 503 }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  // Portal web público (login, gestión de miembro; ver 37_Web_API.gs) se resuelve ANTES que los demás accion=. Rate limit de POST web* (30-ago-2026; FIX B-30, 18-sep-2026): se aplica antes de cualquier webXxx; el sessionToken viaja en el body JSON, se intenta parsear para contar en el bucket admin; si no es JSON (ej. webLogin) cuenta como público. [→ Contexto_Base_Web.md §38B071]
  if (e && e.parameter && typeof e.parameter.accion === 'string' && e.parameter.accion.indexOf('web') === 0) {
    var esAdminValidoPost = false;
    var tMedRl_ = _medidorEmpieza_('doPost «' + accionMedPost_ + '»: validar la sesión y registrar la actividad'); // §PF630
    try {
      var payloadRL = JSON.parse(e.postData.contents);
      esAdminValidoPost = !!(payloadRL && payloadRL.sessionToken && _webAuthValidar(payloadRL.sessionToken));
      if (esAdminValidoPost) _accesosRegistrarActividad_(payloadRL.sessionToken); // §PF602
    } catch (eRL) {
      esAdminValidoPost = false;
    }
    _medidorTermina_('doPost «' + accionMedPost_ + '»: validar la sesión', tMedRl_, esAdminValidoPost ? 'sesión válida' : 'sin sesión válida');
    tMedRl_ = _medidorEmpieza_('doPost «' + accionMedPost_ + '»: límite de peticiones');
    var excedidoMedPost_ = _webRateLimitExcedido(esAdminValidoPost);
    _medidorTermina_('doPost «' + accionMedPost_ + '»: límite de peticiones', tMedRl_, excedidoMedPost_ ? 'excedido' : 'dentro del límite');
    if (excedidoMedPost_) return _webRespuesta429();
  }
  if (e && e.parameter && e.parameter.accion === 'webLogin') {
    try {
      var payloadLogin = JSON.parse(e.postData.contents);
      // Rate limit específico de login (30-ago-2026): por Celular y no por IP, porque el tope global compartido igual permitía probar decenas de combinaciones por minuto; ver _webLoginRateLimitExcedido(). [→ Contexto_Base_Web.md §38B072]
      if (_webLoginRateLimitExcedido(payloadLogin && payloadLogin.celular)) {
        return _webRespuesta429Login();
      }
      // FASE 5 (26-ago-2026): el login manda Celular+Clave en vez de una única password; ver _webAuthLogin() en 37_Web_API.gs. [→ Contexto_Base_Web.md §38B073]
      var resultadoLogin = _webAuthLogin(payloadLogin && payloadLogin.celular, payloadLogin && payloadLogin.clave);
      if (resultadoLogin && resultadoLogin.ok) _webLoginRateLimitLimpiar_(payloadLogin && payloadLogin.celular); // §PF653 punto 4
      return ContentService
        .createTextOutput(JSON.stringify(resultadoLogin))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errLogin) {
      Logger.log('[Web] Error interno: ' + errLogin.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX B-27 (18-sep-2026): webAuthLogout; sessionToken en el body; no valida la sesión porque _webAuthLogout() responde ok:true aunque ya haya vencido (ver 37_Web_API.gs). [→ Contexto_Base_Web.md §38B074]
  if (e && e.parameter && e.parameter.accion === 'webAuthLogout') {
    try {
      var payloadLogout = JSON.parse(e.postData.contents);
      return ContentService
        .createTextOutput(JSON.stringify(_webAuthLogout(payloadLogout && payloadLogout.sessionToken)))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errLogout) {
      Logger.log('[Web] Error interno: ' + errLogout.toString());
      // Aunque falle el parseo del body, el cliente trata la sesión como cerrada. [→ Contexto_Base_Web.md §38B075]
      return ContentService
        .createTextOutput(JSON.stringify({ ok: true }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  if (e && e.parameter && e.parameter.accion === 'webAdminGuardarGestion') {
    try {
      var payloadGestion = JSON.parse(e.postData.contents);
      var resultadoGestion = _webAdminGuardarGestion(payloadGestion && payloadGestion.sessionToken, payloadGestion && payloadGestion.datos);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoGestion))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errGestion) {
      Logger.log('[Web] Error interno: ' + errGestion.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 4 (26-ago-2026): webAdminRegistrarNuevo, Paso 2 (guardar; el Tag ya se verificó en el Paso 1 con webAdminVerificarTag, GET); ver _webAdminRegistrarNuevo() en 37_Web_API.gs; sessionToken y datos en el body. [→ Contexto_Base_Web.md §38B076]
  if (e && e.parameter && e.parameter.accion === 'webAdminRegistrarNuevo') {
    try {
      var payloadRegNuevo = JSON.parse(e.postData.contents);
      var resultadoRegNuevo = _webAdminRegistrarNuevo(payloadRegNuevo && payloadRegNuevo.sessionToken, payloadRegNuevo && payloadRegNuevo.datos);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoRegNuevo))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errRegNuevo) {
      Logger.log('[Web] Error interno: ' + errRegNuevo.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // PF700: webAdminFaltasDecidir; datos = { items, decision, motivo } o { tag, sinCelular, motivo }, ver _webAdminFaltasDecidir() en 62_Justificaciones.gs.
  if (e && e.parameter && e.parameter.accion === 'webAdminFaltasDecidir') {
    try {
      var payloadFaltas = JSON.parse(e.postData.contents);
      var resultadoFaltas = _webConTurnoEscritura_(payloadFaltas && payloadFaltas.sessionToken, 'webAdminFaltasDecidir', function () { return _webAdminFaltasDecidir(payloadFaltas && payloadFaltas.sessionToken, payloadFaltas && payloadFaltas.datos); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoFaltas))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errDecidir) {
      Logger.log('[Web] Error interno: ' + errDecidir.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // §PF368: webAdminVetarClan; datos = { tag, motivo }; agrega el clan a la hoja Conflictos, ver _webAdminVetarClan() en 15_DeteccionInfiltrados.gs. [→ Contexto_Base_Web.md §PF368]
  if (e && e.parameter && e.parameter.accion === 'webAdminVetarClan') {
    try {
      var payloadVetarClan = JSON.parse(e.postData.contents);
      var resultadoVetarClan = _webConTurnoEscritura_(payloadVetarClan && payloadVetarClan.sessionToken, 'webAdminVetarClan', function () { return _webAdminVetarClan(payloadVetarClan && payloadVetarClan.sessionToken, payloadVetarClan && payloadVetarClan.datos); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoVetarClan))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errVetarClan) {
      Logger.log('[Web] Error interno: ' + errVetarClan.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // §PF711: jugadores vigilados (63_Jugadores_Vigilados.gs). Aquí solo van los POST (con turno de escritura): webAdminVigiladoAgregar y webAdminVigiladoActualizar; datos = { tag, motivo, avisar, vetar, razon } y { tag, accion, avisar, vetar, razon }. La lectura webAdminVigilados es GET y está en doGet() (§PF715). [→ Contexto_Base_Web.md §PF711]
  if (e && e.parameter && (e.parameter.accion === 'webAdminVigiladoAgregar' || e.parameter.accion === 'webAdminVigiladoActualizar')) {
    try {
      var payloadVig = JSON.parse(e.postData.contents);
      var accionVig = e.parameter.accion;
      var resultadoVig = _webConTurnoEscritura_(payloadVig && payloadVig.sessionToken, accionVig, function () {
        return accionVig === 'webAdminVigiladoAgregar'
          ? _webAdminVigiladoAgregar(payloadVig && payloadVig.sessionToken, payloadVig && payloadVig.datos)
          : _webAdminVigiladoActualizar(payloadVig && payloadVig.sessionToken, payloadVig && payloadVig.datos);
      });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoVig))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errVigPost) {
      Logger.log('[Web] Error interno: ' + errVigPost.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 4: webAdminVetar; datos = { tag, razon, comentario }; ver _webAdminVetar() en 37_Web_API.gs. [→ Contexto_Base_Web.md §38B077]
  if (e && e.parameter && e.parameter.accion === 'webAdminVetar') {
    try {
      var payloadVetar = JSON.parse(e.postData.contents);
      var resultadoVetar = _webConTurnoEscritura_(payloadVetar && payloadVetar.sessionToken, 'webAdminVetar', function () { return _webAdminVetar(payloadVetar && payloadVetar.sessionToken, payloadVetar && payloadVetar.datos); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoVetar))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errVetar) {
      Logger.log('[Web] Error interno: ' + errVetar.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO (05-oct-2026): webAdminActualizarRoster (POST { sessionToken }); responde ok:true, estado:'pendiente' y el trabajo corre en un disparador de un solo uso; el front consulta con GET webAdminEstadoActualizacion; exige la Función 'Actualizar roster'; ver 41_Web_ActualizarRoster.gs. [→ Contexto_Base_Web.md §38B078]
  if (e && e.parameter && e.parameter.accion === 'webAdminActualizarRoster') {
    try {
      var payloadActRoster = JSON.parse(e.postData.contents);
      var resultadoActRoster = _webAdminActualizarRoster(payloadActRoster && payloadActRoster.sessionToken, payloadActRoster && payloadActRoster.tipo);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoActRoster))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errActRoster) {
      Logger.log('[Web] Error interno: ' + errActRoster.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 7 (Parte B, 06-sep-2026): webAdminEditarAutorAscenso, edita el Autor de un registro de Historial_A/D; datos = { id, autorNuevo } con id = Tag+'|'+FechaISO; ver 24_Historial_Ascensos.gs. [→ Contexto_Base_Web.md §38B079]
  if (e && e.parameter && e.parameter.accion === 'webAdminEditarAutorAscenso') {
    try {
      var payloadEditAutorAsc = JSON.parse(e.postData.contents);
      var resultadoEditAutorAsc = _webConTurnoEscritura_(payloadEditAutorAsc && payloadEditAutorAsc.sessionToken, 'webAdminEditarAutorAscenso', function () { return _webAdminEditarAutorAscenso(
        payloadEditAutorAsc && payloadEditAutorAsc.sessionToken,
        payloadEditAutorAsc && payloadEditAutorAsc.datos
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoEditAutorAsc))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errEditAutorAsc) {
      Logger.log('[Web] Error interno: ' + errEditAutorAsc.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // PANEL DE PERMISOS (19-sep-2026, pedido de Diana): webPermisosGuardar guarda Funciones y Cat_disp de UN administrador; datos = { id, funciones, categorias, clanesAdmin? } (clanesAdmin es opcional: si no viene, no se tocan los clanes del admin; PF155); solo el Celular de la Script Property PANEL_PERMISOS_CELULAR; ver _webPermisosGuardar() en 37_Web_API.gs. [→ Contexto_Base_Web.md §38B080]
  if (e && e.parameter && e.parameter.accion === 'webPermisosGuardar') {
    try {
      var payloadPermisos = JSON.parse(e.postData.contents);
      var resultadoPermisos = _webConTurnoEscritura_(payloadPermisos && payloadPermisos.sessionToken, 'webPermisosGuardar', function () { return _webPermisosGuardar(payloadPermisos && payloadPermisos.sessionToken, payloadPermisos && payloadPermisos.datos); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoPermisos))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errPermisos) {
      Logger.log('[Web] Error interno: ' + errPermisos.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // MANUAL DE LA WEB EN PDF (2-dic-2026, pedido de la usuaria; §PF607): webPermisosManual arma el Doc y el PDF del manual de UN administrador según sus permisos de hoy y devuelve el PDF en base64; datos = { id } (el id de webPermisosListar); solo quien usa el panel de permisos (_webPermisosExigirAcceso()). POST porque crea archivos en Drive. [→ Contexto_Base_Web.md §PF607]
  if (e && e.parameter && e.parameter.accion === 'webPermisosManual') {
    try {
      var payloadManual = JSON.parse(e.postData.contents);
      var resultadoManual = _webPermisosManual(payloadManual && payloadManual.sessionToken, payloadManual && payloadManual.datos);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoManual))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errManual) {
      Logger.log('[Web] Error interno: ' + errManual.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 3 (25-ago-2026): webAdminTorneoRegistrar (link nuevo) y modificar fecha/hora del de hoy; sessionToken en el body. Historial de fixes (05, 11 y 12-sep-2026) sobre qué campos reenvía hacia _webAdminTorneoRegistrar/_Modificar (tagTorneoPrincipal, autor, semanas, requisitos, comentario, tagOrg/clanOrg/clanTagOrg, premios); detalle en el .md. [→ Contexto_Base_Web.md §38B081]
  if (e && e.parameter && e.parameter.accion === 'webAdminTorneoRegistrar') {
    try {
      var payloadTReg = JSON.parse(e.postData.contents);
      var resultadoTReg = _webConTurnoEscritura_(payloadTReg && payloadTReg.sessionToken, 'webAdminTorneoRegistrar', function () { return _webAdminTorneoRegistrar(
        payloadTReg && payloadTReg.sessionToken,
        payloadTReg && payloadTReg.link,
        payloadTReg && payloadTReg.fecha,
        payloadTReg && payloadTReg.hora,
        payloadTReg && payloadTReg.tagTorneoPrincipal,
        payloadTReg && payloadTReg.autor,
        payloadTReg && payloadTReg.semanas,
        payloadTReg && payloadTReg.requisitos,
        payloadTReg && payloadTReg.comentario,
        payloadTReg && payloadTReg.tagOrg,
        payloadTReg && payloadTReg.clanOrg,
        payloadTReg && payloadTReg.clanTagOrg
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoTReg))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errTReg) {
      Logger.log('[Web] Error interno: ' + errTReg.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX (05-sep-2026): webAdminTorneoPlanificarGuardar, mismo patrón que Registrar pero carga Fecha+Premios con anticipación, sin link real; ver _webAdminTorneoPlanificarGuardar() en 37_Web_API.gs. [→ Contexto_Base_Web.md §38B082]
  if (e && e.parameter && e.parameter.accion === 'webAdminTorneoPlanificarGuardar') {
    try {
      var payloadTPlan = JSON.parse(e.postData.contents);
      var resultadoTPlan = _webConTurnoEscritura_(payloadTPlan && payloadTPlan.sessionToken, 'webAdminTorneoPlanificarGuardar', function () { return _webAdminTorneoPlanificarGuardar(
        payloadTPlan && payloadTPlan.sessionToken,
        payloadTPlan && payloadTPlan.fecha,
        payloadTPlan && payloadTPlan.hora,
        payloadTPlan && payloadTPlan.premios,
        payloadTPlan && payloadTPlan.tagTorneoPrincipal,
        payloadTPlan && payloadTPlan.autor,
        payloadTPlan && payloadTPlan.semanas,
        payloadTPlan && payloadTPlan.requisitos,
        payloadTPlan && payloadTPlan.comentario,
        payloadTPlan && payloadTPlan.tagOrg,
        payloadTPlan && payloadTPlan.clanOrg,
        payloadTPlan && payloadTPlan.clanTagOrg
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoTPlan))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errTPlan) {
      Logger.log('[Web] Error interno: ' + errTPlan.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FIX (12-sep-2026, consolidado 5.2/5.3): webAdminTorneoModificar reenvía también payload.link (opción 'Ingresar link' de #tSelectHoy en admin.html), y en ese caso delega a _registrarTorneoDesdeBot() en vez de _modificarFechaHoraTorneo(). [→ Contexto_Base_Web.md §38B083]
  if (e && e.parameter && e.parameter.accion === 'webAdminTorneoModificar') {
    try {
      var payloadTMod = JSON.parse(e.postData.contents);
      var resultadoTMod = _webConTurnoEscritura_(payloadTMod && payloadTMod.sessionToken, 'webAdminTorneoModificar', function () { return _webAdminTorneoModificar(
        payloadTMod && payloadTMod.sessionToken,
        payloadTMod && payloadTMod.id,
        payloadTMod && payloadTMod.fecha,
        payloadTMod && payloadTMod.hora,
        payloadTMod && payloadTMod.tagTorneoPrincipal,
        payloadTMod && payloadTMod.semanas,
        payloadTMod && payloadTMod.comentario,
        payloadTMod && payloadTMod.requisitos,
        payloadTMod && payloadTMod.autor,
        payloadTMod && payloadTMod.premios,
        payloadTMod && payloadTMod.tagOrg,
        payloadTMod && payloadTMod.clanOrg,
        payloadTMod && payloadTMod.clanTagOrg,
        payloadTMod && payloadTMod.link,
        payloadTMod && payloadTMod.tipoTorneo
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoTMod))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errTMod) {
      Logger.log('[Web] Error interno: ' + errTMod.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO (12-sep-2026, consolidado 5.4): webAdminSorteoRegistrar, mismo patrón que webAdminTorneoRegistrar pero para S_Lista (sin link; idSorteoPrincipal en vez de tagTorneoPrincipal); ver _webAdminSorteoRegistrar(). [→ Contexto_Base_Web.md §38B084]
  if (e && e.parameter && e.parameter.accion === 'webAdminSorteoRegistrar') {
    try {
      var payloadSReg = JSON.parse(e.postData.contents);
      var resultadoSReg = _webConTurnoEscritura_(payloadSReg && payloadSReg.sessionToken, 'webAdminSorteoRegistrar', function () { return _webAdminSorteoRegistrar(
        payloadSReg && payloadSReg.sessionToken,
        payloadSReg && payloadSReg.fecha,
        payloadSReg && payloadSReg.hora,
        payloadSReg && payloadSReg.idSorteoPrincipal,
        payloadSReg && payloadSReg.autor,
        payloadSReg && payloadSReg.semanas,
        payloadSReg && payloadSReg.requisitos,
        payloadSReg && payloadSReg.comentario,
        payloadSReg && payloadSReg.tagOrg,
        payloadSReg && payloadSReg.clanOrg,
        payloadSReg && payloadSReg.clanTagOrg
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoSReg))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errSReg) {
      Logger.log('[Web] Error interno: ' + errSReg.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO (12-sep-2026, consolidado 5.4): webAdminSorteoPlanificarGuardar, mismo patrón que webAdminTorneoPlanificarGuardar pero para S_Lista; ver _webAdminSorteoPlanificarGuardar(). [→ Contexto_Base_Web.md §38B085]
  if (e && e.parameter && e.parameter.accion === 'webAdminSorteoPlanificarGuardar') {
    try {
      var payloadSPlan = JSON.parse(e.postData.contents);
      var resultadoSPlan = _webConTurnoEscritura_(payloadSPlan && payloadSPlan.sessionToken, 'webAdminSorteoPlanificarGuardar', function () { return _webAdminSorteoPlanificarGuardar(
        payloadSPlan && payloadSPlan.sessionToken,
        payloadSPlan && payloadSPlan.fecha,
        payloadSPlan && payloadSPlan.hora,
        payloadSPlan && payloadSPlan.premios,
        payloadSPlan && payloadSPlan.idSorteoPrincipal,
        payloadSPlan && payloadSPlan.autor,
        payloadSPlan && payloadSPlan.semanas,
        payloadSPlan && payloadSPlan.requisitos,
        payloadSPlan && payloadSPlan.comentario,
        payloadSPlan && payloadSPlan.tagOrg,
        payloadSPlan && payloadSPlan.clanOrg,
        payloadSPlan && payloadSPlan.clanTagOrg
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoSPlan))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errSPlan) {
      Logger.log('[Web] Error interno: ' + errSPlan.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO (12-sep-2026, consolidado 5.4): webAdminSorteoModificar, mismo patrón que webAdminTorneoModificar pero para S_Lista y sin modo 'Ingresar link'; ver _webAdminSorteoModificar(). [→ Contexto_Base_Web.md §38B086]
  if (e && e.parameter && e.parameter.accion === 'webAdminSorteoModificar') {
    try {
      var payloadSMod = JSON.parse(e.postData.contents);
      var resultadoSMod = _webConTurnoEscritura_(payloadSMod && payloadSMod.sessionToken, 'webAdminSorteoModificar', function () { return _webAdminSorteoModificar(
        payloadSMod && payloadSMod.sessionToken,
        payloadSMod && payloadSMod.id,
        payloadSMod && payloadSMod.fecha,
        payloadSMod && payloadSMod.hora,
        payloadSMod && payloadSMod.idSorteoPrincipal,
        payloadSMod && payloadSMod.semanas,
        payloadSMod && payloadSMod.comentario,
        payloadSMod && payloadSMod.requisitos,
        payloadSMod && payloadSMod.autor,
        payloadSMod && payloadSMod.premios,
        payloadSMod && payloadSMod.tagOrg,
        payloadSMod && payloadSMod.clanOrg,
        payloadSMod && payloadSMod.clanTagOrg,
        payloadSMod && payloadSMod.tipoSorteo
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoSMod))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errSMod) {
      Logger.log('[Web] Error interno: ' + errSMod.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE 24 (02-sep-2026): webAdminTorneoResolucionGuardar registra/actualiza una resolución manual (descalificación o desempate) sobre una cuenta del torneo más reciente; datos = { idTorneo, tag, tipoResolucion, puestoFinal, motivo }; ver _webAdminTorneoResolucionGuardar() en 37_Web_API.gs. [→ Contexto_Base_Web.md §38B087]
  if (e && e.parameter && e.parameter.accion === 'webAdminTorneoResolucionGuardar') {
    try {
      var payloadTRes = JSON.parse(e.postData.contents);
      var resultadoTRes = _webConTurnoEscritura_(payloadTRes && payloadTRes.sessionToken, 'webAdminTorneoResolucionGuardar', function () { return _webAdminTorneoResolucionGuardar(
        payloadTRes && payloadTRes.sessionToken,
        payloadTRes && payloadTRes.datos
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoTRes))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errTRes) {
      Logger.log('[Web] Error interno: ' + errTRes.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO (13-sep-2026, Fase 7 del plan de Cambio de Rango): webCRListaGuardar faltaba enrutarse en doPost; sessionToken y datos en el body, datos = { idExistente, fecha, hora, semanas, organizador, tagOrg, clanOrg, clanTagOrg, comentario, ascenso, descenso }; ver _webCRListaGuardar() en 37_Web_API.gs. [→ Contexto_Base_Web.md §38B088]
  if (e && e.parameter && e.parameter.accion === 'webCRListaGuardar') {
    try {
      var payloadCRG = JSON.parse(e.postData.contents);
      var resultadoCRG = _webConTurnoEscritura_(payloadCRG && payloadCRG.sessionToken, 'webCRListaGuardar', function () { return _webCRListaGuardar(
        payloadCRG && payloadCRG.sessionToken,
        payloadCRG && payloadCRG.datos
      ); });
      if (resultadoCRG && resultadoCRG.ok) _webCRListaRefrescarDocs_(resultadoCRG.idAscenso, resultadoCRG.idDescenso); // PF286
      return ContentService
        .createTextOutput(JSON.stringify(resultadoCRG))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errCRG) {
      Logger.log('[Web] Error interno: ' + errCRG.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO 28-oct-2026 (PF286): webCRListaVerificarYMarcar es POST porque marca «Realizado» en Historial_A/D las propuestas ya cumplidas (webCRListaVerificar, GET, solo lee); sessionToken/idAscenso en el body. [→ Contexto_Base_Web.md §PF286]
  if (e && e.parameter && e.parameter.accion === 'webCRListaVerificarYMarcar') {
    try {
      var payloadCRVM = JSON.parse(e.postData.contents);
      var resultadoCRVM = _webConTurnoEscritura_(payloadCRVM && payloadCRVM.sessionToken, 'webCRListaVerificarYMarcar', function () { return _webCRListaVerificarYMarcar(payloadCRVM && payloadCRVM.sessionToken, payloadCRVM && payloadCRVM.idAscenso); });
      // Los documentos de cambio de rango leen los «Realizado»: si se marcó algo y la corrida es la del par vigente, se actualizan.
      if (resultadoCRVM && resultadoCRVM.ok && resultadoCRVM.marcadas && resultadoCRVM.marcadas.length && resultadoCRVM.parId) {
        _webCRListaRefrescarDocs_(resultadoCRVM.parId, 'D_' + String(resultadoCRVM.parId).slice(2));
      }
      return ContentService
        .createTextOutput(JSON.stringify(resultadoCRVM))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errCRVM) {
      Logger.log('[Web] Error interno: ' + errCRVM.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // webCRListaGenerarPropuestas es POST porque escribe (Historial_A/D), a diferencia de webCRListaPropuestas (GET, solo calcula); sessionToken/idAscenso/idDescenso en el body. [→ Contexto_Base_Web.md §38B089]
  if (e && e.parameter && e.parameter.accion === 'webCRListaGenerarPropuestas') {
    try {
      var payloadCRGP = JSON.parse(e.postData.contents);
      var resultadoCRGP = _webConTurnoEscritura_(payloadCRGP && payloadCRGP.sessionToken, 'webCRListaGenerarPropuestas', function () { return _webCRListaGenerarPropuestas(
        payloadCRGP && payloadCRGP.sessionToken,
        payloadCRGP && payloadCRGP.idAscenso,
        payloadCRGP && payloadCRGP.idDescenso
      ); });
      if (resultadoCRGP && resultadoCRGP.ok) _webCRListaRefrescarDocs_(payloadCRGP.idAscenso, payloadCRGP.idDescenso); // PF286
      return ContentService
        .createTextOutput(JSON.stringify(resultadoCRGP))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errCRGP) {
      Logger.log('[Web] Error interno: ' + errCRGP.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO (13-sep-2026): webAdminVigenteGuardar; POST porque escribe Extra!Torneo_Vigente_ID/Sorteo_Vigente_ID (webAdminVigenteListar, GET, solo lee); sessionToken/categoria/id en el body; ver _webAdminVigenteGuardar() en 37_Web_API.gs. [→ Contexto_Base_Web.md §38B090]
  if (e && e.parameter && e.parameter.accion === 'webAdminVigenteGuardar') {
    try {
      var payloadVIG = JSON.parse(e.postData.contents);
      var resultadoVIG = _webConTurnoEscritura_(payloadVIG && payloadVIG.sessionToken, 'webAdminVigenteGuardar', function () { return _webAdminVigenteGuardar(
        payloadVIG && payloadVIG.sessionToken,
        payloadVIG && payloadVIG.categoria,
        payloadVIG && payloadVIG.id
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoVIG))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errVIG) {
      Logger.log('[Web] Error interno: ' + errVIG.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // NUEVO (14-sep-2026): webAdminMarcarVistoEnGrupo cierra el contrato pendiente 'Marcar visto en el grupo' de admin.html (08-sep-2026); POST porque escribe Grupo_Verificado; sessionToken/tag/nombre en el body, sin envolver en datos; ver _webAdminMarcarVistoEnGrupo() en 37_Web_API.gs. [→ Contexto_Base_Web.md §38B091]
  if (e && e.parameter && e.parameter.accion === 'webAdminMarcarVistoEnGrupo') {
    try {
      var payloadMVG = JSON.parse(e.postData.contents);
      var resultadoMVG = _webConTurnoEscritura_(payloadMVG && payloadMVG.sessionToken, 'webAdminMarcarVistoEnGrupo', function () { return _webAdminMarcarVistoEnGrupo(
        payloadMVG && payloadMVG.sessionToken,
        payloadMVG && payloadMVG.tag,
        payloadMVG && payloadMVG.nombre
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoMVG))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errMVG) {
      Logger.log('[Web] Error interno: ' + errMVG.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE (10-sep-2026, consolidado de pendientes §1 puntos 4 y 6): webAdminSorteoResolucionGuardar registra/actualiza la resolución final de UN ganador de sorteo (Califica/No califica + Razón + Premio) en S_Asistencia; datos = { idSorteo, tag, nombre, premio, resultado, razon, permitirSinTag }; ver _webAdminSorteoResolucionGuardar() en 37_Web_API.gs. [→ Contexto_Base_Web.md §38B092]
  if (e && e.parameter && e.parameter.accion === 'webAdminSorteoResolucionGuardar') {
    try {
      var payloadSRes = JSON.parse(e.postData.contents);
      var resultadoSRes = _webConTurnoEscritura_(payloadSRes && payloadSRes.sessionToken, 'webAdminSorteoResolucionGuardar', function () { return _webAdminSorteoResolucionGuardar(
        payloadSRes && payloadSRes.sessionToken,
        payloadSRes && payloadSRes.datos
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoSRes))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errSRes) {
      Logger.log('[Web] Error interno: ' + errSRes.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // FASE (12-sep-2026, consolidado de pendientes, punto 1): el botón 'Exportar' de sorteo.html genera el docx al instante en vez de esperar runUpdate(); solo sessionToken en el body (resuelve el sorteo más reciente); ver _webAdminSorteoActualizarDocGanadores() en 37_Web_API.gs. [→ Contexto_Base_Web.md §38B093]
  if (e && e.parameter && e.parameter.accion === 'webAdminSorteoActualizarDocGanadores') {
    try {
      var payloadSDoc = JSON.parse(e.postData.contents);
      var resultadoSDoc = _webConTurnoEscritura_(payloadSDoc && payloadSDoc.sessionToken, 'webAdminSorteoActualizarDocGanadores', function () { return _webAdminSorteoActualizarDocGanadores(
        payloadSDoc && payloadSDoc.sessionToken,
        payloadSDoc && payloadSDoc.extra,
        !!(payloadSDoc && payloadSDoc.descargar)
      ); });
      return ContentService
        .createTextOutput(JSON.stringify(resultadoSDoc))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errSDoc) {
      Logger.log('[Web] Error interno: ' + errSDoc.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  // Endpoint de corrección de guerra (Tampermonkey, ver 18_CorreccionGuerra.gs): se resuelve ANTES de parsear el payload de Meta (que llega sin query string), así que solo entra con ?accion=corregirGuerra&token=... [→ Contexto_Base_Web.md §38B094]
  if (e && e.parameter && e.parameter.accion === 'corregirGuerra') {
    if (!_igualConstante_(_tokenPeticion_(e), CORRECCION_GUERRA_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      var payload = JSON.parse(e.postData.contents);
      var tCgDoPost_ = Date.now(); // §PF628
      var tMedCg1_ = _medidorEmpieza_('doPost «corregirGuerra»: aplicar el lote de correcciones (' + ((payload && payload.correcciones && payload.correcciones.length) || 0) + ' corrección(es))'); // §PF630
      var resultado = _aplicarCorreccionesGuerra(payload && payload.correcciones, { diferirPropagacion: true }); // §PF628: el semanal y Control_2 se recalculan en una continuación, no dentro de la petición
      _medidorTermina_('doPost «corregirGuerra»: aplicar el lote', tMedCg1_, resultado && resultado.ok ? 'ok' : 'con error');
      // §PF307 (3), piezas 1 y 2: los jugadores del lote que cuentan como nuevos por tag (y los que ya están en «Nuevos») alimentan la hoja «Nuevos»; ver _alimentarNuevosDesdeCorrecciones_() en 14_Nuevos_RoyaleAPI.gs. Va DESPUÉS de _aplicarCorreccionesGuerra() (fuera de su candado) y un fallo aquí no afecta a la corrección, que ya quedó guardada. [→ Contexto_Base_Web.md §PF312]
      if (resultado && resultado.ok && (Date.now() - tCgDoPost_) > 240000) {
        // §PF628: con más de 240 s gastados, alimentar «Nuevos» (RoyaleAPI, ~50 s) cortaría la petición y perdería la respuesta
        Logger.log('[CorreccionGuerra] AVISO: «Nuevos» no se alimentó en este envío (la petición ya lleva ' + Math.round((Date.now() - tCgDoPost_) / 1000) + ' s). Reenvía el lote para completarlo.');
        resultado.nuevosEnHoja = { omitido: 'tiempo' };
      } else if (resultado && resultado.ok) {
        try {
          var tMedCg2_ = _medidorEmpieza_('doPost «corregirGuerra»: alimentar la hoja Nuevos con el lote'); // §PF630
          var resNuevosCg = _alimentarNuevosDesdeCorrecciones_(payload && payload.correcciones);
          _medidorTermina_('doPost «corregirGuerra»: alimentar la hoja Nuevos', tMedCg2_);
          if (resNuevosCg.nuevos.length) resultado.nuevosDetectados = resNuevosCg.nuevos.slice(0, 100);
          if (resNuevosCg.evaluados) {
            resultado.nuevosEnHoja = {
              candidatos: resNuevosCg.candidatos, procesados: resNuevosCg.procesados, filasNuevas: resNuevosCg.filasNuevas,
              noActivos: resNuevosCg.noActivos, sinFecha: resNuevosCg.sinFecha, sinRegistros: resNuevosCg.sinRegistros
            };
            if (resNuevosCg.errores.length) resultado.nuevosEnHoja.errores = resNuevosCg.errores;
            if (resNuevosCg.error) resultado.nuevosEnHoja.error = resNuevosCg.error;
          }
        } catch (errNuevosCg) {
          Logger.log('[CorreccionGuerra] AVISO: no se pudo alimentar «Nuevos» (' + (errNuevosCg.message || errNuevosCg) + '). La corrección ya quedó guardada.');
          resultado.nuevosEnHoja = { error: String(errNuevosCg.message || errNuevosCg) };
        }
      }
      // FIX (13-ago-2026): log en Drive por botón (_logTampermonkeyADrive(), 05_Backup_CSV.gs); resultado.avisoControl2 (si actualizarControl2() falló a mitad) ahora también viaja en la respuesta, antes solo quedaba en Logger.log. [→ Contexto_Base_Web.md §38B095]
      var tMedCg3_ = _medidorEmpieza_('doPost «corregirGuerra»: guardar el registro del botón en Drive'); // §PF630
      _logTampermonkeyADrive('CorreccionGuerra', resultado,
        resultado && resultado.avisoControl2 ? resultado.avisoControl2 : null);
      _medidorTermina_('doPost «corregirGuerra»: guardar el registro del botón', tMedCg3_);
      return ContentService
        .createTextOutput(JSON.stringify(resultado))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errCorreccion) {
      _logTampermonkeyADrive('CorreccionGuerra', null, errCorreccion.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // Endpoint 'resumenElegidos' (Tampermonkey, los cuatro botones; 21-nov-2026, §PF555): guarda el registro final del botón (payload.boton) en su propio CSV de CSV/Tampermonkey; ver _guardarResumenTampermonkey_() en 18_CorreccionGuerra.gs. Sin payload.boton se asume 'Elegidos' (v3.37).
  if (e && e.parameter && e.parameter.accion === 'resumenElegidos') {
    if (!_igualConstante_(_tokenPeticion_(e), CORRECCION_GUERRA_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      var payloadRE = JSON.parse(e.postData.contents);
      var resultadoRE = _guardarResumenTampermonkey_((payloadRE && payloadRE.boton) || 'Elegidos', payloadRE && payloadRE.lineas, payloadRE && payloadRE.tags);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoRE))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errRE) {
      Logger.log('[CorreccionGuerra] No se pudo guardar el registro final de un botón de Tampermonkey: ' + (errRE.message || errRE));
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // Endpoint de importación 'Nuevos' (Tampermonkey); ver 14_Nuevos_RoyaleAPI.gs. [→ Contexto_Base_Web.md §38B096]
  if (e && e.parameter && e.parameter.accion === 'importarNuevos') {
    if (!_igualConstante_(_tokenPeticion_(e), NUEVOS_ROYALEAPI_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      var payloadNuevos = JSON.parse(e.postData.contents);
      // PF243: el backend reparte lo que manda el botón de nuevos entre la hoja Nuevos y Correcciones_Guerra.csv; ver _importarNuevosYPerfiles_() en 14_Nuevos_RoyaleAPI.gs. [→ Contexto_Base_Web.md §PF243]
      var resultadoNuevos = _importarNuevosYPerfiles_(payloadNuevos && payloadNuevos.candidatos);
      // FIX (13-ago-2026): log en Drive por botón; ver _logTampermonkeyADrive() (05_Backup_CSV.gs). [→ Contexto_Base_Web.md §38B097]
      _logTampermonkeyADrive('ImportarNuevos', resultadoNuevos, null);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoNuevos))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errNuevos) {
      _logTampermonkeyADrive('ImportarNuevos', null, errNuevos.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
    // Endpoint del histórico de Guerra por jugador (Tampermonkey); ver 20_HistorialGuerraJugador.gs; mismo patrón de token + payload por lotes que 'importarNuevos'. [→ Contexto_Base_Web.md §38B098]
  if (e && e.parameter && e.parameter.accion === 'historialGuerra') {
    if (!_igualConstante_(_tokenPeticion_(e), HISTORIAL_GUERRA_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      var payloadHG = JSON.parse(e.postData.contents);
      var resultadoHG = _aplicarHistorialGuerra(payloadHG && payloadHG.candidatos);
      _logTampermonkeyADrive('HistorialGuerra', resultadoHG, null);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoHG))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errHG) {
      _logTampermonkeyADrive('HistorialGuerra', null, errHG.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // Endpoint 'trofeosLogGuerra' (Tampermonkey, fase Log; 04-nov-2026): guarda en CSV/Tampermonkey/Trofeos_Guerra_RoyaleAPI.csv los trofeos, el puesto y los barcos por semana de la tabla resumen de /war/log y los compara con Guerra_Logs (_aplicarTrofeosLogRoyaleApi, 17_GuerraSheet.gs); mismo token que 'historialGuerra'. [→ Contexto_Base_Web.md §PF362]
  if (e && e.parameter && e.parameter.accion === 'trofeosLogGuerra') {
    if (!_igualConstante_(_tokenPeticion_(e), HISTORIAL_GUERRA_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      var payloadTL = JSON.parse(e.postData.contents);
      var resultadoTL = _aplicarTrofeosLogRoyaleApi(payloadTL && payloadTL.semanas);
      _logTampermonkeyADrive('TrofeosLogGuerra', resultadoTL, null);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoTL))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errTL) {
      _logTampermonkeyADrive('TrofeosLogGuerra', null, errTL.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // Endpoint 'tagsSinPerfil' (Tampermonkey, fases que visitan perfiles; 18-nov-2026, §PF507): Tampermonkey vio la página 404 de RoyaleAPI («Player tag … not found») y manda los tags; se registran en CSV/Tampermonkey/Tags_Sin_Perfil.csv y JSON/RoyaleAPI/Sin_Perfil/Tags_Sin_Perfil.json sin pisar lo confirmado a mano, ver _aplicarTagsSinPerfil_() en 20_HistorialGuerraJugador.gs. Usa HISTORIAL_GUERRA_TOKEN porque esas fases ya lo piden. [→ Contexto_Base_Web.md §PF507]
  if (e && e.parameter && e.parameter.accion === 'tagsSinPerfil') {
    if (!_igualConstante_(_tokenPeticion_(e), HISTORIAL_GUERRA_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      var payloadTSP = JSON.parse(e.postData.contents);
      var resultadoTSP = _aplicarTagsSinPerfil_(payloadTSP && payloadTSP.tags);
      _logTampermonkeyADrive('TagsSinPerfil', resultadoTSP, resultadoTSP && resultadoTSP.error ? resultadoTSP.error : null);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoTSP))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errTSP) {
      _logTampermonkeyADrive('TagsSinPerfil', null, errTSP.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // Endpoint 'lecturasRiverRace' (Tampermonkey, fase riverrace del flujo de corrección; 25-nov-2026, §PF584 punto 13): guarda en Lecturas_RiverRace.csv lo leído de la página River Race, ex-miembros incluidos. Mismo token que el histórico. Solo guarda; no toca las hojas.
  if (e && e.parameter && e.parameter.accion === 'lecturasRiverRace') {
    if (!_igualConstante_(_tokenPeticion_(e), HISTORIAL_GUERRA_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      var payloadLRR = JSON.parse(e.postData.contents);
      var resultadoLRR = _clrProcesarEnvio_(payloadLRR && payloadLRR.participantes);
      resultadoLRR.clanesLog = _cdlProcesarEnvio_(payloadLRR && payloadLRR.clanes); // §PF584 punto 15: bloque `Detail` por clan y día
      _logTampermonkeyADrive('LecturasRiverRace', resultadoLRR, resultadoLRR && resultadoLRR.error ? resultadoLRR.error : null);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoLRR))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errLRR) {
      _logTampermonkeyADrive('LecturasRiverRace', null, errLRR.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  // Endpoint 'Verificar Semana en Curso' (fase race, Tampermonkey; ver 19_CorreccionRiverRace.gs): nunca escribe directo sobre Guerra/Control_2, solo deja discrepancias pendientes de aprobación manual (aprobarCorreccionesRiverRacePendientes()). [→ Contexto_Base_Web.md §38B099]
  if (e && e.parameter && e.parameter.accion === 'verificarSemanaActual') {
    if (!_igualConstante_(_tokenPeticion_(e), VERIFICAR_RIVERRACE_TOKEN)) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'No autorizado', code: 401 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    try {
      var payloadRace = JSON.parse(e.postData.contents);
      var resultadoRace = _procesarVerificacionRiverRace(payloadRace && payloadRace.participantes);
      resultadoRace.clanesLog = _cdlProcesarEnvio_(payloadRace && payloadRace.clanes); // §PF584 punto 15: bloque `Detail` por clan y día; se guarda aunque la verificación de jugadores se rechace (p. ej. lunes a miércoles)
      _logTampermonkeyADrive('VerificarSemanaActual', resultadoRace, null);
      return ContentService
        .createTextOutput(JSON.stringify(resultadoRace))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (errRace) {
      _logTampermonkeyADrive('VerificarSemanaActual', null, errRace.toString());
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  try {
    var body = JSON.parse(e.postData.contents);
    // §PF653 punto 1: el origen se comprueba antes de leer nada del cuerpo; se responde 'OK' igual para no darle pistas a quien prueba y para que Meta no reintente.
    var origenBot = _whatsappOrigenValido_(e, body);
    if (!origenBot.ok) {
      Logger.log('[Bot] Petición rechazada (' + origenBot.motivo + ').');
      return ContentService.createTextOutput('OK');
    }
    var msg  = _extraerMensajeMeta(body);
    if (!msg) return ContentService.createTextOutput('OK'); // evento sin mensaje (status, etc.)
    if (_botRateLimitExcedido_(msg.telefono)) { // §PF653 punto 1: tope por teléfono; el mensaje excedido no se procesa ni se responde
      Logger.log('[Bot] Tope de mensajes por minuto superado; se ignora el mensaje.');
      return ContentService.createTextOutput('OK');
    }

    var resultado = _procesarMensajeEntrante(msg.telefono, msg.texto);
    _enviarRespuestaBot(msg.telefono, resultado);

    return ContentService.createTextOutput('OK');
  } catch (err) {
    Logger.log('[Bot] Error en doPost: ' + err.message);
    return ContentService.createTextOutput('OK'); // Meta reintenta si no respondes 200
  }
}

// Tope de lecturas por petición de webLeerVarias (§PF652).
var WEB_LEER_VARIAS_MAX_ = 12;

// _webLeerPorPost_(e): §PF651; resuelve POST ?accion=webLeer con cuerpo JSON { accion, params, sessionToken }. Vuelve a llamar a doGet() con un evento armado en el servidor (solo trae 'parameter'), así las acciones GET web* siguen en un único lugar y con su propia validación de sesión, límite de peticiones y registro de actividad. Solo acepta acciones que empiecen por 'web' y que no sean 'webLeer'; descarta del cuerpo las claves que doGet() usa para otros modos (dashboard, hub.*) y los valores que no sean texto, número o booleano. [→ Contexto_Base_Web.md §PF651]
function _webLeerPorPost_(e) {
  try {
    var payloadLeer = JSON.parse(e.postData.contents);
    return _webLeerUna_(payloadLeer && payloadLeer.accion, payloadLeer && payloadLeer.params, payloadLeer && payloadLeer.sessionToken);
  } catch (errLeer) {
    Logger.log('[Web] Error interno en webLeer: ' + errLeer.toString());
    return _webLeerError_('Ocurrió un error interno. Si el problema persiste, avisa al administrador.', 500);
  }
}

// _webLeerVariasPorPost_(e): §PF652; resuelve POST ?accion=webLeerVarias con cuerpo JSON { lecturas: [{ accion, params }], sessionToken }. Hace cada lectura con _webLeerUna_() (mismas reglas y mismo conteo del límite que una por una) y responde { ok, respuestas } en el mismo orden; el fallo de una no corta las demás.
function _webLeerVariasPorPost_(e) {
  try {
    var inicioVarias = Date.now();
    var payloadVarias = JSON.parse(e.postData.contents);
    var lecturas = payloadVarias && payloadVarias.lecturas;
    if (!Array.isArray(lecturas) || !lecturas.length || lecturas.length > WEB_LEER_VARIAS_MAX_) {
      return _webLeerError_('Lista de lecturas no válida.', 400);
    }
    var respuestas = lecturas.map(function (lectura) {
      try {
        return JSON.parse(_webLeerUna_(lectura && lectura.accion, lectura && lectura.params, payloadVarias.sessionToken).getContent());
      } catch (errUna) {
        Logger.log('[Web] Error interno en webLeerVarias: ' + errUna.toString());
        return { ok: false, error: 'Ocurrió un error interno. Si el problema persiste, avisa al administrador.', code: 500 };
      }
    });
    var datosVarias = { ok: true, respuestas: respuestas, _medida: { accion: 'webLeerVarias', doGetMs: Date.now() - inicioVarias } };
    if (typeof MEDIDOR_T0_MS_ === 'number') datosVarias._medida.desdeCargaMs = Date.now() - MEDIDOR_T0_MS_;
    return ContentService
      .createTextOutput(JSON.stringify(datosVarias))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (errVarias) {
    Logger.log('[Web] Error interno en webLeerVarias: ' + errVarias.toString());
    return _webLeerError_('Ocurrió un error interno. Si el problema persiste, avisa al administrador.', 500);
  }
}

// Lecturas con token que _leerProtegidoPorPost_() acepta, y los parámetros de cada una que pasan a doGet() (§PF653 punto 5). 'contactos' es el modo de doGet() sin 'accion'. El dashboard (?dashboard=) NO está aquí: se abre desde el navegador y solo puede ir por URL.
var LEER_PROTEGIDO_ACCIONES_ = { listaCorreccionGuerra: ['modo'], listaNuevosRoyaleAPI: [], contactos: [] };

// _leerProtegidoPorPost_(e): §PF653 punto 5; resuelve POST ?accion=leerProtegido con cuerpo JSON { accion, token, params }. Arma un evento de doGet() en el servidor con el token del cuerpo, así la validación del token sigue en un único lugar (la de doGet()). Solo acepta las acciones de LEER_PROTEGIDO_ACCIONES_ y de 'params' solo pasa las claves que esa acción usa, con valores de texto, número o booleano. Sin token o con uno malo responde lo mismo que el GET: 401. [→ Contexto_Base_Web.md §PF653]
function _leerProtegidoPorPost_(e) {
  try {
    var payloadProt = JSON.parse(e.postData.contents);
    var accionProt = payloadProt && payloadProt.accion;
    if (typeof accionProt !== 'string' || !Object.prototype.hasOwnProperty.call(LEER_PROTEGIDO_ACCIONES_, accionProt)) {
      return _webLeerError_('Acción de lectura no válida.', 400);
    }
    var origenProt = (payloadProt.params && typeof payloadProt.params === 'object' && !Array.isArray(payloadProt.params)) ? payloadProt.params : {};
    var parametrosProt = {};
    if (accionProt !== 'contactos') parametrosProt.accion = accionProt;
    LEER_PROTEGIDO_ACCIONES_[accionProt].forEach(function (clave) {
      var valorProt = origenProt[clave];
      var tipoProt = typeof valorProt;
      if (tipoProt === 'string' || tipoProt === 'number' || tipoProt === 'boolean') parametrosProt[clave] = String(valorProt);
    });
    // El token va en el evento (lo lee _tokenPeticion_), no en parameter: por URL ya no se acepta (§PF653 punto 5, paso 2).
    return doGet({ parameter: parametrosProt, _tokenCuerpo_: (typeof payloadProt.token === 'string') ? payloadProt.token : '' });
  } catch (errProt) {
    Logger.log('[Web] Error interno en leerProtegido: ' + errProt.toString());
    return _webLeerError_('Ocurrió un error interno. Si el problema persiste, avisa al administrador.', 500);
  }
}

// _webLeerError_(mensaje, codigo): respuesta de error de webLeer y webLeerVarias.
function _webLeerError_(mensaje, codigo) {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: false, error: mensaje, code: codigo }))
    .setMimeType(ContentService.MimeType.JSON);
}

// _webLeerUna_(accion, params, sessionToken): valida una lectura, la pasa a doGet() y le agrega la medida. [→ Contexto_Base_Web.md §PF651]
function _webLeerUna_(accionLeer, params, sessionToken) {
  if (typeof accionLeer !== 'string' || accionLeer.indexOf('web') !== 0 || accionLeer.indexOf('webLeer') === 0) {
    return _webLeerError_('Acción de lectura no válida.', 400);
  }
  var origenLeer = (params && typeof params === 'object' && !Array.isArray(params)) ? params : {};
  var clavesProhibidas = { accion: true, sessionToken: true, dashboard: true, 'hub.mode': true, 'hub.verify_token': true, 'hub.challenge': true };
  var parametrosLeer = {};
  Object.keys(origenLeer).forEach(function (clave) {
    if (clavesProhibidas[clave]) return;
    var valor = origenLeer[clave];
    var tipo = typeof valor;
    if (tipo !== 'string' && tipo !== 'number' && tipo !== 'boolean') return;
    parametrosLeer[clave] = String(valor);
  });
  parametrosLeer.accion = accionLeer;
  if (typeof sessionToken === 'string' && sessionToken) parametrosLeer.sessionToken = sessionToken;
  var inicioLeer = Date.now();
  var salidaLeer = doGet({ parameter: parametrosLeer });
  return _webLeerConMedida_(salidaLeer, accionLeer, Date.now() - inicioLeer);
}

// _webLeerConMedida_(salida, accion, doGetMs): agrega _medida { accion, doGetMs, desdeCargaMs } a la respuesta JSON de webLeer, para verlo en la pestaña de red (las ejecuciones de la Web App no se abren). Si la respuesta no es un objeto con 'ok' o algo falla, devuelve la original. [→ Contexto_Base_Web.md §PF651]
function _webLeerConMedida_(salida, accion, doGetMs) {
  try {
    var datos = JSON.parse(salida.getContent());
    if (!datos || typeof datos.ok !== 'boolean') return salida;
    datos._medida = { accion: accion, doGetMs: doGetMs };
    if (typeof MEDIDOR_T0_MS_ === 'number') datos._medida.desdeCargaMs = Date.now() - MEDIDOR_T0_MS_;
    return ContentService
      .createTextOutput(JSON.stringify(datos))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (eMedida) {
    return salida;
  }
}

// _webRateLimitExcedido(sessionTokenValido): true si se superó el tope web* en la ventana de 60 s; bucket propio 'WEBRLADM_' para admin válido; si CacheService falla, deja pasar; no valida el token. [→ Contexto_Base_Web.md §38B009]
function _webRateLimitExcedido(sessionTokenValido) {
  try {
    var cache = CacheService.getScriptCache();
    var ventana = Math.floor(Date.now() / 60000); // bucket de 60s
    var prefijo = sessionTokenValido ? 'WEBRLADM_' : 'WEBRL_';
    var tope = sessionTokenValido ? WEB_RATE_LIMIT_ADMIN_MAX_POR_MINUTO : WEB_RATE_LIMIT_MAX_POR_MINUTO;
    var key = prefijo + ventana;
    var actual = Number(cache.get(key) || 0);
    if (actual >= tope) return true;
    cache.put(key, String(actual + 1), 70); // TTL 70s: un poco más que la ventana, por las dudas
    return false;
  } catch (e) {
    Logger.log('[WebRateLimit] Error verificando límite, se deja pasar el pedido: ' + e.message);
    return false;
  }
}

// _webRespuesta429(): error 429 con la misma forma que las respuestas 401/500 de doGet(). [→ Contexto_Base_Web.md §38B010]
function _webRespuesta429() {
  return ContentService
    .createTextOutput(JSON.stringify({ error: 'Demasiados pedidos. Inténtalo de nuevo en un minuto.', code: 429 }))
    .setMimeType(ContentService.MimeType.JSON);
}

// _webLoginRateLimitExcedido(celular): true si se superaron los intentos de login del celular en la ventana; cuenta cada intento y el login correcto lo borra (_webLoginRateLimitLimpiar_, §PF653 punto 4); clave fija si el celular viene vacío; el contador va dentro de un bloqueo de usuario y, si no se obtiene el bloqueo o la caché falla, rechaza el intento. [→ Contexto_Base_Web.md §38B012]
function _webLoginRateLimitExcedido(celular) {
  // §PF653 punto 4: el contador se lee y se escribe dentro de un bloqueo de usuario (no el de script, que usan las cadenas largas y dejaría esperando al login), porque con lecturas y escrituras sueltas varias peticiones simultáneas veían el mismo valor y se saltaban el tope. Si no se obtiene el bloqueo o la caché falla, el intento se rechaza: sin caché tampoco hay sesiones, así que dejar pasar no serviría de nada.
  var candado = null;
  var tomado = false;
  try {
    candado = LockService.getUserLock();
    tomado = candado.tryLock(2000);
  } catch (eLock) {
    tomado = false;
  }
  if (!tomado) {
    Logger.log('[WebLoginRateLimit] No se obtuvo el bloqueo; se rechaza el intento.');
    return true;
  }
  try {
    var cache = CacheService.getScriptCache();
    var celularKey = soloDigitos(celular) || '_sin_celular_';
    var ventana = Math.floor(Date.now() / (WEB_LOGIN_RATE_LIMIT_VENTANA_SEG * 1000));
    var key = 'WEBLOGINRL_' + celularKey + '_' + ventana;
    var actual = Number(cache.get(key) || 0);
    if (actual >= WEB_LOGIN_RATE_LIMIT_MAX) return true;
    cache.put(key, String(actual + 1), WEB_LOGIN_RATE_LIMIT_VENTANA_SEG + 10); // TTL un poco mayor que la ventana
    return false;
  } catch (e) {
    Logger.log('[WebLoginRateLimit] Error verificando límite, se rechaza el intento: ' + e.message);
    return true;
  } finally {
    try { candado.releaseLock(); } catch (eLib) { /* ya liberado */ }
  }
}

// _webLoginRateLimitLimpiar_(celular): §PF653 punto 4. Borra el contador de intentos de la ventana actual de ese celular después de un login correcto, para que entrar varias veces seguidas no deje fuera a quien sí tiene la clave; solo se llama con credenciales válidas, así que no ayuda a adivinar. [→ Contexto_Base_Web.md §PF653]
function _webLoginRateLimitLimpiar_(celular) {
  try {
    var celularKey = soloDigitos(celular) || '_sin_celular_';
    var ventana = Math.floor(Date.now() / (WEB_LOGIN_RATE_LIMIT_VENTANA_SEG * 1000));
    CacheService.getScriptCache().remove('WEBLOGINRL_' + celularKey + '_' + ventana);
  } catch (e) {
    Logger.log('[WebLoginRateLimit] No se pudo limpiar el contador: ' + e.message);
  }
}

// _webRespuesta429Login(): igual que _webRespuesta429() con mensaje propio de intentos de login. [→ Contexto_Base_Web.md §38B013]
function _webRespuesta429Login() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: false, error: 'Demasiados intentos de inicio de sesión. Espera unos minutos e intenta de nuevo.', code: 429 }))
    .setMimeType(ContentService.MimeType.JSON);
}

// _tokenPeticion_(e): §PF653 punto 5. Devuelve el token de la petición: solo el del cuerpo JSON de un POST (campo 'token'), o el que _leerProtegidoPorPost_() deja en e._tokenCuerpo_; desde el paso 2 (5-dic-2026) ya NO se lee de la URL (?token=), para que no quede en historial, registros ni Referer: un ?token= recibe 401. El cuerpo se lee una sola vez por petición (queda en e._tokenCuerpo_, que un cliente no puede poner: no viaja en la petición). Devuelve '' si no hay; quien compara debe seguir usando _igualConstante_() contra un secreto no vacío. DASHBOARD_TOKEN y WEB_MEMBER_TOKEN no pasan por aquí (siguen por URL, a propósito). [→ Contexto_Base_Web.md §PF653]
function _tokenPeticion_(e) {
  if (!e) return '';
  if (typeof e._tokenCuerpo_ === 'string') return e._tokenCuerpo_;
  var tokenCuerpo = '';
  try {
    var crudo = e.postData && e.postData.contents;
    if (typeof crudo === 'string' && crudo.charAt(0) === '{') {
      var objCuerpo = JSON.parse(crudo);
      if (objCuerpo && typeof objCuerpo.token === 'string') tokenCuerpo = objCuerpo.token;
    }
  } catch (errTokCuerpo) { tokenCuerpo = ''; }
  e._tokenCuerpo_ = tokenCuerpo;
  return tokenCuerpo;
}

// _igualConstante_(a, b): §PF653 punto 5. Compara dos textos recorriendo siempre el largo del mayor, para que el tiempo no dependa de en qué posición difieren; devuelve true también si ambos están vacíos, así que quien la llama debe exigir antes que el secreto no esté vacío. [→ Contexto_Base_Web.md §PF653]
function _igualConstante_(a, b) {
  a = String(a === undefined || a === null ? '' : a);
  b = String(b === undefined || b === null ? '' : b);
  var largo = Math.max(a.length, b.length);
  var dif = a.length ^ b.length;
  for (var i = 0; i < largo; i++) {
    dif |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return dif === 0;
}

// ----- §PF653 punto 8: turno de escritura de las acciones de administrador -----
// Dos administradores que guardan a la vez (torneos, sorteos, cambios de rango, permisos, vetos...) leían la hoja, modificaban y escribían sin que nada los ordenara, y el segundo podía pisar al primero. El turno los pone en fila. NO retiene LockService durante la acción: las cadenas programadas (runGuerra, runAll...) toman ese mismo bloqueo unos segundos para registrarse y una acción web larga las haría cancelarse. Por eso el turno es una propiedad de script con dueño y caducidad, que se toma y se suelta con el bloqueo de script solo unos milisegundos (mismo patrón que _adquirirLockEjecucion(), 00_Main.gs). No protege contra lo que escriben las cadenas programadas: eso queda como estaba.
var WEB_TURNO_ESCRITURA_PROP = 'WEB_ESCRITURA_ADMIN_EN_CURSO';
var WEB_TURNO_ESCRITURA_ESPERA_MS = 25000;   // cuánto espera quien llega con el turno ocupado
var WEB_TURNO_ESCRITURA_MAX_MS = 360000;     // 6 min = tope de una ejecución web; pasado ese tiempo el dueño ya no puede seguir vivo

// _webTomarTurnoEscritura_(accion): devuelve el identificador del turno tomado o '' si no se pudo en WEB_TURNO_ESCRITURA_ESPERA_MS. Un turno más viejo que WEB_TURNO_ESCRITURA_MAX_MS se da por abandonado (ejecución cortada por tiempo).
function _webTomarTurnoEscritura_(accion) {
  var dueno = Utilities.getUuid();
  var limite = Date.now() + WEB_TURNO_ESCRITURA_ESPERA_MS;
  while (true) {
    var mini = LockService.getScriptLock();
    var tomado = false;
    if (mini.tryLock(3000)) {
      try {
        var props = PropertiesService.getScriptProperties();
        var raw = props.getProperty(WEB_TURNO_ESCRITURA_PROP);
        var libre = true;
        if (raw) {
          try {
            var info = JSON.parse(raw);
            libre = !(Date.now() - Number(info.inicio) < WEB_TURNO_ESCRITURA_MAX_MS);
          } catch (eInfo) {
            libre = true; // propiedad corrupta: se sobrescribe
          }
        }
        if (libre) {
          props.setProperty(WEB_TURNO_ESCRITURA_PROP, JSON.stringify({ dueno: dueno, accion: String(accion || ''), inicio: Date.now() }));
          tomado = true;
        }
      } finally {
        mini.releaseLock();
      }
    }
    if (tomado) return dueno;
    if (Date.now() >= limite) return '';
    Utilities.sleep(500);
  }
}

// _webSoltarTurnoEscritura_(dueno): borra el turno solo si sigue siendo de este dueño (si caducó y otro lo tomó, no se toca). Nunca lanza error.
function _webSoltarTurnoEscritura_(dueno) {
  try {
    var mini = LockService.getScriptLock();
    var tieneMini = mini.tryLock(3000);
    try {
      var props = PropertiesService.getScriptProperties();
      var raw = props.getProperty(WEB_TURNO_ESCRITURA_PROP);
      if (raw) {
        var info = null;
        try { info = JSON.parse(raw); } catch (eInfo) { info = null; }
        if (info && info.dueno === dueno) props.deleteProperty(WEB_TURNO_ESCRITURA_PROP);
      }
    } finally {
      if (tieneMini) mini.releaseLock();
    }
  } catch (e) {
    Logger.log('[Web] No se pudo soltar el turno de escritura (caduca solo): ' + e);
  }
}

// _webConTurnoEscritura_(token, accion, fn): ejecuta fn() con el turno de escritura. Sin sesión válida no toma turno (fn() devuelve su propio error de sesión sin escribir), para que quien no es administrador no pueda ocupar el turno. Si el turno sigue ocupado tras la espera, devuelve un error claro y no ejecuta fn(). Si falla el propio mecanismo (Script Properties o bloqueo no disponibles) se registra y se ejecuta fn() como antes de este cambio, para no dejar sin escribir a los administradores por un fallo de infraestructura.
function _webConTurnoEscritura_(token, accion, fn) {
  if (!_webAuthValidar(token)) return fn();
  var turno = '';
  try {
    turno = _webTomarTurnoEscritura_(accion);
  } catch (eTurno) {
    Logger.log('[Web] Turno de escritura no disponible, se sigue sin él (' + accion + '): ' + eTurno);
    return fn();
  }
  if (!turno) {
    return { ok: false, error: 'Otro administrador está guardando en este momento. Espera unos segundos e intenta de nuevo.' };
  }
  try {
    return fn();
  } finally {
    _webSoltarTurnoEscritura_(turno);
  }
}

// _webMarcarSesionVencida(resultado, sessionToken, esAdminValido): agrega sesionVencida:true (copia superficial) cuando llega un sessionToken no vacío e inválido; no toca errores ni no-objetos; se aplica en doGet() después de las cachés (03-oct-2026, tanda 3). [→ Contexto_Base_Web.md §38B014]
function _webMarcarSesionVencida(resultado, sessionToken, esAdminValido) {
  try {
    if (!sessionToken) return resultado;
    if (!resultado || typeof resultado !== 'object' || Array.isArray(resultado)) return resultado;
    if (resultado.error) return resultado;
    var valido = (typeof esAdminValido === 'boolean') ? esAdminValido : !!_webAuthValidar(sessionToken);
    if (valido) return resultado;
    var copia = {};
    for (var k in resultado) {
      if (Object.prototype.hasOwnProperty.call(resultado, k)) copia[k] = resultado[k];
    }
    copia.sesionVencida = true;
    return copia;
  } catch (err) {
    Logger.log('[Web] _webMarcarSesionVencida: ' + err.toString());
    return resultado;
  }
}

// ----- Contactos (JSON protegido por token) -----

// _generarJsonContactos(): lista de contactos activos Terna con celular o Usuario_Wsp { tag, nombre, jugador, clan, clan_tag, codigo_clan, prefijo, celular, telefono_completo, usuario_wsp }; codigo_clan puede ser null; lee Directorio en formato DC (60 columnas) con _leerDirectorioFisicoComoDC() y cae a Backup_Directorio.csv (FIX 15-sep-2026, barrido web->CSV). Detalle de fixes en el .md. [→ Contexto_Base_Web.md §38B102]
function _generarJsonContactos() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);

  var data;
  if (sh && sh.getLastRow() >= 2) {
    data = _leerDirectorioFisicoComoDC(ss);
  } else {
    var lecturaDirContactos = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.DIRECTORIO, 'Backup_Directorio.csv', DIR_TOTAL_COLS);
    data = (lecturaDirContactos.origen === 'csv') ? lecturaDirContactos.filas : [];
  }
  if (!data || !data.length) return [];

  var lista = [];

  // FIX: mapa de códigos de clan leído UNA vez antes del loop. [→ Contexto_Base_Web.md §38B103]
  var mapaCodigosClan = _leerMapaCodigosClanContactos();

  for (var i = 0; i < data.length; i++) {
    var estado  = String(data[i][DC.ESTADO   - 1] || '');
    var clanTag = String(data[i][DC.CLAN_TAG - 1] || '');
    var cel     = String(data[i][DC.CELULAR  - 1] || '').trim();

    if (estado !== 'Activo') continue;
    if (CFG.TERNA_TAGS.indexOf(clanTag) < 0) continue;
    var celLimpio = cel.replace(/\D/g, '');
    if (celLimpio === '0') celLimpio = '';
    var usuarioWsp = _limpiarUsuarioWsp_(data[i][DC.USUARIO_WSP - 1]); // [→ Contexto_Base_Web.md §PF643]
    if (!celLimpio && !usuarioWsp) continue;

    var prefijo   = String(data[i][DC.PREFIJO - 1] || CFG.PREFIJO_DEFAULT || '51').replace(/\D/g, '');

    // FIX: codigo_clan de cada ClanTag (null si el clan aún no tiene código). [→ Contexto_Base_Web.md §38B104]
    var codigoClan = clanTag
      ? (mapaCodigosClan[_normalizarClanTagContactos(clanTag)] || null)
      : null;

    lista.push({
      tag:               String(data[i][DC.TAG     - 1] || ''),
      nombre:            String(data[i][DC.NOMBRE  - 1] || ''),
      jugador:           String(data[i][DC.JUGADOR - 1] || ''),
      clan:              String(data[i][DC.CLAN    - 1] || ''),
      clan_tag:          clanTag,
      codigo_clan:       codigoClan,
      prefijo:           prefijo,
      celular:           celLimpio,
      telefono_completo: celLimpio ? '+' + prefijo + celLimpio : '',
      usuario_wsp:       usuarioWsp
    });
  }

  // Ordena por clan (orden de TERNA_TAGS) y luego por nombre. [→ Contexto_Base_Web.md §38B105]
  lista.sort(function(a, b) {
    var oA = CFG.TERNA_TAGS.indexOf(
      _getClanTagByName(a.clan));
    var oB = CFG.TERNA_TAGS.indexOf(
      _getClanTagByName(b.clan));
    if (oA !== oB) return oA - oB;
    return String(a.nombre).localeCompare(String(b.nombre));
  });

  return lista;
}

// _normalizarClanTagContactos(tag): normaliza ClanTag (sin '#', sin espacios, mayúsculas) igual que normalizarClanTag() de 16_ContactsSync.gs; está duplicada porque la original es un closure local dentro de SincronizarContactosNube(). [→ Contexto_Base_Web.md §38B100]
function _normalizarClanTagContactos(tag) {
  return String(tag || '').replace(/#/g, '').trim().toUpperCase();
}

// _leerMapaCodigosClanContactos(): lee (sin escribir) CLAN_CODIGOS_MAP de las Propiedades del Script, que mantiene SincronizarContactosNube() (16_ContactsSync.gs); nunca asigna códigos nuevos (evita condición de carrera); devuelve undefined para clanes aún sin código. [→ Contexto_Base_Web.md §38B101]
function _leerMapaCodigosClanContactos() {
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty('CLAN_CODIGOS_MAP');
  return raw ? JSON.parse(raw) : {};
}

// _getClanTagByName(clanName): tag de un clan por nombre, para ordenar por TERNA_TAGS; '' si no existe. [→ Contexto_Base_Web.md §38B194]
function _getClanTagByName(clanName) {
  // §PF403 (6-nov-2026): delega en el resolvedor unico (_mapaNombreClanATagTerna(), 14_Nuevos_RoyaleAPI.gs: hoja Clan o CFG.CLAN_NOMBRES_FALLBACK). Antes leia CACHE_CLAN_DATA, que las consultas web no llenan, y devolvia '' siempre. El nombre se compara sin mayusculas ni espacios de los bordes; '' si no es un clan Terna. Es un respaldo por nombre (regla 2 del plan Clanes por Tag): quien ya tenga el Tag debe usar el Tag.
  var nombre = String(clanName === undefined || clanName === null ? '' : clanName).trim().toLowerCase();
  if (!nombre) return '';
  var mapa = _mapaNombreClanATagTerna();
  return Object.prototype.hasOwnProperty.call(mapa, nombre) ? mapa[nombre] : '';
}

// ----- Dashboard de administradores: HTML y armado de los datos -----

// _generarDashboardHtml(): arma la página HTML completa del dashboard (mobile-first, sin dependencias externas) desde _getDatosDashboard(). [→ Contexto_Base_Web.md §38B195]
function _generarDashboardHtml() {
  var d   = _getDatosDashboard();
  var ctx = d.ctx;
  var e   = _escapeHtmlDash;

  var etapaTexto  = ctx.esDiaGuerra ? 'GUERRA' : 'ENTRENAMIENTO';
  var etapaColor  = ctx.esDiaGuerra ? '#e53935' : '#1e88e5';
  var diaNombre   = diaLetraANombre(ctx.diaLetra);

  // ---- Bloque: Estado de guerra por clan ----
  var clanesOrdenNombres = Object.keys(d.guerraPorClan).sort();
  var htmlGuerra = '';
  if (clanesOrdenNombres.length === 0) {
    htmlGuerra = '<p class="vacio">Sin datos de guerra para hoy todavía.</p>';
  } else {
    clanesOrdenNombres.forEach(function(clanNombre) {
      var g = d.guerraPorClan[clanNombre];
      var barcosHtml = g.barcos > 0
        ? '<span class="badge badge-alerta">⚠️ ' + g.barcos + ' barco(s)</span>'
        : '';
      htmlGuerra +=
        '<div class="card">' +
          '<div class="card-titulo">' + e(clanNombre) + '</div>' +
          '<div class="card-fila"><span>Atacaron hoy</span><b>' + g.atacaron + ' / ' + g.totalHoy + '</b></div>' +
          '<div class="card-fila"><span>Ataques usados</span><b>' + g.ataques + '</b></div>' +
          '<div class="card-fila"><span>Medallas del día</span><b>' + g.fame.toLocaleString('es-PE') + '</b></div>' +
          (barcosHtml ? '<div class="card-fila">' + barcosHtml + '</div>' : '') +
        '</div>';
    });
  }

  // ---- Bloque: Pendientes de atacar ----
  var htmlPendientes;
  if (!ctx.esDiaGuerra) {
    htmlPendientes = '<p class="vacio">Hoy es día de entrenamiento — no hay ataques de guerra pendientes.</p>';
  } else if (d.pendientes.length === 0) {
    htmlPendientes = '<p class="vacio">🎉 Nadie tiene ataques pendientes.</p>';
  } else {
    var pendPorClan = {};
    d.pendientes.forEach(function(p) {
      if (!pendPorClan[p.clan]) pendPorClan[p.clan] = [];
      pendPorClan[p.clan].push(p);
    });
    htmlPendientes = Object.keys(pendPorClan).sort().map(function(clanNombre) {
      var filas = pendPorClan[clanNombre].map(function(p) {
        return '<div class="lista-fila"><span>' + e(p.nombre) + '</span>' +
               '<b class="faltan">' + p.faltantes + ' ataque(s)</b></div>';
      }).join('');
      return '<div class="card"><div class="card-titulo">' + e(clanNombre) + '</div>' + filas + '</div>';
    }).join('');
  }

  // ---- Bloque: Resumen de Directorio ----
  var clanesResumen = Object.keys(d.resumenClanes).sort();
  var totalActivos  = clanesResumen.reduce(function(acc, c) { return acc + d.resumenClanes[c]; }, 0);
  var htmlResumen = '<div class="card">' +
    clanesResumen.map(function(clanNombre) {
      return '<div class="card-fila"><span>' + e(clanNombre) + '</span><b>' + d.resumenClanes[clanNombre] + '</b></div>';
    }).join('') +
    '<div class="card-fila total"><span>Total activos</span><b>' + totalActivos + '</b></div>' +
  '</div>';

  // ---- Bloque: Miembros nuevos (con links RoyaleAPI / CWStats) ----
  var htmlNuevos;
  if (d.nuevos.length === 0) {
    htmlNuevos = '<p class="vacio">No hay miembros nuevos por revisar.</p>';
  } else {
    htmlNuevos = d.nuevos.map(function(n) {
      // FIX 08-oct-2026: n.fechaIng puede llegar como texto (lectura desde Backup_Directorio.csv) y formatDate solo acepta Date; se convierte con _parseSpanishDate() y, si no es una fecha valida, se muestra tal cual.
      var fIngDate = (n.fechaIng instanceof Date) ? n.fechaIng : (n.fechaIng ? _parseSpanishDate(n.fechaIng) : null);
      var fechaTxt = (fIngDate instanceof Date && !isNaN(fIngDate.getTime()))
        ? Utilities.formatDate(fIngDate, Session.getScriptTimeZone() || 'America/Lima', 'dd/MM/yyyy')
        : (n.fechaIng ? String(n.fechaIng) : '—');
      return '<div class="card">' +
        '<div class="card-titulo">' + e(n.nombre) + ' <span class="tag-chip">' + e(n.tag) + '</span></div>' +
        '<div class="card-fila"><span>Clan</span><b>' + e(n.clan) + '</b></div>' +
        '<div class="card-fila"><span>Ingresó</span><b>' + fechaTxt + '</b></div>' +
        '<div class="links-fila">' +
          '<a class="btn-link" href="' + n.royaleApi + '" target="_blank" rel="noopener">RoyaleAPI</a>' +
          '<a class="btn-link" href="' + n.cwstats + '" target="_blank" rel="noopener">CWStats</a>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  var actualizado = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'America/Lima', 'dd/MM/yyyy HH:mm');

  return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">' +
'<meta name="viewport" content="width=device-width, initial-scale=1">' +
'<title>Dashboard - Familia Terna</title>' +
'<style>' +
'  * { box-sizing: border-box; }' +
'  body { margin:0; padding:0; background:#f2f2f5; font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif; color:#222; }' +
'  header { background:#1a1a2e; color:#fff; padding:20px 16px 24px; text-align:center; }' +
'  header h1 { margin:0 0 6px; font-size:20px; }' +
'  header .sub { font-size:13px; opacity:0.85; }' +
'  .etapa-badge { display:inline-block; margin-top:10px; padding:5px 14px; border-radius:999px; font-weight:bold; font-size:13px; color:#fff; }' +
'  main { max-width:640px; margin:-16px auto 0; padding:0 12px 32px; }' +
'  section { margin-top:20px; }' +
'  section h2 { font-size:15px; text-transform:uppercase; letter-spacing:0.5px; color:#555; margin:0 0 10px 4px; }' +
'  .card { background:#fff; border-radius:12px; padding:14px 16px; margin-bottom:10px; box-shadow:0 1px 3px rgba(0,0,0,0.08); }' +
'  .card-titulo { font-weight:bold; font-size:15px; margin-bottom:8px; display:flex; align-items:center; gap:8px; flex-wrap:wrap; }' +
'  .card-fila { display:flex; justify-content:space-between; padding:4px 0; font-size:14px; border-bottom:1px solid #f0f0f0; }' +
'  .card-fila:last-child { border-bottom:none; }' +
'  .card-fila.total { font-weight:bold; border-top:2px solid #eee; margin-top:4px; padding-top:8px; }' +
'  .lista-fila { display:flex; justify-content:space-between; padding:6px 0; font-size:14px; border-bottom:1px solid #f5f5f5; }' +
'  .lista-fila:last-child { border-bottom:none; }' +
'  .faltan { color:#e53935; }' +
'  .badge { display:inline-block; padding:3px 10px; border-radius:999px; font-size:12px; font-weight:bold; }' +
'  .badge-alerta { background:#ffebee; color:#c62828; }' +
'  .tag-chip { font-weight:normal; font-size:12px; color:#777; background:#f0f0f0; padding:2px 8px; border-radius:999px; }' +
'  .links-fila { display:flex; gap:8px; margin-top:10px; }' +
'  .btn-link { flex:1; text-align:center; padding:8px 0; border-radius:8px; background:#1a1a2e; color:#fff; text-decoration:none; font-size:13px; font-weight:bold; }' +
'  .vacio { color:#777; font-size:14px; background:#fff; border-radius:12px; padding:16px; text-align:center; }' +
'  footer { text-align:center; font-size:12px; color:#999; padding:20px 0 8px; }' +
'</style></head><body>' +
'<header>' +
  '<h1>👑 Dashboard Familia Terna</h1>' +
  '<div class="sub">Temporada ' + ctx.temporada + ' · Semana ' + (ctx.sectionIndex + 1) + ' · ' + diaNombre + '</div>' +
  '<span class="etapa-badge" style="background:' + etapaColor + '">' + etapaTexto + '</span>' +
'</header>' +
'<main>' +
  '<section><h2>⚔️ Estado de guerra hoy</h2>' + htmlGuerra + '</section>' +
  '<section><h2>⏳ Pendientes de atacar</h2>' + htmlPendientes + '</section>' +
  '<section><h2>👥 Miembros activos por clan</h2>' + htmlResumen + '</section>' +
  '<section><h2>🆕 Miembros nuevos</h2>' + htmlNuevos + '</section>' +
'</main>' +
'<footer>Actualizado: ' + actualizado + '</footer>' +
'</body></html>';
}

// _escapeHtmlDash(s): escapa texto dinámico antes de insertarlo en el HTML del dashboard. [→ Contexto_Base_Web.md §38B190]
function _escapeHtmlDash(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// C) DASHBOARD DE ADMINISTRADORES (doGet ?dashboard=1): HTML de solo lectura para celular, lee las hojas ya actualizadas (Guerra/Pendientes/Directorio) sin llamar a la API de Clash Royale. [→ Contexto_Base_Web.md §38B106]
// _getDatosDashboard(): arma el objeto del dashboard (ctx, guerraPorClan, diasSemanaGuerra, pendientes, resumenClanes, valoresDiarios*, controlTemporada*, temporadasDisponibles, nuevos, tiempos); lista completa de campos y fixes (05, 07, 09, 10-sep y 05-oct-2026) en el .md. [→ Contexto_Base_Web.md §38B107]
function _getDatosDashboard(opciones) {
  // §PF674 (6-dic-2026): con `opciones.etapas` (solo el paso 8 de runGuerra) las etapas pesadas se guardan si NO queda tiempo para la siguiente y la tanda próxima las reutiliza; si alcanza el tiempo corre todo de una vez, como siempre. Devuelve null cuando se cortó por falta de tiempo (el caller deja la publicación para la próxima tanda). Sin `opciones` no cambia nada.
  _guerraMemoIniciar_();
  _DASH_MEMO = {};
  var conEtapas = !!(opciones && opciones.etapas === true);
  _DASH_ETAPAS_ = conEtapas ? { limiteMs: Number(opciones.limiteMs) || 0, ctxClave: '', hechas: {}, reusadas: {} } : null;
  try {
    var resultado = _getDatosDashboardCalcular_();
    if (conEtapas) _dashEtapasBorrar_(_DASH_ETAPAS_); // terminó: lo guardado ya no sirve
    return resultado;
  } catch (eEtapas) {
    if (conEtapas && eEtapas && eEtapas.dashSinTiempo === true) return null;
    throw eEtapas;
  } finally {
    _guerraMemoTerminar_();
    _DASH_MEMO = null;
    _DASH_T = null;
    _DASH_ETAPAS_ = null;
  }
}

// _getDatosDashboardCalcular_(): cuerpo original de _getDatosDashboard(), separado el 19-sep-2026 solo para envolverlo con la memo por ejecución de Backup_Guerra.csv; su lógica no cambió. [→ Contexto_Base_Web.md §38B117]
function _getDatosDashboardCalcular_() {
  var _tDash = _dashTiempoIniciar_();
  _DASH_T = _tDash;
  var ss  = _getSs();
  var ctx = _getCtx();
  if (_DASH_ETAPAS_) _DASH_ETAPAS_.ctxClave = String(ctx.temporada) + '|' + String(ctx.periodIndex); // §PF674: lo guardado solo vale para este mismo periodo
  _dashTiempoMarca_(_tDash, 'ctx');

  // Guerra de HOY por clan. FIX 09-sep-2026: `totalHoy` ya no cuenta filas de la hoja Guerra sino los Activos de Directorio (se fija más abajo, igual que resumenClanes); ataques/fame/barcos/atacaron siguen siendo datos reales de hoy. [→ Contexto_Base_Web.md §38B118]
  var guerraPorClan = {};
  var shGuerra = ss.getSheetByName(CFG.SHEETS.GUERRA);
  var dataGuerra;
  // 19-sep-2026: `true` solo si dataGuerra salió de la hoja viva; permite reusar la lectura en _construirIngresosRecientesUnificado() sin leer Guerra dos veces (con el CSV de respaldo no se reusa). [→ Contexto_Base_Web.md §38B119]
  var dataGuerraDeHoja = false;
  if (shGuerra && shGuerra.getLastRow() >= 2) {
    dataGuerra = shGuerra.getRange(2, 1, shGuerra.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues();
    dataGuerraDeHoja = true;
    // 19-sep-2026: mismas filas y rango que _getDatosGuerraDesdeHojaParaControl() (22_ControlCalendario.gs); se comparten para no releer la hoja. [→ Contexto_Base_Web.md §38B120]
    if (_GUERRA_MEMO_ACTIVO) _GUERRA_HOJA_MEMO = dataGuerra;
  } else {
    // FASE 15-sep-2026 (fallback web->CSV): Backup_Guerra.csv se arma posicionalmente con el mismo orden GC que la hoja (_syncGuerraCSV(), 05_Backup_CSV.gs); los campos usados son numéricos o texto, no hace falta reconstruir Date. [→ Contexto_Base_Web.md §38B121]
    var lecturaGuerraDash = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.GUERRA, 'Backup_Guerra.csv', GUERRA_TOTAL_COLS);
    dataGuerra = lecturaGuerraDash.filas;
  }
  // FIX 05-oct-2026 (resultados del domingo congelados): fuera de día de guerra (lun-mié) TODOS los clanes se agregan desde el último día de guerra jugado, hasta que empiece la del jueves; si ese domingo no tiene filas en la temporada vigente, se usa el último día con datos de temporadas anteriores. En día de guerra solo cuenta hoy. [→ Contexto_Base_Web.md §38B122]
  var guerraTempObjetivo = String(ctx.temporada);
  var guerraPIdxObjetivo = ctx.periodIndex;
  var guerraCongelada = false;
  var guerraCongeladaLetra = null;   // J/V/S/D del dia mostrado mientras esta congelado (null en dia de guerra)
  var guerraFilasObjetivo = dataGuerra; // filas de las que se suma el periodo objetivo
  if (dataGuerra && !ctx.esDiaGuerra) {
    guerraCongelada = true;
    // 2da versión (05-oct-2026): la hoja Guerra solo trae la temporada vigente; el CSV se lee únicamente si la hoja no tiene un día de guerra útil de la temporada vigente. [→ Contexto_Base_Web.md §38B123]
    var elegido = _elegirPeriodoGuerraCongelado_(dataGuerra, null, ctx);
    var csvPorTemp = null;
    if (!elegido || !elegido.valido || String(elegido.temporada) !== String(ctx.temporada)) {
      try { csvPorTemp = _leerGuerraCsvAgrupado_().porTemporada; }
      catch (eCsvCong) { Logger.log('[Guerra de hoy] No se pudo leer Backup_Guerra.csv para el congelado: ' + eCsvCong.message); }
      if (csvPorTemp) elegido = _elegirPeriodoGuerraCongelado_(dataGuerra, csvPorTemp, ctx);
    }
    if (elegido) {
      guerraTempObjetivo    = String(elegido.temporada);
      guerraPIdxObjetivo    = elegido.periodIndex;
      guerraCongeladaLetra  = elegido.letra;
      if (guerraTempObjetivo !== String(ctx.temporada) && csvPorTemp) guerraFilasObjetivo = csvPorTemp[guerraTempObjetivo] || [];
    }
  }
  // FIX 14-oct-2026 (pedido del usuario: la cabecera mostraba 30,700 / 30,300 / 31,850 y luego 123,000 el domingo, y barcos 0 / 4 / 4 / 12): GC.FAME y GC.BARCOS son acumulados de TODA la semana, no del día; sumarlos tal cual hacía que la cabecera mostrara el acumulado hasta ese día (el domingo, la semana completa). Ahora fame y barcos del día = acumulado del día objetivo menos el del día anterior del mismo Tag+Clan (en el jueves el anterior es 0), con el mismo tope de 900 por jugador y día que 'Valores diarios'. [→ Contexto_Base_Web.md §38B118]
  var guerraFameAcumDia = {};   // clave tag|clan|periodIndex -> fame acumulado de la semana
  var guerraBarcosAcumDia = {}; // idem para barcos
  var guerraAyerValido = (Number(guerraPIdxObjetivo) % 7) > 3; // viernes a domingo; el jueves no tiene "ayer" dentro de la semana
  if (guerraFilasObjetivo && guerraAyerValido) {
    for (var iAc = 0; iAc < guerraFilasObjetivo.length; iAc++) {
      var pIdxAc = Number(guerraFilasObjetivo[iAc][GC.PERIOD_IDX - 1]) || 0;
      if (pIdxAc !== guerraPIdxObjetivo && pIdxAc !== guerraPIdxObjetivo - 1) continue;
      if (String(guerraFilasObjetivo[iAc][GC.TEMPORADA - 1] || '') !== guerraTempObjetivo) continue;
      var claveAc = String(guerraFilasObjetivo[iAc][GC.TAG - 1] || '') + '|' + String(guerraFilasObjetivo[iAc][GC.CLAN - 1] || 'Sin clan') + '|' + pIdxAc;
      guerraFameAcumDia[claveAc]   = Number(guerraFilasObjetivo[iAc][GC.FAME - 1]) || 0;
      guerraBarcosAcumDia[claveAc] = Math.max(guerraBarcosAcumDia[claveAc] || 0, Number(guerraFilasObjetivo[iAc][GC.BARCOS - 1]) || 0);
    }
  }
  if (guerraFilasObjetivo) {
    for (var i = 0; i < guerraFilasObjetivo.length; i++) {
      var pIdx = Number(guerraFilasObjetivo[i][GC.PERIOD_IDX - 1]) || 0;
      // FIX 04-sep-2026: faltaba filtrar por TEMPORADA además de PERIOD_IDX (se reinicia cada temporada), lo que inflaba ataques/fame/barcos con filas de temporadas anteriores. [→ Contexto_Base_Web.md §38B124]
      if (pIdx !== guerraPIdxObjetivo) continue; // Solo el día de hoy (o, en entrenamiento, el último día de guerra jugado)
      if (String(guerraFilasObjetivo[i][GC.TEMPORADA - 1] || '') !== guerraTempObjetivo) continue; // Solo la temporada actual (o la del último día de guerra)

      var clanNombreG = String(guerraFilasObjetivo[i][GC.CLAN - 1] || 'Sin clan');
      if (!guerraPorClan[clanNombreG]) {
        guerraPorClan[clanNombreG] = { ataques: 0, fame: 0, barcos: 0, atacaron: 0, totalHoy: 0 };
      }
      var g = guerraPorClan[clanNombreG];
      var ataqHoyG = Number(guerraFilasObjetivo[i][GC.ATAQUES_HOY - 1]) || 0;
      g.ataques += ataqHoyG;
      // FIX 14-oct-2026: fame y barcos del DÍA (acumulado de hoy menos el de ayer del mismo Tag+Clan), no el acumulado de la semana. [→ Contexto_Base_Web.md §38B118]
      var fameAcumHoyG   = Number(guerraFilasObjetivo[i][GC.FAME   - 1]) || 0;
      var barcosAcumHoyG = Number(guerraFilasObjetivo[i][GC.BARCOS - 1]) || 0;
      var fameAcumAyerG = 0, barcosAcumAyerG = 0;
      if (guerraAyerValido) {
        var claveAyerG = String(guerraFilasObjetivo[i][GC.TAG - 1] || '') + '|' + clanNombreG + '|' + (pIdx - 1);
        fameAcumAyerG   = guerraFameAcumDia[claveAyerG]   || 0;
        barcosAcumAyerG = guerraBarcosAcumDia[claveAyerG] || 0;
      }
      g.fame    += Math.min(Math.max(fameAcumHoyG - fameAcumAyerG, 0), 900);
      g.barcos  += Math.max(barcosAcumHoyG - barcosAcumAyerG, 0);
      if (ataqHoyG > 0) g.atacaron++;
      // `totalHoy` ya no se incrementa aquí; se sobreescribe más abajo con el conteo real de Activos de Directorio. [→ Contexto_Base_Web.md §38B125]
    }
  }

  // NUEVO 05-oct-2026: marca `metaCruzada` por clan en 'Guerra de hoy'; solo en día de guerra, nunca jueves ni coliseo; usa SOLO _cruceMetaDesdeGuerraLogs_() (en memoria, sin JSON de Drive ni cache de API); campo aditivo, solo `true`; si falla se ignora. VERIFICAR el tiempo de ?dashboard=json tras desplegar. [→ Contexto_Base_Web.md §38B126]
  if (ctx.esDiaGuerra && _pIdxPuedeSerDiaOpcional_(ctx.periodIndex)) { // PF599 (30-nov-2026): solo el domingo. Antes (07-oct-2026): viernes a domingo se evalúan con Guerra_Logs (criterio unificado con _diasOpcionalesClanSemana_()). [→ Contexto_Base_Web.md §38B127]
    try {
      if (!_esPeriodoDeColiseo_(ctx.temporada, ctx.periodIndex)) {
        Object.keys(guerraPorClan).forEach(function (clanNombreM) {
          if (_cruceMetaDesdeGuerraLogs_(clanNombreM, ctx.periodIndex, ctx.temporada) === true) guerraPorClan[clanNombreM].metaCruzada = true;
        });
      }
    } catch (eMeta) {
      Logger.log('[Guerra de hoy] No se pudo evaluar meta cruzada: ' + eMeta.message);
    }
  }

  // ---- Pendientes de atacar (ya calculado por updatePendientesSheet()) ----
  var pendientes = [];
  var shPend = ss.getSheetByName(CFG.SHEETS.PENDIENTES);
  var dataPend;
  if (shPend && shPend.getLastRow() >= 2) {
    // Pendientes tiene 10 columnas reales (N°|Tag|Nombre|Nom_Multi|Préstamo|Clan|Faltantes|Celular|WSP|RoyaleAPI); este bloque solo usa las primeras 7. [→ Contexto_Base_Web.md §38B128]
    dataPend = shPend.getRange(2, 1, shPend.getLastRow() - 1, 7).getValues();
  } else {
    // FASE 15-sep-2026 (fallback web->CSV): Backup_Pendientes.csv ya existe (balde genérico de hojas derivadas, lectura posicional) y está en el mismo orden que la hoja; solo faltaba conectar este fallback; totalCols=7 recorta igual que getRange(...,7). [→ Contexto_Base_Web.md §38B129]
    var lecturaPend = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.PENDIENTES, 'Backup_Pendientes.csv', 7);
    dataPend = lecturaPend.filas;
  }
  if (dataPend) {
    for (var j = 0; j < dataPend.length; j++) {
      var tagP = String(dataPend[j][1] || '').trim();
      if (!tagP) continue;
      pendientes.push({
        tag:       tagP,
        nombre:    String(dataPend[j][2] || ''),
        nomMulti:  String(dataPend[j][3] || ''),
        prestamo:  String(dataPend[j][4] || ''),
        clan:      String(dataPend[j][5] || ''),
        clanTag:   _getClanTagByName(String(dataPend[j][5] || '').trim()), // PF406: aditivo; la hoja de pendientes guarda solo el nombre del clan
        faltantes: Number(dataPend[j][6]) || 0
      });
    }
  }

  _dashTiempoMarca_(_tDash, 'guerraHoy+pendientes');

  // Fechas reales de los 4 días de guerra (Jue-Dom). FIX 28-ago/04-sep-2026: se calculan de forma determinista desde ctx.ref/ctx.temporada (calcDiaGuerraIdx(), 04_Formato_Comun.gs), sin depender de que exista fila en Guerra; el frontend sigue resaltando HOY por la letra. [→ Contexto_Base_Web.md §38B130]
  var basePeriodIndexGuerra = ctx.sectionIndex * 7 + 3; // Jueves de esta sección
  var diasSemanaGuerra = [];
  for (var dOff = 0; dOff < 4; dOff++) {
    var pIdxBuscado  = basePeriodIndexGuerra + dOff;
    var letraBuscada = periodIdxToLetra(pIdxBuscado);
    var fechaCalc    = calcDiaGuerraIdx(ctx.ref, ctx.temporada, pIdxBuscado);
    diasSemanaGuerra.push({
      letra: letraBuscada,
      fecha: (fechaCalc && !isNaN(fechaCalc.getTime())) ? fechaCalc.toISOString() : null
    });
  }

  // ---- Directorio: resumen de activos por clan ----
  var resumenClanes = {};
  var dataDir = null;
  // FIX 10-sep-2026 (columna Rango en guerra.html) y AMPLIADO 15-sep-2026: se arma un mapa Tag -> {rango, royaleApi, cwStats} con todos los tags de Directorio para completar `pendientes` (Pendientes no tiene Rango); URLs vía _webUrlPerfilExterno(); sin link la celda queda sin ícono. [→ Contexto_Base_Web.md §38B131]
  var infoDirPorTagDir = {};
  var shDir = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  // FASE 15-sep-2026 (fallback web->CSV, como _webRosterCalcular() en 37_Web_API.gs): si Directorio no está disponible se usa Backup_Directorio.csv (formato DC de 60 columnas) y se reconstruyen DC.VIGENCIA/DC.FECHA_ING como Date con _parseSpanishDate(). [→ Contexto_Base_Web.md §38B132]
  if (shDir && shDir.getLastRow() >= 2) {
    // Fase C1 (16/07/2026): la hoja física de Directorio tiene 29 columnas (orden IC); se usa _leerDirectorioFisicoComoDC() (11_DirectorioSheet.gs) para obtener el formato DC de 60 columnas con los campos de Players. [→ Contexto_Base_Web.md §38B133]
    var _tDirLec = Date.now();
    dataDir = _leerDirectorioDashboard_(ss); // 19-sep-2026: sin getRichTextValues() de Links, ver su docblock
    _dashAcum_('dir.lectura', _tDirLec);
  } else {
    var lecturaDirDash = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.DIRECTORIO, 'Backup_Directorio.csv', DIR_TOTAL_COLS);
    if (lecturaDirDash.origen === 'csv') {
      dataDir = lecturaDirDash.filas.map(function (fila) {
        var f = fila.slice();
        var vig = _parseSpanishDate(f[DC.VIGENCIA - 1]);
        if (vig instanceof Date && !isNaN(vig.getTime())) f[DC.VIGENCIA - 1] = vig;
        var fIng = _parseSpanishDate(f[DC.FECHA_ING - 1]);
        if (fIng instanceof Date && !isNaN(fIng.getTime())) f[DC.FECHA_ING - 1] = fIng;
        return f;
      });
    } else {
      dataDir = null;
    }
  }
  if (dataDir) {
    for (var k = 0; k < dataDir.length; k++) {
      var fila = dataDir[k];
      var tagDirK = String(fila[DC.TAG - 1] || '').trim().toUpperCase();
      if (tagDirK) {
        infoDirPorTagDir[tagDirK] = {
          rango:     String(fila[DC.RANGO - 1] || ''),
          royaleApi: _webUrlPerfilExterno(fila[DC.ROYALE_API - 1], 'royaleapi.com', 'player'),
          cwStats:   _webUrlPerfilExterno(fila[DC.CW_STATS   - 1], 'cwstats.com',   'player')
        };
      }
      if (String(fila[DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
      var clanNombreD = String(fila[DC.CLAN - 1] || 'Sin clan');
      resumenClanes[clanNombreD] = (resumenClanes[clanNombreD] || 0) + 1;
    }
  }
  _dashTiempoMarca_(_tDash, 'directorio');
  // Mismo FIX: con infoDirPorTagDir ya armado se completa cada pendiente con Rango/RoyaleAPI/CWStats por Tag (mayúsculas); si el tag no está queda '' y guerra.html muestra '—' o sin ícono. [→ Contexto_Base_Web.md §38B134]
  pendientes.forEach(function (p) {
    var infoP = infoDirPorTagDir[String(p.tag || '').trim().toUpperCase()] || {};
    p.rango     = infoP.rango     || '';
    p.royaleApi = infoP.royaleApi || '';
    p.cwStats   = infoP.cwStats   || '';
  });

  // FIX 09-sep-2026: con resumenClanes ya calculado se fija totalHoy de cada clan al conteo de Activos de Directorio; un clan sin filas hoy en Guerra no aparece en la tarjeta (eso no cambia). [→ Contexto_Base_Web.md §38B135]
  Object.keys(guerraPorClan).forEach(function (clanNombreG) {
    if (resumenClanes.hasOwnProperty(clanNombreG)) {
      guerraPorClan[clanNombreG].totalHoy = resumenClanes[clanNombreG];
    }
  });

  // Lista de temporadas con datos de guerra (más reciente primero), calculada aquí arriba porque _getValoresDiariosSelectores() también la necesita; ver _getTemporadasDisponibles(). [→ Contexto_Base_Web.md §38B136]
  var temporadasDisponibles = _getTemporadasDisponibles(ctx);
  _dashTiempoMarca_(_tDash, 'temporadasCSV');

  // 'Valores diarios' (antes 'Cuadrícula de Activos (Semana Actual)'). FIX 09-sep-2026: selector año -> temporada(mes) -> semana sobre TODAS las temporadas disponibles; reemplaza controlActivosSemanaActual/semanasControlActivosDisponibles/controlActivosPorSemana; reusa dataDir. [→ Contexto_Base_Web.md §38B137]
  var etapaVd = _dashEtapa_('valoresDiarios', 90000, function () { // §PF674: etapa que se guarda si no cabe la siguiente
    var _tVdSel = Date.now(); // PF627: medidores de «valoresDiarios» (83 s en frío el 3-dic-2026, sin detalle)
    var sel = dataDir ? _getValoresDiariosSelectores(ctx, temporadasDisponibles) : null;
    _dashAcum_('vd.selectores', _tVdSel);
    var porSemana = dataDir ? _getValoresDiariosPorSemana(dataDir, ctx, sel) : {};
    return { sel: sel, porSemana: porSemana };
  });
  var valoresDiariosSelectores = etapaVd.sel;
  var valoresDiariosPorSemana  = etapaVd.porSemana;

  // Panel 'tipo hoja Control_2' (valores SEMANALES de toda la temporada, frente a 'Valores diarios'); ver _getControlTemporadaPorClan(); reusa dataDir. [→ Contexto_Base_Web.md §38B138]
  _dashTiempoMarca_(_tDash, 'valoresDiarios');
  var controlTemporada = _dashEtapa_('control2Vigente', 15000, function () { // §PF674
    return dataDir ? _getControlTemporadaPorClan(ss, ctx, dataDir, ctx.temporada) : { semanas: [], porClan: {} };
  });
  _dashTiempoMarca_(_tDash, 'control2Vigente');

  // FIX 07-sep-2026: cuadrícula Control_2 completa de cada temporada ANTERIOR a la vigente (la vigente ya viaja en controlTemporadaSemanas/PorClan); ver _getControlTemporadaPorTemporada(). [→ Contexto_Base_Web.md §38B139]
  var controlTemporadaPorTemporada = _dashEtapa_('control2Historico', 30000, function () { // §PF674
    return dataDir ? _getControlTemporadaPorTemporada(ss, ctx, dataDir, temporadasDisponibles) : {};
  });

  // FIX 09-sep-2026: agrupa temporadasDisponibles por año -> temporada(mes) para el selector de Valores semanales (sin nivel de semana); ver _getControlTemporadaSelectores(); no requiere dataDir. [→ Contexto_Base_Web.md §38B140]
  _dashTiempoMarca_(_tDash, 'control2Historico');
  var controlTemporadaSelectores = _getControlTemporadaSelectores(ctx, temporadasDisponibles);

  // Panel 'Ingresos recientes'. FIX 01-sep-2026: Inicio y Guerra comparten _construirIngresosRecientesUnificado() (37_Web_API.gs); universo 100% Directorio, enriquecido con Tampermonkey; se reusan dataDir/ctx. 19-sep-2026: se le pasa la lectura de Guerra ya hecha y el cronómetro. [→ Contexto_Base_Web.md §38B141]
  var nuevos = _construirIngresosRecientesUnificado(dataDir, ctx, dataGuerraDeHoja ? dataGuerra : null, _tDash, true).map(function (c) { // §PF674: solo los 7 campos que se usan abajo
    return {
      tag:       c.tag,
      nombre:    c.nombre,
      clan:      c.clan,
      clanTag:   c.clanTag || '', // PF406: aditivo, junto a clan (viene de _construirIngresosRecientesUnificado, 37_Web_API.gs)
      fechaIng:  c.fechaIngresoISO,
      royaleApi: c.royaleApi,
      cwstats:   c.cwstats
    };
  });

  _dashTiempoMarca_(_tDash, 'ingresos');
  _dashTiempoFin_(_tDash);

  // NUEVO 05-oct-2026: horas de actualización para la web (42_Web_TiemposActualizacion.gs); el try/catch evita romper la web si se sube este archivo antes que el de tiempos (ReferenceError). [→ Contexto_Base_Web.md §38B142]
  var tiemposAct = null;
  try { tiemposAct = _tiemposActualizacionWeb_(Date.now()); }
  catch (eTiempos) { Logger.log('[Dashboard] No se pudieron armar las horas de actualizacion: ' + eTiempos.message); }

  return {
    ctx:                        ctx,
    guerraPorClan:              guerraPorClan,
    guerraCongeladaLetra:       guerraCongeladaLetra, // NUEVO 05-oct-2026: J/V/S/D del día de las tarjetas congeladas (null en día de guerra). [→ Contexto_Base_Web.md §38B143]
    diasSemanaGuerra:           diasSemanaGuerra,
    pendientes:                 pendientes,
    resumenClanes:              resumenClanes,
    valoresDiariosSelectores:   valoresDiariosSelectores,
    valoresDiariosPorSemana:    valoresDiariosPorSemana,
    controlTemporadaSemanas:    controlTemporada.semanas,
    controlTemporadaPorClan:    controlTemporada.porClan,
    temporadasDisponibles:      temporadasDisponibles,
    controlTemporadaPorTemporada: controlTemporadaPorTemporada,
    controlTemporadaSelectores: controlTemporadaSelectores,
    nuevos:                     nuevos,
    tiempos:                    tiemposAct,
    clanTagPorClan:             _dashClanTagPorClan_({   // PF411: aditivo; Tag de cada nombre de clan que usan como clave las estructuras de arriba
      guerraPorClan: guerraPorClan, resumenClanes: resumenClanes, controlPorClan: controlTemporada.porClan,
      controlPorTemporada: controlTemporadaPorTemporada, valoresPorSemana: valoresDiariosPorSemana, pendientes: pendientes
    })
  };
}

/**
 * _dashClanTagPorClan_(fuentes) [PF411]
 * Mapa { nombreDeClan: clanTag } de todos los nombres que el dashboard usa como CLAVE (guerraPorClan, resumenClanes, controlTemporadaPorClan, controlTemporadaPorTemporada[t].porClan, valoresDiariosPorSemana[t][s]) o como campo `clan` (pendientes). Esas estructuras van por nombre y no se pueden cambiar sin romper la web antigua; este mapa permite a la web agrupar por Tag sin traducir nada por su cuenta. El Tag sale del resolvedor unico (_getClanTagByName(), §PF403); un nombre que no es de un clan Terna queda con '' (criterio 4 del plan Clanes por Tag). Nunca lanza: si algo falla devuelve {} y la web cae al nombre.
 */
function _dashClanTagPorClan_(f) {
  var mapa = {};
  try {
    var agregar = function (n) {
      n = String(n === undefined || n === null ? '' : n).trim();
      if (n && !mapa.hasOwnProperty(n)) mapa[n] = _clanTagNorm_(_getClanTagByName(n));
    };
    var claves = function (o) { if (o && typeof o === 'object') Object.keys(o).forEach(agregar); };
    claves(f.guerraPorClan); claves(f.resumenClanes); claves(f.controlPorClan);
    Object.keys(f.controlPorTemporada || {}).forEach(function (t) { claves((f.controlPorTemporada[t] || {}).porClan); });
    Object.keys(f.valoresPorSemana || {}).forEach(function (t) { Object.keys(f.valoresPorSemana[t] || {}).forEach(function (sem) { claves(f.valoresPorSemana[t][sem]); }); }); // PF411b: la forma es temporada -> semana -> clan; antes se recorria un solo nivel y los indices de semana ('0'..'4') entraban como nombres de clan
    (f.pendientes || []).forEach(function (p) { if (p) agregar(p.clan); });
  } catch (e) {
    Logger.log('[Dashboard] No se pudo armar clanTagPorClan: ' + e.message);
    return {};
  }
  return mapa;
}

// _dashTiempoIniciar_() / _dashTiempoMarca_() / _dashTiempoFin_(): 19-sep-2026, cronómetro por etapas de _getDatosDashboardCalcular_(); una línea [Dashboard] con ms por etapa; no cambia resultados. [→ Contexto_Base_Web.md §38B112]
function _dashTiempoIniciar_() {
  var ahora = Date.now();
  return { t0: ahora, ult: ahora, partes: [], acum: {} };
}

// ----- §PF674: etapas del Dashboard que se guardan solo si no queda tiempo -----
var DASH_ETAPA_TTL_SEG_ = 900;      // lo guardado vale 15 min: la tanda siguiente llega en minutos y la cadena de la hora siguiente no debe reutilizarlo
var DASH_ETAPA_MARGEN_MS_ = 15000;  // reserva para guardar lo hecho antes de cortar
function _dashEtapaDuraciones_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('DASH_ETAPAS_MS') || '{}') || {}; }
  catch (e) { return {}; }
}
function _dashEtapaAnotarDuracion_(clave, ms) {
  try {
    var o = _dashEtapaDuraciones_();
    o[clave] = Math.round(ms);
    PropertiesService.getScriptProperties().setProperty('DASH_ETAPAS_MS', JSON.stringify(o));
  } catch (e) { /* la medida es solo una ayuda */ }
}
function _dashEtapasGuardarHechas_(E) {
  var guardadas = [], fallidas = [];
  for (var k in E.hechas) {
    if (!E.hechas.hasOwnProperty(k)) continue;
    var ok = _webCacheGrandeGuardar_('DASH_ETAPA_' + k, { k: E.ctxClave, t: Date.now(), v: E.hechas[k] }, DASH_ETAPA_TTL_SEG_);
    (ok ? guardadas : fallidas).push(k);
  }
  Logger.log('[Dashboard][etapas] guardadas para la tanda siguiente: ' + (guardadas.join(', ') || 'ninguna') + (fallidas.length ? ' | NO se pudieron guardar (se recalculan): ' + fallidas.join(', ') : '') +
             (Object.keys(E.reusadas).length ? ' | ya venían guardadas de antes: ' + Object.keys(E.reusadas).join(', ') : ''));
}
function _dashEtapasBorrar_(E) {
  if (!E) return;
  try {
    var cache = CacheService.getScriptCache();
    cache.removeAll(['valoresDiarios', 'control2Vigente', 'control2Historico'].map(function (k) { return 'DASH_ETAPA_' + k + '_n'; }));
  } catch (e) { /* vencen solas a los 25 min */ }
  if (Object.keys(E.reusadas).length) Logger.log('[Dashboard][etapas] terminó el Dashboard con etapas reutilizadas (' + Object.keys(E.reusadas).join(', ') + '); se borra lo guardado.');
}
// _dashEtapa_(clave, estimadoPorDefectoMs, fn): fuera de la cadena (_DASH_ETAPAS_ null) solo llama a fn(). En la cadena: reutiliza la etapa guardada por la tanda anterior; si no, mira si queda tiempo para ella (su última duración medida por 1,3 más un margen) y, si no queda, guarda las etapas ya hechas y corta con { dashSinTiempo: true }. Si queda tiempo, la calcula como siempre y NO guarda nada.
function _dashEtapa_(clave, estimadoDefMs, fn) {
  var E = _DASH_ETAPAS_;
  if (!E) return fn();
  var guardada = _webCacheGrandeLeer_('DASH_ETAPA_' + clave);
  if (guardada && guardada.k === E.ctxClave && (Date.now() - Number(guardada.t)) < DASH_ETAPA_TTL_SEG_ * 1000) {
    E.reusadas[clave] = true;
    Logger.log('[Dashboard][etapas] «' + clave + '» reutilizada: la guardó la tanda anterior hace ' + Math.round((Date.now() - Number(guardada.t)) / 1000) + ' s.');
    return guardada.v;
  }
  var est = Number(_dashEtapaDuraciones_()[clave]) || estimadoDefMs;
  var quedaMs = E.limiteMs ? (E.limiteMs - Date.now()) : Infinity;
  var necesarioMs = Math.round(est * 1.3) + DASH_ETAPA_MARGEN_MS_;
  if (quedaMs < necesarioMs) {
    Logger.log('[Dashboard][etapas] no hay tiempo para «' + clave + '»: quedan ' + Math.max(0, Math.round(quedaMs / 1000)) + ' s y hacen falta unos ' + Math.round(necesarioMs / 1000) + ' s (última vez ~' + Math.round(est / 1000) + ' s). Se guarda lo hecho y sigue en la próxima tanda.');
    _dashEtapasGuardarHechas_(E);
    throw { dashSinTiempo: true, etapa: clave };
  }
  var t = Date.now();
  var valor = fn();
  _dashEtapaAnotarDuracion_(clave, Date.now() - t);
  E.hechas[clave] = valor;
  return valor;
}

function _dashAcum_(etiqueta, desde) {
  if (!_DASH_T) return;
  var a = _DASH_T.acum[etiqueta] || { ms: 0, n: 0 };
  a.ms += (Date.now() - desde);
  a.n++;
  _DASH_T.acum[etiqueta] = a;
}

// _dashAcumResumen_(prefijo): §PF672, texto con lo acumulado hasta ahora por las etiquetas de _dashAcum_ que empiezan con el prefijo (un texto o una lista de prefijos) («ing.rivalPorTag=12,3 s/4x | …»); lo usa el latido de «ingresos» para decir qué parte pesa; solo lee, no cambia resultados.
function _dashAcumResumen_(prefijo) {
  if (!_DASH_T) return '';
  var prefijos = [].concat(prefijo);
  var partes = [];
  for (var k in _DASH_T.acum) {
    if (!prefijos.some(function (p) { return k.indexOf(p) === 0; })) continue;
    partes.push(k + '=' + _medidorSeg_(_DASH_T.acum[k].ms) + ' s/' + _DASH_T.acum[k].n + 'x');
  }
  return partes.join(' | ');
}

function _dashTiempoMarca_(t, etiqueta) {
  var ahora = Date.now();
  t.partes.push(etiqueta + '=' + (ahora - t.ult));
  // §PF655: la línea [Dashboard] con todas las etapas se escribe al terminar, y si la ejecución se corta antes no sale nunca (4-dic-2026 11:17 p.m.: ~204 s sin ninguna línea). Cada etapa que cierra deja ahora su propia línea en el momento.
  try { Logger.log('[Latido] Dashboard: terminó «' + etiqueta + '» en ' + _medidorSeg_(ahora - t.ult) + ' s | el Dashboard lleva ' + _medidorSeg_(ahora - t.t0) + ' s | ' + _medidorEjec_()); } catch (eLatidoDash) { /* solo registro */ }
  t.ult = ahora;
}

function _dashTiempoFin_(t) {
  var detalle = Object.keys(t.acum).map(function (k) { return k + '=' + t.acum[k].ms + 'ms/' + t.acum[k].n + 'x'; });
  _diagGuerraVivo_('[Dashboard] build=B3 total=' + (Date.now() - t.t0) + 'ms | ' + t.partes.join(' | ') +
                   (detalle.length ? ' || detalle: ' + detalle.join(' | ') : ''));
}

// ----- Dashboard de administradores: lectura de hojas, temporadas y semanas -----

// _leerDirectorioDashboard_(ss): 19-sep-2026, como _leerDirectorioFisicoComoDC() pero sin getRichTextValues() de Links (era lo lento); arma directo las URLs de RoyaleAPI y CWStats desde el Tag; solo lectura. [→ Contexto_Base_Web.md §38B111]
function _leerDirectorioDashboard_(ss) {
  var shDir = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (!shDir || shDir.getLastRow() < 2) return [];
  var numFilas      = shDir.getLastRow() - 1;
  var dirFisico     = shDir.getRange(2, 1, numFilas, DIR_SHEET_COLS).getValues();
  var playersPorTag = _leerHojaComoMapaPorTag(ss, CFG.SHEETS.PLAYERS, PC.TAG - 1, PLAYERS_TOTAL_COLS);
  var linksPorTag   = _leerHojaComoMapaPorTag(ss, CFG.SHEETS.LINKS, LC.TAG - 1, LINKS_TOTAL_COLS);
  var resultado = [];
  for (var i = 0; i < dirFisico.length; i++) {
    var tag  = String(dirFisico[i][IC.TAG - 1] || '').trim().toUpperCase();
    var fila = _reconstruirFilaDCDesdeFisico(dirFisico[i], playersPorTag[tag], linksPorTag[tag]);
    var linksFila = linksPorTag[tag];
    if (linksFila) {
      var tagSinHash = cleanTag(String(fila[DC.TAG - 1] || tag).trim());
      if (tagSinHash) {
        if (String(linksFila[LC.ROYALE_API - 1] || '').trim() !== '') {
          fila[DC.ROYALE_API - 1] = 'https://royaleapi.com/player/' + tagSinHash + '/';
        }
        if (String(linksFila[LC.CW_STATS - 1] || '').trim() !== '') {
          fila[DC.CW_STATS - 1] = 'https://cwstats.com/player/' + tagSinHash + '/';
        }
      }
    }
    resultado.push(fila);
  }
  return resultado;
}

// _nombreClanDesdeHojaClanDash_(clanTag): solo dentro del dashboard; lee la hoja Clan una vez por ejecución (Tag -> Nombre); '' si no está. [→ Contexto_Base_Web.md §38B110]
function _nombreClanDesdeHojaClanDash_(clanTag) {
  try {
    if (!_DASH_MEMO.nombresClan) {
      var mapa = {};
      var data = _obtenerFilasConFallbackCSV(_getSs(), CFG.SHEETS.CLAN, 'Backup_Clan.csv', CC.CONDICION).filas; // PF073: hoja viva o Backup_Clan.csv
      if (data.length) {
        for (var i = 0; i < data.length; i++) {
          var tag    = cleanTag(String(data[i][CC.CLAN_TAG - 1] || '').trim());
          var nombre = String(data[i][CC.NOMBRE - 1] || '').trim();
          if (tag && nombre) mapa[tag] = nombre;
        }
      }
      _DASH_MEMO.nombresClan = mapa;
    }
    return _DASH_MEMO.nombresClan[cleanTag(clanTag)] || '';
  } catch (e) {
    return '';
  }
}

// _getNombreClanDump(clanTag): nombre del clan desde cache o API (retrocompatibilidad). Desde 19-sep/02-oct-2026 también usa la hoja Clan dentro del dashboard y el último checkpoint de clanes en Drive antes de la API. [→ Contexto_Base_Web.md §38B191]
function _getNombreClanDump(clanTag) {
  var cached = _getClanCache(clanTag);
  if (cached && cached.info && cached.info.name) return cached.info.name;
  // 19-sep-2026 (c2.minG = 5,3 s): dentro de _getDatosDashboard() (_DASH_MEMO activo) el nombre del clan sale de la hoja Clan en vez de una llamada HTTP por clan; si no está, camino de siempre (API). [→ Contexto_Base_Web.md §38B192]
  if (_DASH_MEMO) {
    var nombreHoja = _nombreClanDesdeHojaClanDash_(clanTag);
    if (nombreHoja) return nombreHoja;
  }
  // FIX 02-oct-2026: antes de la API se usa el nombre del último checkpoint de clanes en Drive (leído una vez por ejecución), para no devolver el TAG como nombre si la API falla (500/525). [→ Contexto_Base_Web.md §38B193]
  if (_NOMBRES_CLAN_CHECKPOINT === null) {
    _NOMBRES_CLAN_CHECKPOINT = {};
    var cp = _cargarProgresoClanesSinEdad();
    if (cp) {
      for (var k in cp) {
        if (cp[k] && cp[k].info && cp[k].info.name) _NOMBRES_CLAN_CHECKPOINT[cleanTag(k)] = cp[k].info.name;
      }
    }
  }
  if (_NOMBRES_CLAN_CHECKPOINT[cleanTag(clanTag)]) return _NOMBRES_CLAN_CHECKPOINT[cleanTag(clanTag)];
  var info = _apiGet('/clans/' + encodeTag(clanTag));
  if (info && info.name) return info.name;
  return cleanTag(clanTag);
}

function _getMinGClanMapsDash_() {
  if (_DASH_MEMO) {
    if (!_DASH_MEMO.minG) _DASH_MEMO.minG = _getMinGClanMaps();
    return _DASH_MEMO.minG;
  }
  return _getMinGClanMaps();
}

// _elegirPeriodoGuerraCongelado_(dataGuerra, csvPorTemporada, ctx) — NUEVO 05-oct-2026: elige el último día de guerra jugado (hoja vigente + Backup_Guerra.csv), prefiriendo el último día con ATAQUES REALES; función pura, devuelve {temporada, periodIndex, letra, valido} o null. [→ Contexto_Base_Web.md §38B147]
function _elegirPeriodoGuerraCongelado_(dataGuerra, csvPorTemporada, ctx) {
  var periodos = {};
  var acum = function (filas) {
    for (var i = 0; i < filas.length; i++) {
      var p = Number(filas[i][GC.PERIOD_IDX - 1]) || 0;
      if (!esDiaGuerraIdx(p)) continue;
      var t = Number(filas[i][GC.TEMPORADA - 1]) || 0;
      if (!t || t > Number(ctx.temporada)) continue;
      if (t === Number(ctx.temporada) && p > ctx.periodIndex) continue; // solo periodos ya ocurridos
      var k = t + '|' + p;
      var x = periodos[k] || (periodos[k] = { temp: t, pIdx: p, ataques: 0 });
      x.ataques += Number(filas[i][GC.ATAQUES_HOY - 1]) || 0;
    }
  };
  if (dataGuerra) acum(dataGuerra);
  if (csvPorTemporada) {
    Object.keys(csvPorTemporada).forEach(function (t) {
      if (Number(t) < Number(ctx.temporada)) acum(csvPorTemporada[t]);
    });
  }
  var mejorValido = null, mejorCualquiera = null;
  Object.keys(periodos).forEach(function (k) {
    var x = periodos[k];
    var esMejor = function (a) { return !a || x.temp > a.temp || (x.temp === a.temp && x.pIdx > a.pIdx); };
    if (esMejor(mejorCualquiera)) mejorCualquiera = x;
    if (x.ataques > 0 && esMejor(mejorValido)) mejorValido = x;
  });
  var el = mejorValido || mejorCualquiera;
  return el ? { temporada: el.temp, periodIndex: el.pIdx, letra: periodIdxToLetra(el.pIdx), valido: !!mejorValido } : null;
}

// _getTemporadasDisponibles(ctxReal): FIX 07-sep-2026; temporadas con datos de guerra (distintas de Backup_Guerra.csv + la vigente siempre), de más reciente a más antigua. [→ Contexto_Base_Web.md §38B178]
function _getTemporadasDisponibles(ctxReal) {
  var set = {};
  set[String(ctxReal.temporada)] = true;

  try {
    // 19-sep-2026: lectura y parseo de Backup_Guerra.csv pasó a _leerGuerraCsvAgrupado_() (22_ControlCalendario.gs), una sola vez dentro del dashboard; mismo resultado. [→ Contexto_Base_Web.md §38B179]
    var csvGuerraTemp = _leerGuerraCsvAgrupado_();
    Object.keys(csvGuerraTemp.porTemporada).forEach(function (t) {
      if (t) set[t] = true;
    });
  } catch (e) {
    Logger.log('[Cuadrícula Temporada] Error leyendo Backup_Guerra.csv para listar temporadas disponibles: ' + e.message);
  }

  return Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
}

// _getInfoTemporada(temporada): FIX 09-sep-2026; cada temporada tiene un único mes (su primer lunes), y el año del selector es el de ese primer lunes (una que arranca en diciembre queda bajo diciembre); devuelve {temporada, anio, mes, mesLabel, label} o null. [→ Contexto_Base_Web.md §38B148]
function _getInfoTemporada(temporada) {
  var pl = primerLunesTemporada(CFG.REF_DEFAULT, Number(temporada));
  if (!pl || isNaN(pl.getTime())) return null;
  var mes = pl.getMonth();
  return {
    temporada: Number(temporada),
    anio:      pl.getFullYear(),
    mes:       mes,
    mesLabel:  _MESES_ES_[mes],
    label:     'Temporada ' + temporada + ' (' + _MESES_ES_[mes] + ')'
  };
}

// _getRangoFechasSemana(temporada, sectionIndex): lunes..domingo real de una semana de temporada (primer lunes + sectionIndex*7 días) para las etiquetas del selector; devuelve {inicio, fin} o null. [→ Contexto_Base_Web.md §38B149]
function _getRangoFechasSemana(temporada, sectionIndex) {
  var pl = primerLunesTemporada(CFG.REF_DEFAULT, Number(temporada));
  if (!pl || isNaN(pl.getTime())) return null;
  var inicio = new Date(pl.getTime());
  inicio.setDate(inicio.getDate() + (Number(sectionIndex) || 0) * 7);
  var fin = new Date(inicio.getTime());
  fin.setDate(fin.getDate() + 6);
  return { inicio: inicio, fin: fin };
}

// _getUltimaSemanaJugada(ctx): sectionIndex de la última semana cuya guerra ya arrancó en la temporada vigente; en entrenamiento es ctx.sectionIndex - 1; -1 si aún no hubo ningún día de guerra. [→ Contexto_Base_Web.md §38B150]
function _getUltimaSemanaJugada(ctx) {
  return ctx.esDiaGuerra ? ctx.sectionIndex : (ctx.sectionIndex - 1);
}

// _getSemanasTemporada(ctx, temporada): FIX 09-sep-2026; semanas DISPONIBLES con su etiqueta de fechas; vigente: hasta _getUltimaSemanaJugada(); anterior: todas (1..lunes del mes). [→ Contexto_Base_Web.md §38B151]
function _getSemanasTemporada(ctx, temporada) {
  var esVigente = String(temporada) === String(ctx.temporada);
  // FIX 05-oct-2026: una temporada tiene tantas semanas como lunes tiene el mes de su primer lunes (4 o 5); el tope se aplica también a la vigente para no generar una semana inexistente. [→ Contexto_Base_Web.md §38B152]
  var plTope = primerLunesTemporada(CFG.REF_DEFAULT, Number(temporada));
  var numSemanas = (plTope && !isNaN(plTope.getTime())) ? (lunesEnMes(plTope.getFullYear(), plTope.getMonth()) || 0) : 0;
  var maxIdx;
  if (esVigente) {
    maxIdx = _getUltimaSemanaJugada(ctx);
    if (numSemanas > 0) maxIdx = Math.min(maxIdx, numSemanas - 1);
  } else {
    maxIdx = numSemanas - 1;
  }
  var semanas = [];
  for (var s = 0; s <= maxIdx; s++) {
    var rango = _getRangoFechasSemana(temporada, s);
    var etiquetaFechas = rango ? (_fmtFechaCortaSemana(rango.inicio) + ' – ' + _fmtFechaCortaSemana(rango.fin)) : '';
    semanas.push({ sectionIndex: s, label: 'S' + (s + 1) + (etiquetaFechas ? ' (' + etiquetaFechas + ')' : '') });
  }
  return semanas;
}

// _fmtFechaCortaSemana(d): 'DD MES' en mayúsculas (ej. '07 SEP') para las etiquetas de semana del selector de Valores diarios. [→ Contexto_Base_Web.md §38B146]
function _fmtFechaCortaSemana(d) {
  if (!d || isNaN(d.getTime())) return '—';
  var dd = ('0' + d.getDate()).slice(-2);
  return dd + ' ' + _MESES_ABREV_ES_[d.getMonth()];
}

// _getValoresDiariosSelectores(ctx, temporadasDisponibles): FIX 09-sep-2026; arma los 3 niveles (año, temporada, semana) de Valores diarios; omite la vigente si aún no jugó ninguna semana; porDefecto = lo más reciente disponible. [→ Contexto_Base_Web.md §38B153]
function _getValoresDiariosSelectores(ctx, temporadasDisponibles) {
  var temporadasPorAnio = {};
  var semanasPorTemporada = {};
  var aniosSet = {};
  var porDefecto = null;

  for (var i = 0; i < temporadasDisponibles.length; i++) {
    var temporada = temporadasDisponibles[i];
    var semanas = _getSemanasTemporada(ctx, temporada);
    if (!semanas.length) continue; // temporada vigente aún sin ninguna semana jugada -- se omite del selector

    var info = _getInfoTemporada(temporada);
    if (!info) continue;

    semanasPorTemporada[temporada] = semanas;
    aniosSet[info.anio] = true;
    if (!temporadasPorAnio[info.anio]) temporadasPorAnio[info.anio] = [];
    temporadasPorAnio[info.anio].push({ temporada: temporada, mes: info.mes, mesLabel: info.mesLabel, label: info.label });

    // La primera temporada de la lista con al menos una semana jugada es la combinación año/temporada/semana más reciente (el default pedido). [→ Contexto_Base_Web.md §38B154]
    if (!porDefecto) {
      porDefecto = { anio: info.anio, temporada: temporada, sectionIndex: semanas[semanas.length - 1].sectionIndex };
    }
  }

  var anios = Object.keys(aniosSet).map(Number).sort(function (a, b) { return b - a; });
  Object.keys(temporadasPorAnio).forEach(function (anio) {
    temporadasPorAnio[anio].sort(function (a, b) { return b.temporada - a.temporada; });
  });

  return { anios: anios, temporadasPorAnio: temporadasPorAnio, semanasPorTemporada: semanasPorTemporada, porDefecto: porDefecto };
}

// _getValoresDiariosPorSemana(dataDir, ctx, selectores): recorre las temporadas de selectores.semanasPorTemporada y arma su cuadrícula con _getControlActivosGridPorTemporada() (una lectura por temporada); devuelve { [temporada]: { [sectionIndex]: grid } }. [→ Contexto_Base_Web.md §38B165]
function _getValoresDiariosPorSemana(dataDir, ctx, selectores) {
  var resultado = {};
  if (!selectores) return resultado;
  var temporadasVd = Object.keys(selectores.semanasPorTemporada);
  var latVd = _latidoCrear_('Dashboard: valores diarios por temporada', temporadasVd.length); // §PF655
  temporadasVd.forEach(function (temporada, iVd) {
    _latidoTick_(latVd, iVd, 'temporada ' + temporada);
    resultado[temporada] = _getControlActivosGridPorTemporada(dataDir, Number(temporada), ctx.temporada, selectores.semanasPorTemporada[temporada], ctx);
  });
  return resultado;
}

// _getControlActivosGridPorTemporada(dataDir, temporada, temporadaReal, semanas, ctxVigente): FIX 09-sep-2026; cuadrícula J/V/S/D de TODAS las semanas de UNA temporada en un solo cálculo vía _getDatosGuerraParaControl(); lista todos los Activos (0/0/0/0) salvo semanas previas a su ingreso (FIX 10-sep); orden por rango y nombre (28-sep, Fase 3b); fila con `rango`. [→ Contexto_Base_Web.md §38B155]
function _getControlActivosGridPorTemporada(dataDir, temporada, temporadaReal, semanas, ctxVigente) {
  // Tag -> {nombre, clan, fechaIngreso} solo Estado=Activo. FIX 10-sep-2026: se guarda fechaIngreso (DC.FECHA_ING) y cada semana excluye a quien no había ingresado para su fin; sin fecha se lista siempre (fail-safe). [→ Contexto_Base_Web.md §38B156]
  var activos = {};
  for (var i = 0; i < dataDir.length; i++) {
    var fila = dataDir[i];
    if (String(fila[DC.ESTADO - 1] || '').trim() !== 'Activo') continue;
    var tagA = String(fila[DC.TAG - 1] || '').trim().toUpperCase();
    if (!tagA) continue;
    var fechaIngA = fila[DC.FECHA_ING - 1];
    activos[tagA] = {
      nombre: String(fila[DC.NOMBRE - 1] || tagA),
      clan:   String(fila[DC.CLAN - 1] || 'Sin clan'),
      rango:  String(fila[DC.RANGO - 1] || ''), // FIX 28-sep-2026 (Fase 3b): para ordenar por rango
      fechaIngreso: (fechaIngA instanceof Date && !isNaN(fechaIngA.getTime())) ? fechaIngA : null
    };
  }
  var resultado = {};
  if (!semanas.length) return resultado;

  // NUEVO 08-oct-2026: el roster sale de quienes PARTICIPARON en la temporada (activos o no). Temporada vigente: ademas siguen los Activos (regla de ingreso de siempre). Temporada pasada: un Activo sin filas en esa temporada NO aparece. Cada fila lleva `activo`. [→ Contexto_Base_Web.md §38B155]
  var _tVdPart = Date.now(); // PF627
  var medVdPart = _medidorEmpieza_('Dashboard: participantes de la temporada ' + temporada); // §PF655: línea «EMPIEZA» para que un corte aquí quede señalado
  var participantes = _getParticipantesGuerraTemporada_(temporada, temporadaReal);
  _medidorTermina_('Dashboard: participantes de la temporada ' + temporada, medVdPart);
  _dashAcum_('vd.participantes', _tVdPart);
  var esVigenteRoster = String(temporada) === String(temporadaReal);
  var universo = {};
  Object.keys(participantes).forEach(function (t) {
    var pa = participantes[t];
    universo[t] = activos[t]
      ? { nombre: activos[t].nombre, clan: activos[t].clan, rango: activos[t].rango, fechaIngreso: activos[t].fechaIngreso, activo: true }
      : { nombre: pa.nombre || t, clan: pa.clan || 'Sin clan', rango: '', fechaIngreso: null, activo: false };
  });
  if (esVigenteRoster) {
    Object.keys(activos).forEach(function (t) {
      if (!universo[t]) universo[t] = { nombre: activos[t].nombre, clan: activos[t].clan, rango: activos[t].rango, fechaIngreso: activos[t].fechaIngreso, activo: true };
    });
  }
  if (Object.keys(universo).length === 0) return resultado;

  var _tVdGd = Date.now(); // PF627
  var medVdGd = _medidorEmpieza_('Dashboard: datos de guerra de la temporada ' + temporada); // §PF655
  var guerraData = _getDatosGuerraParaControl({ temporada: temporada }, temporadaReal); // { tag: { sIdx: { dia_0..dia_3 } } }
  _medidorTermina_('Dashboard: datos de guerra de la temporada ' + temporada, medVdGd);
  _dashAcum_('vd.guerraData', _tVdGd);
  var LETRAS = ['j', 'v', 's', 'd'];

  // FIX 05-oct-2026: un día YA TERMINADO en el que nadie tiene ataques es un día sin registro y se trata como vacío (null) para todos; el día en curso no se toca (ver _diasSinRegistroReal()). [→ Contexto_Base_Web.md §38B157]
  var esTemporadaVigente = String(temporada) === String(temporadaReal);
  var hoySIdx = (ctxVigente && ctxVigente.sectionIndex !== undefined && ctxVigente.sectionIndex !== null) ? Number(ctxVigente.sectionIndex) : null;
  function _semanaYaTerminada(sIdx) {
    if (!esTemporadaVigente) return true;
    if (hoySIdx === null) return false; // sin contexto no se aplica la regla (fail-safe)
    if (sIdx < hoySIdx) return true;
    return sIdx === hoySIdx && !ctxVigente.esDiaGuerra; // entrenamiento: la guerra de esa semana aun no empieza
  }
  function _diasSinRegistroReal(sIdx) {
    var sinRegistro = [false, false, false, false];
    if (!_semanaYaTerminada(sIdx)) return sinRegistro;
    for (var d = 0; d < 4; d++) {
      var hayActividad = false, hayFilas = false;
      var tagsG = Object.keys(guerraData);
      for (var k = 0; k < tagsG.length && !hayActividad; k++) {
        var sg = guerraData[tagsG[k]] && guerraData[tagsG[k]][sIdx];
        var dd = sg ? sg['dia_' + d] : null;
        if (!dd) continue;
        hayFilas = true;
        // Solo cuentan los ATAQUES: puntaje y barcos del día son diferencias de acumulados y pueden salir positivos tras reiniciarse el contador semanal (caso real T5 S4, 05-oct-2026). [→ Contexto_Base_Web.md §38B158]
        if ((Number(dd.ataques) || 0) > 0) hayActividad = true;
      }
      if (hayFilas && !hayActividad) {
        sinRegistro[d] = true;
        Logger.log('[Valores diarios] T' + temporada + ' S' + (sIdx + 1) + ' dia ' + LETRAS[d].toUpperCase() + ': filas en 0 para todos -> se trata como dia sin registro.');
      }
    }
    return sinRegistro;
  }

  var filasClanVd = _filasClanGuerraWeb_(temporada, temporadaReal); // PF729

  semanas.forEach(function (semana) {
    var sIdx = semana.sectionIndex;
    var diasSinRegistro = _diasSinRegistroReal(sIdx);
    var opcMemoSemana = {}; // NUEVO 05-oct-2026: días opcionales (meta ya cruzada) por clan para ESTA semana. [→ Contexto_Base_Web.md §38B159]
    // Fin (23:59:59.999) de ESTA semana, para comparar contra fechaIngreso. [→ Contexto_Base_Web.md §38B160]
    var rangoSemana = _getRangoFechasSemana(temporada, sIdx);
    var finSemanaMs = null;
    if (rangoSemana) {
      var finSemana = new Date(rangoSemana.fin.getTime());
      finSemana.setHours(23, 59, 59, 999);
      finSemanaMs = finSemana.getTime();
    }
    var porClan = {};
    Object.keys(universo).forEach(function (tag) {
      var a = universo[tag];
      var gdSemana = guerraData[tag] && guerraData[tag][sIdx];
      // NUEVO 08-oct-2026: sin filas esa semana, solo se lista a un Activo de la temporada vigente (regla de ingreso de siempre); en cualquier otro caso (inactivo, o temporada pasada) = no estuvo esa semana, no aparece. [→ Contexto_Base_Web.md §38B161]
      if (!gdSemana) {
        if (!(esVigenteRoster && a.activo)) return;
        if (a.fechaIngreso && finSemanaMs !== null && a.fechaIngreso.getTime() > finSemanaMs) return;
      }
      var fila = {
        tag: tag, nombre: a.nombre, rango: a.rango, activo: a.activo,
        j: 0, v: 0, s: 0, d: 0, total: 0,
        puntaje: { j: 0, v: 0, s: 0, d: 0, total: 0 },
        barcos:  { j: 0, v: 0, s: 0, d: 0, total: 0 }
      };
      var totalAtq = 0, totalPje = 0, totalBar = 0;
      var diasPresente = 0;
      for (var d = 0; d < 4; d++) {
        var dData = (gdSemana && !diasSinRegistro[d]) ? gdSemana['dia_' + d] : null;
        // FIX 05-oct-2026: día SIN registro (dData null) = no estaba en el clan o el día no se juega -> null (vacío); día CON registro y 0 ataques sigue siendo 0. [→ Contexto_Base_Web.md §38B162]
        if (!dData) {
          fila[LETRAS[d]] = null;
          fila.puntaje[LETRAS[d]] = null;
          fila.barcos[LETRAS[d]]  = null;
          continue;
        }
        diasPresente++;
        var atq = Number(dData.ataques) || 0;
        var pje = Number(dData.puntaje) || 0;
        var bar = Number(dData.barcos)  || 0;
        fila[LETRAS[d]] = atq;
        fila.puntaje[LETRAS[d]] = pje;
        fila.barcos[LETRAS[d]]  = bar;
        totalAtq += atq; totalPje += pje; totalBar += bar;
      }
      // Sin ningun dia presente en la semana -> Total tambien vacio.
      fila.total = diasPresente ? totalAtq : null;
      fila.puntaje.total = diasPresente ? totalPje : null;
      fila.barcos.total  = diasPresente ? totalBar : null;
      // NUEVO 05-oct-2026: días de ESTA semana en que el clan ya había cruzado la meta (atacar era opcional); campo aditivo `opc` (ej. ['s','d']); se calcula solo con Guerra_Logs. [→ Contexto_Base_Web.md §38B163]
      var opcDias = _diasOpcionalesClanSemana_(a.clan, temporada, sIdx, opcMemoSemana);
      // §PF703: `opc` es por jugador = días en que el clan ya cruzó la meta + los días que un administrador justificó (hoja Justificaciones, PF700); `just` = solo los justificados, para el aviso de la celda.
      // Un día justificado vale aunque el jugador no atacara o atacara incompleto (queda opcional solo ese día).
      var opcFila = _opcClanParaJugador_(opcDias, filasClanVd, tag, sIdx, a.clan, temporada), justFila = [];
      for (var dj = 0; dj < 4; dj++) {
        var djData = (gdSemana && !diasSinRegistro[dj]) ? gdSemana['dia_' + dj] : null;
        if (!djData) continue;
        if (djData.justificado) justFila.push(LETRAS[dj]);
        if ((djData.justificado || djData.opcional) && opcFila.indexOf(LETRAS[dj]) < 0) opcFila.push(LETRAS[dj]);
      }
      opcFila.sort(function (x, y) { return LETRAS.indexOf(x) - LETRAS.indexOf(y); });
      if (opcFila.length) fila.opc = opcFila;
      if (justFila.length) fila.just = justFila;
      if (!porClan[a.clan]) porClan[a.clan] = [];
      porClan[a.clan].push(fila);
    });
    Object.keys(porClan).forEach(function (clanNombre) {
      // FIX 28-sep-2026 (Fase 3b): orden por rango (líder > colíder > veterano > miembro, _ordenRango()) y luego nombre; antes por total de Ataques. [→ Contexto_Base_Web.md §38B164]
      porClan[clanNombre].sort(function (a, b) { return (b.activo ? 1 : 0) - (a.activo ? 1 : 0) || _ordenRango(a.rango) - _ordenRango(b.rango) || String(a.nombre).localeCompare(String(b.nombre)); }); // activos primero, inactivos al final; §PF683: el nombre se convierte a texto (un nombre numérico en la hoja rompía el orden con TypeError) // clan-por-nombre-ok: ordena jugadores dentro de un clan, no compara clanes
    });
    resultado[sIdx] = porClan;
  });

  return resultado;
}

// _getParticipantesGuerraTemporada_(temporada, temporadaReal): NUEVO 08-oct-2026 (pedido usuario: puntaje honesto por clan); quienes PARTICIPARON en una temporada, sacados de las filas de Guerra (hoja si es la vigente, Backup_Guerra.csv si es histórica), no del Directorio actual. Devuelve { TAG_MAYUS: { tag, nombre, clan, semanas: {sIdx:true} } } (clan/nombre = los de la ultima fila vista). Quien no tiene filas en esa temporada no aparece (entro despues, ya se habia ido, o estuvo en la 2 y la 4 pero no en la 3).
function _getParticipantesGuerraTemporada_(temporada, temporadaReal) {
  var res = {};
  var filas = [];
  try {
    if (String(temporada) === String(temporadaReal)) {
      var sh = _getSs().getSheetByName(CFG.SHEETS.GUERRA);
      if (!sh || sh.getLastRow() < 2) return res;
      if (_GUERRA_MEMO_ACTIVO && _GUERRA_HOJA_MEMO) {
        filas = _GUERRA_HOJA_MEMO;
      } else {
        filas = sh.getRange(2, 1, sh.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues();
        if (_GUERRA_MEMO_ACTIVO) _GUERRA_HOJA_MEMO = filas;
      }
    } else {
      var csv = _leerGuerraCsvAgrupado_();
      filas = (csv.porTemporada && csv.porTemporada[String(temporada)]) || [];
    }
  } catch (e) {
    Logger.log('[Participantes Guerra] T' + temporada + ': ' + e.message);
    // PF073: si la hoja Guerra falló en la temporada real, se reintenta con Backup_Guerra.csv antes de rendirse
    try {
      var csvResp = _leerGuerraCsvAgrupado_();
      filas = (csvResp.porTemporada && csvResp.porTemporada[String(temporada)]) || [];
    } catch (e2) {
      Logger.log('[Participantes Guerra] T' + temporada + ': tampoco el CSV: ' + e2.message);
      return res;
    }
  }
  for (var i = 0; i < filas.length; i++) {
    var f = filas[i];
    if (String(f[GC.TEMPORADA - 1] || '') !== String(temporada)) continue;
    var tag = String(f[GC.TAG - 1] || '').trim().toUpperCase();
    if (!tag) continue;
    var pIdx = Number(f[GC.PERIOD_IDX - 1] || 0);
    if (!esDiaGuerraIdx(pIdx)) continue; // mismo criterio que _procesarFilasGuerraParaControl()
    var sIdx = Math.max(Number(f[GC.SEMANA - 1] || 1) - 1, 0);
    var p = res[tag];
    if (!p) p = res[tag] = { tag: tag, nombre: '', clan: '', semanas: {} };
    p.semanas[sIdx] = true;
    var nom = String(f[GC.NOMBRE - 1] || '').trim();
    var cl  = String(f[GC.CLAN - 1] || '').trim();
    if (nom) p.nombre = nom;
    if (cl)  p.clan = cl;
  }
  return res;
}

// _diasOpcionalesClanSemana_(clan, temporada, sIdx, memo) — NUEVO 05-oct-2026: letras de los días en que el clan ya había cruzado la meta; desde el 30-nov-2026 (PF599) solo puede salir 'd' (domingo); jueves, viernes, sábado y coliseo nunca; solo _cruceMetaDesdeGuerraLogs_() (memoizado); sin dato no se marca. [→ Contexto_Base_Web.md §38B166]
function _diasOpcionalesClanSemana_(clan, temporada, sIdx, memo) {
  var k = String(clan || '');
  if (memo.hasOwnProperty(k)) return memo[k];
  var res = [];
  try {
    if (!memo.hasOwnProperty('__coliseo')) memo['__coliseo'] = _esPeriodoDeColiseo_(temporada, sIdx * 7 + 4);
    if (!memo['__coliseo'] && k) {
      var letras = ['j', 'v', 's', 'd'];
      for (var d = 1; d < 4; d++) {
        if (!_pIdxPuedeSerDiaOpcional_(sIdx * 7 + 3 + d)) continue; // PF599 (30-nov-2026): solo el domingo (d = 3)
        if (_cruceMetaDesdeGuerraLogs_(k, sIdx * 7 + 3 + d, temporada) === true) res.push(letras[d]);
      }
    }
  } catch (e) {
    Logger.log('[Valores diarios] No se pudo evaluar meta cruzada (' + k + ', T' + temporada + ' S' + (sIdx + 1) + '): ' + e.message);
    res = [];
  }
  memo[k] = res;
  return res;
}

// _filasClanGuerraWeb_(temporada, temporadaReal) — §PF729: { TAG: { sIdx: [{ pIdx, clan }] } } con el clan de cada día de guerra; si la lectura falla devuelve {} (queda la marca por clan).
function _filasClanGuerraWeb_(temporada, temporadaReal) {
  var res = {};
  try {
    _getFilasGuerraTemporadaParaControl_({ temporada: temporada }, temporadaReal).forEach(function (f) {
      if (String(f[GC.TEMPORADA - 1] || '') !== String(temporada)) return;
      var tag = String(f[GC.TAG - 1] || '').trim().toUpperCase();
      var pIdx = Number(f[GC.PERIOD_IDX - 1]);
      if (!tag || !esDiaGuerraIdx(pIdx)) return;
      var porSem = res[tag] || (res[tag] = {});
      var sIdx = Number(f[GC.SEMANA - 1] || 1) - 1;
      (porSem[sIdx] || (porSem[sIdx] = [])).push({ pIdx: pIdx, clan: String(f[GC.CLAN - 1] || '') });
    });
  } catch (e) {
    Logger.log('[Domingo opcional] No se pudo leer el clan por día (T' + temporada + '): ' + e.message);
  }
  return res;
}

// _opcClanParaJugador_(opcClan, filas, tag, sIdx, clanActual, temporada) — §PF729: copia de los días opcionales del clan, sin el domingo si para ESTE jugador es obligatorio. Sin fila del domingo se evalúa con `clanActual`.
function _opcClanParaJugador_(opcClan, filas, tag, sIdx, clanActual, temporada) {
  var res = (opcClan || []).slice();
  var delJugador = filas[String(tag || '').trim().toUpperCase()];
  var semana = delJugador && delJugador[sIdx];
  if (res.indexOf('d') < 0 || !semana) return res;
  var pDom = sIdx * 7 + 6;
  var conDomingo = semana.some(function (f) { return f.pIdx === pDom; }) ? semana : semana.concat([{ pIdx: pDom, clan: clanActual }]);
  var cruzados = _domingoOpcionalJugador_(conDomingo, pDom, function (c) {
    return !!c && _cruceMetaDesdeGuerraLogs_(c, pDom, temporada) === true;
  });
  if (!cruzados) res.splice(res.indexOf('d'), 1);
  return res;
}

// _getControlTemporadaSelectores(ctx, temporadasDisponibles): FIX 09-sep-2026; agrupa por año -> temporada(mes) para Valores semanales (sin nivel de semana); la vigente siempre se incluye y es el porDefecto. [→ Contexto_Base_Web.md §38B180]
function _getControlTemporadaSelectores(ctx, temporadasDisponibles) {
  var temporadasPorAnio = {};
  var aniosSet = {};

  temporadasDisponibles.forEach(function (temporada) {
    var info = _getInfoTemporada(temporada);
    if (!info) return;
    aniosSet[info.anio] = true;
    if (!temporadasPorAnio[info.anio]) temporadasPorAnio[info.anio] = [];
    temporadasPorAnio[info.anio].push({ temporada: temporada, mes: info.mes, mesLabel: info.mesLabel, label: info.label });
  });

  var anios = Object.keys(aniosSet).map(Number).sort(function (a, b) { return b - a; });
  Object.keys(temporadasPorAnio).forEach(function (anio) {
    temporadasPorAnio[anio].sort(function (a, b) { return b.temporada - a.temporada; });
  });

  var infoVigente = _getInfoTemporada(ctx.temporada);
  var porDefecto = infoVigente ? { anio: infoVigente.anio, temporada: Number(ctx.temporada) } : null;

  return { anios: anios, temporadasPorAnio: temporadasPorAnio, porDefecto: porDefecto };
}

// _getControlTemporadaPorTemporada(ss, ctxReal, dataDir, temporadas): FIX 07-sep-2026; shape {semanas, porClan} por cada temporada distinta a la vigente, reusando _getControlTemporadaPorClan() sobre un ctx clonado (_clonarCtxParaTemporada()). [→ Contexto_Base_Web.md §38B181]
function _getControlTemporadaPorTemporada(ss, ctxReal, dataDir, temporadas) {
  var resultado = {};
  temporadas.forEach(function (temporada) {
    if (String(temporada) === String(ctxReal.temporada)) return; // la vigente ya viaja aparte
    var ctxTemporada = _clonarCtxParaTemporada(ctxReal, temporada);
    // FIX 07-sep-2026: se pasa ctxReal.temporada explícito (ver _getControlTemporadaPorClan()). [→ Contexto_Base_Web.md §38B182]
    resultado[temporada] = _getControlTemporadaPorClan(ss, ctxTemporada, dataDir, ctxReal.temporada);
  });
  return resultado;
}

// _getControlTemporadaPorClan(ss, ctx, dataDirParam, temporadaReal): FIX 05-sep-2026; cuadrícula 'Tipo Control_2' (valores SEMANALES) por clan; usa los datos crudos de Supercell (hoja Guerra/Backup_Guerra.csv) SIN el overlay de correcciones de RoyaleAPI; públicas, lista todos los Activos; FIX 10-sep (excluye ingresos posteriores a la temporada); FIX 07-sep (parámetro temporadaReal para elegir hoja vs CSV). Detalle en el .md. [→ Contexto_Base_Web.md §38B167]
function _getControlTemporadaPorClan(ss, ctx, dataDirParam, temporadaReal) {
  if (temporadaReal === undefined || temporadaReal === null) {
    temporadaReal = _getCtx().temporada;
  }

  // FIX 05-oct-2026: el número de columnas de semanas es numSemanasTemporada (4 o 5), ya no 5 fijas, para no mostrar una 'Sem 5' inexistente. [→ Contexto_Base_Web.md §38B168]
  var MAX_SEMANAS_GRID = 5;

  var dataDir = dataDirParam;
  if (!dataDir) {
    // FASE 15-sep-2026 (fallback web->CSV): misma lógica que en _webRosterCalcular() y _getDatosDashboard(); hoy los callers ya resuelven dataDir, esta rama rara vez corre. [→ Contexto_Base_Web.md §38B169]
    var shDir = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
    if (shDir && shDir.getLastRow() >= 2) {
      dataDir = _leerDirectorioFisicoComoDC(ss);
    } else {
      var lecturaDirClan = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.DIRECTORIO, 'Backup_Directorio.csv', DIR_TOTAL_COLS);
      if (lecturaDirClan.origen === 'csv') {
        dataDir = lecturaDirClan.filas.map(function (fila) {
          var f = fila.slice();
          var vig = _parseSpanishDate(f[DC.VIGENCIA - 1]);
          if (vig instanceof Date && !isNaN(vig.getTime())) f[DC.VIGENCIA - 1] = vig;
          var fIng = _parseSpanishDate(f[DC.FECHA_ING - 1]);
          if (fIng instanceof Date && !isNaN(fIng.getTime())) f[DC.FECHA_ING - 1] = fIng;
          return f;
        });
      } else {
        return { semanas: [], porClan: {} };
      }
    }
  }

  var activos = dataDir.filter(function (fila) {
    return String(fila[DC.ESTADO - 1] || '').trim() === 'Activo';
  });

  var _c2t = Date.now();
  var guerraData          = _getDatosGuerraParaControl(ctx, temporadaReal); // hoja Guerra/Backup_Guerra.csv — datos crudos de la API de Supercell, SIN overlay de RoyaleAPI
  var numSemanasTemporada = Math.min(lunesEnMes(ctx.mesEfectivoAnio, ctx.mesEfectivoMes) || 4, MAX_SEMANAS_GRID);
  _dashAcum_('c2.guerraData', _c2t);
  _c2t = Date.now();
  var mapasMinGDash       = _getMinGClanMapsDash_(); // 19-sep-2026: memo por ejecución del dashboard
  var minGPorTagClan      = mapasMinGDash.byTag;      // 6-nov-2026 (tanda 7b-1): primero por el Tag del clan de la fila
  var minGPorNombreClan   = mapasMinGDash.byNombre;   // respaldo por nombre
  _dashAcum_('c2.minG', _c2t);
  _c2t = Date.now();

  // FIX 10-sep-2026: se omite la fila de quien tenga DC.FECHA_ING posterior al fin de la temporada; sin fecha se lista (fail-safe); complementa 'estuvoPresenteEstaSemana'. [→ Contexto_Base_Web.md §38B170]
  var plTemporada     = primerLunesTemporada(CFG.REF_DEFAULT, ctx.temporada);
  var finTemporadaMs  = null;
  if (plTemporada && !isNaN(plTemporada.getTime())) {
    var finTemporada = new Date(plTemporada.getTime());
    finTemporada.setDate(finTemporada.getDate() + (numSemanasTemporada * 7) - 1);
    finTemporada.setHours(23, 59, 59, 999);
    finTemporadaMs = finTemporada.getTime();
  }

  // NUEVO 08-oct-2026: universo = participantes de ESTA temporada (activos o no) + Activos si es la vigente; temporada pasada sin filas = no aparece. [→ Contexto_Base_Web.md §38B170]
  var participantes   = _getParticipantesGuerraTemporada_(ctx.temporada, temporadaReal);
  var esVigenteC2     = String(ctx.temporada) === String(temporadaReal);
  var universo = [];
  var vistos = {};
  activos.forEach(function (fila) {
    var t = String(fila[DC.TAG - 1] || '').trim();
    if (!t) return;
    var tU = t.toUpperCase();
    if (!esVigenteC2 && !participantes[tU]) return;
    vistos[tU] = true;
    universo.push({ fila: fila, activo: true });
  });
  Object.keys(participantes).forEach(function (tU) {
    if (vistos[tU]) return;
    var pa = participantes[tU];
    var f = [];
    f[DC.TAG - 1]    = pa.tag;
    f[DC.NOMBRE - 1] = pa.nombre || pa.tag;
    f[DC.CLAN - 1]   = pa.clan || 'Sin clan';
    f[DC.RANGO - 1]  = '';
    universo.push({ fila: f, activo: false });
  });
  if (universo.length === 0) return { semanas: [], porClan: {} };

  // Colores de Valores semanales: mismos criterios de Control y Control_2, con la corrida de la temporada que se muestra. [→ Contexto_Base_Web.md §PF714]
  var filasCRWeb = null;
  try { filasCRWeb = _getFilasCRParaTemporada_(ctx.temporada); }
  catch (eCR) { Logger.log('[Valores semanales] Sin corrida de CR_Lista para los colores: ' + eCR.message); }

  var porClan = {};
  // NUEVO 05-oct-2026 (umbral del verde semanal): días opcionales (meta ya cruzada) por clan y semana, vía _diasOpcionalesClanSemana_(), un memo por semana. [→ Contexto_Base_Web.md §38B171]
  var opcMemoPorSemana = {};
  var filasClanC2 = _filasClanGuerraWeb_(ctx.temporada, temporadaReal); // PF729

  for (var i = 0; i < universo.length; i++) {
    var jug = universo[i].fila;
    var esActivoJug = universo[i].activo;
    var tagJug = String(jug[DC.TAG - 1] || '').trim();
    if (!tagJug) continue;
    var fechaIngJug  = jug[DC.FECHA_ING - 1];
    var fechaIngreso = (fechaIngJug instanceof Date && !isNaN(fechaIngJug.getTime())) ? fechaIngJug : null;
    // Solo un Activo sin participacion en la temporada vigente se filtra por fecha de ingreso; quien participo siempre se lista.
    if (esActivoJug && !participantes[tagJug.toUpperCase()] && fechaIngreso && finTemporadaMs !== null && fechaIngreso.getTime() > finTemporadaMs) continue;
    var clanNombre = String(jug[DC.CLAN - 1] || 'Sin clan');
    var gd = guerraData[tagJug];

    var ataquesSem = [], puntajeSem = [], barcosSem = [];
    var ataqSemTotales = [], puntSemTotales = [], barcoSemTotales = [];
    var opcPresentes = 0; // NUEVO (05-oct-2026): dias opcionales sumados de las semanas presentes.
    var opcSem = []; // NUEVO (05-oct-2026): cantidad de dias opcionales de cada semana (paralelo a ataquesSem).
    var semColor = []; // §PF714

    for (var sem = 0; sem < numSemanasTemporada; sem++) {
      var semData = gd ? gd[sem] : null;
      var inicioSemanaPeriodIndex = (sem * 7) + 3;
      if (inicioSemanaPeriodIndex > ctx.periodIndex) {
        // Semana futura: en blanco (null, FIX 05-oct-2026: antes 0).
        ataquesSem.push(null); puntajeSem.push(null); barcosSem.push(null); opcSem.push(0);
        continue;
      }

      var ataquesArr = [], puntajeArr = [], barcosArr = [];
      for (var d = 0; d < 4; d++) {
        var dData = semData ? semData['dia_' + d] : null;
        if (dData) {
          ataquesArr.push(Number(dData.ataques) || 0);
          puntajeArr.push(Number(dData.puntaje) || 0);
          barcosArr.push(Number(dData.barcos) || 0);
        }
      }

      // Sin ningún día registrado esta semana = no estuvo en el clan; a propósito SIN overlay de RoyaleAPI (datos crudos de Supercell, como 'Tipo Control'). [→ Contexto_Base_Web.md §38B172]
      var estuvoPresenteEstaSemana = ataquesArr.length > 0;
      if (!estuvoPresenteEstaSemana) {
        // FIX 05-oct-2026: no estuvo en el clan esa semana -> vacío (null); 0 solo si estuvo y no atacó. [→ Contexto_Base_Web.md §38B173]
        ataquesSem.push(null); puntajeSem.push(null); barcosSem.push(null); opcSem.push(0);
        continue;
      }

      var tsxAta   = ataquesArr.length ? ataquesArr.reduce(function (a, b) { return a + b; }, 0) : 0;
      var tsxPunt  = puntajeArr.length ? puntajeArr.reduce(function (a, b) { return a + b; }, 0) : 0;
      var tsxBarco = barcosArr.length  ? barcosArr.reduce(function (a, b) { return a + b; }, 0)  : 0;

      var opcJugSem = _opcClanParaJugador_(_diasOpcionalesClanSemana_(clanNombre, ctx.temporada, sem, opcMemoPorSemana[sem] || (opcMemoPorSemana[sem] = {})),
        filasClanC2, tagJug, sem, clanNombre, ctx.temporada); // PF729
      var cruzoSem = opcJugSem.indexOf('d') >= 0;
      semColor[sem] = _semanaParaColorCR_(sem, gd, { temporadaHistorica: !esVigenteC2, sectionIndex: ctx.sectionIndex, periodIndex: ctx.periodIndex, temporada: ctx.temporada },
        _mapaCruceSemana_(sem, cruzoSem), { ata: tsxAta, pun: tsxPunt, bar: tsxBarco }, []);

      ataquesSem.push(tsxAta);
      puntajeSem.push(tsxPunt);
      barcosSem.push(tsxBarco);
      if (!opcMemoPorSemana[sem]) opcMemoPorSemana[sem] = {};
      // §PF703: días opcionales de ESTA semana para ESTE jugador = los del clan por cruce de meta + los días justificados por un administrador (o marcados opcionales en el mapa de guerra).
      var opcLetrasSem = opcJugSem.slice();
      for (var dOpc = 0; dOpc < 4; dOpc++) {
        var dOpcData = semData ? semData['dia_' + dOpc] : null;
        var letraOpc = ['j', 'v', 's', 'd'][dOpc];
        if (dOpcData && (dOpcData.justificado || dOpcData.opcional) && opcLetrasSem.indexOf(letraOpc) < 0) opcLetrasSem.push(letraOpc);
      }
      var nOpcSem = opcLetrasSem.length;
      opcSem.push(nOpcSem);
      opcPresentes += nOpcSem; // solo semanas en que el jugador estuvo: se descuentan del denominador del %

      // Desde 05-oct-2026 el loop recorre 1..numSemanasTemporada: una semana 5 en una temporada de 4 no existe ni se cuenta. [→ Contexto_Base_Web.md §38B174]
      ataqSemTotales.push(Number(tsxAta) || 0);
      puntSemTotales.push(Number(tsxPunt) || 0);
      barcoSemTotales.push(Number(tsxBarco) || 0);
    }

    // % de Ataques: denominador dinámico (16 * semanas con presencia real), igual que actualizarControl2(). [→ Contexto_Base_Web.md §38B175]
    var ataqTotal     = ataqSemTotales.length ? ataqSemTotales.reduce(function (a, b) { return a + b; }, 0) : 0;
    // FIX 05-oct-2026: el denominador descuenta 4 por cada día opcional (16 * semanas - 4 * días opcionales), igual que el Control y el umbral del verde de guerra.html; tope 100%. [→ Contexto_Base_Web.md §38B176]
    var denomAtaques  = 16 * ataqSemTotales.length - 4 * opcPresentes;
    var ataqPct       = denomAtaques > 0 ? Math.min(Math.round((ataqTotal / denomAtaques) * 100), 100) : 0;

    var puntProm = puntSemTotales.length
      ? puntSemTotales.reduce(function (a, b) { return a + b; }, 0) / puntSemTotales.length
      : 0;
    var tagClanJug  = String(jug[DC.CLAN_TAG - 1] || '').trim().toUpperCase();
    var minGJugador = (tagClanJug && minGPorTagClan[tagClanJug] !== undefined ? minGPorTagClan[tagClanJug] : minGPorNombreClan[clanNombre]) || CFG.MIN_G_DEFAULT;
    var puntPct     = minGJugador > 0 ? Math.round(Math.min(puntProm / minGJugador, 1) * 100) : 0;

    var barcoTotal = barcoSemTotales.length ? barcoSemTotales.reduce(function (a, b) { return a + b; }, 0) : 0;

    // FIX 05-oct-2026: sin ninguna semana presente, Total/Prom/% quedan vacíos (null), no 0/0%. [→ Contexto_Base_Web.md §38B177]
    if (!ataqSemTotales.length)  { ataqTotal = null; ataqPct = null; }
    if (!puntSemTotales.length)  { puntProm = null; puntPct = null; }
    if (!barcoSemTotales.length) { barcoTotal = null; }

    var colores = filasCRWeb
      ? _coloresSemanalesWeb_(semColor, numSemanasTemporada, filasCRWeb, tagClanJug, String(jug[DC.RANGO - 1] || ''), minGJugador)
      : null;

    if (!porClan[clanNombre]) porClan[clanNombre] = [];
    porClan[clanNombre].push({
      tag:    tagJug,
      nombre: String(jug[DC.NOMBRE - 1] || tagJug),
      rango:  String(jug[DC.RANGO - 1] || ''), // FIX 28-sep-2026 (Fase 3b): para ordenar por rango
      activo: esActivoJug, // NUEVO 08-oct-2026
      ataques: { semanas: ataquesSem, total: ataqTotal, pct: ataqPct, opc: opcSem }, // opc: dias opcionales por semana (NUEVO 05-oct-2026)
      puntaje: { semanas: puntajeSem, prom: puntProm === null ? null : Math.round(puntProm), pct: puntPct },
      barcos:  { semanas: barcosSem, total: barcoTotal } // sin "pct" — Control_2 tampoco tiene Barcos %
    });
    if (colores) {
      var filaWeb = porClan[clanNombre][porClan[clanNombre].length - 1]; // clan-por-nombre-ok: porClan ya está indexado por nombre (estructura que recibe la web); no compara clanes
      filaWeb.ataques.col = colores.ataques;
      if (colores.puntaje) filaWeb.puntaje.col = colores.puntaje;
      filaWeb.barcos.col = colores.barcos;
      filaWeb.barcos.colTotal = colores.barcosTotal;
    }
  }

  _dashAcum_('c2.bucleJugadores', _c2t);
  Object.keys(porClan).forEach(function (clanNombre) {
    // FIX 28-sep-2026 (Fase 3b): mismo orden que la cuadrícula diaria (rango, luego nombre).
    porClan[clanNombre].sort(function (a, b) { return (b.activo ? 1 : 0) - (a.activo ? 1 : 0) || _ordenRango(a.rango) - _ordenRango(b.rango) || String(a.nombre).localeCompare(String(b.nombre)); }); // clan-por-nombre-ok: ordena jugadores por nombre dentro de su clan, no compara clanes
  });

  var semanas = [];
  for (var s = 1; s <= numSemanasTemporada; s++) semanas.push('Sem ' + s);

  return { semanas: semanas, porClan: porClan };
}

/** _mapaCruceSemana_(sem, cruzo) — forma { sectionIndex: true } que lee _semanaParaColorCR_(). */
function _mapaCruceSemana_(sem, cruzo) {
  var mapa = {};
  mapa[sem] = cruzo;
  return mapa;
}

/**
 * _coloresSemanalesWeb_(semColor, nSemanas, filasCR, clanTag, rango, minG) — §PF714. Códigos de color por semana para la web:
 * 'a' azul, 'm' ámbar, 'r' rojo, '' sin color. Reutiliza _estilosFilaGuerraCR_(). Sin rango (inactivos) no se colorean las medallas.
 */
function _coloresSemanalesWeb_(semColor, nSemanas, filasCR, clanTag, rango, minG) {
  var estilos = _estilosFilaGuerraCR_(semColor, {
    minAsc: _minimosCRDeFila_(filasCR.filaAsc, clanTag, rango, minG).medallas,
    minDesc: _minimoDescensoCR_(filasCR.filaDesc, clanTag, rango),
    maxBarcos: _maxBarcosHojas_(filasCR.filaAsc)
  });
  var codigo = function (e) {
    if (!e) return '';
    if (e.bg === CFG.COLORES.CUMPLE_MING_BG) return 'a';
    return e.bg === CFG.COLORES.ATAQUE_1_3 ? 'm' : 'r';
  };
  var porSemana = function (bloque) {
    var res = [];
    for (var s = 0; s < nSemanas; s++) res.push(codigo(bloque[s * 5 + 4]));
    return res;
  };
  return {
    ataques: porSemana(estilos.ata),
    puntaje: rango ? porSemana(estilos.pun) : null,
    barcos: porSemana(estilos.bar),
    barcosTotal: codigo(estilos.bar[25])
  };
}

// _getAportesInactivosSemanaActual(ss, ctx): FIX 05-sep-2026; aportes de inactivos de la semana vigente agrupados por Tag+Clan (un inactivo puede aportar a 2+ clanes el mismo día) con ataques, puntaje y barcos (delta diario por Tag+Clan, propio, no _procesarFilasGuerraParaControl()); solo tags de Inactivos con ataques > 0. Detalle en el .md. [→ Contexto_Base_Web.md §38B183]
function _getAportesInactivosSemanaActual(ss, ctx) {
  // FIX 15-sep-2026: si Inactivos no está disponible se usa Backup_Inactivos.csv (formato DC de 60 columnas), indexando con IC.* para la hoja y con DC.* para el CSV, sin mezclar esquemas. [→ Contexto_Base_Web.md §38B184]
  var shInactivos = _hojaConFilas_(ss, CFG.SHEETS.INACTIVOS, 2); // PF073: null también si Sheets lanza error
  var tagsInactivos = {}; // TAG (mayúsculas) -> Nombre (fallback si la fila de Guerra no trae Nombre)

  if (shInactivos && shInactivos.getLastRow() >= 2) {
    var dataInactivos = shInactivos.getRange(2, 1, shInactivos.getLastRow() - 1, INACTIVOS_TOTAL_COLS).getValues();
    for (var ii = 0; ii < dataInactivos.length; ii++) {
      var tagInact = String(dataInactivos[ii][IC.TAG - 1] || '').trim().toUpperCase();
      if (!tagInact) continue;
      tagsInactivos[tagInact] = String(dataInactivos[ii][IC.NOMBRE - 1] || tagInact);
    }
  } else {
    // Hoja no disponible: Backup_Inactivos.csv, formato DC; se indexa con DC.TAG/DC.NOMBRE, nunca con IC.*. [→ Contexto_Base_Web.md §38B185]
    var lecturaInactivosAportes = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.INACTIVOS, 'Backup_Inactivos.csv', DIR_TOTAL_COLS);
    if (lecturaInactivosAportes.origen === 'csv') {
      var dataInactivosCsv = lecturaInactivosAportes.filas;
      for (var jj = 0; jj < dataInactivosCsv.length; jj++) {
        var tagInactCsv = String(dataInactivosCsv[jj][DC.TAG - 1] || '').trim().toUpperCase();
        if (!tagInactCsv) continue;
        tagsInactivos[tagInactCsv] = String(dataInactivosCsv[jj][DC.NOMBRE - 1] || tagInactCsv);
      }
    }
  }
  if (Object.keys(tagsInactivos).length === 0) return {};

  // FASE 15-sep-2026 (fallback web->CSV): mismo criterio que el bloque de Guerra de _getDatosDashboard(); campos numéricos o texto plano. [→ Contexto_Base_Web.md §38B186]
  var shGuerra = _hojaConFilas_(ss, CFG.SHEETS.GUERRA, 2); // PF073
  var dataGuerra;
  if (shGuerra) {
    dataGuerra = shGuerra.getRange(2, 1, shGuerra.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues();
  } else {
    var lecturaGuerraAportes = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.GUERRA, 'Backup_Guerra.csv', GUERRA_TOTAL_COLS);
    dataGuerra = lecturaGuerraAportes.filas;
  }
  if (!dataGuerra || dataGuerra.length === 0) return {};

  var basePIdx = ctx.sectionIndex * 7 + 3; // Jueves de la semana vigente (offset 0)

  // grupos[clanNombre][tag] = { nombre, dias:[{ataques,puntaje,barcos} x4] }
  var grupos = {};

  // Acumulado de Fame/Barcos por periodo indexado por Tag+Clan; se resuelve a delta diario en la segunda pasada. [→ Contexto_Base_Web.md §38B187]
  var fameByKeyPeriod   = {}; // 'TAG|Clan' -> { periodIndex: fameAcumulado }
  var barcosByKeyPeriod = {}; // 'TAG|Clan' -> { periodIndex: barcosAcumulado }
  var filasClanAp = {}; // PF729: TAG -> sIdx -> [{ pIdx, clan }]

  for (var g = 0; g < dataGuerra.length; g++) {
    var fila = dataGuerra[g];
    if (String(fila[GC.TEMPORADA - 1] || '') !== String(ctx.temporada)) continue;
    var semanaFila = Number(fila[GC.SEMANA - 1] || 1) - 1;
    if (semanaFila !== ctx.sectionIndex) continue; // Solo la semana vigente

    var tagFila = String(fila[GC.TAG - 1] || '').trim().toUpperCase();
    if (!tagFila || !tagsInactivos.hasOwnProperty(tagFila)) continue;

    var pIdxFila = Number(fila[GC.PERIOD_IDX - 1] || 0);
    var dOff = pIdxFila - basePIdx; // 0=Jueves, 1=Viernes, 2=Sábado, 3=Domingo
    if (dOff < 0 || dOff > 3) continue; // Filas fuera de Jue-Dom (no debería haber, por las dudas)

    var clanFila   = String(fila[GC.CLAN - 1] || 'Sin clan');
    var nombreFila = String(fila[GC.NOMBRE - 1] || '') || tagsInactivos[tagFila];
    var ataquesDia = Number(fila[GC.ATAQUES_HOY - 1]) || 0;
    var fameFila   = Number(fila[GC.FAME   - 1]) || 0;
    var barcosFila = Number(fila[GC.BARCOS - 1]) || 0;

    var porSemAp = filasClanAp[tagFila] || (filasClanAp[tagFila] = {});
    (porSemAp[semanaFila] || (porSemAp[semanaFila] = [])).push({ pIdx: pIdxFila, clan: clanFila });

    if (!grupos[clanFila]) grupos[clanFila] = {};
    if (!grupos[clanFila][tagFila]) {
      grupos[clanFila][tagFila] = {
        nombre: nombreFila,
        dias: [
          { ataques: 0, puntaje: 0, barcos: 0 },
          { ataques: 0, puntaje: 0, barcos: 0 },
          { ataques: 0, puntaje: 0, barcos: 0 },
          { ataques: 0, puntaje: 0, barcos: 0 }
        ]
      };
    }
    var registro = grupos[clanFila][tagFila];
    if (ataquesDia > registro.dias[dOff].ataques) registro.dias[dOff].ataques = ataquesDia; // por si hubiera algún duplicado suelto
    if (nombreFila) registro.nombre = nombreFila; // se queda con el nombre más reciente visto

    // GC.FAME/GC.BARCOS son acumulados de TODA la semana (no del día); aquí solo se registra el acumulado del periodo, el delta se calcula después. [→ Contexto_Base_Web.md §38B188]
    var claveTC = tagFila + '|' + clanFila;
    if (!fameByKeyPeriod[claveTC])   fameByKeyPeriod[claveTC]   = {};
    if (!barcosByKeyPeriod[claveTC]) barcosByKeyPeriod[claveTC] = {};
    fameByKeyPeriod[claveTC][pIdxFila]   = fameFila;
    barcosByKeyPeriod[claveTC][pIdxFila] = Math.max(barcosByKeyPeriod[claveTC][pIdxFila] || 0, barcosFila);
  }

  // Segunda pasada: Puntaje/Barcos del día = acumulado de hoy - acumulado de ayer por Tag+Clan; en el jueves 'ayer' es 0 (el contador se reinicia cada semana de guerra). [→ Contexto_Base_Web.md §38B189]
  Object.keys(grupos).forEach(function (clanNombre) {
    Object.keys(grupos[clanNombre]).forEach(function (tag) {
      var registro = grupos[clanNombre][tag];
      var claveTC  = tag + '|' + clanNombre;
      for (var d = 0; d < 4; d++) {
        var pIdxHoy  = basePIdx + d;
        var pIdxAyer = pIdxHoy - 1;

        var fameHoy   = (fameByKeyPeriod[claveTC]   && fameByKeyPeriod[claveTC][pIdxHoy])    || 0;
        var fameAyer  = (fameByKeyPeriod[claveTC]   && fameByKeyPeriod[claveTC][pIdxAyer])   || 0;
        registro.dias[d].puntaje = Math.min(Math.max(fameHoy - fameAyer, 0), 900);

        var barcosHoy  = (barcosByKeyPeriod[claveTC] && barcosByKeyPeriod[claveTC][pIdxHoy])  || 0;
        var barcosAyer = (barcosByKeyPeriod[claveTC] && barcosByKeyPeriod[claveTC][pIdxAyer]) || 0;
        registro.dias[d].barcos = Math.max(barcosHoy - barcosAyer, 0);
      }
    });
  });

  var resultado = {};
  var opcMemoAportes = {}; // §PF703: memo de _diasOpcionalesClanSemana_() (una evaluación por clan)
  Object.keys(grupos).forEach(function (clanNombre) {
    // §PF703: días de esta semana en que el clan ya había cruzado la meta (hoy solo el domingo, PF599) + los días que un administrador justificó a ese jugador.
    var opcDiasClan = _diasOpcionalesClanSemana_(clanNombre, ctx.temporada, ctx.sectionIndex, opcMemoAportes);
    var lista = Object.keys(grupos[clanNombre]).map(function (tag) {
      var r = grupos[clanNombre][tag];
      var total = r.dias[0].ataques + r.dias[1].ataques + r.dias[2].ataques + r.dias[3].ataques;
      var puntaje = {
        j: r.dias[0].puntaje, v: r.dias[1].puntaje, s: r.dias[2].puntaje, d: r.dias[3].puntaje
      };
      puntaje.total = puntaje.j + puntaje.v + puntaje.s + puntaje.d;
      var barcos = {
        j: r.dias[0].barcos, v: r.dias[1].barcos, s: r.dias[2].barcos, d: r.dias[3].barcos
      };
      barcos.total = barcos.j + barcos.v + barcos.s + barcos.d;
      var filaAporte = {
        tag:     tag,
        nombre:  r.nombre,
        j:       r.dias[0].ataques,
        v:       r.dias[1].ataques,
        s:       r.dias[2].ataques,
        d:       r.dias[3].ataques,
        total:   total,
        puntaje: puntaje,
        barcos:  barcos
      };
      var opcAporte = _opcClanParaJugador_(opcDiasClan, filasClanAp, tag, ctx.sectionIndex, clanNombre, ctx.temporada), justAporte = [];
      ['j', 'v', 's', 'd'].forEach(function (letra, dd) {
        if (!_juEsJustificado_(tag, ctx.temporada, basePIdx + dd)) return;
        justAporte.push(letra);
        if (opcAporte.indexOf(letra) < 0) opcAporte.push(letra);
      });
      opcAporte.sort(function (x, y) { return 'jvsd'.indexOf(x) - 'jvsd'.indexOf(y); });
      if (opcAporte.length) filaAporte.opc = opcAporte;   // §PF703: campo aditivo, igual que `opc` de Valores diarios
      if (justAporte.length) filaAporte.just = justAporte;
      return filaAporte;
    }).filter(function (r) { return r.total > 0; }); // Sin aportes reales de ataques esta semana, no se muestra

    if (lista.length > 0) {
      lista.sort(function (a, b) { return b.total - a.total; });
      resultado[clanNombre] = lista;
    }
  });

  return resultado;
}

// _webAportesInactivos(token): endpoint 'webAportesInactivos' (router en doGet); valida la sesión de admin dentro (patrón de 37_Web_API.gs); token inválido -> { ok:false, error } sin tocar Inactivos ni Guerra. [→ Contexto_Base_Web.md §38B144]
function _webAportesInactivos(token) {
  if (!_webAuthValidar(token)) return { ok: false, error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var ss  = _getSs();
  var ctx = _getCtx();
  return { ok: true, aportesInactivos: _getAportesInactivosSemanaActual(ss, ctx) };
}

// ----- Diagnóstico de la guerra en vivo: ayudas -----

function _diagGuerraVivo_(texto) {
  var tz = Session.getScriptTimeZone() || 'America/Lima';
  var linea = Utilities.formatDate(new Date(), tz, 'dd/MM HH:mm:ss') + ' ' + texto;
  try { Logger.log(linea); } catch (e1) { /* nada que hacer */ }
  try { console.log(linea); } catch (e2) { /* nada que hacer */ }
  try {
    var cache = CacheService.getScriptCache();
    // La medición completa de la última recalculada tiene su propia clave. [→ Contexto_Base_Web.md §38B115]
    if (String(texto).indexOf('[Dashboard]') === 0) cache.put(DIAG_GUERRA_VIVO_DASH_KEY, linea, 21600);
    // Los 'caché HIT' son decenas por hora y llenaban la lista; no se guardan aquí. [→ Contexto_Base_Web.md §38B116]
    if (String(texto).indexOf('caché HIT') !== -1) return;
    var previas = cache.get(DIAG_GUERRA_VIVO_KEY);
    var lista = previas ? previas.split('\n') : [];
    lista.unshift(linea);
    cache.put(DIAG_GUERRA_VIVO_KEY, lista.slice(0, 15).join('\n'), 21600);
  } catch (e3) { /* caché no disponible: se omite */ }
}

function _testTamanioGuerraEnVivoUna_(admin) {
  var t0 = Date.now();
  var datos = _webGuerraEnVivo({ esAdmin: admin });
  var ms = Date.now() - t0;
  var json = JSON.stringify(datos);
  Logger.log('[Tamaño] webGuerraEnVivo: ' + ms + ' ms | ' + json.length + ' caracteres (~' + Math.round(json.length / 1024) + ' KB)');
  var partes = [];
  Object.keys(datos || {}).forEach(function (k) {
    var n = JSON.stringify(datos[k] === undefined ? null : datos[k]).length;
    partes.push({ k: k, n: n });
  });
  partes.sort(function (a, b) { return b.n - a.n; });
  partes.slice(0, 8).forEach(function (x) {
    Logger.log('[Tamaño]   ' + x.k + ': ' + Math.round(x.n / 1024) + ' KB (' + Math.round(100 * x.n / json.length) + '%)');
  });
  var vd = datos && datos.valoresDiariosPorSemana;
  if (vd) {
    var inact = 0, total = 0;
    Object.keys(vd).forEach(function (t) { Object.keys(vd[t]).forEach(function (sem) { Object.keys(vd[t][sem]).forEach(function (cl) {
      (vd[t][sem][cl] || []).forEach(function (f) { total++; if (f && f.activo === false) inact++; });
    }); }); });
    Logger.log('[Tamaño] valoresDiariosPorSemana: ' + total + ' filas, ' + inact + ' de inactivos');
  }
}
