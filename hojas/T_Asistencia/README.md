# Hoja `T_Asistencia`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `T_Asistencia` |
| Clave en el código | `CFG.SHEETS.T_ASISTENCIA` |
| Columnas | 12 |
| Columnas con nota | 0 |
| La crea | `_setupTAsistencia` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupTAsistencia()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 12 columnas): `N°`, `Fecha`, `ID`, `Temporada`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `ClanTag`, `Clan`, `Puesto`, `Victorias`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.T_ASISTENCIA`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (7), `28_Torneos_Docs.gs` (3), `47_Migraciones.gs` (3), `02_Setup_Hojas.gs` (2), `05_Backup_CSV.gs` (2), `37_Web_API.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `T_Asistencia`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `T_Asistencia`.
