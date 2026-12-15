# Consolidado de revisión de código (errores y oportunidades de mejora)

> **Nota para la IA:** antes de trabajar con este documento, lee `Consolidados de cambios/Reglas_Consolidados.md` y consulta `Contexto_Base_Web.md` para cualquier duda de funcionamiento. Si eres Claude y la skill `/md` no fue invocada, invócala. El código vigente está en los repos de `GrupoTerna`; los archivos `.md` o `.zip` subidos al chat son copias que pueden estar desfasadas.

*Creado el 11-dic-2026 (hora de Lima), a pedido de la usuaria: «busca errores u oportunidades de mejora; divide la web y el código de backend en secciones; ve registrando tu avance por sección; registra primero las secciones para poder retomar en otra sesión».*

**Para qué sirve.** Es el tablero de una revisión por secciones del backend (`Base`, `Generador`, `Contactos_Secundario`, Tampermonkey) y del frontend (`Web`). Las secciones se definieron **antes** de revisar nada, para que cualquier sesión pueda retomar desde la primera que diga «Pendiente» o «En curso». Es un consolidado temporal (`Reglas_Consolidados.md`, sección 1): al terminar la revisión y aplicar o descartar los hallazgos, se informa y se pregunta si se borra.

## 1. Cómo retomar en otra sesión

1. Invocar `/md`, traer `Backend` y `Web` (permiso de escritura: skill 0.7) y leer este archivo entero.
2. Ir a la tabla de la sección 2 y tomar **la primera sección «En curso»; si no hay, seguir el orden de prioridad sugerido de abajo**; las que ya dicen «Revisada (dirigida)» se saltan, salvo que se pida profundizar.
   - **Orden de prioridad sugerido (por superficie de riesgo):** B16 y B15 (la web pública y sus permisos) → B10 (medallas, justificaciones, accesos) → B17 (bot de WhatsApp) → B05, B06, B07 (guerra, donde hay más escritura de datos) → W01, W05, W10 a W12 (el frontend que toca sesión y administración) → el resto en el orden de la tabla. Si una sección está «En curso», su fila dice hasta dónde llegó (archivo y línea) en la columna «Revisada».
3. Revisar con el método de la sección 3. **Al terminar cada sección (o al llegar a un punto de corte dentro de una grande), actualizar su fila y la sección 4 de hallazgos, y subir ese cambio a `main` de inmediato** (skill 0.2). No se acumulan secciones revisadas sin subir.
4. Un hallazgo **no se corrige** por el solo hecho de estar aquí: se anota, y se corrige solo lo que la usuaria pida o lo que sea un error evidente de bajo riesgo y se diga expresamente (sección 3, criterio de corrección).
5. Estados de una sección: **Pendiente** → **En curso** → **Revisada** (con fecha de Lima) → opcionalmente **Hallazgos aplicados** cuando lo anotado en ella ya se resolvió o descartó.

## 2. Secciones del backend (repo `Backend`)

