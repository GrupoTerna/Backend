# Hoja `Alertas_HistorialGuerra`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Alertas_HistorialGuerra` |
| Clave en el código | `CFG.SHEETS.ALERTAS_HISTORIAL_GUERRA` |
| Columnas | 20 |
| Columnas con nota | 0 |
| La crea | `_setupAlertasHistorialGuerra` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupAlertasHistorialGuerra()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 20 columnas): `Tag`, `Nombre`, `TemporadaInterna`, `TemporadaRoyaleAPI`, `Semana`, `Clan`, `FuenteNueva`, `Ataques_RiverRace`, `Ataques_Nuevo`, `Fame_RiverRace`, `Fame_Nuevo`, `Barcos_RiverRace`, `Barcos_Nuevo`, `FechaDetectado`, `Estado`, `ValorCorrecto_Ataques`, `ValorCorrecto_Fame`, `ValorCorrecto_Barcos`, `Notas`, `Clan_Tag`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.ALERTAS_HISTORIAL_GUERRA`; entre paréntesis, cuántas): `05_Backup_CSV.gs` (3), `20_HistorialGuerraJugador.gs` (3), `02_Setup_Hojas.gs` (2), `10_ClanSheet.gs` (1), `47_Migraciones.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Alertas_HistorialGuerra`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Alertas_HistorialGuerra`.
