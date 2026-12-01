// ============================================================================
// 61_Registro_Accesos.gs
// Registro de accesos de los administradores a la web: último ingreso, última
// actividad, número de ingresos, historial de los últimos ingresos, intentos
// fallidos y estado «en línea». [→ Contexto_Base_Web.md §PF602]
//
// Dónde se guarda: Script Properties, una clave por administrador
// («ACCESO_ADM_<celular>», JSON de menos de 1 KB). No va en una hoja a propósito:
// la hoja Administradores se vacía y se vuelve a crear con Demoler + runAll, y el
// registro no debe perderse con eso. Las sesiones siguen en CacheService (6 h):
// este módulo solo ANOTA, no decide quién puede entrar.
//
// Regla de oro: ninguna función de aquí puede romper el login ni una consulta.
// Todo va dentro de try/catch y un fallo solo se anota en el log.
// ============================================================================

var ACCESOS_PROP_PREFIJO = 'ACCESO_ADM_';
var ACCESOS_HIST_MAX = 20;                    // ingresos recientes que se conservan por administrador
var ACCESOS_ACT_INTERVALO_SEG = 120;          // la actividad se anota como máximo una vez cada 2 minutos por sesión
var ACCESOS_EN_LINEA_MS = 5 * 60 * 1000;      // actividad dentro de los últimos 5 minutos = «en línea»
var ACCESOS_RECIENTE_MS = 30 * 60 * 1000;     // dentro de los últimos 30 minutos = «reciente»
var ACCESOS_ZONA = 'America/Lima';

// _accesosLeer_(celularNorm): registro guardado del administrador (objeto con valores por defecto si no hay nada o el JSON está dañado).
function _accesosLeer_(celularNorm) {
  var vacio = { n: 0, ing: 0, act: 0, cie: 0, fal: 0, falSeg: 0, ultFal: 0, hist: [] };
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(ACCESOS_PROP_PREFIJO + celularNorm);
    if (!raw) return vacio;
    var reg = JSON.parse(raw);
    for (var k in vacio) {
      if (!Object.prototype.hasOwnProperty.call(reg, k)) reg[k] = vacio[k];
    }
    if (!Array.isArray(reg.hist)) reg.hist = [];
    return reg;
  } catch (e) {
    Logger.log('[Accesos] No se pudo leer el registro de ' + celularNorm.slice(-3) + ': ' + e);
    return vacio;
  }
}

// _accesosActualizar_(celularNorm, cambiar): lee, aplica `cambiar(reg)` y guarda. Usa el candado del script un instante si está libre; si está ocupado (un proceso largo lo tiene) sigue sin él: un anotado perdido es mejor que un login retrasado.
function _accesosActualizar_(celularNorm, cambiar) {
  if (!celularNorm) return;
  var candado = null;
  var tomado = false;
  try {
    candado = LockService.getScriptLock();
    tomado = candado.tryLock(1500);
  } catch (eLock) {
    tomado = false;
  }
  try {
    var reg = _accesosLeer_(celularNorm);
    cambiar(reg);
    PropertiesService.getScriptProperties().setProperty(ACCESOS_PROP_PREFIJO + celularNorm, JSON.stringify(reg));
  } catch (e) {
    Logger.log('[Accesos] No se pudo guardar el registro de ' + String(celularNorm).slice(-3) + ': ' + e);
  } finally {
    if (tomado) {
      try { candado.releaseLock(); } catch (eRel) { /* se ignora */ }
    }
  }
}

// _accesosRegistrarIngreso_(celularNorm): login correcto. Suma un ingreso, fija último ingreso y actividad, agrega al historial y reinicia los fallos seguidos.
function _accesosRegistrarIngreso_(celularNorm) {
  var ahora = Date.now();
  _accesosActualizar_(celularNorm, function (reg) {
    reg.n = (reg.n || 0) + 1;
    reg.ing = ahora;
    reg.act = ahora;
    reg.falSeg = 0;
    reg.hist.unshift(ahora);
    if (reg.hist.length > ACCESOS_HIST_MAX) reg.hist.length = ACCESOS_HIST_MAX;
  });
}

// _accesosRegistrarFallo_(celularNorm): clave incorrecta de un administrador que sí existe (los celulares desconocidos no se anotan, para no llenar las propiedades con números ajenos).
function _accesosRegistrarFallo_(celularNorm) {
  var ahora = Date.now();
  _accesosActualizar_(celularNorm, function (reg) {
    reg.fal = (reg.fal || 0) + 1;
    reg.falSeg = (reg.falSeg || 0) + 1;
    reg.ultFal = ahora;
  });
}

// _accesosRegistrarCierre_(celularNorm): el administrador pulsó «Cerrar sesión».
function _accesosRegistrarCierre_(celularNorm) {
  var ahora = Date.now();
  _accesosActualizar_(celularNorm, function (reg) {
    reg.cie = ahora;
  });
}