| ID | Sección | Alcance | Tamaño | Estado | Revisada | Hallazgos |
|---|---|---|---|---|---|---|
| **B01** | Núcleo, configuración y activadores | `00_Main.gs`, `01_Config_Global.gs`, `08_Activadores.gs` | 4.910 líneas · 279 KB | Revisada (dirigida) | 11-dic-2026. Leído entero: `08_Activadores.gs`. Leído por partes: `00_Main.gs` (86-108, 770-875, 990-1030, 1415-1430, 2270-2400, 3085-3143) y `01_Config_Global.gs` (1478-1500); patrones de riesgo en los 3 archivos | H-001 a H-004, H-008 |
| **B02** | Hojas, formato y respaldo CSV | `02_Setup_Hojas.gs`, `03_Indice_Sheet.gs`, `04_Formato_Comun.gs`, `05_Backup_CSV.gs` | 6.646 líneas · 359 KB | Revisada (dirigida) | 11-dic-2026. Leído: `05_Backup_CSV.gs` (440-462, 1660-1830: helpers de escritura y verificación), `02_Setup_Hojas.gs` (363-458: encabezados de Control). `03_Indice_Sheet.gs` y `04_Formato_Comun.gs` solo por patrones (sin bucles con llamada por celda en 03; 3 en 04, sin leer). **A profundizar:** el resto de `04` (borrado de hojas y archivos, líneas 940-1125) y las partes de `05` que arman los CSV | H-007, H-009 |
| **B03** | API Clash Royale, battlelogs y clan | `06_Battlelogs_Siembra.gs`, `07_Battlelogs_Hoja.gs`, `09_API_ClashRoyale.gs`, `10_ClanSheet.gs`, `12_Players_Links.gs` | 5.404 líneas · 238 KB | Revisada (dirigida) | 11-dic-2026. Leído: `09_API_ClashRoyale.gs` (`_apiGet` y el bucle de `/players`, 2596-2990). `06`, `07`, `10` y `12` solo por patrones (sin llamadas a Drive, API ni lecturas de hoja dentro de bucles; candado de `07` balanceado). **A profundizar:** `06_Battlelogs_Siembra.gs`, `10_ClanSheet.gs`, `12_Players_Links.gs` y el resto de `09` (captura de clanes y progreso en Drive) | H-010 |
| H-011 | B04 | Media | `16_ContactsSync.gs` · `SincronizarContactosNube`, paso 7 «Eliminar contactos de jugadores obsoletos» (líneas ~413-433) | Los contactos que no se emparejan con ninguna fila del Directorio se **borran** (`People.People.deleteContact`) sin ningún tope. Solo se aborta si el Directorio está vacío o faltan columnas; **no si está parcialmente poblado** (por ejemplo, a mitad de una reconstrucción por tandas tras `demolerTodoElSpreadsheet`, o si una escritura del Directorio salió incompleta) ni si se va a borrar una fracción grande de lo existente. Acotado: solo se tocan contactos con la marca `[CLASH ROYALE DATA]` en su biografía. Además el `catch(e) {}` del borrado no deja rastro de los que fallaron. Según la papelera de Google Contactos lo borrado se puede recuperar unos 30 días (**no se verificó en la cuenta**). Idea: si los huérfanos pasan de un tope (p. ej. más de 20 % de los existentes o más de 15), no borrar, dejarlo en el log como alerta y pedir confirmación; y registrar los fallos del borrado. | Aplicado 14-dic-2026 (`§PF759`); falta probar en Apps Script |
| H-012 | B16 (frontend: `Web/assets/js/core/api.js`, W01) | Baja | `api.js` · `_leerConSesionPorPost` (línea ~482) | Si la respuesta del POST `webLeer` no se puede interpretar como JSON (`SyntaxError`), el código concluye que el backend es viejo, marca `_webLeerPorPostNoSoportado = true` **para toda la página** y repite la lectura por GET con el `sessionToken` **en la URL**, justo lo que el §PF651 quiso evitar. Apps Script devuelve páginas **HTML** en sus errores transitorios («Lo sentimos, se produjo un error…», ya documentados en §PF604 y §PF685), que producen ese mismo `SyntaxError`. Impacto bajo (los `fetch` no quedan en el historial del navegador), pero el token sí puede quedar en registros de Google. Idea: distinguir «backend viejo» (la acción `webLeer` no existe) de un error HTML, y no activar el respaldo por GET para el segundo; o retirar el respaldo ahora que el backend ya soporta `webLeer`. | Aplicado 14-dic-2026 (`§PF759`, `Web` v434); falta probar en navegador |
| H-013 | B16 | Media (baja probabilidad) | `50_Publicar_Guerra.gs` · `_ghPublicarArchivos_` (línea ~220: `PATCH … refs/heads/<rama>` con `force: true`) | La rama sale de la propiedad `GITHUB_RAMA_DATOS` (por defecto `data`) y **no hay ninguna guarda** contra `main` o `master`. El commit nuevo no tiene padre (según la cabecera, el árbol sí parte del árbol actual), así que un valor mal puesto (`main`) reescribiría la historia de la rama principal del repo del sitio con un `force`. Idea: rechazar `main`, `master` y cualquier rama que no empiece por `data`, y dejarlo en `verDiagnosticoGuerraVivo()`. | Aplicado 14-dic-2026 (`§PF759`); falta probar en Apps Script |
| **B04** | Roster: directorio, inactivos, nuevos, infiltrados, contactos | `11_DirectorioSheet.gs`, `13_Inactivos_Vetados.gs`, `14_Nuevos_RoyaleAPI.gs`, `15_DeteccionInfiltrados.gs`, `16_ContactsSync.gs` | 9.454 líneas · 499 KB | Revisada (dirigida) | 11-dic-2026. Leído: `16_ContactsSync.gs` (20-70, 262-300, 384-470: lectura, emparejado y borrado de contactos). `11`, `13`, `14` y `15` **solo por patrones** (los `==` flojos de `11` son el idiom `== null`; sin candados desbalanceados ni llamadas externas sin `muteHttpExceptions`). **A profundizar:** `15_DeteccionInfiltrados.gs`, `14_Nuevos_RoyaleAPI.gs`, `13_Inactivos_Vetados.gs` y `11_DirectorioSheet.gs` (lectura completa) | H-011 |
| **B05** | Guerra: hoja principal | `17_GuerraSheet.gs` | 7.402 líneas · 433 KB | Pendiente | — | — |
| **B06** | Guerra: correcciones | `18_CorreccionGuerra.gs` | 8.389 líneas · 482 KB | Pendiente | — | — |
| **B07** | Guerra: River Race, historial, pronóstico y controles | `19_CorreccionRiverRace.gs`, `20_HistorialGuerraJugador.gs`, `21_Pronostico_Guerra.gs`, `22_ControlCalendario.gs`, `23_Control2_GuerraSemanal.gs` | 6.794 líneas · 356 KB | Pendiente | — | — |
| **B08** | Guerra: reparaciones y reconstrucción | `54_Correccion_AtaquesSemana_Anomalias.gs`, `55_Reparar_DiasConExceso.gs`, `56_CurrentRiverRace_Dias.gs`, `57_ReconstruirSemanaPorDias.gs` | 3.011 líneas · 188 KB | Pendiente | — | — |
| **B09** | Guerra: verificación CRR vs respaldo | `59_Verificar_CRR_vs_Backup.gs` | 2.832 líneas · 218 KB | Pendiente | — | — |
| **B10** | Control de medallas, justificaciones, vigilados y accesos | `60_Control_Medallas_API.gs`, `61_Registro_Accesos.gs`, `62_Justificaciones.gs`, `63_Jugadores_Vigilados.gs` | 2.326 líneas · 137 KB | Revisada (dirigida) | 14-dic-2026. Leído: `63_Jugadores_Vigilados.gs` (código completo); `62_Justificaciones.gs` (actualizar, respaldar, importar, edición de hoja y acciones web); `61_Registro_Accesos.gs` (registro e inicio del listado); `60_Control_Medallas_API.gs` (solo las funciones que mezclan y escriben CSV). No leído: detección de faltas, el resto del listado de accesos y los cálculos de `60`. | H-018 a H-020 |
| **B11** | Ascensos, descensos y su documento | `24_Historial_Ascensos.gs`, `25_Doc_AscensosDescensos.gs` | 2.670 líneas · 150 KB | Pendiente | — | — |
| **B12** | Torneos: núcleo | `26_Torneos_Core.gs` | 6.367 líneas · 318 KB | Pendiente | — | — |
| **B13** | Torneos: sorteos, documentos y publicación | `27_Torneos_Sorteos_Requisitos.gs`, `28_Torneos_Docs.gs`, `29_Docs_NoCalificados.gs`, `53_Publicar_Torneos.gs` | 4.598 líneas · 232 KB | Pendiente | — | — |
| **B14** | Mensajes, cartas, insignias, logros y perfil | `30_Mensajes.gs` a `39_CartasWeb.gs` (8 archivos) | 4.712 líneas · 216 KB | Pendiente | — | — |
| **B15** | Web API (`37_Web_API.gs`) | `37_Web_API.gs` | 7.048 líneas · 475 KB | Revisada (dirigida) | 11-dic-2026. Leído: `37_Web_API.gs` 175-345 (hash de claves, login, sesión, validación, búsqueda de administradores) y 3384-3390 (`== null`). Sin hallazgos nuevos: el pepper está en Propiedades del script, el token de sesión es `Utilities.getUuid()`, hay comparación en tiempo constante, rate limit por celular y re-verificación de la credencial. La clave en texto plano en la hoja es decisión documentada (`Contexto_Base_Web.md`, Bk-2). **A profundizar:** el resto (7 mil líneas: permisos por función, manual PDF, lecturas de admin) | — |
| **B16** | Web Endpoints y publicación a la web | `38_Web_Endpoints.gs` a `52_Publicar_Home.gs` (7 archivos) | 5.876 líneas · 337 KB | Revisada (dirigida) | 11-dic-2026. Leído: `38_Web_Endpoints.gs` 120-135 y 1231-1330 (inicio de `doGet` y `doPost`: webhook, dashboard, token en el cuerpo, rate limit, login), `_igualConstante_`; `50_Publicar_Guerra.gs` (cabecera y `PATCH` con `force`) y `51_Publicar_Roster.gs` (qué campos publica: sin celular). `40`, `41`, `42`, `52` solo por patrones. **A profundizar:** el resto de `doGet`/`doPost` (~110 acciones; validación de parámetros de cada una), `40`, `41` | H-012, H-013 |
| **B17** | Menú, bot de WhatsApp, vigilante y administración | `43_Menu_Dinamico.gs`, `44_BotWhatsApp.gs`, `45_Vigilante_UptimeRobot.gs`, `58_Docs_Administracion.gs` | 3.164 líneas · 156 KB | Pendiente | — | — |
| **B18** | Migraciones, pruebas y diagnóstico | `46_Test.gs`, `47_Migraciones.gs`, `48_Herramientas_Debug.gs`, `49_Diagnostico_Domingo.gs` | 4.854 líneas · 285 KB | Pendiente | — | — |
| **B19** | Generador (proyecto independiente) | `01_Principal.gs` a `12_Datos_Drive_GitHub.gs` (12 archivos) | 6.080 líneas · 296 KB | Pendiente | — | — |
| **B20** | Contactos_Secundario | `Código.gs` | 509 líneas · 24 KB | Pendiente | — | — |
| **B21** | Tampermonkey | `Tampermonkey.md` | 4.806 líneas · 280 KB | Pendiente | — | — |
| **B22** | Transversal del backend: manifiestos, CI y verificadores | `appsscript.json` de los 3 proyectos, `.github/workflows` y `.github/scripts`, `Consolidados de cambios/verificar_*.py` y `estado_subidas.py`. | — | Pendiente | — | — |

