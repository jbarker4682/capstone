# 0046. Schema sync writes migrations named after the change; a pre-commit hook enforces it

- Status: Accepted; amended by [0055](0055-helper-objects-keyed-and-fingerprinted.md)
- Date: 2026-10-31
- Source: owner review of spec 011 T037's plan, 2026-10-31; partly supersedes [0035](0035-schema-as-code.md)

## Terms

- **Schema sync (`schema sync`, `schema-sync`), Migration, drizzle-kit, Pre-commit hook, `nx affected`:** see the
  [glossary](../../../glossary.md) (Schema sync (`schema sync`, `schema-sync`) is under schema-sync; drizzle-kit is
  under Drizzle ORM, drizzle-kit; Pre-commit hook is under Git hook (pre-commit); `nx affected` is under Affected).
- **Bin, CI (continuous integration), Domain library, Helper SQL, Seed, backfill, Spec (FR, SC, research R),
  Supersede, Target (Nx):** see the [ADR index](../../README.md#terms).
- **`migrations/tables.json`, `schema add-sql`, `tools-schema`, `schema-generate`, `schema-check`:** see the
  [Data Platform and Schema terms](../../data-platform-and-schema-000.md#terms).
- **`erd.md`:** the generated file holding a domain's entity-relationship diagram: its tables and the links between
  them.
- **Uncached target:** an Nx task that really runs every time, instead of replaying a stored earlier result.

## Context

[0035](0035-schema-as-code.md) had `tools-schema` provide `schema-generate`, which wrote a migration under a name
the developer chose, and `schema-check`, which re-ran generation on a copy of the committed folder and failed
`lint` when anything was stale. The owner pointed out that lint checks code, not whether generated database files
are current; that checking on a copy runs the same generation twice; and that a migration exists because the schema
changed, so the change itself should name it.

## Decision

- `tools-schema` has one bin, `schema`, run from a domain library root:
  - `schema sync` brings the generated files up to date for real: the next migration when the schema changed, with
    the helpers' SQL appended for created tables, `migrations/tables.json`, and `erd.md`. It prints what it wrote.
  - `schema add-sql --name <words>` writes an empty, numbered migration for hand-written seeds and backfills.
- Migration names come from comparing the schema with `migrations/tables.json`, tools-schema's own plain-data record
  of the tables as of the last migration: `create_fin_expenses_table`, `add_note_column_to_fin_expenses_table`,
  `alter_…_column_in_…`, `drop_…_column_from_…`, `alter_fin_expenses_table`, joined with `_and_`, shortened past 80
  characters. Which file a table is defined in plays no part.
- A domain library keeps its schema in `src/schema/`, one file per table, with `index.ts` as the entry; there is no
  `drizzle.config.ts`, since the tool passes drizzle-kit's flags. The tool imports the entry by path at run time, so
  it has no project dependency on the domain libraries.
- Each domain library's `schema-sync` target is its own, uncached target, not part of `lint`. A pre-commit hook
  (#108) runs `pnpm nx affected -t schema-sync` and fails the commit when sync changed files.
- sync fails when drizzle-kit reports an error (it exits 0 when a rename question has no terminal), when tools-schema
  and drizzle-kit disagree about whether there is a change, and when a table's helper SQL would change after its
  migration was written (generating that is spec 011 T059).

## Consequences

- Migration names say what changed without opening the file; a developer cannot forget or mistype one.
- `tools-schema` keeps a second record of the tables beside drizzle-kit's snapshots, and its comparison must notice
  every change drizzle-kit does; a gap fails sync rather than passing silently.
- `tools-schema` depends on `drizzle-orm` as well as `drizzle-kit`, to read the table objects.
- Staleness is caught at commit time on the developer's machine; CI (planned) will run the same target.
- A rename needs a terminal to answer drizzle-kit's question; in a hook it fails with a message saying so.

## Alternatives considered

- Keep `schema-generate` plus a lint-time `schema-check` on a temporary copy (0035): runs generation twice, and puts
  a generated-files check in lint.
- Name migrations from schema file paths (new file = create, changed file = update): reflects git state rather than
  the database; moving or tidying a file would read as a schema change, and helpers create several objects per file.
- Name migrations from drizzle-kit's snapshots or SQL: ties the tool to drizzle-kit's internal format, or parses SQL
  text.
- A default name such as `update_<domain>` when none is given: names say nothing about the change.
