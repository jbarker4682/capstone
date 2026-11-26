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
   `config` is the entry's registry `config`, or an empty object when it has none. When someone is signed in it also
   passes `onUnauthorized`, the host's sign-out (see [Sign-in](#sign-in)).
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

## Sign-in

The registry's `auth.kind` picks one sign-in option from the table in `src/sign-in/options.ts`, the host's only
module that names them (spec 014, contracts/auth-and-api.md section 2). With no `auth` the host uses `none`. Each
option implements the `SignIn` interface (`src/sign-in/sign-in.ts`) and checks its own `auth.settings`; a `kind` that
is not in the table shows the site error.

| Option | Settings | Does |
|---|---|---|
| `none` (default) | none | no sign-in: the workspace for everyone, as local and e2e runs |
| `cognito` | `domain` (the Cognito domain's origin), `clientId`, `redirectUri`, `logoutUri`; filled in from the demo stack's `HostAuth` by `release-s3` | Managed Login with PKCE; the chat service trades the code and keeps the token in an `HttpOnly` cookie |

`main.tsx` starts the session check once per page load, next to the registry. The option reports one of five
states, and the root view shows:

- `open` (no sign-in) and `signed-in`: the workspace. When signed in, the header shows `First Last (login) · Title`
  and Sign out, and `Slot` passes the sign-out to each micro-frontend as `onUnauthorized`.
- `leaving`: nothing. The option has already sent the browser to the sign-in page, so no host UI shows before
  sign-in.
- `signed-out`: the Sign-in prompt only, after a sign-in return that did not finish: "Sign-in did not finish", the
  error, and a Sign in button. No micro-frontend loads, not even its code.
- `unavailable`: a notice with Try again, which reloads the page; the session is kept.

The `cognito` option, step by step:
1. A return from Managed Login (`?code`, `?state` or `?error`): removes them from the address bar first
   (`history.replaceState`), then checks `state` against the one kept in `sessionStorage`. On a match it sends
   `POST /api/chat/session` with `{ code, codeVerifier, redirectUri }`, `credentials: 'same-origin'` and
   `x-amz-content-sha256`. Any failure shows the prompt with "Sign-in did not finish" and never signs out.
2. `GET /api/chat/me`: `200` is signed in, anything other than `401` unavailable. A `401` goes straight to step 3
   and reports `leaving`. The loop guard: after a sign-in return, a `401` shows the prompt instead, since Managed
   Login still has its own session and would send the browser straight back, forever.
3. Sign in (with no session, or the prompt's button): a new code verifier and `state` go into `sessionStorage`,
   then the browser goes to `{domain}/oauth2/authorize` (`scope=openid`, `S256` challenge).
4. Sign out (the button, or a micro-frontend's `401`): `DELETE /api/chat/session`, then `{domain}/logout`, so the
   next sign-in asks for the password again. A second call while one runs joins it, since React StrictMode can
   deliver one `401` twice. If the `DELETE` fails, it still leaves for `/logout`.

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/54ada535-7a4c-47e9-a754-7f562ff7ce3d/version/v0.1/edit)

```mermaid
---
title: "[Web - Host] Sign-in, session check and sign-out · spec-014"
---
sequenceDiagram
  autonumber
  participant U as Browser (host-app)
  participant O as cognito option (src/sign-in/cognito)
  participant ML as Cognito Managed Login
  participant C as chat service /api/chat
  U->>O: page load: session()
  alt return from Managed Login (?code, ?state or ?error)
    O->>U: history.replaceState removes code, state, error
    O->>O: state matches sessionStorage, else signed-out with an error
    O->>C: POST /session { code, codeVerifier, redirectUri }, x-amz-content-sha256
    C-->>O: 204 and the HttpOnly cookie, or 401/503 (signed-out with an error)
  end
  O->>C: GET /me (credentials same-origin)
  C-->>O: 200 person, 401, or 503
  alt 401 and the page load was not a return (no session)
    O->>ML: /oauth2/authorize with client_id, redirect_uri, scope openid, S256 challenge, state
    O-->>U: leaving (nothing shown)
  else
    O-->>U: signed-in (workspace and header), signed-out after a return (Sign-in prompt) or unavailable (Try again)
  end
  U->>O: Sign in on the prompt (after a failed return)
  O->>ML: /oauth2/authorize, as above
  U->>O: Sign out, or onUnauthorized from the chat page (repeat calls join the first)
  O->>C: DELETE /session
  O->>ML: /logout with client_id and logout_uri
```

## Design system and layout

The header has a "Design system" picker: the design system's `Select`, with one item per design-system option in the
design system's registry (`designSystems`), so the host names none of them (`src/views/design-system-picker.tsx`).
Picking one keeps it in `localStorage` under `capstone.design-system` (per browser, not per person) and sets the page
design-system attribute, `data-ds-system` on `<html>`, which every micro-frontend's root follows without a remount.
`main.tsx` applies the stored choice before the first render (`src/design-system-choice.ts`), so the page never shows
the default first; a stored value that names no option gives the default. The failed sign-in prompt and the sign-in
unavailable notice stay on the default design system (`DesignSystemRoot system`), since they show before sign-in. How
the choice reaches every micro-frontend, and why it is an attribute and not a mount setting:
[Design-system choice](../../../../../docs/architecture/micro-frontends.md#design-system-choice)
([ADR 0092](../../../../../docs/adr/0092-design-system-options-chosen-at-run-time.md)).

The app shell (`src/views/frame.tsx`), inside `DesignSystemRoot page` (it fills the viewport and removes the body's
margin):

- a header row: the site name, the picker, the signed-in person and Sign out;
- the design system's `NavList` "Micro-frontends", one link per registry entry, the current one marked, each click
  routed in the page with no reload;
- `main` beside it, which wraps the content in the design system's `Page` (a centred, maximum-width container with
  padding at the sides).

The header and the navigation wrap onto new lines on a narrow screen (WCAG 1.4.10, reflow).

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
  the host imports, as a singleton at its package version; the sign-in selection and its default, `none`, and the
  `cognito` option's settings, PKCE, return, session check and sign-out, against fake page dependencies).
- Functional (real Chromium): `pnpm nx run host-app:functional` (the header's identity and Sign out, the Sign-in
  prompt, the unavailable notice, each with an axe check, and `Slot` passing `onUnauthorized` only when given; the
  navigation's links, current entry and in-page routing; the design-system picker; and the two sign-in failure
  screens staying on the default design system when the page chose another).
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
  - Login as a predefined demo user (Amazon Cognito), the host's part: sign-in options picked by the registry
    (`none`, `cognito`), Managed Login with PKCE, the session check gating the workspace, the header's identity and
    Sign out, and sign-out on a micro-frontend's `401`: Built, spec 014 Phase 4 (#310), on the spec branch; the first
    live sign-in follows the spec's merge and deploy. Diagram: [Sign-in](#sign-in) above. Row: the same name in
    [8. Security](../../../../../docs/competencies.md#8-security).
  - Design-system picker and app shell: the header's picker over the design system's options, the stored choice
    applied before the first render, the sign-in failure screens pinned to the default, and the header, navigation
    and `Page` layout: Built, #309 (spec 014), on its issue branch until the PR merges
    ([ADR 0092](../../../../../docs/adr/0092-design-system-options-chosen-at-run-time.md)). Diagram: the
    [design-system choice flow](../../../../../docs/architecture/micro-frontends.md#design-system-choice). Row:
    "Design-system options with a run-time picker and build-time contrast checks" in
    [2. Frontend](../../../../../docs/competencies.md#2-frontend).
- Planned:
  - Web Vitals spans seen in CloudWatch Transaction Search: 12-1, after the merge deploys spec 012 Phase 7. Diagram:
    the browser-to-SQL trace. Row: "Core Web Vitals: field data through OTel, lab data from Lighthouse CI in the PR
    gate" in [9. Performance and cost](../../../../../docs/competencies.md#9-performance-and-cost).
  - Login as a predefined demo user, end to end: the browser e2e suite against a local token stub (spec 014 T018,
    Phase 6) and the live check (T021): 12-1, #122. Diagram: [Sign-in](#sign-in) above. Row: the same name in
    [8. Security](../../../../../docs/competencies.md#8-security).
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
- **Host sign-in option, Sign-in prompt, sign-in return, redirect loop guard, Managed Login, PKCE, code verifier, code challenge, `state`, session cookie
  (`HttpOnly`), `x-amz-content-sha256`, `HostAuth`:** see [docs/glossary.md](../../../../../docs/glossary.md).
- **Design-system option, page design-system attribute, reflow (WCAG 1.4.10), client-side navigation:** see
  [docs/glossary.md](../../../../../docs/glossary.md).
- **`localStorage`:** the browser's per-site storage that lasts across visits, unlike `sessionStorage`, which lasts
  for one tab.
- **`DesignSystemRoot`, `Page`, `NavList`, `Select`:** the design system's root component, page container, navigation
  list and select field; see the [design-system README](../../../../../libs/design-system/README.md).
- **React StrictMode:** React's development check that runs each effect twice, so one `401` can reach the host
  twice.
- **CSP (Content Security Policy):** a response header telling the browser which sources a page may load code from.
- **CWV (Core Web Vitals), span, peer dependency:** see [docs/glossary.md](../../../../../docs/glossary.md).
- **ADR (architecture decision record), Lighthouse CI, Transaction Search (CloudWatch's trace search):** see
  [docs/glossary.md](../../../../../docs/glossary.md).
- **Web Vitals event, `session.id`, relay, `keepalive`:** see the
  [web-shared-telemetry README](../../../../../libs/web/shared/telemetry/README.md#terms).
