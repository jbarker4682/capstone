# tools-build

Builds workspace **apps** (`web` micro-frontends and `node` processes: services, platform jobs) and
publishable **packages** (`package`), and checks packages before release (`check-package`).

- **Bundler:** Vite 8 (Rolldown + Oxc) through its JS API.
- **One build plugin:** Web builds use one plugin, `@module-federation/vite`, so a host can load them at runtime
  (constitution Principle II allows build plugins that serve a build or deploy requirement).
- **Types:** The build only strips TypeScript; type errors are caught by the `typecheck` target that `build` depends
  on.
- **Libraries:** Libraries are never compiled; apps bundle them from source.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/bfa67eab-a2ca-4a91-a122-78ca8a810a5b)

```mermaid
flowchart LR
  buildBin["bin/build.js"] --> run["run (cli.ts)"]
  run --> parseAppType["parseAppType (config.ts)"]
  run --> resolveConfig["resolveConfig / validateConfig (config.ts)"]
  resolveConfig -.->|optional| buildConfig["project build.config.ts"]
  run -->|web| buildWeb["buildWeb (cli.ts)"]
  run -->|node| buildNode["buildNode (cli.ts)"]
  run -->|package| buildPackage["buildPackage (cli.ts)"]
  buildWeb --> federationOptions["federationOptions (federation.ts)"]
  buildWeb --> webOptions["webOptions (web.ts)"]
  buildWeb --> disallowedOutput["disallowedOutput (plugins/output.ts)"]
  buildNode --> nodeOptions["nodeOptions (node.ts)"]
  buildNode --> manifest["collectDependencies / createManifest (manifest.ts)"]
  buildNode --> nodeFiles["nodeFiles (node.ts): copy files"]
  buildPackage --> packageOptions["packageOptions (package.ts)"]
  buildPackage --> runExtractor["runExtractor (api-extractor.ts)"]
  webOptions --> deps["depsPlugin / classifyImport (plugins/deps.ts)"]
  nodeOptions --> deps
  packageOptions --> deps
  webOptions --> vite(["Vite build"])
  nodeOptions --> vite
  packageOptions --> vite
  checkBin["bin/check-package.js"] --> runCheckPackage["runCheckPackage (check-package.ts)"]
```

---

## Usage

```jsonc
// <app>/package.json
{
  "scripts": { "build": "build web" },          // or "build node"
  "devDependencies": { "tools-build": "workspace:*" }
}
```

```ts
// <app>/build.config.ts (optional)
import { defineBuildConfig } from 'tools-build';

export const config = defineBuildConfig({
  entry: 'src/main.tsx',             // default: src/main.tsx (web), src/main.ts (node)
  chunks: { catalog: ['src/catalog'] }, // web only: lazy group → chunks/catalog-<hash>.js
  assetInlineLimit: 8192,            // web only: larger assets fail the build
  federation: false,                 // web only: default true; false for a host, which is not a remote
  bundleDependencies: true,          // node only: bundle npm packages too, so main.js runs without an install
  external: ['pg-native'],           // node only: packages kept out of the bundle even so
  files: ['migrations'],             // node only: copied into the output beside main.js
  // entries: { main: 'src/main.ts', 'lambda-handler': 'src/lambda-handler.ts' }, // node only, instead of entry
});
```

