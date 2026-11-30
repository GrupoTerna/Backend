# Hoja `Control`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Control` |
| Clave en el código | `CFG.SHEETS.CONTROL` |
| Columnas | 123 |
| Columnas con nota | 123 |
| La crea | `_setupControl` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupControl()` (`02_Setup_Hojas.gs`).
- **Estructura:** encabezados en la fila 3 (123 columnas). **16 fijas:** `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Clan`, `Rango`, `Iniciales`, `Celular`, `Nivel`, `Copas`, `V_Guerra`, `Permiso`, `Días inactivo`, `Alerta`, `Ataques pendientes`, `Ascenso`. Después, un grid por métrica (Ataques + Total/%; Puntaje + Prom/%; Puntaje acumulado; Barcos + Total), cada una con los días J, V, S y D de cinco semanas (`Tₛ1` a `Tₛ5`); y al final `Clan_Tag` y `Estado`.
- **Notas de columna** (en los encabezados): 123 de 123 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.CONTROL`; entre paréntesis, cuántas): `02_Setup_Hojas.gs` (7), `00_Main.gs` (4), `04_Formato_Comun.gs` (4), `47_Migraciones.gs` (3), `22_ControlCalendario.gs` (2), `10_ClanSheet.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Control`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Control`.
