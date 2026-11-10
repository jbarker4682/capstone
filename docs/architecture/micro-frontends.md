# Micro-frontend architecture

The site at `/capstone` is a **host** that loads independently built and released **micro-frontends**
at runtime. Specified in [spec 007](../../specs/007-shell-registry/spec.md).

## Pieces

| Piece | Where | Role |
|---|---|---|
| Host | `apps/web/ui/host/app` | page, navigation, routing, loading, mounting, error views |
| Micro-frontend | `apps/web/ui/<name>/app` | a federated remote exposing `./mount` |
| Contract | `libs/federation/core` | `MicroFrontendModule`, `MountProps`, registry schema, `resolve`, overrides |
| Registry | `registry.json` on the CDN | which apps exist, the path each owns, and the version folder to load |
| CDN | `<cdn>/<app-id>/<version>/` | immutable build output; locally `serve-cdn` |
| Build / deploy | `tools-build`, `tools-deploy` | `build web`; `publish`, `release` |

## Request flow

```mermaid
sequenceDiagram
  participant U as Browser
  participant C as CDN
  participant H as host-app
  participant M as micro-frontend
  U->>C: GET /capstone/chat/...
  C-->>U: host page (any /capstone path)
  U->>C: host main.js
  H->>C: GET /registry.json
  H->>H: validate (federation-core), apply overrides, resolve path → entry
  H->>C: GET <location>mf-manifest.json, then ./mount chunks
  H->>M: mount(container, { basePath, path, navigate, onError, config })
  Note over H,M: moving within basePath keeps it mounted
  H->>M: unmount(container) when the user leaves
```

## Contract

A micro-frontend exposes `./mount` with `mount(container, props)` and `unmount(container)`:

- render only inside `container`; add styles at render time and remove them all on `unmount`;
- use `props.basePath` as its router base and `props.navigate` for links that leave it;
- report fatal errors through `props.onError`;
- read its public settings from `props.config`, the registry entry's string configuration map (`{}` when the entry
  has none).

Shared libraries are the app's `peerDependencies` (React, React DOM, TanStack Router), provided once by
the host as singletons; everything else is bundled per app. Full contract:
[contracts/micro-frontend.md](../../specs/007-shell-registry/contracts/micro-frontend.md).

## Registry

```json
{
  "version": 1,
  "entries": [
    {
      "id": "design-system-sample",
      "name": "Design system sample",
      "path": "/capstone/design-system",
      "location": "/design-system-sample-app/0.0.1/"
    }
  ]
}
```

An entry may also carry an optional `config`, a `Record<string, string>` map of public settings (never secrets),
for example `"config": { "apiUrl": "/api/chat" }`; the host passes it to `mount` as `props.config`, `{}` when
omitted.

Validation rejects duplicate ids, overlapping or out-of-site paths, locations not ending in `/`, and
unknown or missing fields, naming the entry and the problem
([contracts/registry.md](../../specs/007-shell-registry/contracts/registry.md)). `release` also
refuses entries that point at unpublished versions.

## Versioning, release, and rollback

- `publish` writes `<cdn>/<app-id>/<version>/` (version from `package.json`) and never overwrites it.
- `release` makes a registry live. Releasing a new version is changing one `location`; rolling back is
  pointing it at the previous folder. Nothing is rebuilt.
- Version folders are cached for a year (immutable); `registry.json` for 60 seconds.

## Developer overrides

`?mfe-override=<id>=<location>` loads one entry from another location (e.g. an unreleased version) on
the running site. Overrides last for the browser tab until "Clear" in the banner that lists them, so
an override is never mistaken for the live version.

## Failure containment

| Failure | Result |
|---|---|
| bundle unreachable, wrong module shape, `mount` throws, `onError`, load over 10 s | error view naming the app, with "Try again"; the rest of the site keeps working |
| registry unreachable or invalid | site error with "Reload" |
| `unmount` throws | logged; leaving the app is never blocked |
| path no entry owns | not found page; nothing is loaded |

## Decisions

Why Module Federation, the registry shape, the CDN layout, and the findings made while building it:
[research.md](../../specs/007-shell-registry/research.md).
