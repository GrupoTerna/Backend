// ==============================================================================
// 63_Jugadores_Vigilados.gs
// Lista de «jugadores vigilados» (PF711, 8-dic-2026, pedido de la usuaria por #UQ2RJYLVQ): jugadores externos que entran y salen de los clanes Terna.
// Por cada uno se guarda su clan y su rol, se registra cada cambio, se avisa cuando entra a un clan Terna y, si así se pidió, se veta apenas aparece en Directorio.
// Funcionamiento y decisiones: Contexto_Base_Web.md §PF711.
// Datos (Drive, sin hojas nuevas): Jugadores_Vigilados.csv y Jugadores_Vigilados_Historial.csv.
// ==============================================================================

// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill): primero las constantes; luego, por partes:
//  Parte 1 — Funciones que se corren a mano (sembrar el primer jugador y revisar ya)
//  Parte 2 — Funciones que no se corren a mano (activador, comparación, datos, veto y funciones web)

var VJ_ARCHIVO = 'Jugadores_Vigilados.csv';
var VJ_ARCHIVO_HIST = 'Jugadores_Vigilados_Historial.csv';
var VJ_COLS = ['Tag', 'Nombre', 'Motivo', 'Alta', 'Autor', 'Avisar_Entrada', 'Vetar_Al_Entrar', 'Razon_Veto', 'Estado', 'Clan_Actual', 'Clan_Tag_Actual', 'Rol_Actual', 'Ultima_Revision', 'Aviso_Pendiente', 'Nota'];
var VJ_HIST_COLS = ['Fecha', 'Tag', 'Nombre', 'Evento', 'Clan', 'Clan_Tag', 'Rol', 'Detalle'];
var VJ_C = { TAG: 0, NOMBRE: 1, MOTIVO: 2, ALTA: 3, AUTOR: 4, AVISAR: 5, VETAR: 6, RAZON: 7, ESTADO: 8, CLAN: 9, CLAN_TAG: 10, ROL: 11, REVISION: 12, AVISO: 13, NOTA: 14 };
var VJ_ESTADOS = ['Vigilando', 'Vetado', 'Retirado'];
var VJ_HIST_MAX = 600;      // filas que se conservan del historial
var VJ_RAZON_DEFECTO = 'Conducta inapropiada';

// =============================================================================
// PARTE 1 — FUNCIONES QUE SE CORREN A MANO
// =============================================================================

/**
 * vigilarJugadoresSembrar() [→ Contexto_Base_Web.md §PF711]
 * Agrega a la lista el primer jugador vigilado (#UQ2RJYLVQ, V3Speed) con aviso y veto automático. Si ya está en la lista, no hace nada. Se corre una vez.
 */
function vigilarJugadoresSembrar() {
  var r = _vjugAgregar_('UQ2RJYLVQ', {
    motivo: 'Entra y sale de nuestros clanes; se vio como líder de dos clanes y colíder de un tercero',
    avisar: true, vetar: true, razon: VJ_RAZON_DEFECTO
  }, 'Sistema (sembrado por la usuaria)');
  Logger.log('[Vigilados] Sembrar: ' + (r.ok ? 'agregado ' + r.nombre : 'no se agregó: ' + r.error));
}

/**
 * vigilarJugadoresRevisar() [→ Contexto_Base_Web.md §PF711]
 * Revisa ahora a todos los vigilados (lo mismo que hace el activador cada hora) y deja el resumen en el registro.
 */
function vigilarJugadoresRevisar() {
  var r = _vjugRevisarTodos_();
  Logger.log('[Vigilados] ' + r.resumen);
}

// =============================================================================
// PARTE 2 — FUNCIONES QUE NO SE CORREN A MANO
// =============================================================================

// ----- Activador -----

/** Lo llama el activador (08_Activadores.gs, cada hora): revisa a los vigilados sin escribir nada si la lista está vacía. */
function vigilarJugadoresProgramado() {
  var r = _vjugRevisarTodos_();
  if (r.revisados > 0) Logger.log('[Vigilados] ' + r.resumen);
}

// ----- Comparación (función pura, probada en Node) -----

