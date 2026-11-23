#!/usr/bin/env bash
# Owner approval records (ADR 0072, 0087). Usage:
#   approval.sh code <plan file>    prints the plan's approval code: the first 8 hex characters of its SHA-256
#   approval.sh record              Claude Code UserPromptSubmit, Antigravity PreInvocation: records the approvals
#                                   on the lines of the owner's message that are exactly "approve <code>"; never
#                                   blocks a message
#   approval.sh approve <code>      one approval from the owner's terminal (.agents/bin/approve), for this checkout
#   approval.sh check <top> <path>  for gate-open.sh: exit 0 when the branch's record is valid and lists <path>
#   approval.sh check <top> --commit       exit 0 when the branch's record is valid; otherwise both print why, exit 1
# A plan file is an exchange turn file (specs/**/reviews/*/NN-*.md, docs/issues/**/reviews/*/NN-*.md) or
# .agents/plans/<branch key>/*.md, holding exactly one fenced block whose info string is "files": the repo paths or
# globs the plan may change. The record, .agents/approvals/<branch key>.json, holds the plan path, its SHA-256, the
# globs, HEAD and the time, and is valid while the plan file is unchanged and HEAD has not moved: one approval per
# commit. .agents/approvals/<branch key>.spent lists every code recorded on the branch, so a repeated message
# (Antigravity runs PreInvocation before every model call; a /loop repeats its prompt) never records twice.
# Several approve lines in one message approve in order (ADR 0087): the first becomes the record, the rest wait in
# .agents/approvals/<branch key>.queue.json; check promotes the next one once HEAD has moved forward from the
# record's commit, only while its plan file is unchanged since the owner approved it. A newer message replaces the
# record and the queue. Both change only under flock on .agents/approvals/<branch key>.lock.
# The branch key is the branch name with / as -. Agents may run only "code"; deny-commands.sh refuses the rest.
set -u
here=$(cd "$(dirname "$0")" && pwd)

branch_key() { local b; b=$(git -C "$1" branch --show-current 2>/dev/null); printf '%s' "${b//\//-}"; }
sha_of() { local h; h=$(sha256sum -- "$1" 2>/dev/null) || return 1; printf '%s' "${h%% *}"; }
code_of() { local h; h=$(sha_of "$1") || return 1; printf '%s' "${h:0:8}"; }

