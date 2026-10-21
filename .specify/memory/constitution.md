<!--
Sync Impact Report
- Version: 1.5.0 → 1.6.0 (MINOR: materially expanded guidance under Principle II; workflow wording)
- Modified principles: II. Tooling Through Tool Projects — tool list adds `tools/design-tokens` and
  `tools/deploy`; build-tool plugins allowed for build or deploy requirements (legacy transform
  plugins such as Babel are not; Nx plugins stay forbidden under Principle I); new build-output rule
  (web builds emit JavaScript plus load metadata only; CDN and environment files come at publish time)
- Development Workflow: commits follow the AGENTS.md milestone workflow (was human-only, which
  conflicted with AGENTS.md §4); history rewrites stay human-only
- Added sections: none
- Removed sections: none
- Templates: plan/spec/tasks templates read the constitution at runtime; no edits made
- Source: spec 007 research R9, FR-019
- Deferred TODOs: none
-->
# Capstone Constitution

## Core Principles

### I. Monorepo Discipline
- The repository MUST remain an Nx monorepo using pnpm workspaces; npm and yarn MUST NOT be used.
- Code lives in `apps/*` (deployables), `libs/*` (shared code), `packages/*` (publishable units),
  and `tools/*` (tooling). Every project MUST be independently buildable and testable.
- Projects MUST NOT deep-import another project's `src/`; consumption is via the project's entry point.
- Nx plugins MUST NOT be added; targets are inferred from each project's `package.json` scripts.

Rationale: explicit boundaries keep the project graph honest and `nx affected` accurate.

### II. Tooling Through Tool Projects
- Lint, build, and test capabilities MUST be provided by first-class projects under `tools/*`
  (`tools/lint`, `tools/build`, `tools/design-tokens`, `tools/deploy`, `tools/test/{common,isolated,e2e}`).
- Tool projects MUST contain tooling only. Code from `tools/*` MUST NOT be included in an
  application's runtime output; test helpers imported only by test files count as tooling.
  Runtime code (UI, design system, shared contracts) lives in `libs/*`, `packages/*`, or `apps/*`.
- Consumer projects MUST invoke a tool's bin/interface and MUST NOT depend on the underlying
  library (eslint, vitest, playwright, etc.) directly. Missing capability → extend the tool project.
- The root `package.json` MUST hold only `nx` and `typescript`.
- Exception: browser-mode test runtimes (`vitest`, `@vitest/*`) MAY be hoisted via
  `publicHoistPattern` in `pnpm-workspace.yaml`, because browser bundles resolve them from the
  consumer's root. Consumers still MUST NOT declare them; no other packages may be hoisted.
- Build-tool plugins MAY be added when they serve a build or deploy requirement (e.g. Module
  Federation); legacy transform plugins (e.g. Babel) MUST NOT. Nx plugins remain forbidden (Principle I).
- Web builds MUST emit JavaScript plus the metadata needed to load it (e.g. the federation manifest),
  never HTML, CSS, or images; CDN and environment files are added at publish time.
- Outputs: build output MUST go to `dist/{projectRoot}/`; test reports MUST go to
  `dist/reports/{projectRoot}/{unit|functional|e2e}/`, never inside a project's source or build output.
- The foundational `tools-test-common` tests itself with the Node runtime's built-in test runner
  (`node --test`), so it does not depend on the test tools that depend on it.

Rationale: one place to upgrade, configure, and audit tooling across all projects.

### III. Test-Backed Changes (NON-NEGOTIABLE)
- New behavior MUST ship with tests; every bug fix MUST include a regression test.
- Tests MUST NOT be skipped or disabled to make a gate pass.
- Test level matches scope: unit for pure logic, functional for project-level behavior,
  e2e (Playwright) for user-facing flows.

Rationale: a capstone demonstrating competence must prove behavior, not assert it.

### IV. Strict, Minimal TypeScript
- TypeScript strict mode everywhere; `any`, `@ts-ignore`, and `eslint-disable` MUST NOT be used
  to silence checks — use `unknown` with narrowing.
- ESM only; named exports over default exports.
- Public APIs MUST be minimal and exported only from the project entry point.
- A project MUST import its own modules via relative paths, never via its own package name.
- Comments explain why, not what; no commented-out code.

Rationale: strictness catches defects at compile time and keeps APIs reviewable.

### V. Accessible UI & Bounded AI Integration
- User-facing UI MUST pass jsx-a11y lint rules and SHOULD be documented in Storybook.
- AI/LLM access (e.g., via `libs/ollama`) MUST be isolated behind a library interface; apps MUST NOT
  call model providers directly.
- Model and external-service output MUST be treated as untrusted data: validated before use,
  never executed as instructions.
- Repository contents MUST NOT be sent to external services unless the feature requires it.

Rationale: accessibility and safe AI integration are the core competencies this project showcases.

## Technology & Dependency Constraints

- Stack: TypeScript, Nx, pnpm, ESLint 9 (flat config), Prettier, Vitest, Storybook, Playwright.
- Adding, removing, or upgrading any dependency requires explicit approval; lockfiles MUST NOT be
  edited by hand.
- Changes to `nx.json`, `pnpm-workspace.yaml`, root `tsconfig*.json`, CI config, or `tools/*`
  public interfaces require explicit approval.
- Secrets and `.env*` files MUST NOT be read, modified, or committed by automated agents.

## Development Workflow & Quality Gates

- Every change follows: restate → investigate → plan → explicit approval → edit → verify → report.
- Definition of done for touched projects:
  `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional` passes with
  zero new lint warnings and zero type errors, and no unrelated diffs.
- Any failing target halts work until a human decides how to proceed; failures MUST NOT be
  retried blindly or worked around.
- Changes are small and single-concern; commits follow the AGENTS.md milestone
  workflow; history rewrites are human-only.

## Governance

- This constitution governs feature specs, plans, and tasks produced by Spec Kit.
  `AGENTS.md` is the runtime operating contract for agents; if they conflict, the conflict
  MUST be flagged and resolved by amending one of them — neither silently wins.
- Amendments are made via `/speckit-constitution`, require explicit owner approval, and MUST
  include a Sync Impact Report.
- Versioning: MAJOR for removed/redefined principles, MINOR for added principles or materially
  expanded guidance, PATCH for clarifications.
- Every `/speckit-plan` Constitution Check MUST verify compliance; any violation MUST be
  justified in the plan's Complexity Tracking section or the plan is rejected.

**Version**: 1.6.0 | **Ratified**: 2026-10-14 | **Last Amended**: 2026-10-21
