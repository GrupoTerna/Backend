// 43_Menu_Dinamico.gs
// Índice de contenido del bot y del panel web (reemplaza la hoja Menú): Docs de Drive (Estático) + Información sobre el clan y Mensajes (Dinámico); se guarda en Drive y caché. [→ Contexto_Base_Web.md §43B001]

// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 27-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Menú dinámico: refrescar, sincronizar plantillas y reconstruir el índice
//  Parte 2 — Funciones que no se corren a mano
//    - Menú dinámico: actualizar
//    - Índice de contenido: actualizar, reconstruir, leer y guardar
//    - Índice de contenido: entradas estáticas, dinámicas y orden
// Dentro de cada tema, en el orden en que se espera ejecutarlas. Al reordenar no se cambió el código de ninguna función.

// ==============================================================================
// ÍNDICE DE CONTENIDO
// ------------------------------------------------------------------------------
// Dónde vive el índice (caché 6 h → Indice_Contenido.json en Drive → reconstrucción) y qué entradas guarda; ver AVISOS ABIERTOS / FASE B en 09_API_ClashRoyale.gs. [→ Contexto_Base_Web.md §43B009]
// ==============================================================================
var INDICE_CONTENIDO_FILE       = 'Indice_Contenido.json';

var INDICE_CONTENIDO_CACHE_META = 'IDX_CONT_META';

var INDICE_CONTENIDO_CACHE_TTL  = 21600; // 6 h, máximo de CacheService

var INDICE_CONTENIDO_CHUNK      = 24000; // caracteres por parte (peor caso UTF-8: 96 KB)

// =============================================================================
// PARTE 1 — FUNCIONES QUE SE CORREN A MANO
// =============================================================================

// ----- Menú dinámico: refrescar, sincronizar plantillas y reconstruir el índice -----

// Wrapper manual: refresca el índice con syncPlantillasDesdeDrive() y _actualizarMenuDinamico(); ya no escribe ninguna hoja. [→ Contexto_Base_Web.md §43B002]
function actualizarMenuSheet() {
  syncPlantillasDesdeDrive();
  _actualizarMenuDinamico();
}

// ---------------------------------------------------------------------------
// Sincronización de plantillas desde Drive (carpeta raíz + 5 subcarpetas) al índice; nombre de Doc "Categoría - Subcategoría - Clan"; renombrado automático del formato antiguo. [→ Contexto_Base_Web.md §43B003]
// ---------------------------------------------------------------------------
function syncPlantillasDesdeDrive() {
  var ss = _getSs();

  var est = _leerEntradasEstaticasDrive(ss);
  if (!est) return;

  function clave(cat, sub, clan) { return cat + '||' + sub + '||' + clan; }
  var entradas = est.entradas;
  var orden    = est.orden;

  var totalDocsValidos = orden.length;
  if (totalDocsValidos === 0) {
    Logger.log('[Plantillas] Sin documentos válidos encontrados.');
  }

  // Preservar las entradas Dinámico ya guardadas (no se relee Mensajes aquí).
  var preservadas = _leerEntradasIndiceGuardadoPorTipo('Dinámico');
  for (var p = 0; p < preservadas.length; p++) {
    var e  = preservadas[p];
    var k2 = clave(e.categoria, e.subcategoria, e.clan);
    if (!entradas[k2]) {
      entradas[k2] = e;
      orden.push(k2);
    }
  }

  _actualizarIndiceContenido(ss, entradas, orden);
  Logger.log('[Plantillas] Sincronizados ' + totalDocsValidos + ' documentos desde Drive hacia el índice de contenido.');
}

// Manual: fuerza la reconstrucción del índice desde Drive, Clan y Mensajes (ejecutar una vez tras instalar esta versión). [→ Contexto_Base_Web.md §43B016]
function inicializarIndiceContenido() {
  var idx = _reconstruirIndiceContenido(true); // §PF673: a mano se vuelven a abrir todos los Docs, sin reutilizar lo guardado
  Logger.log('[Índice] Listo: ' + idx.length + ' entradas.');
}

// =============================================================================
// PARTE 2 — FUNCIONES QUE NO SE CORREN A MANO
// =============================================================================

// ----- Menú dinámico: actualizar -----

