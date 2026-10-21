# Contract: `tools-deploy` bins (`publish`, `release`, `serve-cdn`)

Each bin is a thin wrapper over `src/cli.ts`, which parses the arguments (`node:util` `parseArgs`)
and turns any error into its one-line message on stderr with exit code 1.

## `publish` (run from a web project root; Nx target `publish`, not cached)

| Invocation | Result |
|---|---|
| `publish` | copy the CDN-served files of `dist/{projectRoot}/` (`*.js`, `mf-manifest.json`) to `<cdn>/<app-id>/<version>/` (app id = federation name with `_`→`-`, version = `package.json` version); fails if the folder exists |
| `publish --host` | as above for the host, plus write `<cdn>/capstone/index.html` from `page/index.html` with the host's version folder and registry URL filled in |

`<cdn>` defaults to `<workspace>/dist/cdn`; `--cdn <dir>` overrides; `--version <v>` overrides the
package version (test fixtures only, e.g. publishing two versions of one build). Messages: `publish: <path> already
exists; versions are immutable (bump package.json version)`, `publish: no build output at <path>; run
build first`, `publish: no host page at <path>` (`--host` without `page/index.html`; nothing is copied).

## `release` (makes versions live; never builds or uploads code)

| Invocation | Result |
|---|---|
| `release --registry <file>` | validate the registry document (federation-core `parseRegistry`), check every entry's location exists in `<cdn>` when it is local, and copy it to `<cdn>/registry.json` |

Same `--cdn` option. Messages: registry messages (contracts/registry.md), plus `release: entry '<id>'
points at <location>, which has not been published`. Publishing (artifacts) and releasing (what is
live) are separate commands so a publish can never change what users see.

## `serve-cdn` (local static CDN; dev and e2e)

`serve-cdn [--dir <cdn>] [--port <n>]` (default port 4300, bound to `127.0.0.1`): serves `<cdn>`;
`/capstone` and `/capstone/*` → the host page (no cache-control header); files with `access-control-allow-origin: *`; version folders `cache-control: public,
max-age=31536000, immutable`; `registry.json` `max-age=60`; 404 otherwise. Never run in the
foreground by agents (AGENTS §2).