/**
 * _vjugComparar_(previo, perfil, ternaTags)
 * previo: { clanTag, clan, rol } de la revisión anterior (vacíos si es la primera). perfil: { clanTag, clan, rol } de hoy (clanTag '' si no tiene clan).
 * Devuelve { eventos: [{evento, detalle}], entroTerna }. Los Tags de clan se comparan por Tag sin «#» y en mayúsculas, nunca por nombre.
 */
function _vjugComparar_(previo, perfil, ternaTags) {
  var norm = function (t) { return String(t || '').replace('#', '').toUpperCase(); };
  var terna = {};
  (ternaTags || []).forEach(function (t) { terna[norm(t)] = true; });
  var antes = norm(previo && previo.clanTag), ahora = norm(perfil && perfil.clanTag);
  var rolAntes = String((previo && previo.rol) || ''), rolAhora = String((perfil && perfil.rol) || '');
  var primera = !(previo && (previo.clanTag || previo.clan || previo.rol));
  var eventos = [], entroTerna = false;
  if (!primera && antes !== ahora) {
    var nomAntes = (previo && previo.clan) || 'sin clan', nomAhora = (perfil && perfil.clan) || 'sin clan';
    eventos.push({ evento: ahora ? 'Cambio de clan' : 'Salió de su clan', detalle: nomAntes + ' → ' + nomAhora });
  }
  if (!primera && antes === ahora && ahora && rolAhora && rolAntes !== rolAhora) {
    eventos.push({ evento: 'Cambio de rol', detalle: (rolAntes || 'sin rol') + ' → ' + rolAhora });
  }
  if (ahora && terna[ahora] && (primera || antes !== ahora)) {
    entroTerna = true;
    eventos.push({ evento: 'Entró a un clan Terna', detalle: (perfil.clan || ('#' + ahora)) + (rolAhora ? ' como ' + rolAhora : '') });
  }
  return { eventos: eventos, entroTerna: entroTerna };
}

// ----- Datos -----

