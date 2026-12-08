# Hojas del spreadsheet de `Base`

> **Generado, no se edita a mano.** Para regenerarlo, desde la raíz del repo: `node "Consolidados de cambios/generar_hojas.js"`. Última generación: 8-dic-2026 (Lima).

Las columnas salen de **ejecutar** las funciones `_setup…` de `Base/src/02_Setup_Hojas.gs` en Node con Sheets simulado, no de leer el texto del código: varias columnas se agregan en ejecución. Se contrastó con los respaldos `Datos descargados/CSV/Hojas/Backup_*.csv`: `Guerra` (25), `Guerra_Logs` (27), `Historial_A/D` (24) e `Historial_I/S` (12) coinciden nombre por nombre. Los respaldos de `Directorio` e `Inactivos` traen más columnas (44 y 45) que la hoja (29): son otro formato de respaldo, no la hoja.

Esto describe **la estructura** de cada hoja. Cómo funciona cada una y por qué se decidió así está en [`Contexto_Base_Web.md`](Contexto_Base_Web.md); el bloque `§02B…` que cita cada `_setup…` en el código se resuelve con su «Mapa de bloques por .gs».

## Resumen

| Hoja | Columnas | Con nota | La crea | README |
|---|---|---|---|---|
| `Extra` | 23 | 0 | `_setupExtra` | [`hojas/Extra/`](hojas/Extra/README.md) |
| `Clan` | 24 | 0 | `_setupClan` | [`hojas/Clan/`](hojas/Clan/README.md) |
| `Directorio` | 30 | 30 | `_setupDirectorio` | [`hojas/Directorio/`](hojas/Directorio/README.md) |
| `Guerra` | 25 | 0 | `_setupGuerra` | [`hojas/Guerra/`](hojas/Guerra/README.md) |
| `Guerra_Logs` | 27 | 9 | `_setupGuerraLogs` | [`hojas/Guerra_Logs/`](hojas/Guerra_Logs/README.md) |
| `Control` | 123 | 123 | `_setupControl` | [`hojas/Control/`](hojas/Control/README.md) |
| `Historial_I/S` | 12 | 0 | `_setupHistorial` | [`hojas/Historial_I-S/`](hojas/Historial_I-S/README.md) |
| `Pendientes` | 10 | 10 | `_setupPendientes` | [`hojas/Pendientes/`](hojas/Pendientes/README.md) |
| `Calendario` | — | 0 | `_setupCalendario` | [`hojas/Calendario/`](hojas/Calendario/README.md) |
| `Calendario_2` | 6 | 0 | `_setupCalendario2` | [`hojas/Calendario_2/`](hojas/Calendario_2/README.md) |
| `Comentarios` | 15 | 0 | `_setupComentarios` | [`hojas/Comentarios/`](hojas/Comentarios/README.md) |
| `Administradores` | 24 | 0 | `_setupAdministradores` | [`hojas/Administradores/`](hojas/Administradores/README.md) |
| `Inactivos` | 30 | 0 | `_setupInactivos` | [`hojas/Inactivos/`](hojas/Inactivos/README.md) |
| `Vetados` | 14 | 0 | `_setupVetados` | [`hojas/Vetados/`](hojas/Vetados/README.md) |
| `Multicuentas` | 15 | 0 | `_setupMulticuentas` | [`hojas/Multicuentas/`](hojas/Multicuentas/README.md) |
| `Historial_A/D` | 24 | 24 | `_setupAscensosSheet` | [`hojas/Historial_A-D/`](hojas/Historial_A-D/README.md) |
| `Mensajes` | 16 | 16 | `_setupMensajes` | [`hojas/Mensajes/`](hojas/Mensajes/README.md) |
| `Índice` | 7 | 0 | `_setupIndice` | [`hojas/Indice/`](hojas/Indice/README.md) |
| `Cards` | — | — | no existe | [`hojas/Cards/`](hojas/Cards/README.md) |
| `Cards_2` | — | — | no existe | [`hojas/Cards_2/`](hojas/Cards_2/README.md) |
| `T_Lista` | 44 | 1 | `_setupTLista` | [`hojas/T_Lista/`](hojas/T_Lista/README.md) |
| `S_Lista` | 31 | 0 | `_setupSLista` | [`hojas/S_Lista/`](hojas/S_Lista/README.md) |
| `T_Asistencia` | 12 | 0 | `_setupTAsistencia` | [`hojas/T_Asistencia/`](hojas/T_Asistencia/README.md) |
| `S_Asistencia` | 15 | 0 | `_setupSAsistencia` | [`hojas/S_Asistencia/`](hojas/S_Asistencia/README.md) |
| `T_Control` | 7 | 0 | `_setupTControl` | [`hojas/T_Control/`](hojas/T_Control/README.md) |
| `T_Resoluciones` | 9 | 2 | `_setupTResoluciones` | [`hojas/T_Resoluciones/`](hojas/T_Resoluciones/README.md) |
| `Nuevos` | 11 fijas + grid | 11 | `_restaurarNuevosSiNoExiste` | [`hojas/Nuevos/`](hojas/Nuevos/README.md) |
| `Links` | 14 | 0 | `_setupLinks` | [`hojas/Links/`](hojas/Links/README.md) |
| `Players` | 31 | 0 | `_setupPlayers` | [`hojas/Players/`](hojas/Players/README.md) |
| `Alertas_HistorialGuerra` | 20 | 0 | `_setupAlertasHistorialGuerra` | [`hojas/Alertas_HistorialGuerra/`](hojas/Alertas_HistorialGuerra/README.md) |
| `Conflictos` | 3 | 2 | `_setupConflictos` | [`hojas/Conflictos/`](hojas/Conflictos/README.md) |
| `CR_Lista` | 40 | 0 | `_setupCRLista` | [`hojas/CR_Lista/`](hojas/CR_Lista/README.md) |
| `Grupo_Verificado` | 4 | 2 | `_setupGrupoVerificado` | [`hojas/Grupo_Verificado/`](hojas/Grupo_Verificado/README.md) |
| `Justificaciones` | 14 | 14 | `_setupJustificaciones` | [`hojas/Justificaciones/`](hojas/Justificaciones/README.md) |

