# Hoja `Guerra`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Guerra` |
| Clave en el código | `CFG.SHEETS.GUERRA` |
| Columnas | 25 |
| Columnas con nota | 0 |
| La crea | `_setupGuerra` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | [`Backup_Guerra.csv`](../../Datos%20descargados/CSV/Hojas/Backup_Guerra.csv) |

## Estructura

- **La crea:** `_setupGuerra()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 25 columnas): `N°`, `Fecha`, `DiaGuerra`, `Etapa`, `Temporada`, `Temporada_2`, `Semana`, `Día`, `PeriodIndex`, `Clan`, `Tag`, `Nombre`, `AtaquesHoy`, `AtaquesSemana`, `Merma_AtaquesHoy`, `Merma_AtaquesSemana`, `Barcos`, `Fame`, `Copas`, `Ranking`, `Donaciones_r`, `Donaciones_d`, `Origen`, `Clan_Tag`, `Comprobada`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.GUERRA`; entre paréntesis, cuántas): `17_GuerraSheet.gs` (14), `00_Main.gs` (6), `37_Web_API.gs` (6), `38_Web_Endpoints.gs` (5), `18_CorreccionGuerra.gs` (4), `22_ControlCalendario.gs` (3).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Guerra`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Guerra`.
