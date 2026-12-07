# 0030. The runtime tag declares where a project runs: browser, node, or agnostic

- Status: Accepted
- Date: 2026-10-26
- Source: owner decision during spec 009 Phase 4; spec 009 FR-015, data model "Family"

## Terms

- **Host (runtime):** see the [glossary](../../../glossary.md).
- **`federation-core`, `tools-lint`, axe-core (axe), Constitution, esbuild, Generator (Nx), Rolldown, Runtime tag
  (`runtime:*`), Spec (FR, SC, research R), typescript-eslint:** see the [ADR index](../../README.md#terms).
- **`build package`, Family:** see the [Workspace and Boundaries terms](../../workspace-and-boundaries-000.md#terms).
- **Globals, `shared-node-browser`:** names a host provides without an import, such as `URL`; the `globals` package
  lists them per host, with `shared-node-browser` for those both provide.
- **ECMAScript:** the standard that defines the JavaScript language itself, without any browser or Node API.
- **DOM:** Document Object Model, the browser's API for the elements of a page.
- **`no-restricted-globals`, `no-undef`:** two ESLint rules: `no-restricted-globals` refuses the global names it is
  given, `no-undef` reports names that are not defined.
- **`env` option:** the older setting in a project's `eslint.config.ts` (its lint configuration file) that chose
  `node` or `browser` globals.

## Context

Spec 009 gave each project a `runtime:*` tag for the boundary rules, while each `eslint.config.ts` separately
chose its globals with an `env` option (`node` or `browser`). The two said the same thing twice, in two
vocabularies, and code meant for both hosts was called `isomorphic`, which `tools-lint` had no setting for.
The one such library, `federation-core`, uses `URL` and `URLSearchParams`: web APIs, not ECMAScript, which
browsers and Node both provide.

## Decision

- The `runtime:*` tag in `package.json` is the single declaration of where a project runs:
  `runtime:browser`, `runtime:node`, or `runtime:agnostic`. Generators set it from the family (web → browser,
  platform → node, shared → agnostic).
- `agnostic` means ECMAScript plus the globals Node and browsers both provide: the `globals` package's
  `shared-node-browser` set (for example `URL`, `URLSearchParams`, `TextEncoder`). No DOM-only or Node-only API.
- `tools-lint` reads the tag and, in runtime source (`src/**` minus tests), refuses with
  `no-restricted-globals` every Node or browser global the runtime lacks (from the `globals` package's
  `browser`, `node`, and `shared-node-browser` sets). `no-undef` cannot do this: typescript-eslint turns it
  off for TypeScript, and every project's types include both Node and the DOM.
- `build package` takes its Rolldown platform from the tag (`agnostic` → `platform: 'neutral'`). The `env`
  lint option remains only for existing configs until #13 removes it.
- A file that runs in another host than its project's tag says is exempted in that project's
  `eslint.config.ts`, with the reason (today: `tools-test-isolated`'s axe helper, which runs in a test's DOM).

## Consequences

- One place to change a project's runtime; lint and build cannot disagree with the boundary rules.
- TypeScript has no lib for the shared set, so lint, not typecheck, enforces the runtimes.
- Before this record the per-config `env` option set globals that nothing checked in TypeScript files.
- A shared library may use the common web APIs it needs (as `federation-core` does) and nothing host-specific.

## Alternatives considered

- `isomorphic` / `universal`: informal terms for code meant to run in several hosts, without saying which APIs.
- `neutral`: Rolldown's and esbuild's name for a bundle target, not an API set; kept as the build platform.
- `ecma-429` / `mcw-api` (WinterTC Minimum Common Web API): precise but opaque, tied to a numbered edition, and
  Node is not measured against it; the shared set is what lint actually checks.
- `independent`: vague, and the constitution already uses "independently buildable".
- Pure ECMAScript only: would refuse `federation-core`'s `URL`.
- Keep the per-config `env` option: the duplication this record removes.
