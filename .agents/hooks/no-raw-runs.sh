#!/usr/bin/env bash
# PreToolUse: keep agents out of the tracked critique-runs folders (specs/<spec>/critique-runs/: tens of MB of one-line
# raw JSON; a sub-agent got stuck in them during spec 012). The root .ignore makes ripgrep, and so the Grep tools, skip
# them on wider searches; this guard covers what .ignore cannot: a tool pointed into such a folder, a command that
# prints its files, and git grep, grep -r or rg --no-ignore over a folder that holds one. One named file stays readable,
# and commands that only name the folder (git add, ls, du) pass.
set -u
. "$(dirname "$0")/lib.sh"

RUNS=critique-runs
CWD=$(field '.cwd // ""')
base=${CWD:-${REPO:-$PWD}}
top=$(git -C "$base" rev-parse --show-toplevel 2> /dev/null) || top=${REPO:-$base}
# The governance root (gov.sh; spec 015) holds critique-runs folders too, at the same paths under it.
gov_dir "$top"
GOV_REL=${GOV_DIR#"$top"/}

refuse() {
  deny "Blocked: $1 reaches a $RUNS folder (raw review logs, tens of MB of one-line JSON). Leave it out (git grep ... -- ':!**/$RUNS/**', grep -r --exclude-dir=$RUNS, rg -g '!**/$RUNS/**') or name one file."
}

abs_of() { case "$1" in /*) realpath -m -- "$1" ;; *) realpath -m -- "$base/$1" ;; esac; }
has_glob() { case "$1" in *[*?[]*) return 0 ;; esac; return 1; }
# A critique-runs folder, or a path inside one
in_runs() { case "$1" in *"$RUNS" | *"$RUNS"/ | *"$RUNS"/*) return 0 ;; esac; return 1; }
# One named file inside it: no glob characters, and not the folder itself
one_file() {
  has_glob "$1" && return 1
  case "$1" in *"$RUNS" | *"$RUNS"/) return 1 ;; esac
  [ ! -d "$(abs_of "$1")" ]
}
# A recursive search of the path reaches a runs folder: the repo, specs/, a spec folder holding one, or a glob over
# specs; and the same under the governance root
covers() {
  local a
  if has_glob "$1"; then
    case "$1" in '*' | specs* | ./specs* | "$top"/specs* | "$GOV_REL"* | ./"$GOV_REL"* | "$GOV_DIR"*) return 0 ;; esac
    return 1
  fi
  a=$(abs_of "$1")
  [ "$a" = "$top" ] || [ "$a" = "$top/specs" ] || [ "$a" = "$GOV_DIR" ] || [ "$a" = "$GOV_DIR/specs" ] || [ -d "$a/$RUNS" ]
}
# A word that leaves the folder out: a git exclude pathspec, an rg negated glob, grep's --exclude-dir
excludes() {
  # A git exclude counts only when it reaches into the folder; ':!specs/*/critique-runs' names the folders and leaves
  # their files in the search
  case "$1" in ':!'*"$RUNS/"* | ':('*exclude*')'*"$RUNS/"* | '!'*"$RUNS"* | --glob=!*"$RUNS"* | --exclude-dir=*"$RUNS"*) return 0 ;; esac
  return 1
}

case "$KIND" in
  read)
    in_runs "$PATH_ARG" && ! one_file "$PATH_ARG" && refuse 'reading'
    allow ;;
  search)
    in_runs "$PATH_ARG" && ! one_file "$PATH_ARG" && refuse 'this search'
    # Glob's pattern and the grep tools' file filter (Grep's glob, Grok CLI grep's include) name paths too; their
    # own pattern is a regular expression, not a path
    case "$TOOL" in
      Glob) g=$(field '.tool_input.pattern // ""') ;;
      Grep | grep) g=$(field '.tool_input.glob // .tool_input.include // ""') ;;
      *) g="" ;;
    esac
    case "$g" in '!'*) ;; *"$RUNS"*) refuse 'this search' ;; esac
    allow ;;
  shell) ;;
  *) allow ;;
esac

