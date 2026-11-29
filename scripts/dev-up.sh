#!/usr/bin/env bash
# Bring up the local site from docs/walkthrough/developer-setup.md section 4.
# Prep runs here. The data service, the chat service, and the local CDN each get a Windows Terminal tab.
# A new Ubuntu tab does not load capstone_run, so each tab calls secret-tool and bws run itself.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
STATE="$ROOT/.local/dev-up"
PIDS="$STATE/pids"
TABS="$STATE/tabs"
LOGS="$STATE/logs"
DB_PORT="${CAPSTONE_DB_PORT:-5432}"
DATABASE_URL="postgres://postgres@127.0.0.1:${DB_PORT}/local"

log() { printf 'dev:up: %s\n' "$*"; }
die() { log "fail: $*"; exit 1; }

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "$2"
}

preflight() {
  log "start: preflight"
  if [[ -z "${WSL_DISTRO_NAME:-}" ]]; then
    die "run this from Ubuntu on WSL. Section 4 of the developer walkthrough lists the commands to run by hand."
  fi
  require_cmd wt.exe "wt.exe was not found. Open Windows Terminal, or follow section 4 of the developer walkthrough."
  require_cmd wsl.exe "wsl.exe was not found."
  require_cmd docker "docker was not found."
  docker info >/dev/null 2>&1 || die "Docker is not running."
  require_cmd bws "bws was not found. Install Bitwarden Secrets Manager (developer setup, section 3)."
  require_cmd secret-tool "secret-tool was not found."
  require_cmd jq "jq was not found."
  require_cmd node "node was not found."
  require_cmd curl "curl was not found."
  require_cmd ss "ss was not found (the iproute2 package). It names a process that already holds a port."
  if [[ -z "${CAPSTONE_LOCAL_BWS_PROJECT_ID:-}" ]]; then
    die "CAPSTONE_LOCAL_BWS_PROJECT_ID is unset. Export it in ~/.bashrc (developer setup, section 3)."
  fi
  secret-tool lookup service capstone account CAPSTONE_LOCAL_BWS_TOKEN >/dev/null \
    || die "the keyring lookup for CAPSTONE_LOCAL_BWS_TOKEN failed. Unlock the keyring (developer setup, section 3)."
  mkdir -p "$PIDS" "$TABS" "$LOGS"
  log "ok: preflight"
}

# The token stays in this process. It is not written to a file and not placed on a command line.
bws_run() {
  BWS_ACCESS_TOKEN="$(secret-tool lookup service capstone account CAPSTONE_LOCAL_BWS_TOKEN)" \
    bws run --project-id "$CAPSTONE_LOCAL_BWS_PROJECT_ID" -- "$@"
}

run_logged() {
  local name=$1
  shift
  log "start: ${name}"
  (
    set +e
    "$@" >"$LOGS/${name}.log" 2>&1
    printf '%s\n' "$?" >"$LOGS/${name}.status"
  ) &
  printf '%s\n' "$!" >"$LOGS/${name}.pid"
}

wait_logged() {
  local name=$1
  local pid status
  pid=$(<"$LOGS/${name}.pid")
  wait "$pid" || true
  status=$(<"$LOGS/${name}.status")
  if [[ "$status" == 0 ]]; then
    log "ok: ${name}"
    return 0
  fi
  log "fail: ${name} (last lines of .local/dev-up/logs/${name}.log)"
  tail -n 20 "$LOGS/${name}.log" >&2 || true
  return 1
}

cmdline() {
  local pid=$1
  [[ -r "/proc/${pid}/cmdline" ]] || return 1
  tr '\0' ' ' <"/proc/${pid}/cmdline"
}

pid_matches() {
  local pid=$1 needle=$2
  local cmd
  cmd=$(cmdline "$pid") || return 1
  [[ "$cmd" == *"$needle"* ]]
}

port_pids() {
  ss -H -ltnp "sport = :$1" 2>/dev/null | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u
}

