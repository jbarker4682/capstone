#!/usr/bin/env bash
# Owner approval records (ADR 0072, 0087). Usage:
#   approval.sh code <plan file>    prints the plan's approval code: the first 8 hex characters of its SHA-256
#   approval.sh record              Claude Code UserPromptSubmit, Antigravity PreInvocation: records the approvals
#                                   on the lines of the owner's message that are exactly "approve <code>"; never
#                                   blocks a message
#   approval.sh approve <code>      one approval from the owner's terminal (.agents/bin/approve), for this checkout
#   approval.sh check <top> <path>  for gate-open.sh: exit 0 when the branch's record is valid and lists <path>
#   approval.sh check <top> --commit       exit 0 when the branch's record is valid; otherwise both print why, exit 1
#   approval.sh check <top> --gov-commit | --unknown   the same, for a commit in the governance root or for files the
#                                   command does not name. Without a record that covers it, check falls back to a
#                                   closed three-agent plan of the branch (ADR 0109; check_consensus), which never
#                                   covers --unknown or a protected path.
# A plan file is an exchange turn file (specs/**/reviews/*/NN-*.md, docs/issues/**/reviews/*/NN-*.md, under the
# governance root or, until spec 015's T024a, still in this checkout) or .agents/plans/<branch key>/*.md, holding
# exactly one fenced block whose info string is "files": the repo paths or globs the plan may change, a path under
# the governance root written gov:<path relative to it> (gov.sh). The record, .agents/approvals/<branch key>.json,
# holds the plan path (gov:<path> for a plan under the governance root), its SHA-256, the globs, HEAD, the governance
# repository's HEAD (govHead; empty while it has no commit) and the time, and is valid while the plan file is
# unchanged and neither HEAD has moved: one approval per commit, in either repository. A record written before
# govHead existed has none and is checked on HEAD alone.
# .agents/approvals/<branch key>.spent lists every code recorded on the branch, so a repeated message
# (Antigravity runs PreInvocation before every model call; a /loop repeats its prompt) never records twice.
# Several approve lines in one message approve in order (ADR 0087): the first becomes the record, the rest wait in
# .agents/approvals/<branch key>.queue.json; check promotes the next one once either HEAD has moved forward from the
# record's commits, only while its plan file is unchanged since the owner approved it. A newer message replaces the
# record and the queue. Both change only under flock on .agents/approvals/<branch key>.lock.
# The branch key is the branch name with / as -. Agents may run only "code"; deny-commands.sh refuses the rest.
set -u
here=$(cd "$(dirname "$0")" && pwd)
. "$here/gov.sh"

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

# is_plan_location <top> <plan name: a path relative to top, or gov:<path> under the governance root>
is_plan_location() {
  local key p
  key=$(branch_key "$1")
  case "$2" in
    .agents/plans/"$key"/*.md) [ -n "$key" ] ;;
    gov:specs/*/reviews/*/*.md | gov:docs/issues/*/reviews/*/*.md)
      # A turn file (turn 01 and up, any number of digits); a 00-* charter is not a plan
      p=$(turn_prefix "${2##*/}") || return 1
      [[ "$((10#$p))" -ge 1 ]] ;;
    *) return 1 ;;
  esac
}

# plans <top>: every plan file of the checkout (.agents/plans/) and of its governance root; critique run records are
# never walked.
plans() {
  local top=$1 key
  key=$(branch_key "$top")
  [ -n "$key" ] && [ -d "$top/.agents/plans/$key" ] && find "$top/.agents/plans/$key" -maxdepth 1 -type f -name '*.md'
  gov_dir "$top"
  # Turn files numbered 01 and up, with any number of digits (a 00-* charter is not a plan)
  [ -d "$GOV_DIR" ] &&
    find "$GOV_DIR/specs" "$GOV_DIR/docs/issues" -name critique-runs -prune -o -type f -path '*/reviews/*/*' \
      -regextype posix-extended -regex '.*/[0-9]{2,}-[^/]+\.md' ! -regex '.*/0+-[^/]*' -print 2>/dev/null
}

# plan_name <top> <plan file>: the name a record gives the plan: gov:<path> under the governance root, else the path
# relative to top.
plan_name() {
  gov_dir "$1"
  if in_gov "$2"; then gov_label "$2"; else printf '%s' "${2#"$1"/}"; fi
}

# plan_file <top> <plan name>: the file a record's plan name stands for.
plan_file() {
  gov_dir "$1"
  case "$2" in
    gov:*) printf '%s' "$GOV_DIR/${2#gov:}" ;;
    *) printf '%s' "$1/$2" ;;
  esac
}

