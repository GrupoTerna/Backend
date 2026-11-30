# Hoja `Players`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Players` |
| Clave en el código | `CFG.SHEETS.PLAYERS` |
| Columnas | 31 |
| Columnas con nota | 0 |
| La crea | `_setupPlayers` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupPlayers()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 31 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `Clan`, `ClanTag`, `Rango`, `Antigüedad`, `Nivel`, `Nivel2`, `Copas`, `Copas_max`, `Arena`, `V_Guerra`, `Victorias`, `Derrotas`, `Batallas`, `Racha`, `Camino de leyendas_Liga`, `Camino de leyendas_Trofeos`, `Camino de leyendas_Rango`, `Victorias de tres coronas`, `Max_victorias_desafíos`, `Torneos`, `Emotes`, `Banners`, `Cartas_desafíos`, `Cartas_torneos`, `Donaciones_r`, `Donaciones_d`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.PLAYERS`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (2), `11_DirectorioSheet.gs` (2), `09_API_ClashRoyale.gs` (1), `12_Players_Links.gs` (1), `37_Web_API.gs` (1), `38_Web_Endpoints.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Players`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Players`.