**Qué cubre cada una**
- **B01** — Tandas (`_ejecutarPorTandas`), `00_Main`, constantes globales, activadores.
- **B02** — Creación de hojas, índices, formato común, respaldos.
- **B03** — Llamadas a la API, siembra de battlelogs, hoja del clan, enlaces de jugadores.
- **B04** — Directorio, vetados, RoyaleAPI, detección de infiltrados, sincronización de contactos.
- **B05** — `17_GuerraSheet.gs` completo (7.4 mil líneas).
- **B06** — `18_CorreccionGuerra.gs` completo (8.4 mil líneas).
- **B07** — Corrección RiverRace, historial por jugador, pronóstico, calendario de control, control semanal.
- **B08** — Anomalías de ataques, días con exceso, CRR por días, reconstrucción por días.
- **B09** — `59_Verificar_CRR_vs_Backup.gs`.
- **B10** — Medallas por API, registro de accesos, justificaciones, jugadores vigilados.
- **B11** — Historial de ascensos y documento de ascensos/descensos.
- **B12** — `26_Torneos_Core.gs` (6.4 mil líneas).
- **B13** — Requisitos y sorteos, documentos de torneos y de no calificados, publicación.
- **B14** — Mensajes, mazos, insignias, camino de leyendas, logros, eventos, perfil web, cartas web.
- **B15** — `37_Web_API.gs` completo (7 mil líneas; incluye manual PDF y `WEB_FUNCIONES_ADMIN`).
- **B16** — `doGet`/`doPost`, noticias, roster web, tiempos, publicadores de guerra, roster y home.
- **B17** — Menú dinámico, bot, UptimeRobot, documentos de administración.
- **B18** — `47_Migraciones.gs` (el más grande de este grupo), `46_Test`, herramientas de debug, diagnóstico del domingo.
- **B19** — Sincronización con GitHub: descarga, subida, migrador, limpieza, imágenes, datos de Drive.
- **B20** — Proyecto de la cuenta secundaria.
- **B21** — Script de Tampermonkey (código real, `.md` solo por formato).
- **B22** — `appsscript.json` de los 3 proyectos, `.github/workflows` y `.github/scripts`, `Consolidados de cambios/verificar_*.py` y `estado_subidas.py`.

