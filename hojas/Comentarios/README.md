# Hoja `Comentarios`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Comentarios` |
| Clave en el código | `CFG.SHEETS.COMENTARIOS` |
| Columnas | 15 |
| Columnas con nota | 0 |
| La crea | `_setupComentarios` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupComentarios()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 15 columnas): `N°`, `Fecha`, `Tag`, `Nombre`, `Nom_Multi`, `ClanTag`, `Clan`, `Rango`, `Líder`, `Comentario`, `Temporada`, `Temporada RoyaleAPI`, `Temporada Supercell`, `Semana`, `Día`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.COMENTARIOS`; entre paréntesis, cuántas): `05_Backup_CSV.gs` (3), `24_Historial_Ascensos.gs` (3), `02_Setup_Hojas.gs` (2), `11_DirectorioSheet.gs` (2), `04_Formato_Comun.gs` (1), `13_Inactivos_Vetados.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Comentarios`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Comentarios`.
