#!/usr/bin/env bash
# Unloads Ollama runners and stops the NOMAD Ollama container so the GPU is free.
# Quill (nomad_admin) does not hold GPU memory and is left running.
# Stops the hydrate keeper (if any) first so it cannot re-warm during drain.
#
#   pnpm ollama:drain
#   pnpm ollama:resume
#
# Settings, all from the environment:
#   OLLAMA_HOST                      default: http://127.0.0.1:11434
#   OLLAMA_CONTAINER                 default: nomad_ollama
#   OLLAMA_DRAIN_STOP_CONTAINER      default: 1 — docker stop the container after unload
#   OLLAMA_DRAIN_STOP_WINDOWS        default: 1 — also stop Windows ollama.exe / "ollama app.exe"
#   OLLAMA_KEEPALIVE_PID_FILE        default: /tmp/ollama-hydrate-keepalive.pid
set -euo pipefail

OLLAMA_HOST_URL="${OLLAMA_HOST:-http://127.0.0.1:11434}"
CONTAINER="${OLLAMA_CONTAINER:-nomad_ollama}"
STOP_CONTAINER="${OLLAMA_DRAIN_STOP_CONTAINER:-1}"
STOP_WINDOWS="${OLLAMA_DRAIN_STOP_WINDOWS:-1}"
KEEPALIVE_PID_FILE="${OLLAMA_KEEPALIVE_PID_FILE:-/tmp/ollama-hydrate-keepalive.pid}"

log() { printf 'ollama:drain: %s\n' "$*"; }

gpu_mem() {
  powershell.exe -NoProfile -Command \
    "nvidia-smi --query-gpu=memory.used --format=csv,noheader" 2>/dev/null \
    | tr -d '\r' | head -n 1 || true
}

container_running() {
  [[ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null || true)" == "true" ]]
}

runner_alive() {
  container_running || return 1
  docker top "$CONTAINER" -eo args 2>/dev/null | grep -q 'llama-server'
}

models_loaded() {
  local names="" api ps
  if container_running; then
    ps="$(docker exec "$CONTAINER" ollama ps 2>/dev/null || true)"
    names+=$(printf '%s\n' "$ps" | awk 'NR > 1 && $1 != "" && $1 != "NAME" { print $1 }')
    names+=$'\n'
  fi
  api="$(curl -sS -m 5 "${OLLAMA_HOST_URL}/api/ps" 2>/dev/null || true)"
  if [[ -n "$api" ]] && command -v python3 >/dev/null 2>&1; then
    names+=$(printf '%s' "$api" | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(0)
for model in data.get("models") or []:
    name = model.get("name") or model.get("model")
    if name:
        print(name)
' 2>/dev/null || true)
  fi
  printf '%s\n' "$names" | sed '/^$/d' | sort -u
}

unload_models() {
  local name
  local found=0
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    found=1
    log "unloading ${name}"
    if container_running; then
      docker exec "$CONTAINER" ollama stop "$name" >/dev/null 2>&1 || true
    fi
    curl -sS -m 30 -o /dev/null -X POST "${OLLAMA_HOST_URL}/api/generate" \
      -H 'Content-Type: application/json' \
      -d "$(printf '{"model":"%s","keep_alive":0}' "$name")" >/dev/null 2>&1 || true
  done < <(models_loaded)
  [[ "$found" -eq 1 ]] || log "no model listed in ollama ps"
}

stop_container() {
  if ! docker inspect "$CONTAINER" >/dev/null 2>&1; then
    log "container ${CONTAINER} is not present"
    return 0
  fi
  if ! container_running; then
    log "container ${CONTAINER} is already stopped"
    return 0
  fi
  log "stopping container ${CONTAINER}"
  docker stop "$CONTAINER" >/dev/null
  log "container ${CONTAINER} stopped"
}

stop_windows() {
  log "stopping Windows Ollama processes"
  powershell.exe -NoProfile -Command \
    "Get-Process -Name 'ollama','ollama app' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue" \
    >/dev/null 2>&1 || true
}

stop_keeper() {
  if [[ ! -f "$KEEPALIVE_PID_FILE" ]]; then
    return 0
  fi
  local pid
  pid="$(tr -d '[:space:]' < "$KEEPALIVE_PID_FILE" 2>/dev/null || true)"
  if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
    log "stopping hydrate keeper pid ${pid}"
    kill "$pid" 2>/dev/null || true
    local waited=0
    while kill -0 "$pid" 2>/dev/null && [[ "$waited" -lt 5 ]]; do
      sleep 1
      waited=$((waited + 1))
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -9 "$pid" 2>/dev/null || true
    fi
  else
    log "no live hydrate keeper (stale pid file)"
  fi
  rm -f "$KEEPALIVE_PID_FILE"
}

main() {
  local before after
  before="$(gpu_mem)"
  [[ -n "$before" ]] && log "GPU memory before: ${before}"

  stop_keeper

  unload_models

  # ollama ps can be empty while llama-server is still resident. Stopping the
  # container is what releases that VRAM. Quill keeps running.
  if [[ "$STOP_CONTAINER" == "1" ]] || runner_alive; then
    stop_container
  else
    log "leaving ${CONTAINER} running"
  fi

  if [[ "$STOP_WINDOWS" == "1" ]]; then
    stop_windows
  fi

  after="$(gpu_mem)"
  [[ -n "$after" ]] && log "GPU memory after: ${after}"
  log "Quill is still up. Start the model server again with: pnpm ollama:resume"
}

main "$@"
