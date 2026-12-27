// ==============================================================================
// 16_ContactsSync.gs
// Sincronizacion del Directorio con Google Contacts.
// ==============================================================================

// ORDEN DE ESTE ARCHIVO (regla 0.9 de la skill; 28-oct-2026): este archivo no tiene constantes ni variables globales; por partes:
//  Parte 1 — Funciones que se corren a mano
//    - Sincronización del Directorio con Google Contacts
//  Parte 2 — Funciones que no se corren a mano
//    - Sincronización con Google Contacts: ayudas (usuarios de la biografía y emparejamiento con los contactos existentes)

// =============================================================================
// PARTE 1 — FUNCIONES QUE SE CORREN A MANO
// =============================================================================

// ----- Sincronización del Directorio con Google Contacts -----

// 16_ContactsSync.gs [→ Contexto_Base_Web.md §16B001]

function SincronizarContactosNube() {
  Logger.log('[ContactsSync] Iniciando Sincronización de Contactos...');
  var startTime = Date.now();
  var MAX_TIME = 200000; // ~3.3 min

  var ss = _getSs();
  var shDir = ss.getSheetByName(CFG.SHEETS.DIRECTORIO);
  if (!shDir || shDir.getLastRow() < 2) {
    Logger.log('[ContactsSync] Directorio vacío o no existe.');
    return;
  }

  // 1. Mapeo DINÁMICO de columnas según la Fila 1
  var headers = shDir.getRange(1, 1, 1, shDir.getLastColumn()).getValues()[0];

  function buscarColumna(nombreCabecera) {
    var idx = headers.findIndex(function(h) {
      return String(h).trim().toLowerCase() === nombreCabecera.toLowerCase();
    });
    if (idx === -1) {
      Logger.log('[ContactsSync] ADVERTENCIA: No se encontró la columna "' + nombreCabecera + '"');
    }
    return idx;
  }

  var C = {
    TAG: buscarColumna('Tag'),
    NOMBRE: buscarColumna('Nombre'),
    JUGADOR: buscarColumna('Jugador'),
    NOM_MULTI: buscarColumna('Nom_Multi'),
    RANGO: buscarColumna('Rango'),
    CLAN: buscarColumna('Clan'),
    PREFIJO: buscarColumna('Prefijo'),
    CELULAR: buscarColumna('Celular'),
    USUARIO_WSP: buscarColumna('Usuario_Wsp'),
    ESTADO: buscarColumna('Estado')
  };

  // Columna con el TAG del clan (ej. "#GCRG8L00"), para el sufijo (C-1,2,3...). [→ Contexto_Base_Web.md §16B002]
  C.CLAN_TAG = buscarColumna('ClanTag');
  if (C.CLAN_TAG === -1) C.CLAN_TAG = buscarColumna('Clan Tag');

  Logger.log('[ContactsSync] Índices mapeados -> CELULAR: ' + C.CELULAR + ', ESTADO: ' + C.ESTADO + ', JUGADOR: ' + C.JUGADOR);

  if (C.CELULAR === -1 || C.ESTADO === -1 || C.JUGADOR === -1) {
    Logger.log('[ContactsSync] Error: Faltan columnas críticas en el Directorio. Abortando.');
    return;
  }

  // 2. Leer todos los datos de la tabla
  var data = shDir.getRange(2, 1, shDir.getLastRow() - 1, headers.length).getValues();
  Logger.log('[ContactsSync] Total filas leídas del Directorio: ' + data.length);

  // 3. Agrupar por teléfono (solo activos); una cuenta con solo Usuario_Wsp se une al teléfono que tenga ese usuario [→ Contexto_Base_Web.md §PF644]
  var grupos = {};
  var contActivos = 0;
  var contConTelefono = 0;
  var contSoloUsuario = 0;

  function celularDeFila(f) {
    var c = String(f[C.CELULAR] || '').replace(/\D/g, '');
    return c === '0' ? '' : c;
  }
  function telefonoDeFila(f) {
    var cel = celularDeFila(f);
    if (!cel) return '';
    var pref = String(f[C.PREFIJO] || '').replace(/\D/g, '');
    if (!pref) {
      if (cel.length > 9) pref = '';
      else pref = (typeof CFG !== 'undefined' && CFG.PREFIJO_DEFAULT) ? CFG.PREFIJO_DEFAULT : '51';
    }
    return '+' + pref + cel;
  }

  // Primero las filas con teléfono: una cuenta con solo usuario se une al contacto
  // del teléfono que ya tenga ese mismo usuario; si no hay ninguno, no genera contacto.
  var filas = data.filter(function(f) { return celularDeFila(f); })
    .concat(data.filter(function(f) { return !celularDeFila(f); }));
  var telefonoPorUsuario = {};

  for (var i = 0; i < filas.length; i++) {
    var f = filas[i];
    var estadoCelda = String(f[C.ESTADO] || '').trim().toUpperCase();

    if (estadoCelda !== 'ACTIVO') continue;
    contActivos++;

    var cel = celularDeFila(f);
    var phone = telefonoDeFila(f);
    var usuario = _limpiarUsuarioWsp_(f[C.USUARIO_WSP]);
    var usuarioMin = usuario.toLowerCase();

    if (!phone && !usuario) continue;
    if (phone) contConTelefono++;
    else contSoloUsuario++;

    var clave = phone || telefonoPorUsuario[usuarioMin];
    if (!clave) continue; // sin número no se crea contacto: WhatsApp no lo asocia al usuario
    if (phone && usuario && !telefonoPorUsuario[usuarioMin]) telefonoPorUsuario[usuarioMin] = phone;

    if (!grupos[clave]) {
      grupos[clave] = {
        phone: phone,
        usuarios: [],
        listaJugadores: [], // Aquí acumularemos los textos únicos de la columna Jugador
        nomMulti: String(f[C.NOM_MULTI] || '').trim(),
        nombres: [],
        clan: String(f[C.CLAN] || 'Sin Clan').trim(),
        // NUEVO: acumula TODOS los tags de clan distintos que aparecen en [→ Contexto_Base_Web.md §16B003]
        clanTagsTodos: [],
        rango: String(f[C.RANGO] || '').trim(),
        tags: [],
        // Excepción del fundador: mismo chequeo que _calcJugador() en [→ Contexto_Base_Web.md §16B004]
        esFundador: false
      };
    }
    var g = grupos[clave];
    if (_getFundadorCelular_() && cel === _getFundadorCelular_()) g.esFundador = true;
    if (usuario && !g.usuarios.some(function(u) { return u.toLowerCase() === usuarioMin; })) g.usuarios.push(usuario);

    // FUENTE DE VERDAD: Extrae y acumula de manera única la celda de la columna Jugador
    var jugadorTexto = String(f[C.JUGADOR] || '').trim();
    if (jugadorTexto && g.listaJugadores.indexOf(jugadorTexto) < 0) {
      g.listaJugadores.push(jugadorTexto);
    }

    var nom = String(f[C.NOMBRE] || '').trim();
    if (nom && g.nombres.indexOf(nom) < 0) g.nombres.push(nom);

    var tag = String(f[C.TAG] || '').trim();
    if (tag && g.tags.indexOf(tag) < 0) g.tags.push(tag);

    var clanTagFila = (C.CLAN_TAG !== -1) ? String(f[C.CLAN_TAG] || '').trim() : '';
    if (clanTagFila && g.clanTagsTodos.indexOf(clanTagFila) < 0) g.clanTagsTodos.push(clanTagFila);
  }

  Logger.log('[ContactsSync] Resumen de lectura: ' + contActivos + ' activos encontrados, ' + contConTelefono + ' con teléfono, ' + contSoloUsuario + ' solo con usuario de WhatsApp.');

  var totalAgrupados = Object.keys(grupos).length;
  Logger.log('[ContactsSync] Total números de teléfono únicos a procesar: ' + totalAgrupados);

  if (totalAgrupados === 0) {
    Logger.log('[ContactsSync] No hay contactos para sincronizar. Terminando temprano.');
    return;
  }

  // 3.5. Códigos de clan para el sufijo "(C-1,2,3...)" del nombre. [→ Contexto_Base_Web.md §16B005]
  function normalizarClanTag(tag) {
    return String(tag || '')
      .replace(/#/g, '')
      .trim()
      .toUpperCase();
  }

  var FIJOS_CLAN_CODIGO = {};
  FIJOS_CLAN_CODIGO[normalizarClanTag('#GCRG8L00')] = 1;
  FIJOS_CLAN_CODIGO[normalizarClanTag('#GYCU9YRG')] = 2;
  FIJOS_CLAN_CODIGO[normalizarClanTag('#GQQPPJGR')] = 3;
  FIJOS_CLAN_CODIGO[normalizarClanTag('#GG99LCJY')] = 4;

  function obtenerMapaCodigosClan(clanesNormalizadosEncontrados) {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty('CLAN_CODIGOS_MAP');
    var mapa = raw ? JSON.parse(raw) : {};

    // Sembrar los 4 códigos fijos si todavía no estaban guardados.
    for (var key in FIJOS_CLAN_CODIGO) {
      if (!(key in mapa)) mapa[key] = FIJOS_CLAN_CODIGO[key];
    }

    var usados = {};
    for (var k in mapa) usados[mapa[k]] = true;
    var siguienteLibre = 1;
    function proximoCodigoLibre() {
      while (usados[siguienteLibre]) siguienteLibre++;
      return siguienteLibre;
    }

    var huboNuevo = false;
    clanesNormalizadosEncontrados.forEach(function(clanNorm) {
      if (clanNorm && !(clanNorm in mapa)) {
        var nuevoCodigo = proximoCodigoLibre();
        mapa[clanNorm] = nuevoCodigo;
        usados[nuevoCodigo] = true;
        huboNuevo = true;
        Logger.log('[ContactsSync] Clan nuevo detectado (tag: ' + clanNorm + '), se le asignó el código C-' + nuevoCodigo + ' de forma permanente.');
      }
    });

    if (huboNuevo || !raw) {
      props.setProperty('CLAN_CODIGOS_MAP', JSON.stringify(mapa));
    }
    return mapa;
  }

  // Recolectar, normalizados, todos los tags de clan distintos vistos en
  // esta ejecución (excluyendo vacíos: teléfonos sin clan no llevan código).
  var clanesVistosNormalizados = {};
  for (var phoneKey in grupos) {
    grupos[phoneKey].clanTagsTodos.forEach(function(tagClan) {
      if (tagClan) clanesVistosNormalizados[normalizarClanTag(tagClan)] = true;
    });
  }
  var mapaCodigosClan = obtenerMapaCodigosClan(Object.keys(clanesVistosNormalizados));

  // 4. Cache de Etiquetas (ContactGroups)
  var groupMap = {};
  try {
    var groupsResponse = People.ContactGroups.list();
    var contactGroups = groupsResponse.contactGroups || [];
    for (var i = 0; i < contactGroups.length; i++) {
      groupMap[contactGroups[i].name] = contactGroups[i].resourceName;
    }
  } catch(e) {
    Logger.log('[ContactsSync] Error al listar grupos: ' + e.message);
  }

  function getOrCreateGroup(clanName) {
    if (groupMap[clanName]) return groupMap[clanName];
    try {
      var newGroup = People.ContactGroups.create({
        contactGroup: { name: clanName }
      });
      groupMap[clanName] = newGroup.resourceName;
      return newGroup.resourceName;
    } catch(e) {
      if (e.message && e.message.indexOf('409') !== -1) {
        Utilities.sleep(500);
        var grps = People.ContactGroups.list().contactGroups || [];
        for (var k = 0; k < grps.length; k++) {
          if (grps[k].name === clanName) {
            groupMap[clanName] = grps[k].resourceName;
            return grps[k].resourceName;
          }
        }
      }
      return null;
    }
  }

  // 5. Leer contactos existentes en Google Contacts
  var existingContacts = {};
  var requestParams = {
    personFields: 'names,phoneNumbers,biographies,memberships',
    pageSize: 1000
  };

  try {
    var pageToken = null;
    do {
      if (pageToken) requestParams.pageToken = pageToken;
      var connResponse = People.People.Connections.list('people/me', requestParams);
      var connections = connResponse.connections || [];

      for (var i = 0; i < connections.length; i++) {
        var person = connections[i];
        var bio = (person.biographies && person.biographies.length > 0) ? person.biographies[0].value : '';
        if (bio.indexOf('[CLASH ROYALE DATA]') !== -1) {
          if (person.phoneNumbers && person.phoneNumbers.length > 0) {
            var ph = person.phoneNumbers[0].canonicalForm || person.phoneNumbers[0].value;
            ph = String(ph).replace(/[^\d+]/g, '');
            existingContacts[ph] = person;
          } else {
            var usuariosBio = _usuariosWspDeBio_(bio);
            if (usuariosBio.length) existingContacts['u:' + usuariosBio[0].toLowerCase()] = person;
          }
        }
      }
      pageToken = connResponse.nextPageToken;
    } while (pageToken);
  } catch(e) {
    Logger.log('[ContactsSync] Error leyendo conexiones: ' + e.message);
    // PF817: con la lista incompleta se crearían duplicados de los contactos que no se llegaron a leer.
    Logger.log('[ContactsSync] No se crea ni se modifica nada en esta corrida.');
    return;
  }

  Logger.log('[ContactsSync] Contactos existentes identificados en la nube: ' + Object.keys(existingContacts).length);

  var asignados = _emparejarContactosNube_(grupos, existingContacts);

  // 6. Crear o Actualizar Contactos
  var creados = 0;
  var actualizados = 0;
  var sinCambios = 0; // PF817

  // Acumuladores para el resumen amigable del final. NOTA: "resumen.creados" [→ Contexto_Base_Web.md §16B006]
  var resumen = { creados: [], actualizados: [], fallidos: [] };

  for (var clave in grupos) {
    if (Date.now() - startTime > MAX_TIME) {
      Logger.log('[ContactsSync] Tiempo máximo alcanzado. Saliendo limpiamente.');
      return;
    }

    var g = grupos[clave];
    var existente = asignados[clave];

    // DEFINICIÓN DEL NOMBRE: Usa estrictamente los datos de la columna Jugador. [→ Contexto_Base_Web.md §16B007]
    var contactName = g.esFundador
      ? CFG.FUNDADOR.jugador
      : (g.listaJugadores.length > 0 ? g.listaJugadores.join(' / ') : g.nombres.join(' / '));

    // Sufijo "(C-1,2,3...)": un número por cada clan distinto (por tag) en el [→ Contexto_Base_Web.md §16B008]
    var codigosDelTelefono = [];
    g.clanTagsTodos.forEach(function(tagClan) {
      if (!tagClan) return;
      var num = mapaCodigosClan[normalizarClanTag(tagClan)];
      if (num && codigosDelTelefono.indexOf(num) < 0) codigosDelTelefono.push(num);
    });
    codigosDelTelefono.sort(function(a, b) { return a - b; });
    if (codigosDelTelefono.length > 0) {
      contactName = contactName + ' (C-' + codigosDelTelefono.join(',') + ')';
    }

    var bioText = '[CLASH ROYALE DATA]' + (g.phone ? '\nTEL: ' + g.phone : '') +
      (g.usuarios.length ? '\nUSUARIO_WSP: ' + g.usuarios.join(', ') : '') + '\nTAGS: ' + g.tags.join(', ') + '\nCLAN: ' + g.clan + '\nRANGO: ' + g.rango;
    var clanGroupRes = getOrCreateGroup(g.clan);

    var personObj = {
      names: [{ givenName: contactName }],
      phoneNumbers: g.phone ? [{ value: g.phone }] : [],
      biographies: [{ value: bioText }]
    };

    if (clanGroupRes) {
      personObj.memberships = [{ contactGroupMembership: { contactGroupResourceName: clanGroupRes } }];
    }

    if (existente && _contactoSinCambiosNube_(existente, personObj, clanGroupRes)) { sinCambios++; continue; } // PF817

    try {
      if (existente) {
        var resourceName = existente.resourceName;
        var etag = existente.etag;
        personObj.etag = etag;
        People.People.updateContact(personObj, resourceName, { updatePersonFields: 'names,phoneNumbers,biographies,memberships' });
        actualizados++;
        resumen.actualizados.push({ nombre: contactName, clan: g.clan });
        // NOTA: ya NO se borra "existingContacts[phone]" aquí. Antes se hacía [→ Contexto_Base_Web.md §16B009]
      } else {
        People.People.createContact(personObj);
        creados++;
        resumen.creados.push({ nombre: contactName, clan: g.clan });
      }
    } catch(e) {
      // Detecta cualquier variante de error de cuota, no solo '429': la API [→ Contexto_Base_Web.md §16B010]
      var msg = String(e.message || '');
      var esErrorDeCuota = /429|quota exceeded|resource_exhausted/i.test(msg);

      if (esErrorDeCuota) {
        var reintentoOk = false;
        // Backoff exponencial: 2s, 4s, 8s. Suficiente para que la cuota "por
        // minuto" se libere sin consumir todo el presupuesto de MAX_TIME.
        for (var intento = 1; intento <= 3 && !reintentoOk; intento++) {
          Utilities.sleep(2000 * intento);
          try {
            if (existente) {
              People.People.updateContact(personObj, existente.resourceName, { updatePersonFields: 'names,phoneNumbers,biographies,memberships' });
              actualizados++;
              resumen.actualizados.push({ nombre: contactName, clan: g.clan });
            } else {
              People.People.createContact(personObj);
              creados++;
              resumen.creados.push({ nombre: contactName, clan: g.clan });
            }
            reintentoOk = true;
          } catch(e2) {
            msg = String(e2.message || '');
            if (intento === 3) {
              // Explicación en lenguaje simple, pensada para alguien sin [→ Contexto_Base_Web.md §16B011]
              Logger.log('[ContactsSync] No se pudo sincronizar el contacto "' + contactName +
                '" tras 3 intentos. Motivo: Google limita cuántos contactos se pueden crear o ' +
                'actualizar por minuto (una "cuota" de escritura), y ese límite se alcanzó durante ' +
                'esta ejecución. Esto NO significa que el jugador se haya perdido ni que su contacto ' +
                'se vaya a borrar: simplemente esta actualización puntual no se aplicó ahora, y debería ' +
                'corregirse sola en la próxima sincronización.');
              resumen.fallidos.push({ nombre: contactName, clan: g.clan, motivo: 'cuota' });
            }
          }
        }
      } else {
        Logger.log('[ContactsSync] No se pudo sincronizar el contacto "' + contactName +
          '". Motivo: ' + msg + '. Esto no fue un problema de cuota: puede deberse a datos con un ' +
          'formato que Google Contacts no acepta (por ejemplo, un número de teléfono raro) o a un ' +
          'problema temporal del servicio de Google. El jugador tampoco se borra por esto.');
        resumen.fallidos.push({ nombre: contactName, clan: g.clan, motivo: 'otro' });
      }
    }

    // Pausa proactiva entre escrituras (create/update cuentan como "critical [→ Contexto_Base_Web.md §16B012]
    Utilities.sleep(350);
  }

  Logger.log('[ContactsSync] Procesados -> Creados: ' + creados + ', Actualizados: ' + actualizados + ', Sin cambios: ' + sinCambios);

  // 7. Eliminar contactos de jugadores obsoletos [→ Contexto_Base_Web.md §16B013]
  var usados = {};
  for (var aKey in asignados) usados[asignados[aKey].resourceName] = true;
  var orphanPhones = [];
  for (var ePhone in existingContacts) {
    if (!usados[existingContacts[ePhone].resourceName]) orphanPhones.push(ePhone);
  }

  var eliminados = 0;
  var resumenEliminados = []; // {nombre, clan}, para el resumen final por clan

  // §PF759 (H-011): tope al borrado. Si los huérfanos pasan de 15 o del 20 % de los contactos existentes (por ejemplo, un Directorio a medias
  // tras una reconstrucción), no se borra nada y se deja la alerta en el registro. Para permitirlo una vez: propiedad de script CONTACTOS_PERMITIR_BORRADO_MASIVO = SI.
  var totalExistentes = Object.keys(existingContacts).length;
  var topeSuperado = orphanPhones.length > 15 || (totalExistentes > 0 && orphanPhones.length > totalExistentes * 0.2);
  if (topeSuperado) {
    if (PropertiesService.getScriptProperties().getProperty('CONTACTOS_PERMITIR_BORRADO_MASIVO') === 'SI') {
      Logger.log('[ContactsSync] AVISO: ' + orphanPhones.length + ' de ' + totalExistentes + ' contactos serían eliminados; se permite porque CONTACTOS_PERMITIR_BORRADO_MASIVO = SI.');
    } else {
      Logger.log('[ContactsSync] ALERTA: ' + orphanPhones.length + ' de ' + totalExistentes + ' contactos no coinciden con el Directorio (tope: 15 o 20 %). ' +
        'NO se eliminó ninguno. Revisa que el Directorio esté completo; si de verdad hay que borrarlos, crea la propiedad de script CONTACTOS_PERMITIR_BORRADO_MASIVO con el valor SI y vuelve a correr.');
      orphanPhones = [];
    }
  }

  var fallosBorrado = 0;
  for (var oi = 0; oi < orphanPhones.length; oi++) {
    var orphanPhone = orphanPhones[oi];
    var personOrfano = existingContacts[orphanPhone];
    var nombreOrfano = (personOrfano.names && personOrfano.names[0] &&
      (personOrfano.names[0].displayName || personOrfano.names[0].givenName)) || orphanPhone;
    var bioOrfano = (personOrfano.biographies && personOrfano.biographies[0]) ? personOrfano.biographies[0].value : '';
    var clanMatch = bioOrfano.match(/CLAN:\s*(.+)/);
    var clanOrfano = clanMatch ? clanMatch[1].trim() : '';

    try {
      People.People.deleteContact(personOrfano.resourceName);
      eliminados++;
      resumenEliminados.push({ nombre: nombreOrfano, clan: clanOrfano });
    } catch(e) {
      fallosBorrado++;
      Logger.log('[ContactsSync] No se pudo eliminar el contacto "' + nombreOrfano + '": ' + e.message);
    }
  }
  if (fallosBorrado > 0) Logger.log('[ContactsSync] Contactos que no se pudieron eliminar: ' + fallosBorrado);

  if (eliminados > 0) {
    Logger.log('[ContactsSync] Eliminados (inactivos antiguos): ' + eliminados);
  }

  // 8. Resumen amigable, agrupado por clan: qué se agregó y qué se eliminó. [→ Contexto_Base_Web.md §16B014]
  function agruparPorClan(lista) {
    var mapa = {};
    var orden = [];
    for (var idx = 0; idx < lista.length; idx++) {
      var item = lista[idx];
      var clanKey = (item.clan && item.clan.trim() && item.clan.trim() !== 'Sin Clan')
        ? item.clan.trim()
        : '__SIN_CLAN__';
      if (!mapa[clanKey]) {
        mapa[clanKey] = [];
        orden.push(clanKey);
      }
      mapa[clanKey].push(item.nombre);
    }
    return { mapa: mapa, orden: orden };
  }

  var aGrp = agruparPorClan(resumen.creados);
  var eGrp = agruparPorClan(resumenEliminados);

  // Unión de clanes reales (sin duplicar), en orden alfabético para que el
  // resumen sea fácil de leer y predecible ejecución tras ejecución.
  var clanesReales = [];
  var vistos = {};
  [aGrp.orden, eGrp.orden].forEach(function(orden) {
    orden.forEach(function(c) {
      if (c !== '__SIN_CLAN__' && !vistos[c]) {
        vistos[c] = true;
        clanesReales.push(c);
      }
    });
  });
  clanesReales.sort();

  var agSinClan = aGrp.mapa['__SIN_CLAN__'] || [];
  var elSinClan = eGrp.mapa['__SIN_CLAN__'] || [];

  Logger.log('--- Resumen de cambios por clan ---');
  if (clanesReales.length === 0 && agSinClan.length === 0 && elSinClan.length === 0) {
    Logger.log('No hubo contactos agregados ni eliminados en esta ejecución.');
  } else {
    clanesReales.forEach(function(clan) {
      var ag = aGrp.mapa[clan] || [];
      var el = eGrp.mapa[clan] || [];
      if (ag.length > 0) Logger.log('[' + clan + '] Agregados: ' + ag.join(', '));
      if (el.length > 0) Logger.log('[' + clan + '] Eliminados: ' + el.join(', '));
    });

    if (agSinClan.length > 0) Logger.log('[Sin clan identificado] Agregados: ' + agSinClan.join(', '));
    if (elSinClan.length > 0) Logger.log('[Sin clan identificado] Eliminados: ' + elSinClan.join(', '));
  }

  // 9. Explicación final, en lenguaje simple, si hubo fallos de sincronización
  if (resumen.fallidos.length > 0) {
    Logger.log('--- Por qué algunos contactos no se pudieron sincronizar ---');
    Logger.log('Hubo ' + resumen.fallidos.length + ' contacto(s) que no se pudieron guardar en Google Contacts ' +
      'en esta ejecución: ' + resumen.fallidos.map(function(f){ return f.nombre; }).join(', ') + '.');
    Logger.log('La causa más común es la cuota de Google: la cuenta solo puede crear o modificar una ' +
      'cierta cantidad de contactos por minuto, y con muchos jugadores sincronizándose de una vez es ' +
      'normal alcanzar ese límite en algún punto del proceso.');
    Logger.log('Estos jugadores NO se eliminan ni se pierden por este motivo: solo quedaron pendientes de ' +
      'actualizar y se corrigen solos en la próxima sincronización automática.');
  }

  Logger.log('[ContactsSync] Sincronización completada en ' + (Date.now() - startTime) + ' ms.');
}

// =============================================================================
// PARTE 2 — FUNCIONES QUE NO SE CORREN A MANO
// =============================================================================

// ----- Sincronización con Google Contacts: ayudas -----

// _usuariosWspDeBio_(bio): usuarios de WhatsApp anotados en la biografía de un contacto ('USUARIO_WSP: a, b'). [→ Contexto_Base_Web.md §PF643]
function _usuariosWspDeBio_(bio) {
  var m = String(bio || '').match(/USUARIO_WSP:[ \t]*([^\n]*)/);
  if (!m) return [];
  return m[1].split(',').map(function(u) { return u.trim(); }).filter(function(u) { return u; });
}

// _emparejarContactosNube_(grupos, existentes): PURA. Devuelve { clave del grupo: contacto existente que le toca actualizar }.
// Primero por clave exacta (teléfono); si no hay, por usuario, para que quien cambia de número (o tenía un contacto sin
// número) conserve su contacto en vez de borrarse y crearse otro. [→ Contexto_Base_Web.md §PF644]
function _emparejarContactosNube_(grupos, existentes) {
  var asignados = {};
  var usados = {};
  var clave;
  for (clave in grupos) {
    if (existentes[clave]) {
      asignados[clave] = existentes[clave];
      usados[existentes[clave].resourceName] = true;
    }
  }
  for (clave in grupos) {
    if (asignados[clave]) continue;
    var buscados = grupos[clave].usuarios.map(function(u) { return u.toLowerCase(); });
    if (!buscados.length) continue;
    for (var k in existentes) {
      var p = existentes[k];
      if (grupos[k] || usados[p.resourceName]) continue;
      var bio = (p.biographies && p.biographies[0]) ? p.biographies[0].value : '';
      if (_usuariosWspDeBio_(bio).some(function(u) { return buscados.indexOf(u.toLowerCase()) >= 0; })) {
        asignados[clave] = p;
        usados[p.resourceName] = true;
        break;
      }
    }
  }
  return asignados;
}

// PF817: true si la nube ya tiene exactamente lo que se le mandaría; así no se gasta tiempo ni cuota en reescribirlo.
function _contactoSinCambiosNube_(existente, nuevo, grupoRes) {
  var digitos = function (lista) { return (lista || []).map(function (p) { return String(p.value || p.canonicalForm || '').replace(/[^\d+]/g, ''); }).join(','); };
  var n = (existente.names || [])[0] || {};
  var bio = (existente.biographies || [])[0] || {};
  var grupos = (existente.memberships || []).map(function (m) { return (m.contactGroupMembership || {}).contactGroupResourceName; })
    .filter(function (r) { return r && r !== 'contactGroups/myContacts' && r !== 'contactGroups/starred'; });
  return n.givenName === nuevo.names[0].givenName && !n.familyName &&
    bio.value === nuevo.biographies[0].value &&
    digitos(existente.phoneNumbers) === digitos(nuevo.phoneNumbers) &&
    grupos.join(',') === (grupoRes || '');
}