# resolve <top> <code> [cached_hashes]: the one plan file with that code. Sets R_PLAN (its plan name), R_SHA and
# R_GLOBS; on a failure sets R_ERR and returns 1. Hashing all candidates in one batched sha256sum pass avoids forking
# thousands of subprocesses when a multi-code message resolves against hundreds of archived exchange turns.
hash_plans() {
  local top=$1
  plans "$top" | xargs -r -d '\n' sha256sum -- 2>/dev/null || true
}

resolve() {
  local top=$1 code=$2 hashes=${3:-} line h f match="" match_sha="" n=0 g name
  R_PLAN="" R_SHA="" R_GLOBS="" R_ERR=""
  [ -n "$hashes" ] || hashes=$(hash_plans "$top")
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    h=${line%% *}
    f=${line#*  }
    if [ "${h:0:8}" = "$code" ]; then
      match=$f
      match_sha=$h
      n=$((n + 1))
    fi
  done <<< "$hashes"
  if [ "$n" -eq 0 ]; then
    R_ERR="no plan file matches $code"
    # A missing governance root on an owner checkout: the plan may be an exchange turn file kept in it
    gov_dir "$top"
    gov_missing "$top" &&
      R_ERR="no plan file matches $code, and $GOV_MISSING_MSG, so the plans kept there cannot be read"
    return 1
  fi
  [ "$n" -gt 1 ] && { R_ERR="$n plan files match $code"; return 1; }
  name=$(plan_name "$top" "$match")
  R_GLOBS=$(files_block "$match") || { R_ERR="$name needs exactly one files block"; return 1; }
  [ -n "$R_GLOBS" ] || { R_ERR="the files block of $name is empty"; return 1; }
  while IFS= read -r g; do
    case "$g" in
      /* | *..* | gov:/*) R_ERR="$name lists $g; list paths relative to the repo, or gov:<path relative to the governance root>"; return 1 ;;
    esac
  done <<< "$R_GLOBS"
  R_SHA=$match_sha
  R_PLAN=$name
}

# entry <code>: the resolved plan as one JSON object without a head, for the record or the queue.
entry() {
  jq -cn --arg plan "$R_PLAN" --arg sha "$R_SHA" --arg code "$1" --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    --arg files "$R_GLOBS" '{plan: $plan, sha256: $sha, files: ($files | split("\n")), code: $code, approvedAt: $at}'
}

# write_json <file> <json> [head govHead]: written whole, then renamed; with a head, the record for that commit and
# for the governance repository's commit beside it (an empty govHead: it has no commit yet).
write_json() {
  if [ -n "${3:-}" ]; then jq --arg head "$3" --arg gov "${4:-}" '. + {head: $head, govHead: $gov}' <<< "$2"; else jq . <<< "$2"; fi > "$1.tmp" &&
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

# store <dir> <key> <head> <govHead> <entry...>: the first entry becomes the record for the two heads, the rest the
# queue (none: no queue); every entry's code is spent.
store() {
  local dir=$1 key=$2 head=$3 ghead=$4 queue
  shift 4
  queue=$dir/$key.queue.json
  write_json "$dir/$key.json" "$1" "$head" "$ghead" || { echo "approve: could not write the record"; return 1; }
  if [ $# -gt 1 ]; then
    write_json "$queue" "$(printf '%s\n' "${@:2}" | jq -sc .)" || { echo "approve: could not write the queue"; return 1; }
  else
    rm -f "$queue"
  fi
  printf '%s\n' "$@" | jq -r .code >> "$dir/$key.spent"
}

# approve_codes <top> <code...>: records the first code, queues the rest; prints the outcome; exit 0 when recorded.
approve_codes() {
  local top=$1 key dir spent head ghead code first="" fresh=() used=() failed=() entries=() queued=()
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
  gov_dir "$top"
  ghead=$(gov_head)
  # Hash every candidate plan once, then resolve every code so the queue never skips a plan between two others
  local hashes
  hashes=$(hash_plans "$top")
  for code in "${fresh[@]}"; do
    if resolve "$top" "$code" "$hashes"; then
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
  locked "$dir" "$key" store "$dir" "$key" "$head" "$ghead" "${entries[@]}" || { echo "approve: nothing recorded"; return 1; }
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

# promote <top> <record> <queue>: once HEAD, or the governance repository's HEAD, has moved forward from the
# record's commits, the first queued approval becomes the record for the two current heads, if its plan file is
# unchanged since the owner approved it; else the queue is cleared and the reason printed (exit 1).
promote() {
  local top=$1 rec=$2 queue=$3 head now ghead gnow first plan sha rest file moved=0
  [ -f "$queue" ] || return 0
  head=$(jq -r '.head // ""' "$rec" 2>/dev/null)
  now=$(git -C "$top" rev-parse HEAD 2>/dev/null) || return 0
  [ -n "$head" ] || return 0
  if [ "$head" != "$now" ]; then
    # Forward only: a reset or checkout to an older commit never promotes
    git -C "$top" merge-base --is-ancestor "$head" "$now" 2>/dev/null || return 0
    moved=1
  fi
  gov_dir "$top"
  gnow=$(gov_head)
  # A record written before govHead existed has none: only this checkout's HEAD moves it on
  if jq -e 'has("govHead")' "$rec" > /dev/null 2>&1; then
    ghead=$(jq -r '.govHead' "$rec" 2>/dev/null)
    if [ "$ghead" != "$gnow" ]; then
      # From no commit to a first one is forward; otherwise forward only, as above
      [ -z "$ghead" ] || git -C "$GOV_DIR" merge-base --is-ancestor "$ghead" "$gnow" 2>/dev/null || return 0
      moved=1
    fi
  fi
  [ "$moved" = 1 ] || return 0
  first=$(jq -c '.[0] // empty' "$queue" 2>/dev/null)
  [ -n "$first" ] || { rm -f "$queue"; return 0; }
  plan=$(jq -r '.plan' <<< "$first")
  sha=$(jq -r '.sha256' <<< "$first")
  file=$(plan_file "$top" "$plan")
  if ! { [ -f "$file" ] && [ "$(sha_of "$file")" = "$sha" ]; }; then
    rm -f "$queue"
    echo "the queued approval of $plan changed after its approval; the queue was cleared"
    return 1
  fi
  write_json "$rec" "$first" "$now" "$gnow" || return 0
  rest=$(jq -c '.[1:]' "$queue")
  if [ "$rest" = '[]' ]; then rm -f "$queue"; else write_json "$queue" "$rest"; fi
}

# check <top> <path relative to top | --commit>: exit 0 when the record is valid (and lists the path).
check() {
  local top=$1 target=$2 key rec plan sha head g file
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
  file=$(plan_file "$top" "$plan")
  { [ -n "$plan" ] && [ -f "$file" ] && [ "$(sha_of "$file")" = "$sha" ]; } ||
    { echo "the approved plan ${plan:-?} changed after its approval"; return 1; }
  [ "$(git -C "$top" rev-parse HEAD 2>/dev/null)" = "$head" ] ||
    { echo "the approval of $plan was used by a commit"; return 1; }
  # The governance repository's HEAD too: one approval covers one commit, in either repository. An empty govHead
  # means it had no commit yet; a record written before govHead existed has none and skips this.
  if jq -e 'has("govHead")' "$rec" > /dev/null 2>&1; then
    gov_dir "$top"
    [ "$(gov_head)" = "$(jq -r '.govHead' "$rec" 2>/dev/null)" ] ||
      { echo "the approval of $plan was used by a commit in the governance root"; return 1; }
  fi
  # A commit in either repository, or a write the command does not name: the owner's valid record covers it, as before
  case "$target" in --commit | --gov-commit | --unknown) return 0 ;; esac
  while IFS= read -r g; do
    [ -n "$g" ] || continue
    # A gov: path is covered only by a gov: glob, and a repo path only by a repo glob: * crosses /, so a glob such
    # as */handoff.md would otherwise cover gov:specs/x/handoff.md too
    case "$target" in
      gov:*) case "$g" in gov:*) ;; *) continue ;; esac ;;
      *) case "$g" in gov:*) continue ;; esac ;;
    esac
    # shellcheck disable=SC2053 # g is a glob from the plan's files block
    [[ $target == $g ]] && return 0
  done < <(jq -r '.files[]' "$rec" 2>/dev/null)
  echo "$target is not in the files block of the approved plan $plan"
  return 1
}

