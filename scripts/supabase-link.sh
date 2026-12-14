#!/usr/bin/env bash
# scripts/supabase-link.sh — Lien local ↔ projet Supabase distant.
# Usage : bash scripts/supabase-link.sh
# Prérequis : SUPABASE_PROJECT_REF dans .env ou database/.env
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

command -v supabase >/dev/null \
  || { echo "✗ supabase CLI manquant" >&2; exit 1; }

REF="${SUPABASE_PROJECT_REF:-}"
if [ -z "$REF" ] && [ -f database/.env ]; then
  set -a; . database/.env; set +a
  REF="${SUPABASE_PROJECT_REF:-}"
fi
[ -n "$REF" ] || { echo "✗ SUPABASE_PROJECT_REF manquant dans .env" >&2; exit 1; }

echo "[supabase] export des migrations vers infrastructure/supabase..."
if [ -x database/scripts/export_supabase.sh ]; then
  bash database/scripts/export_supabase.sh
fi

cd infrastructure/supabase

echo "[supabase] lien vers le projet $REF..."
supabase link --project-ref "$REF"



echo "[supabase] push des migrations..."
supabase db push --remote --include-all

cat <<EOF

✓ Supabase synchronisé.

Rappels manuels (dashboard Supabase) :
  1. Database → Roles → créer :
       CREATE ROLE guc_api LOGIN PASSWORD '<motdepasse>' IN ROLE guc_app;
  2. Settings → API → désactiver "Data API" (seule l'API NestJS doit y accéder)
  3. Storage → vérifier/créer le bucket privé "guc-documents".
     La migration provisionne "guc-organization-assets" en bucket public.
  4. Mettre à jour DATABASE_URL dans .env (utilisateur = guc_api)
EOF