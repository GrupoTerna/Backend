// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 31-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Hoja Extra
//    - Hoja Control
//    - Calendario y Calendario_2
//  Parte 2 — Funciones que no se corren a mano
//    - Hoja Control: ayuda del formato
//    - Calendario: generación
//    - Hoja Control: requisitos de ascenso, lectura de guerra (hoja y CSV), cruce de meta por día y formato condicional
// Dentro de cada tema, en el orden en que se espera ejecutarlas. Al reordenar no se cambió el código de ninguna función.

// ==============================================================================
// 22_ControlCalendario.gs
// Hojas Extra, Control y Calendario/Calendario2: vistas de control semanal y calendario.
// ==============================================================================

// ----- Constantes y variables globales -----

// FIX (rendimiento, sept-2026 -- runGuerra() cortándose por "Exceeded maximum [→ Contexto_Base_Web.md §22B008]

var CONTROL_LIMPIAR_LINKS_INTERVALO_MS = 60 * 60 * 1000; // máx. 1 vez por hora, igual criterio que Guerra
var CONTROL_FORMATO_REBUILD_MAX_ELAPSED_MS = 6 * 60 * 60 * 1000; // respaldo: forzar rebuild al menos cada 6h

/**
 * _ULTIMO_DIAGNOSTICO_GUERRA_CSV [→ Contexto_Base_Web.md §22B042]
 */
var _ULTIMO_DIAGNOSTICO_GUERRA_CSV = null;

// MEMO POR EJECUCIÓN de Backup_Guerra.csv (19-sep-2026, pedido del usuario -- [→ Contexto_Base_Web.md §22B043]
var _GUERRA_MEMO_ACTIVO = false;
var _GUERRA_CSV_MEMO    = null; // { diag:string|null, totalFilas:number, porTemporada:{ '7': [fila,...] } }
var _GUERRA_MAPA_MEMO   = {};   // { '7': mapa de _procesarFilasGuerraParaControl() de esa temporada histórica }
// 19-sep-2026 (medición real: control2Vigente=4.9 s, valoresDiarios=2.3 s): filas crudas de la hoja
// Guerra (getValues) leídas UNA vez durante la sesión del dashboard, en vez de una por cuadrícula.
var _GUERRA_HOJA_MEMO   = null;
// PF666: lectura de la hoja Guerra compartida SOLO dentro de actualizarControl2(). A diferencia de _GUERRA_MEMO_ACTIVO NO apaga el cruce de meta ni toca otros resultados: Control_2 lee la misma hoja dos veces
// (por jugador sumado y por clan) y la segunda vez reusa el arreglo de la primera. Se enciende y se apaga (try/finally) dentro de actualizarControl2(); fuera de ahí siempre está apagada. [→ Contexto_Base_Web.md §PF666]
var _C2_FILAS_GUERRA_ACTIVO_ = false;
var _C2_FILAS_GUERRA_        = null;

// MEMO DE procesarTorneos() (PF541 punto 9, 20-nov-2026): dentro de procesarTorneos() (26_Torneos_Core.gs) los cinco documentos de torneo y sorteo piden los mismos datos de guerra
// (4 a 6 s cada vez después de la primera). null = inactiva; objeto = { 'temporadaCtx|temporadaReal': { mapa, diag } }. A diferencia de _GUERRA_MEMO_ACTIVO NO apaga el cruce de meta
// (los documentos necesitan los días opcionales). La activa y la apaga procesarTorneos() con try/finally, así que no sobrevive a esa llamada. [→ Contexto_Base_Web.md §PF541]
var _GUERRA_TORNEOS_MEMO = null;
var _GUERRA_TORNEOS_MEMO_CALCULADAS = 0;
var _GUERRA_TORNEOS_MEMO_REUSADAS = 0;

// CRUCE DE META POR DÍA (19-sep-2026, pedido del usuario): ¿el clan ya había [→ Contexto_Base_Web.md §22B051]
var _CRUCE_META_LOGS_MEMO = null;   // { 'temp|clan': { periodIndex: {ini, fin} } }
var _CRUCE_META_RES_MEMO  = {};     // { 'temp|TAG|pIdx': true/false } (PF407: la clave lleva el Tag)
var _CRUCE_META_JSON_IDX  = {};     // { 'TAG': { t, fresco, ids: { 'T|S|P': idArchivoDrive } } } (PF144: ya no guarda DriveFile)
var _CRUCE_META_JSON_RES  = {};     // { 'temp|TAG|pIdx': true/false/null } (PF407)

// Tanda 13b-1 (17-nov-2026, Clanes por Tag): ancho y desplazamientos de la cuadrícula de Control (antes locales de updateControlSheet) y las dos columnas nuevas del final.
var CONTROL_GRID_WIDTH_ = 105;
var CONTROL_OFF_ = {
  ATA: 0,   ATA_TOTAL: 25, ATA_PCT: 26,
  PUN: 27,  PUN_PROM: 52, PUN_PCT: 53,
  ACU: 54,
  BAR: 79,  BAR_TOTAL: 104
};
var CONTROL_COL_CLAN = 5;        // columna fija «Clan» (nombre del clan de la fila; 13b-2: la usa la sincronización de nombre de clan)
var CONTROL_COL_CLAN_TAG = 122; // 16 fijas + 105 de cuadrícula = 121; el Tag del clan de la fila va AL FINAL, sin mover ninguna columna existente (criterio 6)
var CONTROL_COL_ESTADO   = 123; // «Activo» o «Inactivo» (del Directorio), junto a Clan_Tag

/**
 * _clanesCruzadosPorSemana_(ctx) [→ Contexto_Base_Web.md §PF689]
 * { clanTag: [sem1..sem5] }: true si ese clan ya había cruzado la meta al empezar el domingo de esa semana. Lo usan Control y Control_2.
 */
function _clanesCruzadosPorSemana_(ctx) {
  var res = {};
  for (var t = 0; t < CFG.TERNA_TAGS.length; t++) {
    var semanas = [];
    for (var sem = 0; sem < 5; sem++) {
      var pIdxDom = sem * 7 + 6;
      semanas.push(pIdxDom <= ctx.periodIndex && _clanYaCruzoMetaEnPeriodo(CFG.TERNA_TAGS[t], pIdxDom, ctx.temporada, true));
    }
    res[CFG.TERNA_TAGS[t]] = semanas;
  }
  return res;
}

/**
 * _semanaTerminadaParaCR_(sem, ctx) -- §PF696.
 * true si la semana `sem` (0 a 4) de la temporada del contexto ya terminó. Una temporada anterior (ctx.temporadaHistorica, la pone _clonarCtxParaTemporada()) está completa; en la temporada
 * real, una semana termina cuando empieza la siguiente (misma regla que _semanasPendientesCR() de Cambio de rango).
 */
function _semanaTerminadaParaCR_(sem, ctx) {
  if (ctx && ctx.temporadaHistorica === true) return true;
  return Number(sem) < Number(ctx.sectionIndex);
}

/**
 * _esDomingoDeColiseoCtx_(ctx) -- §PF696.
 * true si, en la temporada real, hoy es el domingo de la semana de coliseo (el último día de la temporada). Una temporada anterior nunca: ya está completa y no necesita la excepción.
 */
function _esDomingoDeColiseoCtx_(ctx) {
  if (!ctx || ctx.temporadaHistorica === true) return false;
  if (Number(ctx.periodIndex) !== Number(ctx.sectionIndex) * 7 + 6) return false;
  return _esPeriodoDeColiseo_(ctx.temporada, ctx.periodIndex);
}

/**
 * _semanaCuentaParaCR_(sem, semData, ctx) -- §PF696.
 * ¿Entra la semana `sem` en el «%» de ataques, el «Prom» y el «%» de medallas? Solo las semanas terminadas, con una excepción (la misma de la columna «Ascenso»): el domingo de coliseo cuenta la semana en curso
 * de quien ya hizo sus 4 ataques de ese domingo (dia_3.ataques >= 4), porque ya no puede cambiar su resultado.
 */
function _semanaCuentaParaCR_(sem, semData, ctx) {
  if (_semanaTerminadaParaCR_(sem, ctx)) return true;
  if (Number(sem) !== Number(ctx.sectionIndex) || !_esDomingoDeColiseoCtx_(ctx)) return false;
  return _domingoYaResueltoCR_(semData);
}

/**
 * _domingoYaResueltoCR_(semData) -- §PF696.
 * true si lo que pase hoy domingo ya no puede cambiar el resultado de la cuenta: hizo sus 4 ataques o ese día está «Justificado» (PF700: no se le exige ni se le cuenta).
 */
function _domingoYaResueltoCR_(semData) {
  var dom = semData ? semData.dia_3 : null;
  return !!(dom && (dom.justificado === true || Number(dom.ataques) >= 4));
}

/**
 * _semanaCR_(semData, cruzoSemana) -- §PF695.
 * Lo que Cambio de rango cuenta de una semana: ataques y medallas (de los contadores acumulados) y, si el clan ya había cruzado la meta y hay registro del domingo, lo hecho ese día y sus 4 ataques exonerados.
 */
function _semanaCR_(semData, cruzoSemana) {
  var tot = _totalesSemanaDesdeAcumulados(semData);
  var res = { ataques: tot.ataques, fame: tot.fame, ataquesOpc: 0, fameOpc: 0, exentos: 0 };
  for (var d = 0; d < 4; d++) {
    var dia = semData ? semData['dia_' + d] : null;
    // Opcional: el domingo de un clan que ya cruzó la meta o un día «Justificado» (PF700).
    if (!dia || !((d === 3 && cruzoSemana) || dia.justificado)) continue;
    // §PF696: un domingo «Justificado» sigue la regla del domingo opcional: solo se descuenta lo hecho en un clan que ya había cruzado la meta.
    var soloCruzado = d === 3 && dia.justificado && !cruzoSemana;
    var opcAtq = Math.min(4, Number(soloCruzado ? dia.ataquesOpc : dia.ataques) || 0);
    res.ataquesOpc += opcAtq;
    res.fameOpc += Number(soloCruzado ? dia.puntajeOpc : dia.puntaje) || 0;
    // §PF730: el domingo justificado en el que lo hecho cuenta vale un día completo: se exonera solo lo que faltó para los 4 (antes: 4 más lo hecho).
    res.exentos += soloCruzado ? Math.max(0, 4 - Math.max(0, Math.min(4, Number(dia.ataques) || 0) - opcAtq)) : 4;
  }
  return res;
}

/**
 * _agregadosTemporadaCR_(semanas, minimos) -- §PF695.
 * «%» de Ataques, «Prom» y «%» de medallas de una fila de Control o Control_2 con las fórmulas de _ataquesCumplenRequisito() y _fameCumpleRequisito():
 * lo hecho en un domingo opcional no cuenta, sus 4 ataques se dan por cumplidos y las medallas exigidas bajan al 75 % en esa semana. `minimos` = { ataques, medallas } por semana.
 */
function _agregadosTemporadaCR_(semanas, minimos) {
  var n = semanas.length;
  if (!n) return { ataPct: '', prom: '', punPct: '' };
  var ata = 0, fame = 0, exentos = 0;
  semanas.forEach(function (s) {
    ata += Math.max(0, s.ataques - s.ataquesOpc);
    fame += Math.max(0, s.fame - s.fameOpc);
    exentos += s.exentos;
  });
  function pct(hecho, exigido) { return hecho >= exigido - 1e-9 ? 1 : hecho / exigido; }
  var exigidoFame = minimos.medallas * (n - exentos / 16);
  return {
    ataPct: minimos.ataques > 0 ? pct(ata + exentos, minimos.ataques * n) : 0,
    prom: fame / n,
    punPct: minimos.medallas > 0 ? pct(fame, exigidoFame) : 0
  };
}

/**
 * _filaAscensoVigenteCR_() -- §PF695. Fila de Ascenso vigente de CR_Lista, o null (se registra) si no se puede leer.
 * §PF696: Control y Control_2 ya no la llaman; usan _getFilasCRParaTemporada_() (26_Torneos_Core.gs), que sigue a la temporada mostrada. Se deja definida por si otro archivo la referencia.
 */
function _filaAscensoVigenteCR_() {
  try {
    var id = _getIdVigenteExtraCR('Ascenso');
    return id ? _getFilaCRListaPorId(id) : null;
  } catch (e) {
    Logger.log('[Control] No se pudo leer la corrida de Ascenso vigente; se usan 16 ataques y Min_G: ' + e.message);
    return null;
  }
}

/**
 * _minimosCRDeFila_(filaAsc, clanTag, rango, minG) -- §PF695.
 * Mínimos semanales de una fila: los de Ascenso de CR_Lista para el clan de la fila y el rango de la cuenta. El Líder se mide como Colíder (solo para monitorear su desempeño). Sin corrida o si ese requisito no está activo: 16 ataques y Min_G.
 */
function _minimosCRDeFila_(filaAsc, clanTag, rango, minG) {
  var res = { ataques: 16, medallas: minG };
  var rolKey = _rolKeyColorCR_(rango);
  var bloque = filaAsc ? filaAsc.porClan[CFG.TERNA_TAGS.indexOf(clanTag)] : null; // porClan sigue el orden de CFG.TERNA_TAGS
  if (!bloque) return res;
  if (bloque.ataques[rolKey] && bloque.ataques[rolKey].activo) res.ataques = bloque.ataques[rolKey].qty;
  if (bloque.minCR[rolKey] && bloque.minCR[rolKey].activo) res.medallas = bloque.minCR[rolKey].qty;
  return res;
}

/** Clave de rango en CR_Lista. El Líder usa los requisitos del Colíder: no se le degrada, sirve para monitorearlo. */
function _rolKeyColorCR_(rango) {
  var k = String(rango || '').trim().toLowerCase().replace('í', 'i');
  return k === 'lider' ? 'colider' : k;
}

/** Mínimo semanal de medallas de Descenso de la fila (clan y rango), o null si no hay o no está activo. */
function _minimoDescensoCR_(filaDesc, clanTag, rango) {
  var bloque = filaDesc ? filaDesc.porClan[CFG.TERNA_TAGS.indexOf(clanTag)] : null;
  var req = bloque ? bloque.minCR[_rolKeyColorCR_(rango)] : null;
  return req && req.activo ? req.qty : null;
}

// ----- Colores de la cuadrícula (los usan Control y Control_2) [→ Contexto_Base_Web.md §PF696] -----

/**
 * _estilosFilaGuerraCR_(semanas, reglas) -- función pura.
 * semanas[0..4] = { dias: [ { ata, pun, bar, opc } x4 ] o null, ata, pun, bar (totales mostrados; '' sin datos), cr (de _semanaCR_), terminada }.
 * reglas = { minAsc, minDesc (null si no hay), maxBarcos (null sin tope) }.
 * Devuelve { ata: [25], pun: [25], bar: [26] } con el orden de columnas de Control (J, V, S, D, total por semana; bar[25] = total de la temporada). Cada celda: null o { bg, fg, negrita }.
 */
function _estilosFilaGuerraCR_(semanas, reglas) {
  var C = CFG.COLORES;
  var fondo = function (bg) { return { bg: bg }; };
  var azul = { bg: C.CUMPLE_MING_BG, fg: C.CUMPLE_MING_FG, negrita: true };
  var res = { ata: new Array(25).fill(null), pun: new Array(25).fill(null), bar: new Array(26).fill(null) };
  var hayBarcos = false, algunaPasada = false;

  for (var sem = 0; sem < 5; sem++) {
    var s = semanas[sem];
    if (!s) continue;
    var base = sem * 5;

    for (var d = 0; d < 4; d++) {
      var dia = s.dias ? s.dias[d] : null;
      if (!dia) continue;
      if (dia.ata !== '') {
        // 4 cumplió; día opcional o justificado, gris; 0, la cuenta se puede reemplazar; 1 a 3, hay que insistirle al jugador.
        var color = Number(dia.ata) >= 4 ? C.ATAQUE_4 : (dia.opc ? C.ATAQUE_OPC : (Number(dia.ata) === 0 ? C.ATAQUE_0 : C.ATAQUE_1_3));
        res.ata[base + d] = fondo(color);
        if (dia.pun !== '') res.pun[base + d] = fondo(color);
      }
      if (dia.bar !== '') res.bar[base + d] = fondo(Number(dia.bar) > 0 ? C.BARCO_DIA_POS : C.ATAQUE_OPC);
    }

    var cr = s.cr;
    // Ataques: azul si hizo todo lo que no estaba justificado ni era opcional (16, 12, 8...).
    if (s.ata !== '' && Math.max(0, Number(s.ata) - cr.ataquesOpc) >= 16 - cr.exentos) res.ata[base + 4] = azul;

    // Medallas: azul alcanza para Ascenso, ámbar mantiene el rango, rojo está bajo el mínimo. Cada día exceptuado rebaja un cuarto.
    if (s.pun !== '') {
      var fame = Math.max(0, Number(s.pun) - cr.fameOpc);
      var factor = Math.max(0, 1 - cr.exentos / 16);
      if (fame >= reglas.minAsc * factor - 1e-9) res.pun[base + 4] = azul;
      else if (reglas.minDesc !== null && fame >= reglas.minDesc * factor - 1e-9) res.pun[base + 4] = fondo(C.ATAQUE_1_3);
      else if (s.terminada) res.pun[base + 4] = fondo(C.ATAQUE_0); // la semana en curso todavía puede llegar
    }

    if (s.bar !== '') {
      hayBarcos = true;
      var pasada = reglas.maxBarcos !== null && Number(s.bar) > reglas.maxBarcos;
      algunaPasada = algunaPasada || pasada;
      res.bar[base + 4] = pasada ? fondo(C.BARCO_TOTAL_ROJO_BG) : azul;
    }
  }
  if (hayBarcos) res.bar[25] = algunaPasada ? fondo(C.BARCO_TOTAL_ROJO_BG) : azul;
  return res;
}

/** Arma la entrada de _estilosFilaGuerraCR_() para una semana: los totales son los que muestra la hoja; lo exonerado sale de _semanaCR_(). */
function _semanaParaColorCR_(sem, gd, ctx, cruzo, totales, dias) {
  if (totales.ata === '' && totales.pun === '' && totales.bar === '' && !dias) return null;
  var semData = gd ? gd[sem] : null;
  return { dias: dias, ata: totales.ata, pun: totales.pun, bar: totales.bar,
    cr: _semanaCR_(semData, cruzo && cruzo[sem]), terminada: _semanaCuentaParaCR_(sem, semData, ctx) };
}

/** Colores de una fila de Control, a partir de la fila de valores ya calculada. */
function _estilosFilaControl_(gridFila, gd, ctx, cruzo, reglas) {
  var OFF = CONTROL_OFF_;
  var semanas = [];
  for (var sem = 0; sem < 5; sem++) {
    var dias = [];
    for (var d = 0; d < 4; d++) {
      var i = sem * 5 + d;
      var dato = gd && gd[sem] ? gd[sem]['dia_' + d] : null;
      dias.push({ ata: gridFila[OFF.ATA + i], pun: gridFila[OFF.PUN + i], bar: gridFila[OFF.BAR + i],
        opc: !!((dato && (dato.opcional || dato.justificado)) || (d === 3 && cruzo && cruzo[sem])) });
    }
    var t = sem * 5 + 4;
    semanas.push(_semanaParaColorCR_(sem, gd, ctx, cruzo, { ata: gridFila[OFF.ATA + t], pun: gridFila[OFF.PUN + t], bar: gridFila[OFF.BAR + t] }, dias));
  }
  return _estilosFilaGuerraCR_(semanas, reglas);
}