// Refresca las entradas Dinámico (Mensajes + hoja Clan) preservando las Estático; se ejecuta tras runPendientesYMensajes(). [→ Contexto_Base_Web.md §43B005]
function _actualizarMenuDinamico() {
  var ss = _getSs();

  function clave(cat, sub, clan) { return cat + '||' + sub + '||' + clan; }

  var entradas = {};
  var orden    = [];

  // 1) Entradas Estático ya frescas en el índice (prioridad, igual que antes).
  var estaticas = _leerEntradasIndiceGuardadoPorTipo('Estático');
  if (estaticas.length === 0) {
    Logger.log('[Índice] No hay entradas Estático guardadas: se reconstruye todo el índice.');
    _reconstruirIndiceContenido();
    return;
  }
  for (var e0 = 0; e0 < estaticas.length; e0++) {
    var e  = estaticas[e0];
    var k0 = clave(e.categoria, e.subcategoria, e.clan);
    if (!entradas[k0]) {
      entradas[k0] = e;
      orden.push(k0);
    }
  }

  // 2) y 3) Información sobre el clan + Mensajes.
  _agregarEntradasDinamicas(ss, entradas, orden);

  _actualizarIndiceContenido(ss, entradas, orden);
}

// ----- Índice de contenido: actualizar, reconstruir, leer y guardar -----

// Núcleo compartido: ordena las entradas ya resueltas por Extra y hoja Clan y las guarda como índice (Drive + caché). [→ Contexto_Base_Web.md §43B004]
function _actualizarIndiceContenido(ss, entradas, orden) {
  if (orden.length === 0) {
    Logger.log('[Índice] Sin datos — índice sin cambios.');
    return [];
  }
  var lista = _ordenarEntradasIndice(ss, orden.map(function(k) { return entradas[k]; }));
  var indice = [];
  for (var i = 0; i < lista.length; i++) {
    var e = lista[i];
    var itemIdx = {
      categoria:    e.categoria,
      subcategoria: e.subcategoria,
      clan:         e.clan,
      tipo:         e.tipo,
      contenido:    (e.contenido !== undefined) ? e.contenido : '',
      docId:        e.docId || ''
    };
    // §PF673: fecha de modificación del Doc y momento de la lectura completa; sirven para no volver a abrir un Doc que no cambió. Solo las entradas Estático que no son de administración los traen.
    if (e.docMod) { itemIdx.docMod = e.docMod; itemIdx.docLeido = e.docLeido || 0; }
    indice.push(itemIdx);
  }
  _guardarIndiceContenido(indice);
  Logger.log('[Índice] Guardado con ' + indice.length + ' entradas.');
  return indice;
}

// Reconstruye el índice desde las fuentes reales; prioridad Estático > Información sobre el clan > Mensajes. [→ Contexto_Base_Web.md §43B013]
function _reconstruirIndiceContenido(forzarLecturaCompleta) {
  var ss = _getSs();
  var est = _leerEntradasEstaticasDrive(ss, forzarLecturaCompleta);
  if (!est) {
    Logger.log('[Índice] Sin acceso a las carpetas de Drive: no se reconstruye el índice.');
    return _leerIndiceGuardado() || [];
  }
  var entradas = est.entradas;
  var orden    = est.orden;
  _agregarEntradasDinamicas(ss, entradas, orden);
  return _actualizarIndiceContenido(ss, entradas, orden);
}

// Devuelve el índice completo: caché → Drive → reconstrucción desde las fuentes. [→ Contexto_Base_Web.md §43B010]
function _getIndiceContenido() {
  var idx = _leerIndiceContenidoDeCache();
  if (idx && idx.length) return idx;

  idx = _leerIndiceContenidoDeDrive();
  if (idx && idx.length) {
    _guardarIndiceContenidoEnCache(JSON.stringify(idx));
    return idx;
  }

  Logger.log('[Índice] No hay índice en caché ni en Drive: se reconstruye desde las fuentes.');
  return _reconstruirIndiceContenido();
}

function _leerIndiceContenidoDeCache() {
  try {
    var cache = CacheService.getScriptCache();
    var meta = cache.get(INDICE_CONTENIDO_CACHE_META);
    if (!meta) return null;
    var m = JSON.parse(meta);
    var claves = [];
    for (var i = 0; i < m.n; i++) claves.push('IDX_CONT_' + m.ts + '_' + i);
    var got = cache.getAll(claves);
    var partes = [];
    for (var j = 0; j < claves.length; j++) {
      var v = got[claves[j]];
      if (v === undefined || v === null) return null; // alguna parte venció
      partes.push(v);
    }
    return JSON.parse(partes.join(''));
  } catch (e) {
    return null;
  }
}

