// ==============================================================================
// 30_Mensajes.gs
// Hoja Mensajes: generacion de contenido para difundir por categoria/clan.
// ==============================================================================

// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 28-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano: generarTodosMensajes()
//  Parte 2 — Funciones que no se corren a mano
//    - Datos de entrada de los mensajes (pendientes, sin celular, sin etiqueta, celular y préstamo por tag)
//    - Agrupar y ordenar por clan (agrupar, rango, sufijo de préstamo, clan que cruzó la meta)
//    - Hoja Mensajes: orden de categorías, plantillas, categoría nueva en Extra y formato condicional
//    - Datos de clan para el menú dinámico (los usa 43_Menu_Dinamico.gs)
// Dentro de cada tema, en el orden en que generarTodosMensajes() los llama. Al reordenar no se cambió el código de ninguna función.

// ----- Variables y constantes -----

// 30_Mensajes.gs [→ Contexto_Base_Web.md §30B001]

// Columnas de la hoja Mensajes (1-based)
var MC = {
  NUM:1, FECHA:2, TEMPORADA:3, SEMANA:4, DIA:5, PERIOD:6,
  N1:7, CATEGORIA:8, N2:9, SUBCATEGORIA:10, N3:11, CLAN:12, RANGO:13, TIPO:14, CONTENIDO:15,
  CLAN_TAG:16 // 6-nov-2026 (tanda 7, Clanes por Tag): va DESPUES de Contenido (la hoja ya existente no mueve ninguna columna); Contenido ya NO es la ultima columna
};

var MENSAJES_TOTAL_COLS = 16; // 15 -> 16 con Clan_Tag

// Nombre del clan "Chat General" para mensajes generales (todas las subcategorías generales)
var CLAN_CHAT_GENERAL = 'ᴳ乂ᵀ ⚜️ Familia Terna';

// 14-nov-2026 (pedido de la usuaria, §PF462): categoría del mensaje de las cuentas «fuera del clan» con ataques hoy (pendientes y completos). Va después de «Mensaje de Guerra» en CFG.MENSAJES_ORDEN_CATEGORIAS.
var CATEGORIA_GUERRA_FUERA_CLAN = 'Guerra fuera del clan';

// 28-nov-2026 (pedido de la usuaria, §PF588): categoría de los mensajes de guerra para el chat del clan DENTRO del juego: texto plano, solo nombre y ataques pendientes, en UN solo mensaje por clan (§PF589). Va después de «Guerra fuera del clan» en CFG.MENSAJES_ORDEN_CATEGORIAS. No reemplaza al «Mensaje de Guerra».
var CATEGORIA_GUERRA_JUEGO = 'Guerra en el juego';

// Categorías que no deben verse al copiar/enviar el chat (se ocultan [→ Contexto_Base_Web.md §30B002]
var CATEGORIAS_OCULTAS_MENSAJES = [];

// Categorías Estáticas (sincronizadas desde Google Docs directo a la hoja [→ Contexto_Base_Web.md §30B003]
var CATEGORIAS_ESTATICO_SOLO_MENU = [
  'bienvenida',
  'participantes calificados (torneo)', 'participantes calificados (sorteo)',
  'ganadores (torneo)', 'ganadores (sorteo)',
  'ascensos y descensos',
  // 29-oct-2026 (pedido de la usuaria): estas tres solo van en el menú, no se crean en la hoja Mensajes.
  'no calificados (sorteo)', 'no calificados (torneo)', 'cambio de rango'
];

// Anclas de posición para _agregarCategoriaAExtra(): en vez de agregar [→ Contexto_Base_Web.md §30B004]
var CATEGORIAS_ANCLA_EXTRA = {
  'ascensos y descensos': [
    'ganadores (sorteo)', 'ganadores (torneo)',
    'participantes calificados (sorteo)', 'participantes calificados (torneo)',
    'sorteos', 'torneos'
  ]
};

/**
 * META_GUERRA_PROGRESO [→ Contexto_Base_Web.md §30B005]
 */
var META_GUERRA_PROGRESO = 10000;

// ----- Parte 1: funciones que se corren a mano -----

/**
 * _asegurarColumnaClanTagMensajes_(sh)
 * 6-nov-2026 (tanda 7, Clanes por Tag); §PF419. Idempotente: garantiza que Mensajes tenga la columna MC.CLAN_TAG
 * (16, despues de Contenido) y su encabezado «Clan_Tag». No toca ninguna otra columna. Mensajes se
 * reescribe entera en cada corrida de generarTodosMensajes(), asi que las filas se llenan solas.
 */
function _asegurarColumnaClanTagMensajes_(sh) {
  if (!sh) return;
  if (sh.getMaxColumns() < MC.CLAN_TAG) {
    sh.insertColumnsAfter(sh.getMaxColumns(), MC.CLAN_TAG - sh.getMaxColumns());
  }
  var celda = sh.getRange(1, MC.CLAN_TAG);
  if (String(celda.getValue()) === 'Clan_Tag') return;
  celda.setValue('Clan_Tag');
  applyHeaderStyle(sh, MC.CLAN_TAG);
}

