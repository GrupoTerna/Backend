# Hoja `Extra`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Extra` |
| Clave en el código | `CFG.SHEETS.EXTRA` |
| Columnas | 23 |
| Columnas con nota | 0 |
| La crea | `_setupExtra` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupExtra()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 23 columnas): `Temporada`, `Semana`, `Día`, `Ref`, `Primer lunes`, `# Sem`, `Mostrar_T`, `Mostrar_S`, `Mostrar_D`, `Trofeos`, `Liga`, `Rangos`, `Alerta`, `Categoría`, `Subcategoría`, `Vigente`, `Visibilidad`, `Tipo`, `Edición`, `Torneo_Vigente_ID`, `Sorteo_Vigente_ID`, `Ascenso_Vigente_ID`, `Descenso_Vigente_ID`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.EXTRA`; entre paréntesis, cuántas): `18_CorreccionGuerra.gs` (6), `26_Torneos_Core.gs` (4), `05_Backup_CSV.gs` (3), `02_Setup_Hojas.gs` (2), `22_ControlCalendario.gs` (2), `37_Web_API.gs` (2).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Extra`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Extra`.
