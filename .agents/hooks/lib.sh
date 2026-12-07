# Shared input and output for the repo's agent hooks (ADR 0058). Sourced by each hook script.
# One script per guard serves both agents, so their guards cannot drift apart:
#   Claude Code:  JSON on stdin with session_id, tool_name, tool_input; allow = exit 0, block = message on stderr + exit 2.
#   Antigravity:  JSON on stdin with conversationId, toolCall {name, args}; reply is JSON on stdout
#                 ({"decision": "allow" | "deny", "reason"} before a tool, {} after it).

# The governance root helpers (spec 015): definitions only, so nothing runs before the input checks below.
. "$(dirname "${BASH_SOURCE[0]}")/gov.sh"

payload=$(cat)

# Fail closed: a guard that cannot read its input refuses the call instead of letting it through. The refusal is
# written without jq, in the format of whichever agent is asking.
guard_fail() {
  local m="Agent guards cannot run: $1. Install jq (ADR 0058) or fix the hook input."
  # A hook on the owner's own message (approval.sh record) lets it through instead: refusing would block every prompt,
  # and failing there only means no approval is recorded (ADR 0072).
  if [ "${GUARD_FAIL_OPEN:-}" = 1 ]; then
    case "$payload" in *'"conversationId"'* | *'"toolCall"'*) printf '{}\n' ;; esac
    exit 0
  fi
  case "$payload" in
    *'"conversationId"'* | *'"toolCall"'*) printf '{"decision":"deny","reason":"%s"}\n' "$m"; exit 0 ;;
    *) printf '%s\n' "$m" >&2; exit 2 ;;
  esac
}
command -v jq > /dev/null 2>&1 || guard_fail 'jq is not installed'
printf '%s' "$payload" | jq -e 'type == "object"' > /dev/null 2>&1 || guard_fail 'the hook input is not a JSON object'

field() { printf '%s' "$payload" | jq -r "$1" 2>/dev/null; }

if [ "$(field 'has("toolCall") or has("conversationId")')" = true ]; then
  AGENT=agy
  SID=$(field '.conversationId // "unknown"')
  TOOL=$(field '.toolCall.name // ""')
  CMD=$(field '.toolCall.args.CommandLine // .toolCall.args.command // ""')
  PATH_ARG=$(field '.toolCall.args.Path // .toolCall.args.AbsolutePath // .toolCall.args.SearchPath // .toolCall.args.SearchDirectory // ""')
  ERR=$(field '.error // ""')
  REPO=$(field '.workspacePaths[0] // ""')
  # The owner's last message, on every PreInvocation (it stays the same across the model calls that follow it).
  PROMPT=$(field '.lastUserInput // ""')
else
  AGENT=claude
  SID=$(field '.session_id // "unknown"')
  TOOL=$(field '.tool_name // ""')
  CMD=$(field '.tool_input.command // ""')
  PATH_ARG=$(field '.tool_input.file_path // .tool_input.notebook_path // .tool_input.path // ""')
  # Claude Code runs PostToolUse only after a tool succeeds.
  ERR=""
  REPO=${CLAUDE_PROJECT_DIR:-}
  # UserPromptSubmit's submitted text.
  PROMPT=$(field '.prompt // ""')
fi

# The kind of tool, named the same way for both agents.
case "$TOOL" in
  Bash | run_command) KIND=shell ;;
  Read | read_file | view_file) KIND=read ;;
  Grep | Glob | grep_search | find_by_name) KIND=search ;;
  # Antigravity's file-writing tools as its transcripts name them (2026-11-12): write_file and edit_file, both with Path.
  Write | Edit | MultiEdit | NotebookEdit | write_file | edit_file) KIND=write ;;
  *) KIND=other ;;
esac

allow() {
  [ "$AGENT" = agy ] && printf '{"decision":"allow"}\n'
  exit 0
}

deny() {
  if [ "$AGENT" = agy ]; then
    jq -cn --arg r "$1" '{decision: "deny", reason: $r}'
    exit 0
  fi
  printf '%s\n' "$1" >&2
  exit 2
}

# The reply after a tool has run (PostToolUse).
done_after() {
  [ "$AGENT" = agy ] && printf '{}\n'
  exit 0
}

# True when the shell command line matches the extended regular expression in $1.
cmd_matches() { printf '%s' "$CMD" | grep -Eq "$1"; }

# A command starts at the beginning of the line or after a shell separator.
CMD_START='(^|[;&|(]|&&|\|\|)[[:space:]]*'
