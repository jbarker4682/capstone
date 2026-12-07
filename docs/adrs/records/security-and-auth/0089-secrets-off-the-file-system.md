# 0089. Secrets off the file system: one secret source, Bitwarden locally, AWS Secrets Manager on AWS

- Status: Accepted; amended by [0098](../data-governance-and-audit/0098-protect-live-tenant-databases.md) (the migration job's secrets are split
  between a routine function, two secrets, and a break-glass admin function, all seven)
- Date: 2026-11-23
- Source: issue #272; the owner's rule of 2026-11-23 ("We should not have any secrets in any source code. We need to
  start putting all secrets in BitWarden or some other location not on the file-system"; "use Bitwarden for secrets /
  tokens / api keys when running locally, use AWS Secrets manager when running code in AWS Cloud, and use GH for the
  things it specifically needs for its processes"); the agreed Claude and Gemini exchange
  `specs/014-demo-login/issues/272-claude-api-model-provider/reviews/ai-providers-and-secrets/` (`14-gemini.md`,
  `17-gemini.md`) and the owner's answers there (`09-owner.md`, `12-owner.md`, `15-owner.md`) and after it (plan
  `.agents/plans/issue-272-claude-api-model-provider/1-rules-hooks-and-adrs.md`, Terms); supersedes
  [ADR 0043](0043-secrets-injected-as-files.md) and the secrets layout of
  [ADR 0057](../data-platform-and-schema/0057-migration-job-history-and-secrets-layout.md); amends [0062](../cloud-and-delivery/0062-aws-demo-hosting.md) item 7,
  [0064](../cloud-and-delivery/0064-deploy-role-and-oidc-stack-protection.md) item 5, [0068](../cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md)
  items 4 and 5, and [0077](0077-signed-internal-context-between-services.md) item 6

## Terms

- **Secret source:** the one injected interface every secret is read through (`SecretSource.get(name)`), with
  options `env` (the process environment), `aws-secrets-manager`, and an in-memory source for tests.
- **Secret-name setting:** a setting ending in `_SECRET` that names the secret to read (for example
  `CHAT_APP_PASSWORD_SECRET=LOCAL_CHAT_WRITER_PASSWORD`), never the value.
- **Bitwarden Secrets Manager, `bws`:** Bitwarden's service for machine secrets and its command-line tool;
  `bws run -- <command>` starts one command with a project's secrets as environment variables and without the token.
- **Machine account, access token:** a Bitwarden identity for programs, granted read access to chosen projects; its
  access token is the one credential `bws` needs.
- **`state_opt_out`:** the `bws` setting that stops it caching a session token on disk.
- **OS keychain:** the operating system's encrypted credential store: a Linux keyring through `secret-tool` (WSL
  included), macOS Keychain, Windows Credential Manager.
- **AWS Secrets Manager, SSM Parameter Store, IAM, Lambda, CDK, CloudFormation, dynamic reference:** see the
  [glossary](../../../glossary.md).
- **Dual-stack endpoint:** an AWS service address that answers over IPv4 and IPv6; the demo's subnets reach the
  internet over IPv6 only.

## Context

ADR 0043 read every password from a file named by a `*_FILE` setting: a gitignored folder written by `secrets-init`
locally, and on AWS SSM SecureStrings copied into `/tmp/secrets` at each Lambda's cold start. The review and login
tools read API keys from `~/.config/capstone/*`. The Bitwarden token itself rested in a plain file that nothing
loaded. The owner ruled all of that out: no secret in source or on the file system, Bitwarden locally, AWS Secrets
Manager in AWS, GitHub secrets only for what GitHub's own processes need.

An agent session inherits the developer's environment, and a hook that matches command text cannot stop a script
from reading its own environment, so whatever token agents hold must reach only what agents may read.

## Decision

1. **One secret source.** Every secret is read at run time through `SecretSource`, injected like any other option
   ([ADR 0081](../agent-chat-and-ai/0081-pluggable-by-injection.md)): `platform-shared-secrets` holds the `secretSources` registry (`env`,
   `aws-secrets-manager`), `readSecretSource(env)` (`SECRET_SOURCE`, default `env`) and `createMemorySecretSource`;
   consumers depend only on `runtime-agnostic-shared-secret-contracts`. No `*_FILE` setting remains.
2. **Settings name secrets.** Each consumer reads a secret-name setting per secret, with a local default
   (`LOCAL_*` for local passwords). Database configs take a `password`, not a `passwordFile`.
