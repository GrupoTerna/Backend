# Hoja `Historial_A/D`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Historial_A/D` |
| Clave en el código | `CFG.SHEETS.ASCENSOS` |
| Columnas | 24 |
| Columnas con nota | 24 |
| La crea | `_setupAscensosSheet` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | [`Backup_Historial_A-D.csv`](../../Datos%20descargados/CSV/Hojas/Backup_Historial_A-D.csv) |

## Estructura

- **La crea:** `_setupAscensosSheet()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 24 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Iniciales`, `Permiso`, `Inactividad(d)`, `Fecha`, `Clan`, `ClanTag`, `Líder`, `Autor`, `Rango`, `Rango_2`, `Tipo`, `Estado`, `Comentario`, `Estado_Propuesta`, `Temporada`, `Temporada RoyaleAPI`, `Temporada Supercell`, `Semana`, `Día`, `Par_CR`.
- **Notas de columna** (en los encabezados): 24 de 24 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.ASCENSOS`; entre paréntesis, cuántas): `24_Historial_Ascensos.gs` (11), `02_Setup_Hojas.gs` (4), `05_Backup_CSV.gs` (4), `15_DeteccionInfiltrados.gs` (2), `37_Web_API.gs` (2), `04_Formato_Comun.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Historial_A/D`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Historial_A/D`.
