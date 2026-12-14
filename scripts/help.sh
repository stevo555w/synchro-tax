#!/usr/bin/env bash
# Rôle : Aide complète : liste toutes les commandes pnpm.
# 
# Dépend de :
#   - package.json
set -euo pipefail

BOLD=$'\033[1m'; CYAN=$'\033[36m'; DIM=$'\033[2m'; RESET=$'\033[0m'

h() { printf "\n${BOLD}${CYAN}%s${RESET}\n" "$*"; }
c() { printf "  ${BOLD}%-32s${RESET}${DIM}%s${RESET}\n" "$1" "$2"; }

printf "${BOLD}GUC Monorepo${RESET} — liste des commandes pnpm\n"

h "📦 ORCHESTRATION GLOBALE (turbo)"
c "pnpm dev"                  "Lancer tous les workspaces (web + api + ui)"
c "pnpm build"                "Build tous les workspaces"
c "pnpm lint"                 "Lint tous les workspaces"
c "pnpm typecheck"            "Typecheck tous les workspaces"
c "pnpm test"                 "Tests de tous les workspaces"
c "pnpm format"               "Formater tout le code"
c "pnpm clean"                "Nettoyer tous les artefacts"
c "pnpm check"                "typecheck + lint + test"
c "pnpm ci"                   "Pipeline CI complet"

h "🚀 SETUP & DÉMARRAGE"
c "pnpm setup"                "Bootstrap complet (dépendances + DB + Supabase)"
c "pnpm dev:all"              "Lancer web + api + 4 services FastAPI ensemble"
c "pnpm build:all"            "Build de tout (Node + Python)"
c "pnpm info"                 "Versions Node / pnpm"

h "🎯 APP INDIVIDUELLE — DEV"
c "pnpm dev:web"              "Next.js seul (port 3000)"
c "pnpm dev:api"              "NestJS seul (port 3001)"
c "pnpm dev:ui"               "packages/ui (Storybook si configuré)"
c "pnpm dev:services"         "Les 4 services FastAPI ensemble"
c "pnpm dev:tax-engine"       "Service tax-engine (port 8001)"
c "pnpm dev:document-intelligence" "Service document-intelligence (port 8002)"
c "pnpm dev:reconciliation"   "Service reconciliation (port 8003)"
c "pnpm dev:pdf-renderer"     "Service pdf-renderer (port 8004)"

h "🎯 APP INDIVIDUELLE — BUILD & TEST"
c "pnpm build:web"            "Build apps/web"
c "pnpm build:api"            "Build apps/api"
c "pnpm build:services"       "Build des 4 services FastAPI"
c "pnpm test:web"             "Tests apps/web"
c "pnpm test:api"             "Tests apps/api"
c "pnpm test:e2e"             "Tests E2E Playwright"
c "pnpm test:e2e:ui"          "Tests E2E en mode interface"

h "🗄️  BASE DE DONNÉES (via database/guc.sh)"
c "pnpm db:help"              "Aide complète de guc.sh"
c "pnpm db:up"                "Appliquer les migrations (22)"
c "pnpm db:down"              "Rollback des migrations"
c "pnpm db:seed"              "Charger le référentiel"
c "pnpm db:seed:dev"          "+ démo (Amina & Nguemo)"
c "pnpm db:test"              "11 suites d'assertions SQL"
c "pnpm db:test:concurrency"  "Test de concurrence"
c "pnpm db:verify"            "Vérifier les rollbacks"
c "pnpm db:reset"             "Reset complet + seed"
c "pnpm db:reset:dev"         "Reset + démo"
c "pnpm db:refresh"           "Régénérer docs/diagrammes/comments"
c "pnpm db:docs"              "Régénérer dictionnaire + ERD"
c "pnpm db:comments"          "Régénérer 0022_comments_complete.sql"
c "pnpm db:down:gen"          "Régénérer les rollbacks"
c "pnpm db:annotate"          "Insérer les COMMENTs"
c "pnpm db:export:supabase"   "Copier migrations vers infrastructure/supabase"
c "pnpm db:zip"               "Créer l'archive complète"
c "pnpm db:psql"              "Ouvrir un shell psql (pooler)"
c "pnpm db:psql:dev"          "Ouvrir un shell psql (direct)"

h "🔐 SUPABASE"
c "pnpm supabase:link"        "Lier au projet distant + push"
c "pnpm supabase:push"        "Pousser les migrations"
c "pnpm supabase:reset"       "Reset base locale"
c "pnpm supabase:start"       "Démarrer Supabase local"
c "pnpm supabase:stop"        "Arrêter Supabase local"
c "pnpm supabase:status"      "Statut du projet local"

h "🔧 CONTRATS API"
c "pnpm contracts:generate"   "Exporter OpenAPI depuis l'API"
c "pnpm contracts:update"     "Régénérer les types TS"
c "pnpm contracts:all"        "Les deux à la suite"
c "pnpm contracts:check"      "Vérifier la conformité des contrats"


h "🛠️  UTILITAIRES"
c "pnpm env:check"            "Vérifier la présence de .env"
c "pnpm precommit"            "Hook precommit (lint-staged)"
