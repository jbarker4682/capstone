#!/usr/bin/env bash
# Gate guard (ADR 0066): no repo edit while a gate is open. Usage: gate-open.sh [check] | gate-open.sh list <dir>
#   check (PreToolUse on shell and file-writing tools): refuses a write that lands in a checkout with an open gate,
#         unless that gate still allows the path. Shell writes are found by pattern, so the check is approximate
#         (ADR 0066): redirections, sed -i, tee, mv, cp, python reading a script from stdin, and git commit (in the
#         checkout -C names: its staged files, -a's changed files, and the files named on its command line).
#   list <dir>: prints the open gates of the checkout that holds <dir>, one per line (the SessionStart card).
# The gates, and what each still allows:
#   - A critique round is running: specs/*/critique.md.lock exists in the governance root. Only exchange turn files may
#     change, and nothing is committed: the run records no round when HEAD moves.
#   - The current spec's critique is open (critique.md "- **Status**: open"). Only files under specs/ may change,
#     here or in the governance root, so the triage can change the spec and its record; code waits for the round to
#     pass. The current spec is specs/<NNN>-* on a branch named <NNN>-*; an issue branch has none, so only the
#     running-round gate applies there.
#   - An exchange of the current spec waits on a turn: its newest turn file, unless the owner wrote it, ends
#     "Status: your-turn" or "Status: needs-owner". Only exchange turn files may change, and nothing is committed
#     (agent-exchange.md). On an issue branch issue/<N>-<slug>, the exchanges of the issue's folder and of each
#     folder enclosing it up to its spec (ADR 0072).
# The governance root (gov.sh; spec 015, contracts/governance-logs-layout.md) holds these records. A write or a commit
# inside it is checked as a write of this checkout, named gov:<path>: the governance repository carries no hooks of
# its own. Any write to a governance path inside this checkout is refused, naming $GOV_DIR instead. When the governance
# root is missing and CAPSTONE_GOVERNANCE_DIR is set or .agents/approvals/*.json exists, every write is refused; an
# external public clone with neither degrades cleanly.
# With no gate open, a repo edit or commit still needs the owner's approval record (ADR 0072, approval.sh): a path
# the record's plan lists, while that plan file is unchanged and neither repository's HEAD has moved. Exchange turn
# files and .agents/plans/ need none; .agents/approvals/ is never writable through a tool call.
# No agent override: the owner clears a gate by finishing it.
set -u
here=$(cd "$(dirname "$0")" && pwd)
. "$here/gov.sh"

