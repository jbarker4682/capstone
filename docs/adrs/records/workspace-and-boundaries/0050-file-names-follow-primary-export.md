# 0050. Source file names take the hyphenated name of their primary export

- Status: Accepted; amended by [0107](0107-react-component-and-icon-filenames.md) (React component `PascalCase.tsx`
  and icon `<Name>Icon.tsx` file names)
- Date: 2026-11-05
- Source: owner rule during spec 011 implementation (#125)

## Terms

- **Spec (FR, SC, research R), Unit test:** see the [ADR index](../../README.md#terms).
- **Primary export:** the main function, type or value that a source file exists to export.
- **Kebab-case:** lower-case words joined by hyphens, as in `value-schema.ts`.
- **camelCase:** words joined with no separator, each after the first starting with a capital letter, as in
  `valueSchema`.
- **Catch-all file name:** a file name for a vague bucket, such as `helpers.ts` or `utils.ts`, that does not say what
  the file exports.

## Context

Catch-all file names (`helpers.ts`, `trail.ts`, `utils.ts`) hide what they export, and such files grow into modules
that hold several concerns.

## Decision

- Each source file created on or after 2026-11-05 takes the kebab-case (hyphenated) name of its primary export:
  `valueSchema` → `value-schema.ts`, `recordHistory` → `record-history.ts`, `auditFin` → `audit-fin.ts`,
  `describeDomain` → `describe-domain.ts`.
- Its unit test takes the same name: `tests/<name>.unit.ts`.
- Source files created before 2026-11-05, including earlier spec 011 files such as `row-by-key.ts`,
  `expense-commands.ts`, `list.ts`, and `summary.ts`, are tracked for renaming under #125.

## Consequences

- A file is found from its export, one to one, and modules stay small.
- Older files keep their names until #125 renames them.

## Alternatives considered

- Layer or topic buckets (`trail.ts`, `utils.ts`): they hide what a file exports and grow into multi-concern
  modules.
- camelCase file names (`valueSchema.ts`): not chosen; the repository names files in kebab-case.
