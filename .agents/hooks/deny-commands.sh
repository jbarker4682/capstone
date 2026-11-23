#!/usr/bin/env bash
# PreToolUse: deny the commands AGENTS.md section 4 forbids: force-push, push to main, history rewrites,
# --no-verify, and the owner-only critique-skip, pr-skip and sonar_skip_reason. Antigravity runs this script; Claude Code enforces the
# same list as permissions.deny in .claude/settings.json.
set -u
. "$(dirname "$0")/lib.sh"
[ "$KIND" = shell ] || allow

s=$CMD_START
reason() { deny "Denied (AGENTS.md section 4, owner-only or history-rewriting command): $1"; }

cmd_matches "${s}git[[:space:]]+push([[:space:]].*)?[[:space:]](--force[^[:space:]]*|-f)([[:space:]]|$)" && reason 'git push --force / -f'
# Any push whose destination is main, after any options: main, <src>:main, <src>:refs/heads/main.
cmd_matches "${s}git[[:space:]]+push([[:space:]]+[^;&|]*)?[[:space:]]([^[:space:];&|]*:)?(refs/heads/)?main([[:space:];&|]|$)" && reason 'git push to main'
cmd_matches "${s}git[[:space:]]+rebase([[:space:]]|$)" && reason 'git rebase'
cmd_matches "${s}git[[:space:]]+reset[[:space:]]+--hard([[:space:]]|$)" && reason 'git reset --hard'
cmd_matches "${s}git[[:space:]]+clean([[:space:]]|$)" && reason 'git clean'
cmd_matches "${s}git[[:space:]]+commit([[:space:]].*)?[[:space:]]--amend([[:space:]]|$)" && reason 'git commit --amend'
cmd_matches "${s}git[[:space:]]+commit([[:space:]].*)?[[:space:]]--no-verify([[:space:]]|$)" && reason 'git commit --no-verify'
cmd_matches 'review\.js[[:space:]]+(critique-skip|pr-skip)([[:space:]]|$)' && reason 'critique-skip / pr-skip are owner-only'
cmd_matches 'sonar_skip_reason' && reason 'sonar_skip_reason is owner-only (ADR 0084)'
# Only the owner records an approval (ADR 0072): agents may run approval.sh code, never record or approve.
cmd_matches "${s}((bash|sh)[[:space:]]+)?([^[:space:];&|]*/)?(\.agents/bin/approve|approval\.sh[[:space:]]+(record|approve))([[:space:]]|$)" && reason 'approvals are recorded only by the owner (ADR 0072)'
# It rewrites the Nx block of the agents' rules files, which docs/ai-workflow/nx.md now holds (ADR 0066).
cmd_matches '(^|[[:space:]/])nx[[:space:]]+configure-ai-agents([[:space:]]|$)' && reason 'nx configure-ai-agents rewrites the agent rules files'
allow