/** Pinta un bloque de columnas desde la fila 4 (limpia antes lo que quedara de otras filas). filas[i] = arreglo de celdas de _estilosFilaGuerraCR_(). */
function _pintarBloqueCR_(sh, col, ancho, filas) {
  sh.getRange(4, col, Math.max(sh.getMaxRows() - 3, 1), ancho).setBackground(null).setFontColor(null).setFontWeight(null);
  if (!filas.length) return;
  var matriz = function (valor) { return filas.map(function (f) { return f.map(valor); }); };
  sh.getRange(4, col, filas.length, ancho)
    .setBackgrounds(matriz(function (c) { return c ? c.bg : null; }))
    .setFontColors(matriz(function (c) { return (c && c.fg) || '#000000'; }))
    .setFontWeights(matriz(function (c) { return c && c.negrita ? 'bold' : 'normal'; }));
}

/**
 * _calcularGridControl_(gd, ctx, numSemanasTemporada, minG, cruzo)
 * Tanda 13b-1 (17-nov-2026, Clanes por Tag). Cálculo de la cuadrícula de UNA fila de la hoja Control (105 columnas), sacado tal cual de updateControlSheet() para poder
 * llamarlo una vez por jugador y clan. `gd` es el mapa del jugador { sIdx: { dia_0..dia_3 } } (sumado entre clanes si el jugador tiene una sola fila, o el de un clan si tiene varias);
 * `minimos` = { ataques, medallas } por semana de la fila (_minimosCRDeFila_()). Devuelve el arreglo de CONTROL_GRID_WIDTH_ valores.
 */
function _calcularGridControl_(gd, ctx, numSemanasTemporada, minimos, cruzo) {
  var GRID_WIDTH = CONTROL_GRID_WIDTH_;
  var OFF = CONTROL_OFF_;
  var gridFila = new Array(GRID_WIDTH).fill('');

  for (var sem = 0; sem < 5; sem++) {
    var semData = gd ? gd[sem] : null;

    for (var d = 0; d < 4; d++) {
      var cellPeriodIndex = (sem * 7) + 3 + d;
      var diaYaOcurrio = (cellPeriodIndex <= ctx.periodIndex);
      var baseAta = OFF.ATA + sem * 5 + d;
      var basePun = OFF.PUN + sem * 5 + d;
      var baseAcu = OFF.ACU + sem * 5 + d;
      var baseBar = OFF.BAR + sem * 5 + d;

      if (diaYaOcurrio) {
        var dData = semData ? semData['dia_' + d] : null;
        if (dData) {
          gridFila[baseAta] = dData.ataques;
          gridFila[basePun] = dData.puntaje;
          gridFila[baseAcu] = dData.fameAcum;
          gridFila[baseBar] = dData.barcos;
        } else {
          gridFila[baseAta] = '';
          gridFila[basePun] = '';
          gridFila[baseAcu] = '';
          gridFila[baseBar] = '';
        }
      }
    }

    var inicioSemanaPeriodIndex = (sem * 7) + 3;
    if (inicioSemanaPeriodIndex <= ctx.periodIndex) {
      var tsxAta   = _sumaOVacio(gridFila, OFF.ATA+sem*5, 4);
      var tsxPunt  = _sumaOVacio(gridFila, OFF.PUN+sem*5, 4);
      var tsxAcum  = _maxOVacio(gridFila, OFF.ACU+sem*5, 4);
      var tsxBarco = _sumaOVacio(gridFila, OFF.BAR+sem*5, 4);

      // FIX (24-ago-2026, pedido usuario): antes se forzaba 0 en el total [→ Contexto_Base_Web.md §22B020]
      gridFila[OFF.ATA+sem*5+4] = tsxAta;
      gridFila[OFF.PUN+sem*5+4] = tsxPunt;
      gridFila[OFF.ACU+sem*5+4] = tsxAcum;
      gridFila[OFF.BAR+sem*5+4] = tsxBarco;
    }
  }

  // Columnas agregadas de TEMPORADA (fuera del ciclo por semana, una sola [→ Contexto_Base_Web.md §22B021]
  // §PF695: Total sigue mostrando todo lo hecho; «%», «Prom» y «%» de medallas se calculan como en Cambio de rango.
  var ataqSemTotales = [];
  var semanasCR = [];
  for (var sA = 0; sA < Math.min(5, numSemanasTemporada); sA++) {
    var vA = gridFila[OFF.ATA + sA*5 + 4];
    if (vA === '') continue;
    ataqSemTotales.push(Number(vA) || 0);
    // §PF696: el «Total» sigue mostrando todo lo hecho, pero «%», «Prom» y «%» de medallas cuentan solo semanas terminadas (más la excepción del domingo de coliseo).
    if (_semanaCuentaParaCR_(sA, gd[sA], ctx)) semanasCR.push(_semanaCR_(gd[sA], cruzo && cruzo[sA]));
  }
  if (ataqSemTotales.length > 0) {
    var agreg = _agregadosTemporadaCR_(semanasCR, minimos);
    gridFila[OFF.ATA_TOTAL] = ataqSemTotales.reduce(function(a,b){ return a+b; }, 0);
    gridFila[OFF.ATA_PCT] = agreg.ataPct;
    gridFila[OFF.PUN_PROM] = agreg.prom;
    gridFila[OFF.PUN_PCT] = agreg.punPct;
  }

  var barcoSemTotales = [];
  for (var sB = 0; sB < 5; sB++) {
    var vB = gridFila[OFF.BAR + sB*5 + 4];
    if (vB !== '') barcoSemTotales.push(Number(vB) || 0);
  }
  if (barcoSemTotales.length > 0) {
    gridFila[OFF.BAR_TOTAL] = barcoSemTotales.reduce(function(a,b){ return a+b; }, 0);
  }
  return gridFila;
}

/**
 * _asegurarColumnasClanTagEstadoControl_(sh)
 * Tanda 13b-1 (17-nov-2026, Clanes por Tag). Garantiza (idempotente) las columnas Clan_Tag (CONTROL_COL_CLAN_TAG) y Estado (CONTROL_COL_ESTADO) al final de la hoja Control y su encabezado en la fila 3,
 * sin tocar ninguna otra columna. Igual que _asegurarColumnaClanTagControl2_() de Control_2.
 */
function _asegurarColumnasClanTagEstadoControl_(sh) {
  var cols = [[CONTROL_COL_CLAN_TAG, 'Clan_Tag', 100], [CONTROL_COL_ESTADO, 'Estado', 75]];
  if (sh.getMaxColumns() < CONTROL_COL_ESTADO) {
    sh.insertColumnsAfter(sh.getMaxColumns(), CONTROL_COL_ESTADO - sh.getMaxColumns());
  }
  for (var c = 0; c < cols.length; c++) {
    var celda = sh.getRange(3, cols[c][0]);
    if (String(celda.getValue()) === cols[c][1]) continue;
    sh.getRange(1, cols[c][0], 2, 1).merge()
      .setBackground(CFG.COLORES.HEADER_BG)
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    celda.setValue(cols[c][1])
      .setBackground(CFG.COLORES.HEADER_BG)
      .setFontColor(CFG.COLORES.HEADER_FG)
      .setFontWeight('bold')
      .setHorizontalAlignment('center');
    sh.getRange(1, cols[c][0], 3, 1)
      .setBorder(true, true, true, true, true, true, '#ffffff', SpreadsheetApp.BorderStyle.SOLID);
    sh.setColumnWidth(cols[c][0], cols[c][2]); // 13b-2: ancho propio (el de 45 px de la cuadrícula no deja ver «Inactivo» ni el Tag)
  }
  _ampliarFiltroHastaColumna_(sh, CONTROL_COL_ESTADO); // 13b-3 (18-nov-2026): el filtro existente no incluía las dos columnas nuevas y al ordenar quedaban atrás
}

/**
 * CONTROL_SUMA_ENTRE_CLANES (3-oct-2026, parte 54, sub-tanda 3.4 de la Tanda 3, pregunta 42 y 56 del consolidado) [→ Contexto_Base_Web.md §22B060]
 */
var CONTROL_SUMA_ENTRE_CLANES = true;

// ===== PARTE 1 — Funciones que se corren a mano =====

// SECCIÓN 2: RESTO DE FUNCIONES (Extra, Control, Calendario, helpers internos) [→ Contexto_Base_Web.md §22B001]

// CONTROL [→ Contexto_Base_Web.md §22B007]

function updateExtraSheet() {
  var ss  = _getSs();
  var sh  = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (!sh) { Logger.log('[Extra] Hoja no encontrada'); return; }

  var ctx  = _getCtx();
  var anio = ctx.mesEfectivoAnio;
  var mes  = ctx.mesEfectivoMes;

  Logger.log('[Extra] Actualizando - Temporada:' + ctx.temporada);

  // FIX (pendiente Reenumeración de Temporadas, punto 3): antes A2 [→ Contexto_Base_Web.md §22B002]
  sh.getRange(2, 1).setValue(ctx.temporada);
  sh.getRange(2, 2).setValue(ctx.sectionIndex + 1);
  sh.getRange(2, 3).setValue(ctx.diaLetra);

  sh.getRange(2, 4).setValue(ctx.ref);
  _trySetFmt(sh, 2, 4, 'dd/mm/yyyy');

  var primerLunes = primerLunesDelMes(anio, mes);
  sh.getRange(2, 5).setValue(primerLunes);
  _trySetFmt(sh, 2, 5, 'dd/mm/yyyy');
  sh.getRange(2, 6).setValue(lunesEnMes(anio, mes));

  // Mostrar_T (col 7, antes "Mostrar"): por defecto es la temporada actual. [→ Contexto_Base_Web.md §22B003]
  sh.getRange(2, 7).setValue(ctx.temporada);

  // Mostrar_S (col 8) y Mostrar_D (col 9): agregadas para, en el futuro, [→ Contexto_Base_Web.md §22B004]

  // FIX (16-ago-2026): las 3 listas fijas de aquí abajo (Liga, Rangos, [→ Contexto_Base_Web.md §22B005]
  var ligaRows = CFG.EXTRA_LIGAS_ROWS;
  for (var i = 0; i < ligaRows.length; i++) {
    sh.getRange(i + 2, 10).setValue(ligaRows[i][0]);
    sh.getRange(i + 2, 11).setValue(ligaRows[i][1]);
  }
  if (sh.getLastRow() - 1 > ligaRows.length) {
    var filasSobrantesLiga = (sh.getLastRow() - 1) - ligaRows.length;
    sh.getRange(2 + ligaRows.length, 10, filasSobrantesLiga, 2).clearContent();
  }

  for (var i = 0; i < CFG.EXTRA_RANGOS.length; i++) {
    sh.getRange(i + 2, 12).setValue(CFG.EXTRA_RANGOS[i]);
  }
  if (sh.getLastRow() - 1 > CFG.EXTRA_RANGOS.length) {
    var filasSobrantesRangos = (sh.getLastRow() - 1) - CFG.EXTRA_RANGOS.length;
    sh.getRange(2 + CFG.EXTRA_RANGOS.length, 12, filasSobrantesRangos, 1).clearContent();
  }

  for (var i = 0; i < CFG.EXTRA_ALERTAS.length; i++) {
    sh.getRange(i + 2, 13).setValue(CFG.EXTRA_ALERTAS[i]);
  }
  if (sh.getLastRow() - 1 > CFG.EXTRA_ALERTAS.length) {
    var filasSobrantesAlertas = (sh.getLastRow() - 1) - CFG.EXTRA_ALERTAS.length;
    sh.getRange(2 + CFG.EXTRA_ALERTAS.length, 13, filasSobrantesAlertas, 1).clearContent();
  }

  // Columnas de referencia (listas fijas en el script, igual que Liga/Rangos/Alerta): [→ Contexto_Base_Web.md §22B006]
  var listasReferencia = [
    { arr: CFG.EXTRA_CATEGORIAS,    col: 14 }, // N
    { arr: CFG.EXTRA_SUBCATEGORIAS, col: 15 }, // O
    { arr: CFG.EXTRA_VIGENTE,       col: 16 }, // P
    { arr: CFG.EXTRA_VISIBILIDAD,   col: 17 }, // Q
    { arr: CFG.EXTRA_TIPO,          col: 18 }, // R
    { arr: CFG.EXTRA_EDICION,       col: 19 }, // S
  ];

  var maxFilaRef = CFG.EXTRA_LIGAS_ROWS.length;
  for (var li = 0; li < listasReferencia.length; li++) {
    maxFilaRef = Math.max(maxFilaRef, listasReferencia[li].arr.length);
  }

  for (var li = 0; li < listasReferencia.length; li++) {
    var lista = listasReferencia[li].arr;
    var col = listasReferencia[li].col;
    for (var i = 0; i < lista.length; i++) {
      sh.getRange(i + 2, col).setValue(lista[i]);
    }
    if (lista.length < maxFilaRef && sh.getLastRow() - 1 > lista.length) {
      var filasSobrantes = (sh.getLastRow() - 1) - lista.length;
      sh.getRange(2 + lista.length, col, filasSobrantes, 1).clearContent();
    }
  }

  // Fallback ajustado de 17 a 19 (2 columnas nuevas: Mostrar_S, Mostrar_D).
  var totalColsExtra = sh.getLastColumn() || 19;
  applyBorderCenter(sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), totalColsExtra));

  Logger.log('[Extra] updateExtraSheet completado. Columnas detectadas: ' + totalColsExtra);
}