# files_block <plan>: the globs listed in its one files block (blank lines and # comments skipped); fails unless the
# file has exactly one closed files block.
files_block() {
  awk '
    /^```files[[:space:]]*$/ { if (inside) bad = 1; inside = 1; seen++; next }
    inside && /^```[[:space:]]*$/ { inside = 0; next }
    inside { sub(/^[[:space:]]+/, ""); sub(/[[:space:]]+$/, ""); if ($0 != "" && $0 !~ /^#/) print }
    END { if (seen != 1 || inside || bad) exit 1 }
  ' "$1"
}

# is_plan_location <top> <path relative to top>
is_plan_location() {
  local key
  key=$(branch_key "$1")
  case "$2" in
    .agents/plans/"$key"/*.md) [ -n "$key" ] ;;
    specs/*/reviews/*/[0-9][0-9]-*.md | docs/issues/*/reviews/*/[0-9][0-9]-*.md) return 0 ;;
    *) return 1 ;;
  esac
}

# plans <top>: every plan file of the checkout; critique run records are never walked.
plans() {
  local top=$1 key
  key=$(branch_key "$top")
  [ -n "$key" ] && [ -d "$top/.agents/plans/$key" ] && find "$top/.agents/plans/$key" -maxdepth 1 -type f -name '*.md'
  find "$top/specs" "$top/docs/issues" -name critique-runs -prune -o -type f -path '*/reviews/*/[0-9][0-9]-*.md' -print 2>/dev/null
}

# resolve <top> <code>: the one plan file with that code. Sets R_PLAN (relative to top), R_SHA and R_GLOBS; on a
# failure sets R_ERR and returns 1.
resolve() {
  local top=$1 code=$2 f match="" n=0 g
  R_PLAN="" R_SHA="" R_GLOBS="" R_ERR=""
  while IFS= read -r f; do
    [ "$(code_of "$f")" = "$code" ] && { match=$f; n=$((n + 1)); }
  done < <(plans "$top")
  [ "$n" -eq 0 ] && { R_ERR="no plan file matches $code"; return 1; }
  [ "$n" -gt 1 ] && { R_ERR="$n plan files match $code"; return 1; }
  R_GLOBS=$(files_block "$match") || { R_ERR="${match#"$top"/} needs exactly one files block"; return 1; }
  [ -n "$R_GLOBS" ] || { R_ERR="the files block of ${match#"$top"/} is empty"; return 1; }
  while IFS= read -r g; do
    case "$g" in /* | *..*) R_ERR="${match#"$top"/} lists $g; list paths relative to the repo"; return 1 ;; esac
  done <<< "$R_GLOBS"
  R_SHA=$(sha_of "$match")
  R_PLAN=${match#"$top"/}
}

# entry <code>: the resolved plan as one JSON object without a head, for the record or the queue.
entry() {
  jq -cn --arg plan "$R_PLAN" --arg sha "$R_SHA" --arg code "$1" --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    --arg files "$R_GLOBS" '{plan: $plan, sha256: $sha, files: ($files | split("\n")), code: $code, approvedAt: $at}'
}

# write_json <file> <json> [head]: written whole, then renamed; with a head, the record for that commit.
write_json() {
  if [ -n "${3:-}" ]; then jq --arg head "$3" '. + {head: $head}' <<< "$2"; else jq . <<< "$2"; fi > "$1.tmp" &&
    mv "$1.tmp" "$1"
}

covers() { printf '%s' "$R_GLOBS" | paste -sd ' '; }

# locked <dir> <key> <command...>: runs the command while holding the branch's approval lock, so the record and the
# queue change for one caller at a time (#297); exit 3 when the lock cannot be had.
locked() {
  local dir=$1 key=$2
  shift 2
  command -v flock > /dev/null 2>&1 || { echo "flock (util-linux) is missing, so the approval record cannot be locked"; return 3; }
  mkdir -p "$dir" || return 3
  (
    flock -w 10 9 || { echo "the approval record is locked; retry"; exit 3; }
    "$@"
  ) 9> "$dir/$key.lock"
}

# store <dir> <key> <head> <entry...>: the first entry becomes the record for head, the rest the queue (none: no
# queue); every entry's code is spent.
store() {
  local dir=$1 key=$2 head=$3 queue
  shift 3
  queue=$dir/$key.queue.json
  write_json "$dir/$key.json" "$1" "$head" || { echo "approve: could not write the record"; return 1; }
  if [ $# -gt 1 ]; then
    write_json "$queue" "$(printf '%s\n' "${@:2}" | jq -sc .)" || { echo "approve: could not write the queue"; return 1; }
  else
    rm -f "$queue"
  fi
  printf '%s\n' "$@" | jq -r .code >> "$dir/$key.spent"
}

# approve_codes <top> <code...>: records the first code, queues the rest; prints the outcome; exit 0 when recorded.
approve_codes() {
  local top=$1 key dir spent head code first="" fresh=() used=() failed=() entries=() queued=()
  shift
  key=$(branch_key "$top")
  [ -n "$key" ] || { echo "approve: no branch is checked out"; return 1; }
  dir=$top/.agents/approvals
  spent=$dir/$key.spent
  for code in "$@"; do
    if [ -f "$spent" ] && grep -qx -- "$code" "$spent"; then used+=("$code"); else fresh+=("$code"); fi
  done
  [ ${#used[@]} -gt 0 ] && echo "approve: ${used[*]} already used on this branch; the next step needs a new plan file"
  [ ${#fresh[@]} -gt 0 ] || return 1
  head=$(git -C "$top" rev-parse HEAD 2>/dev/null) || { echo "approve: the branch has no commit yet"; return 1; }
  # Every code must resolve, so the queue never skips a plan the owner meant to come between two others
  for code in "${fresh[@]}"; do
    if resolve "$top" "$code"; then
      entries+=("$(entry "$code")")
      if [ -z "$first" ]; then first="$R_PLAN (code $code, at commit ${head:0:7}); it covers: $(covers)"; else queued+=("$R_PLAN ($code)"); fi
    else
      failed+=("$code: $R_ERR")
    fi
  done
  if [ ${#failed[@]} -gt 0 ]; then
    printf 'approve: nothing recorded: %s\n' "${failed[@]}"
    return 1
  fi
  locked "$dir" "$key" store "$dir" "$key" "$head" "${entries[@]}" || { echo "approve: nothing recorded"; return 1; }
  local list="" item
  for item in "${queued[@]}"; do list+="${list:+, }$item"; done
  printf 'approval recorded for %s%s\n' "$first" "${list:+; queued after it: $list}"
}

# approve <top> <code>: the terminal's single approval; it replaces the record and clears any queue.
approve() {
  local code
  code=$(printf '%s' "$2" | tr 'A-F' 'a-f')
  [[ $code =~ ^[0-9a-f]{8}$ ]] || { echo "approve: a code is 8 hex characters"; return 1; }
  approve_codes "$1" "$code"
}

# promote <top> <record> <queue>: once HEAD has moved forward from the record's commit, the first queued approval
# becomes the record, if its plan file is unchanged since the owner approved it; else the queue is cleared and the
# reason printed (exit 1).
promote() {
  local top=$1 rec=$2 queue=$3 head now first plan sha rest
  [ -f "$queue" ] || return 0
  head=$(jq -r '.head // ""' "$rec" 2>/dev/null)
  now=$(git -C "$top" rev-parse HEAD 2>/dev/null) || return 0
  [ -n "$head" ] && [ "$head" != "$now" ] || return 0
  # Forward only: a reset or checkout to an older commit never promotes
  git -C "$top" merge-base --is-ancestor "$head" "$now" 2>/dev/null || return 0
  first=$(jq -c '.[0] // empty' "$queue" 2>/dev/null)
  [ -n "$first" ] || { rm -f "$queue"; return 0; }
  plan=$(jq -r '.plan' <<< "$first")
  sha=$(jq -r '.sha256' <<< "$first")
  if ! { [ -f "$top/$plan" ] && [ "$(sha_of "$top/$plan")" = "$sha" ]; }; then
    rm -f "$queue"
    echo "the queued approval of $plan changed after its approval; the queue was cleared"
    return 1
  fi
  write_json "$rec" "$first" "$now" || return 0
  rest=$(jq -c '.[1:]' "$queue")
  if [ "$rest" = '[]' ]; then rm -f "$queue"; else write_json "$queue" "$rest"; fi
}

# check <top> <path relative to top | --commit>: exit 0 when the record is valid (and lists the path).
check() {
  local top=$1 target=$2 key rec plan sha head g
  key=$(branch_key "$top")
  rec=$top/.agents/approvals/$key.json
  { [ -n "$key" ] && [ -f "$rec" ]; } || { echo "no owner approval is recorded on this branch"; return 1; }
  # Under the lock, promote reads the record and the queue again, so two checks at once promote once (#297)
  if [ -f "$top/.agents/approvals/$key.queue.json" ]; then
    locked "$top/.agents/approvals" "$key" promote "$top" "$rec" "$top/.agents/approvals/$key.queue.json" || return 1
  fi
  plan=$(jq -r '.plan // ""' "$rec" 2>/dev/null)
  sha=$(jq -r '.sha256 // ""' "$rec" 2>/dev/null)
  head=$(jq -r '.head // ""' "$rec" 2>/dev/null)
  { [ -n "$plan" ] && [ -f "$top/$plan" ] && [ "$(sha_of "$top/$plan")" = "$sha" ]; } ||
    { echo "the approved plan ${plan:-?} changed after its approval"; return 1; }
  [ "$(git -C "$top" rev-parse HEAD 2>/dev/null)" = "$head" ] ||
    { echo "the approval of $plan was used by a commit"; return 1; }
  [ "$target" = --commit ] && return 0
  while IFS= read -r g; do
    # shellcheck disable=SC2053 # g is a glob from the plan's files block
    [ -n "$g" ] && [[ $target == $g ]] && return 0
  done < <(jq -r '.files[]' "$rec" 2>/dev/null)
  echo "$target is not in the files block of the approved plan $plan"
  return 1
}

case "${1:-}" in
  code)
    plan=${2:-}
    [ -f "$plan" ] || { echo "approval.sh code: no plan file $plan" >&2; exit 1; }
    plan=$(realpath -- "$plan")
    top=$(git -C "$(dirname "$plan")" rev-parse --show-toplevel 2>/dev/null) || { echo "approval.sh code: $plan is not in a checkout" >&2; exit 1; }
    is_plan_location "$top" "${plan#"$top"/}" ||
      { echo "approval.sh code: a plan file is an exchange turn file or .agents/plans/$(branch_key "$top")/*.md" >&2; exit 1; }
    files_block "$plan" > /dev/null || { echo "approval.sh code: $plan needs exactly one files block" >&2; exit 1; }
    code_of "$plan"
    echo ;;
  approve)
    top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "approve: run it inside the checkout" >&2; exit 1; }
    approve "$top" "${2:-}" ;;
  check)
    check "${2:-}" "${3:-}" ;;
  record)
    GUARD_FAIL_OPEN=1
    . "$here/lib.sh"
    reply() {
      if [ "$AGENT" = agy ]; then
        if [ -n "$1" ]; then jq -cn --arg m "$1" '{injectSteps: [{systemMessage: {systemMessage: $m}}]}'; else printf '{}\n'; fi
      elif [ -n "$1" ]; then
        printf '%s\n' "$1"
      fi
      exit 0
    }
    # Each line that is exactly "approve <code>" (case and surrounding spaces aside) counts, once, in message order;
    # a code inside other text never does (ADR 0087)
    codes=()
    while IFS= read -r line; do
      line=${line#"${line%%[![:space:]]*}"}
      line=${line%"${line##*[![:space:]]}"}
      [[ $line =~ ^[Aa][Pp][Pp][Rr][Oo][Vv][Ee][[:space:]]+([0-9A-Fa-f]{8})$ ]] || continue
      code=${BASH_REMATCH[1],,}
      [[ " ${codes[*]} " == *" $code "* ]] || codes+=("$code")
    done <<< "$PROMPT"
    [ ${#codes[@]} -gt 0 ] || reply ''
    base=$(field '.cwd // ""')
    [ -n "$base" ] || base=${REPO:-$PWD}
    top=$(git -C "$base" rev-parse --show-toplevel 2>/dev/null) || reply ''
    out=$(approve_codes "$top" "${codes[@]}") && reply "$out"
    # Antigravity repeats the same last message before every model call; tell the agent only on the first.
    [ "$AGENT" = agy ] && [ "$(field '.invocationNum // 1')" != 1 ] && reply ''
    reply "$out" ;;
  *)
    echo "usage: approval.sh code <plan file> | record | approve <code> | check <top> <path|--commit>" >&2
    exit 1 ;;
esac
