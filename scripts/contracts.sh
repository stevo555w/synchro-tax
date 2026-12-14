#!/usr/bin/env bash
# scripts/contracts.sh — Synchronise la spec OpenAPI + les types TS en une
# seule commande.
#
# Fusionne :
#   - scripts/generate-openapi.sh  (fetch /docs-json depuis l'API)
#   - scripts/update-contracts.sh  (openapi-typescript → api.ts)
#
# Usage :
#   bash scripts/contracts.sh              # fetch + génération
#   bash scripts/contracts.sh --no-fetch   # génération depuis spec existant
#
# Prérequis :
#   - API en écoute sur $API_PUBLIC_URL (défaut http://localhost:3001)
#     → disponible SEULEMENT en dev/test (Swagger désactivé en prod)
#   - En mode --no-fetch : packages/contracts/openapi.json doit exister
#
# Aligné sur :
#   - main.ts → `SwaggerModule.setup('docs', …)` en `nodeEnv !== 'production'`
#   - endpoint JSON : GET /docs-json
#   - sortie TS    : packages/contracts/src/api.ts
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# ── Config ────────────────────────────────────────────────────────────────
[ -f .env ] && { set -a; . .env; set +a; }
URL="${API_PUBLIC_URL:-http://localhost:3001}"
CONTRACTS_DIR="packages/contracts"
RES_TS="$CONTRACTS_DIR/src/resources.ts"
SPEC="packages/contracts/openapi.json"
TYPES="packages/contracts/src/api.ts"
MODE="${1:-fetch}"

# ── Étape 1/2 — Récupération de la spec (sauf --no-fetch) ─────────────────
if [ "$MODE" != "--no-fetch" ]; then
  echo "[contracts] 1/2 · Fetch OpenAPI depuis $URL/docs-json..."

  mkdir -p "$(dirname "$SPEC")"
  TMP="$(mktemp "${SPEC}.XXXXXX")"
  trap 'rm -f "$TMP"' EXIT   # nettoyage même en cas d'erreur

  for i in $(seq 1 30); do
    if curl -sf "$URL/docs-json" -o "$TMP"; then
      mv "$TMP" "$SPEC"
      echo "  ✓ Spec → $SPEC ($(wc -c < "$SPEC") octets)"
      break
    fi
    if [ "$i" -eq 30 ]; then
      echo "  ✗ API non joignable sur $URL/docs-json après 30 s." >&2
      echo "    → Lancez 'pnpm dev' d'abord, ou utilisez --no-fetch." >&2
      echo "    → Si NODE_ENV=production, Swagger n'est pas exposé (attendu)." >&2
      exit 1
    fi
    sleep 1
  done
else
  echo "[contracts] 1/2 · Skip fetch (--no-fetch)"
  if [ ! -f "$SPEC" ]; then
    echo "  ✗ $SPEC introuvable — lancez sans --no-fetch pour le créer." >&2
    exit 1
  fi
  echo "  ✓ Spec existante : $SPEC ($(wc -c < "$SPEC") octets)"
fi

# ── Étape 2/2 — Génération des types TypeScript ───────────────────────────
echo "[contracts] 2/2 · Génération des types TypeScript..."
mkdir -p "$(dirname "$TYPES")"

if pnpm exec openapi-typescript --help > /dev/null 2>&1; then
  pnpm exec openapi-typescript "$SPEC" -o "$TYPES"
else
  echo "  ⚠ openapi-typescript absent localement — fallback pnpm dlx (lent)"
  pnpm dlx openapi-typescript "$SPEC" -o "$TYPES"
fi

echo "[contracts] 3/3 · Génération du barrel ressources (resources.ts + JSDoc)..."
pnpm exec tsx "$CONTRACTS_DIR/scripts/generate.ts"
echo "  ✓ Barrel → $RES_TS"

echo "  ✓ Types → $TYPES ($(wc -l < "$TYPES") lignes)"

# ── Résumé ────────────────────────────────────────────────────────────────
echo "[contracts] ✓ Terminé — $SPEC + $TYPES synchronisés"