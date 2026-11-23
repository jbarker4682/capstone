#!/usr/bin/env bash
# PreToolUse: before a shell command that needs an account (gh, git push, aws, critique-run, the functional and e2e
# suites, ...), check that account's login and refuse the command with its fix when it is not valid (#288, ADR 0086).
# The composition module in tools/login maps commands to accounts; this script only passes the command line on.
# A passing result is cached per terminal session in .agents/state/logins.json, so most calls start Node and return.
set -u
. "$(dirname "$0")/lib.sh"
[ "$KIND" = shell ] || allow

here=$(cd "$(dirname "$0")" && pwd)
# LOGIN_CHECK_BIN replaces the bin only in tests/run.sh
bin=${LOGIN_CHECK_BIN:-$here/../../tools/login/bin/login-check.js}

# Fail closed, as guard_fail does: a check that cannot run refuses instead of letting the command through
command -v node > /dev/null 2>&1 || deny "Login check cannot run: node is not installed (ADR 0086)."
[ -f "$bin" ] || deny "Login check cannot run: $bin is missing (ADR 0086)."

# The agent's session names the cache's terminal key when the agent has no terminal (Antigravity from the desktop app)
out=$(LOGIN_CHECK_SESSION="$AGENT:$SID" node "$bin" --command "$CMD" 2>&1)
code=$?
case $code in
  0) allow ;;
  1) deny "$out" ;;
  *) deny "Login check cannot run (exit $code): ${out%%$'\n'*} (ADR 0086)." ;;
esac
