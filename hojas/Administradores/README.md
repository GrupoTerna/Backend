# Hoja `Administradores`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `Administradores` |
| Clave en el código | `CFG.SHEETS.ADMINISTRADORES` |
| Columnas | 24 |
| Columnas con nota | 0 |
| La crea | `_setupAdministradores` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupAdministradores()` (`02_Setup_Hojas.gs`).
- **Encabezados** (fila 1, 24 columnas): `N°`, `Tag`, `Nombre`, `Nom_Multi`, `Préstamo`, `Clan`, `ClanTag`, `Rango`, `Líder`, `Prefijo`, `Celular`, `WSP(G)`, `Estado`, `Admin`, `Vetado`, `Razón`, `Vigencia`, `Inactividad(d)`, `Alerta`, `Cat_disp`, `Funciones`, `Clanes_Admin`, `Clave`, `Clave_Hash`.
- **Notas de columna** (en los encabezados): ninguna.
- **Archivos que la usan** (menciones de `CFG.SHEETS.ADMINISTRADORES`; entre paréntesis, cuántas): `37_Web_API.gs` (5), `11_DirectorioSheet.gs` (3), `02_Setup_Hojas.gs` (2), `00_Main.gs` (1), `04_Formato_Comun.gs` (1), `05_Backup_CSV.gs` (1).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `Administradores`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `Administradores`.
