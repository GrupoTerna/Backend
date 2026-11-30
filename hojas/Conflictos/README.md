# Hoja `Conflictos`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Conflictos` |
| Clave en el código | `CFG.SHEETS.CONFLICTOS` |
| Columnas | 3 |
| Columnas con nota | 2 |
| La crea | `_setupConflictos` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupConflictos()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 3 columnas): `Tag`, `Nombre`, `Motivo`.
- **Notas de columna** (en los encabezados): 2 de 3 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CONFLICTOS`; entre paréntesis, cuántas): `15_DeteccionInfiltrados.gs` (4), `02_Setup_Hojas.gs` (2), `47_Migraciones.gs` (2).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Conflictos`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Conflictos`.