# waiting <root> <prefix> <turn folder/>...: a turns gate for each exchange folder whose newest turn waits on a turn.
# The message names the folder relative to <root>, after <prefix> (gov: for the governance root).
waiting() {
  local root=$1 prefix=$2 d f last st n i from name rc
  local -a turns agreed missing
  shift 2
  for d in "$@"; do
    [ -d "$d" ] || continue
    d=${d%/}/
    name=$prefix${d#"$root"/}
    # Turns in number order (09 < 10 < 100); the 00-* charter is not a turn
    mapfile -t turns < <(sorted_turns "$d" | awk -F '\t' '$1 >= 1 { print $2 }')
    n=${#turns[@]}
    [[ "$n" -gt 0 ]] || continue
    last=${turns[n - 1]}
    # An owner turn is the owner's answer (agent-exchange.md), so the owner is no longer waited on; it always says
    # your-turn, so it is not read as a gate. It never approves an edit: that takes an approval record (ADR 0072).
    case "$last" in *-owner.md) continue ;; esac
    st=$(grep -E '^Status: ' "$last" | tail -n 1 | tr -d '\r')
    [[ "$st" = 'Status: moved' ]] && continue
    case "$st" in
      'Status: your-turn' | 'Status: needs-owner')
        printf 'turns\tThe exchange %s waits on %s (%s); it clears when the exchange is agreed or moved, or the owner answers.\n' "$name" "${last##*/}" "$st"
        continue ;;
    esac
    read_ring "$d"
    rc=$?
    if [[ "$rc" = 1 ]]; then
      # No Ring: line, a two-agent exchange: agreed closes it; any other status (or none) fails closed
      [[ "$st" = 'Status: agreed' ]] && continue
      printf 'turns\tThe exchange %s waits on %s (%s); it clears when the exchange is agreed or moved, or the owner answers.\n' "$name" "${last##*/}" "${st:-no Status line}"
      continue
    fi
    if [[ "$rc" = 2 ]]; then
      printf 'turns\tThe exchange %s waits on %s (%s); it clears when the exchange is agreed or moved, or the owner answers.\n' "$name" "${last##*/}" 'its Ring: line is malformed'
      continue
    fi
    # A ring closes on its last RING_SIZE turns: each agreed, none the owner's, one from every ring member. Count the
    # members whose agreement ends the exchange, newest first, for the message.
    agreed=()
    for ((i = n - 1; i >= 0 && i >= n - RING_SIZE; i--)); do
      f=${turns[i]}
      case "$f" in *-owner.md) break ;; esac
      [[ "$(grep -E '^Status: ' "$f" | tail -n 1 | tr -d '\r')" = 'Status: agreed' ]] || break
      from=$(grep -m 1 -E '^From:' "$f" | tr -d '\r')
      [[ $from =~ ^From:[[:space:]]*([a-z][a-z0-9-]*)[[:space:]]*$ ]] || break
      from=${BASH_REMATCH[1]}
      [[ " ${RING_MEMBERS[*]} " == *" $from "* ]] || break
      [[ " ${agreed[*]} " == *" $from "* ]] && break
      agreed+=("$from")
    done
    [[ "${#agreed[@]}" = "$RING_SIZE" ]] && continue
    missing=()
    for from in "${RING_MEMBERS[@]}"; do [[ " ${agreed[*]} " == *" $from "* ]] || missing+=("$from"); done
    printf 'turns\tThe exchange %s has %d/%d ring members agreed (waiting on %s); it clears when all %d ring members agree consecutively, or the exchange is moved.\n' "$name" "${#agreed[@]}" "$RING_SIZE" "${missing[*]}" "$RING_SIZE"
  done
}