«Con nota» cuenta las notas de columna de los encabezados que deja `setupAllSheets()` (en `Nuevos`, las definidas para esa hoja, porque `setupAllSheets()` no la crea). `Directorio`, `Pendientes`, `Historial_A/D`, `Mensajes`, `Nuevos` y `Control` las ponen por el mecanismo de `_definicionNotasColumnas_()` (que no pisa las que alguien escribió a mano); el resto de hojas con nota usa `setNote()` suelto en su `_setup…`.

**Cada hoja tiene además su propio README en `hojas/<hoja>/README.md`** (enlazado en la tabla; en el nombre de la carpeta `/` pasa a `-`).

## Una sección por hoja

### `Extra`

- **La crea:** `_setupExtra()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 23 columnas): `Temporada`, `Semana`, `Día`, `Ref`, `Primer lunes`, `# Sem`, `Mostrar_T`, `Mostrar_S`, `Mostrar_D`, `Trofeos`, `Liga`, `Rangos`, `Alerta`, `Categoría`, `Subcategoría`, `Vigente`, `Visibilidad`, `Tipo`, `Edición`, `Torneo_Vigente_ID`, `Sorteo_Vigente_ID`, `Ascenso_Vigente_ID`, `Descenso_Vigente_ID`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.EXTRA`; entre paréntesis, cuántas): `18_CorreccionGuerra.gs` (6), `26_Torneos_Core.gs` (5), `05_Backup_CSV.gs` (3), `22_ControlCalendario.gs` (3), `02_Setup_Hojas.gs` (2), `37_Web_API.gs` (2).

