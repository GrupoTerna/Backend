# Hoja `Directorio`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 8-dic-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Directorio` |
| Clave en el código | `CFG.SHEETS.DIRECTORIO` |
| Columnas | 30 |
| Columnas con nota | 30 |
| La crea | `_setupDirectorio` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | [`Backup_Directorio.csv`](../../Datos%20descargados/CSV/Hojas/Backup_Directorio.csv) |

## Estructura

- **La crea:** `_setupDirectorio()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 30 columnas): `N°`, `Tag`, `Nombre`, `Jugador`, `Nom_Multi`, `Préstamo`, `Multicuenta`, `Clan`, `ClanTag`, `Rango`, `Líder`, `Prefijo`, `Celular`, `WSP(G)`, `Etiqueta`, `Permiso`, `Iniciales`, `Estado`, `Admin`, `Vetado`, `Razón`, `Fecha_ing`, `Fecha_lim`, `Vigencia`, `Inactividad(d)`, `Alerta`, `Ranking`, `Ranking_p`, `Comentario`, `Usuario_Wsp`.
- **Notas de columna** (en los encabezados): 30 de 30 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.DIRECTORIO`; entre paréntesis, cuántas): `37_Web_API.gs` (13), `11_DirectorioSheet.gs` (9), `26_Torneos_Core.gs` (7), `38_Web_Endpoints.gs` (7), `44_BotWhatsApp.gs` (7), `05_Backup_CSV.gs` (6).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Directorio`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Directorio`.
