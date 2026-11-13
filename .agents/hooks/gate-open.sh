#!/usr/bin/env bash
# Gate guard (ADR 0066): no repo edit while a gate is open. Usage: gate-open.sh [check] | gate-open.sh list <dir>
#   check (PreToolUse on shell and file-writing tools): refuses a write that lands in a checkout with an open gate,
#         unless that gate still allows the path. Shell writes are found by pattern, so the check is approximate
#         (ADR 0066): redirections, sed -i, tee, mv, cp, python reading a script from stdin, and git commit (in the
#         checkout -C names: its staged files, -a's changed files, and the files named on its command line).
#   list <dir>: prints the open gates of the checkout that holds <dir>, one per line (the SessionStart card).
# The gates, and what each still allows:
#   - A critique round is running: specs/*/critique.md.lock exists in any worktree of the repo. Only exchange turn
#     files (specs/**/reviews/**) may change, and nothing is committed: the run records no round when HEAD moves.
#   - The current spec's critique is open (critique.md "- **Status**: open"). Only files under specs/ may change, so
#     the triage can change the spec; code waits for the round to pass. The current spec is specs/<NNN>-* on a
#     branch named <NNN>-*; an issue branch has none, so only the running-round gate applies there.
#   - An exchange of the current spec waits on a turn: its newest turn file, unless the owner wrote it, ends
#     "Status: your-turn" or "Status: needs-owner". Only exchange turn files may change, and nothing is committed
#     (agent-exchange.md).
# No agent override: the owner clears a gate by finishing it.
set -u

# gates <checkout>: one line per open gate, "<scope><TAB><message>"; scope turns = exchange turn files only,
# specs = files under specs/ only.
gates() {
  local top=$1 wt f b spec d last st
  while IFS= read -r wt; do
    for f in "$wt"/specs/*/critique.md.lock; do
      [ -e "$f" ] && printf 'turns\tA critique round is running (%s exists); it clears when the round finishes.\n' "$f"
    done
  done < <(git -C "$top" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p')

  b=$(git -C "$top" branch --show-current 2>/dev/null)
  case "$b" in [0-9][0-9][0-9]-*) ;; *) return 0 ;; esac
  for spec in "$top"/specs/"${b%%-*}"-*/; do
    [ -d "$spec" ] || continue
    spec=${spec%/}
    grep -qx -- '- \*\*Status\*\*: open' "$spec/critique.md" 2>/dev/null &&
      printf 'specs\tThe %s critique is open (critique.md Status: open); it clears when every finding is resolved and critique-verify --update-status passes, or the owner skips the round.\n' "${spec#"$top"/}"
    for d in "$spec"/reviews/*/ "$spec"/issues/*/reviews/*/; do
      last=""
      for f in "$d"[0-9][0-9]-*.md; do [ -e "$f" ] && last=$f; done
      # An owner turn is the owner's answer or approval (agent-exchange.md: an owner turn approving an exchange
      # closes it), so the owner is no longer waited on; it always says your-turn, so it is not read as a gate.
      case "$last" in '' | *-owner.md) continue ;; esac
      st=$(grep -E '^Status: ' "$last" | tail -n 1 | tr -d '\r')
      case "$st" in
        'Status: your-turn' | 'Status: needs-owner')
          printf 'turns\tThe exchange %s waits on %s (%s); it clears when the exchange is agreed or moved, or the owner answers.\n' "${d#"$top"/}" "${last##*/}" "$st" ;;
      esac
    done
  done
}

if [ "${1:-check}" = list ]; then
  top=$(git -C "${2:-.}" rev-parse --show-toplevel 2>/dev/null) || exit 0
  gates "$top" | cut -f 2
  exit 0
fi

. "$(dirname "$0")/lib.sh"
case "$KIND" in shell | write) ;; *) allow ;; esac