### `Clan`

- **La crea:** `_setupClan()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 24 columnas): `Orden`, `ClanTag`, `Nombre`, `Líder`, `Miembros`, `Trofeos`, `Liga`, `Requerimiento`, `Copas`, `Donaciones`, `Tipo`, `País`, `Descripción`, `Badge_Id`, `RoyaleApi`, `Analytics`, `CSV`, `CWStats`, `App`, `Render (clans)`, `Render (members)`, `Render (riverrace)`, `Render (players)`, `Condición`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CLAN`; entre paréntesis, cuántas): `05_Backup_CSV.gs` (9), `10_ClanSheet.gs` (3), `24_Historial_Ascensos.gs` (3), `02_Setup_Hojas.gs` (2), `30_Mensajes.gs` (2), `37_Web_API.gs` (2).

### `Directorio`

- **La crea:** `_setupDirectorio()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 30 columnas): `N°`, `Tag`, `Nombre`, `Jugador`, `Nom_Multi`, `Préstamo`, `Multicuenta`, `Clan`, `ClanTag`, `Rango`, `Líder`, `Prefijo`, `Celular`, `WSP(G)`, `Etiqueta`, `Permiso`, `Iniciales`, `Estado`, `Admin`, `Vetado`, `Razón`, `Fecha_ing`, `Fecha_lim`, `Vigencia`, `Inactividad(d)`, `Alerta`, `Ranking`, `Ranking_p`, `Comentario`, `Usuario_Wsp`.
- **Notas de columna** (en los encabezados): 30 de 30 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.DIRECTORIO`; entre paréntesis, cuántas): `37_Web_API.gs` (13), `11_DirectorioSheet.gs` (9), `26_Torneos_Core.gs` (7), `38_Web_Endpoints.gs` (7), `44_BotWhatsApp.gs` (7), `05_Backup_CSV.gs` (6).

### `Guerra`

- **La crea:** `_setupGuerra()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 25 columnas): `N°`, `Fecha`, `DiaGuerra`, `Etapa`, `Temporada`, `Temporada_2`, `Semana`, `Día`, `PeriodIndex`, `Clan`, `Tag`, `Nombre`, `AtaquesHoy`, `AtaquesSemana`, `Merma_AtaquesHoy`, `Merma_AtaquesSemana`, `Barcos`, `Fame`, `Copas`, `Ranking`, `Donaciones_r`, `Donaciones_d`, `Origen`, `Clan_Tag`, `Comprobada`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.GUERRA`; entre paréntesis, cuántas): `17_GuerraSheet.gs` (14), `00_Main.gs` (6), `37_Web_API.gs` (6), `38_Web_Endpoints.gs` (5), `18_CorreccionGuerra.gs` (4), `22_ControlCalendario.gs` (3).

### `Guerra_Logs`

- **La crea:** `_setupGuerraLogs()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 27 columnas): `N°`, `Fecha`, `Temporada`, `Semana`, `Día`, `DiaGuerra`, `Clan`, `Tag`, `PeriodIndex`, `Líder`, `Tag(L)`, `Donaciones`, `Trofeos`, `Copas`, `Miembros`, `RepairPoints`, `PeriodPoints`, `PointsEarned`, `ProgressStartOfDay`, `ProgressEndOfDay`, `Min_G`, `EndOfDayRank`, `ProgressEarned`, `NumOfDefensesRemaining`, `ProgressEarnedFromDefenses`, `Tipo`, `Estado`.
- **Notas de columna** (en los encabezados): 9 de 27 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.GUERRA_LOGS`; entre paréntesis, cuántas): `17_GuerraSheet.gs` (13), `05_Backup_CSV.gs` (5), `02_Setup_Hojas.gs` (2), `04_Formato_Comun.gs` (1), `22_ControlCalendario.gs` (1), `47_Migraciones.gs` (1).

### `Control`