function updateControlSheet(ctxOverride) {
  var ss  = _getSs();
  var sh  = ss.getSheetByName(CFG.SHEETS.CONTROL);
  if (!sh) { Logger.log('[Control] Hoja no encontrada'); return false; }

  // ctxOverride: usado por mostrarTemporadaEnControl() para redibujar la [→ Contexto_Base_Web.md §22B010]
  var ctxReal = _getCtx();
  var ctx = ctxOverride || ctxReal;
  Logger.log('[Control] Actualizando...');

  if (ctx.periodIndexSospechoso) {
    Logger.log('[Control] ABORT: periodIndex sospechoso, no se reconstruye esta corrida.');
    return false;
  }

  // FIX (03-ago-2026): este chequeo de cache de clanes SOLO tiene sentido en [→ Contexto_Base_Web.md §22B011]
  if (!ctxOverride) {
    var faltaCache = false;
    for (var i = 0; i < CFG.TERNA_TAGS.length; i++) {
      if (!_getClanCache(CFG.TERNA_TAGS[i])) { faltaCache = true; break; }
    }
    if (faltaCache) {
      Logger.log('[Control] cache incompleto en esta ejecución, se intenta recuperar checkpoint de clanes...');
      capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'ControlCalendario');
    }
    for (var j = 0; j < CFG.TERNA_TAGS.length; j++) {
      if (!_getClanCache(CFG.TERNA_TAGS[j])) {
        Logger.log('[Control] ABORT: falta cache para ' + CFG.TERNA_TAGS[j] + ' (ni en memoria ni en checkpoint de Drive).');
        return false;
      }
    }
  }

  // Título en D1:P2 (combinado, ver _buildControlHeaders en 02_Setup_Hojas.gs).
  sh.getRange(1, 4).setFormula(CFG.CONTROL_TITULO_FORMULA);

  // A1:C2 vacío, negro y sin bordes (mismo color que el resto del header, [→ Contexto_Base_Web.md §22B012]
  sh.getRange(1, 1, 2, 3).setBackground(CFG.COLORES.HEADER_BG);

  var shDir = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (!shDir || shDir.getLastRow() < 2) {
    Logger.log('[Control] ABORT: Directorio no existe o todavía no tiene filas (getLastRow() < 2) — ' +
      'Control conserva los datos que tenía (no se vació).');
    return false;
  }

  // Fase C2 (16/07/2026): Nivel/Copas/V_Guerra ahora viven en Players, así [→ Contexto_Base_Web.md §22B013]
  var tMedDir_ = _medidorEmpieza_('Control: leer el Directorio'); // §PF779
  var dirData = _leerDirectorioFisicoComoDC(ss, { sinLinks: true }); // PF807: Control no usa columnas de enlaces
  _medidorTermina_('Control: leer el Directorio', tMedDir_, dirData.length + ' fila(s)');
  // Fase 10 (17/07/2026): se quita el chequeo de Vetado. Ya exigimos [→ Contexto_Base_Web.md §22B014]
  var jugadores = dirData.filter(function(r) {
    return String(r[DC.ESTADO - 1]) === 'Activo' &&
           CFG.TERNA_TAGS.indexOf(String(r[DC.CLAN_TAG - 1])) >= 0;
  });

  if (jugadores.length === 0) {
    Logger.log('[Control] ABORT: Directorio tiene ' + shDir.getLastRow() + ' fila(s), pero ninguna es ' +
      'Activo + clan Terna — Control conserva los datos que tenía (no se vació).');
    return false;
  }

  // H-066 (20-dic-2026): el vaciado va DESPUÉS de comprobar que el Directorio tiene filas y que hay jugadores «Activo» de clanes Terna. Antes se vaciaba primero y, si una de esas
  // comprobaciones fallaba, la hoja quedaba sin datos hasta la próxima corrida mientras 00_Main.gs la leía. Ahora, si aborta, Control conserva lo que tenía.
  var tMedCl_ = _medidorEmpieza_('Control: vaciar el contenido de la hoja Control'); // §PF779: el registro del 17-dic 10:05 p. m. tuvo 60 s sin una línea entre «Actualizando…» y la lectura de la hoja Guerra
  var lastRow = sh.getLastRow();
  if (lastRow >= 4) {
    sh.getRange(4, 1, lastRow - 3, sh.getLastColumn()).clearContent();
  }
  _medidorTermina_('Control: vaciar el contenido de la hoja Control', tMedCl_, Math.max(lastRow - 3, 0) + ' fila(s)');

  var tMedGd_ = _medidorEmpieza_('Control: datos de guerra de la temporada'); // §PF779
  var guerraData  = _getDatosGuerraParaControl(ctx, ctxReal.temporada);
  _medidorTermina_('Control: datos de guerra de la temporada', tMedGd_);
  var ataqCacheMap = _getAtaquesHoyCache();

  var tMedAs_ = _medidorEmpieza_('Control: filas de CR_Lista y Ascenso'); // §PF779: entre «_procesarFilasGuerraParaControl» y «[Ascenso]» hubo 24 s sin línea el 17-dic
  var filasCR = _getFilasCRParaTemporada_(ctx.temporada); // §PF696: la corrida de la temporada que se muestra (o los criterios de la vigente si esa temporada no tiene)
  var ascensoPorTag = _getAscensoPorTag_(jugadores, ctx, filasCR); // §PF694: reglas de Cambio de rango, sobre la temporada mostrada (§PF696)
  _medidorTermina_('Control: filas de CR_Lista y Ascenso', tMedAs_);
  var filaAscCR = filasCR.filaAsc; // §PF695

  // FIX (03-ago-2026): 17->16 / 18->17 (se sacó la columna "Jugador").
  var NUM_COLS_FIJAS  = 16;
  var COL_INICIO_GRID = 17;

  // Ancho total de la cuadrícula (105 columnas) y offsets (0-based, relativos [→ Contexto_Base_Web.md §22B016]
  var GRID_WIDTH = CONTROL_GRID_WIDTH_; // 13b-1: ahora son constantes globales (las usa también _calcularGridControl_)
  var OFF = CONTROL_OFF_;

  // Número de semanas de la temporada actual (4 u 5) según el "mes efectivo" [→ Contexto_Base_Web.md §22B017]
  var numSemanasTemporada = lunesEnMes(ctx.mesEfectivoAnio, ctx.mesEfectivoMes) || 4;

  // Min_G vigente por clan, indexado por NOMBRE (la columna "Clan" de la [→ Contexto_Base_Web.md §22B018]
  var mapasMinG = _getMinGClanMaps(ctx.temporada); // 6-nov-2026 (tanda 7b-1): el Min_G se busca por Tag del clan de la fila y, de respaldo, por nombre; §PF696: de la corrida de la temporada mostrada
  var minGPorTagClan = mapasMinG.byTag;
  var minGPorNombreClan = mapasMinG.byNombre;

  // TANDA 13b-1 (17-nov-2026; Consolidado_Clanes_por_Tag.md, tanda 13, P7): una fila por jugador Y por clan con registros esa temporada, cada una con el clan de sus registros y las columnas
  // Clan_Tag y Estado al final («Activo» solo en el clan donde el jugador está presente según el Directorio; «Inactivo» en los demás). Ascenso, Días inactivo y Alerta son del jugador y se
  // repiten iguales en todas sus filas. Un jugador con registros en un solo clan sale con una sola fila y los mismos datos de siempre (el mapa sumado).
  var clanActualPorTag = {}; // tag del jugador -> Tag de su clan actual (Directorio)
  for (var ja = 0; ja < jugadores.length; ja++) {
    clanActualPorTag[String(jugadores[ja][DC.TAG - 1] || '').trim()] = _normalizarClanTagCorreccion(jugadores[ja][DC.CLAN_TAG - 1]);
  }
  var guerraPorClan = _procesarFilasGuerraParaControlPorClan_(_getFilasGuerraTemporadaParaControl_(ctx, ctxReal.temporada), ctx, clanActualPorTag);
  var nombresClanTerna = {}; // Tag del clan Terna -> nombre vigente (para el nombre de las filas «Inactivo»)
  try { nombresClanTerna = _mapaNombresClanTerna_(CFG.TERNA_TAGS.slice()); } catch (eNomC) { nombresClanTerna = {}; }

  var fixedRows = [];
  var gridRows  = [];
  var tagClanRows = [];
  var estadoRows  = [];
  var numFila = 0;
  var cruzoPorClan = _clanesCruzadosPorSemana_(ctx); // §PF690
  var estiloRows = []; // §PF696: colores de la cuadrícula
  var maxBarcosCR = _maxBarcosHojas_(filaAscCR);

  for (var i = 0; i < jugadores.length; i++) {
    var jug    = jugadores[i];
    var tagJug = String(jug[DC.TAG - 1] || '').trim();
    var clanTagActual = clanActualPorTag[tagJug];

    var ataqCacheHoy  = ataqCacheMap[tagJug] || 0;
    // La estructura real de guerraData[tag][sIdx] tiene sub-claves 'dia_0'..'dia_3' [→ Contexto_Base_Web.md §22B019]
    var offDiaHoy = (ctx.periodIndex % 7) - 3;
    var diaDataHoy = (guerraData[tagJug] && guerraData[tagJug][ctx.sectionIndex]) ?
                      guerraData[tagJug][ctx.sectionIndex]['dia_' + offDiaHoy] : null;
    var ataqGuerraHoy = diaDataHoy ? (diaDataHoy.ataques || 0) : 0;
    var ataqHoy = Math.max(ataqCacheHoy, ataqGuerraHoy);
    var pendCol = (ctx.esDiaGuerra && ataqHoy < 4) ? 'Si' : '';
    var gd = guerraData[tagJug];

    // Columna fija "Ascenso" (17ª, después de "Ataques pendientes"): usa los [→ Contexto_Base_Web.md §22B024]
    var ascensoVal = ascensoPorTag[tagJug] || '';

    // Clanes con fila: el clan actual (siempre) y los clanes Terna donde el jugador tiene registros esa temporada. Primero el clan actual (Activo) y después los demás, en el orden de CFG.TERNA_TAGS.
    var porClanJug = guerraPorClan[tagJug] || {};
    var clanesJug = {};
    clanesJug[clanTagActual] = true;
    for (var ctG in porClanJug) { if (CFG.TERNA_TAGS.indexOf(ctG) >= 0) clanesJug[ctG] = true; }
    var clanesFila = Object.keys(clanesJug).sort(function (a, b) {
      if (a === clanTagActual) return -1;
      if (b === clanTagActual) return 1;
      return CFG.TERNA_TAGS.indexOf(a) - CFG.TERNA_TAGS.indexOf(b);
    });
    var variasFilas = clanesFila.length > 1;

    for (var f = 0; f < clanesFila.length; f++) {
      var clanTagFila = clanesFila[f];
      var esActivo = (clanTagFila === clanTagActual);
      var nombreClanFila = esActivo ? jug[DC.CLAN - 1] : (nombresClanTerna[clanTagFila] || clanTagFila);
      var minGFila = (clanTagFila && minGPorTagClan[clanTagFila] !== undefined ? minGPorTagClan[clanTagFila] : minGPorNombreClan[nombreClanFila]) || CFG.MIN_G_DEFAULT;
      // Con una sola fila: los datos sumados, exactamente como antes. Con varias: los datos de ESE clan.
      var gdFila = variasFilas ? (porClanJug[clanTagFila] || null) : gd;
      var minimosFila = _minimosCRDeFila_(filaAscCR, clanTagFila, jug[DC.RANGO - 1], minGFila);
      var gridFila = _calcularGridControl_(gdFila, ctx, numSemanasTemporada, minimosFila, cruzoPorClan[clanTagFila]);
      estiloRows.push(_estilosFilaControl_(gridFila, gdFila, ctx, cruzoPorClan[clanTagFila],
        { minAsc: minimosFila.medallas, minDesc: _minimoDescensoCR_(filasCR.filaDesc, clanTagFila, jug[DC.RANGO - 1]), maxBarcos: maxBarcosCR }));

      numFila++;
      // Columnas fijas (usando constantes DC, 0-based = DC.X - 1): [→ Contexto_Base_Web.md §22B025]
      fixedRows.push([
        numFila,            // N°
        tagJug,             // Tag
        jug[DC.NOMBRE    - 1],  // Nombre
        jug[DC.NOM_MULTI - 1],  // Nom_Multi
        nombreClanFila,         // Clan (el de los registros de la fila)
        jug[DC.RANGO     - 1],  // Rango
        jug[DC.INICIALES - 1],  // Iniciales
        jug[DC.CELULAR   - 1],  // Celular
        jug[DC.NIVEL     - 1],  // Nivel
        jug[DC.COPAS     - 1],  // Copas
        jug[DC.V_GUERRA  - 1],  // V_Guerra
        jug[DC.PERMISO   - 1],  // Permiso
        jug[DC.INACTIVIDAD - 1], // Días inactivo (del jugador, igual en todas sus filas)
        jug[DC.ALERTA    - 1],  // Alerta (igual en todas sus filas)
        esActivo ? pendCol : '', // Ataques pendientes: solo en la fila Activo
        ascensoVal              // Ascenso (igual en todas sus filas)
      ]);
      gridRows.push(gridFila);
      tagClanRows.push([clanTagFila]);
      estadoRows.push([esActivo ? 'Activo' : 'Inactivo']);
    }
  }

  if (fixedRows.length > 0) {
    sh.getRange(4, 1, fixedRows.length, NUM_COLS_FIJAS).setValues(fixedRows);
    // FIX (rendimiento, sept-2026): antes esto llamaba a _trySetFmt() fila [→ Contexto_Base_Web.md §22B026]
    try { sh.getRange(4, 9,  fixedRows.length, 1).setNumberFormat('#,##0'); } catch(e) {}            // Nivel
    try { sh.getRange(4, 10, fixedRows.length, 1).setNumberFormat('#,##0'); } catch(e) {}             // Copas
    try { sh.getRange(4, 11, fixedRows.length, 1).setNumberFormat('#,##0'); } catch(e) {}             // V_Guerra
    try { sh.getRange(4, 13, fixedRows.length, 1).setNumberFormat('#,##0'); } catch(e) {}             // Días inactivo
    try { sh.getRange(4, 8,  fixedRows.length, 1).setNumberFormat('### ### ### ###'); } catch(e) {}   // Celular
  }

  _asegurarColumnasClanTagEstadoControl_(sh); // 13b-1: crea (idempotente) Clan_Tag y Estado al final de una hoja ya existente
  if (tagClanRows.length > 0) {
    sh.getRange(4, CONTROL_COL_CLAN_TAG, tagClanRows.length, 1).setValues(tagClanRows);
    sh.getRange(4, CONTROL_COL_ESTADO,   estadoRows.length, 1).setValues(estadoRows);
    applyBorderCenter(sh.getRange(4, CONTROL_COL_CLAN_TAG, tagClanRows.length, 2));
  }

  if (gridRows.length > 0) {
    sh.getRange(4, COL_INICIO_GRID, gridRows.length, GRID_WIDTH).setValues(gridRows);

    var colAtaTotal = COL_INICIO_GRID + OFF.ATA_TOTAL;
    var colAtaPct   = COL_INICIO_GRID + OFF.ATA_PCT;
    var colPunProm  = COL_INICIO_GRID + OFF.PUN_PROM;
    var colPunPct   = COL_INICIO_GRID + OFF.PUN_PCT;
    var colBarTotal = COL_INICIO_GRID + OFF.BAR_TOTAL;

    sh.getRange(4, colAtaTotal, gridRows.length, 1).setNumberFormat('#,##0');
    sh.getRange(4, colAtaPct,   gridRows.length, 1).setNumberFormat('0%');
    sh.getRange(4, colPunProm,  gridRows.length, 1).setNumberFormat('#,##0');
    sh.getRange(4, colPunPct,   gridRows.length, 1).setNumberFormat('0%');
    sh.getRange(4, colBarTotal, gridRows.length, 1).setNumberFormat('#,##0');
  }

  // FIX (20-ago-2026, pedido usuario — "no se está aplicando bien el [→ Contexto_Base_Web.md §22B027]
  var necesitaRebuildFormato = _controlNecesitaRebuildFormato(ctx, fixedRows.length, sh, _maxBarcosHojas_(filaAscCR));

  if (necesitaRebuildFormato) {
    if (fixedRows.length > 0) {
      applyBorderCenter(sh.getRange(4, 1, fixedRows.length, NUM_COLS_FIJAS + GRID_WIDTH));
    }

    // Ancho 45px para toda la cuadrícula (COL_INICIO_GRID en adelante). [→ Contexto_Base_Web.md §22B028]
    var lastColCtrl = sh.getLastColumn();
    if (lastColCtrl >= COL_INICIO_GRID) {
      sh.setColumnWidths(COL_INICIO_GRID, lastColCtrl - COL_INICIO_GRID + 1, 45);
      // PF287 (30-oct-2026): los 45 px de arriba pisarían los anchos que la usuaria guarda con guardarAnchosColumnasFijos(); se reaplican los guardados (los de la cuadrícula siguen en 45).
      restaurarAnchosColumnasFijos(CFG.SHEETS.CONTROL);
      // 13b-2 (17-nov-2026): el ancho de 45 px de arriba también alcanza a Clan_Tag y Estado (columnas 122 y 123, después de la cuadrícula); se les devuelve el suyo.
      if (lastColCtrl >= CONTROL_COL_CLAN_TAG) sh.setColumnWidth(CONTROL_COL_CLAN_TAG, 100);
      if (lastColCtrl >= CONTROL_COL_ESTADO)   sh.setColumnWidth(CONTROL_COL_ESTADO, 75);
    }

    if (fixedRows.length > 0) {
      _aplicarFmtCondicionalControl(sh, fixedRows.length, ctx.temporada);
    }

    // No se debe ver más allá de la semana actual: si estamos en la semana 2, [→ Contexto_Base_Web.md §22B029]
    _aplicarVisibilidadSemanasControl(sh, ctx, COL_INICIO_GRID);
  } else {
    Logger.log('[Control] Formato pesado (bordes/anchos/condicional/visibilidad) SALTADO -- ' +
      'sin cambios de jugadores/temporada/semana desde la última reconstrucción (respaldo forzado cada ' +
      Math.round(CONTROL_FORMATO_REBUILD_MAX_ELAPSED_MS / 3600000) + 'h).');
  }

  // §PF696: los colores de Ataques, Medallas y Barcos dependen de cada fila; se escriben en cada corrida.
  _pintarBloqueCR_(sh, COL_INICIO_GRID + OFF.ATA, 25, estiloRows.map(function (e) { return e.ata; }));
  _pintarBloqueCR_(sh, COL_INICIO_GRID + OFF.PUN, 25, estiloRows.map(function (e) { return e.pun; }));
  _pintarBloqueCR_(sh, COL_INICIO_GRID + OFF.BAR, 26, estiloRows.map(function (e) { return e.bar; }));

  // §PF599 (30-nov-2026): el 0 del domingo de un clan que ya cruzó la meta no se pinta de rojo. Va siempre después del formato pesado: ese formato reescribe todas las reglas.
  if (fixedRows.length > 0) _aplicarExencionCruceControl_(sh, ctx, fixedRows.length);

  // FIX (02-ago-2026): mismo caso que _escribirDirectorio()/updateGuerraSheet()/ [→ Contexto_Base_Web.md §22B030]
  var _propsCtrlLinks = PropertiesService.getScriptProperties();
  var _ultimaLimpiezaLinksControl = Number(_propsCtrlLinks.getProperty('_controlLimpiarLinksUltimaVezMs')) || 0;
  if ((Date.now() - _ultimaLimpiezaLinksControl) >= CONTROL_LIMPIAR_LINKS_INTERVALO_MS) {
    _limpiarLinksAccidentalesEnHoja(sh, 3);
    _propsCtrlLinks.setProperty('_controlLimpiarLinksUltimaVezMs', String(Date.now()));
  } else {
    Logger.log('[Control] _limpiarLinksAccidentalesEnHoja() SALTADO (throttle ' +
      Math.round(CONTROL_LIMPIAR_LINKS_INTERVALO_MS / 60000) + ' min, faltan ' +
      Math.round((CONTROL_LIMPIAR_LINKS_INTERVALO_MS - (Date.now() - _ultimaLimpiezaLinksControl)) / 60000) +
      ' min para la próxima).');
  }

  Logger.log('[Control] Actualizado. Jugadores: ' + jugadores.length + ' · filas (una por jugador y clan): ' + fixedRows.length);
  return true;
}

/**
 * mostrarTemporadaEnControl() [→ Contexto_Base_Web.md §22B031]
 */
function mostrarTemporadaEnControl() {
  var ss = _getSs();
  var shExtra = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (!shExtra) { Logger.log('[Control-Mostrar] ABORT: hoja Extra no encontrada.'); return; }

  var mostrarVal = shExtra.getRange(2, 7).getValue(); // G2 = Mostrar
  var temporadaMostrar = Number(mostrarVal);
  if (!temporadaMostrar) {
    Logger.log('[Control-Mostrar] ABORT: Extra!Mostrar (G2) está vacío o no es numérico.');
    return;
  }

  var ctxReal = _getCtx();
  if (ctxReal.periodIndexSospechoso) {
    Logger.log('[Control-Mostrar] ABORT: periodIndex sospechoso, no se redibuja Control.');
    return;
  }

  var ctxMostrar = _clonarCtxParaTemporada(ctxReal, temporadaMostrar);
  var ok = updateControlSheet(ctxMostrar);
  // FIX (03-ago-2026): antes se logueaba "redibujado" incondicionalmente, [→ Contexto_Base_Web.md §22B032]
  if (ok) {
    Logger.log('[Control-Mostrar] Control redibujado para la temporada ' + temporadaMostrar +
      (temporadaMostrar === ctxReal.temporada ? ' (temporada real en curso).' : ' (temporada histórica, se asume completa).'));
  } else {
    Logger.log('[Control-Mostrar] ABORT: updateControlSheet() no escribió nada para la temporada ' +
      temporadaMostrar + ' (ver logs de [Control] arriba para la causa).');
  }

  // FIX (10-ago-2026): un solo clic en mostrarTemporadaEnControl() ahora [→ Contexto_Base_Web.md §22B033]
  try {
    actualizarControl2();
  } catch (e) {
    Logger.log('[Control-Mostrar] actualizarControl2() falló: ' + e.message);
  }
  return ok;
}

/**
 * _redibujarPorEdicionMostrarT_(ss) [→ Contexto_Base_Web.md §PF688]
 * Lo llama onEditTrigger() al editar Extra!Mostrar_T. Toma el candado de ejecución para no cruzarse con las cadenas ni con otra edición y,
 * si la celda cambió mientras dibujaba, redibuja una vez más (solo si queda tiempo).
 */
function _redibujarPorEdicionMostrarT_(ss) {
  var celda = ss.getSheetByName(CFG.SHEETS.EXTRA).getRange(2, 7);
  var temporada = Number(celda.getValue());
  if (!temporada) return;

  if (!_adquirirLockEjecucion('mostrarTemporadaEnControl')) {
    // §PF758: sin toast (Regla 1 de Reglas Globales); el aviso queda en el registro.
    Logger.log('[Mostrar_T] Hay otra ejecución en curso. Vuelve a escribir la temporada en unos minutos.');
    return;
  }
  var inicio = Date.now();
  try {
    for (var vuelta = 0; vuelta < 2 && temporada; vuelta++) {
      Logger.log('[Mostrar_T] Redibujando Control con la temporada ' + temporada + '. Tarda cerca de 2 minutos.');
      var ok = mostrarTemporadaEnControl();
      Logger.log('[Mostrar_T] ' + (ok ? 'Control redibujado con la temporada ' + temporada + '.'
                  : 'No se pudo redibujar Control con la temporada ' + temporada + '. Revisa el registro de ejecución.'));
      var nueva = Number(celda.getValue());
      if (nueva === temporada || Date.now() - inicio > 150000) break;
      temporada = nueva;
    }
  } finally {
    _liberarLockEjecucion();
  }
}

function resaltarDiaActual() {
  var ss  = _getSs();
  var sh  = ss.getSheetByName(CFG.SHEETS.CALENDARIO);
  if (!sh || sh.getLastRow() < 5) return;

  // "Hoy" se calcula a partir de ctx.diaGuerra (fecha derivada de la [→ Contexto_Base_Web.md §22B036]
  var ctx     = _getCtx();
  var hoy     = (ctx.diaGuerra instanceof Date && !isNaN(ctx.diaGuerra.getTime())) ? ctx.diaGuerra : new Date();
  var mesAbrevs = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  var textoHoy = String(hoy.getDate()) + '-' + mesAbrevs[hoy.getMonth()];

  var lastRow = sh.getLastRow();
  var filasFecha = [7, 11, 15, 19, 23];
  var filasTarea = [6, 10, 14, 18, 22];

  for (var i = 0; i < filasFecha.length; i++) {
    if (filasFecha[i] > lastRow) break;
    _clearBg(sh.getRange(filasFecha[i], 4, 1, 7));
    if (filasTarea[i] <= lastRow) _clearBg(sh.getRange(filasTarea[i], 4, 1, 7));
  }

  for (var i = 0; i < filasFecha.length; i++) {
    if (filasFecha[i] > lastRow) break;
    var celdas = sh.getRange(filasFecha[i], 4, 1, 7).getDisplayValues()[0];
    for (var d = 0; d < celdas.length; d++) {
      if (String(celdas[d]).trim() === textoHoy) {
        sh.getRange(filasFecha[i], 4 + d).setBackground('#FDFD96');
        if (filasTarea[i] <= lastRow) {
          sh.getRange(filasTarea[i], 4 + d).setBackground('#FDFD96');
        }
        break;
      }
    }
  }

  Logger.log('[Calendario] Día resaltado correctamente: ' + textoHoy);
}

