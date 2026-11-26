# tools-secrets

Reads tooling keys from the developer's Bitwarden project with `bws`, inside the tool's own process, and seeds the
developer's local project once ([ADR 0089](../../docs/adr/0089-secrets-off-the-file-system.md)). No key is read from
a file or from an environment variable holding the key itself. The tool is tooling only: nothing in it ships in an
app, and it has no third-party dependencies (`bws` is a program on the PATH, run with `execFile`, no shell).

Every credential a developer holds, and where it is stored: [developer-credentials.md](../../docs/tooling/developer-credentials.md).

## How it fits together

```mermaid
flowchart LR
  R["tools-review: readApiKey"] --> T["readToolSecret(keyName, TOOLING_PROJECT)"]
  L["tools-login: bitwarden-tooling account"] --> P
  T --> P["listProjectSecrets: bwsCall checks the project id and token settings"]
  S["developer: seed-local-secrets"] --> P
  P -->|"bws secret list (project id) --output json<br/>env: BWS_ACCESS_TOKEN, PATH, HOME only"| B["runBws (bws.ts)"]
  S -->|"bws secret create, each missing key"| B
  B --> V[("the developer's Bitwarden project")]
```

## API

Exported from `src/index.ts`:

- `readToolSecret(keyName, project, { env, run? })`: one key's value from the project. It refuses by name a key that
  is missing, held twice, or empty.
- `listProjectSecrets(project, { env, run? })`: every secret in the project by key; values stay in the process.
- `TOOLING_PROJECT` and `LOCAL_PROJECT`: the two `BitwardenProject`s, each naming the variable that holds its id and
  the one that holds its token.
- `runBws`: the real `bws` (`src/bws.ts`), started with exactly the environment it is given; a 60-second timeout.
- `BWS_VERSION`: the `bws` release this repo is written for (2.1.0). The login check fails when the installed one
  differs, and the root README installs it; a bump changes both in one commit.
- `bwsCall` and `bwsProblem`: the checked settings and child environment for one call, and the error text for a
  failed call.

Each call runs `bws secret list <project id> --output json` with an environment of exactly `BWS_ACCESS_TOKEN` (the
token), `PATH` and `HOME` (`bws` reads its config, and `state_opt_out`, from `~/.config/bws/config`). The token never
goes on a command line or into the calling tool's own environment. A failure's text holds the first line of `bws`'s
stderr with the token masked, never its stdout, which holds values.

## The bin: `seed-local-secrets`

```bash
node tools/secrets/bin/seed-local-secrets.js [--token-env <NAME>]
```

The developer runs it once, in their own terminal; an agent never runs it. It lists `capstone-local`, then creates each
of these keys the project does not hold yet, with 32 random bytes as hex:

- `POSTGRES_ADMIN_PASSWORD`
- `LOCAL_DB_MIGRATOR_PASSWORD`, `LOCAL_AUDIT_READER_PASSWORD`, `LOCAL_CHAT_WRITER_PASSWORD`,
  `LOCAL_FIN_READER_PASSWORD`, `LOCAL_FIN_WRITER_PASSWORD`, `LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD`
- `INTERNAL_CONTEXT_SECRET_CURRENT`

- It never changes a key that exists, so running it again does nothing.
- It prints key names only: `kept`, `created`, or `failed` with what `bws` said.
- It reports `ANTHROPIC_API_KEY` as `missing` until the developer types it in the Bitwarden web app.
- Exit 1 when any create failed or the settings are not set.
- `--token-env` names the variable holding the token to use (default `CAPSTONE_LOCAL_SEED_BWS_TOKEN`, `SEED_TOKEN_ENV`).
  Creating secrets needs Bitwarden's "Can read, write" permission
  ([machine accounts](https://bitwarden.com/help/machine-accounts.md)), so the seeding token belongs to a separate
  machine account with that permission on `capstone-local` only, made for the one run, its token given an expiry,
  and deleted afterwards. The services' `CAPSTONE_LOCAL_BWS_TOKEN` keeps only "Can read" (owner, 2026-11-24).
- Each value is on `bws secret create`'s command line for that one call, visible to the same user's `ps`: a residual
  risk ADR 0089 accepts.

## Settings

| Variable | Holds | Secret |
|---|---|---|
| `CAPSTONE_TOOLING_BWS_PROJECT_ID` | the `capstone-tooling` project's id | no |
| `CAPSTONE_TOOLING_BWS_TOKEN` | the tooling machine account's access token; may be in agent sessions | yes |
| `CAPSTONE_LOCAL_BWS_PROJECT_ID` | the `capstone-local` project's id | no |
| `CAPSTONE_LOCAL_BWS_TOKEN` | the local machine account's access token; only in the developer's service terminals | yes |

A missing or blank setting is refused by name, with a pointer to the credentials doc. The tokens rest in the OS
keychain and are exported per session (root [README](../../README.md#developer-credentials-bitwarden)).

## Tests

`pnpm nx run tools-secrets:unit`. The tests never start the real `bws`: `src/tests/fake-bws.unit.ts` is an injected
`BwsRun` that answers `secret list` with generated secrets and records each call's arguments and environment, so the
tests check what reaches `bws` (the token only as `BWS_ACCESS_TOKEN`) and that no value is printed.
`tools-review`'s tests use their own fake vault (`tools/review/src/tests/fake-vault.unit.ts`).

## Competencies

Rows in [docs/competencies.md](../../docs/competencies.md); diagrams: [the one above](#how-it-fits-together) and the
overview in that file; decision: [ADR 0089](../../docs/adr/0089-secrets-off-the-file-system.md).

- Implemented:
  - Tooling keys read from Bitwarden inside the tool's process: the row of the same name in
    [8. Security](../../docs/competencies.md#8-security), 12-1 (#272 commit 5, on its issue branch until the PR
    merges).
  - The local project seeded once by `seed-local-secrets`, with its own short-lived read-write machine account, part of
    the same row.
- Planned: none.

## Terms

- **Bitwarden / `bws`, machine account, access token, OS keychain, `state_opt_out`, capstone-tooling /
  capstone-local, seed-local-secrets:** see the [glossary](../../docs/glossary.md) (Local tools).
- **Project id:** the id the Bitwarden web app shows for a project; not a secret.
- **stdout, stderr:** a program's normal output and its error output.
- **`execFile`:** Node's way to start a program directly, without a shell, so no argument is read as shell syntax.
- **Residual risk:** a risk that remains after a decision and is accepted on purpose.
- **Hex:** a value written in the digits 0 to 9 and the letters a to f.
