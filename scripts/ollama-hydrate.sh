#!/usr/bin/env bash
# Starts the Windows Ollama app and warm-loads the configured model, so local
# clients use the host GPU. Leaves a background keeper that re-warms the model
# every few minutes until pnpm ollama:drain stops it.
#
# Settings, all from the environment (machine paths belong in ~/.bashrc, not here):
#   OLLAMA_DIR                     required: the Windows Ollama install folder, e.g.
#                                  /mnt/c/Users/<you>/AppData/Local/Programs/Ollama
#   OLLAMA_EXE, OLLAMA_APP         default: ollama.exe and "ollama app.exe" in OLLAMA_DIR
#   OLLAMA_HOST                    default: http://127.0.0.1:11434
#   OLLAMA_MODEL                   default: qwen3.6:27b
#   OLLAMA_HEALTH_TIMEOUT_SEC      default: 60
#   OLLAMA_WARM_TIMEOUT_SEC        default: 600
#   OLLAMA_POLL_INTERVAL_SEC       default: 2
#   OLLAMA_KEEP_ALIVE              default: -1 (hold until unload / drain)
#   OLLAMA_KEEPALIVE_INTERVAL_SEC  default: 180
#   OLLAMA_KEEPALIVE_PID_FILE      default: /tmp/ollama-hydrate-keepalive.pid
#   OLLAMA_KEEPALIVE_LOG_FILE      default: /tmp/ollama-hydrate-keepalive.log
set -euo pipefail

OLLAMA_HOST_URL="${OLLAMA_HOST:-http://127.0.0.1:11434}"
OLLAMA_MODEL="${OLLAMA_MODEL:-qwen3.6:27b}"
HEALTH_TIMEOUT_SEC="${OLLAMA_HEALTH_TIMEOUT_SEC:-60}"
WARM_TIMEOUT_SEC="${OLLAMA_WARM_TIMEOUT_SEC:-600}"
POLL_INTERVAL_SEC="${OLLAMA_POLL_INTERVAL_SEC:-2}"
KEEP_ALIVE="${OLLAMA_KEEP_ALIVE:--1}"
KEEPALIVE_INTERVAL_SEC="${OLLAMA_KEEPALIVE_INTERVAL_SEC:-180}"
KEEPALIVE_PID_FILE="${OLLAMA_KEEPALIVE_PID_FILE:-/tmp/ollama-hydrate-keepalive.pid}"
KEEPALIVE_LOG_FILE="${OLLAMA_KEEPALIVE_LOG_FILE:-/tmp/ollama-hydrate-keepalive.log}"

# The Windows install (GPU); no default, since the folder names the Windows user.
OLLAMA_DIR="${OLLAMA_DIR:-}"
OLLAMA_EXE_GIVEN="${OLLAMA_EXE:-}"
OLLAMA_EXE="${OLLAMA_EXE:-${OLLAMA_DIR}/ollama.exe}"
OLLAMA_APP="${OLLAMA_APP:-${OLLAMA_DIR}/ollama app.exe}"

SCRIPT_PATH="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"

log() { printf 'ollama:hydrate: %s\n' "$*"; }
die() { log "error: $*"; exit 1; }

require_windows_ollama() {
  if [[ -z "$OLLAMA_DIR" && -z "$OLLAMA_EXE_GIVEN" ]]; then
    die "set OLLAMA_DIR to the Windows Ollama folder, e.g. /mnt/c/Users/<you>/AppData/Local/Programs/Ollama"
  fi
  [[ -x "$OLLAMA_EXE" || -f "$OLLAMA_EXE" ]] || die "ollama.exe not found at $OLLAMA_EXE (set OLLAMA_DIR or OLLAMA_EXE)"
  [[ -f "$OLLAMA_APP" ]] || die "ollama app.exe not found at $OLLAMA_APP (set OLLAMA_DIR or OLLAMA_APP)"
}

# Run a Windows ollama CLI command from a Windows-local cwd (UNC WSL paths break cmd).
win_ollama() {
  local cwd
  cwd="$(dirname "$OLLAMA_EXE")"
  (
    cd "$cwd" || exit 1
    "$OLLAMA_EXE" "$@"
  )
}

