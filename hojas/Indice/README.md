# Hoja `Índice`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Índice` |
| Clave en el código | `CFG.SHEETS.INDICE` |
| Columnas | 7 |
| Columnas con nota | 0 |
| La crea | `_setupIndice` en [`03_Indice_Sheet.gs`](../../Base/src/03_Indice_Sheet.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupIndice()` (`03_Indice_Sheet.gs`).
- **Encabezados** (fila 1, 7 columnas): `N°`, `Nombre`, `ID`, `Vigente`, `Visibilidad`, `Tipo`, `Edición`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.INDICE`; entre paréntesis, cuántas): `03_Indice_Sheet.gs` (4), `05_Backup_CSV.gs` (2), `02_Setup_Hojas.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Índice`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Índice`.
