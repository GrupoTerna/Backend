# Hoja `Calendario`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Calendario` |
| Clave en el código | `CFG.SHEETS.CALENDARIO` |
| Columnas | — |
| Columnas con nota | 0 |
| La crea | `_setupCalendario` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupCalendario()` (`02_Setup_Hojas.gs`).
- **Estructura:** cuadrícula de calendario sin fila de encabezados; el título «Calendario de temporada» va combinado en `B2:J2`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CALENDARIO`; entre paréntesis, cuántas): `04_Formato_Comun.gs` (5), `22_ControlCalendario.gs` (3), `02_Setup_Hojas.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Calendario`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Calendario`.