function updateCalendario2() {
  var ss  = _getSs();
  var shCal  = ss.getSheetByName(CFG.SHEETS.CALENDARIO);
  var shCal2 = ss.getSheetByName(CFG.SHEETS.CALENDARIO2);
  if (!shCal || !shCal2) return;

  var ctx     = _getCtx();
  var filasTarea = [6, 10, 14, 18, 22];
  var diasLetra  = ['L','M','X','J','V','S','D'];

  var existingIds = {};
  var last2 = shCal2.getLastRow();
  if (last2 >= 2) {
    var data2 = shCal2.getRange(2, 1, last2 - 1, 6).getValues();
    for (var i = 0; i < data2.length; i++) {
      var t = String(data2[i][2] || '');
      var s = String(data2[i][3] || '');
      var d = String(data2[i][4] || '');
      existingIds[t + '|' + s + '|' + d] = i + 2;
    }
  }

  var lastRowCal = shCal.getLastRow();

  for (var sem = 0; sem < 5; sem++) {
    var filaTarea = filasTarea[sem];
    if (filaTarea > lastRowCal) break;

    var notas = shCal.getRange(filaTarea, 4, 1, 7).getValues()[0];

    for (var d = 0; d < 7; d++) {
      var nota     = String(notas[d] || '').trim();
      if (!nota) continue;

      var diaLetra = diasLetra[d];
      var idClave  = String(ctx.temporada) + '|' + (sem + 1) + '|' + diaLetra;

      if (existingIds[idClave]) {
        var rowToUpdate = existingIds[idClave];
        shCal2.getRange(rowToUpdate, 6).setValue(nota);
        continue;
      }

      var newN = shCal2.getLastRow() + 1;
      shCal2.appendRow([newN, new Date(), ctx.temporada, sem + 1, diaLetra, nota]);
      var newRow = shCal2.getLastRow();
      _setDateCell(shCal2, newRow, 2, new Date(), 'dd/mm/yyyy');
      existingIds[idClave] = newRow;
    }
  }

  Logger.log('[Calendario_2] Sincronización completada.');
}

// ===== PARTE 2 — Funciones que no se corren a mano =====

// ----- Hoja Control: ayuda del formato -----

/**
 * _controlNecesitaRebuildFormato(ctx, numJugadores) [→ Contexto_Base_Web.md §22B009]
 */
function _controlNecesitaRebuildFormato(ctx, numJugadores, sh, maxBarcos) {
  var props = PropertiesService.getScriptProperties();
  var claveFirma   = '_controlFormatoFirma';
  var claveUltimoMs = '_controlFormatoUltimoRebuildMs';

  var firmaActual = numJugadores + '|' + ctx.temporada + '|' + ctx.sectionIndex + '|' + maxBarcos + '|pctAtaques|rango2|colores3';
  var firmaPrev   = props.getProperty(claveFirma);
  var ultimoMs    = Number(props.getProperty(claveUltimoMs)) || 0;
  var pasoElRespaldo = (Date.now() - ultimoMs) >= CONTROL_FORMATO_REBUILD_MAX_ELAPSED_MS;

  // §PF603 (1-dic-2026): tras demoler y recrear la hoja, la firma y la hora guardadas en las Propiedades del script siguen iguales (mismo número de jugadores, temporada y semana, menos de 6 h) y el formato pesado se saltaba: la hoja nueva quedaba sin colores, bordes ni reglas condicionales. Una hoja sin ninguna regla condicional es una hoja sin formato: se reconstruye siempre. Un error al leerlas no cambia el criterio de antes.
  var hojaSinFormato = false;
  try { hojaSinFormato = !!sh && sh.getConditionalFormatRules().length === 0; } catch (eReglas) { hojaSinFormato = false; }
  if (firmaActual !== firmaPrev || pasoElRespaldo || hojaSinFormato) {
    props.setProperty(claveFirma, firmaActual);
    props.setProperty(claveUltimoMs, String(Date.now()));
    return true;
  }
  return false;
}

// ----- Calendario: generación -----

function GenerarCalendario(mes, anio) {
  var ss  = _getSs();
  var sh  = ss.getSheetByName(CFG.SHEETS.CALENDARIO);
  if (!sh) { Logger.log('[Calendario] Hoja no encontrada'); return; }

  var ctx       = _getCtx();
  // El mes/año por defecto es el "mes efectivo" (ligado al periodIndex de la
  // API), no la fecha real — ver _getMesEfectivo() en 01_Config_Global.gs.
  if (mes  === undefined) mes  = ctx.mesEfectivoMes;
  if (anio === undefined) anio = ctx.mesEfectivoAnio;

  var temporada = ctx.temporada;
  var numSem    = lunesEnMes(anio, mes);
  var mesNombre = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'][mes];

  var mesActualSheet = String(sh.getRange(4, 2).getValue() || '').toLowerCase();
  var conservarNotas = (mesActualSheet === '' || mesActualSheet.indexOf(mesNombre) !== -1);

  // H-064 (20-dic-2026): las notas se leen por POSICIÓN, no filtrando por contenido. La fila de notas de la semana `s` (0-based) es la 5 + 4*s + 1, columnas D a J, la misma
  // cuadrícula que escribe este bucle más abajo y que leen `resaltarDiaActual` y `updateCalendario2` (filasTarea 6, 10, 14, 18, 22). Antes se guardaban solo las filas con texto
  // cuya primera celda no tuviera «Lunes» ni un guion: una semana sin notas no dejaba hueco (las notas de la semana 2 pasaban a la 1) y una nota con guion se descartaba.
  // notasExtraidas[s] = las 7 celdas de esa semana, o null si no tiene ninguna nota (entonces entra el respaldo de Calendario_2, más abajo).
  var notasExtraidas = [];
  var lastR = sh.getLastRow();
  if (lastR >= 5 && conservarNotas) {
    var allData = sh.getRange(5, 4, lastR - 4, 7).getDisplayValues();
    for (var sNota = 0; sNota * 4 + 1 < allData.length; sNota++) {
      var filaNotas = allData[sNota * 4 + 1];
      notasExtraidas[sNota] = (filaNotas.join('').length > 0) ? filaNotas : null;
    }
  }

  // FIX (23-ago-2026, pedido usuario): mapa de respaldo desde Calendario_2 [→ Contexto_Base_Web.md §22B034]
  var notasDesdeCal2 = _leerNotasCalendario2PorSemana(temporada);

  if (lastR >= 4) {
    sh.getRange(4, 2, lastR - 3, 10).clearContent().setBackground(null).clearFormat();
  }

  sh.getRange(2, 2, 1, 9).merge().setValue('Calendario de temporada')
    .setBackground(null)
    .setFontColor('#000000')
    .setFontWeight('bold')
    .setFontStyle('italic')
    .setFontSize(14)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sh.getRange(4, 2, 1, 2).merge()
    .setValue('Temporada ' + temporada + ', mes de ' + mesNombre)
    .setHorizontalAlignment('left')
    .setVerticalAlignment('middle')
    .setFontColor('#000000')
    .setBackground(null);

  sh.getRange(4, 10).setValue(anio)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setFontColor('#000000');

  var diasHeader  = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
  var primerLunes = primerLunesDelMes(anio, mes);
  var mesAbrevs   = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];

  for (var sem = 0; sem < numSem; sem++) {
    var filaBase = 5 + sem * 4;
    var esSemColiseo = (sem === numSem - 1);

    var colorSem = CFG.COLORES.CAL_SEM[sem] || '#cccccc';
    var txtSem   = esSemColiseo ? ' 🔥 COLISEO ' : ' 🛡️ ENTRENAMIENTO ';
    sh.getRange(filaBase, 2, 3, 2).merge()
      .setValue('Semana ' + (sem+1) + '\n' + txtSem)
      .setBackground(colorSem)
      .setFontColor('#ffffff')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');

    sh.getRange(filaBase, 4, 1, 7).setValues([diasHeader])
      .setBackground('#f3f3f3')
      .setFontColor('#000000')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');

    if (sem < notasExtraidas.length && notasExtraidas[sem]) {
      sh.getRange(filaBase + 1, 4, 1, 7).setValues([notasExtraidas[sem]])
        .setHorizontalAlignment('center')
        .setVerticalAlignment('middle');
    } else {
      // FIX (23-ago-2026): nada que extraer de la propia cuadrícula para [→ Contexto_Base_Web.md §22B035]
      var notasSemCal2 = notasDesdeCal2[sem + 1];
      if (notasSemCal2) {
        var diasLetraOrden = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
        var filaRespaldo = diasLetraOrden.map(function (dl) { return notasSemCal2[dl] || ''; });
        if (filaRespaldo.some(function (v) { return v; })) {
          sh.getRange(filaBase + 1, 4, 1, 7).setValues([filaRespaldo])
            .setHorizontalAlignment('center')
            .setVerticalAlignment('middle');
          Logger.log('[Calendario] Semana ' + (sem + 1) + ': notas restauradas desde Calendario_2 (no había nada en la cuadrícula).');
        }
      }
    }

    var fechasRow = [];
    for (var d = 0; d < 7; d++) {
      var fecha = new Date(primerLunes.getTime());
      fecha.setDate(primerLunes.getDate() + sem * 7 + d);
      var dia = fecha.getDate();
      var mesAbr = mesAbrevs[fecha.getMonth()];
      fechasRow.push("'" + dia + '-' + mesAbr);
    }
    sh.getRange(filaBase + 2, 4, 1, 7).setValues([fechasRow])
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');

    applyBorderCenter(sh.getRange(filaBase, 2, 3, 9));
  }

  updateCalendario2();
  resaltarDiaActual();

  Logger.log('[Calendario] Generado para ' + mesNombre + ' ' + anio + ' (' + numSem + ' semanas)');
}

// ----- Hoja Control: requisitos de ascenso, lectura de guerra, cruce de meta y formato condicional -----

/**
 * _clonarCtxParaTemporada(ctxReal, temporadaMostrar) [→ Contexto_Base_Web.md §22B037]
 */
function _clonarCtxParaTemporada(ctxReal, temporadaMostrar) {
  var ctx = {};
  for (var k in ctxReal) { ctx[k] = ctxReal[k]; }
  ctx.temporada = temporadaMostrar;

  if (temporadaMostrar === ctxReal.temporada) {
    ctx.temporadaHistorica = false; // §PF696
    return ctx; // temporada real en curso: se respeta el avance real (semana/día actuales)
  }
  ctx.temporadaHistorica = true; // §PF696: temporada anterior = completa (todas sus semanas terminadas), aunque su última semana coincida con ctx.sectionIndex

  // §PF360 (4-nov-2026): el mes efectivo del clon es el de la temporada que se muestra, no el de la vigente. Antes se copiaba el de la vigente y una temporada de 4 semanas
  // (octubre 2026) salía con «Sem 5» porque la vigente (noviembre 2026) tiene 5 lunes: lo leen _getControlTemporadaPorClan() (38_Web_Endpoints.gs), actualizarControl2() y updateControlSheet().
  // Mes de la temporada T = mes de CFG.REF_DEFAULT + (T - 1), el mismo cálculo de primerLunesTemporada(). [→ Contexto_Base_Web.md §PF360]
  var mesTemp = CFG.REF_DEFAULT.getMonth() + (Number(temporadaMostrar) - 1);
  if (isFinite(mesTemp)) {
    ctx.mesEfectivoAnio     = CFG.REF_DEFAULT.getFullYear() + Math.floor(mesTemp / 12);
    ctx.mesEfectivoMes      = ((mesTemp % 12) + 12) % 12;
  }
  ctx.periodIndex           = 34; // semana 5, día 3: último periodIndex posible de una temporada
  ctx.sectionIndex          = 4;
  ctx.esDiaGuerra           = true;
  ctx.periodIndexSospechoso = false;
  return ctx;
}
/**
 * _aplicarVisibilidadSemanasControl(sh, ctx, colInicioGrid) [→ Contexto_Base_Web.md §22B040]
 */
function _aplicarVisibilidadSemanasControl(sh, ctx, colInicioGrid) {
  var categorias = [0, 27, 54, 79]; // offsets de cada categoría dentro del grid de 105 cols (ver OFF en updateControlSheet)
  for (var sem = 0; sem < 5; sem++) {
    for (var c = 0; c < categorias.length; c++) {
      var colIni = colInicioGrid + categorias[c] + sem * 5;
      try {
        // La categoría "Puntaje acumulado" (offset 54 dentro del grid, ver [→ Contexto_Base_Web.md §22B041]
        if (categorias[c] === 54 || sem > ctx.sectionIndex) {
          sh.hideColumns(colIni, 5);
        } else {
          sh.showColumns(colIni, 5);
        }
      } catch(e) {
        Logger.log('[Control] Error en visibilidad de columnas (sem ' + sem + '): ' + e.message);
      }
    }
  }
}

function _sumaOVacio(arr, base, n) {
  var vals = [];
  for (var i = 0; i < n; i++) {
    var v = arr[base + i];
    if (v !== '' && v !== null && v !== undefined) vals.push(Number(v) || 0);
  }
  return vals.length === 0 ? '' : vals.reduce(function(a,b){return a+b;},0);
}

function _maxOVacio(arr, base, n) {
  var vals = [];
  for (var i = 0; i < n; i++) {
    var v = arr[base + i];
    if (v !== '' && v !== null && v !== undefined) vals.push(Number(v) || 0);
  }
  return vals.length === 0 ? '' : Math.max.apply(null, vals);
}

function _guerraMemoIniciar_() {
  _GUERRA_MEMO_ACTIVO = true;
  _GUERRA_CSV_MEMO    = null;
  _GUERRA_MAPA_MEMO   = {};
  _GUERRA_HOJA_MEMO   = null;
}

function _guerraMemoTerminar_() {
  _GUERRA_MEMO_ACTIVO = false;
  _GUERRA_CSV_MEMO    = null;
  _GUERRA_MAPA_MEMO   = {};
  _GUERRA_HOJA_MEMO   = null;
}

/**
 * _leerGuerraCsvAgrupado_() [→ Contexto_Base_Web.md §22B044]
 */
function _leerGuerraCsvAgrupado_() {
  if (_GUERRA_MEMO_ACTIVO && _GUERRA_CSV_MEMO) return _GUERRA_CSV_MEMO;

  var res = { diag: null, totalFilas: 0, porTemporada: {} };
  var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
  if (!csvText) {
    res.diag = 'NO_EXISTE';
  } else {
    var parsed = _parseCSV(csvText);
    if (!parsed || parsed.length <= 1) {
      res.diag = 'SIN_FILAS';
    } else {
      res.totalFilas = parsed.length - 1;
      for (var i = 1; i < parsed.length; i++) {
        var t = String(parsed[i][GC.TEMPORADA - 1] || '');
        if (!Object.prototype.hasOwnProperty.call(res.porTemporada, t)) res.porTemporada[t] = [];
        res.porTemporada[t].push(parsed[i]);
      }
    }
  }

  if (_GUERRA_MEMO_ACTIVO) _GUERRA_CSV_MEMO = res;
  return res;
}

/** PF541 punto 9: empieza la memo de datos de guerra de procesarTorneos(). Siempre se cierra con _guerraTorneosMemoTerminar_() en un finally. */
function _guerraTorneosMemoIniciar_() {
  _GUERRA_TORNEOS_MEMO = {};
  _GUERRA_TORNEOS_MEMO_CALCULADAS = 0;
  _GUERRA_TORNEOS_MEMO_REUSADAS = 0;
}

/** PF541 punto 9: apaga la memo y deja en el registro cuántas lecturas se calcularon y cuántas se reutilizaron. */
function _guerraTorneosMemoTerminar_() {
  if (_GUERRA_TORNEOS_MEMO) {
    Logger.log('[TorneosMed] memo de guerra de procesarTorneos(): ' + _GUERRA_TORNEOS_MEMO_CALCULADAS + ' lectura(s) calculada(s), ' + _GUERRA_TORNEOS_MEMO_REUSADAS + ' reutilizada(s).');
  }
  _GUERRA_TORNEOS_MEMO = null;
  _GUERRA_TORNEOS_MEMO_CALCULADAS = 0;
  _GUERRA_TORNEOS_MEMO_REUSADAS = 0;
}

/**
 * _getDatosGuerraParaControl(ctx, temporadaReal) [→ Contexto_Base_Web.md §22B045]
 * PF541 punto 9 (20-nov-2026): con la memo de procesarTorneos() activa (_GUERRA_TORNEOS_MEMO), la misma pareja (temporada del ctx, temporada real) se calcula una sola vez y los demás
 * documentos reciben el mismo mapa. El resultado solo depende de ctx.temporada y de temporadaReal; los llamadores de procesarTorneos() solo lo leen. Sin memo activa se comporta igual que antes.
 */
function _getDatosGuerraParaControl(ctx, temporadaReal) {
  if (temporadaReal === undefined || temporadaReal === null) {
    temporadaReal = _getCtx().temporada;
  }
  if (!_GUERRA_TORNEOS_MEMO) return _getDatosGuerraParaControlSinMemo_(ctx, temporadaReal);

  var claveMemoT = String(ctx.temporada) + '|' + String(temporadaReal);
  if (Object.prototype.hasOwnProperty.call(_GUERRA_TORNEOS_MEMO, claveMemoT)) {
    _GUERRA_TORNEOS_MEMO_REUSADAS++;
    _ULTIMO_DIAGNOSTICO_GUERRA_CSV = _GUERRA_TORNEOS_MEMO[claveMemoT].diag; // los lectores de ese diagnóstico ven lo mismo que si hubieran leído
    return _GUERRA_TORNEOS_MEMO[claveMemoT].mapa;
  }
  var mapaCalculado = _getDatosGuerraParaControlSinMemo_(ctx, temporadaReal);
  _GUERRA_TORNEOS_MEMO[claveMemoT] = { mapa: mapaCalculado, diag: _ULTIMO_DIAGNOSTICO_GUERRA_CSV };
  _GUERRA_TORNEOS_MEMO_CALCULADAS++;
  return mapaCalculado;
}

/** PF541 punto 9: la lógica de _getDatosGuerraParaControl() de siempre (hoja Guerra o Backup_Guerra.csv), sin la memo de procesarTorneos(). */
function _getDatosGuerraParaControlSinMemo_(ctx, temporadaReal) {
  if (String(ctx.temporada) === String(temporadaReal)) {
    // PF073: si la hoja Guerra no se puede leer, cae a Backup_Guerra.csv (sin el marcado de días opcionales por cruce de meta, que solo existe en la ruta de la hoja). [→ Contexto_Base_Web.md §PF073]
    try {
      // PF073 (29-oct-2026): hoja Guerra vacía o ausente también cae a Backup_Guerra.csv (antes solo cuando la lectura lanzaba error y devolvía {} sin respaldo). _getDatosGuerraDesdeHojaParaControl() se deja igual porque 19_CorreccionRiverRace.gs la llama directo sobre la hoja.
      var shGuerraCtl = _getSs().getSheetByName(CFG.SHEETS.GUERRA);
      if (!shGuerraCtl || shGuerraCtl.getLastRow() < 2) {
        Logger.log('[Control] Guerra vacía o ausente en la hoja, se usa Backup_Guerra.csv.');
        return _getDatosGuerraDesdeCsvParaControl(ctx);
      }
      return _getDatosGuerraDesdeHojaParaControl(ctx);
    } catch (eHojaG) {
      Logger.log('[Control] Guerra no disponible, se usa Backup_Guerra.csv: ' + eHojaG);
      return _getDatosGuerraDesdeCsvParaControl(ctx);
    }
  }
  return _getDatosGuerraDesdeCsvParaControl(ctx);
}

/**
 * _getDatosGuerraDesdeHojaParaControl(ctx) [→ Contexto_Base_Web.md §22B046]
 */
function _getDatosGuerraDesdeHojaParaControl(ctx) {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.GUERRA);
  if (!sh || sh.getLastRow() < 2) return {};

  // 19-sep-2026 (medición real del dashboard): con la memo activa (solo dentro de [→ Contexto_Base_Web.md §22B047]
  var data;
  if (_GUERRA_MEMO_ACTIVO && _GUERRA_HOJA_MEMO) {
    data = _GUERRA_HOJA_MEMO;
  } else {
    var _medTG = Date.now(); // 17-oct-2026 (PF091): medición de la lectura de la hoja Guerra (solo Logger.log)
    data = sh.getRange(2, 1, sh.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues();
    Logger.log('[TorneosMed] hoja Guerra: ' + data.length + ' fila(s) leídas en ' + (Date.now() - _medTG) + 'ms');
    if (_GUERRA_MEMO_ACTIVO) _GUERRA_HOJA_MEMO = data;
    if (_C2_FILAS_GUERRA_ACTIVO_) _C2_FILAS_GUERRA_ = data; // PF666
  }
  // NUEVO (19-sep-2026): `true` = temporada real, aquí sí se puede marcar los
  // días opcionales por cruce de meta (ver _clanYaCruzoMetaEnPeriodo()).
  var _medTP = Date.now();
  var _medRes = _procesarFilasGuerraParaControl(data, ctx, true);
  Logger.log('[TorneosMed] _procesarFilasGuerraParaControl (con cruce de meta) en ' + (Date.now() - _medTP) + 'ms');
  return _medRes;
}

