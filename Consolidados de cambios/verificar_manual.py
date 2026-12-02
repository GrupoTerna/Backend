#!/usr/bin/env python3
"""Verifica que el manual de la web en PDF (§PF607) siga al día con los permisos y las páginas.
Desde la raíz del repo Backend:
    python3 -I "Consolidados de cambios/verificar_manual.py" [--web RUTA_DEL_REPO_WEB]

ERRORES (código de salida 1):
  1. Un `id` de WEB_FUNCIONES_ADMIN (Base/src/37_Web_API.gs) sin sección en _webManualSecciones().
     Sin sección propia el PDF solo mostraría la descripción del catálogo, sin pasos.
  2. Una sección de _webManualSecciones() con `permiso` que no existe en el catálogo (error de escritura).
  3. Una página `.html` del repo Web que no se nombra en el manual (sección «Cómo se usa la web»).
     Se exceptúan 404.html y permisos.html (el panel de permisos es de un solo celular, PANEL_PERMISOS_CELULAR).
El punto 3 se omite, con aviso, si no se encuentra el repo Web (por defecto, la carpeta hermana `../Web`).
Los textos de ejemplo del manual no deben traer datos reales: se vigila que no aparezca un celular de 9 dígitos.
"""
import os, re, sys

RAIZ = os.getcwd()
GS = os.path.join(RAIZ, 'Base', 'src', '37_Web_API.gs')
if not os.path.exists(GS):
    print('Corre este script desde la raíz del repo Backend.'); sys.exit(2)

EXCEPTO_PAGINAS = {'404.html', 'permisos.html'}

web = None
if '--web' in sys.argv:
    web = sys.argv[sys.argv.index('--web') + 1]
else:
    cand = os.path.join(os.path.dirname(RAIZ), 'Web')
    if os.path.isdir(cand):
        web = cand

src = open(GS, encoding='utf-8').read()
errores, avisos = [], []


def cuerpo(nombre_funcion, texto):
    i = texto.find('function ' + nombre_funcion)
    if i < 0:
        return None
    j = texto.find('\n}\n', i)
    return texto[i:j] if j > 0 else texto[i:]


def valor(literal, nombre, constantes):
    """Resuelve `'texto'` o una constante WEB_FUNCION_* a su texto."""
    if literal is not None:
        return literal
    return constantes.get(nombre)


constantes = dict(re.findall(r"var (WEB_FUNCION_\w+)\s*=\s*'([^']*)'", src))

m = re.search(r'var WEB_FUNCIONES_ADMIN\s*=\s*\[(.*?)\n\s*\];', src, re.S)
if not m:
    print('No se encontró WEB_FUNCIONES_ADMIN en 37_Web_API.gs.'); sys.exit(2)
catalogo = []
for lit, nom in re.findall(r"\bid:\s*(?:'([^']*)'|(\w+))", m.group(1)):
    v = valor(lit or None, nom, constantes)
    if v is None:
        errores.append(f'No se pudo resolver el id «{nom}» de WEB_FUNCIONES_ADMIN (constante sin definir).')
    else:
        catalogo.append(v)

sec = cuerpo('_webManualSecciones', src)
if sec is None:
    print('No se encontró _webManualSecciones() en 37_Web_API.gs.'); sys.exit(2)
con_seccion = set()
for lit, nom in re.findall(r"\bpermiso:\s*(?:'([^']*)'|(\w+))", sec):
    if not lit and not nom:
        continue
    v = valor(lit or None, nom, constantes)
    if v is None:
        errores.append(f'Una sección del manual usa la constante «{nom}», que no está definida.')
    elif v != '':
        con_seccion.add(v)

for fid in catalogo:
    if fid not in con_seccion:
        errores.append(f'La función «{fid}» de WEB_FUNCIONES_ADMIN no tiene sección en _webManualSecciones() (agrega una con `permiso: \'{fid}\'`).')
for fid in sorted(con_seccion - set(catalogo)):
    errores.append(f'Una sección del manual pide el permiso «{fid}», que no está en WEB_FUNCIONES_ADMIN (¿error de escritura?).')

# Datos de ejemplo: nunca un celular real.
for tel in sorted(set(re.findall(r'(?<!\d)9\d{8}(?!\d)', sec))):
    if tel != '987654321':
        errores.append(f'El manual trae un número de 9 dígitos ({tel}) que no es el de ejemplo 987654321: no se escriben celulares reales (repo público).')

if web:
    paginas = sorted(f for f in os.listdir(web) if f.endswith('.html') and f not in EXCEPTO_PAGINAS)
    for p in paginas:
        if p not in sec:
            errores.append(f'La página «{p}» de Web no aparece en el manual (sección «Cómo se usa la web» de _webManualSecciones()).')
else:
    avisos.append('No se encontró el repo Web (usa --web RUTA): se omitió la comprobación de páginas.')

for a in avisos:
    print('AVISO:', a)
if errores:
    for e in errores:
        print('ERROR:', e)
    print(f'\n{len(errores)} error(es). Actualiza _webManualSecciones() en Base/src/37_Web_API.gs.')
    sys.exit(1)
print(f'OK: {len(catalogo)} función(es) del catálogo con sección' + (f' y {len(paginas)} página(s) de Web nombradas en el manual.' if web else '.'))
