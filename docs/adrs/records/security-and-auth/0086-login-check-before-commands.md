# 0086. A login check before commands that need an account: account options, an agent hook, a per-terminal cache

- Status: Accepted
- Date: 2026-11-22
- Source: issue #288 (the owner's design defaults and research, 2026-11-22); plan
  `.agents/plans/issue-288-login-check/login-check.md`, reviewed in
  `docs/issues/288-login-check/reviews/login-check/` (turns 01-09) and approved by the owner

## Terms

- **Login check, login cache, account option, command rule, terminal key, session leader, boot ID, TTL:** see the
  [glossary](../../../glossary.md) (Workspace and workflow).
- **Agent hook, fail closed:** a script an agent runs before a tool call, which can refuse it; a guard that cannot
  run refuses rather than allows ([ADR 0058](../ai-assisted-workflow/0058-repo-agent-settings-tracked.md)).
- **Composition module, option registry, selection key:** see the [glossary](../../../glossary.md);
  [ADR 0081](../agent-chat-and-ai/0081-pluggable-by-injection.md).
- **`aws login`:** the AWS CLI v2 sign-in that keeps 15-minute credentials it refreshes for a session, 12 hours by
  default.
- **OAuth:** a sign-in where a service hands the tool a token after the owner approves in the browser.

## Context

Commands that need a signed-in account failed late, after they had spent time or CI money. On 2026-11-22 the local
pre-check for PR #287 failed `platform-shared-bedrock:unit` with `CredentialsProviderError: Your session has expired.
Please reauthenticate.`, because the `capstone-demo` `aws login` session had expired. Nothing checked a login
before a command ran.

The accounts differ in how a login can be checked and whether it says when it ends (research 2026-11-22, in the
exchange's turn 01):

- `claude auth status --json` reads local state and reports `loginExpiresAt`.
- `aws sts get-caller-identity` needs no IAM permission, but nothing non-secret reports the session's end.
- `gh auth status` calls the API; with `--json` it always exits 0.
- `git push` goes over SSH, not the `gh` token.
- `nx login --status` exits 0 even when it cannot verify the login.
- The xAI and Gemini keys are checked by a call that spends no tokens.
- Docker and Ollama are not logins but fail the same way.

## Decision

1. **A bin and a hook.** `tools-login`'s `login-check [account...]` checks the named accounts, or every account, for
   the owner. `login-check --command "<shell line>"` checks the accounts that line needs.
   `.agents/hooks/login-check.sh` runs it before every shell call, for both agents
   (`.claude/settings.json`, `.agents/hooks.json`; ADR 0058).
2. **Refuse, not warn.** An invalid login refuses the command with each problem and its fix. A simple command that
   starts with an account's own fix command (`aws login`, `gh auth login`) is never checked, so the fix always runs.
3. **Account options with one composition module** (ADR 0081).
   - Each account is an option in `tools/login/src/accounts/<key>/`, implementing `Account`: its command or request,
     how it reads the reply, its fix, its TTL, and its expiry when the login reports one.
   - `tools/login/src/accounts.ts` alone names accounts. It holds the registry (`ACCOUNTS`, whose keys are the
     selection key's type) and the command rules.
   - The tokenizer, matcher, cache, skip rule, runner and report never name an account.
   - The nine accounts:
     - `claude-subscription`
     - `aws-capstone-demo`
     - `github-cli`
     - `github-ssh`
     - `nx-cloud`
     - `xai-api-key`
     - `gemini-api-key`
     - `docker`
     - `ollama`
   - SonarQube Cloud's MCP login is left out: an OAuth login inside the agent, with no token for a script.
4. **Command rules over words, not text.** A small quote-aware tokenizer splits a shell line into simple commands and
   words. A rule matches when its words appear consecutively in one simple command. A rule word also matches a path's
   last segment, `*` stands for any characters, and a comma-separated word matches by each part. An Nx target rule is
   written once and matches both `nx run <project>:<target>` and `nx <target> <project>`.
   - A rule's accounts can be a function of the matched command's words. `consult-run --seats gemini` needs only the
     Gemini key; with no `--seats`, it needs all three seats (#297).
   - A command's leading `NAME=value` assignments are used for its own checks, over the hook's environment. For
     example, `OLLAMA_HOST=http://<host>:11434 … evals-live` checks that host. The programs a check starts get them
     too, so `DOCKER_HOST=… … e2e` runs `docker info` against that host. Such a check is neither read from nor
     written to the cache (#297).
   - `ollama:hydrate` starts Ollama and `ollama:drain` stops it, so neither needs Ollama up (#297).
5. **The cache and the skip rule.**
   - The cache is `.agents/state/logins.json`, gitignored. It holds, per account:
     - when the check last ran and last passed;
     - the expiry and where it came from;
     - a non-secret identity;
     - the terminal key.

     It never holds a token or key.
   - A passing result counts until the earlier of two times: its TTL, and its reported expiry less 10 minutes. It
     counts only for the same terminal key: a new terminal, a reboot or a reused process ID checks again (owner,
     2026-11-22).
   - A failure is recorded and always checked again.
   - Docker and Ollama are checked every time, never cached.
6. **Fail closed.** If the bin is missing, Node is missing, or the bin exits with anything but 0 or 1, the hook
   refuses the shell call, as the other guards do. Reads and edits are not checked, so a broken `tools-login` can still
   be fixed.

## Consequences

- A command that needs an invalid login stops before it starts and says how to fix it. Agents cannot finish an
  interactive login, so the refusal asks the owner to run the fix (`! <fix>` in Claude Code).
- Every shell call starts Node once: about 0.1 s when its accounts are cached or it needs none (measured
  2026-11-22). A stale account adds its check, from about 0.2 s (Claude) to about 2.7 s (Docker, checked every time).
- Claude's check reads local state, so a login revoked on the server is not seen until the command fails. The AWS
  check uses the profile `AWS_PROFILE` names. A cached AWS result is per account, not per profile, so a profile
  switch within its 10-minute TTL is not checked again.
- A rule word that matches a path's last segment also matches a folder of that name, for example
  `cd apps/web/ui/chat/e2e`. That runs the Docker check and refuses the call while Docker is down.
- Spec 013's quickstart runs `DOCKER_HOST=unix:///nonexistent/docker.sock … functional` on purpose to see the
  Docker-missing message. The hook refuses that line when an agent runs it. The owner runs it in a terminal, and CI
  runs it without the hook.
- A new account is one folder and one registry entry, plus its rules.
- Where the project lives is to be revisited (#296): `tools-infra`'s `aws-check` also probes the AWS sign-in, and
  `tools-review` reads the same key files.

## Alternatives considered

- **Warn instead of refuse:** the agent would run the command anyway and fail late, the problem this solves.
- **A check inside each tool:** every tool would repeat the same probes, and shell commands outside the repo's tools
  (`gh`, `git push`, `aws`) would stay unchecked.
- **One check per provider:** GitHub has two routes here, the `gh` token and the SSH key, and checking one misses the
  other.
- **A regular expression over the command line:** text inside quotes, such as a commit message naming `git push`,
  would match. The repo's rule is to parse, not scan, code.
- **Exit codes alone:** `gh auth status --json` and `nx login --status` exit 0 on a failed login, and `ssh -T` exits 1
  on a good one.
- **The session's end from `aws signin list-sessions`:** it reports `expiresAt`, but no page names the IAM
  permission it needs. A 10-minute TTL needs none.
- **The rule inside `tools-infra`:** kept separate for now, so a login-check change does not re-run the CDK tests;
  revisited in #296.
