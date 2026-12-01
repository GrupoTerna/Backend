# Guía para colíderes nuevos

> Escrita el 1-dic-2026 (Lima) a pedido de la usuaria (`§PF598` puntos 3 y 4). Cada dato sale del código del repo, no de memoria; al final de cada tema dice de qué archivo. **Esta guía no lleva ni correos ni claves**: esos datos los da un administrador.

## 1. Iniciar sesión en la web

- **Usuario:** tu **número de celular sin el prefijo del país** (por ejemplo, sin el 51).
- **Clave:** **la da un administrador**. Pídesela a uno; no se puede crear sola.
- Solo las personas con usuario en la hoja `Administradores` pueden entrar.
- La sesión dura **6 horas**; pasado ese tiempo hay que volver a iniciar sesión. Si inicias sesión en otro aparato, la sesión anterior puede cerrarse.
- Si pones mal la clave, el mensaje dice «Celular o clave incorrectos». No dice cuál de los dos falló.
- Código: `_webAuthLogin()` en `Base/src/37_Web_API.gs`.

## 2. Contactos del teléfono

### Cómo se obtienen

Un administrador te indicará **un correo comunitario y su clave**. Con esa cuenta se sincronizan en el teléfono los contactos de los **4 clanes**. Úsala solo para eso y no la compartas fuera del clan.

Los contactos salen de la hoja `Directorio`: solo entran las cuentas con estado **Activo**, de uno de los 4 clanes y **con celular**. Una cuenta sin celular no aparece como contacto.

### Cómo se lee el nombre de un contacto

El nombre tiene esta forma: **`Jugador (C-1,3)`**.

- **Un contacto por teléfono, no por cuenta.** Si una persona juega con varias cuentas y todas tienen el mismo celular, es **un solo contacto**.
- **Nombres raros o largos.** El nombre sale de la columna `Jugador` del Directorio. Si la cuenta tiene un `Nom_Multi` (el nombre con el que se conoce a la persona), se muestra como `Nom_Multi (nombres de las cuentas)`. Si la persona tiene varias cuentas con el mismo celular, aparecen los nombres de todas sus cuentas juntos. Si los nombres de un mismo teléfono son distintos entre sí, el contacto los une con ` / `.
- **El sufijo `C-n` dice en qué clan está la persona.** Si tiene cuentas en dos clanes, salen los dos números separados por coma, de menor a mayor (por ejemplo `C-1,4`).

| Código | Clan | Tag |
|---|---|---|
| `C-1` | Grupo乂Terna™ | `#GCRG8L00` |
| `C-2` | GrupoXTerna™2 | `#GYCU9YRG` |
| `C-3` | GrupoXTerna™3 | `#GQQPPJGR` |
| `C-4` | Mini乂Ternas™ | `#GG99LCJY` |

Los códigos 1 a 4 son fijos y no cambian. Si alguna vez hay un clan nuevo, recibe el siguiente número libre y lo conserva.

- **Lo que verás dentro del contacto:** en las notas, `[CLASH ROYALE DATA]`, el teléfono, los **Tags** de sus cuentas, el clan y el rango. Esa marca sirve para que la sincronización reconozca sus propios contactos: **no la borres ni edites a mano**, porque la próxima sincronización lo reescribe.
- **Etiqueta por clan:** cada contacto queda en la etiqueta del clan de su primera cuenta.
- **No agregues contactos de Clash Royale a mano** con esa marca: la sincronización borra los que ya no figuran como activos.
- Código: `_generarJsonContactos()` (`Base/src/38_Web_Endpoints.gs`), `SincronizarContactosNube()` (`Base/src/16_ContactsSync.gs`), `Contactos_Secundario/src/Código.gs` y `_calcJugador()` (`Base/src/11_DirectorioSheet.gs`).

## 3. Mensajes de guerra

Los mensajes se generan en la hoja `Mensajes` y se copian desde allí o desde `guerra.html`. Cada día de guerra se pide **4 ataques por cuenta**.

### Qué tipos hay

| Mensaje | Para qué sirve |
|---|---|
| **Mensaje de Guerra (Particular)** | Uno por clan, para su grupo de WhatsApp. Con el resumen de cupos y quiénes faltan. |
| **Mensaje de Guerra (Chat General)** | Un resumen de los 4 clanes juntos. |
| **Guerra en el juego** | Una fila por clan, en texto plano y sin emojis, para pegar en el **chat del clan dentro del juego**: solo nombre y ataques pendientes. |
| **Cuentas fuera del clan** | Cuentas que atacaron hoy pero ya no figuran como activas del clan. |

Un clan que **ya cruzó la meta** no recibe pedidos de ataque ese día: no tiene mensaje «Guerra en el juego» y sus jugadores no cuentan como pendientes. La meta no se cruza antes del sábado, así que el único día que puede salir sin pedir ataques es el **domingo**.

### Cómo se lee el resumen del inicio

- **🔒 Reservadas:** cuentas que ya hicieron al menos un ataque hoy en ese clan. Cada clan admite 50 cuentas.
  - **✅ Con ataques completos:** ya hicieron los 4.
  - **⏳ Con ataques pendientes:** hicieron de 1 a 3 y les faltan. Se dice cuántas están activas y cuántas **fuera del clan**.
- **➕ Cupos libres:** 50 menos las reservadas. Entre ellos:
  - **Reemplazables:** cuentas activas del clan que todavía no atacaron hoy; su lugar puede cubrirse.
  - **Extras:** los cupos libres que sobran después de los reemplazables.
- Los datos de ataques salen de la **API del juego**; la hoja `Guerra` solo se usa si la API no lista a la cuenta.
- La última línea del mensaje cambia de urgencia según la **hora de Lima**; pasada la medianoche avisa que ya pasó la hora permitida.
- Código: `generarTodosMensajes()` y `_textoResumenCuposGuerra_()` en `Base/src/30_Mensajes.gs`. Detalle en `Contexto_Base_Web.md` (`§PF458`, `§PF462`, `§PF558`, `§PF588`, `§PF589`, `§PF594`, `§PF595`).

## 4. Qué hacer si algo no cuadra

- Una persona no aparece en los contactos: mira si su cuenta está **Activa** y **tiene celular** en el Directorio.
- Un clan no tiene mensaje «Guerra en el juego»: puede que ya haya cruzado la meta o que no tenga pendientes.
- Cualquier otra duda del sistema: empieza por `Contexto_Base_Web.md` y pregunta a un administrador.
