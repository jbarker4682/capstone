#!/usr/bin/env bash
# Graphify-first gate (AGENTS.md sections 3 and 7). Usage: graphify-first.sh gate|mark
#   mark (PostToolUse on shell tools): a graphify command that succeeded marks the session.
#   gate (PreToolUse on shell, read and search tools): until the session is marked, refuse reading or searching
#        source code. Documents (Markdown, JSON, logs) stay readable: the order applies to source code.
set -u
. "$(dirname "$0")/lib.sh"

marker="${TMPDIR:-/tmp}/graphify-first-$AGENT-$SID"
is_graphify() { cmd_matches '(^|[[:space:];&|(])graphify[[:space:]]'; }

if [ "${1:-gate}" = mark ]; then
  [ "$KIND" = shell ] && [ -z "$ERR" ] && is_graphify && : > "$marker"
  done_after
fi

[ -f "$marker" ] && allow

SOURCE='\.(ts|tsx|js|jsx|mjs|cjs|sql)([^A-Za-z0-9]|$)|(^|[[:space:]/"'"'"'])(src|libs|apps|tools|packages)/'
block() {
  deny "Blocked: graphify first. Run graphify query/path/explain for this code question before $1; run graphify update . first if the graph is stale for this branch."
}
is_source() { printf '%s' "$1" | grep -Eq "$SOURCE"; }

case "$KIND" in
  shell)
    is_graphify && allow
    cmd_matches '(^|[[:space:];&|(])(grep|egrep|fgrep|ugrep|rg|sed|awk|cat|find|fd|head|tail|less|more|wc|xargs)([[:space:]]|$)' &&
      is_source "$CMD" && block 'reading or searching source with the shell'
    ;;
  read)
    is_source "$PATH_ARG" && block 'reading a source file'
    ;;
  search)
    # A search with no path covers the whole repo, source included.
    { [ -z "$PATH_ARG" ] || is_source "$PATH_ARG"; } && block 'searching source'
    ;;
esac
allow