function generarTodosMensajes() {
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.MENSAJES);
  if (!sh) { Logger.log('[Mensajes] Hoja no encontrada'); return; }
  _asegurarColumnaClanTagMensajes_(sh); // 6-nov-2026 (tanda 7, Clanes por Tag)

  var ctx = _getCtx();
  var now = new Date();

  // FASE 8, punto 2 (07-sep-2026, pedido usuario): fecha y hora de [→ Contexto_Base_Web.md §30B009]
  var horaGeneracionMsj = _horaLimaMensaje12h(now);

  // Leer orden de clanes desde hoja Clan (para respetar orden de filas)
  var clanOrden = _getOrdenClanHoja(ss);
  // NOTA: ya no se lee aquí "nombresClanTerna" (_getNombresClanesOrdenados) — [→ Contexto_Base_Web.md §30B010]

  var tMedMsjLect_ = _medidorEmpieza_('[Mensajes] generarTodosMensajes: lecturas (pendientes, sin celular, sin etiqueta, celular y préstamo por Tag)'); // §PF682: el 7-dic 3:31 a. m. pasaron 4 min sin una línea tras «Etiqueta de miembro»
  var pendientes  = _obtenerDatosPendientes(ss);
  var sinCelular  = _obtenerDatosSinCelular(ss);
  var conUsuarioWsp = _obtenerDatosConUsuarioWsp_(ss); // §PF701
  var sinEtiqueta = _obtenerDatosSinEtiqueta(ss);
  var celularPorTag   = _obtenerCelularPorTag(ss);
  var prestamoPorTag  = _obtenerPrestamoPorTag(ss);
  _medidorTermina_('[Mensajes] generarTodosMensajes: lecturas', tMedMsjLect_, pendientes.length + ' pendiente(s)');

  // Construir bloques de mensajes en orden de Categorías (hoja Extra) [→ Contexto_Base_Web.md §30B011]
  var bloques = []; // cada bloque: { categoria, subcategoria, clan, contenido }

  // "INFORMACIÓN SOBRE EL CLAN" YA NO se genera aquí (19/08/2026, pedido del [→ Contexto_Base_Web.md §30B012]

  // 1. DEFENSAS DE BARCOS: ELIMINADA (11/08/2026, pedido del usuario). [→ Contexto_Base_Web.md §30B013]

  // 14-nov-2026 (pedido de la usuaria, §PF462): los cupos por clan se calculan una sola vez y los usan el Mensaje de Guerra y el mensaje de cuentas fuera del clan. Fuera de un día de guerra no se calculan.
  var tMedCupos_ = _medidorEmpieza_('[Mensajes] generarTodosMensajes: cupos y puestos de medallas (día de guerra: ' + (ctx.esDiaGuerra ? 'sí' : 'no') + ')'); // §PF682
  var cuposPorClan = ctx.esDiaGuerra ? _resumenCuposGuerraPorClan_(ctx, pendientes) : {}; // 30-nov-2026 (PF594): `pendientes` concilia el resumen con las listas del mismo mensaje
  // 20-nov-2026 (pedido de la usuaria, §PF532): puesto de cada clan en medallas del día entre los clanes de su carrera; se calcula una vez y lo usan el mensaje de cada clan y el Chat General. Si no se puede calcular, los mensajes salen sin esa parte.
  var puestosPorClan = ctx.esDiaGuerra ? _puestoMedallasDiaPorClan_(ctx) : {};
  _medidorTermina_('[Mensajes] generarTodosMensajes: cupos y puestos', tMedCupos_);
  _medidorMarca_('[Mensajes] generarTodosMensajes: empieza el armado de bloques'); // §PF682

  // 2. MENSAJE DE GUERRA (solo días de guerra)
  if (ctx.esDiaGuerra && pendientes.length > 0) {
    var clanesPend = _agruparPorClanOrdenado(pendientes, clanOrden);
    var nombresDia = { L:'LUNES', M:'MARTES', X:'MIÉRCOLES', J:'JUEVES', V:'VIERNES', S:'SÁBADO', D:'DOMINGO' };
    var nombreDia  = nombresDia[ctx.diaLetra] || '';
    var semNum = ctx.sectionIndex + 1;
    // 14-nov-2026 (pedido de la usuaria): cupos de cada clan para el resumen del inicio; si no se pueden calcular, los mensajes salen sin esa parte. [→ Contexto_Base_Web.md §PF455]
    // §PF462: los cupos se calculan antes del `if` (fuera de él, arriba) porque el mensaje de «fuera del clan» también los usa y debe salir aunque no haya pendientes.
    // 14-nov-2026 (pedido de la usuaria): hasta las 12:00 AM (Lima) del día de guerra la línea final recuerda ese plazo; pasada la medianoche (el mensaje puede generarse de madrugada, antes de que cambie el día de guerra) avisa que ya pasó la hora permitida y que hay más urgencia en completar los ataques. No se dice cuánto falta: la API no lo informa. [→ Contexto_Base_Web.md §PF457]
    var nivelUrgencia = _nivelUrgenciaGuerra_(now, ctx.diaLetra); // §PF460: 0 normal, 1 desde las 8 PM, 2 desde las 10 PM, 3 ya pasó la medianoche
    var pasoMedianoche = (nivelUrgencia === 3);

    // --- Fila por clan (Subcategoría = Particular) ---
    for (var ci2 = 0; ci2 < clanesPend.length; ci2++) {
      var clanName = clanesPend[ci2].clan;
      var miembros = clanesPend[ci2].lista;
      // NUEVO (pedido usuario): orden dentro de cada clan ahora es Faltantes [→ Contexto_Base_Web.md §30B014]
      miembros.sort(function(a, b) {
        if (b.faltantes !== a.faltantes) return b.faltantes - a.faltantes;
        var rA = _ordenRango(a.rango), rB = _ordenRango(b.rango);
        if (rA !== rB) return rA - rB;
        return String(a.nombre).localeCompare(String(b.nombre)); // §PF681: el nombre puede llegar como número si la hoja lo guarda así
      });
      var cruzoClanPart = _clanCruzoMetaPorTag(clanesPend[ci2].clanTag); // 22-nov-2026 (pedido de la usuaria, §PF558): un clan que ya cruzó la meta no recibe pedidos de ataque
      var msjClan = _negritaWsp_('⚔ GUERRA ' + nombreDia + ' — SEMANA ' + semNum + ' ⚔') + '\n';
      msjClan += '==============================\n';
      if (cruzoClanPart) {
        // §PF558: clan que ya cruzó: cabecera con el aviso de cruce, la invitación a apoyar a los otros clanes Terna y, sin urgencia, quiénes aún tienen ataques disponibles. Sin puesto en medallas, sin resumen de cupos y sin línea de plazo.
        msjClan += _negritaWsp_('🔥 ' + clanName) + '\n';
        msjClan += _textoClanCruzoMeta_();
        msjClan += '==============================\n';
        msjClan += _textoListaAtaquesDisponiblesClanCruzo_(miembros, celularPorTag, prestamoPorTag);
        msjClan += '🕒 Generado: ' + horaGeneracionMsj;
        bloques.push({ categoria: 'Mensaje de Guerra', subcategoria: 'Particular', clan: clanName, contenido: msjClan });
        continue;
      }
      msjClan += _negritaWsp_('🔥 ' + clanName + ' (' + miembros.length + ' pendientes)') + '\n';
      msjClan += _textoPuestoMedallasDia_(puestosPorClan[_pronosticoTagNorm_(clanesPend[ci2].clanTag)]); // §PF532: puesto en medallas del día (vacío si no hay dato)
      msjClan += '==============================\n';
      // 14-nov-2026 (pedido de la usuaria): resumen de cupos al inicio y, debajo, los pendientes agrupados en Reemplazables (4 ataques pendientes) y Reservadas (1 a 3). Sigue siendo un mensaje por clan. [→ Contexto_Base_Web.md §PF455]
      msjClan += _textoResumenCuposGuerra_(cuposPorClan[clanName], _textoLeyendaMarcasGuerra_(miembros, celularPorTag, prestamoPorTag)); // §PF460: la leyenda de (ω) y préstamo va en el resumen
      msjClan += _textoGruposPendientesGuerra_(miembros, celularPorTag, prestamoPorTag, cuposPorClan[clanName]);
      // NUEVO (19-sep-2026, punto 7): si el clan ya cruzó la meta de la [→ Contexto_Base_Web.md §30B015]
      msjClan += '\n'; // §PF460: línea en blanco antes de la línea final para que no quede pegada a la lista
      if (pasoMedianoche) { // 14-nov-2026 (§PF457): ya pasó la medianoche de Lima, pero el día de guerra aún no cambia
        msjClan += _textoPasoMedianocheGuerra_() + '\n';
      } else {
        msjClan += _textoPlazoGuerra_(nivelUrgencia, 'Tienen') + '\n'; // §PF460: el tono sube con la hora de Lima
      }
      msjClan += '🕒 Generado: ' + horaGeneracionMsj;
      bloques.push({ categoria: 'Mensaje de Guerra', subcategoria: 'Particular', clan: clanName, contenido: msjClan });
    }

    // --- «Guerra en el juego» (§PF588, 28-nov-2026; un solo mensaje por clan desde §PF589, 27-nov-2026, pedido de la usuaria): para pegar en el chat del clan dentro del juego. Solo nombre y ataques pendientes, sin formato de WhatsApp ni emojis, en UNA fila por clan. Un clan que ya cruzó la meta no recibe pedidos de ataque (§PF558): no genera fila. Es adicional: no cambia el «Mensaje de Guerra» ni se muestra en la web ni en el bot (igual que §PF462). ---
    for (var cjg = 0; cjg < clanesPend.length; cjg++) {
      if (_clanCruzoMetaPorTag(clanesPend[cjg].clanTag)) continue;
      var textoJuego = _textoGuerraJuego_(clanesPend[cjg].lista);
      if (textoJuego) bloques.push({ categoria: CATEGORIA_GUERRA_JUEGO, subcategoria: 'Particular', clan: clanesPend[cjg].clan, contenido: textoJuego });
    }

    // --- Fila general (Subcategoría = Chat General) ---
    var msjGral = _negritaWsp_('⚔ GUERRA ' + nombreDia + ' — SEMANA ' + semNum + ' ⚔') + '\n';
    // §PF558 (22-nov-2026, pedido de la usuaria): los jugadores de un clan que ya cruzó la meta no cuentan como «aún no completan»: no se les pide atacar.
    var pendientesSinCruzar = 0;
    for (var cp = 0; cp < clanesPend.length; cp++) {
      if (!_clanCruzoMetaPorTag(clanesPend[cp].clanTag)) pendientesSinCruzar += clanesPend[cp].lista.length;
    }
    if (pendientesSinCruzar > 0) {
      msjGral += _negritaWsp_('⚠ ' + pendientesSinCruzar + ' jugadores aún no completan sus ataques.') + '\n';
      msjGral += 'El detalle con nombres está en el mensaje de cada clan.\n';
    }
    // NUEVO (19-sep-2026, punto 7): cuenta cuántos de los clanes listados ya
    // cruzaron la meta, para decidir la línea final (ver más abajo).
    var clanesCruzaronMeta = 0;
    // 14-nov-2026 (pedido de la usuaria, §PF461): el Chat General se acorta a una línea de resumen por clan; los nombres, el resumen de cupos y la leyenda quedan solo en el mensaje de cada clan.
    for (var ci3 = 0; ci3 < clanesPend.length; ci3++) {
      var cn = clanesPend[ci3].clan;
      var ml = clanesPend[ci3].lista;
      var cnCruzoMeta = _clanCruzoMetaPorTag(clanesPend[ci3].clanTag); // PF407 (tanda 3)
      if (cnCruzoMeta) clanesCruzaronMeta++;
      msjGral += '==============================\n';
      if (cnCruzoMeta) {
        // §PF558: clan que ya cruzó: sin cantidad de pendientes, sin puesto en medallas y sin línea de reemplazables o reservadas; solo el aviso de cruce y la invitación a apoyar a los otros clanes Terna.
        msjGral += _negritaWsp_('🔥 ' + cn) + '\n';
        msjGral += _textoClanCruzoMeta_(); // 22-nov-2026: sin línea «====» entre el nombre y el aviso; la separadora ya la puso el clan anterior o el inicio
        continue;
      }
      msjGral += _negritaWsp_('🔥 ' + cn + ' (' + ml.length + ' pendientes)') + '\n';
      msjGral += _textoPuestoMedallasDia_(puestosPorClan[_pronosticoTagNorm_(clanesPend[ci3].clanTag)]); // §PF532
      msjGral += '==============================\n';
      msjGral += _textoLineaClanChatGeneral_(ml);
    }
    // Línea final: si NINGÚN clan listado cruzó la meta, queda exactamente [→ Contexto_Base_Web.md §30B016]
    msjGral += '\n'; // §PF460: línea en blanco antes de la línea final
    if (clanesCruzaronMeta === clanesPend.length) {
      msjGral += '🏆 Todos los clanes de este mensaje ya cruzaron la meta: pueden reclamar su cofre y son bienvenidos a apoyar en la guerra de los otros clanes Terna.\n'; // §PF558: ya no se habla de «atacar hoy es opcional»
    } else if (pasoMedianoche) { // 14-nov-2026 (§PF457): pasada la medianoche no se afirma plazo ni expulsiones: no hay hora exacta de cierre
      msjGral += _textoPasoMedianocheGuerra_() + '\n';
    } else if (clanesCruzaronMeta === 0) {
      msjGral += _textoPlazoGuerra_(nivelUrgencia, 'Tienen') + '\nDespués del cierre, se aplicarán expulsiones sin excepción.\n';
    } else {
      msjGral += _textoPlazoGuerra_(nivelUrgencia, 'Los clanes sin 🏆 tienen') + '\nDespués del cierre, se aplicarán expulsiones sin excepción (salvo en los clanes que ya cruzaron la meta).\n';
    }
    msjGral += '🕒 Generado: ' + horaGeneracionMsj;
    bloques.push({ categoria: 'Mensaje de Guerra', subcategoria: 'Chat General', clan: CLAN_CHAT_GENERAL, contenido: msjGral });
  }

  // 2b. GUERRA FUERA DEL CLAN (solo días de guerra; 14-nov-2026, pedido de la usuaria, §PF462): cuentas que atacaron hoy en un clan en el que ya no figuran como activas (usan cupo del clan), separadas en
  // «con ataques pendientes» y «con ataques completos». Un mensaje por clan que tenga alguna (Particular) y uno para el Chat General con todos los clanes. Categoría propia: la web y el bot dejan una sola opción por clan
  // en «Mensaje de Guerra» (_obtenerOpcionesClanCategoria()), así que un segundo mensaje del mismo clan en esa categoría se perdería. Si no hay ninguna cuenta fuera del clan, no se genera nada.
  if (ctx.esDiaGuerra) {
    var fueraTodas = [];
    for (var nomClanF in cuposPorClan) {
      (cuposPorClan[nomClanF].fuera || []).forEach(function(cF) {
        fueraTodas.push({ clan: nomClanF, tag: cF.tag, nombre: cF.nombre, ataquesHoy: cF.ataquesHoy, tieneWsp: cF.tieneWsp, motivo: cF.motivo, clanActual: cF.clanActual });
      });
    }
    if (fueraTodas.length > 0) {
      var clanesFuera = _agruparPorClanOrdenado(fueraTodas, clanOrden);
      var nombreDiaF = ({ L:'LUNES', M:'MARTES', X:'MIÉRCOLES', J:'JUEVES', V:'VIERNES', S:'SÁBADO', D:'DOMINGO' })[ctx.diaLetra] || '';
      var cabeceraF = _negritaWsp_('⚔ GUERRA ' + nombreDiaF + ' — SEMANA ' + (ctx.sectionIndex + 1) + ' ⚔') + '\n';
      var leyendaF = _textoLeyendaFueraClanGuerra_(fueraTodas);
      for (var cf = 0; cf < clanesFuera.length; cf++) {
        var msjFuera = cabeceraF + '==============================\n';
        msjFuera += _negritaWsp_('👻 ' + clanesFuera[cf].clan + ' · fuera del clan (' + clanesFuera[cf].lista.length + ')') + '\n';
        msjFuera += '==============================\n';
        msjFuera += 'Atacaron hoy en este clan, pero ya no figuran como activas de él: usan cupo del clan.\n';
        msjFuera += _textoGruposFueraClanGuerra_(clanesFuera[cf].lista) + '\n'; // línea en blanco antes de la leyenda y de la hora, como en el Mensaje de Guerra
        msjFuera += _textoLeyendaFueraClanGuerra_(clanesFuera[cf].lista);
        msjFuera += '🕒 Generado: ' + horaGeneracionMsj;
        bloques.push({ categoria: CATEGORIA_GUERRA_FUERA_CLAN, subcategoria: 'Particular', clan: clanesFuera[cf].clan, contenido: msjFuera });
      }
      var msjFueraGral = cabeceraF + _negritaWsp_('👻 ' + fueraTodas.length + ' ' + (fueraTodas.length === 1 ? 'cuenta atacó' : 'cuentas atacaron') + ' hoy fuera de su clan.') + '\n';
      for (var cg = 0; cg < clanesFuera.length; cg++) {
        msjFueraGral += '==============================\n';
        msjFueraGral += _negritaWsp_('👻 ' + clanesFuera[cg].clan + ' (' + clanesFuera[cg].lista.length + ')') + '\n';
        msjFueraGral += '==============================\n';
        msjFueraGral += _textoGruposFueraClanGuerra_(clanesFuera[cg].lista);
      }
      msjFueraGral += '\n' + leyendaF + '🕒 Generado: ' + horaGeneracionMsj;
      bloques.push({ categoria: CATEGORIA_GUERRA_FUERA_CLAN, subcategoria: 'Chat General', clan: CLAN_CHAT_GENERAL, contenido: msjFueraGral });
    }
  }

  // 3. CELULAR (activos sin número ni usuario de WhatsApp; el texto pide solo el número) [→ Contexto_Base_Web.md §PF648]
  if (sinCelular.length > 0) {
    var clanesCel = _agruparPorClanOrdenado(sinCelular, clanOrden);
    var msjCelBase  = '⚠ AVISO IMPORTANTE ⚠\n' +
                      'Es obligatorio estar en el grupo oficial de la familia.\n' +
                      'Los siguientes miembros por favor dejen su número de WhatsApp por este chat:\n';

    // Por clan (Subcategoría = Particular)
    for (var ci4 = 0; ci4 < clanesCel.length; ci4++) {
      var clanName4 = clanesCel[ci4].clan;
      var miembros4 = clanesCel[ci4].lista.slice().sort(function(a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
      var msjClan4 = msjCelBase + '=== ' + clanName4 + ' ===\n';
      miembros4.forEach(function(p) { msjClan4 += '- ' + p.nombre + '\n'; });
      bloques.push({ categoria: 'Celular', subcategoria: 'Particular', clan: clanName4, contenido: msjClan4.trim() });
    }

    // General (Subcategoría = Chat General)
    var msjCelGral = msjCelBase;
    for (var ci5 = 0; ci5 < clanesCel.length; ci5++) {
      msjCelGral += '=== ' + clanesCel[ci5].clan + ' ===\n';
      clanesCel[ci5].lista.slice().sort(function(a, b) { return String(a.nombre).localeCompare(String(b.nombre)); })
        .forEach(function(p) { msjCelGral += '- ' + p.nombre + '\n'; });
    }
    bloques.push({ categoria: 'Celular', subcategoria: 'Chat General', clan: CLAN_CHAT_GENERAL, contenido: msjCelGral.trim() });
  }

  // 3b. CELULAR, lista de quienes tienen usuario de WhatsApp (§PF701, 9-dic-2026, pedido de la usuaria): un solo mensaje con todos los clanes Terna, agrupado por clan. Va con la subcategoría
  // «Terna» y no con «Chat General» porque el bot de WhatsApp muestra una sola opción por categoría y subcategoría, y «Chat General» ya la usa el aviso de quienes no han dejado número.
  // Solo nombres: ni el número ni el usuario salen en el mensaje.
  if (conUsuarioWsp.length > 0) {
    var clanesUsu = _agruparPorClanOrdenado(conUsuarioWsp, clanOrden);
    var msjUsu = '✅ MIEMBROS CON USUARIO DE WHATSAPP (' + conUsuarioWsp.length + ')\n' +
                 'Estos miembros ya dejaron su usuario de WhatsApp; se les puede agregar al grupo oficial.\n';
    for (var cu = 0; cu < clanesUsu.length; cu++) {
      var listaUsu = clanesUsu[cu].lista.slice().sort(function(a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
      msjUsu += '=== ' + clanesUsu[cu].clan + ' (' + listaUsu.length + ') ===\n';
      listaUsu.forEach(function(p) { msjUsu += '- ' + p.nombre + '\n'; });
    }
    bloques.push({ categoria: 'Celular', subcategoria: 'Terna', clan: CLAN_CHAT_GENERAL, contenido: msjUsu.trim() });
  }

  // 4. ETIQUETA DE MIEMBRO (activos con iniciales que no han puesto etiqueta)
  if (sinEtiqueta.length > 0) {
    var clanesEtiq = _agruparPorClanOrdenado(sinEtiqueta, clanOrden);
    var msjEtiqBase =
      '📢 COMUNICADO OFICIAL – FAMILIA DE CLANES TERNA\n\n' +
      'Con el fin de mantener el orden y la correcta identificación de los\n' +
      'miembros en guerra, donaciones y actividades del clan, se informa:\n\n' +
      '🔹 Es OBLIGATORIO colocar en la ETIQUETA de miembro del grupo de\n' +
      'WhatsApp el nombre con el que apareces en Clash Royale.\n' +
      '🔹 Esta medida aplica para todos los clanes, sin excepción.\n' +
      '🔹 El incumplimiento dificulta la organización interna del clan.\n\n' +
      '📌 ¿Cómo colocar tu etiqueta? (ver imagen de referencia)\n' +
      '1️⃣ Abre el grupo de WhatsApp\n' +
      '2️⃣ Toca ⋮ (3 puntos) → Info. del grupo\n' +
      '3️⃣ Toca tu nombre → Edita la etiqueta del miembro\n' +
      '4️⃣ Escribe tu nombre de Clash Royale y guarda ✅\n\n' +
      'Agradecemos tu colaboración y compromiso.\n' +
      'Atentamente, Líderes de los clanes Terna\n\n' +
      'Los siguientes miembros aún NO han colocado su etiqueta:\n';

    // Por clan (Subcategoría = Particular)
    for (var ci6 = 0; ci6 < clanesEtiq.length; ci6++) {
      var clanName6 = clanesEtiq[ci6].clan;
      var miembros6 = clanesEtiq[ci6].lista.slice().sort(function(a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
      var msjClan6 = msjEtiqBase + '=== ' + clanName6 + ' ===\n';
      miembros6.forEach(function(p) { msjClan6 += '- ' + p.nombre + '\n'; });
      bloques.push({ categoria: 'Etiqueta de miembro', subcategoria: 'Particular', clan: clanName6, contenido: msjClan6.trim() });
    }

    // General (Subcategoría = Chat General)
    var msjEtiqGral = msjEtiqBase;
    for (var ci7 = 0; ci7 < clanesEtiq.length; ci7++) {
      msjEtiqGral += '=== ' + clanesEtiq[ci7].clan + ' ===\n';
      clanesEtiq[ci7].lista.slice().sort(function(a, b) { return String(a.nombre).localeCompare(String(b.nombre)); })
        .forEach(function(p) { msjEtiqGral += '- ' + p.nombre + '\n'; });
    }
    bloques.push({ categoria: 'Etiqueta de miembro', subcategoria: 'Chat General', clan: CLAN_CHAT_GENERAL, contenido: msjEtiqGral.trim() });
  }

  // 5. PLANTILLAS ESTÁTICAS (contenido desde los Google Docs de la carpeta [→ Contexto_Base_Web.md §30B017]
  var categoriaOrdenPlant    = _getOrdenMensajesCategoria();
  var subcategoriaOrdenPlant = _getOrdenExtra(ss, 'subcategoria');
  var plantillasBloques = _getPlantillasParaMensajes(ss).filter(function(p) {
    if (p.categoria === 'Descripción') return false;
    // FIX (19/08/2026, pedido del usuario): Bienvenida/Participantes [→ Contexto_Base_Web.md §30B018]
    if (CATEGORIAS_ESTATICO_SOLO_MENU.indexOf(String(p.categoria || '').toLowerCase()) >= 0) return false;
    if (p.categoria === 'Día de guerra') return ctx.esDiaGuerra;
    if (p.categoria === 'Defensas de barcos') return !ctx.esDiaGuerra;
    return true;
  });
  plantillasBloques.sort(function(a, b) {
    var oCatA = categoriaOrdenPlant[a.categoria.toLowerCase()]; if (oCatA === undefined) oCatA = 9999;
    var oCatB = categoriaOrdenPlant[b.categoria.toLowerCase()]; if (oCatB === undefined) oCatB = 9999;
    if (oCatA !== oCatB) return oCatA - oCatB;
    var oSubA = subcategoriaOrdenPlant[a.subcategoria.toLowerCase()]; if (oSubA === undefined) oSubA = 9999;
    var oSubB = subcategoriaOrdenPlant[b.subcategoria.toLowerCase()]; if (oSubB === undefined) oSubB = 9999;
    if (oSubA !== oSubB) return oSubA - oSubB;
    var oClanA = clanOrden[a.clan.toLowerCase()]; if (oClanA === undefined) oClanA = 9999;
    var oClanB = clanOrden[b.clan.toLowerCase()]; if (oClanB === undefined) oClanB = 9999;
    return oClanA - oClanB;
  });
  for (var pj = 0; pj < plantillasBloques.length; pj++) {
    var pb = plantillasBloques[pj];
    var contenidoPlant = pb.contenido;
    // 5-nov-2026 (pedido de la usuaria, §PF380): el mensaje de entrenamiento (plantilla «Defensas de barcos», que sale
    // solo en días de entrenamiento) dice el día real según periodIndex («Hoy es Lunes de ENTRENAMIENTO ⚔», en vez de
    // «Estamos en días de ENTRENAMIENTO ⚔») y cierra con la fecha y hora de generación, igual que el mensaje de guerra.
    // El Google Doc no se toca: el reemplazo se hace aquí, sobre el texto leído. Si el Doc ya no trae esa frase, el
    // texto queda como está y solo se agrega la línea de generación.
    if (pb.categoria === 'Defensas de barcos' && !ctx.esDiaGuerra) {
      contenidoPlant = _textoMensajeEntrenamiento_(contenidoPlant, ctx, horaGeneracionMsj);
      // §PF671 (6-dic-2026): aquí no se agrega encabezado; el día ya va en «Hoy es <día> de ENTRENAMIENTO» (§PF380), por periodIndex.
    }
    // 3-dic-2026 (pedido de la usuaria, §PF642): en semana de coliseo la plantilla «Día de guerra» sale sin las líneas que nombran barcos (no hay barcos). El Google Doc no se toca.
    if (pb.categoria === 'Día de guerra') {
      contenidoPlant = _textoMensajeDiaGuerra_(contenidoPlant, ctx);
      if (!String(contenidoPlant).trim()) continue;
      contenidoPlant = _anteponerEncabezadoDiaMensaje_(contenidoPlant, true, ctx.diaLetra); // §PF671: «⚔️ DÍA DE GUERRA - DOMINGO», por periodIndex
    }
    bloques.push({
      categoria: pb.categoria, subcategoria: pb.subcategoria,
      clan: pb.clan, contenido: contenidoPlant, tipo: 'Estático'
    });
  }

  // Categorías dinámicas (Fase 9): categoriaOrdenPlant refleja el orden FIJO [→ Contexto_Base_Web.md §30B019]
  var categoriasNuevasVistas = {};
  for (var cbi = 0; cbi < bloques.length; cbi++) {
    var catBloque = String(bloques[cbi].categoria || '').trim();
    if (!catBloque) continue;
    var catBloqueLower = catBloque.toLowerCase();
    if (categoriaOrdenPlant[catBloqueLower] === undefined && !categoriasNuevasVistas[catBloqueLower]) {
      categoriasNuevasVistas[catBloqueLower] = true;
      categoriaOrdenPlant[catBloqueLower] = _agregarCategoriaAExtra(ss, catBloque);
    }
  }

  _medidorMarca_('[Mensajes] generarTodosMensajes: bloques armados (' + bloques.length + ')'); // §PF682
  // Orden final: TODAS las categorías (Dinámicas + Estáticas de Plantillas) [→ Contexto_Base_Web.md §30B020]
  bloques.sort(function(a, b) {
    var oCatA = categoriaOrdenPlant[String(a.categoria).toLowerCase()]; if (oCatA === undefined) oCatA = 9999;
    var oCatB = categoriaOrdenPlant[String(b.categoria).toLowerCase()]; if (oCatB === undefined) oCatB = 9999;
    if (oCatA !== oCatB) return oCatA - oCatB;

    var oSubA = subcategoriaOrdenPlant[String(a.subcategoria).toLowerCase()]; if (oSubA === undefined) oSubA = 9999;
    var oSubB = subcategoriaOrdenPlant[String(b.subcategoria).toLowerCase()]; if (oSubB === undefined) oSubB = 9999;
    if (oSubA !== oSubB) return oSubA - oSubB;

    var oClanA = clanOrden[String(a.clan).toLowerCase()]; if (oClanA === undefined) oClanA = 9999;
    var oClanB = clanOrden[String(b.clan).toLowerCase()]; if (oClanB === undefined) oClanB = 9999;
    return oClanA - oClanB;
  });

  // FIX (pedido usuario): las categorías de CATEGORIAS_OCULTAS_MENSAJES se [→ Contexto_Base_Web.md §30B021]
  var bloquesVisibles = [];
  var bloquesOcultos  = [];
  for (var pbi = 0; pbi < bloques.length; pbi++) {
    if (CATEGORIAS_OCULTAS_MENSAJES.indexOf(bloques[pbi].categoria) >= 0) bloquesOcultos.push(bloques[pbi]);
    else bloquesVisibles.push(bloques[pbi]);
  }
  bloques = bloquesVisibles.concat(bloquesOcultos);

  // Calcular N1°, N2°, N3° y armar filas [→ Contexto_Base_Web.md §30B022]
  var nuevosMensajes = [];
  var n1 = 0, n2 = 0, n3 = 0;
  var lastCat = null, lastSub = null;

  for (var bi = 0; bi < bloques.length; bi++) {
    var b = bloques[bi];
    if (b.categoria !== lastCat) { n1++; n2 = 1; n3 = 1; }
    else if (b.subcategoria !== lastSub) { n2++; n3 = 1; }
    else { n3++; }
    lastCat = b.categoria;
    lastSub = b.subcategoria;

    // Fila: N° | Fecha | Temporada | Semana | Dia | PeriodIndex | N1° | Categoría | N2° | Subcategoría | N3° | Clan |… [→ Contexto_Base_Web.md §30B023]
    nuevosMensajes.push([
      bi + 1, now, ctx.temporada, ctx.sectionIndex + 1, ctx.diaLetra, ctx.periodIndex,
      n1, b.categoria, n2, b.subcategoria, n3, b.clan, (b.rango || ''), (b.tipo || 'Dinámico'), b.contenido,
      String(_getClanTagByName(b.clan) || '') // 6-nov-2026 (tanda 7, Clanes por Tag): el Tag del clan del mensaje; vacio para el Chat General y lo que no es un clan Terna
    ]);
  }

  var tMedEscr_ = _medidorEmpieza_('[Mensajes] generarTodosMensajes: escribir la hoja (' + nuevosMensajes.length + ' fila(s))'); // §PF682: la hoja se escribe fila por fila (fechas y alto de fila); aquí se ve cuánto pesa
  // Escribir en la hoja [→ Contexto_Base_Web.md §30B024]
  var lastRow = sh.getLastRow();
  if (lastRow >= 2) sh.getRange(2, 1, lastRow - 1, MENSAJES_TOTAL_COLS).clearContent();

  if (nuevosMensajes.length > 0) {
    sh.getRange(2, 1, nuevosMensajes.length, MENSAJES_TOTAL_COLS).setValues(nuevosMensajes);

    _medidorMarca_('[Mensajes] generarTodosMensajes: setValues hecho, empieza el formato de la columna Fecha fila por fila'); // §PF682
    // Formatear columna Fecha
    for (var i = 0; i < nuevosMensajes.length; i++) {
      _setDateCell(sh, i + 2, MC.FECHA, nuevosMensajes[i][1], 'dddd, d "de" mmmm"," yyyy h:mm:ss AM/PM');
    }

    // FIX (18-ago-2026, pedido usuario: "Mensajes!Contenido siempre vuelve a [→ Contexto_Base_Web.md §30B025]
    sh.getRange(2, 1, nuevosMensajes.length, MENSAJES_TOTAL_COLS)
      .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP); // 6-nov-2026 (tanda 7, Clanes por Tag): antes MENSAJES_TOTAL_COLS - 1 (Contenido era la ultima); la linea siguiente vuelve a poner WRAP solo en Contenido
    sh.getRange(2, MC.CONTENIDO, nuevosMensajes.length, 1)
      .setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
    _medidorMarca_('[Mensajes] generarTodosMensajes: Fecha y ajuste de texto hechos, empieza el alto de fila una por una'); // §PF682
    for (var r = 2; r <= nuevosMensajes.length + 1; r++) sh.setRowHeight(r, 200);
    _medidorMarca_('[Mensajes] generarTodosMensajes: alto de fila hecho'); // §PF682
    applyBorderCenter(sh.getRange(2, 1, nuevosMensajes.length, MENSAJES_TOTAL_COLS));
    _aplicarFormatoCondicionalMensajes(sh, nuevosMensajes.length);

    // Ocultar categorías que no deben verse al copiar/enviar el chat (ver [→ Contexto_Base_Web.md §30B026]
    var maxRowsMsj = sh.getMaxRows();
    if (maxRowsMsj > 1) sh.showRows(2, maxRowsMsj - 1);

    var primeraFilaOculta = -1;
    for (var hr = 0; hr < nuevosMensajes.length; hr++) {
      var catFila = String(nuevosMensajes[hr][MC.CATEGORIA - 1] || '');
      if (CATEGORIAS_OCULTAS_MENSAJES.indexOf(catFila) >= 0) { primeraFilaOculta = hr; break; }
    }
    if (primeraFilaOculta !== -1) {
      sh.hideRows(primeraFilaOculta + 2, nuevosMensajes.length - primeraFilaOculta);
    }

    // Limpiar bordes en filas vacías residuales
    var maxRows = sh.getMaxRows();
    if (maxRows > nuevosMensajes.length + 1) {
      try {
        sh.getRange(nuevosMensajes.length + 2, 1, maxRows - nuevosMensajes.length - 1, MENSAJES_TOTAL_COLS)
          .setBorder(false, false, false, false, false, false);
      } catch(e) {}
    }
  }

  _medidorTermina_('[Mensajes] generarTodosMensajes: escribir la hoja', tMedEscr_); // §PF682
  Logger.log('[Mensajes] Generados ' + nuevosMensajes.length + ' mensajes.');

  // NUEVO (05-oct-2026, pedido usuario: "en el caso de los mensajes de guerra, tambien mostraria la hora de [→ Contexto_Base_Web.md §30B027]
  try { _registrarGeneracionMensajes_(now.getTime(), nuevosMensajes.length); }
  catch (eRegMsj) { Logger.log('[Mensajes] No se pudo registrar la hora de elaboracion: ' + eRegMsj.message); }
}

// ----- Parte 2: funciones que no se corren a mano -----

// SECCIÓN 2: RESTO DE FUNCIONES (mensajes, helpers internos) — sin cambios de [→ Contexto_Base_Web.md §30B028]

// --- Tema: mensaje de entrenamiento ---

// _esSemanaColiseoCtx_(ctx): true en la última semana de la temporada, también de lunes a miércoles (la API ahí todavía dice «training»). [→ Contexto_Base_Web.md §PF632]
function _esSemanaColiseoCtx_(ctx) {
  return String(ctx.periodType || '') === 'colosseum' || _esPeriodoDeColiseo_(ctx.temporada, ctx.periodIndex);
}

/**
 * _textoMensajeEntrenamiento_(textoDoc, ctx, horaGeneracion) [→ Contexto_Base_Web.md §PF380, §PF632]
 * Mensaje de la categoría «Defensas de barcos» en días de entrenamiento, con el día real y la hora de generación. Semana normal:
 * el texto del Google Doc. Semana de coliseo: no hay barcos, así que el Doc se reemplaza por el aviso de última semana de la
 * temporada y evaluación de cambios de rango.
 */
function _textoMensajeEntrenamiento_(textoDoc, ctx, horaGeneracion) {
  var dia = diaLetraANombre(ctx.diaLetra);
  dia = dia.charAt(0).toUpperCase() + dia.slice(1).toLowerCase();
  var texto;
  if (_esSemanaColiseoCtx_(ctx)) {
    texto = '🏟 ⚠ ATENCIÓN FAMILIA TERNA ⚠ 🏟\n\n' +
      'Hoy es ' + dia + ' de ENTRENAMIENTO ⚔\n\n' +
      'Es SEMANA DE COLISEO, la ÚLTIMA de la temporada. Esta semana no hay barcos: no hace falta colocar defensas.\n\n' +
      '📈 Al terminar la temporada se evaluarán los CAMBIOS DE RANGO.\n' +
      '💪 Cada ataque y cada medalla cuentan: preparen sus mazos y cierren la temporada con todo. ¡El próximo ascenso puede ser el tuyo! 🏆🔥';
  } else {
    texto = String(textoDoc || '').replace(/Estamos en d[ií]as de ENTRENAMIENTO/i, 'Hoy es ' + dia + ' de ENTRENAMIENTO').replace(/\s+$/, '');
  }
  return texto + '\n🕒 Generado: ' + horaGeneracion;
}

// --- Tema: mensaje «Día de guerra» ---

/**
 * _textoMensajeDiaGuerra_(textoDoc, ctx) [→ Contexto_Base_Web.md §PF642]
 * 3-dic-2026 (pedido de la usuaria): en semana de coliseo no hay barcos, así que los mensajes de guerra de esa semana no deben decir nada sobre ellos. La plantilla «Día de guerra» (Google Doc)
 * trae la línea «Prohibido atacar barcos…»: en coliseo se quita del texto leído esa línea y cualquier otra que nombre barcos; el Doc no se edita. Fuera de coliseo devuelve el texto tal cual.
 * Función pura. Quita las líneas que contienen «barco» (con cualquier mayúscula) o un emoji de barco; si al quitarlas quedan 3 o más saltos de línea seguidos, los reduce a 2. Si no queda texto, devuelve ''.
 * Los demás textos de guerra (los que arma el código: Mensaje de Guerra, Guerra en el juego, Guerra fuera del clan) no nombran barcos.
 */
function _textoMensajeDiaGuerra_(textoDoc, ctx) {
  var texto = String(textoDoc === undefined || textoDoc === null ? '' : textoDoc);
  if (!ctx || !_esSemanaColiseoCtx_(ctx)) return texto;
  var lineas = texto.split(/\r?\n/);
  var quedan = lineas.filter(function(l) { return !/barco|🚤|⛵|🚢|⛴/i.test(l); });
  if (quedan.length === lineas.length) return texto;
  return quedan.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\s+|\s+$/g, '');
}

/**
 * _encabezadoDiaMensaje_(esGuerra, diaLetra) [→ Contexto_Base_Web.md §PF671]
 * 6-dic-2026 (pedido de la usuaria): primera línea de las plantillas de guerra y de entrenamiento con el día, p. ej. «*⚔️ DÍA DE GUERRA - DOMINGO*». El día sale de la letra del
 * `periodIndex` del clan (`ctx.diaLetra`, `periodIdxToLetra`), NO del reloj: un domingo a las 3:50 a. m. (Lima) la API sigue en el día de guerra del viernes hasta que cambia el
 * `periodIndex` (entre las 04:00 y las 05:00, y a cada clan en su momento). En negrita de WhatsApp, como los demás encabezados. Letra desconocida = '' (no se agrega nada).
 */
function _encabezadoDiaMensaje_(esGuerra, diaLetra) {
  var nombres = { L: 'LUNES', M: 'MARTES', X: 'MIÉRCOLES', J: 'JUEVES', V: 'VIERNES', S: 'SÁBADO', D: 'DOMINGO' };
  var nombre = nombres[String(diaLetra || '').trim().toUpperCase()];
  if (!nombre) return '';
  return _negritaWsp_((esGuerra ? '⚔️ DÍA DE GUERRA - ' : '🛡️ DÍA DE ENTRENAMIENTO - ') + nombre);
}

/**
 * _anteponerEncabezadoDiaMensaje_(texto, esGuerra, diaLetra) [→ Contexto_Base_Web.md §PF671]
 * Pone el día en el encabezado del mensaje. Función pura e idempotente; texto vacío se devuelve igual.
 *  1) Si la primera línea ya trae el día («DÍA DE GUERRA - DOMINGO»), no hace nada.
 *  2) Si la primera línea es solo el título de la plantilla («⚔️ DÍA DE GUERRA» o «🛡️ DÍA DE ENTRENAMIENTO», con o sin asteriscos), **esa misma línea** se reemplaza por el
 *     encabezado con el día: no se agrega ninguna línea nueva (6-dic-2026, la usuaria: «no quería una nueva línea, solo agregar el día»).
 *  3) Si el texto no empieza con ese título, se antepone el encabezado con una línea en blanco (comportamiento anterior).
 */
function _anteponerEncabezadoDiaMensaje_(texto, esGuerra, diaLetra) {
  var t = String(texto === undefined || texto === null ? '' : texto);
  if (!t.trim()) return t;
  var enc = _encabezadoDiaMensaje_(esGuerra, diaLetra);
  if (!enc) return t;
  if (/^\s*[*\s]*[^\sA-Za-z0-9*]{0,4}[*\s]*D[ÍI]A DE (GUERRA|ENTRENAMIENTO)[ \t*]*-/i.test(t)) return t;
  var re = /^(\s*)[*\s]*[^\sA-Za-z0-9*]{0,4}[*\s]*D[ÍI]A DE (GUERRA|ENTRENAMIENTO)[ \t*]*(\r?\n|$)/i;
  if (re.test(t)) return t.replace(re, function(m, esp, tipo, salto) { return esp + enc + salto; });
  return enc + '\n\n' + t.replace(/^\s+/, '');
}

// --- Tema: datos de entrada de los mensajes ---

function _obtenerDatosPendientes(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.PENDIENTES);
  if (!sh || sh.getLastRow() < 2) return [];
  // 9 columnas: N°|Tag|Nombre|Nom_Multi|Préstamo|Clan|Faltantes|Celular|WSP [→ Contexto_Base_Web.md §30B038]
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
  var pendientes = data.map(function(r) { return { tag: r[1], nombre: String(r[2] === null || r[2] === undefined ? '' : r[2]), nomMulti: r[3], prestamo: r[4], clan: r[5], faltantes: r[6] }; });

  // NUEVO (pedido usuario): se agrega `rango` a cada pendiente, cruzado por [→ Contexto_Base_Web.md §30B039]
  var dirPorTagRango = _leerHojaComoMapaPorTag(ss, CFG.SHEETS.DIRECTORIO, IC.TAG - 1, DIR_SHEET_COLS);
  pendientes.forEach(function(p) {
    var filaDirP = dirPorTagRango[String(p.tag || '').trim().toUpperCase()];
    p.rango = filaDirP ? String(filaDirP[IC.RANGO - 1] || '') : '';
  });

  return pendientes;
}

function _obtenerDatosSinCelular(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (!sh || sh.getLastRow() < 2) return [];
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, DIR_SHEET_COLS).getValues();
  var filtrado = [];
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][IC.ESTADO    - 1]) === 'Activo' &&
        String(data[i][IC.CELULAR   - 1] || '').trim() === '' &&
        !_limpiarUsuarioWsp_(data[i][IC.USUARIO_WSP - 1]) && // con usuario ya se le puede agregar al grupo [→ Contexto_Base_Web.md §PF648]
        !_juNoPedirCelular_(data[i][IC.TAG - 1]) && // PF700: permiso interno de no dejar celular
        CFG.TERNA_TAGS.indexOf(String(data[i][IC.CLAN_TAG - 1])) >= 0) {
      filtrado.push({ tag: data[i][IC.TAG - 1], nombre: String(data[i][IC.NOMBRE - 1] === null || data[i][IC.NOMBRE - 1] === undefined ? '' : data[i][IC.NOMBRE - 1]), clan: data[i][IC.CLAN - 1], clanTag: data[i][IC.CLAN_TAG - 1] });
    }
  }
  return _filtrarPorRosterVigente_(filtrado, 'Celular');
}

