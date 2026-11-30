# Hoja `CR_Lista`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `CR_Lista` |
| Clave en el código | `CFG.SHEETS.CR_LISTA` |
| Columnas | 40 |
| Columnas con nota | 0 |
| La crea | `_setupCRLista` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupCRLista()` (`02_Setup_Hojas.gs`).
- **Estructura:** encabezados en las filas 1 a 3 (40 columnas), con los grupos «Planificación, registro y modificación de cambio de rango» (11 columnas), «Min_CR» (12 columnas), «Ataques» (12 columnas), «Otros requisitos» (5 columnas). **Columnas** (fila 3): `N°`, `Temporada`, `Semanas`, `Fecha`, `Hora`, `ID`, `Organizador`, `Tag_org`, `Clan`, `ClanTag`, `Tipo`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `Barcos`, `Miembro activo`, `WhatsApp`, `Estado`, `Comentario`. Los grupos con subencabezados repiten `C1` a `C4` (una por cada categoría). En `Min_CR` y `Ataques`, la fila 2 separa por rango: «Miembro», «Veterano», «Colider».
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CR_LISTA`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (9), `02_Setup_Hojas.gs` (6), `05_Backup_CSV.gs` (4), `47_Migraciones.gs` (4), `37_Web_API.gs` (3), `24_Historial_Ascensos.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `CR_Lista`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `CR_Lista`.
