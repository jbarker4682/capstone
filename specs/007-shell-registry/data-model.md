# Data Model: Shell and registry

## Registry document (`registry.json`)

```jsonc
{
  "version": 1,
  "shared": { "react": "19.3.1", "react-dom": "19.3.1" },        // provided by the shell (informational, validated against entries)
  "entries": [
    {
      "id": "design-system-sample",        // [a-z0-9-]+, unique
      "name": "Design system sample",      // non-empty display name
      "path": "/capstone/design-system",   // under /capstone, no trailing slash, unique, no prefix overlap
      "location": "https://cdn.example/design-system-sample/0.0.1/",  // absolute or root-relative URL ending in "/"; federation manifest = location + "mf-manifest.json"
      "description": "Optional text"
    }
  ]
}
```

Validation (unit-tested, message names the entry): `version` is 1; ids `[a-z0-9-]+` and unique;
`path` matches `^/capstone(/[a-z0-9-]+)+$` and no path is a prefix of another (segment-wise);
`location` is a valid URL ending in `/`; `name` non-empty; unknown fields rejected.

## Path resolution

`resolve(registry, pathname)` → `home` (`/capstone` or `/capstone/`), `{ entry, basePath, path }` when
`pathname === entry.path` or starts with `entry.path + "/"` (trailing slash ignored, case-sensitive),
else `notFound`.

## Micro-frontend module (exposed as `./mount`)

```ts
interface MicroFrontendModule {
  mount(container: HTMLElement, props: MountProps): void;
  unmount(container: HTMLElement): void;
}
interface MountProps {
  basePath: string;              // e.g. "/capstone/chat"
  path: string;                  // current full path at mount time
  navigate(to: string): void;    // shell navigation (leaving the micro-frontend, or within it)
  onError(error: unknown): void; // report a fatal error; the shell shows its error view
}
```

## Override

`?mfe-override=<id>=<location>` (repeatable) → stored in `sessionStorage` (`mfe-overrides`), applied
to matching entries at registry load, shown as a banner with "Clear"; location validated as above.

## Shell view state

| State | Shown | Next |
|---|---|---|
| `registry-loading` | site loading status | `home` / `loading` / `notFound` / `site-error` |
| `site-error` | registry unreachable or invalid (alert) | reload |
| `home` | list of entries (links) | `loading` |
| `loading(entry)` | announced loading status | `mounted` / `error` (after failure or 10 s) |
| `mounted(entry)` | micro-frontend in the container | `loading(other)` / `home` / `notFound` / `error` (onError, unmount throws) |
| `error(entry, reason)` | alert naming entry + reason, "Try again" | `loading(entry)` (retry) or navigation |
| `notFound` | not-found view with link home | any |

Rules: one cached module promise per entry (dropped on failure); only the entry id drives
mount/unmount; superseded loads never mount; container cleaned exactly once.

## Published layout (`dist/cdn/` locally; a CDN in production)

```
<cdn>/
├── registry.json                         # per environment
├── capstone/index.html                   # shell page (served for every /capstone/* path)
├── shell/<version>/main.js, chunks/…     # shell build
└── <app-id>/<version>/main.js, remoteEntry.js, mf-manifest.json, chunks/…
```

A version folder is never overwritten (publish fails if it exists).