/**
 * _obtenerDatosConUsuarioWsp_(ss) [→ Contexto_Base_Web.md §PF701]
 * Activos de los clanes Terna que tienen Usuario_Wsp (tengan o no celular), con { tag, nombre, clan, clanTag }. Mismo filtro de roster vigente que «Celular».
 */
function _obtenerDatosConUsuarioWsp_(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (!sh || sh.getLastRow() < 2) return [];
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, DIR_SHEET_COLS).getValues();
  var filtrado = [];
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][IC.ESTADO - 1]) === 'Activo' &&
        _limpiarUsuarioWsp_(data[i][IC.USUARIO_WSP - 1]) &&
        CFG.TERNA_TAGS.indexOf(String(data[i][IC.CLAN_TAG - 1])) >= 0) {
      filtrado.push({ tag: data[i][IC.TAG - 1], nombre: String(data[i][IC.NOMBRE - 1] === null || data[i][IC.NOMBRE - 1] === undefined ? '' : data[i][IC.NOMBRE - 1]), clan: data[i][IC.CLAN - 1], clanTag: data[i][IC.CLAN_TAG - 1] });
    }
  }
  return _filtrarPorRosterVigente_(filtrado, 'Celular');
}

function _obtenerDatosSinEtiqueta(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (!sh || sh.getLastRow() < 2) return [];
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, DIR_SHEET_COLS).getValues();
  var filtrado = [];
  var sinContacto = 0;
  for (var i = 0; i < data.length; i++) {
    // NOTA: "Iniciales" ya NO se exige aquí. Es un campo distinto (identificación/ [→ Contexto_Base_Web.md §30B040]
    if (String(data[i][IC.ESTADO    - 1]) === 'Activo' &&
        String(data[i][IC.ETIQUETA  - 1]) !== 'Sí' &&
        CFG.TERNA_TAGS.indexOf(String(data[i][IC.CLAN_TAG - 1])) >= 0) {
      // Solo se pide la etiqueta a quien se puede agregar al grupo: con Celular o Usuario_Wsp [→ Contexto_Base_Web.md §PF647]
      var cel = soloDigitos(data[i][IC.CELULAR - 1]);
      if ((cel === '' || cel === '0') && !_limpiarUsuarioWsp_(data[i][IC.USUARIO_WSP - 1])) { sinContacto++; continue; }
      filtrado.push({ tag: data[i][IC.TAG - 1], nombre: String(data[i][IC.NOMBRE - 1] === null || data[i][IC.NOMBRE - 1] === undefined ? '' : data[i][IC.NOMBRE - 1]), clan: data[i][IC.CLAN - 1], clanTag: data[i][IC.CLAN_TAG - 1] });
    }
  }
  if (sinContacto) Logger.log('[Mensajes] Etiqueta de miembro: ' + sinContacto + ' cuenta(s) sin etiqueta fuera de la lista por no tener Celular ni Usuario_Wsp.');
  return _filtrarPorRosterVigente_(filtrado, 'Etiqueta de miembro');
}

