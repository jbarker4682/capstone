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
4. `Slot` calls `mount(container, { basePath, path, navigate, onError, config })` and `unmount` when leaving.
   Moving within an entry's paths keeps it mounted.
   `config` is the entry's registry `config`, or an empty object when it has none.
5. The host provides React, React DOM, and TanStack Router as shared singletons, so micro-frontends
   that declare them as peers never download their own copy.

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/12477b8d-7bf0-4e96-ab83-ebecb76e0444/diagrams/c8ae8e47-ed27-42ee-a5bc-033908575691/version/v0.1/edit)

```mermaid
flowchart TD
  page["page/index.html<br/>(meta mfe-registry)"] --> startRegistry["startRegistry<br/>(main.tsx)"]
  startRegistry -->|"fetch, parseRegistry, applyOverrides"| loadRegistry["loadRegistry<br/>(registry.ts)"]
  loadRegistry -->|"registry promise"| router["createHostRouter<br/>(router.tsx)"]
  router -->|"resolve(registry, path)"| kind{"home, entry,<br/>or not found"}
  kind -->|"home / not found"| views["Home / NotFound<br/>(views/)"]
  kind -->|"entry"| load["Loader.load<br/>(loader.ts)"]
  load -->|"registerRemotes(location + mf-manifest.json),<br/>loadRemote ./mount, 10 s timeout"| runtime["@module-federation/runtime"]
  load --> slot["Slot<br/>(slot.tsx)"]
  slot -->|"mount(container, props)<br/>props.config = entry config or empty"| mfe(["micro-frontend"])
```

Failures stay inside the main area: an unreachable bundle, a wrong module shape, a throwing `mount`,
or `onError` show an error view naming the app, with "Try again". A broken or missing registry shows
a site error. A throwing `unmount` is logged and never blocks leaving.

## Registry

`registry/local.json` lists the entries (`id`, `name`, `path`, `location`, optional `description` and `config`).
Making a version live is editing an entry's `location` and running `release`; see
[`tools/deploy/README.md`](../../../../../tools/deploy/README.md).

`config` holds text settings for one app, such as an API path, passed to its `mount` as `config`. The registry is
public, so it never holds a secret. Rules: [`libs/federation/core/README.md`](../../../../../libs/federation/core/README.md#registry-config).

## Developer overrides

`/capstone/<path>?mfe-override=<id>=<location>` (repeatable) loads one entry from another location,
e.g. an unreleased version. Overrides are kept for the browser tab (`sessionStorage`) until cleared;
a banner lists each one ("Override active: <id> → <location>") with a "Clear" button.
An override replaces only the `location`; the entry keeps its `config`.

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
  Its accessibility checks include WCAG 2.2 target size, so the header's links (site name and navigation) and the home page's list of micro-frontends are padded to 24px or more.

## Competencies

Rows in [docs/competencies.md](../../../../../docs/competencies.md); diagram: "How it works" above, and the
architecture overview in that file.

- Implemented:
  - Micro-frontends with module federation, one contract: Built.
  - Immutable releases behind a registry pointer: Built.
  - React host with TanStack Router, failure and loading states: Built.
  - Health endpoint; host survives failing remotes: Built.
  - Lighthouse CI lab gate (accessibility 1.0, layout shift) on the host and chat pages: Built.
  - Publish web host and remotes to CloudFront + S3, same-origin API routing: Built; two versions released and
    smoke-tested live in T030 (2026-11-13) ([ADR 0062](../../../../../docs/adr/0062-aws-demo-hosting.md)).
- Planned:
  - Core Web Vitals: field data through OTel, lab data from Lighthouse CI: 12-1, spec 013 and spec 012.
  - Login as a predefined demo user (Amazon Cognito): 12-1, #122.
  - Content Security Policy: Later, #115.

## Terms

- **Module Federation, micro-frontend, registry, host app:** see [docs/glossary.md](../../../../../docs/glossary.md).
- **TanStack Router:** the React routing library the host uses to map URLs to home, an entry, or not found.
- **Shared singleton:** a library the host loads once and hands to every micro-frontend, so none downloads its own copy.
- **Manifest (`mf-manifest.json`):** the file a Module Federation build writes, naming the modules it exposes.
- **Target size (WCAG 2.5.8):** see [docs/glossary.md](../../../../../docs/glossary.md).
- **OpenTelemetry (OTel), CloudFront, S3:** see [docs/glossary.md](../../../../../docs/glossary.md).
- **CDN (content delivery network):** servers that hold copies of static files near users; locally, `serve-cdn`
  plays that part.
- **Amazon Cognito:** AWS's managed login service.
- **CSP (Content Security Policy):** a response header telling the browser which sources a page may load code from.
