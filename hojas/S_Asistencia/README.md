# Hoja `S_Asistencia`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `S_Asistencia` |
| Clave en el código | `CFG.SHEETS.S_ASISTENCIA` |
| Columnas | 15 |
| Columnas con nota | 0 |
| La crea | `_setupSAsistencia` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupSAsistencia()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 15 columnas): `N°`, `Fecha`, `ID`, `Temporada`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `ClanTag`, `Clan`, `Tickets`, `Premio`, `Resultado`, `Razón`, `Ganó`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.S_ASISTENCIA`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (5), `02_Setup_Hojas.gs` (4), `47_Migraciones.gs` (3), `05_Backup_CSV.gs` (2), `28_Torneos_Docs.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `S_Asistencia`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `S_Asistencia`.
