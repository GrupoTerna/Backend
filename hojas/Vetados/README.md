# Hoja `Vetados`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Vetados` |
| Clave en el código | `CFG.SHEETS.VETADOS` |
| Columnas | 14 |
| Columnas con nota | 0 |
| La crea | `_setupVetados` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupVetados()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 14 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Clan`, `Rango`, `Iniciales`, `Permiso`, `Estado`, `Razón`, `Autor`, `Vía`, `Fecha`, `Clan_Tag`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.VETADOS`; entre paréntesis, cuántas): `05_Backup_CSV.gs` (5), `15_DeteccionInfiltrados.gs` (5), `13_Inactivos_Vetados.gs` (3), `02_Setup_Hojas.gs` (2), `00_Main.gs` (1), `04_Formato_Comun.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Vetados`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Vetados`.
