#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -x .venv-web/bin/python ]]; then
  if command -v python3.12 >/dev/null; then
    python3.12 -m venv .venv-web
  else
    python3 -m venv .venv-web
  fi
  .venv-web/bin/python -m pip install -r requirements-web.txt
fi
if [[ ! -d frontend/node_modules ]]; then
  (cd frontend && npm ci)
fi

api_pid=''
ui_pid=''
owns_api=0
owns_ui=0
cleanup() {
  trap - EXIT INT TERM
  [[ "$owns_api" != 1 || -z "$api_pid" ]] || kill "$api_pid" 2>/dev/null || true
  [[ "$owns_ui" != 1 || -z "$ui_pid" ]] || kill "$ui_pid" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

api_url='http://127.0.0.1:8000'
ui_url='http://127.0.0.1:5173'
env_args=()
if [[ -f .env ]]; then env_args=(--env-file .env); fi
if curl --silent --fail --max-time 2 "$api_url/api/health" >/dev/null 2>&1; then
  printf 'Reusing existing Coursewise API at %s\n' "$api_url"
else
  if curl --silent --max-time 2 "$api_url/api/health" >/dev/null 2>&1; then
    printf 'Port 8000 is occupied by another service. Stop it, then run bash run-local.sh again.\n' >&2
    exit 1
  fi
  .venv-web/bin/python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload ${env_args[@]+"${env_args[@]}"} &
  api_pid=$!
  owns_api=1
  for _ in {1..30}; do
    if curl --silent --fail --max-time 2 "$api_url/api/health" >/dev/null 2>&1; then break; fi
    if ! kill -0 "$api_pid" 2>/dev/null; then
      printf 'The Python API could not start on port 8000.\n' >&2
      exit 1
    fi
    sleep 1
  done
  if ! curl --silent --fail --max-time 2 "$api_url/api/health" >/dev/null 2>&1; then
    printf 'The Python API did not become ready at %s.\n' "$api_url" >&2
    exit 1
  fi
fi

if curl --silent --fail --max-time 2 "$ui_url" >/dev/null 2>&1; then
  printf 'Reusing existing Coursewise UI at %s\n' "$ui_url"
  printf '\nCoursewise: %s\nPress Ctrl+C to stop servers started by this script.\n\n' "$ui_url"
  while curl --silent --fail --max-time 3 "$ui_url" >/dev/null 2>&1; do sleep 2; done
  exit 1
fi
if curl --silent --max-time 2 "$ui_url" >/dev/null 2>&1; then
  printf 'Port 5173 is occupied by another service. Stop it, then run bash run-local.sh again.\n' >&2
  exit 1
fi

(cd frontend && exec npm run dev -- --port 5173 --strictPort) &
ui_pid=$!
owns_ui=1
printf '\nCoursewise: %s\nPress Ctrl+C to stop servers started by this script.\n\n' "$ui_url"
while kill -0 "$ui_pid" 2>/dev/null && { [[ "$owns_api" != 1 ]] || kill -0 "$api_pid" 2>/dev/null; }; do sleep 1; done
exit 1