/**
 * _getDatosGuerraDesdeCsvParaControl(ctx) [→ Contexto_Base_Web.md §22B048]
 */
function _getDatosGuerraDesdeCsvParaControl(ctx) {
  _ULTIMO_DIAGNOSTICO_GUERRA_CSV = null; // se resetea en cada llamada -- ver docblock de arriba

  // MEMO POR EJECUCIÓN (19-sep-2026, ver bloque "MEMO POR EJECUCIÓN" arriba): [→ Contexto_Base_Web.md §22B049]
  var claveMapa = String(ctx.temporada);
  if (_GUERRA_MEMO_ACTIVO && Object.prototype.hasOwnProperty.call(_GUERRA_MAPA_MEMO, claveMapa)) {
    _ULTIMO_DIAGNOSTICO_GUERRA_CSV = _GUERRA_MAPA_MEMO[claveMapa].diag;
    return _GUERRA_MAPA_MEMO[claveMapa].mapa;
  }

  try {
    // 19-sep-2026: la lectura + parseo de Backup_Guerra.csv pasó a [→ Contexto_Base_Web.md §22B050]
    var csvGuerra = _leerGuerraCsvAgrupado_();

    if (csvGuerra.diag === 'NO_EXISTE') {
      _ULTIMO_DIAGNOSTICO_GUERRA_CSV = 'Backup_Guerra.csv no existe (o está vacío) en Drive -- ' +
        'no hay ningún respaldo del cual leer la temporada ' + ctx.temporada + '.';
      Logger.log('[Control] ' + _ULTIMO_DIAGNOSTICO_GUERRA_CSV);
      return {};
    }

    if (csvGuerra.diag === 'SIN_FILAS') {
      _ULTIMO_DIAGNOSTICO_GUERRA_CSV = 'Backup_Guerra.csv existe pero no tiene ninguna fila de ' +
        'datos (solo encabezado o completamente vacío).';
      Logger.log('[Control] ' + _ULTIMO_DIAGNOSTICO_GUERRA_CSV);
      return {};
    }

    var data = Object.prototype.hasOwnProperty.call(csvGuerra.porTemporada, claveMapa)
      ? csvGuerra.porTemporada[claveMapa]
      : [];

    Logger.log('[Control] _getDatosGuerraParaControl: temporada histórica ' + ctx.temporada +
      ' leída directo de Backup_Guerra.csv (' + data.length + ' fila(s) — hoja Guerra no tocada).');

    if (data.length === 0) {
      _ULTIMO_DIAGNOSTICO_GUERRA_CSV = 'Backup_Guerra.csv tiene ' + csvGuerra.totalFilas +
        ' fila(s) en total, pero NINGUNA con Temporada=' + ctx.temporada + ' -- esa temporada ' +
        'nunca quedó respaldada ahí (revisar si _syncGuerraCSV()/_purgarTemporadasAnterioresGuerra(), ' +
        '17_GuerraSheet.gs, llegaron a correr mientras esa temporada todavía estaba vigente).';
      // No se devuelve todavía -- se sigue el camino normal (mapa vacío),
      // el diagnóstico queda disponible igual para quien lo consulte.
    }

    var mapaHistorico = _procesarFilasGuerraParaControl(data, ctx, 'historico');
    if (_GUERRA_MEMO_ACTIVO) {
      _GUERRA_MAPA_MEMO[claveMapa] = { mapa: mapaHistorico, diag: _ULTIMO_DIAGNOSTICO_GUERRA_CSV };
    }
    return mapaHistorico;
  } catch(e) {
    _ULTIMO_DIAGNOSTICO_GUERRA_CSV = 'Error leyendo o parseando Backup_Guerra.csv para la ' +
      'temporada histórica ' + ctx.temporada + ': ' + e.message;
    Logger.log('[Control] ' + _ULTIMO_DIAGNOSTICO_GUERRA_CSV);
    return {};
  }
}

function _cruceNormTemporada_(t) {
  var n = Number(t);
  return isFinite(n) && String(t).trim() !== '' ? String(n) : String(t || '').trim();
}

/**
 * _cruceMetaTagDe_(clanOTag) PF407 (tanda 3): Tag del clan normalizado (sin '#', mayúsculas) a partir de un Tag o, interinamente, de un nombre.
 * Los llamadores que leen la hoja Guerra (que guarda solo el nombre hasta la tanda 7) siguen pasando el nombre; aquí se traduce una sola vez con el resolvedor único. '' si no se puede.
 */
