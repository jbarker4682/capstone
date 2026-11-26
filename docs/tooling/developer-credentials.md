# Developer credentials

Every credential a developer holds for this repository: where it is stored, what reads it, and how it reaches that
reader. No value is written here or anywhere in the repository ([ADR 0089](../adr/0089-secrets-off-the-file-system.md),
item 9). Setup steps: the root [README](../../README.md#developer-credentials-bitwarden).

## Terms

- **Bitwarden / `bws`, machine account, access token, OS keychain, `state_opt_out`, tools-secrets,
  seed-local-secrets, capstone-tooling / capstone-local:** see the [glossary](../glossary.md) (Local tools).
- **Secret source, secret-name setting, login check, MCP server, Nx Cloud remote cache:** see the
  [glossary](../glossary.md).
- **Bitwarden project:** a named group of secrets in a developer's own Bitwarden organization; a machine account is
  given read, or read and write, access to it.
- **Project id:** the id the Bitwarden web app shows for a project. It is not a secret.
- **Service terminal:** a terminal the developer opens to run local services or `db-*` targets themselves, never one an
  agent session runs in.
- **Process substitution (`<(...)`):** a shell feature that hands a command's output to another program as a file path
  backed by a pipe, so nothing is written to disk.
- **mermaid-mcp:** the Mermaid Chart MCP server some developers add to their own agent settings, to upload diagrams.
- **`gh`:** GitHub's command-line tool.
- **Credential:** anything that proves who you are to a service: a token, key, password or sign-in.
- **`capstone_run`:** a shell function in the developer's own `~/.bashrc` (root README, step 5) that reads the local
  token from the keychain into one `bws run` process's environment, so no shell holds it.
- **Deny list:** the commands the agents' hooks refuse to run (`.agents/hooks/deny-commands.sh`, and Claude Code's
  `permissions.deny`).

## Settings that are not secrets

| Setting | Holds | Set where |
|---|---|---|
| `CAPSTONE_TOOLING_BWS_PROJECT_ID` | the `capstone-tooling` project's id | exported per session, agent sessions included |
| `CAPSTONE_LOCAL_BWS_PROJECT_ID` | the `capstone-local` project's id | exported per session |

## Credentials

