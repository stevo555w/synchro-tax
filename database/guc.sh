#!/usr/bin/env bash
# database/guc.sh — point d'entrée unique du projet base de données GUC.
# Usage : ./guc.sh <commande>
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Chargement automatique de .env si présent
if [ -f "$ROOT/.env" ]; then
  set -a; . "$ROOT/.env"; set +a
fi
: "${DATABASE_URL:?DATABASE_URL absent — renseigne database/.env}"

cmd_help() {
cat <<EOF
GUC — centralisateur de commandes de la base de données
$ROOT   (base : ${DATABASE_URL##*/})

  ── Base de données ──────────────────────────────────────────────────
  up                 Applique toutes les migrations ordonnées
  down               Rejoue les retours arrière dans l'ordre inverse
  seed               Charge uniquement le référentiel (pays, devises…)
  seed:dev           Charge en plus le jeu de démonstration (Amina & Nguemo)
  test               Lance les 12 suites d'assertions SQL
  test:concurrency   Teste la numérotation et les factures simultanées
  verify             Vérifie que les retours arrière restaurent l'état exact
  reset              reset_local.sh + up + seed
  reset:dev          reset_local.sh + up + seed --dev

  ── Génération de ressources ─────────────────────────────────────────
  refresh            Reconstruit le schéma, régénère docs/comments/downs,
                     vérifie les rollbacks, puis restaure la base et lance les tests
  docs               Régénère docs/04-dictionnaire + 15 diagrammes Mermaid
  comments           Régénère migrations/0022_comments_complete.sql
  down:gen           Régénère migrations/down/0001→0022
  annotate           Insère les COMMENTs dans les migrations (idempotent)

  ── Export ───────────────────────────────────────────────────────────
  export:supabase    Exporte migrations + seed vers le projet CLI infrastructure/supabase
  zip                Crée /home/claude/guc-database-complet.zip (à télécharger)
  help               Affiche cette aide
EOF
}

cmd_zip() {
  local out="/home/claude/guc-database-complet.zip"
  rm -f "$out"
  ( cd "$ROOT/.." && zip -rq "$out" . -x "*/node_modules/*" "*/.git/*" )
  echo "archive créée : $out ($(du -h "$out" | cut -f1))"
}

case "${1:-help}" in
  up)               "$ROOT/scripts/db.sh" up ;;
  down)             "$ROOT/scripts/db.sh" down ;;
  seed)             "$ROOT/scripts/db.sh" seed ;;
  seed:dev)         "$ROOT/scripts/db.sh" seed --dev ;;
  test)             "$ROOT/scripts/db.sh" test ;;
  test:concurrency) "$ROOT/scripts/db.sh" test-concurrency ;;
  verify)           "$ROOT/scripts/verify_rollbacks.sh" ;;
  reset)            "$ROOT/scripts/reset_local.sh" && "$ROOT/scripts/db.sh" up && "$ROOT/scripts/db.sh" seed ;;
  reset:dev)        "$ROOT/scripts/reset_local.sh" && "$ROOT/scripts/db.sh" up && "$ROOT/scripts/db.sh" seed --dev ;;
  refresh)          "$ROOT/scripts/refresh_all.sh" ;;
  docs)             python3 "$ROOT/scripts/generate_docs.py" "$ROOT/../docs/database" "$ROOT/../diagrams" ;;
  comments)         python3 "$ROOT/scripts/generate_comments.py" "$ROOT/migrations/0022_comments_complete.sql" ;;
  down:gen)         python3 "$ROOT/scripts/generate_down.py" ;;
  annotate)         python3 "$ROOT/scripts/annotate_migrations.py" ;;
  export:supabase)  "$ROOT/scripts/export_supabase.sh" ;;
  zip)              cmd_zip ;;
  help|*)           cmd_help ;;
esac
