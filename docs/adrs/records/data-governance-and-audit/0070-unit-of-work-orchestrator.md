# 0070. Unit-of-work orchestrator for atomic cross-domain writes

- Status: Accepted (2026-11-18: built in #231, the orchestrator provisioned and its privilege boundary proven by
  functional tests)
- Date: 2026-11-17
- Source: Issue #231 (`specs/012-agent-chat-mcp/issues/222-form-in-turn-plans/issues/231-unit-of-work-orchestrator/design.md`); amends [ADR 0038](0038-roles-and-row-level-security.md) and [ADR 0069](../agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)

## Terms

- **Unit of work**: One database transaction executing an ordered list of named operations across domains, committing all or rolling back all.
- **Orchestrator group & login**: `<domains_sorted>_orc_grp` (holding `WITH INHERIT FALSE, SET TRUE` memberships in those domains' write groups) and `<tnt>_<domains_sorted>_orc_lgn` (member of that group, holding zero direct table privileges).
- **`SET LOCAL ROLE`**: Transaction-scoped PostgreSQL role switch used per operation and reset with `SET LOCAL ROLE NONE` immediately after.

## Context

In `ADR 0069`, making `POST /actions` submit atomic across `fin.expenses` and `chat.turn_events` granted `fin_writer` an `INSERT` on `chat.turn_events` and added `dependsOn: ['iam', 'fin']` to `chat`. That coupled `fin` and `chat` and broke domain isolation (`ADR 0037`). Meanwhile, `ADR 0038` restricts each login to a single group role and used un-abbreviated role names without a length guard against PostgreSQL's 63-byte identifier limit.

## Decision

1. **Amend ADR 0038 (naming scheme, tenant cap, and orchestrator roles)**:
   - **Naming scheme (max 5 chars per segment, 63-byte guard in `bootstrapTenant`)**:
     - Abbreviations (defined once in a single name builder in `platform-shared-postgres`, imported by `platform-shared-iam-data`): `rdr` (reader), `wrtr` (writer), `mgrtr` (migrator), `orc` (orchestrator), `grp` (group — chosen over `role` because both groups and logins are PostgreSQL roles), `lgn` (login), `tnt` (tenant).
     - Groups (`<base>_grp`): `fin_rdr_grp`, `fin_wrtr_grp`, `audit_rdr_grp`, `chat_wrtr_grp`, `db_mgrtr_grp`, `chat_fin_orc_grp`.
     - Logins (`<tnt>_<base>_lgn`): cluster-global per tenant (`^[a-z][a-z0-9]{1,4}$`; test tenants `t` + 4 base-36 chars).
     - Note: With 5-char tenant + `_` + 2 domains + `_orc_lgn` (up to ~24 chars), identifiers stay well under PostgreSQL's 63-byte limit; a 3+ domain orchestrator is still guarded by the 63-byte check.
   - **One orchestrator per domain set (workflow-agnostic)**:
     - Single-domain reads and writes keep their single-group logins (`fin_rdr_lgn`, `fin_wrtr_lgn`, `chat_wrtr_lgn`, `audit_rdr_lgn`).
     - As the sole exception to one-group-membership-only, defined cross-domain sets use one orchestrator group (`chat_fin_orc_grp` for `['chat', 'fin']`, derived from those domains' `writeGroups`) granted `WITH INHERIT FALSE, SET TRUE` memberships, and its `<tnt>_chat_fin_orc_lgn` login. Model-driven reads (`data-mcp` on `fin_rdr_lgn`) never use an orchestrator login.
   - **Uniform `*_by_db_role` via login default**:
     - `bootstrapTenant` runs `ALTER ROLE <tnt>_<base>_lgn IN DATABASE <tnt> SET role = '<base>_grp'` for single-group service logins only (not `db_mgrtr_lgn` to preserve table ownership, and not `*_orc_lgn` so `SET LOCAL ROLE NONE` drops to zero rights).
2. **Amend ADR 0069 (remove cross-domain grants; generic `withUnitOfWork`)**:
   - `chat.turn_events` grants only `chat_wrtr_grp` and `audit_rdr_grp` (no `fin_wrtr_grp` grant, no `dependsOn: ['iam', 'fin']` on `chat`).
   - `platform-shared-iam-data` provides `withUnitOfWork` and a metadata-driven operation resolver (zero concrete domain imports): user-facing actions such as `addExpense` (`fin.expenses`) use `kind: 'create'` (`valueSchema` + `addRecord`, exposed to `describe_datasets`), while internal append-only writes such as `recordTurnEvent` (`chat.turn_events`) use `kind: 'system-create'` (declared/typed only in `platform-shared-iam-data`, table `insertSchema` + `DataContext` `traceId`/`spanId`, excluded from `describe_datasets`, `Form`, and `ActionMetadata`, and rejected with `400` if named by a client). Both execute in caller order with `SET LOCAL ROLE <group>` / `SET LOCAL ROLE NONE` in `finally`.
3. **Audit role & PostgreSQL 17 trigger rule**:
   - `SECURITY DEFINER` history triggers (`history.ts`) record `coalesce(nullif(current_setting('role'), 'none'), session_user)`; non-definer `BEFORE` triggers (`helper-sql.ts`) record `current_user`.
   - Orchestrated tables must not use deferred (`DEFERRABLE` / constraint) triggers while on PostgreSQL 17.
4. **Future hardening (not v1)**:
   - Generated `SECURITY DEFINER` per-operation functions owned by group roles remain a documented hardening option for post-v1.

## Consequences

- **Easier**: Zero cross-domain table grants or `dependsOn` coupling; uniform `<base>_grp` values in `*_by_db_role`; safe identifier lengths under 63 bytes.
- **Harder**: One-time rename of existing roles/logins/secrets (`secrets-init` / `init-secrets` / DB reset), plus `CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE` in `platform-chat-app` (which drops `FIN_WRITER_PASSWORD_FILE`).
- **Follow-up**: Execute `T043a` (rename) and `T044`–`T046` (orchestrator), then resume `#222` Phase 4a.

## Alternatives considered

- **Separate `platform-shared-orchestrations` library importing domain tables**: Rejected; creates cross-domain coupling.
- **One orchestrator per workflow instead of per domain set**: Rejected; duplicates logins/secrets when two workflows bridge the same domains.
- **Granting `fin_wrtr_grp` `INSERT` on `chat.turn_events`**: Rejected; couples `fin` and `chat`.
