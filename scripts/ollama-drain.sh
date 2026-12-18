#!/usr/bin/env bash
# Unloads Ollama runners and stops contending Ollama Docker containers so the GPU is free.
# Stops the hydrate keeper (if any) first so it cannot re-warm during drain.
# Capstone's primary local server is Windows Ollama (pnpm ollama:hydrate); containers are
# stopped when they match the name filter or publish the OLLAMA_HOST port.
#
#   pnpm ollama:drain
#   pnpm ollama:hydrate
#
# Settings, all from the environment:
#   OLLAMA_HOST                      default: http://127.0.0.1:11434
#   OLLAMA_DRAIN_NAME_FILTER         default: ollama — Docker name substring (docker ps --filter name=)
#   OLLAMA_DRAIN_STOP_CONTAINER      default: 1 — docker stop discovered containers after unload
#   OLLAMA_DRAIN_STOP_WINDOWS        default: 1 — also stop Windows ollama.exe / "ollama app.exe"
#   OLLAMA_KEEPALIVE_PID_FILE        default: /tmp/ollama-hydrate-keepalive.pid
set -euo pipefail

OLLAMA_HOST_URL="${OLLAMA_HOST:-http://127.0.0.1:11434}"
NAME_FILTER="${OLLAMA_DRAIN_NAME_FILTER:-ollama}"
STOP_CONTAINER="${OLLAMA_DRAIN_STOP_CONTAINER:-1}"
STOP_WINDOWS="${OLLAMA_DRAIN_STOP_WINDOWS:-1}"
KEEPALIVE_PID_FILE="${OLLAMA_KEEPALIVE_PID_FILE:-/tmp/ollama-hydrate-keepalive.pid}"

log() { printf 'ollama:drain: %s\n' "$*"; }

gpu_mem() {
  powershell.exe -NoProfile -Command \
    "nvidia-smi --query-gpu=memory.used --format=csv,noheader" 2>/dev/null \
    | tr -d '\r' | head -n 1 || true
}

# Host port from OLLAMA_HOST_URL (default 11434).
ollama_host_port() {
  local host port
  host="${OLLAMA_HOST_URL#*://}"
  host="${host%%/*}"
  if [[ "$host" == *:* ]]; then
    port="${host##*:}"
    if [[ "$port" =~ ^[0-9]+$ ]]; then
      printf '%s' "$port"
      return 0
    fi
  fi
  printf '11434'
}

docker_ok() {
  command -v docker >/dev/null 2>&1 || return 1
  docker info >/dev/null 2>&1
}

# Host ports a running container actually publishes (HostPort side of the mapping).
container_host_ports() {
  docker inspect -f '{{range $p, $confs := .NetworkSettings.Ports}}{{range $confs}}{{if .}}{{.HostPort}}{{"\n"}}{{end}}{{end}}{{end}}' "$1" 2>/dev/null     | sed '/^$/d'
}

# Running IDs that publish the OLLAMA_HOST port on the host (handles 11435:11434 remaps).
containers_on_host_port() {
  local want id hp
  want="$(ollama_host_port)"
  while IFS= read -r id; do
    [[ -z "$id" ]] && continue
    while IFS= read -r hp; do
      if [[ "$hp" == "$want" ]]; then
        printf '%s\n' "$id"
        break
      fi
    done < <(container_host_ports "$id")
  done < <(docker ps -q 2>/dev/null || true)
}

# Running container IDs: name substring match and/or host-port match for OLLAMA_HOST.
discovered_containers() {
  {
    docker ps -q --filter "name=${NAME_FILTER}" 2>/dev/null || true
    containers_on_host_port
  } | sed '/^$/d' | sort -u
}

container_name() {
  docker inspect -f '{{.Name}}' "$1" 2>/dev/null | sed 's|^/||' || printf '%s' "$1"
}

models_loaded() {
  local api
  api="$(curl -sS -m 5 "${OLLAMA_HOST_URL}/api/ps" 2>/dev/null || true)"
  if [[ -z "$api" ]] || ! command -v python3 >/dev/null 2>&1; then
    return 0
  fi
  printf '%s' "$api" | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(0)
for model in data.get("models") or []:
    name = model.get("name") or model.get("model")
    if name:
        print(name)
' 2>/dev/null || true
}

unload_models() {
  local name
  local found=0
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    found=1
    log "unloading ${name}"
    curl -sS -m 30 -o /dev/null -X POST "${OLLAMA_HOST_URL}/api/generate" \
      -H 'Content-Type: application/json' \
      -d "$(printf '{"model":"%s","keep_alive":0}' "$name")" >/dev/null 2>&1 || true
  done < <(models_loaded)
  [[ "$found" -eq 1 ]] || log "no model listed in ollama ps"
}

stop_containers() {
  local id name ids failed=0
  if [[ "$STOP_CONTAINER" != "1" ]]; then
    log "leaving Docker containers running (OLLAMA_DRAIN_STOP_CONTAINER=${STOP_CONTAINER})"
    return 0
  fi
  if ! docker_ok; then
    log "Docker unavailable — skipping container stop"
    return 0
  fi

  ids="$(discovered_containers)"
  if [[ -z "$ids" ]]; then
    log "no running containers match name=${NAME_FILTER} or host port $(ollama_host_port)"
    return 0
  fi

  while IFS= read -r id; do
    [[ -z "$id" ]] && continue
    name="$(container_name "$id")"
    log "stopping container ${name} (${id})"
    if docker stop "$id" >/dev/null; then
      log "container ${name} stopped"
    else
      log "failed to stop ${name} (${id})"
      failed=1
    fi
  done <<< "$ids"
  return "$failed"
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
  local before after stop_rc=0
  before="$(gpu_mem)"
  [[ -n "$before" ]] && log "GPU memory before: ${before}"

  stop_keeper

  unload_models

  # ollama ps can be empty while a runner is still resident; stopping matching
  # containers releases that VRAM when Docker holds the server.
  stop_containers || stop_rc=$?

  if [[ "$STOP_WINDOWS" == "1" ]]; then
    stop_windows
  fi

  after="$(gpu_mem)"
  [[ -n "$after" ]] && log "GPU memory after: ${after}"
  log "start the model server again with: pnpm ollama:hydrate"
  return "$stop_rc"
}

main "$@"
