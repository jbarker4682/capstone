# 0090. Roles declared once in the schema DSL: `iam.roles` says which roles exist, each domain's `domain()` says what they may do

- Status: Accepted
- Date: 2026-11-24
- Source: issue #303 (critique findings R5-C22 and R6-C19); the owner's decision of 2026-11-24 in
  `.agents/plans/014-demo-login/phase-2.md` ("The #303 decision", "Owner decisions" Q1); built in spec 014 Phase 2
  (#271, T004 and T006); replaces the role-access registry of spec 014's `tasks.md:21` (T006), `plan.md:31` and
  `research.md:14`

## Terms

- **Schema DSL:** the declarations a domain's schema module is written in: `domain()`, `table()`, `lookup()`,
  `column()`, `changesOf()` (`platform-shared-iam-data/schema`). Migrations, grants, the ERD and the metadata are
  derived from them. DSL: domain-specific language.
- **Role, role key, `iam.roles`, role access, person-assignable role, lookup, phantom type property:** see the
  [glossary](../../../glossary.md) (Data).
- **Group role, login, login base (role base), read declaration, schema sync, migration:** see the
  [glossary](../../../glossary.md).
- **Signed internal context:** the headers the chat service signs for each call to the data service
  ([ADR 0077](../security-and-auth/0077-signed-internal-context-between-services.md)).
- **Strategy pattern, option, composition module, Principle VII:** see the [glossary](../../../glossary.md) and
  [ADR 0081](../agent-chat-and-ai/0081-pluggable-by-injection.md).
- **FK (foreign key):** a database rule that a column's value exists in another table.
- **Typecheck:** the TypeScript compiler's check of the types, run as an Nx target.
- **Go-live:** see the [glossary](../../../glossary.md); from that day a lookup's rows can no longer be regenerated.

## Context

Spec 014 gives each user a role: `member` (the CEO and the Business Manager) or `auditor` (the Auditor), and the
system users `system`. The spec's design had role keys in two places: the rows of a new lookup table `iam.roles`,
which `user_profiles.role_id` references, and a hand-written registry in fin (`fin-data/src/role-access/`, one folder
per role, then a `ROLE_ACCESS` object) saying which read group each role uses and whether it may write. Two lists of
the same keys could drift, and only tests would catch it (#303, R5-C22, R6-C19).

iam cannot import fin: fin depends on iam (`fin-data/src/schema/domain.ts`), so iam's rows cannot be derived from a fin
list. The owner asked for one declarative source, defined like everything else in the database schema.

## Decision

1. **`iam.roles` is the list of roles.** It is a `lookup()` in `libs/platform/shared/iam-data/src/schema/roles.ts`
   with the rows `member`, `auditor` and `system`; schema sync writes them into iam's migration. `role_id` is an FK to
   it, role rows get change history like any lookup, and roles can be queried in SQL. `system` is a row because the
   system users' profiles need a role.
2. **A lookup carries its keys as a type.** `lookup()` infers its declared keys (a `const` type parameter) and adds them
   to the table's type as a phantom type property (`LookupKeys<TKey>`); `LookupKey<typeof table>` recovers them. iam
   exports `RoleKey = LookupKey<typeof roles>`. No `enum`, no `as const`, no cast.
3. **Each domain declares its role access in `domain()`.** A new option beside `dependsOn` and `reads`:
   `access: { roles, by: { <role key>: { read: <group>, write?: <group> } } }`. `roles` is iam's table, and the role
   keys are inferred from it alone, so a key in `by` with no role row fails typecheck. Each group is checked like a
   `reads` group when the schema loads. `Domain.access` and `DomainDescriptor.access` hold it as a
   `ReadonlyMap<string, RoleAccess>`. It writes no SQL: grants stay on the tables.
4. **Everything else is derived.** fin declares
   `access: { roles, by: { member: { read: FIN_READER, write: FIN_WRITER }, auditor: { read: AUDIT_READER } } }`
   and derives, in `src/role-access-of.ts`, `ROLE_KEYS`, `isRoleKey` and `roleAccessOf` (a role's read group, its
   login base and whether it writes). The person-assignable roles are the keys of `access` across the installed
   domains; db-migrate's install test checks that every other role row is held only by system users. The data
   service refuses a signed role with no access in fin (403 `unknown_role`), through `roleAccessOf` handed in by its
   composition module. No hand-written role registry exists anywhere.
5. **Secrets stay keyed by login.** A role's read login's password setting follows from its group's login base, as
   db-migrate already keys `LOGIN_PASSWORD_SECRETS`; the `access` declaration names no secret.
6. **Not a Principle VII exception.** The schema declarations are the composition point for roles: generic code (the
   data service, the chat service) reads fin's derived accessor and never names a role. A lookup's rows are data, not
   a closed list of option names in code ([ADR 0081](../agent-chat-and-ai/0081-pluggable-by-injection.md)).

It follows [ADR 0073](0073-dependent-domains-declare-their-reads.md): `access`, like `reads`, is declared in the
dependent domain's own `domain()` call, so iam names no other domain's group.

## Consequences

- One place says which roles exist and one place per domain says what each may do; a typo in a role key fails
  typecheck, and the database refuses a profile whose role has no row.
- The schema DSL grows by one `domain()` option and a key type on `lookup()`. Both are additive with defaults, so
  existing domains and lookups compile unchanged.
- A new role is a row in `iam.roles` plus access in at least one domain's `domain()` call; the install test fails
  until both exist.
- Changing a created lookup's rows is limited: schema sync refuses it (`tools/schema/README.md`). Before go-live
  iam's migrations are regenerated; after go-live, adding a role needs the upgrade migrations of #120. Amended by
  [0097](../data-platform-and-schema/0097-lookup-value-upgrade-migrations.md): schema sync now generates lookup value diffs after go-live (#120).
- The signed internal context carries the acting user's role key
  ([ADR 0077](../security-and-auth/0077-signed-internal-context-between-services.md), amended 2026-11-24). iam checks only its shape
  (`ROLE_KEY_RULE`); the consumer checks the key against the domain's access.
- Spec 014's `tasks.md` T006 and T016, `plan.md` and `research.md` still describe the registry; those spec documents
  are frozen, and this record and #303 carry the change.

## Alternatives considered

- **No `iam.roles`, a code registry as the only list:** gives up the FK, the change history and SQL queries on roles.
- **Derive `iam.roles`' rows from a fin registry:** iam would import fin, a dependency cycle.
- **A hand-written registry beside `iam.roles`** (the spec's design): two lists of role keys, kept in step only by
  tests.
