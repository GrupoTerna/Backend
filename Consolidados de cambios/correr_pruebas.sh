#!/usr/bin/env bash
# Corre todas las pruebas prueba*.js desde la raíz del repo y termina con código 1 si alguna falla.
# Uso: bash "Consolidados de cambios/correr_pruebas.sh"   (prueba_tampermonkey_lecturas necesita jsdom: npm i --no-save jsdom)
cd "$(dirname "$0")/.." || exit 1
total=0; fallas=0
for f in "Consolidados de cambios"/prueba*.js; do
  total=$((total + 1))
  if ! salida=$(node "$f" 2>&1); then fallas=$((fallas + 1)); printf 'FALLA %s\n%s\n' "$f" "$(printf '%s\n' "$salida" | grep -v '^    at ' | tail -n 8)"; fi
done
echo "Pruebas: $total · con falla: $fallas"
[ "$fallas" -eq 0 ]
