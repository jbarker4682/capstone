# Architecture decision records

Each significant architecture or workflow decision in this repository is recorded here, with its
context, the alternatives considered, and its consequences ([0001](0001-record-architecture-decisions.md)).

## When to write one

Write an ADR when a spec or change makes or reverses a decision that shapes the repository: project
layout, tooling, build or test strategy, runtime architecture, dependencies policy, workflow, or
licensing. Copy [the template](0000-template.md), take the next number, and add a row below.

Records are not rewritten to change a decision. A new record supersedes the old one, and the old
one's status becomes `Superseded by NNNN`.

Records 0002 to 0024 were backfilled on 2026-10-23 from specs 001 to 008, the constitution, and the
commit history; each is dated when its decision was made. Where the source did not record the
alternatives, the record says so.

Statuses: `Proposed`, `Accepted`, `Superseded by NNNN`, `Deprecated`.

## Index

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions as ADRs | Accepted | 2026-10-23 |
| [0002](0002-nx-monorepo-on-pnpm.md) | Nx monorepo on pnpm workspaces | Accepted | 2026-10-14 |
| [0003](0003-no-nx-plugins.md) | No Nx plugins; targets come from package.json scripts | Accepted; refined by 0028 | 2026-10-14 |
| [0004](0004-tooling-through-tool-projects.md) | Tooling only through tool projects | Accepted | 2026-10-14 |
| [0005](0005-tools-hold-tooling-only.md) | Tool projects hold tooling only | Accepted | 2026-10-17 |
| [0006](0006-spec-driven-workflow.md) | Spec-driven workflow with an operating contract and approval gates | Accepted | 2026-10-14 |
| [0007](0007-one-version-per-dependency.md) | One version per dependency: pnpm catalog and overrides | Accepted | 2026-10-14 |
| [0008](0008-workspace-generators.md) | Workspace generators, and libraries consumed from source | Accepted | 2026-10-14 |
| [0009](0009-test-tools-by-execution-model.md) | Test tools split by execution model | Accepted | 2026-10-15 |
| [0010](0010-one-accessibility-engine.md) | One accessibility engine at every test level | Accepted | 2026-10-14 |
| [0011](0011-output-locations.md) | Build and test output locations | Accepted; partly superseded by 0027 | 2026-10-15 |
| [0012](0012-e2e-not-cached.md) | End-to-end results are not cached | Accepted | 2026-10-15 |
| [0013](0013-only-apps-are-built.md) | Only apps are built, with a transform-only Vite build | Accepted; partly superseded by 0027 | 2026-10-17 |
| [0014](0014-web-output-javascript-only.md) | Web builds emit JavaScript only; styles come from tokens in code | Accepted | 2026-10-17 |
| [0015](0015-micro-frontend-contract.md) | Micro-frontend contract: mount and unmount | Accepted | 2026-10-18 |
| [0016](0016-design-system.md) | Design system on React Aria Components and design tokens | Accepted | 2026-10-17 |
| [0017](0017-module-federation.md) | Module Federation for shared libraries; build plugins only for build or deploy needs | Accepted | 2026-10-18 |
| [0018](0018-registry-and-immutable-releases.md) | Static registry, immutable versioned publish, release by registry change | Accepted | 2026-10-18 |
| [0019](0019-host-react-tanstack-router.md) | Host on React and TanStack Router, isolated by container | Accepted | 2026-10-18 |
| [0020](0020-app-layout.md) | App layout: apps/web/ui/\<name\>/{app,e2e} | Accepted; extended by 0025 | 2026-10-20 |
| [0021](0021-milestone-workflow.md) | Milestone workflow: issues, branches, and pull requests | Accepted | 2026-10-23 |
| [0022](0022-cross-family-ai-review.md) | Cross-family AI review of plans and pull requests | Accepted; partly superseded by 0044 | 2026-10-21 |
| [0023](0023-nx-cloud-remote-cache.md) | Nx Cloud remote cache | Accepted | 2026-10-19 |
| [0024](0024-repository-license.md) | Repository license: UNLICENSED | Accepted; partly superseded by 0027 | 2026-10-21 |
| [0025](0025-project-layout.md) | Project layout: families, groups, layers, and app → page → features | Accepted | 2026-10-23 |
| [0026](0026-module-boundaries.md) | Module boundaries: tags, a rule table, and cycle checks in lint | Accepted | 2026-10-23 |
| [0027](0027-package-standards-and-license.md) | Package standards: built output, checks, dry-run release, and MIT | Accepted | 2026-10-23 |
| [0028](0028-nx-packages-as-tooling-libraries.md) | Nx packages as libraries inside tool projects | Accepted | 2026-10-26 |
| [0029](0029-unit-tests-in-tests-folder.md) | Unit tests in a tests folder next to the file they test | Accepted | 2026-10-26 |
| [0030](0030-runtime-tag-declares-environment.md) | The runtime tag declares where a project runs: browser, node, or agnostic | Accepted | 2026-10-26 |
| [0031](0031-postgresql.md) | PostgreSQL as the platform database | Accepted | 2026-10-27 |
| [0032](0032-data-access-and-migrations.md) | Data access through pg with our own interface; consumer-owned, forward-only SQL migrations | Accepted | 2026-10-28 |
| [0033](0033-test-database-testcontainers.md) | Functional-test database through Testcontainers in tools-test-isolated | Accepted | 2026-10-28 |
| [0044](0044-critique-covers-design-documents.md) | The plan critique covers a spec's design documents | Accepted | 2026-10-31 |