function _leerIndiceContenidoDeDrive() {
  try {
    var folder = DriveApp.getFolderById(DRIVE_FOLDER_ID_OTROS);
    var files = folder.getFilesByName(INDICE_CONTENIDO_FILE);
    if (!files.hasNext()) return null;
    var parsed = JSON.parse(files.next().getBlob().getDataAsString('UTF-8'));
    return (parsed && parsed.entradas instanceof Array) ? parsed.entradas : null;
  } catch (e) {
    Logger.log('[Índice] Error leyendo el índice desde Drive: ' + e.message);
    return null;
  }
}

// Devuelve el índice guardado (caché → Drive) sin reconstruir; null si no existe. [→ Contexto_Base_Web.md §43B014]
function _leerIndiceGuardado() {
  var idx = _leerIndiceContenidoDeCache();
  if (idx && idx.length) return idx;
  idx = _leerIndiceContenidoDeDrive();
  if (idx && idx.length) return idx;
  return null;
}

// Persiste el índice en Drive y caché; nunca lanza error. [→ Contexto_Base_Web.md §43B012]
function _guardarIndiceContenido(lista) {
  try {
    var folder = DriveApp.getFolderById(DRIVE_FOLDER_ID_OTROS);
    var files = folder.getFilesByName(INDICE_CONTENIDO_FILE);
    var contenido = JSON.stringify({ _ts: Date.now(), entradas: lista });
    if (files.hasNext()) {
      _setContentConConteo_(files.next(), contenido);
      while (files.hasNext()) files.next().setTrashed(true); // duplicados
    } else {
      _createFileConConteo_(folder, INDICE_CONTENIDO_FILE, contenido, MimeType.PLAIN_TEXT);
    }
  } catch (e) {
    Logger.log('[Índice] Error guardando el índice en Drive: ' + e.message);
  }
  _guardarIndiceContenidoEnCache(JSON.stringify(lista));
}

function _guardarIndiceContenidoEnCache(json) {
  try {
    var cache = CacheService.getScriptCache();
    var ts = String(Date.now());
    var n = Math.max(1, Math.ceil(json.length / INDICE_CONTENIDO_CHUNK));
    var partes = {};
    for (var i = 0; i < n; i++) {
      partes['IDX_CONT_' + ts + '_' + i] = json.substr(i * INDICE_CONTENIDO_CHUNK, INDICE_CONTENIDO_CHUNK);
    }
    cache.putAll(partes, INDICE_CONTENIDO_CACHE_TTL);
    cache.put(INDICE_CONTENIDO_CACHE_META, JSON.stringify({ ts: ts, n: n }), INDICE_CONTENIDO_CACHE_TTL);
  } catch (e) {
    Logger.log('[Índice] No se pudo guardar el índice en caché: ' + e.message);
  }
}

// Entradas del índice de un tipo ('Estático' o 'Dinámico'); reconstruye el índice si no existe. [→ Contexto_Base_Web.md §43B011]
function _leerEntradasIndicePorTipo(tipo) {
  var todo = _getIndiceContenido();
  var out = [];
  for (var i = 0; i < todo.length; i++) {
    if (todo[i].tipo === tipo) out.push(todo[i]);
  }
  return out;
}

// Como _leerEntradasIndicePorTipo() pero sin reconstruir: devuelve [] si no hay índice guardado. [→ Contexto_Base_Web.md §43B015]
function _leerEntradasIndiceGuardadoPorTipo(tipo) {
  var todo = _leerIndiceGuardado() || [];
  var out = [];
  for (var i = 0; i < todo.length; i++) {
    if (todo[i].tipo === tipo) out.push(todo[i]);
  }
  return out;
}

// ----- Índice de contenido: entradas estáticas, dinámicas y orden -----

