#!/usr/bin/env bash
# Owner approval records (ADR 0072). Usage:
#   approval.sh code <plan file>    prints the plan's approval code: the first 8 hex characters of its SHA-256
#   approval.sh record              Claude Code UserPromptSubmit, Antigravity PreInvocation: records an approval when
#                                   the owner's whole message is "approve <code>"; never blocks a message
#   approval.sh approve <code>      the same step from the owner's terminal (.agents/bin/approve), for this checkout
#   approval.sh check <top> <path>  for gate-open.sh: exit 0 when the branch's record is valid and lists <path>
#   approval.sh check <top> --commit       exit 0 when the branch's record is valid; otherwise both print why, exit 1
# A plan file is an exchange turn file (specs/**/reviews/*/NN-*.md, docs/issues/**/reviews/*/NN-*.md) or
# .agents/plans/<branch key>/*.md, holding exactly one fenced block whose info string is "files": the repo paths or
# globs the plan may change. The record, .agents/approvals/<branch key>.json, holds the plan path, its SHA-256, the
# globs, HEAD and the time, and is valid while the plan file is unchanged and HEAD has not moved: one approval per
# commit. .agents/approvals/<branch key>.spent lists every code recorded on the branch, so a repeated message
# (Antigravity runs PreInvocation before every model call; a /loop repeats its prompt) never records twice.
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

# approve <top> <code>: writes the record; prints the outcome; exit 0 when recorded.
approve() {
  local top=$1 code key dir rec spent f match="" n=0 globs g head
  code=$(printf '%s' "$2" | tr 'A-F' 'a-f')
  [[ $code =~ ^[0-9a-f]{8}$ ]] || { echo "approve: a code is 8 hex characters"; return 1; }
  key=$(branch_key "$top")
  [ -n "$key" ] || { echo "approve: no branch is checked out"; return 1; }
  dir=$top/.agents/approvals
  rec=$dir/$key.json
  spent=$dir/$key.spent
  if [ -f "$spent" ] && grep -qx -- "$code" "$spent"; then
    echo "approve: $code was already used on this branch; the next step needs a new plan file"
    return 1
  fi
  while IFS= read -r f; do
    [ "$(code_of "$f")" = "$code" ] && { match=$f; n=$((n + 1)); }
  done < <(plans "$top")
  [ "$n" -eq 0 ] && { echo "approve: no plan file matches $code"; return 1; }
  [ "$n" -gt 1 ] && { echo "approve: $n plan files match $code"; return 1; }
  globs=$(files_block "$match") || { echo "approve: ${match#"$top"/} needs exactly one files block"; return 1; }
  [ -n "$globs" ] || { echo "approve: the files block of ${match#"$top"/} is empty"; return 1; }
  while IFS= read -r g; do
    case "$g" in /* | *..*) echo "approve: ${match#"$top"/} lists $g; list paths relative to the repo"; return 1 ;; esac
  done <<< "$globs"
  head=$(git -C "$top" rev-parse HEAD 2>/dev/null) || { echo "approve: the branch has no commit yet"; return 1; }
  mkdir -p "$dir"
  jq -n --arg plan "${match#"$top"/}" --arg sha "$(sha_of "$match")" --arg head "$head" --arg code "$code" \
    --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --arg files "$globs" \
    '{plan: $plan, sha256: $sha, files: ($files | split("\n")), head: $head, code: $code, approvedAt: $at}' \
    > "$rec.tmp" && mv "$rec.tmp" "$rec" || { echo "approve: could not write $rec"; return 1; }
  printf '%s\n' "$code" >> "$spent"
  printf 'approval recorded for %s (code %s, at commit %s); it covers: %s\n' "${match#"$top"/}" "$code" "${head:0:7}" \
    "$(printf '%s' "$globs" | paste -sd ' ')"
}

# check <top> <path relative to top | --commit>: exit 0 when the record is valid (and lists the path).
check() {
  local top=$1 target=$2 key rec plan sha head g
  key=$(branch_key "$top")
  rec=$top/.agents/approvals/$key.json
  { [ -n "$key" ] && [ -f "$rec" ]; } || { echo "no owner approval is recorded on this branch"; return 1; }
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
    text=${PROMPT#"${PROMPT%%[![:space:]]*}"}
    text=${text%"${text##*[![:space:]]}"}
    [[ $text =~ ^[Aa][Pp][Pp][Rr][Oo][Vv][Ee][[:space:]]+([0-9A-Fa-f]{8})$ ]] || reply ''
    code=${BASH_REMATCH[1]}
    base=$(field '.cwd // ""')
    [ -n "$base" ] || base=${REPO:-$PWD}
    top=$(git -C "$base" rev-parse --show-toplevel 2>/dev/null) || reply ''
    out=$(approve "$top" "$code") && reply "$out"
    # Antigravity repeats the same last message before every model call; tell the agent only on the first.
    [ "$AGENT" = agy ] && [ "$(field '.invocationNum // 1')" != 1 ] && reply ''
    reply "$out" ;;
  *)
    echo "usage: approval.sh code <plan file> | record | approve <code> | check <top> <path|--commit>" >&2
    exit 1 ;;
esac