stop_matching() {
  local name=$1 needle=$2
  local file="$PIDS/${name}.pid"
  [[ -f "$file" ]] || return 0
  local pid
  pid=$(tr -d '[:space:]' <"$file")
  [[ "$pid" =~ ^[0-9]+$ ]] || return 0
  if ! kill -0 "$pid" 2>/dev/null; then
    log "skip: ${name} pid ${pid} is not running"
    return 0
  fi
  if ! pid_matches "$pid" "$needle"; then
    die "${name} pid ${pid} is a different program. It was left running."
  fi
  log "start: stop ${name} (${pid})"
  kill "$pid" 2>/dev/null || true
  local i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 "$pid" 2>/dev/null || return 0
    sleep 0.2
  done
  kill -KILL "$pid" 2>/dev/null || true
}

assert_port_available() {
  local port=$1 name=$2 needle=$3
  local pid ours="" args
  if [[ -f "$PIDS/${name}.pid" ]]; then
    ours=$(tr -d '[:space:]' <"$PIDS/${name}.pid")
  fi
  local i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    local held=0
    while read -r pid; do
      [[ -n "$pid" ]] || continue
      if [[ "$pid" == "$ours" ]] && pid_matches "$pid" "$needle"; then
        continue
      fi
      held=1
      args=$(ps -p "$pid" -o args= 2>/dev/null || printf 'pid %s' "$pid")
    done < <(port_pids "$port")
    if [[ "$held" == 0 ]]; then
      return 0
    fi
    sleep 0.2
  done
  die "port ${port} is already in use by: ${args:-an unknown process}. This script did not start it and will not stop it."
}

# A new wsl.exe bash does not load ~/.bashrc and does not inherit this shell.
tab_env() {
  printf 'export PATH=%q\n' "$PATH"
  if [[ -n "${DBUS_SESSION_BUS_ADDRESS:-}" ]]; then
    printf 'export DBUS_SESSION_BUS_ADDRESS=%q\n' "$DBUS_SESSION_BUS_ADDRESS"
  fi
  if [[ -n "${XDG_RUNTIME_DIR:-}" ]]; then
    printf 'export XDG_RUNTIME_DIR=%q\n' "$XDG_RUNTIME_DIR"
  fi
}

write_service_tab() {
  local name=$1 needle=$2 stamp=$3
  shift 3
  local file="$TABS/${name}.sh"
  local quoted=""
  local arg
  for arg in "$@"; do
    quoted+=" $(printf '%q' "$arg")"
  done
  cat >"$file" <<EOF
#!/usr/bin/env bash
set -euo pipefail
$(tab_env)
cd $(printf '%q' "$ROOT")
token=\$(secret-tool lookup service capstone account CAPSTONE_LOCAL_BWS_TOKEN)
BWS_ACCESS_TOKEN="\$token" bws run --project-id $(printf '%q' "$CAPSTONE_LOCAL_BWS_PROJECT_ID") --${quoted} &
wrapper=\$!
needle=$(printf '%q' "$needle")
pidfile=$(printf '%q' "$PIDS/${name}.pid")
hashfile=$(printf '%q' "$PIDS/${name}.hash")
hashvalue=$(printf '%q' "$stamp")
recorded=""
for _ in 1 2 3 4 5 6 7 8 9 10; do
  child=\$(ps -o pid= --ppid "\$wrapper" 2>/dev/null | awk 'NR==1 { print \$1 }' || true)
  if [[ -n "\${child:-}" && -r "/proc/\${child}/cmdline" ]] && tr '\\0' ' ' < "/proc/\${child}/cmdline" | grep -F -q -- "\$needle"; then
    recorded=\$child
    break
  fi
  if [[ -r "/proc/\${wrapper}/cmdline" ]] && tr '\\0' ' ' < "/proc/\${wrapper}/cmdline" | grep -F -q -- "\$needle"; then
    recorded=\$wrapper
    break
  fi
  sleep 0.2
done
printf '%s\\n' "\${recorded:-\$wrapper}" > "\$pidfile"
printf '%s\\n' "\$hashvalue" > "\$hashfile"
wait "\$wrapper"
EOF
  chmod +x "$file"
}

