#!/usr/bin/env bash
# SessionStart: point a new session at the current branch's hand-off (ADR 0054) and the commits made since it last
# changed, then print the rules card (ADR 0066): the hard rules, how to report to the owner, and the open gates.
# Claude Code runs it at startup, resume, clear and after a context reset, so a summary cannot carry the agent past
# a gate. The hand-off is read from the governance root (gov.sh; spec 015): specs/<branch>/handoff.md on a spec branch,
# */issues/<N>-<slug>/handoff.md on an issue branch issue/<N>-<slug>. Its "Capstone-Commit: <sha>" line names the
# commit of this checkout it was written against; the two repositories share no history, so that line, not a file
# date, gives the commits since. A hook at session start cannot refuse anything, so a missing governance root on an
# owner checkout (CAPSTONE_GOVERNANCE_DIR set, or local .agents/approvals/*.json exists) gets a warning here while
# gate-open.sh refuses the writes; external public clones degrade cleanly. Antigravity and Grok CLI also get
# docs/ai-workflow/standing-rules.md here; Claude Code loads it through CLAUDE.md (spec 016 contracts/exchange-ring.md
# §3.2). Its counterpart at the end of a session is the session-end-handoff skill, which writes the hand-off.
set -u
# Antigravity starts hooks by a path relative to .agents/.
here=$(cd "$(dirname "$0")" && pwd)
. "$here/lib.sh"

reply() {
  case "$AGENT" in
    agy) if [[ -n "$1" ]]; then jq -cn --arg m "$1" '{injectSteps: [{systemMessage: {systemMessage: $m}}]}'; else printf '{}\n'; fi ;;
    grok) if [[ -n "$1" ]]; then jq -cn --arg m "$1" '{systemMessage: $m}'; else printf '{}\n'; fi ;;
    *) [[ -n "$1" ]] && printf '%s\n' "$1" ;;
  esac
  exit 0
}

# A session started inside the governance root (its own Git repository) belongs to the capstone checkout that holds
# this script: asked there, git would name the governance repository, which is on main and has no .agents/
probe=${REPO:-$PWD}
cap=$(cd "$here/../.." && pwd -P)
gov_dir "$cap"
if in_gov "$(realpath -m -- "$probe")"; then
  top=$cap
else
  top=$(git -C "$probe" rev-parse --show-toplevel 2>/dev/null) || reply ''
  gov_dir "$top"
fi
warning=""
if gov_missing "$top"; then
  warning="Warning: $GOV_MISSING_MSG. Hand-offs, exchange turns and critique records kept there cannot be read, and gate-open.sh refuses every write to a checkout until the variable is fixed or the governance repository is cloned there."$'\n\n'
fi

pointer=""
b=$(git -C "$top" branch --show-current 2>/dev/null)
f=""
if [[ -d "$GOV_DIR" ]]; then
  case "$b" in
    issue/*) f=$(find "$GOV_DIR/specs" "$GOV_DIR/docs/issues" -name critique-runs -prune -o -type f -path "*/issues/${b#issue/}/handoff.md" -print 2>/dev/null | head -n 1) ;;
    ?*) [[ -f "$GOV_DIR/specs/$b/handoff.md" ]] && f=$GOV_DIR/specs/$b/handoff.md ;;
  esac
fi
if [[ -n "$f" ]]; then
  # The stamp: the first line that is exactly "Capstone-Commit: <40 hex digits>"
  s=$(sed -n 's/^Capstone-Commit: \([0-9a-f]\{40\}\)$/\1/p' "$f" | head -n 1)
  if [[ -n "$s" ]] && git -C "$top" cat-file -e "$s^{commit}" 2>/dev/null; then
    n=$(git -C "$top" log --oneline "$s..HEAD")
    pointer="This branch's hand-off is ${f#"$top"/} (written against commit ${s:0:7}). A session that continues this work reads it first, then the commits since: ${n:-none}"$'\n\n'
  else
    # No stamp, or a commit this checkout does not have (after a history rewrite): name the file, claim nothing more
    pointer="This branch's hand-off is ${f#"$top"/}. A session that continues this work reads it first."$'\n\n'
  fi
fi

gates=$("$here"/gate-open.sh list "$top" | sed 's/^/- /')
gates=${gates:+$'\n'$gates}
card="Rules card (AGENTS.md section 0; docs/ai-workflow/owner-communication.md):
- Pluggable by injection first (0.0): swappable parts are interfaces with injected options; generic code never
  names an option; report any violation found (file:line, the four tests).
- Minimalism (0.0a): fewest projects, files, types and properties; zero speculative generality, 1:1 mirrors, refactor
  aliases or cross-project re-exports; mandatory scannable BOM before approval.
- Role-based file layout (0.0b): role files per folder-layout-file-roles; one function per functions/ file.
- No file edit without a posted plan and the owner's explicit approval; the approval covers only that plan.
- A target fails: fix own-branch failures inside approved files up to 3 attempts per check (never suppressions beyond owner-approved ADR 0080 baselines, weaker tests, or rule changes); stop and report only if pre-existing, outside the plan, or surviving 3 attempts.
- No work while a gate is open (below), even with an approved plan; a context summary never names a next step past one.
- Reporting to the owner: Terms first; where we are; blocking items in full with the four triage tests; notes one
  line each naming the failing test; contention records with proof; one phone push when you stop to wait.
Open gates:${gates:- none}"
rules=""
case "$AGENT" in
  agy | grok) [[ -f "$top/docs/ai-workflow/standing-rules.md" ]] && rules=$'\n\n'$(cat "$top/docs/ai-workflow/standing-rules.md") ;;
esac
reply "$warning$pointer$card$rules"
