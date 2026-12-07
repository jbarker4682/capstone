# Security and Auth Decisions

How secrets are stored and read, how the chat and data services prove to each other which user a request is for, and
how the demo's visitors sign in. Also the login check that runs before commands that need a signed-in account.

---

## Current Decisions

| Thread | Current Effective Rule | Original | Amendments / Supersessions |
|---|---|---|---|
| Secrets | Every secret is read at run time through the injected `SecretSource` (`platform-shared-secrets`, options `env` and `aws-secrets-manager`), named by a setting ending in `_SECRET`; no `*_FILE` setting remains, local values are in Bitwarden, and on AWS they are in Secrets Manager, where each Lambda's role may read only its own secrets. The migration job's routine function reads only the migrator's and the fin writer's passwords (`MIGRATE_ROUTINE_SECRETS`); the break-glass admin function reads the admin's and every login's (`MIGRATE_ADMIN_SECRETS`). | [0043](records/security-and-auth/0043-secrets-injected-as-files.md) | Superseded by [0089](records/security-and-auth/0089-secrets-off-the-file-system.md) (secrets read through one injected secret source: Bitwarden locally, AWS Secrets Manager on AWS, no files); partly superseded by [0057](records/data-platform-and-schema/0057-migration-job-history-and-secrets-layout.md); amended by [0062](records/cloud-and-delivery/0062-aws-demo-hosting.md); 0089 amended by [0098](records/data-governance-and-audit/0098-protect-live-tenant-databases.md) (the migration job's secrets are split between a routine function, two secrets, and a break-glass admin function, all seven) |
| Signed internal context | Every `/mcp` request from the chat service carries `x-capstone-context` (base64url JSON `{ userId, role, traceparent, ts, nonce, method, path, bodyHash }`) and `x-capstone-sig` (its hex HMAC-SHA256 under the shared key), and the data service checks them before any tool or query, refusing with `401` or `403`. The key is read through the secret source, named by `INTERNAL_CONTEXT_CURRENT_SECRET`. | [0077](records/security-and-auth/0077-signed-internal-context-between-services.md) | Amended by [0089](records/security-and-auth/0089-secrets-off-the-file-system.md) (item 6: the key is read through the secret source, named by `INTERNAL_CONTEXT_CURRENT_SECRET`); amended in place 2026-11-24 (the payload carries the acting user's role key, spec 014) |
| Login check before commands | `.agents/hooks/login-check.sh` runs `tools-login`'s `login-check` before every shell call, for both agents, and refuses a command that needs an account whose login is invalid; if the bin cannot run, the hook refuses the shell call. Each account is an option in `tools/login/src/accounts/<key>/`, and only `tools/login/src/accounts.ts` names accounts. | [0086](records/security-and-auth/0086-login-check-before-commands.md) | None |
| Demo domain and sign-in | The demo's Cognito web client allows `ALLOW_USER_AUTH` and `ALLOW_REFRESH_TOKEN_AUTH` only, with password as the pool's only first factor, self sign-up off and `admin_only` account recovery, and a pre-token-generation trigger suppresses the `aws.cognito.signin.user.admin` scope on every event. The site is served at `https://<demo-domain>`, and sign-in and sign-out return to the one constant `SIGN_IN_RETURN_URL` (`https://<demo-domain>/capstone`). | [0091](records/security-and-auth/0091-demo-domain-and-cognito-sign-in.md) | None |

---

## Records in This Topic

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0043](records/security-and-auth/0043-secrets-injected-as-files.md) | Secrets are injected as files; the store owns them | Superseded by 0089 | 2026-10-30 |
| [0077](records/security-and-auth/0077-signed-internal-context-between-services.md) | A signed internal context between the chat and data services: HMAC headers checked before any tool runs | Accepted; amended by 0089; amended 2026-11-24 (role key, spec 014) | 2026-11-13 |
| [0086](records/security-and-auth/0086-login-check-before-commands.md) | A login check before commands that need an account: account options, an agent hook, a per-terminal cache | Accepted | 2026-11-22 |
| [0089](records/security-and-auth/0089-secrets-off-the-file-system.md) | Secrets off the file system: one secret source, Bitwarden locally, AWS Secrets Manager on AWS | Accepted; amended by 0098 | 2026-11-23 |
| [0091](records/security-and-auth/0091-demo-domain-and-cognito-sign-in.md) | The demo on its own domain, and Cognito password sign-in with the self-service scope removed by a trigger | Accepted | 2026-11-24 |

---

## Terms

ADR-system terms are in the [ADR index](README.md#terms); shared repository terms are in the
[glossary](../glossary.md). Historical records' `## Terms` sections predate the current terminology rule
(`AGENTS.md` §5) and may point here or to `docs/glossary.md` for baseline terms that are no longer listed.
