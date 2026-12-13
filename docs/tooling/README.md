# Tooling projects

An overview of the tooling projects under `tools/*`, for a developer who adds or changes a project: what each
tool does, the bins it offers, and where its README is. The READMEs hold the detail.

---

## How projects use a tool

Every lint, build, test, design-token, and deploy capability lives in a project under `tools/*`.

- **Bins, not libraries.** Projects call a tool's **bin** from their `package.json` scripts and list the tool as a
  `devDependency`; they never depend on `eslint`, `vite`, `vitest`, or `playwright` directly.
- **Extend the tool.** Missing capability → extend the tool, not the consumer.
- **Types too.** Tools also re-export the types consumers need (e.g. Playwright's `Page`), so consumers never import
  the underlying library for types. Third-party ambient declarations required by external consumers are exposed
  through a single `./vendors.d.ts` export path (`types/vendors.d.ts`) in each tool's `package.json` and linked from
  root `tsconfig.base.ide.json` as needed, so tools can evolve vendor declarations without changing root references.

Why: one place to upgrade, configure, and audit tooling; every project builds and tests the same way;
Nx targets stay plain scripts (no Nx plugins). Tool code is tooling only and never ships in an app's
runtime output (constitution Principle II).

```jsonc
// a typical web app's package.json
{
  "scripts": {
    "lint": "eslint .",
    "typecheck": "tsc -p tsconfig.lib.json --pretty false && eslint-typed",
    "build": "build web",
    "publish": "publish"
  },
  "devDependencies": { "tools-lint": "workspace:*", "tools-build": "workspace:*", "tools-deploy": "workspace:*" }
}
```

---

## tools-lint

Bin `eslint`; one ESLint 10 flat config (`@eslint/js`, `typescript-eslint`, `eslint-plugin-jsx-a11y`,
loaded through `jiti` so configs are TypeScript). Each project has a one-line `eslint.config.ts` that
uses the shared config. Zero warnings is part of the definition of done; `eslint-disable` is not
allowed. On top of the code rules:

- **Boundary rules** ([ADR 0026](../adrs/records/workspace-and-boundaries/0026-module-boundaries.md)): every project has one `scope:*`, `type:*`, and
  `runtime:*` tag; a rule table (`tools-lint/boundaries`) becomes `@nx/enforce-module-boundaries` constraints, so an
  import fails unless its type, scope, and runtime all allow it. Scope constraints come from the project graph.
  Runtime source may never import a tool; configs and tests may.

  Rules: [`contracts/boundary-rules.md`](../../specs/009-workspace-generators/contracts/boundary-rules.md).
- **Cycles**: between projects (the Nx rule) and between files inside a project (`import-x/no-cycle`).
- **Runtime globals** ([ADR 0030](../adrs/records/workspace-and-boundaries/0030-runtime-tag-declares-environment.md)): in runtime source, every
  Node or browser global the project's `runtime:*` tag lacks is refused (`no-restricted-globals`).
- **Type-aware rules**: bin `eslint-typed`, run inside each project's `typecheck` target, runs typescript-eslint's
  type-aware rules only ([ADR 0080](../adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md)).
- **Dead code**: the `knip` target (`pnpm nx run tools-lint:knip`) reports files, exports, types and dependencies
  nothing reaches. knip has no bin here.

See [`tools/lint/README.md`](../../tools/lint/README.md).

---

## tools-build

Vite 8 (Rolldown + Oxc). See [`tools/build/README.md`](../../tools/build/README.md). Bins:

- `build web`: a Module Federation remote: JavaScript plus `mf-manifest.json`.
- `build node`: deployable `main.js` plus a generated `package.json`.
- `build package`: a package's own `dist/`: ESM `index.js` for its runtime tag and declarations rolled up by API
  Extractor.
- `check-package`: checks a built package: publint, manifest rules (MIT, `LICENSE`, not private), type resolution
  (arethetypeswrong), and the API report `api/<name>.api.md`.

---

## tools-design-tokens

Bin `design-tokens`: DTCG token files → a typed TypeScript module of scoped CSS custom properties with
light and dark themes (Terrazzo). See [`tools/design-tokens/README.md`](../../tools/design-tokens/README.md).

---

## tools-deploy

Six bins. See [`tools/deploy/README.md`](../../tools/deploy/README.md).

- `publish`: copies a build into an immutable `<cdn>/<app-id>/<version>/`.
- `release`: validates a registry and makes it live.
- `serve-cdn`: a local CDN.
- `publish-package --dry-run`: packs a package and prints its files and manifest; a package's `nx-release-publish`.
- `publish-s3`: uploads builds to the demo's S3 bucket under `<app-id>/<version>-<suffix>/`.
- `release-s3`: makes a registry (and the host page) live through CloudFront, with a snapshot to roll back to.

It also re-exports `@nx/js`'s version actions for `nx release`.

---

## tools-test-common

Shared helpers for the test tools (no bin). See [`tools/test/common/README.md`](../../tools/test/common/README.md).

- `./a11y`: axe result formatting and the `toHaveNoViolations` matcher.
- `./browser`: checks Playwright's browser is installed, with a clear message.
- `./reports`: report folders under `dist/reports/{projectRoot}/…`, the e2e test CDN folder `cdnDir()`, CI
  detection.

It tests itself with `node --test` so it does not depend on the tools built on it. Target `install-browsers`
installs Chromium.

---

## tools-test-isolated

Bin `vitest`. Two levels:

- **unit**: `src/**/*.unit.ts` (new tests in a `tests/` folder next to the file they test,
  [ADR 0029](../adrs/records/testing-and-quality/0029-unit-tests-in-tests-folder.md)), Node by default, jsdom by opt-in (`environment: 'dom'`).
- **functional**: `tests/functional/**`, Vitest browser mode in real Chromium (Playwright provider),
  with React rendering helpers (`./react`).

Exports ready-made configs (`./unit`, `./functional`), test globals types, and tsconfigs, so a
project's `vitest.config.ts` is one line. See [`tools/test/isolated/README.md`](../../tools/test/isolated/README.md).

---

## tools-test-e2e

See [`tools/test/e2e/README.md`](../../tools/test/e2e/README.md). Bins:

- `playwright`: the Playwright Test CLI.
- `serve-static`: a minimal static server for app fixtures.
- `e2e-fixtures`: builds the test micro-frontends in an e2e project's `fixtures/`.
- `e2e-deploy`: publishes the apps in `e2e.deploy.json` and the host to the project's test CDN and releases its
  registry.
- `e2e-lhci`: fills the test CDN like `e2e-deploy`, serves it, and runs Lighthouse CI against it.
- `with-postgres`: runs a command against a throwaway PostgreSQL, started through Testcontainers.
- `fake-ollama`: answers Ollama chat requests from a file.

Exports `createE2EConfig` (`./config`: either a `webServer` the project starts, or `cdn` to serve its test CDN;
browsers, report folders, CI retries) and, from `.`, Playwright's `test`/`expect`, `checkA11y` (axe), and the
Playwright types consumers need.

---

## tools-workspace-generators

Nx generators for every kind of project, in the layout of [ADR 0025](../adrs/records/workspace-and-boundaries/0025-project-layout.md):
`create-web-app` (app, page, optional e2e, host registry entry), `create-platform-app` (Node service, optional
e2e), `create-library` (family, group, layer), `create-package` (publishable MIT package), and
`create-tooling-project`. Options and output: [`tools/workspace/generators/README.md`](../../tools/workspace/generators/README.md).

---

## tools-schema

Bins `schema sync` and `schema add-sql`: keep a domain library's migrations, `migrations/tables.json`, and `erd.md`
in step with its schema. The domain library adds them as scripts, which Nx turns into targets (`schema-sync`). See
[`tools/schema/README.md`](../../tools/schema/README.md).

---

## tools-observability

Test tools for logging and tracing (no bin): capture the spans the code under test made, hand it an in-memory
exporter, and read back JSON log lines. Libraries and apps take it as a `devDependency`; none of its code ships in an
app. See [`tools/observability/README.md`](../../tools/observability/README.md).

---

## tools-infra

Repo infrastructure: the AWS CDK app for the demo (two stacks), the commands the deploy needs, a check that AWS
access works, the CI base, and tests that keep the pre-commit hook and the GitHub workflows safe. Bins `aws-check`,
`invoke-migrate`, `provision-demo-users`, `verify-guardrails`, `ci-base`, `verified-pr`, `stack-policy`, `bootstrap`
and `check-env`. See [`tools/infra/README.md`](../../tools/infra/README.md).

---

## tools-review

Bin `review`: the review checks for the milestone workflow: the critique of a spec's plan by Grok, Gemini and a blind
Claude, and Greptile's review of a pull request. It also runs design consults. The skills call the bin; nothing
imports it. See [`tools/review/README.md`](../../tools/review/README.md).

---

## tools-login

Bin `login-check`: the login check. Before a command that needs an account runs, it checks that the account is signed
in, and refuses the command with the fix when it is not. The owner runs it by hand; both agents run it from an agent
hook before every shell call. See [`tools/login/README.md`](../../tools/login/README.md).

---

## tools-secrets

Reads tooling keys from the developer's Bitwarden project with `bws`, inside the tool's own process, and seeds the
developer's local project once (bin `seed-local-secrets`). No key is read from a file or from an environment variable
holding the key itself. See [`tools/secrets/README.md`](../../tools/secrets/README.md) and
[developer credentials](developer-credentials.md).

---

## tools-dev

Bin `dev-stack`: decides what a local `pnpm dev:up` still has to publish. It hashes each app's build output, names a
dev version from that hash, and writes a gitignored copy of the host registry that points at those versions. See
[`tools/dev/README.md`](../../tools/dev/README.md).

---

## Package release

`pnpm nx release --dry-run --yes` is the one release command ([ADR 0027](../adrs/records/workspace-and-boundaries/0027-package-standards-and-license.md)):
for `packages/*` it prints the next version from conventional commits, the changelog entry, and each package's
`publish-package --dry-run` output (after `package-check`). It changes no file, creates no tag, and contacts no
registry; real publishing comes with release versioning (#184).

---

## Browsing the docs locally (optional)

The docs need no extra tool: every file is plain GitHub Markdown and reads in a browser or an editor. A developer who
wants a graph view on their own machine can use Obsidian:

- **Open a folder as a vault.** Open the repository folder, or the `graphify-out/` folder, as an Obsidian vault.
- **Settings stay local.** Obsidian keeps its settings in `.obsidian/`, which is in `.gitignore`, so they are never
  committed. `graphify-out/` is ignored too.
- **Links stay standard.** The docs keep relative Markdown links, which GitHub renders. Obsidian's own link form, a
  page name inside double square brackets, is never written here: GitHub would show it as raw text.
- **No docs site yet.** A generated documentation site is deferred to Backlog.

---

## Terms

- **API report (`api/<name>.api.md`):** the committed public-API listing generated by API Extractor for publishable
  packages under `packages/`.

Shared repository concepts are defined in the [glossary](../glossary.md).