## 2b. Secciones del frontend (repo `Web`)

| ID | Sección | Alcance | Tamaño | Estado | Revisada | Hallazgos |
|---|---|---|---|---|---|---|
| **W01** | Núcleo JS compartido | `config.js`, `api.js`, `auth.js`, `util.js`, `common.js` | 1.659 líneas · 93 KB | Pendiente | — | — |
| **W02** | UI compartida y datos estáticos | `tables.js`, `filters.js`, `effects.js`, `imagenes-respaldo.js`, `cards-es.js`, `clan-badges.js` | 865 líneas · 47 KB | Pendiente | — | — |
| **W03** | Páginas públicas simples y PWA | `index.html`, `404.html`, `comunidad.html`, `noticias.html`, `manifest.json`, `robots.txt`, `sitemap.xml` | 2.486 líneas · 162 KB | Pendiente | — | — |
| **W04** | Service worker | `sw.js` | 548 líneas · 86 KB | Pendiente | — | — |
| **W05** | Guerra (página y funciones) | `guerra.html`, `grid-guerra.js`, `promedio-general-guerra.js`, `timeline-svg.js`, `vista-grafica.js`, `pdf-temporada.js` | 4.490 líneas · 311 KB | Pendiente | — | — |
| **W06** | Directorio, clan y roster | `directorio.html`, `clan.html`, `roster-tabla.js`, `inactivos.js`, `clan-card.js`, `join-modal.js` | 5.813 líneas · 383 KB | Pendiente | — | — |
| **W07** | Mini historial | `mini-historial.js` | 932 líneas · 71 KB | Pendiente | — | — |
| **W08** | Torneos, sorteo, mensajes y permisos | `torneos.html`, `sorteo.html`, `mensajes.html`, `permisos.html` | 4.734 líneas · 240 KB | Pendiente | — | — |
| **W09** | Estilos | `styles.css` | 1.509 líneas · 110 KB | Pendiente | — | — |
| **W10** | `admin.html`, parte 1: CSS y HTML | `admin.html` líneas 1–1933 | 1.933 líneas · 142 KB | Pendiente | — | — |
| **W11** | `admin.html`, parte 2: JS inline (primera mitad) | `admin.html` líneas 1934–5860 | 3.927 líneas · 231 KB | Pendiente | — | — |
| **W12** | `admin.html`, parte 3: JS inline (segunda mitad) | `admin.html` líneas 5861–9788 | 3.928 líneas · 222 KB | Pendiente | — | — |
| **W13** | `perfil.html`, parte 1: CSS y HTML | `perfil.html` líneas 1–1717 | 1.717 líneas · 148 KB | Pendiente | — | — |
| **W14** | `perfil.html`, parte 2: JS inline (primera mitad) | `perfil.html` líneas 1718–4600 | 2.883 líneas · 184 KB | Pendiente | — | — |
| **W15** | `perfil.html`, parte 3: JS inline (segunda mitad) | `perfil.html` líneas 4601–7468 | 2.868 líneas · 202 KB | Pendiente | — | — |
| **W16** | Páginas generadas, scripts y pruebas de Web | `paginas/`, `scripts/`, `test/`, `.github/workflows/` | ≈155 archivos de prueba + CI | Pendiente | — | — |