function _cruceMetaTagDe_(clanOTag) {
  var s = String(clanOTag === undefined || clanOTag === null ? '' : clanOTag).trim();
  if (!s) return '';
  var sinNumeral = s.replace(/#/g, '').toUpperCase();
  if (_cruceMetaEsTagTerna_(sinNumeral)) return sinNumeral; // ya es el Tag de un clan Terna, con o sin '#'
  var t = /^#[0-9A-Z]+$/i.test(s) ? s : _getClanTagByName(s); // Tag de otro clan (§PF355) o nombre
  return String(t || '').replace(/#/g, '').trim().toUpperCase();
}

/** PF407: true si el Tag (ya normalizado por _cruceMetaTagDe_) es de uno de los clanes Terna; solo ellos tienen datos de river race. */
function _cruceMetaEsTagTerna_(tagSinNumeral) {
  if (!tagSinNumeral) return false;
  for (var i = 0; i < CFG.TERNA_TAGS.length; i++) {
    if (String(CFG.TERNA_TAGS[i]).replace(/#/g, '').trim().toUpperCase() === tagSinNumeral) return true;
  }
  return false;
}

/**
 * _getMapaCruceMetaGuerraLogs_() [→ Contexto_Base_Web.md §22B052]
 * PF407 (tanda 3): la clave del mapa es 'temporada|TAG' (columna Tag de Guerra_Logs); si una fila no trae Tag se traduce su nombre con el resolvedor.
 */
function _getMapaCruceMetaGuerraLogs_() {
  if (_CRUCE_META_LOGS_MEMO) return _CRUCE_META_LOGS_MEMO;
  var mapa = {};
  var _medTL = Date.now(), _medFilasL = 0; // 17-oct-2026 (PF091): medición de la lectura de Guerra_Logs (solo Logger.log)
  try {
    var lectura = _obtenerFilasConFallbackCSV(
      _getSs(), CFG.SHEETS.GUERRA_LOGS, 'Backup_Guerra_Logs.csv', GUERRA_LOGS_TOTAL_COLS, 1
    );
    var filas = (lectura && lectura.filas) || [];
    _medFilasL = filas.length;
    for (var i = 0; i < filas.length; i++) {
      var r = filas[i];
      var temp   = _cruceNormTemporada_(r[GLC.TEMPORADA - 1]);
      var nombre = _cruceMetaTagDe_(r[GLC.TAG - 1]) || _cruceMetaTagDe_(r[GLC.CLAN - 1]); // PF407: Tag del clan
      var p      = Number(r[GLC.PERIOD_IDX - 1]);
      if (!temp || !nombre || !isFinite(p)) continue;
      var k = temp + '|' + nombre;
      if (!mapa[k]) mapa[k] = {};
      var reg = mapa[k][p] || (mapa[k][p] = { ini: 0, fin: 0 });
      // TANDA 12 (21-sep-2026): si la lectura cae al respaldo CSV, las celdas llegan [→ Contexto_Base_Web.md §22B053]
      // PF073 (hallazgo E): en las filas 'Estimado' ProgressStartOfDay no es fiable (T2: valores de 27 000 a 32 000 cuando el avance real al inicio del viernes era de ~2 000 a 5 000), así que solo se usa el inicio de filas Leídas o sin estado; el fin del día anterior sí se mantiene. [→ Contexto_Base_Web.md §PF073]
      if (String(r[GLC.ESTADO - 1] || '').trim() !== GL_ESTADO_ESTIMADO) {
        reg.ini = Math.max(reg.ini, _numDesdeCeldaLogs_(r[GLC.PROG_START - 1]) || 0);
      }
      reg.fin = Math.max(reg.fin, _numDesdeCeldaLogs_(r[GLC.PROG_END   - 1]) || 0);
    }
  } catch (e) {
    Logger.log('[Control] No se pudo leer Guerra_Logs para cruce de meta: ' + e.message);
  }
  _CRUCE_META_LOGS_MEMO = mapa;
  Logger.log('[TorneosMed] Guerra_Logs: ' + _medFilasL + ' fila(s) leídas y procesadas en ' + (Date.now() - _medTL) + 'ms');
  return mapa;
}

/** Fuente 1. true/false si Guerra_Logs tiene dato de ese clan/día; null si no. */
function _cruceMetaDesdeGuerraLogs_(clanOTag, pIdx, temporada) { // PF407: acepta el Tag (o, interinamente, el nombre)
  var reg = _getMapaCruceMetaGuerraLogs_()[_cruceNormTemporada_(temporada) + '|' + _cruceMetaTagDe_(clanOTag)];
  if (!reg) return null;
  var cur = reg[pIdx], prev = reg[pIdx - 1];
  if ((cur && cur.ini >= META_GUERRA_PROGRESO) || (prev && prev.fin >= META_GUERRA_PROGRESO)) return true;
  if ((prev && prev.fin > 0) || (cur && cur.ini > 0)) return false;
  return null;
}

/**
 * Fuente 2. Busca en Drive el JSON de currentriverrace del periodo `pIdx` [→ Contexto_Base_Web.md §22B054]
 * PF144 (21-oct-2026): el índice 'T|S|P' -> id de archivo de cada clan ya no se rearma en cada ejecución: se guarda en la caché del script
 * (CFG.CRUCE_META_IDX_TTL_SEG) y solo se vuelve a listar Drive si falta la clave pedida (como máximo 1 vez cada
 * CFG.CRUCE_META_IDX_REFRESCO_MIN_MS) o si el archivo del índice ya no se puede abrir. [→ Contexto_Base_Web.md §PF144]
 */
function _cruceMetaDesdeJsonDrive_(clanOTag, pIdx, temporada) { // PF407: acepta el Tag (o, interinamente, el nombre)
  var nombreClan = clanOTag;
  try {
    var nombre = _cruceMetaTagDe_(clanOTag); // clave del índice y de la caché: el Tag
    if (!_cruceMetaEsTagTerna_(nombre)) return null;
    // Interino hasta la tanda 9 (carpetas de Drive por Tag): la subcarpeta se busca por el nombre actual del clan.
    nombreClan = _resolverNombreClan('#' + nombre);
    var claveRes = _cruceNormTemporada_(temporada) + '|' + nombre + '|' + pIdx;
    if (_CRUCE_META_JSON_RES.hasOwnProperty(claveRes)) return _CRUCE_META_JSON_RES[claveRes];

    var ent = _CRUCE_META_JSON_IDX[nombre];
    if (!ent) {
      ent = _cruceMetaIndiceDesdeCache_(nombre) || _cruceMetaListarIndiceDrive_(nombreClan, nombre);
      _CRUCE_META_JSON_IDX[nombre] = ent;
    }
    var claveArch = Number(temporada) + '|' + (periodIdxToSectionIndex(pIdx) + 1) + '|' + pIdx;
    var idArch = ent.ids[claveArch];
    // Falta la clave en un índice que viene de la caché: puede ser un archivo creado después de listar. Se relista, con piso de tiempo para no listar en cada consulta de una clave que de verdad no existe.
    if (!idArch && !ent.fresco && (Date.now() - ent.t) > CFG.CRUCE_META_IDX_REFRESCO_MIN_MS && !_cruceMetaAusenteConfirmada_(nombre, claveArch, temporada, pIdx)) {
      var _edadIdxMed = Math.round((Date.now() - ent.t) / 1000); // PF627: medidor del re-listado (≈8 s por clan cada hora en el registro del 3-dic-2026)
      var _marcaAntesMed = _cruceMetaAusenteEstadoTexto_(nombre, claveArch, temporada, pIdx); // §PF704: estado de la marca de ausencia ANTES de listar
      ent = _cruceMetaListarIndiceDrive_(nombreClan, nombre);
      _CRUCE_META_JSON_IDX[nombre] = ent;
      idArch = ent.ids[claveArch];
      if (!idArch) _cruceMetaMarcarAusente_(nombre, claveArch, temporada, pIdx);
      Logger.log('[TorneosMed][medidor] re-listado de "' + nombre + '" porque la clave ' + claveArch + ' no estaba en el índice de la caché (edad ' + _edadIdxMed + ' s, mínimo ' +
                 Math.round(CFG.CRUCE_META_IDX_REFRESCO_MIN_MS / 1000) + ' s): ' + (idArch ? 'ahora SÍ existe en Drive' : 'sigue sin existir') +
                 '. Marca de ausencia: antes de listar, ' + _marcaAntesMed + (idArch ? '' : '; después de listar, ' + _cruceMetaAusenteEstadoTexto_(nombre, claveArch, temporada, pIdx)) + '.');
    }
    var etiMedCr_ = 'Control: JSON de currentriverrace de "' + nombre + '", periodo ' + pIdx; // §PF630: el registro callaba entre «índice … tomado de la caché» y la lectura del JSON
    var tMedAb_ = idArch ? _medidorEmpieza_(etiMedCr_ + ': abrir el archivo en Drive') : 0;
    var archivo = idArch ? _cruceMetaAbrirArchivo_(idArch) : null;
    if (idArch) _medidorTermina_(etiMedCr_ + ': abrir el archivo en Drive', tMedAb_, archivo ? 'abierto' : 'no existe o está en la papelera');
    if (idArch && !archivo && !ent.fresco) { // el índice cacheado apunta a un archivo borrado o en la papelera
      var tMedRl_ = _medidorEmpieza_(etiMedCr_ + ': volver a listar Drive porque el archivo del índice ya no está'); // §PF630
      ent = _cruceMetaListarIndiceDrive_(nombreClan, nombre);
      _medidorTermina_(etiMedCr_ + ': volver a listar Drive', tMedRl_, Object.keys(ent.ids).length + ' archivo(s)');
      _CRUCE_META_JSON_IDX[nombre] = ent;
      idArch = ent.ids[claveArch];
      var tMedAb2_ = idArch ? _medidorEmpieza_(etiMedCr_ + ': abrir el archivo en Drive (segundo intento)') : 0; // §PF630
      archivo = idArch ? _cruceMetaAbrirArchivo_(idArch) : null;
      if (idArch) _medidorTermina_(etiMedCr_ + ': abrir el archivo (segundo intento)', tMedAb2_, archivo ? 'abierto' : 'no existe o está en la papelera');
    }
    var res = null;
    if (archivo) {
      var _medTJ = Date.now();
      var tMedLe_ = _medidorEmpieza_(etiMedCr_ + ': leer el contenido (getBlob y texto)'); // §PF630
      var txtMedCr_ = archivo.getBlob().getDataAsString('UTF-8');
      _medidorTermina_(etiMedCr_ + ': leer el contenido', tMedLe_, txtMedCr_.length + ' caracteres');
      var tMedPa_ = _medidorEmpieza_(etiMedCr_ + ': interpretar el JSON'); // §PF630
      var obj = JSON.parse(txtMedCr_);
      _medidorTermina_(etiMedCr_ + ': interpretar el JSON', tMedPa_);
      txtMedCr_ = null;
      Logger.log('[TorneosMed] JSON de Drive abierto para cruce de meta (' + nombre + ', periodo ' + pIdx + ') en ' + (Date.now() - _medTJ) + 'ms');
      var miTag = String((obj.clan && obj.clan.tag) || obj.tag || '').toUpperCase();
      var logs = obj.periodLogs || [];
      for (var l = 0; l < logs.length && res === null; l++) {
        var pl = Number(logs[l].periodIndex);
        if (pl !== pIdx && pl !== pIdx - 1) continue;
        var items = logs[l].items || [];
        for (var k = 0; k < items.length; k++) {
          if (!items[k] || !items[k].clan || String(items[k].clan.tag || '').toUpperCase() !== miTag) continue;
          if (pl === pIdx - 1 && items[k].progressEndOfDay !== undefined) res = Number(items[k].progressEndOfDay) >= META_GUERRA_PROGRESO;
          if (pl === pIdx     && items[k].progressStartOfDay !== undefined) res = Number(items[k].progressStartOfDay) >= META_GUERRA_PROGRESO;
          break;
        }
      }
    }
    _CRUCE_META_JSON_RES[claveRes] = res;
    return res;
  } catch (e) {
    Logger.log('[Control] JSON de Drive no disponible para cruce de meta (' + nombreClan + ', periodo ' + pIdx + '): ' + e.message);
    return null;
  }
}

/** PF144: lista Drive (carpeta currentriverrace del clan, con subcarpetas) y devuelve { t, fresco: true, ids: { 'T|S|P': idArchivo } }; lo deja también en la caché del script. */
function _cruceMetaListarIndiceDrive_(nombreClan, nombre) {
  var ids = {};
  var _medT = Date.now(), _medN = 0; // 17-oct-2026 (PF091): medición del listado de Drive (solo Logger.log); [→ Contexto_Base_Web.md §PF091]
  var tMedLi_ = _medidorEmpieza_('Control: listar la carpeta currentriverrace de "' + nombre + '" en Drive'); // §PF630
  var carpeta = _getSubcarpetaEndpoint_(_getCarpetaParaClan(nombreClan), 'currentriverrace');
  var it = _archivosConSubcarpetas_(carpeta); // PF074: incluye subcarpetas de temporada y semana
  while (it.hasNext()) {
    var f = it.next();
    _medN++;
    var m = /^T-(\d+)\s+S-(\d+)\s+P\.I-(\d+)(?:-[LMXJVSD])?\s.*- currentriverrace\.json$/i.exec(f.getName());
    if (m) ids[Number(m[1]) + '|' + Number(m[2]) + '|' + Number(m[3])] = f.getId();
  }
  Logger.log('[TorneosMed] listado Drive currentriverrace de "' + nombre + '": ' + _medN + ' archivo(s) en ' + (Date.now() - _medT) + 'ms');
  _medidorTermina_('Control: listar la carpeta currentriverrace de "' + nombre + '"', tMedLi_, _medN + ' archivo(s)'); // §PF630
  var ent = { t: Date.now(), fresco: true, ids: ids };
  try {
    CacheService.getScriptCache().put(_cruceMetaPrefijoCache_() + nombre, JSON.stringify({ t: ent.t, ids: ids }), CFG.CRUCE_META_IDX_TTL_SEG);
  } catch (eCache) {
    Logger.log('[TorneosMed] No se pudo guardar el índice de currentriverrace de "' + nombre + '" en la caché (se vuelve a listar la próxima vez): ' + eCache.message);
  }
  return ent;
}

/** PF264: prefijo de la clave de caché del índice de currentriverrace; lleva una versión (propiedad CRUCE_META_IDX_V) que _finalizarReenumeracion() sube para descartar los índices con la numeración vieja. */
function _cruceMetaPrefijoCache_() {
  var v = '0';
  try { v = PropertiesService.getScriptProperties().getProperty('CRUCE_META_IDX_V') || '0'; } catch (e) { /* sin propiedad: versión 0 */ }
  return 'CRUCE_META_IDX_' + v + '_';
}

/** PF144: índice guardado en la caché del script, o null si no hay (nunca guardado, vencido o evicto). Devuelve { t, fresco: false, ids }. */
/**
 * PF634 (3-dic-2026): memoria de «este archivo no existe en Drive». Sin ella, una clave que falta en el índice (p. ej. T39, semana 1, periodo 6 de GrupoXTerna™3 y Mini乂Ternas™) hacía volver a listar la carpeta (≈10 s por clan) cada vez que el índice cacheado pasaba de 5 min.
 * Solo se recuerda para periodos que ya no pueden aparecer: de otra temporada o anteriores al periodo anterior al actual; un archivo del periodo en curso o del inmediato sí puede crearse después y se sigue buscando como antes. Dura CFG.CRUCE_META_AUSENTE_TTL_SEG (6 h, el máximo de CacheService); un error de caché equivale a «no confirmada» (se lista como antes).
 */
function _cruceMetaAusenteEsAntigua_(temporada, pIdx) {
  try {
    var ctx = _getCtx();
    if (String(Number(temporada)) !== String(Number(ctx.temporada))) return true;
    return Number(pIdx) < Number(ctx.periodIndex) - 1;
  } catch (e) {
    return false;
  }
}
function _cruceMetaAusenteClave_(nombre, claveArch) {
  return 'CRUCE_META_AUS_' + (_cruceMetaPrefijoCache_().replace('CRUCE_META_IDX_', '')) + nombre + '|' + claveArch;
}
/**
 * §PF779 (19-dic-2026): la marca «este archivo no existe en Drive» (§PF634) ya no vive en CacheService sino en una propiedad del script (CRUCE_META_AUS: un JSON { clave: instante }).
 * El registro del 17-dic 10:05 p. m. (paso 4 de runGuerra) la encontró ausente en los dos clanes («sin marca en la caché», §PF704) y volvió a listar Drive: 128 s + 48 s de los 361 s
 * de la ejecución; el 8-dic ya había sido de 70,9 s. La caché del script se vacía sola (las copias de los CSV de respaldo la llenan cada hora) y no avisa; una propiedad no se vacía.
 * Una sola propiedad pequeña (se podan las vencidas y no pasa de ~8 KB). Al marcar se vuelve a leer la propiedad para no pisar lo que otra ejecución haya anotado en el medio.
 * Si la propiedad falla, se actúa como antes: se vuelve a listar.
 */
var _CRUCE_META_AUS_PROP_ = 'CRUCE_META_AUS';
var _CRUCE_META_AUS_MEMO_ = null;
function _cruceMetaAusenteLeerProp_() {
  var mapa = {};
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(_CRUCE_META_AUS_PROP_);
    if (raw) {
      var o = JSON.parse(raw);
      if (o && typeof o === 'object' && !Array.isArray(o)) mapa = o;
    }
  } catch (e) { mapa = {}; }
  return mapa;
}
function _cruceMetaAusenteVigente_(mapa, clave) {
  var t = Number(mapa[clave]);
  return isFinite(t) && t > 0 && (Date.now() - t) < CFG.CRUCE_META_AUSENTE_TTL_SEG * 1000;
}
function _cruceMetaAusenteConfirmada_(nombre, claveArch, temporada, pIdx) {
  try {
    if (!_cruceMetaAusenteEsAntigua_(temporada, pIdx)) return false;
    if (!_CRUCE_META_AUS_MEMO_) _CRUCE_META_AUS_MEMO_ = _cruceMetaAusenteLeerProp_();
    return _cruceMetaAusenteVigente_(_CRUCE_META_AUS_MEMO_, _cruceMetaAusenteClave_(nombre, claveArch));
  } catch (e) {
    return false;
  }
}
function _cruceMetaMarcarAusente_(nombre, claveArch, temporada, pIdx) {
  try {
    if (!_cruceMetaAusenteEsAntigua_(temporada, pIdx)) return;
    var mapa = _cruceMetaAusenteLeerProp_(); // lectura fresca: otra ejecución pudo anotar otra marca
    var ahora = Date.now();
    mapa[_cruceMetaAusenteClave_(nombre, claveArch)] = ahora;
    var claves = Object.keys(mapa);
    for (var i = 0; i < claves.length; i++) {
      if (!_cruceMetaAusenteVigente_(mapa, claves[i])) delete mapa[claves[i]];
    }
    var texto = JSON.stringify(mapa);
    if (texto.length > 8000) { // tope de la propiedad (9 KB): se conservan las más recientes
      var orden = Object.keys(mapa).sort(function (a, b) { return Number(mapa[b]) - Number(mapa[a]); });
      var recorte = {};
      for (var k = 0; k < orden.length && k < 80; k++) recorte[orden[k]] = mapa[orden[k]];
      mapa = recorte;
      texto = JSON.stringify(mapa);
    }
    PropertiesService.getScriptProperties().setProperty(_CRUCE_META_AUS_PROP_, texto);
    _CRUCE_META_AUS_MEMO_ = mapa;
  } catch (e) { /* sin propiedad: se vuelve a listar como antes */ }
}
/**
 * _cruceMetaAusenteEstadoTexto_(nombre, claveArch, temporada, pIdx) - §PF704 (8-dic-2026). SOLO LECTURA y solo para el registro: dice si la marca de «este archivo no existe en Drive»
 * (§PF634) está guardada, para que el aviso de re-listado explique por qué se listó otra vez. El 8-dic 7:06 a. m. el listado de «GQQPPJGR» tardó 70,9 s y el registro no decía
 * si la marca había faltado. §PF779: la marca está en una propiedad del script y no en la caché. Nunca cambia lo que decide _cruceMetaAusenteConfirmada_(); un error devuelve un texto y no corta nada. [→ Contexto_Base_Web.md §PF704]
 */
function _cruceMetaAusenteEstadoTexto_(nombre, claveArch, temporada, pIdx) {
  try {
    if (!_cruceMetaAusenteEsAntigua_(temporada, pIdx)) return 'periodo reciente, su ausencia no se recuerda porque el archivo todavía puede aparecer';
    if (!_CRUCE_META_AUS_MEMO_) _CRUCE_META_AUS_MEMO_ = _cruceMetaAusenteLeerProp_();
    return _cruceMetaAusenteVigente_(_CRUCE_META_AUS_MEMO_, _cruceMetaAusenteClave_(nombre, claveArch))
      ? 'marca guardada en la propiedad del script'
      : 'sin marca guardada (nunca se guardó o ya venció)';
  } catch (e) {
    return 'no se pudo consultar la marca';
  }
}
function _cruceMetaIndiceDesdeCache_(nombre) {
  try {
    var raw = CacheService.getScriptCache().get(_cruceMetaPrefijoCache_() + nombre);
    if (!raw) return null;
    var o = JSON.parse(raw);
    if (!o || !o.ids || !isFinite(Number(o.t))) return null;
    Logger.log('[TorneosMed] índice de currentriverrace de "' + nombre + '" tomado de la caché (' + Object.keys(o.ids).length + ' archivo(s), edad ' + Math.round((Date.now() - Number(o.t)) / 1000) + ' s), sin listar Drive');
    return { t: Number(o.t), fresco: false, ids: o.ids };
  } catch (e) {
    return null;
  }
}

/** PF144: abre un archivo por id; null si no existe o está en la papelera. */
function _cruceMetaAbrirArchivo_(id) {
  try {
    var f = DriveApp.getFileById(id);
    return f.isTrashed() ? null : f;
  } catch (e) {
    return null;
  }
}

/**
 * _esPeriodoDeColiseo_(temporada, pIdx) [→ Contexto_Base_Web.md §22B055]
 */
function _esPeriodoDeColiseo_(temporada, pIdx) {
  try {
    var t = Number(temporada);
    var p = Number(pIdx);
    if (!isFinite(t) || t < 1 || !isFinite(p) || p < 0) return false;
    var numSem = Number(_getSemanasDeTemporada(t)) || 0;
    if (numSem < 1) return false;
    return periodIdxToSectionIndex(p) === (numSem - 1);
  } catch (e) {
    Logger.log('[Control] No se pudo determinar si el periodo ' + pIdx + ' de la temporada ' + temporada + ' es coliseo: ' + e.message);
    return false;
  }
}

/**
 * _pIdxPuedeSerDiaOpcional_(pIdx) — PF599 punto 1 (30-nov-2026): solo el DOMINGO (pIdx % 7 === 6) puede ser un día opcional por meta cruzada.
 * Con 3435 puntos como máximo por día (3000 del puesto + 435 de defensas), jueves y viernes suman 6870 y la meta (META_GUERRA_PROGRESO, 10 000)
 * no se alcanza antes de cerrar el sábado. Es la única regla de «qué día puede ser opcional»: la usan _clanYaCruzoMetaEnPeriodo(), los días
 * opcionales de la web y de Noticias. [→ Contexto_Base_Web.md §PF599]
 */
function _pIdxPuedeSerDiaOpcional_(pIdx) {
  var p = Number(pIdx);
  return isFinite(p) && p >= 0 && (p % 7) === 6;
}

/**
 * _clanYaCruzoMetaEnPeriodo(nombreClan, periodIndex, temporada, permitirCache) [→ Contexto_Base_Web.md §22B056]
 */
function _clanYaCruzoMetaEnPeriodo(nombreClan, periodIndex, temporada, permitirCache) {
  try {
    // PF407 (tanda 3): se trabaja con el Tag; si llega un nombre (Guerra guarda solo el nombre hasta la tanda 7) se traduce una vez con el resolvedor.
    var buscado = _cruceMetaTagDe_(nombreClan);
    if (!_cruceMetaEsTagTerna_(buscado)) return false;
    // 04-nov-2026 (§PF355): las filas «Reconstruido» antiguas de Backup_Guerra.csv traen el Tag en el campo del nombre; _cruceMetaTagDe_ lo acepta tal cual (ya no hace falta traducirlo a nombre).
    var pIdx = Number(periodIndex);
    if (!buscado || !isFinite(pIdx)) return false;
    if (temporada !== undefined && temporada !== null && temporada !== '') {
      // CAMBIO (07-oct-2026, criterio unificado; reemplaza el límite al domingo del 06-oct): el jueves nunca es opcional… [→ Contexto_Base_Web.md §22B057]
      // PF599 (30-nov-2026): desde el 30-nov-2026 solo el domingo puede ser opcional (viernes y sábado tampoco: la meta no se cruza antes de cerrar el sábado). [→ Contexto_Base_Web.md §PF599]
      if (!_pIdxPuedeSerDiaOpcional_(pIdx)) return false;
      // TANDA 9 (21-sep-2026): semana de COLISEO (última de la temporada) -> nunca [→ Contexto_Base_Web.md §22B058]
      if (_esPeriodoDeColiseo_(temporada, pIdx)) return false;
      var claveMemo = _cruceNormTemporada_(temporada) + '|' + buscado + '|' + pIdx; // PF407: buscado es el Tag
      if (_CRUCE_META_RES_MEMO.hasOwnProperty(claveMemo)) return _CRUCE_META_RES_MEMO[claveMemo];
      var r = _cruceMetaDesdeGuerraLogs_(buscado, pIdx, temporada);
      if (r === null) r = _cruceMetaDesdeJsonDrive_(buscado, pIdx, temporada);
      if (r === null && permitirCache) r = _cruceMetaDesdeCacheApi_(buscado, pIdx);
      r = (r === true);
      _CRUCE_META_RES_MEMO[claveMemo] = r;
      return r;
    }
    return _cruceMetaDesdeCacheApi_(buscado, pIdx) === true;
  } catch (e) {
    Logger.log('[Control] No se pudo evaluar cruce de meta (' + nombreClan + ', periodo ' + periodIndex + '): ' + e.message);
  }
  return false;
}

/**
 * Fuente 3 (lógica original del 19-sep-2026, sin cambios): caché de [→ Contexto_Base_Web.md §22B059]
 */
function _cruceMetaDesdeCacheApi_(buscado, pIdx) { // PF407: buscado es el Tag sin '#'
  for (var i = 0; i < CFG.TERNA_TAGS.length; i++) {
    var clanTag  = CFG.TERNA_TAGS[i];
    if (String(clanTag).replace(/#/g, '').trim().toUpperCase() !== buscado) continue;
    var clanData = _getClanCache(clanTag);
    if (!clanData || !clanData.info) continue;
    var rr = clanData.riverrace;
    if (!rr || !rr.clan) return null;
    if (Number(rr.periodIndex) === pIdx) {
      // TANDA 9 (21-sep-2026): en coliseo clan.fame es fama acumulada de la
      // semana (100000+), no progreso de barco: nunca es "cruzó la meta".
      if (String(rr.periodType || '') === 'colosseum') return false;
      return Number(rr.clan.fame) >= META_GUERRA_PROGRESO;
    }
    var logs = rr.periodLogs || [];
    for (var l = 0; l < logs.length; l++) {
      if (Number(logs[l].periodIndex) !== pIdx) continue;
      var items = logs[l].items || [];
      for (var k = 0; k < items.length; k++) {
        if (items[k] && items[k].clan && items[k].clan.tag === clanTag) {
          return Number(items[k].progressStartOfDay) >= META_GUERRA_PROGRESO;
        }
      }
    }
    return false;
  }
  return null;
}

/**
 * _procesarFilasGuerraParaControl(data, ctx, aplicarCruceMeta, opciones) [→ Contexto_Base_Web.md §22B061]
 * `opciones` (opcional, tanda 13a, 17-nov-2026): { sinSumaEntreClanes: true } no suma entre clanes aunque CONTROL_SUMA_ENTRE_CLANES sea true; lo usa
 * _procesarFilasGuerraParaControlPorClan_(), que ya le pasa las filas de un solo clan. Sin `opciones` la función se comporta igual que antes.
 */
function _procesarFilasGuerraParaControl(data, ctx, aplicarCruceMeta, opciones) {
  // 19-sep-2026 (pedido del usuario -- webGuerraEnVivo tardaba 28-39 s): dentro [→ Contexto_Base_Web.md §22B062]
  if (_GUERRA_MEMO_ACTIVO) aplicarCruceMeta = false;
  if (aplicarCruceMeta) { _CRUCE_META_LOGS_MEMO = null; _CRUCE_META_RES_MEMO = {}; } // datos frescos de Guerra_Logs en cada corrida
  var _medP0 = Date.now(), _medCrN = 0, _medCrMs = 0, _medFilasOk = 0; // 17-oct-2026 (PF091): medición del cruce de meta por fila (solo Logger.log)
  var map = {};
  var fameByTagPeriod   = {};
  // boatAttacks es ACUMULADO para toda la semana de guerra (no se reinicia [→ Contexto_Base_Web.md §22B063]
  var barcosByTagPeriod = {};
  // NUEVO (3-oct-2026, 3.4): lo mismo pero separado por clan, para sumar entre clanes despues.
  // porClan[tag][sIdx] = { claves:{ clan: {pIdx: {fameUlt, fameMax, barcos, ataques, acum}} }, sinClan:bool }
  var porClan = {};

  for (var i = 0; i < data.length; i++) {
    var tempStr  = String(data[i][GC.TEMPORADA - 1] || '');
    if (String(ctx.temporada) !== tempStr) continue;

    var semana  = Number(data[i][GC.SEMANA - 1] || 1);
    var sIdx    = semana - 1;
    var pIdx    = Number(data[i][GC.PERIOD_IDX - 1] || 0);
    var tag     = String(data[i][GC.TAG - 1] || '').trim();
    var ataques = Number(data[i][GC.ATAQUES_HOY - 1]) || 0;
    // 31-oct-2026 (§PF304): estas lecturas eran por posición del orden viejo (21 columnas) y con el orden nuevo daban 0 filas de día de guerra; ahora usan GC.
    // FIX (28-sep-2026): AtaquesSemana es el contador ACUMULADO de la [→ Contexto_Base_Web.md §22B064]
    var ataquesAcum = Number(data[i][GC.ATAQUES_SEM - 1]) || 0;
    var fame    = Number(data[i][GC.FAME - 1]) || 0;
    var barcos  = Number(data[i][GC.BARCOS - 1]) || 0;
    // NUEVO (29-sep-2026, P1 de la pregunta 30 del consolidado): columna Origen (GC.ORIGEN, col. 20)
    // de la fila: 'Original' | 'Corregido' | 'Reconstruido'. Vacia o ausente (CSV viejo) = real.
    var esFilaReconstruida = _origenGuerraEs_(data[i][GC.ORIGEN - 1], 'Reconstruido');

    if (!tag || !esDiaGuerraIdx(pIdx)) continue;
    _medFilasOk++;

    var offDia = (pIdx % 7) - 3;

    if (!map[tag])       map[tag] = {};
    if (!map[tag][sIdx]) map[tag][sIdx] = {};
    var clave = 'dia_' + offDia;
    if (!map[tag][sIdx][clave]) {
      map[tag][sIdx][clave] = { ataques: ataques, ataquesAcum: ataquesAcum, fameAcum: fame, barcos: 0, puntaje: 0 };
      // 29-sep-2026 (P1): true solo mientras TODAS las filas de ese dia sean 'Reconstruido'. Solo lo lee [→ Contexto_Base_Web.md §22B065]
      if (esFilaReconstruida) map[tag][sIdx][clave].soloReconstruido = true;
    } else {
      if (!esFilaReconstruida) delete map[tag][sIdx][clave].soloReconstruido; // basta una fila real para que el dia sea real
      if (ataques > map[tag][sIdx][clave].ataques) map[tag][sIdx][clave].ataques = ataques;
      if (ataquesAcum > (map[tag][sIdx][clave].ataquesAcum || 0)) map[tag][sIdx][clave].ataquesAcum = ataquesAcum;
      if (fame    > map[tag][sIdx][clave].fameAcum) map[tag][sIdx][clave].fameAcum = fame;
    }
    var _medCruzo = false;
    // PF729: se consulta el cruce de CADA fila del domingo (antes se dejaba de consultar al marcar la primera), para saber qué parte del día se jugó en un clan que ya cruzó y cuál en uno que no. Memorizado por clan y periodo. [→ Contexto_Base_Web.md §PF729]
    if (aplicarCruceMeta && _pIdxPuedeSerDiaOpcional_(pIdx)) {
      var _medTc = Date.now();
      _medCruzo = _clanYaCruzoMetaEnPeriodo(String(data[i][GC.CLAN - 1] || ''), pIdx, tempStr, aplicarCruceMeta === true);
      _medCrMs += Date.now() - _medTc;
      _medCrN++;
    }
    if (_medCruzo) {
      map[tag][sIdx][clave].opcional = true;
    }
    if (!fameByTagPeriod[tag])   fameByTagPeriod[tag]   = {};
    if (!barcosByTagPeriod[tag]) barcosByTagPeriod[tag] = {};
    fameByTagPeriod[tag][pIdx]   = fame;
    // boatAttacks acumulado: nos quedamos con el mayor visto para ese periodIndex
    barcosByTagPeriod[tag][pIdx] = Math.max(barcosByTagPeriod[tag][pIdx] || 0, barcos);

    // NUEVO (3-oct-2026, 3.4): mismo dato, por clan. Dentro de un mismo clan y dia se conservan [→ Contexto_Base_Web.md §22B066]
    if (!porClan[tag])       porClan[tag] = {};
    if (!porClan[tag][sIdx]) porClan[tag][sIdx] = { claves: {}, sinClan: false };
    var claveClan = String(data[i][GC.CLAN - 1] || '').trim().toLowerCase();
    if (!claveClan) porClan[tag][sIdx].sinClan = true;
    var pcs = porClan[tag][sIdx].claves;
    if (!pcs[claveClan]) pcs[claveClan] = {};
    if (!porClan[tag][sIdx].nombres) porClan[tag][sIdx].nombres = {}; // PF729: nombre del clan tal como viene en la fila, para consultar su cruce de meta
    porClan[tag][sIdx].nombres[claveClan] = String(data[i][GC.CLAN - 1] || '');
    if (_medCruzo) { // PF729: este clan ya había cruzado la meta ese domingo
      if (!porClan[tag][sIdx].cruzo) porClan[tag][sIdx].cruzo = {};
      porClan[tag][sIdx].cruzo[claveClan + '|' + pIdx] = true;
    }
    var pce = pcs[claveClan][pIdx];
    if (!pce) {
      pcs[claveClan][pIdx] = { fameUlt: fame, fameMax: fame, barcos: barcos, ataques: ataques, acum: ataquesAcum };
    } else {
      pce.fameUlt = fame;
      if (fame > pce.fameMax) pce.fameMax = fame;
      if (barcos > pce.barcos) pce.barcos = barcos;
      if (ataques > pce.ataques) pce.ataques = ataques;
      if (ataquesAcum > pce.acum) pce.acum = ataquesAcum;
    }
  }

  // PF729 (9-dic-2026, dictado por la usuaria): el domingo es opcional para un jugador solo si SU clan ya había cruzado la meta. Su clan es el de su último día con filas antes del domingo
  // (jueves a sábado). Quien cambió de clan antes de que el suyo cruzara y está en uno que no cruzó, juega un domingo obligatorio, como todos ahí. Sin filas antes del domingo no hay clan de referencia
  // y se conserva la regla anterior (basta una fila del domingo en un clan que cruzó). Si el último día tiene filas en varios clanes, el domingo es opcional solo si todos cruzaron.
  if (aplicarCruceMeta) {
    for (var tagR in porClan) {
      for (var sR in porClan[tagR]) {
        var infoR = porClan[tagR][sR];
        var diaDomR = map[tagR] && map[tagR][sR] && map[tagR][sR].dia_3;
        if (!diaDomR || !diaDomR.opcional || !infoR.nombres) continue;
        var pDomR = Number(sR) * 7 + 6, refClanes = null;
        for (var prR = pDomR - 1; prR >= Number(sR) * 7 + 3 && !refClanes; prR--) {
          var clR = [];
          for (var ckR in infoR.claves) { if (infoR.claves[ckR][prR]) clR.push(ckR); }
          if (clR.length) refClanes = clR;
        }
        if (!refClanes) continue;
        var todosCruzaron = refClanes.every(function (ckR) {
          return _clanYaCruzoMetaEnPeriodo(infoR.nombres[ckR], pDomR, String(ctx.temporada), aplicarCruceMeta === true);
        });
        if (!todosCruzaron) { delete diaDomR.opcional; infoR.cruzo = {}; } // su clan no cruzó: domingo obligatorio, cuenta todo lo hecho
      }
    }
  }
  var _medBucle1 = Date.now() - _medP0;
  for (var tag in map) {
    for (var sIdx in map[tag]) {
      for (var d = 0; d < 4; d++) {
        var clave = 'dia_' + d;
        if (!map[tag][sIdx][clave]) continue;
        var pIdxHoy  = Number(sIdx) * 7 + 3 + d;
        var pIdxAyer = pIdxHoy - 1;

        var fameHoy  = (fameByTagPeriod[tag] && fameByTagPeriod[tag][pIdxHoy])  || 0;
        var fameAyer = (fameByTagPeriod[tag] && fameByTagPeriod[tag][pIdxAyer]) || 0;
        var deltaFame = fameHoy - fameAyer;
        map[tag][sIdx][clave].puntaje = Math.min(Math.max(deltaFame, 0), 900);

        // Barcos del día = acumulado de hoy - acumulado de ayer (mismo patrón que Fame). [→ Contexto_Base_Web.md §22B067]
        var barcosHoy  = (barcosByTagPeriod[tag] && barcosByTagPeriod[tag][pIdxHoy])  || 0;
        var barcosAyer = (barcosByTagPeriod[tag] && barcosByTagPeriod[tag][pIdxAyer]) || 0;
        var deltaBarcos = barcosHoy - barcosAyer;
        map[tag][sIdx][clave].barcos = Math.max(deltaBarcos, 0);
      }

      // NUEVO (3-oct-2026, 3.4): si esa semana el jugador tiene filas de 2 o mas clanes, se sobreescriben [→ Contexto_Base_Web.md §22B068]
      if (CONTROL_SUMA_ENTRE_CLANES && !(opciones && opciones.sinSumaEntreClanes)) _sumarEntreClanesSemanaControl_(map[tag][sIdx], porClan[tag] && porClan[tag][sIdx], Number(sIdx));
    }
  }

  if (aplicarCruceMeta) Logger.log('[TorneosMed] procesar: ' + data.length + ' fila(s), ' + _medFilasOk + ' de día de guerra; bucle 1 = ' + _medBucle1 + 'ms (cruce de meta: ' + _medCrN + ' llamada(s), ' + _medCrMs + 'ms); bucle 2 = ' + (Date.now() - _medP0 - _medBucle1) + 'ms');
  // PF700: cada día «Justificado» en la hoja Justificaciones queda opcional, solo ese día.
  return _juAplicarJustificados_(map, ctx.temporada, opciones && opciones.clanTag, !!aplicarCruceMeta);
}

/**
 * _sumarEntreClanesSemanaControl_(semMap, info, sIdx) [→ Contexto_Base_Web.md §22B069]
 */
function _sumarEntreClanesSemanaControl_(semMap, info, sIdx) {
  if (!semMap || !info || info.sinClan) return false;
  var claves = Object.keys(info.claves || {});
  if (claves.length < 2) return false;
  var ultFame = {}, ultAcum = {};
  claves.forEach(function (c) { ultFame[c] = 0; ultAcum[c] = 0; });
  for (var d = 0; d < 4; d++) {
    var pHoy = sIdx * 7 + 3 + d;
    var pAyer = pHoy - 1;
    var ataq = 0, acumTot = 0, fameTot = 0, punt = 0, barc = 0, ataqOpc = 0, puntOpc = 0; // PF729: ataqOpc y puntOpc = la parte jugada en clanes que ya cruzaron
    for (var k = 0; k < claves.length; k++) {
      var c = claves[k];
      var hoy = info.claves[c][pHoy];
      if (hoy) {
        var ayer = info.claves[c][pAyer];
        ultFame[c] = hoy.fameMax;
        ultAcum[c] = hoy.acum;
        ataq += hoy.ataques;
        var puntClan = Math.max(hoy.fameUlt - (ayer ? ayer.fameUlt : 0), 0);
        punt += puntClan;
        if (info.cruzo && info.cruzo[c + '|' + pHoy]) { ataqOpc += hoy.ataques; puntOpc += puntClan; } // PF729
        barc += Math.max(hoy.barcos - (ayer ? ayer.barcos : 0), 0);
      }
      fameTot += ultFame[c];
      acumTot += ultAcum[c];
    }
    var dd = semMap['dia_' + d];
    if (!dd) continue; // dia sin ninguna fila: sigue sin dato
    dd.ataques     = Math.min(ataq, 4);
    dd.ataquesAcum = acumTot;
    dd.fameAcum    = fameTot;
    dd.puntaje     = Math.min(punt, 900);
    dd.barcos      = barc;
    // PF729: en un día opcional, solo lo hecho en un clan que ya cruzó queda fuera de la cuenta; lo hecho en uno que no cruzó (ayuda a otro clan Terna) cuenta. Sin estos campos se usa el día entero.
    if (dd.opcional) { dd.ataquesOpc = Math.min(ataqOpc, 4); dd.puntajeOpc = Math.min(puntOpc, 900); }
  }
  return true;
}

/**
 * _opcAtaquesDia_(dd) y _opcPuntajeDia_(dd) -- §PF729.
 * Ataques y medallas de un día opcional que NO cuentan para los requisitos. Si el jugador jugó ese domingo en dos clanes, solo es lo hecho en el clan que ya había cruzado la meta (ahí el juego
 * ya no da medallas); lo hecho ayudando en un clan que aún no cruzaba cuenta. Un día «Justificado» (PF700) o sin el desglose por clan se descuenta entero, como antes.
 */
function _opcAtaquesDia_(dd) {
  if (!dd) return 0;
  var v = (dd.ataquesOpc !== undefined && (dd.justificado !== true || dd.justificadoCuenta === true)) ? dd.ataquesOpc : dd.ataques;
  return Math.min(4, Number(v) || 0);
}
function _opcPuntajeDia_(dd) {
  if (!dd) return 0;
  var v = (dd.puntajeOpc !== undefined && (dd.justificado !== true || dd.justificadoCuenta === true)) ? dd.puntajeOpc : dd.puntaje;
  return Number(v) || 0;
}

/**
 * _exentosDia_(dd) -- §PF730 (9-dic-2026, decisión de la usuaria: «vale un día completo»).
 * Ataques exonerados de un día opcional: 4, el día entero. Excepción: un domingo «Justificado» en el que lo hecho cuenta (`justificadoCuenta`, §PF696: el jugador atacó en un clan que no había cruzado la meta)
 * vale un día completo y nada más: lo que atacó cuenta como ataque real y solo se exonera lo que le faltó para los 4 (4 − hechos). Así el día suma siempre 4 y atacar ahí nunca cambia el resultado por ataques
 * (antes daba 4 exonerados más lo atacado). Las medallas siguen la misma proporción: el mínimo baja solo (4 − hechos) / 16 de semana (_factorMedallasPorExentos_()) y cuentan las medallas hechas.
 */
function _exentosDia_(dd) {
  if (!dd) return 0;
  if (dd.justificado !== true || dd.justificadoCuenta !== true) return 4;
  var contados = Math.max(0, Math.min(4, Number(dd.ataques) || 0) - _opcAtaquesDia_(dd));
  return Math.max(0, 4 - contados);
}

/**
 * _clanTagDeFilaGuerraControl_(fila, cacheNombre)
 * Tanda 13a (17-nov-2026). Tag del clan de una fila de Guerra o de Backup_Guerra.csv, con '#' y en mayúsculas ('' si no se puede saber).
 * Primero se usa GC.CLAN_TAG; si la fila es antigua y no lo trae, se traduce el nombre del clan con el resolvedor único
 * (_getClanTagByName), una sola vez por nombre (`cacheNombre`). Una fila «Reconstruido» antigua puede traer un Tag en el campo del nombre (§PF355): se acepta tal cual.
 */
function _clanTagDeFilaGuerraControl_(fila, cacheNombre) {
  var t = _normalizarClanTagCorreccion(fila[GC.CLAN_TAG - 1]);
  if (t) return t;
  var n = String(fila[GC.CLAN - 1] === undefined || fila[GC.CLAN - 1] === null ? '' : fila[GC.CLAN - 1]).trim();
  if (!n) return '';
  if (/^#[0-9A-Z]+$/i.test(n)) return _normalizarClanTagCorreccion(n);
  if (!Object.prototype.hasOwnProperty.call(cacheNombre, n)) {
    var r = '';
    try { r = _normalizarClanTagCorreccion(_getClanTagByName(n)); } catch (e) { r = ''; } // clan-por-nombre-ok: respaldo solo para filas antiguas sin Clan_Tag
    cacheNombre[n] = r;
  }
  return cacheNombre[n];
}

/**
 * _getFilasGuerraTemporadaParaControl_(ctx, temporadaReal)
 * Tanda 13a (17-nov-2026). Filas crudas de Guerra de la temporada de `ctx`, con las mismas fuentes que _getDatosGuerraParaControl(): la hoja Guerra si es la
 * temporada real y tiene filas; si no (temporada histórica, hoja vacía o error de lectura), Backup_Guerra.csv. Devuelve [] si no hay nada. Solo lee.
 */
function _getFilasGuerraTemporadaParaControl_(ctx, temporadaReal) {
  if (String(ctx.temporada) === String(temporadaReal)) {
    try {
      var sh = _getSs().getSheetByName(CFG.SHEETS.GUERRA);
      if (sh && sh.getLastRow() >= 2) {
        if (_GUERRA_MEMO_ACTIVO && _GUERRA_HOJA_MEMO) return _GUERRA_HOJA_MEMO;
        if (_C2_FILAS_GUERRA_ACTIVO_ && _C2_FILAS_GUERRA_ && _C2_FILAS_GUERRA_.length === sh.getLastRow() - 1) { // PF666: la misma hoja ya leída hace un momento en esta misma actualizarControl2()
          Logger.log('[Control_2] hoja Guerra por clan: se reusan las ' + _C2_FILAS_GUERRA_.length + ' fila(s) ya leídas (PF666).');
          return _C2_FILAS_GUERRA_;
        }
        return sh.getRange(2, 1, sh.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues();
      }
    } catch (eHoja) {
      Logger.log('[Control] Guerra no se pudo leer por clan, se usa Backup_Guerra.csv: ' + eHoja);
    }
  }
  try {
    var csv = _leerGuerraCsvAgrupado_();
    var clave = String(ctx.temporada);
    return Object.prototype.hasOwnProperty.call(csv.porTemporada, clave) ? csv.porTemporada[clave] : [];
  } catch (eCsv) {
    Logger.log('[Control] Backup_Guerra.csv no se pudo leer por clan: ' + eCsv);
    return [];
  }
}

/**
 * _procesarFilasGuerraParaControlPorClan_(data, ctx, clanActualPorTag)
 * Tanda 13a (17-nov-2026; Consolidado_Clanes_por_Tag.md, tanda 13, P7). Lo mismo que _procesarFilasGuerraParaControl() pero SEPARADO POR CLAN y sin sumar entre clanes:
 * devuelve { tag: { clanTag: { sIdx: { dia_0..dia_3 } } } }, con la misma forma de día que el mapa normal (ataques, puntaje, barcos...). Cada clan se calcula con
 * las filas de ese clan solamente, llamando al procesador normal con { sinSumaEntreClanes: true } y sin cruce de meta (Control_2 no lo usa). Es ADITIVO: el mapa
 * sumado de siempre no cambia y sigue siendo el que usan Control, Ascenso y la web.
 * Una fila sin clan identificable (ni Clan_Tag ni nombre que se traduzca) se atribuye al clan actual del jugador (`clanActualPorTag`: tag del jugador -> Tag de su clan,
 * del Directorio); si el jugador no está en ese mapa, la fila no entra. `data` y `ctx` son los del procesador normal.
 */
function _procesarFilasGuerraParaControlPorClan_(data, ctx, clanActualPorTag) {
  clanActualPorTag = clanActualPorTag || {};
  var cacheNombre = {};
  var grupos = {}; // clanTag -> filas de ese clan
  for (var i = 0; i < data.length; i++) {
    var fila = data[i];
    if (String(ctx.temporada) !== String(fila[GC.TEMPORADA - 1] || '')) continue;
    var tagJug = String(fila[GC.TAG - 1] || '').trim();
    if (!tagJug) continue;
    var clanTag = _clanTagDeFilaGuerraControl_(fila, cacheNombre);
    if (!clanTag) clanTag = clanActualPorTag[tagJug] || '';
    if (!clanTag) continue;
    if (!grupos[clanTag]) grupos[clanTag] = [];
    grupos[clanTag].push(fila);
  }
  var resultado = {};
  var clanes = Object.keys(grupos);
  for (var c = 0; c < clanes.length; c++) {
    var mapaClan = _procesarFilasGuerraParaControl(grupos[clanes[c]], ctx, false, { sinSumaEntreClanes: true, clanTag: clanes[c] });
    for (var tag in mapaClan) {
      if (!resultado[tag]) resultado[tag] = {};
      resultado[tag][clanes[c]] = mapaClan[tag];
    }
  }
  return resultado;
}

/**
 * _ascensoPuedeAdelantarse_(pendientes, ctxReal) -- §PF694.
 * true si lo único que falta terminar de la corrida es la semana de coliseo en curso y ya es domingo: quien hizo sus 4 ataques de ese día ya no puede cambiar su resultado.
 */
function _ascensoPuedeAdelantarse_(pendientes, ctxReal) {
  if (!pendientes || pendientes.length !== 1) return false;
  if (Number(pendientes[0].temporada) !== Number(ctxReal.temporada)) return false;
  if (Number(pendientes[0].semana) - 1 !== Number(ctxReal.sectionIndex)) return false;
  if (Number(ctxReal.periodIndex) !== Number(ctxReal.sectionIndex) * 7 + 6) return false; // domingo
  return _esPeriodoDeColiseo_(ctxReal.temporada, ctxReal.periodIndex);
}

/**
 * _getAscensoPorTag_(jugadores, ctxMostrado, filasCR) -- §PF694, §PF696.
 * Columna «Ascenso» de Control y Control_2: { Tag: 'Sí' | 'No' | 'Ya cambió' } con las reglas de Ascenso de Cambio de rango (las filas de CR_Lista, las mismas funciones que
 * _calcularPropuestasCambioRango()). `jugadores` son filas del Directorio (forma DC).
 * §PF696: se evalúa la temporada que la hoja está mostrando (`ctxMostrado`, el de updateControlSheet() o actualizarControl2(); sin él, la real) con la corrida de esa temporada
 * (`filasCR` = _getFilasCRParaTemporada_(); si no se pasa, se busca aquí). Si esa temporada no tiene corrida, con los criterios de la vigente. Además aplica el filtro de presencia de
 * Cambio de rango (_bloqueDescensoDesdeSemanasCompletas(): sin semanas reconstruidas sin actividad, anteriores a Fecha_ing o de cuando Historial_I/S dice que no estaba en Terna;
 * la suma exigida es la de TODAS las semanas de la corrida, §PF732). Quien no se puede evaluar todavía no sale en el mapa (celda vacía): semanas sin terminar (salvo _ascensoPuedeAdelantarse_()), sin ninguna semana
 * contada, Líder, sin corrida o requisitos incoherentes. Un error se registra y deja la columna vacía, sin detener la hoja.
 */
function _getAscensoPorTag_(jugadores, ctxMostrado, filasCR) {
  var resultado = {};
  try {
    var ctxReal = _getCtx();
    if (ctxReal.periodIndexSospechoso) return resultado;

    var temporadaMostrada = Number((ctxMostrado || ctxReal).temporada);
    var filas = filasCR || _getFilasCRParaTemporada_(temporadaMostrada);
    var filaAsc = filas.filaAsc;
    var filaDesc = filas.filaDesc;
    if (!filaAsc || !filaAsc.semanas.length) {
      Logger.log('[Ascenso] Sin corrida de Ascenso con semanas en CR_Lista para la temporada ' + temporadaMostrada + ': la columna queda vacía.');
      return resultado;
    }
    if (filaDesc && !_validarCoherenciaCRLista(filaAsc, filaDesc).ok) {
      Logger.log('[Ascenso] Requisitos incoherentes entre ' + filaAsc.idFila + ' y ' + filaDesc.idFila + ': la columna queda vacía.');
      return resultado;
    }

    var pendientes = _semanasPendientesCR(filaAsc.semanas, ctxReal);
    var adelanto = pendientes.length > 0 && _ascensoPuedeAdelantarse_(pendientes, ctxReal);
    if (pendientes.length && !adelanto) {
      Logger.log('[Ascenso] La corrida ' + filaAsc.idFila + ' (' + filas.origen + ') tiene ' + pendientes.length + ' semana(s) sin terminar: la columna queda vacía.');
      return resultado;
    }

    var guerraHoy = adelanto ? _getDatosGuerraParaControl(ctxReal, ctxReal.temporada) : null;
    var porTag = _getTrofeosYAtaquesSemanalesPorTag(filaAsc.semanas, ctxReal, true, true); // §PF696: el 4.º parámetro (true) trae el detalle de semanas completas para el filtro de presencia
    var ventanasHist = _ventanasHistorialParaDescensoCR_(); // §PF696: Historial_I/S, leído una vez

    // §PF696: como en Cambio de rango, a quien ya cambió de rango en la corrida no se lo evalúa. Con 'vigente-criterios' la corrida es de otra temporada y sus cambios no aplican.
    var cambiosCR = filas.origen === 'vigente-criterios' ? {} : _leerCambiosDeCorridaCR_(filaAsc.idFila);

    // §PF731 (10-dic-2026): con «Miembro activo» encendido y el roster de la familia dudoso (un clan sin roster o con un respaldo de más de 3 h), a quien el resultado le cambia
    // según sea o no miembro vigente se le deja la celda vacía, en vez de un «Sí» o «No» que puede ser falso. Ver _rosterFamiliaNoConfiableCR_() (26_Torneos_Core.gs).
    var rosterDudoso = filaAsc.miembroActivo.activo ? _rosterFamiliaNoConfiableCR_().mensaje : '';
    var sinDecidirPorRoster = 0;

    for (var i = 0; i < jugadores.length; i++) {
      var jug = jugadores[i];
      var tag = String(jug[DC.TAG - 1] || '').trim();
      if (tag && cambiosCR[cleanTag(tag)]) { resultado[tag] = 'Ya cambió'; continue; }
      var idxClan = CFG.TERNA_TAGS.indexOf(String(jug[DC.CLAN_TAG - 1] || '').trim()); // porClan sigue el orden de CFG.TERNA_TAGS
      var rolKey = String(jug[DC.RANGO - 1] || '').trim().toLowerCase().replace('í', 'i');
      if (!tag || idxClan < 0 || (rolKey !== 'miembro' && rolKey !== 'veterano' && rolKey !== 'colider')) continue;

      if (adelanto) {
        var semHoy = guerraHoy[tag] ? guerraHoy[tag][ctxReal.sectionIndex] : null;
        if (!_domingoYaResueltoCR_(semHoy)) continue; // todavía puede cambiar
      }

      // §PF696: filtro de presencia de Cambio de rango. Sin ninguna semana contada (no estaba, o es nuevo) no se evalúa.
      var fechaIngCelda = jug[DC.FECHA_ING - 1];
      var fechaIngreso = (fechaIngCelda instanceof Date && !isNaN(fechaIngCelda.getTime())) ? fechaIngCelda : null;
      var bloquePresencia = _bloqueDescensoDesdeSemanasCompletas((porTag[tag] || {}).semanasCompletas, fechaIngreso, tag, ventanasHist);
      if (!bloquePresencia) continue;

      var bloque = filaAsc.porClan[idxClan];
      var promedios = _promediosAscensoCompletosCR_(_getPromediosCRParaJugador(tag, filaAsc.semanas, ctxReal, porTag, bloquePresencia), bloquePresencia, filaAsc.semanas, String(jug[DC.CLAN_TAG - 1] || '').trim(), ctxReal); // §PF732: suma completa de la corrida
      var vigente = filaAsc.miembroActivo.activo ? _esMiembroVigenteEnClanesFamilia(tag) : false;
      var cumple = _cumpleRequisitoCR(bloque.minCR[rolKey], bloque.ataques[rolKey], filaAsc.barcos, filaAsc.miembroActivo, filaAsc.whatsapp,
        promedios, vigente, String(jug[DC.WSP_G - 1] || '').trim());
      if (rosterDudoso && cumple !== _cumpleRequisitoCR(bloque.minCR[rolKey], bloque.ataques[rolKey], filaAsc.barcos, filaAsc.miembroActivo, filaAsc.whatsapp,
        promedios, !vigente, String(jug[DC.WSP_G - 1] || '').trim())) { sinDecidirPorRoster++; continue; } // §PF731: depende del roster dudoso
      // Colíder del clan principal que ya es admin: Cambio de rango no le propone nada.
      if (cumple && rolKey === 'colider' && idxClan === 0 && _esAdminEnDirectorioCR(jug[DC.ADMIN - 1])) cumple = false;
      resultado[tag] = cumple ? 'Sí' : 'No';
    }
    if (sinDecidirPorRoster) Logger.log('[Ascenso] ' + sinDecidirPorRoster + ' celda(s) quedan vacías porque dependen de «Miembro activo»: ' + rosterDudoso);
  } catch (e) {
    Logger.log('[Ascenso] No se pudo calcular la columna Ascenso: ' + e.message);
    return {};
  }
  return resultado;
}

function _getAtaquesHoyCache() {
  var map = {};
  for (var i = 0; i < CFG.TERNA_TAGS.length; i++) {
    var clanData = _getClanCache(CFG.TERNA_TAGS[i]);
    if (!clanData || !clanData.riverrace || !clanData.riverrace.clan) continue;
    var parts = clanData.riverrace.clan.participants || [];
    for (var j = 0; j < parts.length; j++) {
      var tag = parts[j].tag;
      map[tag] = Math.max(map[tag] || 0, Number(parts[j].decksUsedToday) || 0);
    }
  }
  return map;
}

// FIX (03-ago-2026): reglas de formato condicional COMPARTIDAS entre Control [→ Contexto_Base_Web.md §22B076]

function _reglasCondFmtRango(rangoFijo, colRango) {
  return [
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colRango + '4="Líder"').setBackground(CFG.COLORES.LIDER_BG).setRanges([rangoFijo]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colRango + '4="Colíder"').setBackground(CFG.COLORES.COLIDER_BG).setRanges([rangoFijo]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colRango + '4="Veterano"').setBackground(CFG.COLORES.VETERANO_BG).setRanges([rangoFijo]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colRango + '4="Miembro"').setBackground(CFG.COLORES.MIEMBRO_BG).setRanges([rangoFijo]).build()
  ];
}

function _reglaCondFmtAscenso(rangoAscenso, colAscL) {
  return [
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + colAscL + '4="Sí"').setBackground(CFG.COLORES.ATAQUE_4).setRanges([rangoAscenso]).build()
  ];
}


/**
 * _buildMinGSwitchFormula(colClanL) [→ Contexto_Base_Web.md §22B077]
 */
function _buildMinGSwitchFormula(colClanL, temporada) {
  var byNombre = _getMinGClanMaps(temporada).byNombre; // §PF696: `temporada` opcional; sin ella, el Min_G de la corrida vigente, como siempre
  var partes = [];
  for (var nombre in byNombre) {
    if (!byNombre.hasOwnProperty(nombre)) continue;
    var nombreEscapado = String(nombre).replace(/"/g, '""');
    partes.push('"' + nombreEscapado + '",' + byNombre[nombre]);
  }
  if (partes.length === 0) return String(CFG.MIN_G_DEFAULT);
  return 'IFERROR(SWITCH($' + colClanL + '4,' + partes.join(',') + ',' + CFG.MIN_G_DEFAULT + '),' + CFG.MIN_G_DEFAULT + ')';
}

function _aplicarFmtCondicionalControl(sh, numJugadores, temporada) {
  if (numJugadores === 0) return;

  // FIX (03-ago-2026): 17->16 / 18->17 / col 7->6 / col 17->16 (se sacó "Jugador").
  var NUM_COLS_FIJAS  = 16;
  var COL_INICIO_GRID = 17;
  var colRango  = colLetter(6); // Rango en col 6
  var colClanL  = colLetter(5); // Clan en col 5 (usado por los VLOOKUP de Min_G)
  // §PF696: los colores de Ataques, Medallas y Barcos ya no son reglas condicionales; ver _estilosFilaGuerraCR_().

  var rules     = [];

  // Columna fija "Ascenso" (16, después de "Ataques pendientes"): resalta en
  // verde cuando el jugador ya cumple los requisitos ("Sí"). §PF709: va ANTES que los colores de rango para que el verde siga ganando en su celda.
  var colAscenso = sh.getRange(4, 16, numJugadores, 1);
  var colAscL = colLetter(16);
  rules = rules.concat(_reglaCondFmtAscenso(colAscenso, colAscL));

  rules = rules.concat(_reglasCondFmtRango(sh.getRange(4, 1, numJugadores, NUM_COLS_FIJAS), colRango)); // §PF709 (9-dic-2026, pedido de la usuaria): color de rango de A a P (todas las columnas fijas); antes, §PF696, solo N°, Tag y Nombre

  // --- PUNTAJE ACUMULADO (se mantienen las reglas, aunque las columnas estén ocultas) --- [→ Contexto_Base_Web.md §22B080]
  for (var sem = 0; sem < 5; sem++) {
    var colAcum    = COL_INICIO_GRID + 54 + sem * 5 + 4;
    var rangoAcum  = sh.getRange(4, colAcum, numJugadores, 1);
    var letrAcum   = colLetter(colAcum);
    var minGLookupAcum = 'IFERROR(VLOOKUP($' + colClanL + '4, INDIRECT("Clan!$C:$F"), 4, FALSE), 2000)';

    var formVerdeAcum = '=AND($' + letrAcum + '4<>"", $' + letrAcum + '4 >= ' + minGLookupAcum + ')';
    var formRojoAcum  = '=AND($' + letrAcum + '4<>"", $' + letrAcum + '4 < ' + minGLookupAcum + ')';
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formVerdeAcum).setBackground('#b7e1cd').setRanges([rangoAcum]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formRojoAcum).setBackground('#f4c7c3').setRanges([rangoAcum]).build());
  }

  // "%" de Puntaje (Prom / Min_G de la semana actual): mismo estilo "cumple" [→ Contexto_Base_Web.md §22B081]
  var colPuntPct   = COL_INICIO_GRID + 53;
  var rangoPuntPct = sh.getRange(4, colPuntPct, numJugadores, 1);
  var letrPuntPct  = colLetter(colPuntPct);
  rules = rules.concat(_reglaCondFmtPuntajePct(rangoPuntPct, letrPuntPct));
  var colAtaPctFmt = COL_INICIO_GRID + CONTROL_OFF_.ATA_PCT; // §PF696: el «%» de ataques, igual que el de medallas
  rules = rules.concat(_reglaCondFmtPuntajePct(sh.getRange(4, colAtaPctFmt, numJugadores, 1), colLetter(colAtaPctFmt)));

  _tryCondFmt(sh, rules);

  // Ocultar la categoría completa de "Puntaje acumulado" (25 columnas: 5
  // semanas x [J,V,S,D,T]).
  sh.hideColumns(COL_INICIO_GRID + 54, 25);

  // Borde gris grueso a la izquierda donde inicia cada supercategoría y cada
  // bloque de columnas agregadas de temporada (Total/%/Prom).
  var totalFilas = 3 + numJugadores; // encabezados (1-3) + filas de datos
  var inicios = [
    COL_INICIO_GRID + 25,      // Ataques: Total (agregada de temporada)
    COL_INICIO_GRID + 27,      // Puntaje (categoría)
    COL_INICIO_GRID + 27 + 25, // Puntaje: Prom (agregada de temporada)
    COL_INICIO_GRID + 54,      // Puntaje acumulado (categoría)
    COL_INICIO_GRID + 79,      // Barcos (categoría)
    COL_INICIO_GRID + 79 + 25  // Barcos: Total (agregada de temporada)
  ];
  for (var b = 0; b < inicios.length; b++) {
    var rangoBorde = sh.getRange(1, inicios[b], totalFilas, 1);
    rangoBorde.setBorder(null, true, null, null, null, null,
      CFG.COLORES.BORDE_GRIS, SpreadsheetApp.BorderStyle.SOLID_THICK);
  }
}

// DÍA OPCIONAL POR CRUCE DE META EN CONTROL (§PF599: el 0 de un clan que ya cruzó no se pinta de rojo)

/**
 * _controlExencionCruceFormulas_(tagsPorSemana, letraClanTag, colInicioGrid) -- §PF599 punto 3 (30-nov-2026). Función pura.
 * `tagsPorSemana` tiene 5 posiciones (semanas 1 a 5); cada una es el arreglo de Tags de los clanes que ya habían cruzado la meta al empezar el domingo de esa semana ([] si ninguno).
 * Por la confirmación del §PF599 punto 1 la meta no se cruza antes del cierre del sábado, así que el único día que puede ser opcional es el domingo (cuarta columna de cada semana de Ataques).
 * Devuelve [{ sem, col, formula }]: la fórmula pinta la celda solo si tiene un 0 y el Tag de su fila (columna Clan_Tag) es uno de esos clanes; el clan se compara por Tag, nunca por nombre.
 */
function _controlExencionCruceFormulas_(tagsPorSemana, letraClanTag, colInicioGrid) {
  var res = [];
  for (var sem = 0; sem < 5; sem++) {
    var tags = (tagsPorSemana && tagsPorSemana[sem]) || [];
    var validos = [];
    for (var i = 0; i < tags.length; i++) {
      var t = String(tags[i] || '').trim().toUpperCase();
      if (/^#[0-9A-Z]+$/.test(t) && validos.indexOf(t) < 0) validos.push(t); // solo Tags bien formados: el valor entra en una fórmula
    }
    if (!validos.length) continue;
    var col = colInicioGrid + sem * 5 + 3; // domingo
    var letr = colLetter(col);
    var cond = validos.map(function (t) { return '$' + letraClanTag + '4="' + t + '"'; }).join(',');
    res.push({ sem: sem, col: col, formula: '=AND($' + letr + '4<>"", $' + letr + '4=0, OR(' + cond + '))' });
  }
  return res;
}

/**
 * _aplicarExencionCruceControl_(sh, ctx, numFilas) -- §PF599 punto 3 (30-nov-2026).
 * Si un clan ya cruzó la meta al empezar el domingo, atacar ese día no hacía falta: su 0 en Ataques sale en gris (CFG.COLORES.ATAQUE_OPC) y no con el rojo de ATAQUE_0.
 * Se pone un conjunto pequeño de reglas ANTES de las demás (la primera regla que cumple manda). Corre en cada actualización, aunque el formato pesado se salte, porque el cruce
 * cambia con los datos: quita las reglas de una corrida anterior (las que usan la columna Clan_Tag con `$X4="#TAG"`) y solo reescribe si cambiaron. Un error aquí se registra y no detiene la hoja.
 */
function _aplicarExencionCruceControl_(sh, ctx, numFilas) {
  try {
    if (!sh || !ctx || numFilas < 1) return;
    var COL_INICIO_GRID = 17;
    var letraTag = colLetter(CONTROL_COL_CLAN_TAG);
    var tagsPorSemana = [];
    for (var sem = 0; sem < 5; sem++) {
      var tags = [];
      var pIdxDom = sem * 7 + 3 + 3; // periodIndex del domingo de la semana sem+1
      if (pIdxDom <= ctx.periodIndex) {
        for (var t = 0; t < CFG.TERNA_TAGS.length; t++) {
          if (_clanYaCruzoMetaEnPeriodo(CFG.TERNA_TAGS[t], pIdxDom, ctx.temporada, true)) tags.push(CFG.TERNA_TAGS[t]);
        }
      }
      tagsPorSemana.push(tags);
    }
    var deseadas = _controlExencionCruceFormulas_(tagsPorSemana, letraTag, COL_INICIO_GRID);
    var marca = '$' + letraTag + '4="';
    var actuales = sh.getConditionalFormatRules();
    var base = [], firmasActuales = [];
    for (var i = 0; i < actuales.length; i++) {
      var cond = actuales[i].getBooleanCondition();
      var vals = cond ? cond.getCriteriaValues() : null;
      if (vals && vals.length && String(vals[0]).indexOf(marca) >= 0) {
        firmasActuales.push(String(vals[0]) + '|' + actuales[i].getRanges()[0].getA1Notation());
      } else {
        base.push(actuales[i]);
      }
    }
    var reglas = [], firmasNuevas = [];
    for (var d = 0; d < deseadas.length; d++) {
      var rango = sh.getRange(4, deseadas[d].col, numFilas, 1);
      reglas.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(deseadas[d].formula).setBackground(CFG.COLORES.ATAQUE_OPC).setRanges([rango]).build());
      firmasNuevas.push(deseadas[d].formula + '|' + rango.getA1Notation());
    }
    if (firmasActuales.length === firmasNuevas.length && firmasActuales.join('\n') === firmasNuevas.join('\n')) {
      Logger.log('[Control] Días opcionales por cruce de meta: sin cambios (' + firmasNuevas.length + ' regla(s)).');
      return;
    }
    sh.setConditionalFormatRules(reglas.concat(base));
    Logger.log('[Control] Días opcionales por cruce de meta: ' + firmasNuevas.length + ' regla(s) (antes ' + firmasActuales.length + '); el 0 de ese domingo sale gris, no rojo.');
  } catch (e) {
    Logger.log('[Control] No se pudo aplicar la exención por cruce de meta: ' + e.message);
  }
}

// CALENDARIO [→ Contexto_Base_Web.md §22B082]

/**
 * _leerNotasCalendario2PorSemana(temporada) [→ Contexto_Base_Web.md §22B083]
 */
function _leerNotasCalendario2PorSemana(temporada) {
  var mapa = {};
  var ss = _getSs();
  var shCal2 = ss.getSheetByName(CFG.SHEETS.CALENDARIO2);
  if (!shCal2) return mapa;

  var lastRow = shCal2.getLastRow();
  if (lastRow < 2) return mapa;

  var data = shCal2.getRange(2, 1, lastRow - 1, 6).getValues();
  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    var temp = Number(r[2]) || 0;
    if (temp !== temporada) continue;

    var sem = Number(r[3]) || 0;
    var diaLetra = String(r[4] || '').trim().toUpperCase();
    var nota = String(r[5] || '').trim();
    if (!sem || !diaLetra || !nota) continue;

    if (!mapa[sem]) mapa[sem] = {};
    mapa[sem][diaLetra] = nota;
  }
  return mapa;
}

// Corresponde a la columna agregada "%" de Puntaje (Prom / Min_G).
function _reglaCondFmtPuntajePct(rangoPct, letr) {
  return [
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND($' + letr + '4<>"", $' + letr + '4>=1)')
      .setBackground(CFG.COLORES.CUMPLE_MING_BG)
      .setFontColor(CFG.COLORES.CUMPLE_MING_FG)
      .setBold(true)
      .setRanges([rangoPct]).build()
  ];
}

/**
 * _maxBarcosHojas_(filaAsc) -- §PF696. Máximo de barcos con el que Control y Control_2 pintan de rojo, el mismo de Cambio de rango: el de la corrida; null si la corrida no pone tope (nada en rojo); 0 sin corrida (cualquier barco, como antes).
 */
function _maxBarcosHojas_(filaAsc) {
  if (!filaAsc) return 0;
  return filaAsc.barcos && filaAsc.barcos.activo ? Number(filaAsc.barcos.qty) || 0 : null;
}

/**
 * _domingoOpcionalJugador_(filas, pDom, cruzo) -- §PF729: la misma regla de _procesarFilasGuerraParaControl() para las rutas que no arman ese mapa.
 * `filas`: [{ pIdx, clan }] de UN jugador en una semana; `pDom`: periodIndex del domingo; `cruzo(clan)`: true si ese clan ya había cruzado la meta ese domingo.
 * El domingo es opcional si jugó ese día en un clan que ya cruzó y los clanes de su último día con filas antes del domingo también cruzaron (sin filas antes, basta lo primero).
 * Devuelve null si es obligatorio, o { clan: true } con los clanes del domingo que ya habían cruzado (solo lo hecho en ellos se descuenta).
 */
function _domingoOpcionalJugador_(filas, pDom, cruzo) {
  var cruzados = null, pRef = -1;
  (filas || []).forEach(function (f) {
    if (f.pIdx === pDom && cruzo(f.clan)) (cruzados = cruzados || {})[f.clan] = true; // clan-por-nombre-ok: solo agrupa las filas del domingo; el cruce lo decide cruzo()
    if (f.pIdx >= pDom - 3 && f.pIdx < pDom && f.pIdx > pRef) pRef = f.pIdx;
  });
  if (!cruzados) return null;
  var todos = (filas || []).every(function (f) { return f.pIdx !== pRef || cruzo(f.clan); });
  return todos ? cruzados : null;
}