write_cdn_tab() {
  local file="$TABS/cdn.sh"
  cat >"$file" <<EOF
#!/usr/bin/env bash
set -euo pipefail
$(tab_env)
cd $(printf '%q' "$ROOT/apps/web/ui/host/app")
node $(printf '%q' "$ROOT/tools/deploy/bin/serve-cdn.js") --route /api/chat=http://127.0.0.1:4360 &
pid=\$!
printf '%s\\n' "\$pid" > $(printf '%q' "$PIDS/cdn.pid")
wait "\$pid"
EOF
  chmod +x "$file"
}

open_tab() {
  local title=$1 file=$2
  log "start: tab ${title}"
  wt.exe -w 0 new-tab --title "$title" wsl.exe -d "$WSL_DISTRO_NAME" -- bash "$file" \
    || die "wt.exe could not open a tab for ${title}."
}

wait_pidfile() {
  local name=$1
  local i
  for i in $(seq 1 50); do
    [[ -s "$PIDS/${name}.pid" ]] && return 0
    sleep 0.2
  done
  log "fail: ${name} did not write a pid file. Its tab stays open."
  return 1
}

wait_http() {
  local url=$1 name=$2
  local i code
  for i in $(seq 1 60); do
    code=$(curl -sS -m 2 -o /dev/null -w '%{http_code}' "$url" 2>/dev/null || true)
    if [[ "$code" == "200" ]]; then
      log "ok: ${name} answered ${url}"
      return 0
    fi
    sleep 1
  done
  log "fail: ${name} did not return 200 from ${url}. Its tab stays open."
  return 1
}

ensure_service() {
  local name=$1 port=$2 needle=$3 stamp=$4
  shift 4
  local recorded="" prev=""
  if [[ -f "$PIDS/${name}.pid" ]]; then
    recorded=$(tr -d '[:space:]' <"$PIDS/${name}.pid")
  fi
  if [[ -f "$PIDS/${name}.hash" ]]; then
    prev=$(<"$PIDS/${name}.hash")
  fi
  if [[ -n "$recorded" ]] && kill -0 "$recorded" 2>/dev/null && pid_matches "$recorded" "$needle" && [[ "$prev" == "$stamp" ]]; then
    log "skip: ${name} is already running this launch"
    return 0
  fi
  if [[ -n "$recorded" ]] && kill -0 "$recorded" 2>/dev/null; then
    stop_matching "$name" "$needle"
  fi
  assert_port_available "$port" "$name" "$needle"
  write_service_tab "$name" "$needle" "$stamp" "$@"
  open_tab "capstone ${name}" "$TABS/${name}.sh"
  wait_pidfile "$name"
}

ensure_cdn() {
  local pid cmd=""
  local matched=0
  while read -r pid; do
    [[ -n "$pid" ]] || continue
    cmd=$(cmdline "$pid" || true)
    if [[ "$cmd" == *serve-cdn* && "$cmd" == *"--route"* && "$cmd" == */api/chat* ]]; then
      matched=1
      printf '%s\n' "$pid" >"$PIDS/cdn.pid"
    fi
  done < <(port_pids 4300)
  if [[ "$matched" == 1 ]]; then
    log "skip: the CDN is already serving on port 4300"
    return 0
  fi
  if [[ -n "$cmd" ]]; then
    die "port 4300 is open, and the process is not serve-cdn with --route /api/chat (${cmd}). It was left running."
  fi
  write_cdn_tab
  open_tab "capstone cdn" "$TABS/cdn.sh"
  wait_pidfile cdn
}