# is_protected_path <path relative to the capstone checkout>: true for the paths a consensus plan never covers, so
# only the owner's approve <code> does (ADR 0109): the constitution, ADRs, the agents' directives, hooks, skills,
# exchange and review tooling, agent and MCP settings, dependency manifests, Nx and TypeScript settings, the lint
# tool, every ESLint config and suppressions baseline, the Sonar settings, and CI.
is_protected_path() {
  case "$1" in
    .specify/memory/constitution.md | \
    docs/adrs/* | \
    AGENTS.md | CLAUDE.md | \
    docs/ai-workflow/standing-rules.md | \
    docs/ai-workflow/owner-communication.md | \
    .agents/hooks/* | .agents/hooks.json | .agents/bin/* | \
    .agents/skills/* | .agents/exchange/* | .agents/plugins/* | \
    .claude/settings.json | \
    .grok/* | \
    .greptile/* | \
    .githooks/* | \
    .cursor/rules/* | \
    .mcp.json | \
    tools/review/* | tools/lint/* | \
    *eslint-suppressions.json | *eslint-typed-suppressions.json | */eslint.config.* | \
    sonar-project.properties | \
    ai.config.json | \
    nx.json | pnpm-workspace.yaml | pnpm-lock.yaml | \
    package.json | */package.json | */project.json | \
    tsconfig.json | tsconfig.*.json | */tsconfig*.json | \
    .github/workflows/*)
      return 0 ;;
  esac
  return 1
}

# check_consensus <top> <path relative to top | gov:<path> | --commit | --gov-commit | --unknown>: exit 0 when an
# exchange of the branch's own governance folder is a closed three-agent plan that covers the target (ADR 0109): its
# Ring: names gemini, claude and grok; its last RING_SIZE agent turns are agreed, one per member, each with
# Escalation-Required: no, within three rounds; and the newest of them that holds a files block was written against
# the current HEAD of the repository the target is in (Base-Head, or Gov-Base-Head for the governance root), and
# lists the target. Never a protected path, and never a write the command does not name.
check_consensus() {
  local top=$1 target=$2 own d n i f st plan_turn stamp want g
  local -a turns agents seen
  [[ "$target" = --unknown ]] && return 1
  case "$target" in --* | gov:*) ;; *) is_protected_path "$target" && return 1 ;; esac
  gov_dir "$top"
  [[ -d "$GOV_DIR" ]] || return 1
  own=$(branch_gov_folder "$top" | head -n 1)
  [[ -n "$own" ]] || return 1
  for d in "$own"/reviews/*/; do
    [[ -d "$d" ]] || continue
    read_ring "$d" || continue
    [[ " ${RING_MEMBERS[*]} " == *" gemini "* && " ${RING_MEMBERS[*]} " == *" claude "* && " ${RING_MEMBERS[*]} " == *" grok "* ]] || continue
    mapfile -t turns < <(sorted_turns "$d" | awk -F '\t' '$1 >= 1 { print $2 }')
    n=${#turns[@]}
    [[ "$n" -gt 0 ]] || continue
    st=$(grep -E '^Status: ' "${turns[n - 1]}" | tail -n 1 | tr -d '\r')
    case "$st" in 'Status: your-turn' | 'Status: needs-owner') continue ;; esac
    # The agents' turns: trailing moved turns (a hand-over to another folder) and owner turns are not agreement
    while [[ "$n" -gt 0 && "$(grep -E '^Status: ' "${turns[n - 1]}" | tail -n 1 | tr -d '\r')" = 'Status: moved' ]]; do
      n=$((n - 1))
    done
    agents=()
    for ((i = 0; i < n; i++)); do
      f=${turns[i]}
      case "$f" in *-owner.md) continue ;; esac
      [[ "$(grep -E '^Status: ' "$f" | tail -n 1 | tr -d '\r')" = 'Status: moved' ]] && continue
      agents+=("$f")
    done
    n=${#agents[@]}
    # At most three rounds: an exchange that needed more is the owner's to approve
    { [[ "$n" -ge "$RING_SIZE" && "$n" -le $((3 * RING_SIZE)) ]]; } || continue
    seen=()
    plan_turn=""
    for ((i = n - RING_SIZE; i < n; i++)); do
      f=${agents[i]}
      [[ "$(grep -E '^Status: ' "$f" | tail -n 1 | tr -d '\r')" = 'Status: agreed' ]] || continue 2
      grep -qE '^Escalation-Required:[[:space:]]*no[[:space:]]*$' "$f" || continue 2
      g=$(grep -m 1 -E '^From:' "$f" | tr -d '\r')
      [[ $g =~ ^From:[[:space:]]*([a-z][a-z0-9-]*)[[:space:]]*$ ]] || continue 2
      g=${BASH_REMATCH[1]}
      [[ " ${RING_MEMBERS[*]} " == *" $g "* && " ${seen[*]} " != *" $g "* ]] || continue 2
      seen+=("$g")
      g=$(files_block "$f") && [[ -n "$g" ]] && plan_turn=$f
    done
    [[ -n "$plan_turn" ]] || continue
    # The plan was written against the current commit of the repository the target is in
    case "$target" in
      gov:* | --gov-commit)
        want=$(gov_head)
        stamp=$(grep -m 1 -E '^Gov-Base-Head:' "$plan_turn" | tr -d '\r')
        [[ $stamp =~ ^Gov-Base-Head:[[:space:]]*([0-9a-fA-F]{7,40})[[:space:]]*$ ]] || continue
        [[ -n "$want" && "$(git -C "$GOV_DIR" rev-parse --verify -q "${BASH_REMATCH[1]}^{commit}")" = "$want" ]] || continue ;;
      *)
        want=$(git -C "$top" rev-parse --verify -q HEAD)
        stamp=$(grep -m 1 -E '^Base-Head:' "$plan_turn" | tr -d '\r')
        [[ $stamp =~ ^Base-Head:[[:space:]]*([0-9a-fA-F]{7,40})[[:space:]]*$ ]] || continue
        [[ -n "$want" && "$(git -C "$top" rev-parse --verify -q "${BASH_REMATCH[1]}^{commit}")" = "$want" ]] || continue ;;
    esac
    case "$target" in --commit | --gov-commit) return 0 ;; esac
    while IFS= read -r g; do
      [[ -n "$g" ]] || continue
      # As in check: a gov: path only by a gov: glob, a repo path only by a repo glob
      case "$target" in
        gov:*) case "$g" in gov:*) ;; *) continue ;; esac ;;
        *) case "$g" in gov:*) continue ;; esac ;;
      esac
      # shellcheck disable=SC2053 # g is a glob from the plan's files block
      [[ $target == $g ]] && return 0
    done < <(files_block "$plan_turn")
  done
  return 1
}

