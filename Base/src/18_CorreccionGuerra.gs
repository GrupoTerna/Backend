// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 31-oct-2026): primero las constantes y variables globales; luego, por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Informes (solo leen y registran); generarGuerraDesglose() (§PF437 fase 2) escribe Guerra_Desglose.csv y Battlelog_Capturas.csv, sin tocar la hoja Guerra
//    - Aplicar las correcciones desde Control_2 (aplicarCorreccionGuerraATodasLasTemporadas() corre por tandas: cadena CORRGUERRA, §PF358)
//    - Auditorías de la guerra reconstruida
//    - Completar el domingo y reparar la semana desde el JSON de RoyaleAPI
//    - Cerrar las contradicciones de clan terminado de Revision_Guerra.csv (§PF357)
//  Parte 2 — Funciones que no se corren a mano
//    - Fame: combinaciones posibles por día
//    - Overlay de correcciones (CSV): lectura, escritura y formato
//    - Fuente de guerra y temporadas de RoyaleAPI
//    - Aplicar las correcciones (motor)
//    - Reparto, reconstrucción y cobertura
//    - Reparto del domingo y corrección con ClanTag
//    - Battlelog contra guerra (incluye las ayudas de Guerra_Desglose.csv y Battlelog_Capturas.csv, §PF437 fase 2)
//    - Hoja contra correcciones
//    - Domingo y semana desde el JSON de RoyaleAPI
// Dentro de cada tema, en el orden en que se espera ejecutarlas. Al reordenar no se cambió el código de ninguna función.
// Se tomaron como manuales las funciones sin parámetros y sin llamadas desde otro lugar (deducción de Claude, a confirmar), incluidas _auditarReconstruccionesGuerraSospechosas y _eliminarFilasReconstruidasDeCSV.
// Las variables globales que estaban entre las funciones subieron a la zona de constantes y variables.

// ==============================================================================
// 18_CorreccionGuerra.gs
// Correcciones manuales de guerra aplicadas desde Control_2 (overlay de ajustes).
// ==============================================================================

// AVISOS ABIERTOS (18_CorreccionGuerra.gs) — pendientes de confirmar por el usuario [→ Contexto_Base_Web.md §18B001]

// ----- Variables y constantes -----

// Índices de columna (1-based) — Correcciones_Guerra.csv en FORMATO LARGO (el de antes de §PF164): desde el 22-oct-2026 el archivo se escribe en formato ancho y estos índices solo sirven para leer/migrar el formato largo. [→ Contexto_Base_Web.md §18B002]
var CGC = {
  NUM: 1, TEMPORADA: 2, SEMANA: 3, TAG: 4,
  ATAQUES_SEMANA: 5, BARCOS: 6, FAME: 7, ACTUALIZADO: 8,
  APROBACION: 9, IMPLEMENTACION: 10,
  CLAN_TAG: 11
};

var CGC_TOTAL_COLS = 11;

var CORRECCIONES_GUERRA_CSV = 'Correcciones_Guerra.csv';

// TABLA DE FAME POSIBLE DE UN DIA COMPLETO (Fase 15, Tanda 3, sub-tanda 3.1, [→ Contexto_Base_Web.md §18B003]
var FAME_PVP_GANA = 200;     // CW_Battle_1v1 ganada

var FAME_PVP_PIERDE = 100;   // CW_Battle_1v1 perdida

var FAME_BARCO_GANA = 125;   // boatBattle ganado (pregunta 50, cerrada)

var FAME_BARCO_PIERDE = 75;  // boatBattle perdido

var FAME_MAZOS_POR_DIA = 4;  // mazos (ataques) por jugador y dia de guerra, sumando todos sus clanes

// Duelo: maximo UNO por dia; usa 2 o 3 mazos (la 3.ª batalla solo existe si queda 1-1).
// Cada batalla de duelo gana 250 / pierde 100. Resultado «g-p» = ganadas-perdidas.
var FAME_DUELO_RESULTADOS = [
  { etiqueta: '0-2', mazos: 2, fame: 200 },
  { etiqueta: '2-0', mazos: 2, fame: 500 },
  { etiqueta: '1-2', mazos: 3, fame: 450 },
  { etiqueta: '2-1', mazos: 3, fame: 600 }
];

// 3.3b -- CONEXION DEL REPARTO DEL DOMINGO SIN ClanTag CON LA ESCRITURA [→ Contexto_Base_Web.md §18B011]
// Interruptor (decision de Claude, PENDIENTE DE CONFIRMAR): true = una correccion del [→ Contexto_Base_Web.md §18B012]
var CORRECCION_SIN_CLANTAG_REPARTO_DOMINGO = true;

// 3.3c-2b: true = las correcciones que traen ClanTag escriben cada clan con su valor [→ Contexto_Base_Web.md §18B013]
var CORRECCION_CON_CLANTAG_POR_CLAN = true;

var REVISION_GUERRA_CSV = 'Revision_Guerra.csv';

var REVISION_GUERRA_ENCABEZADO = ['N°', 'Fecha', 'Temporada', 'Semana', 'Tag', 'Nombre', 'Tipo', 'Motivo', 'Detalle', 'Estado'];

// §PF313 (PF307 punto 4, §PF253 punto 1): registro de contradicciones entre filas de Correcciones_Guerra.csv. [→ Contexto_Base_Web.md §PF313]
var CGW_CONTRADICCION_TIPO = 'Contradicción';      // columna «Tipo» de Revision_Guerra.csv
var CGW_CONTRADICCION_ESTADO = 'Pendiente';        // columna «Estado» de lo que no se resolvió solo
var CGW_CASOC_MAX_REVISION = 100;                   // §PF534: tope de filas del caso C que van a Revision_Guerra.csv por corrida (si Tampermonkey fallara de forma sistemática, no se inunda); lo demás solo cuenta y se registra en el log
var CGW_CONTRADICCIONES_MAX_LINEAS = 200;          // tope de líneas que viajan en la respuesta (el resto solo cuenta)
var CGW_MIN_JUGADORES_COBERTURA = 5;               // §PF436: un día cuenta como «cubierto» para un clan si hay al menos 5 jugadores distintos con fila real ese día; con menos se toma como un día sin registro (la ausencia de un jugador no prueba nada)
var CGW_MAX_ATAQUES_SIN_FAME = 4;                 // §PF357: clan que cruzó la meta el domingo: el domingo no da fame: cuentan todos sus ataques (máximo 4) o ninguno (decisión de la usuaria, 4-nov-2026)
// §PF357 (5-nov-2026): contradicciones de Revision_Guerra.csv que la usuaria resolvió con la regla del clan terminado; las cierra cerrarContradiccionesClanTerminado() [→ Contexto_Base_Web.md §PF357]
var CGW_CONTRADICCIONES_CERRAR_PF357 = [
  { temporada: 7,  semana: 1, tag: '#VY0UJ82PV', ataques: 16, fame: 1325, barcos: 1 },   // N° 912 al 4-nov-2026
  { temporada: 19, semana: 1, tag: '#V9P20U8RC', ataques: 15, fame: 1200, barcos: 0 }    // N° 913 al 4-nov-2026
];
var CGW_MAX_SEMANAS_VERIFICAR_CIERRE = 5;           // §PF357: semanas distintas por corrida cuyos currentriverrace se leen de Drive para verificar el cierre (leer una semana son miles de archivos); el resto queda «sin verificar»
// §PF358 (4-nov-2026): cadena por tandas de aplicarCorreccionGuerraATodasLasTemporadas() (id CORRGUERRA; regla 0.10 de la skill). NOMBRES_PASOS_CORRGUERRA va en el mismo orden que PASOS_CORRGUERRA. [→ Contexto_Base_Web.md §PF358]
var PASOS_CORRGUERRA = [
  function () { _cgwPasoCorrGuerraCache_(); },
  function () { return _cgwPasoCorrGuerraAplicar_(); },
  function () { _cgwPasoCorrGuerraControl_(); },
  function () { _cgwPasoCorrGuerraControl2_(); }
];
var NOMBRES_PASOS_CORRGUERRA = [
  'Caché de clanes: refrescar → caché al día (si falla, se continúa igual)',
  'Correcciones de Guerra: aplicar por temporada y por jugador-semana → hoja Guerra o Backup_Guerra.csv corregidos y Revision_Guerra.csv al día',
  'Hoja Control: repintar → Control al día con la guerra corregida',
  'Hoja Control_2: repintar → Control_2 al día con la guerra corregida'
];
var CGW_REGRESO_HUECO_DIAS = 7;                    // §PF314 (PF253 opción B): un hueco de 7 días o más sin clan Terna cuenta como «salió y regresó»
var _CGW_MITADES_SEMANA_CACHE_ = null;             // §PF313: sumas de dos días de guerra, para comprobar semanas completas
var _CGW_VECTORES_DIA_CACHE_ = null;               // §PF357 punto 15: estados posibles de un día como cantidades de ataques de cada puntuación (a a f, §PF438)

// 3.5a -- RESUMEN PURO DEL BATTLELOG POR DIA DE GUERRA Y POR CLAN (Fase 15, Tanda 3, [→ Contexto_Base_Web.md §18B034]
// Indices base 0 dentro de una fila de BLS_HEADERS (N° es el 0).
var BLG_COL = {
  TAG: 1, NOMBRE: 2, BATTLETIME: 3, TIPO: 4, CLAN_TAG: 5, CLAN_NOMBRE: 6,
  CORONAS_PROPIAS: 9, CORONAS_RIVAL: 10, RONDAS_DUELO: 11, BARCO_GANADO: 12,
  PRIMERA_COMPARABLE: 5, ULTIMA_COMPARABLE: 14,
  // NUEVO (4-oct-2026): LadoBarco = boatBattleSide crudo del JSON (06_Battlelogs_Siembra.gs). Las filas viejas
  // pueden ser mas cortas (17 columnas) o traerlo vacio: se leen como «sin lado».
  LADO_BARCO: 17
};

// Dias de guerra por semana (jueves=0 a domingo=3).
var BLG_DIAS_GUERRA = 4;

// Ventana en la que cada clan cambia de PeriodIndex: 09:00 a 10:00 UTC (04:00 a 05:00 Lima). La hora [→ Contexto_Base_Web.md §18B035]
var BLG_VENTANA_CAMBIO_UTC = { desde: 9, hasta: 10 };

// Fame de cada ronda de un duelo (seccion 2 del bloque de contexto; coincide con FAME_DUELO_RESULTADOS).
var BLG_FAME_RONDA_DUELO_GANA = 250;

var BLG_FAME_RONDA_DUELO_PIERDE = 100;

// 9-nov-2026 (§PF437, fase 1): campos del desglose por puntuación de los ataques (mazos) que trae el battlelog. duelo250 y duelo100 son rondas de duelo ganadas y perdidas; pvp200 y pvp100, batallas de PvP; barco125 y barco75, ataques de barco; sinResolver, ataques cuyo resultado el log no permite saber (empate de coronas, ronda sin dato, barco sin resultado); duelosSinLeer, duelos cuyas rondas no se pudieron leer (cuentan 2 o 3 ataques). [→ Contexto_Base_Web.md §PF437]
var BLG_DESGLOSE_CAMPOS = ['duelo250', 'duelo100', 'pvp200', 'pvp100', 'barco125', 'barco75', 'sinResolver', 'duelosSinLeer'];

// 3.5b-2b -- COBERTURA DEL LOG (Fase 15, Tanda 3, 4-oct-2026, parte 59). Ver la seccion 26 del bloque [→ Contexto_Base_Web.md §18B045]
// Mejor cobertura primero (se usa para elegir entre varios JSON de un mismo Tag).
var BLG_COBERTURA_RANGO = { 'completa': 5, 'en-curso': 4, 'parcial': 3, 'ninguna': 2, 'futuro': 1, 'sin-dato': 0 };

// Presupuesto de tiempo para leer JSON dentro de una ejecucion del informe (los JSON pesan unos 290 KB cada uno).
var BLG_COBERTURA_PRESUPUESTO_MS = 240000;

// 3.5b-1 -- COMPARAR EL BATTLELOG CON LA HOJA GUERRA Y DECIDIR LAS AMBIGUAS POR CUPO [→ Contexto_Base_Web.md §18B051]
// Nombre corto de cada dia de guerra (indice 0..3 = jueves..domingo), para el log.
var BLG_DIAS_NOMBRE = ['Jue', 'Vie', 'Sab', 'Dom'];

// Maximo de lineas de detalle que imprime el informe (el resumen siempre se imprime completo).
var BLG_INFORME_MAX_LINEAS = 80;

// §PF437 fase 2 (9-nov-2026): Guerra_Desglose.csv (una fila por jugador, semana de guerra y clan Terna, con los cuatro días en bloques; formato ancho del 10-nov-2026) y Battlelog_Capturas.csv (qué cubre cada captura). [→ Contexto_Base_Web.md §PF437]
var GDS_CSV_NOMBRE = 'Guerra_Desglose.csv';
var GDS_CAPTURAS_CSV_NOMBRE = 'Battlelog_Capturas.csv';
// FORMATO ANCHO (10-nov-2026, pedido de la usuaria; [→ Contexto_Base_Web.md §PF442]): UNA fila por jugador, semana de guerra y clan Terna, con los cuatro días en bloques J, V, S y D como su tabla de 180 filas (§PF438).
// Bloque principal, igual a la tabla: por día Duelo 250, Duelo 100, PvP 200, PvP 100, Barcos 125, Barcos 75 y Total (solo el domingo lleva además «Sin Medallas»), luego Total Ataques, Tipo de día, Barcos J…D y Total, Medallas J…D y Total.
// Después, por día, lo que el desglose ya tenía y la tabla no: DiaGuerra, PeriodIndex, Origen, AtaquesAcum, BarcosAcum, FameAcum (los acumulados de la semana que trae la hoja Guerra; AtaquesAcum = AtaquesSemana desde el 13-nov-2026, §PF448), FuenteDesglose, Combinaciones, ConsistenciaValores, CoberturaLog y BattlelogArchivo, BattlelogDescargado y BattlelogDesde.
var GDS_DIAS = ['J', 'V', 'S', 'D'];
var GDS_HEADERS = (function () {
  var h = ['N°', 'Temporada', 'Semana', 'ClanTag', 'Clan', 'Tag', 'Nombre'], i, d;
  for (i = 0; i < GDS_DIAS.length; i++) {
    d = GDS_DIAS[i];
    h.push(d + ' Duelo 250', d + ' Duelo 100', d + ' PvP 200', d + ' PvP 100', d + ' Barcos 125', d + ' Barcos 75');
    if (i === GDS_DIAS.length - 1) h.push(d + ' Sin Medallas');   // los ataques sin medallas solo existen el domingo (§PF438 punto 2)
    h.push(d + ' Total');
  }
  h.push('Total Ataques', 'Tipo de día');
  h.push('Barcos J', 'Barcos V', 'Barcos S', 'Barcos D', 'Barcos Total');
  h.push('Medallas J', 'Medallas V', 'Medallas S', 'Medallas D', 'Medallas Total');
  for (i = 0; i < GDS_DIAS.length; i++) {
    d = GDS_DIAS[i];
    h.push(d + ' DiaGuerra', d + ' PeriodIndex', d + ' Origen', d + ' AtaquesAcum', d + ' BarcosAcum', d + ' FameAcum',
      d + ' FuenteDesglose', d + ' Combinaciones', d + ' ConsistenciaValores', d + ' CoberturaLog', d + ' BattlelogArchivo', d + ' BattlelogDescargado', d + ' BattlelogDesde');
  }
  for (i = 0; i < GDS_DIAS.length; i++) h.push(GDS_DIAS[i] + ' Comprobada');   // §PF437 F3 (15-nov-2026): al final, para no mover ninguna columna anterior
  return h;
})();
var GDS_COMPROBADA_BATTLELOG = 'Valores + Battlelog';   // §PF437 F3: día con desglose exacto del battlelog que coincide con la hoja
var GDS_COMPROBADA_VALORES = 'Valores';   // §PF437 F3 (21-nov-2026, §PF546 punto 12): semana del jugador con la fame igual al total de RoyaleAPI (perfil) y todos sus días «Único» o «Battlelog»
var GDS_CAMPOS_VALOR = ['duelo250', 'duelo100', 'pvp200', 'pvp100', 'barco125', 'barco75', 'sinFame'];   // en el orden de las columnas DueloGanadas … SinFame
var GDS_CAPTURAS_HEADERS = ['Tag', 'Archivo', 'Descargado', 'EntradaMasAntigua', 'EntradaMasNueva', 'Entradas'];
var GDS_MAX_COMBINACIONES_TEXTO = 6;                // combinaciones que se escriben en la celda «Combinaciones» (el resto se cuenta)
var GDS_PRESUPUESTO_CAPTURAS_MS = 200000;           // tiempo máximo de cada ejecución para leer JSON de capturas nuevas
var _GDS_COMB_DIA_CACHE_ = {};                      // combinaciones posibles de un día, por (ataques, fame, barcos)
var GDS_MARCA_BACKUP_CONTRADICHO = 'Backup contradicho por JSON';   // §PF445 (d): marca que se agrega a ConsistenciaValores cuando la fame acumulada del backup queda fuera del rango de los JSON de CurrentRiverRace
var _GDS_TRIPLES_DIA_CACHE_ = {};                   // ternas [ataques, fame, barcos] posibles de un día (§PF445), una lista para jueves a sábado ('n') y otra para el domingo ('d')

// OVERLAY — lectura y escritura de Correcciones_Guerra.csv [→ Contexto_Base_Web.md §18B092]
// FORMATO ANCHO DEFINITIVO (22-oct-2026, pedido de la usuaria; [→ Contexto_Base_Web.md §PF164]).
// Correcciones_Guerra.csv pasa de una fila por (temporada, semana, jugador, clan) a UNA fila por (temporada, semana, jugador):
//   N°, Actualizado, Temporada, Semana, Tag,
//   Ataques <clan1..clanN>, Ataques Externo, Ataques RoyaleAPI, Barcos ..., Medallas ...,
//   Aprobación, Implementación, Origen RoyaleAPI, Clan RoyaleAPI (PF183 act. 16)
// En memoria NADA cambia: el mapa sigue siendo «temporada|semana|clanTag|tag» (clanTag '' = el perfil) y los consumidores
// (17, 18, 23, 47) no se enteran; solo cambia la capa que lee y escribe el CSV (este bloque).
// Reglas: (a) una fila por temporada, semana y jugador; (b) el Log actualiza las columnas de cada clan; (c) la columna RoyaleAPI
// la actualiza la visita al perfil; (d) Externo = RoyaleAPI - suma de los clanes, solo si la suma es menor; vacío en los demás casos.
// «Origen RoyaleAPI» dice de dónde salió esa columna: «perfil» (la mandó la fase de perfiles) o «desconocido» (no se puede asegurar). §PF244: si la fila no tiene perfil pero sí datos de un clan, dice «sin perfil: Log/Analytics».
var CGW_MAGNITUDES = [
  { nombre: 'Ataques',  campo: 'ataquesSemana' },
  { nombre: 'Barcos',   campo: 'barcos' },
  { nombre: 'Medallas', campo: 'fame' }
];

var CGW_ORIGEN_PERFIL = 'perfil';

// §PF552 (21-nov-2026): registro de los perfiles visitados. Un perfil leído sin cambios no toca «Actualizado» en Correcciones_Guerra.csv, así que no dejaba ninguna marca de que se visitó.
var CGW_VISITAS_PERFIL_CSV = 'Visitas_Perfil.csv';
var CGW_VISITAS_PERFIL_ENCABEZADOS = ['Tag', 'Primera_Visita', 'Ultima_Visita', 'Envios', 'Filas_Leidas', 'Filas_Aplicadas', 'Filas_Sin_Cambios', 'Ultimo_Cambio'];

// §PF555 (21-nov-2026): el registro final de cada botón de Tampermonkey se guarda en su propio CSV, para no depender de copiar el panel. Nombres con prefijo Log_Tampermonkey_ para que _csvSubcarpetaDe_() los mande a la subcarpeta Tampermonkey. Cada archivo guarda las últimas CGW_RESUMEN_MAX_CORRIDAS corridas (la más nueva primero).
var CGW_RESUMEN_ARCHIVOS = {
  VerificarSemana: 'Log_Tampermonkey_ResumenVerificarSemana.csv',
  Nuevos: 'Log_Tampermonkey_ResumenNuevos.csv',
  Elegidos: 'Log_Tampermonkey_ResumenElegidos.csv',
  CorreccionGuerra: 'Log_Tampermonkey_ResumenCorreccionGuerra.csv'
};
var CGW_RESUMEN_ENCABEZADOS = ['Corrida', 'Tags', 'Linea'];
var CGW_RESUMEN_MAX_CORRIDAS = 5;
var CGW_RESUMEN_MAX_LINEAS = 3000; // por corrida
var CGW_RESUMEN_MAX_LINEAS_ARCHIVO = 6000; // en todo el archivo: si se pasa, se descartan las corridas más viejas (la nueva siempre queda)
var CGW_RESUMEN_MAX_CARACTERES = 600; // por línea

var CGW_ORIGEN_DESCONOCIDO = 'desconocido';

// §PF244 (punto 1 de §PF235): seña de «perfil no consultado». Solo se ESCRIBE (valor calculado, como Externo y ID): una fila sin dato
// de perfil pero con datos de algún clan (Log/Analytics/River Race) dice por qué no tiene perfil, en vez de dejar «Origen RoyaleAPI» vacío.
// Nunca se lee como origen: al leer, el origen solo se mira cuando hay valores en las columnas RoyaleAPI, y cualquier texto que no sea
// «perfil» se trata como «desconocido». No distingue Log de Analytics (el mapa en memoria no guarda esa fuente).
var CGW_ORIGEN_SIN_PERFIL = 'sin perfil: Log/Analytics';

// §PF245: fuente de cada dato de clan (Log o Analytics; River Race no se guarda en este CSV). Columnas «Fuente <clanTag>», al final del encabezado
// (el lector va por nombre, así que no mueven nada). Se guarda como texto «Log» o «Analytics»; vacío = no se sabe (filas anteriores a §PF245).
// La seña de «sin perfil» la usa para decir de cuál vino: «sin perfil: Log», «sin perfil: Analytics» o, si hay de las dos o alguna no se sabe,
// «sin perfil: Log/Analytics».
var CGW_FUENTE_LOG = 'Log';

var CGW_FUENTE_ANALYTICS = 'Analytics';

var CGW_ENCABEZADO_ORIGEN = 'Origen RoyaleAPI';

// §PF238: columna «ID» (segunda columna del formato ancho): T_NN_S_NN_#TAG con la temporada propia y la semana de la fila. Es un valor
// calculado al escribir (se ignora al leer, como Externo): no hay que migrar nada, cada escritura lo completa en todas las filas.
var CGW_ENCABEZADO_ID = 'ID';

// §PF242: columnas «Temporada RoyaleAPI» y «Temporada Supercell» (junto a «Temporada», que es la propia). También son calculadas al escribir y
// se ignoran al leer. RoyaleAPI = propia + offset (_getTemporadaOffsetRoyaleApi, hoy 131: T6 = 137). Supercell es el id «AAAA-MM» del endpoint
// /locations/global/seasons (Backup_Seasons.csv, §PF239): un mes por temporada, con el ancla 2026-05 = RoyaleAPI 132 (= T1). Se calcula con la
// misma ancla que descargarSeasons() y no con el N° del arreglo; si la numeración propia se reenumera, el offset cambia y el id sigue siendo el mismo.
var CGW_ENCABEZADO_TEMP_ROYALEAPI = 'Temporada RoyaleAPI';

var CGW_ENCABEZADO_TEMP_SUPERCELL = 'Temporada Supercell';

var CGW_SUPERCELL_ANCLA_ROYALEAPI = 132;

var CGW_SUPERCELL_ANCLA_ANIO = 2026;

var CGW_SUPERCELL_ANCLA_MES = 5;

// PF183 act. 15 y 16 (24-oct-2026): última columna del formato ancho. Tag del clan de la fila del perfil de RoyaleAPI (leído del enlace del clan).
// Si ese clan no es de CFG.TERNA_TAGS, la fila es de clan externo: se guarda en RoyaleAPI y en Externo, pero NO cuenta como dato Terna. [→ Contexto_Base_Web.md §PF183]
var CGW_ENCABEZADO_CLAN_PERFIL = 'Clan RoyaleAPI';

// Antes de esta fecha (v2.9 de Tampermonkey) las filas sin ClanTag podían ser lo leído en un clan y no el perfil. [→ Contexto_Base_Web.md §PF164]
var CGW_FECHA_CORTE_PERFIL = '2026-09-29 00:00:00';

// REPARTO CONJUNTO DE ATAQUES, BARCOS Y FAME DE UNA SEMANA [→ Contexto_Base_Web.md §PF122]
var _FAME_CATALOGO_DIA_CACHE_ = null;
var _FAME_ESTADOS_SIN_MEDALLAS_CACHE_ = null;   // §PF493: estados del domingo de un clan que ya cruzó la meta (g ataques sin medallas)

// INFORME HOJA GUERRA vs CORRECCIONES (SOLO LECTURA) [→ Contexto_Base_Web.md §18B120]
var HCC_MAX_LINEAS = 80;

// ==============================================================================
// COMPLETAR EL DOMINGO CON LOS JSON DE RoyaleAPI (19-oct-2026, pedido de la usuaria). [→ Contexto_Base_Web.md §PF123]
// Si el JSON individual de RoyaleAPI (registros cerrados: perfil, log, analytics) trae MAS que lo guardado en Guerra para un jugador, un clan y una semana,
// la diferencia se asigna al domingo (ultimo dia de guerra) de esa serie: AtaquesHoy, AtaquesSemana, Fame y Barcos, con Origen = Reconstruido.
// Solo se aplica si ningun valor del JSON es menor que lo guardado, la serie tiene fila de domingo, el domingo no pasa de 4 ataques ni de 900 medallas y la suma de
// los clanes del jugador ese domingo sigue siendo un dia posible (la misma tabla que Diario_C, calculada con _fameEsPosibleDia_). Lo demas se avisa y no se toca.
// Primero ...Informe() (solo lee y escribe un CSV de informe en Drive) y luego ...Aplicar() (respalda Backup_Guerra.csv antes de escribir).
// ==============================================================================
var COMPLETAR_DOMINGO_JSON_TOPE_ATAQUES_DIA = 4;

var COMPLETAR_DOMINGO_JSON_TOPE_MEDALLAS_DIA = 900;

var COMPLETAR_DOMINGO_JSON_LETRA_DOMINGO = 'D';

var COMPLETAR_DOMINGO_JSON_PRESUPUESTO_LECTURA_MS = 240000;

// 15-nov-2026 (§PF492): la lectura de los JSON individuales de RoyaleAPI se reanuda entre corridas. El avance (token del iterador de Drive y lo ya leido) se guarda
// en este archivo de DRIVE_FOLDER_ID_OTROS (nunca en la carpeta que se recorre) y se descarta si tiene mas de 6 horas o si es de otro conjunto de tags.
var CDJ_LECTURA_PROGRESO_FILE = 'Cache_LecturaJsonRoyaleApi_Progreso.json';
var CDJ_LECTURA_PROGRESO_MAX_EDAD_MS = 6 * 60 * 60 * 1000;

var COMPLETAR_DOMINGO_JSON_ENCABEZADO_INFORME = ['Fuente', 'Tipo', 'Temporada', 'Semana', 'Tag', 'Nombre', 'Clan', 'PeriodIndex domingo', 'Estado',
  'AtaquesHoy anterior', 'AtaquesHoy nuevo', 'AtaquesSemana anterior', 'AtaquesSemana nueva', 'Fame anterior', 'Fame nueva', 'Barcos anterior', 'Barcos nuevo',
  'JSON ataques', 'JSON fame', 'JSON barcos', 'JSON fuentes', 'Detalle', 'Origen anterior'];

var _CDJ_CACHE_DIA_POSIBLE = {};

var REPARAR_SEMANA_JSON_OFFSET_DIA = { 'J': 0, 'V': 1, 'S': 2, 'D': 3 };

// ==============================================================================
// REPARAR LA SEMANA CUANDO EL JSON DE RoyaleAPI TRAE MENOS QUE LO GUARDADO (19-oct-2026, pedido de la usuaria). [→ Contexto_Base_Web.md §PF123]
// Si el JSON cerrado de RoyaleAPI coincide con RoyaleAPI (Correcciones_Guerra, HistorialGuerra_Grupal y Backup_Guerra_Semanal) y la serie guardada trae MAS, la
// que esta mal es la hoja o el CSV: se reparte la semana de esa serie con _repartirSemanaConjunto_() (ataques, barcos y fame del JSON a la vez), solo entre las
// filas que ya existen. Si ninguna combinacion de la tabla cuadra, o la suma de los clanes del jugador ese dia deja de ser un dia posible, no se toca y se avisa.
// Las filas cambiadas pasan a Origen = Corregido (si ya eran Reconstruido o Corregido se mantienen). Primero ...Informe() y luego ...Aplicar() (respalda Backup_Guerra.csv).
// ==============================================================================
var REPARAR_SEMANA_JSON_ENCABEZADO_INFORME = ['Fuente', 'Tipo', 'Temporada', 'Semana', 'Tag', 'Nombre', 'Clan', 'PeriodIndex', 'Dia', 'Estado',
  'AtaquesHoy anterior', 'AtaquesHoy nuevo', 'AtaquesSemana anterior', 'AtaquesSemana nueva', 'Fame anterior', 'Fame nueva', 'Barcos anterior', 'Barcos nuevo',
  'JSON ataques', 'JSON fame', 'JSON barcos', 'JSON fuentes', 'Detalle', 'Origen anterior', 'Origen nuevo'];

// ===== PARTE 1 — Funciones que se corren a mano =====

// ----- Informes (solo leen y registran) -----

/**
 * informeRepartoDomingoSinClanTag() [→ Contexto_Base_Web.md §18B023]
 */
function informeRepartoDomingoSinClanTag() {
  var ss = _getSs();
  var ctxReal = _getCtx();
  var temporadaMostrar = ctxReal.temporada;
  var shExtra = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (shExtra) {
    var temporadaExtra = Number(shExtra.getRange(2, 7).getValue()); // G2 = Mostrar
    if (temporadaExtra) temporadaMostrar = temporadaExtra;
  }
  var overlay = _cargarOverlayCorreccionesGuerra();
  var claves = Object.keys(overlay).filter(function (clave) {
    var v = overlay[clave];
    return String(clave.split('|')[0]) === String(temporadaMostrar) && v.clanes.length > 0 &&
      v.clanes.every(function (c) { return c === ''; });
  });
  if (!claves.length) {
    Logger.log('[Reparto domingo] Informe T' + temporadaMostrar + ': no hay correcciones sin ClanTag en ' + CORRECCIONES_GUERRA_CSV + '.');
    return;
  }
  var fuente = _cargarFuenteGuerraParaTemporada(temporadaMostrar, ctxReal.temporada);
  if (!fuente) { Logger.log('[Reparto domingo] Informe ABORT: no se pudo cargar la fuente de Guerra (hoja/CSV).'); return; }
  var ternaOrden = [];
  try { ternaOrden = _getNombresClanesTernaOrdenados(); } catch (eT) { ternaOrden = []; }
  var stats = {};
  var sinFilas = 0;
  for (var i = 0; i < claves.length; i++) {
    var partes = claves[i].split('|');
    var v = overlay[claves[i]];
    var r = _aplicarRepartoDomingoSinClanTagAFuente_(
      fuente, temporadaMostrar, Number(partes[1]), partes[2],
      { ataquesSemana: v.ataquesSemana, fame: v.fame, barcos: v.barcos },
      { soloInforme: true, ternaOrden: ternaOrden }, stats);
    if (r.estado === 'sin-filas') sinFilas++;
  }
  Logger.log('[Reparto domingo] Informe T' + temporadaMostrar + ': ' + claves.length + ' correccion(es) sin ClanTag. ' +
    'A acreditar: ' + (stats.repDomAcreditadas || 0) + ' (exactas ' + (stats.repDomExactas || 0) + ', estimadas ' + (stats.repDomEstimadas || 0) +
    '). Nada: ' + (stats.repDomNada || 0) + '. Alarmas: ' + (stats.repDomAlarmas || 0) +
    '. Pendientes (sin domingo): ' + (stats.repDomPendientes || 0) + '. Semanas sin filas (se reconstruirian): ' + sinFilas + '.');
}

/**
 * informeCorreccionConClanTag() [→ Contexto_Base_Web.md §18B027]
 */
function informeCorreccionConClanTag() {
  var ss = _getSs();
  var ctxReal = _getCtx();
  var temporadaMostrar = ctxReal.temporada;
  var shExtra = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (shExtra) {
    var temporadaExtra = Number(shExtra.getRange(2, 7).getValue()); // G2 = Mostrar
    if (temporadaExtra) temporadaMostrar = temporadaExtra;
  }
  var overlay = _cargarOverlayCorreccionesGuerra();
  var claves = Object.keys(overlay).filter(function (clave) {
    var v = overlay[clave];
    return String(clave.split('|')[0]) === String(temporadaMostrar) && v.clanes.some(function (c) { return c !== ''; });
  });
  if (!claves.length) {
    Logger.log('[Con ClanTag] Informe T' + temporadaMostrar + ': no hay correcciones con ClanTag en ' + CORRECCIONES_GUERRA_CSV + '.');
    return;
  }
  var fuente = _cargarFuenteGuerraParaTemporada(temporadaMostrar, ctxReal.temporada);
  if (!fuente) { Logger.log('[Con ClanTag] Informe ABORT: no se pudo cargar la fuente de Guerra (hoja/CSV).'); return; }
  var ternaTags = CFG.TERNA_TAGS.slice();
  var nombresPorTag = _mapaNombresClanTerna_(ternaTags);
  var stats = { jugadores: 0, aplicar: 0, sinCambio: 0, reconstruir: 0, ignorar: 0, alarma: 0, baja: 0, incompletos: 0, revisiones: 0 };
  for (var i = 0; i < claves.length; i++) {
    var partes = claves[i].split('|');
    var semana = Number(partes[1]);
    var tag = partes[2];
    var ev = _evaluarCorreccionConClanTagSemana_(fuente.filas, temporadaMostrar, semana, tag, overlay[claves[i]],
      { ternaTags: ternaTags, nombresPorTag: nombresPorTag });
    stats.jugadores++;
    if (ev.incompleto) stats.incompletos++;
    stats.revisiones += ev.revisiones.length;
    for (var p = 0; p < ev.problemas.length; p++) {
      Logger.log('[Con ClanTag] PROBLEMA T' + temporadaMostrar + ' S' + semana + ' ' + tag + ': ' + ev.problemas[p].tipo + ' - ' +
        ev.problemas[p].motivo + '. ' + ev.problemas[p].detalle);
    }
    for (var k = 0; k < ev.decision.clanes.length; k++) {
      var c = ev.decision.clanes[k];
      if (c.accion === 'sin-cambio') { stats.sinCambio++; continue; }
      if (c.accion === 'aplicar') stats.aplicar++;
      else if (c.accion === 'reconstruir') stats.reconstruir++;
      else if (c.accion === 'ignorar') stats.ignorar++;
      else if (c.accion === 'alarma') stats.alarma++;
      if (c.baja) stats.baja++;
      Logger.log('[Con ClanTag] INFORME T' + temporadaMostrar + ' S' + semana + ' ' + tag + ' clan ' + c.clanTag + ': ' + c.accion +
        (c.baja ? ' (BAJA valores de la hoja)' : '') + ' - ' + c.motivo +
        (c.escribir ? '. Escribiria ataques=' + c.escribir.ataques + ' fame=' + c.escribir.fame + ' barcos=' + (c.escribir.barcos === null ? 'sin dato (no se toca)' : c.escribir.barcos) : '') +
        (c.delta ? '; diferencia con la hoja ataques=' + c.delta.ataques + ' fame=' + c.delta.fame + ' barcos=' + (c.delta.barcos === null ? 'sin dato' : c.delta.barcos) : ''));
    }
  }
  Logger.log('[Con ClanTag] Informe T' + temporadaMostrar + ': ' + stats.jugadores + ' jugador(es)-semana. Clanes: aplicar ' + stats.aplicar +
    ' (de ellos bajan valores: ' + stats.baja + '), sin cambio ' + stats.sinCambio + ', reconstruir ' + stats.reconstruir +
    ', ignorar (clan ajeno) ' + stats.ignorar + ', alarma ' + stats.alarma + '. Incompletos (nombre de clan sin resolver): ' + stats.incompletos +
    '. Revisiones que dejaria: ' + stats.revisiones + '. No se escribio nada.');
}

/**
 * informeHojaContraCorrecciones() [→ Contexto_Base_Web.md §18B124]
 */
function informeHojaContraCorrecciones() {
  var etiqueta = '[Hoja vs Correcciones]';
  // DiaGuerra puede venir como Date (hoja) o como texto (CSV): se muestra siempre como dd/mm/aaaa (fix 4-oct-2026, el log
  // mostraba la fecha larga de JavaScript).
  function fmtDia(v) {
    if (v instanceof Date && !isNaN(v.getTime())) return Utilities.formatDate(v, 'America/Lima', 'dd/MM/yyyy');
    return String(v);
  }
  var ss = _getSs();
  var ctxReal = _getCtx();
  var temporadaMostrar = ctxReal.temporada;
  var shExtra = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (shExtra) {
    var temporadaExtra = Number(shExtra.getRange(2, 7).getValue()); // G2 = Mostrar
    if (temporadaExtra) temporadaMostrar = temporadaExtra;
  }
  var fuente = _cargarFuenteGuerraParaTemporada(temporadaMostrar, ctxReal.temporada);
  if (!fuente) { Logger.log(etiqueta + ' ABORT: no se pudo cargar la fuente de Guerra (hoja/CSV).'); return; }
  var overlay = _cargarOverlayCorreccionesGuerra();
  if (!overlay || Object.keys(overlay).length === 0) {
    Logger.log(etiqueta + ' ' + CORRECCIONES_GUERRA_CSV + ' no existe o esta vacio: no hay nada que comparar.');
    return;
  }

  var r = _hccCompararHojaConCorrecciones_(fuente.filas, overlay, temporadaMostrar);
  var c = r.cuenta;
  Logger.log(etiqueta + ' Informe T' + temporadaMostrar + ' (SOLO LECTURA, no se escribio nada). Jugador-semana en la hoja: ' + c.paresHoja +
    ' (comparados con una correccion y con ultima fila en domingo: ' + c.comparados + '; sin correccion: ' + c.sinCorreccion +
    '; semana en curso o cortada, no se compara: ' + c.semanaIncompleta + ').');
  Logger.log(etiqueta + ' De los comparados: iguales ' + c.iguales + '; HOJA MAYOR que la correccion ' + c.hojaMayor +
    '; HOJA MENOR ' + c.hojaMenor + '; mixtas (ataques y fame en sentidos opuestos) ' + c.mixtas +
    '. De las que difieren, solo difiere la fame (mismos ataques): ' + c.soloFameDifiere + '. Correcciones de la temporada sin ninguna fila en la hoja: ' + c.correccionesSinFilaEnHoja + '.');

  // NUEVO (4-oct-2026): veredicto del battlelog para cada caso que difiere (solo si 06_Battlelogs_Siembra.gs y el CSV estan).
  var pisoPorCaso = {};
  var cuentaVer = { 'hoja': 0, 'correccion': 0, 'ambas-bajas': 0, 'no-distingue': 0, sinLog: 0, notaHoja: 0, notaCorr: 0 };
  var logListo = (typeof _blsLeerCsv_ === 'function' && typeof BLS_HEADERS !== 'undefined' && typeof BLS_CSV_NOMBRE !== 'undefined' &&
                  typeof _blgResumirBatallasJugador_ === 'function');
  var csvLog = null;
  if (logListo) { csvLog = _blsLeerCsv_(BLS_CSV_NOMBRE, BLS_HEADERS); if (!csvLog || !csvLog.ok || !csvLog.rows.length) logListo = false; }
  if (!logListo) {
    Logger.log(etiqueta + ' Sin battlelog: no se pudo leer Backup_Battlelogs.csv o falta 06_Battlelogs_Siembra.gs; los casos se listan sin veredicto del log.');
  } else {
    var csvPorTag = {};
    var iC;
    for (iC = 0; iC < csvLog.rows.length; iC++) {
      var tgC = _blgNormalizarTag_(csvLog.rows[iC][BLG_COL.TAG]);
      if (!tgC) continue;
      if (!csvPorTag[tgC]) csvPorTag[tgC] = [];
      csvPorTag[tgC].push(csvLog.rows[iC]);
    }
    var juevesPorSemana = {};
    for (iC = 0; iC < fuente.filas.length; iC++) {
      var fC = fuente.filas[iC];
      if (String(fC[GC.TEMPORADA - 1]).trim() !== String(temporadaMostrar)) continue;
      var kC = _blgNormalizarTag_(String(fC[GC.TAG - 1]).trim()) + '|' + String(fC[GC.SEMANA - 1]).trim();
      if (juevesPorSemana[kC]) continue;
      var offC = (Number(fC[GC.PERIOD_IDX - 1]) || 0) % 7 - 3;
      if (offC >= -3 && offC <= 3) juevesPorSemana[kC] = _blgJuevesDeSemana_(_blgFechaIsoDeDiaGuerra_(fC[GC.DIA_GUERRA - 1]), offC);
    }
    var ternaTagsC = CFG.TERNA_TAGS.slice();
    r.resultados.forEach(function (x) {
      var jueves = juevesPorSemana[x.tag + '|' + x.semana];
      var limites = jueves ? _blgLimitesDiasGuerra_(jueves) : null;
      if (!limites || !csvPorTag[x.tag]) { cuentaVer.sinLog++; return; }
      var resumen = _blgResumirBatallasJugador_(csvPorTag[x.tag], x.tag, limites, { ternaTags: ternaTagsC });
      if (!resumen.ok) { cuentaVer.sinLog++; return; }
      var piso = _hccPisoLogDeResumen_(resumen);
      var ver = _hccVeredictoLog_(x.hojaAtaques, x.hojaFame, x.corrAtaques, x.corrFame, piso.ataques, piso.fame);
      cuentaVer[ver.codigo] = (cuentaVer[ver.codigo] || 0) + 1;
      if (ver.notas.length) {
        if (x.hojaFame < Math.min(FAME_BARCO_PIERDE, FAME_PVP_PIERDE) * x.hojaAtaques) cuentaVer.notaHoja++;
        if (x.corrFame < Math.min(FAME_BARCO_PIERDE, FAME_PVP_PIERDE) * x.corrAtaques) cuentaVer.notaCorr++;
      }
      pisoPorCaso[x.tag + '|' + x.semana] = { piso: piso, ver: ver };
    });
    Logger.log(etiqueta + ' Veredicto del battlelog en los ' + r.resultados.length + ' casos que difieren (el log da solo un PISO y pierde batallas): ' +
      'respalda la hoja ' + cuentaVer['hoja'] + '; respalda la correccion ' + cuentaVer['correccion'] + '; supera a las dos ' + cuentaVer['ambas-bajas'] +
      '; no distingue ' + cuentaVer['no-distingue'] + '; sin log utilizable ' + cuentaVer.sinLog +
      '. Coherencia interna: fame de la hoja insuficiente para sus ataques ' + cuentaVer.notaHoja + '; fame de la correccion insuficiente ' + cuentaVer.notaCorr + '.');
  }

  var lineas = [];
  r.resultados.forEach(function (x) {
    var txtEstado = x.estado === 'hoja-mayor' ? 'HOJA MAYOR' : (x.estado === 'hoja-menor' ? 'HOJA MENOR' : 'MIXTA');
    lineas.push(etiqueta + ' T' + temporadaMostrar + ' S' + x.semana + ' ' + x.tag + ' ' + x.nombre + ' | ' + x.clanes.join(' + ') +
      ' | ultima fila de la hoja: ' + x.dia + ' ' + fmtDia(x.diaGuerra) + ' (Origen ' + (x.origen || 'vacio') + '): ' + x.hojaAtaques + ' ataque(s) y ' + x.hojaFame + ' de fame' +
      ' | correccion: ' + x.corrAtaques + ' y ' + x.corrFame + ' (Aprobacion ' + (x.aprobacion || 'vacia') + ', Implementacion ' + (x.implementacion || 'vacia') + ')' +
      ' -> ' + txtEstado + ': ataques ' + (x.dAtaques > 0 ? '+' : '') + x.dAtaques + ', fame ' + (x.dFame > 0 ? '+' : '') + x.dFame +
      (function () {
        var pc = pisoPorCaso[x.tag + '|' + x.semana];
        if (!pc) return logListo ? ' | log: sin datos utilizables de esa semana' : '';
        return ' | log (piso): al menos ' + pc.piso.ataques + ' ataque(s) y ' + pc.piso.fame + ' de fame' +
          (pc.piso.ambiguasIncluidas ? ' (incluye ' + pc.piso.ambiguasIncluidas + ' batalla(s) de dia sin decidir) ' : ' ') + '=> ' + pc.ver.texto +
          (pc.ver.notas.length ? ' | ATENCION: ' + pc.ver.notas.join('; ') : '');
      })());
  });
  r.sinFila.slice(0, 10).forEach(function (ks) {
    var p = ks.split('|');
    lineas.push(etiqueta + ' T' + temporadaMostrar + ' S' + p[1] + ' ' + p[0] + ': hay correccion pero la hoja no tiene ninguna fila de ese jugador esa semana');
  });
  var tope = Math.min(lineas.length, HCC_MAX_LINEAS);
  for (var i = 0; i < tope; i++) Logger.log(lineas[i]);
  if (lineas.length > tope) {
    Logger.log(etiqueta + ' ... y ' + (lineas.length - tope) + ' linea(s) mas sin mostrar (primero se listan las que difieren en ataques, luego las que solo difieren en fame, al final las correcciones sin fila en la hoja).');
  }
}

/**
 * informeBattlelogContraGuerra() [→ Contexto_Base_Web.md §18B058]
 */
function informeBattlelogContraGuerra() {
  var etiqueta = '[Battlelog vs Guerra]';
  if (typeof _blsLeerCsv_ !== 'function' || typeof BLS_HEADERS === 'undefined' || typeof BLS_CSV_NOMBRE === 'undefined') {
    Logger.log(etiqueta + ' ABORT: falta 06_Battlelogs_Siembra.gs (funcion _blsLeerCsv_ y constantes BLS_*).');
    return;
  }
  var ss = _getSs();
  var ctxReal = _getCtx();
  var temporadaMostrar = ctxReal.temporada;
  var shExtra = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (shExtra) {
    var temporadaExtra = Number(shExtra.getRange(2, 7).getValue()); // G2 = Mostrar
    if (temporadaExtra) temporadaMostrar = temporadaExtra;
  }
  var csv = _blsLeerCsv_(BLS_CSV_NOMBRE, BLS_HEADERS);
  if (!csv.ok) { Logger.log(etiqueta + ' ABORT: ' + csv.error); return; }
  if (!csv.rows.length) { Logger.log(etiqueta + ' Backup_Battlelogs.csv no existe o esta vacio: no hay nada que comparar.'); return; }
  var fuente = _cargarFuenteGuerraParaTemporada(temporadaMostrar, ctxReal.temporada);
  if (!fuente) { Logger.log(etiqueta + ' ABORT: no se pudo cargar la fuente de Guerra (hoja/CSV).'); return; }

  var ternaTags = CFG.TERNA_TAGS.slice();
  var nombresPorTag = {};
  try { nombresPorTag = _mapaNombresClanTerna_(ternaTags); } catch (eN) { nombresPorTag = {}; }
  var tagPorNombre = {};
  ternaTags.forEach(function (t) { if (nombresPorTag[t]) tagPorNombre[nombresPorTag[t]] = t; });
  function nombreClan(t) { return nombresPorTag[t] ? nombresPorTag[t] + ' (' + t + ')' : t; }

  var csvPorTag = {};
  var i;
  // NUEVO (4-oct-2026): valores de LadoBarco en TODAS las filas boatBattle del CSV (sin repetir por semana). Sirve para
  // confirmar como se ve un ataque real (AVISO 5 de 06_Battlelogs_Siembra.gs).
  var ladosCsv = {};
  var barcosCsv = 0;
  for (i = 0; i < csv.rows.length; i++) {
    if (String(csv.rows[i][BLG_COL.TIPO]).trim() !== 'boatBattle') continue;
    barcosCsv++;
    var lv = String(csv.rows[i][BLG_COL.LADO_BARCO] === undefined || csv.rows[i][BLG_COL.LADO_BARCO] === null ? '' : csv.rows[i][BLG_COL.LADO_BARCO]).trim();
    var lk = lv === '' ? '(vacio)' : lv;
    ladosCsv[lk] = (ladosCsv[lk] || 0) + 1;
  }
  for (i = 0; i < csv.rows.length; i++) {
    var tg = _blgNormalizarTag_(csv.rows[i][BLG_COL.TAG]);
    if (!tg) continue;
    if (!csvPorTag[tg]) csvPorTag[tg] = [];
    csvPorTag[tg].push(csv.rows[i]);
  }

  // Pares (Tag, semana) de la temporada que tienen el Tag en el CSV.
  var pares = {};
  var claves = [];
  for (i = 0; i < fuente.filas.length; i++) {
    var f = fuente.filas[i];
    if (String(f[GC.TEMPORADA - 1]) !== String(temporadaMostrar)) continue;
    var tagH = String(f[GC.TAG - 1]).trim();
    var tagN = _blgNormalizarTag_(tagH);
    if (!tagN || !csvPorTag[tagN]) continue;
    var sem = String(f[GC.SEMANA - 1]).trim();
    var clave = tagN + '|' + sem;
    if (!pares[clave]) {
      pares[clave] = { tagHoja: tagH, tag: tagN, semana: sem, nombre: String(f[GC.NOMBRE - 1] || '').trim(), jueves: '' };
      claves.push(clave);
    }
    if (!pares[clave].jueves) {
      var off = (Number(f[GC.PERIOD_IDX - 1]) || 0) % 7 - 3;
      if (off >= -3 && off <= 3) pares[clave].jueves = _blgJuevesDeSemana_(_blgFechaIsoDeDiaGuerra_(f[GC.DIA_GUERRA - 1]), off);
    }
  }
  claves.sort(function (a, b) {
    var pa = pares[a], pb = pares[b];
    var sa = Number(pa.semana) || 0, sb = Number(pb.semana) || 0;
    if (sa !== sb) return sa - sb;
    return pa.tag < pb.tag ? -1 : (pa.tag > pb.tag ? 1 : 0);
  });

  var cuenta = {
    pares: claves.length, sinLimites: 0, resumenFallido: 0, sinBatallas: 0, evaluados: 0,
    compatibles: 0, faltanEnHoja: 0, sinFilaHoja: 0, logMenor: 0,
    ambDiaUnico: 0, ambFuera: 0, ambSinDecidir: 0, ambImposibles: 0,
    conflictos: 0, excedeTope: 0, filasClanSinTag: 0, defensasBarco: 0, barcosSinLado: 0,
    domCalculado: 0, domNoCalculable: 0,
    fb: { fame: { compatible: 0, faltanEnHoja: 0, logMenor: 0 }, barcos: { compatible: 0, faltanEnHoja: 0, logMenor: 0 } }
  };
  // 3.5b-2b: cobertura del log. Los JSON se leen SOLO para los Tag que tengan alguna linea «log menor», una sola vez
  // por Tag y dentro de un presupuesto de tiempo (BLG_COBERTURA_PRESUPUESTO_MS).
  cuenta.cob = { completa: 0, enCurso: 0, parcial: 0, ninguna: 0, futuro: 0, sinDato: 0, sinMedir: 0 };
  cuenta.jsonLeidos = 0;
  cuenta.jsonErrores = 0;
  var archivosPorTag = null;
  var logsPorTag = {};
  var t0Cob = Date.now();
  function logsDe(tag) {
    if (logsPorTag.hasOwnProperty(tag)) return logsPorTag[tag];
    if (Date.now() - t0Cob > BLG_COBERTURA_PRESUPUESTO_MS) return null; // sin tiempo: no se mide (no se cachea)
    if (archivosPorTag === null) {
      archivosPorTag = {};
      try {
        if (typeof _blsListarArchivos_ === 'function') archivosPorTag = _blsListarArchivos_().porTag || {};
      } catch (eL) { archivosPorTag = {}; }
    }
    var lec = _blgLeerLogsDeArchivos_(archivosPorTag[tag] || []);
    cuenta.jsonLeidos += lec.leidos;
    cuenta.jsonErrores += lec.errores;
    logsPorTag[tag] = lec.logs;
    return lec.logs;
  }
  // Etiqueta de una linea «log menor»: devuelve { prio, texto } segun la cobertura del dia (y la cuenta).
  function etiquetaLogMenor(p, limites, dia) {
    var logs = logsDe(p.tag);
    var estado = logs === null ? 'sin-medir' : _blgMejorCobertura_(dia, limites, logs).estado;
    var clave = { 'completa': 'completa', 'en-curso': 'enCurso', 'parcial': 'parcial', 'ninguna': 'ninguna', 'futuro': 'futuro', 'sin-medir': 'sinMedir' }[estado] || 'sinDato';
    cuenta.cob[clave]++;
    return _blgEtiquetaCobertura_(estado);
  }
  var lineas = [];
  function agregar(prio, p, texto) {
    lineas.push({ prio: prio, orden: lineas.length, texto: 'T' + temporadaMostrar + ' S' + p.semana + ' ' + p.tag + ' ' + p.nombre + ' | ' + texto });
  }

  for (var k = 0; k < claves.length; k++) {
    var p = pares[claves[k]];
    if (!p.jueves) { cuenta.sinLimites++; agregar(0, p, 'no se pudo ubicar el jueves de la semana (falta una fecha DiaGuerra valida); no se compara'); continue; }
    var limites = _blgLimitesDiasGuerra_(p.jueves);
    if (!limites) { cuenta.sinLimites++; agregar(0, p, 'la fecha ' + p.jueves + ' no es un jueves; no se compara'); continue; }
    var resumen = _blgResumirBatallasJugador_(csvPorTag[p.tag], p.tag, limites, { ternaTags: ternaTags });
    if (!resumen.ok) { cuenta.resumenFallido++; agregar(0, p, 'no se pudo resumir el battlelog: ' + resumen.motivo); continue; }
    cuenta.defensasBarco += resumen.defensasBarco;
    cuenta.barcosSinLado += resumen.barcosSinLado;

    var hayBatallas = resumen.ambiguas.length > 0 || resumen.ajenasAmbiguas.length > 0;
    for (var d0 = 0; d0 < BLG_DIAS_GUERRA && !hayBatallas; d0++) {
      if (resumen.ajenasPorDia[d0].batallas > 0) hayBatallas = true;
      Object.keys(resumen.porClanDia).forEach(function (cl) { if (resumen.porClanDia[cl][d0].batallas > 0) hayBatallas = true; });
    }
    if (!hayBatallas) { cuenta.sinBatallas++; continue; }
    cuenta.evaluados++;

    var porClan = _indexarFilasJugadorSemanaPorClan_(fuente.filas, temporadaMostrar, p.semana, p.tagHoja);
    var hoja = {};
    var hojaFB = {};
    var hojaNoComparar = {};
    Object.keys(porClan).forEach(function (nombre) {
      var ct = tagPorNombre[nombre];
      if (!ct) { cuenta.filasClanSinTag++; return; }
      var vh = _blgValoresHojaDeClan_(fuente.filas, porClan[nombre]); // 9-nov-2026 (§PF437 fase 2): el cálculo salió a esta función para reutilizarlo
      cuenta.domCalculado += vh.domCalculado;
      cuenta.domNoCalculable += vh.domNoCalculable;
      hoja[ct] = vh.ataques;
      hojaFB[ct] = vh.fameBarcos;
      hojaNoComparar[ct] = vh.noComparar;
    });

    var cmp = _blgCompararConHoja_(resumen, hoja, { noComparar: hojaNoComparar });
    if (!cmp.ok) { cuenta.resumenFallido++; agregar(0, p, 'no se pudo comparar: ' + cmp.motivo); continue; }
    cuenta.compatibles += cmp.cuenta.compatible;
    cuenta.faltanEnHoja += cmp.cuenta.faltanEnHoja;
    cuenta.sinFilaHoja += cmp.cuenta.sinFilaHoja;
    cuenta.logMenor += cmp.cuenta.logMenor;
    cmp.filas.forEach(function (fl) {
      var dn = BLG_DIAS_NOMBRE[fl.dia];
      var rango = fl.logMin === fl.logMax ? String(fl.logMin) : (fl.logMin + ' a ' + fl.logMax);
      if (fl.estado === 'faltan-en-hoja') agregar(0, p, dn + ' clan ' + nombreClan(fl.clanTag) + ': la hoja dice ' + fl.hoja + ' ataque(s) y el log tiene al menos ' + fl.logMin + ' (' + fl.batallas + ' batalla(s)): FALTAN ' + fl.diferencia + ' en la hoja');
      else if (fl.estado === 'sin-fila-hoja') agregar(0, p, dn + ' clan ' + nombreClan(fl.clanTag) + ': el log tiene ' + fl.batallas + ' batalla(s) (' + rango + ' mazos) y la hoja no tiene fila de ese clan ese dia');
      else if (fl.estado === 'log-menor') {
        var etA = etiquetaLogMenor(p, limites, fl.dia);
        agregar(etA.prio, p, dn + ' clan ' + nombreClan(fl.clanTag) + ': la hoja dice ' + fl.hoja + ' y el log como maximo ' + fl.logMax + ' (' + fl.batallas + ' batalla(s)): ' + etA.texto);
      }
    });

    var cfb = _blgCompararFameBarcos_(resumen, hojaFB);
    if (!cfb.ok) { cuenta.resumenFallido++; agregar(0, p, 'no se pudo comparar fame y barcos: ' + cfb.motivo); }
    else {
      ['fame', 'barcos'].forEach(function (cp) {
        cuenta.fb[cp].compatible += cfb.cuenta[cp].compatible;
        cuenta.fb[cp].faltanEnHoja += cfb.cuenta[cp].faltanEnHoja;
        cuenta.fb[cp].logMenor += cfb.cuenta[cp].logMenor;
      });
      cfb.filas.forEach(function (fl) {
        if (fl.estado === 'compatible') return;
        var dn = BLG_DIAS_NOMBRE[fl.dia];
        var etiq = fl.campo === 'fame' ? 'fame del dia' : 'barcos del dia';
        var rg = fl.logMin === fl.logMax ? String(fl.logMin) : (fl.logMin + ' a ' + fl.logMax);
        if (fl.estado === 'faltan-en-hoja') {
          agregar(1, p, dn + ' clan ' + nombreClan(fl.clanTag) + ': ' + etiq + ' en la hoja ' + fl.hoja + ' y el log tiene al menos ' + fl.logMin + ': FALTAN ' + fl.diferencia +
            (fl.campo === 'fame' ? ' (puede ser un desfase: si el dia anterior no se cerro, esa fame cae en el dia siguiente)' : ''));
        } else {
          var etF = etiquetaLogMenor(p, limites, fl.dia);
          agregar(etF.prio, p, dn + ' clan ' + nombreClan(fl.clanTag) + ': ' + etiq + ' en la hoja ' + fl.hoja + ' y el log como maximo ' + fl.logMax + ' (' + rg + '): ' + etF.texto);
        }
      });
    }

    var dec = _blgDecidirAmbiguas_(resumen);
    cuenta.ambDiaUnico += dec.diaUnico;
    cuenta.ambFuera += dec.fuera;
    cuenta.ambSinDecidir += dec.sinDecidir;
    cuenta.ambImposibles += dec.imposibles;
    dec.decisiones.forEach(function (x) {
      var ms = _blgParsearBattleTime_(x.battleTime);
      var hora = ms === null ? x.battleTime : Utilities.formatDate(new Date(ms), 'America/Lima', 'dd/MM HH:mm') + ' Lima';
      var cands = x.candidatos.map(function (q) { return BLG_DIAS_NOMBRE[q]; }).join(' o ') + (x.puedeSerFuera ? (x.candidatos.length ? ' o fuera de la semana' : 'fuera de la semana') : '');
      var que = x.resultado === 'dia-unico' ? ('DIA ' + BLG_DIAS_NOMBRE[x.dia]) : (x.resultado === 'fuera' ? 'FUERA DE LA SEMANA' : (x.resultado === 'imposible' ? 'IMPOSIBLE' : 'SIN DECIDIR'));
      agregar(x.resultado === 'imposible' ? 0 : 1, p, 'ambigua ' + hora + ' ' + x.tipo + ' clan ' + nombreClan(x.clanTag) + ' (candidatos: ' + cands + ') -> ' + que + ': ' + x.motivo);
    });
    if (resumen.conflictos.length) {
      cuenta.conflictos += resumen.conflictos.length;
      agregar(0, p, resumen.conflictos.length + ' batalla(s) con la misma clave y datos distintos en el CSV: no se cuentan (' + resumen.conflictos.join('; ') + ')');
    }
    for (var dd = 0; dd < BLG_DIAS_GUERRA; dd++) {
      if (resumen.porDia[dd].excedeTope) {
        cuenta.excedeTope++;
        agregar(0, p, BLG_DIAS_NOMBRE[dd] + ': el log suma al menos ' + resumen.porDia[dd].mazosMin + ' mazos entre todos los clanes (el tope es ' + FAME_MAZOS_POR_DIA + '): dato inconsistente');
      }
    }
  }

  lineas.sort(function (a, b) { return a.prio !== b.prio ? a.prio - b.prio : a.orden - b.orden; });
  Logger.log(etiqueta + ' Informe T' + temporadaMostrar + ' (SOLO LECTURA, no se escribio nada). CSV: ' + csv.rows.length + ' fila(s), ' +
    Object.keys(csvPorTag).length + ' Tag(s). Jugador-semana de la hoja con Tag en el CSV: ' + cuenta.pares +
    ' (comparados ' + cuenta.evaluados + ', sin batallas de guerra de esa semana en el CSV ' + cuenta.sinBatallas +
    ', sin poder ubicar el jueves ' + cuenta.sinLimites + ', con error ' + cuenta.resumenFallido + ').');
  Logger.log(etiqueta + ' Ataques por dia y clan: compatibles ' + cuenta.compatibles + '; FALTAN EN LA HOJA ' + cuenta.faltanEnHoja +
    '; sin fila en la hoja ' + cuenta.sinFilaHoja + '; log menor que la hoja (no concluyente) ' + cuenta.logMenor +
    '. Ambiguas: dia unico ' + cuenta.ambDiaUnico + ', fuera de la semana ' + cuenta.ambFuera + ', sin decidir ' + cuenta.ambSinDecidir +
    ', imposibles ' + cuenta.ambImposibles + '. Claves en conflicto: ' + cuenta.conflictos + '. Dias que pasan de ' + FAME_MAZOS_POR_DIA +
    ' mazos: ' + cuenta.excedeTope + '. Filas de la hoja en un clan sin nombre Terna conocido (no se comparan): ' + cuenta.filasClanSinTag + '.');
  Logger.log(etiqueta + ' Domingos de la hoja con AtaquesHoy en 0: calculados con la diferencia de AtaquesSemana contra el sabado del mismo clan ' + cuenta.domCalculado +
    '; no calculables (sin sabado en ese clan, sabado con AtaquesSemana incoherente o diferencia fuera de 0..' + FAME_MAZOS_POR_DIA + ', no se comparan) ' + cuenta.domNoCalculable + '.');
  Logger.log(etiqueta + ' LadoBarco en el CSV (todas las filas boatBattle, sin repetir por semana): total ' + barcosCsv + ' -> ' + JSON.stringify(ladosCsv) + '.');
  Logger.log(etiqueta + ' Barcos del log que NO se cuentan (filtro de defensas, 4-oct-2026): defensas de barco (LadoBarco defender) DENTRO de las semanas evaluadas ' + cuenta.defensasBarco +
    '; barcos sin lado conocido (filas viejas, no concluyentes) ' + cuenta.barcosSinLado + '.');
  Logger.log(etiqueta + ' Fame del dia: compatibles ' + cuenta.fb.fame.compatible + '; FALTAN EN LA HOJA ' + cuenta.fb.fame.faltanEnHoja +
    '; log menor (no concluyente) ' + cuenta.fb.fame.logMenor + '. Barcos del dia: compatibles ' + cuenta.fb.barcos.compatible +
    '; FALTAN EN LA HOJA ' + cuenta.fb.barcos.faltanEnHoja + '; log menor (no concluyente) ' + cuenta.fb.barcos.logMenor + '.');
  Logger.log(etiqueta + ' Cobertura del log en las lineas de «log menor» (ataques, fame y barcos; solo con los JSON que hoy siguen en la carpeta). TODAS son no concluyentes: cobertura completa (el log pierde batallas, ya no se llama «hoja de mas») ' + cuenta.cob.completa +
    '; en curso ' + cuenta.cob.enCurso + ', parcial ' + cuenta.cob.parcial + ', el JSON no llega ' + cuenta.cob.ninguna + ', JSON anterior al dia ' + cuenta.cob.futuro +
    ', sin JSON legible ' + cuenta.cob.sinDato + ', sin medir por tiempo ' + cuenta.cob.sinMedir + '. JSON leidos ' + cuenta.jsonLeidos + ' (con error ' + cuenta.jsonErrores + ').');
  var mostrar = Math.min(lineas.length, BLG_INFORME_MAX_LINEAS);
  for (var li = 0; li < mostrar; li++) Logger.log(etiqueta + ' ' + lineas[li].texto);
  if (lineas.length > mostrar) Logger.log(etiqueta + ' ... y ' + (lineas.length - mostrar) + ' linea(s) mas sin mostrar (primero se listan las firmes, despues las ambiguas y al final las no concluyentes).');
  if (!lineas.length) Logger.log(etiqueta + ' Sin diferencias que listar.');
}

/**
 * generarGuerraDesglose() — §PF437 fase 2 (9-nov-2026). MANUAL (se corre desde el editor de Apps Script). Escribe Guerra_Desglose.csv: una fila por jugador, semana de guerra y clan Terna (etapa «Guerra»), con los días J, V, S y D en bloques (formato ancho, §PF442),
 * con los ataques por puntuación (duelo, PvP y barco, ganados y perdidos, y sin fame), la fuente del desglose, la consistencia (con el battlelog y, desde §PF445 d, con los rangos de los JSON) y la cobertura de la mejor captura. Lee Backup_Guerra.csv
 * y Backup_Battlelogs.csv y, para la cobertura, las capturas JSON a través de Battlelog_Capturas.csv (que solo abre los JSON nuevos). No corrige nada y NO pide nada a la API.
 * Desde el 20-nov-2026 (§PF437 F3) escribe además la columna «Comprobada» de la hoja Guerra (solo esa columna; _gdsEscribirComprobadasEnHoja_): «Valores + Battlelog» en las filas cuyo día salió comprobado y cuyos valores siguen
 * iguales a los de Backup_Guerra.csv con que se comprobó; las marcas que ya no valen se quitan. Si esa escritura falla, el CSV de desglose ya quedó escrito y solo se avisa.
 * Si se acaba el tiempo de lectura de capturas (GDS_PRESUPUESTO_CAPTURAS_MS), escribe lo que tiene, avisa cuántas quedaron sin leer y se vuelve a correr hasta que diga 0. [→ Contexto_Base_Web.md §PF437]
 */
function generarGuerraDesglose() {
  var etiqueta = '[Guerra Desglose]';
  var t0 = Date.now();
  if (typeof _blsLeerCsv_ !== 'function' || typeof _blsListarArchivos_ !== 'function' || typeof BLS_HEADERS === 'undefined' || typeof BLS_CSV_NOMBRE === 'undefined') {
    Logger.log(etiqueta + ' ABORT: falta 06_Battlelogs_Siembra.gs (funciones _blsLeerCsv_ y _blsListarArchivos_ y constantes BLS_*).');
    return;
  }
  var csvTexto = _loadCSVFromDrive('Backup_Guerra.csv');
  if (!csvTexto || !String(csvTexto).trim()) { Logger.log(etiqueta + ' ABORT: Backup_Guerra.csv no existe o está vacío.'); return; }
  var parsed = _parseCSV(csvTexto);
  if (!parsed || parsed.length < 2) { Logger.log(etiqueta + ' ABORT: Backup_Guerra.csv no tiene filas de datos.'); return; }
  var filas = [];
  var i;
  for (i = 1; i < parsed.length; i++) {
    var f = parsed[i].slice(0, GUERRA_TOTAL_COLS);
    while (f.length < GUERRA_TOTAL_COLS) f.push('');
    filas.push(f);
  }

  var bl = _blsLeerCsv_(BLS_CSV_NOMBRE, BLS_HEADERS);
  if (!bl.ok) { Logger.log(etiqueta + ' ABORT: ' + bl.error); return; }
  var battlelogPorTag = {};
  for (i = 0; i < bl.rows.length; i++) {
    var tg = _blgNormalizarTag_(bl.rows[i][BLG_COL.TAG]);
    if (!tg) continue;
    if (!battlelogPorTag[tg]) battlelogPorTag[tg] = [];
    battlelogPorTag[tg].push(bl.rows[i]);
  }

  var tagsGuerra = {};
  for (i = 0; i < filas.length; i++) {
    if (String(filas[i][GC.ETAPA - 1]).trim() !== 'Guerra') continue;
    var tj = _blgNormalizarTag_(filas[i][GC.TAG - 1]);
    if (tj) tagsGuerra[tj] = true;
  }
  var cap = _gdsActualizarCapturas_(tagsGuerra);
  if (!cap.ok) { Logger.log(etiqueta + ' ABORT: ' + cap.motivo); return; }

  var ternaTags = CFG.TERNA_TAGS.slice();
  var nombresPorTag = {};
  try { nombresPorTag = _mapaNombresClanTerna_(ternaTags); } catch (eN) { nombresPorTag = {}; }
  var tagPorNombre = {};
  ternaTags.forEach(function (t) { if (nombresPorTag[t]) tagPorNombre[nombresPorTag[t]] = t; });

  // §PF445 (d): los rangos de los JSON de CurrentRiverRace (Cruce_CRR_Restricciones.csv, 59_Verificar_CRR_vs_Backup.gs). Si no se pueden leer, el desglose sale igual y solo falta la marca.
  var restriccionesPorSemana = {}, restriccionesOk = false;
  try {
    if (typeof _vcrrLeerRestricciones_ === 'function') {
      restriccionesPorSemana = _vcrrLeerRestricciones_();
      restriccionesOk = Object.keys(restriccionesPorSemana).length > 0;
    }
  } catch (eRestr) {
    Logger.log(etiqueta + ' AVISO: no se pudo leer Cruce_CRR_Restricciones.csv (' + eRestr.message + '). El desglose sale sin la marca «' + GDS_MARCA_BACKUP_CONTRADICHO + '».');
    restriccionesPorSemana = {};
  }

  // 21-nov-2026 (§PF437 F3, estado «Valores»): el total semanal de RoyaleAPI (fila del perfil de Correcciones_Guerra.csv). Solo lectura de Drive, sin API. Si no se puede leer, el desglose sale igual y no se marca ninguna semana como «Valores».
  var perfilFamePorSemana = {}, perfilOk = false, tPerfil = Date.now();
  try {
    perfilFamePorSemana = _gdsPerfilFamePorSemana_(_cargarOverlayCorreccionesGuerraPorClan());
    perfilOk = Object.keys(perfilFamePorSemana).length > 0;
  } catch (ePerfil) {
    Logger.log(etiqueta + ' AVISO: no se pudo leer ' + CORRECCIONES_GUERRA_CSV + ' para el estado «' + GDS_COMPROBADA_VALORES + '» (' + (ePerfil.message || ePerfil) + '). El desglose sale igual y no se marca ninguna semana como «' + GDS_COMPROBADA_VALORES + '».');
    perfilFamePorSemana = {};
  }

  var res = _gdsConstruirFilas_(filas, { ternaTags: ternaTags, tagPorNombre: tagPorNombre, battlelogPorTag: battlelogPorTag, capturasPorTag: cap.porTag, restriccionesPorSemana: restriccionesPorSemana, perfilFamePorSemana: perfilFamePorSemana });
  if (!res.ok) { Logger.log(etiqueta + ' ABORT: ' + res.motivo); return; }
  var c = res.cuenta;
  if (!res.filas.length) { Logger.log(etiqueta + ' No salió ninguna fila (' + c.filasLeidas + ' leídas de Backup_Guerra.csv, ' + c.noGuerra + ' fuera de la etapa Guerra, ' + c.clanAjeno + ' de clan ajeno, ' + c.sinClanTag + ' sin ClanTag); no se escribe ' + GDS_CSV_NOMBRE + '.'); return; }
  for (i = 0; i < res.filas.length; i++) res.filas[i][0] = i + 1;
  _saveCSVToDrive(GDS_CSV_NOMBRE, _encodeCSV([GDS_HEADERS].concat(res.filas)));
  // §PF437 F3: la columna «Comprobada» de la hoja Guerra (solo esa columna). Si falla, el desglose ya está escrito.
  try { _ejecutarConLockManual_('generarGuerraDesglose', function () { _gdsEscribirComprobadasEnHoja_(res.marcas, tagPorNombre); }); } catch (eCompr) { Logger.log(etiqueta + ' AVISO: no se pudo actualizar la columna Comprobada de la hoja Guerra (' + (eCompr.message || eCompr) + ').'); } // H-078: con la marca que respeta runGuerra
  // §PF480: los días donde el battlelog contradice la hoja van a Revision_Guerra.csv (Tipo «Contradicción», Estado «Pendiente»). Si falla, el desglose ya quedó escrito y solo se avisa.
  var revReg = { nuevas: 0, actualizadas: 0, sinCambio: 0 };
  try { revReg = _registrarRevisionGuerraConCandado_(c.revisiones); } catch (eRev) { Logger.log(etiqueta + ' AVISO: no se pudo anotar en ' + REVISION_GUERRA_CSV + ' (' + eRev.message + ').'); }
  Logger.log(etiqueta + ' ' + REVISION_GUERRA_CSV + ': ' + c.revisiones.length + ' día(s) donde el battlelog contradice la hoja Guerra (más mazos, o otra fame u otros barcos): ' + revReg.nuevas + ' nueva(s), ' + revReg.actualizadas + ' actualizada(s), ' + revReg.sinCambio + ' sin cambio. Nada se corrigió solo.');

  function resumenDe(mapa) { return Object.keys(mapa).sort().map(function (k) { return k + ' ' + mapa[k]; }).join(', '); }
  Logger.log(etiqueta + ' ' + GDS_CSV_NOMBRE + ' escrito: ' + c.filasSalida + ' fila(s) (jugador, semana y clan; ' + c.diasSalida + ' día(s) con datos) de ' + c.semanasJugador + ' semana(s) de jugador (' + c.filasLeidas + ' filas leídas de Backup_Guerra.csv; ' + c.noGuerra + ' fuera de la etapa Guerra, ' + c.clanAjeno + ' de clan ajeno, ' + c.sinClanTag + ' sin ClanTag, ' + c.fueraDeSemana + ' fuera de la semana de guerra).');
  Logger.log(etiqueta + ' Fuente del desglose (por día): ' + resumenDe(c.porFuente) + '.');
  Logger.log(etiqueta + ' Días comprobados («' + GDS_COMPROBADA_BATTLELOG + '»): ' + c.comprobadas + ' de ' + c.diasSalida + ' día(s) con datos.');   // §PF437 F3
  if (perfilOk) Logger.log(etiqueta + ' Días «' + GDS_COMPROBADA_VALORES + '» (fame de la semana igual al total del perfil de RoyaleAPI y todos los días «Único» o «Battlelog»): ' + c.comprobadasValores + ' día(s) en ' + c.semanasValores + ' semana(s) de jugador (' + Object.keys(perfilFamePorSemana).length + ' semana(s) con total de perfil; leído en ' + Math.round((Date.now() - tPerfil) / 1000) + ' s).');
  else Logger.log(etiqueta + ' AVISO: ' + CORRECCIONES_GUERRA_CSV + ' no trajo ningún total de perfil; no se marcó ninguna semana como «' + GDS_COMPROBADA_VALORES + '».');
  Logger.log(etiqueta + ' Cobertura de la mejor captura (por día): ' + resumenDe(c.porCobertura) + '. La cobertura es por tiempo y no prueba que el día esté completo (el log pierde batallas, §18B049).');
  if (restriccionesOk) Logger.log(etiqueta + ' «' + GDS_MARCA_BACKUP_CONTRADICHO + '» (fame acumulada del backup fuera del rango de los JSON): ' + c.contradichosJson + ' día(s), anotados en ConsistenciaValores. Solo se marca: FuenteDesglose no cambia.');
  else Logger.log(etiqueta + ' AVISO: Cruce_CRR_Restricciones.csv no existe o está vacío (corre verificarCrrVsBackupInforme() en este proyecto): no se marcó «' + GDS_MARCA_BACKUP_CONTRADICHO + '».');
  if (c.repetidas.length) Logger.log(etiqueta + ' ' + c.repetidas.length + ' fila(s) repetidas (mismo jugador, semana, clan y día de guerra); se conservó la de mayor PeriodIndex. Líneas de Backup_Guerra.csv: ' + c.repetidas.slice(0, 20).join(', ') + (c.repetidas.length > 20 ? ' y más' : '') + '.');
  if (c.sinLimites) Logger.log(etiqueta + ' ' + c.sinLimites + ' semana(s) de jugador sin límites de día (falta una fecha DiaGuerra válida): salen sin battlelog ni cobertura.');
  if (c.ambiguasPendientes) Logger.log(etiqueta + ' ' + c.ambiguasPendientes + ' batalla(s) del cambio de día sin ubicar; los desgloses de ese clan y semana quedan como «Battlelog parcial».');
  Logger.log(etiqueta + ' Capturas: ' + cap.filas + ' registradas en ' + GDS_CAPTURAS_CSV_NOMBRE + ' (' + cap.nuevas + ' nuevas en esta corrida, ' + cap.errores + ' con error de lectura).');
  if (cap.sinLeer > 0) Logger.log(etiqueta + ' AVISO: se acabó el tiempo de lectura y ' + cap.sinLeer + ' captura(s) quedaron sin leer; la cobertura de esas filas puede salir «sin-dato». Vuelve a correr generarGuerraDesglose() hasta que este aviso desaparezca.');
  Logger.log(etiqueta + ' Terminó en ' + Math.round((Date.now() - t0) / 1000) + ' s. No se pidió nada a la API.');
}

// ----- Aplicar las correcciones desde Control_2 -----

// Corrección de registros de guerra desde RoyaleAPI, vía un userscript de [→ Contexto_Base_Web.md §18B061]
// PENDIENTE REENUMERACIÓN (punto 2): antes era `var TEMPORADA_OFFSET_ROYALEAPI = 131;` [→ Contexto_Base_Web.md §18B062]
/**
 * corregirGuerraYControlDesdeControl2() [→ Contexto_Base_Web.md §18B063]
 */
function corregirGuerraYControlDesdeControl2() {
  // §PF762 (H-027): marca de ejecución como el resto de las herramientas que reescriben Guerra.
  _ejecutarConLockManual_('corregirGuerraYControlDesdeControl2', _corregirGuerraYControlDesdeControl2Impl_);
}

function _corregirGuerraYControlDesdeControl2Impl_() {
  var ss = _getSs();

  // FIX (20-ago-2026, pedido usuario): "corregirGuerraYControlDesdeControl2() [→ Contexto_Base_Web.md §18B064]
  try {
    capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'CorreccionGuerra');
  } catch (eFetch) {
    Logger.log('[Corregir Guerra<-Control_2] AVISO: no se pudo refrescar el cache de clanes (' +
      eFetch.message + '). Se continúa igual -- Control/Control_2 podrían no repintarse al final.');
  }

  var shC2 = ss.getSheetByName('Control_2');
  if (!shC2) { Logger.log('[Corregir Guerra<-Control_2] ABORT: hoja Control_2 no encontrada.'); return; }

  var lastRowC2 = shC2.getLastRow();
  if (lastRowC2 < 4) {
    Logger.log('[Corregir Guerra<-Control_2] ABORT: Control_2 no tiene filas de datos (desde fila 4).');
    return;
  }

  // Misma temporada que muestra Control_2 ahora mismo — mismo mecanismo que [→ Contexto_Base_Web.md §18B065]
  var ctxReal = _getCtx();
  var temporadaMostrar = ctxReal.temporada;
  var shExtra = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (shExtra) {
    var mostrarVal = shExtra.getRange(2, 7).getValue(); // G2 = Mostrar
    var temporadaExtra = Number(mostrarVal);
    if (temporadaExtra) temporadaMostrar = temporadaExtra;
  }

  var numFilasC2 = lastRowC2 - 3;
  var tagsC2 = shC2.getRange(4, CC2.TAG, numFilasC2, 1).getValues();
  var gridC2 = shC2.getRange(4, COL_INICIO_GRID2, numFilasC2, GRID_WIDTH2).getValues();
  // 17-nov-2026 (tanda 13a): Control_2 tiene una fila por jugador Y por clan; el Tag del clan de cada fila está en la columna Clan_Tag (CC2.CLAN_TAG).
  var clanTagsC2 = (shC2.getMaxColumns() >= CC2.CLAN_TAG) ? shC2.getRange(4, CC2.CLAN_TAG, numFilasC2, 1).getValues() : [];
  var filasPorTagC2 = {}; // tag del jugador -> cuántas filas tiene en Control_2
  for (var i0 = 0; i0 < numFilasC2; i0++) {
    var tag0 = String(tagsC2[i0][0] || '').trim();
    if (tag0) filasPorTagC2[tag0] = (filasPorTagC2[tag0] || 0) + 1;
  }

  // Lista de correcciones a aplicar: { tag, semana(1-based), ataques, fame, barcos }.
  // Jugador con UNA fila: se corrige el total del jugador por semana, como siempre. Jugador con VARIAS filas (varios clanes): se arma una corrección por clan
  // ('tag|semana' -> { tag, semana, clanes: [{ clanTag, ataques, fame, barcos }] }) y se aplica con la rama por ClanTag, que escribe cada clan por separado.
  var correcciones = [];
  var correccionesPorClan = {};
  var filasSinTag = 0, semanasVacias = 0, filasSinClanTagC2 = 0;
  for (var i = 0; i < numFilasC2; i++) {
    var tag = String(tagsC2[i][0] || '').trim();
    if (!tag) { filasSinTag++; continue; }
    var variasFilasC2 = filasPorTagC2[tag] > 1;
    var clanTagFilaC2 = _normalizarClanTagCorreccion(clanTagsC2[i] ? clanTagsC2[i][0] : '');
    if (variasFilasC2 && !clanTagFilaC2) { filasSinClanTagC2++; continue; } // con varias filas hace falta el clan de cada una
    for (var sem = 0; sem < 5; sem++) {
      var ataques = gridC2[i][OFF2.ATA + sem];
      if (ataques === '' || ataques === null) { semanasVacias++; continue; } // semana futura, en blanco
      var puntaje = gridC2[i][OFF2.PUN + sem];
      var barcos  = gridC2[i][OFF2.BAR + sem];
      if (!variasFilasC2) {
        correcciones.push({
          tag: tag, semana: sem + 1,
          ataques: Number(ataques) || 0,
          fame: Number(puntaje) || 0,
          barcos: Number(barcos) || 0
        });
      } else {
        var claveCorrClan = tag + '|' + (sem + 1);
        if (!correccionesPorClan[claveCorrClan]) correccionesPorClan[claveCorrClan] = { tag: tag, semana: sem + 1, clanes: [] };
        correccionesPorClan[claveCorrClan].clanes.push({
          clanTag: clanTagFilaC2,
          ataques: Number(ataques) || 0,
          fame: Number(puntaje) || 0,
          barcos: Number(barcos) || 0
        });
      }
    }
  }
  var clavesCorrClan = Object.keys(correccionesPorClan);

  if (correcciones.length === 0 && clavesCorrClan.length === 0) {
    Logger.log('[Corregir Guerra<-Control_2] Nada que corregir (0 semanas con datos en Control_2).');
    return;
  }

  var fuente = _cargarFuenteGuerraParaTemporada(temporadaMostrar, ctxReal.temporada);
  if (!fuente) { Logger.log('[Corregir Guerra<-Control_2] ABORT: no se pudo cargar la fuente de Guerra (hoja/CSV).'); return; }

  var offsetsPorClave = _construirOffsetsPorClave(fuente.filas, temporadaMostrar);
  var stats = {};

  for (var c = 0; c < correcciones.length; c++) {
    var corr = correcciones[c];
    _aplicarCorreccionAGuerraConReparto(
      fuente, offsetsPorClave, temporadaMostrar, corr.semana, corr.tag,
      { ataquesSemana: corr.ataques, fame: corr.fame, barcos: corr.barcos },
      {}, stats
    );
  }

  // 17-nov-2026 (tanda 13a): jugadores con varias filas en Control_2 (un jugador en 2 o más clanes esa temporada). Cada fila es de un clan: se aplica por ClanTag
  // (_aplicarCorreccionConClanTagAFuente_), la misma rama que usan las correcciones de RoyaleAPI con ClanTag, con sus comprobaciones y su registro en Revision_Guerra.csv.
  // Antes se corregía el total del jugador sin saber de qué clan era cada parte (el caso de §PF402).
  var revisionPorClan = [];
  if (clavesCorrClan.length > 0) {
    var nombresPorTagC2;
    try { nombresPorTagC2 = _mapaNombresClanTerna_(CFG.TERNA_TAGS.slice()); } catch (eNomC2) { nombresPorTagC2 = undefined; } // si falla, la rama los arma ella misma
    for (var cc = 0; cc < clavesCorrClan.length; cc++) {
      var corrClan = correccionesPorClan[clavesCorrClan[cc]];
      var vClan = { ataquesSemana: 0, fame: 0, barcos: 0, clanes: [], filasPorClan: [], perfil: null };
      for (var kc = 0; kc < corrClan.clanes.length; kc++) {
        var cl = corrClan.clanes[kc];
        vClan.ataquesSemana += cl.ataques;
        vClan.fame += cl.fame;
        vClan.barcos += cl.barcos;
        vClan.clanes.push(cl.clanTag);
        vClan.filasPorClan.push({ clanTag: cl.clanTag, ataquesSemana: cl.ataques, fame: cl.fame, barcos: cl.barcos });
      }
      _aplicarCorreccionConClanTagAFuente_(
        fuente, offsetsPorClave, temporadaMostrar, corrClan.semana, corrClan.tag, vClan,
        { revision: revisionPorClan, nombresPorTag: nombresPorTagC2 }, stats
      );
    }
  }

  _guardarFuenteGuerra(fuente);
  try { _registrarRevisionGuerraConCandado_(revisionPorClan); } catch (eRevC2) {
    Logger.log('[Corregir Guerra<-Control_2] Corrección aplicada pero no se pudo escribir ' + REVISION_GUERRA_CSV + ': ' + eRevC2.message);
  }

  // Repinta Control y Control_2 ya con la fuente corregida.
  try { updateControlSheet(); } catch (eCtrl) {
    Logger.log('[Corregir Guerra<-Control_2] Corrección aplicada pero updateControlSheet() falló: ' + eCtrl.message);
  }
  try { actualizarControl2(); } catch (eCtrl2) {
    Logger.log('[Corregir Guerra<-Control_2] Corrección aplicada pero actualizarControl2() falló: ' + eCtrl2.message);
  }

  var esTemporadaActual = (fuente.tipo === 'hoja');
  Logger.log('[Corregir Guerra<-Control_2] Temporada ' + temporadaMostrar +
    (esTemporadaActual ? ' (actual, corregida en hoja Guerra + Backup_Guerra.csv).' : ' (histórica, corregida solo en Backup_Guerra.csv).') +
    ' Claves procesadas: ' + correcciones.length +
    '. Ajustadas: ' + (stats.corregidas || 0) + '. Reconstruidas desde cero: ' + (stats.reconstruidas || 0) +
    '. Sin clan (no se crearon filas): ' + (stats.sinClan || 0) +
    '. Filas de Control_2 sin Tag: ' + filasSinTag + '. Semanas en blanco omitidas: ' + semanasVacias + '.' +
    // 17-nov-2026 (tanda 13a): jugadores con varias filas, corregidos por clan.
    ' Por clan (jugadores con varias filas): ' + clavesCorrClan.length + ' semana(s) de jugador; sin cambio ' + (stats.ccSinCambio || 0) +
    ', alarmas ' + (stats.ccAlarmas || 0) + ', revertidas ' + (stats.ccRevertidos || 0) + ', incompletas ' + (stats.ccIncompletos || 0) +
    ', sin presencia ' + (stats.ccSinPresencia || 0) + '; filas sin Clan_Tag omitidas: ' + filasSinClanTagC2 + '.');
}

/**
 * aplicarCorreccionGuerraATemporadaSeleccionada() [→ Contexto_Base_Web.md §18B066]
 */
function aplicarCorreccionGuerraATemporadaSeleccionada() {
  // §PF762 (H-027): marca de ejecución como el resto de las herramientas que reescriben Guerra.
  _ejecutarConLockManual_('aplicarCorreccionGuerraATemporadaSeleccionada', _aplicarCorreccionGuerraATemporadaSeleccionadaImpl_);
}

function _aplicarCorreccionGuerraATemporadaSeleccionadaImpl_() {
  var ss = _getSs();
  var ctxReal = _getCtx();
  var temporadaMostrar = ctxReal.temporada;
  var shExtra = ss.getSheetByName(CFG.SHEETS.EXTRA);
  if (shExtra) {
    var mostrarVal = shExtra.getRange(2, 7).getValue(); // G2 = Mostrar
    var temporadaExtra = Number(mostrarVal);
    if (temporadaExtra) temporadaMostrar = temporadaExtra;
  }

  var overlay = _cargarOverlayCorreccionesGuerra();
  var claves = Object.keys(overlay).filter(function (clave) {
    return String(clave.split('|')[0]) === String(temporadaMostrar);
  });

  if (!claves.length) {
    Logger.log('[Corregir Guerra<-RoyaleAPI] Temporada ' + temporadaMostrar +
      ': no hay correcciones en ' + CORRECCIONES_GUERRA_CSV + ' para esta temporada.');
    return;
  }

  try {
    capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'CorreccionGuerra'); // ver comentario equivalente en corregirGuerraYControlDesdeControl2()
  } catch (eFetch) {
    Logger.log('[Corregir Guerra<-RoyaleAPI] AVISO: no se pudo refrescar el cache de clanes (' +
      eFetch.message + '). Se continúa igual.');
  }

  var fuente = _cargarFuenteGuerraParaTemporada(temporadaMostrar, ctxReal.temporada);
  if (!fuente) { Logger.log('[Corregir Guerra<-RoyaleAPI] ABORT: no se pudo cargar la fuente de Guerra (hoja/CSV).'); return; }

  var offsetsPorClave = _construirOffsetsPorClave(fuente.filas, temporadaMostrar);
  var stats = {};
  var temporadaRoyaleApi = _getTemporadaRoyaleApiDesdePropia(temporadaMostrar);
  // 3.3b: revisiones (Revision_Guerra.csv) y orden fijo de clanes Terna para el reparto del domingo.
  var revisionAcum = [];
  var ternaOrden = [];
  try { ternaOrden = _getNombresClanesTernaOrdenados(); } catch (eTerna) { ternaOrden = []; }
  // 3.3c-2b: nombres de los clanes Terna (una sola vez por corrida) para la rama con ClanTag.
  var nombresPorTag; // si falla, la rama los arma ella misma
  try { nombresPorTag = _mapaNombresClanTerna_(CFG.TERNA_TAGS.slice()); } catch (eNom) { nombresPorTag = undefined; }

  for (var i = 0; i < claves.length; i++) {
    var partes = claves[i].split('|');
    var semana = Number(partes[1]);
    var tag = partes[2];
    var v = overlay[claves[i]];
    _aplicarCorreccionOverlayAFuente_(
      fuente, offsetsPorClave, temporadaMostrar, semana, tag, v,
      { temporadaRoyaleApi: temporadaRoyaleApi, revision: revisionAcum, ternaOrden: ternaOrden, nombresPorTag: nombresPorTag }, stats
    );
  }

  _guardarFuenteGuerra(fuente);
  try { _registrarRevisionGuerraConCandado_(revisionAcum); } catch (eRev) {
    Logger.log('[Corregir Guerra<-RoyaleAPI] Corrección aplicada pero no se pudo escribir ' + REVISION_GUERRA_CSV + ': ' + eRev.message);
  }

  try { updateControlSheet(); } catch (e1) {
    Logger.log('[Corregir Guerra<-RoyaleAPI] Corrección aplicada pero updateControlSheet() falló: ' + e1.message);
  }
  try { actualizarControl2(); } catch (e2) {
    Logger.log('[Corregir Guerra<-RoyaleAPI] Corrección aplicada pero actualizarControl2() falló: ' + e2.message);
  }

  Logger.log('[Corregir Guerra<-RoyaleAPI] Temporada ' + temporadaMostrar + ': ' + claves.length +
    ' clave(s) procesada(s). Ajustadas: ' + (stats.corregidas || 0) +
    '. Reconstruidas desde cero: ' + (stats.reconstruidas || 0) +
    '. Reparto del domingo sin ClanTag: acreditadas ' + (stats.repDomAcreditadas || 0) + ', alarmas ' + (stats.repDomAlarmas || 0) +
    ', pendientes ' + (stats.repDomPendientes || 0) + '. Con ClanTag: aplicadas ' + (stats.ccAplicadas || 0) +
    ', reconstruidas ' + (stats.ccReconstruidas || 0) + ', sin cambio ' + (stats.ccSinCambio || 0) +
    ', alarmas ' + (stats.ccAlarmas || 0) + ', revertidas ' + (stats.ccRevertidos || 0) +
    ', incompletas ' + (stats.ccIncompletos || 0) + ', clanes ajenos ignorados ' + (stats.ccIgnoradas || 0) + '.');
}

/**
 * aplicarCorreccionGuerraATodasLasTemporadas() [→ Contexto_Base_Web.md §18B067]
 * §PF358 (4-nov-2026): corre como cadena por tandas (id CORRGUERRA, motor _ejecutarPorTandas()). La versión anterior recorría todas las temporadas en una sola ejecución y la
 * plataforma la cortaba a los 6 minutos (T22, 4-nov-2026), sin repintar Control ni Control_2. Ahora cada tanda aplica las correcciones hasta agotar su presupuesto
 * (CFG.CORRGUERRA_PRESUPUESTO_MS), guarda lo hecho, anota el avance y programa sola la continuación; no hace falta volver a correr nada. Si la cancelas con cancelarEjecucion() o corres
 * esta función otra vez, empieza de cero (es seguro: lo ya aplicado no cambia). El detalle del avance sale en el registro.
 */
function aplicarCorreccionGuerraATodasLasTemporadas() {
  if (!_adquirirLockEjecucion('aplicarCorreccionGuerraATodasLasTemporadas')) return;
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('CORRGUERRA_ESTADO');
  props.setProperty('CORRGUERRA_PASO', '0');
  _continuarAplicarCorreccionGuerraATodas();
}

/**
 * _continuarAplicarCorreccionGuerraATodas() - punto de entrada de aplicarCorreccionGuerraATodasLasTemporadas() y del activador de continuación (§PF358). [→ Contexto_Base_Web.md §PF358]
 * Cuando la cadena termina escribe el resumen de todas las temporadas, borra el estado guardado y libera el candado.
 */
function _continuarAplicarCorreccionGuerraATodas() {
  var props = PropertiesService.getScriptProperties();
  var paso = parseInt(props.getProperty('CORRGUERRA_PASO') || '0', 10);
  Logger.log(paso === 0 ? '=== Corrección de Guerra (todas las temporadas) INICIO ===' : '=== Corrección de Guerra (todas las temporadas) CONTINÚA desde el paso ' + (paso + 1) + '/' + PASOS_CORRGUERRA.length + ' ===');
  try {
    var completo = _ejecutarPorTandas('CORRGUERRA', PASOS_CORRGUERRA, CFG.CORRGUERRA_PRESUPUESTO_MS, '_continuarAplicarCorreccionGuerraATodas', NOMBRES_PASOS_CORRGUERRA);
    if (completo) {
      _cgwResumenCorrGuerra_(props);
      props.deleteProperty('CORRGUERRA_ESTADO');
      _liberarLockEjecucion();
      Logger.log('=== Corrección de Guerra (todas las temporadas) FIN ===');
    }
    // Si no está completo, el candado NO se libera: _ejecutarPorTandas ya refrescó su marca y programó la continuación.
  } catch (e) {
    props.deleteProperty('CORRGUERRA_PASO');
    props.deleteProperty('CORRGUERRA_ESTADO');
    _borrarTriggersDeContinuacion('_continuarAplicarCorreccionGuerraATodas');
    _liberarLockEjecucion();
    Logger.log('[Corregir Guerra<-RoyaleAPI] ERROR: ' + e.message + ' — candado liberado. Lo ya guardado queda; vuelve a correr la función para retomar desde cero.');
    throw e;
  }
}

/**
 * limpiarCorreccionesGuerraAprobadasImplementadas() [→ Contexto_Base_Web.md §18B068]
 */
function limpiarCorreccionesGuerraAprobadasImplementadas() {
  // §PF164: con el formato ancho hay UNA fila por jugador y semana (clanes y perfil juntos), así que se borra el jugador-semana
  // completo, y solo si TODAS sus entradas están aprobadas e implementadas (Sí y Sí). Hoy Aprobación está vacía en todas las filas
  // y esta función no borra nada. La regla que quiere la usuaria para borrar («solo si se cumplen los acumulados de cada clan y
  // del perfil») sigue sin definirse. [→ Contexto_Base_Web.md §PF164]
  var mapa = _cargarOverlayCorreccionesGuerraPorClan();
  var claves = Object.keys(mapa);
  if (!claves.length) {
    Logger.log('[CorreccionGuerra] Nada que limpiar — ' + CORRECCIONES_GUERRA_CSV + ' no existe todavía o está vacío.');
    return;
  }

  var grupos = {};
  for (var i = 0; i < claves.length; i++) {
    var p = claves[i].split('|'); // temporada | semana | clantag | tag
    var g = p[0] + '|' + p[1] + '|' + p[3];
    if (!grupos[g]) grupos[g] = [];
    grupos[g].push(claves[i]);
  }
  var borradas = 0, semanasBorradas = 0;
  Object.keys(grupos).forEach(function (g) {
    var ks = grupos[g];
    var todas = ks.every(function (k) { return mapa[k].aprobacion === 'Sí' && mapa[k].implementacion === 'Sí'; });
    if (!todas) return;
    ks.forEach(function (k) { delete mapa[k]; borradas++; });
    semanasBorradas++;
  });

  if (borradas > 0) _guardarOverlayCorreccionesGuerra(mapa);
  Logger.log('[CorreccionGuerra] Limpieza manual: ' + semanasBorradas + ' jugador-semana(s) borrada(s) (' + borradas +
    ' entrada(s) con Aprobación=Sí + Implementación=Sí). Quedan ' + Object.keys(mapa).length + ' entrada(s) en el CSV.');
}

/**
 * agregarIdCorreccionesGuerraCSV()  (§PF238; §PF242 añade las columnas de temporada RoyaleAPI y Supercell; se corre a mano desde el editor)
 * Vuelve a escribir Correcciones_Guerra.csv tal como está para que las columnas calculadas (ID y temporadas) aparezcan en todas las filas sin esperar a la
 * próxima corrección. No cambia ningún dato: lee y escribe con las mismas funciones de siempre. Usa el mismo candado que las correcciones.
 */
function agregarIdCorreccionesGuerraCSV() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('[CorreccionGuerra] Ocupado guardando otra corrección; intenta de nuevo en unos segundos.'); return; }
  try {
    var mapa = _cargarOverlayCorreccionesGuerraPorClan();
    var n = Object.keys(mapa).length;
    if (!n) { Logger.log('[CorreccionGuerra] ' + CORRECCIONES_GUERRA_CSV + ' no existe o está vacío: nada que hacer.'); return; }
    _guardarOverlayCorreccionesGuerra(mapa);
    Logger.log('[CorreccionGuerra] Columnas calculadas (ID y temporadas RoyaleAPI y Supercell) agregadas a ' + CORRECCIONES_GUERRA_CSV + ' (' + n + ' entradas reescritas sin cambiar datos).');
  } finally {
    lock.releaseLock();
  }
}

/**
 * quitarPerfilSinClanRevisar() y quitarPerfilSinClan()  (§PF496 punto 13; se corren a mano desde el editor)
 * Quitan de Correcciones_Guerra.csv la parte del perfil (columnas «RoyaleAPI», origen y clan) de las filas con origen «perfil» y «Clan RoyaleAPI» vacío,
 * para que la corrección completa y la de jugadores elegidos las vuelvan a leer. Sin esa parte el backend no tiene fila de perfil que comparar y
 * la entrante se guarda como nueva (con su clan). NO borra la fila entera: si el jugador-semana trae datos de un clan (Log o Analytics), esos se conservan;
 * solo desaparece la fila cuando no le queda ninguna entrada. La versión «Revisar» solo cuenta y no escribe nada.
 * Antes de escribir guarda una copia exacta del archivo (Correcciones_Guerra_antes_quitar_perfil_sin_clan_AAAAMMDD_HHmmss.csv) para poder devolverlo.
 * Al final dice qué tags visita sola la corrección completa (tienen datos de clan y ya no tienen perfil, §PF246) y cuáles hay que pegar en
 * «Corrección de jugadores elegidos» (solo tenían perfil, o tienen otras semanas con perfil).
 * Usa el mismo candado que las correcciones. [→ Contexto_Base_Web.md §PF496]
 */
function quitarPerfilSinClanRevisar() { _quitarPerfilSinClan_(false); }
function quitarPerfilSinClan() { _quitarPerfilSinClan_(true); }

function _quitarPerfilSinClan_(aplicar) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('[PerfilSinClan] Ocupado guardando otra corrección; intenta de nuevo en unos segundos.'); return; }
  try {
    var texto = _loadCSVFromDrive(CORRECCIONES_GUERRA_CSV);
    if (!texto) { Logger.log('[PerfilSinClan] ' + CORRECCIONES_GUERRA_CSV + ' no existe o está vacío: nada que hacer.'); return; }
    var mapa = _cgwLeerOverlayDeTexto_(texto);
    var claves = Object.keys(mapa);

    var gruposConClan = {}; // temporada|semana|tag con alguna entrada de clan
    claves.forEach(function (k) {
      var p = k.split('|'); // temporada | semana | clantag | tag
      if (p[2] !== '') gruposConClan[p[0] + '|' + p[1] + '|' + p[3]] = true;
    });

    var quitar = [], conAtaques = 0, sinAtaques = 0, conDatosClan = 0, soloPerfil = 0, tagsQuitados = {};
    claves.forEach(function (k) {
      var p = k.split('|');
      if (p[2] !== '') return;
      var e = mapa[k];
      if (e.origenPerfil !== CGW_ORIGEN_PERFIL || e.clanPerfil) return;
      quitar.push(k);
      tagsQuitados[p[3]] = true;
      if (e.ataquesSemana > 0 || e.fame > 0) conAtaques++; else sinAtaques++;
      if (gruposConClan[p[0] + '|' + p[1] + '|' + p[3]]) conDatosClan++; else soloPerfil++;
    });

    Logger.log('[PerfilSinClan] Filas de perfil sin «Clan RoyaleAPI»: ' + quitar.length + ' (' + conAtaques + ' con ataques o fame, ' + sinAtaques + ' con 0) de ' +
      Object.keys(tagsQuitados).length + ' tag(s). De ellas, ' + conDatosClan + ' comparten fila con datos de clan (esos datos se conservan) y ' + soloPerfil + ' son solo perfil (la fila desaparece).');
    if (!quitar.length) return;

    quitar.forEach(function (k) { delete mapa[k]; });
    var visitaCompleta = {};
    _tagsSinPerfilEnOverlay_(mapa).forEach(function (t) { visitaCompleta[t] = true; });
    var visitanSolos = [], paraElegidos = [];
    Object.keys(tagsQuitados).sort().forEach(function (t) { (visitaCompleta[t] ? visitanSolos : paraElegidos).push(t); });
    Logger.log('[PerfilSinClan] La corrección completa visita sola (si siguen activos en los clanes Terna): ' + visitanSolos.length + ' tag(s). Para «Corrección de jugadores elegidos» (pégalos separados por coma): ' + paraElegidos.length + ' tag(s).');
    for (var i = 0; i < paraElegidos.length; i += 50) {
      Logger.log('[PerfilSinClan] Elegidos ' + (i + 1) + ' a ' + Math.min(i + 50, paraElegidos.length) + ': ' + paraElegidos.slice(i, i + 50).join(', '));
    }

    if (!aplicar) {
      Logger.log('[PerfilSinClan] SIMULACIÓN: no se escribió nada. Para aplicar corre quitarPerfilSinClan().');
      return;
    }
    var sello = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT-5', 'yyyyMMdd_HHmmss');
    var copia = 'Correcciones_Guerra_antes_quitar_perfil_sin_clan_' + sello + '.csv';
    _saveCSVToDrive(copia, texto);
    _guardarOverlayCorreccionesGuerra(mapa);
    if (typeof _webUltimaGuerraPreviaInvalidar_ === 'function') _webUltimaGuerraPreviaInvalidar_();
    Logger.log('[PerfilSinClan] LISTO: se quitó la parte de perfil de ' + quitar.length + ' fila(s). Copia previa en ' + copia + '. Ahora corre la Corrección de Guerra completa y después la de jugadores elegidos con la lista de arriba.');
  } finally {
    lock.releaseLock();
  }
}

// ----- §PF616: filas de perfil en 0 de quien no figuraba en el clan -----

/**
 * CGW_FILAS_CERO_SIN_CLUB_PF616 [→ Contexto_Base_Web.md §PF616]
 * Filas del perfil de RoyaleAPI con 0 ataques y 0 fame de quien no figuraba en ninguna foto de miembros del clan esa semana (semanas con 6 o más fotos,
 * temporadas RoyaleAPI 133 a 137; 213 filas de 114 jugadores, sacadas con «Consolidados de cambios/analizar_filas_cero.py --lista» el 3-dic-2026).
 * Formato: tag del jugador -> «temporadaRoyaleAPI:semana» separados por coma. La temporada es la de RoyaleAPI, no la propia.
 */
var CGW_FILAS_CERO_SIN_CLUB_PF616 = {
  '#200RPCYV8L': '133:2,133:3,133:4,133:5',
  '#200U29J9C9': '133:4,133:5',
  '#2082RCRLPP': '133:4,133:5',
  '#208GCR8UYQ': '133:4,133:5',
  '#208QVCUPU9': '133:5',
  '#208VQYJVPV': '133:2,133:3,133:4,133:5',
  '#20GCYPPCRJ': '133:4,133:5',
  '#20L289JUJJ': '133:5',
  '#20LRGJP0G2': '133:4',
  '#20P8CC9G02': '133:3,133:4,133:5',
  '#20PR89LUGR': '133:3,133:4,133:5',
  '#20RRJ82CLR': '135:1',
  '#20UU2PU0QG': '133:5',
  '#20UUCVQPU8': '133:4,133:5',
  '#20VLPP2QLU': '133:3,133:4,133:5',
  '#20YQGJVCR0': '133:4,133:5',
  '#2200GJV0G': '135:1',
  '#222PCLQQY2': '135:1',
  '#228GPYUPUQ': '133:5',
  '#29PYG2V8Q': '135:1',
  '#2Q8GJVR8V': '135:3',
  '#2RVP2J0U8': '133:5',
  '#8Y90PPQYP': '133:2,133:3,133:4',
  '#920L08LQP': '133:5',
  '#928CYUQ9Y': '133:2,133:3',
  '#98YCLV0RV': '133:3,133:5',
  '#99899RJ9Y': '133:5',
  '#9CV0P9UV9': '133:5',
  '#9GJ8UVJ2J': '133:2,133:3,133:4,133:5',
  '#9LPLJJV22': '133:3',
  '#9RCYR9J8V': '133:2',
  '#9Y88C8U8Y': '133:2,133:3,133:4,133:5',
  '#C09000VLQ': '133:2,133:3,133:4,133:5',
  '#C8RJJ8R22': '133:5',
  '#C8V200V2': '135:1',
  '#C92GJYP82': '133:3,133:4',
  '#CC9JP9QQJ': '133:4,133:5',
  '#CCR20VCVC': '133:3,133:4',
  '#CRU8CCU2Q': '133:5',
  '#CRV9J8C9L': '133:4,133:5',
  '#CV80P2RYP': '133:3,133:4,133:5',
  '#CVU00C9LV': '133:4,133:5',
  '#G2CY9RL8R': '133:4,133:5',
  '#GJQGRC9P': '133:3,133:4,133:5',
  '#GU2QYVY99': '135:1',
  '#GVG990CG0': '133:5',
  '#J2CV9QVL0': '133:4,133:5',
  '#J9LY0U8JG': '133:4,133:5',
  '#JCGU28VJV': '133:5',
  '#JLU999JRU': '133:3,133:5',
  '#JQ8U8GPCG': '133:2,133:4,133:5',
  '#JR88CULJ0': '133:5',
  '#JUJRGR8YL': '133:2,133:3,133:4,133:5',
  '#JUYLCJGRL': '133:4,133:5',
  '#JV0UPRQY': '135:1',
  '#JY9V20C2U': '133:4',
  '#L8V2GCRCQ': '133:3',
  '#LPJY28VVU': '133:5',
  '#LUCQUJJUJ': '135:1',
  '#LVV2JRRQU': '133:3,133:4,133:5',
  '#P2Q0QCUPV': '133:4,133:5',
  '#P9RLYPQCG': '134:1',
  '#PCV8GCRQ2': '133:4,133:5',
  '#PGQCPGUGR': '134:1',
  '#PL0J20JUP': '135:1',
  '#PR8GJCL0J': '133:3,133:4,133:5',
  '#Q28U0Y9UQ': '133:2',
  '#Q8R0YQC2G': '133:4,133:5',
  '#QGY220UCU': '133:5',
  '#RQULULJVY': '133:2,133:4,133:5',
  '#RRVUG2PRQ': '135:1',
  '#RYQ9UJQ0P': '133:3,133:4,133:5',
  '#U0RVGYJUJ': '133:5',
  '#U2229YUJQ': '133:5',
  '#U8JJGGUGC': '133:3,133:4,133:5',
  '#U8UU2GL82': '133:4,133:5',
  '#U8Y2PC20G': '133:5',
  '#U98RJ28PG': '135:1',
  '#U9RCY9U28': '133:4,133:5',
  '#UCCRR9G2G': '135:1',
  '#UCVP89PJQ': '133:2,133:3',
  '#UGC2089U2': '133:4,133:5',
  '#UGURJ0RUJ': '133:4,133:5',
  '#UP8JYLRYG': '133:5',
  '#UR98R0VJY': '135:1',
  '#UU2JVLLLP': '135:1',
  '#UUPRQJC88': '133:3,133:4,133:5',
  '#UUR9GLVQG': '133:3,133:4,133:5',
  '#UUYQ29RCV': '133:4,133:5',
  '#UVLQ0RC2G': '133:2,133:3,133:4,133:5',
  '#V99Q89C09': '133:4',
  '#V9QCYQLLC': '135:1',
  '#VG2RYYVP': '135:1',
  '#VGCLGQ0RV': '133:5',
  '#VGVGCY0R9': '133:4,133:5',
  '#VJQ8LRLPU': '133:2',
  '#VJU9PYL2U': '133:5',
  '#VLGU200JQ': '133:2',
  '#VLL0QC8UQ': '133:5',
  '#VLUGPVQ9R': '133:2,133:3,133:4,133:5',
  '#VQ8G8GJJ9': '133:3,133:4,133:5',
  '#VQL2JJC0Q': '133:5',
  '#VQPVV2J2Q': '133:4,133:5',
  '#VQVLYJQ99': '133:4,133:5',
  '#VRJYL89RL': '133:2,133:3,133:4,133:5',
  '#VRL8R022Y': '133:3,133:4,133:5',
  '#VRRPCJR22': '133:3,133:4,133:5',
  '#VULPQJC8L': '133:4,133:5',
  '#VUVC9P8VL': '133:5',
  '#YLVLU28JJ': '133:5',
  '#YPQQP8GLL': '133:3,133:4',
  '#YQQUVQL0P': '133:3,133:4,133:5',
  '#YVGJ9LGL0': '133:4,133:5',
  '#YVL882QP9': '133:2,133:3,133:4,133:5'
};
// Semanas que la usuaria confirmó a mano, fuera de la lista del análisis (3-dic-2026: la semana 1 de la 133 solo tenía 2 fotos de miembros). [→ Contexto_Base_Web.md §PF645]
var CGW_FILAS_CERO_SIN_CLUB_CONFIRMADAS_ = { '#Q28U0Y9UQ': '133:1' };
var CGW_FILAS_CERO_SIN_CLUB_SET_ = null;

function _cgwFilasCeroSinClubSet_() {
  if (CGW_FILAS_CERO_SIN_CLUB_SET_) return CGW_FILAS_CERO_SIN_CLUB_SET_;
  var set = {};
  [CGW_FILAS_CERO_SIN_CLUB_PF616, CGW_FILAS_CERO_SIN_CLUB_CONFIRMADAS_].forEach(function (lista) {
    Object.keys(lista).forEach(function (tg) {
      lista[tg].split(',').forEach(function (ts) { set[tg + '|' + ts] = true; });
    });
  });
  CGW_FILAS_CERO_SIN_CLUB_SET_ = set;
  return set;
}

/**
 * _cgwEsFilaCeroSinClubPF616_(tag, temporadaRoyale, semana, ataques, fame, fuente, clanTag)
 * true si es una fila del perfil (sin ClanTag, origen «perfil») con 0 ataques y 0 fame de la lista de arriba. Sirve para borrarla y para no volver a guardarla
 * cuando Tampermonkey la reenvíe. Una fila con algún ataque o fame no coincide nunca, aunque esté en la lista.
 */
function _cgwEsFilaCeroSinClubPF616_(tag, temporadaRoyale, semana, ataques, fame, fuente, clanTag) {
  if (_normalizarClanTagCorreccion(clanTag) !== '') return false;
  if (String(fuente || '').trim().toLowerCase() !== CGW_ORIGEN_PERFIL) return false;
  if (Number(ataques) !== 0 || Number(fame) !== 0) return false;
  return _cgwFilasCeroSinClubSet_()[String(tag).trim().toUpperCase() + '|' + Number(temporadaRoyale) + ':' + Number(semana)] === true;
}

/**
 * quitarFilasCeroSinClubRevisar() y quitarFilasCeroSinClub()  (§PF616; se corren a mano desde el editor)
 * Borran de Correcciones_Guerra.csv las filas de perfil de la lista CGW_FILAS_CERO_SIN_CLUB_PF616 que siguen con 0 ataques y 0 fame. Solo se quita la parte del
 * perfil: si el jugador-semana trae datos de un clan (Log o Analytics), esos se conservan; la fila desaparece solo cuando no le queda ninguna entrada.
 * La versión «Revisar» solo cuenta y no escribe nada. Antes de escribir guarda una copia exacta del archivo
 * (Correcciones_Guerra_antes_quitar_ceros_sin_club_AAAAMMDD_HHmmss.csv) para poder devolverlo. Usa el mismo candado que las correcciones.
 * Después de borrar, _aplicarCorreccionesGuerraImpl() descarta esas mismas filas si Tampermonkey las vuelve a enviar.
 */
function quitarFilasCeroSinClubRevisar() { _quitarFilasCeroSinClub_(false); }
function quitarFilasCeroSinClub() { _quitarFilasCeroSinClub_(true); }

function _quitarFilasCeroSinClub_(aplicar) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('[CerosSinClub] Ocupado guardando otra corrección; intenta de nuevo en unos segundos.'); return; }
  try {
    var medCsc1 = _medidorEmpieza_('_quitarFilasCeroSinClub_: _loadCSVFromDrive(' + CORRECCIONES_GUERRA_CSV + ')'); // §PF655: el corte del 2-dic en quitarFilasCeroSinClubRevisar no dejó ninguna línea
    var texto = _loadCSVFromDrive(CORRECCIONES_GUERRA_CSV);
    _medidorTermina_('_quitarFilasCeroSinClub_: _loadCSVFromDrive', medCsc1, (texto ? texto.length : 0) + ' caracteres');
    if (!texto) { Logger.log('[CerosSinClub] ' + CORRECCIONES_GUERRA_CSV + ' no existe o está vacío: nada que hacer.'); return; }
    var medCsc2 = _medidorEmpieza_('_quitarFilasCeroSinClub_: _cgwLeerOverlayDeTexto_ de ' + texto.length + ' caracteres'); // §PF655
    var mapa = _cgwLeerOverlayDeTexto_(texto);
    var claves = Object.keys(mapa);
    _medidorTermina_('_quitarFilasCeroSinClub_: _cgwLeerOverlayDeTexto_', medCsc2, claves.length + ' clave(s)');
    var offsetRoyale = _getTemporadaOffsetRoyaleApi(); // una sola lectura: leerlo por fila (PropertiesService) agotó los 6 minutos con las miles de filas del archivo (§PF242, §PF616)
    var setLista = _cgwFilasCeroSinClubSet_(); // §PF655: una sola variable en vez de dos llamadas (la función guarda su resultado, así que no cambia el tiempo; solo queda más claro)
    var enLista = Object.keys(setLista).length;

    var gruposConClan = {}; // temporada|semana|tag con alguna entrada de clan
    claves.forEach(function (k) {
      var p = k.split('|'); // temporada propia | semana | clantag | tag
      if (p[2] !== '') gruposConClan[p[0] + '|' + p[1] + '|' + p[3]] = true;
    });

    var quitar = [], conDatosClan = 0, soloPerfil = 0, yaConValores = [], noPerfil = 0, tagsQuitados = {};
    var latCsc = _latidoCrear_('_quitarFilasCeroSinClub_: revisión de claves', claves.length); // §PF655
    claves.forEach(function (k, ikCsc) {
      _latidoTick_(latCsc, ikCsc);
      var p = k.split('|');
      if (p[2] !== '') return;
      var e = mapa[k];
      var tsKey = String(p[3]).toUpperCase() + '|' + (Number(p[0]) + offsetRoyale) + ':' + Number(p[1]);
      if (setLista[tsKey] !== true) return;
      if (e.origenPerfil !== CGW_ORIGEN_PERFIL) { noPerfil++; return; }
      if (Number(e.ataquesSemana) !== 0 || Number(e.fame) !== 0 || Number(e.barcos) > 0) { yaConValores.push(tsKey); return; }
      quitar.push(k);
      tagsQuitados[p[3]] = true;
      if (gruposConClan[p[0] + '|' + p[1] + '|' + p[3]]) conDatosClan++; else soloPerfil++;
    });

    Logger.log('[CerosSinClub] La lista trae ' + enLista + ' fila(s). En el archivo hay ' + quitar.length + ' para quitar (de ' + Object.keys(tagsQuitados).length + ' jugador(es)): ' +
      conDatosClan + ' comparten fila con datos de clan (esos datos se conservan) y ' + soloPerfil + ' son solo perfil (la fila desaparece). ' +
      'No se tocan: ' + yaConValores.length + ' que ya tienen ataques, fame o barcos y ' + noPerfil + ' cuyo origen no es «perfil».' +
      (yaConValores.length ? ' Con valores: ' + yaConValores.slice(0, 20).join(', ') + (yaConValores.length > 20 ? '…' : '') : ''));
    if (!quitar.length) return;

    if (!aplicar) {
      Logger.log('[CerosSinClub] SIMULACIÓN: no se escribió nada. Para aplicar corre quitarFilasCeroSinClub().');
      return;
    }
    quitar.forEach(function (k) { delete mapa[k]; });
    var sello = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT-5', 'yyyyMMdd_HHmmss');
    var copia = 'Correcciones_Guerra_antes_quitar_ceros_sin_club_' + sello + '.csv';
    _saveCSVToDrive(copia, texto);
    _guardarOverlayCorreccionesGuerra(mapa);
    if (typeof _webUltimaGuerraPreviaInvalidar_ === 'function') _webUltimaGuerraPreviaInvalidar_();
    Logger.log('[CerosSinClub] LISTO: se quitó la parte de perfil de ' + quitar.length + ' fila(s). Copia previa en ' + copia + '. Para devolverlas, restaura esa copia como Correcciones_Guerra.csv.');
  } finally {
    lock.releaseLock();
  }
}

// Días en cero del día de la salida que la usuaria pidió quitar, uno por uno (clave «#TAG|#CLANTAG|dd/mm/aaaa»). No es una regla general: un cero el día de salida puede ser real. [→ Contexto_Base_Web.md §PF646]
var CGW_DIAS_CERO_SALIDA_CONFIRMADOS_ = { '#Q28U0Y9UQ|#GCRG8L00|04/07/2026': true };

/**
 * _diasCeroSinClubGuerraPlan_(filas, set)  [→ Contexto_Base_Web.md §PF645]
 * Función pura. filas: filas de Backup_Guerra.csv sin encabezado. set: claves «#TAG|temporadaRoyale:semana». Elige las filas diarias «Reconstruido» en cero de esas
 * semanas. Si algún día de ese jugador, semana y clan trae ataques, barcos o fame, no se toca ninguno de esos días. Las filas con otro Origen nunca se tocan.
 */
function _diasCeroSinClubGuerraPlan_(filas, set) {
  var celda = function (f, col) { return String(f[col - 1] === undefined || f[col - 1] === null ? '' : f[col - 1]).trim(); };
  var claveDe = function (f) { return celda(f, GC.TAG).toUpperCase() + '|' + Number(celda(f, GC.TEMPORADA_2)) + ':' + Number(celda(f, GC.SEMANA)); };
  var conActividad = {};
  filas.forEach(function (f) {
    if (set[claveDe(f)] !== true) return;
    var activa = [GC.ATAQUES_HOY, GC.ATAQUES_SEM, GC.BARCOS, GC.FAME].some(function (c) { return Number(celda(f, c)) > 0; });
    if (activa) conActividad[claveDe(f) + '|' + celda(f, GC.CLAN_TAG)] = true;
  });
  var borrar = {}, semanas = {}, n = 0, protegidas = 0;
  filas.forEach(function (f, idx) {
    var k = claveDe(f);
    var claveSalida = celda(f, GC.TAG).toUpperCase() + '|' + celda(f, GC.CLAN_TAG).toUpperCase() + '|' + celda(f, GC.FECHA).slice(0, 10);
    if (CGW_DIAS_CERO_SALIDA_CONFIRMADOS_[claveSalida] === true) { // §PF646: cualquier Origen, pero solo si sigue en cero
      if ([GC.ATAQUES_HOY, GC.BARCOS].some(function (c) { return Number(celda(f, c)) > 0; })) protegidas++;
      else { borrar[idx] = true; semanas[k] = true; n++; }
      return;
    }
    if (set[k] !== true) return;
    if (!_origenGuerraEs_(celda(f, GC.ORIGEN), 'Reconstruido') || conActividad[k + '|' + celda(f, GC.CLAN_TAG)]) { protegidas++; return; }
    borrar[idx] = true; semanas[k] = true; n++;
  });
  return { borrar: borrar, filas: n, semanas: Object.keys(semanas).length, protegidas: protegidas };
}

/**
 * quitarDiasCeroSinClubGuerraRevisar() y quitarDiasCeroSinClubGuerra()  (se corren a mano desde el editor) [→ Contexto_Base_Web.md §PF645]
 * Complemento de quitarFilasCeroSinClub(): esa limpia Correcciones_Guerra.csv; estas quitan de Backup_Guerra.csv los días «Reconstruido» en cero de las mismas semanas.
 * «Revisar» solo cuenta. Antes de escribir guarda una copia exacta (Backup_Guerra_antes_quitar_dias_cero_sin_club_AAAAMMDD_HHmmss.csv).
 */
function quitarDiasCeroSinClubGuerraRevisar() { _quitarDiasCeroSinClubGuerra_(false); }
function quitarDiasCeroSinClubGuerra() { _quitarDiasCeroSinClubGuerra_(true); }

function _quitarDiasCeroSinClubGuerra_(aplicar) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('[DiasCeroSinClub] Hay otra ejecución en curso; intenta de nuevo en unos minutos.'); return; }
  try {
    var texto = _loadCSVFromDrive('Backup_Guerra.csv');
    if (!texto) { Logger.log('[DiasCeroSinClub] Backup_Guerra.csv no existe o está vacío: nada que hacer.'); return; }
    var parsed = _parseCSV(texto);
    if (!parsed || parsed.length < 2) { Logger.log('[DiasCeroSinClub] Backup_Guerra.csv no tiene filas de datos.'); return; }
    var encabezado = parsed[0], filas = parsed.slice(1);
    if (String(encabezado[GC.TAG - 1] || '').trim() !== 'Tag' || String(encabezado[GC.TEMPORADA_2 - 1] || '').trim() !== 'Temporada_2' || String(encabezado[GC.ORIGEN - 1] || '').trim() !== 'Origen') {
      Logger.log('[DiasCeroSinClub] El encabezado de Backup_Guerra.csv no tiene el orden actual de columnas; no se toca nada.');
      return;
    }
    var plan = _diasCeroSinClubGuerraPlan_(filas, _cgwFilasCeroSinClubSet_());
    Logger.log('[DiasCeroSinClub] Días para quitar: ' + plan.filas + ' (de ' + plan.semanas + ' semana(s) de jugador). Filas de esas semanas que no se tocan (con actividad o sin Origen Reconstruido): ' + plan.protegidas + '.');
    if (!plan.filas) return;
    if (!aplicar) { Logger.log('[DiasCeroSinClub] SIMULACIÓN: no se escribió nada. Para aplicar corre quitarDiasCeroSinClubGuerra().'); return; }
    var sello = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT-5', 'yyyyMMdd_HHmmss');
    var copia = 'Backup_Guerra_antes_quitar_dias_cero_sin_club_' + sello + '.csv';
    _saveCSVToDrive(copia, texto);
    _saveCSVToDrive('Backup_Guerra.csv', _encodeCSV([encabezado].concat(filas.filter(function (f, idx) { return !plan.borrar[idx]; }))));
    if (typeof _webUltimaGuerraPreviaInvalidar_ === 'function') _webUltimaGuerraPreviaInvalidar_();
    Logger.log('[DiasCeroSinClub] LISTO: se quitaron ' + plan.filas + ' día(s). Copia previa en ' + copia + '. Para devolverlos, restaura esa copia como Backup_Guerra.csv.');
  } finally {
    lock.releaseLock();
  }
}

// ----- Auditorías de la guerra reconstruida -----

/**
 * auditarPisoBarcosAtaques() [→ Contexto_Base_Web.md §18B081]
 */
function auditarPisoBarcosAtaques() {
  // §PF762 (H-027): marca de ejecución como el resto de las herramientas que reescriben Guerra.
  _ejecutarConLockManual_('auditarPisoBarcosAtaques', _auditarPisoBarcosAtaquesImpl_);
}

function _auditarPisoBarcosAtaquesImpl_() {
  var ctxReal = _getCtx();
  var stats = { revisadas: 0, violaciones: 0, corregidas: 0 };

  // --- Hoja Guerra (solo puede tener la temporada vigente) ---
  var fuenteHoja = _cargarFuenteGuerraParaTemporada(ctxReal.temporada, ctxReal.temporada);
  if (fuenteHoja) {
    _auditarPisoEnFuente(fuenteHoja, ctxReal.temporada, stats);
    _guardarFuenteGuerra(fuenteHoja);
  }

  // --- Backup_Guerra.csv (histórico completo, todas las temporadas) ---
  var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
  if (csvText) {
    var parsed = _parseCSV(csvText);
    if (parsed && parsed.length > 1) {
      var encabezadoCsv = parsed[0];
      var filasCsv = [];
      for (var i = 1; i < parsed.length; i++) {
        var f = parsed[i].slice(0, GUERRA_TOTAL_COLS);
        while (f.length < GUERRA_TOTAL_COLS) f.push('');
        filasCsv.push(f);
      }
      var temporadasCsv = {};
      for (var r = 0; r < filasCsv.length; r++) {
        var t = String(filasCsv[r][GC.TEMPORADA - 1] || '');
        if (t) temporadasCsv[t] = true;
      }
      var fuenteCsv = { tipo: 'csv', encabezadoCsv: encabezadoCsv, filas: filasCsv };
      var temporadas = Object.keys(temporadasCsv);
      for (var tt = 0; tt < temporadas.length; tt++) {
        _auditarPisoEnFuente(fuenteCsv, temporadas[tt], stats);
      }
      _guardarFuenteGuerra(fuenteCsv);
    }
  }

  Logger.log('[Auditoría Barcos->Ataques] Filas-día revisadas: ' + stats.revisadas +
    '. Violaciones encontradas (AtaquesHoy < pisoBarcos): ' + stats.violaciones +
    '. Corregidas: ' + stats.corregidas + '.');
}

/**
 * _auditarReconstruccionesGuerraSospechosas() [→ Contexto_Base_Web.md §18B088]
 */
function _auditarReconstruccionesGuerraSospechosas() {
  var resultado = { revisadas: 0, sospechosas: [], sinDatosParaVerificar: [] };

  var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
  if (!csvText) {
    Logger.log('[Auditoría Reconstrucciones] No se encontró Backup_Guerra.csv.');
    return resultado;
  }
  var parsed = _parseCSV(csvText);
  if (!parsed || parsed.length < 2) {
    Logger.log('[Auditoría Reconstrucciones] Backup_Guerra.csv vacío o sin filas de datos.');
    return resultado;
  }

  var ventanasPorTag = _construirVentanasMembresiaTernaPorTag();
  var tz = Session.getScriptTimeZone() || 'America/Lima';

  // Agrupar filas Reconstruido por Temporada|Semana|Tag (mismo criterio que
  // el resto del archivo).
  var grupos = {};
  var ordenClaves = [];
  for (var i = 1; i < parsed.length; i++) {
    var f = parsed[i];
    if (!_origenGuerraEs_(f[GC.ORIGEN - 1], 'Reconstruido')) continue;

    var temporada = String(f[GC.TEMPORADA - 1] || '').trim();
    var semana    = String(f[GC.SEMANA - 1]    || '').trim();
    var tag       = String(f[GC.TAG - 1]       || '').trim();
    if (!temporada || !semana || !tag) continue;

    var clave = temporada + '|' + semana + '|' + tag;
    if (!grupos[clave]) { grupos[clave] = []; ordenClaves.push(clave); }
    grupos[clave].push(f);
  }

  for (var g = 0; g < ordenClaves.length; g++) {
    var grupo = grupos[ordenClaves[g]];
    resultado.revisadas++;

    // Fecha representativa de la semana: la del PeriodIndex más alto del
    // grupo (mismo criterio de "cierre de semana" que generarBackupGuerraSemanalCSV()).
    var filaRef = grupo[0];
    var pIdxMax = Number(filaRef[GC.PERIOD_IDX - 1]) || 0;
    for (var k = 1; k < grupo.length; k++) {
      var pIdx = Number(grupo[k][GC.PERIOD_IDX - 1]) || 0;
      if (pIdx > pIdxMax) { pIdxMax = pIdx; filaRef = grupo[k]; }
    }
    var fechaRef = filaRef[GC.FECHA - 1];
    if (!(fechaRef instanceof Date)) fechaRef = new Date(fechaRef);

    var sumaAtaques = 0, maxFame = 0, maxBarcos = 0;
    for (var kk = 0; kk < grupo.length; kk++) {
      sumaAtaques += Number(grupo[kk][GC.ATAQUES_HOY - 1]) || 0;
      maxFame = Math.max(maxFame, Number(grupo[kk][GC.FAME - 1]) || 0);
      maxBarcos = Math.max(maxBarcos, Number(grupo[kk][GC.BARCOS - 1]) || 0);
    }

    var tagGrupo = String(filaRef[GC.TAG - 1] || '').trim();
    var verificacion = _tagEstuvoEnTernaEnFecha(tagGrupo, fechaRef, ventanasPorTag);

    var entrada = {
      tag: tagGrupo,
      nombre: String(filaRef[GC.NOMBRE - 1] || ''),
      temporada: filaRef[GC.TEMPORADA - 1],
      semana: filaRef[GC.SEMANA - 1],
      fecha: (fechaRef instanceof Date && !isNaN(fechaRef.getTime()))
        ? Utilities.formatDate(fechaRef, tz, 'dd/MM/yyyy') : '',
      clanEnFila: String(filaRef[GC.CLAN - 1] || ''),
      ataques: sumaAtaques,
      fame: maxFame,
      barcos: maxBarcos
    };

    if (verificacion === false) {
      resultado.sospechosas.push(entrada);
      Logger.log('[Auditoría Reconstrucciones] SOSPECHOSA: Tag=' + entrada.tag +
        ' (' + entrada.nombre + ') Temporada=' + entrada.temporada + ' Semana=' + entrada.semana +
        ' Fecha=' + entrada.fecha + ' ClanEnFila=' + entrada.clanEnFila +
        ' Ataques=' + entrada.ataques + ' Fame=' + entrada.fame + ' Barcos=' + entrada.barcos +
        ' — Historial_I/S confirma que este Tag NO estuvo en ningún clan Terna esa fecha.');
    } else if (verificacion === null) {
      resultado.sinDatosParaVerificar.push(entrada);
    }
  }

  Logger.log('[Auditoría Reconstrucciones] Semanas Reconstruido revisadas: ' + resultado.revisadas +
    '. Sospechosas (confirmadas fuera de Terna por Historial_I/S): ' + resultado.sospechosas.length +
    '. Sin datos en Historial_I/S para verificar: ' + resultado.sinDatosParaVerificar.length + '.');

  return resultado;
}

/**
 * _eliminarFilasReconstruidasDeCSV() [→ Contexto_Base_Web.md §18B089]
 */
function _eliminarFilasReconstruidasDeCSV() {
  var resultado = { eliminadas: 0, restantes: 0 };

  var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
  if (!csvText) {
    Logger.log('[Eliminar Reconstruidas] No se encontró Backup_Guerra.csv.');
    return resultado;
  }
  var parsed = _parseCSV(csvText);
  if (!parsed || parsed.length < 2) {
    Logger.log('[Eliminar Reconstruidas] Backup_Guerra.csv vacío o sin filas de datos.');
    return resultado;
  }

  var headers = parsed[0];
  var filasFiltradas = [headers];

  for (var i = 1; i < parsed.length; i++) {
    var f = parsed[i];
    if (_origenGuerraEs_(f[GC.ORIGEN - 1], 'Reconstruido')) {
      resultado.eliminadas++;
      continue; // se descarta, no pasa al CSV nuevo
    }
    filasFiltradas.push(f);
  }

  resultado.restantes = filasFiltradas.length - 1; // sin contar headers

  if (resultado.eliminadas === 0) {
    Logger.log('[Eliminar Reconstruidas] No había filas Origen=\'Reconstruido\' en el CSV. Nada que hacer.');
    return resultado;
  }

  _saveCSVToDrive('Backup_Guerra.csv', _encodeCSV(filasFiltradas));

  Logger.log('[Eliminar Reconstruidas] Filas eliminadas: ' + resultado.eliminadas +
    '. Filas restantes en Backup_Guerra.csv: ' + resultado.restantes + '.');

  return resultado;
}

// ----- Completar el domingo y reparar la semana desde el JSON de RoyaleAPI -----

function completarDomingoDesdeJsonRoyaleApiInforme() { _completarDomingoDesdeJsonRoyaleApi_(false); }

function completarDomingoDesdeJsonRoyaleApiAplicar() { _ejecutarConLockManual_('completarDomingoDesdeJsonRoyaleApiAplicar', function () { _completarDomingoDesdeJsonRoyaleApi_(true); }); } // H-077

function repararSemanaDesdeJsonRoyaleApiInforme() { _repararSemanaDesdeJsonRoyaleApi_(false); }

function repararSemanaDesdeJsonRoyaleApiAplicar() { _ejecutarConLockManual_('repararSemanaDesdeJsonRoyaleApiAplicar', function () { _repararSemanaDesdeJsonRoyaleApi_(true); }); } // H-077

// ----- Comparar Correcciones_Nuevos.csv con Correcciones_Guerra.csv (§PF329) -----

/**
 * Se corre a mano. Compara, por jugador, temporada de RoyaleAPI y semana, lo que guarda Correcciones_Nuevos.csv con lo que guarda Correcciones_Guerra.csv
 * para el mismo clan, y anota en Revision_Guerra.csv (Tipo «Contradicción», Estado «Pendiente») lo que no coincide. No cambia ninguno de los dos archivos
 * de correcciones. Detalle en _cnvCompararNuevosConGuerra_().
 */
function compararNuevosConGuerraInforme() {
  var textoNuevos = _loadCSVFromDrive(NOMBRE_CSV_DEBUG_NUEVOS);
  var textoGuerra = _loadCSVFromDrive(CORRECCIONES_GUERRA_CSV);
  if (!textoNuevos || !textoGuerra) {
    Logger.log('[Nuevos contra Guerra] No se puede comparar: ' + (!textoNuevos ? NOMBRE_CSV_DEBUG_NUEVOS : CORRECCIONES_GUERRA_CSV) + ' no existe o está vacío.');
    return;
  }
  var nombresPorTag = {};
  try { nombresPorTag = _mapaNombresClanTerna_(CFG.TERNA_TAGS); } catch (eNom) { nombresPorTag = {}; }
  var r = _cnvCompararNuevosConGuerra_(textoNuevos, textoGuerra, nombresPorTag, 300);
  if (r.error) { Logger.log('[Nuevos contra Guerra] ' + r.error); return; }
  var st = r.stats;
  Logger.log('[Nuevos contra Guerra] Filas de ' + NOMBRE_CSV_DEBUG_NUEVOS + ': ' + st.filasNuevos + '. Sin clan de Terna identificable: ' + st.sinClan +
    '. Sin fila de ese jugador y semana en ' + CORRECCIONES_GUERRA_CSV + ': ' + st.sinFilaGuerra + '. Sin valores de ese clan allí: ' + st.sinDatoDelClan +
    '. Comparadas: ' + st.comparadas + ' (iguales ' + st.iguales + ', distintas ' + st.diferentes + ').');
  if (st.diferentes > r.entradas.length) Logger.log('[Nuevos contra Guerra] Hay ' + st.diferentes + ' diferencias; esta corrida solo anota las primeras ' + r.entradas.length + '. Vuelve a correrla cuando se resuelvan.');
  if (!r.entradas.length) return;
  var reg = _registrarRevisionGuerraConCandado_(r.entradas);
  Logger.log('[Nuevos contra Guerra] Revision_Guerra.csv: ' + reg.nuevas + ' nueva(s), ' + reg.actualizadas + ' actualizada(s), ' + reg.sinCambio + ' sin cambio.');
}

// ----- Cerrar las contradicciones de clan terminado de Revision_Guerra.csv (§PF357) -----

/**
 * cerrarContradiccionesClanTerminado() [→ Contexto_Base_Web.md §PF357]
 * Se corre a mano, una sola vez. Pasa a «Resuelto» las filas de Revision_Guerra.csv (Tipo «Contradicción», Estado «Pendiente») de las semanas de
 * CGW_CONTRADICCIONES_CERRAR_PF357 (T7 S1 y T19 S1), que la usuaria resolvió el 5-nov-2026 con la regla del clan terminado. Las busca por temporada, semana y tag
 * (no por el N°, que cambia al reescribirse el archivo). Antes de cambiar una fila comprueba que el valor de «ahora» en el Detalle sea el esperado y que
 * _cgwRepartoClanTerminado_() siga dando un reparto con el domingo sin fame; si no, la deja como está y lo avisa. No borra filas, no cambia el N° ni la fecha, y agrega
 * al Detalle la fecha, el k y el reparto por día. «Resuelto» no lo toca aplicarDecisionesRevisionGuerra().
 */
function cerrarContradiccionesClanTerminado() {
  if (_bloquearSiReenumerando_('cerrarContradiccionesClanTerminado')) return;
  var etq = '[Contradicciones clan terminado]';
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    Logger.log(etq + ' No se pudo obtener el lock: hay otra escritura en curso. Vuelve a correr la función en unos minutos.');
    return;
  }
  try {
    var texto = _loadCSVFromDrive(REVISION_GUERRA_CSV);
    var parsed = texto ? _parseCSV(texto) : [];
    if (!parsed || parsed.length < 2) { Logger.log(etq + ' ' + REVISION_GUERRA_CSV + ' no existe o no tiene filas: no hay nada que cerrar.'); return; }
    var ncol = REVISION_GUERRA_ENCABEZADO.length, filas = [];
    for (var i = 1; i < parsed.length; i++) {
      var f = parsed[i].slice(0, ncol);
      while (f.length < ncol) f.push('');
      filas.push(f);
    }
    var hoy = Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd');
    var cerradas = 0;
    CGW_CONTRADICCIONES_CERRAR_PF357.forEach(function (c) {
      var nombre = 'T' + c.temporada + ' S' + c.semana + ' ' + c.tag;
      var halladas = 0, yaResueltas = 0, hecha = false;
      for (var r = 0; r < filas.length; r++) {
        var fila = filas[r];
        if (String(fila[2]).trim() !== String(c.temporada) || String(fila[3]).trim() !== String(c.semana) || String(fila[4]).trim() !== c.tag) continue;
        if (String(fila[6]).trim() !== CGW_CONTRADICCION_TIPO) continue;
        halladas++;
        var estado = String(fila[9]).trim().toLowerCase();
        if (estado === 'resuelto') { yaResueltas++; continue; }
        if (estado !== 'pendiente') { Logger.log(etq + ' ' + nombre + ': la fila N° ' + fila[0] + ' tiene el Estado «' + fila[9] + '»; no se toca.'); continue; }
        var m = /ahora (\d+) ataques \/ (\d+) fame \/ (\d+) barcos/.exec(String(fila[8]));
        if (!m) { Logger.log(etq + ' ' + nombre + ': la fila N° ' + fila[0] + ' no trae «ahora … ataques / … fame / … barcos» en el Detalle; no se toca.'); continue; }
        if (Number(m[1]) !== c.ataques || Number(m[2]) !== c.fame || Number(m[3]) !== c.barcos) {
          Logger.log(etq + ' ' + nombre + ': la fila N° ' + fila[0] + ' trae ' + _cgwTextoValores_(Number(m[1]), Number(m[2]), Number(m[3])) + ' y se esperaba ' + _cgwTextoValores_(c.ataques, c.fame, c.barcos) + '; el valor cambió desde la decisión, no se toca.');
          continue;
        }
        var rep = _cgwRepartoClanTerminado_(c.ataques, c.fame, c.barcos, null);
        if (!rep || !(rep.g > 0)) { Logger.log(etq + ' ' + nombre + ': la fila N° ' + fila[0] + ' ya no cuadra con el domingo sin fame (reparto: ' + (rep ? 'g = ' + rep.g : 'ninguno') + '); no se toca.'); continue; }
        fila[8] = String(fila[8]) + ' | Resuelto el ' + hoy + ': cuadra con el domingo sin fame, g = ' + rep.g + ' (§PF357). Reparto: ' + _cgwTextoReparto_(rep);
        fila[9] = 'Resuelto';
        cerradas++; hecha = true;
        Logger.log(etq + ' ' + nombre + ': fila N° ' + fila[0] + ' pasa a «Resuelto» (g = ' + rep.g + '). Reparto: ' + _cgwTextoReparto_(rep) + '.');
      }
      if (!halladas) Logger.log(etq + ' ' + nombre + ': no hay fila de Contradicción en ' + REVISION_GUERRA_CSV + ' (¿ya se borró?).');
      else if (!hecha && yaResueltas === halladas) Logger.log(etq + ' ' + nombre + ': ya estaba «Resuelto».');
    });
    if (!cerradas) { Logger.log(etq + ' No se cambió ninguna fila; ' + REVISION_GUERRA_CSV + ' queda como estaba.'); return; }
    _saveCSVToDrive(REVISION_GUERRA_CSV, _encodeCSV([REVISION_GUERRA_ENCABEZADO].concat(filas)));
    Logger.log(etq + ' Listo: ' + cerradas + ' fila(s) pasaron a «Resuelto» en ' + REVISION_GUERRA_CSV + '.');
  } catch (e) {
    Logger.log(etq + ' Error: ' + (e.message || e) + '. ' + REVISION_GUERRA_CSV + ' no se modificó; vuelve a correr la función.');
  } finally {
    lock.releaseLock();
  }
}

// ===== PARTE 2 — Funciones que no se corren a mano =====

// ----- Fame: combinaciones posibles por día -----

/**
 * _fameDescomposicionesDia_(h, j) [→ Contexto_Base_Web.md §18B004]
 */
function _fameDescomposicionesDia_(h, j) {
  var salida = [];
  if (typeof h !== 'number' || typeof j !== 'number' || h % 1 !== 0 || j % 1 !== 0) return salida;
  if (h < 0 || h > FAME_MAZOS_POR_DIA || j < 0 || j > h) return salida;

  // Opciones de duelo: ninguno, o uno de los resultados que quepa en los mazos que quedan.
  var opcionesDuelo = [{ etiqueta: null, mazos: 0, fame: 0 }];
  for (var d = 0; d < FAME_DUELO_RESULTADOS.length; d++) {
    if (j + FAME_DUELO_RESULTADOS[d].mazos <= h) opcionesDuelo.push(FAME_DUELO_RESULTADOS[d]);
  }

  for (var o = 0; o < opcionesDuelo.length; o++) {
    var duelo = opcionesDuelo[o];
    var pvp = h - j - duelo.mazos; // el resto de los mazos son batallas PvP normales
    for (var bg = 0; bg <= j; bg++) {
      for (var pg = 0; pg <= pvp; pg++) {
        salida.push({
          fame: bg * FAME_BARCO_GANA + (j - bg) * FAME_BARCO_PIERDE +
                pg * FAME_PVP_GANA + (pvp - pg) * FAME_PVP_PIERDE + duelo.fame,
          barcosGanados: bg, barcosPerdidos: j - bg,
          pvpGanados: pg, pvpPerdidos: pvp - pg,
          duelo: duelo.etiqueta
        });
      }
    }
  }
  return salida;
}

/**
 * _fameTablaDia_(h, j) [→ Contexto_Base_Web.md §18B005]
 */
function _fameTablaDia_(h, j) {
  var desc = _fameDescomposicionesDia_(h, j);
  var vistos = {};
  var lista = [];
  for (var i = 0; i < desc.length; i++) {
    if (!vistos[desc[i].fame]) { vistos[desc[i].fame] = true; lista.push(desc[i].fame); }
  }
  lista.sort(function (x, y) { return x - y; });
  return lista;
}

/**
 * _fameEsPosibleDia_(h, fame, j) [→ Contexto_Base_Web.md §18B006]
 */
function _fameEsPosibleDia_(h, fame, j) {
  if (typeof fame !== 'number' || isNaN(fame)) return false;
  return _fameTablaDia_(h, j).indexOf(fame) >= 0;
}

/**
 * _fameNPosiblesPorFame_(fame, j) [→ Contexto_Base_Web.md §18B007]
 */
function _fameNPosiblesPorFame_(fame, j) {
  var ns = [];
  if (typeof j !== 'number' || j % 1 !== 0 || j < 0) return ns;
  for (var h = j; h <= FAME_MAZOS_POR_DIA; h++) {
    if (_fameEsPosibleDia_(h, fame, j)) ns.push(h);
  }
  return ns;
}

/**
 * _fameDescomposicionesDeCifra_(h, fame, j) [→ Contexto_Base_Web.md §18B008]
 */
function _fameDescomposicionesDeCifra_(h, fame, j) {
  return _fameDescomposicionesDia_(h, j).filter(function (d) { return d.fame === fame; });
}

/**
 * _fameCatalogoDia_() [→ Contexto_Base_Web.md §PF122]
 * Todos los estados posibles de UN dia: lista de { h: ataques, j: barcos, k: medallas } sin repetir (antes n, b, f; §PF440),
 * sacada de _fameDescomposicionesDia_() (77 estados). Se calcula una sola vez por ejecucion.
 */
function _fameCatalogoDia_() {
  if (_FAME_CATALOGO_DIA_CACHE_) return _FAME_CATALOGO_DIA_CACHE_;
  var vistos = {};
  var lista = [];
  for (var h = 0; h <= FAME_MAZOS_POR_DIA; h++) {
    for (var j = 0; j <= h; j++) {
      var desc = _fameDescomposicionesDia_(h, j);
      for (var i = 0; i < desc.length; i++) {
        var clave = h + ',' + j + ',' + desc[i].fame;
        if (!vistos[clave]) { vistos[clave] = true; lista.push({ h: h, j: j, k: desc[i].fame }); }
      }
    }
  }
  _FAME_CATALOGO_DIA_CACHE_ = lista;
  return lista;
}

/**
 * _fameEstadosSinMedallasDomingo_() [→ Contexto_Base_Web.md §PF493]
 * Estados de UN domingo de un clan que YA cruzó la meta (§PF357; g de §PF438): ese domingo no da fame, así que cuentan g ataques (1 a CGW_MAX_ATAQUES_SIN_FAME), todos con 0 de
 * medallas y ninguno es de barco: con el clan ya terminado no aparece la opción de atacar barcos (la usuaria, 22-nov-2026; §PF183 actualización 52). Hasta el 22-nov-2026 se admitían de 0 a g barcos.
 * Lista de { h: g, j, k: 0 } con la forma de _fameCatalogoDia_(). Ninguno está en el catálogo normal (todos sus estados con ataques tienen fame mayor que 0), así que no se repiten.
 * Se calcula una sola vez por ejecución. Solo _repartirSemanaConjunto_ lo usa, y únicamente para el domingo de un clan verificado como terminado (_repartoClanCruzoDomingo_).
 */
function _fameEstadosSinMedallasDomingo_() {
  if (_FAME_ESTADOS_SIN_MEDALLAS_CACHE_) return _FAME_ESTADOS_SIN_MEDALLAS_CACHE_;
  var lista = [];
  for (var g = 1; g <= CGW_MAX_ATAQUES_SIN_FAME && g <= FAME_MAZOS_POR_DIA; g++) {
    lista.push({ h: g, j: 0, k: 0 }); // 22-nov-2026 (§PF183 actualización 52): sin barcos en el domingo de un clan terminado
  }
  _FAME_ESTADOS_SIN_MEDALLAS_CACHE_ = lista;
  return lista;
}

/**
 * _cgwMitadesSemana_() [→ Contexto_Base_Web.md §PF313]
 * Todas las sumas posibles de DOS días de guerra, sacadas de _fameCatalogoDia_(): { conBarcos: {'h|j|k': true}, sinBarcos: {'h|k': true}, lista: [{h,j,k}] } (antes n, b, f; §PF440).
 * La semana tiene 4 días (BLG_DIAS_GUERRA), así que una semana posible es la suma de dos mitades. Se calcula una sola vez por ejecución.
 */
function _cgwMitadesSemana_() {
  if (_CGW_MITADES_SEMANA_CACHE_) return _CGW_MITADES_SEMANA_CACHE_;
  var cat = _fameCatalogoDia_();
  var conBarcos = {}, sinBarcos = {}, lista = [];
  for (var i = 0; i < cat.length; i++) {
    for (var q = i; q < cat.length; q++) {
      var h = cat[i].h + cat[q].h, j = cat[i].j + cat[q].j, k = cat[i].k + cat[q].k;
      var kb = h + '|' + j + '|' + k;
      if (!conBarcos[kb]) { conBarcos[kb] = true; lista.push({ h: h, j: j, k: k }); }
      sinBarcos[h + '|' + k] = true;
    }
  }
  _CGW_MITADES_SEMANA_CACHE_ = { conBarcos: conBarcos, sinBarcos: sinBarcos, lista: lista };
  return _CGW_MITADES_SEMANA_CACHE_;
}

/**
 * _cgwSemanaEsPosible_(ataques, fame, barcos, memo) [→ Contexto_Base_Web.md §PF313]
 * §PF253 punto 2: «una terna posible» = una combinación posible de ataques, fame y barcos. Devuelve true si existen 4 días de guerra del catálogo
 * (_fameCatalogoDia_()) cuya suma sea exactamente esa semana. barcos null/undefined = «sin dato»: se comprueba solo ataques y fame.
 * Cubre la semana de UN clan o de un jugador en varios (las sumas más chicas también caben: hay días con 0 ataques). memo (opcional): objeto para no repetir cálculos.
 * No conoce la regla del clan terminado (ataques del domingo sin fame, §PF183): eso lo prueba _cgwSemanaPosibleClanTerminado_() (§PF357), que usa esta función.
 */
function _cgwSemanaEsPosible_(ataques, fame, barcos, memo) {
  if (typeof ataques !== 'number' || typeof fame !== 'number' || isNaN(ataques) || isNaN(fame)) return false;
  if (ataques % 1 !== 0 || fame % 1 !== 0 || ataques < 0 || fame < 0) return false;
  if (ataques > BLG_DIAS_GUERRA * FAME_MAZOS_POR_DIA) return false;
  var hayBarcos = (typeof barcos === 'number' && !isNaN(barcos));
  if (hayBarcos && (barcos % 1 !== 0 || barcos < 0 || barcos > ataques)) return false;
  var clave = ataques + '|' + (hayBarcos ? barcos : 'x') + '|' + fame;
  if (memo && memo[clave] !== undefined) return memo[clave];
  var m = _cgwMitadesSemana_();
  var ok = false;
  for (var i = 0; i < m.lista.length && !ok; i++) {
    var x = m.lista[i];
    var h2 = ataques - x.h, k2 = fame - x.k;
    if (h2 < 0 || k2 < 0) continue;
    ok = hayBarcos ? !!m.conBarcos[h2 + '|' + (barcos - x.j) + '|' + k2] : !!m.sinBarcos[h2 + '|' + k2];
  }
  if (memo) memo[clave] = ok;
  return ok;
}

/**
 * _cgwSemanaEsPosibleTresDias_(ataques, fame, barcos) [→ Contexto_Base_Web.md §PF357]
 * Como _cgwSemanaEsPosible_ pero con TRES días de guerra (jueves, viernes y sábado): un día del catálogo (_fameCatalogoDia_) más una suma de dos días (_cgwMitadesSemana_).
 * Sirve para la semana de un clan que cruzó la meta al empezar el domingo, cuando el domingo no dio fame. barcos null/undefined = «sin dato».
 */
function _cgwSemanaEsPosibleTresDias_(ataques, fame, barcos) {
  if (typeof ataques !== 'number' || typeof fame !== 'number' || isNaN(ataques) || isNaN(fame)) return false;
  if (ataques % 1 !== 0 || fame % 1 !== 0 || ataques < 0 || fame < 0) return false;
  var hayBarcos = (typeof barcos === 'number' && !isNaN(barcos));
  var m = _cgwMitadesSemana_(), cat = _fameCatalogoDia_();
  for (var i = 0; i < cat.length; i++) {
    var d = cat[i], h2 = ataques - d.h, k2 = fame - d.k;
    if (h2 < 0 || k2 < 0) continue;
    if (hayBarcos) { if (barcos - d.j >= 0 && m.conBarcos[h2 + '|' + (barcos - d.j) + '|' + k2]) return true; }
    else if (m.sinBarcos[h2 + '|' + k2]) return true;
  }
  return false;
}

/**
 * _cgwSemanaPosibleClanTerminado_(ataques, fame, barcos, memo) [→ Contexto_Base_Web.md §PF357]
 * §PF357 (reglas de la usuaria, 4-nov-2026; §PF183): el clan cruza la meta en el cambio de periodIndex hacia el domingo, así que en el domingo cuentan todos los ataques con fame
 * o ninguno. Primero prueba la semana tal cual (g = 0, _cgwSemanaEsPosible_, cuatro días). Si no cabe, prueba g = 1 a 4 ataques en el domingo, TODOS sin fame (CGW_MAX_ATAQUES_SIN_FAME), y los
 * (ataques - g) restantes deben cuadrar con la tabla en jueves, viernes y sábado (_cgwSemanaEsPosibleTresDias_). Los g ataques son de PvP o de duelo, nunca de barco (con el clan terminado no aparece la
 * opción de atacar barcos; la usuaria, 22-nov-2026, §PF183 actualización 52), así que todos los barcos de la semana dieron fame en jueves, viernes o sábado. Sin dato de barcos solo se comprueban ataques y fame.
 * Devuelve el menor g que cuadra (0 = cabe sin suponer nada; g es la variable «sin medallas» de §PF438, antes llamada k) o -1 si no cabe de ninguna forma. No comprueba que el clan haya terminado (eso es _cgwClanTerminadoVerificado_).
 */
function _cgwSemanaPosibleClanTerminado_(ataques, fame, barcos, memo) {
  if (typeof ataques !== 'number' || typeof fame !== 'number' || isNaN(ataques) || isNaN(fame)) return -1;
  if (ataques % 1 !== 0 || ataques < 0 || ataques > BLG_DIAS_GUERRA * FAME_MAZOS_POR_DIA) return -1;
  var hayBarcos = (typeof barcos === 'number' && !isNaN(barcos));
  var clave = 'T|' + ataques + '|' + (hayBarcos ? barcos : 'x') + '|' + fame;
  if (memo && memo[clave] !== undefined) return memo[clave];
  var res = -1;
  if (_cgwSemanaEsPosible_(ataques, fame, hayBarcos ? barcos : null, null)) res = 0;
  for (var g = 1; g <= CGW_MAX_ATAQUES_SIN_FAME && g <= ataques && res < 0; g++) {
    if (!hayBarcos) {
      if (_cgwSemanaEsPosibleTresDias_(ataques - g, fame, null)) res = g;
    } else if (_cgwSemanaEsPosibleTresDias_(ataques - g, fame, barcos)) { // 22-nov-2026 (§PF183 actualización 52): los barcos de la semana son los de jueves a sábado
      res = g;
    }
  }
  if (memo) memo[clave] = res;
  return res;
}

/**
 * _cgwTextoDiaDescomposicion_(d) / _cgwDescripcionDia_(h, j, k) [→ Contexto_Base_Web.md §PF357]
 * De las descomposiciones de un día (_fameDescomposicionesDia_) con esos ataques, barcos y fame, elige la de menos barcos ganados (regla de la usuaria: si hay dos casos posibles,
 * se prefiere que el barco se haya perdido) y devuelve { barcosGanados, texto }.
 */
function _cgwDescripcionDia_(h, j, k) {
  var desc = _fameDescomposicionesDia_(h, j).filter(function (d) { return d.fame === k; });
  var mejor = null;
  for (var i = 0; i < desc.length; i++) if (!mejor || desc[i].barcosGanados < mejor.barcosGanados) mejor = desc[i];
  if (!mejor) return { barcosGanados: 0, texto: '' };
  var partes = [];
  if (mejor.duelo) partes.push('duelo ' + mejor.duelo);
  if (mejor.barcosGanados) partes.push(mejor.barcosGanados + ' barco(s) ganado(s)');
  if (mejor.barcosPerdidos) partes.push(mejor.barcosPerdidos + ' barco(s) perdido(s)');
  if (mejor.pvpGanados) partes.push(mejor.pvpGanados + ' PvP ganado(s)');
  if (mejor.pvpPerdidos) partes.push(mejor.pvpPerdidos + ' PvP perdido(s)');
  return { barcosGanados: mejor.barcosGanados, texto: partes.join(', ') };
}

/**
 * _cgwRepartoClanTerminado_(ataques, fame, barcos, memo) [→ Contexto_Base_Web.md §PF357]
 * Reparto por día de una semana que solo cuadra con el domingo sin fame (g de 1 a 4; si cabe sin suponer nada devuelve { g: 0 } sin reparto; si no cabe, null).
 * Reglas de la usuaria (4-nov-2026): (1) el domingo cuentan todos los ataques o ninguno: los g ataques del domingo dan 0 de fame y jueves, viernes y sábado cuadran con la tabla
 * (_fameCatalogoDia_). Primero se descarta todo lo que no cuadra y, entre las combinaciones semanales que SÍ quedan posibles, se aplica la regla de la usuaria (5-nov-2026):
 * (2) **si aún quedan dos casos posibles se prefiere que el barco se haya perdido** (usualmente se necesitan varios ataques de barco para derrotar las defensas). Esa regla NO va primera:
 * solo desempata lo que los criterios anteriores no resolvieron. Orden (los criterios a y b son de Claude, por confirmar): a) el menor g (más ataques con fame), b) menos barcos con el domingo
 * en 0 (los barcos de la semana dieron fame), c) menos barcos ganados (barco perdido; regla de la usuaria), d) los días más llenos primero (J, V, S) y, a igual, el de más fame primero (como en las hojas de la usuaria,
 * donde el duelo y el barco caen en los primeros días), e) el primero en el orden del catálogo.
 * Devuelve { g, barcosGanados, dias: [{ dia, h, j, k, texto }] (J, V, S, D) } o { g: 0 } o null (g = ataques sin medallas, §PF438; h, j, k de los días son las del catálogo de §PF122, antes n, b, f: §PF440). Un día con el mismo total puede tener otro orden (por ejemplo el duelo en jueves o en viernes):
 * el reparto elegido es uno entre varios equivalentes.
 * 22-nov-2026 (§PF183 actualización 52): los g ataques del domingo no son de barco (con el clan terminado no aparece esa opción), así que el domingo sale siempre con 0 barcos y el criterio b
 * ya no desempata; si los barcos de la semana solo cuadran con barcos en el domingo, la función devuelve null y la semana queda como caso a revisar.
 */
function _cgwRepartoClanTerminado_(ataques, fame, barcos, memo) {
  if (typeof ataques !== 'number' || typeof fame !== 'number' || isNaN(ataques) || isNaN(fame) || ataques % 1 !== 0 || ataques < 0 || ataques > BLG_DIAS_GUERRA * FAME_MAZOS_POR_DIA) return null;
  var hayBarcos = (typeof barcos === 'number' && !isNaN(barcos));
  var clave = 'R|' + ataques + '|' + (hayBarcos ? barcos : 'x') + '|' + fame;
  if (memo && memo[clave] !== undefined) return memo[clave];
  var res = null;
  if (_cgwSemanaEsPosible_(ataques, fame, hayBarcos ? barcos : null, null)) {
    res = { g: 0 };
  } else {
    var cat = _fameCatalogoDia_(), porClave = {};
    for (var c = 0; c < cat.length; c++) porClave[cat[c].h + '|' + cat[c].j + '|' + cat[c].k] = cat[c];
    var info = {};
    var infoDe = function (st) {
      var kk = st.h + '|' + st.j + '|' + st.k;
      if (!info[kk]) info[kk] = _cgwDescripcionDia_(st.h, st.j, st.k);
      return info[kk];
    };
    var mejor = null, mejorClave = null;
    for (var g = 1; g <= CGW_MAX_ATAQUES_SIN_FAME && g <= ataques; g++) {
      var h3 = ataques - g;
      if (h3 > 3 * FAME_MAZOS_POR_DIA) continue;
      var j2ini = hayBarcos ? barcos : 0, j2fin = hayBarcos ? barcos : 0; // 22-nov-2026 (§PF183 actualización 52): los g ataques del domingo no son de barco; todos los barcos son de jueves a sábado
      for (var j2 = j2ini; j2 <= j2fin; j2++) {
        for (var i = 0; i < cat.length; i++) {
          var s1 = cat[i];
          for (var j = 0; j < cat.length; j++) {
            var s2 = cat[j];
            var hr = h3 - s1.h - s2.h, kr = fame - s1.k - s2.k;
            if (hr < 0 || kr < 0) continue;
            var cands = [];
            if (hayBarcos) { var st = porClave[hr + '|' + (j2 - s1.j - s2.j) + '|' + kr]; if (st) cands.push(st); }
            else for (var q = 0; q < cat.length; q++) if (cat[q].h === hr && cat[q].k === kr) cands.push(cat[q]);
            for (var z = 0; z < cands.length; z++) {
              var s3 = cands[z];
              var ganados = infoDe(s1).barcosGanados + infoDe(s2).barcosGanados + infoDe(s3).barcosGanados;
              var jDom = hayBarcos ? barcos - j2 : 0;
              var clv = [g, jDom, ganados, -s1.h, -s2.h, -s3.h, -s1.k, -s2.k, -s3.k]; // el barco perdido (ganados) desempata solo entre las combinaciones que quedan (5-nov-2026)
              var mejorQue = !mejorClave;
              for (var t = 0; !mejorQue && t < clv.length; t++) { if (clv[t] < mejorClave[t]) mejorQue = true; else if (clv[t] > mejorClave[t]) break; }
              if (mejorQue) { mejorClave = clv; mejor = { g: g, barcosGanados: ganados, jDom: jDom, s: [s1, s2, s3] }; }
            }
          }
        }
      }
    }
    if (mejor) {
      var letras = ['J', 'V', 'S'], dias = [];
      for (var d = 0; d < 3; d++) dias.push({ dia: letras[d], h: mejor.s[d].h, j: mejor.s[d].j, k: mejor.s[d].k, texto: infoDe(mejor.s[d]).texto });
      dias.push({ dia: 'D', h: mejor.g, j: mejor.jDom, k: 0, texto: 'sin fame' });
      res = { g: mejor.g, barcosGanados: mejor.barcosGanados, dias: dias };
    }
  }
  if (memo) memo[clave] = res;
  return res;
}

/** Texto corto del reparto de _cgwRepartoClanTerminado_ para el registro: «J 4 atq 525 (…); V …; D 4 atq sin fame». [→ Contexto_Base_Web.md §PF357] */
function _cgwTextoReparto_(r) {
  if (!r || !r.dias) return '';
  return r.dias.map(function (d) {
    return d.dia + ' ' + d.h + ' atq' + (d.dia === 'D' ? ' sin fame' : ' ' + d.k + (d.texto ? ' (' + d.texto + ')' : ''));
  }).join('; ');
}

/**
 * _cgwVectoresDia_() [→ Contexto_Base_Web.md §PF438]
 * Los estados posibles de UN día como cuántos ataques hay de cada puntuación, con las variables de la tabla de la usuaria (9-nov-2026; §PF438), sin repetir:
 * a = duelo 250, b = duelo 100, c = PvP 200, d = PvP 100, e = barco 125, f = barco 75, g = sin medallas (0), h = total de ataques, i = merma (4 − h), j = barcos (e + f), k = medallas.
 * Aquí g vale 0 (los ataques sin medallas solo existen en el domingo de un clan terminado y los agrega _cgwCombinacionesPorPuntuacion_). Sale de _fameDescomposicionesDia_():
 * cada batalla de duelo ganada es una «a» y perdida una «b»; el PvP ganado es «c» y perdido «d»; el barco ganado es «e» y perdido «f». Estas letras NO son las de §PF356 punto 8
 * (a a f de antes) ni su k: en esa leyenda el duelo perdido y el PvP perdido eran la misma «d». Ordenados de los días más llenos y con más medallas a los más vacíos.
 * Se calcula una sola vez por ejecución.
 */
function _cgwVectoresDia_() {
  if (_CGW_VECTORES_DIA_CACHE_) return _CGW_VECTORES_DIA_CACHE_;
  var vistos = {}, lista = [];
  for (var h = 0; h <= FAME_MAZOS_POR_DIA; h++) {
    for (var j = 0; j <= h; j++) {
      var desc = _fameDescomposicionesDia_(h, j);
      for (var i = 0; i < desc.length; i++) {
        var x = desc[i], ganadas = 0, perdidas = 0;
        if (x.duelo) { var pp = String(x.duelo).split('-'); ganadas = Number(pp[0]); perdidas = Number(pp[1]); }
        var v = { a: ganadas, b: perdidas, c: x.pvpGanados, d: x.pvpPerdidos, e: x.barcosGanados, f: x.barcosPerdidos, g: 0 };
        v.h = v.a + v.b + v.c + v.d + v.e + v.f;
        v.i = FAME_MAZOS_POR_DIA - v.h;
        v.j = v.e + v.f;
        v.k = 250 * v.a + 100 * v.b + 200 * v.c + 100 * v.d + 125 * v.e + 75 * v.f;
        var clave = [v.a, v.b, v.c, v.d, v.e, v.f].join(',');
        if (vistos[clave]) continue;
        vistos[clave] = true;
        lista.push(v);
      }
    }
  }
  lista.sort(function (p, q) { return (q.h - p.h) || (q.k - p.k) || (q.j - p.j); });
  _CGW_VECTORES_DIA_CACHE_ = lista;
  return lista;
}

/** Texto corto de un estado de día con las letras de _cgwVectoresDia_: «a1+c1+e2» (solo las letras a a f que valen más de 0). [→ Contexto_Base_Web.md §PF438] */
function _cgwTextoLetras_(v) {
  var partes = [], ls = ['a', 'b', 'c', 'd', 'e', 'f'];
  for (var i = 0; i < ls.length; i++) if (v[ls[i]] > 0) partes.push(ls[i] + v[ls[i]]);
  return partes.length ? partes.join('+') : '-';
}

/**
 * _cgwCombinacionesPorPuntuacion_(h, k, j, memo) [→ Contexto_Base_Web.md §PF438]
 * Todas las formas de repartir una semana (h = total de ataques, k = medallas, j = barcos que dieron medallas; j puede ser null) entre las puntuaciones de _cgwVectoresDia_ (a a f),
 * con g ataques sin medallas en el domingo de un clan terminado. g = 0 usa cuatro días con medallas; g de 1 a 4 usa jueves, viernes y sábado con medallas (los g ataques del domingo dan 0,
 * todos o ninguno: §PF357 punto 9 a) y los barcos que dieron medallas son desde (j − g) hasta j. Distingue el duelo perdido (b) del PvP perdido (d): §PF438.
 * Devuelve [{ g, jDom, letras: { a, b, c, d, e, f, g }, dias: [{ dia, h, k, texto }] }] ordenada por menor g, menos barcos en el domingo y menos barcos ganados (e), o null si los datos no valen.
 * Los parámetros se pasan en el orden de siempre (ataques, medallas, barcos): solo cambian los nombres de las variables.
 */
function _cgwCombinacionesPorPuntuacion_(h, k, j, memo) {
  if (typeof h !== 'number' || typeof k !== 'number' || isNaN(h) || isNaN(k)) return null;
  if (h % 1 !== 0 || k % 1 !== 0 || h < 0 || k < 0 || h > BLG_DIAS_GUERRA * FAME_MAZOS_POR_DIA) return null;
  var hayBarcos = (typeof j === 'number' && !isNaN(j));
  if (hayBarcos && (j % 1 !== 0 || j < 0 || j > h)) return null;
  var claveMemo = 'P|' + h + '|' + (hayBarcos ? j : 'x') + '|' + k;
  if (memo && memo[claveMemo] !== undefined) return memo[claveMemo];
  var vec = _cgwVectoresDia_(), salida = [], letrasDia = ['J', 'V', 'S', 'D'];
  var gMax = Math.min(CGW_MAX_ATAQUES_SIN_FAME, h);
  for (var g = 0; g <= gMax; g++) {
    var nDias = (g === 0) ? 4 : 3, nObj = h - g;
    if (nObj > nDias * FAME_MAZOS_POR_DIA) continue;
    var jMin = hayBarcos ? j : 0; // 22-nov-2026 (§PF183 actualización 52): los g ataques del domingo sin medallas no son de barco
    var jMax = hayBarcos ? j : h;
    var capa = {};
    capa['0,0,0,0,0,0'] = { t: [0, 0, 0, 0, 0, 0], dias: [] };
    for (var paso = 0; paso < nDias; paso++) {
      var sig = {}, restantes = nDias - paso - 1;
      for (var clave in capa) {
        var est = capa[clave], t = est.t;
        for (var q = 0; q < vec.length; q++) {
          var v = vec[q];
          var h2 = t[0] + t[1] + t[2] + t[3] + t[4] + t[5] + v.h;
          if (h2 > nObj || nObj - h2 > restantes * FAME_MAZOS_POR_DIA) continue;
          var a2 = t[0] + v.a, b2 = t[1] + v.b, c2 = t[2] + v.c, d2 = t[3] + v.d, e2 = t[4] + v.e, f2 = t[5] + v.f;
          if (250 * a2 + 100 * b2 + 200 * c2 + 100 * d2 + 125 * e2 + 75 * f2 > k) continue;
          if (e2 + f2 > jMax) continue;
          var nuevaClave = a2 + ',' + b2 + ',' + c2 + ',' + d2 + ',' + e2 + ',' + f2;
          if (!sig[nuevaClave]) sig[nuevaClave] = { t: [a2, b2, c2, d2, e2, f2], dias: est.dias.concat([q]) };
        }
      }
      capa = sig;
    }
    for (var c in capa) {
      var fin = capa[c], tt = fin.t;
      if (250 * tt[0] + 100 * tt[1] + 200 * tt[2] + 100 * tt[3] + 125 * tt[4] + 75 * tt[5] !== k) continue;
      if (tt[0] + tt[1] + tt[2] + tt[3] + tt[4] + tt[5] !== nObj) continue;
      if (tt[4] + tt[5] < jMin || tt[4] + tt[5] > jMax) continue;
      var dias = [];
      for (var di = 0; di < fin.dias.length; di++) {
        var dv = vec[fin.dias[di]];
        dias.push({ dia: letrasDia[di], h: dv.h, k: dv.k, texto: _cgwTextoLetras_(dv) });
      }
      if (g > 0) dias.push({ dia: 'D', h: g, k: 0, texto: 'g' + g });
      salida.push({
        g: g, jDom: hayBarcos ? j - (tt[4] + tt[5]) : 0,
        letras: { a: tt[0], b: tt[1], c: tt[2], d: tt[3], e: tt[4], f: tt[5], g: g },
        dias: dias
      });
    }
  }
  salida.sort(function (p, q) { return (p.g - q.g) || (p.jDom - q.jDom) || (p.letras.e - q.letras.e); });
  if (memo) memo[claveMemo] = salida;
  return salida;
}

/**
 * Texto de las combinaciones de _cgwCombinacionesPorPuntuacion_ para el registro: «Combinaciones por puntuación (a=duelo 250, …, g=sin medallas): g=4 a1 d10 e1 (J a1+d3=550; V d4=400; …; D g4) | …». [→ Contexto_Base_Web.md §PF438]
 * Muestra hasta `max` (6 por defecto) y dice cuántas faltan. Lista vacía o null: texto vacío.
 */
function _cgwTextoCombinaciones_(lista, max) {
  if (!lista || !lista.length) return '';
  var tope = max || 6, ls = ['a', 'b', 'c', 'd', 'e', 'f'];
  var partes = lista.slice(0, tope).map(function (x) {
    var sem = ls.filter(function (l) { return x.letras[l] > 0; }).map(function (l) { return l + x.letras[l]; }).join(' ');
    var dias = x.dias.map(function (d) { return d.dia + ' ' + d.texto + (d.dia === 'D' ? '' : '=' + d.k); }).join('; ');
    return 'g=' + x.g + ' ' + sem + ' (' + dias + ')';
  });
  return 'Combinaciones por puntuación (a=duelo 250, b=duelo 100, c=PvP 200, d=PvP 100, e=barco 125, f=barco 75, g=sin medallas): ' + partes.join(' | ') +
    (lista.length > tope ? ' | y ' + (lista.length - tope) + ' más' : '');
}

var CGW_MED_ = { jsonN: 0, jsonMs: 0, cierreN: 0, cierreMs: 0 }; // §PF630: contadores de las lecturas de Drive del bucle de _aplicarCorreccionesGuerraImpl (se reinician al empezar el bucle)

/**
 * _cgwClanTerminadoVerificado_(temporadaPropia, semana, clanTag, cache) [→ Contexto_Base_Web.md §PF357]
 * true solo si los currentriverrace de Drive prueban que el clan ya había cruzado la meta al empezar el domingo esa semana (_crrDomingoSinFame_, módulo 56). false = «sin verificar»:
 * no hay captura, la temporada es anterior a T1, el clan no se conoce, el módulo 56 no está, falló la lectura o se llegó al tope de semanas por corrida
 * (CGW_MAX_SEMANAS_VERIFICAR_CIERRE). Que dé false NO prueba que el clan no terminó. El módulo 56 reconoce el cruce al cierre del sábado; la usuaria (4-nov-2026) nunca ha visto cruces en otro día, así que el cruce se toma como del domingo hasta que se demuestre lo contrario. cache: { leidas: {}, n: 0 }.
 */
function _cgwClanTerminadoVerificado_(temporadaPropia, semana, clanTag, cache) {
  if (typeof _crrDomingoSinFame_ !== 'function' || !clanTag || !(temporadaPropia >= 1) || !cache) return false;
  var claveSem = temporadaPropia + '|' + semana;
  var primeraLecturaMed_ = false; // §PF630: la primera consulta de cada semana es la que puede abrir archivos de Drive
  if (!cache.leidas[claveSem]) {
    if (cache.n >= CGW_MAX_SEMANAS_VERIFICAR_CIERRE) return false;
    cache.leidas[claveSem] = true;
    cache.n++;
    primeraLecturaMed_ = true;
  }
  var tMedCierre_ = primeraLecturaMed_ ? _medidorEmpieza_('[CorreccionGuerra] _crrDomingoSinFame_ (T' + temporadaPropia + ' semana ' + semana + ' ' + clanTag + ')') : 0;
  try { return !!_crrDomingoSinFame_(temporadaPropia, semana, clanTag); }
  catch (e) { return false; }
  finally {
    if (primeraLecturaMed_) {
      _medidorTermina_('[CorreccionGuerra] _crrDomingoSinFame_', tMedCierre_);
      if (typeof CGW_MED_ === 'object' && CGW_MED_) { CGW_MED_.cierreN++; CGW_MED_.cierreMs += Date.now() - tMedCierre_; }
    }
  }
}

/**
 * _cgwFuenteDeFila_(clanTag, fuenteTexto, guardada) [→ Contexto_Base_Web.md §PF313]
 * Nombre de la fuente de una fila para el registro de contradicciones. Sin «guardada»: la del envío (fuenteTexto = c.fuente). Con «guardada»: la de la fila del mapa.
 * Fila sin ClanTag (RoyaleAPI): «perfil» o «desconocida». Fila con ClanTag: «Log», «Analytics» o «desconocida».
 */
function _cgwFuenteDeFila_(clanTag, fuenteTexto, guardada) {
  if (clanTag === '') {
    var esPerfil = guardada ? (guardada.origenPerfil === CGW_ORIGEN_PERFIL)
      : (String(fuenteTexto || '').trim().toLowerCase() === CGW_ORIGEN_PERFIL);
    return esPerfil ? 'perfil' : 'desconocida';
  }
  var f = guardada ? (guardada.fuenteClan || '') : _cgwFuenteClanDesdeTexto_(fuenteTexto);
  return f || 'desconocida';
}

function _cgwTextoValores_(ataques, fame, barcos) {
  return ataques + ' ataques / ' + fame + ' fame' + ((barcos !== null && barcos !== undefined) ? ' / ' + barcos + ' barcos' : '');
}

// ----- Overlay de correcciones (CSV): lectura, escritura y formato -----

function _cgwFuenteClanDesdeTexto_(v) {
  var t = String(v || '').trim().toLowerCase();
  if (t === 'log') return CGW_FUENTE_LOG;
  if (t === 'analytics') return CGW_FUENTE_ANALYTICS;
  return '';
}

function _cgwSenaSinPerfil_(entradasClan) {
  var hayLog = false, hayAn = false, hayDesconocida = false;
  for (var i = 0; i < entradasClan.length; i++) {
    var f = entradasClan[i].fuenteClan || '';
    if (f === CGW_FUENTE_LOG) hayLog = true; else if (f === CGW_FUENTE_ANALYTICS) hayAn = true; else hayDesconocida = true;
  }
  if (hayDesconocida || (hayLog && hayAn)) return CGW_ORIGEN_SIN_PERFIL;
  return hayLog ? 'sin perfil: Log' : 'sin perfil: Analytics';
}

function _cgwIdFila_(temporada, semana, tag) {
  function dos(n) { var v = Number(n); return v < 0 ? '-' + (v > -10 ? '0' : '') + (-v) : (v < 10 ? '0' : '') + v; } // §PF247: antes de la reenumeración la temporada puede ser 0 o negativa: T_00, T_-05
  return 'T_' + dos(temporada) + '_S_' + dos(semana) + '_' + tag;
}

// El offset se lee UNA vez por escritura y se pasa como segundo parámetro: leerlo por fila (PropertiesService) agotó los 6 minutos en
// agregarIdCorreccionesGuerraCSV() con las miles de filas del archivo (25-oct-2026, §PF242).
function _cgwTemporadaRoyaleApiTexto_(temporadaPropia, offset) {
  var t = Number(temporadaPropia);
  if (isNaN(t)) return '';
  var r = t + (offset === undefined ? _getTemporadaOffsetRoyaleApi() : offset); // §PF247: también para temporadas propias 0 o negativas
  return r < 1 ? '' : r;
}

function _cgwTemporadaSupercellTexto_(temporadaPropia, offset) {
  var r = _cgwTemporadaRoyaleApiTexto_(temporadaPropia, offset);
  if (r === '') return '';
  var meses = CGW_SUPERCELL_ANCLA_ANIO * 12 + (CGW_SUPERCELL_ANCLA_MES - 1) + (r - CGW_SUPERCELL_ANCLA_ROYALEAPI);
  var anio = Math.floor(meses / 12), mes = (meses % 12) + 1;
  return anio + '-' + (mes < 10 ? '0' : '') + mes;
}

/**
 * _normalizarClanTagCorreccion(v)
 * ClanTag siempre en mayúsculas y con '#'; '' si no viene (formato anterior).
 */
function _normalizarClanTagCorreccion(v) {
  var t = String(v === undefined || v === null ? '' : v).trim().toUpperCase();
  if (!t) return '';
  return t.charAt(0) === '#' ? t : '#' + t;
}

function _cgwQuitarBom_(texto) {
  return (texto && texto.charCodeAt(0) === 0xFEFF) ? texto.substring(1) : texto;
}

// El formato ancho se reconoce por su columna «Ataques RoyaleAPI»; el largo (el de antes) por «ClanTag».
function _cgwEsFormatoAncho_(encabezado) {
  for (var i = 0; i < (encabezado || []).length; i++) {
    if (String(encabezado[i]).trim() === 'Ataques RoyaleAPI') return true;
  }
  return false;
}

function _cgwNuevaEntrada_(ataques, barcos, medallas, comunes, clanTag, origenPerfil, clanPerfil, fuenteClan) {
  var e = {
    ataquesSemana: Number(ataques) || 0,
    // Barcos es opcional: '' = sin dato (null), nunca un 0 falso. [→ Contexto_Base_Web.md §18B094]
    barcos: (barcos === '' || barcos === undefined || barcos === null) ? null : (Number(barcos) || 0),
    fame: Number(medallas) || 0,
    actualizado: comunes.actualizado,
    aprobacion: comunes.aprobacion,
    implementacion: comunes.implementacion,
    clanTag: clanTag
  };
  if (clanTag === '') {
    e.origenPerfil = origenPerfil || CGW_ORIGEN_DESCONOCIDO;
    e.clanPerfil = _normalizarClanTagCorreccion(clanPerfil); // '' = no se conoce el clan de la fila (formato anterior)
  } else {
    e.fuenteClan = _cgwFuenteClanDesdeTexto_(fuenteClan); // §PF245: «Log», «Analytics» o '' (no se sabe)
  }
  return e;
}

/**
 * _cgwPerfilEsExterno_(e)
 * PF183 act. 16: true si la entrada es la fila del perfil (sin ClanTag) y su «Clan RoyaleAPI» es un tag que no es de CFG.TERNA_TAGS.
 * Sin clan conocido devuelve false (se trata como antes: dato Terna).
 */
function _cgwPerfilEsExterno_(e) {
  return !!e && e.clanTag === '' && !!e.clanPerfil && CFG.TERNA_TAGS.indexOf(e.clanPerfil) < 0;
}

/**
 * _cgwIndiceAtaqueTerna_(mapa, correcciones, offset)  (§PF343)
 * Índice «temporada propia|semana|tag jugador» → true de las semanas en que ya hay registro de al menos un ataque en un clan Terna: filas del overlay con
 * ClanTag (Log o Analytics, `mapa`) y filas con clanTag de este mismo lote (el perfil puede llegar antes que el Log dentro del envío). Se arma una sola vez por envío.
 */
function _cgwIndiceAtaqueTerna_(mapa, correcciones, offset) {
  var idx = {};
  Object.keys(mapa).forEach(function (k) {
    var q = k.split('|'); // temporada | semana | clantag | tag
    if (q.length === 4 && q[2] !== '' && Number(mapa[k].ataquesSemana) > 0) idx[q[0] + '|' + q[1] + '|' + q[3]] = true;
  });
  for (var i = 0; i < correcciones.length; i++) {
    var c = correcciones[i] || {};
    if (_normalizarClanTagCorreccion(c.clanTag) === '' || !(Number(c.ataquesSemana) > 0)) continue;
    idx[(Number(c.temporadaRoyaleApi) - offset) + '|' + Number(c.semana) + '|' + String(c.tag || '').trim()] = true;
  }
  return idx;
}

/**
 * _cgwHayAtaqueTernaEnSemana_(indice, cacheJson, temporadaPropia, semana, tag)  (§PF343)
 * true si hay registro de que el jugador hizo al menos un ataque esa semana en un clan Terna: el índice de _cgwIndiceAtaqueTerna_(), o su JSON individual
 * (registros del Log, Analytics o River Race de un clan Terna, con ataques > 0; las filas del perfil y las `externa` no cuentan). El JSON se lee una vez por
 * jugador y solo cuando hace falta (`cacheJson`). Un fallo al leerlo cuenta como «sin registro».
 */
function _cgwHayAtaqueTernaEnSemana_(indice, cacheJson, temporadaPropia, semana, tag) {
  if (indice[temporadaPropia + '|' + semana + '|' + tag]) return true;
  if (cacheJson[tag] === undefined) {
    var registros = [];
    // §PF630: cada lectura del JSON individual abre un archivo de Drive; se cuenta (CGW_MED_) y las primeras y cada décima dejan «EMPIEZA» en el registro.
    var nMedJson_ = CGW_MED_.jsonN + 1, tMedJson_ = Date.now();
    if (nMedJson_ <= 10 || nMedJson_ % 10 === 0) _medidorEmpieza_('[CorreccionGuerra] _cargarHistorialGuerraIndividual (lectura n.º ' + nMedJson_ + ' del lote, ' + tag + ')');
    try {
      var hist = _cargarHistorialGuerraIndividual(tag);
      registros = (hist && hist.registros) ? hist.registros : [];
    } catch (e) { registros = []; }
    CGW_MED_.jsonN = nMedJson_;
    CGW_MED_.jsonMs += Date.now() - tMedJson_;
    if (Date.now() - tMedJson_ >= 3000) Logger.log('[CorreccionGuerra][t] lectura lenta del JSON individual de ' + tag + ': ' + Math.round((Date.now() - tMedJson_) / 100) / 10 + ' s');
    cacheJson[tag] = registros;
  }
  var regs = cacheJson[tag];
  for (var i = 0; i < regs.length; i++) {
    var r = regs[i];
    if (!r || r.externa === true) continue;
    if (Number(r.temporadaInterna) !== Number(temporadaPropia) || Number(r.semana) !== Number(semana)) continue;
    var f = String(r.fuente || '').toLowerCase();
    if ((f === 'log' || f === 'analytics' || f === 'riverrace') && Number(r.ataques) > 0) return true;
  }
  return false;
}

/**
 * _cgwFilasLargasAMapa_(parsed)
 * Lee el formato de antes (una fila por clan, columna ClanTag) y le asigna el origen a las filas sin ClanTag. [→ Contexto_Base_Web.md §18B093]
 */
function _cgwFilasLargasAMapa_(parsed) {
  var mapa = {};
  var filas = parsed.slice(1);
  for (var i = 0; i < filas.length; i++) {
    var f = filas[i];
    var temporada = String(f[CGC.TEMPORADA - 1] || '').trim();
    var semana    = String(f[CGC.SEMANA - 1]    || '').trim();
    var tag       = String(f[CGC.TAG - 1]       || '').trim();
    if (!temporada || !semana || !tag) continue;

    var clanTag = _normalizarClanTagCorreccion(f[CGC.CLAN_TAG - 1]);
    var clave = temporada + '|' + semana + '|' + clanTag + '|' + tag;
    var actualizado = String(f[CGC.ACTUALIZADO - 1] || '').trim();

    var existente = mapa[clave];
    if (existente && existente.actualizado && actualizado && existente.actualizado >= actualizado) {
      continue; // ya había una fila igual o más reciente para esta clave — se descarta esta duplicada
    }

    // Aprobación/Implementación (pregunta 4, FIX 27-ago-2026): se leen tal cual. [→ Contexto_Base_Web.md §18B095]
    mapa[clave] = _cgwNuevaEntrada_(f[CGC.ATAQUES_SEMANA - 1], f[CGC.BARCOS - 1], f[CGC.FAME - 1], {
      actualizado: actualizado,
      aprobacion: String(f[CGC.APROBACION - 1] || '').trim(),
      implementacion: String(f[CGC.IMPLEMENTACION - 1] || '').trim()
    }, clanTag, CGW_ORIGEN_PERFIL);
  }
  _cgwAsignarOrigenMigracion_(mapa);
  return mapa;
}

/**
 * _cgwAsignarOrigenMigracion_(mapa)
 * Migración del formato largo: una fila sin ClanTag anterior al 29-sep-2026 (CGW_FECHA_CORTE_PERFIL) en una semana con 2 o más clanes
 * NO se trata como perfil (pudo ser lo leído en un clan, no lo que decía el perfil: «desconocido»). En las semanas de un solo clan,
 * o desde el 29-sep, se deja como «perfil». [→ Contexto_Base_Web.md §PF164]
 */
function _cgwAsignarOrigenMigracion_(mapa) {
  var clanesPorSemana = {};
  var claves = Object.keys(mapa);
  for (var i = 0; i < claves.length; i++) {
    var p = claves[i].split('|'); // temporada | semana | clanTag | tag
    if (p[2] === '') continue;
    var g = p[0] + '|' + p[1] + '|' + p[3];
    clanesPorSemana[g] = (clanesPorSemana[g] || 0) + 1;
  }
  for (var j = 0; j < claves.length; j++) {
    var q = claves[j].split('|');
    if (q[2] !== '') continue;
    var e = mapa[claves[j]];
    var anterior = !e.actualizado || e.actualizado < CGW_FECHA_CORTE_PERFIL;
    var varios = (clanesPorSemana[q[0] + '|' + q[1] + '|' + q[3]] || 0) >= 2;
    e.origenPerfil = (anterior && varios) ? CGW_ORIGEN_DESCONOCIDO : CGW_ORIGEN_PERFIL;
  }
}

/**
 * _cgwFilasAnchasAMapa_(parsed)
 * Lee el formato ancho POR NOMBRE DE ENCABEZADO (no por posición): si aparece un clan nuevo se leen sus columnas en vez de perderlas.
 * Cada fila se expande a una entrada por clan con algún valor y, si RoyaleAPI trae algún valor, a la entrada del perfil (clanTag '').
 * Actualizado, Aprobación e Implementación son de la fila (de la semana del jugador) y se copian a todas sus entradas.
 * Externo se ignora al leer: se recalcula al escribir.
 */
function _cgwFilasAnchasAMapa_(parsed) {
  var mapa = {};
  var enc = parsed[0].map(function (h) { return String(h).trim(); });
  var col = {};
  var colClan = {}; // clanTag -> { Ataques: i, Barcos: i, Medallas: i }
  var clanes = [];
  var reClan = /^(Ataques|Barcos|Medallas) (#[0-9A-Za-z]+)$/;
  for (var h = 0; h < enc.length; h++) {
    col[enc[h]] = h;
    var m = reClan.exec(enc[h]);
    if (m) {
      var ct = _normalizarClanTagCorreccion(m[2]);
      if (!colClan[ct]) { colClan[ct] = {}; clanes.push(ct); }
      colClan[ct][m[1]] = h;
    }
  }
  function cel(f, idx) {
    if (idx === undefined) return '';
    var v = f[idx];
    return (v === undefined || v === null) ? '' : String(v).trim();
  }

  for (var i = 1; i < parsed.length; i++) {
    var f = parsed[i];
    var temporada = cel(f, col['Temporada']);
    var semana    = cel(f, col['Semana']);
    var tag       = cel(f, col['Tag']);
    if (!temporada || !semana || !tag) continue;

    var comunes = {
      actualizado: cel(f, col['Actualizado']),
      aprobacion: cel(f, col['Aprobación']),
      implementacion: cel(f, col['Implementación'])
    };
    for (var c = 0; c < clanes.length; c++) {
      var cc = colClan[clanes[c]];
      var a = cel(f, cc.Ataques), b = cel(f, cc.Barcos), md = cel(f, cc.Medallas);
      if (a === '' && b === '' && md === '') continue;
      mapa[temporada + '|' + semana + '|' + clanes[c] + '|' + tag] = _cgwNuevaEntrada_(a, b, md, comunes, clanes[c], undefined, undefined, cel(f, col['Fuente ' + clanes[c]])); // §PF245
    }
    var pa = cel(f, col['Ataques RoyaleAPI']), pb = cel(f, col['Barcos RoyaleAPI']), pm = cel(f, col['Medallas RoyaleAPI']);
    if (pa !== '' || pb !== '' || pm !== '') {
      var origen = cel(f, col[CGW_ENCABEZADO_ORIGEN]).toLowerCase() === CGW_ORIGEN_PERFIL ? CGW_ORIGEN_PERFIL : CGW_ORIGEN_DESCONOCIDO;
      mapa[temporada + '|' + semana + '||' + tag] = _cgwNuevaEntrada_(pa, pb, pm, comunes, '', origen, cel(f, col[CGW_ENCABEZADO_CLAN_PERFIL]));
    }
  }
  return mapa;
}

/**
 * _cgwLeerOverlayDeTexto_(csvText)
 * Reconoce el formato (ancho o largo) por el encabezado y devuelve el mapa «temporada|semana|clanTag|tag».
 */
function _cgwLeerOverlayDeTexto_(csvText) {
  if (!csvText) return {};
  var parsed = _parseCSV(_cgwQuitarBom_(csvText));
  if (!parsed || parsed.length < 2) return {};
  return _cgwEsFormatoAncho_(parsed[0]) ? _cgwFilasAnchasAMapa_(parsed) : _cgwFilasLargasAMapa_(parsed);
}

/**
 * _cargarOverlayCorreccionesGuerraPorClan() [→ Contexto_Base_Web.md §18B093]
 * Lee Correcciones_Guerra.csv en cualquiera de los dos formatos (ancho o largo; §PF164).
 */
function _cargarOverlayCorreccionesGuerraPorClan() {
  return _cgwLeerOverlayDeTexto_(_loadCSVFromDrive(CORRECCIONES_GUERRA_CSV));
}

/**
 * _cargarOverlayCorreccionesGuerra() [→ Contexto_Base_Web.md §18B096]
 */
function _cargarOverlayCorreccionesGuerra() {
  return _agruparOverlayCorreccionesGuerra_(_cargarOverlayCorreccionesGuerraPorClan());
}

/**
 * _agruparOverlayCorreccionesGuerra_(porClan)
 * Tanda 13a (17-nov-2026): el cuerpo de _cargarOverlayCorreccionesGuerra() sin cambios, separado para que quien ya leyó el overlay por clan
 * (actualizarControl2(), 23_Control2_GuerraSemanal.gs) lo agrupe por jugador sin volver a leer Correcciones_Guerra.csv de Drive.
 */
function _agruparOverlayCorreccionesGuerra_(porClan) {
  var grupos = {};
  var claves = Object.keys(porClan);
  for (var i = 0; i < claves.length; i++) {
    if (_cgwPerfilEsExterno_(porClan[claves[i]])) continue; // PF183 act. 16: la fila del perfil de un clan externo no cuenta como dato Terna
    var p = claves[i].split('|'); // temporada | semana | clantag | tag
    var claveTag = p[0] + '|' + p[1] + '|' + p[3];
    if (!grupos[claveTag]) grupos[claveTag] = [];
    grupos[claveTag].push(porClan[claves[i]]);
  }

  var mapa = {};
  var clavesGrupo = Object.keys(grupos);
  for (var g = 0; g < clavesGrupo.length; g++) {
    var filas = grupos[clavesGrupo[g]];
    var conClan = filas.filter(function (x) { return x.clanTag !== ''; });
    // §PF302: el valor de perfil de RoyaleAPI (fila sin ClanTag con origen «perfil»; la de un clan externo ya se saltó arriba) se guarda aparte para compararlo
    // con la suma de los clanes; aunque las filas sin ClanTag se ignoren para escribir, ese valor sirve de tope.
    var perfilGrupo = null;
    for (var pg = 0; pg < filas.length; pg++) {
      if (filas[pg].clanTag === '' && filas[pg].origenPerfil === CGW_ORIGEN_PERFIL) perfilGrupo = { ataquesSemana: filas[pg].ataquesSemana, barcos: filas[pg].barcos, fame: filas[pg].fame };
    }
    if (conClan.length > 0) filas = conClan; // AVISO 1: las sin ClanTag se ignoran

    var ataques = 0, fame = 0, barcos = null, actualizado = '';
    var todasAprobadas = true, todasImpl = true, algunaImplNo = false;
    for (var k = 0; k < filas.length; k++) {
      var r = filas[k];
      ataques += r.ataquesSemana;
      fame += r.fame;
      if (r.barcos !== null && r.barcos !== undefined) barcos = (barcos === null ? 0 : barcos) + r.barcos;
      if (r.actualizado && r.actualizado > actualizado) actualizado = r.actualizado;
      if (r.aprobacion !== 'Sí') todasAprobadas = false;
      if (r.implementacion !== 'Sí') todasImpl = false;
      if (r.implementacion === 'No') algunaImplNo = true;
    }
    mapa[clavesGrupo[g]] = {
      ataquesSemana: ataques,
      barcos: barcos,
      fame: fame,
      actualizado: actualizado,
      aprobacion: todasAprobadas ? 'Sí' : '',
      implementacion: todasImpl ? 'Sí' : (algunaImplNo ? 'No' : ''),
      clanes: filas.map(function (x) { return x.clanTag; }),
      filasPorClan: filas,
      perfil: perfilGrupo
    };
  }
  return mapa;
}

// Externo (regla (d) de la usuaria, 22-oct-2026): RoyaleAPI - suma de los clanes, solo si la suma es MENOR; vacío en los demás casos
// (también si son iguales, si ningún clan trae dato de esa magnitud o si el origen de RoyaleAPI no es «perfil»: un valor «desconocido»
// pudo ser lo leído en un clan y no se compara). Es un valor calculado: nunca se lee del CSV. [→ Contexto_Base_Web.md §PF164]
function _cgwExterno_(perfil, entradasClan, campo) {
  if (!perfil || perfil.origenPerfil !== CGW_ORIGEN_PERFIL) return '';
  var pv = perfil[campo];
  if (pv === null || pv === undefined) return '';
  // PF183 act. 16: si la fila del perfil es de un clan externo, todo el valor es Externo (no se resta la suma de los clanes Terna). Vacío si es 0.
  if (_cgwPerfilEsExterno_(perfil)) return pv > 0 ? pv : '';
  var suma = 0, hay = false;
  for (var i = 0; i < entradasClan.length; i++) {
    var v = entradasClan[i][campo];
    if (v !== null && v !== undefined) { suma += v; hay = true; }
  }
  if (!hay) return '';
  return pv > suma ? pv - suma : '';
}

function _cgwEncabezadoAncho_(clanes) {
  var enc = ['N°', CGW_ENCABEZADO_ID, 'Actualizado', 'Temporada', CGW_ENCABEZADO_TEMP_ROYALEAPI, CGW_ENCABEZADO_TEMP_SUPERCELL, 'Semana', 'Tag'];
  for (var m = 0; m < CGW_MAGNITUDES.length; m++) {
    for (var c = 0; c < clanes.length; c++) enc.push(CGW_MAGNITUDES[m].nombre + ' ' + clanes[c]);
    enc.push(CGW_MAGNITUDES[m].nombre + ' Externo');
    enc.push(CGW_MAGNITUDES[m].nombre + ' RoyaleAPI');
  }
  enc.push('Aprobación', 'Implementación', CGW_ENCABEZADO_ORIGEN, CGW_ENCABEZADO_CLAN_PERFIL);
  for (var cf = 0; cf < clanes.length; cf++) enc.push('Fuente ' + clanes[cf]); // §PF245
  return enc;
}

/**
 * _cgwMapaAFilasAnchas_(mapa)
 * Convierte el mapa en memoria en las filas del formato ancho (encabezado incluido). Los clanes de las columnas son los de
 * CFG.TERNA_TAGS (en ese orden) más cualquier otro clan que tenga datos en el mapa (nunca se pierde un dato por falta de columna).
 * Una fila por temporada, semana y jugador.
 */
function _cgwMapaAFilasAnchas_(mapa) {
  var claves = Object.keys(mapa).sort();
  var clanes = CFG.TERNA_TAGS.slice();
  var grupos = {};
  for (var i = 0; i < claves.length; i++) {
    var p = claves[i].split('|');
    if (p.length < 4) p = [p[0], p[1], '', p[2]]; // clave de 3 partes (formato anterior): sin clan
    var ct = p[2];
    if (ct !== '' && clanes.indexOf(ct) < 0) clanes.push(ct);
    var gk = p[0] + '|' + p[1] + '|' + p[3];
    if (!grupos[gk]) grupos[gk] = { temporada: p[0], semana: p[1], tag: p[3], clanes: {}, perfil: null, todas: [] };
    var e = mapa[claves[i]];
    if (ct === '') grupos[gk].perfil = e; else grupos[gk].clanes[ct] = e;
    grupos[gk].todas.push(e);
  }
  var gks = Object.keys(grupos).sort(function (a, b) {
    var ga = grupos[a], gb = grupos[b];
    if (Number(ga.temporada) !== Number(gb.temporada)) return Number(ga.temporada) - Number(gb.temporada);
    if (Number(ga.semana) !== Number(gb.semana)) return Number(ga.semana) - Number(gb.semana);
    return String(ga.tag).localeCompare(String(gb.tag));
  });

  var filas = [_cgwEncabezadoAncho_(clanes)];
  var offsetRoyaleApi = _getTemporadaOffsetRoyaleApi();
  for (var n = 0; n < gks.length; n++) {
    var g = grupos[gks[n]];
    var actualizado = '', todasAprobadas = true, todasImpl = true, algunaImplNo = false;
    for (var k = 0; k < g.todas.length; k++) {
      var r = g.todas[k];
      if (r.actualizado && r.actualizado > actualizado) actualizado = r.actualizado;
      if (r.aprobacion !== 'Sí') todasAprobadas = false;
      if (r.implementacion !== 'Sí') todasImpl = false;
      if (r.implementacion === 'No') algunaImplNo = true;
    }
    var entradasClan = Object.keys(g.clanes).map(function (x) { return g.clanes[x]; });
    var fila = [n + 1, _cgwIdFila_(g.temporada, g.semana, g.tag), actualizado, g.temporada,
      _cgwTemporadaRoyaleApiTexto_(g.temporada, offsetRoyaleApi), _cgwTemporadaSupercellTexto_(g.temporada, offsetRoyaleApi), g.semana, g.tag];
    for (var m = 0; m < CGW_MAGNITUDES.length; m++) {
      var campo = CGW_MAGNITUDES[m].campo;
      for (var c = 0; c < clanes.length; c++) {
        var ec = g.clanes[clanes[c]];
        fila.push((ec && ec[campo] !== null && ec[campo] !== undefined) ? ec[campo] : '');
      }
      fila.push(_cgwExterno_(g.perfil, entradasClan, campo));
      fila.push((g.perfil && g.perfil[campo] !== null && g.perfil[campo] !== undefined) ? g.perfil[campo] : '');
    }
    fila.push(todasAprobadas ? 'Sí' : '', todasImpl ? 'Sí' : (algunaImplNo ? 'No' : ''),
      g.perfil ? (g.perfil.origenPerfil || CGW_ORIGEN_DESCONOCIDO) : (entradasClan.length > 0 ? _cgwSenaSinPerfil_(entradasClan) : ''), // §PF244, §PF245
      g.perfil ? (g.perfil.clanPerfil || '') : '');
    for (var cfi = 0; cfi < clanes.length; cfi++) fila.push((g.clanes[clanes[cfi]] && g.clanes[clanes[cfi]].fuenteClan) || ''); // §PF245
    filas.push(fila);
  }
  return filas;
}

/**
 * _guardarOverlayCorreccionesGuerra(mapa) [→ Contexto_Base_Web.md §18B097]
 * Escribe SIEMPRE en formato ancho (§PF164), UTF-8 con BOM (para que Excel lea bien «N°» y las tildes). Si el archivo que encuentra
 * todavía está en formato largo, antes guarda una copia suya (Correcciones_Guerra_formato_largo_AAAAMMDD_HHmmss.csv).
 */
function _guardarOverlayCorreccionesGuerra(mapa) {
  var actual = _loadCSVFromDrive(CORRECCIONES_GUERRA_CSV);
  if (actual) {
    var primera = _cgwQuitarBom_(actual).split(/\r?\n/)[0];
    var eraLargo = primera.indexOf('ClanTag') >= 0 && primera.indexOf('Ataques RoyaleAPI') < 0;
    if (eraLargo) {
      var sello = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT-5', 'yyyyMMdd_HHmmss');
      _saveCSVToDrive('Correcciones_Guerra_formato_largo_' + sello + '.csv', actual);
      Logger.log('[CorreccionGuerra] Formato largo respaldado en Correcciones_Guerra_formato_largo_' + sello + '.csv antes de pasar al formato ancho.');
    }
  }
  _saveCSVToDrive(CORRECCIONES_GUERRA_CSV, '﻿' + _encodeCSV(_cgwMapaAFilasAnchas_(mapa)));
}

/**
 * _tagsSinPerfilEnOverlay_(mapa)  (§PF246)
 * Tags de jugador que tienen alguna fila de clan en el mapa de Correcciones_Guerra.csv y ninguna fila de perfil con origen «perfil»
 * (una fila de perfil «desconocido» no cuenta como perfil: no se sabe de dónde salió). Con el CSV del 25-oct-2026 son 152 tags (241 filas de clan).
 * Incluye jugadores que ya no están en los clanes: Tampermonkey solo visita los que están en la lista de activos.
 */
function _tagsSinPerfilEnOverlay_(mapa) {
  var conPerfil = {}, conClan = {};
  Object.keys(mapa || {}).forEach(function (k) {
    var p = k.split('|'); // temporada | semana | clantag | tag
    if (p[2] === '') { if (mapa[k].origenPerfil === CGW_ORIGEN_PERFIL) conPerfil[p[3]] = true; }
    else conClan[p[3]] = true;
  });
  return Object.keys(conClan).filter(function (t) { return !conPerfil[t]; }).sort();
}

/**
 * _tagsRegresadosSinPerfilTrasRegreso_(mapa, ventanasOpc)  (§PF314, PF253 opción B; por confirmar tras la contrastación con los json)
 * Tags de jugadores que SALIERON de los clanes Terna y REGRESARON, y cuyo perfil no se ha leído desde que regresaron. Así Tampermonkey visita su
 * perfil (manda todas las semanas, incluidas las del lapso fuera) y el backend decide: una fila igual a la guardada no se reescribe, una distinta
 * la reemplaza con aviso «antes / ahora» y una semana que falta se agrega (§PF236, §PF237). El backend no necesita contarle a Tampermonkey qué semanas tiene cada jugador (opción A).
 * Regreso = la membresía en clanes Terna (ventanas de Historial, _construirVentanasMembresiaTernaPorTag()) tiene un hueco de CGW_REGRESO_HUECO_DIAS o más
 * (un traslado entre clanes Terna con pocos días de por medio no cuenta) y el jugador está hoy en un clan Terna (última ventana abierta).
 * «Perfil leído desde el regreso» = alguna fila del perfil (sin ClanTag, origen «perfil») con «Actualizado» igual o posterior a la fecha del regreso.
 * Riesgo conocido: si el perfil de RoyaleAPI no trae ninguna semana nueva o distinta, «Actualizado» no cambia (§PF236) y el jugador seguiría en la lista.
 */
function _tagsRegresadosSinPerfilTrasRegreso_(mapa, ventanasOpc) {
  var ventanas = ventanasOpc || _construirVentanasMembresiaTernaPorTag();
  var tz = Session.getScriptTimeZone() || 'GMT-5';
  var ultimaLecturaPerfil = {}; // tag -> «Actualizado» más reciente de una fila de perfil con origen «perfil»
  Object.keys(mapa || {}).forEach(function (k) {
    var p = k.split('|'); // temporada | semana | clantag | tag
    if (p[2] !== '' || mapa[k].origenPerfil !== CGW_ORIGEN_PERFIL) return;
    var tg = String(p[3] || '').trim().toUpperCase();
    var act = String(mapa[k].actualizado || '');
    if (act && act > (ultimaLecturaPerfil[tg] || '')) ultimaLecturaPerfil[tg] = act;
  });
  var margen = CGW_REGRESO_HUECO_DIAS * 24 * 3600 * 1000;
  var salida = [];
  Object.keys(ventanas || {}).forEach(function (t) {
    var v = (ventanas[t] || []).slice().sort(function (a, b) { return a.desde.getTime() - b.desde.getTime(); });
    if (v.length < 2) return;
    // Se funden las ventanas que se tocan o se traslapan (traslado entre clanes Terna) y se busca la última interrupción.
    var tramos = [];
    v.forEach(function (w) {
      var fin = (w.hasta === null) ? null : w.hasta.getTime();
      var ult = tramos[tramos.length - 1];
      if (ult && (ult.fin === null || w.desde.getTime() - ult.fin < margen)) {
        if (fin === null || (ult.fin !== null && fin > ult.fin)) ult.fin = fin;
      } else {
        tramos.push({ desde: w.desde, fin: fin });
      }
    });
    if (tramos.length < 2) return;
    var ultimo = tramos[tramos.length - 1];
    if (ultimo.fin !== null) return; // hoy no está en un clan Terna: Tampermonkey solo visita a los activos
    var regreso = Utilities.formatDate(ultimo.desde, tz, 'yyyy-MM-dd HH:mm:ss');
    if ((ultimaLecturaPerfil[t] || '') < regreso) salida.push(t);
  });
  return salida.sort();
}

/**
 * _cuentasConVariosClanesEnOverlay_()
 * §PF164: tags de jugador con al menos una semana con filas de 2 o más clanes Terna en Correcciones_Guerra.csv. Con los datos del 12-oct-2026
 * son 35. Es la lista que Tampermonkey ofrece al forzar la lectura del perfil (opción «VARIOS»).
 */
function _cuentasConVariosClanesEnOverlay_(mapaOpc) {
  var mapa = mapaOpc || _cargarOverlayCorreccionesGuerraPorClan(); // §PF246: la lista de correcciones lee el CSV una sola vez y se lo pasa
  var clanesPorSemana = {};
  Object.keys(mapa).forEach(function (k) {
    var p = k.split('|'); // temporada | semana | clantag | tag
    if (p[2] === '') return;
    var g = p[0] + '|' + p[1] + '|' + p[3];
    clanesPorSemana[g] = (clanesPorSemana[g] || 0) + 1;
  });
  var tags = {};
  Object.keys(clanesPorSemana).forEach(function (g) {
    if (clanesPorSemana[g] >= 2) tags[g.split('|')[2]] = true;
  });
  return Object.keys(tags).sort();
}

// ----- Fuente de guerra y temporadas de RoyaleAPI -----

// NÚCLEO REUTILIZABLE DE CORRECCIÓN (punto 1.1) + RECONSTRUCCIÓN COMPLETA [→ Contexto_Base_Web.md §18B069]
/**
 * _cargarFuenteGuerraParaTemporada(temporadaPropia, temporadaReal) [→ Contexto_Base_Web.md §18B070]
 */
function _cargarFuenteGuerraParaTemporada(temporadaPropia, temporadaReal) {
  var ss = _getSs();
  var esActual = (String(temporadaPropia) === String(temporadaReal));

  if (esActual) {
    var sh = ss.getSheetByName(CFG.SHEETS.GUERRA);
    if (!sh) return null;
    var lastRow = sh.getLastRow();
    var filas = (lastRow >= 2) ? sh.getRange(2, 1, lastRow - 1, GUERRA_TOTAL_COLS).getValues() : [];
    return { tipo: 'hoja', sh: sh, filas: filas };
  }

  var encabezadoCsv = ['N°', 'Fecha', 'Temporada', 'Semana', 'Día', 'PeriodIndex', 'DiaGuerra', 'Etapa',
    'Clan', 'Tag', 'Nombre', 'AtaquesHoy', 'AtaquesSemana', 'Fame', 'Barcos',
    'Donaciones_r', 'Donaciones_d', 'Ranking', 'Temporada_2', 'Origen', 'Copas'];
  var filas = [];
  var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
  if (csvText) {
    var parsed = _parseCSV(csvText);
    if (parsed && parsed.length >= 1) {
      encabezadoCsv = parsed[0];
      for (var i = 1; i < parsed.length; i++) {
        var f = parsed[i].slice(0, GUERRA_TOTAL_COLS);
        while (f.length < GUERRA_TOTAL_COLS) f.push('');
        filas.push(f);
      }
    }
  }
  return { tipo: 'csv', encabezadoCsv: encabezadoCsv, filas: filas };
}

/**
 * _guardarFuenteGuerra(fuente) [→ Contexto_Base_Web.md §18B071]
 */
function _guardarFuenteGuerra(fuente) {
  if (fuente.tipo === 'hoja') {
    var sh = fuente.sh;
    var filasNecesarias = fuente.filas.length + 1; // +1 encabezado
    if (filasNecesarias > sh.getMaxRows()) {
      sh.insertRowsAfter(sh.getMaxRows(), filasNecesarias - sh.getMaxRows() + 10);
    }
    if (fuente.filas.length > 0) {
      sh.getRange(2, 1, fuente.filas.length, GUERRA_TOTAL_COLS).setValues(fuente.filas);
      sh.getRange(2, GC.FECHA,      fuente.filas.length, 1).setNumberFormat('dddd, d "de" mmmm"," yyyy h:mm:ss AM/PM');
      sh.getRange(2, GC.DIA_GUERRA, fuente.filas.length, 1).setNumberFormat('dd/mm/yyyy');
      _aplicarFormatoMilesGuerra_(sh);
    }
    // FIX (30-ago-2026, reporte usuario: "las filas Reconstruido no tienen [→ Contexto_Base_Web.md §18B072]
    _aplicarFmtCondicionalGuerra(sh);
    _syncGuerraCSV(sh); // propaga a Backup_Guerra.csv (fusión, ver 17_GuerraSheet.gs)
  } else {
    var salida = [fuente.encabezadoCsv].concat(fuente.filas);
    _saveCSVToDrive('Backup_Guerra.csv', _encodeCSV(salida));
  }
}

/**
 * _construirOffsetsPorClave(filas, temporadaFiltro) [→ Contexto_Base_Web.md §18B073]
 */
function _construirOffsetsPorClave(filas, temporadaFiltro) {
  var offsetsPorClave = {};
  for (var r = 0; r < filas.length; r++) {
    var fila = filas[r];
    if (String(fila[GC.TEMPORADA - 1]) !== String(temporadaFiltro)) continue;
    var clave = String(fila[GC.TAG - 1]).trim() + '|' + String(fila[GC.SEMANA - 1]).trim();
    var pIdx = Number(fila[GC.PERIOD_IDX - 1]) || 0;
    var offDia = (pIdx % 7) - 3;
    if (offDia < 0 || offDia > 3) continue;
    if (!offsetsPorClave[clave]) offsetsPorClave[clave] = {};
    var idxPrevio = offsetsPorClave[clave][offDia];
    if (idxPrevio === undefined || pIdx > (Number(filas[idxPrevio][GC.PERIOD_IDX - 1]) || 0)) {
      offsetsPorClave[clave][offDia] = r;
    }
  }
  return offsetsPorClave;
}

// SECCIÓN 2: RESTO DE FUNCIONES (overlay de correcciones, helpers internos) — [→ Contexto_Base_Web.md §18B090]
var _OFFSET_ROYALEAPI_MEMO = null; // H-015: una lectura de la propiedad por ejecución; 47_Migraciones la vacía al reenumerar

function _getTemporadaOffsetRoyaleApi() {
  if (_OFFSET_ROYALEAPI_MEMO === null) {
    var guardado = PropertiesService.getScriptProperties().getProperty('CFG_OFFSET_ROYALEAPI');
    _OFFSET_ROYALEAPI_MEMO = (guardado !== null && guardado !== '') ? Number(guardado) : 131; // 131 = bootstrap
  }
  return _OFFSET_ROYALEAPI_MEMO;
}

/**
 * _getTemporadaRoyaleApiDesdePropia(temporadaPropia) [→ Contexto_Base_Web.md §18B091]
 */
function _getTemporadaRoyaleApiDesdePropia(temporadaPropia) {
  return Number(temporadaPropia) + _getTemporadaOffsetRoyaleApi();
}

/**
 * _buscarDatosJugadorParaReconstruccion(tag) [→ Contexto_Base_Web.md §18B077]
 */
function _buscarDatosJugadorParaReconstruccion(tag) {
  try {
    var ss = _getSs();
    var dirData = _leerDirectorioFisicoComoDC(ss);
    for (var i = 0; i < dirData.length; i++) {
      if (String(dirData[i][DC.TAG - 1] || '').trim() === tag) {
        var nombre = String(dirData[i][DC.NOMBRE - 1] || dirData[i][DC.NOM_MULTI - 1] || '').trim();
        return { clan: String(dirData[i][DC.CLAN - 1] || ''), nombre: nombre || tag };
      }
    }
  } catch (e) {
    Logger.log('[CorreccionGuerra] _buscarDatosJugadorParaReconstruccion(' + tag + '): ' + e.message);
  }
  return { clan: '', nombre: tag };
}

// ----- Aplicar las correcciones (motor) -----

/**
 * _registrarVisitasPerfil_(visitas, ahora) [→ Contexto_Base_Web.md §PF552]
 * visitas: { '#TAG': { filas, aplicadas, sinCambios } } con las filas del perfil (sin ClanTag) que llegaron en un envío de Tampermonkey. Suma en
 * CSV/Tampermonkey/Visitas_Perfil.csv (una fila por tag, la clave es el tag): Envios (+1), Filas_Leidas, Filas_Aplicadas y Filas_Sin_Cambios acumuladas,
 * Ultima_Visita (hora de Lima, el mismo formato de «Actualizado» de Correcciones_Guerra.csv) y Ultimo_Cambio (la última vez que se aplicó al menos una fila).
 * Así se sabe que un perfil se visitó aunque ninguna fila haya cambiado (en ese caso no se toca «Actualizado»). No toma el candado: la llama
 * _aplicarCorreccionesGuerraImpl(), que ya lo tiene. Devuelve { tags, guardado }.
 */
function _registrarVisitasPerfil_(visitas, ahora) {
  var tagsEnvio = Object.keys(visitas || {});
  if (!tagsEnvio.length) return { tags: 0, guardado: false };

  var carpeta = _getCsvSubcarpeta_('Tampermonkey', true);
  var it = carpeta.getFilesByName(CGW_VISITAS_PERFIL_CSV);
  var archivo = it.hasNext() ? it.next() : null;
  var mapa = {}, orden = [], i;
  if (archivo) {
    var texto = archivo.getBlob().getDataAsString('UTF-8');
    var filas = texto ? _parseCSV(texto) : [];
    for (i = 1; i < filas.length; i++) { // fila 0 = encabezados
      var f = filas[i] || [];
      var t = String(f[0] || '').trim();
      if (!t || mapa[t]) continue;
      mapa[t] = { primera: String(f[1] || ''), ultima: String(f[2] || ''), envios: Number(f[3]) || 0, leidas: Number(f[4]) || 0,
                  aplicadas: Number(f[5]) || 0, sinCambios: Number(f[6]) || 0, ultimoCambio: String(f[7] || '') };
      orden.push(t);
    }
  }

  for (i = 0; i < tagsEnvio.length; i++) {
    var tag = tagsEnvio[i], v = visitas[tag];
    var r = mapa[tag];
    if (!r) {
      r = { primera: ahora, ultima: ahora, envios: 0, leidas: 0, aplicadas: 0, sinCambios: 0, ultimoCambio: '' };
      mapa[tag] = r;
      orden.push(tag);
    }
    r.envios++;
    r.leidas += v.filas;
    r.aplicadas += v.aplicadas;
    r.sinCambios += v.sinCambios;
    r.ultima = ahora;
    if (v.aplicadas > 0) r.ultimoCambio = ahora;
  }

  var filasCsv = [CGW_VISITAS_PERFIL_ENCABEZADOS.slice()].concat(orden.map(function (t) {
    var x = mapa[t];
    return [t, x.primera, x.ultima, x.envios, x.leidas, x.aplicadas, x.sinCambios, x.ultimoCambio];
  }));
  var contenido = _encodeCSV(filasCsv);
  if (archivo) _setContentConConteo_(archivo, contenido);
  else _createFileConConteo_(carpeta, CGW_VISITAS_PERFIL_CSV, contenido, MimeType.CSV);
  return { tags: tagsEnvio.length, guardado: true };
}

// PF601: ultima visita al perfil por tag (Visitas_Perfil.csv), para que «Miembros nuevos» pueda consultar solo a quienes no tienen datos recientes.
// Devuelve { '#TAG': milisegundos }; la hora guardada es la de Lima (UTC-5). Si el archivo no existe o falla la lectura, devuelve null.
function _leerUltimaVisitaPerfilPorTag_() {
  try {
    var carpeta = _getCsvSubcarpeta_('Tampermonkey', false);
    if (!carpeta) return null;
    var it = carpeta.getFilesByName(CGW_VISITAS_PERFIL_CSV);
    if (!it.hasNext()) return null;
    var filas = _parseCSV(it.next().getBlob().getDataAsString('UTF-8'));
    var mapa = {};
    for (var i = 1; i < filas.length; i++) {
      var tag = String(filas[i][0] || '').trim().toUpperCase();
      var ms = Date.parse(String(filas[i][2] || '').trim().replace(' ', 'T') + '-05:00');
      if (tag && !isNaN(ms)) mapa[tag] = ms;
    }
    return mapa;
  } catch (e) {
    Logger.log('[CorreccionGuerra] AVISO: no se pudo leer ' + CGW_VISITAS_PERFIL_CSV + ' (' + (e.message || e) + ').');
    return null;
  }
}

// PF601: anota como visitados los perfiles que no mandaron ninguna fila a las correcciones (los demas ya los registra _aplicarCorreccionesGuerraImpl()). Toma el candado.
function _registrarVisitasPerfilSinFilas_(tags) {
  if (!tags || !tags.length) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('[CorreccionGuerra] Ocupado: no se anotaron ' + tags.length + ' visita(s) de perfil sin filas.'); return; }
  try {
    var visitas = {};
    for (var i = 0; i < tags.length; i++) visitas[tags[i]] = { filas: 0, aplicadas: 0, sinCambios: 0 };
    _registrarVisitasPerfil_(visitas, Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd HH:mm:ss'));
  } catch (e) {
    Logger.log('[CorreccionGuerra] AVISO: no se pudieron anotar las visitas de perfil sin filas (' + (e.message || e) + ').');
  } finally {
    lock.releaseLock();
  }
}

/**
 * _guardarResumenTampermonkey_(boton, lineas, tags) [→ Contexto_Base_Web.md §PF555]
 * boton: una clave de CGW_RESUMEN_ARCHIVOS ('VerificarSemana', 'Nuevos', 'Elegidos' o 'CorreccionGuerra'); lineas: el registro final del panel de ese botón;
 * tags: los tags de la corrida (solo «jugadores elegidos»). Cada botón tiene su archivo en CSV/Tampermonkey, así que no se pisan entre sí. Dentro de un
 * archivo se conservan las últimas CGW_RESUMEN_MAX_CORRIDAS corridas, la más nueva primero (columna «Corrida» = hora de Lima del envío); las más viejas se
 * descartan, y también si el archivo pasa de CGW_RESUMEN_MAX_LINEAS_ARCHIVO líneas (la corrida nueva nunca se descarta). Recorta cada corrida a
 * CGW_RESUMEN_MAX_LINEAS y cada línea a CGW_RESUMEN_MAX_CARACTERES. No toma el candado: es un archivo propio de cada botón.
 * Devuelve { ok, boton, archivo, lineas, tags, recortadas, corridas }.
 */
function _guardarResumenTampermonkey_(boton, lineas, tags) {
  var nombre = CGW_RESUMEN_ARCHIVOS[String(boton || '')];
  if (!nombre) return { ok: false, error: 'Botón desconocido: ' + boton };
  if (!Array.isArray(lineas) || !lineas.length) return { ok: false, error: 'No llegaron líneas de resumen.' };
  var recortadas = Math.max(0, lineas.length - CGW_RESUMEN_MAX_LINEAS);
  var usadas = lineas.slice(0, CGW_RESUMEN_MAX_LINEAS);
  var listaTags = (Array.isArray(tags) ? tags : []).map(function (t) { return String(t || '').trim(); }).filter(function (t) { return t; }).join(' ');
  var ahora = Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd HH:mm:ss');
  var nueva = { id: ahora, filas: usadas.map(function (l, k) {
    return [ahora, k === 0 ? listaTags : '', String(l === null || l === undefined ? '' : l).slice(0, CGW_RESUMEN_MAX_CARACTERES)];
  }) };

  var carpeta = _getCsvSubcarpeta_('Tampermonkey', true);
  var it = carpeta.getFilesByName(nombre);
  var archivo = it.hasNext() ? it.next() : null;
  var corridas = [nueva], porId = {}, i;
  if (archivo) {
    var texto = archivo.getBlob().getDataAsString('UTF-8');
    var filasPrev = texto ? _parseCSV(texto) : [];
    for (i = 1; i < filasPrev.length; i++) { // fila 0 = encabezados
      var f = filasPrev[i] || [];
      var id = String(f[0] || '').trim();
      if (!id || id === ahora) continue; // dos envíos en el mismo segundo: queda el nuevo
      if (!porId[id]) { porId[id] = { id: id, filas: [] }; corridas.push(porId[id]); }
      porId[id].filas.push([id, String(f[1] || ''), String(f[2] || '')]);
    }
  }
  if (corridas.length > CGW_RESUMEN_MAX_CORRIDAS) corridas = corridas.slice(0, CGW_RESUMEN_MAX_CORRIDAS);
  var total = 0;
  for (i = 0; i < corridas.length; i++) total += corridas[i].filas.length;
  while (corridas.length > 1 && total > CGW_RESUMEN_MAX_LINEAS_ARCHIVO) total -= corridas.pop().filas.length;

  var filasCsv = [CGW_RESUMEN_ENCABEZADOS.slice()];
  for (i = 0; i < corridas.length; i++) filasCsv = filasCsv.concat(corridas[i].filas);
  var contenido = _encodeCSV(filasCsv);
  if (archivo) _setContentConConteo_(archivo, contenido);
  else _createFileConConteo_(carpeta, nombre, contenido, MimeType.CSV);
  return { ok: true, boton: String(boton), archivo: nombre, lineas: usadas.length, tags: listaTags ? listaTags.split(' ').length : 0, recortadas: recortadas, corridas: corridas.length };
}

/**
 * _aplicarCorreccionesGuerra(correcciones) [→ Contexto_Base_Web.md §18B098]
 */
/**
 * _aplicarCorreccionesGuerra(correcciones) [→ Contexto_Base_Web.md §18B099]
 */
/**
 * §PF628 (3-dic-2026): cierre pesado de una corrección de guerra fuera de la petición web. El doPost de corregirGuerra tardaba más de 360 s
 * (bucle de filas + generarBackupGuerraSemanalCSV + actualizarControl2) y se cortaba; Tampermonkey reenviaba y nada terminaba. Ahora el doPost
 * guarda el overlay y programa _cgwPropagarCorreccionesPendientes_(), que recalcula el semanal y Control_2 y pasa las filas de «No» a «Sí».
 * _programarContinuacion() borra el activador anterior del mismo handler: varios envíos seguidos programan UNA sola ejecución (10 s tras el último).
 */
var CGW_PROPAGACION_MAX_INTENTOS = 5;

function _cgwProgramarPropagacion_() {
  try {
    _programarContinuacion('_cgwPropagarCorreccionesPendientes_');
    return true;
  } catch (e) {
    Logger.log('[CorreccionGuerra] No se pudo programar la continuación (' + (e && e.message ? e.message : e) + '); el cierre se hace dentro de la petición, como antes.');
    return false;
  }
}

function _cgwPropagarCorreccionesPendientes_() {
  _borrarTriggersDeContinuacion('_cgwPropagarCorreccionesPendientes_');
  var props = PropertiesService.getScriptProperties();
  var intentos = Number(props.getProperty('CGW_PROPAGACION_INTENTOS') || 0) + 1;
  var lock = LockService.getScriptLock();
  var tMedLk_ = _medidorEmpieza_('[CorreccionGuerra][Propagación] esperar el candado de script (hasta 30 s; intento ' + intentos + ')'); // §PF630
  var obtuvoLkProp_ = lock.tryLock(30000);
  _medidorTermina_('[CorreccionGuerra][Propagación] espera del candado', tMedLk_, obtuvoLkProp_ ? 'obtenido' : 'NO obtenido');
  if (!obtuvoLkProp_) {
    if (intentos < CGW_PROPAGACION_MAX_INTENTOS) {
      props.setProperty('CGW_PROPAGACION_INTENTOS', String(intentos));
      Logger.log('[CorreccionGuerra][Propagación] Ocupado (intento ' + intentos + ' de ' + CGW_PROPAGACION_MAX_INTENTOS + '); se reintenta en unos segundos.');
      try { _programarContinuacion('_cgwPropagarCorreccionesPendientes_'); } catch (eProg) { Logger.log('[CorreccionGuerra][Propagación] No se pudo reprogramar: ' + (eProg.message || eProg)); }
    } else {
      props.deleteProperty('CGW_PROPAGACION_INTENTOS');
      Logger.log('[CorreccionGuerra][Propagación] Ocupado tras ' + CGW_PROPAGACION_MAX_INTENTOS + ' intentos: las filas quedan con Implementación «No»; se completan con el próximo envío o con actualizarControl2().');
    }
    return;
  }
  try {
    var t0 = Date.now();
    var falla = false;
    _medidorEmpieza_('[CorreccionGuerra][Propagación] generarBackupGuerraSemanalCSV'); // §PF630
    try { generarBackupGuerraSemanalCSV(); } catch (e1) { falla = true; Logger.log('[CorreccionGuerra][Propagación] generarBackupGuerraSemanalCSV() falló: ' + (e1.message || e1)); }
    var t1 = Date.now();
    _medidorEmpieza_('[CorreccionGuerra][Propagación] actualizarControl2 (el semanal tardó ' + Math.round((t1 - t0) / 1000) + ' s)'); // §PF630
    try { actualizarControl2(); } catch (e2) { falla = true; Logger.log('[CorreccionGuerra][Propagación] actualizarControl2() falló: ' + (e2.message || e2)); }
    Logger.log('[CorreccionGuerra][Propagación] semanal ' + Math.round((t1 - t0) / 1000) + ' s, Control_2 ' + Math.round((Date.now() - t1) / 1000) + ' s' + (falla ? ' (con fallo)' : '') + '.');
    if (!falla) {
      var tMedImpl_ = _medidorEmpieza_('[CorreccionGuerra][Propagación] pasar las filas «No» a «Sí» (leer y guardar el overlay)'); // §PF630
      var mapa = _cargarOverlayCorreccionesGuerraPorClan();
      var n = 0;
      Object.keys(mapa).forEach(function (k) { if (mapa[k].implementacion === 'No') { mapa[k].implementacion = 'Sí'; n++; } });
      if (n) _guardarOverlayCorreccionesGuerra(mapa);
      _medidorTermina_('[CorreccionGuerra][Propagación] pasar las filas a «Sí»', tMedImpl_, n + ' fila(s)'); // §PF630
      props.deleteProperty('CGW_PROPAGACION_INTENTOS');
      Logger.log('[CorreccionGuerra][Propagación] Terminada: ' + n + ' fila(s) pasaron a Implementación «Sí».');
    } else if (intentos < CGW_PROPAGACION_MAX_INTENTOS) {
      props.setProperty('CGW_PROPAGACION_INTENTOS', String(intentos));
      try { _programarContinuacion('_cgwPropagarCorreccionesPendientes_'); } catch (eProg2) { Logger.log('[CorreccionGuerra][Propagación] No se pudo reprogramar: ' + (eProg2.message || eProg2)); }
    } else {
      props.deleteProperty('CGW_PROPAGACION_INTENTOS');
      Logger.log('[CorreccionGuerra][Propagación] Falló ' + CGW_PROPAGACION_MAX_INTENTOS + ' veces: las filas siguen con Implementación «No».');
    }
  } finally {
    _webUltimaGuerraPreviaInvalidar_();
    lock.releaseLock();
  }
}

function _aplicarCorreccionesGuerra(correcciones, opciones) {
  var lock = LockService.getScriptLock();
  // PF664: la petición web (diferirPropagacion) espera el candado hasta 100 s y no 30. Tras cada lote aplicado la continuación _cgwPropagarCorreccionesPendientes_ (semanal + Control_2) toma ese mismo
  // candado y en el registro del 5-dic (versión 657) lo retuvo más de 70 s: 4 envíos seguidos a las 9:57-9:59 p.m. y el envío final de las 10:16 p.m. (177 correcciones) volvieron con «sistema ocupado» y el
  // panel quedó en pausa. 100 s + el tiempo del lote (unos 15 a 45 s) queda dentro del tope de 180 s del cliente (ENVIO_TIMEOUT_MS) y de los 360 s de la ejecución.
  var esperaLkMs_ = (opciones && opciones.diferirPropagacion) ? 100000 : 30000;
  var tMedLkCg_ = _medidorEmpieza_('[CorreccionGuerra] esperar el candado de script (hasta ' + Math.round(esperaLkMs_ / 1000) + ' s)');
  var obtuvoLkCg_ = lock.tryLock(esperaLkMs_);
  _medidorTermina_('[CorreccionGuerra] espera del candado', tMedLkCg_, obtuvoLkCg_ ? 'obtenido' : 'NO obtenido');
  if (!obtuvoLkCg_) {
    return { ok: false, error: 'El sistema está ocupado guardando otra corrección. Intenta de nuevo en unos segundos.', aplicadas: 0 };
  }
  try {
    return _aplicarCorreccionesGuerraImpl(correcciones, opciones);
  } finally {
    _webUltimaGuerraPreviaInvalidar_(); // 03-nov-2026: la instantánea de la última guerra previa de «Ingresos recientes» no debe mostrar un valor anterior a la corrección (§PF125)
    lock.releaseLock();
  }
}

function _aplicarCorreccionesGuerraImpl(correcciones, opciones) {
  if (!correcciones || !correcciones.length) {
    return { ok: false, error: 'Sin correcciones en el payload.', aplicadas: 0 };
  }

  var tCgIni_ = Date.now(); // §PF628: medidor de tiempo de cada fase (solo registro)
  var tMedOv_ = _medidorEmpieza_('[CorreccionGuerra] _cargarOverlayCorreccionesGuerraPorClan (Correcciones_Guerra.csv)'); // §PF630
  var mapa = _cargarOverlayCorreccionesGuerraPorClan(); // FIX 29-sep-2026: una fila por clan, no la vista sumada
  _medidorTermina_('[CorreccionGuerra] _cargarOverlayCorreccionesGuerraPorClan', tMedOv_, Object.keys(mapa).length + ' clave(s)');
  var ahora = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT-5', 'yyyy-MM-dd HH:mm:ss');

  var aplicadas = 0, omitidas = 0, sinCambios = 0;
  var anterioresT1 = 0; // §PF247: filas de este envío con temporada propia menor que 1 (se guardan igual)
  var cambiosPerfil = []; // §PF237: filas del perfil que reemplazan un dato del perfil ya guardado y distinto
  var clavesTocadas = []; // FIX (27-ago-2026, pregunta 4): claves de ESTE lote, para completar Implementación más abajo sin tocar correcciones de corridas anteriores.
  var clavesIgualesClan = []; // §PF240: filas de Log/Analytics (con ClanTag) iguales a las ya guardadas: no se reescriben, pero cuentan para el aviso «revisar a mano»
  var contradicciones = [], contradiccionesTotal = 0, contradiccionesSinPisar = 0; // §PF313: registro de contradicciones de esta corrida (líneas topadas; el total cuenta todas)
  var revisionContradicciones = []; // §PF313: lo que no se resuelve solo va también a Revision_Guerra.csv (Estado pendiente)
  // §PF534 (caso C de §PF253 punto 1): fila de perfil SIN enlace de clan (clanPerfil vacío) cuyo clanPerfilNombre es el nombre de un clan Terna. Por definición se reconoce por nombre: la celda no trae Tag.
  var nombresTernaCasoC = {}, casoCTotal = 0;
  try { _getNombresClanesTernaOrdenados().forEach(function (nT) { var kT = String(nT || '').trim().toLowerCase(); if (kT) nombresTernaCasoC[kT] = true; }); } // clan-por-nombre-ok: caso C = nombre de Terna sin enlace (no hay Tag que comparar)
  catch (eNomC) { Logger.log('[CorreccionGuerra] Caso C: no se pudieron leer los nombres de los clanes Terna (' + (eNomC.message || eNomC) + '); el caso C no se evalúa en esta corrida.'); }
  var memoPosible = {}; // §PF313: memoria de _cgwSemanaEsPosible_() para no repetir cálculos en un lote grande
  var indiceAtaqueTerna = _cgwIndiceAtaqueTerna_(mapa, correcciones, _getTemporadaOffsetRoyaleApi()); // §PF343
  _medidorMarca_('[CorreccionGuerra] índice de ataques Terna armado'); // §PF630
  var cacheJsonTerna = {}, contradiccionesExternasIgnoradas = 0; // §PF343
  var visitasPerfil = {}; // §PF552: por tag, filas del perfil recibidas en este envío ({ filas, aplicadas, sinCambios }); se registra en Visitas_Perfil.csv al final
  var tMedIc_ = _medidorEmpieza_('[CorreccionGuerra] _gdsLeerIndiceComprobadas_ (Guerra_Desglose.csv)'); // §PF630
  var indiceComprobadas = _gdsLeerIndiceComprobadas_(), avisadasComprobadas = {}, nAvisosComprobadas = 0; // §PF437 F4: solo avisa, no protege
  _medidorTermina_('[CorreccionGuerra] _gdsLeerIndiceComprobadas_', tMedIc_);
  var aceptadasClanTerminado = [], aceptadasClanTerminadoTotal = 0; // §PF357: filas que solo cuadran suponiendo ataques sin fame por clan terminado (sin verificar)
  var aceptadasClanTerminadoVerificadas = 0, cacheCierreCrr = { leidas: {}, n: 0 }; // §PF357: cuántas se verificaron con los currentriverrace de Drive
  // §PF630: dónde se va el tiempo del bucle. Acumuladores por llamada y un latido cada 15 s (en el registro del 2-dic los doPost pasaban 4 a 6 min aquí sin una sola línea).
  CGW_MED_ = { jsonN: 0, jsonMs: 0, cierreN: 0, cierreMs: 0 };
  var medAc_ = { comprobadasMs: 0, posibleMs: 0 }, medUltLatido_ = Date.now(), tMedLoop_ = Date.now(), tMedX_ = 0;
  _medidorMarca_('[CorreccionGuerra] empieza el bucle de ' + correcciones.length + ' fila(s) (preparación ' + Math.round((Date.now() - tCgIni_) / 100) / 10 + ' s)');
  var offsetRoyaleApiLote_ = _getTemporadaOffsetRoyaleApi(); // PF663: el valor no cambia durante el lote
  for (var i = 0; i < correcciones.length; i++) {
    if (Date.now() - medUltLatido_ >= 15000) {
      medUltLatido_ = Date.now();
      Logger.log('[CorreccionGuerra][t] latido: fila ' + i + ' de ' + correcciones.length + ' a los ' + Math.round((medUltLatido_ - tMedLoop_) / 1000) + ' s del bucle | acumulado: días comprobados ' +
        Math.round(medAc_.comprobadasMs / 100) / 10 + ' s, semana posible ' + Math.round(medAc_.posibleMs / 100) / 10 + ' s, JSON individual ' + CGW_MED_.jsonN + ' lectura(s) ' +
        Math.round(CGW_MED_.jsonMs / 100) / 10 + ' s, cierre de clan ' + CGW_MED_.cierreN + ' lectura(s) ' + Math.round(CGW_MED_.cierreMs / 100) / 10 + ' s | aplicadas ' + aplicadas + ', sin cambios ' + sinCambios + ' | ' + _medidorEjec_());
    }
    var c = correcciones[i] || {};
    var tag = String(c.tag || '').trim();
    var temporadaRoyale = Number(c.temporadaRoyaleApi);
    var semana = Number(c.semana);
    var ataquesSemana = Number(c.ataquesSemana);
    var fame = Number(c.fame);

    if (!tag || !temporadaRoyale || !semana || isNaN(ataquesSemana) || isNaN(fame)) {
      omitidas++;
      continue;
    }

    // §PF616: fila del perfil en 0 de quien no figuraba en el clan esa semana (ya borrada con quitarFilasCeroSinClub()): no se vuelve a guardar.
    if (_cgwEsFilaCeroSinClubPF616_(tag, temporadaRoyale, semana, ataquesSemana, fame, c.fuente, c.clanTag)) {
      omitidas++;
      continue;
    }

    var temporadaPropia = temporadaRoyale - offsetRoyaleApiLote_; // PF663: antes se leía la propiedad del script en cada fila (4951 lecturas)
    // §PF247: ya NO se descartan las temporadas propias menores que 1. El sistema registra desde mayo de 2026 (T1), pero los clanes existen desde antes;
    // el plan (pendiente de la reenumeración de temporadas) es traer ese historial de RoyaleAPI y, cuando se conozca la más antigua con un clan Terna,
    // correr runReenumerarTemporadas(): suma el mismo delta a toda «Temporada» (también a Correcciones_Guerra.csv) y esas filas pasan a ser T1 en adelante.
    // Mientras tanto se guardan con temporada 0 o negativa (RoyaleAPI - 131). Los módulos que escriben en la hoja Guerra las saltan hasta la reenumeración.
    if (temporadaPropia < 1) anterioresT1++;

    var clanTag = _normalizarClanTagCorreccion(c.clanTag);
    if (clanTag === '') { // §PF552: fila del perfil (sin ClanTag): el tag cuenta como visitado aunque la fila no cambie
      if (!visitasPerfil[tag]) visitasPerfil[tag] = { filas: 0, aplicadas: 0, sinCambios: 0 };
      visitasPerfil[tag].filas++;
    }
    var clave = temporadaPropia + '|' + semana + '|' + clanTag + '|' + tag;
    var existente = mapa[clave];
    if (!avisadasComprobadas[clave]) {   // §PF437 F4: la corrección reemplaza el total de la semana, así que alcanza a los cuatro días
      avisadasComprobadas[clave] = true;
      tMedX_ = Date.now();
      var tocadasCompr = _gdsDiasComprobadosTocados_(indiceComprobadas, temporadaPropia, semana, tag, clanTag, 0, 3);
      medAc_.comprobadasMs += Date.now() - tMedX_; // §PF630
      if (tocadasCompr.length) {
        // §PF658: Tampermonkey reenvía las mismas filas y el aviso salía idéntico en cada corrida (220 líneas en 6 días); ahora una vez al día por clave, y el tope de 20 cuenta solo los que se escriben.
        if (nAvisosComprobadas < 20 && _avisarUnaVezPorDia_('CGW|' + clave, '[Corrección guerra] AVISO: ' + clave + ' toca ' + tocadasCompr.length + ' día(s) comprobado(s) en ' + GDS_CSV_NOMBRE + ' (' + tocadasCompr.map(function (x) { return x.dia + ' ' + x.estado; }).join(', ') + '). Se aplica igual; vuelve a correr generarGuerraDesglose() para recalcular.')) nAvisosComprobadas++;
      }
    }

    // barcos es opcional: si no viene en el payload (o viene vacío/NaN),
    // se preserva el que ya hubiera guardado para esta clave.
    var barcosNuevo = null;
    if (c.barcos !== undefined && c.barcos !== null && c.barcos !== '') {
      var bNum = Number(c.barcos);
      if (!isNaN(bNum)) barcosNuevo = bNum;
    }
    var barcosFinal = (barcosNuevo !== null) ? barcosNuevo :
      (existente && existente.barcos !== undefined ? existente.barcos : null);

    // §PF236: Tampermonkey v3.5 manda TODAS las filas de un perfil visitado y el backend decide qué conserva.
    // Una fila del perfil (sin ClanTag) igual a la ya guardada (ataques, fame, barcos, origen y clan) no se reescribe:
    // se cuenta en «sinCambios» y no toca «Actualizado». Si la guardada quedó con Implementación «No», se reintenta.
    if (clanTag === '' && existente && existente.implementacion !== 'No') {
      var origenEntrante = String(c.fuente || '').trim().toLowerCase() === CGW_ORIGEN_PERFIL ? CGW_ORIGEN_PERFIL : CGW_ORIGEN_DESCONOCIDO;
      var barcosExistente = (existente.barcos === undefined) ? null : existente.barcos;
      if (existente.ataquesSemana === ataquesSemana && existente.fame === fame && barcosExistente === barcosFinal &&
          existente.origenPerfil === origenEntrante && (existente.clanPerfil || '') === _normalizarClanTagCorreccion(c.clanPerfil)) {
        visitasPerfil[tag].sinCambios++; // §PF552
        sinCambios++;
        continue;
      }
    }

    // §PF240: la misma conservación para las filas de Log y Analytics (con ClanTag). Una fila igual a la ya guardada (ataques, fame y
    // barcos) no se reescribe ni toca «Actualizado»: se cuenta en «sinCambios». Si la guardada quedó con Implementación «No», se
    // reintenta. Estas filas siguen contando para el aviso «revisar a mano» de más abajo (clavesIgualesClan). [→ Contexto_Base_Web.md §PF240]
    if (clanTag !== '' && existente && existente.implementacion !== 'No') {
      var barcosExistenteClan = (existente.barcos === undefined) ? null : existente.barcos;
      // §PF245: si la fuente guardada ya está, no se cambia (Log y Analytics pueden traer lo mismo y no deben alternarla en cada corrida);
      // si no se sabía y ahora llega, se completa (se reescribe esa fila una vez).
      if (existente.ataquesSemana === ataquesSemana && existente.fame === fame && barcosExistenteClan === barcosFinal &&
          (existente.fuenteClan || !_cgwFuenteClanDesdeTexto_(c.fuente))) {
        sinCambios++;
        clavesIgualesClan.push(clave);
        continue;
      }
    }

    // §PF237: si la fila del perfil reemplaza un valor del perfil ya guardado y distinto, se aplica igual (el perfil es la
    // fuente de esa columna) pero se avisa «antes / ahora», para detectar una lectura mala (tabla a medias, ceros) o una
    // semana que cambia en cada corrida. No avisa si lo guardado era «desconocido» (llenarlo es justo lo esperado).
    var valoresDistintos = existente && (existente.ataquesSemana !== ataquesSemana || existente.fame !== fame ||
      (existente.barcos !== null && existente.barcos !== undefined && barcosFinal !== null && existente.barcos !== barcosFinal));
    // §PF313 (PF307 punto 4; reglas de §PF253 punto 1, por confirmar tras la contrastación con los json). Todo conflicto deja una línea en el registro de la
    // corrida (jugador, semana, clan, valor antes y ahora, fuente de cada uno y cuál ganó). Lo que NO se resuelve solo no se pisa y va también a Revision_Guerra.csv:
    //  · D: dos fuentes del mismo nivel que discrepan en la misma clave (Log contra Analytics): se conserva lo guardado.
    //  · B: valores que no caben en ninguna combinación posible de ataques, fame y barcos: si ya había otro valor, se conserva; si no había, se guarda y se avisa.
    // El caso A (misma clave, valores distintos, fuentes de distinto nivel o la misma fuente que actualiza) se aplica como siempre y solo deja la línea.
    //  · C (§PF534): fila de perfil sin enlace de clan cuyo nombre es el de un clan Terna: con valor previo distinto no se pisa; sin valor previo se guarda; en ambos casos va a Revision_Guerra.csv.
    // Correcciones_Nuevos contra Correcciones_Guerra ya existe aparte: compararNuevosConGuerraInforme() (§PF329, se corre a mano).
    var fuenteEntrante = _cgwFuenteDeFila_(clanTag, c.fuente, null);
    var fuenteGuardada = existente ? _cgwFuenteDeFila_(clanTag, '', existente) : '';
    var etiquetaConflicto = 'T' + temporadaPropia + ' semana ' + semana + ' ' + tag + ' (' + (clanTag || 'perfil') + ')';
    var textoAntesC = existente ? _cgwTextoValores_(existente.ataquesSemana, existente.fame, existente.barcos) + ' [' + fuenteGuardada + ']' : '';
    var textoAhoraC = _cgwTextoValores_(ataquesSemana, fame, barcosFinal) + ' [' + fuenteEntrante + ']';
    var nombreConflicto = String(c.nombre || '');
    var mismoNivelDiscrepa = !!(existente && valoresDistintos && clanTag !== '' && fuenteGuardada !== 'desconocida' &&
      fuenteEntrante !== 'desconocida' && fuenteGuardada !== fuenteEntrante);
    var yaGuardadaIgual = !!(existente && !valoresDistintos); // reintento por Implementación «No»: el valor ya estaba, no es un conflicto nuevo
    var nombreCasoC = String(c.clanPerfilNombre || '').trim();
    var casoC = !!(clanTag === '' && !_normalizarClanTagCorreccion(c.clanPerfil) && nombreCasoC && nombresTernaCasoC[nombreCasoC.toLowerCase()] === true && !yaGuardadaIgual); // clan-por-nombre-ok: caso C = nombre de Terna sin enlace
    // §PF357: antes de decir «no cabe» se prueba el caso del clan que cruzó la meta el domingo (hasta 4 ataques sin fame; _cgwSemanaPosibleClanTerminado_).
    tMedX_ = Date.now();
    var sinFameG = yaGuardadaIgual ? 0 : _cgwSemanaPosibleClanTerminado_(ataquesSemana, fame, barcosFinal, memoPosible);
    medAc_.posibleMs += Date.now() - tMedX_; // §PF630
    var noCabeSemana = !yaGuardadaIgual && sinFameG < 0;
    var hayConflicto = mismoNivelDiscrepa || noCabeSemana || casoC || (valoresDistintos && !(clanTag === '' && fuenteGuardada === 'perfil' && fuenteEntrante === 'perfil'));
    // §PF343 (2-nov-2026, regla de la usuaria): la fila del perfil de un clan que NO es Terna solo genera contradicción si hay registro de que el jugador hizo al
    // menos un ataque esa semana en algún clan Terna (Log, Analytics o River Race). Sin ese registro se ignora: el valor se aplica como siempre, sin línea de conflicto
    // ni fila en Revision_Guerra.csv. [→ Contexto_Base_Web.md §PF343]
    if (hayConflicto && clanTag === '') {
      var clanPerfilFila = _normalizarClanTagCorreccion(c.clanPerfil);
      if (clanPerfilFila && CFG.TERNA_TAGS.indexOf(clanPerfilFila) < 0 &&
          !_cgwHayAtaqueTernaEnSemana_(indiceAtaqueTerna, cacheJsonTerna, temporadaPropia, semana, tag)) {
        hayConflicto = false;
        contradiccionesExternasIgnoradas++;
      }
    }
    if (hayConflicto) {
      // (perfil contra perfil ya se avisa abajo como «antes / ahora» en cambiosPerfil; no se duplica)
      var decision, motivoRev = '';
      if (mismoNivelDiscrepa) {
        decision = 'mismo nivel: no se pisa, queda lo guardado y va a Revision_Guerra.csv';
        motivoRev = fuenteGuardada + ' y ' + fuenteEntrante + ' difieren (' + clanTag + ')';
      } else if (noCabeSemana && existente && valoresDistintos) {
        decision = 'no cabe en ninguna semana posible: no se pisa, queda lo guardado y va a Revision_Guerra.csv';
        motivoRev = 'Valor que no cabe en una semana posible (' + (clanTag || 'perfil') + ')';
      } else if (noCabeSemana) {
        decision = 'no cabe en ninguna semana posible: se guarda porque no había otro valor y va a Revision_Guerra.csv';
        motivoRev = 'Valor que no cabe en una semana posible (' + (clanTag || 'perfil') + ')';
      } else if (casoC) {
        casoCTotal++;
        decision = (existente && valoresDistintos)
          ? 'clan de Terna sin enlace (' + nombreCasoC + '): no se pisa, queda lo guardado y va a Revision_Guerra.csv'
          : 'clan de Terna sin enlace (' + nombreCasoC + '): se guarda porque no había otro valor y va a Revision_Guerra.csv';
        if (casoCTotal <= CGW_CASOC_MAX_REVISION) motivoRev = 'Clan de Terna sin enlace (' + nombreCasoC + ')';
      } else {
        decision = 'gana el valor de ahora';
      }
      contradiccionesTotal++;
      if (contradicciones.length < CGW_CONTRADICCIONES_MAX_LINEAS) {
        contradicciones.push(etiquetaConflicto + ': ' + (existente ? 'antes ' + textoAntesC + ', ' : 'sin valor guardado, ') + 'ahora ' + textoAhoraC + '; ' + decision);
      }
      if (motivoRev) {
        revisionContradicciones.push({
          temporada: temporadaPropia, semana: semana, tag: tag, nombre: nombreConflicto, tipo: CGW_CONTRADICCION_TIPO, motivo: motivoRev,
          detalle: (existente ? 'antes ' + textoAntesC + '; ' : '') + 'ahora ' + textoAhoraC + '; ' + decision, estado: CGW_CONTRADICCION_ESTADO
        });
      }
      if (mismoNivelDiscrepa || (noCabeSemana && existente && valoresDistintos) || (casoC && existente && valoresDistintos)) {
        contradiccionesSinPisar++;
        if (clanTag !== '') clavesIgualesClan.push(clave); // sigue contando para el aviso «revisar a mano»
        continue;
      }
    }

    if (clanTag === '' && valoresDistintos && existente.origenPerfil === CGW_ORIGEN_PERFIL) {
      var baja0 = (ataquesSemana === 0 && fame === 0 && (existente.ataquesSemana > 0 || existente.fame > 0));
      var etiquetaCambio = 'T' + temporadaPropia + ' semana ' + semana + ' ' + tag + ': perfil antes ' + existente.ataquesSemana + ' ataques / ' +
        existente.fame + ' fame' + (existente.barcos !== null && existente.barcos !== undefined ? ' / ' + existente.barcos + ' barcos' : '') +
        ', ahora ' + ataquesSemana + ' ataques / ' + fame + ' fame' + (barcosFinal !== null ? ' / ' + barcosFinal + ' barcos' : '') +
        (baja0 ? '  BAJA A 0, REVISAR' : '');
      if (cambiosPerfil.length < 200) cambiosPerfil.push(etiquetaCambio);
    }

    if (sinFameG > 0) { // §PF357: se aplica el valor; queda dicho en el registro que se supuso clan terminado (no hay fila en Revision_Guerra.csv)
      aceptadasClanTerminadoTotal++;
      var clanCierre = clanTag !== '' ? clanTag : _normalizarClanTagCorreccion(c.clanPerfil);
      var cierreVerificado = _cgwClanTerminadoVerificado_(temporadaPropia, semana, clanCierre, cacheCierreCrr);
      if (cierreVerificado) aceptadasClanTerminadoVerificadas++;
      if (aceptadasClanTerminado.length < CGW_CONTRADICCIONES_MAX_LINEAS) {
        var repartoCierre = _cgwTextoReparto_(_cgwRepartoClanTerminado_(ataquesSemana, fame, barcosFinal, memoPosible));
        var combosCierre = _cgwTextoCombinaciones_(_cgwCombinacionesPorPuntuacion_(ataquesSemana, fame, barcosFinal, memoPosible)); // §PF357 punto 15: todas las combinaciones por puntuación, no solo la elegida
        aceptadasClanTerminado.push(etiquetaConflicto + ': ' + textoAhoraC + ' cuadra con el domingo sin fame, ' + sinFameG + ' ataque(s) (' +
          (cierreVerificado ? 'verificado con la API: el clan ' + clanCierre + ' ya había cruzado la meta al empezar el domingo' : 'clan terminado, sin verificar') + ')' +
          (repartoCierre ? '. Reparto: ' + repartoCierre : '') + (combosCierre ? '. ' + combosCierre : ''));
      }
    }
    // Aprobación/Implementación (pregunta 4, FIX 27-ago-2026, ver comentario [→ Contexto_Base_Web.md §18B100]
    mapa[clave] = {
      ataquesSemana: ataquesSemana, barcos: barcosFinal, fame: fame, actualizado: ahora,
      aprobacion: existente ? (existente.aprobacion || '') : '',
      clanTag: clanTag
    };
    if (clanTag !== '') mapa[clave].fuenteClan = _cgwFuenteClanDesdeTexto_(c.fuente); // §PF245: el valor se reescribió, así que la fuente es la de este envío ('' si no la trae)
    // §PF164: la fila sin ClanTag es la columna RoyaleAPI; su origen es «perfil» solo si Tampermonkey (v3.2 o posterior) lo dice
    // con fuente:'perfil'. Sin ese dato (versión anterior del script, otro origen) queda «desconocido»: no se compara con los clanes.
    if (clanTag === '') {
      mapa[clave].origenPerfil = String(c.fuente || '').trim().toLowerCase() === CGW_ORIGEN_PERFIL ? CGW_ORIGEN_PERFIL : CGW_ORIGEN_DESCONOCIDO;
      // PF183 act. 16: Tampermonkey v3.3 manda clanPerfil = tag del clan de la fila del perfil (leído del enlace). Sin él queda '' (se trata como Terna, como antes).
      mapa[clave].clanPerfil = _normalizarClanTagCorreccion(c.clanPerfil);
      visitasPerfil[tag].aplicadas++; // §PF552
    }
    clavesTocadas.push(clave);
    aplicadas++;
  }

  Logger.log('[CorreccionGuerra][t] bucle de ' + correcciones.length + ' fila(s): ' + Math.round((Date.now() - tCgIni_) / 1000) + ' s en total desde el inicio (aplicadas ' + aplicadas + ', sin cambios ' + sinCambios + ').');
  Logger.log('[CorreccionGuerra][t] bucle, desglose: días comprobados ' + Math.round(medAc_.comprobadasMs / 100) / 10 + ' s; semana posible ' + Math.round(medAc_.posibleMs / 100) / 10 + ' s; JSON individual de Drive ' + CGW_MED_.jsonN + ' lectura(s) en ' +
    Math.round(CGW_MED_.jsonMs / 100) / 10 + ' s; verificación de cierre de clan ' + CGW_MED_.cierreN + ' lectura(s) en ' + Math.round(CGW_MED_.cierreMs / 100) / 10 + ' s; bucle completo ' + Math.round((Date.now() - tMedLoop_) / 100) / 10 + ' s. ' + _medidorEjec_()); // §PF630
  // FIX (29-sep-2026, Fase 15 tanda 1, AVISO 4): jugador-semana del lote con [→ Contexto_Base_Web.md §18B101]
  var revisarManual = [];
  var triples = {};
  var clavesParaAviso = clavesTocadas.concat(clavesIgualesClan); // §PF240: el aviso no depende de que la fila se haya reescrito
  for (var kt = 0; kt < clavesParaAviso.length; kt++) {
    var pcl = clavesParaAviso[kt].split('|'); // temporada | semana | clantag | tag
    if (pcl[2] === '') continue;
    triples[pcl[0] + '|' + pcl[1] + '|' + pcl[3]] = true;
  }
  // PF663: antes cada jugador-semana recorría las ~137 000 claves del mapa (miles de jugadores-semana x 137 000 = más de 100 s sin una línea, el corte del 5-dic 12:04 p.m.). Ahora se indexa el mapa una vez
  // por temporada|semana|tag, en el mismo orden de claves, y el resultado es el mismo. [→ Contexto_Base_Web.md §PF663]
  var clavesMapa = Object.keys(mapa);
  var porTriple = {};
  clavesMapa.forEach(function (ck) {
    var q = ck.split('|');
    if (q[2] === '') return;
    var kTr = q[0] + '|' + q[1] + '|' + q[3];
    if (!porTriple[kTr]) porTriple[kTr] = [];
    porTriple[kTr].push({ clan: q[2], ataques: mapa[ck].ataquesSemana });
  });
  Object.keys(triples).forEach(function (tr) {
    var tp = tr.split('|');
    var sumaAtaques = 0, clanesTr = [];
    (porTriple[tr] || []).forEach(function (e) {
      sumaAtaques += e.ataques;
      clanesTr.push(e.clan + '=' + e.ataques);
    });
    if (clanesTr.length > 1) {
      revisarManual.push('T' + tp[0] + ' semana ' + tp[1] + ' ' + tp[2] + ': ' + clanesTr.length + ' clanes (' +
        clanesTr.join(', ') + '), suma de ataques ' + sumaAtaques + (sumaAtaques > 16 ? ' — MÁS DE 16, REVISAR' : ''));
    }
  });

  _medidorMarca_('[CorreccionGuerra] aviso «revisar a mano» armado (' + Object.keys(triples).length + ' jugador(es)-semana)'); // §PF630
  var avisos = [];
  // §PF313: lo que no se resolvió solo va a Revision_Guerra.csv con Estado «Pendiente». Un fallo aquí no afecta a lo ya decidido: se avisa.
  var resultadoRevision = null, avisoRevision = '';
  if (revisionContradicciones.length) {
    try {
      var tMedRev_ = _medidorEmpieza_('[CorreccionGuerra] _registrarRevisionGuerra_ (' + revisionContradicciones.length + ' fila(s))'); // §PF630
      resultadoRevision = _registrarRevisionGuerra_(revisionContradicciones);
      _medidorTermina_('[CorreccionGuerra] _registrarRevisionGuerra_', tMedRev_);
    } catch (eRevC) {
      avisoRevision = 'Contradicciones: no se pudo escribir Revision_Guerra.csv (' + (eRevC.message || eRevC) + ').';
      Logger.log('[CorreccionGuerra] ' + avisoRevision);
    }
  }
  var propagacionDiferida = false;
  if (aplicadas > 0 && opciones && opciones.diferirPropagacion && _cgwProgramarPropagacion_()) {
    // §PF628: el cierre pesado (generarBackupGuerraSemanalCSV + actualizarControl2) ya no corre dentro de la petición web: pasaba de 2 min y, junto al bucle, cortaba el doPost a los 361 s. Las filas quedan con Implementación «No» y la continuación las pasa a «Sí» al terminar.
    for (var kd = 0; kd < clavesTocadas.length; kd++) mapa[clavesTocadas[kd]].implementacion = 'No';
    var tMedG1_ = _medidorEmpieza_('[CorreccionGuerra] _guardarOverlayCorreccionesGuerra (envío con propagación diferida)'); // §PF630
    _guardarOverlayCorreccionesGuerra(mapa);
    _medidorTermina_('[CorreccionGuerra] _guardarOverlayCorreccionesGuerra', tMedG1_);
    propagacionDiferida = true;
    Logger.log('[CorreccionGuerra][t] overlay guardado a los ' + Math.round((Date.now() - tCgIni_) / 1000) + ' s; Control_2 y el semanal se recalculan en una continuación aparte.');
  } else if (aplicadas > 0) {
    var tMedG2_ = _medidorEmpieza_('[CorreccionGuerra] _guardarOverlayCorreccionesGuerra (cierre dentro de la petición)'); // §PF630
    _guardarOverlayCorreccionesGuerra(mapa);
    _medidorTermina_('[CorreccionGuerra] _guardarOverlayCorreccionesGuerra', tMedG2_);
    var falloAlgunaPropagacion = false;
    try {
      var tMedSem_ = _medidorEmpieza_('[CorreccionGuerra] generarBackupGuerraSemanalCSV'); // §PF630
      generarBackupGuerraSemanalCSV(); // 23_Control2_GuerraSemanal.gs — aplica el overlay al recalcular
      _medidorTermina_('[CorreccionGuerra] generarBackupGuerraSemanalCSV', tMedSem_);
    } catch (e1) {
      falloAlgunaPropagacion = true;
      var avisoCsv = 'Overlay guardado pero generarBackupGuerraSemanalCSV() falló: ' + e1.message;
      Logger.log('[CorreccionGuerra] ' + avisoCsv);
      avisos.push(avisoCsv);
    }
    try {
      var tMedC2_ = _medidorEmpieza_('[CorreccionGuerra] actualizarControl2'); // §PF630
      actualizarControl2(); // 23_Control2_GuerraSemanal.gs — aplica el overlay a la hoja
      _medidorTermina_('[CorreccionGuerra] actualizarControl2', tMedC2_);
    } catch (e2) {
      falloAlgunaPropagacion = true;
      // FIX (13-ago-2026, pedido del usuario: "Control_2 solo actualiza [→ Contexto_Base_Web.md §18B102]
      var avisoControl2 = 'Overlay guardado pero actualizarControl2() falló: ' + e2.message;
      Logger.log('[CorreccionGuerra] ' + avisoControl2);
      avisos.push(avisoControl2);
    }

    // Implementación (pregunta 4, FIX 27-ago-2026): recién aquí se conoce el [→ Contexto_Base_Web.md §18B103]
    for (var k = 0; k < clavesTocadas.length; k++) {
      mapa[clavesTocadas[k]].implementacion = falloAlgunaPropagacion ? 'No' : 'Sí';
    }
    var tMedG3_ = _medidorEmpieza_('[CorreccionGuerra] _guardarOverlayCorreccionesGuerra (Implementación Sí/No)'); // §PF630
    _guardarOverlayCorreccionesGuerra(mapa);
    _medidorTermina_('[CorreccionGuerra] _guardarOverlayCorreccionesGuerra', tMedG3_);
  }

  // §PF552: deja constancia de los perfiles visitados, hayan cambiado o no. Un fallo aquí no afecta a lo ya aplicado: se avisa en el registro.
  var visitasRes = null;
  var tMedVis_ = _medidorEmpieza_('[CorreccionGuerra] _registrarVisitasPerfil_'); // §PF630
  try { visitasRes = _registrarVisitasPerfil_(visitasPerfil, ahora); _medidorTermina_('[CorreccionGuerra] _registrarVisitasPerfil_', tMedVis_); }
  catch (eVisitas) { Logger.log('[CorreccionGuerra] AVISO: no se pudo registrar ' + CGW_VISITAS_PERFIL_CSV + ' (' + (eVisitas.message || eVisitas) + '). La corrección ya se aplicó.'); }

  Logger.log('[CorreccionGuerra] Aplicadas: ' + aplicadas + ', sin cambios: ' + sinCambios + ', omitidas: ' + omitidas +
    ' (de ' + correcciones.length + ' recibidas)' + (anterioresT1 ? '; ' + anterioresT1 + ' anterior(es) a T1 (temporada 0 o negativa, a la espera de la reenumeración)' : '') + '.');

  var resultado = { ok: true, aplicadas: aplicadas, omitidas: omitidas, sinCambios: sinCambios, total: correcciones.length };
  if (propagacionDiferida) resultado.propagacionDiferida = true; // §PF628
  if (visitasRes && visitasRes.tags) resultado.visitasPerfil = visitasRes.tags; // §PF552: tags de perfil registrados en este envío
  if (anterioresT1) resultado.anterioresT1 = anterioresT1; // §PF247
  if (contradiccionesExternasIgnoradas) { // §PF343
    resultado.contradiccionesExternasIgnoradas = contradiccionesExternasIgnoradas;
    Logger.log('[CorreccionGuerra] ' + contradiccionesExternasIgnoradas + ' contradicción(es) de filas de perfil de clan externo ignorada(s): sin registro de ataques en un clan Terna esa semana.');
  }
  if (aceptadasClanTerminadoTotal) { // §PF357
    resultado.aceptadasClanTerminado = aceptadasClanTerminado;
    resultado.aceptadasClanTerminadoTotal = aceptadasClanTerminadoTotal;
    resultado.aceptadasClanTerminadoVerificadas = aceptadasClanTerminadoVerificadas;
    Logger.log('[CorreccionGuerra] ' + aceptadasClanTerminadoTotal + ' fila(s) cuadran solo con ataques sin fame por clan terminado (' + aceptadasClanTerminadoVerificadas +
      ' verificada(s) con los currentriverrace de Drive, el resto sin verificar): ' +
      aceptadasClanTerminado.slice(0, 20).join(' | ') + (aceptadasClanTerminado.length > 20 ? ' | … (ver la respuesta del endpoint)' : ''));
  }
  if (revisarManual.length) resultado.revisarManual = revisarManual; // FIX 29-sep-2026 (Fase 15 tanda 1)
  if (cambiosPerfil.length) resultado.cambiosPerfil = cambiosPerfil; // §PF237
  if (contradiccionesTotal) { // §PF313: el log de la corrida; viaja en la respuesta y queda en el log de Drive del botón
    resultado.contradicciones = contradicciones;
    resultado.contradiccionesTotal = contradiccionesTotal;
    resultado.contradiccionesSinPisar = contradiccionesSinPisar;
    if (casoCTotal) resultado.casoCSinEnlace = casoCTotal; // §PF534
    if (resultadoRevision) resultado.revisionContradicciones = resultadoRevision;
    if (avisoRevision) resultado.avisoRevision = avisoRevision;
    if (casoCTotal > CGW_CASOC_MAX_REVISION) Logger.log('[CorreccionGuerra] Caso C: ' + casoCTotal + ' fila(s) de clan Terna sin enlace; solo las primeras ' + CGW_CASOC_MAX_REVISION + ' fueron a Revision_Guerra.csv (¿falla de lectura de Tampermonkey?).');
    Logger.log('[CorreccionGuerra] Contradicciones: ' + contradiccionesTotal + ' (' + contradiccionesSinPisar + ' sin pisar). ' +
      contradicciones.slice(0, 20).join(' | ') + (contradicciones.length > 20 ? ' | … (ver la respuesta del endpoint)' : ''));
  }
  if (avisos.length) {
    // avisoControl2: se mantiene este nombre de campo (aunque ahora puede [→ Contexto_Base_Web.md §18B104]
    resultado.avisoControl2 = avisos.join(' | ');
    resultado.avisos = avisos;
  }
  return resultado;
}

// §PF472 (15-nov-2026): clanes Terna sin guerra abierta, para que Tampermonkey («Verificar semana en curso») los omita en vez de esperar una tabla que no existe.
/**
 * _clanesTernaSinGuerraAbierta_() [→ Contexto_Base_Web.md §PF472]
 * Lee el checkpoint de clanes de Drive (sin llamar a la API ni cargar CACHE_CLAN_DATA, para no cambiar lo que calcula _getCtx() en esta ejecución) y devuelve
 * { tags: [...], edadMin: n } con los clanes Terna cuyo /currentriverrace de Supercell dio HTTP 404 (RIVERRACE_ESTADO_SIN_GUERRA, §PF379): no participan en guerra
 * esta temporada. Un clan sin ese estado explícito NO entra (falla de la API o dato ausente = error, no «sin guerra»). Si el checkpoint falta o tiene más de
 * 2 horas, devuelve tags vacío: Tampermonkey no omite nada y todo sigue como antes. Nunca lanza error.
 */
function _clanesTernaSinGuerraAbierta_() {
  var vacio = { tags: [], edadMin: null };
  try {
    var cp = _leerProgresoClanesConEdad_();
    if (!cp || !cp.clanes) return vacio;
    if (!(cp.edadMs <= 2 * 60 * 60 * 1000)) return vacio;
    var tags = [];
    for (var i = 0; i < CFG.TERNA_TAGS.length; i++) {
      var cd = cp.clanes[CFG.TERNA_TAGS[i]];
      if (cd && cd.info && !cd.riverrace && cd.riverraceEstado === RIVERRACE_ESTADO_SIN_GUERRA) tags.push(CFG.TERNA_TAGS[i]);
    }
    return { tags: tags, edadMin: Math.round(cp.edadMs / 60000) };
  } catch (eSG) {
    Logger.log('[CorreccionGuerra][Lista] AVISO: no se pudo leer qué clanes están sin guerra (' + (eSG.message || eSG) + '); la lista sale sin ese dato.');
    return vacio;
  }
}

// LISTA DE JUGADORES A CORREGIR (para el userscript) [→ Contexto_Base_Web.md §18B105]
/**
 * _obtenerListaCorreccionGuerra() [→ Contexto_Base_Web.md §18B106]
 */
function _obtenerListaCorreccionGuerra(opciones) {
  // PF041: opciones.soloClanes (Verificar semana en curso) omite Directorio y cobertura. [→ Contexto_Base_Web.md §PF041]
  var soloClanes = !!(opciones && opciones.soloClanes);
  var tInicio = Date.now();
  var ss = _getSs();
  var jugadores = [];
  var infoNuevosPerfil = []; // §PF576: por cada jugador de la lista, rango, Admin y Fecha_ing (para _tagsNuevosParaPerfil_)
  if (!soloClanes) {
    // FIX (24-sep-2026, pedido del usuario -- auditoría Sheet->CSV->JSON, [→ Contexto_Base_Web.md §18B107]
    // PF042: se lee solo el Directorio físico (layout IC) en vez de _leerDirectorioFisicoComoDC(), que además leía Players y Links y armaba filas de 60 columnas para todos los registros; los seis campos que usa esta lista (estado, clan, tag, nombre, nom_multi, clan_tag) salen todos de la hoja Directorio y no se pisan con Players/Links. [→ Contexto_Base_Web.md §PF042]
    var shDirCorr = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
    var dirData;
    var ix; // índices 0-based según el layout de las filas leídas
    if (shDirCorr && shDirCorr.getLastRow() >= 2) {
      dirData = shDirCorr.getRange(2, 1, shDirCorr.getLastRow() - 1, DIR_SHEET_COLS).getValues();
      ix = { estado: IC.ESTADO - 1, clanTag: IC.CLAN_TAG - 1, tag: IC.TAG - 1, nombre: IC.NOMBRE - 1, nomMulti: IC.NOM_MULTI - 1, clan: IC.CLAN - 1,
            rango: IC.RANGO - 1, admin: IC.ADMIN - 1, fechaIng: IC.FECHA_ING - 1 }; // §PF576: rango, Admin y Fecha_ing para _tagsNuevosParaPerfil_
    } else {
      var lecturaDirCorr = _obtenerFilasConFallbackCSV(ss, CFG.SHEETS.DIRECTORIO, 'Backup_Directorio.csv', DIR_TOTAL_COLS);
      dirData = (lecturaDirCorr.origen === 'csv') ? lecturaDirCorr.filas : [];
      ix = { estado: DC.ESTADO - 1, clanTag: DC.CLAN_TAG - 1, tag: DC.TAG - 1, nombre: DC.NOMBRE - 1, nomMulti: DC.NOM_MULTI - 1, clan: DC.CLAN - 1,
            rango: DC.RANGO - 1, admin: DC.ADMIN - 1, fechaIng: DC.FECHA_ING - 1 }; // §PF576
    }

    for (var i = 0; i < dirData.length; i++) {
      var r = dirData[i];
      if (String(r[ix.estado]) !== 'Activo') continue;
      var tag = String(r[ix.clanTag] || '').trim();
      if (CFG.TERNA_TAGS.indexOf(tag) < 0) continue;

      var tagJugador = String(r[ix.tag] || '').trim();
      if (!tagJugador) continue;

      // FIX (23-ago-2026, pedido usuario): antes se priorizaba Nom_Multi [→ Contexto_Base_Web.md §18B108]
      jugadores.push({
        tag: tagJugador,
        nombre: String(r[ix.nombre] || r[ix.nomMulti] || ''),
        clan: String(r[ix.clan] || ''),
        royaleApiUrl: 'https://royaleapi.com/player/' + tagJugador.replace('#', '') + '/'
      });
      infoNuevosPerfil.push({ tag: tagJugador, rango: String(r[ix.rango] || '').trim(), admin: String(r[ix.admin] || '').trim(), fechaIng: r[ix.fechaIng] }); // §PF576
    }
  }
  var tDirectorio = Date.now();

  // PUNTO 2 (Consolidado_HistorialGuerra_Jugador.md, Sección 2.4/3.1): River [→ Contexto_Base_Web.md §18B109]
  var ctxActual = _getCtx();
  var temporadaRiverRaceActual = null;
  var semanaRiverRaceActual = null;
  if (!ctxActual.periodIndexSospechoso) {
    temporadaRiverRaceActual = ctxActual.temporada + _getTemporadaOffsetRoyaleApi();
    semanaRiverRaceActual = ctxActual.sectionIndex + 1;
  }

  var clanesSinGuerraInfo = _clanesTernaSinGuerraAbierta_(); // §PF472
  var coberturaPorTag = soloClanes ? {} : _construirCoberturaPorTag();
  var mapaOverlayLista = soloClanes ? null : _cargarOverlayCorreccionesGuerraPorClan(); // §PF246: una sola lectura del CSV para las dos listas de abajo
  var cuentasVariosClanes = soloClanes ? [] : _cuentasConVariosClanesEnOverlay_(mapaOverlayLista); // §PF164: para forzar su perfil desde Tampermonkey (v3.2)
  var sinPerfilEnCsv = soloClanes ? [] : _tagsSinPerfilEnOverlay_(mapaOverlayLista); // §PF246 (punto 2 de §PF235)
  var regresadosSinPerfil = [];
  if (!soloClanes) { // §PF314 (PF253 opción B): quien salió y regresó se visita aunque ya tenga perfil guardado de antes; un fallo no frena la lista
    try { regresadosSinPerfil = _tagsRegresadosSinPerfilTrasRegreso_(mapaOverlayLista); }
    catch (eReg) { Logger.log('[CorreccionGuerra][Lista] AVISO: no se pudo calcular quién regresó (' + (eReg.message || eReg) + '); la lista sale sin ese campo.'); }
  }
  var nuevosParaPerfil = [];
  if (!soloClanes) { // §PF576: quien ya está en «Nuevos» o es ingreso reciente se visita aunque Log/Analytics lo cubran; un fallo no frena la lista
    try { nuevosParaPerfil = _tagsNuevosParaPerfil_(infoNuevosPerfil, coberturaPorTag, ctxActual); } // §PF580
    catch (eNp) { Logger.log('[CorreccionGuerra][Lista] AVISO: no se pudo calcular quién alimenta «Nuevos» (' + (eNp.message || eNp) + '); la lista sale sin ese campo.'); }
  }
  Logger.log('[CorreccionGuerra][Lista] modo=' + (soloClanes ? 'clanes' : 'completo') +
             ' · directorio ' + (tDirectorio - tInicio) + ' ms · cobertura ' + (Date.now() - tDirectorio) + ' ms · ' +
             jugadores.length + ' jugador(es) · ' + nuevosParaPerfil.length + ' para «Nuevos» · total ' + (Date.now() - tInicio) + ' ms');

  return {
    ok: true,
    temporadaOffsetRoyaleApi: _getTemporadaOffsetRoyaleApi(),
    temporadaRoyaleApiActual: temporadaRiverRaceActual,
    semanaActual: semanaRiverRaceActual,
    clanesTerna: _getNombresClanesTernaOrdenados(),
    clanTagsTerna: CFG.TERNA_TAGS,
    // §PF472: tags de los clanes Terna con HTTP 404 en /currentriverrace (no participan en guerra esta temporada) y edad en minutos del dato; vacío si no se pudo leer.
    clanesSinGuerra: clanesSinGuerraInfo.tags,
    clanesSinGuerraEdadMin: clanesSinGuerraInfo.edadMin,
    jugadores: jugadores,
    // FASE 10 (Consolidado_Cambios_Pendientes_Guerra.md, punto 3.1, pregunta [→ Contexto_Base_Web.md §18B110]
    coberturaPorTag: coberturaPorTag,
    // §PF164: tags con alguna semana en 2 o más clanes Terna (cuentas de apoyo); Tampermonkey v3.2 puede forzar su perfil. [→ Contexto_Base_Web.md §PF164]
    cuentasVariosClanes: cuentasVariosClanes,
    // §PF246: tags con datos de algún clan (Log/Analytics) en Correcciones_Guerra.csv y NINGUNA fila de perfil con origen «perfil» (el «Grupo B» de §PF235).
    // Tampermonkey v3.10 visita su perfil aunque Log/Analytics los hayan cubierto, una sola vez: al guardarse su perfil salen de esta lista.
    sinPerfilEnCsv: sinPerfilEnCsv,
    // §PF314 (PF253 opción B): activos que salieron de los clanes Terna y regresaron, sin perfil leído desde el regreso. Tampermonkey v3.17 visita su perfil (todas las semanas) y el backend decide qué reemplaza o agrega.
    regresadosSinPerfil: regresadosSinPerfil,
    // §PF576 y §PF580: activos cuya fila de «Nuevos» está vacía o sin la última semana cerrada, o ingresos de 7 días o menos sin fila y todavía no establecidos (rango Miembro, sin Admin). Tampermonkey visita su perfil sin backfill aunque Log/Analytics los cubran, para que _alimentarNuevosDesdeCorrecciones_() llene su fila. Sin el campo, Tampermonkey no visita a nadie de más.
    nuevosParaPerfil: nuevosParaPerfil
  };
}

/**
 * _aplicarCorreccionAGuerraConReparto(fuente, offsetsPorClave, temporadaPropia, semana, tag, valores, opciones,… [→ Contexto_Base_Web.md §18B080]
 */
function _aplicarCorreccionAGuerraConReparto(fuente, offsetsPorClave, temporadaPropia, semana, tag, valores, opciones, stats) {
  opciones = opciones || {};
  stats = stats || {};
  var clave = String(tag).trim() + '|' + String(semana).trim();
  var offsetsClave = offsetsPorClave[clave];

  if (offsetsClave) {
    // ---- MODO AJUSTE ----
    // Varios clanes (§PF131): esta rama no sabe de clanes (offsetsClave guarda una sola fila por dia, la de
    // mayor PeriodIndex, sea del clan que sea) y escribiria el total del jugador sobre filas de clanes distintos.
    // Si el jugador tiene filas en mas de un clan esa semana, no se escribe nada y se avisa en Revision_Guerra.csv.
    var clanesDeLaSemana = Object.keys(_indexarFilasJugadorSemanaPorClan_(fuente.filas, temporadaPropia, semana, tag));
    if (clanesDeLaSemana.length > 1) {
      stats.variosClanes = (stats.variosClanes || 0) + 1;
      var detVarios = 'clanes con filas esa semana: ' + clanesDeLaSemana.join(', ') + '; correccion sin ClanTag: ataques ' + valores.ataquesSemana + ', fame ' + valores.fame;
      Logger.log('[Sin ClanTag, varios clanes] SIN CAMBIOS T' + temporadaPropia + ' S' + semana + ' ' + tag + ': ' + detVarios + '. No se toca.');
      if (opciones.revision) opciones.revision.push({ temporada: temporadaPropia, semana: semana, tag: tag, nombre: '', tipo: 'alarma', motivo: 'correccion sin ClanTag con varios clanes en la semana', detalle: detVarios });
      return { modo: 'ajuste', huboCambio: false, variosClanes: true };
    }
    // Reparto conjunto (§PF122): si ninguna combinacion de la tabla cuadra, no se toca nada y se avisa.
    var rep = _repartirSemanaConjunto_(fuente.filas, offsetsClave, valores);
    if (!rep.ok) {
      stats.sinCombinacion = (stats.sinCombinacion || 0) + 1;
      Logger.log('[Reparto conjunto] SIN CAMBIOS T' + temporadaPropia + ' S' + semana + ' ' + tag + ': ' + rep.motivo + '. No se toca.');
      var conflictoCrr = rep.crr === 'conflicto';
      if (conflictoCrr) stats.conflictoCrr = (stats.conflictoCrr || 0) + 1;
      if (opciones.revision) opciones.revision.push({ temporada: temporadaPropia, semana: semana, tag: tag, nombre: '', tipo: 'alarma', motivo: conflictoCrr ? 'conflicto con CurrentRiverRace: revision manual' : 'reparto conjunto sin combinacion', detalle: rep.motivo });
      return { modo: 'ajuste', huboCambio: false, sinCombinacion: true, conflictoCrr: conflictoCrr, motivo: rep.motivo };
    }

    var offsetsOrdenados = Object.keys(offsetsClave).map(Number).sort(function (a, b) { return b - a; });
    fuente.filas[offsetsClave[offsetsOrdenados[0]]][GC.ATAQUES_SEM - 1] = valores.ataquesSemana;

    if (opciones.temporadaRoyaleApi) {
      for (var od = 0; od < offsetsOrdenados.length; od++) {
        fuente.filas[offsetsClave[offsetsOrdenados[od]]][GC.TEMPORADA_2 - 1] = opciones.temporadaRoyaleApi;
      }
    }

    var huboCambio = rep.huboCambio;
    if (huboCambio) _marcarOrigenCorregido(fuente.filas, offsetsClave);

    stats.corregidas = (stats.corregidas || 0) + 1;
    return { modo: 'ajuste', huboCambio: huboCambio };
  }

  // ---- MODO RECONSTRUCCIÓN COMPLETA (punto 1.5) ----
  opciones.ultimoRepartoFallido = null;
  opciones.ultimaReconstruccionClanTerminado = null;
  opciones.sinClanReconstruccion = false;
  opciones.sinPresenciaReconstruccion = false; // §PF436
  var offsetsNuevos = _reconstruirSemanaDesdeCero(fuente, temporadaPropia, semana, tag, valores, opciones);
  if (!offsetsNuevos && opciones.sinPresenciaReconstruccion) {
    // §PF436: sin evidencia de que el jugador estuviera en el clan esa semana: no se crea nada y va a revisión (no cuenta como «sin combinación»).
    stats.sinPresencia = (stats.sinPresencia || 0) + 1;
    if (opciones.revision) opciones.revision.push({ temporada: temporadaPropia, semana: semana, tag: tag, nombre: '', tipo: 'alarma', motivo: 'presencia no establecida: no se crearon las filas (reconstruccion)', detalle: String(opciones.detallePresenciaReconstruccion || '') });
    return { modo: 'reconstruccion', huboCambio: false, sinPresencia: true };
  }
  if (!offsetsNuevos && opciones.sinClanReconstruccion) {
    // §PF402: no se conoce el clan: no se crea nada y va a revision (no cuenta como «sin combinacion»).
    stats.sinClan = (stats.sinClan || 0) + 1;
    if (opciones.revision) opciones.revision.push({ temporada: temporadaPropia, semana: semana, tag: tag, nombre: '', tipo: 'alarma', motivo: 'sin clan: no se crearon las filas (reconstruccion)', detalle: 'el jugador no figura en el Directorio y la correccion no trae su clan de esa semana' });
    return { modo: 'reconstruccion', huboCambio: false, sinClan: true };
  }
  if (!offsetsNuevos) {
    stats.sinCombinacion = (stats.sinCombinacion || 0) + 1;
    var fallo = opciones.ultimoRepartoFallido || null;
    var conflictoCrr2 = !!fallo && fallo.crr === 'conflicto';
    if (conflictoCrr2) stats.conflictoCrr = (stats.conflictoCrr || 0) + 1;
    if (opciones.revision) opciones.revision.push({ temporada: temporadaPropia, semana: semana, tag: tag, nombre: '', tipo: 'alarma', motivo: conflictoCrr2 ? 'conflicto con CurrentRiverRace: revision manual (reconstruccion)' : 'reparto conjunto sin combinacion (reconstruccion)', detalle: fallo ? fallo.motivo + '; no se crearon las filas' : 'no se crearon las filas' });
    return { modo: 'reconstruccion', huboCambio: false, sinCombinacion: true, conflictoCrr: conflictoCrr2 };
  }
  offsetsPorClave[clave] = offsetsNuevos;
  stats.reconstruidas = (stats.reconstruidas || 0) + 1;
  if (opciones.ultimaReconstruccionClanTerminado) stats.reconstruidasClanTerminado = (stats.reconstruidasClanTerminado || 0) + 1; // §PF358
  return { modo: 'reconstruccion', huboCambio: true };
}

/**
 * _aplicarCorreccionOverlayAFuente_(fuente, offsetsPorClave, temporadaPropia, semana, tag, v, opciones, stats) [→ Contexto_Base_Web.md §18B021]
 */
function _aplicarCorreccionOverlayAFuente_(fuente, offsetsPorClave, temporadaPropia, semana, tag, v, opciones, stats) {
  opciones = opciones || {};
  var conClanTag = CORRECCION_CON_CLANTAG_POR_CLAN && v && v.clanes && v.clanes.some(function (c) { return c !== ''; });
  if (conClanTag) {
    return _aplicarCorreccionConClanTagAFuente_(fuente, offsetsPorClave, temporadaPropia, semana, tag, v, opciones, stats);
  }
  var sinClanTag = CORRECCION_SIN_CLANTAG_REPARTO_DOMINGO && v && v.clanes && v.clanes.length > 0 &&
    v.clanes.every(function (c) { return c === ''; });
  var clave = String(tag).trim() + '|' + String(semana).trim();
  if (sinClanTag && offsetsPorClave[clave]) {
    var r = _aplicarRepartoDomingoSinClanTagAFuente_(
      fuente, temporadaPropia, semana, tag,
      { ataquesSemana: v.ataquesSemana, fame: v.fame, barcos: v.barcos },
      opciones, stats);
    if (r.estado !== 'sin-filas') return { modo: 'reparto-domingo', huboCambio: r.escrito };
  }
  return _aplicarCorreccionAGuerraConReparto(
    fuente, offsetsPorClave, temporadaPropia, semana, tag,
    { ataquesSemana: v.ataquesSemana, fame: v.fame, barcos: v.barcos },
    opciones, stats);
}

// RAMA CON ClanTag -- SEGUNDA PARTE, PRIMER TRAMO (Fase 15, Tanda 3, sub-tanda 3.3c-2a, [→ Contexto_Base_Web.md §18B024]
/**
 * _mapaNombresClanTerna_(ternaTags) [→ Contexto_Base_Web.md §18B025]
 */
function _mapaNombresClanTerna_(ternaTags) {
  var nombres = {};
  var i;
  for (i = 0; i < ternaTags.length; i++) nombres[ternaTags[i]] = '';
  try {
    var sh = _getSs().getSheetByName(CFG.SHEETS.CLAN);
    if (sh && sh.getLastRow() >= 2) {
      var data = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues(); // Orden, ClanTag, Nombre
      for (i = 0; i < data.length; i++) {
        var t = _normalizarClanTagCorreccion(data[i][1]);
        var n = String(data[i][2] || '').trim();
        if (n && Object.prototype.hasOwnProperty.call(nombres, t)) nombres[t] = n;
      }
    }
  } catch (eHoja) { /* se intenta el respaldo de abajo */ }
  for (i = 0; i < ternaTags.length; i++) {
    if (nombres[ternaTags[i]]) continue;
    try {
      var r = String(_resolverNombreClan(ternaTags[i]) || '').trim();
      if (r && r !== ternaTags[i]) nombres[ternaTags[i]] = r;
    } catch (eRes) { /* queda sin resolver */ }
  }
  var cuenta = {};
  for (i = 0; i < ternaTags.length; i++) { var nn = nombres[ternaTags[i]]; if (nn) cuenta[nn] = (cuenta[nn] || 0) + 1; }
  for (i = 0; i < ternaTags.length; i++) { if (nombres[ternaTags[i]] && cuenta[nombres[ternaTags[i]]] > 1) nombres[ternaTags[i]] = ''; }
  return nombres;
}

// H-079 (§PF792): para quien anota SIN tener ya el candado del script. El motor de correcciones, las decisiones y las reparaciones ya lo tienen y llaman directo a _registrarRevisionGuerra_().
function _registrarRevisionGuerraConCandado_(entradas) {
  if (!entradas || !entradas.length) return _registrarRevisionGuerra_(entradas);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('no se obtuvo el candado para escribir ' + REVISION_GUERRA_CSV);
  try { return _registrarRevisionGuerra_(entradas); } finally { lock.releaseLock(); }
}

/**
 * _registrarRevisionGuerra_(entradas) [→ Contexto_Base_Web.md §18B022]
 */
function _registrarRevisionGuerra_(entradas) {
  var resultado = { nuevas: 0, actualizadas: 0, sinCambio: 0 };
  if (!entradas || !entradas.length) return resultado;
  var ncol = REVISION_GUERRA_ENCABEZADO.length;
  var filas = [];
  var texto = _loadCSVFromDrive(REVISION_GUERRA_CSV);
  if (texto) {
    var parsed = _parseCSV(texto);
    if (parsed && parsed.length > 1) {
      for (var i = 1; i < parsed.length; i++) {
        var f = parsed[i].slice(0, ncol);
        while (f.length < ncol) f.push('');
        filas.push(f);
      }
    }
  }
  var indice = {};
  for (var k = 0; k < filas.length; k++) {
    indice[[filas[k][2], filas[k][3], filas[k][4], filas[k][6], filas[k][7]].join('|')] = k;
  }
  var ahora = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT-5', 'yyyy-MM-dd HH:mm:ss');
  for (var e = 0; e < entradas.length; e++) {
    var en = entradas[e];
    var clave = [String(en.temporada), String(en.semana), String(en.tag), String(en.tipo), String(en.motivo)].join('|');
    var pos = indice[clave];
    if (pos === undefined) {
      filas.push(['', ahora, en.temporada, en.semana, en.tag, en.nombre || '', en.tipo, en.motivo, en.detalle || '', en.estado || '']); // §PF313: en.estado es opcional («Pendiente» para las contradicciones)
      indice[clave] = filas.length - 1;
      resultado.nuevas++;
    } else if (String(filas[pos][8]) !== String(en.detalle || '')) {
      filas[pos][1] = ahora;
      filas[pos][5] = en.nombre || filas[pos][5];
      filas[pos][8] = en.detalle || '';
      resultado.actualizadas++;
    } else {
      resultado.sinCambio++;
    }
  }
  if (resultado.nuevas === 0 && resultado.actualizadas === 0) return resultado; // nada que reescribir
  for (var n = 0; n < filas.length; n++) filas[n][0] = n + 1;
  _saveCSVToDrive(REVISION_GUERRA_CSV, _encodeCSV([REVISION_GUERRA_ENCABEZADO].concat(filas)));
  return resultado;
}

/**
 * _cnvCompararNuevosConGuerra_(textoNuevos, textoGuerra, nombresPorTag, tope) (§PF329, 1-nov-2026). Función pura: no lee ni escribe Drive.
 * La clave común es el jugador, la temporada de RoyaleAPI y la semana: el «136-2» de la columna Temporada de Correcciones_Nuevos.csv es la temporada 136 de RoyaleAPI y su
 * semana 2 (el número de la derecha, contado desde 1), igual que «Temporada RoyaleAPI» y «Semana» de Correcciones_Guerra.csv (formato ancho). La temporada interna no se usa
 * (la reenumeración la cambia y la de RoyaleAPI no). El clan sale del ClanTag de Nuevos o, si falta, del nombre cuando es el de UN solo clan de Terna (nombresPorTag: tag -> nombre,
 * vacío si el nombre se repite). Se comparan ataques, fame (contra Medallas) y barcos solo cuando AMBOS archivos traen el valor de ese clan; un hueco no es diferencia.
 * Nada se pisa: devuelve las entradas para _registrarRevisionGuerra_ (Tipo «Contradicción», Estado «Pendiente»), hasta `tope`.
 * Devuelve { stats, entradas } o { error }.
 */
function _cnvCompararNuevosConGuerra_(textoNuevos, textoGuerra, nombresPorTag, tope) {
  var stats = { filasNuevos: 0, sinClan: 0, sinFilaGuerra: 0, sinDatoDelClan: 0, comparadas: 0, iguales: 0, diferentes: 0 };
  var entradas = [];
  var pN = _parseCSV(_cgwQuitarBom_(textoNuevos));
  var pG = _parseCSV(_cgwQuitarBom_(textoGuerra));
  if (!pN || pN.length < 2) return { error: 'Correcciones_Nuevos.csv no tiene filas.' };
  if (!pG || pG.length < 2) return { error: 'Correcciones_Guerra.csv no tiene filas.' };
  if (!_cgwEsFormatoAncho_(pG[0])) return { error: 'Correcciones_Guerra.csv no está en el formato ancho; solo se compara con ese formato.' };

  function celda(fila, idx) { return (idx === undefined || fila[idx] === undefined || fila[idx] === null) ? '' : String(fila[idx]).trim(); }
  function numero(x) { if (x === '') return null; var v = Number(String(x).replace(',', '.')); return isFinite(v) ? v : null; }
  function mostrar(x) { return x === null ? 'sin dato' : x; }

  // Correcciones_Guerra.csv: 'tag|temporadaRoyaleApi|semana' -> { temporadaInterna, clanes: { clanTag: { ataques, barcos, medallas } } }
  var encG = pG[0].map(function (h) { return String(h).trim(); });
  var colG = {}, colClan = {}, h, m;
  var reClan = /^(Ataques|Barcos|Medallas) (#[0-9A-Za-z]+)$/;
  for (h = 0; h < encG.length; h++) {
    colG[encG[h]] = h;
    m = reClan.exec(encG[h]);
    if (m) { var ct = _normalizarClanTagCorreccion(m[2]); if (!colClan[ct]) colClan[ct] = {}; colClan[ct][m[1]] = h; }
  }
  var guerra = {}, i;
  for (i = 1; i < pG.length; i++) {
    var fg = pG[i];
    var tagG = celda(fg, colG['Tag']), rapiG = celda(fg, colG['Temporada RoyaleAPI']), semG = celda(fg, colG['Semana']);
    if (!tagG || !rapiG || !semG) continue;
    var ent = { temporadaInterna: celda(fg, colG['Temporada']), clanes: {} };
    Object.keys(colClan).forEach(function (c) {
      var v = { ataques: numero(celda(fg, colClan[c].Ataques)), barcos: numero(celda(fg, colClan[c].Barcos)), medallas: numero(celda(fg, colClan[c].Medallas)) };
      if (v.ataques !== null || v.barcos !== null || v.medallas !== null) ent.clanes[c] = v;
    });
    guerra[tagG + '|' + rapiG + '|' + semG] = ent;
  }

  // nombre de clan (minúsculas) -> clanTag, solo para los nombres que identifican a un único clan de Terna
  var tagPorNombre = {};
  Object.keys(nombresPorTag || {}).forEach(function (t) {
    var nom = String(nombresPorTag[t] || '').trim().toLowerCase();
    if (nom) tagPorNombre[nom] = _normalizarClanTagCorreccion(t);
  });

  var encN = pN[0].map(function (x) { return String(x).trim(); });
  var colN = {};
  encN.forEach(function (x, idx) { colN[x] = idx; });
  for (i = 1; i < pN.length; i++) {
    var fn = pN[i];
    var tagN = celda(fn, colN['Tag']), temporadaN = celda(fn, colN['Temporada']);
    var partes = temporadaN.split('-');
    if (!tagN || partes.length !== 2) continue;
    stats.filasNuevos++;
    var clanNombre = celda(fn, colN['Clan']);
    var clanTag = celda(fn, colN['ClanTag']) ? _normalizarClanTagCorreccion(celda(fn, colN['ClanTag'])) : (tagPorNombre[clanNombre.toLowerCase()] || '');
    if (!clanTag || !colClan[clanTag]) { stats.sinClan++; continue; }
    var g = guerra[tagN + '|' + partes[0] + '|' + partes[1]];
    if (!g) { stats.sinFilaGuerra++; continue; }
    var vg = g.clanes[clanTag];
    if (!vg) { stats.sinDatoDelClan++; continue; }
    var vn = { ataques: numero(celda(fn, colN['Ataques'])), fame: numero(celda(fn, colN['Fame'])), barcos: numero(celda(fn, colN['Barcos'])) };
    var distintas = [];
    if (vn.ataques !== null && vg.ataques !== null && vn.ataques !== vg.ataques) distintas.push('ataques');
    if (vn.fame !== null && vg.medallas !== null && vn.fame !== vg.medallas) distintas.push('fame');
    if (vn.barcos !== null && vg.barcos !== null && vn.barcos !== vg.barcos) distintas.push('barcos');
    var comparable = (vn.ataques !== null && vg.ataques !== null) || (vn.fame !== null && vg.medallas !== null) || (vn.barcos !== null && vg.barcos !== null);
    if (!comparable) { stats.sinDatoDelClan++; continue; }
    stats.comparadas++;
    if (!distintas.length) { stats.iguales++; continue; }
    stats.diferentes++;
    if (entradas.length >= (tope || 300)) continue;
    entradas.push({
      temporada: g.temporadaInterna, semana: partes[1], tag: tagN, nombre: '', tipo: CGW_CONTRADICCION_TIPO,
      motivo: 'Nuevos y Guerra difieren (' + (clanNombre || clanTag) + ')', estado: CGW_CONTRADICCION_ESTADO,
      detalle: 'Difieren en ' + distintas.join(', ') + '. Correcciones_Nuevos.csv: ataques ' + mostrar(vn.ataques) + ', fame ' + mostrar(vn.fame) + ', barcos ' + mostrar(vn.barcos) +
        '. Correcciones_Guerra.csv (' + clanTag + '): ataques ' + mostrar(vg.ataques) + ', medallas ' + mostrar(vg.medallas) + ', barcos ' + mostrar(vg.barcos) + '. No se cambió ninguno de los dos.'
    });
  }
  return { stats: stats, entradas: entradas };
}

// §PF358: pasos de la cadena CORRGUERRA (aplicarCorreccionGuerraATodasLasTemporadas). Estado entre tandas: propiedad CORRGUERRA_ESTADO (JSON) con { ultima: última temporada terminada,
// parcial: { temp, idx, n, stats } de la temporada a medias, temporadas: cuántas se terminaron, st: suma de las estadísticas }. Lo hecho se deduce del propio orden de las claves.
// [→ Contexto_Base_Web.md §PF358]

/** Paso 1 de CORRGUERRA: refresca el caché de clanes (como hacían las demás funciones de este tema); si falla se continúa igual. */
function _cgwPasoCorrGuerraCache_() {
  try {
    capturarApiClanes_(CFG.CLANES_PROGRESO_MAX_EDAD_MS, 'CorreccionGuerra');
  } catch (eFetch) {
    Logger.log('[Corregir Guerra<-RoyaleAPI] AVISO: no se pudo refrescar el cache de clanes (' + eFetch.message + '). Se continúa igual.');
  }
}

/** Suma, clave por clave, las estadísticas numéricas de `origen` en `destino`. */
function _cgwSumarStats_(destino, origen) {
  Object.keys(origen || {}).forEach(function (k) {
    if (typeof origen[k] === 'number') destino[k] = (destino[k] || 0) + origen[k];
  });
  return destino;
}

/**
 * Paso 2 de CORRGUERRA. Aplica las correcciones de Correcciones_Guerra.csv temporada por temporada (de la menor a la mayor) y, dentro de cada una, clave por clave
 * (jugador-semana). Cuando la tanda agota su presupuesto guarda la fuente de guerra, anota el avance (claves hechas de las totales) y devuelve false: el motor programa
 * la continuación y esta función retoma en la clave siguiente. Devuelve undefined cuando ya no queda nada. Siempre procesa al menos una clave por llamada, para que haya avance.
 */
function _cgwPasoCorrGuerraAplicar_() {
  var etq = '[Corregir Guerra<-RoyaleAPI]';
  var props = PropertiesService.getScriptProperties();
  var inicioMs = INICIO_TANDA_MS_ || Date.now();
  var agotado = function () { return (Date.now() - inicioMs) >= CFG.CORRGUERRA_PRESUPUESTO_MS; };
  var ctxReal = _getCtx();
  var overlay = _cargarOverlayCorreccionesGuerra();
  var todasLasClaves = Object.keys(overlay);
  if (!todasLasClaves.length) { Logger.log(etq + ' ' + CORRECCIONES_GUERRA_CSV + ' está vacío, nada que aplicar.'); return; }

  var porTemporada = {};
  for (var i = 0; i < todasLasClaves.length; i++) {
    var temporadaClave = todasLasClaves[i].split('|')[0];
    if (!porTemporada[temporadaClave]) porTemporada[temporadaClave] = [];
    porTemporada[temporadaClave].push(todasLasClaves[i]);
  }
  var temporadas = Object.keys(porTemporada).sort(function (a, b) { return Number(a) - Number(b); });

  var est = null;
  try { est = JSON.parse(props.getProperty('CORRGUERRA_ESTADO') || 'null'); } catch (eEst) { est = null; }
  if (!est) {
    est = { ultima: null, parcial: null, temporadas: 0, st: {} };
    temporadas.forEach(function (ts) { // §PF247: anteriores a T1; no existen en Guerra y no se crean filas con temporada 0 o negativa hasta la reenumeración
      if (Number(ts) < 1) Logger.log(etq + ' Temporada ' + ts + ': ' + porTemporada[ts].length + ' clave(s) anteriores a T1, se dejan en el CSV hasta la reenumeración.');
    });
  }

  // Total de claves a procesar y las ya hechas (por el orden de las temporadas y el índice de la temporada a medias).
  var total = 0, previas = 0;
  temporadas.forEach(function (ts) {
    var n = Number(ts);
    if (n < 1) return;
    total += porTemporada[ts].length;
    if (est.ultima !== null && n <= est.ultima) previas += porTemporada[ts].length;
    else if (est.parcial && est.parcial.temp === n && est.parcial.n === porTemporada[ts].length) previas += est.parcial.idx;
  });

  var ternaOrden = [];
  try { ternaOrden = _getNombresClanesTernaOrdenados(); } catch (eTerna) { ternaOrden = []; }
  var nombresPorTag;
  try { nombresPorTag = _mapaNombresClanTerna_(CFG.TERNA_TAGS.slice()); } catch (eNom) { nombresPorTag = undefined; }

  var estaTanda = 0, cortado = false;
  for (var t = 0; t < temporadas.length && !cortado; t++) {
    var temporadaPropia = Number(temporadas[t]);
    if (temporadaPropia < 1) continue;
    if (est.ultima !== null && temporadaPropia <= est.ultima) continue;
    var claves = porTemporada[temporadas[t]];

    var idx = 0, statsTemp = {};
    if (est.parcial && est.parcial.temp === temporadaPropia) {
      if (est.parcial.n === claves.length) { idx = est.parcial.idx; statsTemp = est.parcial.stats || {}; }
      else Logger.log(etq + ' Temporada ' + temporadaPropia + ': las correcciones cambiaron entre tandas (' + est.parcial.n + ' → ' + claves.length + ' claves); se repasa desde la primera, lo ya aplicado no cambia.');
    }
    if (estaTanda > 0 && agotado()) { cortado = true; break; } // no se abre otra temporada si ya no hay tiempo

    var fuente = _cargarFuenteGuerraParaTemporada(temporadaPropia, ctxReal.temporada);
    if (!fuente) {
      Logger.log(etq + ' Temporada ' + temporadaPropia + ': no se pudo cargar la fuente, se omite.');
      est.ultima = temporadaPropia; est.parcial = null; est.temporadas++;
      props.setProperty('CORRGUERRA_ESTADO', JSON.stringify(est));
      continue;
    }

    var offsetsPorClave = _construirOffsetsPorClave(fuente.filas, temporadaPropia);
    var stats = {};
    var revisionAcum = [];
    var temporadaRoyaleApi = _getTemporadaRoyaleApiDesdePropia(temporadaPropia);
    var idxInicial = idx;
    while (idx < claves.length) {
      var partes = claves[idx].split('|');
      _aplicarCorreccionOverlayAFuente_(
        fuente, offsetsPorClave, temporadaPropia, Number(partes[1]), partes[2], overlay[claves[idx]],
        { temporadaRoyaleApi: temporadaRoyaleApi, revision: revisionAcum, ternaOrden: ternaOrden, nombresPorTag: nombresPorTag }, stats
      );
      idx++; estaTanda++;
      if (idx < claves.length && agotado()) { cortado = true; break; }
    }

    _guardarFuenteGuerra(fuente);
    try { _registrarRevisionGuerraConCandado_(revisionAcum); } catch (eRev) {
      Logger.log(etq + ' Corrección aplicada pero no se pudo escribir ' + REVISION_GUERRA_CSV + ': ' + eRev.message);
    }
    stats.claves = idx - idxInicial;
    _cgwSumarStats_(statsTemp, stats);
    _cgwSumarStats_(est.st, stats);

    if (idx >= claves.length) {
      est.ultima = temporadaPropia; est.parcial = null; est.temporadas++;
      Logger.log(etq + ' Temporada ' + temporadaPropia + ': ' + claves.length +
        ' clave(s). Ajustadas: ' + (statsTemp.corregidas || 0) + '. Reconstruidas desde cero: ' + (statsTemp.reconstruidas || 0) +
        (statsTemp.reconstruidasClanTerminado ? ' (' + statsTemp.reconstruidasClanTerminado + ' con el domingo sin fame del clan terminado)' : '') +
        '. Con ClanTag: aplicadas ' + (statsTemp.ccAplicadas || 0) + ', reconstruidas ' + (statsTemp.ccReconstruidas || 0) + ', alarmas ' + (statsTemp.ccAlarmas || 0) +
        ', revertidas ' + (statsTemp.ccRevertidos || 0) + ', incompletas ' + (statsTemp.ccIncompletos || 0) + '.');
    } else {
      est.parcial = { temp: temporadaPropia, idx: idx, n: claves.length, stats: statsTemp };
      Logger.log(etq + ' Temporada ' + temporadaPropia + ': corte por tiempo tras ' + idx + ' de ' + claves.length + ' clave(s); la tanda siguiente retoma en la clave ' + (idx + 1) + '.');
    }
    props.setProperty('CORRGUERRA_ESTADO', JSON.stringify(est));
  }

  if (cortado) {
    _logProgresoPaso_('Corregir Guerra<-RoyaleAPI', 'Correcciones de guerra aplicadas', previas, estaTanda, total, 'clave(s) jugador-semana');
    return false;
  }
}

/** Paso 3 de CORRGUERRA: repinta la hoja Control. Si falla lo dice y sigue (lo corregido ya está guardado). */
function _cgwPasoCorrGuerraControl_() {
  try { updateControlSheet(); } catch (e1) {
    Logger.log('[Corregir Guerra<-RoyaleAPI] Corrección aplicada pero no se pudo repintar la hoja Control: ' + e1.message);
  }
}

/** Paso 4 de CORRGUERRA: repinta la hoja Control_2. Si falla lo dice y sigue (lo corregido ya está guardado). */
function _cgwPasoCorrGuerraControl2_() {
  try { actualizarControl2(); } catch (e2) {
    Logger.log('[Corregir Guerra<-RoyaleAPI] Corrección aplicada pero no se pudo repintar la hoja Control_2: ' + e2.message);
  }
}

/** Resumen final de CORRGUERRA (el mismo que escribía la versión de una sola ejecución), a partir del estado guardado entre tandas. */
function _cgwResumenCorrGuerra_(props) {
  var est = null;
  try { est = JSON.parse(props.getProperty('CORRGUERRA_ESTADO') || 'null'); } catch (e) { est = null; }
  if (!est) { Logger.log('[Corregir Guerra<-RoyaleAPI] TODAS LAS TEMPORADAS: sin resumen (no quedó estado guardado).'); return; }
  var s = est.st || {};
  Logger.log('[Corregir Guerra<-RoyaleAPI] TODAS LAS TEMPORADAS: ' + est.temporadas + ' temporada(s), ' + (s.claves || 0) + ' clave(s) procesada(s) en total. Ajustadas: ' + (s.corregidas || 0) +
    '. Sin clan (no se crearon filas): ' + (s.sinClan || 0) + '. Reconstruidas desde cero: ' + (s.reconstruidas || 0) + (s.reconstruidasClanTerminado ? ' (' + s.reconstruidasClanTerminado + ' con el domingo sin fame del clan terminado)' : '') +
    '. Con ClanTag: aplicadas ' + (s.ccAplicadas || 0) + ', reconstruidas ' + (s.ccReconstruidas || 0) + ', alarmas ' + (s.ccAlarmas || 0) + ', revertidas ' + (s.ccRevertidos || 0) +
    ', incompletas ' + (s.ccIncompletos || 0) + '.');
}

// ----- Reparto, reconstrucción y cobertura -----

/**
 * _repartirSemanaConjunto_(filas, offsetsExistentes, valores) [→ Contexto_Base_Web.md §PF122]
 * Reemplaza el reparto por campos (barcos, piso, ataques, fame) y el «sobrante». Recibe las tres cifras a la vez
 * (valores.ataquesSemana, valores.fame y valores.barcos; barcos null = «sin dato», se conserva el actual) y busca para
 * cada fila existente (jueves a domingo) UN estado de la tabla de _fameCatalogoDia_() tal que la suma de la semana cuadre.
 * Entre las soluciones elige la que cambia menos dias (un dia que ya encaja se deja igual) y, a igual numero de dias,
 * la que se mueve menos y prefiere cambiar los dias mas recientes. Si NINGUNA combinacion cuadra NO TOCA nada y devuelve
 * { ok: false, motivo }. Escribe AtaquesHoy (diario), Barcos y Fame (acumulados) y AtaquesSemana (acumulado) en cada fila.
 * Busqueda por mitades (maximo 77 x 77 combinaciones por mitad), sin recorrer toda la semana.
 * CurrentRiverRace (§PF139, 21-oct-2026): si el modulo 56 tiene los ataques y la fame de un dia, ese dia SOLO puede tomar un estado de la tabla con
 * esas cifras (lo que falta, como los barcos o la fame de un dia sin dato, lo sigue decidiendo el reparto). Si con esas restricciones ninguna
 * combinacion suma los totales, se AVISA en el registro y se hace el reparto de siempre, sin restricciones. El resultado trae crr:
 * 'aplicado', 'conflicto' o 'sin datos'. valores.sinCurrentRiverRace = true apaga todo esto.
 * RANGOS Y MERMA (§PF301, 30-oct-2026): ANTES de encajar con la tabla se aplican los rangos de los JSON (_repartoRangosCrr_): lo que el JSON ya mostró es piso,
 * los ataques perdidos bajan el máximo semanal (con merma no se llega a 16 ni se aspira al tope de fame y barcos) y cada día solo admite estados de la tabla dentro
 * de su rango. Si con los JSON limpios (todos utilizables) los totales de RoyaleAPI no caben, NO se escribe nada (ok:false, crr:'conflicto') y el motivo va a revisión
 * manual; si la serie tiene un JSON descartado o una métrica incoherente, se avisa y se sigue con el reparto de siempre. El resultado trae crr: 'rangos', 'aplicado', 'conflicto' o 'sin datos'.
 * VARIOS CLANES (§PF302, 30-oct-2026): los rangos de un clan ya vienen sumados con lo que los JSON de los otros clanes del jugador muestran (topes de 16 ataques, 16 barcos y 3600 medallas
 * por semana entre todos los clanes). Si los JSON sumados ya rompen un tope, devuelve ok:false, crr:'conflicto' y conflictoTopes:true: no se escribe y va a revisión manual (criterio 11).
 * FÓRMULA DE ATAQUES (§PF160 criterios 2 y 9; §PF488): el acumulado al inicio de un día es AtaquesSemana − AtaquesHoy de la fila de ese día, así que el acumulado de ataques
 * al cierre de cada día es ese valor en la fila del día siguiente (_repartoAcumuladoPorFormula_). Se prueba primero con esa restricción (junto con los rangos o las cifras de
 * CurrentRiverRace); si con ella ninguna combinación cuadra, se reparte como siempre y se avisa en el registro. valores.sinFormulaAtaques = true la apaga. El resultado trae
 * formula: 'aplicada', 'sin solucion' o 'sin datos'.
 * CLAN TERMINADO (§PF493, 15-nov-2026): si los currentriverrace de Drive prueban que el clan de la serie ya había cruzado la meta antes del domingo (_repartoClanCruzoDomingo_),
 * el DOMINGO admite además los estados de _fameEstadosSinMedallasDomingo_() (g ataques de 1 a 4, sin medallas); jueves, viernes y sábado siguen con la tabla y reparten lo que resta
 * (ataques − g). Sin esa prueba no cambia nada. valores.sinClanTerminado = true lo apaga. El resultado trae domingoSinMedallas: g (0 si el domingo quedó con un estado de la tabla).
 */
function _repartirSemanaConjunto_(filas, offsetsExistentes, valores) {
  var offs = Object.keys(offsetsExistentes).map(Number).sort(function (a, b) { return a - b; });
  var k = offs.length;
  if (!k) return { ok: false, huboCambio: false, motivo: 'no hay filas de guerra para repartir' };

  var A = Number(valores.ataquesSemana);
  var F = Number(valores.fame);
  if (!isFinite(A) || A % 1 !== 0 || A < 0 || !isFinite(F) || F < 0) {
    return { ok: false, huboCambio: false, motivo: 'ataques o fame de la semana no son validos (' + valores.ataquesSemana + ', ' + valores.fame + ')' };
  }

  // Estado actual de cada fila como dia (ataques del dia; barcos y fame por diferencia de acumulados).
  var cur = [];
  var cbPrev = 0, cfPrev = 0, maxB = 0;
  for (var i = 0; i < k; i++) {
    var fila = filas[offsetsExistentes[offs[i]]];
    var cb = Number(fila[GC.BARCOS - 1]) || 0;
    var cf = Number(fila[GC.FAME - 1]) || 0;
    cur.push({ h: Number(fila[GC.ATAQUES_HOY - 1]) || 0, j: cb - cbPrev, k: cf - cfPrev });
    cbPrev = cb; cfPrev = cf;
    if (cb > maxB) maxB = cb;
  }
  var B = (valores.barcos === null || valores.barcos === undefined) ? maxB : Number(valores.barcos);
  if (!isFinite(B) || B % 1 !== 0 || B < 0) {
    return { ok: false, huboCambio: false, motivo: 'barcos de la semana no son validos (' + valores.barcos + ')' };
  }

  var catalogo = _fameCatalogoDia_();
  // Clan que ya cruzó la meta (§PF493): su domingo no da fame, así que además de la tabla admite g ataques sin medallas.
  var catalogoDomingo = _repartoClanCruzoDomingo_(filas, offsetsExistentes, offs, valores) ? catalogo.concat(_fameEstadosSinMedallasDomingo_()) : catalogo;
  function catalogoDeDia(d) { return offs[d] === 3 ? catalogoDomingo : catalogo; }
  function costo(dia, s) {
    var c = cur[dia];
    if (c.h === s.h && c.j === s.j && c.k === s.k) return 0;
    return 1000000 + (3 - offs[dia]) * 10000 + Math.abs(c.h - s.h) * 100 + Math.abs(c.j - s.j) * 100 + Math.abs(c.k - s.k);
  }
  function grupo(indices, cats) {
    var mapa = { '0,0,0': { a: 0, b: 0, f: 0, c: 0, p: [] } };
    for (var x = 0; x < indices.length; x++) {
      var j = indices[x];
      var nuevo = {};
      var claves = Object.keys(mapa);
      var catJ = cats[j];
      for (var q = 0; q < claves.length; q++) {
        var m = mapa[claves[q]];
        for (var t = 0; t < catJ.length; t++) {
          var s = catJ[t];
          var na = m.a + s.h, nb = m.b + s.j, nf = m.f + s.k;
          if (na > A || nb > B || nf > F) continue;
          var c = m.c + costo(j, s);
          var kk = na + ',' + nb + ',' + nf;
          if (!nuevo[kk] || c < nuevo[kk].c) nuevo[kk] = { a: na, b: nb, f: nf, c: c, p: m.p.concat([s]) };
        }
      }
      mapa = nuevo;
    }
    return mapa;
  }

  var h = Math.floor(k / 2);
  var izqIdx = [], derIdx = [];
  for (var u = 0; u < k; u++) { if (u < h) izqIdx.push(u); else derIdx.push(u); }
  function resolver(cats) {
    var izq = grupo(izqIdx, cats);
    var der = grupo(derIdx, cats);
    var mej = null;
    var clavesIzq = Object.keys(izq);
    for (var w = 0; w < clavesIzq.length; w++) {
      var li = izq[clavesIzq[w]];
      var rd = der[(A - li.a) + ',' + (B - li.b) + ',' + (F - li.f)];
      if (!rd) continue;
      var total = li.c + rd.c;
      if (mej === null || total < mej.c) mej = { c: total, p: li.p.concat(rd.p) };
    }
    return mej;
  }

  // Rangos de CurrentRiverRace (§PF301): primero lo que dicen los JSON (piso, merma y máximo semanal), después la tabla.
  function resolverConAcumulado(cats, acum) {
    function dentro(j, a, b2, f2) {
      var x = acum[j];
      if (!x) return true;
      if (x.a && (a < x.a[0] || a > x.a[1])) return false;
      if (x.b && (b2 < x.b[0] || b2 > x.b[1])) return false;
      if (x.f && (f2 < x.f[0] || f2 > x.f[1])) return false;
      return true;
    }
    // Izquierda: como grupo(), pero cada día debe dejar el acumulado dentro de su rango (la izquierda arranca en 0).
    var izq = { '0,0,0': { a: 0, b: 0, f: 0, c: 0, p: [] } };
    for (var x1 = 0; x1 < izqIdx.length; x1++) {
      var j1 = izqIdx[x1], nuevoI = {}, clavesI = Object.keys(izq);
      for (var q1 = 0; q1 < clavesI.length; q1++) {
        var m1 = izq[clavesI[q1]];
        for (var t1 = 0; t1 < cats[j1].length; t1++) {
          var s1 = cats[j1][t1], na1 = m1.a + s1.h, nb1 = m1.b + s1.j, nf1 = m1.f + s1.k;
          if (na1 > A || nb1 > B || nf1 > F || !dentro(j1, na1, nb1, nf1)) continue;
          var c1 = m1.c + costo(j1, s1), k1 = na1 + ',' + nb1 + ',' + nf1;
          if (!nuevoI[k1] || c1 < nuevoI[k1].c) nuevoI[k1] = { a: na1, b: nb1, f: nf1, c: c1, p: m1.p.concat([s1]) };
        }
      }
      izq = nuevoI;
    }
    // Derecha: se guardan TODAS las combinaciones con sus acumulados parciales (la derecha no sabe lo que sumó la izquierda hasta que se unen).
    var lista = [{ a: 0, b: 0, f: 0, c: 0, p: [], pre: [] }];
    for (var x2 = 0; x2 < derIdx.length; x2++) {
      var j2 = derIdx[x2], nuevaD = [];
      for (var q2 = 0; q2 < lista.length; q2++) {
        var m2 = lista[q2];
        for (var t2 = 0; t2 < cats[j2].length; t2++) {
          var s2 = cats[j2][t2], na2 = m2.a + s2.h, nb2 = m2.b + s2.j, nf2 = m2.f + s2.k;
          if (na2 > A || nb2 > B || nf2 > F) continue;
          nuevaD.push({ a: na2, b: nb2, f: nf2, c: m2.c + costo(j2, s2), p: m2.p.concat([s2]), pre: m2.pre.concat([[na2, nb2, nf2]]) });
        }
      }
      lista = nuevaD;
    }
    var der = {};
    lista.forEach(function (e) { var kd = e.a + ',' + e.b + ',' + e.f; (der[kd] = der[kd] || []).push(e); });
    var mej = null, clavesIzq2 = Object.keys(izq);
    for (var w = 0; w < clavesIzq2.length; w++) {
      var li = izq[clavesIzq2[w]];
      var cand = der[(A - li.a) + ',' + (B - li.b) + ',' + (F - li.f)];
      if (!cand) continue;
      for (var e2 = 0; e2 < cand.length; e2++) {
        var rd = cand[e2], bien = true;
        for (var u2 = 0; u2 < derIdx.length && bien; u2++) bien = dentro(derIdx[u2], li.a + rd.pre[u2][0], li.b + rd.pre[u2][1], li.f + rd.pre[u2][2]);
        if (!bien) continue;
        var total = li.c + rd.c;
        if (mej === null || total < mej.c) mej = { c: total, p: li.p.concat(rd.p) };
      }
    }
    return mej;
  }

  var catsLlenos = [];
  for (var v = 0; v < k; v++) catsLlenos.push(catalogoDeDia(v));
  var mejor = null;
  var estadoCrr = 'sin datos';
  // Fórmula de ataques (§PF160 criterios 2 y 9): acumulado exacto al cierre de cada día con fila siguiente consecutiva. Se lee ANTES de escribir nada.
  var acumF = (valores.sinFormulaAtaques === true) ? null : _repartoAcumuladoPorFormula_(filas, offsetsExistentes, offs, A);
  var estadoFormula = acumF ? 'sin solucion' : 'sin datos';
  function mezclarFormula(acum) {
    var out = [];
    for (var jf = 0; jf < k; jf++) {
      var xf = (acum && acum[jf]) ? acum[jf] : null;
      var yf = acumF[jf];
      if (!yf) { out.push(xf); continue; }
      var rf = { a: yf.a };
      if (xf) {
        if (xf.b) rf.b = xf.b;
        if (xf.f) rf.f = xf.f;
        if (xf.a) rf.a = [Math.max(xf.a[0], yf.a[0]), Math.min(xf.a[1], yf.a[1])];
      }
      out.push(rf);
    }
    return out;
  }
  var rng = _repartoRangosCrr_(filas, offsetsExistentes, offs, valores);
  if (rng && rng.conflictoTopes) {
    // §PF302: los JSON de los clanes del jugador, sumados, ya rompen un tope semanal (criterio 11): no se escribe nada y va a revisión manual.
    return { ok: false, huboCambio: false, crr: 'conflicto', conflictoTopes: true, motivo: 'los JSON de CurrentRiverRace de los clanes del jugador, sumados, rompen un tope semanal (' + rng.etiqueta + ': ' + rng.conflictoTopes + '); no se escribe y queda para revision manual' };
  }
  if (rng) {
    var catsRng = [];
    for (var d0 = 0; d0 < k; d0++) {
      var dr = rng.dias[d0];
      catsRng.push(catalogoDeDia(d0).filter(function (s3) {
        return (dr.h === null || (s3.h >= dr.h[0] && s3.h <= dr.h[1])) &&
               (dr.j === null || (s3.j >= dr.j[0] && s3.j <= dr.j[1])) &&
               (dr.k === null || (s3.k >= dr.k[0] && s3.k <= dr.k[1]));
      }));
    }
    if (acumF) {
      mejor = resolverConAcumulado(catsRng, mezclarFormula(rng.acum));
      if (mejor !== null) estadoFormula = 'aplicada';
    }
    if (mejor === null) mejor = resolverConAcumulado(catsRng, rng.acum);
    if (mejor !== null) {
      estadoCrr = 'rangos';
    } else {
      estadoCrr = 'conflicto';
      var ult = rng.acum[k - 1] || null;
      var rango = function (c) { return !c ? '?' : (c[0] + ' a ' + (c[1] === Infinity ? 'sin tope' : c[1])); };
      var detalleRng = rng.etiqueta + ': ataques ' + rango(ult && ult.a) + ', barcos ' + rango(ult && ult.b) + ', fame ' + rango(ult && ult.f) + ' al cierre del ultimo dia' +
        ' (totales a repartir: ataques=' + A + ', barcos=' + B + ', fame=' + F + ')';
      if (rng.estricto) {
        var detalleDias = _diagnosticoRangosPorDia_(rng, catsRng, offs, A, B, F);
        return { ok: false, huboCambio: false, crr: 'conflicto', motivo: 'ninguna combinacion dia por dia cabe en lo que muestran los JSON de CurrentRiverRace (piso, merma y maximo semanal; ' + detalleRng + '; por dia: ' + detalleDias + '); no se escribe y queda para revision manual' };
      }
      Logger.log('[Reparto conjunto] AVISO rangos de CurrentRiverRace (la serie tiene un JSON descartado o una metrica incoherente) ' + detalleRng + '. Se reparte como siempre, sin usarlos.');
    }
  }

  // CurrentRiverRace como restriccion (§PF139): cada dia con dato solo admite estados de la tabla con esos ataques y esa fame.
  var crr = (mejor === null) ? _repartoRestriccionesCrr_(filas, offsetsExistentes, offs, A, F, valores) : null;
  if (crr) {
    var catsCrr = [];
    for (var d = 0; d < k; d++) {
      var rest = crr.dias[d];
      catsCrr.push(catalogoDeDia(d).filter(function (s2) {
        return (rest.h === null || s2.h === rest.h) && (rest.k === null || s2.k === rest.k);
      }));
    }
    if (acumF) {
      mejor = resolverConAcumulado(catsCrr, acumF);
      if (mejor !== null) estadoFormula = 'aplicada';
    }
    if (mejor === null) mejor = resolver(catsCrr);
    if (mejor !== null) {
      estadoCrr = 'aplicado';
    } else {
      estadoCrr = 'conflicto';
      Logger.log('[Reparto conjunto] AVISO CurrentRiverRace ' + crr.etiqueta + ': ataques ' + crr.dias.map(function (x) { return x.h === null ? '?' : x.h; }).join('|') +
        ', fame ' + crr.dias.map(function (x) { return x.k === null ? '?' : x.k; }).join('|') + ' no cuadran con los totales (ataques=' + A + ', barcos=' + B +
        ', fame=' + F + '). Se reparte como siempre, sin usarlos.');
    }
  }
  if (mejor === null && acumF) {
    mejor = resolverConAcumulado(catsLlenos, acumF);
    if (mejor !== null) estadoFormula = 'aplicada';
  }
  if (mejor === null) mejor = resolver(catsLlenos);
  if (mejor === null) {
    return { ok: false, huboCambio: false, crr: estadoCrr, motivo: 'ninguna combinacion de la tabla suma ataques=' + A + ', barcos=' + B + ', fame=' + F + ' en ' + k + ' dia(s)' };
  }

  var huboCambio = false;
  var an = 0, bn = 0, fn = 0;
  for (var z = 0; z < k; z++) {
    var fila2 = filas[offsetsExistentes[offs[z]]];
    an += mejor.p[z].h; bn += mejor.p[z].j; fn += mejor.p[z].k;
    if ((Number(fila2[GC.ATAQUES_HOY - 1]) || 0) !== mejor.p[z].h) huboCambio = true;
    if ((Number(fila2[GC.ATAQUES_SEM - 1]) || 0) !== an) huboCambio = true;
    if ((Number(fila2[GC.BARCOS - 1]) || 0) !== bn) huboCambio = true;
    if ((Number(fila2[GC.FAME - 1]) || 0) !== fn) huboCambio = true;
    fila2[GC.ATAQUES_HOY - 1] = mejor.p[z].h;
    fila2[GC.ATAQUES_SEM - 1] = an;
    fila2[GC.BARCOS - 1] = bn;
    fila2[GC.FAME - 1] = fn;
  }
  if (estadoFormula === 'sin solucion') {
    Logger.log('[Reparto conjunto] AVISO fórmula de ataques (AtaquesSemana − AtaquesHoy de la fila siguiente): ninguna combinación la cumple con los totales (ataques=' + A + ', barcos=' + B +
      ', fame=' + F + '). Se repartió como siempre, sin usarla.');
  }
  var gDomingo = 0;   // §PF493: ningún estado de la tabla tiene ataques con fame 0, así que k = 0 con h > 0 solo puede ser un domingo sin medallas
  for (var zg = 0; zg < k; zg++) { if (offs[zg] === 3 && mejor.p[zg].h > 0 && mejor.p[zg].k === 0) gDomingo = mejor.p[zg].h; }
  if (gDomingo > 0) {
    Logger.log('[Reparto conjunto] Clan terminado (§PF493): el domingo queda con ' + gDomingo + ' ataque(s) sin medallas, porque los JSON prueban que el clan ya había cruzado la meta (ataques=' + A + ', barcos=' + B +
      ', fame=' + F + ').');
  }
  return { ok: true, huboCambio: huboCambio, crr: estadoCrr, formula: estadoFormula, domingoSinMedallas: gDomingo };
}

/**
 * _repartoClanCruzoDomingo_(filas, offsetsExistentes, offs, valores) [→ Contexto_Base_Web.md §PF493]
 * true solo si la serie tiene la fila del domingo (offs incluye 3) y los currentriverrace de Drive prueban que el clan de la serie ya había cruzado la meta antes del domingo
 * (_crrDomingoSinFame_, módulo 56; la misma lectura que ya hacen los rangos, así que no añade lecturas de Drive). La temporada, la semana y el clan salen de valores (temporada, semana,
 * clanTag) o de la primera fila (Clan_Tag; si falta, el tag del clan Terna por su nombre, _rsTagDeClanNombre_). Sin captura que lo pruebe, sin clan, sin el módulo 56 o con un error de
 * lectura devuelve false: no se relaja nada. valores.sinClanTerminado === true lo apaga. No escribe nada.
 */
function _repartoClanCruzoDomingo_(filas, offsetsExistentes, offs, valores) {
  if (valores.sinClanTerminado === true || typeof _crrDomingoSinFame_ !== 'function') return false;
  if (offs.indexOf(3) < 0) return false;
  try {
    var f0 = filas[offsetsExistentes[offs[0]]];
    var num = function (v) { var t = String(v === undefined || v === null ? '' : v).trim(); return t === '' ? NaN : Number(t); };
    var temp = num(valores.temporada !== undefined ? valores.temporada : f0[GC.TEMPORADA - 1]);
    var sem = num(valores.semana !== undefined ? valores.semana : f0[GC.SEMANA - 1]);
    if (!(temp > 0) || !(sem > 0)) return false;
    var tagClan = _blgNormalizarTag_(valores.clanTag !== undefined ? valores.clanTag : f0[GC.CLAN_TAG - 1]);
    if (!tagClan && typeof _rsTagDeClanNombre_ === 'function') tagClan = _blgNormalizarTag_(_rsTagDeClanNombre_(String(f0[GC.CLAN - 1] || '').trim()));
    if (!tagClan) return false;
    return _crrDomingoSinFame_(temp, sem, tagClan) === true;
  } catch (e) {
    Logger.log('[Reparto conjunto] No se pudo comprobar si el clan ya había cruzado la meta: ' + e.message + '. Se reparte sin esa regla.');
    return false;
  }
}

/**
 * _repartoAcumuladoPorFormula_(filas, offsetsExistentes, offs, A) [→ Contexto_Base_Web.md §PF160 criterios 2 y 9; §PF488]
 * Ataques acumulados al cierre de cada día según la fórmula de la usuaria: el acumulado al INICIO de un día es AtaquesSemana − AtaquesHoy de una fila de ese día, así que el
 * acumulado al cierre del día d es ese valor en la fila del día d+1. Solo se usa entre días consecutivos y si la serie arranca el jueves (offs[0] === 0): si falta una fila no se
 * deduce nada de la que sigue (el acumulado de esa fila incluiría ataques de un día que no está). No depende de la hora de la captura (criterio 2), así que sirve aunque
 * AtaquesHoy y AtaquesSemana del último día estén atrasados; si los valores son incoherentes (celdas vacías, no enteros, mayores que A o que bajan de un día al siguiente) no se usa nada.
 * SOLO SE CONFÍA EN FILAS DE CAPTURA ORIGINAL (Origen vacío u «Original»; §PF488 punto 8, 15-nov-2026): en una fila «Corregido» o «Reconstruido» el AtaquesHoy lo escribió una
 * corrección y el AtaquesSemana no siempre se movió con él (en las 10 series donde la fórmula cambiaba el reparto, la fila usada era así y el resultado contradecía la fame del día),
 * de modo que AtaquesSemana − AtaquesHoy ya no es un acumulado real. Para ese día no se deduce nada.
 * Devuelve un arreglo con una entrada por posición de offs ({ a: [v, v] } o null = sin dato), o null si no hay ningún dato. No escribe nada.
 */
function _repartoAcumuladoPorFormula_(filas, offsetsExistentes, offs, A) {
  var k = offs.length;
  if (k < 2 || offs[0] !== 0) return null;
  function celda(fila, col) {
    var t = String(fila[col - 1] === undefined || fila[col - 1] === null ? '' : fila[col - 1]).trim();
    return t === '' ? NaN : Number(t);
  }
  var acum = [], hay = false, previo = 0;
  for (var i = 0; i < k; i++) {
    var v = null;
    if (i < k - 1 && offs[i + 1] === offs[i] + 1) {
      var sig = filas[offsetsExistentes[offs[i + 1]]];
      var org = String(sig[GC.ORIGEN - 1] === undefined || sig[GC.ORIGEN - 1] === null ? '' : sig[GC.ORIGEN - 1]).trim().toLowerCase();
      if (org === '' || org === 'original') {
        var inicio = celda(sig, GC.ATAQUES_SEM) - celda(sig, GC.ATAQUES_HOY);
        if (!isFinite(inicio) || inicio % 1 !== 0 || inicio < previo || inicio > A) return null;
        v = inicio; previo = inicio; hay = true;
      }
    }
    acum.push(v === null ? null : { a: [v, v] });
  }
  return hay ? acum : null;
}

/**
 * _diagnosticoRangosPorDia_(rng, catsRng, offs, A, B, F) [→ Contexto_Base_Web.md §PF488 punto 10]
 * Solo texto, para el motivo del conflicto de rangos de CurrentRiverRace de _repartirSemanaConjunto_: dice el acumulado permitido al cierre de cada día y el primer
 * día en que ninguna combinación de la tabla cabe en esos rangos (con A, B y F como tope). No escribe nada ni cambia qué series se resuelven.
 */
function _diagnosticoRangosPorDia_(rng, catsRng, offs, A, B, F) {
  try {
    var letras = ['J', 'V', 'S', 'D'];
    function rg(c) { return !c ? '?' : (c[0] + '-' + (c[1] === Infinity ? 'sin tope' : c[1])); }
    var partes = [], alcance = { '0,0,0': true }, primerFallo = '';
    for (var d = 0; d < offs.length; d++) {
      var x = rng.acum[d], etiq = letras[offs[d]] || ('d' + offs[d]);
      partes.push(etiq + ' ataques ' + rg(x && x.a) + ', barcos ' + rg(x && x.b) + ', fame ' + rg(x && x.f));
      if (primerFallo) continue;
      var nuevo = {}, hay = false, claves = Object.keys(alcance);
      for (var q = 0; q < claves.length; q++) {
        var pr = claves[q].split(',');
        for (var t = 0; t < catsRng[d].length; t++) {
          var s = catsRng[d][t], na = Number(pr[0]) + s.h, nb = Number(pr[1]) + s.j, nf = Number(pr[2]) + s.k;
          if (na > A || nb > B || nf > F) continue;
          if (x && ((x.a && (na < x.a[0] || na > x.a[1])) || (x.b && (nb < x.b[0] || nb > x.b[1])) || (x.f && (nf < x.f[0] || nf > x.f[1])))) continue;
          nuevo[na + ',' + nb + ',' + nf] = true; hay = true;
        }
      }
      if (!hay) primerFallo = etiq;
      alcance = nuevo;
    }
    var cola = primerFallo ? 'primer dia sin combinacion: ' + primerFallo :
      (alcance[A + ',' + B + ',' + F] ? 'cada dia tiene combinacion y los totales son alcanzables (el conflicto viene de otra parte)' : 'cada dia tiene combinacion, pero ninguna suma exactamente los totales');
    return partes.join('; ') + '; ' + cola;
  } catch (e) {
    return 'no se pudo calcular el detalle por dia (' + e.message + ')';
  }
}

/**
 * _repartoRestriccionesCrr_(filas, offsetsExistentes, offs, A, F, valores) [→ Contexto_Base_Web.md §PF139]
 * Pide al modulo 56 los ataques y la fame por dia de CurrentRiverRace del jugador de estas filas. Temporada propia, semana y tag salen de
 * la primera fila (valores.temporada, valores.semana y valores.tag, si vienen, los reemplazan). Devuelve { etiqueta, dias: [{ h, k }] } (antes n, f; §PF440) con una
 * entrada por cada posicion de offs (null = sin dato en CurrentRiverRace), o null si no hay capturas, si estas son incoherentes, si no se pudo
 * leer Drive o si valores.sinCurrentRiverRace es true. No escribe nada.
 */
function _repartoRestriccionesCrr_(filas, offsetsExistentes, offs, A, F, valores) {
  if (valores.sinCurrentRiverRace === true || typeof _crrDiasDeJugador_ !== 'function') return null;
  try {
    var f0 = filas[offsetsExistentes[offs[0]]];
    function num(v) { var t = String(v === undefined || v === null ? '' : v).trim(); return t === '' ? NaN : Number(t); }
    var temp = num(valores.temporada !== undefined ? valores.temporada : f0[GC.TEMPORADA - 1]);
    var sem = num(valores.semana !== undefined ? valores.semana : f0[GC.SEMANA - 1]);
    var tag = _blgNormalizarTag_(valores.tag !== undefined ? valores.tag : f0[GC.TAG - 1]);
    if (!(temp > 0) || !(sem > 0) || !tag) return null;
    var etiqueta = 'T' + temp + ' S' + sem + ' ' + tag;
    var r = _crrDiasDeJugador_(temp, sem, tag, A, F);
    if (!r || !r.hayCapturas) return null;
    if (r.notas && r.notas.length) {
      Logger.log('[Reparto conjunto] CurrentRiverRace ' + etiqueta + ': capturas incoherentes (' + r.notas.join('; ') + '). No se usa; se reparte como siempre.');
      return null;
    }
    var fd = _crrFameDia_(r.fameAcum);
    var dias = [], hay = false;
    for (var i = 0; i < offs.length; i++) {
      var o = offs[i];
      var h = (r.ataques[o] === undefined) ? null : r.ataques[o];
      var k = (fd[o] === undefined) ? null : fd[o];
      dias.push({ h: h, k: k });
      if (h !== null || k !== null) hay = true;
    }
    return hay ? { etiqueta: etiqueta, dias: dias } : null;
  } catch (e) {
    Logger.log('[Reparto conjunto] No se pudo leer CurrentRiverRace: ' + e.message + '. Se reparte como siempre.');
    return null;
  }
}

/**
 * _repartoRangosCrr_(filas, offsetsExistentes, offs, valores) [→ Contexto_Base_Web.md §PF301]
 * Los rangos que dejan los JSON de CurrentRiverRace (59_Verificar_CRR_vs_Backup.gs, _vcrrRangosJugadorClan_) como restricción del reparto, ANTES de
 * encajar con la tabla de fame: para cada día, cuántos ataques, barcos y fame puede haber hecho ese día (aumento del día) y, mientras los días
 * sean consecutivos desde el jueves, entre qué valores puede estar el acumulado al cierre del día. El acumulado ya lleva la MERMA (los ataques que
 * se perdieron y lo que eso baja el tope de barcos y fame) y por eso el máximo del domingo es el máximo semanal: con ataques perdidos no se puede
 * llegar a 16. Cada métrica solo se usa si sus capturas son coherentes (serie.validos). Se calcula por clan (las filas son de un clan).
 * VARIOS CLANES (§PF302, 30-oct-2026): si el jugador tiene JSON en más de un clan esa semana, los topes valen para el jugador y no para cada clan; por eso los rangos
 * de este clan se ajustan con lo que los JSON de los OTROS clanes ya muestran (59_Verificar_CRR_vs_Backup.gs, _vcrrRangosAjustadosJugadorClan_): su máximo semanal
 * no pasa de 16 ataques, 16 barcos ni 3600 medallas menos el piso de los otros clanes. Si los JSON sumados ya rompen un tope, devuelve conflictoTopes (texto).
 * Devuelve null si no hay rangos (sin JSON, sin clan en las filas o valores.sinCurrentRiverRace),
 * o { etiqueta, estricto, dias: [{ h, j, k }] (antes n, b, f; §PF440), acum: [{ a, b, f } | null], estado, multiclan, conflictoTopes } con cada cota como [mínimo, máximo] o null si no hay dato.
 * estricto = true solo si todos los JSON de la serie son utilizables: ahí un total de RoyaleAPI que no cabe es un caso para revisión manual, no se
 * encaja a la fuerza ni se sigue sin los JSON. No escribe nada.
 */
function _repartoRangosCrr_(filas, offsetsExistentes, offs, valores) {
  if (valores.sinCurrentRiverRace === true || typeof _vcrrRangosJugadorClan_ !== 'function') return null;
  try {
    var f0 = filas[offsetsExistentes[offs[0]]];
    function num(v) { var t = String(v === undefined || v === null ? '' : v).trim(); return t === '' ? NaN : Number(t); }
    var temp = num(valores.temporada !== undefined ? valores.temporada : f0[GC.TEMPORADA - 1]);
    var sem = num(valores.semana !== undefined ? valores.semana : f0[GC.SEMANA - 1]);
    var tag = _blgNormalizarTag_(valores.tag !== undefined ? valores.tag : f0[GC.TAG - 1]);
    var clan = String(f0[GC.CLAN - 1] === undefined || f0[GC.CLAN - 1] === null ? '' : f0[GC.CLAN - 1]).trim();
    if (!(temp > 0) || !(sem > 0) || !tag || !clan) return null;
    var aj = (typeof _vcrrRangosAjustadosJugadorClan_ === 'function') ? _vcrrRangosAjustadosJugadorClan_(temp, sem, tag, clan) : null;
    if (!aj || !aj.serie || !aj.validos) return null;
    var serie = aj.serie;
    var etiqueta = 'T' + temp + ' S' + sem + ' ' + tag + ' ' + clan + (aj.multiclan ? ' (con sus otros clanes)' : '');
    var estrictoSerie = serie.validos.length === 3 && (serie.estado === 'ok' || serie.estado === 'multiclan');
    // Varios clanes: si los JSON sumados rompen un tope semanal no hay nada que repartir con ellos; se devuelve el motivo y quien reparte lo manda a revisión manual.
    if (aj.conflicto) return { etiqueta: etiqueta, estricto: true, dias: [], acum: [], estado: serie.estado, multiclan: true, conflictoTopes: aj.conflicto };
    var r = aj.r, hayA = aj.validos.indexOf('A') >= 0, hayB = aj.validos.indexOf('B') >= 0, hayF = aj.validos.indexOf('F') >= 0;
    var dias = [], acum = [], contiguo = true;
    for (var i = 0; i < offs.length; i++) {
      var o = offs[i];
      if (!(o >= 0 && o <= 3)) return null;
      if (o !== i) contiguo = false;   // con un día sin fila el acumulado de las filas que hay no es el de la semana: solo valen los rangos del día
      dias.push({ h: hayA ? [r.A.il[o], r.A.ih[o]] : null, j: hayB ? [r.B.il[o], r.B.ih[o]] : null, k: hayF ? [r.F.il[o], r.F.ih[o]] : null });
      acum.push(contiguo ? { a: hayA ? [r.A.lo[o], r.A.hi[o]] : null, b: hayB ? [r.B.lo[o], r.B.hi[o]] : null, f: hayF ? [r.F.lo[o], r.F.hi[o]] : null } : null);
    }
    return { etiqueta: etiqueta, estricto: estrictoSerie, dias: dias, acum: acum, estado: serie.estado, multiclan: aj.multiclan, conflictoTopes: '' };
  } catch (e) {
    Logger.log('[Reparto conjunto] No se pudieron leer los rangos de CurrentRiverRace: ' + e.message + '. Se reparte como siempre.');
    return null;
  }
}

// CORREGIR GUERRA/BACKUP_GUERRA.CSV DESDE CONTROL_2 (MANUAL, UNA SOLA VEZ) [→ Contexto_Base_Web.md §18B113]
/**
 * _corregirCampoDiarioConDistribucion(dataRows, offsetsExistentes, campoIdx1based, nuevoTotal, maxDiario) [→ Contexto_Base_Web.md §18B114]
 */
function _corregirCampoDiarioConDistribucion(dataRows, offsetsExistentes, campoIdx1based, nuevoTotal, maxDiario, pisoPorOffset) {
  pisoPorOffset = pisoPorOffset || {};
  var offsets = Object.keys(offsetsExistentes).map(Number);
  if (!offsets.length) return false;

  // PASO 0 (FIX 20-ago-2026, idempotencia): normaliza primero cada día YA [→ Contexto_Base_Web.md §18B115]
  var huboCambio = false;
  for (var j = 0; j < offsets.length; j++) {
    var offJ = offsets[j];
    var rowIdxJ = offsetsExistentes[offJ];
    var pisoJ = Math.max(0, Math.min(maxDiario, pisoPorOffset[offJ] || 0));
    var valJ = Number(dataRows[rowIdxJ][campoIdx1based - 1]) || 0;
    var clampJ = Math.max(pisoJ, Math.min(maxDiario, valJ));
    if (clampJ !== valJ) {
      dataRows[rowIdxJ][campoIdx1based - 1] = clampJ;
      huboCambio = true;
    }
  }

  var sumaActual = 0;
  for (var i = 0; i < offsets.length; i++) {
    sumaActual += Number(dataRows[offsetsExistentes[offsets[i]]][campoIdx1based - 1]) || 0;
  }
  var diff = nuevoTotal - sumaActual;
  if (diff === 0) return huboCambio;

  // Orden descendente por offset de día: SIEMPRE arranca en el mayor [→ Contexto_Base_Web.md §18B116]
  var ordenDesc = offsets.sort(function (a, b) { return b - a; });
  var restante = diff;

  for (var k = 0; k < ordenDesc.length && restante !== 0; k++) {
    var off = ordenDesc[k];
    var rowIdx = offsetsExistentes[off];
    var actual = Number(dataRows[rowIdx][campoIdx1based - 1]) || 0;
    var piso = Math.max(0, Math.min(maxDiario, pisoPorOffset[off] || 0));

    if (restante > 0) {
      var capacidad = maxDiario - actual;
      if (capacidad > 0) {
        var aplicar = Math.min(restante, capacidad);
        dataRows[rowIdx][campoIdx1based - 1] = actual + aplicar;
        restante -= aplicar;
        huboCambio = true;
      }
    } else {
      // PUNTO 1.6, paso 4: nunca bajar un día por debajo de su propio piso [→ Contexto_Base_Web.md §18B117]
      var margenSobrePiso = actual - piso;
      if (margenSobrePiso > 0) {
        var aplicar2 = Math.min(-restante, margenSobrePiso);
        dataRows[rowIdx][campoIdx1based - 1] = actual - aplicar2;
        restante += aplicar2;
        huboCambio = true;
      }
    }
  }

  // Sobrante (los días existentes no alcanzaron el tope/piso para absorber
  // toda la diferencia): se carga en el día más reciente para no perderlo.
  if (restante !== 0) {
    var rowIdxUlt = offsetsExistentes[ordenDesc[0]];
    dataRows[rowIdxUlt][campoIdx1based - 1] = (Number(dataRows[rowIdxUlt][campoIdx1based - 1]) || 0) + restante;
    huboCambio = true;
  }

  return huboCambio;
}

/**
 * _corregirCampoAcumuladoConDistribucion(dataRows, offsetsExistentes, campoIdx1based, nuevoTotal, maxDiario) [→ Contexto_Base_Web.md §18B118]
 */
function _corregirCampoAcumuladoConDistribucion(dataRows, offsetsExistentes, campoIdx1based, nuevoTotal, maxDiario) {
  var offsets = Object.keys(offsetsExistentes).map(Number).sort(function (a, b) { return a - b; }); // Jueves..Domingo
  if (!offsets.length) return false;

  // 1) Reconstruir el diario de cada día existente a partir del acumulado.
  var diarios = {};
  var acumAnterior = 0;
  for (var i = 0; i < offsets.length; i++) {
    var off = offsets[i];
    var acumHoy = Number(dataRows[offsetsExistentes[off]][campoIdx1based - 1]) || 0;
    diarios[off] = acumHoy - acumAnterior;
    acumAnterior = acumHoy;
  }

  // 1.5) PASO NUEVO (FIX 20-ago-2026, idempotencia): normaliza cada diario [→ Contexto_Base_Web.md §18B119]
  for (var jj = 0; jj < offsets.length; jj++) {
    var offJJ = offsets[jj];
    diarios[offJJ] = Math.max(0, Math.min(maxDiario, diarios[offJJ]));
  }

  // 2) Repartir la diferencia entre esos mismos días, empezando por el
  // offset más alto presente (el día más reciente ya registrado).
  var sumaDiaria = 0;
  for (var i = 0; i < offsets.length; i++) sumaDiaria += diarios[offsets[i]];
  var restante = nuevoTotal - sumaDiaria;

  var ordenDesc = offsets.slice().sort(function (a, b) { return b - a; });
  for (var k = 0; k < ordenDesc.length && restante !== 0; k++) {
    var off2 = ordenDesc[k];
    var actual = diarios[off2];

    if (restante > 0) {
      var capacidad = maxDiario - actual;
      if (capacidad > 0) {
        var aplicar = Math.min(restante, capacidad);
        diarios[off2] = actual + aplicar;
        restante -= aplicar;
      }
    } else {
      if (actual > 0) {
        var aplicar2 = Math.min(-restante, actual);
        diarios[off2] = actual - aplicar2;
        restante += aplicar2;
      }
    }
  }
  // Sobrante: se carga en el día más reciente igual, para no perderlo.
  if (restante !== 0) {
    diarios[ordenDesc[0]] += restante;
  }

  // 3) Reconstruir acumulados a partir de los diarios corregidos y
  // volver a escribirlos en sus filas respectivas (orden Jueves..Domingo).
  var acum = 0;
  var huboCambio = false;
  for (var i = 0; i < offsets.length; i++) {
    var off3 = offsets[i];
    acum += diarios[off3];
    var rowIdx = offsetsExistentes[off3];
    if ((Number(dataRows[rowIdx][campoIdx1based - 1]) || 0) !== acum) huboCambio = true;
    dataRows[rowIdx][campoIdx1based - 1] = acum;
  }

  return huboCambio;
}

/**
 * _reconstruirDeltaAcumulado(filas, offsetsExistentes, campoIdx1based) [→ Contexto_Base_Web.md §18B074]
 */
function _reconstruirDeltaAcumulado(filas, offsetsExistentes, campoIdx1based) {
  var offsets = Object.keys(offsetsExistentes).map(Number).sort(function (a, b) { return a - b; });
  var diarios = {};
  var acumAnterior = 0;
  for (var i = 0; i < offsets.length; i++) {
    var off = offsets[i];
    var acumHoy = Number(filas[offsetsExistentes[off]][campoIdx1based - 1]) || 0;
    diarios[off] = Math.max(0, acumHoy - acumAnterior);
    acumAnterior = acumHoy;
  }
  return diarios;
}

/**
 * _aplicarPisoDiario(filas, offsetsExistentes, campoIdx1based, pisoPorOffset, maxDiario) [→ Contexto_Base_Web.md §18B075]
 */
function _aplicarPisoDiario(filas, offsetsExistentes, campoIdx1based, pisoPorOffset, maxDiario) {
  var huboCambio = false;
  var offsets = Object.keys(offsetsExistentes).map(Number);
  for (var i = 0; i < offsets.length; i++) {
    var off = offsets[i];
    var rowIdx = offsetsExistentes[off];
    var piso = Math.max(0, Math.min(maxDiario, pisoPorOffset[off] || 0));
    var actual = Number(filas[rowIdx][campoIdx1based - 1]) || 0;
    if (actual < piso) {
      filas[rowIdx][campoIdx1based - 1] = piso;
      huboCambio = true;
    }
  }
  return huboCambio;
}

/**
 * _marcarOrigenCorregido(filas, offsetsExistentes) [→ Contexto_Base_Web.md §18B076]
 */
function _marcarOrigenCorregido(filas, offsetsExistentes) {
  var offsets = Object.keys(offsetsExistentes).map(Number);
  for (var i = 0; i < offsets.length; i++) {
    var rowIdx = offsetsExistentes[offsets[i]];
    var origenActual = String(filas[rowIdx][GC.ORIGEN - 1] || '').trim();
    if (origenActual === '' || origenActual === 'Original') {
      filas[rowIdx][GC.ORIGEN - 1] = 'Corregido';
    }
  }
}

/**
 * _cgwIndicePresencia_(fuente) [→ Contexto_Base_Web.md §PF436]
 * Índice de presencia sacado de las filas REALES de Guerra (Origen distinto de «Reconstruido»: Original o Corregido). Cada fila real existe porque el jugador estaba en la lista de miembros
 * del clan ese día (updateGuerraSheet() escribe una fila por participante que esté en el memberList, también en entrenamiento). Un día se identifica con clave = Temporada*1000 + PeriodIndex
 * (orden cronológico; no hace falta calcular fechas). El clan se identifica por ClanTag y, si la fila no lo trae (filas antiguas), por el nombre del clan.
 * Se arma UNA vez por fuente y se guarda en fuente.indicePresencia: durante la corrida solo se agregan filas «Reconstruido», que no entran al índice.
 * Devuelve { jugadorDias: {tag|clan: {clave: true}}, clanDias: {clan: {clave: {n, tags}}}, cubiertos: {clan: [claves ordenadas]} (se llena al consultar) }.
 */
function _cgwIndicePresencia_(fuente) {
  if (fuente.indicePresencia) return fuente.indicePresencia;
  var idx = { jugadorDias: {}, clanDias: {}, cubiertos: {} };
  var filas = fuente.filas || [];
  for (var i = 0; i < filas.length; i++) {
    var f = filas[i];
    if (_origenGuerraEs_(f[GC.ORIGEN - 1], 'Reconstruido')) continue;
    var tag = String(f[GC.TAG - 1] || '').trim().toUpperCase();
    var t = Number(f[GC.TEMPORADA - 1]), p = Number(f[GC.PERIOD_IDX - 1]);
    if (!tag || !isFinite(t) || !isFinite(p) || String(f[GC.PERIOD_IDX - 1]).trim() === '') continue;
    var clan = String(f[GC.CLAN_TAG - 1] || '').trim().toUpperCase() || ('N:' + String(f[GC.CLAN - 1] || '').trim());
    if (clan === 'N:') continue;
    var clave = t * 1000 + p;
    var kj = tag + '|' + clan;
    if (!idx.jugadorDias[kj]) idx.jugadorDias[kj] = {};
    idx.jugadorDias[kj][clave] = true;
    if (!idx.clanDias[clan]) idx.clanDias[clan] = {};
    var d = idx.clanDias[clan][clave];
    if (!d) d = idx.clanDias[clan][clave] = { n: 0, tags: {} };
    if (!d.tags[tag]) { d.tags[tag] = true; d.n++; }
  }
  fuente.indicePresencia = idx;
  return idx;
}

/**
 * _cgwPresenciaSemana_(fuente, temporadaPropia, semana, tag, clanTag, clanNombre) [→ Contexto_Base_Web.md §PF436]
 * Regla de la usuaria (9-nov-2026): una semana solo se reconstruye desde cuando el jugador estuvo de verdad en el clan; si estuvo y no aportó nada, se registra con 0. La hora de RoyaleAPI
 * no sirve para decidirlo (puede errar unas 12 horas), así que la evidencia es propia: las filas reales de Backup_Guerra (que salen de la lista de miembros del clan).
 * Para cada día de guerra de la semana (jueves a domingo, offsets 0 a 3):
 *   a) el jugador tiene fila real ese día en ese clan -> presente;
 *   b) no la tiene pero el clan SÍ tiene registro ese día (al menos CGW_MIN_JUGADORES_COBERTURA jugadores con fila real) -> ausente: si hubiera estado, tendría fila;
 *   c) el clan no tiene registro ese día (corte de la recolección): presente solo si el jugador tiene fila real en el día con registro anterior más cercano Y en el posterior más cercano;
 *   d) el clan no tiene ningún registro en todo el archivo -> sin datos: no se puede decidir y se deja como antes (todos los días presentes).
 * La semana se reconstruye solo en los días presentes. Devuelve { dias: [bool x 4], hayPresencia, sinDatos, texto }.
 */
function _cgwPresenciaSemana_(fuente, temporadaPropia, semana, tag, clanTag, clanNombre) {
  var idx = _cgwIndicePresencia_(fuente);
  var tg = String(tag || '').trim().toUpperCase();
  var claves = [];
  var ct = String(clanTag || '').trim().toUpperCase();
  if (ct) claves.push(ct);
  var cn = String(clanNombre || '').trim();
  if (cn) claves.push('N:' + cn);
  // días con registro del clan (unión del ClanTag y del nombre) y días del jugador
  var cubierto = {}, jugador = {}, hayCobertura = false;
  for (var c = 0; c < claves.length; c++) {
    var dc = idx.clanDias[claves[c]];
    if (dc) Object.keys(dc).forEach(function (k) { if (dc[k].n >= CGW_MIN_JUGADORES_COBERTURA) { cubierto[k] = true; hayCobertura = true; } });
    var dj = idx.jugadorDias[tg + '|' + claves[c]];
    if (dj) Object.keys(dj).forEach(function (k) { jugador[k] = true; });
  }
  var res = { dias: [true, true, true, true], hayPresencia: true, sinDatos: false, texto: '' };
  if (!hayCobertura) { res.sinDatos = true; res.texto = 'el clan no tiene registros reales en el archivo: no se puede decidir la presencia'; return res; }
  var ordenados = Object.keys(cubierto).map(Number).sort(function (a, b) { return a - b; });
  var partes = [];
  var algunaPresente = false;
  for (var off = 0; off <= 3; off++) {
    var pIdx = (Number(semana) - 1) * 7 + 3 + off;
    var clave = Number(temporadaPropia) * 1000 + pIdx;
    var presente;
    if (jugador[clave]) presente = true;
    else if (cubierto[clave]) presente = false;
    else {
      var antes = null, despues = null;
      for (var q = 0; q < ordenados.length; q++) { if (ordenados[q] < clave) antes = ordenados[q]; else if (ordenados[q] > clave) { despues = ordenados[q]; break; } }
      presente = (antes !== null && despues !== null && !!jugador[antes] && !!jugador[despues]);
    }
    res.dias[off] = presente;
    if (presente) algunaPresente = true;
    partes.push('JVSD'.charAt(off) + (presente ? ' sí' : ' no'));
  }
  res.hayPresencia = algunaPresente;
  res.texto = 'presencia por día (' + partes.join(', ') + ') según las filas reales de Backup_Guerra.csv del clan';
  return res;
}

/**
 * _reconstruirSemanaDesdeCero(fuente, temporadaPropia, semana, tag, valores, opciones) [→ Contexto_Base_Web.md §18B078]
 */
function _reconstruirSemanaDesdeCero(fuente, temporadaPropia, semana, tag, valores, opciones) {
  var temporadaRoyaleApi = opciones.temporadaRoyaleApi || _getTemporadaRoyaleApiDesdePropia(temporadaPropia);
  var datosJugador = _buscarDatosJugadorParaReconstruccion(tag);
  // 6-nov-2026 (§PF402): nunca se crea una fila de Guerra sin clan. Antes, si el jugador no estaba en el Directorio, la fila salia con el nombre igual al tag y el Clan vacio (las 3920 filas de Backup_Guerra.csv). Ahora no se escribe nada y el caso va a revision.
  // 7-nov-2026 (tanda 7, Clan_Tag): el clan se identifica por Tag. Si quien llama trae el Tag (opciones.clanTag), el nombre sale de el cuando no viene aparte; la fila lleva siempre el Tag
  // del clan (el de la correccion o, si falta, el que resuelve _getClanTagByName() para los clanes Terna; vacio para un clan externo sin Tag conocido).
  var clanTagReconstruccion = _normalizarClanTagCorreccion(opciones.clanTag);
  var nombreDesdeTag = '';
  if (clanTagReconstruccion) { nombreDesdeTag = String(_resolverNombreClan(clanTagReconstruccion) || '').trim(); if (nombreDesdeTag.charAt(0) === '#') nombreDesdeTag = ''; }
  // 17-nov-2026 (§PF355 (2)): un clanNombre que empieza por # es un tag que _resolverNombreClan() devolvio por no conocer el clan (cache vacia y fuera del respaldo); se trata como vacio, igual que nombreDesdeTag.
  var clanNombreOpciones = String(opciones.clanNombre || '').trim();
  if (clanNombreOpciones.charAt(0) === '#') clanNombreOpciones = '';
  // 20-nov-2026 (§PF502 punto 9 c, hueco latente de §PF355 (2)): si el Tag viene informado pero su nombre no se pudo resolver, el clan del Directorio solo sirve cuando su Tag coincide con el recibido;
  // si no, la fila saldria con el nombre de un clan y el Tag de otro. Sin Tag informado, o con nombre ya resuelto, todo queda como antes.
  var clanDirectorioReconstruccion = String(datosJugador.clan || '').trim();
  if (clanDirectorioReconstruccion && clanTagReconstruccion && !clanNombreOpciones && !nombreDesdeTag) {
    if (_normalizarClanTagCorreccion(_getClanTagByName(clanDirectorioReconstruccion)) !== clanTagReconstruccion) clanDirectorioReconstruccion = ''; // clan-por-nombre-ok: el Directorio solo guarda el nombre del clan; se usa para comprobar que su Tag coincide con el recibido, nunca para decidir
  }
  var clanReconstruccion = String(clanNombreOpciones || nombreDesdeTag || clanDirectorioReconstruccion || '').trim();
  if (!clanTagReconstruccion && clanReconstruccion) clanTagReconstruccion = String(_getClanTagByName(clanReconstruccion) || '').trim().toUpperCase();
  if (!clanReconstruccion) {
    opciones.sinClanReconstruccion = true;
    Logger.log('[CorreccionGuerra] No se reconstruye T' + temporadaPropia + ' S' + semana + ' ' + tag + ': no se conoce su clan (no figura en el Directorio y la correccion no lo trae). No se crearon filas.');
    return null;
  }
  // §PF436 (9-nov-2026, regla de la usuaria): solo se reconstruye desde cuando el jugador estuvo de verdad en el clan; si no hay evidencia de presencia no se crean filas y va a revisión.
  // quien llama desde un clan concreto pasa la fuente real en opciones.fuenteEvidencia (aquí `fuente` es una temporal vacía).
  var presencia = _cgwPresenciaSemana_(opciones.fuenteEvidencia || fuente, temporadaPropia, semana, tag, clanTagReconstruccion, clanReconstruccion);
  // Si lo que se reconstruye trae ataques, barcos o fame en ESTE clan, el jugador estuvo ahí esa semana (quien no está en el clan no ataca por él): la actividad prueba la presencia. No dice en qué
  // día entró, así que se mantiene lo de antes (los 4 días). Solo un 0 puro (como el del log de un clan que lista a quien pasó por él) depende de la evidencia de las filas reales.
  if ((Number(valores.ataquesSemana) > 0) || (Number(valores.fame) > 0) || (Number(valores.barcos) > 0)) {
    presencia = { dias: [true, true, true, true], hayPresencia: true, sinDatos: false, texto: 'la semana trae ataques, barcos o fame en este clan: presencia probada por la actividad' };
  }
  if (!presencia.hayPresencia) {
    opciones.sinPresenciaReconstruccion = true;
    opciones.detallePresenciaReconstruccion = presencia.texto;
    Logger.log('[CorreccionGuerra] No se reconstruye T' + temporadaPropia + ' S' + semana + ' ' + tag + ' en ' + clanReconstruccion + ': no hay evidencia de que estuviera en el clan (' + presencia.texto + '). No se crearon filas.');
    return null;
  }
  // §PF645: una semana en cero de la lista de quien no figuraba en el clan no se vuelve a crear.
  if (!(Number(valores.ataquesSemana) > 0) && !(Number(valores.fame) > 0) && !(Number(valores.barcos) > 0) &&
      _cgwFilasCeroSinClubSet_()[String(tag).trim().toUpperCase() + '|' + Number(temporadaRoyaleApi) + ':' + Number(semana)] === true) {
    Logger.log('[CorreccionGuerra] No se reconstruye T' + temporadaPropia + ' S' + semana + ' ' + tag + ': semana en cero sin pertenencia al clan (§PF645).');
    return null;
  }
  var inicioSemanaPeriodIndex = (Number(semana) - 1) * 7;

  var offsetsNuevos = {};
  var filasAntes = fuente.filas.length;
  for (var off = 0; off <= 3; off++) {
    if (!presencia.dias[off]) continue; // §PF436: día sin presencia, no se crea fila
    var pIdx = inicioSemanaPeriodIndex + 3 + off; // 3=Jueves .. 6=Domingo
    var diaGuerraObj = calcDiaGuerraIdx(CFG.REF_DEFAULT, temporadaPropia, pIdx);

    var filaNueva = new Array(GUERRA_TOTAL_COLS).fill('');
    filaNueva[GC.NUM         - 1] = '';
    filaNueva[GC.TEMPORADA   - 1] = temporadaPropia;
    filaNueva[GC.SEMANA      - 1] = semana;
    filaNueva[GC.DIA         - 1] = periodIdxToLetra(pIdx);
    filaNueva[GC.PERIOD_IDX  - 1] = pIdx;
    filaNueva[GC.ETAPA       - 1] = 'Guerra';
    filaNueva[GC.CLAN        - 1] = clanReconstruccion; // 31-oct-2026: el clan que reporta Nuevos manda sobre el del Directorio; §PF402: nunca vacio
    filaNueva[GC.CLAN_TAG    - 1] = clanTagReconstruccion; // 7-nov-2026 (tanda 7): Tag del clan de la fila
    filaNueva[GC.TAG         - 1] = tag;
    filaNueva[GC.NOMBRE      - 1] = datosJugador.nombre;
    filaNueva[GC.ATAQUES_HOY - 1] = 0;
    filaNueva[GC.ATAQUES_SEM - 1] = 0;
    filaNueva[GC.FAME        - 1] = 0;
    filaNueva[GC.BARCOS      - 1] = 0;
    filaNueva[GC.DON_R       - 1] = ''; // no reconstruible desde RoyaleAPI (punto 1.5, paso 4)
    filaNueva[GC.DON_D       - 1] = '';
    filaNueva[GC.RANKING     - 1] = '';
    filaNueva[GC.TEMPORADA_2 - 1] = temporadaRoyaleApi;
    filaNueva[GC.ORIGEN      - 1] = 'Reconstruido';

    // FECHA/DIA_GUERRA: no hay un instante real de registro (nunca se [→ Contexto_Base_Web.md §18B079]
    if (fuente.tipo === 'hoja') {
      filaNueva[GC.FECHA      - 1] = (diaGuerraObj instanceof Date) ? diaGuerraObj : '';
      filaNueva[GC.DIA_GUERRA - 1] = (diaGuerraObj instanceof Date) ? diaGuerraObj : '';
    } else {
      filaNueva[GC.FECHA      - 1] = (diaGuerraObj instanceof Date) ? _formatFechaCanonica(diaGuerraObj, true) : '';
      filaNueva[GC.DIA_GUERRA - 1] = (diaGuerraObj instanceof Date) ? _formatFechaCanonica(diaGuerraObj) : '';
    }

    offsetsNuevos[off] = fuente.filas.length;
    fuente.filas.push(filaNueva);
  }

  // Mismo reparto conjunto que el modo ajuste (§PF122), partiendo de una base de 4 días en cero.
  // Si ninguna combinación cuadra no se crea nada: se quitan las filas recién agregadas y se devuelve null.
  var rep = _repartirSemanaConjunto_(fuente.filas, offsetsNuevos, valores);
  // §PF358 (4-nov-2026): si ninguna combinación de los 4 días cuadra (y no es un conflicto con los JSON de CurrentRiverRace, que se deja a revisión manual), se prueba la regla del
  // clan terminado de §PF357: jueves, viernes y sábado con la tabla y el domingo con g ataques sin fame (g de 1 a 4). Escribe las 4 filas con Origen «Reconstruido».
  if (!rep.ok && /^ninguna combinacion de la tabla/.test(String(rep.motivo || ''))) {
    var repTerminado = _cgwEscribirRepartoClanTerminado_(fuente.filas, offsetsNuevos, valores);
    if (repTerminado) {
      rep = { ok: true, huboCambio: true, crr: 'clan terminado' };
      if (opciones) opciones.ultimaReconstruccionClanTerminado = { g: repTerminado.g, texto: _cgwTextoReparto_(repTerminado) };
      Logger.log('[Reparto clan terminado] RECONSTRUIDA T' + temporadaPropia + ' S' + semana + ' ' + tag + ': ' + _cgwTextoValores_(valores.ataquesSemana, valores.fame, valores.barcos) +
        ' cuadra con el domingo sin fame, ' + repTerminado.g + ' ataque(s) (clan terminado, sin verificar con la API). Reparto: ' + _cgwTextoReparto_(repTerminado));
    }
  }
  if (!rep.ok) {
    fuente.filas.length = filasAntes;
    Logger.log('[Reparto conjunto] SIN CAMBIOS (reconstruccion) T' + temporadaPropia + ' S' + semana + ' ' + tag + ': ' + rep.motivo + '. No se crean las filas.');
    // §PF302: el motivo real (por ejemplo el conflicto con los JSON) llega a quien registra la revisión.
    if (opciones) { opciones.ultimoRepartoFallido = { crr: rep.crr || '', motivo: rep.motivo }; if (opciones.conflictosReparto) opciones.conflictosReparto.push({ crr: rep.crr || '', motivo: rep.motivo }); }
    return null;
  }

  var offsetsOrdenadosNuevos = Object.keys(offsetsNuevos).map(Number).sort(function (a, b) { return b - a; });
  fuente.filas[offsetsNuevos[offsetsOrdenadosNuevos[0]]][GC.ATAQUES_SEM - 1] = valores.ataquesSemana; // §PF436: el último día con presencia (antes siempre el domingo)

  return offsetsNuevos;
}

/**
 * _cgwEscribirRepartoClanTerminado_(filas, offsets, valores) [→ Contexto_Base_Web.md §PF358]
 * Escribe en las 4 filas de la semana (offsets 0 a 3: jueves a domingo) el reparto de _cgwRepartoClanTerminado_(): ataques del día, y ataques de la semana, barcos y fame acumulados.
 * Jueves, viernes y sábado salen de la tabla; el domingo lleva sus g ataques con 0 de fame (los acumulados de barcos y fame ya son los totales). barcos null se toma como 0, igual que
 * el reparto normal en una reconstrucción. Devuelve el reparto escrito, o null (sin escribir nada) si los valores no son válidos, no hacen falta g ataques sin fame o no cuadra.
 */
function _cgwEscribirRepartoClanTerminado_(filas, offsets, valores) {
  var A = Number(valores.ataquesSemana), F = Number(valores.fame);
  var B = (valores.barcos === null || valores.barcos === undefined) ? 0 : Number(valores.barcos);
  if (!isFinite(A) || A % 1 !== 0 || A < 0 || !isFinite(F) || F < 0 || !isFinite(B) || B % 1 !== 0 || B < 0) return null;
  var rep = _cgwRepartoClanTerminado_(A, F, B, null);
  if (!rep || !(rep.g > 0) || !rep.dias || rep.dias.length !== 4) return null;
  for (var o = 0; o < 4; o++) { if (offsets[o] === undefined || !filas[offsets[o]]) return null; }
  var an = 0, bn = 0, fn = 0;
  for (var z = 0; z < 4; z++) {
    var d = rep.dias[z], fila = filas[offsets[z]];
    an += d.h; bn += d.j; fn += d.k;
    fila[GC.ATAQUES_HOY - 1] = d.h;
    fila[GC.ATAQUES_SEM - 1] = an;
    fila[GC.BARCOS - 1] = bn;
    fila[GC.FAME - 1] = fn;
  }
  return rep;
}

/**
 * _auditarPisoEnFuente(fuente, temporadaFiltro, stats) [→ Contexto_Base_Web.md §18B082]
 */
function _auditarPisoEnFuente(fuente, temporadaFiltro, stats) {
  var offsetsPorClave = _construirOffsetsPorClave(fuente.filas, temporadaFiltro);
  var claves = Object.keys(offsetsPorClave);

  for (var i = 0; i < claves.length; i++) {
    var offsetsClave = offsetsPorClave[claves[i]];
    var offsets = Object.keys(offsetsClave).map(Number);
    stats.revisadas += offsets.length;

    var pisoPorOffset = _reconstruirDeltaAcumulado(fuente.filas, offsetsClave, GC.BARCOS);
    var huboViolacion = false;

    for (var o = 0; o < offsets.length; o++) {
      var off = offsets[o];
      var rowIdx = offsetsClave[off];
      var ataquesActual = Number(fuente.filas[rowIdx][GC.ATAQUES_HOY - 1]) || 0;
      var piso = pisoPorOffset[off] || 0;
      if (ataquesActual < piso) {
        huboViolacion = true;
        stats.violaciones++;
        var partesClave = claves[i].split('|');
        Logger.log('[Auditoría Barcos->Ataques] Violación: Tag=' + partesClave[0] +
          ' Temporada=' + temporadaFiltro + ' Semana=' + partesClave[1] +
          ' Día(offset)=' + off + ' AtaquesHoy=' + ataquesActual + ' < pisoBarcos=' + piso);
      }
    }

    if (huboViolacion) {
      var pisoCambio = _aplicarPisoDiario(fuente.filas, offsetsClave, GC.ATAQUES_HOY, pisoPorOffset, 4);
      if (pisoCambio) {
        _marcarOrigenCorregido(fuente.filas, offsetsClave);
        stats.corregidas++;
      }
    }
  }
}

// VERIFICACIÓN DE MEMBRESÍA TERNA POR FECHA (FIX 30-ago-2026, pedido usuario: [→ Contexto_Base_Web.md §18B083]
/**
 * _construirVentanasMembresiaTernaPorTag() [→ Contexto_Base_Web.md §18B084]
 */
function _construirVentanasMembresiaTernaPorTag() {
  var ventanas = {};
  var ss = _getSs();
  var sh = ss.getSheetByName(CFG.SHEETS.HISTORIAL);
  if (!sh || sh.getLastRow() < 2) return ventanas;

  // Columnas (1-based): 1=N°, 2=Fecha, 3=Tag, 4=Nombre, 5=Movimiento, 6=Clan, 7=ClanTag.
  var totalRows = sh.getLastRow() - 1;
  var data = sh.getRange(2, 1, totalRows, 7).getValues();

  // Agrupar por Tag, conservando solo movimientos de clanes Terna.
  var porTag = {};
  for (var i = 0; i < data.length; i++) {
    var fila = data[i];
    var tag = String(fila[2] || '').trim().toUpperCase();
    var fecha = fila[1];
    var movimiento = String(fila[4] || '').trim();
    var clanTag = String(fila[6] || '').trim();
    if (!tag || !(fecha instanceof Date) || isNaN(fecha.getTime())) continue;
    if (CFG.TERNA_TAGS.indexOf(clanTag) < 0) continue; // no es un clan Terna, no aporta a esta verificación

    if (!porTag[tag]) porTag[tag] = [];
    porTag[tag].push({ fecha: fecha, movimiento: movimiento, clanTag: clanTag });
  }

  for (var t in porTag) {
    var movs = porTag[t];
    movs.sort(function (a, b) { return a.fecha.getTime() - b.fecha.getTime(); });

    var abiertas = {}; // clanTag -> índice de la ventana abierta en ventanas[t]
    ventanas[t] = [];

    for (var m = 0; m < movs.length; m++) {
      var mv = movs[m];
      var esEntrada = (mv.movimiento === 'Ingreso' || mv.movimiento === 'Reingreso');
      var esSalida = (mv.movimiento === 'Salida' || mv.movimiento === 'Expulsión');

      if (esEntrada) {
        // Si ya había una ventana abierta para este mismo clan sin cerrar [→ Contexto_Base_Web.md §18B085]
        if (abiertas[mv.clanTag] === undefined) {
          ventanas[t].push({ clanTag: mv.clanTag, desde: mv.fecha, hasta: null });
          abiertas[mv.clanTag] = ventanas[t].length - 1;
        }
      } else if (esSalida) {
        var idx = abiertas[mv.clanTag];
        if (idx !== undefined && ventanas[t][idx].hasta === null) {
          ventanas[t][idx].hasta = mv.fecha;
          delete abiertas[mv.clanTag];
        }
        // Una Salida sin Ingreso previo registrado se ignora (dato [→ Contexto_Base_Web.md §18B086]
      }
    }
  }

  return ventanas;
}

/**
 * _tagEstuvoEnTernaEnFecha(tag, fecha, ventanasPorTag) [→ Contexto_Base_Web.md §18B087]
 */
function _tagEstuvoEnTernaEnFecha(tag, fecha, ventanasPorTag) {
  var tagNorm = String(tag || '').trim().toUpperCase();
  var lista = ventanasPorTag[tagNorm];
  if (!lista) return null;
  if (!(fecha instanceof Date) || isNaN(fecha.getTime())) return null;

  for (var i = 0; i < lista.length; i++) {
    var v = lista[i];
    if (fecha >= v.desde && (v.hasta === null || fecha <= v.hasta)) return true;
  }
  return false;
}

/**
 * _construirCoberturaPorTag() [→ Contexto_Base_Web.md §18B111]
 */
function _construirCoberturaPorTag() {
  // PF042: el resultado (unos 14 KB con los datos reales) se guarda en CacheService; _csvCacheBorrar_('Backup_Guerra.csv') lo invalida al guardar el CSV y vence a los 10 min como el propio CSV. [→ Contexto_Base_Web.md §PF042]
  var enCache = _coberturaGuerraCacheGet_();
  if (enCache) return enCache;

  var cobertura = {};
  var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
  if (!csvText) return cobertura;

  var parsed = _parseCSV(csvText);
  if (!parsed || parsed.length < 2) return cobertura;

  // Deduplicación barata: un Set-por-tag no es directamente serializable a [→ Contexto_Base_Web.md §18B112]
  var vistos = {};
  for (var i = 1; i < parsed.length; i++) {
    var f = parsed[i];
    var tag = String(f[GC.TAG - 1] || '').trim();
    if (!tag) continue;
    var temporadaRoyaleApi = String(f[GC.TEMPORADA_2 - 1] || '').trim();
    var semana = String(f[GC.SEMANA - 1] || '').trim();
    if (!temporadaRoyaleApi || !semana) continue; // sin Temporada_2 poblado, no se puede etiquetar (ver docblock)

    var etiqueta = temporadaRoyaleApi + '-' + semana;
    if (!vistos[tag]) vistos[tag] = {};
    vistos[tag][etiqueta] = true;
  }

  var tags = Object.keys(vistos);
  for (var t = 0; t < tags.length; t++) {
    cobertura[tags[t]] = Object.keys(vistos[tags[t]]);
  }
  _coberturaGuerraCachePut_(cobertura); // PF042
  return cobertura;
}

// PF042: lectura/escritura del caché de la cobertura; ante cualquier fallo se recalcula desde el CSV. [→ Contexto_Base_Web.md §PF042]
function _coberturaGuerraCacheGet_() {
  try {
    var crudo = CacheService.getScriptCache().get(COBERTURA_GUERRA_CACHE_KEY);
    if (!crudo) return null;
    var obj = JSON.parse(crudo);
    return (obj && typeof obj === 'object') ? obj : null;
  } catch (e) {
    return null;
  }
}

function _coberturaGuerraCachePut_(cobertura) {
  try {
    var json = JSON.stringify(cobertura);
    if (json.length > 90000) return; // tope de CacheService: 100 KB por valor
    CacheService.getScriptCache().put(COBERTURA_GUERRA_CACHE_KEY, json, CSV_CACHE_TTL_SEG);
  } catch (e) { /* sin caché: no pasa nada */ }
}

// ----- Reparto del domingo y corrección con ClanTag -----

// REPARTO DEL DOMINGO SIN ClanTag (Fase 15, Tanda 3, sub-tanda 3.3a, 2-oct-2026). [→ Contexto_Base_Web.md §18B009]
/**
 * _repartoDomingoSinClanTag_(datos) [→ Contexto_Base_Web.md §18B010]
 */
function _repartoDomingoSinClanTag_(datos) {
  function esEntero(v) { return typeof v === 'number' && !isNaN(v) && isFinite(v) && v % 1 === 0 && v >= 0; }
  function resultado(accion, tipo, motivo, x, fx, barcos, posibles, desc, dom) {
    return {
      accion: accion, tipo: tipo, motivo: motivo,
      ataques: x, fame: fx, barcos: barcos, barcosPosibles: posibles || [],
      descartado: desc || { ataques: 0, fame: 0, barcos: null },
      domingoCompleto: dom || { ataques: 0, fame: 0 }
    };
  }
  var d = datos || {};
  var sinBarcos = (d.barcosRoyale === null || d.barcosRoyale === undefined);
  var obligatorios = [d.ataquesRoyale, d.fameRoyale, d.ataquesHoja, d.fameHoja, d.barcosHoja,
                      d.ataquesDomingo, d.fameDomingo, d.barcosDomingo];
  for (var i = 0; i < obligatorios.length; i++) {
    if (!esEntero(obligatorios[i])) return resultado('alarma', null, 'datos de entrada no validos', 0, 0, null);
  }
  if (!sinBarcos && !esEntero(d.barcosRoyale)) return resultado('alarma', null, 'datos de entrada no validos', 0, 0, null);

  var y = d.ataquesDomingo, fy = d.fameDomingo, by = d.barcosDomingo;
  var D = d.ataquesRoyale - d.ataquesHoja;
  var DF = d.fameRoyale - d.fameHoja;
  var DB = sinBarcos ? null : d.barcosRoyale - d.barcosHoja;
  var descTodo = { ataques: Math.max(D, 0), fame: Math.max(DF, 0), barcos: (DB === null ? null : Math.max(DB, 0)) };
  var dom0 = { ataques: y, fame: fy };

  if (y > FAME_MAZOS_POR_DIA || by > y) return resultado('alarma', null, 'domingo registrado incoherente (ataques o barcos)', 0, 0, null, [], descTodo, dom0);
  if (d.ataquesDomingo > d.ataquesHoja || d.fameDomingo > d.fameHoja || d.barcosDomingo > d.barcosHoja) {
    return resultado('alarma', null, 'el domingo supera al acumulado semanal de la hoja', 0, 0, null, [], descTodo, dom0);
  }
  if (D < 0 || DF < 0 || (DB !== null && DB < 0)) {
    return resultado('alarma', null, 'RoyaleAPI trae menos que la hoja (esta funcion solo suma)', 0, 0, null, [], descTodo, dom0);
  }
  if (DB !== null && DB > D) return resultado('alarma', null, 'mas barcos que ataques en el exceso', 0, 0, null, [], descTodo, dom0);
  if (D === 0 && (DF > 0 || (DB !== null && DB > 0))) {
    return resultado('alarma', null, 'fame o barcos sin ataques en el exceso', 0, 0, null, [], descTodo, dom0);
  }
  if (D === 0) return resultado('nada', null, 'sin exceso', 0, 0, null, [], descTodo, dom0);

  // Busqueda: mayor x, y con ese x la mayor fame fx.
  var tope = Math.min(D, FAME_MAZOS_POR_DIA - y);
  for (var x = tope; x >= 1; x--) {
    var candidatos = [];
    if (DB === null) {
      for (var bb = by; bb <= by + x; bb++) candidatos.push(bb);
    } else {
      candidatos.push(by + Math.min(DB, x));
    }
    var mejorFx = -1, bPorFx = {};
    for (var c = 0; c < candidatos.length; c++) {
      var tabla = _fameTablaDia_(y + x, candidatos[c]);
      for (var t = 0; t < tabla.length; t++) {
        var fx = tabla[t] - fy;
        if (fx < 0 || fx > DF) continue;
        if (!bPorFx[fx]) bPorFx[fx] = [];
        if (bPorFx[fx].indexOf(candidatos[c]) < 0) bPorFx[fx].push(candidatos[c]);
        if (fx > mejorFx) mejorFx = fx;
      }
    }
    if (mejorFx < 0) continue;
    var posibles = bPorFx[mejorFx].slice().sort(function (p, q) { return p - q; });
    var barcosElegido = (posibles.length === 1) ? (posibles[0] - by) : null;
    var exacto = (x === D && mejorFx === DF && posibles.length === 1);
    return resultado(
      'acreditar', exacto ? 'exacto' : 'estimado',
      exacto ? 'el exceso cabe entero en el domingo' : 'parte del exceso se descarta como clanes ajenos o quedan varios barcos posibles',
      x, mejorFx, barcosElegido, posibles.map(function (p) { return p - by; }),
      { ataques: D - x, fame: DF - mejorFx, barcos: (DB === null ? null : (barcosElegido === null ? null : DB - barcosElegido)) },
      { ataques: y + x, fame: fy + mejorFx }
    );
  }

  // Ningun x >= 1 cabe: el exceso entero es ajeno si el domingo ya registrado es posible.
  if (!_fameEsPosibleDia_(y, fy, by)) return resultado('alarma', null, 'el domingo registrado no cuadra con la tabla de fame', 0, 0, null, [], descTodo, dom0);
  return resultado('nada', null, 'todo el exceso se asume de clanes ajenos', 0, 0, null, [], descTodo, dom0);
}

// RAMA CON ClanTag -- PRIMERA PARTE (Fase 15, Tanda 3, sub-tanda 3.3c-1, 2-oct-2026). [→ Contexto_Base_Web.md §18B014]
/**
 * _limitesFameSemanaClan_(ataques, barcos) [→ Contexto_Base_Web.md §18B015]
 */
function _limitesFameSemanaClan_(ataques, barcos) {
  var otros = ataques - barcos;
  var duelos = Math.min(4, Math.floor(otros / 2));
  return {
    min: barcos * FAME_BARCO_PIERDE + otros * FAME_PVP_PIERDE,
    max: barcos * FAME_BARCO_GANA + otros * FAME_PVP_GANA + duelos * 100
  };
}

/**
 * _decidirCorreccionConClanTag_(datos) [→ Contexto_Base_Web.md §18B016]
 */
function _decidirCorreccionConClanTag_(datos) {
  datos = datos || {};
  var ternaTags = datos.ternaTags || [];
  var correcciones = datos.correcciones || [];
  var otros = datos.otrosClanesHoja || [];
  var resultado = { clanes: [], hayAlarma: false };

  function esEnt(x) { return typeof x === 'number' && isFinite(x) && x % 1 === 0 && x >= 0; }
  function alarma(clanTag, motivo) {
    resultado.hayAlarma = true;
    return { clanTag: clanTag, accion: 'alarma', motivo: motivo, escribir: null, delta: null, baja: false,
             revision: { tipo: 'alarma', motivo: motivo } };
  }

  // Paso 1: repetidos (regla 2).
  var vistos = {};
  var repetido = false;
  for (var i = 0; i < correcciones.length; i++) {
    var ct = String(correcciones[i].clanTag);
    if (vistos[ct]) repetido = true;
    vistos[ct] = true;
  }
  if (repetido) {
    for (var r = 0; r < correcciones.length; r++) {
      resultado.clanes.push(alarma(correcciones[r].clanTag, 'clan repetido en las correcciones del jugador'));
    }
    return resultado;
  }

  // Paso 2: clasificar cada clan (reglas 1 y 3).
  var estado = []; // 'ignorar' | 'alarma' | 'ok'
  var parcial = []; // resultado ya armado para ignorar/alarma
  var sumaAt = 0, sumaBar = 0, sumaFame = 0;
  for (var j = 0; j < correcciones.length; j++) {
    var c = correcciones[j];
    if (ternaTags.indexOf(c.clanTag) < 0) {
      estado[j] = 'ignorar';
      parcial[j] = { clanTag: c.clanTag, accion: 'ignorar', motivo: 'clan ajeno a la comunidad Terna (P43)', escribir: null,
                     delta: null, baja: false, revision: { tipo: 'informativo', motivo: 'resto en clanes ajenos' } };
      continue;
    }
    var motivo = null;
    var bar = (c.barcos === null || c.barcos === undefined) ? null : c.barcos;
    if (!esEnt(c.ataques) || !esEnt(c.fame) || (bar !== null && !esEnt(bar))) motivo = 'valores no validos (deben ser enteros >= 0)';
    else if (c.ataques > 16) motivo = 'mas de 16 ataques en la semana';
    else if (bar !== null && bar > c.ataques) motivo = 'mas barcos que ataques';
    else if (c.fame % 25 !== 0) motivo = 'la fame no es multiplo de 25';
    else if (c.ataques === 0 && (c.fame > 0 || (bar !== null && bar > 0))) motivo = 'fame o barcos sin ataques';
    else {
      // Con barcos conocidos, cotas exactas; sin barcos, la cota minima es todo barcos perdidos
      // (75 por ataque) y la maxima es la de cero barcos (PvP y duelos: 200 por ataque y +100 por duelo).
      var lim = _limitesFameSemanaClan_(c.ataques, bar === null ? 0 : bar);
      var limMin = bar === null ? c.ataques * FAME_BARCO_PIERDE : lim.min;
      var maxReal = lim.max;
      if (c.fame < limMin) motivo = 'fame por debajo del minimo posible para esos ataques';
      else if (c.fame > maxReal) motivo = 'fame por encima del maximo posible para esos ataques';
    }
    if (motivo) { estado[j] = 'alarma'; parcial[j] = alarma(c.clanTag, motivo); continue; }
    estado[j] = 'ok';
    sumaAt += c.ataques; sumaFame += c.fame; sumaBar += (bar === null ? 0 : bar);
  }

  // Paso 3: tope entre clanes (regla 4), solo si ningun clan Terna fallo solo.
  var alarmaGlobal = null;
  var hayOk = estado.indexOf('ok') >= 0;
  if (hayOk) {
    for (var k = 0; k < otros.length; k++) {
      var o = otros[k];
      sumaAt += Number(o.ataques) || 0; sumaFame += Number(o.fame) || 0; sumaBar += Number(o.barcos) || 0;
    }
    if (sumaAt > 16) alarmaGlobal = 'la suma de ataques entre clanes supera 16';
    else if (sumaBar > sumaAt) alarmaGlobal = 'la suma de barcos entre clanes supera la de ataques';
    else if (sumaFame > _limitesFameSemanaClan_(sumaAt, 0).max) alarmaGlobal = 'la suma de fame entre clanes supera el maximo posible';
    // §PF302 (criterio 14 de §PF160): pasados los topes, la suma de los clanes no puede superar el valor de perfil de RoyaleAPI (el perfil puede ser mayor: la diferencia es
    // el clan Externo). Si lo supera, los valores se contradicen y va a revisión manual. Con barcos sin dato la suma es solo un piso, y un piso que ya pasa el perfil también contradice.
    var pf = datos.perfil;
    if (!alarmaGlobal && pf) {
      if (typeof pf.ataquesSemana === 'number' && sumaAt > pf.ataquesSemana) alarmaGlobal = 'la suma de ataques de los clanes (' + sumaAt + ') supera el valor de perfil de RoyaleAPI (' + pf.ataquesSemana + ')';
      else if (typeof pf.barcos === 'number' && sumaBar > pf.barcos) alarmaGlobal = 'la suma de barcos de los clanes (' + sumaBar + ') supera el valor de perfil de RoyaleAPI (' + pf.barcos + ')';
      else if (typeof pf.fame === 'number' && sumaFame > pf.fame) alarmaGlobal = 'la suma de medallas de los clanes (' + sumaFame + ') supera el valor de perfil de RoyaleAPI (' + pf.fame + ')';
    }
  }

  // Paso 4: armar la salida (reglas 5 y 6).
  for (var m = 0; m < correcciones.length; m++) {
    var cm = correcciones[m];
    if (estado[m] !== 'ok') { resultado.clanes.push(parcial[m]); continue; }
    if (alarmaGlobal) { resultado.clanes.push(alarma(cm.clanTag, alarmaGlobal)); continue; }
    var h = cm.hoja || {};
    if (!h.tieneFilas) {
      resultado.clanes.push({ clanTag: cm.clanTag, accion: 'reconstruir', motivo: 'el clan no tiene filas esa semana en la hoja',
        escribir: { ataques: cm.ataques, fame: cm.fame, barcos: (cm.barcos === undefined ? null : cm.barcos) }, delta: null, baja: false,
        revision: { tipo: null, motivo: '' } });
      continue;
    }
    var barcosNuevo = (cm.barcos === null || cm.barcos === undefined) ? null : cm.barcos;
    var dAt = cm.ataques - (Number(h.ataques) || 0);
    var dFa = cm.fame - (Number(h.fame) || 0);
    var dBa = barcosNuevo === null ? null : barcosNuevo - (Number(h.barcos) || 0);
    var cambia = dAt !== 0 || dFa !== 0 || (dBa !== null && dBa !== 0);
    var baja = dAt < 0 || dFa < 0 || (dBa !== null && dBa < 0);
    resultado.clanes.push({
      clanTag: cm.clanTag,
      accion: cambia ? 'aplicar' : 'sin-cambio',
      motivo: cambia ? (baja ? 'la correccion baja algun valor de la hoja' : 'la hoja queda con el valor de la correccion') : 'la hoja ya coincide',
      escribir: cambia ? { ataques: cm.ataques, fame: cm.fame, barcos: barcosNuevo } : null,
      delta: cambia ? { ataques: dAt, fame: dFa, barcos: dBa } : null,
      baja: baja,
      revision: baja ? { tipo: 'informativo', motivo: 'la correccion baja valores de la hoja' } : { tipo: null, motivo: '' }
    });
  }
  return resultado;
}

/**
 * _indexarFilasJugadorSemanaPorClan_(filas, temporada, semana, tag) [→ Contexto_Base_Web.md §18B017]
 */
function _indexarFilasJugadorSemanaPorClan_(filas, temporada, semana, tag) {
  var porClan = {};
  var tempN = String(temporada), semN = String(semana).trim(), tagN = String(tag).trim();
  for (var r = 0; r < filas.length; r++) {
    var f = filas[r];
    if (String(f[GC.TEMPORADA - 1]) !== tempN) continue;
    if (String(f[GC.TAG - 1]).trim() !== tagN) continue;
    if (String(f[GC.SEMANA - 1]).trim() !== semN) continue;
    var pIdx = Number(f[GC.PERIOD_IDX - 1]) || 0;
    var off = (pIdx % 7) - 3;
    if (off < 0 || off > 3) continue;
    var clan = String(f[GC.CLAN - 1] || '').trim();
    if (!porClan[clan]) porClan[clan] = {};
    var previo = porClan[clan][off];
    if (previo === undefined || pIdx > (Number(filas[previo][GC.PERIOD_IDX - 1]) || 0)) porClan[clan][off] = r;
  }
  return porClan;
}

/**
 * _resumenHojaParaReparto_(filas, porClan) [→ Contexto_Base_Web.md §18B018]
 */
function _resumenHojaParaReparto_(filas, porClan) {
  function num(v) { return Number(v) || 0; }
  var res = { ataquesHoja: 0, fameHoja: 0, barcosHoja: 0, ataquesDomingo: 0, fameDomingo: 0, barcosDomingo: 0, hayDomingo: false };
  var clanes = Object.keys(porClan);
  for (var c = 0; c < clanes.length; c++) {
    var mapa = porClan[clanes[c]];
    var offs = Object.keys(mapa).map(Number).sort(function (a, b) { return a - b; });
    var sumaHoy = 0;
    for (var i = 0; i < offs.length; i++) sumaHoy += num(filas[mapa[offs[i]]][GC.ATAQUES_HOY - 1]);
    var ult = filas[mapa[offs[offs.length - 1]]];
    var sem = ult[GC.ATAQUES_SEM - 1];
    var semNum = (sem === '' || sem === null || sem === undefined) ? sumaHoy : Math.max(num(sem), sumaHoy);
    res.ataquesHoja += semNum;
    res.fameHoja += num(ult[GC.FAME - 1]);
    res.barcosHoja += num(ult[GC.BARCOS - 1]);
    if (mapa[3] !== undefined) {
      res.hayDomingo = true;
      var dom = filas[mapa[3]];
      var offPrevio = -1;
      for (var j = 0; j < offs.length; j++) { if (offs[j] < 3) offPrevio = offs[j]; }
      var fPrev = 0, bPrev = 0;
      if (offPrevio >= 0) { var p = filas[mapa[offPrevio]]; fPrev = num(p[GC.FAME - 1]); bPrev = num(p[GC.BARCOS - 1]); }
      res.ataquesDomingo += num(dom[GC.ATAQUES_HOY - 1]);
      res.fameDomingo += Math.max(0, num(dom[GC.FAME - 1]) - fPrev);
      res.barcosDomingo += Math.max(0, num(dom[GC.BARCOS - 1]) - bPrev);
    }
  }
  return res;
}

/**
 * _elegirClanDestinoDomingo_(filas, porClan, ternaOrden, clanActual) [→ Contexto_Base_Web.md §18B019]
 */
function _elegirClanDestinoDomingo_(filas, porClan, ternaOrden, clanActual) {
  var cands = [];
  var clanes = Object.keys(porClan);
  for (var c = 0; c < clanes.length; c++) {
    var mapa = porClan[clanes[c]];
    if (mapa[3] === undefined) continue;
    var primerAtaque = Infinity, ataquesEseDia = 0, primeraFila = Infinity;
    for (var o = 0; o <= 3; o++) {
      var idx = mapa[o];
      if (idx === undefined) continue;
      if (o < primeraFila) primeraFila = o;
      var a = Number(filas[idx][GC.ATAQUES_HOY - 1]) || 0;
      if (a > 0 && o < primerAtaque) { primerAtaque = o; ataquesEseDia = a; }
    }
    var ti = (ternaOrden || []).indexOf(clanes[c]);
    cands.push({ clan: clanes[c], k: [primerAtaque, -ataquesEseDia, primeraFila, (clanes[c] === clanActual ? 0 : 1), (ti < 0 ? 99 : ti)] });
  }
  if (!cands.length) return null;
  cands.sort(function (x, y) {
    for (var q = 0; q < x.k.length; q++) {
      if (x.k[q] < y.k[q]) return -1;
      if (x.k[q] > y.k[q]) return 1;
    }
    return String(x.clan).localeCompare(String(y.clan));
  });
  return cands[0].clan;
}

/**
 * _aplicarRepartoDomingoSinClanTagAFuente_(fuente, temporadaPropia, semana, tag, valores, opciones, stats) [→ Contexto_Base_Web.md §18B020]
 */
function _aplicarRepartoDomingoSinClanTagAFuente_(fuente, temporadaPropia, semana, tag, valores, opciones, stats) {
  opciones = opciones || {};
  stats = stats || {};
  var filas = fuente.filas;
  var porClan = _indexarFilasJugadorSemanaPorClan_(filas, temporadaPropia, semana, tag);
  if (!Object.keys(porClan).length) return { estado: 'sin-filas', decision: null, clanDestino: null, escrito: false };

  function suma(campo) { stats[campo] = (stats[campo] || 0) + 1; }
  function revisar(tipo, motivo, detalle) {
    if (!opciones.revision) return;
    opciones.revision.push({ temporada: temporadaPropia, semana: semana, tag: tag, nombre: opciones.nombre || '', tipo: tipo, motivo: motivo, detalle: detalle });
  }

  var res = _resumenHojaParaReparto_(filas, porClan);
  var base = 'RoyaleAPI ataques=' + valores.ataquesSemana + ' fame=' + valores.fame + ' barcos=' +
    ((valores.barcos === null || valores.barcos === undefined) ? 'sin dato' : valores.barcos) +
    '; hoja semana ataques=' + res.ataquesHoja + ' fame=' + res.fameHoja + ' barcos=' + res.barcosHoja +
    '; domingo ataques=' + res.ataquesDomingo + ' fame=' + res.fameDomingo + ' barcos=' + res.barcosDomingo;

  if (!res.hayDomingo) {
    suma('repDomPendientes');
    Logger.log('[Reparto domingo] PENDIENTE T' + temporadaPropia + ' S' + semana + ' ' + tag +
      ': ningun clan tiene fila de domingo (semana en curso o sin registrar). ' + base);
    revisar('pendiente', 'no hay fila de domingo para acreditar', base);
    return { estado: 'sin-domingo', decision: null, clanDestino: null, escrito: false };
  }

  var d = _repartoDomingoSinClanTag_({
    ataquesRoyale: valores.ataquesSemana, fameRoyale: valores.fame,
    barcosRoyale: (valores.barcos === undefined ? null : valores.barcos),
    ataquesHoja: res.ataquesHoja, fameHoja: res.fameHoja, barcosHoja: res.barcosHoja,
    ataquesDomingo: res.ataquesDomingo, fameDomingo: res.fameDomingo, barcosDomingo: res.barcosDomingo
  });

  var etiqueta = '[Reparto domingo] T' + temporadaPropia + ' S' + semana + ' ' + tag + ': ' + d.accion +
    (d.tipo ? ' (' + d.tipo + ')' : '') + ' - ' + d.motivo + '. ';

  if (d.accion === 'alarma') {
    suma('repDomAlarmas');
    Logger.log(etiqueta + 'ALARMA, no se escribe nada. ' + base);
    revisar('alarma', d.motivo, base);
    return { estado: 'decidido', decision: d, clanDestino: null, escrito: false };
  }
  if (d.accion === 'nada') {
    suma('repDomNada');
    if (d.motivo.indexOf('clanes ajenos') >= 0) {
      Logger.log(etiqueta + base);
      revisar('informativo', d.motivo, base + '; descartado ataques=' + d.descartado.ataques + ' fame=' + d.descartado.fame);
    }
    return { estado: 'decidido', decision: d, clanDestino: null, escrito: false };
  }

  // accion === 'acreditar'
  var ternaOrden = opciones.ternaOrden || [];
  var clanActual = opciones.clanActual;
  if (clanActual === undefined) {
    clanActual = '';
    try { clanActual = _buscarDatosJugadorParaReconstruccion(tag).clan || ''; } catch (eClan) { clanActual = ''; }
  }
  var clanDestino = _elegirClanDestinoDomingo_(filas, porClan, ternaOrden, clanActual);
  var barcosAcred = (d.barcos !== null) ? d.barcos : (d.barcosPosibles.length ? d.barcosPosibles[0] : 0);
  var detalleAcred = base + '; acreditado ataques=' + d.ataques + ' fame=' + d.fame + ' barcos=' + barcosAcred +
    (d.barcos === null ? ' (barcos posibles: ' + d.barcosPosibles.join('/') + ')' : '') +
    '; descartado ataques=' + d.descartado.ataques + ' fame=' + d.descartado.fame + '; clan=' + clanDestino;

  suma('repDomAcreditadas');
  suma(d.tipo === 'exacto' ? 'repDomExactas' : 'repDomEstimadas');
  Logger.log(etiqueta + (opciones.soloInforme ? 'INFORME (no se escribe). ' : 'Escrito. ') + detalleAcred);
  if (d.tipo !== 'exacto') revisar('estimado', d.motivo, detalleAcred);

  if (opciones.soloInforme) return { estado: 'decidido', decision: d, clanDestino: clanDestino, escrito: false };

  var rowIdx = porClan[clanDestino][3];
  var fila = filas[rowIdx];
  fila[GC.ATAQUES_HOY - 1] = (Number(fila[GC.ATAQUES_HOY - 1]) || 0) + d.ataques;
  fila[GC.ATAQUES_SEM - 1] = (Number(fila[GC.ATAQUES_SEM - 1]) || 0) + d.ataques;
  fila[GC.FAME - 1]        = (Number(fila[GC.FAME - 1]) || 0) + d.fame;
  fila[GC.BARCOS - 1]      = (Number(fila[GC.BARCOS - 1]) || 0) + barcosAcred;
  _marcarOrigenCorregido(filas, { 3: rowIdx });
  return { estado: 'decidido', decision: d, clanDestino: clanDestino, escrito: true };
}

/**
 * _evaluarCorreccionConClanTagSemana_(filas, temporada, semana, tag, v, opciones) [→ Contexto_Base_Web.md §18B026]
 */
function _evaluarCorreccionConClanTagSemana_(filas, temporada, semana, tag, v, opciones) {
  opciones = opciones || {};
  var ternaTags = opciones.ternaTags || CFG.TERNA_TAGS;
  var nombres = opciones.nombresPorTag || _mapaNombresClanTerna_(ternaTags);
  var porClan = _indexarFilasJugadorSemanaPorClan_(filas, temporada, semana, tag);
  var entradas = ((v && v.filasPorClan) ? v.filasPorClan : []).filter(function (x) { return x.clanTag !== ''; });
  var problemas = [];
  var correcciones = [];
  var conCorreccion = {};
  var incompleto = false;
  var i;

  function resumenClan(nombreClan) {
    var sub = {};
    sub[nombreClan] = porClan[nombreClan];
    var r = _resumenHojaParaReparto_(filas, sub);
    return { ataques: r.ataquesHoja, fame: r.fameHoja, barcos: r.barcosHoja };
  }

  var sinNombre = ternaTags.filter(function (t) { return !nombres[t]; });
  if (sinNombre.length) {
    incompleto = true;
    problemas.push({ clanTag: sinNombre.join(','), tipo: 'alarma', motivo: 'no se pudo resolver el nombre de un clan Terna',
      detalle: 'sin nombre (o ambiguo): ' + sinNombre.join(', ') + '. No se decide para esos clanes y no se debe escribir.' });
  }

  for (i = 0; i < entradas.length; i++) {
    var e = entradas[i];
    conCorreccion[e.clanTag] = true;
    var hoja = { tieneFilas: false, ataques: 0, fame: 0, barcos: 0 };
    if (ternaTags.indexOf(e.clanTag) >= 0) {
      var nom = nombres[e.clanTag] || '';
      if (!nom) continue; // ya quedo anotado arriba; este clan no se decide
      if (porClan[nom]) {
        var rc = resumenClan(nom);
        hoja = { tieneFilas: true, ataques: rc.ataques, fame: rc.fame, barcos: rc.barcos };
      }
    }
    correcciones.push({ clanTag: e.clanTag, ataques: e.ataquesSemana, fame: e.fame,
      barcos: (e.barcos === null || e.barcos === undefined) ? null : e.barcos, hoja: hoja });
  }

  var otros = [];
  var nombresMapeados = {};
  for (i = 0; i < ternaTags.length; i++) {
    var tt = ternaTags[i];
    var nn = nombres[tt] || '';
    if (nn) nombresMapeados[nn] = true;
    if (conCorreccion[tt] || !nn || !porClan[nn]) continue;
    var ro = resumenClan(nn);
    otros.push({ clanTag: tt, ataques: ro.ataques, fame: ro.fame, barcos: ro.barcos });
  }
  Object.keys(porClan).forEach(function (nombreFila) {
    if (!nombresMapeados[nombreFila]) {
      problemas.push({ clanTag: '', tipo: 'informativo', motivo: 'clan de la hoja que no coincide con ningun clan Terna',
        detalle: 'la hoja tiene filas de este jugador y semana en el clan «' + nombreFila + '», que no corresponde a ningun nombre de clan Terna; no cuenta para el tope entre clanes' });
    }
  });

  var decision = _decidirCorreccionConClanTag_({ ternaTags: ternaTags, correcciones: correcciones, otrosClanesHoja: otros, perfil: (v && v.perfil) ? v.perfil : null });

  var revisiones = [];
  function agregarRevision(tipo, motivo, detalle) {
    revisiones.push({ temporada: temporada, semana: semana, tag: tag, nombre: opciones.nombre || '', tipo: tipo, motivo: motivo, detalle: detalle });
  }
  for (i = 0; i < decision.clanes.length; i++) {
    var c = decision.clanes[i];
    if (c.revision && c.revision.tipo) {
      agregarRevision(c.revision.tipo, c.revision.motivo,
        'clan=' + c.clanTag + '; accion=' + c.accion + '; ' + c.motivo +
        (c.delta ? '; delta ataques=' + c.delta.ataques + ' fame=' + c.delta.fame + ' barcos=' + (c.delta.barcos === null ? 'sin dato' : c.delta.barcos) : ''));
    }
  }
  for (i = 0; i < problemas.length; i++) agregarRevision(problemas[i].tipo, problemas[i].motivo, problemas[i].detalle);

  return { decision: decision, problemas: problemas, incompleto: incompleto, otrosClanesHoja: otros, revisiones: revisiones };
}

// RAMA CON ClanTag -- SEGUNDA PARTE, SEGUNDO TRAMO (Fase 15, Tanda 3, sub-tanda 3.3c-2b, [→ Contexto_Base_Web.md §18B028]
/**
 * _ataquesPorDiaEntreClanes_(filas, temporada, semana, tag) [→ Contexto_Base_Web.md §18B029]
 */
function _ataquesPorDiaEntreClanes_(filas, temporada, semana, tag) {
  var dias = { 0: 0, 1: 0, 2: 0, 3: 0 };
  var porClan = _indexarFilasJugadorSemanaPorClan_(filas, temporada, semana, tag);
  Object.keys(porClan).forEach(function (clan) {
    var mapa = porClan[clan];
    Object.keys(mapa).forEach(function (o) { dias[o] += Number(filas[mapa[o]][GC.ATAQUES_HOY - 1]) || 0; });
  });
  return dias;
}

/**
 * _problemasFilasClan_(filas, offsets) [→ Contexto_Base_Web.md §18B030]
 */
function _problemasFilasClan_(filas, offsets) {
  var problemas = [];
  var offs = Object.keys(offsets).map(Number).sort(function (a, b) { return a - b; });
  var fameAnt = 0, barcosAnt = 0;
  for (var i = 0; i < offs.length; i++) {
    var f = filas[offsets[offs[i]]];
    var at = Number(f[GC.ATAQUES_HOY - 1]);
    var fame = Number(f[GC.FAME - 1]) || 0;
    var barcos = Number(f[GC.BARCOS - 1]) || 0;
    if (!isFinite(at) || at % 1 !== 0 || at < 0 || at > FAME_MAZOS_POR_DIA) problemas.push('dia ' + offs[i] + ': ataques del dia fuera de 0..' + FAME_MAZOS_POR_DIA + ' (' + f[GC.ATAQUES_HOY - 1] + ')');
    if (fame < fameAnt) problemas.push('dia ' + offs[i] + ': la fame acumulada baja (' + fameAnt + ' -> ' + fame + ')');
    if (barcos < barcosAnt) problemas.push('dia ' + offs[i] + ': los barcos acumulados bajan (' + barcosAnt + ' -> ' + barcos + ')');
    if (barcos - barcosAnt > at) problemas.push('dia ' + offs[i] + ': mas barcos que ataques en el dia (' + (barcos - barcosAnt) + ' > ' + at + ')');
    fameAnt = Math.max(fameAnt, fame); barcosAnt = Math.max(barcosAnt, barcos);
  }
  return problemas;
}

/**
 * _ajustarSemanaDeUnClan_(filas, offsets, valores, opciones) [→ Contexto_Base_Web.md §18B031]
 */
function _ajustarSemanaDeUnClan_(filas, offsets, valores, opciones) {
  opciones = opciones || {};
  // Reparto conjunto (§PF122): si ninguna combinacion de la tabla cuadra, no se toca nada y se avisa.
  var rep = _repartirSemanaConjunto_(filas, offsets, valores);
  if (!rep.ok) {
    Logger.log('[Reparto conjunto] SIN CAMBIOS: ' + rep.motivo + '. No se toca esta semana del clan.');
    // §PF302: quien llama (_aplicarCorreccionConClanTagAFuente_) lo manda a revisión manual con el motivo real, no con el aviso genérico de la comprobación (b).
    if (opciones.conflictosReparto) opciones.conflictosReparto.push({ crr: rep.crr || '', motivo: rep.motivo });
    return false;
  }
  var offsOrd = Object.keys(offsets).map(Number).sort(function (a, b) { return b - a; });
  var ultima = filas[offsets[offsOrd[0]]];
  var semAnterior = ultima[GC.ATAQUES_SEM - 1];
  ultima[GC.ATAQUES_SEM - 1] = valores.ataquesSemana;
  var semCambio = String(semAnterior) !== String(valores.ataquesSemana);
  if (opciones.temporadaRoyaleApi) {
    for (var i = 0; i < offsOrd.length; i++) filas[offsets[offsOrd[i]]][GC.TEMPORADA_2 - 1] = opciones.temporadaRoyaleApi;
  }
  var huboCambio = rep.huboCambio || semCambio;
  if (huboCambio) _marcarOrigenCorregido(filas, offsets);
  return huboCambio;
}

/**
 * _reconstruirSemanaDeUnClanDesdeCero_(fuente, temporadaPropia, semana, tag, valores, opciones, nombreClan,… [→ Contexto_Base_Web.md §18B032]
 */
function _reconstruirSemanaDeUnClanDesdeCero_(fuente, temporadaPropia, semana, tag, valores, opciones, nombreClan, nombreJugador, clanTag) {
  var temp = { tipo: fuente.tipo, filas: [] };
  // §PF402: aqui el clan ya se conoce (nombreClan); se pasa para que la reconstruccion no dependa del Directorio. Se restaura al terminar porque `opciones` se comparte con quien llama.
  var opcionesRec = opciones || {};
  var clanNombrePrevio = opcionesRec.clanNombre, clanTagPrevio = opcionesRec.clanTag;
  if (nombreClan) opcionesRec.clanNombre = nombreClan;
  if (clanTag) opcionesRec.clanTag = clanTag; // 7-nov-2026 (tanda 7): el Tag del clan de esta semana
  var offsTemp;
  var fuenteEvPrevia = opcionesRec.fuenteEvidencia;
  opcionesRec.fuenteEvidencia = fuente; // §PF436: `temp` está vacía; la presencia se decide con las filas reales de la fuente
  try { offsTemp = _reconstruirSemanaDesdeCero(temp, temporadaPropia, semana, tag, valores, opcionesRec); }
  finally { opcionesRec.clanNombre = clanNombrePrevio; opcionesRec.clanTag = clanTagPrevio; opcionesRec.fuenteEvidencia = fuenteEvPrevia; }
  if (!offsTemp) return {}; // sin combinacion (§PF122): no se escribe nada; la comprobacion (b) de quien llama lo revierte y lo avisa
  for (var i = 0; i < temp.filas.length; i++) {
    temp.filas[i][GC.CLAN - 1] = nombreClan;
    if (clanTag) temp.filas[i][GC.CLAN_TAG - 1] = _normalizarClanTagCorreccion(clanTag); // 7-nov-2026 (tanda 7)
    if (nombreJugador) temp.filas[i][GC.NOMBRE - 1] = nombreJugador;
  }
  var base = fuente.filas.length;
  for (var j = 0; j < temp.filas.length; j++) fuente.filas.push(temp.filas[j]);
  var res = {};
  Object.keys(offsTemp).forEach(function (o) { res[o] = base + offsTemp[o]; });
  return res;
}

/**
 * _aplicarCorreccionConClanTagAFuente_(fuente, offsetsPorClave, temporadaPropia, semana, tag, v, opciones, stats) [→ Contexto_Base_Web.md §18B033]
 */
function _aplicarCorreccionConClanTagAFuente_(fuente, offsetsPorClave, temporadaPropia, semana, tag, v, opciones, stats) {
  opciones = opciones || {};
  stats = stats || {};
  var filas = fuente.filas;
  var ternaTags = CFG.TERNA_TAGS.slice();
  var nombres = opciones.nombresPorTag || _mapaNombresClanTerna_(ternaTags);
  var etq = '[Con ClanTag] T' + temporadaPropia + ' S' + semana + ' ' + tag + ': ';
  var resultado = { modo: 'con-clantag', huboCambio: false };

  function suma(campo, n) { stats[campo] = (stats[campo] || 0) + (n === undefined ? 1 : n); }
  var porClan = _indexarFilasJugadorSemanaPorClan_(filas, temporadaPropia, semana, tag);
  var nombreJugador = '';
  Object.keys(porClan).forEach(function (cn) {
    Object.keys(porClan[cn]).forEach(function (o) {
      var nm = String(filas[porClan[cn][o]][GC.NOMBRE - 1] || '').trim();
      if (!nombreJugador && nm) nombreJugador = nm;
    });
  });
  function revisar(tipo, motivo, detalle) {
    if (!opciones.revision) return;
    opciones.revision.push({ temporada: temporadaPropia, semana: semana, tag: tag, nombre: nombreJugador, tipo: tipo, motivo: motivo, detalle: detalle });
  }

  var ev = _evaluarCorreccionConClanTagSemana_(filas, temporadaPropia, semana, tag, v,
    { ternaTags: ternaTags, nombresPorTag: nombres, nombre: nombreJugador });
  if (opciones.revision) { for (var q = 0; q < ev.revisiones.length; q++) opciones.revision.push(ev.revisiones[q]); }

  var sinTag = ((v && v.filasPorClan) ? v.filasPorClan : []).filter(function (x) { return x.clanTag === ''; });
  if (sinTag.length) {
    suma('ccMezcladas');
    var detMezcla = sinTag.map(function (x) { return 'ataques=' + x.ataquesSemana + ' fame=' + x.fame + ' barcos=' + (x.barcos === null || x.barcos === undefined ? 'sin dato' : x.barcos); }).join(' | ');
    Logger.log(etq + 'AVISO: hay correcciones sin ClanTag mezcladas con otras que si lo traen; las que no traen ClanTag NO se aplican. ' + detMezcla);
    revisar('alarma', 'correcciones sin ClanTag mezcladas con otras que traen ClanTag', 'no se aplican las que no traen ClanTag: ' + detMezcla);
  }

  if (ev.incompleto) {
    suma('ccIncompletos');
    Logger.log(etq + 'INCOMPLETO (nombre de clan Terna sin resolver): no se escribe nada. ' +
      ev.problemas.filter(function (p) { return p.tipo === 'alarma'; }).map(function (p) { return p.detalle; }).join(' '));
    return resultado;
  }

  var aEscribir = [];
  for (var i = 0; i < ev.decision.clanes.length; i++) {
    var c = ev.decision.clanes[i];
    if (c.accion === 'aplicar' || c.accion === 'reconstruir') aEscribir.push(c);
    else if (c.accion === 'sin-cambio') suma('ccSinCambio');
    else if (c.accion === 'ignorar') suma('ccIgnoradas');
    else if (c.accion === 'alarma') { suma('ccAlarmas'); Logger.log(etq + 'ALARMA clan ' + c.clanTag + ': ' + c.motivo + '. No se escribe ese clan.'); }
  }
  if (!aEscribir.length) return resultado;

  // Copia de seguridad para poder devolver todo si la comprobacion final falla.
  var n0 = filas.length;
  var copia = {};
  Object.keys(porClan).forEach(function (cn) {
    Object.keys(porClan[cn]).forEach(function (o) { var ix = porClan[cn][o]; copia[ix] = filas[ix].slice(); });
  });
  var diasAntes = _ataquesPorDiaEntreClanes_(filas, temporadaPropia, semana, tag);
  var cambioAlgo = false;
  // §PF302: fallos del reparto de cada clan (por ejemplo el conflicto con los JSON de CurrentRiverRace), para mandarlos a revisión manual con su motivo real.
  var conflictosReparto = [];
  var opcionesReparto = {};
  Object.keys(opciones).forEach(function (kk) { opcionesReparto[kk] = opciones[kk]; });
  opcionesReparto.conflictosReparto = conflictosReparto;
  var problemasAntes = {};
  var offsetsEscritos = {}; // clanTag -> { offsetDia: rowIdx } de las filas que quedaron escritas
  var sinPresenciaClanes = {}; // §PF436: clanes donde no se reconstruyó por falta de evidencia de presencia
  for (var pa = 0; pa < aEscribir.length; pa++) {
    var nomPa = nombres[aEscribir[pa].clanTag];
    if (aEscribir[pa].accion === 'aplicar') problemasAntes[aEscribir[pa].clanTag] = _problemasFilasClan_(filas, porClan[nomPa]);
  }
  function devolver() {
    Object.keys(copia).forEach(function (ix) { for (var k = 0; k < copia[ix].length; k++) filas[ix][k] = copia[ix][k]; });
    filas.length = n0;
  }

  for (var e = 0; e < aEscribir.length; e++) {
    var ce = aEscribir[e];
    var nombreClan = nombres[ce.clanTag];
    var valores = { ataquesSemana: ce.escribir.ataques, fame: ce.escribir.fame, barcos: ce.escribir.barcos };
    if (ce.accion === 'aplicar') {
      if (_ajustarSemanaDeUnClan_(filas, porClan[nombreClan], valores, opcionesReparto)) cambioAlgo = true;
      offsetsEscritos[ce.clanTag] = porClan[nombreClan];
    } else {
      opcionesReparto.sinPresenciaReconstruccion = false;
      offsetsEscritos[ce.clanTag] = _reconstruirSemanaDeUnClanDesdeCero_(fuente, temporadaPropia, semana, tag, valores, opcionesReparto, nombreClan, nombreJugador, ce.clanTag);
      if (opcionesReparto.sinPresenciaReconstruccion) {
        // §PF436: sin evidencia de presencia en este clan esa semana: no se crean filas, no es un error de reparto; se avisa y las comprobaciones de abajo lo saltan.
        sinPresenciaClanes[ce.clanTag] = true;
        offsetsEscritos[ce.clanTag] = {};
        suma('ccSinPresencia');
        Logger.log(etq + 'Sin presencia en el clan ' + ce.clanTag + ': no se reconstruye (' + opcionesReparto.detallePresenciaReconstruccion + ').');
        revisar('alarma', 'presencia no establecida: no se crearon las filas (reconstruccion)', 'clan=' + ce.clanTag + '; ataques=' + valores.ataquesSemana + ' fame=' + valores.fame + ' barcos=' + (valores.barcos === null || valores.barcos === undefined ? 'sin dato' : valores.barcos) + '; ' + opcionesReparto.detallePresenciaReconstruccion);
        continue;
      }
      cambioAlgo = true;
    }
  }

  // Comprobacion (a): tope de 4 mazos por dia entre clanes.
  var diasDespues = _ataquesPorDiaEntreClanes_(filas, temporadaPropia, semana, tag);
  var excede = [];
  for (var d = 0; d <= 3; d++) {
    if (diasDespues[d] > FAME_MAZOS_POR_DIA && diasDespues[d] > diasAntes[d]) excede.push('dia ' + d + ': ' + diasAntes[d] + ' -> ' + diasDespues[d]);
  }
  if (excede.length) {
    devolver();
    suma('ccRevertidos');
    var mot1 = 'la correccion deja mas de ' + FAME_MAZOS_POR_DIA + ' ataques en un dia sumando clanes';
    Logger.log(etq + 'REVERTIDO: ' + mot1 + ' (' + excede.join('; ') + '). No se escribe nada para este jugador y semana.');
    revisar('alarma', mot1, excede.join('; ') + '; clanes: ' + aEscribir.map(function (x) { return x.clanTag; }).join(','));
    return resultado;
  }

  // Comprobacion (b): la hoja debe haber quedado con el valor de cada clan escrito.
  var ev2 = _evaluarCorreccionConClanTagSemana_(filas, temporadaPropia, semana, tag, v,
    { ternaTags: ternaTags, nombresPorTag: nombres, nombre: nombreJugador });
  var noQuedo = [];
  for (var x = 0; x < aEscribir.length; x++) {
    if (sinPresenciaClanes[aEscribir[x].clanTag]) continue; // §PF436
    var hallado = null;
    for (var y = 0; y < ev2.decision.clanes.length; y++) { if (ev2.decision.clanes[y].clanTag === aEscribir[x].clanTag) hallado = ev2.decision.clanes[y]; }
    if (!hallado || hallado.accion !== 'sin-cambio') noQuedo.push(aEscribir[x].clanTag + (hallado ? ' (' + hallado.accion + ': ' + hallado.motivo + ')' : ''));
  }
  if (noQuedo.length) {
    devolver();
    suma('ccRevertidos');
    var conflictosCrr = conflictosReparto.filter(function (x) { return x.crr === 'conflicto'; });
    if (conflictosCrr.length) {
      // §PF302: el reparto no escribió porque lo que dice RoyaleAPI no cabe en lo que muestran los JSON de CurrentRiverRace: revisión manual con el motivo real.
      suma('ccConflictoCrr');
      var mot2c = 'conflicto con CurrentRiverRace: revision manual';
      var det2c = conflictosCrr.map(function (x) { return x.motivo; }).join(' | ');
      Logger.log(etq + 'REVERTIDO: ' + mot2c + ': ' + det2c + '. No se escribe nada para este jugador y semana.');
      revisar('alarma', mot2c, det2c);
      return resultado;
    }
    var mot2 = 'la hoja no quedo con el valor de la correccion (no caben los valores en las filas del clan)';
    Logger.log(etq + 'REVERTIDO: ' + mot2 + ': ' + noQuedo.join('; ') + '. No se escribe nada para este jugador y semana.');
    revisar('alarma', mot2, noQuedo.join('; ') + (conflictosReparto.length ? '; reparto: ' + conflictosReparto.map(function (x) { return x.motivo; }).join(' | ') : ''));
    return resultado;
  }

  // Comprobacion (c): las filas escritas deben ser validas (solo cuentan los problemas que no estaban antes).
  var invalidos = [];
  for (var w = 0; w < aEscribir.length; w++) {
    var prev = problemasAntes[aEscribir[w].clanTag] || [];
    var ahora = _problemasFilasClan_(filas, offsetsEscritos[aEscribir[w].clanTag]);
    for (var u = 0; u < ahora.length; u++) { if (prev.indexOf(ahora[u]) < 0) invalidos.push(aEscribir[w].clanTag + ' ' + ahora[u]); }
  }
  if (invalidos.length) {
    devolver();
    suma('ccRevertidos');
    var mot3 = 'la escritura dejaria valores invalidos en las filas del clan';
    Logger.log(etq + 'REVERTIDO: ' + mot3 + ': ' + invalidos.join('; ') + '. No se escribe nada para este jugador y semana.');
    revisar('alarma', mot3, invalidos.join('; '));
    return resultado;
  }

  for (var z = 0; z < aEscribir.length; z++) {
    if (sinPresenciaClanes[aEscribir[z].clanTag]) continue; // §PF436
    suma(aEscribir[z].accion === 'aplicar' ? 'ccAplicadas' : 'ccReconstruidas');
    Logger.log(etq + (aEscribir[z].accion === 'aplicar' ? 'Escrito clan ' : 'Reconstruido clan ') + aEscribir[z].clanTag +
      ': ataques=' + aEscribir[z].escribir.ataques + ' fame=' + aEscribir[z].escribir.fame + ' barcos=' +
      (aEscribir[z].escribir.barcos === null ? 'sin dato (no se toca)' : aEscribir[z].escribir.barcos) +
      (aEscribir[z].baja ? ' (BAJO valores de la hoja)' : ''));
  }
  var clave = String(tag).trim() + '|' + String(semana).trim();
  if (!offsetsPorClave[clave]) {
    var porClan2 = _indexarFilasJugadorSemanaPorClan_(filas, temporadaPropia, semana, tag);
    var m = {};
    Object.keys(porClan2).forEach(function (cn) { Object.keys(porClan2[cn]).forEach(function (o) { if (m[o] === undefined) m[o] = porClan2[cn][o]; }); });
    offsetsPorClave[clave] = m;
  }
  resultado.huboCambio = cambioAlgo;
  return resultado;
}

// ----- Battlelog contra guerra -----

/** Tag en mayusculas y con «#»; vacio si no hay. */
function _blgNormalizarTag_(t) {
  var s = String(t === undefined || t === null ? '' : t).trim().toUpperCase();
  if (!s) return '';
  return s.charAt(0) === '#' ? s : '#' + s;
}

/** Numero o null si la celda esta vacia o no es un numero. */
function _blgNumero_(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  var n = Number(v);
  return isNaN(n) ? null : n;
}

/**
 * _blgParsearBattleTime_(texto) [→ Contexto_Base_Web.md §18B036]
 */
function _blgParsearBattleTime_(texto) {
  var m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.(\d{1,3}))?Z$/.exec(
    String(texto === undefined || texto === null ? '' : texto).trim());
  if (!m) return null;
  var y = +m[1], mo = +m[2], d = +m[3], h = +m[4], mi = +m[5], s = +m[6];
  var ms = m[7] ? +((m[7] + '00').slice(0, 3)) : 0;
  var t = Date.UTC(y, mo - 1, d, h, mi, s, ms);
  var f = new Date(t);
  if (f.getUTCFullYear() !== y || f.getUTCMonth() !== mo - 1 || f.getUTCDate() !== d ||
      f.getUTCHours() !== h || f.getUTCMinutes() !== mi || f.getUTCSeconds() !== s) return null;
  return t;
}

/**
 * _blgLimitesValidos_(limites) [→ Contexto_Base_Web.md §18B037]
 */
function _blgLimitesValidos_(limites) {
  if (!Array.isArray(limites) || limites.length !== BLG_DIAS_GUERRA + 1) return false;
  for (var i = 0; i < limites.length; i++) {
    var l = limites[i];
    if (!l || typeof l.lo !== 'number' || typeof l.hi !== 'number' || isNaN(l.lo) || isNaN(l.hi) || l.lo > l.hi) return false;
    if (i > 0 && limites[i - 1].hi > l.lo) return false;
  }
  return true;
}

/**
 * _blgLimitesDiasGuerra_(fechaJueves, opciones) [→ Contexto_Base_Web.md §18B038]
 */
function _blgLimitesDiasGuerra_(fechaJueves, opciones) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fechaJueves === undefined || fechaJueves === null ? '' : fechaJueves).trim());
  if (!m) return null;
  var base = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  var f = new Date(base);
  if (f.getUTCFullYear() !== +m[1] || f.getUTCMonth() !== +m[2] - 1 || f.getUTCDate() !== +m[3]) return null;
  if (f.getUTCDay() !== 4) return null; // 4 = jueves
  var limites = [];
  if (opciones && opciones.cambios !== undefined && opciones.cambios !== null) {
    if (!Array.isArray(opciones.cambios)) return null;
    for (var c = 0; c < opciones.cambios.length; c++) {
      var cc = opciones.cambios[c];
      limites.push(cc ? { lo: cc.lo, hi: cc.hi } : cc);
    }
  } else {
    var v = (opciones && opciones.ventana) || BLG_VENTANA_CAMBIO_UTC;
    if (typeof v.desde !== 'number' || typeof v.hasta !== 'number' || isNaN(v.desde) || isNaN(v.hasta) ||
        v.desde < 0 || v.hasta > 24 || v.desde > v.hasta) return null;
    for (var i = 0; i <= BLG_DIAS_GUERRA; i++) {
      limites.push({ lo: base + i * 86400000 + v.desde * 3600000, hi: base + i * 86400000 + v.hasta * 3600000 });
    }
  }
  return _blgLimitesValidos_(limites) ? limites : null;
}

/**
 * _blgDiaDeBatalla_(ms, limites) [→ Contexto_Base_Web.md §18B039]
 */
function _blgDiaDeBatalla_(ms, limites) {
  var invalido = { estado: 'invalido', dia: null, candidatos: [], puedeSerFuera: false };
  if (typeof ms !== 'number' || isNaN(ms) || !_blgLimitesValidos_(limites)) return invalido;
  var n = BLG_DIAS_GUERRA;
  if (ms < limites[0].lo || ms >= limites[n].hi) return { estado: 'fuera', dia: null, candidatos: [], puedeSerFuera: true };
  for (var k = 0; k <= n; k++) {
    if (ms >= limites[k].lo && ms < limites[k].hi) {
      var cand = [];
      var fuera = false;
      if (k - 1 >= 0) cand.push(k - 1); else fuera = true;
      if (k <= n - 1) cand.push(k); else fuera = true;
      return { estado: 'ambiguo', dia: null, candidatos: cand, puedeSerFuera: fuera };
    }
    if (k < n && ms >= limites[k].hi && ms < limites[k + 1].lo) {
      return { estado: 'seguro', dia: k, candidatos: [k], puedeSerFuera: false };
    }
  }
  return invalido; // inalcanzable con limites validos
}

/** Lista ordenada y sin repetidos. */
function _blgUnicosOrdenados_(lista) {
  var vistos = {};
  var salida = [];
  for (var i = 0; i < lista.length; i++) {
    if (!vistos[lista[i]]) { vistos[lista[i]] = true; salida.push(lista[i]); }
  }
  salida.sort(function (a, b) { return a - b; });
  return salida;
}

/**
 * _blgDesgloseVacio_() — 9-nov-2026 (§PF437, fase 1). Desglose por puntuación en ceros (campos de BLG_DESGLOSE_CAMPOS). [→ Contexto_Base_Web.md §PF437]
 */
function _blgDesgloseVacio_() {
  var d = {};
  for (var i = 0; i < BLG_DESGLOSE_CAMPOS.length; i++) d[BLG_DESGLOSE_CAMPOS[i]] = 0;
  return d;
}

/**
 * _blgClasificarBatallaGuerra_(fila) [→ Contexto_Base_Web.md §18B040]
 */
function _blgClasificarBatallaGuerra_(fila) {
  if (!Array.isArray(fila)) return { ok: false, motivo: 'la fila no es una lista' };
  var celda = fila[BLG_COL.TIPO];
  var tipo = String(celda === undefined || celda === null ? '' : celda).trim();

  if (tipo === 'riverRacePvP') {
    var pr = _blgNumero_(fila[BLG_COL.CORONAS_PROPIAS]);
    var ri = _blgNumero_(fila[BLG_COL.CORONAS_RIVAL]);
    var fame;
    if (pr !== null && ri !== null && pr > ri) fame = [FAME_PVP_GANA];
    else if (pr !== null && ri !== null && pr < ri) fame = [FAME_PVP_PIERDE];
    else fame = [FAME_PVP_PIERDE, FAME_PVP_GANA];
    var dgPvp = _blgDesgloseVacio_(); // §PF437
    if (pr !== null && ri !== null && pr > ri) dgPvp.pvp200 = 1;
    else if (pr !== null && ri !== null && pr < ri) dgPvp.pvp100 = 1;
    else dgPvp.sinResolver = 1;
    return { ok: true, tipo: 'pvp', mazosPosibles: [1], famePosibles: fame, barcos: 0, exacto: fame.length === 1, incompleto: false, desglose: dgPvp };
  }

  if (tipo === 'boatBattle') {
    var ladoCel = fila[BLG_COL.LADO_BARCO];
    var lado = String(ladoCel === undefined || ladoCel === null ? '' : ladoCel).trim().toLowerCase();
    if (lado === 'defender') {
      return { ok: true, tipo: 'defensaBarco', mazosPosibles: [0], famePosibles: [0], barcos: 0, exacto: true, incompleto: false };
    }
    if (lado === '') {
      return { ok: true, tipo: 'barcoSinLado', mazosPosibles: [0], famePosibles: [0], barcos: 0, exacto: true, incompleto: false };
    }
    var g = String(fila[BLG_COL.BARCO_GANADO] === undefined || fila[BLG_COL.BARCO_GANADO] === null ? '' : fila[BLG_COL.BARCO_GANADO])
      .trim().toLowerCase();
    var fameB;
    if (g === 'sí' || g === 'si') fameB = [FAME_BARCO_GANA];
    else if (g === 'no') fameB = [FAME_BARCO_PIERDE];
    else fameB = [FAME_BARCO_PIERDE, FAME_BARCO_GANA];
    var dgBarco = _blgDesgloseVacio_(); // §PF437
    if (g === 'sí' || g === 'si') dgBarco.barco125 = 1;
    else if (g === 'no') dgBarco.barco75 = 1;
    else dgBarco.sinResolver = 1;
    return { ok: true, tipo: 'barco', mazosPosibles: [1], famePosibles: fameB, barcos: 1, exacto: fameB.length === 1, incompleto: false, desglose: dgBarco };
  }

  if (tipo.indexOf('riverRaceDuel') === 0) {
    var rondasTxt = String(fila[BLG_COL.RONDAS_DUELO] === undefined || fila[BLG_COL.RONDAS_DUELO] === null ? '' : fila[BLG_COL.RONDAS_DUELO]).trim();
    var rondas = [];
    var legible = rondasTxt !== '';
    if (legible) {
      var partes = rondasTxt.split('/');
      for (var p = 0; p < partes.length; p++) {
        var mm = /^\s*(\d+|\?)\s+vs\s+(\d+|\?)\s*$/.exec(partes[p]);
        if (!mm) { legible = false; break; }
        rondas.push([mm[1] === '?' ? null : +mm[1], mm[2] === '?' ? null : +mm[2]]);
      }
    }
    if (!legible || (rondas.length !== 2 && rondas.length !== 3)) {
      var todas = [];
      for (var d = 0; d < FAME_DUELO_RESULTADOS.length; d++) todas.push(FAME_DUELO_RESULTADOS[d].fame);
      var dgSinLeer = _blgDesgloseVacio_(); // §PF437
      dgSinLeer.duelosSinLeer = 1;
      return { ok: true, tipo: 'duelo', mazosPosibles: [2, 3], famePosibles: _blgUnicosOrdenados_(todas), barcos: 0, exacto: false, incompleto: true, desglose: dgSinLeer };
    }
    var sumas = [0];
    var dgDuelo = _blgDesgloseVacio_(); // §PF437
    for (var r = 0; r < rondas.length; r++) {
      var a = rondas[r][0], b = rondas[r][1];
      var valores;
      if (a !== null && b !== null && a > b) { valores = [BLG_FAME_RONDA_DUELO_GANA]; dgDuelo.duelo250++; }
      else if (a !== null && b !== null && a < b) { valores = [BLG_FAME_RONDA_DUELO_PIERDE]; dgDuelo.duelo100++; }
      else { valores = [BLG_FAME_RONDA_DUELO_PIERDE, BLG_FAME_RONDA_DUELO_GANA]; dgDuelo.sinResolver++; }
      var nuevas = [];
      for (var s = 0; s < sumas.length; s++) for (var v = 0; v < valores.length; v++) nuevas.push(sumas[s] + valores[v]);
      sumas = nuevas;
    }
    var fameD = _blgUnicosOrdenados_(sumas);
    return { ok: true, tipo: 'duelo', mazosPosibles: [rondas.length], famePosibles: fameD, barcos: 0, exacto: fameD.length === 1, incompleto: false, desglose: dgDuelo };
  }

  if (tipo.indexOf('riverRace') === 0) return { ok: false, motivo: 'tipo de guerra no reconocido: ' + tipo };
  return { ok: false, noEsGuerra: true };
}

/** Bucket vacio de un dia y clan (o de los clanes ajenos). */
function _blgBucketVacio_() {
  var b = { batallas: 0, mazosMin: 0, mazosMax: 0, fameMin: 0, fameMax: 0, pvp: 0, duelos: 0, barcos: 0, exacto: true, desgloseExacto: true };
  for (var i = 0; i < BLG_DESGLOSE_CAMPOS.length; i++) b[BLG_DESGLOSE_CAMPOS[i]] = 0; // §PF437
  return b;
}

/** Suma una batalla clasificada a un bucket y deja «exacto» al dia. */
function _blgSumarEnBucket_(bucket, c) {
  bucket.batallas += 1;
  bucket.mazosMin += c.mazosPosibles[0];
  bucket.mazosMax += c.mazosPosibles[c.mazosPosibles.length - 1];
  bucket.fameMin += c.famePosibles[0];
  bucket.fameMax += c.famePosibles[c.famePosibles.length - 1];
  if (c.tipo === 'pvp') bucket.pvp += 1;
  else if (c.tipo === 'duelo') bucket.duelos += 1;
  else if (c.tipo === 'barco') bucket.barcos += 1;
  bucket.exacto = bucket.mazosMin === bucket.mazosMax && bucket.fameMin === bucket.fameMax;
  // §PF437: desglose por puntuación; desgloseExacto = todos los ataques del bucket tienen resultado conocido y rondas legibles.
  var dg = c.desglose || {};
  for (var i = 0; i < BLG_DESGLOSE_CAMPOS.length; i++) bucket[BLG_DESGLOSE_CAMPOS[i]] += (dg[BLG_DESGLOSE_CAMPOS[i]] || 0);
  bucket.desgloseExacto = bucket.sinResolver === 0 && bucket.duelosSinLeer === 0;
}

/** Suma el bucket b en el bucket destino. */
function _blgSumarBuckets_(destino, b) {
  destino.batallas += b.batallas;
  destino.mazosMin += b.mazosMin;
  destino.mazosMax += b.mazosMax;
  destino.fameMin += b.fameMin;
  destino.fameMax += b.fameMax;
  destino.pvp += b.pvp;
  destino.duelos += b.duelos;
  destino.barcos += b.barcos;
  destino.exacto = destino.mazosMin === destino.mazosMax && destino.fameMin === destino.fameMax;
  for (var i = 0; i < BLG_DESGLOSE_CAMPOS.length; i++) destino[BLG_DESGLOSE_CAMPOS[i]] += (b[BLG_DESGLOSE_CAMPOS[i]] || 0); // §PF437
  destino.desgloseExacto = destino.sinResolver === 0 && destino.duelosSinLeer === 0;
}

function _blgBucketsDelDia_() {
  var l = [];
  for (var i = 0; i < BLG_DIAS_GUERRA; i++) l.push(_blgBucketVacio_());
  return l;
}

/**
 * _blgResumirBatallasJugador_(filas, tag, limites, opciones) [→ Contexto_Base_Web.md §18B041]
 */
function _blgResumirBatallasJugador_(filas, tag, limites, opciones) {
  var tagN = _blgNormalizarTag_(tag);
  if (!tagN) return { ok: false, motivo: 'falta el Tag del jugador' };
  if (!opciones || !Array.isArray(opciones.ternaTags)) return { ok: false, motivo: 'falta opciones.ternaTags (lista de clanes Terna)' };
  if (!_blgLimitesValidos_(limites)) return { ok: false, motivo: 'limites de dia no validos' };
  if (!Array.isArray(filas)) return { ok: false, motivo: 'filas no es una lista' };

  var terna = {};
  for (var t = 0; t < opciones.ternaTags.length; t++) {
    var tn = _blgNormalizarTag_(opciones.ternaTags[t]);
    if (tn) terna[tn] = true;
  }

  var res = {
    ok: true, tag: tagN, porClanDia: {}, ajenasPorDia: _blgBucketsDelDia_(), porDia: [],
    ambiguas: [], ajenasAmbiguas: [], fueraDeGuerra: [], conflictos: [], invalidas: [],
    duplicadas: 0, noGuerra: 0, deOtroTag: 0, descartadas: { clanAjeno: 0, sinClan: 0 },
    defensasBarco: 0, barcosSinLado: 0
  };

  // Paso 1: validar, quedarse con las filas del Tag y agrupar por clave de duplicado.
  var grupos = {};
  var orden = [];
  for (var i = 0; i < filas.length; i++) {
    var f = filas[i];
    if (!Array.isArray(f) || f.length < BLG_COL.ULTIMA_COMPARABLE + 1) {
      res.invalidas.push({ indice: i, motivo: 'fila con menos columnas de las esperadas' });
      continue;
    }
    if (_blgNormalizarTag_(f[BLG_COL.TAG]) !== tagN) { res.deOtroTag++; continue; }
    var clasif = _blgClasificarBatallaGuerra_(f);
    if (!clasif.ok) {
      if (clasif.noEsGuerra) res.noGuerra++;
      else res.invalidas.push({ indice: i, motivo: clasif.motivo });
      continue;
    }
    var bt = String(f[BLG_COL.BATTLETIME] === undefined || f[BLG_COL.BATTLETIME] === null ? '' : f[BLG_COL.BATTLETIME]).trim();
    var ms = _blgParsearBattleTime_(bt);
    if (ms === null) { res.invalidas.push({ indice: i, motivo: 'battleTime no valido: ' + bt }); continue; }
    var tipo = String(f[BLG_COL.TIPO]).trim();
    var clave = bt + '|' + tipo + '|' + tagN;
    var partes = [];
    for (var c = BLG_COL.PRIMERA_COMPARABLE; c <= BLG_COL.ULTIMA_COMPARABLE; c++) {
      var cel = f[c];
      partes.push(cel === undefined || cel === null ? '' : String(cel).trim());
    }
    var firma = partes.join('\u0001');
    if (!grupos[clave]) {
      grupos[clave] = { fila: f, clasif: clasif, ms: ms, battleTime: bt, firma: firma, conflicto: false };
      orden.push(clave);
    } else if (grupos[clave].firma === firma) {
      res.duplicadas++;
    } else {
      grupos[clave].conflicto = true;
    }
  }

  // Paso 2: clasificar cada batalla unica.
  for (var k = 0; k < orden.length; k++) {
    var g = grupos[orden[k]];
    if (g.conflicto) { res.conflictos.push(orden[k]); continue; }
    var dia = _blgDiaDeBatalla_(g.ms, limites);
    var clanTag = _blgNormalizarTag_(g.fila[BLG_COL.CLAN_TAG]);
    var esTerna = clanTag !== '' && terna[clanTag] === true;
    var cl = g.clasif;
    // NUEVO (4-oct-2026): defensas de barco y barcos sin lado no son mazos, fame ni barcos de nadie; se cuentan aparte [→ Contexto_Base_Web.md §18B042]
    var dentroSemana = (dia.estado !== 'fuera' && dia.estado !== 'invalido');
    if (cl.tipo === 'defensaBarco') { if (dentroSemana) res.defensasBarco++; continue; }
    if (cl.tipo === 'barcoSinLado') { if (dentroSemana) res.barcosSinLado++; continue; }
    var item = {
      clave: orden[k], battleTime: g.battleTime, clanTag: clanTag,
      clanNombre: String(g.fila[BLG_COL.CLAN_NOMBRE] === undefined || g.fila[BLG_COL.CLAN_NOMBRE] === null ? '' : g.fila[BLG_COL.CLAN_NOMBRE]).trim(),
      tipo: cl.tipo, mazosMin: cl.mazosPosibles[0], mazosMax: cl.mazosPosibles[cl.mazosPosibles.length - 1],
      fameMin: cl.famePosibles[0], fameMax: cl.famePosibles[cl.famePosibles.length - 1], barcos: cl.barcos,
      desglose: cl.desglose // §PF437: para ubicarlo cuando se decida el día
    };
    if (dia.estado === 'invalido') { res.invalidas.push({ indice: -1, motivo: 'no se pudo ubicar el dia de ' + orden[k] }); continue; }
    if (dia.estado === 'fuera') { res.fueraDeGuerra.push(item); continue; }
    if (!esTerna) {
      if (clanTag === '') res.descartadas.sinClan++; else res.descartadas.clanAjeno++;
      if (dia.estado === 'seguro') _blgSumarEnBucket_(res.ajenasPorDia[dia.dia], cl);
      else { item.candidatos = dia.candidatos; item.puedeSerFuera = dia.puedeSerFuera; res.ajenasAmbiguas.push(item); }
      continue;
    }
    if (dia.estado === 'ambiguo') {
      item.candidatos = dia.candidatos;
      item.puedeSerFuera = dia.puedeSerFuera;
      res.ambiguas.push(item);
      continue;
    }
    if (!res.porClanDia[clanTag]) res.porClanDia[clanTag] = _blgBucketsDelDia_();
    _blgSumarEnBucket_(res.porClanDia[clanTag][dia.dia], cl);
  }

  // Paso 3: totales por dia entre los clanes Terna y los ajenos (para el tope de 4 mazos).
  for (var d = 0; d < BLG_DIAS_GUERRA; d++) {
    var ternaDia = _blgBucketVacio_();
    Object.keys(res.porClanDia).forEach(function (cn) { _blgSumarBuckets_(ternaDia, res.porClanDia[cn][d]); });
    var ajenasDia = res.ajenasPorDia[d];
    var minTotal = ternaDia.mazosMin + ajenasDia.mazosMin;
    res.porDia.push({
      terna: ternaDia, ajenas: ajenasDia,
      mazosMin: minTotal, mazosMax: ternaDia.mazosMax + ajenasDia.mazosMax,
      excedeTope: minTotal > FAME_MAZOS_POR_DIA
    });
  }
  return res;
}

/**
 * _blgInicioDelLog_(battlelog) [→ Contexto_Base_Web.md §18B043]
 */
function _blgInicioDelLog_(battlelog) {
  if (!Array.isArray(battlelog)) return null;
  var menor = null;
  for (var i = 0; i < battlelog.length; i++) {
    var ms = _blgParsearBattleTime_(battlelog[i] && battlelog[i].battleTime);
    if (ms !== null && (menor === null || ms < menor)) menor = ms;
  }
  return menor;
}

/**
 * _blgCoberturaDia_(dia, limites, inicioLogMs, descargaMs) [→ Contexto_Base_Web.md §18B044]
 */
function _blgCoberturaDia_(dia, limites, inicioLogMs, descargaMs) {
  if (typeof dia !== 'number' || dia % 1 !== 0 || dia < 0 || dia >= BLG_DIAS_GUERRA || !_blgLimitesValidos_(limites)) return 'sin-dato';
  if (typeof inicioLogMs !== 'number' || isNaN(inicioLogMs) || typeof descargaMs !== 'number' || isNaN(descargaMs)) return 'sin-dato';
  var inicio = limites[dia];
  var fin = limites[dia + 1];
  if (descargaMs < inicio.lo) return 'futuro';
  if (inicioLogMs <= inicio.lo) return descargaMs >= fin.hi ? 'completa' : 'en-curso';
  if (inicioLogMs < fin.hi) return 'parcial';
  return 'ninguna';
}

/**
 * _blgDescargaMsDeNombreArchivo_(nombre) [→ Contexto_Base_Web.md §18B046]
 */
function _blgDescargaMsDeNombreArchivo_(nombre) {
  var m = /^(\d{2})-(\d{2})-(\d{4}) (\d{2})\.(\d{2}) - /.exec(String(nombre === null || nombre === undefined ? '' : nombre));
  if (!m) return null;
  var dd = Number(m[1]), mm = Number(m[2]), yy = Number(m[3]), hh = Number(m[4]), mi = Number(m[5]);
  var ms = Date.UTC(yy, mm - 1, dd, hh + 5, mi);
  var chk = new Date(ms - 5 * 3600000);
  if (chk.getUTCFullYear() !== yy || chk.getUTCMonth() !== mm - 1 || chk.getUTCDate() !== dd ||
      chk.getUTCHours() !== hh || chk.getUTCMinutes() !== mi) return null;
  return ms;
}

/**
 * _blgMejorCobertura_(dia, limites, logs) [→ Contexto_Base_Web.md §18B047]
 */
function _blgMejorCobertura_(dia, limites, logs) {
  var mejor = 'sin-dato';
  var n = 0;
  if (!Array.isArray(logs)) return { estado: mejor, n: 0 };
  for (var i = 0; i < logs.length; i++) {
    var lg = logs[i];
    if (!lg || typeof lg !== 'object') continue;
    n++;
    var est = _blgCoberturaDia_(dia, limites, lg.inicioMs, lg.descargaMs);
    if ((BLG_COBERTURA_RANGO[est] || 0) > (BLG_COBERTURA_RANGO[mejor] || 0)) mejor = est;
  }
  return { estado: mejor, n: n };
}

/**
 * _blgEtiquetaCobertura_(estado) [→ Contexto_Base_Web.md §18B048]
 */
function _blgEtiquetaCobertura_(estado) {
  switch (estado) {
    case 'completa':
      // CAMBIO (4-oct-2026, parte 59; corrige lo anterior, regla 9): ya NO es firme. Con los JSON reales se vio que el log [→ Contexto_Base_Web.md §18B049]
      return { firme: false, prio: 2, texto: 'NO CONCLUYENTE (el JSON actual cubre ese dia completo pero el log suele perder batallas; no se puede afirmar que la hoja tenga de mas)' };
    case 'en-curso':
      return { firme: false, prio: 2, texto: 'NO CONCLUYENTE (el JSON actual cubre hasta su descarga y ese dia aun no habia terminado)' };
    case 'parcial':
      return { firme: false, prio: 2, texto: 'NO CONCLUYENTE (el JSON actual empieza dentro de ese dia)' };
    case 'ninguna':
      return { firme: false, prio: 2, texto: 'NO CONCLUYENTE (el JSON actual no llega hasta ese dia)' };
    case 'futuro':
      return { firme: false, prio: 2, texto: 'NO CONCLUYENTE (el JSON se descargo antes de ese dia)' };
    case 'sin-medir':
      return { firme: false, prio: 2, texto: 'NO CONCLUYENTE (se acabo el tiempo para leer JSON en esta ejecucion; volver a correr el informe)' };
    default:
      return { firme: false, prio: 2, texto: 'NO CONCLUYENTE (no hay JSON legible de ese Tag para medir la cobertura)' };
  }
}

/**
 * _blgLeerLogsDeArchivos_(archivos) [→ Contexto_Base_Web.md §18B050]
 */
function _blgLeerLogsDeArchivos_(archivos) {
  var res = { logs: [], errores: 0, leidos: 0 };
  if (!Array.isArray(archivos)) return res;
  for (var i = 0; i < archivos.length; i++) {
    var a = archivos[i];
    try {
      var descargaMs = _blgDescargaMsDeNombreArchivo_(a.nombre);
      var datos = JSON.parse(a.file.getBlob().getDataAsString());
      res.leidos++;
      var inicioMs = _blgInicioDelLog_(datos);
      if (descargaMs === null || inicioMs === null) { res.errores++; continue; }
      res.logs.push({ inicioMs: inicioMs, descargaMs: descargaMs });
    } catch (e) {
      res.errores++;
    }
  }
  return res;
}

/**
 * _blgDecidirAmbiguas_(resumen) [→ Contexto_Base_Web.md §18B052]
 */
function _blgDecidirAmbiguas_(resumen) {
  if (!resumen || resumen.ok !== true || !Array.isArray(resumen.ambiguas) ||
      !Array.isArray(resumen.porDia) || resumen.porDia.length !== BLG_DIAS_GUERRA) {
    return { ok: false, motivo: 'resumen no valido (se espera el resultado de _blgResumirBatallasJugador_)' };
  }
  var salida = { ok: true, decisiones: [], diaUnico: 0, fuera: 0, sinDecidir: 0, imposibles: 0 };
  for (var i = 0; i < resumen.ambiguas.length; i++) {
    var a = resumen.ambiguas[i];
    var cand = [];
    var caben = [];
    var lista = Array.isArray(a.candidatos) ? a.candidatos : [];
    for (var c = 0; c < lista.length; c++) {
      var d = lista[c];
      if (typeof d !== 'number' || d % 1 !== 0 || d < 0 || d >= BLG_DIAS_GUERRA) continue;
      cand.push(d);
      if (resumen.porDia[d].mazosMin + a.mazosMin <= FAME_MAZOS_POR_DIA) caben.push(d);
    }
    var puedeFuera = a.puedeSerFuera === true;
    var opciones = caben.length + (puedeFuera ? 1 : 0);
    var r = {
      clave: a.clave, clanTag: a.clanTag, battleTime: a.battleTime, tipo: a.tipo,
      mazosMin: a.mazosMin, mazosMax: a.mazosMax, candidatos: cand, puedeSerFuera: puedeFuera,
      caben: caben, resultado: '', dia: null, motivo: ''
    };
    if (opciones === 0) {
      r.resultado = 'imposible';
      r.motivo = 'no cabe en ningun dia posible (pasaria de ' + FAME_MAZOS_POR_DIA + ' mazos)';
      salida.imposibles++;
    } else if (opciones === 1) {
      if (caben.length === 1) {
        r.resultado = 'dia-unico';
        r.dia = caben[0];
        r.motivo = 'solo ese dia tiene cupo';
        salida.diaUnico++;
      } else {
        r.resultado = 'fuera';
        r.motivo = 'los dias de guerra posibles no tienen cupo: es de fuera de la semana de guerra';
        salida.fuera++;
      }
    } else {
      r.resultado = 'sin-decidir';
      r.motivo = 'cabe en mas de una opcion: decidir con los contadores o revision manual';
      salida.sinDecidir++;
    }
    salida.decisiones.push(r);
  }
  return salida;
}

/**
 * _blgValoresHojaDeClan_(filas, idxPorDia) — 9-nov-2026 (§PF437, fase 2). Valores DIARIOS de la hoja Guerra para un jugador, una semana y un clan:
 * ataques del día, y fame y barcos del día (la hoja guarda acumulados de la semana; el día es la diferencia con la fila de ayer del mismo clan).
 * Es el mismo cálculo que hacía por dentro informeBattlelogContraGuerra(), movido aquí sin cambios para que el CSV de desglose use exactamente lo mismo.
 * idxPorDia = { 0..3: índice de la fila en `filas` } (resultado de _indexarFilasJugadorSemanaPorClan_ para ese clan).
 * Devuelve { ataques[4], fameBarcos[4], noComparar[4], domCalculado, domNoCalculable }; null en el día sin fila. Domingo con AtaquesHoy en 0:
 * se calcula con AtaquesSemana contra el sábado, o queda en null con noComparar[3] = true. [→ Contexto_Base_Web.md §PF437]
 */
function _blgValoresHojaDeClan_(filas, idxPorDia) {
  var arr = [null, null, null, null];
  var arrFB = [null, null, null, null];
  var arrNo = [false, false, false, false];
  var domCalculado = 0, domNoCalculable = 0;
  for (var o = 0; o < BLG_DIAS_GUERRA; o++) {
    var idx = idxPorDia[o];
    if (idx === undefined) continue;
    var fila = filas[idx];
    arr[o] = Number(fila[GC.ATAQUES_HOY - 1]) || 0;
    // NUEVO (4-oct-2026, parte 59): el DOMINGO la ultima actualizacion de la fila ocurre despues del reinicio, cuando el [→ Contexto_Base_Web.md §18B059]
    if (o === BLG_DIAS_GUERRA - 1 && arr[o] === 0) {
      var idxSab = idxPorDia[o - 1];
      var semDom = _blgNumero_(fila[GC.ATAQUES_SEM - 1]);
      var semSab = idxSab === undefined ? null : _blgNumero_(filas[idxSab][GC.ATAQUES_SEM - 1]);
      // CORRECCION (4-oct-2026, regla 9, caso MiniCandre S1): el AtaquesSemana del sabado solo sirve de base si es [→ Contexto_Base_Web.md §18B060]
      var sumaJueSab = 0;
      for (var oo = 0; oo < o; oo++) sumaJueSab += (arr[oo] === null ? 0 : arr[oo]);
      var difDom = (semDom === null || semSab === null || semSab < sumaJueSab) ? null : semDom - semSab;
      if (difDom !== null && difDom >= 0 && difDom <= FAME_MAZOS_POR_DIA) {
        arr[o] = difDom;
        domCalculado++;
      } else {
        arr[o] = null;
        arrNo[o] = true;
        domNoCalculable++;
      }
    }
    // Fame y barcos de la hoja son ACUMULADOS de la semana por clan: el dia = acumulado de hoy menos el de la fila
    // de ayer del MISMO clan (0 si no hay fila de ayer), igual que Control (3.4). Nunca negativo.
    var idxAyer = o > 0 ? idxPorDia[o - 1] : undefined;
    var fAcum = _blgNumero_(fila[GC.FAME - 1]), bAcum = _blgNumero_(fila[GC.BARCOS - 1]);
    var fAyer = idxAyer === undefined ? 0 : _blgNumero_(filas[idxAyer][GC.FAME - 1]);
    var bAyer = idxAyer === undefined ? 0 : _blgNumero_(filas[idxAyer][GC.BARCOS - 1]);
    arrFB[o] = {
      fame: (fAcum === null || fAyer === null) ? null : Math.max(0, fAcum - fAyer),
      barcos: (bAcum === null || bAyer === null) ? null : Math.max(0, bAcum - bAyer)
    };
  }
  return { ataques: arr, fameBarcos: arrFB, noComparar: arrNo, domCalculado: domCalculado, domNoCalculable: domNoCalculable };
}

/**
 * _gdsValoresHojaDeClan_(filas, idxPorDia) — 10-nov-2026 (§PF445, puntos a y c). Valores DIARIOS de la hoja Guerra para Guerra_Desglose.csv. Solo los usa el desglose:
 * informeBattlelogContraGuerra() sigue con _blgValoresHojaDeClan_, que no cambió.
 * Diferencias con _blgValoresHojaDeClan_: (a) la base del acumulado es la ÚLTIMA fila anterior que exista del mismo clan, no solo la de ayer; si no hay ninguna, la base es 0 y la fila cubre desde el jueves.
 * span[o] = cuántos días cubre la fila (1 = normal; más de 1 = faltan filas en medio). Con span mayor que 1, ataques, fame y barcos son la SUMA de esos días: no se reparten entre días sin fila,
 * porque el acumulado de una fila sin fila previa puede traer más de un día o un día a medias (caso de Diana en T25 S1, §PF445).
 * (c) La regla de la cuenta semanal (AtaquesHoy en 0 y AtaquesSemana que avanza) vale de jueves a domingo y no solo el domingo; la diferencia semanal debe caber en 4 ataques por día cubierto
 * y la base semanal no puede ser menor que los ataques ya contados. Sin una diferencia válida: el domingo queda en null (como antes) y de jueves a sábado queda en 0 (como antes).
 * Con span mayor que 1 los ataques salen siempre de la diferencia semanal (AtaquesHoy es solo el último día); si no es válida, null.
 * enOtroClan (opcional) = [bool x4]: true si en ese día el jugador tiene fila en OTRO clan Terna esa semana. Un día así no es un hueco de este clan (el jugador estaba en el otro y el acumulado
 * de este clan arranca de cero al volver o llegar), así que no suma al span. Sin este dato, todo día sin fila cuenta como hueco.
 * Devuelve { ataques[4], fameBarcos[4], span[4] }: null (span 0) en el día sin fila. [→ Contexto_Base_Web.md §PF445]
 */
function _gdsValoresHojaDeClan_(filas, idxPorDia, enOtroClan) {
  var ataques = [null, null, null, null];
  var fameBarcos = [null, null, null, null];
  var span = [0, 0, 0, 0];
  var otro = Array.isArray(enOtroClan) ? enOtroClan : [];
  var anterior = null;   // { o, sem, fame, barcos }: la última fila existente antes del día que se calcula
  for (var o = 0; o < BLG_DIAS_GUERRA; o++) {
    var idx = idxPorDia[o];
    if (idx === undefined) continue;
    var fila = filas[idx];
    var sp = 1;   // este día, más los días sin fila de ningún clan entre la fila anterior (o el inicio de la semana) y este día
    for (var q = (anterior ? anterior.o : -1) + 1; q < o; q++) if (otro[q] !== true) sp++;
    span[o] = sp;
    var hoy = Number(fila[GC.ATAQUES_HOY - 1]) || 0;
    var sem = _blgNumero_(fila[GC.ATAQUES_SEM - 1]);
    var semBase = anterior ? anterior.sem : 0;
    var contados = 0;
    for (var oo = 0; oo < o; oo++) contados += (ataques[oo] === null ? 0 : ataques[oo]);
    var dif = (sem === null || semBase === null || semBase < contados) ? null : sem - semBase;
    var difValida = dif !== null && dif >= 0 && dif <= FAME_MAZOS_POR_DIA * sp;
    var a;
    if (sp > 1) {
      a = (difValida && dif >= hoy) ? dif : null;
    } else if (hoy !== 0) {
      a = hoy;
    } else if (difValida) {
      a = dif;
    } else {
      a = (o === BLG_DIAS_GUERRA - 1) ? null : 0;
    }
    var fAcum = _blgNumero_(fila[GC.FAME - 1]), bAcum = _blgNumero_(fila[GC.BARCOS - 1]);
    var fBase = anterior ? anterior.fame : 0, bBase = anterior ? anterior.barcos : 0;
    ataques[o] = a;
    fameBarcos[o] = {
      fame: (fAcum === null || fBase === null) ? null : Math.max(0, fAcum - fBase),
      barcos: (bAcum === null || bBase === null) ? null : Math.max(0, bAcum - bBase)
    };
    anterior = { o: o, sem: sem, fame: fAcum, barcos: bAcum };
  }
  return { ataques: ataques, fameBarcos: fameBarcos, span: span };
}

/**
 * _gdsTriplesDia_(esDomingo) — 10-nov-2026 (§PF445). Todas las ternas [ataques, fame, barcos] que puede dar UN día de guerra (0 a FAME_MAZOS_POR_DIA ataques), sin repetir. El domingo se
 * añade «ataques sin medallas» ([n, 0, 0]); de jueves a sábado no existen (§PF442). Se guarda en _GDS_TRIPLES_DIA_CACHE_.
 */
function _gdsTriplesDia_(esDomingo) {
  var clave = esDomingo ? 'd' : 'n';
  if (_GDS_TRIPLES_DIA_CACHE_[clave]) return _GDS_TRIPLES_DIA_CACHE_[clave];
  var vistos = { '0|0|0': true }, lista = [[0, 0, 0]];
  for (var a = 1; a <= FAME_MAZOS_POR_DIA; a++) {
    if (esDomingo) { vistos[a + '|0|0'] = true; lista.push([a, 0, 0]); }
    for (var b = 0; b <= a; b++) {
      var desc = _fameDescomposicionesDia_(a, b);
      for (var i = 0; i < desc.length; i++) {
        var k = a + '|' + desc[i].fame + '|' + b;
        if (vistos[k]) continue;
        vistos[k] = true;
        lista.push([a, desc[i].fame, b]);
      }
    }
  }
  _GDS_TRIPLES_DIA_CACHE_[clave] = lista;
  return lista;
}

/**
 * _gdsVariosDiasCabe_(ataques, fame, barcos, offFinal, span) — 10-nov-2026 (§PF445). ¿Pueden ser la suma de los span días que terminan en offFinal (0 jueves … 3 domingo) estos ataques, fame y barcos?
 * Suma de una terna por día (_gdsTriplesDia_). barcos null = no se sabe, vale cualquiera. Devuelve true, false, o null si algún dato no es válido.
 * Es una condición DÉBIL: que cabe no prueba que el reparto sea cierto, solo que no es imposible.
 */
function _gdsVariosDiasCabe_(ataques, fame, barcos, offFinal, span) {
  if (typeof ataques !== 'number' || typeof fame !== 'number' || isNaN(ataques) || isNaN(fame)) return null;
  if (ataques % 1 !== 0 || fame % 1 !== 0 || ataques < 0 || fame < 0 || typeof span !== 'number' || span < 1) return null;
  var hayBarcos = (typeof barcos === 'number' && !isNaN(barcos));
  if (hayBarcos && (barcos % 1 !== 0 || barcos < 0 || barcos > ataques)) return null;
  var estados = { '0|0|0': [0, 0, 0] };
  for (var d = offFinal - span + 1; d <= offFinal; d++) {
    var triples = _gdsTriplesDia_(d === BLG_DIAS_GUERRA - 1);
    var sig = {};
    var claves = Object.keys(estados);
    for (var s = 0; s < claves.length; s++) {
      var e = estados[claves[s]];
      for (var t = 0; t < triples.length; t++) {
        var a = e[0] + triples[t][0], f = e[1] + triples[t][1], b = e[2] + triples[t][2];
        if (a > ataques || f > fame || (hayBarcos && b > barcos)) continue;
        sig[a + '|' + f + '|' + b] = [a, f, b];
      }
    }
    estados = sig;
  }
  var fin = Object.keys(estados);
  for (var i = 0; i < fin.length; i++) {
    var x = estados[fin[i]];
    if (x[0] === ataques && x[1] === fame && (!hayBarcos || x[2] === barcos)) return true;
  }
  return false;
}

/**
 * _gdsDesgloseVariosDias_(dia, offFinal, span) — 10-nov-2026 (§PF445, punto b). Desglose de una fila cuyo acumulado cubre varios días porque faltan las filas de en medio (span mayor que 1).
 * dia = { ataques, fame, barcos } con la SUMA de esos días (de _gdsValoresHojaDeClan_). No reparte nada: las cantidades por puntuación quedan vacías.
 * FuenteDesglose: «Varios días» si la suma cabe (Combinaciones dice qué días cubre y si la cifra también cabría como un solo día), «Imposible» si no cabe o los valores no son válidos, «Sin dato» si falta ataques o fame.
 * Devuelve { valores, fuente, combinaciones, consistencia } como _gdsDesgloseDelDia_. [→ Contexto_Base_Web.md §PF445]
 */
function _gdsDesgloseVariosDias_(dia, offFinal, span) {
  var res = { valores: {}, fuente: '', combinaciones: '', consistencia: '' };
  for (var i = 0; i < GDS_CAMPOS_VALOR.length; i++) res.valores[GDS_CAMPOS_VALOR[i]] = '';
  if (dia.ataques === null || dia.fame === null) { res.fuente = 'Sin dato'; return res; }
  if (_gdsVariosDiasCabe_(dia.ataques, dia.fame, dia.barcos, offFinal, span) === true) {
    res.fuente = 'Varios días';
    res.combinaciones = 'suma de ' + span + ' días (' + GDS_DIAS[offFinal - span + 1] + '–' + GDS_DIAS[offFinal] + '), sin reparto por día';
    // Sin fila previa no se sabe si faltan días (hueco) o el jugador llegó tarde (un solo día): si la cifra también cabe como un solo día, se dice, pero no se reparte.
    var uno = _gdsCombinacionesDelDia_(dia.ataques, dia.fame, dia.barcos, offFinal === BLG_DIAS_GUERRA - 1);
    if (uno && uno.length) res.combinaciones += '; también cabe como un solo día';
  } else {
    res.fuente = 'Imposible';
  }
  return res;
}

/**
 * _blgCompararConHoja_(resumen, hojaPorClanDia) [→ Contexto_Base_Web.md §18B053]
 */
function _blgCompararConHoja_(resumen, hojaPorClanDia, opciones) {
  // NUEVO (4-oct-2026, tanda del domingo): opciones.noComparar = { '#CLAN': [bool x4] }. Un (clan, dia) marcado true [→ Contexto_Base_Web.md §18B054]
  var noComparar = (opciones && opciones.noComparar && typeof opciones.noComparar === 'object') ? opciones.noComparar : {};
  if (!resumen || resumen.ok !== true || !resumen.porClanDia || typeof resumen.porClanDia !== 'object') {
    return { ok: false, motivo: 'resumen no valido (se espera el resultado de _blgResumirBatallasJugador_)' };
  }
  if (!hojaPorClanDia || typeof hojaPorClanDia !== 'object' || Array.isArray(hojaPorClanDia)) {
    return { ok: false, motivo: 'hojaPorClanDia no es un objeto { clanTag: [4 dias] }' };
  }
  var hoja = {};
  var clanesHoja = Object.keys(hojaPorClanDia);
  for (var k = 0; k < clanesHoja.length; k++) {
    var tn = _blgNormalizarTag_(clanesHoja[k]);
    if (!tn) continue;
    var arr = hojaPorClanDia[clanesHoja[k]];
    if (!Array.isArray(arr) || arr.length !== BLG_DIAS_GUERRA) {
      return { ok: false, motivo: 'la hoja del clan ' + clanesHoja[k] + ' no trae ' + BLG_DIAS_GUERRA + ' dias' };
    }
    hoja[tn] = arr;
  }
  var union = {};
  Object.keys(hoja).forEach(function (t) { union[t] = true; });
  Object.keys(resumen.porClanDia).forEach(function (t) { union[t] = true; });
  var clanes = Object.keys(union).sort();
  var res = { ok: true, filas: [], cuenta: { compatible: 0, faltanEnHoja: 0, sinFilaHoja: 0, logMenor: 0 } };
  for (var c = 0; c < clanes.length; c++) {
    var clan = clanes[c];
    for (var d = 0; d < BLG_DIAS_GUERRA; d++) {
      var h = hoja[clan] ? _blgNumero_(hoja[clan][d]) : null;
      var b = (resumen.porClanDia[clan] && resumen.porClanDia[clan][d]) || _blgBucketVacio_();
      if (h === null && b.batallas === 0) continue;
      if (h === null && noComparar[clan] && noComparar[clan][d] === true) continue;
      var estado;
      var diferencia = 0;
      if (h === null) { estado = 'sin-fila-hoja'; diferencia = b.mazosMin; res.cuenta.sinFilaHoja++; }
      else if (b.mazosMin > h) { estado = 'faltan-en-hoja'; diferencia = b.mazosMin - h; res.cuenta.faltanEnHoja++; }
      else if (b.mazosMax < h) { estado = 'log-menor'; diferencia = h - b.mazosMax; res.cuenta.logMenor++; }
      else { estado = 'compatible'; res.cuenta.compatible++; }
      res.filas.push({
        clanTag: clan, dia: d, hoja: h, logMin: b.mazosMin, logMax: b.mazosMax,
        batallas: b.batallas, estado: estado, diferencia: diferencia
      });
    }
  }
  return res;
}

/**
 * _blgCompararFameBarcos_(resumen, hojaFameBarcos) [→ Contexto_Base_Web.md §18B055]
 */
function _blgCompararFameBarcos_(resumen, hojaFameBarcos) {
  if (!resumen || resumen.ok !== true || !resumen.porClanDia || typeof resumen.porClanDia !== 'object') {
    return { ok: false, motivo: 'resumen no valido (se espera el resultado de _blgResumirBatallasJugador_)' };
  }
  if (!hojaFameBarcos || typeof hojaFameBarcos !== 'object' || Array.isArray(hojaFameBarcos)) {
    return { ok: false, motivo: 'hojaFameBarcos no es un objeto { clanTag: [4 dias] }' };
  }
  var hoja = {};
  var claves = Object.keys(hojaFameBarcos);
  for (var k = 0; k < claves.length; k++) {
    var tn = _blgNormalizarTag_(claves[k]);
    if (!tn) continue;
    var arr = hojaFameBarcos[claves[k]];
    if (!Array.isArray(arr) || arr.length !== BLG_DIAS_GUERRA) {
      return { ok: false, motivo: 'la hoja del clan ' + claves[k] + ' no trae ' + BLG_DIAS_GUERRA + ' dias' };
    }
    hoja[tn] = arr;
  }
  var res = {
    ok: true, filas: [],
    cuenta: { fame: { compatible: 0, faltanEnHoja: 0, logMenor: 0 }, barcos: { compatible: 0, faltanEnHoja: 0, logMenor: 0 } }
  };
  var clanes = Object.keys(hoja).sort();
  for (var c = 0; c < clanes.length; c++) {
    var clan = clanes[c];
    for (var d = 0; d < BLG_DIAS_GUERRA; d++) {
      var x = hoja[clan][d];
      if (x === null || x === undefined || typeof x !== 'object') continue;
      var b = (resumen.porClanDia[clan] && resumen.porClanDia[clan][d]) || _blgBucketVacio_();
      var campos = [
        { campo: 'fame', hoja: _blgNumero_(x.fame), min: b.fameMin, max: b.fameMax },
        { campo: 'barcos', hoja: _blgNumero_(x.barcos), min: b.barcos, max: b.barcos }
      ];
      for (var q = 0; q < campos.length; q++) {
        var cp = campos[q];
        if (cp.hoja === null) continue;
        var estado, diferencia = 0;
        var cu = res.cuenta[cp.campo];
        if (cp.min > cp.hoja) { estado = 'faltan-en-hoja'; diferencia = cp.min - cp.hoja; cu.faltanEnHoja++; }
        else if (cp.max < cp.hoja) { estado = 'log-menor'; diferencia = cp.hoja - cp.max; cu.logMenor++; }
        else { estado = 'compatible'; cu.compatible++; }
        res.filas.push({
          clanTag: clan, dia: d, campo: cp.campo, hoja: cp.hoja, logMin: cp.min, logMax: cp.max,
          batallas: b.batallas, estado: estado, diferencia: diferencia
        });
      }
    }
  }
  return res;
}

/**
 * _blgFechaIsoDeDiaGuerra_(valor) [→ Contexto_Base_Web.md §18B056]
 */
function _blgFechaIsoDeDiaGuerra_(valor) {
  var y, mo, d;
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return '';
    var t = Utilities.formatDate(valor, 'America/Lima', 'yyyy-MM-dd');
    var mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
    if (!mt) return '';
    y = +mt[1]; mo = +mt[2]; d = +mt[3];
  } else {
    var s = String(valor === undefined || valor === null ? '' : valor).trim();
    var m1 = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s.*)?$/.exec(s);
    var m2 = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(s);
    if (m1) { d = +m1[1]; mo = +m1[2]; y = +m1[3]; }
    else if (m2) { y = +m2[1]; mo = +m2[2]; d = +m2[3]; }
    else return '';
  }
  var f = new Date(Date.UTC(y, mo - 1, d));
  if (f.getUTCFullYear() !== y || f.getUTCMonth() !== mo - 1 || f.getUTCDate() !== d) return '';
  return y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
}

/**
 * _blgJuevesDeSemana_(isoDia, offset) [→ Contexto_Base_Web.md §18B057]
 */
function _blgJuevesDeSemana_(isoDia, offset) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDia || ''));
  if (!m || typeof offset !== 'number' || offset % 1 !== 0 || offset < -3 || offset >= BLG_DIAS_GUERRA) return '';
  var ms = Date.UTC(+m[1], +m[2] - 1, +m[3]) - offset * 86400000;
  var f = new Date(ms);
  var mo = f.getUTCMonth() + 1, d = f.getUTCDate();
  return f.getUTCFullYear() + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
}

// ----- §PF437 fase 2: filas de Guerra_Desglose.csv (parte pura, sin Drive ni hojas) -----

/** _gdsFechaLima_(ms) — «dd/MM/aaaa HH:mm» en hora de Lima (UTC-5, sin horario de verano); '' si ms no es un número. */
function _gdsFechaLima_(ms) {
  if (typeof ms !== 'number' || isNaN(ms)) return '';
  var d = new Date(ms - 5 * 3600000);
  function z(n) { return (n < 10 ? '0' : '') + n; }
  return z(d.getUTCDate()) + '/' + z(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + z(d.getUTCHours()) + ':' + z(d.getUTCMinutes());
}

/**
 * _gdsCombinacionesDelDia_(ataques, fame, barcos) — §PF437 fase 2. TODAS las formas de repartir un día de guerra por puntuación que cuadran con los ataques, la fame y los barcos DEL DÍA
 * (los días de la hoja ya vienen como diferencia de acumulados, ver _blgValoresHojaDeClan_). Cada elemento: { duelo250, duelo100, pvp200, pvp100, barco125, barco75, sinFame }.
 * esDomingo (opcional): false para jueves a sábado, donde «sin medallas» no existe (§PF442); true o sin dato, como antes.
 * A diferencia de las letras a a f de §PF356, separa el duelo perdido (100) del PvP perdido (100). Reglas: un día sin ataques ni fame es todo ceros; un día con ataques y fame 0 son
 * ataques sin fame (todos o ninguno, §PF357 punto 9 a); si no, salen de _fameDescomposicionesDia_(). Sin dato de barcos se prueba con todos. Devuelve [] si ninguna cuadra,
 * o null si algún dato no es válido. [→ Contexto_Base_Web.md §PF437]
 */
function _gdsCombinacionesDelDia_(ataques, fame, barcos, esDomingo) {
  if (typeof ataques !== 'number' || typeof fame !== 'number' || isNaN(ataques) || isNaN(fame)) return null;
  if (ataques % 1 !== 0 || fame % 1 !== 0 || ataques < 0 || fame < 0 || ataques > FAME_MAZOS_POR_DIA) return null;
  var hayBarcos = (typeof barcos === 'number' && !isNaN(barcos));
  if (hayBarcos && (barcos % 1 !== 0 || barcos < 0 || barcos > ataques)) return null;
  var clave = ataques + '|' + fame + '|' + (hayBarcos ? barcos : 'x') + '|' + (esDomingo === false ? 'n' : 'd');
  if (_GDS_COMB_DIA_CACHE_[clave] !== undefined) return _GDS_COMB_DIA_CACHE_[clave];
  var salida = [];
  function cero() { return { duelo250: 0, duelo100: 0, pvp200: 0, pvp100: 0, barco125: 0, barco75: 0, sinFame: 0 }; }
  if (fame === 0) {
    // §PF442: los ataques sin medallas solo se dan el domingo; un día de jueves a sábado con ataques y fame 0 no tiene reparto posible (esDomingo === false). Sin ese dato (undefined) vale lo de antes.
    if (ataques === 0 || esDomingo !== false) {
      var c0 = cero();
      c0.sinFame = ataques;
      salida.push(c0);
    }
  } else {
    var bIni = hayBarcos ? barcos : 0, bFin = hayBarcos ? barcos : ataques, vistos = {};
    for (var b = bIni; b <= bFin; b++) {
      var desc = _fameDescomposicionesDia_(ataques, b);
      for (var i = 0; i < desc.length; i++) {
        var x = desc[i];
        if (x.fame !== fame) continue;
        var g = 0, pe = 0;
        if (x.duelo) { var pp = String(x.duelo).split('-'); g = Number(pp[0]); pe = Number(pp[1]); }
        var k = [g, pe, x.pvpGanados, x.pvpPerdidos, x.barcosGanados, x.barcosPerdidos].join(',');
        if (vistos[k]) continue;
        vistos[k] = true;
        var c = cero();
        c.duelo250 = g; c.duelo100 = pe; c.pvp200 = x.pvpGanados; c.pvp100 = x.pvpPerdidos; c.barco125 = x.barcosGanados; c.barco75 = x.barcosPerdidos;
        salida.push(c);
      }
    }
  }
  _GDS_COMB_DIA_CACHE_[clave] = salida;
  return salida;
}

/** _gdsTextoCombinaciones_(lista, max) — «duelo 2-0, PvP 1-1 | duelo 0-2, barco 1-1 | y 3 más». Cada par es «ganados-perdidos» (duelo: rondas). Lista vacía o null: ''. */
function _gdsTextoCombinaciones_(lista, max) {
  if (!lista || !lista.length) return '';
  var tope = max || GDS_MAX_COMBINACIONES_TEXTO;
  var partes = lista.slice(0, tope).map(function (c) {
    var t = [];
    if (c.duelo250 + c.duelo100 > 0) t.push('duelo ' + c.duelo250 + '-' + c.duelo100);
    if (c.pvp200 + c.pvp100 > 0) t.push('PvP ' + c.pvp200 + '-' + c.pvp100);
    if (c.barco125 + c.barco75 > 0) t.push('barco ' + c.barco125 + '-' + c.barco75);
    if (c.sinFame > 0) t.push('sin medallas ' + c.sinFame);
    return t.length ? t.join(', ') : 'sin ataques';
  });
  return partes.join(' | ') + (lista.length > tope ? ' | y ' + (lista.length - tope) + ' más' : '');
}

/**
 * _gdsDesgloseDelDia_(dia, bucket, pendiente) — §PF437 fase 2. Desglose por puntuación de UN día de UN clan.
 * dia = { ataques, fame, barcos } (valores del día de la hoja; null si no se pudieron calcular). bucket = resumen del battlelog de ese clan y día (_blgBucketVacio_) o null.
 * pendiente = true si en esa semana quedó una batalla del cambio de día sin ubicar para ese clan (el log puede tener más de lo que se contó).
 * esDomingo = true solo para el domingo (4.º día); false de jueves a sábado, donde no hay ataques sin medallas (§PF442).
 * Devuelve { valores: { duelo250, …, sinFame } (números, o '' si no se sabe), fuente, combinaciones, consistencia }. FuenteDesglose:
 *  «Battlelog»: el log tiene el desglose exacto y sus mazos son los ataques de la hoja (criterio 6 d de §PF437; el log es una cota inferior, §18B049, así que solo se acepta si no sobra ni falta ningún ataque).
 *  «Battlelog parcial»: el log trae menos mazos que la hoja, o no se pudo leer algún resultado: lo que muestra es una cota inferior.
 *  «Contradicción battlelog»: el log trae MÁS mazos que los ataques de la hoja.
 *  «Único» / «Posible» / «Imposible» / «Sin dato»: sin battlelog, solo con los valores de la hoja: una sola combinación, varias (se listan), ninguna (o valores que no pueden darse, como más barcos que ataques), o falta el valor de ataques o de fame.
 *  «Varios días» (§PF445): no sale de esta función sino de _gdsDesgloseVariosDias_, que _gdsConstruirFilas_ usa cuando la fila cubre más de un día porque faltan filas en medio y no hay battlelog de ese día.
 * consistencia compara fame y barcos del log exacto con los de la hoja: «Coincide», «Fame distinta», «Barcos distintos» o «Fame y barcos distintos» (no cambia FuenteDesglose, ver el criterio aceptado).
 */
function _gdsDesgloseDelDia_(dia, bucket, pendiente, esDomingo) {
  var res = { valores: {}, fuente: '', combinaciones: '', consistencia: '' };
  var i;
  for (i = 0; i < GDS_CAMPOS_VALOR.length; i++) res.valores[GDS_CAMPOS_VALOR[i]] = '';
  var comb = _gdsCombinacionesDelDia_(dia.ataques, dia.fame, dia.barcos, esDomingo);
  if (bucket && bucket.batallas > 0) {
    for (i = 0; i < GDS_CAMPOS_VALOR.length - 1; i++) res.valores[GDS_CAMPOS_VALOR[i]] = bucket[GDS_CAMPOS_VALOR[i]];
    var mazos = bucket.duelo250 + bucket.duelo100 + bucket.pvp200 + bucket.pvp100 + bucket.barco125 + bucket.barco75;
    var a = dia.ataques;
    if (a !== null && bucket.mazosMin > a) res.fuente = 'Contradicción battlelog';
    else if (!bucket.desgloseExacto || a === null || bucket.mazosMax < a) res.fuente = 'Battlelog parcial';
    else res.fuente = pendiente ? 'Battlelog parcial' : 'Battlelog';
    if (res.fuente === 'Battlelog') res.valores.sinFame = 0;
    if (bucket.desgloseExacto && a !== null && mazos === a) {
      var fameLog = 250 * bucket.duelo250 + 100 * bucket.duelo100 + 200 * bucket.pvp200 + 100 * bucket.pvp100 + 125 * bucket.barco125 + 75 * bucket.barco75;
      var barcosLog = bucket.barco125 + bucket.barco75;
      var okF = dia.fame === null ? null : fameLog === dia.fame;
      var okB = dia.barcos === null ? null : barcosLog === dia.barcos;
      if (okF === null && okB === null) res.consistencia = '';
      else if (okF !== false && okB !== false) res.consistencia = 'Coincide';
      else if (okF === false && okB === false) res.consistencia = 'Fame y barcos distintos';
      else res.consistencia = okF === false ? 'Fame distinta' : 'Barcos distintos';
    }
    if (res.fuente !== 'Battlelog' && comb && comb.length) res.combinaciones = _gdsTextoCombinaciones_(comb);
    return res;
  }
  if (comb === null) { res.fuente = (dia.ataques === null || dia.fame === null) ? 'Sin dato' : 'Imposible'; return res; } // sin ataques o sin fame del día = falta el dato; si hay datos y no son válidos (por ejemplo, más barcos que ataques) = imposible
  if (comb.length === 0) { res.fuente = 'Imposible'; return res; }
  if (comb.length === 1) {
    res.fuente = 'Único';
    for (i = 0; i < GDS_CAMPOS_VALOR.length; i++) res.valores[GDS_CAMPOS_VALOR[i]] = comb[0][GDS_CAMPOS_VALOR[i]];
    return res;
  }
  res.fuente = 'Posible';
  res.combinaciones = _gdsTextoCombinaciones_(comb);
  return res;
}

/**
 * _gdsSerieJsonDelJugador_(series, tag, clanNombre) — §PF445 (d), 10-nov-2026. Función pura. Ubica, entre las series de UNA semana de Cruce_CRR_Restricciones.csv (la lista que da
 * _vcrrLeerRestricciones_() para 'temporada|semana'), la del jugador en ese clan: mismo Tag y mismo nombre de clan (minúsculas y sin espacios en los extremos, como _vcrrClanNorm_).
 * Devuelve la serie o null (no hay lista, no hay JSON de ese jugador y clan esa semana, o falta el tag o el clan). No lee Drive.
 */
function _gdsSerieJsonDelJugador_(series, tag, clanNombre) {
  if (!Array.isArray(series)) return null;
  var norm = function (s) { return String(s === null || s === undefined ? '' : s).trim().toLowerCase(); };
  var t = norm(tag), c = norm(clanNombre);
  if (!t || !c) return null;
  for (var i = 0; i < series.length; i++) {
    var x = series[i];
    if (x && norm(x.tag) === t && norm(x.clan) === c) return x;
  }
  return null;
}

/**
 * _gdsMarcaBackupVsJson_(serie, o, fameAcum) — §PF445 (d), 10-nov-2026. Función pura. Compara la fame ACUMULADA que trae el backup en el día o (0 = jueves … 3 = domingo) con el rango que
 * dan los JSON de CurrentRiverRace para ese día (serie.r.F.lo[o] a serie.r.F.hi[o], los mismos de _vcrrCompararSerie_). Devuelve GDS_MARCA_BACKUP_CONTRADICHO si queda por debajo del piso
 * o por encima del máximo, y '' en cualquier otro caso: sin serie, sin fame, o serie que no sirve de evidencia (estado «incoherente» o «json_anomalo», o sin la fame entre sus métricas utilizables).
 * Solo marca: no cambia FuenteDesglose ni ningún valor del día. Una fila «Corregido - Solución estimada» no es evidencia de un día (§PF445 punto 7), por eso el dato que se contradice es el del backup.
 */
function _gdsMarcaBackupVsJson_(serie, o, fameAcum) {
  if (!serie || !serie.r || !serie.r.F) return '';
  if (serie.estado !== 'ok' && serie.estado !== 'multiclan' && serie.estado !== 'confirmada') return '';
  if (String(serie.validos).indexOf('F') < 0) return '';
  if (typeof fameAcum !== 'number' || isNaN(fameAcum)) return '';
  var lo = serie.r.F.lo[o], hi = serie.r.F.hi[o];
  if (lo === undefined || hi === undefined) return '';
  return (fameAcum < lo || fameAcum > hi) ? GDS_MARCA_BACKUP_CONTRADICHO : '';
}

/**
 * _gdsMejorCapturaDia_(dia, limites, capturas) — §PF437 fase 2. De las capturas de un Tag ({ archivo, descargaMs, inicioMs }), la que mejor cubre el día (misma escala que _blgMejorCobertura_;
 * a igual cobertura, la descargada más tarde). Devuelve { estado, archivo, descargaMs, inicioMs }; estado «sin-dato» si no hay ninguna que se pueda medir.
 * La cobertura es por TIEMPO: «completa» NO prueba que el día esté completo (el log pierde batallas, §18B049). [→ Contexto_Base_Web.md §PF437]
 */
function _gdsMejorCapturaDia_(dia, limites, capturas) {
  var mejor = { estado: 'sin-dato', archivo: '', descargaMs: null, inicioMs: null };
  if (!Array.isArray(capturas)) return mejor;
  for (var i = 0; i < capturas.length; i++) {
    var c = capturas[i];
    if (!c || typeof c !== 'object') continue;
    var est = _blgCoberturaDia_(dia, limites, c.inicioMs, c.descargaMs);
    var r = BLG_COBERTURA_RANGO[est] || 0, rm = BLG_COBERTURA_RANGO[mejor.estado] || 0;
    if (r > rm || (r === rm && r > 0 && c.descargaMs > mejor.descargaMs)) {
      mejor = { estado: est, archivo: String(c.archivo || ''), descargaMs: c.descargaMs, inicioMs: c.inicioMs };
    }
  }
  return mejor;
}

/**
 * _gdsFilaSemana_(cab, dias) — §PF442 (10-nov-2026). Arma UNA fila ancha de Guerra_Desglose.csv (GDS_HEADERS) de un jugador, una semana de guerra y un clan.
 * cab = { temporada, semana, clanTag, clan, tag, nombre }. dias = lista de 4 elementos (J, V, S, D): null si el jugador no tiene fila ese día en ese clan (todas sus celdas quedan vacías,
 * que no es lo mismo que 0), o { valores (de _gdsDesgloseDelDia_), ataques, barcos, fame (del día, o null), fuente, combinaciones, consistencia, diaGuerra, periodIndex, origen,
 * ataquesAcum, barcosAcum, fameAcum, cobertura: { estado, archivo, descargaMs, inicioMs } }. «Total» de cada día = los ataques del día de la hoja (no la suma de las celdas: si el reparto es «Posible» las celdas quedan vacías).
 * En un día «Varios días» (§PF445), Total, Barcos y Medallas son la suma de los días que cubre la fila (los días sin fila quedan sin celdas), así que los totales de la semana siguen sumando lo acumulado.
 * «Sin Medallas» solo existe el domingo. «Tipo de día» es el del domingo: «Domingo con cruce» si tiene ataques sin medallas, «Día normal» si el desglose lo da sin ellos, vacío si no se sabe.
 * Los totales de la semana suman solo los días con dato y quedan vacíos si no hay ninguno. N° queda vacío (lo llena generarGuerraDesglose). No lee Drive ni hojas. [→ Contexto_Base_Web.md §PF442]
 */
function _gdsFilaSemana_(cab, dias) {
  var v = function (x) { return (x === null || x === undefined) ? '' : x; };
  var esNum = function (x) { return typeof x === 'number' && !isNaN(x); };
  var fila = ['', cab.temporada, cab.semana, cab.clanTag, v(cab.clan), cab.tag, v(cab.nombre)];
  var i, j, d, tot = { ataques: 0, nAtaques: 0, barcos: 0, nBarcos: 0, fame: 0, nFame: 0 };
  for (i = 0; i < GDS_DIAS.length; i++) {
    d = dias[i];
    var nCampos = (i === GDS_DIAS.length - 1) ? GDS_CAMPOS_VALOR.length : GDS_CAMPOS_VALOR.length - 1;   // J, V y S no llevan «sin medallas»
    for (j = 0; j < nCampos; j++) fila.push(d ? v(d.valores[GDS_CAMPOS_VALOR[j]]) : '');
    fila.push(d ? v(d.ataques) : '');
    if (d && esNum(d.ataques)) { tot.ataques += d.ataques; tot.nAtaques++; }
    if (d && esNum(d.barcos)) { tot.barcos += d.barcos; tot.nBarcos++; }
    if (d && esNum(d.fame)) { tot.fame += d.fame; tot.nFame++; }
  }
  var dom = dias[GDS_DIAS.length - 1], tipo = '';
  if (dom && esNum(dom.valores.sinFame)) tipo = dom.valores.sinFame > 0 ? 'Domingo con cruce' : 'Día normal';
  fila.push(tot.nAtaques ? tot.ataques : '', tipo);
  for (i = 0; i < GDS_DIAS.length; i++) fila.push(dias[i] ? v(dias[i].barcos) : '');
  fila.push(tot.nBarcos ? tot.barcos : '');
  for (i = 0; i < GDS_DIAS.length; i++) fila.push(dias[i] ? v(dias[i].fame) : '');
  fila.push(tot.nFame ? tot.fame : '');
  for (i = 0; i < GDS_DIAS.length; i++) {
    d = dias[i];
    if (!d) { for (j = 0; j < 13; j++) fila.push(''); continue; }
    fila.push(v(d.diaGuerra), v(d.periodIndex), v(d.origen), v(d.ataquesAcum), v(d.barcosAcum), v(d.fameAcum),
      d.fuente, d.combinaciones, d.consistencia, d.cobertura.estado, d.cobertura.archivo, _gdsFechaLima_(d.cobertura.descargaMs), _gdsFechaLima_(d.cobertura.inicioMs));
  }
  for (i = 0; i < GDS_DIAS.length; i++) fila.push(dias[i] ? _gdsComprobadaDia_(dias[i].fuente, dias[i].consistencia) : '');   // §PF437 F3
  return fila;
}

/**
 * _gdsComprobadaDia_(fuente, consistencia) — §PF437 F3 (15-nov-2026). Función pura. Estado de comprobación de UN día de Guerra_Desglose.csv: «Valores + Battlelog» solo si el desglose salió del
 * battlelog (FuenteDesglose = «Battlelog»: desglose exacto y mazos iguales a los ataques de la hoja, criterio 6 d de §PF437) y ConsistenciaValores es exactamente «Coincide» (la fame y los barcos
 * del log coinciden con los de la hoja). Cualquier otra cosa, incluida «Coincide; Backup contradicho por JSON», da '' (sin comprobar). No se deriva de Origen (§PF437 punto 6 a).
 * No existe un estado «Valores»: pide el total semanal de RoyaleAPI, que este archivo no lee (§PF437 punto 11).
 */
function _gdsComprobadaDia_(fuente, consistencia) {
  return (fuente === 'Battlelog' && consistencia === 'Coincide') ? GDS_COMPROBADA_BATTLELOG : '';
}

/**
 * _gdsSemanaValoresOk_(dias, totalPerfil) — §PF437 F3 (21-nov-2026, estado «Valores»). Función pura. true si la semana de UN jugador (todos sus clanes Terna) se puede llamar «Valores»:
 * (1) hay total de RoyaleAPI (totalPerfil es un número: la fame de la semana que dio el perfil, Correcciones_Guerra.csv, origen «perfil»);
 * (2) hay al menos un día y TODOS tienen desglose único: fuente «Battlelog» con consistencia exactamente «Coincide», o fuente «Único» sin ninguna marca en ConsistenciaValores (ni «Backup contradicho por JSON»);
 * (3) todos traen la fame del día (número) y la suma de la fame de los días, de todos los clanes, es EXACTAMENTE totalPerfil.
 * dias = [{ fuente, consistencia, fame }]. No demuestra el total de ataques (RoyaleAPI no lo da de forma fiable, §PF437 punto 13) ni el reparto de un día «Posible»: esos días no entran, y basta uno para que la semana no se marque.
 */
function _gdsSemanaValoresOk_(dias, totalPerfil) {
  if (typeof totalPerfil !== 'number' || isNaN(totalPerfil)) return false;
  if (!Array.isArray(dias) || !dias.length) return false;
  var suma = 0;
  for (var i = 0; i < dias.length; i++) {
    var d = dias[i];
    if (!d) return false;
    var cons = String(d.consistencia === undefined || d.consistencia === null ? '' : d.consistencia).trim();
    if (d.fuente === 'Battlelog') { if (cons !== 'Coincide') return false; }
    else if (d.fuente === 'Único') { if (cons !== '') return false; }
    else return false;
    if (typeof d.fame !== 'number' || isNaN(d.fame)) return false;
    suma += d.fame;
  }
  return suma === totalPerfil;
}

/**
 * _gdsPerfilFamePorSemana_(overlayPorClan) — §PF437 F3 (21-nov-2026). Función pura. A partir del mapa «temporada|semana|clanTag|tag» de _cargarOverlayCorreccionesGuerraPorClan() arma
 * { 'temporada|semana|TAG': fame } con SOLO las filas del perfil de RoyaleAPI (clanTag '' y origen «perfil»); la del perfil de un clan externo no cuenta (§PF183 act. 16: su total incluye ataques fuera de los clanes Terna).
 * Los «sin perfil: Log» no entran (el total del Log es por clan y no prueba la semana completa). Temporada y semana se normalizan como número.
 */
function _gdsPerfilFamePorSemana_(overlayPorClan) {
  var res = {}, claves = Object.keys(overlayPorClan || {});
  for (var i = 0; i < claves.length; i++) {
    var e = overlayPorClan[claves[i]], p = claves[i].split('|');
    if (!e || p.length < 4 || p[2] !== '') continue;
    if (e.origenPerfil !== CGW_ORIGEN_PERFIL || _cgwPerfilEsExterno_(e)) continue;
    if (typeof e.fame !== 'number' || isNaN(e.fame)) continue;
    res[(Number(p[0]) || 0) + '|' + (Number(p[1]) || 0) + '|' + _blgNormalizarTag_(p[3])] = e.fame;
  }
  return res;
}

/**
 * _gdsNumGuerra_(v) — §PF437 F3 (20-nov-2026). Función pura. Número de una celda de la hoja Guerra o de Backup_Guerra.csv (quita comas de miles); 0 si está vacía o no es un número.
 */
function _gdsNumGuerra_(v) {
  var s = String(v === undefined || v === null ? '' : v).replace(/,/g, '').trim();
  if (s === '') return 0;
  var n = Number(s);
  return isNaN(n) ? 0 : n;
}

/**
 * _gdsClaveFilaGuerra_(f, tagPorNombre) — §PF437 F3. Función pura. Clave de identidad de UNA fila de la hoja Guerra o de Backup_Guerra.csv: Tag del jugador, Tag del clan, temporada, semana y PeriodIndex.
 * El Tag del clan sale de Clan_Tag y, si falta, del nombre del clan con tagPorNombre (igual que _gdsConstruirFilas_). '' si no se puede saber el clan.
 */
function _gdsClaveFilaGuerra_(f, tagPorNombre) {
  var clanTag = _blgNormalizarTag_(f[GC.CLAN_TAG - 1]);
  if (!clanTag) clanTag = _blgNormalizarTag_((tagPorNombre || {})[String(f[GC.CLAN - 1] || '').trim()]);
  var tag = _blgNormalizarTag_(f[GC.TAG - 1]);
  if (!clanTag || !tag) return '';
  return [tag, clanTag, String(f[GC.TEMPORADA - 1]).trim(), String(f[GC.SEMANA - 1]).trim(), String(_gdsNumGuerra_(f[GC.PERIOD_IDX - 1]))].join('│');
}

/**
 * _gdsFirmaValoresGuerra_(f) — §PF437 F3. Función pura. Firma de los valores de una fila (AtaquesHoy, AtaquesSemana, Fame y Barcos): la marca «Comprobada» solo vale mientras la firma de la hoja sea la misma que la del Backup_Guerra.csv con que se comprobó.
 */
function _gdsFirmaValoresGuerra_(f) {
  return [GC.ATAQUES_HOY, GC.ATAQUES_SEM, GC.FAME, GC.BARCOS].map(function (c) { return String(_gdsNumGuerra_(f[c - 1])); }).join('|');
}

/**
 * _gdsPlanComprobadasGuerra_(marcas, filasHoja, tagPorNombre) — §PF437 F3 (20-nov-2026). Función pura (no lee ni escribe nada). Calcula el contenido de la columna «Comprobada» de la hoja Guerra.
 * marcas = lista que devuelve _gdsConstruirFilas_ ({ clave, estado, firma } por cada día con fila en Backup_Guerra.csv); filasHoja = las filas de la hoja (sin el encabezado), de GUERRA_TOTAL_COLS columnas.
 * Una fila de la hoja queda con el estado de su marca («Valores + Battlelog» o, desde el 21-nov-2026, «Valores») solo si su clave tiene una marca con ese estado Y su firma de valores es igual a la de la marca; en cualquier otro caso queda vacía (una marca vieja
 * que ya no vale se quita). Un texto distinto en la celda (ni vacío ni «Valores + Battlelog») no se toca y se cuenta aparte. Devuelve { columna: [valor por fila], puestas, quitadas, igual, noCoinciden, ajenas }:
 * puestas = vacías que pasan a comprobadas; quitadas = comprobadas que ya no valen; igual = sin cambio; noCoinciden = filas con marca pero con otros valores que el backup (se quedan sin marca); ajenas = celdas con otro texto.
 */
function _gdsPlanComprobadasGuerra_(marcas, filasHoja, tagPorNombre) {
  var porClave = {}, i;
  for (i = 0; i < marcas.length; i++) {
    var m = marcas[i];
    if (!m || !m.clave) continue;
    if (porClave[m.clave] === undefined || m.estado) porClave[m.clave] = m;   // si la clave se repite, gana la que está comprobada
  }
  var res = { columna: [], puestas: 0, quitadas: 0, igual: 0, noCoinciden: 0, ajenas: 0 };
  for (i = 0; i < filasHoja.length; i++) {
    var f = filasHoja[i];
    var actual = String(f[GC.COMPROBADA - 1] === undefined || f[GC.COMPROBADA - 1] === null ? '' : f[GC.COMPROBADA - 1]).trim();
    if (actual !== '' && actual !== GUERRA_COMPROBADA_BATTLELOG && actual !== GUERRA_COMPROBADA_VALORES) { res.columna.push(f[GC.COMPROBADA - 1]); res.ajenas++; continue; }   // 21-nov-2026: «Valores» también es un texto propio
    var deseado = '';
    if (String(f[GC.ETAPA - 1]).trim() === 'Guerra') {
      var marca = porClave[_gdsClaveFilaGuerra_(f, tagPorNombre)];
      if (marca && marca.estado) {
        if (marca.firma === _gdsFirmaValoresGuerra_(f)) deseado = marca.estado;
        else res.noCoinciden++;
      }
    }
    res.columna.push(deseado);
    if (deseado === actual) res.igual++;
    else if (deseado) res.puestas++;
    else res.quitadas++;
  }
  return res;
}

/**
 * _gdsEscribirComprobadasEnHoja_(marcas, tagPorNombre) — §PF437 F3 (20-nov-2026). Escribe SOLO la columna «Comprobada» (GC.COMPROBADA) de la hoja Guerra con el plan de _gdsPlanComprobadasGuerra_. No toca ninguna otra columna,
 * no corrige valores y no pide nada a la API. La marca llega a Backup_Guerra.csv con el siguiente respaldo de la hoja (_syncGuerraCSV). Con candado; si la hoja cambió de tamaño mientras se calculaba, no escribe y avisa.
 * Devuelve true si la hoja quedó con la columna al día (o no había nada que cambiar); false si no se escribió.
 */
function _gdsEscribirComprobadasEnHoja_(marcas, tagPorNombre) {
  var etiqueta = '[Guerra Desglose]';
  if (_bloquearSiReenumerando_('generarGuerraDesglose (columna Comprobada)')) return false;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log(etiqueta + ' Comprobada: no se pudo obtener el candado (hay otra escritura en curso). La hoja Guerra no se tocó; vuelve a correr la función.'); return false; }
  try {
    var sh = _getSs().getSheetByName(CFG.SHEETS.GUERRA);
    if (!sh) { Logger.log(etiqueta + ' Comprobada: no existe la hoja Guerra.'); return false; }
    if (!_asegurarEstructuraGuerra_(sh)) { Logger.log(etiqueta + ' Comprobada: la estructura de la hoja Guerra no es la esperada; no se escribe la columna.'); return false; }
    var lastRow = sh.getLastRow();
    if (lastRow < 2) { Logger.log(etiqueta + ' Comprobada: la hoja Guerra no tiene filas de datos.'); return true; }
    var n = lastRow - 1;
    var filasHoja = sh.getRange(2, 1, n, GUERRA_TOTAL_COLS).getValues();
    var plan = _gdsPlanComprobadasGuerra_(marcas, filasHoja, tagPorNombre);
    var detalle = plan.puestas + ' puesta(s), ' + plan.quitadas + ' quitada(s), ' + plan.igual + ' sin cambio, ' + plan.noCoinciden + ' fila(s) con marca pero con valores distintos a los del backup (quedan sin marca), ' + plan.ajenas + ' celda(s) con otro texto (no se tocan)';
    if (!plan.puestas && !plan.quitadas) { Logger.log(etiqueta + ' Comprobada en la hoja Guerra: ya estaba al día (' + detalle + ').'); return true; }
    if (sh.getLastRow() !== lastRow) { Logger.log(etiqueta + ' Comprobada: la hoja Guerra cambió de tamaño mientras se calculaba (' + lastRow + ' → ' + sh.getLastRow() + ' filas); no se escribe. Vuelve a correr la función.'); return false; }
    sh.getRange(2, GC.COMPROBADA, n, 1).setValues(plan.columna.map(function (v) { return [v]; }));
    Logger.log(etiqueta + ' Comprobada escrita en la hoja Guerra (columna ' + GC.COMPROBADA + '): ' + detalle + '. Llega a Backup_Guerra.csv con el siguiente respaldo de la hoja.');
    return true;
  } catch (e) {
    Logger.log(etiqueta + ' Comprobada: error al escribir la columna (' + (e.message || e) + '). Los demás datos no se tocaron.');
    return false;
  } finally {
    lock.releaseLock();
  }
}

/**
 * _gdsIndiceComprobadas_(parsed) — §PF437 F4. Función pura. A partir de Guerra_Desglose.csv ya leído con _parseCSV (encabezado + filas) arma { 'temporada|semana|TAG|CLANTAG': [J, V, S, D] }
 * con el estado de «J Comprobada» … «D Comprobada» de cada fila. Un CSV viejo sin esas columnas, o vacío, da {}.
 */
function _gdsIndiceComprobadas_(parsed) {
  var indice = {};
  if (!Array.isArray(parsed) || parsed.length < 2) return indice;
  var cab = parsed[0], col = {}, i, r;
  for (i = 0; i < cab.length; i++) col[String(cab[i]).trim()] = i;
  var iT = col['Temporada'], iS = col['Semana'], iC = col['ClanTag'], iG = col['Tag'];
  if (iT === undefined || iS === undefined || iC === undefined || iG === undefined) return indice;
  var cols = GDS_DIAS.map(function (d) { return col[d + ' Comprobada']; });
  if (cols.some(function (c) { return c === undefined; })) return indice;
  for (r = 1; r < parsed.length; r++) {
    var f = parsed[r];
    if (!Array.isArray(f)) continue;
    var dias = cols.map(function (c) { return String(f[c] === undefined ? '' : f[c]).trim(); });
    if (!dias.some(function (x) { return x; })) continue;
    indice[Number(f[iT]) + '|' + Number(f[iS]) + '|' + _blgNormalizarTag_(f[iG]) + '|' + _blgNormalizarTag_(f[iC])] = dias;
  }
  return indice;
}

/**
 * _gdsDiasComprobadosTocados_(indice, temporada, semana, tag, clanTag, offDesde, offHasta) — §PF437 F4. Función pura. Días (letras J, V, S, D) comprobados que una corrección tocaría: los de offDesde a
 * offHasta (0 = jueves … 3 = domingo) de ese jugador en ese clan; con clanTag vacío se miran todos los clanes del jugador esa semana. Devuelve [{ dia, clanTag, estado }]; [] si no hay ninguno.
 */
function _gdsDiasComprobadosTocados_(indice, temporada, semana, tag, clanTag, offDesde, offHasta) {
  var res = [];
  if (!indice) return res;
  var pref = Number(temporada) + '|' + Number(semana) + '|' + _blgNormalizarTag_(tag) + '|';
  var ct = _blgNormalizarTag_(clanTag);
  Object.keys(indice).forEach(function (k) {
    if (k.indexOf(pref) !== 0) return;
    var clanK = k.substr(pref.length);
    if (ct && clanK !== ct) return;
    for (var o = Math.max(0, offDesde); o <= Math.min(3, offHasta); o++) {
      if (indice[k][o]) res.push({ dia: GDS_DIAS[o], clanTag: clanK, estado: indice[k][o] });
    }
  });
  return res;
}

/**
 * _gdsLeerIndiceComprobadas_() — §PF437 F4. Lee Guerra_Desglose.csv de Drive (solo lectura, sin API) y devuelve su _gdsIndiceComprobadas_; {} si no existe o falla. Nunca lanza.
 * El archivo es una instantánea (lo reescribe generarGuerraDesglose()), puede ir por detrás de la hoja Guerra: por eso las correcciones solo AVISAN y no se protege nada (§PF437 punto 7 a).
 */
function _gdsLeerIndiceComprobadas_() {
  try {
    var txt = _loadCSVFromDrive(GDS_CSV_NOMBRE);
    if (!txt || !String(txt).trim()) return {};
    return _gdsIndiceComprobadas_(_parseCSV(txt));
  } catch (e) {
    Logger.log('[Guerra Desglose] AVISO: no se pudo leer ' + GDS_CSV_NOMBRE + ' para avisar de filas comprobadas (' + e.message + ').');
    return {};
  }
}

/**
 * _gdsConstruirFilas_(filas, opciones) — §PF437 fase 2. Arma las filas de Guerra_Desglose.csv (GDS_HEADERS) a partir de las filas de la hoja Guerra (o de Backup_Guerra.csv), sin leer Drive ni hojas
 * y sin pedir nada a la API. Una fila por jugador, semana de guerra y clan Terna de la etapa «Guerra», con los cuatro días en bloques (formato ancho, §PF442; la arma _gdsFilaSemana_). Los valores del día salen de _blgValoresHojaDeClan_ (el mismo cálculo del informe de battlelog).
 * opciones = { ternaTags: [...], tagPorNombre: { nombreDeClan: tag } (solo para filas sin ClanTag), battlelogPorTag: { tag: [filas de Backup_Battlelogs.csv] }, capturasPorTag: { tag: [{ archivo, descargaMs, inicioMs }] },
 *   restriccionesPorSemana (opcional, §PF445 d): { 'temporada|semana': [serie, ...] } tal como lo da _vcrrLeerRestricciones_(); sin esta opción no se marca nada }.
 * Con restriccionesPorSemana, el día cuya fame acumulada del backup queda fuera del rango de los JSON recibe «Backup contradicho por JSON» en ConsistenciaValores (se agrega a lo que ya tenga, separado por «; »).
 * Devuelve { ok, filas, cuenta }; cuenta lleva las filas por FuenteDesglose, los días marcados (contradichosJson) y las filas que no se pudieron incluir (sin ClanTag, de clan ajeno, fuera de la semana de guerra). Deja la columna N° vacía.
 */
function _gdsConstruirFilas_(filas, opciones) {
  if (!Array.isArray(filas)) return { ok: false, motivo: 'filas no es una lista' };
  if (!opciones || !Array.isArray(opciones.ternaTags)) return { ok: false, motivo: 'falta opciones.ternaTags' };
  var terna = {};
  var t, f, r;
  for (t = 0; t < opciones.ternaTags.length; t++) { var tn = _blgNormalizarTag_(opciones.ternaTags[t]); if (tn) terna[tn] = true; }
  var tagPorNombre = opciones.tagPorNombre || {};
  var blgPorTag = opciones.battlelogPorTag || {};
  var capPorTag = opciones.capturasPorTag || {};
  var restrPorSemana = opciones.restriccionesPorSemana || {};
  var perfilFame = opciones.perfilFamePorSemana || {};   // 21-nov-2026 (estado «Valores»): { 'temporada|semana|TAG': fame de la semana según el perfil de RoyaleAPI }; sin esta opción no se marca ninguna semana
  var cuenta = {
    filasLeidas: filas.length, repetidas: [], noGuerra: 0, sinClanTag: 0, clanAjeno: 0, fueraDeSemana: 0, filasSalida: 0,
    semanasJugador: 0, diasSalida: 0, variosDias: 0, comprobadas: 0, comprobadasValores: 0, semanasValores: 0, contradichosJson: 0, sinLimites: 0, ambiguasUbicadas: 0, ambiguasPendientes: 0, porFuente: {}, porCobertura: {},
    revisiones: []   // §PF480: días donde el battlelog contradice la hoja Guerra, en el formato de _registrarRevisionGuerra_ (las anota generarGuerraDesglose)
  };
  var marcas = [];   // §PF437 F3: una por cada día con fila: { clave, estado, firma }; las usa _gdsPlanComprobadasGuerra_ para llenar la columna «Comprobada» de la hoja Guerra

  // Una sola pasada: (temporada, semana, jugador) -> clan -> día -> fila con mayor PeriodIndex.
  var grupos = {}, orden = [];
  for (r = 0; r < filas.length; r++) {
    f = filas[r];
    if (!Array.isArray(f)) continue;
    if (String(f[GC.ETAPA - 1]).trim() !== 'Guerra') { cuenta.noGuerra++; continue; }
    var clanTag = _blgNormalizarTag_(f[GC.CLAN_TAG - 1]);
    if (!clanTag) clanTag = _blgNormalizarTag_(tagPorNombre[String(f[GC.CLAN - 1] || '').trim()]);
    if (!clanTag) { cuenta.sinClanTag++; continue; }
    if (!terna[clanTag]) { cuenta.clanAjeno++; continue; }
    var pIdx = Number(f[GC.PERIOD_IDX - 1]) || 0;
    var off = (pIdx % 7) - 3;
    if (off < 0 || off > 3) { cuenta.fueraDeSemana++; continue; }
    var tag = String(f[GC.TAG - 1]).trim();
    var clave = String(f[GC.TEMPORADA - 1]) + '|' + String(f[GC.SEMANA - 1]).trim() + '|' + tag;
    var g = grupos[clave];
    if (!g) {
      g = grupos[clave] = { temporada: String(f[GC.TEMPORADA - 1]), semana: String(f[GC.SEMANA - 1]).trim(), tag: tag, clanes: {}, jueves: '' };
      orden.push(clave);
    }
    if (!g.clanes[clanTag]) g.clanes[clanTag] = {};
    var previo = g.clanes[clanTag][off];
    if (previo !== undefined) cuenta.repetidas.push(Math.min(previo, r) + 2);   // otra fila del mismo jugador, semana, clan y día de guerra: se conserva la de mayor PeriodIndex y la otra se informa (número de línea del CSV)
    if (previo === undefined || pIdx > (Number(filas[previo][GC.PERIOD_IDX - 1]) || 0)) g.clanes[clanTag][off] = r;
    if (!g.jueves) {
      var iso = _blgFechaIsoDeDiaGuerra_(f[GC.DIA_GUERRA - 1]);
      g.jueves = iso ? _blgJuevesDeSemana_(iso, off) : '';
    }
  }

  var salida = [];
  for (var k = 0; k < orden.length; k++) {
    var gr = grupos[orden[k]];
    cuenta.semanasJugador++;
    var tagN = _blgNormalizarTag_(gr.tag);
    var limites = gr.jueves ? _blgLimitesDiasGuerra_(gr.jueves) : null;
    if (!limites) cuenta.sinLimites++;
    var resumen = null, pendientes = {};
    if (limites && blgPorTag[tagN] && blgPorTag[tagN].length) {
      resumen = _blgResumirBatallasJugador_(blgPorTag[tagN], tagN, limites, { ternaTags: opciones.ternaTags });
      if (!resumen.ok) resumen = null;
    }
    if (resumen) {
      // Las batallas del cambio de día con un solo día posible entran a su bucket; las que no se pueden ubicar marcan al clan como «pendiente».
      var dec = _blgDecidirAmbiguas_(resumen);
      if (dec.ok) {
        for (var di = 0; di < dec.decisiones.length; di++) {
          var x = dec.decisiones[di], item = resumen.ambiguas[di];
          if (x.resultado === 'dia-unico') {
            if (!resumen.porClanDia[x.clanTag]) resumen.porClanDia[x.clanTag] = _blgBucketsDelDia_();
            _blgSumarEnBucket_(resumen.porClanDia[x.clanTag][x.dia], {
              tipo: item.tipo, mazosPosibles: [item.mazosMin, item.mazosMax], famePosibles: [item.fameMin, item.fameMax], desglose: item.desglose
            });
            cuenta.ambiguasUbicadas++;
          } else if (x.resultado === 'sin-decidir' || x.resultado === 'imposible') {
            pendientes[x.clanTag] = true;
            cuenta.ambiguasPendientes++;
          }
        }
      }
    }
    var capturas = capPorTag[tagN] || [];
    var seriesSemana = restrPorSemana[(Number(gr.temporada) || 0) + '|' + (Number(gr.semana) || 0)];   // §PF445 (d): las series de los JSON de esa semana
    var diasGrupo = [];   // 21-nov-2026 (estado «Valores»): los días de TODOS los clanes del jugador esa semana: { marca, o, fuente, consistencia, fame, fila }
    Object.keys(gr.clanes).forEach(function (clanTagK) {
      var idxPorDia = gr.clanes[clanTagK];
      var enOtroClan = [false, false, false, false];   // días con fila del jugador en otro clan Terna esa semana: no son huecos de este clan (§PF445)
      Object.keys(gr.clanes).forEach(function (otroTag) {
        if (otroTag === clanTagK) return;
        for (var od = 0; od < BLG_DIAS_GUERRA; od++) if (gr.clanes[otroTag][od] !== undefined) enOtroClan[od] = true;
      });
      var vh = _gdsValoresHojaDeClan_(filas, idxPorDia, enOtroClan);   // §PF445: base en la última fila existente y regla semanal de jueves a domingo; el informe de battlelog sigue con _blgValoresHojaDeClan_
      var diasClan = [], ultimo = null, itemsClan = [];
      var serieJson = null;   // la serie de los JSON de este jugador en este clan (se ubica con el nombre de clan de la primera fila del clan)
      for (var o = 0; o < BLG_DIAS_GUERRA; o++) {
        var idx = idxPorDia[o];
        if (idx === undefined) { diasClan.push(null); continue; }
        var fila = filas[idx];
        var fb = vh.fameBarcos[o] || { fame: null, barcos: null };
        var bucket = (resumen && resumen.porClanDia[clanTagK]) ? resumen.porClanDia[clanTagK][o] : null;
        var variosDias = vh.span[o] > 1 && !(bucket && bucket.batallas > 0);   // §PF445: faltan filas en medio y no hay battlelog de ese día: se evalúa la suma de los días, sin repartir
        if (vh.span[o] > 1) cuenta.variosDias++;
        var des = variosDias
          ? _gdsDesgloseVariosDias_({ ataques: vh.ataques[o], fame: fb.fame, barcos: fb.barcos }, o, vh.span[o])
          : _gdsDesgloseDelDia_({ ataques: vh.ataques[o], fame: fb.fame, barcos: fb.barcos }, bucket, !!pendientes[clanTagK], o === BLG_DIAS_GUERRA - 1);
        var consistencia = des.consistencia;
        // §PF480 (§PF437 punto 7 a y d): si el battlelog trae MÁS mazos que los ataques de la hoja, o su desglose exacto da otra fame u otros barcos, el día se anota para revisión (nada se corrige solo).
        if (bucket && bucket.batallas > 0 && !variosDias) {
          var motivoRev = '', detalleRev = '';
          var etiquetaRev = ' (día ' + GDS_DIAS[o] + ', clan ' + clanTagK + ')';
          if (des.fuente === 'Contradicción battlelog') {
            motivoRev = 'Battlelog con más mazos que la hoja Guerra' + etiquetaRev;
            detalleRev = 'El battlelog trae al menos ' + bucket.mazosMin + ' mazo(s) ese día y la hoja Guerra tiene ' + vh.ataques[o] + ' ataque(s) (clan ' + clanTagK + ', día ' + GDS_DIAS[o] + ').';
          } else if (/distint/.test(des.consistencia)) {
            var fameLogRev = 250 * bucket.duelo250 + 100 * bucket.duelo100 + 200 * bucket.pvp200 + 100 * bucket.pvp100 + 125 * bucket.barco125 + 75 * bucket.barco75;
            motivoRev = 'Battlelog con otra fame o barcos que la hoja Guerra' + etiquetaRev;
            detalleRev = 'Con los ' + vh.ataques[o] + ' mazo(s) del battlelog la fame del día sería ' + fameLogRev + ' y los barcos ' + (bucket.barco125 + bucket.barco75) +
              '; la hoja Guerra tiene fame ' + (fb.fame === null ? 'sin dato' : fb.fame) + ' y barcos ' + (fb.barcos === null ? 'sin dato' : fb.barcos) + ' (clan ' + clanTagK + ', día ' + GDS_DIAS[o] + ').';
          }
          if (motivoRev) cuenta.revisiones.push({ temporada: gr.temporada, semana: gr.semana, tag: gr.tag, nombre: fila[GC.NOMBRE - 1], tipo: CGW_CONTRADICCION_TIPO, motivo: motivoRev, detalle: detalleRev, estado: CGW_CONTRADICCION_ESTADO });
        }
        if (seriesSemana) {
          if (!serieJson) serieJson = _gdsSerieJsonDelJugador_(seriesSemana, gr.tag, fila[GC.CLAN - 1]);
          var marca = _gdsMarcaBackupVsJson_(serieJson, o, _blgNumero_(fila[GC.FAME - 1]));
          if (marca) { consistencia = consistencia ? consistencia + '; ' + marca : marca; cuenta.contradichosJson++; }
        }
        var cob = limites ? _gdsMejorCapturaDia_(o, limites, capturas) : { estado: 'sin-dato', archivo: '', descargaMs: null, inicioMs: null };
        var isoDia = _blgFechaIsoDeDiaGuerra_(fila[GC.DIA_GUERRA - 1]);
        var diaTexto = isoDia ? isoDia.substr(8, 2) + '/' + isoDia.substr(5, 2) + '/' + isoDia.substr(0, 4) : String(fila[GC.DIA_GUERRA - 1] === undefined || fila[GC.DIA_GUERRA - 1] === null ? '' : fila[GC.DIA_GUERRA - 1]);
        diasClan.push({
          valores: des.valores, ataques: vh.ataques[o], barcos: fb.barcos, fame: fb.fame,
          fuente: des.fuente, combinaciones: des.combinaciones, consistencia: consistencia,
          diaGuerra: diaTexto, periodIndex: fila[GC.PERIOD_IDX - 1], origen: fila[GC.ORIGEN - 1],
          ataquesAcum: fila[GC.ATAQUES_SEM - 1], barcosAcum: fila[GC.BARCOS - 1], fameAcum: fila[GC.FAME - 1],
          cobertura: cob
        });
        var marcaDia = { clave: _gdsClaveFilaGuerra_(fila, tagPorNombre), estado: _gdsComprobadaDia_(des.fuente, consistencia), firma: _gdsFirmaValoresGuerra_(fila) };   // §PF437 F3
        marcas.push(marcaDia);
        itemsClan.push({ marca: marcaDia, o: o, fuente: des.fuente, consistencia: consistencia, fame: fb.fame, fila: null });
        ultimo = fila;   // el último día con fila da el nombre del jugador y del clan
        cuenta.diasSalida++;
        cuenta.porFuente[des.fuente] = (cuenta.porFuente[des.fuente] || 0) + 1;
        cuenta.porCobertura[cob.estado] = (cuenta.porCobertura[cob.estado] || 0) + 1;
      }
      if (!ultimo) return;
      salida.push({
        temporada: Number(gr.temporada) || 0, semana: Number(gr.semana) || 0, tag: gr.tag, clanTag: clanTagK,
        fila: _gdsFilaSemana_({ temporada: gr.temporada, semana: gr.semana, clanTag: clanTagK, clan: ultimo[GC.CLAN - 1], tag: gr.tag, nombre: ultimo[GC.NOMBRE - 1] }, diasClan)
      });
      cuenta.filasSalida++;
      var filaSal = salida[salida.length - 1].fila;   // §PF437 F3: días comprobados (las 4 últimas columnas, «J Comprobada» a «D Comprobada»)
      itemsClan.forEach(function (it) { it.fila = filaSal; diasGrupo.push(it); });
      for (var dc = filaSal.length - GDS_DIAS.length; dc < filaSal.length; dc++) if (filaSal[dc]) cuenta.comprobadas++;
    });
    // 21-nov-2026 (§PF437 F3, estado «Valores»): con todos los clanes del jugador ya calculados, la semana pasa a «Valores» si _gdsSemanaValoresOk_ lo permite. Solo cambia los días que aún no tienen estado
    // (los de «Valores + Battlelog» se quedan como están) y la celda de «Comprobada» del día en Guerra_Desglose.csv.
    var totalPerfil = perfilFame[(Number(gr.temporada) || 0) + '|' + (Number(gr.semana) || 0) + '|' + tagN];
    if (totalPerfil !== undefined && _gdsSemanaValoresOk_(diasGrupo, totalPerfil)) {
      cuenta.semanasValores++;
      diasGrupo.forEach(function (it) {
        if (it.marca.estado) return;
        it.marca.estado = GDS_COMPROBADA_VALORES;
        it.fila[it.fila.length - GDS_DIAS.length + it.o] = GDS_COMPROBADA_VALORES;
        cuenta.comprobadasValores++;
      });
    }
  }
  salida.sort(function (p, q) {
    if (p.temporada !== q.temporada) return p.temporada - q.temporada;
    if (p.semana !== q.semana) return p.semana - q.semana;
    if (p.tag !== q.tag) return p.tag < q.tag ? -1 : 1;
    return p.clanTag < q.clanTag ? -1 : (p.clanTag > q.clanTag ? 1 : 0);
  });
  return { ok: true, filas: salida.map(function (e) { return e.fila; }), cuenta: cuenta, marcas: marcas };
}

/**
 * _gdsFilaCapturaDeJson_(tag, archivo, datos) — §PF437 fase 2. Fila de Battlelog_Capturas.csv (GDS_CAPTURAS_HEADERS) de UNA captura ya leída (datos = el JSON del battlelog, una lista de batallas).
 * Tag; Archivo (el nombre del JSON); Descargado (hora de Lima, sale del nombre del archivo); EntradaMasAntigua y EntradaMasNueva (battleTime crudo, en UTC, para no perder los segundos
 * al medir la cobertura); Entradas (cuántas trae). Si datos no es una lista o ninguna entrada tiene fecha válida, las dos fechas quedan vacías: la captura se registra pero no sirve para medir.
 * Devuelve null si el nombre no trae la fecha de descarga. No lee Drive ni pide nada a la API. [→ Contexto_Base_Web.md §PF437]
 */
function _gdsFilaCapturaDeJson_(tag, archivo, datos) {
  var descargaMs = _blgDescargaMsDeNombreArchivo_(archivo);
  if (descargaMs === null) return null;
  var antigua = null, nueva = null;
  var entradas = Array.isArray(datos) ? datos.length : 0;
  for (var i = 0; i < entradas; i++) {
    var bt = datos[i] && datos[i].battleTime;
    var ms = _blgParsearBattleTime_(bt);
    if (ms === null) continue;
    if (antigua === null || ms < antigua.ms) antigua = { ms: ms, txt: String(bt).trim() };
    if (nueva === null || ms > nueva.ms) nueva = { ms: ms, txt: String(bt).trim() };
  }
  return [_blgNormalizarTag_(tag), String(archivo), _gdsFechaLima_(descargaMs), antigua ? antigua.txt : '', nueva ? nueva.txt : '', entradas];
}

/**
 * _gdsCapturasDesdeFilas_(filasCsv) — §PF437 fase 2. Lee las filas de Battlelog_Capturas.csv (sin el encabezado) y devuelve { porTag, vistos, descartadas }.
 * porTag: { tag: [{ archivo, descargaMs, inicioMs }] }, solo las capturas medibles (fecha de descarga en el nombre y entrada más antigua válida), en el formato que espera _gdsConstruirFilas_.
 * vistos: { 'tag|archivo': true } de TODAS las capturas registradas, medibles o no, para no volver a abrir su JSON. descartadas: filas sin Tag o sin Archivo.
 * La fecha de descarga se saca del nombre del archivo (no de la columna Descargado, que solo informa y pierde los segundos de la entrada más antigua que sí se conservan en EntradaMasAntigua).
 */
function _gdsCapturasDesdeFilas_(filasCsv) {
  var res = { porTag: {}, vistos: {}, descartadas: 0 };
  if (!Array.isArray(filasCsv)) return res;
  for (var i = 0; i < filasCsv.length; i++) {
    var f = filasCsv[i];
    if (!Array.isArray(f)) continue;
    var tag = _blgNormalizarTag_(f[0]);
    var archivo = String(f[1] === undefined || f[1] === null ? '' : f[1]);
    if (!tag || !archivo) { res.descartadas++; continue; }
    res.vistos[tag + '|' + archivo] = true;
    var descargaMs = _blgDescargaMsDeNombreArchivo_(archivo);
    var inicioMs = _blgParsearBattleTime_(f[3]);
    if (descargaMs === null || inicioMs === null) continue;
    if (!res.porTag[tag]) res.porTag[tag] = [];
    res.porTag[tag].push({ archivo: archivo, descargaMs: descargaMs, inicioMs: inicioMs });
  }
  return res;
}

/**
 * _gdsActualizarCapturas_(tagsNecesarios) — §PF437 fase 2. Mantiene Battlelog_Capturas.csv: lee el CSV, lista los JSON de la carpeta de battlelogs y abre SOLO los de los Tag de tagsNecesarios
 * ({ '#TAG': true }) que todavía no están registrados, dentro de GDS_PRESUPUESTO_CAPTURAS_MS; guarda el CSV si agregó filas. Solo lee Drive: no pide nada a la API (§PF437 punto 7 b).
 * Devuelve { ok, porTag, filas, nuevas, sinLeer, errores } (sinLeer = capturas que quedaron para otra corrida por falta de tiempo; errores = JSON que no se pudieron abrir, no se registran y se reintentan),
 * o { ok: false, motivo }. Un JSON que se abre pero no se puede interpretar queda registrado sin fechas (Entradas 0) para no reabrirlo cada vez.
 */
function _gdsActualizarCapturas_(tagsNecesarios) {
  var csv = _blsLeerCsv_(GDS_CAPTURAS_CSV_NOMBRE, GDS_CAPTURAS_HEADERS);
  if (!csv.ok) return { ok: false, motivo: csv.error };
  var filasCsv = csv.rows.slice();
  var conocidas = _gdsCapturasDesdeFilas_(filasCsv);
  var archivosPorTag = {};
  try {
    archivosPorTag = _blsListarArchivos_().porTag || {};
  } catch (eListar) {
    return { ok: false, motivo: 'no se pudo listar la carpeta de battlelogs: ' + eListar.message };
  }
  var t0 = Date.now(), nuevas = 0, sinLeer = 0, errores = 0, agotado = false;
  var tags = Object.keys(archivosPorTag).filter(function (t) { return tagsNecesarios && tagsNecesarios[_blgNormalizarTag_(t)]; }).sort();
  for (var i = 0; i < tags.length; i++) {
    var lista = archivosPorTag[tags[i]].slice().sort(function (a, b) { return a.orden < b.orden ? -1 : (a.orden > b.orden ? 1 : 0); });
    for (var j = 0; j < lista.length; j++) {
      var a = lista[j];
      var clave = _blgNormalizarTag_(tags[i]) + '|' + a.nombre;
      if (conocidas.vistos[clave]) continue;
      if (agotado || Date.now() - t0 > GDS_PRESUPUESTO_CAPTURAS_MS) { agotado = true; sinLeer++; continue; }
      var texto;
      try { texto = a.file.getBlob().getDataAsString(); } catch (eLeer) { errores++; continue; }
      var datos = null;
      try { datos = JSON.parse(texto); } catch (eJson) { datos = null; }
      var fila = _gdsFilaCapturaDeJson_(tags[i], a.nombre, datos);
      if (!fila) { errores++; continue; }
      filasCsv.push(fila);
      conocidas.vistos[clave] = true;
      nuevas++;
    }
  }
  if (nuevas > 0) {
    filasCsv.sort(function (p, q) {
      if (p[0] !== q[0]) return p[0] < q[0] ? -1 : 1;
      var mp = _blgDescargaMsDeNombreArchivo_(p[1]) || 0, mq = _blgDescargaMsDeNombreArchivo_(q[1]) || 0;
      if (mp !== mq) return mp - mq;
      return p[1] < q[1] ? -1 : (p[1] > q[1] ? 1 : 0);
    });
    try {
      _saveCSVToDrive(GDS_CAPTURAS_CSV_NOMBRE, _encodeCSV([GDS_CAPTURAS_HEADERS].concat(filasCsv)));
    } catch (eGuardar) {
      return { ok: false, motivo: 'no se pudo guardar ' + GDS_CAPTURAS_CSV_NOMBRE + ': ' + eGuardar.message };
    }
  }
  return { ok: true, porTag: _gdsCapturasDesdeFilas_(filasCsv).porTag, filas: filasCsv.length, nuevas: nuevas, sinLeer: sinLeer, errores: errores };
}

// ----- Hoja contra correcciones -----

/**
 * _hccCompararHojaConCorrecciones_(filas, overlay, temporada) [→ Contexto_Base_Web.md §18B121]
 */
function _hccCompararHojaConCorrecciones_(filas, overlay, temporada) {
  var porClan = {};   // "tag|semana|clan" -> mejor fila
  var i, f;
  for (i = 0; i < filas.length; i++) {
    f = filas[i];
    if (String(f[GC.TEMPORADA - 1]).trim() !== String(temporada)) continue;
    var tag = _blgNormalizarTag_(String(f[GC.TAG - 1]).trim());
    if (!tag) continue;
    var sem = String(f[GC.SEMANA - 1]).trim();
    var pidx = _blgNumero_(f[GC.PERIOD_IDX - 1]);
    if (pidx === null) continue;
    var num = _blgNumero_(f[GC.NUM - 1]);
    var clave = tag + '|' + sem + '|' + String(f[GC.CLAN - 1]).trim();
    var previa = porClan[clave];
    if (!previa || pidx > previa.pidx || (pidx === previa.pidx && (num === null ? -1 : num) > previa.num)) {
      porClan[clave] = { tag: tag, sem: sem, clan: String(f[GC.CLAN - 1]).trim(), pidx: pidx, num: (num === null ? -1 : num), fila: f };
    }
  }

  var porSemana = {}; // "tag|semana" -> { clanes: [...], ataques, fame, pidxMax, ... }
  Object.keys(porClan).forEach(function (k) {
    var p = porClan[k];
    var ks = p.tag + '|' + p.sem;
    if (!porSemana[ks]) porSemana[ks] = { tag: p.tag, sem: p.sem, nombre: '', clanes: [], ataques: 0, fame: 0, pidxMax: -1, filaMax: null };
    var g = porSemana[ks];
    g.ataques += _blgNumero_(p.fila[GC.ATAQUES_SEM - 1]) || 0;
    g.fame += _blgNumero_(p.fila[GC.FAME - 1]) || 0;
    if (p.clan && g.clanes.indexOf(p.clan) < 0) g.clanes.push(p.clan);
    if (!g.nombre) g.nombre = String(p.fila[GC.NOMBRE - 1] || '').trim();
    if (p.pidx > g.pidxMax) { g.pidxMax = p.pidx; g.filaMax = p.fila; }
  });

  // overlay por (tag normalizado, semana) de la temporada
  var ovPorTag = {};
  Object.keys(overlay || {}).forEach(function (k) {
    var p = k.split('|'); // temporada | semana | tag
    if (String(p[0]).trim() !== String(temporada)) return;
    ovPorTag[_blgNormalizarTag_(p[2]) + '|' + String(p[1]).trim()] = overlay[k];
  });

  var cuenta = { paresHoja: 0, comparados: 0, iguales: 0, hojaMayor: 0, hojaMenor: 0, mixtas: 0,
                 sinCorreccion: 0, semanaIncompleta: 0, correccionesSinFilaEnHoja: 0, soloFameDifiere: 0 };
  var resultados = [];
  Object.keys(porSemana).forEach(function (ks) {
    var g = porSemana[ks];
    cuenta.paresHoja++;
    var ov = ovPorTag[ks];
    if (!ov) { cuenta.sinCorreccion++; return; }
    if (g.pidxMax % 7 !== 6) { cuenta.semanaIncompleta++; return; }
    cuenta.comparados++;
    var dA = g.ataques - (Number(ov.ataquesSemana) || 0);
    var dF = g.fame - (Number(ov.fame) || 0);
    var estado;
    if (dA === 0 && dF === 0) { estado = 'igual'; cuenta.iguales++; }
    else if (dA >= 0 && dF >= 0) { estado = 'hoja-mayor'; cuenta.hojaMayor++; }
    else if (dA <= 0 && dF <= 0) { estado = 'hoja-menor'; cuenta.hojaMenor++; }
    else { estado = 'mixta'; cuenta.mixtas++; }
    if (estado !== 'igual' && dA === 0) cuenta.soloFameDifiere++;
    if (estado === 'igual') return;
    resultados.push({
      semana: g.sem, tag: g.tag, nombre: g.nombre, clanes: g.clanes.slice(),
      dia: String(g.filaMax[GC.DIA - 1] || '').trim(), diaGuerra: g.filaMax[GC.DIA_GUERRA - 1],
      origen: String(g.filaMax[GC.ORIGEN - 1] || '').trim(),
      hojaAtaques: g.ataques, hojaFame: g.fame,
      corrAtaques: Number(ov.ataquesSemana) || 0, corrFame: Number(ov.fame) || 0,
      aprobacion: ov.aprobacion || '', implementacion: ov.implementacion || '',
      dAtaques: dA, dFame: dF, estado: estado
    });
  });

  var sinFila = [];
  Object.keys(ovPorTag).forEach(function (ks) {
    if (!porSemana[ks]) { cuenta.correccionesSinFilaEnHoja++; sinFila.push(ks); }
  });

  // Orden: primero las que difieren en ataques, luego las que solo difieren en fame; dentro, semana y tag.
  resultados.sort(function (a, b) {
    var pa = a.dAtaques !== 0 ? 0 : 1, pb = b.dAtaques !== 0 ? 0 : 1;
    if (pa !== pb) return pa - pb;
    var sa = Number(a.semana) || 0, sb = Number(b.semana) || 0;
    if (sa !== sb) return sa - sb;
    return a.tag < b.tag ? -1 : (a.tag > b.tag ? 1 : 0);
  });
  sinFila.sort();
  return { resultados: resultados, cuenta: cuenta, sinFila: sinFila };
}

/**
 * _hccPisoLogDeResumen_(resumen) [→ Contexto_Base_Web.md §18B122]
 */
function _hccPisoLogDeResumen_(resumen) {
  var ataques = 0, fame = 0, amb = 0;
  Object.keys(resumen.porClanDia || {}).forEach(function (cl) {
    var dias = resumen.porClanDia[cl] || [];
    for (var d = 0; d < dias.length; d++) { ataques += dias[d].mazosMin; fame += dias[d].fameMin; }
  });
  (resumen.ambiguas || []).forEach(function (it) {
    if (it.puedeSerFuera) return;
    ataques += it.mazosMin; fame += it.fameMin; amb++;
  });
  return { ataques: ataques, fame: fame, ambiguasIncluidas: amb };
}

/**
 * _hccVeredictoLog_(hojaA, hojaF, corrA, corrF, pisoA, pisoF) [→ Contexto_Base_Web.md §18B123]
 */
function _hccVeredictoLog_(hojaA, hojaF, corrA, corrF, pisoA, pisoF) {
  var minPorAtaque = Math.min(FAME_BARCO_PIERDE, FAME_PVP_PIERDE);
  var notas = [];
  if (hojaF < minPorAtaque * hojaA) notas.push('la fame de la hoja (' + hojaF + ') no alcanza para sus ' + hojaA + ' ataque(s) (minimo ' + (minPorAtaque * hojaA) + ')');
  if (corrF < minPorAtaque * corrA) notas.push('la fame de la correccion (' + corrF + ') no alcanza para sus ' + corrA + ' ataque(s) (minimo ' + (minPorAtaque * corrA) + ')');
  function cmp(h, c, piso) {
    if (h === c) return 'igual';
    if (piso > Math.max(h, c)) return 'ambas-bajas';
    if (piso > c && piso <= h) return 'hoja';
    if (piso > h && piso <= c) return 'correccion';
    return 'no-distingue';
  }
  var vA = cmp(hojaA, corrA, pisoA);
  var vF = cmp(hojaF, corrF, pisoF);
  var codigo = vA !== 'igual' ? vA : vF;
  var campo = vA !== 'igual' ? 'ataques' : 'fame';
  if (codigo === 'no-distingue' && vF !== 'igual' && vF !== 'no-distingue') { codigo = vF; campo = 'fame'; }
  var textos = {
    'hoja': 'EL LOG RESPALDA LA HOJA (su piso de ' + campo + ' supera a la correccion y no a la hoja)',
    'correccion': 'EL LOG RESPALDA LA CORRECCION (su piso de ' + campo + ' supera a la hoja y no a la correccion)',
    'ambas-bajas': 'EL LOG SUPERA A LAS DOS (su piso de ' + campo + ' es mayor que hoja y correccion)',
    'no-distingue': 'EL LOG NO DISTINGUE (su piso no llega a ninguno de los dos valores; el log suele perder batallas, no favorece a ninguno)',
    'igual': 'SIN DIFERENCIA'
  };
  return { codigo: codigo, campo: campo, texto: textos[codigo], notas: notas };
}

// ----- Domingo y semana desde el JSON de RoyaleAPI -----

/**
 * _cdjEntero_(v) [→ Contexto_Base_Web.md §PF123]
 * Entero de una celda (vacio o no numerico = 0; trunca hacia cero).
 */
function _cdjEntero_(v) {
  if (v === '' || v === null || v === undefined) return 0;
  var n = Number(v);
  if (!isFinite(n)) return 0;
  return n < 0 ? Math.ceil(n) : Math.floor(n);
}

/**
 * _cdjNormalizarClan_(c) [→ Contexto_Base_Web.md §PF123]
 * En los registros perfil de RoyaleAPI el clan a veces trae basura de rascado (salto de linea y una fecha): se corta en el primer salto de linea.
 */
function _cdjNormalizarClan_(c) {
  return String(c === null || c === undefined ? '' : c).split('\n')[0].trim();
}

/**
 * _cdjEstadoDia_(m, a, b) [→ Contexto_Base_Web.md §PF123]
 * 'sin_ataques' si todo es 0; 'existe' si (medallas, ataques, barcos) es un dia posible (equivale a una clave de Diario_C); 'no_existe' en otro caso.
 */
function _cdjEstadoDia_(m, a, b) {
  if (a === 0 && m === 0 && b === 0) return 'sin_ataques';
  var k = m + '|' + a + '|' + b;
  if (_CDJ_CACHE_DIA_POSIBLE[k] === undefined) _CDJ_CACHE_DIA_POSIBLE[k] = _fameEsPosibleDia_(a, m, b);
  return _CDJ_CACHE_DIA_POSIBLE[k] ? 'existe' : 'no_existe';
}

/**
 * _cdjIndexarRegistrosJson_(registrosPorTag) [→ Contexto_Base_Web.md §PF123]
 * registrosPorTag: { '#TAG': [registro, ...] } con los registros de todos los JSON individuales de ese tag.
 * Devuelve { series: { 'TAG|clan|T|S': [[ataques, fame, barcos|null, fuente, cerrada], ...] }, porSemana: { 'T|S': { 'TAG': { clan: true } } } }.
 */
function _cdjIndexarRegistrosJson_(registrosPorTag) {
  var series = {}, porSemana = {};
  Object.keys(registrosPorTag || {}).forEach(function (tagCrudo) {
    var tag = String(tagCrudo).trim().toUpperCase();
    (registrosPorTag[tagCrudo] || []).forEach(function (x) {
      if (!x || x.externa === true) return; // §PF340: las filas de clan externo viven solo en el JSON individual; nunca entran a Guerra ni a Backup_Guerra.csv
      var t = Number(x.temporadaInterna), s = Number(x.semana);
      var ataques = Number(x.ataques), fame = Number(x.fame);
      if (!(t > 0) || !(s > 0) || !isFinite(ataques) || !isFinite(fame)) return;
      var barcos = (x.barcos === null || x.barcos === undefined || x.barcos === '') ? null : Number(x.barcos);
      if (barcos !== null && !isFinite(barcos)) barcos = null;
      var clan = _cdjNormalizarClan_(x.clan);
      var v = [ataques, fame, barcos, String(x.fuente || ''), !!x.cerrada];
      var k = tag + '|' + clan + '|' + t + '|' + s;
      var lista = series[k] || (series[k] = []);
      var vk = JSON.stringify(v);
      for (var i = 0; i < lista.length; i++) { if (JSON.stringify(lista[i]) === vk) return; }
      lista.push(v);
      var ks = t + '|' + s;
      if (!porSemana[ks]) porSemana[ks] = {};
      if (!porSemana[ks][tag]) porSemana[ks][tag] = {};
      porSemana[ks][tag][clan] = true;
    });
  });
  return { series: series, porSemana: porSemana };
}

/**
 * _cdjJsonDeSerie_(regs) [→ Contexto_Base_Web.md §PF123]
 * Valor semanal del JSON para una serie. Prefiere los registros cerrados (perfil, log, analytics). Si solo hay riverrace (instantanea de una semana sin cerrar)
 * usa el mayor, que es un piso y no el total. Devuelve { estado, ataques, fame, barcos, fuentes, cerrado }.
 */
function _cdjJsonDeSerie_(regs) {
  var vacio = { estado: 'sin_json', ataques: null, fame: null, barcos: null, fuentes: [], cerrado: false };
  if (!regs || !regs.length) return vacio;
  function unicos(lista) {
    var o = {};
    lista.forEach(function (z) { o[z] = true; });
    return Object.keys(o).sort();
  }
  var cerr = regs.filter(function (r) { return r[4]; });
  if (!cerr.length) {
    var mejor = regs[0];
    regs.forEach(function (r) { if (r[0] > mejor[0] || (r[0] === mejor[0] && r[1] > mejor[1])) mejor = r; });
    return { estado: 'ok', ataques: mejor[0], fame: mejor[1], barcos: mejor[2], fuentes: unicos(regs.map(function (r) { return r[3]; })), cerrado: false };
  }
  var pares = {}, barcos = {}, nPares = 0, nBarcos = 0;
  cerr.forEach(function (r) {
    var kp = r[0] + '|' + r[1];
    if (!pares[kp]) { pares[kp] = [r[0], r[1]]; nPares++; }
    if (r[2] !== null && !barcos[r[2]]) { barcos[r[2]] = true; nBarcos++; }
  });
  var fuentes = unicos(cerr.map(function (r) { return r[3]; }));
  if (nPares > 1 || nBarcos > 1) return { estado: 'json_inconsistente', ataques: null, fame: null, barcos: null, fuentes: fuentes, cerrado: true };
  var par = pares[Object.keys(pares)[0]];
  var bk = Object.keys(barcos);
  return { estado: 'ok', ataques: par[0], fame: par[1], barcos: bk.length ? Number(bk[0]) : null, fuentes: fuentes, cerrado: true };
}

/**
 * _calcularCompletarDomingoDesdeJson_(filas, indiceJson, opciones) [→ Contexto_Base_Web.md §PF123]
 * Funcion pura (sin Drive ni hoja). filas: filas de Guerra (GUERRA_TOTAL_COLS columnas, indices GC). indiceJson: salida de _cdjIndexarRegistrosJson_.
 * Devuelve { cambios, cotejo, conteo }:
 *  - cambios: una por serie a completar { idx (fila en filas), temporada, semana, tag, nombre, clan, periodIndex, ataquesHoyAnt, ataquesHoyNuevo, ataquesSemAnt,
 *    ataquesSemNueva, fameAnt, fameNueva, barcosAnt, barcosNuevo, origenAnt, jsonAtaques, jsonFame, jsonBarcos, jsonFuentes, detalle };
 *  - cotejo: una por serie con el estado (coincide, sin_json, json_mas_reconstruido, json_mas_no_resuelve, json_menos, json_distinto, json_inconsistente, json_sin_cerrar);
 *  - conteo: { estado: cantidad }.
 */
function _calcularCompletarDomingoDesdeJson_(filas, indiceJson, opciones) {
  opciones = opciones || {};
  var topeA = opciones.topeAtaquesDia || COMPLETAR_DOMINGO_JSON_TOPE_ATAQUES_DIA;
  var topeM = opciones.topeMedallasDia || COMPLETAR_DOMINGO_JSON_TOPE_MEDALLAS_DIA;
  var letraDomingo = opciones.letraDomingo || COMPLETAR_DOMINGO_JSON_LETRA_DOMINGO;
  var semanas = {}, orden = [];
  for (var i = 0; i < filas.length; i++) {
    var f = filas[i];
    if (String(f[GC.ETAPA - 1] || '').trim() !== 'Guerra') continue;
    var t = _cdjEntero_(f[GC.TEMPORADA - 1]), s = _cdjEntero_(f[GC.SEMANA - 1]);
    if (!(t > 0) || !(s > 0)) continue;
    var ks = t + '|' + s;
    if (!semanas[ks]) { semanas[ks] = { t: t, s: s, idxs: [] }; orden.push(ks); }
    semanas[ks].idxs.push(i);
  }
  orden.sort(function (x, y) {
    var a = x.split('|'), b = y.split('|');
    return (Number(a[0]) - Number(b[0])) || (Number(a[1]) - Number(b[1]));
  });
  var salida = { cambios: [], repartos: [], cotejo: [], conteo: {}, repararMenos: !!opciones.repararMenos };
  orden.forEach(function (ks) { _cdjProcesarSemana_(filas, semanas[ks], indiceJson, topeA, topeM, letraDomingo, salida); });
  salida.cotejo.forEach(function (c) { salida.conteo[c.estado] = (salida.conteo[c.estado] || 0) + 1; });
  return salida;
}

/**
 * _cdjProcesarSemana_(filas, sem, indiceJson, topeA, topeM, letraDomingo, salida) [→ Contexto_Base_Web.md §PF123]
 * Cotejo y reconstruccion de UNA semana (ver _calcularCompletarDomingoDesdeJson_).
 */
function _cdjProcesarSemana_(filas, sem, indiceJson, topeA, topeM, letraDomingo, salida) {
  var T = sem.t, S = sem.s;
  var piSet = {}, letras = {};
  sem.idxs.forEach(function (i) {
    var f = filas[i];
    var pi = _cdjEntero_(f[GC.PERIOD_IDX - 1]);
    piSet[pi] = true;
    var l = String(f[GC.DIA - 1] || '').trim();
    if (!letras[pi]) letras[pi] = {};
    letras[pi][l] = (letras[pi][l] || 0) + 1;
  });
  var pis = Object.keys(piSet).map(Number).sort(function (a, b) { return a - b; });
  var dom = pis.length ? pis[pis.length - 1] : null;
  var letraDom = '';
  if (dom !== null) {
    var mejorN = -1;
    Object.keys(letras[dom]).forEach(function (l) { if (letras[dom][l] > mejorN) { mejorN = letras[dom][l]; letraDom = l; } });
  }
  var domEsDomingo = (letraDom === letraDomingo);

  // Series (jugador + clan): gana la ultima fila del archivo si un periodIndex se repite.
  var series = {}, repetidas = {}, claves = [];
  sem.idxs.forEach(function (i) {
    var f = filas[i];
    var tag = String(f[GC.TAG - 1] || '').trim().toUpperCase();
    var clan = String(f[GC.CLAN - 1] === null || f[GC.CLAN - 1] === undefined ? '' : f[GC.CLAN - 1]).trim();
    var pi = _cdjEntero_(f[GC.PERIOD_IDX - 1]);
    var sk = tag + '|' + clan;
    if (!series[sk]) { series[sk] = { tag: tag, clan: clan, porPi: {} }; repetidas[sk] = {}; claves.push(sk); }
    if (series[sk].porPi[pi] !== undefined) repetidas[sk][pi] = true;
    series[sk].porPi[pi] = i;
  });

  // Valores del dia por serie (Fame y Barcos son acumulados de la semana: el dia es la diferencia con la fila anterior).
  var dia = {};
  claves.forEach(function (sk) {
    var d = series[sk].porPi;
    var ps = Object.keys(d).map(Number).sort(function (a, b) { return a - b; });
    var pf = 0, pb = 0;
    ps.forEach(function (pi) {
      var f = filas[d[pi]];
      var fame = _cdjEntero_(f[GC.FAME - 1]), barcos = _cdjEntero_(f[GC.BARCOS - 1]), ataques = _cdjEntero_(f[GC.ATAQUES_HOY - 1]);
      dia[sk + '|' + pi] = { m: fame - pf, a: ataques, b: barcos - pb, i: d[pi], recon: false };
      pf = fame; pb = barcos;
    });
  });

  // Cotejo con el JSON.
  var candidatos = {}, candidatosMenos = {};
  var cotejoSemana = [];
  var tagsJsonSemana = (indiceJson.porSemana && indiceJson.porSemana[T + '|' + S]) || {};
  claves.sort().forEach(function (sk) {
    var ser = series[sk], d = ser.porPi;
    var ps = Object.keys(d).map(Number).sort(function (a, b) { return a - b; });
    var ultPi = ps[ps.length - 1];
    var ult = filas[d[ultPi]];
    var aS = 0;
    ps.forEach(function (pi) { aS += _cdjEntero_(filas[d[pi]][GC.ATAQUES_HOY - 1]); });
    var fS = _cdjEntero_(ult[GC.FAME - 1]), bS = _cdjEntero_(ult[GC.BARCOS - 1]);
    var js = _cdjJsonDeSerie_(indiceJson.series[ser.tag + '|' + ser.clan + '|' + T + '|' + S]);
    var fila = { temporada: T, semana: S, tag: ser.tag, nombre: String(ult[GC.NOMBRE - 1] || ''), clan: ser.clan, estado: '', tipo: '', detalle: '',
      idxDomingo: null, aS: aS, fS: fS, bS: bS, ja: js.ataques, jf: js.fame, jb: js.barcos, fuentes: js.fuentes.join(','), origenAnt: '' };
    if (js.estado === 'sin_json') {
      var otros = Object.keys(tagsJsonSemana[ser.tag] || {}).filter(function (c) { return c !== ser.clan; }).sort();
      fila.estado = 'sin_json'; fila.tipo = 'Aviso';
      fila.detalle = 'No hay JSON de ese jugador y clan esa semana' + (otros.length ? ' (hay JSON de otro clan del mismo jugador: ' + otros.join(' | ') + ')' : '');
    } else if (js.estado === 'json_inconsistente') {
      fila.estado = 'json_inconsistente'; fila.tipo = 'No se toca';
      fila.detalle = 'Los registros cerrados del JSON no coinciden entre si';
    } else {
      var da = js.ataques - aS, df = js.fame - fS, db = (js.barcos !== null) ? (js.barcos - bS) : 0;
      var txt = 'JSON - Guerra: ataques ' + (da > 0 ? '+' : '') + da + ', fame ' + (df > 0 ? '+' : '') + df + ', barcos ' + (db > 0 ? '+' : '') + db;
      if (da === 0 && df === 0 && db === 0) {
        fila.estado = 'coincide'; fila.tipo = '';
      } else if (!js.cerrado) {
        fila.estado = 'json_sin_cerrar'; fila.tipo = 'No se toca';
        fila.detalle = txt + ' (instantanea de una semana sin cerrar: es un piso, no el total)';
      } else if (da >= 0 && df >= 0 && db >= 0) {
        fila.estado = 'json_mas'; fila.detalle = txt;
        candidatos[sk] = { da: da, df: df, db: db, js: js };
      } else if (da <= 0 && df <= 0 && db <= 0) {
        fila.estado = 'json_menos'; fila.tipo = 'No se toca'; fila.detalle = txt;
        candidatosMenos[sk] = { js: js };
      } else {
        fila.estado = 'json_distinto'; fila.tipo = 'No se toca'; fila.detalle = txt + ' (unos suben y otros bajan)';
      }
    }
    cotejoSemana.push({ sk: sk, fila: fila });
  });

  // Reconstruccion: lo que el JSON trae de mas va al domingo, solo si el reparto es posible.
  var motivo = {}, prov = {};
  Object.keys(candidatos).forEach(function (sk) {
    var c = candidatos[sk];
    var x = dia[sk + '|' + dom];
    var ps = Object.keys(series[sk].porPi).map(Number);
    var ultPi = Math.max.apply(null, ps);
    if (!domEsDomingo) { motivo[sk] = 'la ultima fila de la semana no es un domingo (' + (letraDom || 'sin dia') + '): semana abierta o incompleta'; return; }
    if (!x || ultPi !== dom) { motivo[sk] = 'no hay fila de domingo para esa serie'; return; }
    if (repetidas[sk][dom]) { motivo[sk] = 'la fila del domingo esta repetida en la hoja: revisar a mano'; return; }
    // §PF298 (30-oct-2026, criterio 1 de §PF160): si a la serie le falta una fila ENTRE su primer y su ultimo dia, lo que el JSON trae de mas puede ser de ese dia y no del domingo; no se vuelca todo al domingo, se deja a revision manual. (Una serie que empieza tarde, p. ej. un ingreso el sabado, es contigua y no cae aqui.)
    var psSerie = ps.slice().sort(function (u, v) { return u - v; });
    if (psSerie[psSerie.length - 1] - psSerie[0] + 1 !== psSerie.length) { motivo[sk] = 'a la serie le falta la fila de un dia intermedio (periodIndex ' + psSerie.join(', ') + '): lo que el JSON trae de mas puede no ser del domingo; revisar a mano'; return; }
    var p = { m: x.m + c.df, a: x.a + c.da, b: x.b + c.db };
    if (p.a > topeA || p.m < 0 || p.m > topeM) { motivo[sk] = 'el domingo pasaria el tope diario (' + topeA + ' ataques o ' + topeM + ' medallas)'; return; }
    prov[sk] = p;
  });
  // La suma de los clanes del mismo jugador el domingo debe seguir siendo un dia posible.
  var porJugador = {};
  Object.keys(prov).forEach(function (sk) {
    var tag = series[sk].tag;
    if (!porJugador[tag]) porJugador[tag] = [];
    porJugador[tag].push(sk);
  });
  Object.keys(porJugador).forEach(function (tag) {
    var tot = { m: 0, a: 0, b: 0 };
    claves.forEach(function (sk) {
      if (series[sk].tag !== tag) return;
      var v = dia[sk + '|' + dom];
      if (!v) return;
      var src = prov[sk] || v;
      tot.m += src.m; tot.a += src.a; tot.b += src.b;
    });
    if (_cdjEstadoDia_(tot.m, tot.a, tot.b) === 'no_existe' || tot.a > topeA) {
      porJugador[tag].forEach(function (sk) {
        motivo[sk] = 'la suma de los clanes del jugador el domingo (' + tot.m + ' medallas, ' + tot.a + ' ataques, ' + tot.b + ' barcos) no es un dia posible';
        delete prov[sk];
      });
    }
  });

  // Reparto de lo que el JSON trae de MENOS (solo en el modo salida.repararMenos): se reparte la semana de la serie con _repartirSemanaConjunto_().
  var repMenos = {}, motivoMenos = {};
  if (salida.repararMenos) {
    Object.keys(candidatosMenos).forEach(function (sk) {
      if (Object.keys(repetidas[sk]).length) { motivoMenos[sk] = 'hay un periodo repetido en la hoja para esa serie: revisar a mano'; return; }
      var r = _cdjRepartirSerieMenos_(filas, series[sk], candidatosMenos[sk].js);
      if (r.ok) repMenos[sk] = r; else motivoMenos[sk] = r.motivo;
    });
    // Cada dia que cambia, la suma de los clanes del mismo jugador debe seguir siendo un dia posible y no pasar de topeA ataques.
    var tagsRep = {};
    Object.keys(repMenos).forEach(function (sk) { tagsRep[series[sk].tag] = true; });
    Object.keys(tagsRep).forEach(function (tag) {
      var pisCambiados = {};
      Object.keys(repMenos).forEach(function (sk) {
        if (series[sk].tag !== tag) return;
        repMenos[sk].cambios.forEach(function (c) { pisCambiados[c.periodIndex] = true; });
      });
      var malo = '';
      Object.keys(pisCambiados).forEach(function (pi) {
        var tot = { m: 0, a: 0, b: 0 };
        claves.forEach(function (sk) {
          if (series[sk].tag !== tag) return;
          var v = repMenos[sk] ? repMenos[sk].dias[pi] : dia[sk + '|' + pi];
          if (!v) return;
          tot.m += v.m; tot.a += v.a; tot.b += v.b;
        });
        // §PF494: el domingo con g ataques sin medallas (clan terminado) no esta en la tabla de dias posibles; se acepta solo si el reparto lo eligio en ese periodo.
        var domGOk = false;
        Object.keys(repMenos).forEach(function (sk2) {
          if (series[sk2].tag === tag && repMenos[sk2].domingoSinMedallasPi === Number(pi) && tot.m === 0 && tot.a >= 1 && tot.a <= CGW_MAX_ATAQUES_SIN_FAME && tot.b === 0) domGOk = true; // 22-nov-2026 (§PF183 actualización 52): sin medallas y sin barcos (con el clan terminado no se ataca barcos)
        });
        if (!malo && ((_cdjEstadoDia_(tot.m, tot.a, tot.b) === 'no_existe' && !domGOk) || tot.a > topeA)) {
          malo = 'la suma de los clanes del jugador el periodo ' + pi + ' (' + tot.m + ' medallas, ' + tot.a + ' ataques, ' + tot.b + ' barcos) no es un dia posible';
        }
      });
      if (malo) {
        Object.keys(repMenos).forEach(function (sk) {
          if (series[sk].tag !== tag) return;
          motivoMenos[sk] = malo;
          delete repMenos[sk];
        });
      }
    });
  }

  cotejoSemana.forEach(function (e) {
    var fila = e.fila, sk = e.sk;
    if (fila.estado === 'json_menos' && salida.repararMenos) {
      if (repMenos[sk]) {
        fila.estado = 'json_menos_reparado'; fila.tipo = 'Cambio';
        fila.detalle += ' | semana repartida con el JSON';
        salida.repartos.push({ temporada: T, semana: S, tag: fila.tag, nombre: fila.nombre, clan: fila.clan, cambios: repMenos[sk].cambios,
          jsonAtaques: fila.ja, jsonFame: fila.jf, jsonBarcos: fila.jb, jsonFuentes: fila.fuentes, detalle: fila.detalle });
      } else {
        fila.estado = 'json_menos_no_resuelve'; fila.tipo = 'SIN RESOLVER';
        fila.detalle += ' | ' + (motivoMenos[sk] || '');
      }
    }
    if (fila.estado === 'json_mas') {
      if (prov[sk]) {
        var c = candidatos[sk], x = dia[sk + '|' + dom];
        var f = filas[x.i];
        fila.estado = 'json_mas_reconstruido'; fila.tipo = 'Cambio';
        fila.detalle += ' | domingo completado';
        fila.idxDomingo = x.i;
        fila.origenAnt = String(f[GC.ORIGEN - 1] || '');
        salida.cambios.push({
          idx: x.i, temporada: T, semana: S, tag: fila.tag, nombre: fila.nombre, clan: fila.clan, periodIndex: dom,
          ataquesHoyAnt: _cdjEntero_(f[GC.ATAQUES_HOY - 1]), ataquesHoyNuevo: prov[sk].a,
          ataquesSemAnt: _cdjEntero_(f[GC.ATAQUES_SEM - 1]), ataquesSemNueva: c.js.ataques,
          fameAnt: _cdjEntero_(f[GC.FAME - 1]), fameNueva: c.js.fame,
          barcosAnt: _cdjEntero_(f[GC.BARCOS - 1]), barcosNuevo: fila.bS + c.db,
          origenAnt: fila.origenAnt, jsonAtaques: c.js.ataques, jsonFame: c.js.fame, jsonBarcos: c.js.barcos, jsonFuentes: fila.fuentes,
          detalle: fila.detalle
        });
      } else {
        fila.estado = 'json_mas_no_resuelve'; fila.tipo = 'SIN RESOLVER';
        fila.detalle += ' | ' + (motivo[sk] || '');
      }
    }
    salida.cotejo.push(fila);
  });
}

/**
 * _cdjRepartirSerieMenos_(filas, ser, js) [→ Contexto_Base_Web.md §PF123]
 * Para una serie (jugador y clan, una semana) donde el JSON cerrado de RoyaleAPI trae MENOS que lo guardado: reparte la semana con
 * _repartirSemanaConjunto_() (ataques, barcos y fame del JSON a la vez) sobre COPIAS de las filas; no escribe en el arreglo recibido.
 * Devuelve { ok:false, motivo } o { ok:true, cambios:[{ idx, periodIndex, letra, ataquesHoyAnt, ataquesHoyNuevo, ataquesSemAnt, ataquesSemNueva,
 * fameAnt, fameNueva, barcosAnt, barcosNuevo, origenAnt, origenNuevo }], dias:{ periodIndex: {m, a, b} } } (dias = el dia nuevo de cada fila).
 */
function _cdjRepartirSerieMenos_(filas, ser, js) {
  var pis = Object.keys(ser.porPi).map(Number).sort(function (a, b) { return a - b; });
  var tmp = [], offsets = {}, info = [];
  for (var p = 0; p < pis.length; p++) {
    var i = ser.porPi[pis[p]];
    var letra = String(filas[i][GC.DIA - 1] || '').trim();
    var off = REPARAR_SEMANA_JSON_OFFSET_DIA[letra];
    if (off === undefined) return { ok: false, motivo: 'dia de guerra no reconocido (' + (letra || 'vacio') + ')' };
    if (offsets[off] !== undefined) return { ok: false, motivo: 'hay dos filas el mismo dia (' + letra + ')' };
    tmp.push(filas[i].slice());
    offsets[off] = tmp.length - 1;
    info.push({ i: i, pi: pis[p], letra: letra });
  }
  var rep = _repartirSemanaConjunto_(tmp, offsets, { ataquesSemana: js.ataques, fame: js.fame, barcos: js.barcos });
  if (!rep.ok) return { ok: false, motivo: rep.motivo };
  var cambios = [], dias = {}, pf = 0, pb = 0;
  for (var q = 0; q < info.length; q++) {
    var a = filas[info[q].i], n = tmp[q];
    var fN = _cdjEntero_(n[GC.FAME - 1]), bN = _cdjEntero_(n[GC.BARCOS - 1]);
    dias[info[q].pi] = { m: fN - pf, a: _cdjEntero_(n[GC.ATAQUES_HOY - 1]), b: bN - pb };
    pf = fN; pb = bN;
    if (_cdjEntero_(a[GC.ATAQUES_HOY - 1]) !== _cdjEntero_(n[GC.ATAQUES_HOY - 1]) || _cdjEntero_(a[GC.ATAQUES_SEM - 1]) !== _cdjEntero_(n[GC.ATAQUES_SEM - 1]) ||
        _cdjEntero_(a[GC.FAME - 1]) !== fN || _cdjEntero_(a[GC.BARCOS - 1]) !== bN) {
      var og = String(a[GC.ORIGEN - 1] || '').trim();
      cambios.push({ idx: info[q].i, periodIndex: info[q].pi, letra: info[q].letra,
        ataquesHoyAnt: _cdjEntero_(a[GC.ATAQUES_HOY - 1]), ataquesHoyNuevo: _cdjEntero_(n[GC.ATAQUES_HOY - 1]),
        ataquesSemAnt: _cdjEntero_(a[GC.ATAQUES_SEM - 1]), ataquesSemNueva: _cdjEntero_(n[GC.ATAQUES_SEM - 1]),
        fameAnt: _cdjEntero_(a[GC.FAME - 1]), fameNueva: fN, barcosAnt: _cdjEntero_(a[GC.BARCOS - 1]), barcosNuevo: bN,
        origenAnt: og, origenNuevo: (og === '' || og === 'Original') ? 'Corregido' : og });
    }
  }
  if (!cambios.length) return { ok: false, motivo: 'el reparto no cambia ninguna fila' };
  // §PF494: si el reparto dejo el domingo con g ataques sin medallas (clan terminado, §PF493), se anota en que periodo para que el validador por dia lo acepte.
  var domPi = null;
  if (rep.domingoSinMedallas > 0) { for (var z = 0; z < info.length; z++) { if (info[z].letra === 'D') domPi = info[z].pi; } }
  return { ok: true, cambios: cambios, dias: dias, domingoSinMedallasPi: domPi, domingoSinMedallas: rep.domingoSinMedallas || 0 };
}

/**
 * _cdjCargarRegistrosJsonDrive_(tagsSet, presupuestoMs) [→ Contexto_Base_Web.md §PF123]
 * Lee TODOS los JSON individuales de RoyaleAPI de esos tags (si un tag tiene mas de un archivo, junta los registros de todos). Se detiene si se pasa del presupuesto
 * de tiempo: en ese caso devuelve ok:false y no se debe escribir nada.
 * REANUDABLE (§PF492, 15-nov-2026): al pasarse del presupuesto guarda el avance (token del iterador de Drive y lo ya leido) en CDJ_LECTURA_PROGRESO_FILE y devuelve
 * avanceGuardado:true; la siguiente corrida con el mismo conjunto de tags sigue desde ahi en vez de empezar de cero. Al terminar de leer todo borra el avance y
 * devuelve ok:true como siempre. Siempre lee al menos un archivo por corrida, para que una corrida lenta no se quede sin avanzar.
 */
function _cdjCargarRegistrosJsonDrive_(tagsSet, presupuestoMs) {
  var t0 = Date.now();
  var carpeta = DriveApp.getFolderById(DRIVE_FOLDER_ID_ROYALEAPI_INDIVIDUAL);
  var reTag = /-\s(#[0-9A-Z]+)\.json$/i;
  var firma = _cdjFirmaTagsLectura_(tagsSet);
  var porTag = {}, archivos = 0, errores = 0, it = null;
  var previo = _cdjCargarProgresoLectura_(firma);
  if (previo) {
    try {
      it = DriveApp.continueFileIterator(previo.token);
      porTag = previo.porTag || {};
      archivos = Number(previo.archivos) || 0;
      errores = Number(previo.errores) || 0;
      Logger.log('[LecturaJsonRoyaleApi] Se retoma la lectura guardada: ' + archivos + ' archivos ya leidos.');
    } catch (eToken) {
      Logger.log('[LecturaJsonRoyaleApi] El avance guardado ya no sirve (' + eToken.message + '); se empieza desde cero.');
      it = null; porTag = {}; archivos = 0; errores = 0;
    }
  }
  if (!it) it = carpeta.getFiles();
  var visitados = 0;
  while (it.hasNext()) {
    if (visitados > 0 && Date.now() - t0 > presupuestoMs) {
      var guardado = _cdjGuardarProgresoLectura_(firma, it.getContinuationToken(), porTag, archivos, errores);
      Logger.log('[LecturaJsonRoyaleApi] Se agoto el tiempo de esta corrida con ' + archivos + ' archivos leidos en total. ' +
        (guardado ? 'El avance quedo guardado: vuelve a correr la misma funcion para continuar.' : 'No se pudo guardar el avance: la proxima corrida empieza desde cero.'));
      return { ok: false, avanceGuardado: guardado, porTag: porTag, archivos: archivos, errores: errores };
    }
    visitados++;
    var f = it.next();
    var m = reTag.exec(f.getName());
    if (!m) continue;
    var tagNombre = m[1].toUpperCase();
    if (!tagsSet[tagNombre]) continue;
    try {
      var d = JSON.parse(f.getBlob().getDataAsString('UTF-8'));
      var tag = String((d && d.tag) || tagNombre).trim().toUpperCase();
      if (!porTag[tag]) porTag[tag] = [];
      porTag[tag] = porTag[tag].concat(d.registros || []);
      archivos++;
    } catch (e) {
      errores++;
      Logger.log('[CompletarDomingoJson] No se pudo leer ' + f.getName() + ': ' + e.message);
    }
  }
  _cdjBorrarProgresoLectura_();
  return { ok: true, porTag: porTag, archivos: archivos, errores: errores };
}

/**
 * _cdjFirmaTagsLectura_(tagsSet) [→ Contexto_Base_Web.md §PF492]
 * Huella corta del conjunto de tags que se lee (cantidad y MD5 de la lista ordenada): el avance guardado solo se reutiliza si la huella coincide.
 */
function _cdjFirmaTagsLectura_(tagsSet) {
  var tags = Object.keys(tagsSet || {}).sort();
  var h = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, tags.join(','), Utilities.Charset.UTF_8);
  return tags.length + ':' + Utilities.base64Encode(h);
}

/**
 * _cdjCargarProgresoLectura_(firma) [→ Contexto_Base_Web.md §PF492]
 * Devuelve el avance guardado de la lectura de JSON ({ token, porTag, archivos, errores }) o null si no hay, esta vencido (mas de CDJ_LECTURA_PROGRESO_MAX_EDAD_MS)
 * o es de otro conjunto de tags; en esos dos ultimos casos manda el archivo a la papelera. Si no se puede leer, devuelve null y se empieza desde cero.
 */
function _cdjCargarProgresoLectura_(firma) {
  try {
    var it = DriveApp.getFolderById(DRIVE_FOLDER_ID_OTROS).getFilesByName(CDJ_LECTURA_PROGRESO_FILE);
    if (!it.hasNext()) return null;
    var file = it.next();
    var p = JSON.parse(file.getBlob().getDataAsString('UTF-8'));
    var motivo = '';
    if (!p || !p._ts || !p.token) motivo = 'esta incompleto';
    else if (Date.now() - Number(p._ts) > CDJ_LECTURA_PROGRESO_MAX_EDAD_MS) motivo = 'tiene mas de ' + Math.round(CDJ_LECTURA_PROGRESO_MAX_EDAD_MS / 3600000) + ' horas';
    else if (p.firma !== firma) motivo = 'es de otro conjunto de tags';
    if (motivo) {
      Logger.log('[LecturaJsonRoyaleApi] Se descarta el avance guardado: ' + motivo + '.');
      file.setTrashed(true);
      return null;
    }
    return p;
  } catch (e) {
    Logger.log('[LecturaJsonRoyaleApi] No se pudo leer el avance guardado (se empieza desde cero): ' + e.message);
    return null;
  }
}

/**
 * _cdjGuardarProgresoLectura_(firma, token, porTag, archivos, errores) [→ Contexto_Base_Web.md §PF492]
 * Guarda el avance de la lectura en CDJ_LECTURA_PROGRESO_FILE (DRIVE_FOLDER_ID_OTROS) con _guardarArchivoProgresoVerificado_. Devuelve true si quedo guardado.
 */
function _cdjGuardarProgresoLectura_(firma, token, porTag, archivos, errores) {
  try {
    var folder = DriveApp.getFolderById(DRIVE_FOLDER_ID_OTROS);
    _guardarArchivoProgresoVerificado_(folder, CDJ_LECTURA_PROGRESO_FILE,
      JSON.stringify({ _ts: Date.now(), firma: firma, token: token, archivos: archivos, errores: errores, porTag: porTag }));
    return true;
  } catch (e) {
    Logger.log('[LecturaJsonRoyaleApi] Error guardando el avance: ' + e.message);
    return false;
  }
}

/**
 * _cdjBorrarProgresoLectura_() [→ Contexto_Base_Web.md §PF492]
 * Manda a la papelera el avance guardado, una vez que la lectura termino completa.
 */
function _cdjBorrarProgresoLectura_() {
  try {
    var it = DriveApp.getFolderById(DRIVE_FOLDER_ID_OTROS).getFilesByName(CDJ_LECTURA_PROGRESO_FILE);
    while (it.hasNext()) it.next().setTrashed(true);
  } catch (e) {
    Logger.log('[LecturaJsonRoyaleApi] Error borrando el avance guardado: ' + e.message);
  }
}

/**
 * _completarDomingoDesdeJsonRoyaleApi_(aplicar) [→ Contexto_Base_Web.md §PF123]
 * Informe (aplicar = false): solo lee y deja un CSV de informe en Drive. Aplicar (aplicar = true): respalda Backup_Guerra.csv, escribe en el CSV y en la hoja Guerra
 * (solo AtaquesHoy, AtaquesSemana, Fame, Barcos y Origen) y sincroniza la hoja con el CSV, igual que repararDomingosDesdeCorrecciones.
 */
function _completarDomingoDesdeJsonRoyaleApi_(aplicar) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('[CompletarDomingoJson] Hay otra ejecucion en curso; se cancela para no pisar datos. Reintentar en unos minutos.'); return; }
  try {
    var t0 = Date.now();
    var ss = _getSs();
    var marca = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH.mm.ss');

    // --- Fuentes: Backup_Guerra.csv (todas las temporadas) y hoja Guerra (temporada vigente) ---
    var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
    var encabezadoCsv = null, filasCsv = null;
    if (csvText) {
      var parsed = _parseCSV(csvText);
      if (parsed && parsed.length > 1) {
        encabezadoCsv = parsed[0];
        filasCsv = parsed.slice(1);
        for (var a = 0; a < filasCsv.length; a++) { while (filasCsv[a].length < GUERRA_TOTAL_COLS) filasCsv[a].push(''); }
      }
    }
    var sh = ss.getSheetByName(CFG.SHEETS.GUERRA);
    var datosHoja = (sh && sh.getLastRow() >= 2) ? sh.getRange(2, 1, sh.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues() : null;
    if (!filasCsv && !datosHoja) { Logger.log('[CompletarDomingoJson] No hay filas en Backup_Guerra.csv ni en la hoja Guerra; no se hace nada.'); return; }

    // --- JSON de RoyaleAPI de los jugadores que aparecen en esas filas ---
    var tagsSet = {};
    [filasCsv, datosHoja].forEach(function (filas) {
      (filas || []).forEach(function (f) {
        if (String(f[GC.ETAPA - 1] || '').trim() !== 'Guerra') return;
        var tg = String(f[GC.TAG - 1] || '').trim().toUpperCase();
        if (tg) tagsSet[tg] = true;
      });
    });
    var lectura = _cdjCargarRegistrosJsonDrive_(tagsSet, COMPLETAR_DOMINGO_JSON_PRESUPUESTO_LECTURA_MS);
    if (!lectura.ok) {
      Logger.log('[CompletarDomingoJson] ABORT: se agoto el presupuesto de tiempo leyendo los JSON de RoyaleAPI (' + lectura.archivos + ' archivos leidos en total). No se escribio nada.' +
        (lectura.avanceGuardado ? ' El avance quedo guardado: vuelve a correr esta misma funcion para continuar la lectura.' : ''));
      return;
    }
    var indiceJson = _cdjIndexarRegistrosJson_(lectura.porTag);

    var resCsv = filasCsv ? _calcularCompletarDomingoDesdeJson_(filasCsv, indiceJson) : null;
    var resHoja = datosHoja ? _calcularCompletarDomingoDesdeJson_(datosHoja, indiceJson) : null;

    // --- Informe en Drive: solo lo que cambia, no se toca o queda sin resolver (coincide y sin_json van como conteo en el log) ---
    var informe = [COMPLETAR_DOMINGO_JSON_ENCABEZADO_INFORME];
    var agregarInforme = function (fuente, res) {
      if (!res) return;
      res.cotejo.forEach(function (c) {
        if (c.estado === 'coincide' || c.estado === 'sin_json') return;
        var cambio = null;
        if (c.estado === 'json_mas_reconstruido') {
          for (var q = 0; q < res.cambios.length; q++) { if (res.cambios[q].idx === c.idxDomingo) { cambio = res.cambios[q]; break; } }
        }
        informe.push([fuente, c.tipo, c.temporada, c.semana, c.tag, c.nombre, c.clan, cambio ? cambio.periodIndex : '', c.estado,
          cambio ? cambio.ataquesHoyAnt : '', cambio ? cambio.ataquesHoyNuevo : '', cambio ? cambio.ataquesSemAnt : '', cambio ? cambio.ataquesSemNueva : '',
          cambio ? cambio.fameAnt : '', cambio ? cambio.fameNueva : '', cambio ? cambio.barcosAnt : '', cambio ? cambio.barcosNuevo : '',
          c.ja === null ? '' : c.ja, c.jf === null ? '' : c.jf, c.jb === null ? '' : c.jb, c.fuentes, c.detalle, c.origenAnt]);
      });
    };
    agregarInforme('Backup_Guerra.csv', resCsv);
    agregarInforme('Hoja Guerra', resHoja);
    var nombreInforme = 'Completar_DomingoDesdeJsonRoyaleApi ' + marca + ' (' + (aplicar ? 'aplicado' : 'informe') + ').csv';
    if (informe.length > 1) _saveCSVToDrive(nombreInforme, _encodeCSVInforme(informe));

    var nCsv = resCsv ? resCsv.cambios.length : 0, nHoja = resHoja ? resHoja.cambios.length : 0;
    if (aplicar && (nCsv > 0 || nHoja > 0)) {
      // Respaldo previo del CSV completo, ANTES de escribir nada.
      if (csvText) _saveCSVToDrive('Backup_Guerra ANTES de completar DomingoDesdeJsonRoyaleApi ' + marca + '.csv', csvText);

      if (resCsv && nCsv) {
        resCsv.cambios.forEach(function (c) {
          var fila = filasCsv[c.idx];
          fila[GC.ATAQUES_HOY - 1] = String(c.ataquesHoyNuevo);
          fila[GC.ATAQUES_SEM - 1] = String(c.ataquesSemNueva);
          fila[GC.FAME - 1] = String(c.fameNueva);
          fila[GC.BARCOS - 1] = String(c.barcosNuevo);
          fila[GC.ORIGEN - 1] = 'Reconstruido';
        });
        _saveCSVToDrive('Backup_Guerra.csv', _encodeCSV([encabezadoCsv].concat(filasCsv)));
      }
      if (resHoja && nHoja) {
        // Solo AtaquesHoy, AtaquesSemana, Barcos, Fame y Origen: no se reescribe el resto (la merma la recalcula _syncGuerraCSV).
        var bloque = datosHoja.map(function (r) { return [r[GC.ATAQUES_HOY - 1], r[GC.ATAQUES_SEM - 1], r[GC.FAME - 1], r[GC.BARCOS - 1]]; });
        var colOrigen = datosHoja.map(function (r) { return [r[GC.ORIGEN - 1]]; });
        resHoja.cambios.forEach(function (c) {
          bloque[c.idx] = [c.ataquesHoyNuevo, c.ataquesSemNueva, c.fameNueva, c.barcosNuevo];
          colOrigen[c.idx][0] = 'Reconstruido';
        });
        // 30-oct-2026 (§PF304): con el orden nuevo ya no son 4 columnas contiguas (entre Semana y Barcos están las 2 de merma): dos tramos.
        sh.getRange(2, GC.ATAQUES_HOY, bloque.length, 2).setValues(bloque.map(function (b) { return [b[0], b[1]]; }));   // AtaquesHoy, AtaquesSemana
        sh.getRange(2, GC.BARCOS, bloque.length, 2).setValues(bloque.map(function (b) { return [b[3], b[2]]; }));        // Barcos, Fame (ese orden en la hoja)
        sh.getRange(2, GC.ORIGEN, colOrigen.length, 1).setValues(colOrigen);
        _syncGuerraCSV(sh); // propaga la hoja al CSV, igual que en PF031, PF045 y PF047
      }
    }

    function resumenConteo(res) {
      if (!res) return 'sin filas';
      return Object.keys(res.conteo).sort().map(function (k) { return k + ' ' + res.conteo[k]; }).join(', ');
    }
    Logger.log('[CompletarDomingoJson] ' + (aplicar ? 'APLICAR' : 'SOLO INFORMAR') + ' (' + Math.round((Date.now() - t0) / 1000) + ' s). JSON: ' + lectura.archivos +
      ' archivo(s) leidos, ' + lectura.errores + ' con error. Backup_Guerra.csv: ' + nCsv + ' serie(s) a completar (' + resumenConteo(resCsv) + '). Hoja Guerra: ' + nHoja +
      ' serie(s) a completar (' + resumenConteo(resHoja) + '). ' +
      (informe.length > 1 ? 'Detalle en Drive: ' + nombreInforme + '.' : 'No hay nada que completar.') +
      (aplicar ? ' Si cambio la hoja, corre updateControlSheet() y actualizarControl2() para refrescar los controles.' : ' (No se escribio nada en Guerra; corre completarDomingoDesdeJsonRoyaleApiAplicar() para aplicar.)'));
  } finally {
    lock.releaseLock();
  }
}

/**
 * _repararSemanaDesdeJsonRoyaleApi_(aplicar) [→ Contexto_Base_Web.md §PF123]
 * Informe (aplicar = false): solo lee y deja un CSV de informe en Drive. Aplicar (aplicar = true): respalda Backup_Guerra.csv, escribe en el CSV y en la hoja Guerra
 * (solo AtaquesHoy, AtaquesSemana, Fame, Barcos y Origen de las filas que cambian) y sincroniza la hoja con el CSV.
 */
function _repararSemanaDesdeJsonRoyaleApi_(aplicar) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('[RepararSemanaJson] Hay otra ejecucion en curso; se cancela para no pisar datos. Reintentar en unos minutos.'); return; }
  try {
    var t0 = Date.now();
    var ss = _getSs();
    var marca = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH.mm.ss');

    var csvText = _loadCSVFromDrive('Backup_Guerra.csv');
    var encabezadoCsv = null, filasCsv = null;
    if (csvText) {
      var parsed = _parseCSV(csvText);
      if (parsed && parsed.length > 1) {
        encabezadoCsv = parsed[0];
        filasCsv = parsed.slice(1);
        for (var a = 0; a < filasCsv.length; a++) { while (filasCsv[a].length < GUERRA_TOTAL_COLS) filasCsv[a].push(''); }
      }
    }
    var sh = ss.getSheetByName(CFG.SHEETS.GUERRA);
    var datosHoja = (sh && sh.getLastRow() >= 2) ? sh.getRange(2, 1, sh.getLastRow() - 1, GUERRA_TOTAL_COLS).getValues() : null;
    if (!filasCsv && !datosHoja) { Logger.log('[RepararSemanaJson] No hay filas en Backup_Guerra.csv ni en la hoja Guerra; no se hace nada.'); return; }

    var tagsSet = {};
    [filasCsv, datosHoja].forEach(function (filas) {
      (filas || []).forEach(function (f) {
        if (String(f[GC.ETAPA - 1] || '').trim() !== 'Guerra') return;
        var tg = String(f[GC.TAG - 1] || '').trim().toUpperCase();
        if (tg) tagsSet[tg] = true;
      });
    });
    var lectura = _cdjCargarRegistrosJsonDrive_(tagsSet, COMPLETAR_DOMINGO_JSON_PRESUPUESTO_LECTURA_MS);
    if (!lectura.ok) {
      Logger.log('[RepararSemanaJson] ABORT: se agoto el presupuesto de tiempo leyendo los JSON de RoyaleAPI (' + lectura.archivos + ' archivos leidos en total). No se escribio nada.' +
        (lectura.avanceGuardado ? ' El avance quedo guardado: vuelve a correr esta misma funcion para continuar la lectura.' : ''));
      return;
    }
    var indiceJson = _cdjIndexarRegistrosJson_(lectura.porTag);

    var resCsv = filasCsv ? _calcularCompletarDomingoDesdeJson_(filasCsv, indiceJson, { repararMenos: true }) : null;
    var resHoja = datosHoja ? _calcularCompletarDomingoDesdeJson_(datosHoja, indiceJson, { repararMenos: true }) : null;

    // --- Informe en Drive: una linea por fila que cambia, y una por serie que no se resuelve o que el JSON deja distinta ---
    var informe = [REPARAR_SEMANA_JSON_ENCABEZADO_INFORME];
    var agregarInforme = function (fuente, res) {
      if (!res) return;
      var porClave = {};
      res.repartos.forEach(function (r) { porClave[r.temporada + '|' + r.semana + '|' + r.tag + '|' + r.clan] = r; });
      res.cotejo.forEach(function (c) {
        if (c.estado !== 'json_menos_reparado' && c.estado !== 'json_menos_no_resuelve' && c.estado !== 'json_distinto' && c.estado !== 'json_inconsistente') return;
        var base = [fuente, c.tipo, c.temporada, c.semana, c.tag, c.nombre, c.clan];
        var fin = [c.ja === null ? '' : c.ja, c.jf === null ? '' : c.jf, c.jb === null ? '' : c.jb, c.fuentes, c.detalle];
        var rep = (c.estado === 'json_menos_reparado') ? porClave[c.temporada + '|' + c.semana + '|' + c.tag + '|' + c.clan] : null;
        if (rep) {
          rep.cambios.forEach(function (x) {
            informe.push(base.concat([x.periodIndex, x.letra, c.estado, x.ataquesHoyAnt, x.ataquesHoyNuevo, x.ataquesSemAnt, x.ataquesSemNueva,
              x.fameAnt, x.fameNueva, x.barcosAnt, x.barcosNuevo]).concat(fin).concat([x.origenAnt, x.origenNuevo]));
          });
        } else {
          informe.push(base.concat(['', '', c.estado, '', '', '', '', '', '', '', '']).concat(fin).concat(['', '']));
        }
      });
    };
    agregarInforme('Backup_Guerra.csv', resCsv);
    agregarInforme('Hoja Guerra', resHoja);
    var nombreInforme = 'Reparar_SemanaDesdeJsonRoyaleApi ' + marca + ' (' + (aplicar ? 'aplicado' : 'informe') + ').csv';
    if (informe.length > 1) _saveCSVToDrive(nombreInforme, _encodeCSVInforme(informe));

    var nCsv = resCsv ? resCsv.repartos.length : 0, nHoja = resHoja ? resHoja.repartos.length : 0;
    if (aplicar && (nCsv > 0 || nHoja > 0)) {
      // Respaldo previo del CSV completo, ANTES de escribir nada.
      if (csvText) _saveCSVToDrive('Backup_Guerra ANTES de reparar SemanaDesdeJsonRoyaleApi ' + marca + '.csv', csvText);

      if (resCsv && nCsv) {
        resCsv.repartos.forEach(function (r) {
          r.cambios.forEach(function (c) {
            var fila = filasCsv[c.idx];
            fila[GC.ATAQUES_HOY - 1] = String(c.ataquesHoyNuevo);
            fila[GC.ATAQUES_SEM - 1] = String(c.ataquesSemNueva);
            fila[GC.FAME - 1] = String(c.fameNueva);
            fila[GC.BARCOS - 1] = String(c.barcosNuevo);
            fila[GC.ORIGEN - 1] = c.origenNuevo;
          });
        });
        _saveCSVToDrive('Backup_Guerra.csv', _encodeCSV([encabezadoCsv].concat(filasCsv)));
      }
      if (resHoja && nHoja) {
        // Solo AtaquesHoy, AtaquesSemana, Barcos, Fame y Origen: no se reescribe el resto (la merma la recalcula _syncGuerraCSV).
        var bloque = datosHoja.map(function (r) { return [r[GC.ATAQUES_HOY - 1], r[GC.ATAQUES_SEM - 1], r[GC.FAME - 1], r[GC.BARCOS - 1]]; });
        var colOrigen = datosHoja.map(function (r) { return [r[GC.ORIGEN - 1]]; });
        resHoja.repartos.forEach(function (r) {
          r.cambios.forEach(function (c) {
            bloque[c.idx] = [c.ataquesHoyNuevo, c.ataquesSemNueva, c.fameNueva, c.barcosNuevo];
            colOrigen[c.idx][0] = c.origenNuevo;
          });
        });
        // 30-oct-2026 (§PF304): con el orden nuevo ya no son 4 columnas contiguas (entre Semana y Barcos están las 2 de merma): dos tramos.
        sh.getRange(2, GC.ATAQUES_HOY, bloque.length, 2).setValues(bloque.map(function (b) { return [b[0], b[1]]; }));   // AtaquesHoy, AtaquesSemana
        sh.getRange(2, GC.BARCOS, bloque.length, 2).setValues(bloque.map(function (b) { return [b[3], b[2]]; }));        // Barcos, Fame (ese orden en la hoja)
        sh.getRange(2, GC.ORIGEN, colOrigen.length, 1).setValues(colOrigen);
        _syncGuerraCSV(sh); // propaga la hoja al CSV, igual que en PF031, PF045 y PF047
      }
    }

    function resumenConteo(res) {
      if (!res) return 'sin filas';
      return Object.keys(res.conteo).sort().map(function (k) { return k + ' ' + res.conteo[k]; }).join(', ');
    }
    Logger.log('[RepararSemanaJson] ' + (aplicar ? 'APLICAR' : 'SOLO INFORMAR') + ' (' + Math.round((Date.now() - t0) / 1000) + ' s). JSON: ' + lectura.archivos +
      ' archivo(s) leidos, ' + lectura.errores + ' con error. Backup_Guerra.csv: ' + nCsv + ' serie(s) a reparar (' + resumenConteo(resCsv) + '). Hoja Guerra: ' + nHoja +
      ' serie(s) a reparar (' + resumenConteo(resHoja) + '). ' +
      (informe.length > 1 ? 'Detalle en Drive: ' + nombreInforme + '.' : 'No hay nada que reparar.') +
      (aplicar ? ' Si cambio la hoja, corre updateControlSheet() y actualizarControl2() para refrescar los controles.' : ' (No se escribio nada en Guerra; corre repararSemanaDesdeJsonRoyaleApiAplicar() para aplicar.)'));
  } finally {
    lock.releaseLock();
  }
}

// _ejecutarConLockManual_(nombreFn, fn): §PF762 (H-026, H-027). Para las herramientas manuales que reescriben la hoja Guerra o sus CSV: toma la marca de ejecución que respeta runGuerra() (_adquirirLockEjecucion), no solo el candado de LockService, que runGuerra no mantiene mientras corre. Si no se puede, no hace nada y lo dice en el registro.
function _ejecutarConLockManual_(nombreFn, fn) {
  if (!_adquirirLockEjecucion(nombreFn)) {
    Logger.log('[' + nombreFn + '] No se ejecutó: hay otra ejecución en curso o la ventana de guerra está protegida. Reintentar en unos minutos; no se cambió nada.');
    return;
  }
  try {
    return fn();
  } finally {
    _liberarLockEjecucion();
  }
}
