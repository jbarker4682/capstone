#!/usr/bin/env bash
# PreToolUse: refuse shell commands that pipe output through grep, rg, head, tail or cut. Output is logged to a scratch
# file and read in full instead (AGENTS.md section 0.2; memory no-filtered-test-output).
set -u
. "$(dirname "$0")/lib.sh"
[ "$KIND" = shell ] || allow

cmd_matches '\|&?[[:space:]]*(grep|egrep|fgrep|ugrep|rg|head|tail|cut)([[:space:]]|$)' &&
  deny 'Blocked: piping output through grep/rg/head/tail/cut is not allowed (AGENTS.md 0.2). Write the full output to a scratch log (<cmd> > <scratch>/<name>.log 2>&1; echo "exit $?") and read it in full, in parts if long.'
allow
