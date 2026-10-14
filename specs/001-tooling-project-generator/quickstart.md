# Quickstart: validate the tooling project generator

Run from the repo root. Expected outcomes reference the
[options contract](./contracts/generator-options.md) and
[generated-project contract](./contracts/generated-project.md).

`tools/test/unit` is generated first because it is the only tool project without a
`tools-test-unit` dependency; any other project generated before it would fail `pnpm install`.

## Prerequisites

- `pnpm install` has been run.
- `tools-workspace-generators` appears in `pnpm nx show projects`.

## 1. Dry run

```bash
pnpm nx g tools-workspace-generators:create-tooling-project sample --dry-run
```

Expected: lists the six files under `tools/sample/`; writes nothing.

## 2. Generate `tools/test/unit` (US1)

```bash
pnpm nx g tools-workspace-generators:create-tooling-project test/unit --skipInstall
pnpm install
pnpm nx show project tools-test-unit --json
```

Expected: targets are exactly `lint`, `typecheck`, `typecheck-unit`, `unit`; tags include
`type:tool`; `tsconfig.json` extends `../../../tsconfig.base.typecheck.json`; `devDependencies`
contains `tools-lint` only (no self-dependency).

## 3. Lint and typecheck

```bash
pnpm nx run-many -t lint,typecheck -p tools-test-unit
```

Expected: both pass; `tools/test/unit/.out-tsc/index.d.ts` exists.

## 4. Refusals (US3)

```bash
pnpm nx g tools-workspace-generators:create-tooling-project lint --skipInstall
pnpm nx g tools-workspace-generators:create-tooling-project 1bad --skipInstall
pnpm nx g tools-workspace-generators:create-tooling-project nested/too/deep --skipInstall
```

Expected: first fails with `tools/lint already exists`; second fails name validation; third fails
because `tools/nested/too/deep` is not covered by a `pnpm-workspace.yaml` glob. `git status` shows
no changes from any of them.

## 5. Scaffold the remaining tool projects (US2)

```bash
pnpm nx g tools-workspace-generators:create-tooling-project test/functional --skipInstall
pnpm nx g tools-workspace-generators:create-tooling-project test/e2e --skipInstall
pnpm nx g tools-workspace-generators:create-tooling-project build --skipInstall
pnpm install
pnpm nx affected -t lint typecheck
```

Expected: SC-001 and SC-002 hold for `tools-build`, `tools-test-unit`, `tools-test-functional`,
`tools-test-e2e`. `typecheck-unit` and `unit` are expected to pass only after `tools-test-unit` is
finished (SC-005).
