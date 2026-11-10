# Grok CLI cheat sheet

Checked against `grok 1.0.70` (stable) and `grok models` on this machine. `grok-4.7[fast=true]` was not sent to the API.

Speed, thinking, and sub-agents are three separate knobs. The model list here is `grok-4.7` (default), `grok-4.7-build-fast`, `grok-4.6`, and `grok-4.5`. Clap rejects `--fast`, `--speed`, `--thinking`, and `--thought-level`.

## How another agent should call Grok

Use `-p`. A bare `grok "prompt"` opens the interactive TUI and waits. Headless mode does not read the prompt from stdin.

```bash
grok -p "PROMPT" \
  --cwd /path/to/repo \
  -m grok-4.7 \
  --reasoning-effort high \
  --output-format json \
  --always-approve \
  --max-turns 40
```

Parse stdout `.text` and `.sessionId`. Logs and permission notes go to stderr. Resume with:

```bash
grok -p "follow-up" --resume "$SESSION_ID" --output-format json
```

Faster model: `-m grok-4.7-build-fast`. Less thinking: `--reasoning-effort low` (or `minimal` / `none`). No child agents: add `--no-subagents`.

## Models

| Flag / form | What it does |
|---|---|
| `-m`, `--model <ID>` | Model for this process. Works on `grok` and on `grok agent`. |
| `grok models` | Print the catalog and the default, then exit. |
| `grok-4.7` | Default on this install. |
| `grok-4.7-build-fast` | Fast catalog model on this install. This is the speed switch. |
| `grok-4.6`, `grok-4.5` | Older catalog models. |
| `name[fast=true]` | Documented serving-tier syntax for agents that advertise model settings. The same string is valid for `-m` and as the saved default. Example: `grok-4.7[fast=true]`. `name[fast=false]` is the standard tier. The built-in agent does not offer this picker itself. |
| `grok-4.7-high-fast` | Documented flat id that bakes effort and the fast tier into one model id. A window or effort typed after it overrides the id. This install's `grok models` did not list that flat id. |
| `/model <name> [window] [effort]` | In the TUI only. Alias `/m`. |
| `GROK_DEFAULT_MODEL` or `[models] default` | Persistent default. `-m` wins for that process. |

A fleet `requirements.toml` `allowed_models` list replaces the user's allowlist. `-m` outside that list is rejected after the catalog loads.

## Thinking level

| Flag | What it does |
|---|---|
| `--reasoning-effort <LEVEL>` | Reasoning effort for this session. Alias `--effort`. Works in the TUI and in headless mode. |
| `/effort <level>` | Same knob inside a live TUI session, without changing the model. |

Canonical levels, each a separate tier: `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`. The model only accepts levels its own menu advertises. Per-model menu ids (for example `deep`) are accepted and mapped to the wire value.

A flat model id can already include an effort (`grok-4.7-high-fast`). Passing `--reasoning-effort` still sets the session effort on top of a normal model id.

Persistent default, when the model supports it:

```toml
[models]
default_reasoning_effort = "high"
```

ACP sessions use the same values through `session/set_config_option` with `configId: "reasoning_effort"` (`minimal`, `low`, `medium`, `high`, `xhigh`). A model that does not advertise reasoning effort drops that option.

## Sub-agents

Sub-agents are on by default. Only the top-level session can spawn them. A child that calls `spawn_subagent` fails the depth limit.

| Control | Effect |
|---|---|
| `--no-subagents` | This process cannot spawn sub-agents. Also `GROK_SUBAGENTS=0`, or `[subagents] enabled = false`. |
| `--agents <JSON>` | Inline sub-agent definitions. Headless only. Ignored in the TUI, with a warning. |
| `--agent <NAME>` | Agent name or path to a definition file for the session. |
| `--disallowed-tools Agent` | Remove all sub-agent spawning. |
| `--disallowed-tools "Agent(explore)"` | Block one type. |
| `--disallowed-tools "Agent(explore, plan)"` | Block several types. |
| `--max-turns <N>` | Cap main-agent model rounds. Headless only. |
| `--background-wait-timeout <SECS>` | How long headless waits for background shells and sub-agents after the latest turn. Default 600. Hidden from `grok help`; the binary accepts it. |
| `--no-wait-for-background` | Exit when the first turn ends and stop leftover background work. Exit code stays 0 for that stop. Hidden from `grok help`; the binary accepts it. |
| `--background-shell-timeout <SECS>` | Daemon route only. Caps background shells, then keeps waiting on sub-agents. Cannot be combined with `--background-wait-timeout`. |