3. **Locally, Bitwarden.** Each developer has their own Bitwarden organization, so local values never collide:
   - project `capstone-tooling`: the xAI and Gemini keys, read by machine account token `CAPSTONE_TOOLING_BWS_TOKEN`;
   - project `capstone-local`: the local admin and login passwords, the local context key and the Claude key, read by
     `CAPSTONE_LOCAL_BWS_TOKEN`.

   Local services and the `db-*` targets run under `bws run` with the local token, set only in the developer's
   service terminals. `tools-secrets` reads tooling keys with `bws` inside the tool's own process, passing the
   token only in `bws`'s environment. `seed-local-secrets` creates the local project's generated values once, with
   a separate machine account that has "Can read, write" on `capstone-local` only, its token given an expiry and
   the account deleted after the run, so `CAPSTONE_LOCAL_BWS_TOKEN` stays read-only (owner, 2026-11-24).
4. **Tokens rest in the OS keychain** and are exported per session; the tooling token may be in agent sessions, the
   local token never. To be revisited with sidecar containers (#300). Every developer machine sets `state_opt_out`.
5. **Agents never run `bws`** or print a token: `.agents/hooks/deny-commands.sh` and `.claude/settings.json` deny
   `bws`, bare `env`, `printenv`, `set` and `declare -p`, any expansion of a token variable, and `/proc/*/environ`.
6. **Tests generate secrets in memory** per run and pass them as environment to the processes they start, with
   `SECRET_SOURCE=env`; agent-run verification and CI need no Bitwarden token.
7. **On AWS, Secrets Manager.** The demo stack creates every secret: the RDS master password, the six tenant logins
   and the two context keys (generated by Secrets Manager, 32 letters and digits, so no value is in the template), and
   the Claude key (its value pasted once by the owner). The master password is the plain-text secret
   `capstone/demo/postgres/admin`, passed as `Credentials.fromPassword('postgres', adminSecret.secretValue)`, a
   dynamic reference that CloudFormation resolves at deploy. Not `Credentials.fromGeneratedSecret`: that secret holds
   JSON, and the secret source returns a secret's whole text, which the migration job would send as the password.
   Each Lambda's role may
   read only its own secrets (`grantRead`), and its environment sets `SECRET_SOURCE=aws-secrets-manager` and the
   secret names. The client uses the dual-stack endpoint. SSM SecureStrings, `materializeSsmSecrets()` and
   `tools-infra:init-secrets` go.
8. **GitHub secrets** hold only what GitHub's own processes need: the Nx Cloud tokens. AWS and SonarQube Cloud use
   OIDC; Greptile is a GitHub App.
9. **One register.** [`docs/tooling/developer-credentials.md`](../../../tooling/developer-credentials.md) lists every credential a developer holds: where it is
   stored, what reads it and how it reaches that reader, never a value.

## Consequences

- No secret in the repository, an image, a template, a URL setting, a temporary file or a home-folder file the repo
  reads. Values rotate in Bitwarden or Secrets Manager without code changes.
- Agents can no longer start the local database or local services; the developer runs them. Agent-run tests are
  unaffected.
- Secrets Manager costs about $0.40 per secret per month (ten secrets, about $4) plus API calls, to be confirmed
  before the first deploy (plan 6); the source caches each value in memory.
- `platform-shared-secrets` depends on `@aws-sdk/client-secrets-manager`; `platform-shared-postgres` drops
  `@aws-sdk/client-ssm`.
- Spec 013's "no repository code reads Bitwarden" no longer holds: `tools-secrets` runs `bws`.
- Residual risks, accepted:
  - the tooling token is in agent sessions, so an agent could read the xAI and Gemini keys; it cannot reach the local
    project;
  - `seed-local-secrets` passes each generated value on `bws secret create`'s command line, visible to the same
    user's `ps` for that one call;
  - a dependency inside a process can read the secrets that process holds; #300 limits what else it can reach.
- 2026-12-02, #367: amended by [0098](../data-governance-and-audit/0098-protect-live-tenant-databases.md). The migration job's secrets are split by
  function: the routine function, which the nightly reset and the deploy call, reads only the migrator's and the fin
  writer's passwords (`MIGRATE_ROUTINE_SECRETS`); the break-glass admin function reads the admin's and every login's
  (`MIGRATE_ADMIN_SECRETS`). The secrets and their count are unchanged.

## Alternatives considered

- **Keep files (ADR 0043):** ruled out by the owner.
- **One Bitwarden token for everything:** agents would hold the local passwords and the Claude key.
- **Shared local passwords in one Bitwarden project:** developers would collide, and the Free plan has 2 users.
- **Passwords generated per `dev/db.sh` start:** lost between its separate commands, and the PostgreSQL image applies
  the admin password only when it creates an empty data folder.
- **The token in an environment variable from a shell profile file, or in its own file:** a secret on disk.
- **Bitwarden's password manager CLI (`bw`) holding the tokens:** works on every OS but needs a master password each
  session; the keychain was chosen for now (#300 revisits it).
- **SSM Parameter Store on AWS:** free, but the owner chose Secrets Manager.
- **The Parameters and Secrets Lambda Extension:** Lambda only, a layer per Region, harder to test.
- **Bitwarden's Node SDK (`@bitwarden/sdk-napi`):** a beta under a non-OSI license.
