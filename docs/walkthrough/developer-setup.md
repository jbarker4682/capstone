# Developer setup

For a new developer: what to install, how to get the code building and tested, where your secrets live, how to run
the database and services on your own machine, how the AI agents work in this repository, and how to reach AWS. Every
command here comes from the repository's own scripts and READMEs; each section links the README it comes from.

- [1. Prerequisites](#1-prerequisites)
- [2. Clone and install](#2-clone-and-install)
- [3. Developer credentials (Bitwarden)](#3-developer-credentials-bitwarden)
- [4. The local database and services](#4-the-local-database-and-services)
- [5. Verify a change](#5-verify-a-change)
- [6. The AI workflow at a glance](#6-the-ai-workflow-at-a-glance)
- [7. AWS access for deploys](#7-aws-access-for-deploys)
- [Terms](#terms)

## 1. Prerequisites

| Tool | Version | Why | Declared in |
|---|---|---|---|
| Node.js | 22.23.4 or later | runs every build, test and tool | `engines` in the root `package.json` (there is no `.nvmrc`) |
| pnpm | 12.10.1 | the only package manager (no npm, no yarn) | `packageManager` in the root `package.json` |
| Docker (Docker Desktop on Windows and macOS) | any current | functional and end-to-end tests start PostgreSQL in a container (Testcontainers); the local database runs in Docker Compose | [testing strategy](../testing/strategy.md), [platform-db-migrate-app](../../apps/platform/db-migrate/app/README.md#local-database) |
| gitleaks | 8.30.1, on the `PATH` | the pre-commit hook scans each commit for secrets and refuses every commit without it ([install](https://github.com/gitleaks/gitleaks#installing)) | `.githooks/pre-commit`, `GITLEAKS_VERSION` in `.github/workflows/ci.yml` |
| jq | any current | the agent hooks read their input with it ([ADR 0058](../adr/0058-repo-agent-settings-tracked.md)) | `.agents/hooks/` |
| Bitwarden Secrets Manager CLI, `bws` | 2.1.0 exactly | your local secrets and the review tools' keys ([section 3](#3-developer-credentials-bitwarden)) | `BWS_VERSION` in `tools/secrets/src/bws.ts` |
| Ollama | any current; optional | only for runs against a real local model (`chat-e2e:e2e-real`, the eval re-recording); the normal tests use a scripted stand-in, `fake-ollama` | [chat-e2e](../../apps/web/ui/chat/e2e/README.md), [platform-chat-app](../../apps/platform/chat/app/README.md#eval-set) |
| AWS CLI and `uvx` | any current; only for AWS work | `pnpm aws:check` and the `aws-mcp` server ([section 7](#7-aws-access-for-deploys)) | [tools-infra](../../tools/infra/README.md#commands) |

## 2. Clone and install

```bash
git clone https://github.com/jbarker4682/capstone.git
cd capstone
pnpm install
pnpm nx run tools-test-common:install-browsers          # Chromium for functional and e2e tests
```

`pnpm install` turns on the pre-commit hook in `.githooks/` (secret scan, then generated schema files up to date and
staged). If it was skipped, run `pnpm run prepare`.

Run `pnpm install` again only after a change to a `package.json` or `pnpm-lock.yaml`. Shared versions live once in the
catalog of `pnpm-workspace.yaml`; the root `package.json` holds only `nx` and `typescript`.

## 3. Developer credentials (Bitwarden)

No secret is in the repository or in a file it reads ([ADR 0089](../adr/0089-secrets-off-the-file-system.md)).
Each developer keeps their own secrets in Bitwarden Secrets Manager and the two Bitwarden access tokens in the OS
keychain. The tests need none of this: they generate their secrets in memory, so you can install, build and run the
verification in [section 5](#5-verify-a-change) before doing any of it. Every credential a developer holds, and where
it lives, is listed (without values) in [developer-credentials.md](../tooling/developer-credentials.md); this section
is how to set them up.

1. **Install `bws` 2.1.0**, Bitwarden's Secrets Manager CLI, the version this repo declares (`BWS_VERSION` in
   `tools/secrets/src/bws.ts`). On Linux and macOS:
   `curl -fsSL https://bws.bitwarden.com/install | BWS_VERSION=2.1.0 sh`. The script downloads that release and
   checks its SHA-256 sum ([1]). On Windows, unzip the `bws-v2.1.0` release for your machine from the sdk-sm releases
   page ([10]) onto your `PATH`. The login check fails when `bws --version` is another version. A bump changes
   `BWS_VERSION` and this line in one commit.
2. **Turn off its state files.** `bws` otherwise keeps a session file under `~/.config/bws/state`. In
   `~/.config/bws/config` (TOML ([2])), set `state_opt_out` to `"true"` or `"1"` ([1]) in the profile you use. bws
   2.1.0 reads it only as a quoted string, and refuses a bare `true` ("invalid type: boolean, expected a string").
   Once a profile exists, bws 2.1.0 also takes its server from it ([11]), and refuses a profile without one
   ("Profile has no `server_base` or `server_identity`"). So name the server too. These are the US cloud addresses,
   the ones bws uses when there is no config; on the EU cloud use `bitwarden.eu` in both:

   ```toml
   [profiles.default]
   server_api = "https://api.bitwarden.com"
   server_identity = "https://identity.bitwarden.com"
   state_opt_out = "true"
   ```

   The login check passes without it, but adds a warning.
3. **Create the projects and tokens** in your own Bitwarden organization, in Secrets Manager:
   - project `capstone-tooling`, holding `XAI_API_KEY` and `GEMINI_API_KEY` (the review seats' keys);
   - project `capstone-local`, which `seed-local-secrets` fills (step 6), plus `ANTHROPIC_API_KEY` (step 7);
   - one machine account with "Can read" on `capstone-tooling` and one with "Can read" on `capstone-local` ([3]),
     and an access token for each. Note each project's id; ids are not secrets.
4. **Store the two tokens in the OS keychain**, under service `capstone` and the variable's name as the account. Each
   store command asks for the token, so it never goes on a command line.

   Linux, WSL included (`secret-tool` from libsecret ([4])). It needs a running Secret Service, such as
   gnome-keyring. Where WSL runs systemd (`[boot] systemd=true` in `/etc/wsl.conf`), every terminal shares one user
   session bus and gnome-keyring starts on demand, so unlock it once per WSL start with
   `gnome-keyring-daemon --unlock`, which reads the keyring password from stdin ([5]); type the password, never
   store it. Without systemd or a desktop session, run each shell under `dbus-run-session -- bash` and unlock there.

   ```bash
   secret-tool store --label='capstone CAPSTONE_TOOLING_BWS_TOKEN' service capstone account CAPSTONE_TOOLING_BWS_TOKEN
   secret-tool store --label='capstone CAPSTONE_LOCAL_BWS_TOKEN' service capstone account CAPSTONE_LOCAL_BWS_TOKEN
   # each session
   export CAPSTONE_TOOLING_BWS_TOKEN="$(secret-tool lookup service capstone account CAPSTONE_TOOLING_BWS_TOKEN)"
   ```

   macOS Keychain (`security` ([6]); `-w` last makes it prompt; add `-U` to replace an existing item):

   ```bash
   security add-generic-password -a CAPSTONE_TOOLING_BWS_TOKEN -s capstone -w
   security add-generic-password -a CAPSTONE_LOCAL_BWS_TOKEN -s capstone -w
   # each session
   export CAPSTONE_TOOLING_BWS_TOKEN="$(security find-generic-password -a CAPSTONE_TOOLING_BWS_TOKEN -s capstone -w)"
   ```

   Windows Credential Manager, through the Credential Locker (`PasswordVault` ([7])). With a Microsoft account the
   Credential Locker roams its entries to your other devices ([9]). This needs Windows PowerShell 5.1: PowerShell 7
   runs on .NET, which no longer loads Windows Runtime types this way ([8]).

   ```powershell
   $null = [Windows.Security.Credentials.PasswordVault,Windows.Security.Credentials,ContentType=WindowsRuntime]
   $vault = New-Object Windows.Security.Credentials.PasswordVault
   $token = Read-Host -AsSecureString 'Token'
   $vault.Add((New-Object Windows.Security.Credentials.PasswordCredential('capstone', 'CAPSTONE_TOOLING_BWS_TOKEN', [System.Net.NetworkCredential]::new('', $token).Password)))
   # each session
   $credential = $vault.Retrieve('capstone', 'CAPSTONE_TOOLING_BWS_TOKEN'); $credential.RetrievePassword()
   $env:CAPSTONE_TOOLING_BWS_TOKEN = $credential.Password
   ```

   Do the same for `CAPSTONE_LOCAL_BWS_TOKEN`. Never put a token in a shell profile or any other file.
5. **Export per session.**
   - In a terminal where an agent works: the tooling token and both project ids
     (`CAPSTONE_TOOLING_BWS_TOKEN`, `CAPSTONE_TOOLING_BWS_PROJECT_ID`, `CAPSTONE_LOCAL_BWS_PROJECT_ID`). The review
     tool and the login check read the tooling project with `bws` inside their own process
     ([tools-secrets](../../tools/secrets/README.md)).
   - The local token is never exported. Start local services and `db-*` targets in your own terminals through a
     function in `~/.bashrc` that reads it from the keychain for the one `bws run` process:

     ```bash
     capstone_run() {
       BWS_ACCESS_TOKEN="$(secret-tool lookup service capstone account CAPSTONE_LOCAL_BWS_TOKEN)" \
         bws run --project-id "$CAPSTONE_LOCAL_BWS_PROJECT_ID" -- "$@"
     }
     capstone_run pnpm nx run platform-db-migrate-app:db-quickstart
     ```

     On macOS, read the token with the `security find-generic-password` line from step 4 in place of `secret-tool
     lookup`. Agents' hooks deny `secret-tool`, `security find-*-password`, `PasswordVault` and `capstone_run`, as
     they deny `bws` (ADR 0089, the keychain guard (#302)).

6. **Seed the local project once**, in your own terminal (an agent never runs it):

   ```bash
   node tools/secrets/bin/seed-local-secrets.js            # uses CAPSTONE_LOCAL_SEED_BWS_TOKEN
   node tools/secrets/bin/seed-local-secrets.js --token-env <NAME>
   ```

   It creates each missing local database password and the local context key with a random value, never changes one
   that exists, and prints key names only. Creating secrets needs "Can read, write" ([3]), so seed with a separate
   machine account: give it "Can read, write" on `capstone-local` only, give its access token an expiry date, read the
   token into `CAPSTONE_LOCAL_SEED_BWS_TOKEN` in that one terminal (`read -rs CAPSTONE_LOCAL_SEED_BWS_TOKEN && export
   CAPSTONE_LOCAL_SEED_BWS_TOKEN`), run the command, then delete that machine account. It is never stored in the
   keychain. The local token the services use keeps only "Can read" (owner, 2026-11-24).
7. **Type the Claude API key** as `ANTHROPIC_API_KEY` into `capstone-local` in the Bitwarden web app. The seed command
   reports it as missing until then.

Sources:

[1]: https://bitwarden.com/help/secrets-manager-cli.md
[2]: https://github.com/bitwarden/sdk-sm/blob/bws-v2.1.0/crates/bws/src/config.rs
[3]: https://bitwarden.com/help/machine-accounts.md
[4]: https://manpages.debian.org/testing/libsecret-tools/secret-tool.1.en.html
[5]: https://manpages.debian.org/testing/gnome-keyring/gnome-keyring-daemon.1.en.html
[6]: https://github.com/apple-oss-distributions/Security/blob/main/SecurityTool/macOS/security.1
[7]: https://learn.microsoft.com/en-us/uwp/api/windows.security.credentials.passwordvault
[8]: https://learn.microsoft.com/en-us/dotnet/core/compatibility/interop/5.0/built-in-support-for-winrt-removed
[9]: https://learn.microsoft.com/en-us/windows/apps/develop/security/credential-locker
[10]: https://github.com/bitwarden/sdk-sm/releases/tag/bws-v2.1.0
[11]: https://github.com/bitwarden/sdk-sm/blob/bws-v2.1.0/crates/bws/src/main.rs

- [1] Bitwarden, Secrets Manager CLI: install, `config`, `state_opt_out`, `run --project-id`.
- [2] Bitwarden's `bws` source at the 2.1.0 tag, the config module: the file is TOML, with `[profiles.<name>]`
  sections, and `state_opt_out` is a string.
- [3] Bitwarden, machine accounts: "Can read" and "Can read, write".
- [4] `secret-tool(1)` (libsecret): `store` prompts for the secret, `lookup` prints it.
- [5] `gnome-keyring-daemon(1)`: `--unlock` reads the password from stdin.
- [6] `security(1)` (Apple): `add-generic-password`, `find-generic-password -w`.
- [7] Microsoft Learn, `PasswordVault`, `PasswordCredential` and `RetrievePassword`.
- [8] Microsoft Learn, ".NET 5: built-in support for WinRT is removed".
- [9] Microsoft Learn, Credential Locker for Windows apps: roaming with the Microsoft account.
- [10] Bitwarden, the `bws` 2.1.0 release: the binaries for each platform and their SHA-256 sums.
- [11] Bitwarden's `bws` 2.1.0 source, `main.rs`: with a profile, the client's API and identity URLs come from it
  (`server_api`, `server_identity` or `server_base`).

## 4. The local database and services

These run in your own service terminal, through `capstone_run` (section 3, step 5), so the local passwords reach each
process as environment variables and nothing is written to a file. Agents never run them (their hooks deny `bws`,
`capstone_run`, and `pnpm dev:up`), and the default verification in [section 5](#5-verify-a-change) needs none of them.

### One command

From Ubuntu on WSL, with Docker running, the keyring unlocked, and `CAPSTONE_LOCAL_BWS_PROJECT_ID` set:

```bash
pnpm dev:up
```

That checks Docker, starts the local database (the idempotent quickstart, every time), makes sure the local model is
loaded, builds the three web apps and the two platform apps, and publishes a web app only when its build output
changed. Each published copy uses a dev version (`0.0.2-dev.<hash>`) under `dist/cdn`. Those folders are not
committed, and `package.json` is not changed. The registry the site loads is a gitignored copy,
`.local/dev-up/registry.json`. The committed registry stays the one deploy releases. Every run rewrites
`dist/cdn/capstone/index.html` so it loads the host version just selected, including when that version folder was
already there.

The data service, the chat service, and the local CDN then open as tabs in the current Windows Terminal window, in
that order, each waiting until the one before it answers. A tab that does not answer stays open so its log is
visible. `serve-cdn` reads files from disk on each request, so a new publish does not restart it. The page is
`http://127.0.0.1:4300/capstone`. The registry the browser loads can stay cached for up to 60 seconds; reload after
that if a remote looks stale.

```bash
pnpm dev:down
```

stops those three processes and leaves PostgreSQL and Ollama running. It kills a process only when the recorded pid
still belongs to the program this script started.

Anywhere that is not WSL, the script stops and the three commands below are what you run by hand.

### The local database

Needs Docker running, `pnpm install` done, and `capstone-local` seeded (section 3, step 6). The full list and what
each target does: [platform-db-migrate-app, Local database](../../apps/platform/db-migrate/app/README.md#local-database).

```bash
capstone_run pnpm nx run platform-db-migrate-app:db-quickstart   # build; up, install, seed: a ready local tenant, safe to run again
capstone_run pnpm nx run platform-db-migrate-app:db-reset        # resets avery.collins and jordan.patel: soft-deletes, then adds their sets again
capstone_run pnpm nx run platform-db-migrate-app:db-down         # stops PostgreSQL; the data volume stays
capstone_run pnpm nx run platform-db-migrate-app:db-recreate     # removes the data volume, then quickstart: a fresh local tenant
```

PostgreSQL 17 listens on port 5432 (or `CAPSTONE_DB_PORT`), with tenant `local`. `db-recreate` loses the local
tenant's data; use it when regenerated migrations no longer match the applied ones.

### The site

The host and its two micro-frontends (Chat and Design system), served from a local CDN folder; no secret is needed
([host-app, Run locally](../../apps/web/ui/host/app/README.md#run-locally)):

```bash
pnpm nx run-many -t publish -p chat-app design-system-sample-app host-app   # builds first
pnpm nx run host-app:release                                      # registry/local.json → dist/cdn
pnpm exec serve-cdn                                               # from apps/web/ui/host/app; port 4300
```

Open `http://127.0.0.1:4300/capstone`. Versions are immutable: bump an app's `package.json` version (or empty
`dist/cdn`) before publishing it again.

`/capstone` opens the first tab, Chat, which needs the chat API behind `/api/chat`: start `serve-cdn` with its route
instead, as in [The Chat tab against the local stack](#the-chat-tab-against-the-local-stack). Without it, open
`http://127.0.0.1:4300/capstone/design-system`.

### The Chat tab against the local stack

The site above with its chat API: the data and chat services run in your own service terminals through
`capstone_run`, and the local CDN forwards `/api/chat` to the chat service, so the page calls it on its own origin
(the service sends no CORS headers). Needs the local database (above) and `capstone-local` seeded (section 3,
step 6); for the Claude API, `ANTHROPIC_API_KEY` typed in (step 7). The settings are chat-e2e's
([service-settings.ts](../../apps/web/ui/chat/e2e/tests/e2e/service-settings.ts)).

```bash
# Once
capstone_run pnpm nx run platform-db-migrate-app:db-quickstart
pnpm nx run-many -t build -p platform-data-mcp-app platform-chat-app
pnpm nx run-many -t publish -p chat-app design-system-sample-app host-app
pnpm nx run host-app:release
pnpm ollama:hydrate                                               # Ollama only

# Service terminal 1: the data service
capstone_run env DATABASE_URL=postgres://postgres@127.0.0.1:5432/local PORT=4361 \
  node dist/apps/platform/data-mcp/app/main.js

# Service terminal 2: the chat service, with Ollama
capstone_run env DATABASE_URL=postgres://postgres@127.0.0.1:5432/local DATA_MCP_URL=http://127.0.0.1:4361/mcp \
  PORT=4360 AUTH_MODE=local AI_PROVIDER=ollama AI_MODEL=qwen3.6:27b OLLAMA_HOST=http://127.0.0.1:11434 \
  node dist/apps/platform/chat/app/main.js
#   or with the Claude API: AI_PROVIDER=claude-api AI_MODEL=claude-haiku-5-5, and no OLLAMA_HOST

# Terminal 3: the local CDN, from apps/web/ui/host/app: The site's serve-cdn plus the route, on the same port
# (4300); run it instead of The site's, not beside it
pnpm exec serve-cdn --route /api/chat=http://127.0.0.1:4360
```

Open `http://127.0.0.1:4300/capstone`, which opens Chat, acting as `local.developer` (`AUTH_MODE=local` and the
default `OWNER_ID`) until you pick another persona.

- Switch the persona from the name menu at the top right (`Local Developer · Developer`): it opens "Test as (local
  runs only)", one item per persona with the current one checked, and picking one reloads the page acting as that
  person. Why: each persona sees only their own rows (the v1 access model, enforced by row-level security in the
  database), so switching is how you check another person's view, such as Avery's expenses or Riley's empty one,
  without restarting the chat service with another `OWNER_ID`. It needs the chat service running: the host's `local`
  sign-in option (`registry/local.json`) asks it for the personas (`GET /api/chat/people`), and without it the header
  has no name menu. The choice is a cookie that lasts the browser session, so a new browser session starts as
  `local.developer` again. How it works: [host-app, Sign-in](../../apps/web/ui/host/app/README.md#sign-in) (the
  `local` option) and [platform-chat-app, Sign-in and session](../../apps/platform/chat/app/README.md#sign-in-and-session)
  (`GET /people`, `POST` and `DELETE /session`, the person cookie); the personas:
  [using the demo, The persona users](using-the-demo.md#2-the-persona-users).

- `DATABASE_URL` names only the host and the tenant database: each service connects as its own login
  (`local_fin_rdr_lgn`, `local_chat_wrtr_lgn`, `local_chat_fin_orc_lgn`), with the password `capstone_run` supplies
  under its default secret name, so no `*_SECRET` setting is passed.
- Both services default to port 3000, so each gets its own. 4360 and 4361 are the e2e suites' ports: stop a
  running suite first.
- Open the page on `127.0.0.1` or `localhost`, not a network address: the page hashes each request body with
  `crypto.subtle`, which browsers offer only on a secure origin, and both count as one.
- The two `serve-cdn` commands are one server. Without `--route` it answers every request from `dist/cdn`, so the
  chat page loads but its calls to `/api/chat` (the registry's `config.apiUrl`) find no file. With
  `--route /api/chat=http://127.0.0.1:4360` it also forwards `/api/chat` and everything under it to the chat
  service with the prefix removed (`/api/chat/turns` → `/turns`), including the host's span relay
  (`/api/chat/traces`). The page calls its own origin because the chat service sends no CORS headers, and because
  CloudFront routes `/api/chat` the same way on AWS, so one `apiUrl` works in both. Every option and failure answer:
  [tools-deploy, `serve-cdn`](../../tools/deploy/README.md#serve-cdn---dir-cdn---port-n---route-prefixurl).

### The chat stack with a real model

The chat service, the data service, the database and the host run together in the `chat-e2e` suite; its `e2e-real`
target swaps the scripted model for a real one and is run by hand only, never in CI
([chat-e2e](../../apps/web/ui/chat/e2e/README.md)). With a local Ollama, `pnpm ollama:hydrate` starts it and keeps
the model warm (`qwen3.6:27b` by default; on WSL it starts the Windows Ollama app from `OLLAMA_DIR`) and
`pnpm ollama:drain` stops it (`scripts/ollama-hydrate.sh`). On the Claude API, the key comes from `capstone-local`
through `bws run`:

```bash
AI_PROVIDER=ollama AI_MODEL=qwen3.6:27b OLLAMA_HOST=http://127.0.0.1:11434 pnpm nx run chat-e2e:e2e-real
capstone_run env AI_PROVIDER=claude-api AI_MODEL=claude-haiku-5-5 pnpm nx run chat-e2e:e2e-real
```

How to start the built chat service on its own, its settings, and the eval set:
[platform-chat-app, Run and test](../../apps/platform/chat/app/README.md#run-and-test). The local audit export:
[platform-audit-app](../../apps/platform/audit/app/README.md).

## 5. Verify a change

The default verification, for every project a change touches, from a fresh run rather than a cache
([AGENTS.md](../../AGENTS.md), section 5):

```bash
pnpm nx affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache
```

When end-to-end specs or the e2e tool changed, also run the end-to-end suites (they build, deploy to a test CDN, then
test, and take longer):

```bash
pnpm nx affected -t typecheck-e2e e2e --skip-nx-cache
```

`schema-sync` brings a domain library's generated migrations and diagrams up to date; any file it writes is part of
the change. Zero lint warnings and zero type errors are part of done. The test levels and where tests live:
[testing strategy](../testing/strategy.md).

## 6. The AI workflow at a glance

Most code here is written by AI coding agents (Claude Code and Gemini in Antigravity) under rules the repository
enforces. Read these before working with an agent:

- **The operating contract**, [AGENTS.md](../../AGENTS.md) (Claude Code reads it through `CLAUDE.md`). Its hard rules
  come first: every option behind an interface ("pluggable by injection"), no edit without the owner's approval, stop
  on any failing check.
- **Plan files and approval codes.** Before any edit an agent writes a plan file (under
  `.agents/plans/<branch>/`, or an exchange turn file) ending in a `files` block that lists every path it may change,
  and ends its message with the plan's approval code. The owner approves by sending the line `approve <code>`; a hook
  records it, and the edit and commit are refused for any path the approved plan does not list
  ([ADR 0072](../adr/0072-owner-approval-records.md), [ADR 0087](../adr/0087-approve-lines-and-approval-queue.md)).
- **The hooks** in `.agents/hooks/`, shared by both agents ([ADR 0058](../adr/0058-repo-agent-settings-tracked.md)):
  a deny list (`deny-commands.sh`), no filtered command output (`no-piped-filters.sh`), graphify before searching code
  (`graphify-first.sh`), no raw critique runs (`no-raw-runs.sh`), open gates (`gate-open.sh`), the approval check
  (`approval.sh`), the login check
  (`login-check.sh`, [tools-login](../../tools/login/README.md)), and the session hand-off (`session-handoff.sh`).
  `bash .agents/hooks/tests/run.sh` tests them.
- **The milestone skill** (`.claude/skills/milestone/SKILL.md`): one GitHub issue and one commit per spec phase, one
  branch and one squash-merged pull request per spec, and one issue branch and pull request for any other change.
- **Reviews**: Grok, Gemini and a blind Claude critique each spec before its phases start; Gemini reviews each phase
  plan through an exchange of turn files; Greptile reviews each pull request; SonarQube Cloud's quality gate is part of
  the required CI status.

Who plans, who reviews and how work passes between agents and sessions: [process.md](../ai-workflow/process.md). The
whole workflow and its tools: [docs/ai-workflow/README.md](../ai-workflow/README.md).

## 7. AWS access for deploys

You need AWS only to deploy or inspect the demo environment; building and testing never do. Deploys run from GitHub
Actions (`deploy.yml`) on every push to `main`, through a short-lived OIDC role, so no AWS key is stored anywhere.
A run that shows failed is not always a failed deploy: in run 45898782669 (the spec 014 merge) only the shortcut job
for already-verified merges crashed, the full checks ran instead, and the deploy and smoke test passed. Read the
`deploy` job's steps before concluding anything.

Check your access with one read-only command:

```bash
pnpm aws:check
```

It checks, one line each, that the AWS CLI and `uvx` are installed, that the profile (default `capstone-demo`) is
signed in to the demo account, and that the `aws-mcp` server answers through its read-only proxy; each failure names
its fix (for example `aws login --profile capstone-demo`). The stacks, the owner-only steps (the CDK bootstrap, the
OIDC stack, the Claude API key in Secrets Manager, the demo users, an on-demand data reset) and every other command:
[tools-infra](../../tools/infra/README.md).

## Terms

- **pnpm, catalog (pnpm), Nx, affected, Testcontainers, gitleaks, Git hook (pre-commit), E2e (end-to-end) test,
  schema-sync, micro-frontend, host app, registry (`registry.json`), Ollama, fake-ollama, Claude API, eval set,
  tenant, persona, account menu, RLS (row-level security), seed and reset (demo data), soft delete, migration, secret source, Bitwarden / `bws`, machine
  account, access token (Bitwarden), OS keychain, `state_opt_out`, capstone-tooling / capstone-local, tools-secrets,
  seed-local-secrets, login check, agent hook, plan file, approval code, approve line, approval record, gate,
  dev version, dev:up / dev:down, launch record,
  exchange, turn file, hand-off, milestone workflow, skill, Spec Kit, critique, SonarQube Cloud, quality gate, MCP
  server, `uvx`, OIDC, CDK, Secrets Manager:** see the [glossary](../glossary.md).
- **Node.js:** the JavaScript runtime every build, test and service runs on.
- **Docker, Docker Compose:** Docker runs programs in isolated containers; Compose starts a set of containers from one
  file (here `compose.yaml`, the local PostgreSQL).
- **jq:** a command-line JSON processor.
- **AWS CLI:** Amazon's command-line tool for AWS; `aws login` signs a profile in.
- **Profile (AWS):** a named set of AWS sign-in settings on your machine; this repo's is `capstone-demo`.
- **Service terminal:** a terminal you open to run local services or `db-*` targets yourself, never one an agent
  session runs in.
- **Secret Service, D-Bus:** the Linux standard for a keyring that programs ask for secrets, and the message bus
  they ask over; gnome-keyring is one Secret Service.
- **WSL:** Windows Subsystem for Linux, which runs Linux on Windows.
- **systemd, user session bus:** the Linux service manager, which WSL can run; under it, one D-Bus bus per user
  that every terminal shares, so one keyring unlock serves them all.
- **`capstone_run`:** the shell function in section 3, step 5, that reads the local token from the keychain for one
  `bws run` process, so no shell holds it.
- **Deny list:** the commands the agents' hooks refuse to run (`.agents/hooks/deny-commands.sh`, and Claude Code's
  `permissions.deny`).
- **TOML:** a plain-text settings file format of `key = value` lines under `[section]` headings.
- **Credential Locker:** the Windows store for saved credentials that `PasswordVault` reads and writes, part of
  Windows' credential storage (Credential Manager); with a Microsoft account its entries roam to the user's other
  devices.
- **CDN (content delivery network):** servers that hand out static files; locally, `serve-cdn` serves a folder as one.
- **Route (`serve-cdn --route`):** a path prefix the local CDN forwards to another server with the prefix removed,
  standing in for the real gateway.
- **CORS (cross-origin resource sharing):** the browser rule that a page may call another origin only if that server
  allows it; the chat service allows none, so the browser reaches it through the CDN's own origin.
- **Name menu:** the person's name at the top right of the header, a menu with the sign-in option's account menu;
  locally, the personas to switch between.
- **V1 access model:** in this first version every user can create records and can view, edit and delete only their
  own; there are no per-user action permissions yet.
- **Person cookie:** the chat service's `capstone_local_person` cookie naming the persona a local run acts as.
- **Same origin:** the same scheme, host and port as the page; a browser lets a page call its own origin freely, and
  another origin only when that server allows it (CORS).
- **Pluggable by injection:** the repository's first design rule: each replaceable part is an interface, and the
  chosen implementation is handed in ([ADR 0081](../adr/0081-pluggable-by-injection.md)).
- **Antigravity:** Google's agent-based editor, in which Gemini works on this repository.
- **graphify:** a tool that builds a searchable knowledge graph of the code; agents query it before reading files.
- **Greptile:** an AI code reviewer that comments on each pull request through its GitHub app.