// _accesosRegistrarActividad_(token): anota «último visto» de la sesión. Limitada: una escritura cada ACCESOS_ACT_INTERVALO_SEG por sesión (el control está en CacheService, así que las consultas intermedias solo cuestan una lectura de caché).
function _accesosRegistrarActividad_(token) {
  try {
    if (!token) return;
    var cache = CacheService.getScriptCache();
    var claveCache = 'WEBACT_' + String(token);
    if (cache.get(claveCache)) return;
    var admin = _webAuthObtenerAdmin(token);
    if (!admin || !admin.celular) return;
    cache.put(claveCache, '1', ACCESOS_ACT_INTERVALO_SEG);
    var ahora = Date.now();
    _accesosActualizar_(soloDigitos(admin.celular), function (reg) {
      if (ahora > (reg.act || 0)) reg.act = ahora;
    });
  } catch (e) {
    Logger.log('[Accesos] Actividad no anotada: ' + e);
  }
}

// _accesosTexto_(ms): «aaaa-mm-dd hh:mm:ss» en hora de Lima, o '' si no hay dato.
function _accesosTexto_(ms) {
  if (!ms) return '';
  return Utilities.formatDate(new Date(ms), ACCESOS_ZONA, 'yyyy-MM-dd HH:mm:ss');
}

// _accesosEstado_(reg, ahora): 'nunca' | 'en_linea' | 'reciente' | 'desconectado'. «Cerrar sesión» después del último ingreso cuenta como desconectado.
function _accesosEstado_(reg, ahora) {
  if (!reg || !reg.ing) return 'nunca';
  if (reg.cie && reg.cie >= reg.ing) return 'desconectado';
  var desde = ahora - (reg.act || reg.ing);
  if (desde <= ACCESOS_EN_LINEA_MS) return 'en_linea';
  if (desde <= ACCESOS_RECIENTE_MS) return 'reciente';
  return 'desconectado';
}

// _webAccesosListar(token): SOLO el Celular del panel de permisos (mismo candado que webPermisosListar). Un registro por administrador agrupado por Celular, con estado, último ingreso, última actividad, ingresos, fallos e historial. El celular completo no sale: solo sus 3 últimas cifras. [→ Contexto_Base_Web.md §PF602]
function _webAccesosListar(token) {
  var acc = _webPermisosExigirAcceso(token);
  if (!acc.ok) return acc;

  var hoja = _webPermisosLeerHoja();
  if (!hoja) return { ok: false, error: WEB_PERMISOS_MSG_HOJA_NO_DISPONIBLE };

  var ahora = Date.now();
  var celularPropio = soloDigitos(acc.admin.celular);
  var propiedades = {};
  try {
    propiedades = PropertiesService.getScriptProperties().getProperties();
  } catch (eProp) {
    Logger.log('[Accesos] No se pudieron leer las propiedades: ' + eProp);
  }

  var data = hoja.data;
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
      g = porClave[clave] = { id: tag, nombre: '', celular: cel, cuentas: [] };
      grupos.push(g);
    }
    var nomMulti = String(fila[AC.NOM_MULTI - 1] || '').trim();
    if (nomMulti && !g.nombre) g.nombre = nomMulti;
    g.cuentas.push({ tag: tag, nombre: String(fila[AC.NOMBRE - 1] || '').trim() });
  }

  var admins = [];
  var enLinea = 0;
  var nunca = 0;
  for (var n = 0; n < grupos.length; n++) {
    var gr = grupos[n];
    var reg = { n: 0, ing: 0, act: 0, cie: 0, fal: 0, falSeg: 0, ultFal: 0, hist: [] };
    if (gr.celular && propiedades[ACCESOS_PROP_PREFIJO + gr.celular]) {
      reg = _accesosLeer_(gr.celular);
    }
    var estado = _accesosEstado_(reg, ahora);
    if (estado === 'en_linea') enLinea++;
    if (estado === 'nunca') nunca++;
    var historial = [];
    for (var h = 0; h < reg.hist.length; h++) historial.push(_accesosTexto_(reg.hist[h]));
    admins.push({
      id:          gr.id,
      nombre:      gr.nombre || (gr.cuentas[0] && gr.cuentas[0].nombre) || gr.id,
      celularFin:  gr.celular ? gr.celular.slice(-3) : '',
      esTu:        !!gr.celular && gr.celular === celularPropio,
      cuentas:     gr.cuentas.length,
      estado:      estado,
      ultimoIngreso:   reg.ing,
      ultimaActividad: reg.act,
      ultimoCierre:    reg.cie,
      ultimoIngresoTxt:   _accesosTexto_(reg.ing),
      ultimaActividadTxt: _accesosTexto_(reg.act),
      ultimoCierreTxt:    _accesosTexto_(reg.cie),
      ingresos:    reg.n || 0,
      fallos:      reg.fal || 0,
      fallosSeguidos: reg.falSeg || 0,
      ultimoFalloTxt: _accesosTexto_(reg.ultFal),
      historial:   historial
    });
  }

  return {
    ok: true,
    ahora: ahora,
    ahoraTxt: _accesosTexto_(ahora),
    umbrales: { enLineaMin: ACCESOS_EN_LINEA_MS / 60000, recienteMin: ACCESOS_RECIENTE_MS / 60000 },
    resumen: { total: admins.length, enLinea: enLinea, nuncaIngresaron: nunca },
    admins: admins
  };
}

// _webAdminPing(token): latido de la web (cada pocos minutos mientras la pestaña está visible). Si la sesión vale, el gancho de doGet ya anotó la actividad; aquí solo se responde. Si venció, se avisa para que el frontend deje de enviar latidos.
function _webAdminPing(token) {
  if (!_webAuthValidar(token)) return { ok: false, sesionVencida: true };
  return { ok: true };
}