/**
 * _rosterTernaVigente_() [→ Contexto_Base_Web.md §PF631, §PF632]
 * Miembros actuales de los clanes Terna (memberList de la API): { completo, porTag: { TAG: { clanTag, clan } } }. Usa el cache de
 * clanes de la ejecución y, si no está cargado, lee el checkpoint de Drive (máximo CLANES_SIN_API_MAX_EDAD_MS) sin llamar a la API
 * ni llenar CACHE_CLAN_DATA, para no cambiar lo que haga después la misma ejecución. `completo` es false si falta algún clan.
 */
function _rosterTernaVigente_() {
  var datos = CACHE_CLAN_DATA;
  var viejos = datos ? _tagsRosterViejos_(CFG.TERNA_TAGS, CLANES_INFO_RESPALDO, CLANES_INFO_RESPALDO_TS, _clanesBasicoDesdeApiEnEstaEjecucion, CLANES_SIN_API_TS_CARGADO, CLANES_SIN_API_MAX_EDAD_MS, Date.now()) : []; // §PF736
  if (!datos) {
    var cp = _leerProgresoClanesConEdad_();
    datos = (cp && cp.edadMs <= CLANES_SIN_API_MAX_EDAD_MS) ? cp.clanes : {};
  }
  var porTag = {};
  var completo = true;
  for (var i = 0; i < CFG.TERNA_TAGS.length; i++) {
    var cd = datos[CFG.TERNA_TAGS[i]];
    var miembros = (cd && cd.members) || [];
    if (!miembros.length || viejos.indexOf(CFG.TERNA_TAGS[i]) >= 0) { completo = false; continue; } // §PF736: un roster de respaldo viejo se trata como faltante: no se descarta a nadie
    for (var m = 0; m < miembros.length; m++) {
      porTag[cleanTag(miembros[m].tag)] = { clanTag: CFG.TERNA_TAGS[i], clan: (cd.info && cd.info.name) || '' };
    }
  }
  return { completo: completo, porTag: porTag };
}

/**
 * _tagsRosterViejos_(tags, respaldo, tsRespaldo, desdeApiEstaEjecucion, tsSinApi, maxEdadMs, ahora) -- §PF736 (11-dic-2026, pedido de la usuaria: «sí», revisar la edad del roster). Función pura.
 * Tags de clanes cuyo roster ya cargado en CACHE_CLAN_DATA es de respaldo y tiene más de `maxEdadMs` (o sin hora conocida): el de CLANES_INFO_RESPALDO (con su hora `tsRespaldo`) o, si todo el cache salió de una
 * lectura sin API (`desdeApiEstaEjecucion` false y `tsSinApi` > 0), el de esa lectura. Con un roster viejo, quien entró después saldría «ya no está» y quedaría fuera de torneos y sorteos; por eso
 * _rosterTernaVigente_() lo trata como faltante. Mismo criterio que _rosterFamiliaNoConfiableCR_() (26_Torneos_Core.gs), pero sin pedir la captura de clanes.
 */
function _tagsRosterViejos_(tags, respaldo, tsRespaldo, desdeApiEstaEjecucion, tsSinApi, maxEdadMs, ahora) {
  var viejos = [];
  (tags || []).forEach(function (tag) {
    var ts;
    if ((respaldo || []).indexOf(tag) >= 0) ts = Number(tsRespaldo) || 0;
    else if (!desdeApiEstaEjecucion && Number(tsSinApi) > 0) ts = Number(tsSinApi);
    else return; // roster de esta captura (o de un checkpoint reciente)
    if (!(ts > 0) || (ahora - ts) > maxEdadMs) viejos.push(tag);
  });
  return viejos;
}

// _yaNoEstaEnTerna_(roster, tag): true solo si se conocen los miembros de todos los clanes Terna y el tag no está en ninguno (las cuentas ocultas a mano no vienen en memberList y no cuentan como salidas). [→ Contexto_Base_Web.md §PF632]
function _yaNoEstaEnTerna_(roster, tag) {
  return roster.completo && !roster.porTag[cleanTag(tag)] && !esTagOculto(tag);
}

/**
 * _filtrarPorRosterVigente_(filas, etiquetaLog) [→ Contexto_Base_Web.md §PF631]
 * La hoja Directorio solo se actualiza con runUpdate() / runGuerraRapido(): runPendientesYMensajes() no la toca. Por eso
 * las listas de «Celular» y «Etiqueta de miembro» se contrastan con los miembros actuales de los clanes Terna: quien ya no
 * está en ninguno sale de la lista y quien cambió de clan Terna aparece en el actual. Si faltan los miembros de algún clan,
 * no se descarta a nadie que no se haya encontrado (se conserva el dato del Directorio).
 */
