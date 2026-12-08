# Hoja `Inactivos`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 8-dic-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Inactivos` |
| Clave en el código | `CFG.SHEETS.INACTIVOS` |
| Columnas | 30 |
| Columnas con nota | 0 |
| La crea | `_setupInactivos` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | [`Backup_Inactivos.csv`](../../Datos%20descargados/CSV/Hojas/Backup_Inactivos.csv) |

## Estructura

- **La crea:** `_setupInactivos()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 30 columnas): `N°`, `Tag`, `Nombre`, `Jugador`, `Nom_Multi`, `Préstamo`, `Multicuenta`, `Clan`, `ClanTag`, `Rango`, `Líder`, `Prefijo`, `Celular`, `WSP(G)`, `Etiqueta`, `Permiso`, `Iniciales`, `Estado`, `Admin`, `Vetado`, `Razón`, `Fecha_ing`, `Fecha_lim`, `Vigencia`, `Inactividad(d)`, `Alerta`, `Ranking`, `Ranking_p`, `Comentario`, `Usuario_Wsp`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.INACTIVOS`; entre paréntesis, cuántas): `37_Web_API.gs` (10), `05_Backup_CSV.gs` (6), `13_Inactivos_Vetados.gs` (5), `15_DeteccionInfiltrados.gs` (5), `17_GuerraSheet.gs` (3), `02_Setup_Hojas.gs` (2).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Inactivos`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Inactivos`.
