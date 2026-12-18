# Governance root helpers for the agent hooks (spec 015, contracts/governance-logs-layout.md; ADR 0058).
# Sourced by lib.sh, approval.sh and gate-open.sh. It only defines functions: approval.sh and gate-open.sh's list mode
# run without lib.sh, which reads the hook's input as soon as it is sourced.
# The governance root is the checkout of the private capstone-governance-logs repository, where the agents' working
# records live (hand-offs, exchange turns, critique records): <capstone checkout>/.governance, unless
# CAPSTONE_GOVERNANCE_DIR names another path (a relative one is read from the capstone checkout). A path inside it is
# named gov:<path relative to it> in gate messages, plan files and approval records.

# gov_dir <capstone checkout>: sets GOV_DIR (absolute) and GOV_EXPLICIT (1 when CAPSTONE_GOVERNANCE_DIR names it).
# Every other function here reads GOV_DIR, so this one runs first.
gov_dir() {
  local v=${CAPSTONE_GOVERNANCE_DIR:-}
  if [ -n "$v" ]; then
    GOV_EXPLICIT=1
    case "$v" in /*) ;; *) v=$1/$v ;; esac
  else
    GOV_EXPLICIT=0
    v=$1/.governance
  fi
  GOV_DIR=$(realpath -m -- "$v")
}

# in_gov <absolute path>: true when the path is the governance root or inside it.
in_gov() {
  case "$1" in "$GOV_DIR" | "$GOV_DIR"/*) return 0 ;; esac
  return 1
}

# gov_label <absolute path inside the governance root>: its gov: name.
gov_label() { printf 'gov:%s' "${1#"$GOV_DIR"/}"; }

# turn_prefix <file name>: prints the turn number of an exchange turn file <NN>-<rest>.md, or of the temporary name
# .<NN>-<rest>.md.tmp it is written under (agent-exchange.md, Turn files): two or more ASCII digits, so turn 100 sorts
# after 99; fails for any other name (11a-notes.md, 1-x.md, -x.md).
turn_prefix() {
  local n=$1 p rest
  case "$n" in .*.md.tmp) n=${n#.}; n=${n%.tmp} ;; esac
  case "$n" in *-*.md) ;; *) return 1 ;; esac
  p=${n%%-*}
  rest=${n#*-}
  rest=${rest%.md}
  [ -n "$rest" ] || return 1
  [[ $p =~ ^[0-9]{2,}$ ]] || return 1
  printf '%s' "$p"
}

# gov_turn <gov: name>: true for an exchange turn file, or the temporary name a turn is written under before it is
# renamed into place (agent-exchange.md, Turn files), directly in a reviews/<topic>/ folder of a spec or an issue.
gov_turn() {
  local name=${1##*/} dir=${1%/*}
  turn_prefix "$name" > /dev/null || return 1
  case "$dir" in gov:specs/*/reviews/* | gov:docs/issues/*/reviews/*) ;; *) return 1 ;; esac
  case "${dir##*/reviews/}" in */*) return 1 ;; esac
  return 0
}

# branch_gov_folder <capstone checkout>: the governance folder of the checkout's branch, under GOV_DIR: specs/<NNN>-*
# on a branch named <NNN>-*, or on issue/<N>-<slug> the first folder named issues/<N>-<slug> (where its hand-off
# lives). Prints nothing on any other branch.
branch_gov_folder() {
  local b d
  b=$(git -C "$1" branch --show-current 2>/dev/null)
  case "$b" in
    [0-9][0-9][0-9]-*) for d in "$GOV_DIR"/specs/"${b%%-*}"-*; do [ -d "$d" ] && printf '%s\n' "$d"; done ;;
    issue/*) find "$GOV_DIR/specs" "$GOV_DIR/docs/issues" -name critique-runs -prune -o -type d -path "*/issues/${b#issue/}" -print 2>/dev/null | head -n 1 ;;
  esac
}