function _filtrarPorRosterVigente_(filas, etiquetaLog) {
  if (!filas.length) return filas;
  var roster = _rosterTernaVigente_();
  if (!roster.completo) Logger.log('[Mensajes] ' + etiquetaLog + ': faltan los miembros de al menos un clan; no se descarta a quien no se encuentre.');
  var salida = [];
  var fuera = [];
  filas.forEach(function(f) {
    if (_yaNoEstaEnTerna_(roster, f.tag)) { fuera.push(String(f.nombre || '(sin nombre)') + ' (' + String(f.tag) + ') · salió de ' + String(f.clan || f.clanTag || 'clan desconocido')); return; } // nombre y clan de donde salió, para ubicar a la cuenta en el registro [→ Contexto_Base_Web.md §PF631]
    var a = roster.porTag[cleanTag(f.tag)];
    if (a && cleanTag(a.clanTag) !== cleanTag(f.clanTag)) { f.clanTag = a.clanTag; if (a.clan) f.clan = a.clan; }
    salida.push(f);
  });
  if (fuera.length) Logger.log('[Mensajes] ' + etiquetaLog + ': ' + fuera.length + ' cuenta(s) «Activo» en el Directorio que ya no están en ningún clan Terna, fuera de la lista: ' + fuera.slice(0, 30).join('; ') + (fuera.length > 30 ? ' ...' : ''));
  return salida;
}

/**
 * _obtenerCelularPorTag()
 * Devuelve un mapa { tag -> true } para jugadores activos Terna con celular o usuario de WhatsApp.
 */
/**
 * _obtenerCelularPorTag(ss) [→ Contexto_Base_Web.md §30B034]
 */
function _obtenerCelularPorTag(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (!sh || sh.getLastRow() < 2) return {};
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, DIR_SHEET_COLS).getValues();
  var mapa = {};
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][IC.ESTADO - 1]) === 'Activo' &&
        (String(data[i][IC.CELULAR - 1] || '').trim() !== '' || _limpiarUsuarioWsp_(data[i][IC.USUARIO_WSP - 1])) && // 3-dic-2026 [→ Contexto_Base_Web.md §PF637]
        CFG.TERNA_TAGS.indexOf(String(data[i][IC.CLAN_TAG - 1])) >= 0) {
      mapa[String(data[i][IC.TAG - 1])] = true;
    }
  }
  return mapa;
}

/**
 * _obtenerPrestamoPorTag(ss) [→ Contexto_Base_Web.md §30B035]
 */
function _obtenerPrestamoPorTag(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (!sh || sh.getLastRow() < 2) return {};
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, DIR_SHEET_COLS).getValues();
  var mapa = {};
  for (var i = 0; i < data.length; i++) {
    var tag = String(data[i][DC.TAG - 1] || '').trim();
    var prestamo = String(data[i][DC.PRESTAMO - 1] || '').trim();
    if (tag && prestamo) {
      mapa[tag] = prestamo;
    }
  }
  return mapa;
}

/**
 * _resumenCuposGuerraPorClan_(ctx, pendientes) [→ Contexto_Base_Web.md §PF455, §PF594, §PF595]
 * 14-nov-2026 (pedido de la usuaria): cupos de cada clan para el resumen del inicio del Mensaje de Guerra. Usa los mismos datos y las mismas definiciones que «Participación de Hoy»
 * de guerra.html (_getParticipacionHoyGuerra(), 17_GuerraSheet.gs; §PF344, §PF400): reservadas = cuentas con al menos un ataque hoy en el clan (las que ya no son activas del clan traen
 * `inactiva: true`); libres = tope de 50 - reservadas; reemplazables = cuentas activas del clan sin ataques hoy, que son parte de los libres (no se suman); extras = libres - reemplazables, sin bajar de 0.
 * Devuelve { nombreClan: { reservadas, activas, inactivas, completas, completasActivas, completasFuera, pendientes, pendientesActivas, pendientesFuera, libres, reemplazables, extras } }. Un fallo no rompe los mensajes: devuelve {} y salen sin el resumen.
 * §PF462 (14-nov-2026, pedido de la usuaria): cada clan trae además `fuera`: la lista de sus cuentas fuera del clan ({ tag, nombre, ataquesHoy, tieneWsp, motivo, clanActual }) para el mensaje «Guerra fuera del clan».
 * §PF594 (30-nov-2026, pedido de la usuaria: el resumen decía «3 con ataques pendientes» y «6 reemplazables» y las listas del mismo mensaje traían 4 y 5): `pendientes` (filas de la hoja Pendientes, que usa el MAYOR entre la API y la hoja Guerra) concilia el resumen con las listas. Una cuenta activa que la hoja Guerra cuenta sin ataques hoy pero que Pendientes da con 1 a 3 faltantes ya atacó: pasa de «reemplazable» a «reservada» con `4 - faltantes` ataques. Sin `pendientes`, o si el nombre del clan no coincide, el cálculo es el de antes. No toca `_getParticipacionHoyGuerra()`: «Participación de Hoy» de la web sigue contando solo la hoja Guerra.
 * §PF595 (30-nov-2026, pedido de la usuaria: «si la API y la hoja Guerra difieren, manda la API»): cuando la API trae datos de guerra del clan, los ataques de hoy de cada cuenta en ese clan salen de `decksUsedToday` de la API (_ataquesApiHoyDelClan_()) y no de la hoja Guerra, en los dos sentidos: una cuenta que la hoja tiene en 0 y la API ya da con ataques pasa a «reservada»; una que la hoja tiene en 1 a 3 y la API da con 4 pasa a «completa»; y si la API da menos que la hoja, se toma la de la API. Una cuenta que la API no lista en ese clan conserva el dato de la hoja (la API no dice nada de ella, no se inventa). Sin datos de la API para el clan, vale lo de §PF594.
 * §PF458 (14-nov-2026, pedido de la usuaria): cada reservada se cuenta además como «completa» (ya hizo sus 4 ataques de hoy en el clan: `ataquesHoy` >= 4) o «pendiente» (1 a 3 ataques hechos, le faltan), y cada una de las dos se parte en activas y fuera del clan.
 */
function _resumenCuposGuerraPorClan_(ctx, pendientes) {
  var mapa = {};
  try {
    var part = _getParticipacionHoyGuerra(ctx);
    var clanes = (part && part.clanes) || [];
    // §PF594: nombreClan -> { TAG: faltantes } de las cuentas con 1 a 3 ataques pendientes según la hoja Pendientes (ya atacaron hoy).
    var pendientesYaAtacaron = {};
    (pendientes || []).forEach(function(pp) {
      var f = Number(pp.faltantes);
      if (!(f >= 1 && f <= 3)) return;
      var nc = String(pp.clan || '');
      if (!pendientesYaAtacaron[nc]) pendientesYaAtacaron[nc] = {};
      pendientesYaAtacaron[nc][cleanTag(pp.tag)] = f;
    });
    for (var i = 0; i < clanes.length; i++) {
      var reservadas = (clanes[i].reservadas || []).slice();
      var disponiblesClan = (clanes[i].disponibles || []).slice();
      var yaAtacaron = pendientesYaAtacaron[clanes[i].clan];
      var apiClan = _ataquesApiHoyDelClan_(clanes[i].clan); // §PF595: { TAG: decksUsedToday } del clan según la API; null si la API no trae datos de guerra de ese clan
      if (apiClan) {
        // §PF595: la API manda. Se reparten de nuevo las cuentas del clan (reservadas y libres) con los ataques de hoy que da la API; la que la API no lista en este clan conserva el dato de la hoja Guerra.
        var todasClan = reservadas.concat(disponiblesClan);
        reservadas = [];
        disponiblesClan = [];
        for (var ja = 0; ja < todasClan.length; ja++) {
          var cuentaA = todasClan[ja];
          var ataqHoja = Number(cuentaA.ataquesHoy) || 0;
          var ataqApi = apiClan[cleanTag(cuentaA.tag)];
          var ataqFinal = (ataqApi === undefined) ? ataqHoja : ataqApi;
          if (ataqFinal !== ataqHoja) Logger.log('[Mensajes] Resumen de cupos «' + clanes[i].clan + '»: ' + String(cuentaA.nombre || '') + ' (' + String(cuentaA.tag || '') + ') tiene ' + ataqHoja + ' ataque(s) en la hoja Guerra y ' + ataqFinal + ' en la API; se usa el de la API.');
          if (ataqFinal > 0) {
            var copiaA = {};
            for (var kA in cuentaA) { if (Object.prototype.hasOwnProperty.call(cuentaA, kA)) copiaA[kA] = cuentaA[kA]; }
            copiaA.ataquesHoy = ataqFinal;
            reservadas.push(copiaA);
          } else if (cuentaA.inactiva !== true) {
            disponiblesClan.push(cuentaA);
          }
        }
      } else if (yaAtacaron) {
        var siguenLibres = [];
        for (var jd = 0; jd < disponiblesClan.length; jd++) {
          var fd = yaAtacaron[cleanTag(disponiblesClan[jd].tag)];
          if (fd) reservadas.push({ tag: disponiblesClan[jd].tag, nombre: disponiblesClan[jd].nombre, ataquesHoy: 4 - fd, tieneWsp: disponiblesClan[jd].tieneWsp });
          else siguenLibres.push(disponiblesClan[jd]);
        }
        disponiblesClan = siguenLibres;
      }
      var inactivas = 0;
      var cAct = 0, cFuera = 0, pAct = 0, pFuera = 0; // §PF458: completas / pendientes, activas / fuera del clan
      for (var j = 0; j < reservadas.length; j++) {
        var fuera = reservadas[j].inactiva === true;
        var completa = Number(reservadas[j].ataquesHoy) >= 4;
        if (fuera) inactivas++;
        if (completa) { if (fuera) cFuera++; else cAct++; }
        else { if (fuera) pFuera++; else pAct++; }
      }
      var libres = Math.max(0, PG.CUENTAS_MAX_CLAN_DIA - reservadas.length);
      var reemplazables = disponiblesClan.length;
      // §PF462: las cuentas fuera del clan (con nombre, ataques de hoy, motivo y si tienen celular; nunca el número) para el mensaje «Guerra fuera del clan».
      var fueraLista = [];
      for (var jf = 0; jf < reservadas.length; jf++) {
        if (reservadas[jf].inactiva !== true) continue;
        fueraLista.push({
          tag: String(reservadas[jf].tag || ''), nombre: String(reservadas[jf].nombre || ''),
          ataquesHoy: Number(reservadas[jf].ataquesHoy) || 0, tieneWsp: reservadas[jf].tieneWsp === true,
          motivo: String(reservadas[jf].motivo || ''), clanActual: String(reservadas[jf].clanActual || '')
        });
      }
      mapa[clanes[i].clan] = {
        fuera: fueraLista,
        reservadas: reservadas.length,
        activas: reservadas.length - inactivas,
        inactivas: inactivas,
        completas: cAct + cFuera, completasActivas: cAct, completasFuera: cFuera,
        pendientes: pAct + pFuera, pendientesActivas: pAct, pendientesFuera: pFuera,
        libres: libres,
        reemplazables: reemplazables,
        extras: Math.max(0, libres - reemplazables)
      };
    }
  } catch (e) {
    Logger.log('[Mensajes] No se pudo calcular el resumen de cupos de guerra: ' + e.message);
    return {};
  }
  return mapa;
}

/**
 * _ataquesApiHoyDelClan_(nombreClan) [→ Contexto_Base_Web.md §PF595]
 * 30-nov-2026 (pedido de la usuaria: «si la API y la hoja Guerra difieren, manda la API»): ataques de hoy por cuenta en UN clan, según la API. Lee `decksUsedToday` de los participantes de
 * /currentriverrace de ese clan en el caché de clanes (_getClanCache(), el mismo dato que usa la hoja Pendientes, pero por clan y no el mayor entre todos). Devuelve { TAG (cleanTag): 0 a 4 }.
 * Devuelve null (y quien llama usa lo de la hoja Guerra) si el clan no se resuelve a un Tag, si el caché no lo tiene, si no trae /currentriverrace (p. ej. sin guerra abierta) o si no lista a ningún participante.
 * El `nombreClan` es el de la hoja Directorio (lo único que trae _getParticipacionHoyGuerra()); se resuelve a Tag de inmediato y desde ahí todo se compara por Tag.
 */
function _ataquesApiHoyDelClan_(nombreClan) {
  var clanTag = '';
  try { clanTag = String(_getClanTagByName(nombreClan) || '').trim().toUpperCase(); } catch (e) { clanTag = ''; } // clan-por-nombre-ok: el nombre viene del Directorio y se resuelve a Tag con el resolvedor único (§PF403); la comparación es por Tag
  if (!clanTag) return null;
  var cd = _getClanCache(clanTag);
  if (!cd || !cd.riverrace || !cd.riverrace.clan) return null;
  var parts = cd.riverrace.clan.participants || [];
  var mapa = {};
  var n = 0;
  for (var k = 0; k < parts.length; k++) {
    var t = cleanTag(parts[k].tag);
    if (!t) continue;
    mapa[t] = Math.max(0, Math.min(4, Number(parts[k].decksUsedToday) || 0));
    n++;
  }
  return n > 0 ? mapa : null;
}

/**
 * _puestoMedallasDiaPorClan_(ctx) [→ Contexto_Base_Web.md §PF532]
 * 20-nov-2026 (pedido de la usuaria): el puesto de cada clan Terna entre los clanes de SU carrera, ordenados por las medallas del DÍA (no por el acumulado de la semana: ese es el `puesto` del pronóstico).
 * Devuelve un mapa por Tag normalizado (mayúsculas, con #) con { puesto, total, medallas, diferencia, lider, segundo, empatadoCon }:
 *   - `puesto` = 1 + clanes con MÁS medallas hoy (con empate comparten puesto); `total` = clanes de la carrera.
 *   - Si no vamos primeros: `lider` = el clan con más medallas y `diferencia` = lo que nos falta para igualarlo; `escalones` = un registro por cada puesto por encima del nuestro, del más cercano al 1.º ({ puesto, medallas, nombres, diferencia }; los clanes empatados en esas medallas van juntos en `nombres`). (20-nov-2026, pedido de la usuaria: cuánto falta para alcanzar a cada puesto hasta llegar al primero.)
 *   - Si vamos primeros: `segundo` = el mejor de los demás y `diferencia` = las medallas que le faltan para alcanzarnos; si otro clan tiene las mismas medallas, `empatadoCon` es ese clan y no hay diferencia.
 * La fama de hoy sale de `calcularPronosticoGuerra()` (propios y rivales, mismo cálculo que guerra.html). NUNCA se inventa: si a algún clan de la carrera le falta la fama de hoy (p. ej. un rival sin foto del día), o si nadie ha sumado medallas todavía, esa carrera queda fuera del mapa y el mensaje sale sin esa parte. Ante cualquier error devuelve {}.
 */