**Qué cubre cada una**
- **W01** — Configuración, cliente de API, sesión/auth, utilidades.
- **W02** — Tablas, filtros, efectos, imágenes de respaldo, cartas y escudos.
- **W03** — Inicio, 404, comunidad, noticias, manifiesto, robots, sitemap.
- **W04** — `sw.js` (caché, versión, estrategia de actualización).
- **W05** — `guerra.html` y sus módulos de cuadrícula, promedio, línea de tiempo, vista gráfica y PDF.
- **W06** — Directorio, página del clan, tabla de roster, inactivos, tarjeta de clan, modal de unión.
- **W07** — `mini-historial.js` (el módulo JS más grande).
- **W08** — Páginas de torneos, sorteo, mensajes y panel de permisos.
- **W09** — `styles.css` (1.5 mil líneas) y reglas inline de los HTML.
- **W10** — Estilos inline y marcado del panel de administración.
- **W11** — Primera mitad del script inline (a afinar a límite de función al empezar).
- **W12** — Segunda mitad del script inline.
- **W13** — Estilos inline y marcado del perfil.
- **W14** — A afinar a límite de función al empezar.
- **W15** — Segunda mitad del script inline.
- **W16** — `paginas/` (generadas por `scripts/generar-paginas.js`), `scripts/`, `test/` (155 archivos), `ci.yml`, `lighthouse.yml`, `eslint.config.js`, `.htmlvalidate.js`, `package.json`.

*Los límites de línea de W10 a W15 son aproximados y se afinan al empezar cada parte, **cortando siempre en el límite de una función** (nunca a mitad de una); si se afinan, se corrige aquí la fila.*

## 3. Método de revisión (igual para todas las secciones, para que los resultados sean comparables)

**Backend (`.gs`)**
- Sintaxis y validador del repo: `node .github/scripts/validar_proyecto_gs.js Base` (o `Contactos_Secundario`; Generador con el script de `generador-ci.yml`).
- Funciones con el mismo nombre en distintos archivos (el espacio de nombres es global; ver skill, sección 7, paso 6).
- Funciones definidas y nunca referenciadas (código muerto), descontando menús, activadores y llamadas por cadena de texto.
- Riesgos típicos de Apps Script: `LockService` sin liberar; `UrlFetchApp` sin `muteHttpExceptions` o sin revisar el código de respuesta; `try/catch` vacíos que tragan errores; lecturas o escrituras de `getRange` dentro de bucles (rendimiento y cuota); `Utilities.sleep` largos; tiempo de ejecución cerca de los 6 minutos sin pasar por tandas; `PropertiesService` o `CacheService` con valores sobre el límite; comparaciones con `==`/`!=` donde importa el tipo.
- Datos y seguridad: secretos o teléfonos en el código; parámetros de `doGet`/`doPost` usados sin validar; salidas a la web con datos personales.
- Reglas del proyecto: clanes comparados por nombre en vez de por Tag (`verificar_clanes_por_tag.py`), voseo en textos (`verificar_idioma.py`), cadenas por tandas con pasos con nombre (skill 0.10).
- Coherencia con el contexto: antes de dar algo por error se busca en `Contexto_Base_Web.md` y en `Contexto_Base_Web_Detalle.md` (reglas 13 y 14); lo ya decidido y verificado no se reporta como defecto.

**Frontend (`Web`)**
- `npm ci` y luego `npm run lint`, `npm run validate-html`, `npm run check-links`, `npm test` (donde la red lo permita; si no, se dice).
- XSS: datos del backend o del usuario insertados con `innerHTML` o `outerHTML` sin escapar.
- Credenciales o tokens guardados en el navegador, y su vida útil.
- Manejo de errores y estados de carga de cada `fetch`; condiciones de carrera entre cargas; listeners que no se quitan.
- Accesibilidad básica (etiquetas, contraste, foco), rendimiento (tamaño de imágenes, bucles pesados) y coherencia con `sw.js` (versión y archivos cacheados).
- Comprobación en móvil: primero en Chromium emulando celular (skill 7, paso 6); se anota como «navegador emulado».

**Profundidad.** La revisión es **dirigida por riesgo**, no línea por línea (`Base` solo pesa 5,5 MB): primero los patrones automáticos, luego se lee a fondo lo que toca datos, candados, activadores, la web pública y lo destructivo. Cada fila de la sección 2 dice **qué se leyó y qué no**; si quedó algo sin leer, está dicho ahí, y una sesión posterior puede profundizar esa sección (estado **«Profundizar»**). Un «no se encontró nada» solo vale para lo que la fila dice que se leyó.

**Criterio de corrección.** Esta revisión **busca y registra**. Solo se corrige en la misma tanda lo que sea un error evidente, de bajo riesgo y verificable, y cada corrección va en su propio commit (skill 0.2), con su verificación. Todo lo demás queda como hallazgo «pendiente de definir o contestar» (regla 3) y, al cerrar la revisión, pasa a `Pendientes.md` con su `§PF` (regla 12).

