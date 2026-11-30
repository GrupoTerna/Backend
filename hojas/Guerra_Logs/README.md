# Hoja `Guerra_Logs`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Guerra_Logs` |
| Clave en el código | `CFG.SHEETS.GUERRA_LOGS` |
| Columnas | 27 |
| Columnas con nota | 9 |
| La crea | `_setupGuerraLogs` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | [`Backup_Guerra_Logs.csv`](../../Datos%20descargados/CSV/Hojas/Backup_Guerra_Logs.csv) |

## Estructura

- **La crea:** `_setupGuerraLogs()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 27 columnas): `N°`, `Fecha`, `Temporada`, `Semana`, `Día`, `DiaGuerra`, `Clan`, `Tag`, `PeriodIndex`, `Líder`, `Tag(L)`, `Donaciones`, `Trofeos`, `Copas`, `Miembros`, `RepairPoints`, `PeriodPoints`, `PointsEarned`, `ProgressStartOfDay`, `ProgressEndOfDay`, `Min_G`, `EndOfDayRank`, `ProgressEarned`, `NumOfDefensesRemaining`, `ProgressEarnedFromDefenses`, `Tipo`, `Estado`.
- **Notas de columna** (en los encabezados): 9 de 27 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.GUERRA_LOGS`; entre paréntesis, cuántas): `17_GuerraSheet.gs` (13), `05_Backup_CSV.gs` (5), `02_Setup_Hojas.gs` (2), `04_Formato_Comun.gs` (1), `22_ControlCalendario.gs` (1), `47_Migraciones.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Guerra_Logs`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Guerra_Logs`.