function _puestoMedallasDiaPorClan_(ctx) {
  var mapa = {};
  try {
    var pron = calcularPronosticoGuerra(ctx);
    if (!pron || !pron.ok) return mapa;
    var hoyPorTag = {};
    for (var i = 0; i < pron.clanes.length; i++) {
      var c = pron.clanes[i];
      var f = c.fameHoy;
      if (f === null || f === undefined || f === '' || !isFinite(Number(f))) continue;
      hoyPorTag[_pronosticoTagNorm_(c.clanTag)] = { nombre: String(c.nombre || c.clanTag || ''), medallas: Number(f) };
    }
    for (var t = 0; t < CFG.TERNA_TAGS.length; t++) {
      var miTag = _pronosticoTagNorm_(CFG.TERNA_TAGS[t]);
      var clanData = _getClanCache(CFG.TERNA_TAGS[t]);
      var rr = clanData && clanData.riverrace;
      var enCarrera = (rr && rr.clans) || [];
      if (!enCarrera.length || !hoyPorTag[miTag]) continue;
      var lista = [];
      var completa = true;
      var yo = null;
      for (var j = 0; j < enCarrera.length; j++) {
        var tagJ = _pronosticoTagNorm_(enCarrera[j] && enCarrera[j].tag);
        var h = hoyPorTag[tagJ];
        if (!h) { completa = false; break; }
        var item = { tag: tagJ, nombre: h.nombre, medallas: h.medallas };
        lista.push(item);
        if (tagJ === miTag) yo = item;
      }
      if (!completa || !yo || lista.length < 2) {
        Logger.log('[Mensajes] Sin fama de hoy de todos los clanes de la carrera de ' + miTag + ': no se indica el puesto en medallas del día.');
        continue;
      }
      var otros = lista.filter(function(x) { return x.tag !== miTag; });
      var mejorOtro = otros[0];
      for (var k = 1; k < otros.length; k++) if (otros[k].medallas > mejorOtro.medallas) mejorOtro = otros[k];
      if (yo.medallas <= 0 && mejorOtro.medallas <= 0) continue; // nadie ha sumado medallas hoy: no hay puesto que informar
      var masQueYo = otros.filter(function(x) { return x.medallas > yo.medallas; }).length;
      var reg = { puesto: masQueYo + 1, total: lista.length, medallas: yo.medallas, diferencia: 0, lider: null, segundo: null, empatadoCon: null, escalones: [] };
      if (masQueYo > 0) {
        reg.lider = mejorOtro;
        reg.diferencia = mejorOtro.medallas - yo.medallas;
        // Un escalón por cada cifra distinta de medallas por encima de la nuestra (de menor a mayor = del puesto más cercano al 1.º).
        var niveles = [];
        otros.forEach(function(x) { if (x.medallas > yo.medallas && niveles.indexOf(x.medallas) < 0) niveles.push(x.medallas); });
        niveles.sort(function(a, b) { return a - b; });
        for (var n = 0; n < niveles.length; n++) {
          var nivel = niveles[n];
          reg.escalones.push({
            puesto: lista.filter(function(x) { return x.medallas > nivel; }).length + 1,
            medallas: nivel,
            nombres: otros.filter(function(x) { return x.medallas === nivel; }).map(function(x) { return x.nombre; }),
            diferencia: nivel - yo.medallas
          });
        }
      } else if (mejorOtro.medallas === yo.medallas) {
        reg.empatadoCon = mejorOtro;
      } else {
        reg.segundo = mejorOtro;
        reg.diferencia = yo.medallas - mejorOtro.medallas;
      }
      mapa[miTag] = reg;
    }
  } catch (e) {
    Logger.log('[Mensajes] No se pudo calcular el puesto en medallas del día: ' + e.message);
    return {};
  }
  return mapa;
}

// --- Tema: agrupar y ordenar por clan ---

/**
 * _agruparPorClanOrdenado(lista, clanOrden) [→ Contexto_Base_Web.md §30B033]
 */
function _agruparPorClanOrdenado(lista, clanOrden) {
  var grupos = {};
  var clanes  = [];
  for (var i = 0; i < lista.length; i++) {
    var cn = lista[i].clan;
    if (!grupos[cn]) { grupos[cn] = []; clanes.push(cn); }
    grupos[cn].push(lista[i]);
  }
  clanes.sort(function(a, b) {
    var oa = clanOrden[a.toLowerCase()]; if (oa === undefined) oa = 9999;
    var ob = clanOrden[b.toLowerCase()]; if (ob === undefined) ob = 9999;
    return oa - ob;
  });
  // PF407 (tanda 3): cada grupo trae también el Tag del clan (resolvedor único; Guerra guarda solo el nombre hasta la tanda 7); '' si el nombre no corresponde a un clan Terna.
  return clanes.map(function(cn) { return { clan: cn, clanTag: _getClanTagByName(cn), lista: grupos[cn] }; });
}

/**
 * _ordenRango(rango) [→ Contexto_Base_Web.md §30B008]
 */
function _ordenRango(rango) {
  var key = String(rango || '').toLowerCase().replace('í', 'i').replace('é', 'e');
  return CFG.RANGO_ORDEN[key] || 4;
}

/**
 * _sufijoPrestamo(nombrePrestamo) [→ Contexto_Base_Web.md §30B036]
 */
function _sufijoPrestamo(nombrePrestamo) {
  var n = String(nombrePrestamo || '').trim();
  if (!n) return '';
  return ' (' + n.charAt(0).toUpperCase() + ')';
}

/**
 * _pasoMedianocheDiaGuerra_(ahora, diaLetra) [→ Contexto_Base_Web.md §PF457]
 * 14-nov-2026 (pedido de la usuaria): true si ya pasó la medianoche (12:00 AM de Lima) del día de guerra del mensaje. NO significa que la guerra haya cerrado: el día de guerra cambia de madrugada (§PF435)
 * y la API no informa cuánto falta, así que no se calcula ningún tiempo restante (se quitó el «faltan X h»).
 * El mensaje puede generarse de madrugada, antes de que cambie el día de guerra (hacia las 4:45 a. m., §PF435), así que NO se decide solo por la hora: se compara la letra del día de guerra del contexto (`ctx.diaLetra`)
 * con el día de la semana de Lima. Mismo día = aún no pasó; el día siguiente = ya pasó la medianoche; cualquier otro caso (letra desconocida o contexto desactualizado) = false, y el mensaje conserva la línea de siempre.
 * Nombre propio a propósito: `_estadoVentanaGuerra_(ahora)` ya existe en `00_Main.gs` (ventana de protección del run de guerra) y una función global repetida pisa a la otra en Apps Script.
 */
function _pasoMedianocheDiaGuerra_(ahora, diaLetra) {
  try {
    var d = ahora instanceof Date ? ahora : new Date();
    var letras = CFG.DIA_LETRAS; // ['L','M','X','J','V','S','D'], lunes primero
    var iGuerra = letras.indexOf(String(diaLetra || ''));
    var iHoy = Number(Utilities.formatDate(d, 'America/Lima', 'u')) - 1; // 'u': 1 = lunes ... 7 = domingo
    if (iGuerra < 0 || !(iHoy >= 0 && iHoy <= 6)) return false;
    return iHoy === (iGuerra + 1) % 7;
  } catch (e) {
    Logger.log('[Mensajes] No se pudo calcular si pasó la medianoche del día de guerra: ' + e.message);
    return false;
  }
}

/**
 * _nivelUrgenciaGuerra_(ahora, diaLetra) [→ Contexto_Base_Web.md §PF460]
 * 14-nov-2026 (pedido de la usuaria): nivel de urgencia de la línea final del Mensaje de Guerra según el RELOJ de Lima (no según un tiempo restante, que la API no da).
 * 0 = normal (hasta las 7:59 PM, o letra del día de guerra desconocida o desactualizada); 1 = desde las 8:00 PM; 2 = desde las 10:00 PM; 3 = ya pasó la medianoche (`_pasoMedianocheDiaGuerra_()`).
 * Los tramos 1 y 2 solo se aplican si el día de guerra del contexto es el día de hoy en Lima, igual que la medianoche, para no sonar urgente por una letra desactualizada.
 */
function _nivelUrgenciaGuerra_(ahora, diaLetra) {
  try {
    if (_pasoMedianocheDiaGuerra_(ahora, diaLetra)) return 3;
    var d = ahora instanceof Date ? ahora : new Date();
    var iGuerra = CFG.DIA_LETRAS.indexOf(String(diaLetra || ''));
    var iHoy = Number(Utilities.formatDate(d, 'America/Lima', 'u')) - 1;
    if (iGuerra < 0 || iHoy !== iGuerra) return 0;
    var h = Number(Utilities.formatDate(d, 'America/Lima', 'H'));
    if (h >= 22) return 2;
    if (h >= 20) return 1;
    return 0;
  } catch (e) {
    Logger.log('[Mensajes] No se pudo calcular el nivel de urgencia de guerra: ' + e.message);
    return 0;
  }
}

/**
 * _textoPlazoGuerra_(nivel, sujeto) [→ Contexto_Base_Web.md §PF460]
 * 14-nov-2026: línea de plazo de las 12:00 AM antes de la medianoche, con más tono según el nivel de `_nivelUrgenciaGuerra_()` (0, 1 o 2). `sujeto` es «Tienen» o «Los clanes sin 🏆 tienen».
 * Pasada la medianoche (nivel 3) no se usa esta función: va `_textoPasoMedianocheGuerra_()`. No dice cuánto falta (la API no lo informa).
 */
function _textoPlazoGuerra_(nivel, sujeto) {
  var base = sujeto + ' hasta las 12:00 AM para completar sus ataques';
  if (nivel === 2) return '⚠ ¡El cierre está muy cerca! ' + base + ': no lo dejen para después.';
  if (nivel === 1) return '⏳ ¡Últimas horas! ' + base + '.';
  return '⏳ ' + base + '.';
}

/**
 * _textoLeyendaMarcasGuerra_(lista, celularPorTag, prestamoPorTag) [→ Contexto_Base_Web.md §PF460]
 * 14-nov-2026 (pedido de la usuaria): explica en el resumen las marcas que llevan las cuentas de la lista: «(ω)» = tiene celular registrado (los colíderes ven así a quién pueden etiquetar y no buscan a quien no tiene)
 * y la letra entre paréntesis del préstamo. Solo incluye una explicación si alguna cuenta de `lista` lleva esa marca; sin marcas devuelve ''.
 */
function _textoLeyendaMarcasGuerra_(lista, celularPorTag, prestamoPorTag) {
  var hayWsp = false, hayPrest = false;
  (lista || []).forEach(function(p) {
    if (celularPorTag && celularPorTag[p.tag]) hayWsp = true;
    if (prestamoPorTag && _sufijoPrestamo(prestamoPorTag[p.tag])) hayPrest = true;
  });
  var t = '';
  if (hayWsp) t += '📌 (ω) = tiene celular o usuario de WhatsApp registrado: se le puede etiquetar.\n';
  if (hayPrest) t += '📌 Letra entre paréntesis = cuenta prestada (inicial del préstamo).\n';
  return t;
}

/**
 * _textoClanCruzoMeta_() [→ Contexto_Base_Web.md §PF558]
 * 22-nov-2026 (pedido de la usuaria): las dos líneas que van en la cabecera del mensaje de un clan que ya cruzó la meta (Particular) y en su sección del Chat General: el aviso de cruce con el cofre y la invitación a apoyar en la guerra
 * de los otros clanes Terna. No pide ataques: seguir atacando en un clan que ya cruzó no aporta medallas. Termina en salto de línea.
 */
function _textoClanCruzoMeta_() {
  return '🏆 ¡Este clan ya cruzó la meta de la semana! Ya pueden reclamar su cofre.\n' +
         '🤝 Son bienvenidos a apoyar en la guerra de los otros clanes Terna.\n';
}

/**
 * _textoListaAtaquesDisponiblesClanCruzo_(miembros, celularPorTag, prestamoPorTag) [→ Contexto_Base_Web.md §PF558]
 * 22-nov-2026 (pedido de la usuaria): en el mensaje Particular de un clan que ya cruzó la meta, la lista informativa de quiénes aún tienen ataques disponibles, SIN urgencia y sin pedir que los hagan (en este clan ya no suman medallas).
 * Quienes tienen los 4 ataques disponibles van en una sola línea con su cantidad; los que ya empezaron (1 a 3) van por nombre, en el orden de `miembros` (Faltantes desc. -> Rango -> Nombre), con los ataques entre paréntesis y los sufijos (ω) y de préstamo, y después la leyenda de esas marcas (solo de los nombrados). Lista vacía devuelve ''.
 */
function _textoListaAtaquesDisponiblesClanCruzo_(miembros, celularPorTag, prestamoPorTag) {
  if (!miembros || !miembros.length) return '';
  // 22-nov-2026 (pedido de la usuaria): quienes aún no atacaron hoy (4 disponibles) van resumidos en una línea con su cantidad; solo se nombran los que ya empezaron (1 a 3 disponibles).
  var sinAtacar = miembros.filter(function(p) { return Number(p.faltantes) === 4; });
  var empezaron = miembros.filter(function(p) { return Number(p.faltantes) !== 4; });
  var t = _negritaWsp_('📋 Con ataques disponibles (' + miembros.length + ')') + '\n';
  t += '↳ Solo como referencia: en este clan ya no suman medallas.\n';
  if (sinAtacar.length > 0) {
    t += '▫ ' + sinAtacar.length + ' ' + (sinAtacar.length === 1 ? 'cuenta con' : 'cuentas con') + ' los 4 ataques disponibles.\n';
  }
  empezaron.forEach(function(p) {
    var wsp = celularPorTag && celularPorTag[p.tag] ? ' (ω)' : '';
    var prest = _sufijoPrestamo(prestamoPorTag && prestamoPorTag[p.tag]);
    t += '▫ ' + p.nombre + ' (' + p.faltantes + ')' + wsp + prest + '\n';
  });
  t += _textoLeyendaMarcasGuerra_(empezaron, celularPorTag, prestamoPorTag);
  t += '\n';
  return t;
}

