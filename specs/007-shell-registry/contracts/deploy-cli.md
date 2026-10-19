# Contract: `tools-deploy` bins

## `publish` (run from a web project root; Nx target `publish`, not cached)

| Invocation | Result |
|---|---|
| `publish` | copy `dist/{projectRoot}/` to `<cdn>/<app-id>/<version>/` (app id = federation name with `_`→`-`, version = `package.json` version); fails if the folder exists |
| `publish --shell` | as above for the shell, plus write `<cdn>/capstone/index.html` from `host/index.html` with the shell's version folder and registry URL filled in |
| `publish --registry <file>` | validate (micro-frontend `parseRegistry`) and copy to `<cdn>/registry.json` |

`<cdn>` defaults to `<workspace>/dist/cdn`; `--cdn <dir>` overrides; `--version <v>` overrides the
package version (test fixtures only, e.g. publishing two versions of one build). Messages: `publish: <path> already
exists; versions are immutable (bump package.json version)`, `publish: no build output at <path>; run
build first`, plus registry messages.

## `serve-cdn` (local static CDN; dev and e2e)

`serve-cdn [--dir <cdn>] [--port <n>]`: serves `<cdn>`; `/capstone` and `/capstone/*` → the shell
page; files with `access-control-allow-origin: *`; version folders `cache-control: public,
max-age=31536000, immutable`; `registry.json` `max-age=60`; 404 otherwise. Never run in the
foreground by agents (AGENTS §2).