function _vjugAhoraTxt_() { return Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy HH:mm'); }

function _vjugLeer_() {
  var txt = _loadCSVFromDrive(VJ_ARCHIVO);
  var p = txt ? _parseCSV(txt) : null;
  var filas = [];
  if (p && p.length > 1) {
    for (var i = 1; i < p.length; i++) {
      var f = p[i];
      if (!f || !String(f[VJ_C.TAG] || '').trim()) continue;
      while (f.length < VJ_COLS.length) f.push('');
      filas.push(f);
    }
  }
  return filas;
}

function _vjugGuardar_(filas) { _saveCSVToDrive(VJ_ARCHIVO, _encodeCSV([VJ_COLS].concat(filas))); }

function _vjugLeerHist_() {
  var txt = _loadCSVFromDrive(VJ_ARCHIVO_HIST);
  var p = txt ? _parseCSV(txt) : null;
  var filas = [];
  if (p && p.length > 1) {
    for (var i = 1; i < p.length; i++) {
      var f = p[i];
      if (!f || !String(f[1] || '').trim()) continue;
      while (f.length < VJ_HIST_COLS.length) f.push('');
      filas.push(f);
    }
  }
  return filas;
}

function _vjugGuardarHist_(filas) {
  var recorte = filas.length > VJ_HIST_MAX ? filas.slice(filas.length - VJ_HIST_MAX) : filas;
  _saveCSVToDrive(VJ_ARCHIVO_HIST, _encodeCSV([VJ_HIST_COLS].concat(recorte)));
}

/** Perfil de la API: { ok, nombre, clanTag, clan, rol } o { ok:false, noExiste } (404) o { ok:false } (otro fallo, se reintenta en la próxima revisión). */
function _vjugConsultarPerfil_(tagNorm) {
  var data = null;
  try { data = _apiGet('/players/' + encodeTag('#' + tagNorm)); } catch (e) { Logger.log('[Vigilados] fallo al consultar #' + tagNorm + ': ' + e); }
  if (!data || !data.tag) return { ok: false, noExiste: (typeof API_ULTIMO_HTTP_CODE !== 'undefined' && API_ULTIMO_HTTP_CODE === 404) };
  var c = data.clan || null;
  return {
    ok: true,
    nombre: String(data.name || ''),
    clanTag: c && c.tag ? String(c.tag) : '',
    clan: c && c.name ? String(c.name) : '',
    rol: c ? mapRol(data.role) : ''
  };
}

// ----- Alta y revisión -----

function _vjugAgregar_(tagEntrada, opciones, autor) {
  var tagNorm = cleanTag(tagEntrada);
  if (!tagNorm || tagNorm.length < 3 || !/^[0289PYLQGRJCUV]+$/.test(tagNorm)) return { ok: false, error: 'Tag inválido.' };
  var motivo = String((opciones && opciones.motivo) || '').trim().replace(/\s+/g, ' ');
  if (!motivo) return { ok: false, error: 'Escribe por qué se vigila a este jugador.' };
  if (motivo.length > 200) return { ok: false, error: 'El motivo es muy largo (máximo 200 caracteres).' };
  var razon = String((opciones && opciones.razon) || VJ_RAZON_DEFECTO).trim();
  if (!esRazonValida(razon)) return { ok: false, error: 'Selecciona una Razón de veto válida.' };

  var perfil = _vjugConsultarPerfil_(tagNorm);
  if (!perfil.ok) return { ok: false, error: perfil.noExiste ? 'No encontré ningún jugador con ese Tag.' : 'No pude consultar la API ahora, intenta de nuevo en un momento.' };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'Hay otra operación en curso, intenta de nuevo en unos segundos.' };
  try {
    var filas = _vjugLeer_();
    for (var i = 0; i < filas.length; i++) {
      if (cleanTag(filas[i][VJ_C.TAG]) === tagNorm) {
        if (filas[i][VJ_C.ESTADO] === 'Retirado') { filas.splice(i, 1); break; }  // un retirado se puede volver a vigilar
        return { ok: false, error: 'Ese jugador ya está en la lista de vigilados.' };
      }
    }
    var ahora = _vjugAhoraTxt_();
    var fila = [];
    for (var k = 0; k < VJ_COLS.length; k++) fila.push('');
    fila[VJ_C.TAG] = '#' + tagNorm; fila[VJ_C.NOMBRE] = perfil.nombre; fila[VJ_C.MOTIVO] = motivo; fila[VJ_C.ALTA] = ahora; fila[VJ_C.AUTOR] = String(autor || '');
    fila[VJ_C.AVISAR] = (opciones && opciones.avisar === false) ? 'No' : 'Sí';
    fila[VJ_C.VETAR] = (opciones && opciones.vetar) ? 'Sí' : 'No';
    fila[VJ_C.RAZON] = razon; fila[VJ_C.ESTADO] = 'Vigilando';
    fila[VJ_C.CLAN] = perfil.clan; fila[VJ_C.CLAN_TAG] = perfil.clanTag; fila[VJ_C.ROL] = perfil.rol; fila[VJ_C.REVISION] = ahora;
    filas.push(fila);
    _vjugGuardar_(filas);
    var hist = _vjugLeerHist_();
    hist.push([ahora, '#' + tagNorm, perfil.nombre, 'Alta en vigilancia', perfil.clan, perfil.clanTag, perfil.rol, motivo]);
    _vjugGuardarHist_(hist);
    return { ok: true, nombre: perfil.nombre };
  } finally {
    lock.releaseLock();
  }
}