// Lee los Docs de la carpeta raíz de plantillas y subcarpetas; devuelve {entradas, orden} o null si no pudo abrir ninguna carpeta. [→ Contexto_Base_Web.md §43B017]
function _leerEntradasEstaticasDrive(ss, forzarLecturaCompleta) {
  // Carpeta raíz "Plantillas" + sus 5 subcarpetas (Torneos y sorteos, Otras,
  // Mazos, Descripciones, Bienvenidas). Una carpeta que falle al abrirse se
  // omite (con log) sin cortar el resto — ver _getCarpetasPlantillas().
  var carpetas = _getCarpetasPlantillas();
  if (carpetas.length === 0) {
    Logger.log('[Plantillas] No se pudo abrir ninguna carpeta (ni la raíz ni las subcarpetas). Se omite la sincronización.');
    return null;
  }

  // Junta los Google Docs de la raíz + las 5 subcarpetas en un solo array
  // antes de procesarlos, para que el resto de la función (parseo,
  // renombrado automático, etc.) no cambie: sigue siendo un único recorrido
  // secuencial, solo que la fuente ahora son varias carpetas en vez de una.
  var todosLosArchivos = [];
  for (var c = 0; c < carpetas.length; c++) {
    var iterArchivos = carpetas[c].getFilesByType(MimeType.GOOGLE_DOCS);
    while (iterArchivos.hasNext()) todosLosArchivos.push(iterArchivos.next());
  }

  function clave(cat, sub, clan) { return cat + '||' + sub + '||' + clan; }
  var entradas = {};
  var orden    = [];

  // §PF673: un Doc que no cambió desde la última lectura completa no se vuelve a abrir; se reutiliza su texto del índice guardado. Condiciones, todas a la vez: (1) no es de Bienvenida ni Descripción, porque a esos se les reescribe el bloque de administración con datos de Directorio y Players en cada lectura; (2) el índice guardado trae su docId con la misma fecha de modificación que Drive informa ahora y el mismo nombre (categoría, subcategoría y clan); (3) esa lectura completa tiene menos de 24 h, de modo que cada Doc se abre al menos una vez al día aunque Drive no avisara de un cambio; (4) no se pidió lectura completa a mano (`inicializarIndiceContenido`).
  var RELECTURA_MAX_MS_ = 24 * 60 * 60 * 1000;
  var previasPorDocId_ = {};
  if (!forzarLecturaCompleta) {
    try {
      var previasEst_ = _leerEntradasIndiceGuardadoPorTipo('Estático');
      for (var pv0_ = 0; pv0_ < previasEst_.length; pv0_++) {
        var pvE_ = previasEst_[pv0_];
        if (pvE_ && pvE_.docId && Number(pvE_.docMod) > 0 && Number(pvE_.docLeido) > 0 && pvE_.contenido) previasPorDocId_[pvE_.docId] = pvE_;
      }
    } catch (ePrev_) {
      Logger.log('[Plantillas] No se pudo leer el índice guardado para reutilizar Docs sin cambios; se abren todos: ' + ePrev_.message);
      previasPorDocId_ = {};
    }
  }
  var nOmitidosPl_ = 0;
  var respaldoPlPorDocId_ = null, nTopeConTextoPl_ = 0, nTopeSinTextoPl_ = 0; // §PF684

  // §PF672: abrir cada Doc con DocumentApp.openById es lo que más tarda de esta lectura (5-dic-2026, runUpdate: 339 s sin una línea de registro). Medidores: latido cada 15 s, y al terminar cuánto sumó abrir y leer los Docs, el más lento y cuántos se reescribieron. Solo registro.
  var tPlIni_ = _medidorEmpieza_('Plantillas: abrir y leer cada Doc de Drive');
  var latPl_ = _latidoCrear_('Plantillas: abrir y leer los Docs', todosLosArchivos.length);
  var msDocsPl_ = 0, msMaxPl_ = 0, nombreMaxPl_ = '', nReescritosPl_ = 0, nLeidosPl_ = 0;
  function acumDocPl_(desde, nombreDoc) {
    var ms = Date.now() - desde;
    msDocsPl_ += ms; nLeidosPl_++;
    if (ms > msMaxPl_) { msMaxPl_ = ms; nombreMaxPl_ = nombreDoc; }
  }

  for (var idxArch = 0; idxArch < todosLosArchivos.length; idxArch++) {
    _latidoTick_(latPl_, idxArch, function () { return 'abrir y leer ' + _medidorSeg_(msDocsPl_) + ' s en ' + nLeidosPl_ + ' Docs, más lento ' + _medidorSeg_(msMaxPl_) + ' s («' + nombreMaxPl_ + '»), ' + nReescritosPl_ + ' reescritos, ' + nOmitidosPl_ + ' omitidos sin abrir'; });
    var f = todosLosArchivos[idxArch];
    var nombre = f.getName();

    // Detectar y migrar formato antiguo "Clan - Categoría" (exactamente 1 separador " - ")
    var partes = nombre.split(' - ');
    if (partes.length === 2) {
      // Formato antiguo: intentar renombrar buscando subcategoría en el índice
      var nuevoNombre = _renombrarDocFormatoAntiguo(ss, f, partes[0].trim(), partes[1].trim());
      if (nuevoNombre) {
        nombre = nuevoNombre;
        partes = nombre.split(' - ');
      }
    }

    if (partes.length < 3) {
      Logger.log('[Plantillas] Ignorado (no cumple estructura "Categoría - Subcategoría - Clan"): ' + nombre);
      continue;
    }

    var categoria    = partes[0].trim();
    var subcategoria = partes[1].trim();
    var clan         = partes.slice(2).join(' - ').trim(); // por si el clan tiene " - "

    if (!categoria || !subcategoria || !clan) {
      Logger.log('[Plantillas] Ignorado (parte vacía): ' + nombre);
      continue;
    }

    // §PF673: la fecha de modificación se lee ANTES de abrir el Doc; si alguien lo edita entre las dos cosas, la fecha guardada queda más vieja que el texto y la próxima lectura lo vuelve a abrir (nunca al revés).
    var esAdminPl_ = ADMIN_DOC_CATEGORIAS.indexOf(_adminDocNorm_(categoria)) >= 0;
    var modAntesPl_ = 0;
    if (!esAdminPl_) {
      try { modAntesPl_ = f.getLastUpdated().getTime(); } catch (eMod_) { modAntesPl_ = 0; }
      var pvDoc_ = previasPorDocId_[f.getId()];
      if (modAntesPl_ > 0 && pvDoc_ && Number(pvDoc_.docMod) === modAntesPl_ &&
          (Date.now() - Number(pvDoc_.docLeido)) < RELECTURA_MAX_MS_ &&
          pvDoc_.categoria === categoria && pvDoc_.subcategoria === subcategoria && pvDoc_.clan === clan) { // clan-por-nombre-ok: no identifica un clan; compara el nombre del Doc con el guardado para detectar un renombrado y releerlo
        var kOm_ = clave(categoria, subcategoria, clan);
        if (!entradas[kOm_]) {
          entradas[kOm_] = { categoria: categoria, subcategoria: subcategoria, clan: clan, tipo: 'Estático', contenido: pvDoc_.contenido, docId: f.getId(), docMod: modAntesPl_, docLeido: Number(pvDoc_.docLeido) };
          orden.push(kOm_);
        }
        nOmitidosPl_++;
        continue;
      }
    }

    // §PF684: la ejecución ya pasó el tope: no se abre este Doc; si el índice guardado tiene su texto, se reutiliza (se relee en la próxima sincronización) y, si no, se omite esta vez.
    if ((Date.now() - MEDIDOR_T0_MS_) >= CFG.PLANTILLAS_TOPE_EJEC_MS) {
      if (!respaldoPlPorDocId_) {
        respaldoPlPorDocId_ = {};
        try {
          var respEst_ = _leerEntradasIndiceGuardadoPorTipo('Estático');
          for (var rs_ = 0; rs_ < respEst_.length; rs_++) { if (respEst_[rs_] && respEst_[rs_].docId && respEst_[rs_].contenido) respaldoPlPorDocId_[respEst_[rs_].docId] = respEst_[rs_]; }
        } catch (eRsp_) { Logger.log('[Plantillas] §PF684: no se pudo leer el índice guardado para reutilizar el texto: ' + eRsp_.message); }
      }
      var rspDoc_ = respaldoPlPorDocId_[f.getId()];
      var kTope_ = clave(categoria, subcategoria, clan);
      if (rspDoc_) {
        if (!entradas[kTope_]) {
          entradas[kTope_] = { categoria: categoria, subcategoria: subcategoria, clan: clan, tipo: 'Estático', contenido: rspDoc_.contenido, docId: f.getId() };
          if (rspDoc_.docMod) { entradas[kTope_].docMod = rspDoc_.docMod; entradas[kTope_].docLeido = rspDoc_.docLeido || 0; }
          orden.push(kTope_);
        }
        nTopeConTextoPl_++;
      } else {
        nTopeSinTextoPl_++;
      }
      continue;
    }

    var contenido = '';
    var tDocPl_ = Date.now(); // §PF672
    try {
      var docPlantilla = DocumentApp.openById(f.getId());
      // PF186 (23-oct-2026, pedido de la usuaria): en los Docs de Bienvenida y Descripción, el bloque Líder / Colíderes / Administradores se reescribe con los datos reales de Directorio antes de leer el texto; solo se guarda el Doc si algo cambió. [→ Contexto_Base_Web.md §PF186]
      try {
        if (_adminDocActualizar_(docPlantilla, categoria, clan)) {
          nReescritosPl_++; // §PF672
          docPlantilla.saveAndClose();
          docPlantilla = DocumentApp.openById(f.getId());
        }
      } catch (eAdm) {
        Logger.log('[Plantillas] No se pudo actualizar la administración de "' + nombre + '": ' + eAdm.message);
      }
      contenido = docPlantilla.getBody().getText().trim();
    } catch(e2) {
      acumDocPl_(tDocPl_, nombre); // §PF672
      Logger.log('[Plantillas] Error leyendo "' + nombre + '": ' + e2.message);
      continue;
    }
    acumDocPl_(tDocPl_, nombre); // §PF672
    if (!contenido) continue;

    // Prioridad: el primer Doc de una misma clave gana; se guardan contenido y docId (permite al panel web armar el link de exportación a PDF). [→ Contexto_Base_Web.md §43B018]
    var k = clave(categoria, subcategoria, clan);
    if (!entradas[k]) {
      entradas[k] = { categoria: categoria, subcategoria: subcategoria, clan: clan, tipo: 'Estático', contenido: contenido, docId: f.getId() };
      if (!esAdminPl_ && modAntesPl_ > 0) { entradas[k].docMod = modAntesPl_; entradas[k].docLeido = Date.now(); } // §PF673
      orden.push(k);
    }
  }

  if (nTopeConTextoPl_ || nTopeSinTextoPl_) {
    Logger.log('[Plantillas] §PF684: la ejecución pasó los ' + Math.round(CFG.PLANTILLAS_TOPE_EJEC_MS / 1000) + ' s abriendo Docs (' + _medidorEjec_() + '): ' + nTopeConTextoPl_ + ' Doc(s) quedan con el texto del índice guardado y ' + nTopeSinTextoPl_ + ' sin texto guardado se omiten esta vez; se releen en la próxima sincronización.');
  }
  _medidorTermina_('Plantillas: abrir y leer cada Doc de Drive', tPlIni_, nLeidosPl_ + ' Docs abiertos en ' + _medidorSeg_(msDocsPl_) + ' s (más lento ' + _medidorSeg_(msMaxPl_) + ' s: «' + nombreMaxPl_ + '»), ' + nReescritosPl_ + ' reescritos, ' + nOmitidosPl_ + ' omitidos sin abrir porque no cambiaron');
  return { entradas: entradas, orden: orden };
}

