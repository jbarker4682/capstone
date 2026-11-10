# tools-deploy

Publishes built web apps to a CDN folder and makes versions live, and dry-runs package publishing for
`nx release`. Four bins, used by app, e2e, and package projects; no build happens here (that is `tools-build`).

| Bin | Does | Never does |
|---|---|---|
| `publish` | copies a build into `<cdn>/<app-id>/<version>/` | overwrite an existing version |
| `release` | validates a registry document and copies it to `<cdn>/registry.json` | build or upload code |
| `serve-cdn` | serves a CDN folder locally (dev and e2e) | run anywhere but `127.0.0.1` |
| `publish-package` | `--dry-run`: packs a package and prints its files and manifest | run `pnpm publish`, contact a registry, or read credentials |

Publishing (artifacts) and releasing (what users see) are separate commands, so a publish can never
change the live site. Rolling back is releasing a registry that points at the previous version.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/621f6f0c-5f3c-4c49-ad2a-10a22603c5f8/diagrams/acb7cbe5-e4dc-4207-b62f-2a07ad88fd95/version/v0.1/edit)

```mermaid
flowchart LR
  build(["dist/(projectRoot)/ from tools-build"]) --> publish["publish (publish.ts)"]
  publish -->|"*.js + mf-manifest.json"| version[("(cdn)/(app-id)/(version)/")]
  publish -->|"--host: renderHostPage"| page[("(cdn)/capstone/index.html")]
  registryFile["registry file (--registry)"] --> release["release (release.ts)"]
  release -->|"parseRegistry (federation-core)<br/>+ local locations published?"| version
  release --> live[("(cdn)/registry.json")]
  serve["serve-cdn: createCdnServer (serve.ts)"] --> version
  serve --> page
  serve --> live
  serve -->|"--route (parseRoutes, forwardTo)"| api(["routed server, prefix removed"])
  browser([browser]) --> serve
```

## Usage

```jsonc
// <app>/package.json
{
  "scripts": {
    "publish": "publish",                          // host: "publish --host"
    "release": "release --registry registry/local.json"
  },
  "devDependencies": { "tools-deploy": "workspace:*" }
}
```

`pnpm nx run <app>:publish` (not cached; depends on `build`), then `pnpm nx run host-app:release`,
then `serve-cdn` and open `http://127.0.0.1:4300/capstone`.

## `publish [--cdn <dir>] [--version <v>] [--host]`

- Copies only what a browser fetches from `dist/{projectRoot}/`: `*.js` and `mf-manifest.json`.
- App id: the package name with characters outside `[a-zA-Z0-9-]` replaced by `-` (`host-app`); version: `package.json` `version` (`--version` is for test fixtures that
  publish one build twice).
- `--host` also writes `<cdn>/capstone/index.html` from the project's `page/index.html`, filling in
  the host bundle's version folder and the registry URL (`/registry.json`).
- `<cdn>` defaults to `<workspace>/dist/cdn`.

## `release --registry <file> [--cdn <dir>]`

Validates the document with `federation-core`'s `parseRegistry` and refuses entries whose local
`location` has not been published, then writes `<cdn>/registry.json`.

## `serve-cdn [--dir <cdn>] [--port <n>] [--route <prefix>=<url>]...`

Default port 4300. `/capstone` and `/capstone/*` serve the host page; every file is sent with
`access-control-allow-origin: *`; version folders are cached as immutable for a year,
`registry.json` for 60 seconds. Agents never run it in the foreground (AGENTS.md §2).

`--route` stands in for the environment's gateway, so a micro-frontend reaches its API on the page's own origin
(spec 011 research R6). A path equal to `<prefix>` or under `<prefix>/` is forwarded to `<url>` without the prefix
(`/api/chat/turns` → `<url>/turns`), keeping the method, query, headers (including `x-request-id`), and body;
`Host` names the target and connection-only headers are dropped. Routes are matched before files, longest prefix
first. An unreachable target, or one silent for 150 s, answers `502 {"error":"bad_gateway"}`. A prefix must start
with `/`, must not be `/capstone` or under it, and must not repeat; an invalid `--route` stops the server at start.

## `publish-package --dry-run`

A package's `nx-release-publish` script, which `pnpm nx release --dry-run --yes` runs after the package's
`package-check`. `pnpm pack` into a temporary folder (pnpm replaces `workspace:` ranges, as on publish), prints the
tarball's file list and `package.json`, and deletes the tarball. Without `--dry-run` it refuses: real publishing
is not enabled until #18.

`src/release/version-actions.cjs` re-exports `@nx/js`'s version actions for `nx.json`
`release.version.versionActions` (CommonJS on purpose: spec 009 research R12).

## Errors

One line on stderr, exit code 1. Messages and full behavior:
[`specs/007-shell-registry/contracts/deploy-cli.md`](../../specs/007-shell-registry/contracts/deploy-cli.md).
