# host-app

The site shell at `/capstone`. It loads the registry, shows home and navigation, and mounts the
micro-frontend that owns the current URL, loaded at runtime with Module Federation. It is built once;
micro-frontends are released without rebuilding it.

## How it works

1. The page (`page/index.html`, filled in by `publish --host`) names the registry URL in
   `<meta name="mfe-registry">`. The registry starts loading at page load and is validated with
   `federation-core`.
2. TanStack Router resolves the path to the entry that owns it (`resolve`), or home, or not found.
3. The loader registers the entry's `mf-manifest.json` with `@module-federation/runtime`, loads its
   `./mount` module (10 s timeout), and checks it has `mount` and `unmount`.
4. `Slot` calls `mount(container, { basePath, path, navigate, onError })` and `unmount` when leaving.
   Moving within an entry's paths keeps it mounted.
5. The host provides React, React DOM, and TanStack Router as shared singletons, so micro-frontends
   that declare them as peers never download their own copy.

Failures stay inside the main area: an unreachable bundle, a wrong module shape, a throwing `mount`,
or `onError` show an error view naming the app, with "Try again". A broken or missing registry shows
a site error. A throwing `unmount` is logged and never blocks leaving.

## Registry

`registry/local.json` lists the entries (`id`, `name`, `path`, `location`, optional `description`).
Making a version live is editing an entry's `location` and running `release`; see
[`tools/deploy/README.md`](../../../../../tools/deploy/README.md).

## Developer overrides

`/capstone/<path>?mfe-override=<id>=<location>` (repeatable) loads one entry from another location,
e.g. an unreleased version. Overrides are kept for the browser tab (`sessionStorage`) until cleared;
a banner lists each one ("Override active: <id> → <location>") with a "Clear" button.

## Run locally

```bash
pnpm nx run-many -t publish -p design-system-sample-app host-app   # builds first
pnpm nx run host-app:release                                      # registry/local.json → dist/cdn
pnpm exec serve-cdn                                               # from this folder; port 4300
```

Open `http://127.0.0.1:4300/capstone`. Versions are immutable: bump an app's `package.json` version
(or empty `dist/cdn`) before publishing it again.

## Tests

- Unit: `pnpm nx run host-app:unit` (registry loading, loader).
- End to end: `pnpm nx run host-e2e:e2e` (project `apps/web/ui/host/e2e`, with its own test micro-frontends).