// Intenta renombrar un Doc de formato antiguo "Clan - Categoría" a "Categoría - Subcategoría - Clan"; devuelve el nombre nuevo o null. [→ Contexto_Base_Web.md §43B006]
function _renombrarDocFormatoAntiguo(ss, file, clan, categoria) {
  var catNorm  = categoria.trim().toLowerCase();
  var clanNorm = clan.trim().toLowerCase();
  var subcategoria = null;

  // 1. Intentar buscar en el índice guardado (sin reconstruir: esta función corre DENTRO de la lectura
  // de Drive que usa la reconstrucción del índice).
  var guardado = _leerIndiceGuardado() || [];
  for (var i = 0; i < guardado.length; i++) {
    if (String(guardado[i].categoria || '').trim().toLowerCase() === catNorm &&
        String(guardado[i].clan || '').trim().toLowerCase() === clanNorm) {
      subcategoria = String(guardado[i].subcategoria || '').trim();
      break;
    }
  }

  // 2. Fallback: mapa estático basado en la estructura conocida del sistema
  //    Clan específico → Subcategoría = 'Particular'
  //    Clan familia/comunidad → Subcategoría según Categoría
  if (!subcategoria) {
    var CLANES_PARTICULARES = [
      'grupo乂terna™', 'grupoxterna™2', 'grupoxterna™3', 'mini乂ternas™'
    ];
    var CLANES_COMUNIDAD = [
      'ᴳ乂ᵀ ⚜️ familia terna', 'familia terna'
    ];
    var MAPA_SUBCATEGORIA_FALLBACK = {
      'bienvenida':          { particular: 'Particular', comunidad: 'Particular' },
      'descripción':         { particular: 'Particular', comunidad: 'Chat General',
                               comunidades: { 'Comunidad': true, 'Detectives': true, 'RoyaleAPI': true } },
      'defensas de barcos':  { particular: 'Comunidad', comunidad: 'Comunidad' },
      'día de guerra':       { particular: 'Comunidad', comunidad: 'Comunidad' },
      'etiqueta de miembro': { particular: 'Particular', comunidad: 'Comunidad' },
      'celular':             { particular: 'Particular', comunidad: 'Chat General' },
      'mensaje de guerra':   { particular: 'Particular', comunidad: 'Chat General' },
      'información del clan':{ particular: 'Terna',      comunidad: 'Vetado' },
      'información sobre mí':{ particular: 'Terna',      comunidad: 'Terna' },
    };

    var esParticular = CLANES_PARTICULARES.indexOf(clanNorm) >= 0;
    var entrada = MAPA_SUBCATEGORIA_FALLBACK[catNorm];
    if (entrada) {
      subcategoria = esParticular ? entrada.particular : entrada.comunidad;
    }
    // Para Descripción con subcategorías múltiples, intentar inferir por nombre del clan
    if (catNorm === 'descripción' && !esParticular) {
      var clanLow = clanNorm;
      if (clanLow.indexOf('detective') >= 0)      subcategoria = 'Detectives';
      else if (clanLow.indexOf('royale') >= 0)    subcategoria = 'RoyaleAPI';
      else if (clanLow.indexOf('comunidad') >= 0) subcategoria = 'Comunidad';
      else                                         subcategoria = 'Chat General';
    }
  }

  if (!subcategoria) {
    Logger.log('[Plantillas] No se pudo determinar subcategoría para renombrar: "' + clan + ' - ' + categoria + '"');
    return null;
  }

  var nuevoNombre = categoria + ' - ' + subcategoria + ' - ' + clan;
  try {
    file.setName(nuevoNombre);
    Logger.log('[Plantillas] Renombrado: "' + clan + ' - ' + categoria + '" → "' + nuevoNombre + '"');
    return nuevoNombre;
  } catch(e) {
    Logger.log('[Plantillas] Error al renombrar "' + file.getName() + '": ' + e.message);
    return null;
  }
}

