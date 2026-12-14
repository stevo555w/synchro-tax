#!/usr/bin/env bash
# Rôle : Lance les 4 services FastAPI en parallèle (appelé par pnpm dev:services).
# 
# Dépend de :
#   - package.json
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

[ -f .env ] && { set -a; . .env; set +a; }

if [ -z "${SERVICE_HMAC_SECRET:-}" ] && [ -f apps/api/.env ]; then
  SERVICE_HMAC_SECRET="$(
    python3 - <<'PY'
from pathlib import Path
import shlex

for line in Path("apps/api/.env").read_text().splitlines():
    line = line.strip()
    if not line or line.startswith("#"):
        continue
    if line.startswith("export "):
        line = line[7:].lstrip()
    key, separator, value = line.partition("=")
    if separator and key.strip() == "SERVICE_HMAC_SECRET":
        value = value.strip()
        if value.startswith(("'", '"')):
            parsed = shlex.split(value, comments=True)
            print(parsed[0] if parsed else "", end="")
        else:
            print(value.split("#", 1)[0].strip(), end="")
        break
PY
  )"
  export SERVICE_HMAC_SECRET
fi

if ! python3 -c 'import os, sys; sys.exit(len(os.environ.get("SERVICE_HMAC_SECRET", "").encode("utf-8")) < 32)'; then
  echo "[services] SERVICE_HMAC_SECRET absent ou trop court (minimum 32 octets)." >&2
  echo "[services] Définissez-le dans .env à la racine ou dans apps/api/.env." >&2
  exit 1
fi

PIDS=()
cleanup() {
  echo ""
  echo "[services] arrêt..."
  for pid in "${PIDS[@]:-}"; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

start() {
  local svc="$1" port="$2"
  local dir="apps/services/$svc"
  if [ -f "$dir/pyproject.toml" ]; then
    echo "[services] $svc → http://localhost:$port"
    (cd "$dir" && uv run uvicorn app.main:app --reload --host 0.0.0.0 --port "$port") &
    PIDS+=($!)
  else
    echo "[services] $svc — pyproject.toml absent, ignoré"
  fi
}

start tax-engine 8001
start document-intelligence 8002
start reconciliation 8003
start pdf-renderer 8004

wait
