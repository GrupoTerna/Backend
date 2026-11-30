# Hoja `Calendario_2`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Calendario_2` |
| Clave en el código | `CFG.SHEETS.CALENDARIO2` |
| Columnas | 6 |
| Columnas con nota | 0 |
| La crea | `_setupCalendario2` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupCalendario2()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 6 columnas): `N°`, `Fecha`, `Temporada`, `Semana`, `Día`, `Nota`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CALENDARIO2`; entre paréntesis, cuántas): `47_Migraciones.gs` (5), `05_Backup_CSV.gs` (4), `02_Setup_Hojas.gs` (2), `22_ControlCalendario.gs` (2).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Calendario_2`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Calendario_2`.