# True when the HTTP API answers and lists models (port open is not enough).
api_healthy() {
  local body http
  body="$(curl -sS -m 5 -w '\n%{http_code}' "${OLLAMA_HOST_URL}/api/tags" 2>/dev/null)" || return 1
  http="$(printf '%s\n' "$body" | tail -n 1)"
  body="$(printf '%s\n' "$body" | sed '$d')"
  [[ "$http" == "200" ]] || return 1
  printf '%s' "$body" | grep -q '"models"' || return 1
  return 0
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

# True when Windows has a TCP listener on the Ollama host port.
windows_listening() {
  local port
  port="$(ollama_host_port)"
  powershell.exe -NoProfile -Command \
    "if (Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }" \
    >/dev/null 2>&1
}

# Busy only when something actually answers or Windows is listening.
# WSL mirrored-network timeouts alone (curl 28) are not "in use".
port_in_use() {
  curl -sS -m 1 -o /dev/null "${OLLAMA_HOST_URL}/api/tags" 2>/dev/null && return 0
  local ec=0
  curl -sS -m 2 -o /dev/null "${OLLAMA_HOST_URL}/api/tags" 2>/dev/null || ec=$?
  # curl 7 = couldn't connect (nothing listening from this side)
  if [[ "$ec" -eq 7 ]]; then
    windows_listening && return 0
    return 1
  fi
  # Timeout/reset from WSL: trust Windows listener, not the phantom forward.
  if windows_listening; then
    return 0
  fi
  return 1
}

stop_ollama() {
  log "stopping Windows Ollama processes"
  powershell.exe -NoProfile -Command \
    "Get-Process -Name 'ollama','ollama app' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue" \
    >/dev/null 2>&1 || true

  local waited=0
  while port_in_use && [[ "$waited" -lt 30 ]]; do
    sleep 1
    waited=$((waited + 1))
  done
  if port_in_use; then
    if windows_listening; then
      die "port still busy after stopping Ollama; close it in Windows Task Manager and retry"
    fi
    die "WSL still times out on ${OLLAMA_HOST_URL} but Windows has no listener — run wsl --shutdown from Windows, reopen WSL, and retry"
  fi
}

start_ollama() {
  log "starting Ollama app"
  local win_app
  win_app="$(printf '%s' "$OLLAMA_APP" | sed -e 's|^/mnt/\([a-zA-Z]\)/|\1:/|' -e 's|/|\\|g')"
  powershell.exe -NoProfile -Command "Start-Process -FilePath '$win_app'" >/dev/null 2>&1 \
    || die "failed to start $OLLAMA_APP"
}

wait_until_healthy() {
  local limit="$1"
  local label="$2"
  local waited=0
  log "waiting for API at ${OLLAMA_HOST_URL} (${label}, up to ${limit}s)"
  while ! api_healthy; do
    if [[ "$waited" -ge "$limit" ]]; then
      die "API not healthy after ${limit}s (${label})"
    fi
    sleep "$POLL_INTERVAL_SEC"
    waited=$((waited + POLL_INTERVAL_SEC))
  done
  log "API healthy"
}

ensure_server() {
  if api_healthy; then
    log "API already healthy"
    return 0
  fi

  if port_in_use; then
    log "API unhealthy but port is in use — restarting"
    stop_ollama
  elif powershell.exe -NoProfile -Command \
    "if (Get-Process -Name 'ollama','ollama app' -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }" \
    >/dev/null 2>&1; then
    log "Ollama process running without a healthy API — restarting"
    stop_ollama
  fi

  start_ollama
  wait_until_healthy "$HEALTH_TIMEOUT_SEC" "startup"
}

ensure_model() {
  log "checking model ${OLLAMA_MODEL}"
  if win_ollama show "$OLLAMA_MODEL" >/dev/null 2>&1; then
    log "model present: ${OLLAMA_MODEL}"
    return 0
  fi
  log "model missing — pulling ${OLLAMA_MODEL}"
  win_ollama pull "$OLLAMA_MODEL" || die "pull failed for ${OLLAMA_MODEL}"
}

model_loaded() {
  win_ollama ps 2>/dev/null | awk 'NR > 1 { print $1 }' | grep -Fxq "$OLLAMA_MODEL"
}

# Integer (incl. -1) → bare JSON number; duration strings like 60m → JSON string.
keep_alive_json() {
  if [[ "$KEEP_ALIVE" =~ ^-?[0-9]+$ ]]; then
    printf '%s' "$KEEP_ALIVE"
  else
    printf '"%s"' "$KEEP_ALIVE"
  fi
}

warm_payload() {
  printf '{"model":"%s","prompt":"ping","stream":false,"keep_alive":%s,"options":{"num_predict":1}}' \
    "$OLLAMA_MODEL" "$(keep_alive_json)"
}

# Extend residency without generating when the model is already in VRAM.
refresh_keep_alive_payload() {
  printf '{"model":"%s","keep_alive":%s}' "$OLLAMA_MODEL" "$(keep_alive_json)"
}

post_generate() {
  local payload="$1"
  local timeout_sec="$2"
  local out_file="$3"
  local http
  http="$(curl -sS -m "$timeout_sec" -o "$out_file" -w '%{http_code}' \
    -H 'Content-Type: application/json' \
    -d "$payload" \
    "${OLLAMA_HOST_URL}/api/generate")" || return 1
  [[ "$http" == "200" ]]
}

warm_load() {
  if model_loaded; then
    log "model already loaded: ${OLLAMA_MODEL} — refreshing keep_alive=${KEEP_ALIVE}"
    if ! post_generate "$(refresh_keep_alive_payload)" 30 /tmp/ollama-hydrate-warm.json; then
      log "keep_alive refresh failed; continuing (model still listed in ollama ps)"
    fi
    return 0
  fi

  log "warm-loading ${OLLAMA_MODEL} (up to ${WARM_TIMEOUT_SEC}s, keep_alive=${KEEP_ALIVE})"
  post_generate "$(warm_payload)" "$WARM_TIMEOUT_SEC" /tmp/ollama-hydrate-warm.json \
    || die "warm-load request failed or non-200; see /tmp/ollama-hydrate-warm.json"

  if model_loaded; then
    log "model loaded: ${OLLAMA_MODEL}"
  else
    log "warm-load HTTP 200 (model may still be settling in ollama ps)"
  fi
}

stop_existing_keeper() {
  if [[ ! -f "$KEEPALIVE_PID_FILE" ]]; then
    return 0
  fi
  local old
  old="$(tr -d '[:space:]' < "$KEEPALIVE_PID_FILE" 2>/dev/null || true)"
  if [[ -n "$old" ]] && kill -0 "$old" 2>/dev/null; then
    log "stopping previous keeper pid ${old}"
    kill "$old" 2>/dev/null || true
    local waited=0
    while kill -0 "$old" 2>/dev/null && [[ "$waited" -lt 5 ]]; do
      sleep 1
      waited=$((waited + 1))
    done
    if kill -0 "$old" 2>/dev/null; then
      kill -9 "$old" 2>/dev/null || true
    fi
  fi
  rm -f "$KEEPALIVE_PID_FILE"
}

keepalive_loop() {
  trap '' HUP
  log "keeper started (interval ${KEEPALIVE_INTERVAL_SEC}s, model ${OLLAMA_MODEL})"
  while true; do
    sleep "$KEEPALIVE_INTERVAL_SEC"
    if ! api_healthy; then
      log "keeper: API unhealthy — exiting"
      rm -f "$KEEPALIVE_PID_FILE"
      exit 0
    fi
    if model_loaded; then
      continue
    fi
    log "keeper: model not loaded — re-warming ${OLLAMA_MODEL}"
    if post_generate "$(warm_payload)" "$WARM_TIMEOUT_SEC" /tmp/ollama-hydrate-keeper-warm.json; then
      log "keeper: re-warm ok"
    else
      log "keeper: re-warm failed; will retry next interval (see /tmp/ollama-hydrate-keeper-warm.json)"
    fi
  done
}

start_keeper() {
  stop_existing_keeper
  # Re-enter this script in keeper mode so the loop survives hydrate exiting.
  OLLAMA_HYDRATE_KEEPALIVE=1 nohup bash "$SCRIPT_PATH" >>"$KEEPALIVE_LOG_FILE" 2>&1 &
  local pid=$!
  printf '%s\n' "$pid" > "$KEEPALIVE_PID_FILE"
  log "keeper running (pid ${pid}, every ${KEEPALIVE_INTERVAL_SEC}s, log ${KEEPALIVE_LOG_FILE})"
  log "stop with: pnpm ollama:drain"
}

main() {
  if [[ "${OLLAMA_HYDRATE_KEEPALIVE:-}" == "1" ]]; then
    require_windows_ollama
    keepalive_loop
    return 0
  fi

  require_windows_ollama
  ensure_server
  ensure_model
  warm_load
  start_keeper
  log "ready — ${OLLAMA_MODEL} via ${OLLAMA_HOST_URL}"
}

main "$@"