// Agrega las entradas Dinámico (Información sobre el clan y Mensajes) a entradas/orden sin pisar claves ya presentes. [→ Contexto_Base_Web.md §43B019]
function _agregarEntradasDinamicas(ss, entradas, orden) {
  function clave(cat, sub, clan) { return cat + '||' + sub + '||' + clan; }

  // Paso 2: Información sobre el clan se construye directo desde la hoja Clan (hasta el 19/08/2026 lo armaba generarTodosMensajes()). [→ Contexto_Base_Web.md §43B020]
  var clanOrdenInfo        = _getOrdenClanHoja(ss);
  var nombresClanTernaInfo = _getNombresClanesOrdenados(ss, clanOrdenInfo);
  var dataClanInfo         = _getDatosClanHoja(ss);
  for (var ci1 = 0; ci1 < nombresClanTernaInfo.length; ci1++) {
    var clanNombreInfo = nombresClanTernaInfo[ci1];
    var infoClan = dataClanInfo[clanNombreInfo.toLowerCase()];
    if (!infoClan) continue;
    var k1 = clave('Información sobre el clan', infoClan.subcategoria || 'Terna', clanNombreInfo);
    if (!entradas[k1]) {
      entradas[k1] = {
        categoria:    'Información sobre el clan',
        subcategoria: infoClan.subcategoria || 'Terna',
        clan:         clanNombreInfo,
        tipo:         'Dinámico',
        contenido:    _formatearInfoClan(infoClan)
      };
      orden.push(k1);
    }
  }

  // Paso 3: Mensajes fresco → Dinámico solo si la clave no está cubierta; FIX 28-sep-2026: el contenido se lee con MC (Mensajes pasó a 15 columnas) en vez de índice fijo. [→ Contexto_Base_Web.md §43B021]
  var shMsg = ss.getSheetByName(CFG.SHEETS.MENSAJES);
  if (shMsg && shMsg.getLastRow() >= 2) {
    var dataMsg = shMsg.getRange(2, 1, shMsg.getLastRow() - 1, Math.min(MENSAJES_TOTAL_COLS, shMsg.getMaxColumns())).getValues(); // 6-nov-2026 (tanda 7, Clanes por Tag): una hoja que aun no tiene Clan_Tag se lee con las columnas que tiene
    for (var j = 0; j < dataMsg.length; j++) {
      var cat2  = String(dataMsg[j][MC.CATEGORIA    - 1] || '').trim();
      var sub2  = String(dataMsg[j][MC.SUBCATEGORIA - 1] || '').trim();
      var clan2 = String(dataMsg[j][MC.CLAN         - 1] || '').trim();
      var cont2 = String(dataMsg[j][MC.CONTENIDO    - 1] || '').trim();
      if (!cat2 || !sub2 || !clan2) continue;
      var k2 = clave(cat2, sub2, clan2);
      if (!entradas[k2]) {
        entradas[k2] = { categoria: cat2, subcategoria: sub2, clan: clan2, tipo: 'Dinámico', contenido: cont2 };
        orden.push(k2);
      }
    }
  }

}

