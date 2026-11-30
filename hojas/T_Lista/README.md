# Hoja `T_Lista`

> **Generado, no se edita a mano.** Se regenera con `node "Consolidados de cambios/generar_hojas.js"` (desde la raíz de `Backend`). Última generación: 30-nov-2026 (Lima). Índice de todas las hojas: [`Hojas.md`](../../Hojas.md).

| Dato | Valor |
|---|---|
| Nombre en el spreadsheet | `T_Lista` |
| Clave en el código | `CFG.SHEETS.T_LISTA` |
| Columnas | 44 |
| Columnas con nota | 1 |
| La crea | `_setupTLista` en [`02_Setup_Hojas.gs`](../../Base/src/02_Setup_Hojas.gs) |
| Respaldo CSV en el repo | no hay copia en `Datos descargados/CSV/Hojas/` |

## Estructura

- **La crea:** `_setupTLista()` (`02_Setup_Hojas.gs`).
- **Estructura:** encabezados en las filas 1 a 2 (44 columnas), con los grupos «Planificación, registro y modificación de torneos» (27 columnas), «Min_T» (4 columnas), «Ataques» (4 columnas), «Otros requisitos» (9 columnas). **Columnas** (fila 2): `N°`, `Temporada`, `Fecha`, `Hora`, `ID`, `Creación`, `Semanas`, `Tag_Tor`, `Tag_Tor_2`, `Nombre_Org`, `Nom_Multi_Org`, `Tag_org`, `Clan`, `ClanTag`, `Organizador_Fuente`, `Nombre`, `Tipo`, `Contraseña`, `Nivel_tope`, `Participantes`, `Capacidad`, `Modo_ID`, `Modo`, `Preparación`, `Duración`, `Premios`, `Estado`, `C1`, `C2`, `C3`, `C4`, `C1`, `C2`, `C3`, `C4`, `Barcos`, `Miembro activo`, `Reacción`, `WhatsApp`, `Descripción`, `Comentario`, `Link_app`, `Link_json`, `Link_json_2`. Los grupos con subencabezados repiten `C1` a `C4` (una por cada categoría).
- **Notas de columna** (en los encabezados): 1 de 44 columnas.
- **Archivos que la usan** (menciones de `CFG.SHEETS.T_LISTA`; entre paréntesis, cuántas): `26_Torneos_Core.gs` (23), `37_Web_API.gs` (6), `05_Backup_CSV.gs` (4), `47_Migraciones.gs` (4), `02_Setup_Hojas.gs` (3), `28_Torneos_Docs.gs` (2).

## Dónde está el detalle

- Cómo funciona esta hoja y por qué se decidió así: [`Contexto_Base_Web.md`](../../Contexto_Base_Web.md); busca `T_Lista`. Los bloques `§02B…` que cita su `_setup…` se resuelven con el «Mapa de bloques por .gs».
- Las demás hojas y cómo se leyeron las columnas: [`Hojas.md`](../../Hojas.md).
- Si hay algo pendiente que la nombre: `Pendientes.md`; busca `T_Lista`.