- **La crea:** `_setupControl()` (`02_Setup_Hojas.gs`).
- **Estructura:** encabezados en la fila 3 (123 columnas). **16 fijas:** `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Clan`, `Rango`, `Iniciales`, `Celular`, `Nivel`, `Copas`, `V_Guerra`, `Permiso`, `Días inactivo`, `Alerta`, `Ataques pendientes`, `Ascenso`. Después, un grid por métrica (Ataques + Total/%; Puntaje + Prom/%; Puntaje acumulado; Barcos + Total), cada una con los días J, V, S y D de cinco semanas (`Tₛ1` a `Tₛ5`); y al final `Clan_Tag` y `Estado`.
- **Notas de columna** (en los encabezados): 123 de 123 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CONTROL`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (7), `00_Main.gs` (4), `04_Formato_Comun.gs` (4), `47_Migraciones.gs` (3), `22_ControlCalendario.gs` (2), `10_ClanSheet.gs` (1).

### `Historial_I/S`

- **La crea:** `_setupHistorial()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 12 columnas): `N°`, `Fecha`, `Tag`, `Nombre`, `Movimiento`, `Clan`, `ClanTag`, `Temporada`, `Temporada RoyaleAPI`, `Temporada Supercell`, `Semana`, `Día`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.HISTORIAL`; entre paréntesis, cuántas): `24_Historial_Ascensos.gs` (7), `04_Formato_Comun.gs` (3), `05_Backup_CSV.gs` (3), `02_Setup_Hojas.gs` (2), `15_DeteccionInfiltrados.gs` (2), `18_CorreccionGuerra.gs` (1).

### `Pendientes`

- **La crea:** `_setupPendientes()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 10 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `Clan`, `Faltantes`, `Celular`, `WSP`, `RoyaleAPI`.
- **Notas de columna** (en los encabezados): 10 de 10 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.PENDIENTES`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (3), `38_Web_Endpoints.gs` (2), `04_Formato_Comun.gs` (1), `17_GuerraSheet.gs` (1), `30_Mensajes.gs` (1).

### `Calendario`

- **La crea:** `_setupCalendario()` (`02_Setup_Hojas.gs`).
- **Estructura:** cuadrícula de calendario sin fila de encabezados; el título «Calendario de temporada» va combinado en `B2:J2`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CALENDARIO`; entre paréntesis, cuántas): `04_Formato_Comun.gs` (5), `22_ControlCalendario.gs` (3), `02_Setup_Hojas.gs` (1).

### `Calendario_2`

- **La crea:** `_setupCalendario2()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 6 columnas): `N°`, `Fecha`, `Temporada`, `Semana`, `Día`, `Nota`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CALENDARIO2`; entre paréntesis, cuántas): `47_Migraciones.gs` (5), `05_Backup_CSV.gs` (4), `02_Setup_Hojas.gs` (2), `22_ControlCalendario.gs` (2).

### `Comentarios`

- **La crea:** `_setupComentarios()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 15 columnas): `N°`, `Fecha`, `Tag`, `Nombre`, `Nom_Multi`, `ClanTag`, `Clan`, `Rango`, `Líder`, `Comentario`, `Temporada`, `Temporada RoyaleAPI`, `Temporada Supercell`, `Semana`, `Día`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.COMENTARIOS`; entre paréntesis, cuántas): `05_Backup_CSV.gs` (3), `24_Historial_Ascensos.gs` (3), `02_Setup_Hojas.gs` (2), `11_DirectorioSheet.gs` (2), `04_Formato_Comun.gs` (1), `13_Inactivos_Vetados.gs` (1).

### `Administradores`

- **La crea:** `_setupAdministradores()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 24 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `Clan`, `ClanTag`, `Rango`, `Líder`, `Prefijo`, `Celular`, `WSP(G)`, `Estado`, `Admin`, `Vetado`, `Razón`, `Vigencia`, `Inactividad(d)`, `Alerta`, `Cat_disp`, `Funciones`, `Clanes_Admin`, `Clave`, `Clave_Hash`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.ADMINISTRADORES`; entre paréntesis, cuántas): `37_Web_API.gs` (6), `11_DirectorioSheet.gs` (3), `02_Setup_Hojas.gs` (2), `00_Main.gs` (1), `04_Formato_Comun.gs` (1), `05_Backup_CSV.gs` (1).

