# Hoja `Grupo_Verificado`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Grupo_Verificado` |
| Clave en el código | `CFG.SHEETS.GRUPO_VERIFICADO` |
| Columnas | 4 |
| Columnas con nota | 2 |
| La crea | `_setupGrupoVerificado` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupGrupoVerificado()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 4 columnas): `Tag`, `Nombre`, `Fecha_Registro`, `Registrado_Por`.
- **Notas de columna** (en los encabezados): 2 de 4 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.GRUPO_VERIFICADO`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (2), `26_Torneos_Core.gs` (2).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Grupo_Verificado`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Grupo_Verificado`.