/** Revisa a todos los vigilados en estado «Vigilando». Devuelve { revisados, cambios, avisos, vetos, resumen }. */
function _vjugRevisarTodos_() {
  var vacio = { revisados: 0, cambios: 0, avisos: 0, vetos: 0, resumen: 'sin vigilados.' };
  if (_vjugLeer_().filter(function (f) { return f[VJ_C.ESTADO] === 'Vigilando'; }).length === 0) return vacio;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { revisados: 0, cambios: 0, avisos: 0, vetos: 0, resumen: 'hay otra operación en curso; se revisa en la próxima corrida.' };
  var cambios = 0, avisos = 0, vetos = 0, revisados = 0, sinDato = 0;
  try {
    var filas = _vjugLeer_(), hist = _vjugLeerHist_(), ahora = _vjugAhoraTxt_();
    for (var i = 0; i < filas.length; i++) {
      var f = filas[i];
      if (f[VJ_C.ESTADO] !== 'Vigilando') continue;
      var tagNorm = cleanTag(f[VJ_C.TAG]);
      var perfil = _vjugConsultarPerfil_(tagNorm);
      if (!perfil.ok) { sinDato++; continue; }
      revisados++;
      var cmp = _vjugComparar_({ clanTag: f[VJ_C.CLAN_TAG], clan: f[VJ_C.CLAN], rol: f[VJ_C.ROL] }, perfil, CFG.TERNA_TAGS);
      cmp.eventos.forEach(function (ev) { hist.push([ahora, f[VJ_C.TAG], perfil.nombre || f[VJ_C.NOMBRE], ev.evento, perfil.clan, perfil.clanTag, perfil.rol, ev.detalle]); cambios++; });
      if (perfil.nombre) f[VJ_C.NOMBRE] = perfil.nombre;
      f[VJ_C.CLAN] = perfil.clan; f[VJ_C.CLAN_TAG] = perfil.clanTag; f[VJ_C.ROL] = perfil.rol; f[VJ_C.REVISION] = ahora;
      if (cmp.entroTerna && f[VJ_C.AVISAR] !== 'No') { f[VJ_C.AVISO] = ahora; avisos++; }
      // Veto automático: mientras esté en un clan Terna, y apenas aparezca en Directorio, se aplica con el veto de siempre.
      var enTerna = perfil.clanTag && CFG.TERNA_TAGS.indexOf('#' + cleanTag(perfil.clanTag)) >= 0;
      if (f[VJ_C.VETAR] === 'Sí' && enTerna) {
        var v = _vjugAplicarVeto_(tagNorm, f[VJ_C.RAZON] || VJ_RAZON_DEFECTO, 'Vigilancia automática', f[VJ_C.MOTIVO]);
        if (v.ok) {
          f[VJ_C.ESTADO] = 'Vetado'; f[VJ_C.NOTA] = 'Vetado automáticamente el ' + ahora; vetos++;
          hist.push([ahora, f[VJ_C.TAG], f[VJ_C.NOMBRE], 'Veto aplicado', perfil.clan, perfil.clanTag, perfil.rol, f[VJ_C.RAZON]]);
          // §PF760 (H-019): se guarda enseguida para que la lista no quede atrás del veto si la ejecución se corta.
          _vjugGuardar_(filas);
          _vjugGuardarHist_(hist);
        } else {
          f[VJ_C.NOTA] = 'Veto pendiente: ' + v.error;
        }
      }
    }
    _vjugGuardar_(filas);
    _vjugGuardarHist_(hist);
  } finally {
    lock.releaseLock();
  }
  return { revisados: revisados, cambios: cambios, avisos: avisos, vetos: vetos,
    resumen: 'revisados ' + revisados + ', cambios ' + cambios + ', avisos ' + avisos + ', vetos ' + vetos + (sinDato ? ', sin dato de la API ' + sinDato : '') + '.' };
}

/**
 * _vjugAplicarVeto_(tagNorm, razon, autor, motivo)
 * Aplica el veto de siempre (mismos pasos 3, 6, 7, 8 y 9 de _webAdminVetar(), 37_Web_API.gs) sin pasar por la sesión web.
 * Si el jugador no está en Directorio ni en Inactivos, se crea su fila en Inactivos desde la API (§PF712 parte 3) y se veta; solo si eso falla devuelve { ok:false, error } y se reintenta en la próxima revisión.
 */