A `files` entry can also be `{ from, to }`: `from` is any path, absolute or project-relative (for example a domain
library's migration folder), and `to` is where it lands inside the output, e.g.
`{ from: iamDomain.migrations, to: 'migrations/iam' }`.

A `to` outside the output folder fails the build. A `from` that does not exist fails the build naming it.
`bundleDependencies`, `external`, and `files` in a web or package build fail validation.

Run through Nx: `pnpm nx run <app>:build` → `dist/{projectRoot}/` (cached, depends on `typecheck`).

---

## Failures

Exit 1 with one message (see `specs/005-finish-tools-build/contracts/build-cli.md`):
CSS imports, assets over the inline limit, undeclared packages, Node built-ins in web builds,
unresolved imports, two installed versions of one package (node), and config errors.
Usage and config errors leave the last good output in place; any later failure leaves no output folder.

---

## Web: micro-frontend bundle

A federated remote (Module Federation): `main.js`, `remoteEntry.js`, `chunks/*.js`, `mf-manifest.json`,
plus the build diagnostics `mf-stats.json` and `.vite/manifest.json`. No HTML, CSS, maps, or asset files.
The output is location-independent (`publicPath: auto`): it works from whatever folder it is served.

- Federation name: the package name with characters outside `[a-zA-Z0-9_]` replaced by `_`.
- Exposes `./mount`: the build entry, which exports `mount(container, props)` and `unmount(container)`
  (types `MicroFrontendModule` and `MountProps` from `federation-core`).
- Shared libraries: the app's `peerDependencies` (e.g. React), as singletons that the host provides.
  Regular `dependencies` stay bundled in the app.
- `federation: false` builds a plain bundle (the host uses this).

**Build vs publish.** `build` only produces the folder above. Deciding what a CDN serves and where
(`<cdn>/<app-id>/<version>/`, only `*.js` and `mf-manifest.json`) is `publish`'s job in `tools-deploy`;
making a version live is `release`. See `tools/deploy/README.md`.

The shell-side contract (how a host loads, mounts, and unmounts a remote) is
`specs/007-shell-registry/contracts/micro-frontend.md`; it supersedes spec 005's for web apps.

Micro-frontend obligations:

- Render only inside `container`.
- Lazy groups load on first use, not at mount. A group's own files go to `chunks/<group>-<hash>.js`;
  modules only that group uses but that live elsewhere (e.g. library components) go to automatic chunks it
  imports, so one group can load several files. Libraries mark `"sideEffects": false` so their unused
  modules can leave the entry (see `libs/design-system/README.md`).
- Styles are added in code at runtime (from design tokens) on render, never at module evaluation.
- `unmount` empties the container and removes every style it added (entry and chunks);
  on a never-mounted container it is a no-op.
- Two micro-frontends (or two instances) never affect each other's styles: scope token variables to
  the container and reference-count shared styles per container.

Runtime helpers and types for this contract live in `libs/federation/core`, not here.

---

## Node: deployable output

Output: `main.js` (+ source maps, optional `chunks/`) and a `package.json` listing exactly the external
packages imported by the app and its workspace libraries, at their installed versions.

```bash
cp -r dist/<projectRoot> <target>
cd <target>
pnpm install --prod --ignore-workspace
node main.js
```

Running `dist/<projectRoot>/main.js` in place is not supported (packages are not installed there).
Configuration comes from the environment (e.g. `PORT`).

`bundleDependencies: true` changes this: npm packages are bundled into `main.js` too, except those in `external`.
The output `package.json` then lists only `external` packages that workspace source imports at their installed
version. A package reached only through another package (e.g. `pg-native` through `pg`) stays a lazy `require` in
the output and is not listed. When nothing is listed, `main.js` runs without an install.

`files` entries are copied beside `main.js` after the bundle and `package.json` are written, keeping their file modes
(an executable script stays executable).

`entries` builds several entry files from one project instead of `entry`, for example a job's CLI and its Lambda
handler: each `name: file` pair is written as `<name>.js`, and code they share goes to `chunks/`. Names match
`[a-z0-9-]+`; setting both `entry` and `entries` fails validation. The output `package.json` still names `main.js`
as `main`, so include a `main` entry when the output is also run with `node main.js`.

---

## Package: publishable output

`build package` runs from `packages/<name>` (its `build` script) and writes the package's own `dist/` (npm
convention; the package's `build` target declares `outputs: ["{projectRoot}/dist"]`):

- `index.js`: one ESM entry from `src/index.ts`, not minified, with a source map. The package's `runtime:*` tag sets
  the target: `node` (Node 22, `node:` built-ins external), `browser` (ES2022), `agnostic` (ES2022, Rolldown
  `platform: 'neutral'`). Every declared dependency and peer stays external.
- `index.d.ts`: the declarations `typecheck` emits to `.out-tsc`, rolled up by API Extractor (on the workspace's one
  TypeScript 6, `pnpm-workspace.yaml` overrides).

Fails naming the file or package for: a missing or ambiguous `runtime:*` tag; a missing `LICENSE` or `README.md`; an
undeclared import; an import of a workspace library or app (only other packages); a `node:` import in a `browser`
or `agnostic` package. Contract: `specs/009-workspace-generators/contracts/package-tooling.md`.

---

## `check-package`

A package's `package-check` script (after `build`, cached). Reports every problem, exit 1 if any:

1. publint on the packed package (warnings and errors);
2. manifest rules: `license` is `MIT`, `LICENSE` exists, `private` is not set;
3. type resolution with arethetypeswrong (`node10`, `node16` ESM, `bundler`; `node16` CommonJS is ignored, as
   packages are ESM-only), on the tarball `pnpm pack` writes: attw's own `--pack` runs `npm pack`, which ignores
   pnpm's `publishConfig` overrides
   ([ADR 0110](../../docs/adrs/records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md));
4. API report: API Extractor compares the API with `api/<name>.api.md`. A match leaves it untouched; locally a
   difference rewrites it with a notice (review and commit it); with `CI=true` a difference fails.

---

## Samples and tests

`fixtures/` holds samples (not Nx projects): `web` (React, lazy `catalog` group), `service` (REST + MCP),
`platform` (stubbed model client), `sample-lib`, and a test `shell`. `pnpm nx run tools-build:e2e` builds
them with the real bin and tests the output in a browser shell, as deployed processes, and through
deliberately broken temporary copies (`fixtures/.tmp/`, removed automatically).

---

## Competencies

What this project does for items of the [competency register](../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: the one above and the
[architecture overview](../../docs/competencies.md#architecture-overview-c4-container-level).

### Implemented

- **[Only apps are built; outputs in one place](../../docs/competencies.md#only-apps-are-built-outputs-in-one-place)**
  and **[Shared dependencies through federation; JavaScript-only output](../../docs/competencies.md#shared-dependencies-through-federation-javascript-only-output):**
  one build tool for web micro-frontends, node processes and packages (Vite 8 JS API, Module Federation).
- **Node output that runs without an install:** `bundleDependencies`, with copied files keeping their modes.
- **Several node entries from one project:** `entries`, e.g. a job's CLI and its Lambda handler (spec 013).
- **Package checks before release:** `check-package`.

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../docs/glossary.md).
