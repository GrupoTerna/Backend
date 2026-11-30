# Hoja `T_Control`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `T_Control` |
| Clave en el código | `CFG.SHEETS.T_CONTROL` |
| Columnas | 7 |
| Columnas con nota | 0 |
| La crea | `_setupTControl` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupTControl()` (`02_Setup_Hojas.gs`).
- **Estructura:** encabezados en la fila 3 (7 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `ClanTag`, `Clan`. Las filas 1 y 2 llevan la supercategoría «Torneos» y las categorías `T_<temporada>`; esta función no las escribe (detalle: `§02B085`).
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.T_CONTROL`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (3), `04_Formato_Comun.gs` (1), `26_Torneos_Core.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `T_Control`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `T_Control`.