/**
 * _textoLineaClanChatGeneral_(lista) [→ Contexto_Base_Web.md §PF461]
 * 14-nov-2026 (pedido de la usuaria): la única línea de resumen de un clan en el Chat General, p. ej. «🔄 2 reemplazables · 🔒 1 reservada con ataques pendientes». Reemplazables = los de `faltantes === 4`;
 * reservadas = el resto (1 a 3 pendientes), las mismas definiciones de `_textoGruposPendientesGuerra_()`. Una parte con 0 no se escribe. Devuelve la línea con su salto de línea, o '' si la lista está vacía.
 */
function _textoLineaClanChatGeneral_(lista) {
  var reemp = 0, reserv = 0;
  (lista || []).forEach(function(p) { if (Number(p.faltantes) === 4) reemp++; else reserv++; });
  var partes = [];
  if (reemp > 0) partes.push('🔄 ' + reemp + ' ' + (reemp === 1 ? 'reemplazable' : 'reemplazables'));
  if (reserv > 0) partes.push('🔒 ' + reserv + ' ' + (reserv === 1 ? 'reservada' : 'reservadas') + ' con ataques pendientes');
  return partes.length ? partes.join(' · ') + '\n' : '';
}

/**
 * _negritaWsp_(texto) [→ Contexto_Base_Web.md §PF459]
 * 14-nov-2026 (pedido de la usuaria): envuelve una línea en asteriscos para que salga en negrita al pegarla en WhatsApp (`*texto*`). Se quitan los asteriscos que ya trajera el texto (p. ej. en el nombre de un clan)
 * y los espacios de los bordes, porque WhatsApp no aplica la negrita si hay un espacio pegado a un asterisco. Texto vacío = ''. En la web los asteriscos se ven tal cual: la web no interpreta el texto del mensaje.
 */
function _negritaWsp_(texto) {
  var t = String(texto === undefined || texto === null ? '' : texto).replace(/\*/g, '').trim();
  return t ? '*' + t + '*' : '';
}

/**
 * _textoPasoMedianocheGuerra_() [→ Contexto_Base_Web.md §PF457]
 * 14-nov-2026: línea final del Mensaje de Guerra cuando ya pasó la medianoche de Lima: avisa que pasó la hora permitida (12:00 AM) y que hay más urgencia en completar los ataques cuanto antes.
 * A pedido de la usuaria NO menciona el cambio de día de guerra (4-5 a. m.) ni cuánto falta (la API no lo informa).
 */
function _textoPasoMedianocheGuerra_() {
  return '🚨 Ya pasó la hora permitida (12:00 AM): ¡completen sus ataques cuanto antes, es urgente!';
}

/**
 * _textoResumenCuposGuerra_(cupos, leyenda) [→ Contexto_Base_Web.md §PF455]
 * §PF460: `leyenda` (opcional, de `_textoLeyendaMarcasGuerra_()`) se agrega al final del resumen, antes de la línea separadora.
 * 14-nov-2026 (pedido de la usuaria): el resumen del inicio del Mensaje de Guerra de un clan: «43 reservadas» con dos líneas debajo («✅ 30 con ataques completos (28 activas y 2 fuera del clan)» y
 * «⏳ 13 con ataques pendientes (12 activas y 1 fuera del clan)», §PF458) y «07 cupos libres (2 reemplazables y 5 extras)», más una línea separadora. Los dos números de cabecera llevan dos dígitos. Sin datos del clan devuelve '' y el mensaje sale sin resumen.
 * §PF456: «fuera del clan» reemplaza a «inactivas» (es la palabra de la web; esas cuentas son las que ya no figuran como activas del clan: inactivas, pasadas a otro clan o sin registro en el Directorio).
 */
function _textoResumenCuposGuerra_(cupos, leyenda) {
  if (!cupos) return leyenda ? leyenda + '==============================\n' : ''; // §PF460: sin datos de cupos, la leyenda igual se muestra
  function pl(n, singular, plural) { return Number(n) === 1 ? singular : plural; }
  // §PF458: las reservadas se desglosan en ataques completos y ataques pendientes, y cada uno en activas y fuera del clan.
  function partes(act, fuera) { return '(' + act + ' ' + pl(act, 'activa', 'activas') + ' y ' + fuera + ' fuera del clan)'; }
  var t = _negritaWsp_('🔒 ' + _pad2_(cupos.reservadas) + ' ' + pl(cupos.reservadas, 'reservada', 'reservadas')) + '\n';
  t += '   ✅ ' + cupos.completas + ' con ataques completos ' + partes(cupos.completasActivas, cupos.completasFuera) + '\n';
  t += '   ⏳ ' + cupos.pendientes + ' con ataques pendientes ' + partes(cupos.pendientesActivas, cupos.pendientesFuera) + '\n';
  t += _negritaWsp_('➕ ' + _pad2_(cupos.libres) + ' ' + pl(cupos.libres, 'cupo libre', 'cupos libres') +
       ' (' + cupos.reemplazables + ' ' + pl(cupos.reemplazables, 'reemplazable', 'reemplazables') +
       ' y ' + cupos.extras + ' ' + pl(cupos.extras, 'extra', 'extras') + ')') + '\n';
  if (leyenda) t += leyenda; // §PF460: explicación de (ω) y del préstamo, al final del resumen
  t += '==============================\n';
  return t;
}

/**
 * _textoPuestoMedallasDia_(p) [→ Contexto_Base_Web.md §PF532]
 * 20-nov-2026 (pedido de la usuaria): las líneas del puesto en medallas del día para el Mensaje de Guerra (Particular y Chat General). `p` es el registro de `_puestoMedallasDiaPorClan_()` para ese clan; sin registro devuelve '' y el mensaje sale sin esta parte.
 * Primero la línea en negrita con las medallas de hoy y el puesto; debajo, la diferencia: si vamos 2.º, una línea con lo que nos falta para alcanzar al 1.º; si vamos 3.º o más abajo, una lista con lo que nos falta para alcanzar a CADA puesto por encima, del más cercano al 1.º (20-nov-2026, pedido de la usuaria); si vamos primeros, con cuántas medallas más nos alcanzaría el 2.º; si empatamos en el 1.º, con quién. Los asteriscos de los nombres se quitan para no romper la negrita de WhatsApp. Termina en salto de línea.
 */
function _textoPuestoMedallasDia_(p) {
  if (!p) return '';
  function nom(x) { return String((x && x.nombre) || '').replace(/\*/g, '').trim(); }
  function medallas(n) { return _fmt(n) + ' ' + (Number(n) === 1 ? 'medalla' : 'medallas'); }
  function nombres(lista) { var n = (lista || []).map(function(x) { return String(x || '').replace(/\*/g, '').trim(); }); return n.length > 1 ? n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1] : (n[0] || ''); }
  var t;
  if (p.puesto === 1 && p.empatadoCon) {
    t = _negritaWsp_('🥇 Medallas de hoy: ' + _fmt(p.medallas) + ' (empatamos en el 1.º puesto con ' + nom(p.empatadoCon) + ')') + '\n';
  } else if (p.puesto === 1) {
    t = _negritaWsp_('🥇 Medallas de hoy: ' + _fmt(p.medallas) + ' (vamos en el 1.º puesto)') + '\n';
    t += '   ' + nom(p.segundo) + ' (' + _fmt(p.segundo.medallas) + ') nos alcanzaría con ' + medallas(p.diferencia) + ' más.\n';
  } else {
    t = _negritaWsp_('🏅 Medallas de hoy: ' + _fmt(p.medallas) + ' (vamos en el ' + p.puesto + '.º puesto de ' + p.total + ')') + '\n';
    var esc = p.escalones || [];
    if (esc.length > 1) {
      t += '   Nos faltan:\n';
      for (var i = 0; i < esc.length; i++) {
        t += '   • ' + medallas(esc[i].diferencia) + ' para el ' + esc[i].puesto + '.º, ' + nombres(esc[i].nombres) + ' (' + _fmt(esc[i].medallas) + ')\n';
      }
    } else {
      t += '   ' + (Number(p.diferencia) === 1 ? 'Nos falta ' : 'Nos faltan ') + medallas(p.diferencia) + ' para alcanzar al 1.º, ' + nom(p.lider) + ' (' + _fmt(p.lider.medallas) + ').\n';
    }
  }
  return t;
}

/**
 * _textoGruposPendientesGuerra_(miembros, celularPorTag, prestamoPorTag, cupos) [→ Contexto_Base_Web.md §PF455]
 * 14-nov-2026 (pedido de la usuaria): los pendientes de un clan en dos grupos. «Reemplazables» = los que tienen los 4 ataques pendientes (no atacaron hoy, no usan cupo); «Reservadas activas con ataques pendientes» (§PF459; antes «Reservadas») = los que tienen de 1 a 3
 * pendientes (ya atacaron hoy y usan cupo). Los encabezados salen en negrita de WhatsApp (`_negritaWsp_()`). Dentro de cada grupo se conserva el orden que traen `miembros` (Faltantes desc. -> Rango -> Nombre), el icono de cada línea (🛑, ⚠, 🔹) y los sufijos (ω) y de préstamo.
 * Un grupo sin cuentas no lleva encabezado. Lo usan el mensaje de cada clan (Particular) y la sección de cada clan del Chat General.
 * §PF456: bajo cada encabezado va una frase que explica qué significa el grupo. La de Reemplazables cambia según los cupos extra del clan (`cupos.extras`: con extras, «pueden ser reemplazados por cuentas
 * extra»; sin extras, nadie puede cubrirlos y «necesitamos que ataquen ellos»; sin datos de cupos, la frase general). Las frases son las mismas pasada la medianoche: el día de guerra aún no cambia y se puede atacar (§PF456).
 */
function _textoGruposPendientesGuerra_(miembros, celularPorTag, prestamoPorTag, cupos) {
  var reemplazables = [];
  var reservadas = [];
  miembros.forEach(function(p) {
    if (Number(p.faltantes) === 4) reemplazables.push(p); else reservadas.push(p);
  });
  function lineas(lista) {
    var s = '';
    lista.forEach(function(p) {
      var icono = p.faltantes === 4 ? '🛑' : (p.faltantes >= 2 ? '⚠' : '🔹');
      var wsp   = celularPorTag[p.tag] ? ' (ω)' : '';
      var prest = _sufijoPrestamo(prestamoPorTag[p.tag]);
      s += icono + ' ' + p.nombre + ' (' + p.faltantes + ')' + wsp + prest + '\n';
    });
    return s;
  }
  var fraseReemp, fraseReserv;
  fraseReserv = 'Ya usan cupo (les faltan de 1 a 3 ataques): completen sus ataques.';
  if (cupos && cupos.extras > 0) {
    fraseReemp = 'Aún no usan cupo: si no atacan, pueden ser reemplazados por cuentas extra (hay ' + cupos.extras + ' cupo' + (cupos.extras === 1 ? '' : 's') + ' extra).';
  } else if (cupos) {
    fraseReemp = 'Aún no usan cupo y no quedan cupos extra para cubrirlos: necesitamos que ataquen ellos.';
  } else {
    fraseReemp = 'Aún no usan cupo: si no atacan, pueden ser reemplazados.';
  }
  var t = '';
  if (reemplazables.length > 0) {
    t += _negritaWsp_('🔄 REEMPLAZABLES · 4 ataques pendientes (' + reemplazables.length + ')') + '\n↳ ' + fraseReemp + '\n' + lineas(reemplazables);
  }
  if (reservadas.length > 0) {
    if (t) t += '\n';
    t += _negritaWsp_('🔒 RESERVADAS ACTIVAS CON ATAQUES PENDIENTES (' + reservadas.length + ')') + '\n↳ ' + fraseReserv + '\n' + lineas(reservadas);
  }
  return t;
}

/**
 * _textoGuerraJuego_(miembros) [→ Contexto_Base_Web.md §PF588, §PF589]
 * Función pura (no toca hojas ni Drive). miembros: pendientes de UN clan, cada uno { nombre, faltantes, rango, tag }.
 * Devuelve UN solo texto plano (sin formato de WhatsApp ni emojis): «Pendientes: Ana 4, Luis 3». Un solo mensaje por clan, sin partirlo ni cortar nombres (§PF589: antes se partía en filas de JUEGO_LIMITE_CARACTERES_MENSAJE, un valor supuesto que se eliminó).
 * Orden: más faltantes primero, luego rango y nombre (el del Mensaje de Guerra). Sin pendientes devuelve ''.
 */
function _textoGuerraJuego_(miembros) {
  var lista = (miembros || []).slice().sort(function (a, b) {
    var fa = Number(a.faltantes) || 0, fb = Number(b.faltantes) || 0;
    if (fb !== fa) return fb - fa;
    var rA = _ordenRango(a.rango), rB = _ordenRango(b.rango);
    if (rA !== rB) return rA - rB;
    return String(a.nombre || '').localeCompare(String(b.nombre || ''));
  });
  if (!lista.length) return '';
  var items = lista.map(function (m) {
    var nom = String(m.nombre === undefined || m.nombre === null ? '' : m.nombre).replace(/\s+/g, ' ').trim();
    if (!nom) nom = String(m.tag || '').trim();
    return nom + ' ' + (Number(m.faltantes) || 0);
  });
  return 'Pendientes: ' + items.join(', ');
}

/**
 * _textoGruposFueraClanGuerra_(lista) [→ Contexto_Base_Web.md §PF462]
 * 14-nov-2026 (pedido de la usuaria): las cuentas fuera del clan de un clan en dos grupos: «con ataques pendientes» (1 a 3 ataques hechos hoy; entre paréntesis, los que les faltan, igual que en el Mensaje de Guerra)
 * y «con ataques completos» (4 o más). Pendientes: faltantes desc. -> nombre; completos: por nombre. Cada línea lleva (ω) si la cuenta tiene celular registrado y, al final, el motivo por el que ya no figura en el clan
 * (`_textoMotivoFueraClanGuerra_()`). Un grupo vacío no lleva encabezado. `lista` = [{ nombre, ataquesHoy, tieneWsp, motivo, clanActual }].
 */
