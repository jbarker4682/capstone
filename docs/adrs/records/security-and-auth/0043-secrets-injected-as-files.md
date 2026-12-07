# 0043. Secrets are injected as files; the store owns them

- Status: Superseded by [0089](0089-secrets-off-the-file-system.md) (secrets read through one injected secret source:
  Bitwarden locally, AWS Secrets Manager on AWS, no files); before that partly superseded by
  [0057](../data-platform-and-schema/0057-migration-job-history-and-secrets-layout.md) and amended by [0062](../cloud-and-delivery/0062-aws-demo-hosting.md)
- Date: 2026-10-30
- Source: spec 011 amendment (#90), analysis finding U4; FR-059; `docs/architecture/secrets.md`

## Terms

- **SSM Parameter Store, SecureString, Lambda, Cold start:** see the [glossary](../../../glossary.md).
- **Secrets store:** the service that holds the passwords and decides who may read them (locally a gitignored
  folder; on AWS, SSM Parameter Store).
- **`*_PASSWORD_FILE` setting:** a setting that names the file holding one password, instead of holding the
  password itself.
- **Rotation:** replacing a password with a new one without changing code.

## Context

Each tenant has one database login per service (ADR 0038), so passwords exist from the first install. The first plan
committed local "non-secret" passwords (a passwords file and a Compose admin password), and the shared functional-test
container used a fixed password. The owner rejected any password in the repository: it never leaves git history,
cannot be rotated, and becomes a pattern that is copied into real environments.

## Decision

- **Readers** (every service and the migration job's steps) read each password from a file named by a
  `*_PASSWORD_FILE` setting (`createDatabase({ url, passwordFile })`); URL settings never hold a password. Readers
  never know which store exists.
- **Writers** (whoever provisions a tenant) generate random values and put them in the store; the bootstrap sets the
  same values on the logins.
- **The store owns the values**, their access policies, rotation, and the access log; each service's identity may
  read only its own secrets; people do not handle production values.
- **Locally**, the store is a generated, gitignored folder with one file per secret (mode `0600`), laid out as a real
  store would mount it (`<dir>/admin`, `<dir>/<tenant>/<login>`), written by the migration job's `secrets-init`.
  Compose reads the admin password through `POSTGRES_PASSWORD_FILE`. Tests generate passwords in memory.
- **Later** (deployment spec), the installer writes to a secrets store and the platform injects the same files; the
  end state is dynamic, short-lived database logins created by the store as members of our group roles.

## Consequences

- No password in the repository, in an image, or in a URL setting; secrets can be rotated without code changes.
- Moving to a real store changes only the writer; services keep reading the same files.
- Local setup has one more step (`secrets-init`), run by `db-up`.
- `platform-shared-postgres` gains `passwordFile`; `with-postgres` gains `--secrets-dir-env`.
- 2026-11-10, spec 013 ([0062](../cloud-and-delivery/0062-aws-demo-hosting.md)): on AWS the store is SSM Parameter Store (SecureStrings
  the owner creates once with `tools-infra:init-secrets`), and the "platform injects the same files" step is
  `materializeSsmSecrets()` in `platform-shared-postgres`, which writes them into `/tmp/secrets` at the Lambda's cold
  start. Readers are unchanged.

## Alternatives considered

- Committed local passwords (the first plan): rejected by the owner.
- A real secrets store (OpenBao or Vault in dev mode) in local Compose now: shows the writer's real API, but adds a
  container, a dependency choice, and an injection agent before the deployment spec needs them.
- Environment variables holding the passwords: common, but values leak into process listings, crash dumps, and child
  processes; files allow tighter permissions and match how stores inject.