### `Inactivos`

- **La crea:** `_setupInactivos()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 30 columnas): `N°`, `Tag`, `Nombre`, `Jugador`, `Nom_Multi`, `Préstamo`, `Multicuenta`, `Clan`, `ClanTag`, `Rango`, `Líder`, `Prefijo`, `Celular`, `WSP(G)`, `Etiqueta`, `Permiso`, `Iniciales`, `Estado`, `Admin`, `Vetado`, `Razón`, `Fecha_ing`, `Fecha_lim`, `Vigencia`, `Inactividad(d)`, `Alerta`, `Ranking`, `Ranking_p`, `Comentario`, `Usuario_Wsp`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.INACTIVOS`; entre paréntesis, cuántas): `37_Web_API.gs` (10), `05_Backup_CSV.gs` (6), `13_Inactivos_Vetados.gs` (5), `15_DeteccionInfiltrados.gs` (5), `17_GuerraSheet.gs` (3), `02_Setup_Hojas.gs` (2).

### `Vetados`

- **La crea:** `_setupVetados()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 14 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Clan`, `Rango`, `Iniciales`, `Permiso`, `Estado`, `Razón`, `Autor`, `Vía`, `Fecha`, `Clan_Tag`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.VETADOS`; entre paréntesis, cuántas): `05_Backup_CSV.gs` (5), `15_DeteccionInfiltrados.gs` (5), `13_Inactivos_Vetados.gs` (3), `02_Setup_Hojas.gs` (2), `00_Main.gs` (1), `04_Formato_Comun.gs` (1).

### `Multicuentas`

- **La crea:** `_setupMulticuentas()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 15 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `Clan`, `Rango`, `Nivel`, `Copas`, `V_Guerra`, `Iniciales`, `Permiso`, `Inactividad(d)`, `Alerta`, `Estado`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.MULTICUENTAS`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (2), `04_Formato_Comun.gs` (1), `13_Inactivos_Vetados.gs` (1).

### `Historial_A/D`

- **La crea:** `_setupAscensosSheet()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 24 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Iniciales`, `Permiso`, `Inactividad(d)`, `Fecha`, `Clan`, `ClanTag`, `Líder`, `Autor`, `Rango`, `Rango_2`, `Tipo`, `Estado`, `Comentario`, `Estado_Propuesta`, `Temporada`, `Temporada RoyaleAPI`, `Temporada Supercell`, `Semana`, `Día`, `Par_CR`.
- **Notas de columna** (en los encabezados): 24 de 24 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.ASCENSOS`; entre paréntesis, cuántas): `24_Historial_Ascensos.gs` (11), `02_Setup_Hojas.gs` (4), `05_Backup_CSV.gs` (4), `15_DeteccionInfiltrados.gs` (2), `37_Web_API.gs` (2), `04_Formato_Comun.gs` (1).

### `Mensajes`

- **La crea:** `_setupMensajes()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 16 columnas): `N°`, `Fecha`, `Temporada`, `Semana`, `Dia`, `PeriodIndex`, `N1°`, `Categoría`, `N2°`, `Subcategoría`, `N3°`, `Clan`, `Rango`, `Tipo`, `Contenido`, `Clan_Tag`.
- **Notas de columna** (en los encabezados): 16 de 16 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.MENSAJES`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (3), `04_Formato_Comun.gs` (3), `42_Web_TiemposActualizacion.gs` (2), `10_ClanSheet.gs` (1), `30_Mensajes.gs` (1), `43_Menu_Dinamico.gs` (1).

### `Índice`

