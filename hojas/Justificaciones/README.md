# Hoja `Justificaciones`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 8-dic-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Justificaciones` |
| Clave en el código | `CFG.SHEETS.JUSTIFICACIONES` |
| Columnas | 14 |
| Columnas con nota | 14 |
| La crea | `_setupJustificaciones` en [`62_Justificaciones.gs`](../../Base/src/62_Justificaciones.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupJustificaciones()` (`62_Justificaciones.gs`).
- **Encabezados** (fila 1, 14 columnas): `Tipo`, `Tag`, `Nombre`, `Clan`, `Clan_Tag`, `Temporada`, `Semana`, `Día`, `Fecha`, `Ataques`, `Decisión`, `Motivo`, `Decidido_Por`, `Fecha_Decisión`.
- **Notas de columna** (en los encabezados): 14 de 14 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.JUSTIFICACIONES`; entre paréntesis, cuántas): `62_Justificaciones.gs` (4), `00_Main.gs` (1), `05_Backup_CSV.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Justificaciones`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Justificaciones`.
