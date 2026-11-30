# Hoja `Pendientes`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Pendientes` |
| Clave en el código | `CFG.SHEETS.PENDIENTES` |
| Columnas | 10 |
| Columnas con nota | 10 |
| La crea | `_setupPendientes` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupPendientes()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 10 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `Clan`, `Faltantes`, `Celular`, `WSP`, `RoyaleAPI`.
- **Notas de columna** (en los encabezados): 10 de 10 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.PENDIENTES`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (3), `38_Web_Endpoints.gs` (2), `04_Formato_Comun.gs` (1), `17_GuerraSheet.gs` (1), `30_Mensajes.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Pendientes`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Pendientes`.