- **La crea:** `_setupIndice()` (`03_Indice_Sheet.gs`).
- **Encabezados** (fila 1, 7 columnas): `N°`, `Nombre`, `ID`, `Vigente`, `Visibilidad`, `Tipo`, `Edición`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.INDICE`; entre paréntesis, cuántas): `03_Indice_Sheet.gs` (4), `05_Backup_CSV.gs` (2), `02_Setup_Hojas.gs` (1).

### `Cards`

- **Ya no existe como hoja.** `setupAllSheets()` dejó de crearla el 06-ago-2026 (`§02B007`); queda solo la constante `CFG.SHEETS.CARDS`.

### `Cards_2`

- **Ya no existe como hoja.** `setupAllSheets()` dejó de crearla el 06-ago-2026 (`§02B007`); queda solo la constante `CFG.SHEETS.CARDS_2`.

### `T_Lista`

- **La crea:** `_setupTLista()` (`02_Setup_Hojas.gs`).
- **Estructura:** encabezados en las filas 1 a 2 (44 columnas), con los grupos «Planificación, registro y modificación de torneos» (27 columnas), «Min_T» (4 columnas), «Ataques» (4 columnas), «Otros requisitos» (9 columnas). **Columnas** (fila 2): `N°`, `Temporada`, `Fecha`, `Hora`, `ID`, `Creación`, `Semanas`, `Tag_Tor`, `Tag_Tor_2`, `Nombre_Org`, `Nom_Multi_Org`, `Tag_org`, `Clan`, `ClanTag`, `Organizador_Fuente`, `Nombre`, `Tipo`, `Contraseña`, `Nivel_tope`, `Participantes`, `Capacidad`, `Modo_ID`, `Modo`, `Preparación`, `Duración`, `Premios`, `Estado`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `Barcos`, `Miembro activo`, `Reacción`, `WhatsApp`, `Descripción`, `Comentario`, `Link_app`, `Link_json`, `Link_json_2`. Los grupos con subencabezados repiten `C1` a `C4` (una por cada categoría).
- **Notas de columna** (en los encabezados): 1 de 44 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.T_LISTA`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (23), `37_Web_API.gs` (6), `05_Backup_CSV.gs` (4), `47_Migraciones.gs` (4), `02_Setup_Hojas.gs` (3), `28_Torneos_Docs.gs` (2).

### `S_Lista`

- **La crea:** `_setupSLista()` (`02_Setup_Hojas.gs`).
- **Estructura:** encabezados en las filas 1 a 2 (31 columnas), con los grupos «Planificación, registro y modificación de Sorteos» (12 columnas), «Min_S» (5 columnas), «Ataques» (4 columnas), «Torneos» (4 columnas), «Otros requisitos» (6 columnas). **Columnas** (fila 2): `N°`, `Temporada`, `Fecha`, `Hora`, `ID`, `ID_2`, `Organizador`, `Tag_org`, `Clan`, `ClanTag`, `Premios`, `Semanas`, `C1`, `C2`, `C3`, `C4`, `Delta`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `Barcos`, `Miembro activo`, `Reacción`, `WhatsApp`, `Estado`, `Comentario`. Los grupos con subencabezados repiten `C1` a `C4` (una por cada categoría).
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.S_LISTA`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (19), `47_Migraciones.gs` (5), `05_Backup_CSV.gs` (4), `02_Setup_Hojas.gs` (3), `28_Torneos_Docs.gs` (2), `37_Web_API.gs` (2).

### `T_Asistencia`

- **La crea:** `_setupTAsistencia()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 12 columnas): `N°`, `Fecha`, `ID`, `Temporada`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `ClanTag`, `Clan`, `Puesto`, `Victorias`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.T_ASISTENCIA`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (7), `28_Torneos_Docs.gs` (3), `47_Migraciones.gs` (3), `02_Setup_Hojas.gs` (2), `05_Backup_CSV.gs` (2), `37_Web_API.gs` (1).

### `S_Asistencia`

- **La crea:** `_setupSAsistencia()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 15 columnas): `N°`, `Fecha`, `ID`, `Temporada`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `ClanTag`, `Clan`, `Tickets`, `Premio`, `Resultado`, `Razón`, `Ganó`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.S_ASISTENCIA`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (5), `02_Setup_Hojas.gs` (4), `47_Migraciones.gs` (3), `05_Backup_CSV.gs` (2), `28_Torneos_Docs.gs` (1).

### `T_Control`

- **La crea:** `_setupTControl()` (`02_Setup_Hojas.gs`).
- **Estructura:** encabezados en la fila 3 (7 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `ClanTag`, `Clan`. Las filas 1 y 2 llevan la supercategoría «Torneos» y las categorías `T_<temporada>`; esta función no las escribe (detalle: `§02B085`).
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.T_CONTROL`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (3), `04_Formato_Comun.gs` (1), `26_Torneos_Core.gs` (1).

