#!/usr/bin/env bash
# Checks wait-turn.sh: finds a turn file written later, ignores half-written files, times out, and with timeout 0
# (standby) keeps waiting.
# Usage: bash .agents/exchange/tests/run.sh   (takes about 15 seconds)
set -u
W=$(cd "$(dirname "$0")/.." && pwd)/wait-turn.sh
d=$(mktemp -d)
fails=0

(sleep 2; printf 'x\n' > "$d/.03-gemini.md.tmp"; mv "$d/.03-gemini.md.tmp" "$d/03-gemini.md") &
out=$("$W" "$d" 3 30); code=$?
if [ "$code" = 0 ] && [ "$out" = "$d/03-gemini.md" ]; then echo "ok    finds 03-gemini.md once renamed into place"; else echo "FAIL  find: code $code, out $out"; fails=$((fails + 1)); fi

printf 'x\n' > "$d/.04-claude.md.tmp"
out=$("$W" "$d" 4 1); code=$?
if [ "$code" = 3 ] && [ "$out" = timeout ]; then echo "ok    ignores a half-written file and times out"; else echo "FAIL  timeout: code $code, out $out"; fails=$((fails + 1)); fi

# Standby (timeout 0): still waiting after 6 s, past where a short timeout would have ended, then finds the turn
(sleep 6; printf 'x\n' > "$d/.05-claude.md.tmp"; mv "$d/.05-claude.md.tmp" "$d/05-claude.md") &
start=$(date +%s)
out=$("$W" "$d" 5 0); code=$?
waited=$(($(date +%s) - start))
if [ "$code" = 0 ] && [ "$out" = "$d/05-claude.md" ] && [ "$waited" -ge 5 ]; then echo "ok    timeout 0 keeps waiting and finds 05-claude.md"; else echo "FAIL  standby: code $code, out $out, waited $waited s"; fails=$((fails + 1)); fi

rm -rf "$d"
[ "$fails" -eq 0 ] && echo "3/3 passed"
[ "$fails" -eq 0 ]