# gates <checkout>: one line per open gate, "<scope><TAB><message>"; scope turns = exchange turn files only,
# specs = files under specs/ only. Reads only the checkout's governance root.
gates() {
  local top=$1 f b spec d
  gov_dir "$top"
  [ -d "$GOV_DIR" ] || return 0
  for f in "$GOV_DIR"/specs/*/critique.md.lock; do
    [ -e "$f" ] && printf 'turns\tA critique round is running (%s exists); it clears when the round finishes.\n' "$f"
  done

  b=$(git -C "$top" branch --show-current 2>/dev/null)
  case "$b" in
    [0-9][0-9][0-9]-*)
      while IFS= read -r spec; do
        [[ -n "$spec" ]] || continue
        grep -qx -- '- \*\*Status\*\*: open' "$spec/critique.md" 2>/dev/null &&
          printf 'specs\tThe %s critique is open (critique.md Status: open); it clears when every finding is resolved and critique-verify --update-status passes, or the owner skips the round.\n' "gov:${spec#"$GOV_DIR"/}"
        waiting "$GOV_DIR" gov: "$spec"/reviews/*/ "$spec"/issues/*/reviews/*/
      done < <(branch_gov_folder "$top") ;;
    issue/*)
      # The issue's folder (as session-start-handoff.sh finds its hand-off), then each folder enclosing it up to its
      # spec.
      d=$(branch_gov_folder "$top")
      while [ -n "$d" ]; do
        waiting "$GOV_DIR" gov: "$d"/reviews/*/
        case "$d" in "$GOV_DIR"/specs/[0-9][0-9][0-9]-*/*) d=$(dirname "$d") ;; *) d="" ;; esac
      done ;;
  esac
}

if [ "${1:-check}" = list ]; then
  top=$(git -C "${2:-.}" rev-parse --show-toplevel 2>/dev/null) || exit 0
  gates "$top" | cut -f 2
  exit 0
fi

. "$here/lib.sh"
case "$KIND" in shell | write) ;; *) allow ;; esac

base=$(field '.cwd // ""')
[ -n "$base" ] || base=${REPO:-$PWD}
# Each target is an absolute path, or "?commit|<dir>" (a commit made from <dir>), or "?|<dir>" (a write whose files
# the pattern cannot name).
targets=()
# Variables assigned earlier in the command (S=/tmp/x), so a later write or git -C through $S names its path.
declare -A vars=()
base_unresolved=0

expand_vars() { # expand_vars <word>: strips outer quotes, expands $NAME / ${NAME} from vars[] and ~/; sets EXPANDED.
  local t=$1
  t=${t#\"}; t=${t%\"}; t=${t#\'}; t=${t%\'}
  while [[ $t =~ \$\{?([A-Za-z_][A-Za-z0-9_]*)\}? ]]; do
    [ -n "${vars[${BASH_REMATCH[1]}]+set}" ] || return 1
    t=${t/"${BASH_REMATCH[0]}"/"${vars[${BASH_REMATCH[1]}]}"}
  done
  case "$t" in *'$'*) return 1 ;; esac
  case "$t" in '~/'*) t=$HOME/${t#\~/} ;; esac
  EXPANDED=$t
}

add() { # add <word>: a path written by the command, relative to the directory the command runs in
  [ -n "$1" ] || return 0
  # Each $NAME or ${NAME} from vars; a name not assigned in this command, or a $ left over ($(...)), names a file the
  # pattern cannot resolve. Read as a repo path, it would be refused on every write once approvals apply (ADR 0072).
  expand_vars "$1" || { unknown; return 0; }
  local t=$EXPANDED
  [ -n "$t" ] || return 0
  case "$t" in /*) ;; *) t=$base/$t ;; esac
  targets+=("$(realpath -m -- "$t")")
}
unknown() { targets+=("?|$base"); }

quoted_words() { # quoted_words <one line>: its words as the shell reads them (quotes kept together) in QW; plain
  # splitting when a quote does not close (xargs fails on it, as in a script split at ;)
  local out
  if out=$(printf '%s' "$1" | xargs -n 1 printf '%s\n' 2>/dev/null); then mapfile -t QW <<< "$out"; else read -ra QW <<< "$1"; fi
}

git_commit() { # git_commit <simple command>: when it is a git commit, the checkout it acts on and the files it writes
  local -a g paths=()
  local out i k c x dir=$base dir_bad=$base_unresolved sub="" all="" quoted=0 skip=0 rest=0 top f
  # Read the words as the shell would (quotes kept together), so message words are not taken for paths. xargs fails
  # on a quote it cannot close, as in a message written with a heredoc; the files named on the command line are then
  # unknown, and only the staged files are checked.
  if out=$(printf '%s' "$1" | xargs -n 1 printf '%s\n' 2>/dev/null); then
    quoted=1
    mapfile -t g <<< "$out"
  else
    read -ra g <<< "$1"
  fi
  for ((i = 0; i < ${#g[@]}; i++)); do [ "${g[i]##*/}" = git ] && break; done
  for ((i = i + 1; i < ${#g[@]}; i++)); do
    case "${g[i]}" in
      -C)
        i=$((i + 1))
        if expand_vars "${g[i]:-}"; then
          case "$EXPANDED" in /*) dir=$EXPANDED; dir_bad=0 ;; *) dir=$dir/$EXPANDED ;; esac
        else
          dir_bad=1
        fi ;;
      -c) i=$((i + 1)) ;;
      -*) ;;
      *) sub=${g[i]}; break ;;
    esac
  done
  [ "$sub" = commit ] || return 0
  if [ "$dir_bad" = 1 ]; then
    targets+=("?commit-unresolved|$base")
    return 0
  fi
  for ((i = i + 1; i < ${#g[@]}; i++)); do
    x=${g[i]}
    if [ "$skip" = 1 ]; then skip=0; continue; fi
    # A redirection is not a pathspec: segment() checks the file it writes.
    case "$x" in
      '<' | '<<' | '<<-' | '<<<' | '>' | '>>' | '>|' | [0-9]'>' | [0-9]'>>' | '&>' | '&>>') skip=1; continue ;;
      '<'* | '>'* | [0-9]'>'* | [0-9]'<'* | '&>'*) continue ;;
    esac
    if [ "$rest" = 1 ]; then paths+=("$x"); continue; fi
    case "$x" in
      --) rest=1 ;;
      --all) all=all ;;
      --pathspec-from-file*) targets+=("?|$dir") ;;
      -m | -F | -C | -c | -t | --message | --file | --reuse-message | --reedit-message | --template | --author | --date | --fixup | --squash | --cleanup | --trailer) skip=1 ;;
      --*) ;;
      -?*)
        # A cluster of short options: a means all; m, F, C, c and t take the rest of the word or the next one.
        for ((k = 1; k < ${#x}; k++)); do
          c=${x:k:1}
          case "$c" in
            a) all=all ;;
            m | F | C | c | t) [ $((k + 1)) -eq ${#x} ] && skip=1; break ;;
          esac
        done ;;
      *) paths+=("$x") ;;
    esac
  done

  top=$(git -C "$dir" rev-parse --show-toplevel 2>/dev/null) || return 0
  targets+=("?commit|$dir")
  if [ "$quoted" = 1 ]; then
    for x in "${paths[@]}"; do
      if expand_vars "$x"; then
        x=$EXPANDED
        case "$x" in /*) ;; *) x=$dir/$x ;; esac
        targets+=("$(realpath -m -- "$x")")
      else
        targets+=("?|$dir")
      fi
    done
  fi
  while IFS= read -r f; do
    [ -n "$f" ] && targets+=("$top/$f")
  done < <(git -C "$top" diff --cached --name-only 2>/dev/null; [ "$all" = all ] && git -C "$top" diff --name-only 2>/dev/null)
}

gh_pr_create() { # gh_pr_create <simple command>: when it opens a pull request, a "?pre-pr|<dir>" target (ADR 0108)
  # gh pr create, or gh api POSTing to the pulls collection: repos/<owner>/<repo>/pulls exactly, so a reply on a
  # review comment (.../pulls/<pr>/comments/<id>/replies) is not one. Global flags may come before pr or api.
  local i sub="" x ep="" method="" body=0
  quoted_words "${1%%$'\n'*}"
  for ((i = 0; i < ${#QW[@]}; i++)); do [[ "${QW[i]##*/}" = gh ]] && break; done
  for ((i = i + 1; i < ${#QW[@]}; i++)); do
    case "${QW[i]}" in
      -R | --repo | --hostname) i=$((i + 1)) ;;
      -*) ;;
      *) sub=${QW[i]}; break ;;
    esac
  done
  case "$sub" in
    pr)
      for ((i = i + 1; i < ${#QW[@]}; i++)); do
        case "${QW[i]}" in
          -R | --repo) i=$((i + 1)) ;;
          -*) ;;
          create) targets+=("?pre-pr|$base"); return 0 ;;
          *) return 0 ;;
        esac
      done ;;
    api)
      for ((i = i + 1; i < ${#QW[@]}; i++)); do
        x=${QW[i]}
        case "$x" in
          -X | --method) i=$((i + 1)); method=${QW[i]:-} ;;
          -X?*) method=${x#-X} ;;
          --method=*) method=${x#--method=} ;;
          -f | -F | --field | --raw-field | --input) i=$((i + 1)); body=1 ;;
          -f?* | -F?* | --field=* | --raw-field=* | --input=*) body=1 ;;
          -H | --header | -q | --jq | -t | --template | -p | --preview | --hostname | --cache) i=$((i + 1)) ;;
          -*) ;;
          *) [[ -z "$ep" ]] && ep=$x ;;
        esac
      done
      ep=${ep#/}
      ep=${ep%%\?*}
      [[ $ep =~ ^repos/[^/]+/[^/]+/pulls$ ]] || return 0
      # gh api sends GET unless a method is named or a field or input body is given (then POST)
      if [[ -n "$method" ]]; then
        [[ "${method^^}" = POST ]] || return 0
      else
        [[ "$body" = 1 ]] || return 0
      fi
      targets+=("?pre-pr|$base") ;;
  esac
}

