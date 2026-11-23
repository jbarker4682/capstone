# tools-login

The login check ([ADR 0086](../../docs/adr/0086-login-check-before-commands.md), #288). Before a command that
needs an account runs, it checks that the account is signed in, and refuses the command with the fix when it is not.
It runs two ways:

- The owner runs `login-check`.
- Both agents run it from an agent hook before every shell call.

A passing result is cached per terminal session, so most shell calls cost one start of Node (about 0.1 s). The tool is
tooling only: nothing in it ships in an app, and it has no third-party dependencies.

## How it fits together

```mermaid
flowchart TD
  A[Agent shell call] --> H[".agents/hooks/login-check.sh (both agents)"]
  O[Owner: login-check account...] --> B
  H -->|"--command line"| B["bin/login-check.js, src/cli.ts"]
  B --> M["accounts.ts: command rules to account keys (match-accounts.ts, command-words.ts)"]
  M -->|none| OK[exit 0: allow]
  M -->|keys| C{"fresh in this terminal? (fresh.ts, terminal-key.ts, .agents/state/logins.json)"}
  C -->|yes| OK
  C -->|no| P["the account option's check() through the probe"]
  P --> W["write the cache entry (login-cache.ts)"]
  W -->|all valid| OK
  W -->|any invalid| R["exit 1: refuse with each problem and its fix (report.ts)"]
```

## Running it

```sh
node tools/login/bin/login-check.js                      # every account
node tools/login/bin/login-check.js aws-capstone-demo    # named accounts
node tools/login/bin/login-check.js --command "git push" # the accounts that shell line needs (the hook's form)
pnpm nx run tools-login:login-check                      # every account, through Nx
```

- Exit 0: every login is valid, or the line needs no account.
- Exit 1: a login is invalid; the output names each problem and its fix.
- Exit 2: a usage or internal error, such as an unknown account name. The hook then refuses the call (fail closed).

## Accounts

| Key | Check | Passes when | Counts for |
|---|---|---|---|
| `claude-subscription` | `claude auth status --json` (local state) | exit 0 and `loggedIn` | 24 hours, ending before `loginExpiresAt` |
| `aws-capstone-demo` | `aws sts get-caller-identity --profile <AWS_PROFILE, default capstone-demo>` | exit 0 with an `Arn` | 10 minutes |
| `github-cli` | `gh auth status --active --hostname github.com --json hosts` | the entry's `state` is `success` | 30 minutes |
| `github-ssh` | `ssh -T -o BatchMode=yes git@github.com` | GitHub's "successfully authenticated" greeting (exit 1) | 30 minutes |
| `nx-cloud` | `pnpm nx login --status` | a `✔` line for `(this workspace)` (it exits 0 either way) | 30 minutes |
| `xai-api-key` | `GET https://api.x.ai/v1/api-key` with the key from `XAI_API_KEY_FILE` | HTTP 200 and none of `api_key_blocked`, `api_key_disabled`, `team_blocked` | 60 minutes |
| `gemini-api-key` | `GET …/v1beta/models?pageSize=1` with the key from `GEMINI_API_KEY_FILE` | HTTP 200 (the key exists; billing is not checked) | 60 minutes |
| `docker` | `docker info` | exit 0 | checked every time |
| `ollama` | `GET ${OLLAMA_HOST}/api/tags` | HTTP 200 | checked every time |

### Which commands need which accounts

The command rules live in `src/accounts.ts`. A rule matches when its words appear one after another in one simple
command (the parts of a shell line between `;`, `&&`, `||`, `|`):

- Quoted text is one word, so a commit message that mentions `git push` matches nothing.
- A rule word also matches the last part of a path, so `review.js` matches `tools/review/bin/review.js`.
- `*` stands for any characters.
- Each part of a comma-separated word matches on its own, so `-t lint,functional` matches `functional`.

A command that starts with an account's fix (`aws login`, `gh auth login`, `claude auth login`, `pnpm nx login`,
`ssh-add`) is never checked, so the fix always runs. `pnpm ollama:hydrate` starts Ollama and `pnpm ollama:drain`
stops it, so neither is checked.

Two more things shape what a command needs and how it is checked (#297):

- A rule can pick its accounts from the command's words: `consult-run --seats gemini` needs only the Gemini key,
  and with no `--seats` it needs all three seats.
- A command's leading `NAME=value` assignments are used for its own checks. `OLLAMA_HOST=http://<host>:11434 pnpm
  nx run platform-chat-app:evals-live` checks that host, and `AWS_PROFILE=x aws …` checks profile `x`. The
  programs a check starts get them too (`DOCKER_HOST=… pnpm nx run x:e2e` runs `docker info` against that host).
  Such a check is never read from or written to the cache.
- `--seats` names are read as `consult-run` reads them: trimmed, in any case.

### The cache

`.agents/state/logins.json` is gitignored. It holds one entry per account:

- the terminal key;
- when the check ran;
- whether it passed, and when it last passed;
- the expiry and where it came from;
- a non-secret identity;
- the problem, when it failed.

It never holds a token or key. A passing entry counts until the earlier of its TTL and its reported expiry less 10
minutes, and only in the terminal that made it. The terminal key hashes three things:

- the boot ID;
- the session ID of the terminal's shell;
- that shell's start time.

A new terminal, a reboot or a reused process ID therefore checks again. A failure is checked again on the next call.

## Adding an account

1. A folder `src/accounts/<key>/` with `<key>.ts`, exporting one `Account` (`src/account.ts`): its title, fix,
   `recheckAfterMinutes` (0 for every time) and `check(probe)`. The check uses only the injected `Probe`.
2. Its tests in `src/accounts/<key>/tests/<key>.unit.ts`, against a fake probe fed the vendor's recorded replies.
3. One entry in `ACCOUNTS` and its command rules in `src/accounts.ts`; for an Nx target, `nxTarget(project, target,
   accounts)`.

No generic file changes: the tokenizer, matcher, cache, skip rule, runner and report never name an account.

## Tests

`pnpm nx run tools-login:unit`. Generic code is tested on generated accounts, rules, clocks and `/proc` trees. Each
account is tested on the reply shapes recorded on 2026-11-22. The hook's cases, in both agents' input formats, are in
`.agents/hooks/tests/run.sh`.

## Competencies

Rows in [docs/competencies.md](../../docs/competencies.md); diagrams: the one above and the overview in that file;
decision: [ADR 0086](../../docs/adr/0086-login-check-before-commands.md).

- Implemented:
  - Logins checked before the commands that need them, with an expiry-aware cache per terminal, for both agents:
    Built ([diagram](#how-it-fits-together); the row of the same name in
    [12. Leadership and process](../../docs/competencies.md#12-leadership-and-process), Built).
- Planned:
  - Where the tool lives, and one source for the AWS sign-in probe it shares with `tools-infra`'s `aws-check`:
    Backlog, #296.

## Terms

- **Login check, login cache, account option, command rule, terminal key, session leader, boot ID, TTL:** see the
  [glossary](../../docs/glossary.md) (Workspace and workflow).
- **Agent hook, fail closed:** a script an agent runs before a tool call, which can refuse it; a guard that cannot run
  refuses ([ADR 0058](../../docs/adr/0058-repo-agent-settings-tracked.md)).
- **Probe:** the effects an account option may use (run a process, an HTTP GET, read a file, the environment), passed
  in so tests replace them.
- **Simple command:** one command of a shell line, between separators such as `;`, `&&`, `||` and `|`.
- **Composition module, option registry:** see the [glossary](../../docs/glossary.md);
  [ADR 0081](../../docs/adr/0081-pluggable-by-injection.md).