`spawn_subagent` parameters the model actually gets: `prompt`, `description`, `run_in_background` (default `true`), `isolation` (`none` or `worktree`), `resume_from`, `cwd`. Built-in types are `general-purpose` (default, can edit), `explore` (read and shell, no edits), and `plan` (read and shell, no edits). With `GROK_SUBAGENT_MODEL_INHERITANCE=1` and an all-xAI catalog, children inherit the parent model and a spawn that names a model fails.

A headless prompt can also start a workflow:

```bash
grok -p '/workflow-name --agent-budget 32 --effort high the question'
```

That `--effort` applies to the workflow's children and leaves the session effort alone. Budget range is 1–1024, default 128.

## Headless output and permissions

`--output-format` is `plain` (default), `json`, `streaming-json`, or `streaming-messages-json`.

`json` is one object after the run: `text`, `stopReason`, `sessionId`, `requestId`, `cwd`, plus `usage`, `num_turns`, and `modelUsage` when the prompt reached the model. `streaming-json` is one JSON object per line (`text`, `thought`, `tool_call`, `tool_call_update`, `usage`, `end`, `error`). `--include-partial-messages` only changes `streaming-messages-json`.

`--json-schema <SCHEMA>` forces JSON that matches the schema and implies `--output-format json`.

| Permission | Meaning |
|---|---|
| `--always-approve` | Run tools without prompts. Alias `--yolo` (hidden from `grok help`). Same as `--permission-mode bypassPermissions`. Deny rules and hooks still apply. |
| `--permission-mode` | `default`, `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`, `plan`. |
| `--allow <RULE>` | Auto-approve a glob. Aliases `--allowedTools`, `--allowed-tools`. Repeatable. |
| `--deny <RULE>` | Deny a glob. Alias `--disallowedTools`. Repeatable. Deny wins. |
| `--tools <list>` | Allowlist of built-in tool ids. |
| `--disallowed-tools <list>` | Remove tools. Wins when both flags are set. |

Without always-approve, a headless run cannot ask. A tool that needs approval is skipped, stderr says so, and the exit code stays 0.

Rule shape is `Bash(glob)`, `Edit(glob)`, `Write(glob)`, `Read(glob)`, `Grep(glob)`, `WebFetch(glob)`, `MCPTool(...)`. A bare `Bash` allows every shell command.

Useful tool ids: `read_file`, `grep`, `list_dir`, `run_terminal_cmd`, `search_replace`, `write`, `web_search`, `web_fetch`. Shell-facing names `run_terminal_command` and `spawn_subagent` also match on the shell route.

Exit codes: `0` success, `1` error (also a workflow that did not finish, or a post-prompt turn that failed), `130` SIGINT, `143` SIGTERM.

## Every top-level flag

`grok help` is the long form. `grok --help` is shorter. These flags exist on `grok` itself:

| Flag | Role |
|---|---|
| `[PROMPT]` | Initial prompt for an interactive session. |
| `-p`, `--single <PROMPT>` | One shot. Print the answer and exit. |
| `--prompt-file <PATH>` | Headless prompt from a file. |
| `--prompt-json <JSON>` | Headless prompt as JSON content blocks. |
| `--verbatim` | Send the prompt text unchanged. |
| `-m`, `--model <MODEL>` | Model id. |
| `--reasoning-effort <EFFORT>` | Thinking level. Alias `--effort`. |
| `--output-format <FMT>` | `plain`, `json`, `streaming-json`, `streaming-messages-json`. |
| `--include-partial-messages` | Deltas for `streaming-messages-json` only. |
| `--json-schema <SCHEMA>` | Structured output. Implies `json`. |
| `--max-turns <N>` | Turn cap. Headless only. |
| `--no-subagents` | Disable sub-agents. |
| `--agents <JSON>` | Inline sub-agent definitions. Headless only. |
| `--agent <NAME>` | Session agent name or file. |
| `--always-approve` / `--yolo` | Skip permission prompts. |
| `--permission-mode <MODE>` | See the table above. |
| `--allow <RULE>` / `--deny <RULE>` | Permission globs. |
| `--tools` / `--disallowed-tools` | Tool allowlist and denylist. |
| `--rules <TEXT>` | Extra system-prompt rules. |
| `--system-prompt-override <PROMPT>` | Replace the system prompt. Alias `--system-prompt`. |
| `--disable-web-search` | Remove web search and web fetch. |
| `--no-plan` | Disable plan mode. |
| `--cwd <PATH>` | Working directory. Project root walks up to `.git`. |
| `--add-dir <DIR>` | Extra trusted folder. Repeatable. Refused with `-r` or `-c`. |
| `-s`, `--session-id <UUID>` | Create a new session with this UUID. Errors if it exists. |
| `-r`, `--resume [ID_OR_TITLE]` | Resume by id or title. Omit the value to resume the newest session. |
| `-c`, `--continue` | Resume the newest session in this directory. |
| `--fork-session` | With `-r` or `-c`, copy into a new session id. |
| `-w`, `--worktree [NAME]` | Run in a new git worktree. |
| `--worktree-ref <REF>` | Base ref for that worktree. Alias `--ref`. |
| `--restore-code` | On resume, also restore the saved repo snapshot. |
| `--sandbox <PROFILE>` | `off` (default), `workspace`, `devbox`, `read-only`, `strict`. Env `GROK_SANDBOX`. |
| `--trust` | Trust this folder (hooks, project skills, project MCP). Hidden from `grok help`. |
| `--no-auto-update` | Skip update checks this session. Hidden on the main command. |
| `--background-wait-timeout <SECS>` | Background-work wait. Hidden. |
| `--no-wait-for-background` | Do not wait. Hidden. |
| `--background-shell-timeout <SECS>` | Daemon-only shell cap. Hidden. |
| `--no-alt-screen` | Inline terminal, no alternate screen. |
| `--fullscreen` | Fullscreen TUI this session. |
| `--minimal` | Experimental scrollback-native rendering. |
| `--oauth` | Force browser login from the welcome screen. |
| `--debug` / `--debug-file <FILE>` | Debug logs. |
| `--leader-socket <PATH>` | Custom leader socket. Default `~/.grok/leader.sock`. |
| `-v`, `--version` | Print the version. |
| `-h`, `--help` | Short help. `grok help` is the long form. |

