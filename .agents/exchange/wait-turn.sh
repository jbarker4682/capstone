#!/usr/bin/env bash
# Wait for the next turn file of an agent exchange (docs/ai-workflow/agent-exchange.md, ADR 0059).
# Usage: wait-turn.sh <exchange folder> <next turn number> [timeout seconds, default 1800; 0 waits forever]
# Prints the turn file's path and exits 0 once a file named NN-*.md appears (names starting with a dot are
# half-written files and are ignored); prints "timeout" and exits 3 when the timeout passes first.
# Timeout 0 is standby: the untimed wait on a closed exchange for an amendment or a moved turn (ADR 0061).
set -u
dir=${1:?exchange folder}
turn=$(printf '%02d' "$((10#${2:?next turn number}))")
timeout=${3:-1800}
deadline=$(($(date +%s) + timeout))

while :; do
  for f in "$dir"/"$turn"-*.md; do
    [ -f "$f" ] && { printf '%s\n' "$f"; exit 0; }
  done
  [ "$timeout" -ne 0 ] && [ "$(date +%s)" -ge "$deadline" ] && { echo timeout; exit 3; }
  sleep 5
done
