# Data Model: Finish tools-build

## App type

| Value | Selected by | Output |
|---|---|---|
| `web` | `"build": "build web"` | Micro-frontend bundle |
| `node` | `"build": "build node"` | Node build output |

Missing or unknown → usage error `usage: build <web|node>`, exit 1.

## Build config (`build.config.ts`, optional)

`export const config = defineBuildConfig({ … })` (named export).

| Field | Type | Default | Rules |
|---|---|---|---|
| `entry` | `string` (project-relative) | `src/main.tsx` (web), `src/main.ts` (node) | file MUST exist |
| `chunks` | `Record<string, string[]>` (group name → project-relative folders/files) | `{}` | `web` only; names `[a-z0-9-]+`, unique; each group emits `chunks/<name>-<hash>.js` |
| `assetInlineLimit` | `number` (bytes) | `8192` | `web` only; larger assets fail the build |

Unknown fields or `chunks`/`assetInlineLimit` on a `node` build → config error naming the field.

## Micro-frontend bundle (`dist/{projectRoot}/`)

| File | Content |
|---|---|
| `main.js` | ES module; exports `mount`, `unmount` (+ internal short-named exports used by chunks) |
| `chunks/<group>-<hash>.js` | one per named group or other dynamic import |

Invariant: every file ends in `.js`; no `.css`, `.html`, `.map`, or asset files.

## Node build output (`dist/{projectRoot}/`)

| File | Content |
|---|---|
| `main.js` | ES module entry; workspace libraries bundled from source; packages and `node:` built-ins imported |
| `main.js.map` (+ chunk maps) | separate source maps |
| `chunks/*.js` | only if the app uses dynamic imports |
| `package.json` | `{ name, version, private: true, type: "module", main: "main.js", dependencies: { <pkg>: <exact installed version> } }` |

Rules: `dependencies` lists exactly the external packages imported by bundled code (app and its
workspace libraries); no `workspace:` entries; no built-ins; two different installed versions of one
package → build error naming both owners.

## Build run (state)

`start → parse type → load + validate config → delete dist/{projectRoot} → bundle (guards) → [node: write manifest] → done`;
usage/config error → exit 1 with message, existing output left untouched; any later error → exit 1
with message, output folder left absent.

## Dependency classification (per bare import from a non-`node_modules` file)

| Condition (owner = nearest `package.json` of the importing file) | Result |
|---|---|
| `node:` / built-in | `node`: external; `web`: error |
| not in owner's `dependencies` (and not the owner itself) | error naming package, file, owner |
| declared `workspace:*` (or `link:`) | bundled from source |
| declared otherwise | `web`: bundled; `node`: external + manifest entry |
