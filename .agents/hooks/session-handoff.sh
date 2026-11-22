#!/usr/bin/env bash
# SessionStart: point a new session at the current branch's hand-off (ADR 0054) and the commits made since it last
# changed, then print the rules card (ADR 0066): the hard rules, how to report to the owner, and the open gates.
# Claude Code runs it at startup, resume, clear and after a context reset, so a summary cannot carry the agent past
# a gate. Spec branch: specs/<branch>/handoff.md. Issue branch issue/<N>-<slug>: the tracked */issues/<N>-<slug>/handoff.md.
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
git rev-parse --show-toplevel > /dev/null 2>&1 || reply ''

pointer=""
b=$(git branch --show-current 2>/dev/null)
case "$b" in
  issue/*) f=$(git ls-files -- "*/issues/${b#issue/}/handoff.md") ;;
  *) f=$(git ls-files -- "specs/$b/handoff.md") ;;
esac
if [ -n "$f" ]; then
  s=$(git log -1 --format=%h -- "$f")
  n=$(git log --oneline "$s..HEAD")
  pointer="This branch's hand-off is $f (last changed in $s). A session that continues this work reads it first, then the commits since: ${n:-none}"$'\n\n'
fi

gates=$("$here"/gate-open.sh list . | sed 's/^/- /')
gates=${gates:+$'\n'$gates}
card="Rules card (AGENTS.md section 0; docs/ai-workflow/owner-communication.md):
- Pluggable by injection first (0.0): swappable parts are interfaces with injected options; generic code never
  names an option; report any violation found (file:line, the four tests).
- No file edit without a posted plan and the owner's explicit approval; the approval covers only that plan.
- A target fails: stop; report the command, result, assessment, and ask how to proceed.
- No work while a gate is open (below), even with an approved plan; a context summary never names a next step past one.
- Reporting to the owner: Terms first; where we are; blocking items in full with the four triage tests; notes one
  line each naming the failing test; contention records with proof; one phone push when you stop to wait.
Open gates:${gates:- none}"
reply "$pointer$card"
