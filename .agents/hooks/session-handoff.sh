#!/usr/bin/env bash
# SessionStart: point a new session at the current branch's hand-off (ADR 0054) and the commits made since it last
# changed, then print the rules card (ADR 0066): the hard rules, how to report to the owner, and the open gates.
# Claude Code runs it at startup, resume, clear and after a context reset, so a summary cannot carry the agent past
# a gate. The hand-off is read from the governance root (gov.sh; spec 015): specs/<branch>/handoff.md on a spec branch,
# */issues/<N>-<slug>/handoff.md on an issue branch issue/<N>-<slug>. Its "Capstone-Commit: <sha>" line names the
# commit of this checkout it was written against; the two repositories share no history, so that line, not a file
# date, gives the commits since. A hook at session start cannot refuse anything, so a missing governance root on an
# owner checkout (CAPSTONE_GOVERNANCE_DIR set, or local .agents/approvals/*.json exists) gets a warning here while
# gate-open.sh refuses the writes; external public clones degrade cleanly.
set -u
# Before the cd below: Antigravity starts hooks by a path relative to .agents/.
here=$(cd "$(dirname "$0")" && pwd)
. "$here/lib.sh"

reply() {
  if [ "$AGENT" = agy ]; then
    if [ -n "$1" ]; then jq -cn --arg m "$1" '{injectSteps: [{systemMessage: {systemMessage: $m}}]}'; else printf '{}\n'; fi
  elif [ -n "$1" ]; then
    printf '%s\n' "$1"
  fi
  exit 0
}

[ -n "$REPO" ] && cd "$REPO" 2>/dev/null || reply ''
top=$(git rev-parse --show-toplevel 2>/dev/null) || reply ''

gov_dir "$top"
warning=""
if gov_missing "$top"; then
  warning="Warning: $GOV_MISSING_MSG. Hand-offs, exchange turns and critique records kept there cannot be read, and gate-open.sh refuses every write to a checkout until the variable is fixed or the governance repository is cloned there."$'\n\n'
fi

pointer=""
b=$(git branch --show-current 2>/dev/null)
f=""
if [ -d "$GOV_DIR" ]; then
  case "$b" in
    issue/*) f=$(find "$GOV_DIR/specs" "$GOV_DIR/docs/issues" -name critique-runs -prune -o -type f -path "*/issues/${b#issue/}/handoff.md" -print 2>/dev/null | head -n 1) ;;
    ?*) [ -f "$GOV_DIR/specs/$b/handoff.md" ] && f=$GOV_DIR/specs/$b/handoff.md ;;
  esac
fi
if [ -n "$f" ]; then
  # The stamp: the first line that is exactly "Capstone-Commit: <40 hex digits>"
  s=$(sed -n 's/^Capstone-Commit: \([0-9a-f]\{40\}\)$/\1/p' "$f" | head -n 1)
  if [ -n "$s" ] && git cat-file -e "$s^{commit}" 2>/dev/null; then
    n=$(git log --oneline "$s..HEAD")
    pointer="This branch's hand-off is ${f#"$top"/} (written against commit ${s:0:7}). A session that continues this work reads it first, then the commits since: ${n:-none}"$'\n\n'
  else
    # No stamp, or a commit this checkout does not have (after a history rewrite): name the file, claim nothing more
    pointer="This branch's hand-off is ${f#"$top"/}. A session that continues this work reads it first."$'\n\n'
  fi
fi

gates=$("$here"/gate-open.sh list . | sed 's/^/- /')
gates=${gates:+$'\n'$gates}
card="Rules card (AGENTS.md section 0; docs/ai-workflow/owner-communication.md):
- Pluggable by injection first (0.0): swappable parts are interfaces with injected options; generic code never
  names an option; report any violation found (file:line, the four tests).
- Minimalism (0.0a): fewest types, files and projects without coupling unrelated code; no new Nx project without
  asking first with an adversarial case; zero unrequested code, properties or behavior.
- No file edit without a posted plan and the owner's explicit approval; the approval covers only that plan.
- A target fails: stop; report Command, Result, spaced Assessment (root cause), Proposed fix (unapplied), and ask how to proceed.
- No work while a gate is open (below), even with an approved plan; a context summary never names a next step past one.
- Reporting to the owner: Terms first; where we are; blocking items in full with the four triage tests; notes one
  line each naming the failing test; contention records with proof; one phone push when you stop to wait.
Open gates:${gates:- none}"
reply "$warning$pointer$card"
