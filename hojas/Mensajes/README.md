# Hoja `Mensajes`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Mensajes` |
| Clave en el código | `CFG.SHEETS.MENSAJES` |
| Columnas | 16 |
| Columnas con nota | 16 |
| La crea | `_setupMensajes` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupMensajes()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 16 columnas): `N°`, `Fecha`, `Temporada`, `Semana`, `Dia`, `PeriodIndex`, `N1°`, `Categoría`, `N2°`, `Subcategoría`, `N3°`, `Clan`, `Rango`, `Tipo`, `Contenido`, `Clan_Tag`.
- **Notas de columna** (en los encabezados): 16 de 16 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.MENSAJES`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (3), `04_Formato_Comun.gs` (3), `42_Web_TiemposActualizacion.gs` (2), `10_ClanSheet.gs` (1), `30_Mensajes.gs` (1), `43_Menu_Dinamico.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Mensajes`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Mensajes`.