# Only a command that names the folder or searches needs reading word by word
case "$CMD" in *"$RUNS"* | *grep* | *rg*) ;; *) allow ;; esac

# The first line's words as the shell reads them (quotes kept together); plain splitting when a quote does not close
if out=$(printf '%s' "${CMD%%$'\n'*}" | xargs -n 1 printf '%s\n' 2> /dev/null); then
  mapfile -t W <<< "$out"
else
  read -ra W <<< "$CMD"
fi

excluded=0
prev=""
for w in "${W[@]}"; do
  { excludes "$w" || { [ "$prev" = --exclude-dir ] && in_runs "$w"; }; } && excluded=1
  prev=$w
done

# A command that prints file contents must name one file, not a folder or a glob. Each command between separators is
# read on its own, so `ls <folder>; cat <log>` passes.
READERS=' cat less more head tail grep egrep fgrep rg ugrep jq sed awk strings xxd od bat '
start=1
reader=0
prev=""
for w in "${W[@]}"; do
  case "$w" in '|' | '||' | '&&' | ';' | '&') start=1; prev=""; continue ;; esac
  arg=${w%;}
  if [ "$start" = 1 ]; then
    case "$READERS" in *" ${arg##*/} "*) reader=1 ;; *) reader=0 ;; esac
    start=0
  elif [ "$reader" = 1 ] && ! excludes "$arg" && [ "$prev" != --exclude-dir ] && in_runs "$arg" && ! one_file "$arg"; then
    refuse 'this command'
  fi
  # A word ending in ; ends its command
  [ "$arg" != "$w" ] && start=1
  prev=$arg
done

# git grep, grep -r and rg --no-ignore over a folder that holds one, without leaving it out
for ((j = 0; j < ${#W[@]}; j++)); do
  t=${W[j]##*/}
  case "$t" in grep | egrep | fgrep | rg) ;; *) continue ;; esac
  git=0
  { { [ "$j" -ge 1 ] && [ "${W[j - 1]##*/}" = git ]; } || { [ "$j" -ge 3 ] && [ "${W[j - 3]##*/}" = git ] && [ "${W[j - 2]}" = -C ]; }; } && git=1
  seg=()
  for ((k = j + 1; k < ${#W[@]}; k++)); do
    case "${W[k]}" in '|' | '||' | '&&' | ';' | '&') break ;; esac
    seg+=("${W[k]}")
  done
  recursive=$git
  noignore=0
  [ "$t" = rg ] && recursive=1
  for w in "${seg[@]}"; do
    case "$w" in
      --recursive | --dereference-recursive) recursive=1 ;;
      --no-ignore* | -u | -uu | -uuu) noignore=1 ;;
      --*) ;;
      -*[rR]*) recursive=1 ;;
    esac
  done
  # The path arguments: after --, or every word after the pattern (the first word that is not an option)
  paths=()
  pattern=0
  dd=0
  skip=0
  for w in "${seg[@]}"; do
    if [ "$skip" = 1 ]; then skip=0; continue; fi
    if [ "$dd" = 1 ]; then paths+=("$w"); continue; fi
    case "$w" in
      --) dd=1 ;;
      -e | -f | --regexp | --file) pattern=1; skip=1 ;;
      -g | --glob | --exclude-dir | --include | --exclude | -t | --type | -m | --max-count | -A | -B | -C | --context) skip=1 ;;
      '>'* | [0-9]'>'* | '<'*) break ;;
      -*) ;;
      *) if [ "$pattern" = 0 ]; then pattern=1; else paths+=("$w"); fi ;;
    esac
  done
  [ ${#paths[@]} -gt 0 ] || paths=(.)
  for p in "${paths[@]}"; do
    excludes "$p" && continue
    if in_runs "$p"; then
      one_file "$p" || refuse 'this search'
      continue
    fi
    # ripgrep skips the folders through .ignore unless told not to
    if [ "$recursive" = 1 ] && [ "$excluded" = 0 ] && covers "$p" && { [ "$t" != rg ] || [ "$noignore" = 1 ]; }; then
      refuse 'this search'
    fi
  done
done
allow