// Ordena una lista de entradas por Extra (Categoría → Subcategoría) y hoja Clan; devuelve la misma lista ordenada. [→ Contexto_Base_Web.md §43B022]
function _ordenarEntradasIndice(ss, lista) {
  var categoriaOrden    = _getOrdenExtra(ss, 'categoria');
  var subcategoriaOrden = _getOrdenExtra(ss, 'subcategoria');
  var clanOrden         = _getOrdenClanHoja(ss);

  // Ordenar respetando Extra (Categoría → Subcategoría) y hoja Clan
  lista.sort(function(a, b) {
    var oCatA = categoriaOrden[a.categoria.toLowerCase()];
    var oCatB = categoriaOrden[b.categoria.toLowerCase()];
    if (oCatA === undefined) oCatA = 9999;
    if (oCatB === undefined) oCatB = 9999;
    if (oCatA !== oCatB) return oCatA - oCatB;

    var oSubA = subcategoriaOrden[a.subcategoria.toLowerCase()];
    var oSubB = subcategoriaOrden[b.subcategoria.toLowerCase()];
    if (oSubA === undefined) oSubA = 9999;
    if (oSubB === undefined) oSubB = 9999;
    if (oSubA !== oSubB) return oSubA - oSubB;

    var oClanA = clanOrden[a.clan.toLowerCase()];
    var oClanB = clanOrden[b.clan.toLowerCase()];
    if (oClanA === undefined) oClanA = 9999;
    if (oClanB === undefined) oClanB = 9999;
    return oClanA - oClanB;
  });
  return lista;
}