publish_web() {
  local plan=$1
  local row dir version
  local -a args
  while IFS= read -r row; do
    dir=$(jq -r '.projectDir' <<<"$row")
    version=$(jq -r '.version' <<<"$row")
    if [[ $(jq -r '.publish' <<<"$row") != "true" ]]; then
      log "skip: publish ${dir} ${version}"
      continue
    fi
    args=()
    while IFS= read -r arg; do
      [[ -n "$arg" ]] && args+=("$arg")
    done < <(jq -r '.publishArgs[]?' <<<"$row")
    log "start: publish ${dir} ${version}"
    (cd "$ROOT/$dir" && pnpm exec publish --cdn "$ROOT/dist/cdn" --version "$version" "${args[@]}")
  done < <(jq -c '.web[]' <<<"$plan")
}

preflight

db_ok=0
ollama_ok=0
build_ok=0
run_logged database bws_run pnpm nx run platform-db-migrate-app:db-quickstart
run_logged ollama pnpm ollama:hydrate
run_logged build pnpm nx run-many -t build -p chat-app -p design-system-sample-app -p host-app -p platform-data-mcp-app -p platform-chat-app
wait_logged database && db_ok=1 || true
wait_logged ollama && ollama_ok=1 || true
wait_logged build && build_ok=1 || true

if [[ "$build_ok" != 1 ]]; then
  die "the build failed. No server tabs were opened."
fi

log "start: versions"
plan=$(node "$ROOT/tools/dev/bin/dev-stack.js" plan --root "$ROOT" --cdn "$ROOT/dist/cdn" --registry-out "$ROOT/.local/dev-up/registry.json")
publish_web "$plan"
host_version=$(jq -r '.web[] | select(.host == true) | .version' <<<"$plan")
log "start: host page"
node "$ROOT/tools/dev/bin/dev-stack.js" host-page --root "$ROOT" --cdn "$ROOT/dist/cdn" --version "$host_version"
log "start: release"
(cd "$ROOT/apps/web/ui/host/app" && pnpm exec release --registry "$ROOT/.local/dev-up/registry.json" --cdn "$ROOT/dist/cdn")
log "ok: release"

if [[ "$db_ok" != 1 ]]; then
  die "the database step failed. The data and chat tabs were not opened."
fi

data_hash=$(jq -r '.platform[] | select(.service == "data-mcp") | .hash' <<<"$plan")
chat_hash=$(jq -r '.platform[] | select(.service == "chat") | .hash' <<<"$plan")
data_settings="DATABASE_URL=${DATABASE_URL}"
chat_settings="${data_settings} DATA_MCP_URL=http://127.0.0.1:4361/mcp AUTH_MODE=local AI_PROVIDER=ollama AI_MODEL=qwen3.6:27b OLLAMA_HOST=http://127.0.0.1:11434"

ensure_service data-mcp 4361 "dist/apps/platform/data-mcp/app/main.js" "${data_hash}"$'\n'"${data_settings}" \
  env "DATABASE_URL=${DATABASE_URL}" PORT=4361 \
  node dist/apps/platform/data-mcp/app/main.js
wait_http "http://127.0.0.1:4361/health" data-mcp \
  || die "the data service is not healthy. The chat tab was not opened."

if [[ "$ollama_ok" != 1 ]]; then
  die "Ollama failed. The chat tab was not opened."
fi

ensure_service chat 4360 "dist/apps/platform/chat/app/main.js" "${chat_hash}"$'\n'"${chat_settings}" \
  env "DATABASE_URL=${DATABASE_URL}" PORT=4360 \
  DATA_MCP_URL=http://127.0.0.1:4361/mcp AUTH_MODE=local \
  AI_PROVIDER=ollama AI_MODEL=qwen3.6:27b OLLAMA_HOST=http://127.0.0.1:11434 \
  node dist/apps/platform/chat/app/main.js
wait_http "http://127.0.0.1:4360/health" chat \
  || die "the chat service is not healthy. The CDN tab was not opened."

ensure_cdn
wait_http "http://127.0.0.1:4300/capstone" cdn \
  || die "the CDN did not answer /capstone."

log "ok: http://127.0.0.1:4300/capstone"
log "The registry the browser loads can stay cached for up to 60 seconds."