segment() { # segment <simple command> <has heredoc 0|1>
  local -a w args=() files=()
  local n i x t vn vv cmd="" inplace=0 script=0 skip=0
  read -ra w <<< "$1"
  n=${#w[@]}
  for ((i = 0; i < n; i++)); do
    x=${w[i]}
    case "$x" in
      '<' | '<<<' | '<<' | '<<-') i=$((i + 1)); continue ;;
      '<'*) continue ;;
      [0-9]'>&'* | '>&'*) continue ;;
      '>' | '>>' | '>|' | [0-9]'>' | [0-9]'>>' | '&>' | '&>>') i=$((i + 1)); add "${w[i]:-}"; continue ;;
      '>'* | [0-9]'>'* | '&>'*) t=${x#[0-9&]}; t=${t#>}; t=${t#>}; t=${t#|}; add "$t"; continue ;;
    esac
    if [ -z "$cmd" ]; then
      case "$x" in
        [A-Za-z_]*=*)
          # A later word may name a file through this variable (add); a value the shell expands cannot be followed.
          vn=${x%%=*}; vv=${x#*=}; vv=${vv#\"}; vv=${vv%\"}; vv=${vv#\'}; vv=${vv%\'}
          case "$vv" in *'$'* | *'`'*) unset "vars[$vn]" ;; *) vars[$vn]=$vv ;; esac
          continue ;;
        env | command | exec | nohup | time) continue ;;
      esac
      cmd=${x##*/}
    else
      args+=("$x")
    fi
  done

  case "$cmd" in
    cd)
      if [ ${#args[@]} -gt 0 ]; then
        if expand_vars "${args[0]}"; then
          case "$EXPANDED" in /*) base=$EXPANDED; base_unresolved=0 ;; *) base=$base/$EXPANDED ;; esac
        else
          base_unresolved=1
        fi
      fi ;;
    tee)
      for x in "${args[@]}"; do case "$x" in -*) ;; *) add "$x" ;; esac; done ;;
    mv | cp)
      t=""
      for x in "${args[@]}"; do case "$x" in -*) ;; *) t=$x ;; esac; done
      [ -n "$t" ] && add "$t" ;;
    sed)
      # Re-read quote-aware, so a quoted script with spaces stays one word: plain splitting read the pieces of
      # 's/a {b}/c/' as files to check (2026-11-19). Redirections were handled above; their words are skipped here.
      quoted_words "${1%%$'\n'*}"
      args=()
      for ((i = 0; i < ${#QW[@]}; i++)); do [ "${QW[i]##*/}" = sed ] && break; done
      for ((i = i + 1; i < ${#QW[@]}; i++)); do
        case "${QW[i]}" in
          '<' | '<<<' | '<<' | '<<-' | '>' | '>>' | '>|' | [0-9]'>' | [0-9]'>>' | '&>' | '&>>') i=$((i + 1)) ;;
          '<'* | '>'* | [0-9]'>'* | '&>'*) ;;
          *) args+=("${QW[i]}") ;;
        esac
      done
      for x in "${args[@]}"; do
        if [ "$skip" = 1 ]; then skip=0; continue; fi
        case "$x" in
          --in-place*) inplace=1 ;;
          -e | -f | --expression | --file) script=1; skip=1 ;;
          --expression=* | --file=*) script=1 ;;
          --*) ;;
          -*i*) inplace=1 ;;
          -*) ;;
          *) files+=("$x") ;;
        esac
      done
      if [ "$inplace" = 1 ]; then
        [ "$script" = 1 ] || files=("${files[@]:1}")
        # A script split at ; or | leaves no file to name; refuse it as unknown rather than let it through.
        if [ ${#files[@]} -eq 0 ]; then unknown; else for x in "${files[@]}"; do add "$x"; done; fi
      fi ;;
    python | python3 | python3.*)
      if [ "$2" = 1 ]; then unknown; else for x in "${args[@]}"; do [ "$x" = - ] && unknown; done; fi ;;
    git)
      git_commit "$1" ;;
    gh)
      gh_pr_create "$1" ;;
  esac
}

