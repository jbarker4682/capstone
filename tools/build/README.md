# tools-build

Builds workspace **apps**: `web` micro-frontends and `node` processes (services, platform jobs).
Vite 8 (Rolldown + Oxc) through its JS API. Web builds use one plugin, `@module-federation/vite`, so a
host can load them at runtime (constitution Principle II allows build plugins that serve a build or
deploy requirement). The build only strips TypeScript; type errors
are caught by the `typecheck` target that `build` depends on. Libraries are never compiled; apps
bundle them from source.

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
});
```

Run through Nx: `pnpm nx run <app>:build` → `dist/{projectRoot}/` (cached, depends on `typecheck`).

## Failures

Exit 1 with one message (see `specs/005-finish-tools-build/contracts/build-cli.md`):
CSS imports, assets over the inline limit, undeclared packages, Node built-ins in web builds,
unresolved imports, two installed versions of one package (node), and config errors.
Usage and config errors leave the last good output in place; any later failure leaves no output folder.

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

## Samples and tests

`fixtures/` holds samples (not Nx projects): `web` (React, lazy `catalog` group), `service` (REST + MCP),
`platform` (stubbed model client), `sample-lib`, and a test `shell`. `pnpm nx run tools-build:e2e` builds
them with the real bin and tests the output in a browser shell, as deployed processes, and through
deliberately broken temporary copies (`fixtures/.tmp/`, removed automatically).
