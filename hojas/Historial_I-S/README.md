# Hoja `Historial_I/S`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Historial_I/S` |
| Clave en el código | `CFG.SHEETS.HISTORIAL` |
| Columnas | 12 |
| Columnas con nota | 0 |
| La crea | `_setupHistorial` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | [`Backup_Historial_I-S.csv`](../../Datos%20descargados/CSV/Hojas/Backup_Historial_I-S.csv) |

## Estructura

- **La crea:** `_setupHistorial()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 12 columnas): `N°`, `Fecha`, `Tag`, `Nombre`, `Movimiento`, `Clan`, `ClanTag`, `Temporada`, `Temporada RoyaleAPI`, `Temporada Supercell`, `Semana`, `Día`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.HISTORIAL`; entre paréntesis, cuántas): `24_Historial_Ascensos.gs` (4), `04_Formato_Comun.gs` (3), `05_Backup_CSV.gs` (3), `02_Setup_Hojas.gs` (2), `15_DeteccionInfiltrados.gs` (2), `18_CorreccionGuerra.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Historial_I/S`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Historial_I/S`.
