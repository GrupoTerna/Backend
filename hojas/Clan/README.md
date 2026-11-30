# Hoja `Clan`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Clan` |
| Clave en el código | `CFG.SHEETS.CLAN` |
| Columnas | 24 |
| Columnas con nota | 0 |
| La crea | `_setupClan` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupClan()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 24 columnas): `Orden`, `ClanTag`, `Nombre`, `Líder`, `Miembros`, `Trofeos`, `Liga`, `Requerimiento`, `Copas`, `Donaciones`, `Tipo`, `País`, `Descripción`, `Badge_Id`, `RoyaleApi`, `Analytics`, `CSV`, `CWStats`, `App`, `Render (clans)`, `Render (members)`, `Render (riverrace)`, `Render (players)`, `Condición`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CLAN`; entre paréntesis, cuántas): `05_Backup_CSV.gs` (9), `10_ClanSheet.gs` (3), `24_Historial_Ascensos.gs` (3), `02_Setup_Hojas.gs` (2), `30_Mensajes.gs` (2), `37_Web_API.gs` (2).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Clan`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Clan`.
