# 0107. React component modules use `PascalCase.tsx` and icon modules use `<Name>Icon.tsx`; all other source files stay kebab-case

- Status: Accepted
- Date: 2026-12-17
- Source: Spec 016 (#46, #50), owner decisions Q2 and K8 (2026-12-17); amends
  [0050](0050-file-names-follow-primary-export.md)

## Context

[ADR 0050](0050-file-names-follow-primary-export.md) gives every source file created on or after 2026-11-05 the
kebab-case name of its primary export. The React code does not follow it: components live in
`libs/design-system/src/components/<Name>/<Name>.tsx` and in the apps' `src/` folders under `PascalCase.tsx` names,
and each icon is its own `libs/design-system/src/components/icons/<Name>Icon.tsx` (`CheckIcon.tsx`,
`ChevronDownIcon.tsx` and nine more). The PR review directive (`.greptile/rules.md`) already asks for both. Spec 016
enforces file names in lint, so the written rule and the code have to agree first.

## Decision

- A React component module takes the `PascalCase.tsx` name of the component it exports: `Button` →
  `Button.tsx`.
- An icon module holds one icon component and takes its name, `<Name>Icon.tsx`: `CheckIcon` → `CheckIcon.tsx`.
- Fixed role files keep their lowercase names: `index.ts`, `types.ts`, `constants.ts`, `styles.ts`, `functions.ts`,
  `cli.ts`, `main.tsx` and `mount.tsx`.
- Every other source module with one primary export (functions, hooks, schemas, adapters, errors, including
  helper functions under `functions/` that return JSX) takes the kebab-case name of that export:
  `valueSchema` → `value-schema.ts`, `useResize` → `use-resize.ts`, `routedBy` → `routed-by.tsx`.
- A unit test takes the name of the module it tests, `tests/<FileName>.unit.ts` or `tests/<FileName>.unit.tsx`.
  Mock data lives in `mocks/*.mock.ts` or `mocks/*.mock.tsx`, never in a `*.unit.*` file.
- Files created before 2026-11-05 stay tracked for renaming under #125, as ADR 0050 says.

## Consequences

- A file is found from its export, one to one, in React code too, and a lint rule can check the name against the
  export without exceptions for components.
- Spec 016's Phase 5 file-name rule (`capstone/role-layout-and-filename`) checks these names. When that rule is
  turned on, it records the files created before 2026-11-05 as [ADR 0080](../testing-and-quality/0080-code-analysis-next-to-greptile.md)
  suppressions until #125 renames them.

## Alternatives considered

- Kebab-case for React components too (`button.tsx`): not chosen; it goes against the React convention that a
  component's file carries its name, and would rename every component in `libs/design-system`.
- Several icons in one file: not chosen; it makes diffs larger and hides which file owns which icon.
