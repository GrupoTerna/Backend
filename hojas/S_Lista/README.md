# Hoja `S_Lista`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `S_Lista` |
| Clave en el código | `CFG.SHEETS.S_LISTA` |
| Columnas | 31 |
| Columnas con nota | 0 |
| La crea | `_setupSLista` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupSLista()` (`02_Setup_Hojas.gs`).
- **Estructura:** encabezados en las filas 1 a 2 (31 columnas), con los grupos «Planificación, registro y modificación de Sorteos» (12 columnas), «Min_S» (5 columnas), «Ataques» (4 columnas), «Torneos» (4 columnas), «Otros requisitos» (6 columnas). **Columnas** (fila 2): `N°`, `Temporada`, `Fecha`, `Hora`, `ID`, `ID_2`, `Organizador`, `Tag_org`, `Clan`, `ClanTag`, `Premios`, `Semanas`, `C1`, `C2`, `C3`, `C4`, `Delta`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `Barcos`, `Miembro activo`, `Reacción`, `WhatsApp`, `Estado`, `Comentario`. Los grupos con subencabezados repiten `C1` a `C4` (una por cada categoría).
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.S_LISTA`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (19), `47_Migraciones.gs` (5), `05_Backup_CSV.gs` (4), `02_Setup_Hojas.gs` (3), `28_Torneos_Docs.gs` (2), `37_Web_API.gs` (2).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `S_Lista`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `S_Lista`.
