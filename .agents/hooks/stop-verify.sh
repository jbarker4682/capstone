#!/usr/bin/env bash
# Stop hook for Claude Code only (ADR 0111): when the repository has uncommitted TypeScript changes, run lint and
# typecheck on the projects those changes affect before letting Claude Code end its turn. On failure, write the error
# lines to stderr and exit 2 so Claude Code fixes them. Allow one stop after 3 blocked attempts in a row, which also
# resets the count; a pass resets it too.
set -u
. "$(dirname "$0")/lib.sh"

# Strictly Claude Code only (Grok CLI also loads .claude/settings.json; ignore non-Claude harnesses).
[[ "$AGENT" = claude ]] || exit 0
[[ -n "$REPO" ]] || exit 0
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
  [[ -n "$line" ]] || continue
  path=${line#???}
  case "$path" in
    *" -> "*)
      if is_ts_path "${path%% -> *}" || is_ts_path "${path##* -> }"; then has_ts=1; break; fi
      ;;
    *)
      if is_ts_path "$path"; then has_ts=1; break; fi
      ;;
  esac
done < <(git -C "$REPO" -c core.quotepath=false status --porcelain --untracked-files=all 2>/dev/null)
[[ "$has_ts" -eq 1 ]] || exit 0

# Block cap: 3 blocked attempts in a row per session; a passing check clears the count.
safe_sid=$(printf '%s' "$SID" | tr -cd 'A-Za-z0-9._-')
[[ -n "$safe_sid" ]] || safe_sid=unknown
if [[ -n "${STOP_VERIFY_STATE_DIR:-}" ]]; then
  state_dir=$STOP_VERIFY_STATE_DIR
else
  state_dir=$(git -C "$REPO" rev-parse --path-format=absolute --git-path stop-verify)
fi
install -d -m 0700 "$state_dir" || exit 0
counter="$state_dir/stop-verify-$safe_sid"
count=0
if [[ -f "$counter" && ! -L "$counter" ]]; then
  raw=$(cat "$counter" 2>/dev/null)
  case "$raw" in '' | *[!0-9]*) count=0 ;; *) count=$raw ;; esac
fi
# After 3 blocks, allow this one stop and clear the count, so the next failing stop is checked again (ADR 0111)
if [[ "$count" -ge 3 ]]; then
  rm -f "$counter"
  exit 0
fi

log=$(mktemp "${TMPDIR:-/tmp}/stop-verify-out.XXXXXX")
trap 'rm -f "$log"' EXIT

if [[ -n "${STOP_VERIFY_CMD:-}" ]]; then
  (cd "$REPO" && bash -c "$STOP_VERIFY_CMD") > "$log" 2>&1
  rc=$?
else
  (cd "$REPO" && pnpm nx:local affected --base=HEAD -t lint typecheck --output-style=static) > "$log" 2>&1
  rc=$?
fi

if [[ "$rc" -eq 0 ]]; then
  rm -f "$counter"
  exit 0
fi

next=$((count + 1))
counter_tmp=$(mktemp "$state_dir/counter.XXXXXX") && printf '%s\n' "$next" > "$counter_tmp" && mv -f "$counter_tmp" "$counter"

{
  printf 'Stop blocked (%d/3): affected lint/typecheck failed with uncommitted TypeScript changes.\n' "$next"
  # nx prints passing tasks first: keep the error lines, else the end of the log
  errors=$(sed 's/\x1b\[[0-9;]*m//g' "$log" | grep -E '^/.*\.[cm]?tsx?$|error TS[0-9]+:|^ *[0-9]+:[0-9]+ +error ' | head -n 40)
  if [[ -n "$errors" ]]; then printf '%s\n' "$errors"; else tail -n 40 "$log"; fi
  printf 'Full output: pnpm nx:local affected --base=HEAD -t lint typecheck --output-style=static\n'
} >&2
exit 2
