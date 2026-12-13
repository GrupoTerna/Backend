# Guía de recuperación del sistema

Qué hacer si se pierde la hoja de cálculo, el proyecto de Apps Script o las propiedades del script. Armada el 12-dic-2026 leyendo el código. **El recorrido completo no se ha ensayado**: antes de usarla en el sistema real, lee cada paso.

## Qué no está en GitHub

| Qué | Dónde vive | Si se pierde |
|---|---|---|
| Datos (CSV y JSON de respaldo) | Carpetas de Drive (IDs `DRIVE_FOLDER_ID_*` en `01_Config_Global.gs`) | No se reconstruyen desde el código |
| Propiedades del script | Configuración del proyecto ▸ Propiedades del script | Hay que crearlas a mano |
| Activadores | Proyecto `Base` | Se vuelven a instalar (paso 5) |
| URL del Web App | Implementación de Apps Script | Hay que actualizarla en `Web` y Tampermonkey (paso 6) |

Guarda una copia de las propiedades en un gestor de contraseñas. **Nunca en un repositorio.**

## Propiedades del script

- Obligatorias: `WEB_MEMBER_TOKEN`, `CONTACTOS_TOKEN`, `DASHBOARD_TOKEN`, `CORRECCION_GUERRA_TOKEN`, `HISTORIAL_GUERRA_TOKEN`, `NUEVOS_ROYALEAPI_TOKEN`, `VERIFICAR_RIVERRACE_TOKEN`, `CLAVE_ADMIN_PEPPER`.
- Publicación de datos en la web: `GITHUB_TOKEN`, `GITHUB_REPO` y, si se usaba, `GITHUB_RAMA_DATOS`.
- Bot de WhatsApp: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_WEBHOOK_SECRET`.
- `HOJA_ACTIVA_ID`: ID de la hoja, se usa cuando no hay hoja activa.

`guardarTokensEnScriptProperties()` (proyecto **Base**, `01_Config_Global.gs`) no crea valores: solo dice cuáles de las obligatorias faltan.

## Pasos

1. **Antes de tocar nada**, haz una copia de la hoja y de la carpeta CSV en Drive. Primero revisa el historial de versiones de la hoja: restaurar una versión suele bastar.
2. **Código:** con el proyecto `Generador`, corre `subirBaseDesdeGithub()` (archivo `01_Principal.gs`). El proyecto `Base` debe estar vinculado a la hoja.
3. **Propiedades:** crea las de la lista anterior.
4. **Datos:** corre `runAll()` (proyecto **Base**, `00_Main.gs`). Trabaja por tandas y se continúa solo hasta que el registro diga `Sistema Clanes FIN`. `demolerTodoElSpreadsheet()` (mismo archivo) **borra la hoja**: úsala solo si quieres reconstruirla desde cero y ya hiciste el paso 1.
5. **Activadores:** corre `activarTodosLosActivadores()` (proyecto **Base**, `08_Activadores.gs`). El torneo en vivo no se instala con esta función.
6. **Web App:** implementa una versión nueva (ejecutar como tú, acceso para cualquiera). Si cambió la URL, actualízala en `assets/js/core/config.js` y `sorteo.html` (repo `Web`) y en Tampermonkey.
7. **Comprobar:** entra como administrador, abre Directorio, Guerra y Torneos, y revisa el registro.

## Si cambió `CLAVE_ADMIN_PEPPER`

Los `Clave_Hash` guardados dejan de coincidir. `sincronizarAdministradores()` (`11_DirectorioSheet.gs`) borra los que no correspondan a la `Clave` de la hoja, y el siguiente ingreso correcto los vuelve a crear. Esto solo funciona en las filas que conserven la `Clave`.