Auth for a caller with no browser: `XAI_API_KEY`, or `grok login --device-auth` (alias `--device-code`). `grok login --oauth` forces the browser flow.

Env vars that change the same knobs: `GROK_DEFAULT_MODEL`, `GROK_SUBAGENTS=0`, `GROK_SUBAGENT_MODEL_INHERITANCE=1`, `GROK_SANDBOX`, `GROK_MEMORY=0`, `GROK_DISABLE_AUTOUPDATER=1`, `GROK_AGENT`, `XAI_API_KEY`, `GROK_CONFIG` (JSON overlay, including `models.default_reasoning_effort`).

## Other commands

These are the subcommands. Global `--debug`, `--debug-file`, and `--leader-socket` sit on all of them.

| Command | What it is for |
|---|---|
| `grok agent [--model] [--reasoning-effort] [--always-approve] [--agent-profile] [--plugin-dir] [--leader\|--no-leader] {stdio\|headless\|serve\|leader}` | Long-lived ACP agent. `serve` adds `--bind`, `--secret`, `--remote`. |
| `grok models` | Print models and exit. |
| `grok login [--oauth\|--device-auth]` | Sign in. |
| `grok logout` | Clear cached credentials. |
| `grok sessions {list\|search\|delete}` | Session history. |
| `grok export <SESSION_ID> [OUTPUT]` | Transcript as Markdown. `-c` copies to the clipboard. |
| `grok usage <SESSION_ID> [TURN]` | Stored token and cost usage. |
| `grok inspect [--json]` | Config discovered for this directory. |
| `grok doctor [--json]` | Terminal and clipboard checks. |
| `grok mcp {list\|add\|remove\|enable\|disable\|doctor}` | MCP servers. |
| `grok memory clear` | Clear memory files. |
| `grok plugin {list\|install\|uninstall\|update\|enable\|disable\|details\|validate\|tag\|marketplace}` | Plugins. `install` accepts `--trust`. |
| `grok worktree {create\|list\|show\|rm\|gc\|detach\|salvage\|clean-artifacts\|redirect\|db}` | Worktrees. |
| `grok update [--check] [--json] [--force-reinstall] [--version] [--alpha\|--stable]` | Installer channel. |
| `grok leader {list\|info\|kill\|worker}` | Running leader processes. |
| `grok clone <URL> [DIR] [-b REF] [--full-history]` | Lazy git clone. |
| `grok completions <SHELL>` | Shell completion script. |
| `grok dashboard` | Open the dashboard. |
| `grok setup [--json]` | Fetch managed config. |
| `grok trace <SESSION_ID> [--local] [-o PATH] [--json]` | Export a session trace. |
| `grok version [--json]` | Version. Alias `v`. |
| `grok du [--json] [--clean] [--yes]` | Disk use under `~/.grok`. |
| `grok worker` / `grok wrap <cmd>` | Cursor private worker, and clipboard wrapping. |
| `grok help <command>` | Long help for that command. |
