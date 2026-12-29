#!/usr/bin/env bash
# Escribe el resultado en el resumen de la ejecución. Falla si alguna prueba se ha omitido: omitida no es aprobada.
set -euo pipefail
dato() { grep -E "^ℹ $1 [0-9]+$" "$2" 2>/dev/null | tail -1 | grep -oE '[0-9]+$' || true; }
bien=$(dato pass "$2"); mal=$(dato fail "$2"); omitidas=$(dato skipped "$2"); destino="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
{
  echo "### $1"
  if [ -z "$bien" ]; then echo "❌ Las pruebas no han llegado a terminar."
  elif [ "$mal" != 0 ]; then echo "❌ $mal fallos, $bien aprobadas, $omitidas omitidas"; echo '```'; grep -E '^\s*✖' "$2" | sort -u; echo '```'
  elif [ "$omitidas" != 0 ]; then echo "❌ $omitidas omitidas sin ejecutar ($bien aprobadas)"; echo '```'; grep -E '^\s*﹣' "$2" | sort -u; echo '```'
  else echo "✅ $bien aprobadas, 0 fallos, 0 omitidas"; fi
} >> "$destino"
[ -n "$bien" ] && [ "$mal" = 0 ] && [ "$omitidas" = 0 ]