function _textoGruposFueraClanGuerra_(lista) {
  var pend = [], comp = [];
  (lista || []).forEach(function(p) { if (Number(p.ataquesHoy) >= 4) comp.push(p); else pend.push(p); });
  function porNombre(a, b) { return String(a.nombre).localeCompare(String(b.nombre)); }
  pend.sort(function(a, b) {
    var fa = 4 - Number(a.ataquesHoy), fb = 4 - Number(b.ataquesHoy);
    if (fb !== fa) return fb - fa;
    return porNombre(a, b);
  });
  comp.sort(porNombre);
  var t = '';
  if (pend.length > 0) {
    t += _negritaWsp_('⏳ CON ATAQUES PENDIENTES (' + pend.length + ')') + '\n↳ Ya usan cupo y les faltan ataques.\n';
    pend.forEach(function(p) {
      var falta = 4 - Number(p.ataquesHoy);
      t += (falta >= 2 ? '⚠' : '🔹') + ' ' + p.nombre + ' (' + falta + ')' + (p.tieneWsp ? ' (ω)' : '') + _textoMotivoFueraClanGuerra_(p) + '\n';
    });
  }
  if (comp.length > 0) {
    if (t) t += '\n';
    t += _negritaWsp_('✅ CON ATAQUES COMPLETOS (' + comp.length + ')') + '\n↳ Ya hicieron sus 4 ataques de hoy.\n';
    comp.forEach(function(p) {
      t += '✅ ' + p.nombre + (p.tieneWsp ? ' (ω)' : '') + _textoMotivoFueraClanGuerra_(p) + '\n';
    });
  }
  return t;
}

/**
 * _textoMotivoFueraClanGuerra_(p) [→ Contexto_Base_Web.md §PF462]
 * 14-nov-2026: sufijo con el motivo por el que la cuenta ya no figura como activa del clan (`motivo` de _getParticipacionHoyGuerra(), §PF344): 'inactiva' -> « — inactiva»; 'otroClan' -> « — ahora en <clan>»;
 * 'sinDirectorio' -> « — sin registro»; cualquier otro valor -> ''.
 */
function _textoMotivoFueraClanGuerra_(p) {
  var m = String((p && p.motivo) || '');
  if (m === 'inactiva') return ' — inactiva';
  if (m === 'otroClan') return ' — ahora en ' + (String(p.clanActual || '').trim() || 'otro clan');
  if (m === 'sinDirectorio') return ' — sin registro';
  return '';
}

/**
 * _textoLeyendaFueraClanGuerra_(lista) [→ Contexto_Base_Web.md §PF462]
 * 14-nov-2026: leyenda de «(ω)» para el mensaje «Guerra fuera del clan»; solo si alguna cuenta de `lista` tiene celular registrado. Devuelve '' o la línea con su salto de línea.
 */
function _textoLeyendaFueraClanGuerra_(lista) {
  var hay = (lista || []).some(function(p) { return p.tieneWsp === true; });
  return hay ? '📌 (ω) = tiene celular o usuario de WhatsApp registrado: se le puede etiquetar.\n' : '';
}

/**
 * _clanCruzoMetaPorTag(clanTag) [→ Contexto_Base_Web.md §30B006]
 * PF407 (tanda 3): antes _clanCruzoMetaPorNombre(nombreClan), que comparaba el nombre contra la caché de cada clan; ahora busca la caché del Tag directamente. Mismo criterio de antes: coliseo nunca cuenta y la meta es META_GUERRA_PROGRESO.
 */
function _clanCruzoMetaPorTag(clanTag) {
  try {
    var tag = String(clanTag || '').trim().toUpperCase();
    if (!tag) return false;
    if (tag.charAt(0) !== '#') tag = '#' + tag;
    if (CFG.TERNA_TAGS.indexOf(tag) < 0) return false;
    var clanData = _getClanCache(tag);
    if (!clanData || !clanData.info) return false;
    var rr = clanData.riverrace;
    if (!rr || !rr.clan) return false;
    // TANDA 9 (21-sep-2026): en la semana de COLISEO los barcos no avanzan y [→ Contexto_Base_Web.md §30B007]
    if (String(rr.periodType || '') === 'colosseum') return false;
    var progreso = Number(rr.clan.fame);
    return isFinite(progreso) && progreso >= META_GUERRA_PROGRESO;
  } catch (e) {
    Logger.log('[Mensajes] No se pudo evaluar si el clan cruzó la meta (' + clanTag + '): ' + e.message);
  }
  return false;
}

// --- Tema: hoja Mensajes (categorías, plantillas y formato) ---

function _getOrdenMensajesCategoria() {
  var mapa = {};
  var lista = CFG.MENSAJES_ORDEN_CATEGORIAS || [];
  for (var i = 0; i < lista.length; i++) {
    mapa[String(lista[i]).trim().toLowerCase()] = i;
  }
  return mapa;
}

/**
 * _getPlantillasParaMensajes(ss) [→ Contexto_Base_Web.md §30B037]
 */
function _getPlantillasParaMensajes(ss) {
  var estaticas = _leerEntradasIndicePorTipo('Estático');
  var out = [];
  for (var i = 0; i < estaticas.length; i++) {
    var categoria    = String(estaticas[i].categoria    || '').trim();
    var subcategoria = String(estaticas[i].subcategoria || '').trim();
    var clan         = String(estaticas[i].clan         || '').trim();
    var contenido    = String(estaticas[i].contenido    || '');
    if (!categoria || !contenido) continue;
    out.push({ categoria: categoria, subcategoria: subcategoria, clan: clan, contenido: contenido });
  }
  return out;
}

/**
 * _agregarCategoriaAExtra(ss, categoria) [→ Contexto_Base_Web.md §30B029]
 */
function _agregarCategoriaAExtra(ss, categoria) {
  var sh = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (!sh) return 9999;

  // PF141 (21-oct-2026): antes la columna estaba fija en 12 (L), que desde que se agregaron Mostrar_S/Mostrar_D es Rangos; la
  // columna Categoría es la N (14). Ahora se busca por el encabezado «Categoría» (con la N como respaldo).
  var COL_CATEGORIA = _colCategoriaExtra_(sh);
  var categoriaLower = String(categoria).toLowerCase();

  var lastRowSheet = sh.getLastRow();
  var valoresActuales = [];
  if (lastRowSheet >= 2) {
    var colVals = sh.getRange(2, COL_CATEGORIA, lastRowSheet - 1, 1).getValues();
    for (var k = 0; k < colVals.length; k++) {
      var vv = String(colVals[k][0] || '').trim();
      if (vv !== '') valoresActuales.push(vv);
    }
  }

  // PF141: si la categoría ya está en la columna, no se vuelve a agregar (antes se agregaba una copia en cada corrida de
  // Mensajes). Se devuelve la posición que ya tiene.
  for (var ex = 0; ex < valoresActuales.length; ex++) {
    if (valoresActuales[ex].toLowerCase() === categoriaLower) return ex;
  }

  // Por defecto: al final. Si hay anclas para esta categoría, se busca la
  // última ancla presente y se inserta justo después de ella.
  var posInsercion = valoresActuales.length;
  var anclas = CATEGORIAS_ANCLA_EXTRA[categoriaLower];
  if (anclas) {
    for (var ai = 0; ai < valoresActuales.length; ai++) {
      if (anclas.indexOf(valoresActuales[ai].toLowerCase()) >= 0) posInsercion = ai + 1;
    }
  }

  valoresActuales.splice(posInsercion, 0, categoria);

  try {
    var nuevaColumna = valoresActuales.map(function (v) { return [v]; });
    sh.getRange(2, COL_CATEGORIA, nuevaColumna.length, 1).setValues(nuevaColumna);
    Logger.log('[Mensajes] Categoría nueva "' + categoria + '" agregada a Extra (columna ' + colLetter(COL_CATEGORIA) + ', posición ' + (posInsercion + 1) + ' de ' + nuevaColumna.length + ').');
  } catch(e) {
    Logger.log('[Mensajes] Error agregando categoría "' + categoria + '" a Extra: ' + e.message);
  }

  return posInsercion;
}

/**
 * _colCategoriaExtra_(sh) [→ Contexto_Base_Web.md §PF141]
 * Número de columna (base 1) del encabezado «Categoría» de la hoja Extra. Si no se encuentra, usa COL_EXTRA_CATEGORIA (44_BotWhatsApp.gs; 14 = N).
 */
function _colCategoriaExtra_(sh) {
  var respaldo = (typeof COL_EXTRA_CATEGORIA === 'number') ? COL_EXTRA_CATEGORIA : 14;
  try {
    var ultima = sh.getLastColumn();
    if (ultima < 1) return respaldo;
    var encabezados = sh.getRange(1, 1, 1, ultima).getValues()[0];
    for (var c = 0; c < encabezados.length; c++) {
      var h = String(encabezados[c] || '').trim().toLowerCase().replace('í', 'i');
      if (h === 'categoria') return c + 1;
    }
  } catch (e) {
    Logger.log('[Mensajes] No se pudo leer el encabezado de Extra (' + e.message + '); se usa la columna ' + respaldo + '.');
  }
  return respaldo;
}

/**
 * _aplicarFormatoCondicionalMensajes(sh, numFilas)
 * Aplica color de fondo por Categoría (columna 8 = Categoría).
 */
function _aplicarFormatoCondicionalMensajes(sh, numFilas) {
  if (numFilas === 0) return;
  var dataRange = sh.getRange(2, 1, numFilas, MENSAJES_TOTAL_COLS);
  var colCat = colLetter(MC.CATEGORIA); // columna Categoría

  var rules = [];
  for (var cat in CFG.MENSAJES_TIPO_BG) {
    rules.push(
      SpreadsheetApp.newConditionalFormatRule()
        .whenFormulaSatisfied('=$' + colCat + '2="' + cat + '"')
        .setBackground(CFG.MENSAJES_TIPO_BG[cat])
        .setRanges([dataRange])
        .build()
    );
  }
  _tryCondFmt(sh, rules);
}

// --- Tema: datos de clan para el menú dinámico ---

// Helpers de datos [→ Contexto_Base_Web.md §30B030]

/**
 * _getNombresClanesOrdenados(ss, clanOrden) [→ Contexto_Base_Web.md §30B032]
 */
function _getNombresClanesOrdenados(ss, clanOrden) {
  var sh = ss.getSheetByName(CFG.SHEETS.CLAN);
  if (!sh || sh.getLastRow() < 2) return [];
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues();
  return data.map(function(r) { return String(r[2] || '').trim(); }).filter(Boolean);
}

/**
 * _getDatosClanHoja(ss) [→ Contexto_Base_Web.md §30B031]
 */
function _getDatosClanHoja(ss) {
  var sh = ss.getSheetByName(CFG.SHEETS.CLAN);
  var mapa = {};
  if (!sh || sh.getLastRow() < 2) return mapa;
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, CC.CONDICION).getValues();
  var headers = sh.getRange(1, 1, 1, CC.CONDICION).getValues()[0];
  var mapasMinG = _getMinGClanMaps(); // 6-nov-2026 (tanda 7b-1): el Min_G de cada clan de la hoja Clan se busca por su Tag y, de respaldo, por nombre
  var minGByTag = mapasMinG.byTag;
  var minGByNombre = mapasMinG.byNombre;

  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    var nombre = String(r[CC.NOMBRE - 1] || '').trim();
    if (!nombre) continue;
    var condicion = String(r[CC.CONDICION - 1] || '').trim();
    var subcategoria = (condicion.toLowerCase() === 'vetado') ? 'Vetado' : 'Terna';
    mapa[nombre.toLowerCase()] = {
      nombre:         nombre,
      subcategoria:   subcategoria,
      clanTag:        r[CC.CLAN_TAG     - 1],
      lider:          r[CC.LIDER        - 1],
      miembros:       r[CC.MIEMBROS     - 1],
      minG:           (minGByTag[String(r[CC.CLAN_TAG - 1] || '').trim()] !== undefined) ? minGByTag[String(r[CC.CLAN_TAG - 1] || '').trim()] : ((minGByNombre[nombre] !== undefined) ? minGByNombre[nombre] : CFG.MIN_G_DEFAULT),
      trofeos:        r[CC.TROFEOS      - 1],
      liga:           r[CC.LIGA         - 1],
      requerimiento:  r[CC.REQUERIMIENTO- 1],
      copas:          r[CC.COPAS        - 1],
      donaciones:     r[CC.DONACIONES   - 1],
      tipo:           r[CC.TIPO         - 1],
      pais:           r[CC.PAIS         - 1],
      descripcion:    r[CC.DESCRIPCION  - 1],
      royaleApi:      r[CC.ROYALE_API   - 1],
      cwStats:        r[CC.CW_STATS     - 1],
      app:            r[CC.APP          - 1],
      renderClans:    r[CC.RENDER_CLANS    - 1],
      renderMembers:  r[CC.RENDER_MEMBERS  - 1],
      renderRiverrace:r[CC.RENDER_RIVERRACE- 1],
      renderPlayers:  r[CC.RENDER_PLAYERS  - 1],
      condicion:      condicion,
    };
  }
  return mapa;
}

/**
 * _formatearInfoClan(info)
 * Construye el texto de "Información sobre el clan" a partir de los datos de la hoja Clan.
 */
function _formatearInfoClan(info) {
  var lineas = [];
  lineas.push('ClanTag: ' + (info.clanTag       || ''));
  lineas.push('Nombre: '  + (info.nombre         || ''));
  lineas.push('Líder: '   + (info.lider          || ''));
  lineas.push('Miembros: '+ _fmt(info.miembros));
  lineas.push('Min_G: '   + _fmt(info.minG));
  lineas.push('Trofeos de guerra: ' + _fmt(info.trofeos));
  lineas.push('Liga: '    + (info.liga           || ''));
  lineas.push('Requerimiento: ' + _fmt(info.requerimiento));
  lineas.push('Copas: '   + _fmt(info.copas));
  lineas.push('Donaciones: ' + _fmt(info.donaciones));
  lineas.push('Tipo: '    + (info.tipo           || ''));
  lineas.push('País: '    + (info.pais           || ''));
  lineas.push('Descripción: ' + (info.descripcion|| ''));
  lineas.push('RoyaleApi: '  + (info.royaleApi   || ''));
  lineas.push('CWStats: '    + (info.cwStats      || ''));
  lineas.push('App: '        + (info.app          || ''));
  lineas.push('Render (clans): '     + (info.renderClans     || ''));
  lineas.push('Render (members): '   + (info.renderMembers   || ''));
  lineas.push('Render (riverrace): ' + (info.renderRiverrace || ''));
  lineas.push('Render (players): '   + (info.renderPlayers   || ''));
  return lineas.join('\n');
}

/** Formatea un número con separadores de miles, o devuelve '' si vacío. */
function _fmt(v) {
  if (v === '' || v === null || v === undefined) return '';
  var n = Number(v);
  if (isNaN(n)) return String(v);
  return n.toLocaleString('es-PE');
}