// Lee la hoja Extra y devuelve { valorLower -> índice } para 'categoria' o 'subcategoria'. [→ Contexto_Base_Web.md §43B007]
function _getOrdenExtra(ss, tipo) {
  var sh = ss.getSheetByName(CFG.SHEETS.EXTRA);
  var mapa = {};
  if (!sh || sh.getLastRow() < 2) return mapa;
  // PF141 (29-oct-2026): antes las columnas estaban fijas en L y M (índices 11 y 12), que desde que se agregaron Mostrar_S y
  // Mostrar_D son Rangos y Alerta; Categoría es la N (14) y Subcategoría la O (15). Ahora se busca por el encabezado
  // (con N y O como respaldo) y se lee hasta la columna que haga falta. [→ Contexto_Base_Web.md §PF141]
  var colIdx = _colExtraPorEncabezado_(sh, tipo === 'subcategoria' ? 'subcategoria' : 'categoria', tipo === 'subcategoria' ? 15 : 14) - 1; // 0-based
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(colIdx + 1, 1)).getValues();
  var orden = 0;
  for (var i = 0; i < data.length; i++) {
    var v = String(data[i][colIdx] || '').trim();
    if (v && mapa[v.toLowerCase()] === undefined) {
      mapa[v.toLowerCase()] = orden++;
    }
  }
  return mapa;
}

// Devuelve la columna (1-based) de la hoja Extra cuyo encabezado coincide con `nombre` (sin tilde ni mayúsculas); `respaldo` si no aparece o falla la lectura. [→ Contexto_Base_Web.md §PF141]
function _colExtraPorEncabezado_(sh, nombre, respaldo) {
  try {
    var ultima = sh.getLastColumn();
    if (ultima < 1) return respaldo;
    var encabezados = sh.getRange(1, 1, 1, ultima).getValues()[0];
    for (var c = 0; c < encabezados.length; c++) {
      var h = String(encabezados[c] || '').trim().toLowerCase().replace(/í/g, 'i');
      if (h === nombre) return c + 1;
    }
  } catch (e) {
    Logger.log('[Menú] No se pudo leer el encabezado de Extra (' + e.message + '); se usa la columna ' + respaldo + '.');
  }
  return respaldo;
}

// Lee la hoja Clan y devuelve { nombreClanLower -> índice } según el orden de filas. [→ Contexto_Base_Web.md §43B008]
function _getOrdenClanHoja(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.CLAN);
  var mapa = {};
  if (!sh || sh.getLastRow() < 2) return mapa;
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues();
  for (var i = 0; i < data.length; i++) {
    var v = String(data[i][2] || '').trim();
    if (v) mapa[v.toLowerCase()] = i;
  }
  return mapa;
}