function _vjugAplicarVeto_(tagNorm, razon, autor, motivo) {
  if (!esRazonValida(razon)) return { ok: false, error: 'la Razón de veto guardada no es válida' };
  var ubic;
  try { ubic = _webBuscarFilaVetoPorTag(tagNorm); } catch (e) { return { ok: false, error: 'no se pudo leer Directorio/Inactivos' }; }
  if (!ubic) {
    // §PF712 parte 3 (9-dic-2026, pedido de la usuaria): vetar en Sheets bastaba con escribir el Tag y el sistema completaba lo demás; aquí igual. Si el jugador aún no existe en Directorio
    // ni en Inactivos (entró y salió entre dos actualizaciones), se crea su fila en Inactivos con lo que dice la API y se veta enseguida, sin dejarlo «pendiente».
    try {
      var perf = _vjugConsultarPerfil_(tagNorm);
      if (perf.ok) {
        _registrarExMiembrosEnInactivos_([{ tag: tagNorm, nombre: perf.nombre, clan: perf.clan, clanTag: perf.clanTag,
          comentario: 'Registrado el ' + Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy') + ' por la vigilancia de jugadores: aún no existía en Directorio ni en Inactivos.' }]);
        ubic = _webBuscarFilaVetoPorTag(tagNorm);
      }
    } catch (e2) { Logger.log('[Vigilados] no se pudo crear la fila para vetar #' + tagNorm + ': ' + e2); }
  }
  if (!ubic) return { ok: false, error: 'no se pudo crear su fila en Inactivos para vetarlo; se reintenta en la próxima revisión' };
  var tagConHash = String(ubic.sh.getRange(ubic.row, IC.TAG).getValue() || '').trim();
  ubic.sh.getRange(ubic.row, IC.VETADO).setValue('Sí');
  ubic.sh.getRange(ubic.row, IC.RAZON).setValue(razon);
  _registrarVetadoConfirmado(cleanTag(tagConHash));
  var filaOrigenIC = ubic.sh.getRange(ubic.row, 1, 1, ubic.cols).getValues()[0];
  var ahora = new Date();
  _upsertVetadoDesdeWeb(tagConHash, filaOrigenIC, razon, autor, 'Vigilancia', ahora);
  _webAgregarComentarioVeto(filaOrigenIC, autor, ahora, razon, 'Jugador vigilado: ' + String(motivo || ''));
  return { ok: true };
}

// ----- Funciones web (admin) -----

function _vjugAdminSesion_(token, requiereVetar) {
  if (!_webAuthValidar(token)) return { error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var admin = _webAuthObtenerAdmin(token);
  if (!admin) return { error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  var fresco = _webBuscarAdminPorCelular(admin.celular);
  if (!fresco) return { error: 'Sesión inválida o vencida. Vuelve a iniciar sesión.' };
  if (requiereVetar && !_webAdminTieneFuncion(fresco.funciones, 'Vetar')) return { error: 'No tienes permiso para administrar la lista de vigilados (Función «Vetar»).' };
  return { admin: admin, fresco: fresco };
}

function _vjugFilaAObjeto_(f) {
  return {
    tag: f[VJ_C.TAG], nombre: f[VJ_C.NOMBRE], motivo: f[VJ_C.MOTIVO], alta: f[VJ_C.ALTA], autor: f[VJ_C.AUTOR],
    avisar: f[VJ_C.AVISAR] !== 'No', vetar: f[VJ_C.VETAR] === 'Sí', razon: f[VJ_C.RAZON], estado: f[VJ_C.ESTADO],
    clan: f[VJ_C.CLAN], clanTag: f[VJ_C.CLAN_TAG], rol: f[VJ_C.ROL], revision: f[VJ_C.REVISION], aviso: f[VJ_C.AVISO], nota: f[VJ_C.NOTA]
  };
}

/** _webAdminVigilados(token): { ok, vigilados:[...], eventos:[...últimos 40, el más nuevo primero], avisosPendientes, puedeAdministrar }. Exige la Función «Vetar» (§PF715): a un admin solo se le muestra lo que tiene autorizado. */
function _webAdminVigilados(token) {
  var s = _vjugAdminSesion_(token, true);
  if (s.error) return { ok: false, error: s.error };
  var vig = _vjugLeer_().map(_vjugFilaAObjeto_);
  var hist = _vjugLeerHist_().slice(-40).reverse().map(function (h) {
    return { fecha: h[0], tag: h[1], nombre: h[2], evento: h[3], clan: h[4], clanTag: h[5], rol: h[6], detalle: h[7] };
  });
  return { ok: true, vigilados: vig, eventos: hist, avisosPendientes: vig.filter(function (v) { return v.aviso; }).length, puedeAdministrar: _webAdminTieneFuncion(s.fresco.funciones, 'Vetar') };
}

/** _webAdminVigiladoAgregar(token, datos): datos = { tag, motivo, avisar, vetar, razon }. Requiere la Función «Vetar». */
function _webAdminVigiladoAgregar(token, datos) {
  var s = _vjugAdminSesion_(token, true);
  if (s.error) return { ok: false, error: s.error };
  if (!datos || !datos.tag) return { ok: false, error: 'Falta el Tag del jugador.' };
  return _vjugAgregar_(datos.tag, { motivo: datos.motivo, avisar: datos.avisar !== false, vetar: !!datos.vetar, razon: datos.razon }, s.admin.nomMulti || s.admin.nombre || '');
}

/** _webAdminVigiladoActualizar(token, datos): datos = { tag, accion: 'visto'|'opciones'|'retirar'|'revisar', avisar, vetar, razon }. Todas las acciones exigen «Vetar» (§PF715), igual que ver la lista. */
function _webAdminVigiladoActualizar(token, datos) {
  var accion = String((datos && datos.accion) || '');
  var s = _vjugAdminSesion_(token, true);
  if (s.error) return { ok: false, error: s.error };
  var tagNorm = cleanTag(datos && datos.tag);
  if (accion === 'revisar') {
    var r = _vjugRevisarTodos_();
    return { ok: true, resumen: r.resumen };
  }
  if (!tagNorm) return { ok: false, error: 'Falta el Tag del jugador.' };
  if (['visto', 'opciones', 'retirar'].indexOf(accion) < 0) return { ok: false, error: 'Acción no reconocida.' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'Hay otra operación en curso, intenta de nuevo en unos segundos.' };
  try {
    var filas = _vjugLeer_();
    var idx = -1;
    for (var i = 0; i < filas.length; i++) { if (cleanTag(filas[i][VJ_C.TAG]) === tagNorm) { idx = i; break; } }
    if (idx < 0) return { ok: false, error: 'Ese jugador no está en la lista.' };
    var f = filas[idx], hist = _vjugLeerHist_(), ahora = _vjugAhoraTxt_();
    var autor = s.admin.nomMulti || s.admin.nombre || '';
    if (accion === 'visto') {
      f[VJ_C.AVISO] = '';
    } else if (accion === 'retirar') {
      f[VJ_C.ESTADO] = 'Retirado'; f[VJ_C.AVISO] = '';
      hist.push([ahora, f[VJ_C.TAG], f[VJ_C.NOMBRE], 'Retirado de la vigilancia', f[VJ_C.CLAN], f[VJ_C.CLAN_TAG], f[VJ_C.ROL], autor]);
    } else {
      if (f[VJ_C.ESTADO] !== 'Vigilando') return { ok: false, error: 'Solo se cambian las opciones de quien sigue en vigilancia.' };
      if (datos.avisar !== undefined) f[VJ_C.AVISAR] = datos.avisar ? 'Sí' : 'No';
      if (datos.vetar !== undefined) f[VJ_C.VETAR] = datos.vetar ? 'Sí' : 'No';
      if (datos.razon !== undefined && String(datos.razon).trim() !== '') {
        if (!esRazonValida(String(datos.razon).trim())) return { ok: false, error: 'Selecciona una Razón de veto válida.' };
        f[VJ_C.RAZON] = String(datos.razon).trim();
      }
      f[VJ_C.NOTA] = '';
      hist.push([ahora, f[VJ_C.TAG], f[VJ_C.NOMBRE], 'Opciones cambiadas', f[VJ_C.CLAN], f[VJ_C.CLAN_TAG], f[VJ_C.ROL], 'Avisar: ' + f[VJ_C.AVISAR] + ', vetar al entrar: ' + f[VJ_C.VETAR] + ' (' + autor + ')']);
    }
    _vjugGuardar_(filas);
    _vjugGuardarHist_(hist);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
