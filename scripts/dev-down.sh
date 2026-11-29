#!/usr/bin/env bash
# Stop the three servers pnpm dev:up opened. PostgreSQL and Ollama stay up.
# A pid is killed only when its command line still contains the program this script started.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
PIDS="$ROOT/.local/dev-up/pids"
failed=0

log() { printf 'dev:down: %s\n' "$*"; }

cmdline() {
  local pid=$1
  [[ -r "/proc/${pid}/cmdline" ]] || return 1
  tr '\0' ' ' <"/proc/${pid}/cmdline"
}

stop_one() {
  local name=$1 needle=$2
  local file="$PIDS/${name}.pid"
  if [[ ! -f "$file" ]]; then
    log "skip: ${name} has no pid file"
    return 0
  fi
  local pid cmd
  pid=$(tr -d '[:space:]' <"$file")
  if [[ ! "$pid" =~ ^[0-9]+$ ]]; then
    log "fail: ${name} pid file is not a pid. It was left alone."
    failed=1
    return 0
  fi
  if ! kill -0 "$pid" 2>/dev/null; then
    log "skip: ${name} pid ${pid} is not running"
    return 0
  fi
  cmd=$(cmdline "$pid" || true)
  if [[ "$cmd" != *"$needle"* ]]; then
    log "fail: ${name} pid ${pid} is a different program (${cmd:-unreadable}). It was left alone."
    failed=1
    return 0
  fi
  kill "$pid" 2>/dev/null || true
  local i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.2
  done
  if kill -0 "$pid" 2>/dev/null; then
    kill -KILL "$pid" 2>/dev/null || true
  fi
  log "ok: stopped ${name} (${pid})"
}

stop_one data-mcp "dist/apps/platform/data-mcp/app/main.js"
stop_one chat "dist/apps/platform/chat/app/main.js"
stop_one cdn "serve-cdn"

if [[ "$failed" == 1 ]]; then
  log "fail: a recorded pid did not match its program and was left running."
  exit 1
fi
log "ok: the data service, the chat service, and the CDN are stopped. PostgreSQL and Ollama are still running."