### `T_Resoluciones`

- **La crea:** `_setupTResoluciones()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 9 columnas): `IdTorneo`, `Tag`, `Nombre`, `Puesto_Original`, `Tipo_Resolucion`, `Puesto_Final`, `Motivo`, `Registrado_Por`, `Fecha_Registro`.
- **Notas de columna** (en los encabezados): 2 de 9 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.T_RESOLUCIONES`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (3), `02_Setup_Hojas.gs` (2), `47_Migraciones.gs` (1).

### `Nuevos`

- **La crea:** `_restaurarNuevosSiNoExiste()` (`14_Nuevos_RoyaleAPI.gs`); no la crea `setupAllSheets()`.
- **Estructura:** título en las filas 1 y 2; las fechas de cada bloque en la fila 2, los encabezados en la fila 3 y los datos desde la fila 4. **11 columnas fijas** (nombres de las constantes de `NC`, en ese orden): `NUM`, `TAG`, `NOMBRE`, `NOM_MULTI`, `NIVEL`, `COPAS`, `V_GUERRA`, `INACTIVIDAD`, `CELULAR`, `ROYALE_API`, `CLAN`. Después, el bloque «Semana actual» (12 columnas: Ataques, Puntaje y Barcos por J, V, S y D) desde la columna 12, y hasta 5 bloques de fecha de 4 columnas (Clan, Ataques, Fame, Barcos) desde la columna 24.
- **Notas de columna:** 11 definidas en `_definicionNotasColumnas_()`.
- **Archivos que la usan** (menciones de `CFG.SHEETS.NUEVOS`): `14_Nuevos_RoyaleAPI.gs` (14), `04_Formato_Comun.gs` (3), `02_Setup_Hojas.gs` (2), `17_GuerraSheet.gs` (1), `19_CorreccionRiverRace.gs` (1), `37_Web_API.gs` (1).

### `Links`

- **La crea:** `_setupLinks()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 14 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `Clan`, `ClanTag`, `Rango`, `WSP`, `RoyaleAPI`, `Mazo`, `Mazo2`, `CWStats`, `Render`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.LINKS`; entre paréntesis, cuántas): `05_Backup_CSV.gs` (7), `12_Players_Links.gs` (4), `02_Setup_Hojas.gs` (2), `11_DirectorioSheet.gs` (1), `38_Web_Endpoints.gs` (1), `44_BotWhatsApp.gs` (1).

### `Players`

- **La crea:** `_setupPlayers()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 31 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `Clan`, `ClanTag`, `Rango`, `Antigüedad`, `Nivel`, `Nivel2`, `Copas`, `Copas_max`, `Arena`, `V_Guerra`, `Victorias`, `Derrotas`, `Batallas`, `Racha`, `Camino de leyendas_Liga`, `Camino de leyendas_Trofeos`, `Camino de leyendas_Rango`, `Victorias de tres coronas`, `Max_victorias_desafíos`, `Torneos`, `Emotes`, `Banners`, `Cartas_desafíos`, `Cartas_torneos`, `Donaciones_r`, `Donaciones_d`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.PLAYERS`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (2), `11_DirectorioSheet.gs` (2), `09_API_ClashRoyale.gs` (1), `12_Players_Links.gs` (1), `37_Web_API.gs` (1), `38_Web_Endpoints.gs` (1).