case "${1:-}" in
  code)
    plan=${2:-}
    [ -f "$plan" ] || { echo "approval.sh code: no plan file $plan" >&2; exit 1; }
    plan=$(realpath -- "$plan")
    # A plan under the governance root belongs to the capstone checkout that holds this script: asked for the plan's
    # own checkout, git names the governance repository, which is on main and has no .agents/
    top=$(cd "$here/../.." && pwd -P)
    gov_dir "$top"
    if ! in_gov "$plan"; then
      top=$(git -C "$(dirname "$plan")" rev-parse --show-toplevel 2>/dev/null) || { echo "approval.sh code: $plan is not in a checkout" >&2; exit 1; }
    fi
    is_plan_location "$top" "$(plan_name "$top" "$plan")" ||
      { echo "approval.sh code: a plan file is an exchange turn file or .agents/plans/$(branch_key "$top")/*.md" >&2; exit 1; }
    files_block "$plan" > /dev/null || { echo "approval.sh code: $plan needs exactly one files block" >&2; exit 1; }
    code_of "$plan"
    echo ;;
  approve)
    # Run from inside the governance root, git would name the governance repository: the approval belongs to the
    # capstone checkout that holds this script
    top=$(cd "$here/../.." && pwd -P)
    gov_dir "$top"
    if ! in_gov "$(realpath -m -- "$PWD")"; then
      top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "approve: run it inside the checkout" >&2; exit 1; }
    fi
    approve "$top" "${2:-}" ;;
  check)
    # The owner's record first (ADR 0072, 0087); without one that covers the target, a closed three-agent plan of
    # the branch (ADR 0109). Its refusal reason is the owner record's.
    why=$(check "${2:-}" "${3:-}") && exit 0
    check_consensus "${2:-}" "${3:-}" && exit 0
    echo "$why"
    exit 1 ;;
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
    # A session working inside the governance root approves for the capstone checkout that holds this script
    top=$(cd "$here/../.." && pwd -P)
    gov_dir "$top"
    if ! in_gov "$(realpath -m -- "$base")"; then
      top=$(git -C "$base" rev-parse --show-toplevel 2>/dev/null) || reply ''
    fi
    out=$(approve_codes "$top" "${codes[@]}") && reply "$out"
    # Antigravity repeats the same last message before every model call; tell the agent only on the first.
    [ "$AGENT" = agy ] && [ "$(field '.invocationNum // 1')" != 1 ] && reply ''
    reply "$out" ;;
  *)
    echo "usage: approval.sh code <plan file> | record | approve <code> | check <top> <path|--commit|--gov-commit|--unknown>" >&2
    exit 1 ;;
esac