| Credential | Where it is stored | What reads it | How it reaches that reader |
|---|---|---|---|
| `CAPSTONE_TOOLING_BWS_TOKEN` (machine account token, "Can read" on `capstone-tooling`) | OS keychain entry (service `capstone`, account `CAPSTONE_TOOLING_BWS_TOKEN`) | `tools-secrets`, inside `tools-review` (the Grok and Gemini seats) and the login check's `bitwarden-tooling` account | exported per session from the keychain, agent sessions included; the tool passes it to `bws` only as `BWS_ACCESS_TOKEN` in `bws`'s own environment, never on a command line |
| `CAPSTONE_LOCAL_BWS_TOKEN` (machine account token, "Can read" on `capstone-local`) | OS keychain entry (service `capstone`, account `CAPSTONE_LOCAL_BWS_TOKEN`) | `bws run`, which starts the local services and `db-*` targets | never exported: the developer's `capstone_run` function reads it from the keychain as `BWS_ACCESS_TOKEN` for that one `bws run` process, in the developer's own terminals only |
| `CAPSTONE_LOCAL_SEED_BWS_TOKEN` (a separate machine account's token, "Can read, write" on `capstone-local`, with an expiry) | nowhere: made for one seeding run, then its machine account is deleted | `seed-local-secrets` | read into that one terminal with `read -rs`; the tool passes it to `bws` only as `BWS_ACCESS_TOKEN` in `bws`'s own environment |
| `XAI_API_KEY` (xAI API key) | Bitwarden project `capstone-tooling` | `tools-review`'s Grok seat (`readApiKey`) | `readToolSecret` lists the project with `bws` inside the tool's process; the key is sent only in the request's `Authorization` header |
| `GEMINI_API_KEY` (Google Gemini API key) | Bitwarden project `capstone-tooling` | `tools-review`'s Gemini seat (`readApiKey`) | as for `XAI_API_KEY`; sent only in the `x-goog-api-key` header |
| `ANTHROPIC_API_KEY` (Claude API key) | Bitwarden project `capstone-local`, typed by the developer in the Bitwarden web app | the chat service (`platform-chat-app`) on the `claude-api` provider, named by `ANTHROPIC_API_KEY_SECRET` | `bws run` puts it in the service's environment; the `env` secret source reads it per request |
| Local database passwords: `POSTGRES_ADMIN_PASSWORD`, `LOCAL_DB_MIGRATOR_PASSWORD`, `LOCAL_AUDIT_READER_PASSWORD`, `LOCAL_CHAT_WRITER_PASSWORD`, `LOCAL_FIN_READER_PASSWORD`, `LOCAL_FIN_WRITER_PASSWORD`, `LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD` | Bitwarden project `capstone-local`, generated once by `seed-local-secrets` | the local PostgreSQL container (`dev/db.sh`, Compose), the migration job, and the chat, data-mcp and audit services | `bws run` puts them in the process's environment; each reader names its own in `*_SECRET` settings, read through the secret source |
| `INTERNAL_CONTEXT_SECRET_CURRENT` (the local internal context key) | Bitwarden project `capstone-local`, generated once by `seed-local-secrets` | the chat service (signs) and the data-mcp service (verifies) | as for the database passwords |
| Mermaid MCP header (the mermaid-mcp server's sign-in header) | a file today, `~/.config/secrets/mermaid-mcp.headers`; not yet moved | the developer's own mermaid-mcp server setup (per developer, not tracked) | read from that file. It can come from the keychain through a process substitution (`--header-file <(secret-tool lookup ...)`) only where the MCP client takes `--header-file`; until that holds for the developer's setup, it stays a file |
| Ollama Cloud key | a file today, `~/.config/ollama/cloud-api-key`; not moved | only the parked Ollama Cloud probe (Backlog #273); no build, test or service reads it | read from that file by the probe |
| GitHub CLI login (`gh`) | `gh`'s own store: the OS keychain when `gh` stores it there, else `~/.config/gh/hosts.yml` | `gh`, and the skills and `tools-review` commands that call it; the login check's `github-cli` account reads only its status | managed by `gh auth login`; the repo never reads the token |
| GitHub SSH key | the developer's SSH key and agent, outside the repository | `git push`, `git pull`, `git fetch`; the login check's `github-ssh` account | managed by the developer's SSH setup; the repo never reads it |
| Nx Cloud personal access token | `~/.config/nxcloud/nxcloud.ini`, a file managed by Nx Cloud's login | the `nx-cloud-api` skill (`npx nx-cloud api`); `pnpm nx login --status` in the login check | written by `pnpm nx login`; read from that file by the Nx Cloud client |
| `gemini-api` CLI key | the OS keychain when one exists, else `~/.config/gemini-api/config.yaml`, managed by the CLI | the `gemini-api` CLI, run by hand | managed by the CLI; the repo never reads it |
| Claude Code sign-in | managed by Claude Code | Claude Code; the login check's `claude-subscription` account reads only its status | `claude auth login` |
| AWS sign-in (profile `capstone-demo`) | managed by the AWS CLI | the AWS CLI and the `aws-mcp` server; the login check's `aws-capstone-demo` account | `aws login`; short-lived credentials, no key in the repository |
| Antigravity sign-in | managed by Antigravity | Antigravity | Antigravity's own sign-in |

## Still files on disk

- Managed by a vendor tool: `gh` (when it does not use the keychain), Nx Cloud's `nxcloud.ini`, and the `gemini-api`
  CLI (when no keychain exists).
- Not yet moved: the Mermaid MCP header and the Ollama Cloud key.

No repository code reads any of these files except the `nx-cloud-api` skill's client, which reads `nxcloud.ini`.

## Where each Bitwarden token may be

- The tooling token may be exported in agent sessions: agents can then reach the xAI and Gemini keys, never the local
  project (ADR 0089, residual risks).
- The local token is never exported: the developer's `capstone_run` reads it from the keychain for one `bws run`
  process. Agents never run `bws`, never read the keychain (`secret-tool`, `security find-generic-password` and
  `find-internet-password`, Windows' `PasswordVault`), never call `capstone_run`, never start the local services or
  database, and never print a token (`.agents/hooks/deny-commands.sh`, #302).
- Seeding `capstone-local` needs a token with "Can read, write" on that project
  ([Bitwarden: machine accounts](https://bitwarden.com/help/machine-accounts.md)), so it uses a separate machine
  account made for that one run and deleted after it; the services' local token keeps only "Can read" (owner,
  2026-11-24).