**Severidad:** **Alta** (puede perder o corromper datos, exponer datos personales o romper un flujo principal) · **Media** (falla en casos límite, rendimiento o cuota) · **Baja** (mantenimiento, legibilidad, código muerto) · **Mejora** (oportunidad sin falla actual).

## 4. Hallazgos

| ID | Sección | Severidad | Archivo · función o bloque | Qué se encontró | Estado |
|---|---|---|---|---|---|
| H-001 | B01 | Media | `08_Activadores.gs` · `ACTIVADORES_CONFIG` y todos los `ScriptApp.newTrigger` (`00_Main.gs`, `15`, `26`, `37`, `41`, `47`, `57`) | Hay **17 activadores permanentes activos** (los de `ACTIVADORES_CONFIG` con `activo: true`) y Apps Script permite **20 por proyecto y usuario** (tabla de cuotas de Google). Quedan 3 de margen para los dinámicos: torneo en vivo (`26`), continuaciones de tandas, reintentos diarios, índice de clanes externos, manuales, actualizar roster, reenumeración y reconstrucción. Ningún sitio cuenta los activadores antes de crear uno ni avisa al acercarse al tope. No está documentado en `Contexto_Base_Web.md` (se buscó «límite de 20», «20 activadores», «demasiados activadores»). **No se pudo comprobar cuántos hay instalados hoy en el proyecto real.** Idea: un helper que cuente `ScriptApp.getProjectTriggers().length` y deje un aviso en el log (y en `verDiagnostico…`) al pasar de 17. | Aplicado 14-dic-2026 (`§PF759`); falta probar en Apps Script |
| H-002 | B01 | Media | `00_Main.gs` · `demolerTodoElSpreadsheet()` | Borra **todas** las hojas (`ss.deleteSheet`) sin pedir confirmación y **sin tomar el candado de ejecución** (`_adquirirLockEjecucion`). Como `runGuerra` corre cada 5 minutos, una demolición manual puede cruzarse con una captura en curso. Solo respalda el Índice (`respaldarIndiceYProtegidasCSV`); el resto depende de los CSV de Drive. Solo se puede lanzar desde el editor (ningún menú ni endpoint la llama). Idea: exigir una confirmación escrita (`Browser.inputBox` o una propiedad temporal) y tomar el candado antes de borrar. | Aplicado 14-dic-2026 (`§PF757`); falta probar en Apps Script |
| H-003 | B01 | Media (confianza baja) | `00_Main.gs` · `onEditTrigger(e)` (línea 3103) | Obtiene la hoja con `e.source.getActiveSheet()`. En un activador instalable, la hoja activa puede no ser la editada (edición de otro usuario al mismo tiempo o por API); lo documentado como fiable es `e.range.getSheet()`. Si no coincide, las sincronizaciones Razón↔Vetados, Admin/Cat_disp y Justificaciones no corren y no queda rastro. **No se probó en Apps Script real ni se vio un fallo concreto.** | Aplicado 15-dic-2026 (`§PF760`); falta probar en Apps Script |
| H-004 | B01 | Baja | `08_Activadores.gs` · `_crearActivador_` (caso `'semanal'`) | Si un día de `ACTIVADORES_CONFIG` es inválido, `_ACTIVADORES_DIAS_[c.dia] \|\| MONDAY` lo instala **en lunes sin avisar**. Mejor lanzar error como en el caso `default`. | Aplicado 15-dic-2026 (`§PF760`); falta probar en Apps Script |
| H-005 | B17 (hallado en el escaneo global) | Media (a confirmar si es alcanzable) | `44_BotWhatsApp.gs` · `_respuestaInfoMi(tag)` (línea 1443) | Si `tag` viene vacío devuelve al usuario el texto «No encontré una cuenta asociada a tu número. **(TODO: manejar este caso)**», es decir, un pendiente interno en un mensaje real de WhatsApp. Lo llama la categoría «Información sobre mí» con `estado.tag` (línea 909). Falta comprobar si `estado.tag` puede estar vacío en ese punto del flujo. | Aplicado 14-dic-2026 (`§PF757`); falta probar en Apps Script |
| H-006 | B22 (global) | Baja | Varias (`17`, `18`, `20`, `22`, `40`, `42`, `43`, `45`, `46`, `48`, `49`, `56`, `59`) | 33 funciones de nivel superior no se nombran en ningún otro lugar del repo. La mayoría son herramientas manuales del editor (`...Informe`, `...Aplicar`, `test...`), no código muerto. A confirmar con la usuaria solo: `_vcrrResumenJugadorSemana_` (`59`) y `_probarCentradoControl` (`22`), que por su nombre parecen ayudas internas sin llamadas. | Cerrado 15-dic-2026 (`§PF760`): se quitaron las dos funciones |
| H-007 | B02 | Media | `05_Backup_CSV.gs`, `01_Config_Global.gs`, `20`, `15` y otros · ~88 llamadas a `getFilesByName(...)` | Drive permite **varios archivos con el mismo nombre en una carpeta** y el código toma siempre el primero (`files.next()`) sin avisar de que hay más. Ya pasó una vez: §PF370 (archivo duplicado elegido por nombre) y la limpieza de repetidos de `Individual` (`20_HistorialGuerraJugador.gs`), pero solo cubren esa carpeta. Si una copia «(1)» o una subida manual duplica un CSV o JSON de respaldo, se escribe en uno y se lee de otro sin rastro. Idea: un helper único (`_archivoUnicoPorNombre_`) que avise en el log cuando encuentre más de uno, usado por los puntos de escritura de respaldos. | Aplicado 14-dic-2026 (`§PF759`); falta probar en Apps Script |
| H-008 | B01 (hallado en `01_Config_Global.gs`, líneas 527-558) | Media (a confirmar) | `01_Config_Global.gs` · `DRIVE_FOLDER_ID_*` | Los IDs de las carpetas de Drive (CSV, JSON, Players, RoyaleAPI, Plantillas…) están **escritos en el código de un repo público**. Un ID solo no da acceso, pero si alguna carpeta está compartida como «cualquiera con el enlace» quedaría expuesta, y los respaldos incluyen celulares (`ClanSystem_Backup_Celulares.json`). **No se puede comprobar desde aquí cómo están compartidas.** Acción de la usuaria: confirmar que ninguna carpeta tiene acceso por enlace. Mejora opcional: pasar los IDs a Propiedades del script. | Cerrado 15-dic-2026 (`§PF760`): sin carpetas compartidas por enlace; los IDs se quedan en el código |
| H-009 | B02 | Baja | `05_Backup_CSV.gs` · `_asegurarEscrituraCompleta_` | Compara el peso del archivo en **bytes** con el largo del texto en **caracteres** («N caracteres ocupan al menos N bytes»). Detecta archivos vacíos o muy cortos, pero un recorte parcial pasa si el texto tiene letras con tilde, ñ o emojis (más de un byte por carácter) y el archivo recortado aún pesa más que N. Mejora: comparar con el largo exacto en UTF-8 (`Utilities.newBlob(texto).getBytes().length`) en archivos de tamaño razonable. Lo que sí hace bien: reescribe hasta `ESCRITURA_VERIF_REINTENTOS` veces y lanza error en vez de dejar el archivo roto sin avisar. | Aplicado 15-dic-2026 (`§PF760`); falta probar en Apps Script |
| H-010 | B03 | Media (baja probabilidad) | `09_API_ClashRoyale.gs` · `_apiGet(path)` (caso HTTP 429) | La espera ante un 429 es `max(5 s × intento, Retry-After × 1000)` y se pasa a `Utilities.sleep` **sin tope**. Si el servidor (o Cloudflare delante de Render) manda un `Retry-After` grande, la ejecución duerme más que la reserva de 90 s que `_fetchPlayersData` deja (`PLAYERS_FETCH_RESERVA_MS`) o hasta que la plataforma la corta a los 6 min, con el candado `EJECUCION_EN_CURSO` tomado (vence a los 6m30s). Además `_apiGet` no recibe un plazo: el control de presupuesto del bucle de `/players` solo mira **antes** de cada llamada. Idea: limitar la espera a lo que le quede a la ejecución (`_msRestantesDeEjecucion_()`) y, si no alcanza, devolver `null` con `API_ULTIMO_HTTP_CODE = 429` para que la tanda corte y reanude. No se vio un 429 con `Retry-After` alto en los registros revisados. | Aplicado 14-dic-2026 (`§PF757`); falta probar en Apps Script |
| H-014 | Global (lecturas repetidas) | Media | `26_Torneos_Core.gs` · `_esMiembroVigenteEnClanesFamilia(tag)` | Cada llamada (una por jugador en Cambio de rango y Control: `22`, `24`, `29`) ejecuta `capturarApiClanes_()` completa. La API ya no se repite, pero sí `_alertasClanesDesdeCaptura_()` (lee la hoja Conflictos y una propiedad) y, con datos frescos de la API, la foto del pronóstico. Propuesta: armar una vez por ejecución el conjunto de Tags de los clanes y consultar ahí; rehacerlo si se invalida `CACHE_CLAN_DATA`. Tiempo ahorrado sin medir. | Aplicado 12-dic-2026 (`§PF741`); falta probar en Apps Script |
| H-015 | Global (lecturas repetidas) | Baja | `18_CorreccionGuerra.gs` · `_getTemporadaOffsetRoyaleApi()` | Lee la propiedad `CFG_OFFSET_ROYALEAPI` en cada llamada; hay llamadas dentro de bucles (p. ej. filas nuevas de `updateGuerraSheet`). Ya causó problemas (`§PF242`) y se corrigió llamador por llamador. Propuesta: guardarla en memoria dentro de la propia función y vaciarla donde se escribe (`47_Migraciones.gs`). | Aplicado 12-dic-2026 (`§PF741`); falta probar en Apps Script |
| H-016 | Global (lecturas repetidas) | Baja | `09_API_ClashRoyale.gs` · `_guardarPlayerEnDrive`; `20_HistorialGuerraJugador.gs` · `_guardarRegistrosHistorialGuerraIndividual`, `_cargarHistorialGuerraIndividual` | `DriveApp.getFolderById` de la misma carpeta una vez por jugador. Propuesta: guardar la carpeta en memoria. Tiempo sin medir. | Aplicado 12-dic-2026 (`§PF741`); falta probar en Apps Script |
| H-017 | Global (lecturas repetidas) | Baja | `37_Web_API.gs` · `_obtenerArenaCompletaDesdeCatalogo`, `_obtenerModoCompletoDesdeCatalogo` (desde `_webBattlelogJugador`) | Cada batalla vuelve a convertir el CSV del catálogo y lo recorre entero (el texto sí está en memoria: no relee Drive). Propuesta: índice en memoria, como `_resolverArenaDesdeCatalogo`. | Aplicado 12-dic-2026 (`§PF741`); falta probar en Apps Script |
| H-018 | B10 | Media | `62_Justificaciones.gs` · `_juEscribirFilas_` | El motivo que empieza con `= + - @` se guarda con apóstrofo, pero `getValues()` lo devuelve sin él y la reescritura de la hoja (y el import desde CSV) podía convertirlo en fórmula. Igual con nombres de jugador. | Aplicado 14-dic-2026 (`§PF754`); falta probar en Apps Script |
| H-019 | B10 | Baja | `63_Jugadores_Vigilados.gs` · `_vjugRevisarTodos_` | Mantiene el candado del script mientras consulta la API por cada vigilado y guarda los CSV solo al final; el veto se escribe en la hoja antes. Si la ejecución se corta, la lista queda sin actualizar aunque el veto ya esté aplicado. Con pocos vigilados el riesgo es bajo. | Aplicado 15-dic-2026 (`§PF760`); falta probar en Apps Script |
| H-020 | B10 | Baja (confianza baja) | `62_Justificaciones.gs` · `_juAlEditarHoja_` | Escribe en la hoja sin el candado de documento que sí usan `actualizarJustificaciones` y `_webAdminFaltasDecidir`; una edición a mano durante una reescritura podría caer en otra fila. No se reprodujo. | Aplicado 15-dic-2026 (`§PF760`); falta probar en Apps Script |