### `Alertas_HistorialGuerra`

- **La crea:** `_setupAlertasHistorialGuerra()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 20 columnas): `Tag`, `Nombre`, `TemporadaInterna`, `TemporadaRoyaleAPI`, `Semana`, `Clan`, `FuenteNueva`, `Ataques_RiverRace`, `Ataques_Nuevo`, `Fame_RiverRace`, `Fame_Nuevo`, `Barcos_RiverRace`, `Barcos_Nuevo`, `FechaDetectado`, `Estado`, `ValorCorrecto_Ataques`, `ValorCorrecto_Fame`, `ValorCorrecto_Barcos`, `Notas`, `Clan_Tag`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.ALERTAS_HISTORIAL_GUERRA`; entre paréntesis, cuántas): `05_Backup_CSV.gs` (3), `20_HistorialGuerraJugador.gs` (3), `02_Setup_Hojas.gs` (2), `10_ClanSheet.gs` (1), `47_Migraciones.gs` (1).

### `Conflictos`

- **La crea:** `_setupConflictos()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 3 columnas): `Tag`, `Nombre`, `Motivo`.
- **Notas de columna** (en los encabezados): 2 de 3 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CONFLICTOS`; entre paréntesis, cuántas): `15_DeteccionInfiltrados.gs` (4), `02_Setup_Hojas.gs` (2), `47_Migraciones.gs` (2).

### `CR_Lista`

- **La crea:** `_setupCRLista()` (`02_Setup_Hojas.gs`).
- **Estructura:** encabezados en las filas 1 a 3 (40 columnas), con los grupos «Planificación, registro y modificación de cambio de rango» (11 columnas), «Min_CR» (12 columnas), «Ataques» (12 columnas), «Otros requisitos» (5 columnas). **Columnas** (fila 3): `N°`, `Temporada`, `Semanas`, `Fecha`, `Hora`, `ID`, `Organizador`, `Tag_org`, `Clan`, `ClanTag`, `Tipo`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `Barcos`, `Miembro activo`, `WhatsApp`, `Estado`, `Comentario`. Los grupos con subencabezados repiten `C1` a `C4` (una por cada categoría). En `Min_CR` y `Ataques`, la fila 2 separa por rango: «Miembro», «Veterano», «Colider».
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CR_LISTA`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (12), `02_Setup_Hojas.gs` (6), `05_Backup_CSV.gs` (4), `47_Migraciones.gs` (4), `37_Web_API.gs` (3), `24_Historial_Ascensos.gs` (1).

### `Grupo_Verificado`

- **La crea:** `_setupGrupoVerificado()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 4 columnas): `Tag`, `Nombre`, `Fecha_Registro`, `Registrado_Por`.
- **Notas de columna** (en los encabezados): 2 de 4 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.GRUPO_VERIFICADO`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (2), `26_Torneos_Core.gs` (2).

### `Justificaciones`

- **La crea:** `_setupJustificaciones()` (`62_Justificaciones.gs`).
- **Encabezados** (fila 1, 14 columnas): `Tipo`, `Tag`, `Nombre`, `Clan`, `Clan_Tag`, `Temporada`, `Semana`, `Día`, `Fecha`, `Ataques`, `Decisión`, `Motivo`, `Decidido_Por`, `Fecha_Decisión`.
- **Notas de columna** (en los encabezados): 14 de 14 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.JUSTIFICACIONES`; entre paréntesis, cuántas): `62_Justificaciones.gs` (6), `00_Main.gs` (1), `05_Backup_CSV.gs` (1).