base=$(field '.cwd // ""')
[ -n "$base" ] || base=${REPO:-$PWD}
# Each target is an absolute path, or "?commit|<dir>" (a commit made from <dir>), or "?|<dir>" (a write whose files
# the pattern cannot name).
targets=()

add() { # add <word>: a path written by the command, relative to the directory the command runs in
  local t=$1
  t=${t#\"}; t=${t%\"}; t=${t#\'}; t=${t%\'}
  [ -n "$t" ] || return 0
  case "$t" in '~/'*) t=$HOME/${t#\~/} ;; /*) ;; *) t=$base/$t ;; esac
  targets+=("$(realpath -m -- "$t")")
}
unknown() { targets+=("?|$base"); }

git_commit() { # git_commit <simple command>: when it is a git commit, the checkout it acts on and the files it writes
  local -a g paths=()
  local out i k c x dir=$base sub="" all="" quoted=0 skip=0 rest=0 top f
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
      -C) i=$((i + 1)); case "${g[i]:-}" in /*) dir=${g[i]} ;; *) dir=$dir/${g[i]:-} ;; esac ;;
      -c) i=$((i + 1)) ;;
      -*) ;;
      *) sub=${g[i]}; break ;;
    esac
  done
  [ "$sub" = commit ] || return 0
  for ((i = i + 1; i < ${#g[@]}; i++)); do
    x=${g[i]}
    if [ "$skip" = 1 ]; then skip=0; continue; fi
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
      case "$x" in /*) ;; *) x=$dir/$x ;; esac
      targets+=("$(realpath -m -- "$x")")
    done
  fi
  while IFS= read -r f; do
    [ -n "$f" ] && targets+=("$top/$f")
  done < <(git -C "$top" diff --cached --name-only 2>/dev/null; [ "$all" = all ] && git -C "$top" diff --name-only 2>/dev/null)
}

segment() { # segment <simple command> <has heredoc 0|1>
  local -a w args=() files=()
  local n i x t cmd="" inplace=0 script=0 skip=0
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
        [A-Za-z_]*=*) continue ;;
        env | command | exec | nohup | time) continue ;;
      esac
      cmd=${x##*/}
    else
      args+=("$x")
    fi
  done

  case "$cmd" in
    cd)
      [ ${#args[@]} -gt 0 ] && case "${args[0]}" in /*) base=${args[0]} ;; *) base=$base/${args[0]} ;; esac ;;
    tee)
      for x in "${args[@]}"; do case "$x" in -*) ;; *) add "$x" ;; esac; done ;;
    mv | cp)
      t=""
      for x in "${args[@]}"; do case "$x" in -*) ;; *) t=$x ;; esac; done
      [ -n "$t" ] && add "$t" ;;
    sed)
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

declare -A open=()
for t in "${targets[@]}"; do
  case "$t" in
    '?commit|'*) kind=commit; d=${t#*|}; label='a commit' ;;
    '?|'*) kind=unknown; d=${t#*|}; label='files this command does not name (python reading stdin, or sed -i without a file)' ;;
    *) kind=path; d=$(dirname "$t"); label=$t
       while [ ! -d "$d" ]; do d=$(dirname "$d"); done ;;
  esac
  top=$(git -C "$d" rev-parse --show-toplevel 2>/dev/null) || continue
  [ -n "${open[$top]+set}" ] || open[$top]=$(gates "$top")
  [ -n "${open[$top]}" ] || continue
  [ "$kind" = path ] && label=${t#"$top"/}
  while IFS=$'\t' read -r scope message; do
    ok=0
    case "$kind:$scope" in
      path:turns) case "$label" in specs/*/reviews/*) ok=1 ;; esac ;;
      path:specs) case "$label" in specs/*) ok=1 ;; esac ;;
      commit:specs) ok=1 ;;
    esac
    [ "$ok" = 1 ] || deny "Blocked: a gate is open (ADR 0066, docs/ai-workflow/owner-communication.md). $message This call would write $label. Wait for the gate to clear; do not work around it."
  done <<< "${open[$top]}"
done
allow
