#!/usr/bin/env bash
# PreToolUse: deny the commands AGENTS.md section 4 forbids: force-push, push to main, history rewrites,
# --no-verify, the owner-only critique-skip, pr-skip and sonar_skip_reason, bws, reading the OS keychain, and printing the environment. Antigravity runs this script; Claude Code enforces the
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
# Secrets (ADR 0089): agents never run bws, after any NAME=value prefixes, env/exec/command, or a path.
cmd_matches "${s}([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*((env|exec|command|nohup|xargs)[[:space:]]+)*([^[:space:];&|]*/)?bws([[:space:]]|$)" && reason 'bws is run only by the developer (ADR 0089)'
# Nor read the OS keychain that holds the developer's Bitwarden tokens, or start a keyed process through the
# developer's capstone_run function (README, Developer credentials): secret-tool (Linux, WSL), security
# find-*-password (macOS), PasswordVault (Windows), with the same prefixes as bws (#302).
cmd_matches "${s}([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*((env|exec|command|nohup|xargs)[[:space:]]+)*([^[:space:];&|]*/)?(secret-tool|capstone_run|security[[:space:]]+find-(generic|internet)-password)([[:space:]]|$)" && reason 'reading the OS keychain or starting a keyed process is for the developer only (ADR 0089)'
cmd_matches 'PasswordVault' && reason 'reading the OS keychain is for the developer only (ADR 0089)'
# Nor print the environment, where a Bitwarden token may be: env with only options (env -0), bare set, export -p,
# declare -p and typeset -p (set -eu only sets options), any printenv, any expansion of a token variable, and a
# process's environ file.
cmd_matches "${s}env([[:space:]]+-[^[:space:];&|]*)*[[:space:]]*([;&|>)]|$)" && reason 'printing the environment (ADR 0089)'
cmd_matches "${s}(set|export[[:space:]]+-p|declare[[:space:]]+-p|typeset[[:space:]]+-p)[[:space:]]*([;&|>)]|$)" && reason 'printing the environment (ADR 0089)'
cmd_matches "${s}printenv([[:space:]]|$)" && reason 'printenv (ADR 0089)'
cmd_matches '\$\{?!?(BWS_ACCESS_TOKEN|CAPSTONE_[A-Z_]*BWS_TOKEN)' && reason 'expanding a Bitwarden token variable (ADR 0089)'
cmd_matches '/proc/[^[:space:]]*/environ' && reason "reading a process's environment (ADR 0089)"
# It rewrites the Nx block of the agents' rules files, which docs/ai-workflow/nx.md now holds (ADR 0066).
cmd_matches '(^|[[:space:]/])nx[[:space:]]+configure-ai-agents([[:space:]]|$)' && reason 'nx configure-ai-agents rewrites the agent rules files'
# dev:up reads the local Bitwarden token inside the tabs it opens (ADR 0089). dev:down does not.
cmd_matches '(^|[[:space:];&|(])(pnpm[[:space:]]+(run[[:space:]]+)?)?dev:up([[:space:]]|$)' && reason 'dev:up reads the local Bitwarden token (ADR 0089)'
cmd_matches '(^|[[:space:];&|(])([^[:space:];&|]*/)?scripts/dev-up\.sh([[:space:]]|$)' && reason 'dev:up reads the local Bitwarden token (ADR 0089)'
cmd_matches '(^|[[:space:];&|(])([^[:space:];&|]*/)?dev-stack(\.js)?([[:space:]]|$)' && reason 'dev-stack is part of dev:up, which reads the local Bitwarden token (ADR 0089)'
allow
