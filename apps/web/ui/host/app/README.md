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
5. The host provides React, React DOM, TanStack Router and
   [`web-shared-telemetry`](../../../../../libs/web/shared/telemetry/README.md) as shared singletons (`HOST_SHARED` in
   `loader.ts`, each at its installed version), so micro-frontends that declare them as peers never download their
   own copy. For telemetry that means one module for the page: the host's Web Vitals and the chat page's turn spans
   share one `session.id` and one relay.
6. Before anything mounts, `main.tsx` calls `startWebVitals(traceRelay('/api/chat/traces'))` once per page load (spec
   012 Phase 7 Q1). LCP, INP, CLS, FCP and TTFB each become a `browser.web_vital` span, posted to the chat service's
   relay with `fetch(..., { keepalive: true })`.

The host has no API of its own, so its Web Vitals depend on the chat service: they go to the fixed same-origin path
`/api/chat/traces`, and when that service is down or refuses them (`429`) they are dropped without showing anything.
The decision is recorded in [ADR 0079](../../../../../docs/adr/0079-browser-web-vitals-and-gen-ai-spans.md).

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/12477b8d-7bf0-4e96-ab83-ebecb76e0444/diagrams/c8ae8e47-ed27-42ee-a5bc-033908575691/version/v0.1/edit)

```mermaid
flowchart TD
  page["page/index.html<br/>(meta mfe-registry)"] --> startRegistry["startRegistry<br/>(main.tsx)"]
  boot["main.tsx at boot, once per page"] -->|"startWebVitals(traceRelay('/api/chat/traces'))"| tel["web-shared-telemetry"]
  tel -->|"browser.web_vital spans,<br/>POST, keepalive"| traces(["platform-chat-app<br/>/api/chat/traces"])
  startRegistry -->|"fetch, parseRegistry, applyOverrides"| loadRegistry["loadRegistry<br/>(registry.ts)"]
  loadRegistry -->|"registry promise"| router["createHostRouter<br/>(router.tsx)"]
  router -->|"resolve(registry, path)"| kind{"home, entry,<br/>or not found"}
  kind -->|"home / not found"| views["Home / NotFound<br/>(views/)"]
  kind -->|"entry"| load["Loader.load<br/>(loader.ts)"]
  load -->|"registerRemotes(location + mf-manifest.json),<br/>loadRemote ./mount, 10 s timeout"| runtime["@module-federation/runtime<br/>(createFederation: HOST_SHARED)"]
  tel -.->|"shared singleton, with React,<br/>React DOM, TanStack Router"| runtime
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

- Unit: `pnpm nx run host-app:unit` (registry loading, loader, and that `HOST_SHARED` shares the same telemetry module
  the host imports, as a singleton at its package version).
- End to end: `pnpm nx run host-e2e:e2e` (project `apps/web/ui/host/e2e`, with its own test micro-frontends).
  Its accessibility checks include WCAG 2.2 target size, so the header's links (site name and navigation) and the home page's list of micro-frontends are padded to 24px or more.

## Competencies

Rows in [docs/competencies.md](../../../../../docs/competencies.md); diagrams: "How it works" above, the
browser-to-SQL trace in the [web-shared-telemetry README](../../../../../libs/web/shared/telemetry/README.md#how-it-fits-together),
and the architecture overview in docs/competencies.md.

- Implemented:
  - Micro-frontends with module federation, one contract: Built. Diagram: "How it works" above. Row: the same name
    in [1. System design and architecture](../../../../../docs/competencies.md#1-system-design-and-architecture).
  - Immutable releases behind a registry pointer: Built. Diagram: "How it works" above (the registry). Row: the same
    name in [1. System design and architecture](../../../../../docs/competencies.md#1-system-design-and-architecture).
  - React host with TanStack Router, failure and loading states: Built. Diagram: "How it works" above. Row: the same
    name in [2. Frontend](../../../../../docs/competencies.md#2-frontend).
  - Health endpoint; host survives failing remotes: Built. Diagram: "How it works" above (`Loader.load`, `Slot`).
    Row: the same name in [6. Reliability (SRE)](../../../../../docs/competencies.md#6-reliability-sre).
  - Lighthouse CI lab gate (accessibility 1.0, layout shift) on the host and chat pages: Built. Diagram: the
    architecture overview in docs/competencies.md. Row: the same name in
    [9. Performance and cost](../../../../../docs/competencies.md#9-performance-and-cost).
  - Publish web host and remotes to CloudFront + S3, same-origin API routing: Built; two versions released and
    smoke-tested live in T030 (2026-11-13) ([ADR 0062](../../../../../docs/adr/0062-aws-demo-hosting.md)). Diagram:
    the architecture overview in docs/competencies.md. Row: the same name in
    [5. Cloud, CI and CD](../../../../../docs/competencies.md#5-cloud-ci-and-cd).
  - Core Web Vitals field data through OTel: recorded once per page load and relayed to `/api/chat/traces`: 12-1,
    spec 012 Phase 7 (#221), on the spec branch (the lab data is the Lighthouse CI gate above). Diagrams: "How it
    works" above and the browser-to-SQL trace. Row: "Core Web Vitals: field data through OTel, lab data from
    Lighthouse CI in the PR gate" in [9. Performance and cost](../../../../../docs/competencies.md#9-performance-and-cost).
  - `web-shared-telemetry` shared as a singleton with micro-frontends: 12-1, spec 012 Phase 7 (#221), on the spec
    branch. Diagram: "How it works" above (the dashed link). Row: "Core Web Vitals: field data through OTel, lab data
    from Lighthouse CI in the PR gate" in [9. Performance and cost](../../../../../docs/competencies.md#9-performance-and-cost).
  - The browser telemetry decision, the host's dependence on the chat service's relay included:
    [ADR 0079](../../../../../docs/adr/0079-browser-web-vitals-and-gen-ai-spans.md) (spec 012 T035). Diagram: "How it
    works" above. Row: "Decisions recorded as ADRs" in
    [1. System design and architecture](../../../../../docs/competencies.md#1-system-design-and-architecture).
- Planned:
  - Web Vitals spans seen in CloudWatch Transaction Search: 12-1, after the merge deploys spec 012 Phase 7. Diagram:
    the browser-to-SQL trace. Row: "Core Web Vitals: field data through OTel, lab data from Lighthouse CI in the PR
    gate" in [9. Performance and cost](../../../../../docs/competencies.md#9-performance-and-cost).
  - Login as a predefined demo user (Amazon Cognito): 12-1, #122. Diagram: the architecture overview in
    docs/competencies.md. Row: the same name in [8. Security](../../../../../docs/competencies.md#8-security).
  - Content Security Policy: Later, #115. Diagram: the architecture overview in docs/competencies.md. Row: the same
    name in [2. Frontend](../../../../../docs/competencies.md#2-frontend).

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
- **CWV (Core Web Vitals), span, peer dependency:** see [docs/glossary.md](../../../../../docs/glossary.md).
- **ADR (architecture decision record), Lighthouse CI, Transaction Search (CloudWatch's trace search):** see
  [docs/glossary.md](../../../../../docs/glossary.md).
- **Web Vitals event, `session.id`, relay, `keepalive`:** see the
  [web-shared-telemetry README](../../../../../libs/web/shared/telemetry/README.md#terms).