if [ "$KIND" = write ]; then
  [ -n "$PATH_ARG" ] && add "$PATH_ARG"
else
  # Heredoc bodies are data, not commands: skip them. Then split each line into simple commands.
  ending=""
  while IFS= read -r line; do
    if [ -n "$ending" ]; then
      [ "$(printf '%s' "$line" | tr -d '[:space:]')" = "$ending" ] && ending=""
      continue
    fi
    heredoc=0
    if [[ $line =~ (^|[^\<])\<\<-?[[:space:]]*[\'\"]?([A-Za-z_][A-Za-z0-9_]*) ]]; then
      ending=${BASH_REMATCH[2]}
      heredoc=1
    fi
    line=${line//&&/$'\n'}
    line=${line//||/$'\n'}
    line=${line//;/$'\n'}
    line=${line//|/$'\n'}
    while IFS= read -r part; do segment "$part" "$heredoc"; done <<< "$line"
  done <<< "$CMD"
fi

# The capstone checkout that holds this hook. A target inside its governance root is checked as a write of this
# checkout: asked for that target's checkout, git names the governance repository, which carries no approval hook,
# and every write and commit there would pass.
cap=$(cd "$here/../.." && pwd -P)

# check_pre_pr <dir>: refuses opening a pull request from the checkout that holds <dir> until the branch's own
# reviews/pre-pr-review/ exchange (never a parent spec's) has closed on the current HEAD (ADR 0108), and the
# branch's auto-approved changes ledger is written and every closing turn says it was reviewed (ADR 0109).
check_pre_pr() {
  local probe top own pr n i f from rh head
  local -a turns seen
  local why='Blocked: a pull request opens only after the three-agent pre-PR review (ADR 0108, 0109):'
  probe=$(realpath -m -- "$1")
  gov_dir "$cap"
  if in_gov "$probe"; then
    top=$cap
  else
    top=$(git -C "$probe" rev-parse --show-toplevel 2>/dev/null) || deny "$why the checkout of $1 cannot be resolved."
    gov_dir "$top"
  fi
  gov_missing "$top" && deny "$why $GOV_MISSING_MSG, so the review cannot be read."
  own=$(branch_gov_folder "$top" | head -n 1)
  pr=$own/reviews/pre-pr-review/
  { [[ -n "$own" && -d "$pr" ]]; } || deny "$why this branch's governance folder has no reviews/pre-pr-review/."
  read_ring "$pr" || deny "$why gov:${pr#"$GOV_DIR"/} has no valid Ring: line."
  [[ " ${RING_MEMBERS[*]} " == *" gemini "* && " ${RING_MEMBERS[*]} " == *" claude "* &&
    " ${RING_MEMBERS[*]} " == *" grok "* ]] ||
    deny "$why the Ring: line of gov:${pr#"$GOV_DIR"/} does not name gemini, claude and grok."
  [[ -z "$(waiting "$GOV_DIR" gov: "$pr")" ]] || deny "$why gov:${pr#"$GOV_DIR"/} is still open."
  # The last RING_SIZE turns that are not the owner's: each agreed, one per ring member, each stamped with the
  # commit it reviewed, which must be HEAD, and each saying the ledger was reviewed
  mapfile -t turns < <(sorted_turns "$pr" | awk -F '\t' '$1 >= 1 { print $2 }' | grep -v -- '-owner\.md$')
  n=${#turns[@]}
  [[ "$n" -ge "$RING_SIZE" ]] || deny "$why gov:${pr#"$GOV_DIR"/} has fewer than $RING_SIZE agent turns."
  head=$(git -C "$top" rev-parse --verify -q HEAD)
  seen=()
  for ((i = n - RING_SIZE; i < n; i++)); do
    f=${turns[i]}
    [[ "$(grep -E '^Status: ' "$f" | tail -n 1 | tr -d '\r')" = 'Status: agreed' ]] || deny "$why ${f##*/} is not agreed."
    from=$(grep -m 1 -E '^From:' "$f" | tr -d '\r')
    [[ $from =~ ^From:[[:space:]]*([a-z][a-z0-9-]*)[[:space:]]*$ ]] || deny "$why ${f##*/} has no From: line."
    from=${BASH_REMATCH[1]}
    [[ " ${RING_MEMBERS[*]} " == *" $from "* && " ${seen[*]} " != *" $from "* ]] ||
      deny "$why the last $RING_SIZE turns are not one from each ring member."
    seen+=("$from")
    rh=$(grep -m 1 -E '^Reviewed-Head:' "$f" | tr -d '\r')
    [[ $rh =~ ^Reviewed-Head:[[:space:]]*([0-9a-fA-F]{7,40})[[:space:]]*$ ]] || deny "$why ${f##*/} has no Reviewed-Head: line."
    [[ "$(git -C "$top" rev-parse --verify -q "${BASH_REMATCH[1]}^{commit}")" = "$head" ]] ||
      deny "$why ${f##*/} reviewed ${BASH_REMATCH[1]}, not HEAD ${head:0:7}; review the new commits first."
    grep -qE '^Ledger-Reviewed:[[:space:]]*yes[[:space:]]*$' "$f" || deny "$why ${f##*/} does not say Ledger-Reviewed: yes."
  done
  [[ -s "$own/reviews/auto-approved-ledger.md" ]] ||
    deny "$why gov:${own#"$GOV_DIR"/}/reviews/auto-approved-ledger.md is missing or empty."
  return 0
}

declare -A open=()
for t in "${targets[@]}"; do
  case "$t" in
    '?commit-unresolved|'*) deny "Blocked: git commit targets a directory with an unresolved shell variable, so gate-open.sh cannot verify its gates or staged files (ADR 0066, ADR 0072). Pass a literal path (such as .governance) or assign the variable in the same command." ;;
    '?pre-pr|'*) check_pre_pr "${t#*|}"; continue ;;
    '?commit|'*) kind=commit; d=${t#*|}; label='a commit' ;;
    '?|'*) kind=unknown; d=${t#*|}; label='files this command does not name (python reading stdin, or sed -i without a file)' ;;
    *) kind=path; d=$(dirname "$t"); label=$t
       while [ ! -d "$d" ]; do d=$(dirname "$d"); done ;;
  esac
  gov_dir "$cap"
  if [ "$kind" = path ]; then probe=$t; else probe=$(realpath -m -- "$d"); fi
  ingov=0
  if in_gov "$probe"; then
    ingov=1
    top=$cap
    [ "$kind" = path ] && label=$(gov_label "$t")
    [ "$kind" = commit ] && label='a commit in the governance root'
  else
    top=$(git -C "$d" rev-parse --show-toplevel 2>/dev/null) || continue
    [ "$kind" = path ] && label=${t#"$top"/}
    gov_dir "$top"
  fi
  # A missing governance root on an owner checkout (CAPSTONE_GOVERNANCE_DIR set, or .agents/approvals/*.json exists):
  # its gates and plans cannot be read, so nothing is let through.
  if gov_missing "$top"; then
    deny "Blocked: $GOV_MISSING_MSG, so the gates and plans kept there cannot be read (spec 015, contracts/governance-logs-layout.md). This call would write $label. Fix the variable, or clone the governance repository at $GOV_DIR."
  fi
  # Governance paths belong only under $GOV_DIR, never inside capstone (spec 015, T024a), whatever the approval state.
  if [ "$kind" = path ]; then
    case "$label" in
      gov:*) ;;
      *) if is_gov_path "$label"; then
           deny "Blocked: governance records belong under the governance root, not in capstone (spec 015, contracts/governance-logs-layout.md). This call would write $label; write $GOV_DIR/$label instead."
         fi ;;
    esac
  fi
  [ -n "${open[$top]+set}" ] || open[$top]=$(gates "$top")
  if [ -n "${open[$top]}" ]; then
    while IFS=$'\t' read -r scope message; do
      ok=0
      case "$kind:$scope" in
        path:turns)
          gov_turn "$label" && ok=1 ;;
        path:specs) case "$label" in specs/* | gov:specs/*) ok=1 ;; esac ;;
        commit:specs) ok=1 ;;
      esac
      [ "$ok" = 1 ] || deny "Blocked: a gate is open (ADR 0066, docs/ai-workflow/owner-communication.md). $message This call would write $label. Wait for the gate to clear; do not work around it."
    done <<< "${open[$top]}"
  fi

  # The owner's approval record (ADR 0072), in a checkout that carries the approval hook.
  [ -x "$top/.agents/hooks/approval.sh" ] || continue
  case "$kind:$label" in
    path:.agents/approvals/*) deny "Blocked: approval records are written only from the owner's approve <code> (ADR 0072). This call would write $label." ;;
    path:.agents/plans/*) continue ;;
  esac
  # Under the governance root only exchange turn files need no approval; critique.md, hand-offs and every other
  # record there are listed in an approved plan's files block as gov:<path>.
  [ "$kind" = path ] && gov_turn "$label" && continue
  # The approval check tells a governance commit and an unnamed write apart: a consensus plan (ADR 0109) can cover a
  # commit, never files the command does not name
  case "$kind" in
    path) arg=$label ;;
    commit) if [[ "$ingov" = 1 ]]; then arg=--gov-commit; else arg=--commit; fi ;;
    *) arg=--unknown ;;
  esac
  why=$("$here"/approval.sh check "$top" "$arg") ||
    deny "Blocked: $why (ADR 0072). This call would write $label. Post the plan as a plan file ending in a files block, with its code (.agents/hooks/approval.sh code <plan file>); the owner approves by typing approve <code>."
done
allow
