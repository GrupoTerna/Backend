# Hoja `Nuevos`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Nuevos` |
| Clave en el código | `CFG.SHEETS.NUEVOS` |
| Columnas | 11 fijas + grid |
| Columnas con nota | 11 |
| La crea | `_restaurarNuevosSiNoExiste` en [`14_Nuevos_RoyaleAPI.gs`](../../Base/src/14_Nuevos_RoyaleAPI.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_restaurarNuevosSiNoExiste()` (`14_Nuevos_RoyaleAPI.gs`); no la crea `setupAllSheets()`.
- **Estructura:** título en las filas 1 y 2; las fechas de cada bloque en la fila 2, los encabezados en la fila 3 y los datos desde la fila 4. **11 columnas fijas** (nombres de las constantes de `NC`, en ese orden): `NUM`, `TAG`, `NOMBRE`, `NOM_MULTI`, `NIVEL`, `COPAS`, `V_GUERRA`, `INACTIVIDAD`, `CELULAR`, `ROYALE_API`, `CLAN`. Después, el bloque «Semana actual» (12 columnas: Ataques, Puntaje y Barcos por J, V, S y D) desde la columna 12, y hasta 5 bloques de fecha de 4 columnas (Clan, Ataques, Fame, Barcos) desde la columna 24.
- **Notas de columna:** 11 definidas en `_definicionNotasColumnas_()`.
- **Archivos que la usan** (menciones de `CFG.SHEETS.NUEVOS`): `14_Nuevos_RoyaleAPI.gs` (14), `04_Formato_Comun.gs` (3), `02_Setup_Hojas.gs` (2), `17_GuerraSheet.gs` (1), `19_CorreccionRiverRace.gs` (1), `37_Web_API.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Nuevos`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Nuevos`.
