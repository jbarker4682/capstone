#!/usr/bin/env bash
# Stop hook for Claude Code only (ADR 0111): when the repository has uncommitted TypeScript changes, run affected lint
# and typecheck before letting Claude Code end its turn. On failure, write the first error lines to stderr and exit 2
# so Claude Code fixes them. Allow the stop after 3 blocked attempts per session to avoid infinite loops.
set -u
. "$(dirname "$0")/lib.sh"

# Strictly Claude Code only (Grok CLI also loads .claude/settings.json; ignore non-Claude harnesses).
[ "$AGENT" = claude ] || exit 0
[ -n "$REPO" ] || exit 0
git -C "$REPO" rev-parse --is-inside-work-tree > /dev/null 2>&1 || exit 0

is_ts_path() {
  local p=${1#\"}
  p=${p%\"}
  case "$p" in *.ts | *.tsx | *.mts | *.cts) return 0 ;; esac
  return 1
}

# Run only when there are uncommitted TypeScript changes (staged, unstaged, or untracked).
has_ts=0
while IFS= read -r line; do
  [ -n "$line" ] || continue
  path=${line#???}
  case "$path" in
    *" -> "*)
      if is_ts_path "${path%% -> *}" || is_ts_path "${path##* -> }"; then has_ts=1; break; fi
      ;;
    *)
      if is_ts_path "$path"; then has_ts=1; break; fi
      ;;
  esac
done < <(git -C "$REPO" -c core.quotepath=false status --porcelain 2>/dev/null)
[ "$has_ts" -eq 1 ] || exit 0

# Per-session block cap (3 blocked attempts per session).
safe_sid=$(printf '%s' "$SID" | tr -cd 'A-Za-z0-9._-')
[ -n "$safe_sid" ] || safe_sid=unknown
state_dir=${STOP_VERIFY_STATE_DIR:-${TMPDIR:-/tmp}}
counter="$state_dir/stop-verify-$safe_sid"
count=0
if [ -f "$counter" ]; then
  raw=$(cat "$counter" 2>/dev/null)
  case "$raw" in '' | *[!0-9]*) count=0 ;; *) count=$raw ;; esac
fi
[ "$count" -ge 3 ] && exit 0

log=$(mktemp "${TMPDIR:-/tmp}/stop-verify-out.XXXXXX")
trap 'rm -f "$log"' EXIT

if [ -n "${STOP_VERIFY_CMD:-}" ]; then
  (cd "$REPO" && bash -c "$STOP_VERIFY_CMD") > "$log" 2>&1
  rc=$?
else
  (cd "$REPO" && pnpm nx:local affected -t lint typecheck --skip-nx-cache --output-style=stream) > "$log" 2>&1
  rc=$?
fi

[ "$rc" -eq 0 ] && exit 0

next=$((count + 1))
printf '%s\n' "$next" > "$counter"

{
  printf 'Stop blocked (%d/3): affected lint/typecheck failed with uncommitted TypeScript changes.\n' "$next"
  sed -n '1,40p' "$log"
  total=$(wc -l < "$log")
  if [ "$total" -gt 40 ]; then
    printf '... (%d more lines; rerun pnpm nx:local affected -t lint typecheck --skip-nx-cache --output-style=stream for full output)\n' "$((total - 40))"
  fi
} >&2
exit 2
