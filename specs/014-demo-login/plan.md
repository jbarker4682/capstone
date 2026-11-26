# Implementation Plan: Demo Login with Persona Users

**Branch**: `014-demo-login` | **Date**: 2026-11-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/014-demo-login/spec.md`

## Terms

- **Persona user, Role, Title, Row-level isolation, Auditor, Managed login:** see [spec.md](spec.md#terms-mandatory).
- **OAC (Origin Access Control), PKCE, BFF (Backend-for-Frontend), `AUDIT_READER` (`audit_rdr_grp`), `audit_rdr_lgn`, `FIN_READER` (`fin_rdr_grp`), JWKS:** see [research.md](research.md#terms) and [docs/glossary.md](../../docs/glossary.md).

## Summary

Add authenticated persona sign-in for the 12-1 live demo using Amazon Cognito Managed Login v2 (PKCE) in the web host (`apps/web/ui/host/app`), an `HttpOnly` BFF session endpoint (`POST /api/chat/session` exchanging the PKCE code with Cognito `/oauth2/token` and setting `capstone_demo_session`, plus `DELETE /api/chat/session`; Option 2b only, with the chat Lambda's route to Cognito proven before Phase 3, #265) and JWT verification via `aws-jwt-verify` in `apps/platform/chat/app`, where `AUTH_MODE` selects an injected auth strategy (`cognito` or `local`) from the registry in chat's composition module (`503 unavailable` on a configuration, key-set or token-endpoint outage, `401 unauthorized` on token/identity errors, `/health` and `/traces` always up), `iam.roles` + `iam.titles` + `iam.user_profiles.login` in `libs/platform/shared/iam-data` (resolved by `chat` via `FIN_READER` / `fin_rdr_lgn`), per-persona sample expense seeding/reset in `apps/platform/db-migrate/app`, and read-only cross-user finance/history access for the `Auditor` persona through fin's role-access registry: finance reads on `audit_rdr_lgn` (`AUDIT_READER` group) in `chat` and `data-mcp`, the Auditor's chat conversations on `chat_wrtr_lgn`, and finance writes refused in fin's write path (#266).

## Technical Context

**Language/Version**: TypeScript (strict, `erasableSyntaxOnly`), ESM, Node.js 22
**Primary Dependencies**: `aws-jwt-verify` (`^5.2.1`, new in `apps/platform/chat/app`), `aws-cdk-lib` (existing in `tools/infra`), `@aws-sdk/client-cognito-identity-provider` (for `tools-infra` provisioning), React / TanStack Router (existing in `host/app`)
**Storage**: PostgreSQL 17 (`iam`, `chat`, and `fin` schemas via Drizzle ORM + RLS)
**Testing**: Vitest (unit & functional via `tools-test-isolated`), Playwright (e2e via `tools-test-e2e`)
**Target Platform**: AWS (CloudFront + S3 + Lambda Function URL + Cognito + RDS) and local Node/browser dev
**Project Type**: Nx monorepo (pnpm workspaces, no Nx plugins/executors)
**Constraints**: CloudFront OAC overwrites `Authorization` header; no passwords in DB, client bundles, or git; `AUTH_MODE` required at startup, its allowed values the auth-strategy registry's keys (`cognito` in Lambda, `local` explicitly set in dev/non-auth tests)

## Constitution Check

- **VII. Pluggable by Injection (checked first)**: Compliant.
  - Sign-in mode: an `AuthStrategy` interface (resolve the caller; handle `/session`) with options `cognito` and `local`, each in its own folder under `apps/platform/chat/app/src/auth/` with its own settings. `cli.ts`, chat's composition module, registers them, and `AUTH_MODE`'s allowed values are the registry's keys. Generic server code never reads `AUTH_MODE` or names an option.
  - Host sign-in: a host sign-in interface (check the session, sign in, sign out, recover from a `401`) with options `cognito` and `none`, each in its own folder under `apps/web/ui/host/app/src/sign-in/`, registered in the host's composition module and picked by `registry.json`'s `auth.kind` (a registry without `auth` gets the composition module's default, `none`). `libs/federation/core` holds only the generic `{ kind, settings }`, each option checks its own settings, and `release-s3` copies the stack's `HostAuth` output unread. This replaces Phase 1's Cognito-shaped `RegistryAuth` (`libs/federation/core/src/registry.ts:14-17`, `:35`, `:69-87`; critique R5-C16).
  - Access by role: a `RoleAccess` interface (the finance read group, and whether finance writes are allowed) with options `member` and `auditor` in `libs/platform/shared/fin-data/src/role-access/`, and their registry. `chat` and `data-mcp` look the signed role up there and use the pool of its read group, with no branch on a role name. The roles a person may hold, the signed-context `role` values and `GET /me`'s `role` are the registry's keys, not literal lists.
  - Token exchange: one path, Option 2b, with no runtime switch (#265).
  - Signing keys and issuer: inputs of the `cognito` option. Tests compose it with a stub; deployed code has no issuer override.
  - Request signing (the `x-capstone-context` HMAC) and secrets: unchanged core plumbing; secrets are read through the injected secret source by `*_SECRET` settings (ADR 0089).
- **I. Monorepo Discipline**: Compliant. All changes stay within existing projects (`iam-data`, `fin-data`, `db-migrate`, `chat`, `data-mcp`, `chat-contracts`, `chat` page, `federation-core`, `host`, `tools-deploy`, `tools-infra`, `tools/test/*`). No Nx plugins/executors, no root deps.
- **II. Tooling Through Tool Projects**: Compliant. All test/lint/build/deploy tooling stays in `tools/*`.
- **III. Test-Backed Changes**: Compliant. Unit, functional, and e2e tests (composing the `cognito` auth option with a stub key source and issuer, an RSA token-minting helper and a local OIDC stub in `tools/test/*`) cover expand/contract migrations, JWT verification, `401`/`503`/`403` enforcement, `data-mcp` pool choice by role access, host PKCE/BFF/cookie UI gating, and per-persona seed/reset.
- **IV. Strict, Minimal TypeScript**: Compliant. No `any`, `@ts-ignore`, or `eslint-disable`; named exports only.
- **V. Accessible UI & Bounded AI Integration**: Compliant. Host `Frame` sign-in/out controls and `First Last (login) · Title` display pass `jsx-a11y` and WCAG 2.2 AA; Cognito is already in Principle V's AWS allow-list, and so is AWS Secrets Manager, which holds the demo's secrets (ADR 0089), from constitution 2.9.1.
- **VI. Auditable by Default**: Compliant. `iam.roles` and `iam.titles` are `lookup()` tables and `iam.user_profiles` uses standard `table()` audit fields, all with `changesOf()` change tables; expand/contract migration records creation/update change rows without mutating historical change images; `reset` uses soft-delete; `401`/`403`/`503` outcomes and every `/session` sign-in and sign-out outcome in `chat` and `data-mcp` are logged with `traceId` (with the resolved login, never the token); `Auditor` reads all `fin`/history rows via `audit_rdr_lgn` with zero finance writes.
- **Approval Gates (`AGENTS.md` §4)**: Phase 1's approvals (the `aws-jwt-verify` and `@aws-sdk/client-cognito-identity-provider` dependencies, `tools-infra:provision-demo-users`, and the `tools-deploy:release-s3` interface) were given (#270). Later changes to `tools/*` public interfaces (the `tools/test/*` token-minting helper and OIDC stub) or to `.github/workflows/deploy.yml` are asked in their own phase plans.

## Project Structure

### Documentation (this feature)

```text
specs/014-demo-login/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── checklists/requirements.md
├── contracts/auth-and-api.md
└── tasks.md
```

### Source Code (affected projects)

- `libs/platform/shared/iam-data` — `roles`, `titles` (lookups), `user_profiles` (`login`, `roleId`, `titleId`, `firstName`, `lastName`), persona IDs, expand/contract migration, `AUDIT_READER` grants and the `LOGIN_READS` column list, required `role` (text, a role-access registry key) in `x-capstone-context`
- `libs/platform/shared/fin-data` — `FIN_READER`'s reads gain iam's `LOGIN_READS` (ADR 0073; fin's schema sync writes the column grants as a fin migration), the role-access registry (`src/role-access/`: `member`, `auditor`), and the finance write guard in fin's write path (#266)
- `apps/platform/db-migrate/app` — per-persona idempotent `seed` (preserving `LOCAL_USER_ID`) and transactional `reset --persona`
- `libs/runtime-agnostic/chat/contracts` — `unauthorized`, `forbidden`, `unavailable` error codes, `/me` and `/session` schemas
- `apps/platform/chat/app` — `AUTH_MODE` selects an `AuthStrategy` from the registry in `cli.ts` (`src/auth/cognito/`: `aws-jwt-verify` verifier with an injected key source and issuer, `COGNITO_JWKS_JSON` as a preload of the real pool's keys, the Option 2b code exchange, `POST`/`DELETE /session` with the `HttpOnly` cookie; `src/auth/local/`: the `OWNER_ID` profile and its role), deny-by-default routing with a public allow-list, `FIN_READER` active-person lookup, `GET /me`, `Cache-Control: private, no-store`, `401`/`403`/`503` and `/session` trace logging, and the `audit_rdr_lgn` pool (built in `cli.ts`, injected by `server.ts`) for finance reads in `historyRoute` and turn refresh
- `apps/platform/data-mcp/app` — required `role` checked against fin's role-access registry (unknown: `403`, logged with `traceId`), and the pool of its finance read group (`audit_rdr_lgn` or `fin_rdr_lgn`)
- `libs/federation/core` — optional generic `auth: { kind, settings }` on `Registry`, replacing Phase 1's Cognito-shaped `RegistryAuth`
- `apps/web/ui/host/app` — sign-in options in `src/sign-in/`, registered in the host's composition module and picked by `auth.kind`: `none` (the ungated workspace, also the default when `auth` is absent) and `cognito` (PKCE client with `scope=openid`, `POST`/`DELETE /api/chat/session`, `GET /api/chat/me` gating & `401`/`503` recovery, every sign-out path through Cognito `/logout`); `Frame` shows the persona and Sign in / Sign out + the lockout/password guidance note through the interface
- `libs/web/pages/chat` — handle `unauthorized`, `forbidden`, `unavailable`, and `onUnauthorized` / `capstone:unauthorized` signal to host
- `tools/infra` — `demo-stack.ts` (Cognito domain, `ManagedLoginVersion: 2` branding, `OAuthScope.OPENID` only, `authorizationCodeGrant`, `generateSecret: false`, `selfSignUpEnabled: false`, `userSrp: false` (`ExplicitAuthFlows` exactly `ALLOW_REFRESH_TOKEN_AUTH`), callback and logout URLs set without a CloudFormation cycle, `CfnOutputs`, `CachePolicy.CACHING_DISABLED` & `AllViewerExceptHostHeader` on `/api/chat/*`, `ipv6AllowedForDualStack: true`, `AUTH_MODE=cognito` + Cognito env vars on `chat` Lambda, `AUDIT_READER_PASSWORD_SECRET` (Secrets Manager secret `capstone/demo/postgres/demo_audit_rdr_lgn`) added to `CHAT_SECRETS` & `DATA_MCP_SECRETS`, and the `HostAuth` JSON output built from the same key constant as the chat Lambda's `AUTH_MODE`), `provision-demo-users` CLI (owner-only)
- `tools/deploy` — `release-s3` copies the `HostAuth` stack output into `registry.json`'s `auth` unread (required for `CapstoneDemoStack`), naming no sign-in option
- `tools/test/*` & `apps/web/ui/host/e2e` — `AUTH_MODE=local` and the audit reader's secret for existing dev/test/e2e harnesses, plus RSA token-minting + local OIDC/JWKS stub composed into the `cognito` option for auth tests

## Complexity Tracking

No Constitution violations.
