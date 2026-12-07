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

# gov_turn <gov: name>: true for an exchange turn file, or the temporary name a turn is written under before it is
# renamed into place (agent-exchange.md, Turn files), directly in a reviews/<topic>/ folder of a spec or an issue.
gov_turn() {
  local name=${1##*/} dir=${1%/*}
  case "$name" in [0-9][0-9]-*.md | .[0-9][0-9]-*.md.tmp) ;; *) return 1 ;; esac
  case "$dir" in gov:specs/*/reviews/* | gov:docs/issues/*/reviews/*) ;; *) return 1 ;; esac
  case "${dir##*/reviews/}" in */*) return 1 ;; esac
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