# sorted_turns <exchange folder>: one line per turn file in it, "<turn number><TAB><path>", in number order (10#,
# so 09 < 10 < 100); names turn_prefix refuses are left out. The 00-* charter has number 0.
sorted_turns() {
  local d=${1%/}/ f p
  for f in "$d"[0-9][0-9]*-*.md; do
    [ -f "$f" ] || continue
    p=$(turn_prefix "${f##*/}") || continue
    printf '%s\t%s\n' "$((10#$p))" "$f"
  done | sort -t $'\t' -k1,1n -k2,2
}

# read_ring <exchange folder>: reads the folder's "Ring: <agent> <agent>..." line from 00-charter.md, else from its
# turn 01 (agent-exchange.md, Rings). Sets RING_MEMBERS (each agent once) and RING_SIZE. Returns 0 for a ring of two or
# more agents, 1 when there is no Ring: line (a two-agent exchange, RING_SIZE 1), 2 when the line is malformed.
read_ring() {
  local d=${1%/}/ f line m
  RING_MEMBERS=()
  RING_SIZE=1
  if [ -f "${d}00-charter.md" ]; then
    f=${d}00-charter.md
  else
    f=$(sorted_turns "$d" | awk -F '\t' '$1 == 1 { print $2; exit }')
  fi
  [ -n "$f" ] || return 1
  line=$(grep -m 1 -E '^Ring:' "$f" | tr -d '\r')
  [ -n "$line" ] || return 1
  [[ $line =~ ^Ring:[[:space:]]+[a-z][a-z0-9-]*([[:space:]]+[a-z][a-z0-9-]*)+[[:space:]]*$ ]] || return 2
  for m in ${line#Ring:}; do
    [[ " ${RING_MEMBERS[*]} " == *" $m "* ]] || RING_MEMBERS+=("$m")
  done
  RING_SIZE=${#RING_MEMBERS[@]}
  [ "$RING_SIZE" -ge 2 ] || return 2
  return 0
}

# has_owner_approvals <capstone checkout>: true when local owner approval records exist in the checkout (not an
# external public clone).
has_owner_approvals() {
  compgen -G "$1/.agents/approvals/*.json" > /dev/null 2>&1
}

# gov_missing <capstone checkout>: true when the governance root is absent on a misconfigured owner checkout
# (CAPSTONE_GOVERNANCE_DIR set explicitly, or local .agents/approvals/*.json exists). Sets GOV_MISSING_MSG.
gov_missing() {
  GOV_MISSING_MSG=""
  [ -d "$GOV_DIR" ] && return 1
  if [ "$GOV_EXPLICIT" = 1 ]; then
    GOV_MISSING_MSG="CAPSTONE_GOVERNANCE_DIR names $GOV_DIR, which does not exist"
    return 0
  fi
  if has_owner_approvals "$1"; then
    GOV_MISSING_MSG="the governance root $GOV_DIR is missing while local approval records exist in .agents/approvals/"
    return 0
  fi
  return 1
}

# is_gov_path <path relative to capstone root>: true when the path matches any governance archive glob of spec 015
# (quickstart.md §1.4, contracts/governance-logs-layout.md §4). Writes to these paths belong in $GOV_DIR, never here.
is_gov_path() {
  case "$1" in
    specs/*/critique-runs | specs/*/critique-runs/* | \
    specs/*/consults | specs/*/consults/* | \
    consults | consults/* | \
    specs/*/reviews | specs/*/reviews/* | \
    specs/*/checklists | specs/*/checklists/* | \
    specs/*/issues | specs/*/issues/* | \
    specs/*/critique.md | specs/*/critique.md.lock | \
    specs/*/handoff.md | specs/*/resolution.md | \
    docs/issues | docs/issues/*)
      return 0 ;;
  esac
  return 1
}

# gov_head: prints the governance repository's HEAD commit; nothing when it has no commit yet, or when the root is
# missing or not a repository of its own. Never "git rev-parse HEAD": with no commit yet it prints the word HEAD.
gov_head() {
  [ -d "$GOV_DIR" ] || return 0
  [ "$(git -C "$GOV_DIR" rev-parse --show-toplevel 2>/dev/null)" = "$GOV_DIR" ] || return 0
  git -C "$GOV_DIR" rev-parse --verify -q HEAD 2>/dev/null
  return 0
}