*Resultado de los chequeos globales de `Base` (11-dic-2026): `validar_proyecto_gs.js` da OK (sintaxis, `appsscript.json`, secretos); **0 funciones de nivel superior duplicadas** en 2.796; los 15 `UrlFetchApp.fetch` llevan `muteHttpExceptions`; los candados están balanceados (el aparente desbalance de `50_Publicar_Guerra.gs` era un comentario); 55 `catch` vacíos, los de `00` y `01` revisados: todos son limpieza o formato sin efecto en los datos. Búsqueda en todo el repo `Backend` versionado: **no hay teléfonos reales** (solo ejemplos inventados como 987654321), **ni tokens ni claves de API**; lo que parecía un token (`eyJn5Pf3…`, 32 veces) es el hash de una imagen pública de Clash Royale. Descartado: los bucles con `setValue` de `_pintarEncabezadosControl` (02) solo corren al crear la hoja y en migraciones, ~100 celdas.*

## 5. Bitácora de avance

| Fecha (Lima) | Sección | Qué se hizo | Commit |
|---|---|---|---|
| 11-dic-2026 | — | Se definieron las 38 secciones del backend y del frontend y se creó este registro. | (este commit) |
| 11-dic-2026 | B01 | Revisada (dirigida). Chequeos globales de `Base` y lectura de activadores, candados, continuaciones, `demolerTodoElSpreadsheet` y `onEditTrigger`. 6 hallazgos (H-001 a H-006). | (este commit) |
| 11-dic-2026 | B02 | Revisada (dirigida). Helpers de escritura de respaldos, verificación de escritura, encabezados de Control, y búsqueda de datos sensibles en el repo público. 3 hallazgos (H-007 a H-009); H-008 se asigna a B01. | (este commit) |
| 11-dic-2026 | B03 | Revisada (dirigida). Capa de API (`_apiGet`: token en el proxy, reintentos 5xx/429) y bucle de `/players`. 1 hallazgo (H-010). | (este commit) |
| 11-dic-2026 | B04 | Revisada (dirigida). Sincronización de contactos (borrado de huérfanos) y patrones en el resto. 1 hallazgo (H-011). Se añadió el orden de prioridad sugerido a la sección 1. | (este commit) |
| 11-dic-2026 | B15, B16 | Revisadas (dirigidas). Autenticación web (login, sesión, hash, rate limit), inicio de `doGet`/`doPost` y publicadores estáticos a GitHub. 2 hallazgos (H-012, H-013). La seguridad web está bien diseñada; queda leer el resto de acciones. | (este commit) |
| 12-dic-2026 | Global | Búsqueda de lecturas repetidas en bucles en los tres proyectos (análisis automático de llamadas y revisión a mano de los candidatos principales; no se revisaron uno por uno todos). 4 hallazgos (H-014 a H-017). Sin cambios de código. | (este commit) |
| 14-dic-2026 | B10 | Revisada (dirigida). H-018 corregido; H-019 y H-020 anotados. | (este commit) |
