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
  has none);
- render its page's one `h1`: the host shows each entry as a tab and adds no heading of its own (#325);
- set its own width: the host's `main` gives it the full width, and the design system's `Page` is the standard
  centred one;
- fill the height or grow (#325): the host's `main` gives the page the full height left under the header, as a flex
  column. A page that fills it sets `fill` on its `DesignSystemRoot` and scrolls its own areas (the chat page's
  history panel and answers); one that does not grows, and `main` scrolls under a header that stays put;
- set its own vertical padding: `main` has none, and the design system's `Page` pads every side.

The full-height rules apply on a window at least 40rem wide and 30rem tall (the design system's `fullHeight`). Below
that (a phone, or 400% zoom) the page's parts stack and the whole page scrolls, so nothing needs scrolling in two
directions (WCAG 1.4.10, reflow).

The `h1` and width rules replaced the host's own `h1` (the entry's name) and `Page` container around every entry
(#325). A rollback through the registry pointer to a page version built before that change shows the page without
an `h1` and edge to edge. A page version built before the padding rule shows with no space above and below it.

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

## Design-system choice

The page shows one design-system option at a time, ours (`capstone`) or the Figma Community template (`template`),
and every micro-frontend on it follows the same one
([ADR 0092](../adr/0092-design-system-options-chosen-at-run-time.md)).

- `tools-design-tokens` builds each option folder in `libs/design-system/tokens/<option>/`. It checks that each has
  light and dark, and checks the contrast pairs in `tokens/contrast.json` in both themes; a pair below WCAG 2.2 AA
  fails the build. `src/systems.ts` is the option registry, and our option is the default.
- The page design-system attribute, `data-ds-system` on `<html>`, carries the choice. The design system's picker
  (`DesignSystemPicker`, which a page shows) sets it and writes the choice to `localStorage` (`capstone.design-system`,
  per browser, not per person); the host's `main.tsx` applies the stored choice before the first render
  (`applyStoredDesignSystem`). Both live in the design-system library, so the host never names the page that shows
  the picker (#325).
- Every micro-frontend's `DesignSystemRoot` follows the attribute live, with no remount. When the attribute is
  missing or names an option the root does not know, the root uses its default.
- The failed sign-in prompt and the sign-in unavailable notice pin our default option (`DesignSystemRoot system`),
  since they show before sign-in.
- Why an attribute and not a new `MountProps` field: the federation contract stays as it is, a switch reaches every
  mounted app without a remount, and a micro-frontend built with an older design system falls back to its default.

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/7a45f902-1033-4e20-ac84-897a9e61afdc/version/v0.1/edit)

```mermaid
flowchart LR
  subgraph lib["design-system (libs/design-system)"]
    src1["tokens/capstone/*.tokens.json"] --> tool
    src2["tokens/template/*.tokens.json"] --> tool
    pairs["tokens/contrast.json"] --> tool
    tool["design-tokens (tools-design-tokens):<br/>per option: themes, contrast"] --> gen1["src/generated/systems/capstone.ts"]
    tool --> gen2["src/generated/systems/template.ts"]
    tool --> genv["src/generated/tokens.ts (vars, TokenId)"]
    gen1 --> reg["src/systems.ts (option registry)"]
    gen2 --> reg
    reg --> root["DesignSystemRoot"]
    reg --> picker["DesignSystemPicker (Select), shown by a page"]
  end
  picker --> store["localStorage capstone.design-system"]
  picker --> attr
  subgraph host["host (apps/web/ui/host/app)"]
    main["main.tsx: applyStoredDesignSystem"]
  end
  store --> main
  main --> attr["html data-ds-system"]
  attr --> root
  root --> mfe["each micro-frontend's root follows the attribute"]
  root --> pinned["failure screens: system pinned to the default"]
```

## Decisions

Why Module Federation, the registry shape, the CDN layout, and the findings made while building it:
[research.md](../../specs/007-shell-registry/research.md).

## Terms

- **Host, micro-frontend, Module Federation, registry:** see [docs/glossary.md](../glossary.md).
- **Design-system option, page design-system attribute, contrast pair, option registry:** see
  [docs/glossary.md](../glossary.md).
- **`DesignSystemRoot`:** the design system's root component; it applies the chosen option's tokens to everything
  inside it. Its `fill` setting makes a micro-frontend's root take the height the host gives it.
- **Full-height layout, reflow (WCAG 1.4.10):** see [docs/glossary.md](../glossary.md).
- **Flex column:** a CSS layout that stacks its children top to bottom and can give one of them the space left over.
  **rem:** a CSS length in multiples of the reader's root font size.
- **`MountProps`:** the settings the host passes to a micro-frontend's `mount` (see Contract above).
- **WCAG 2.2 AA:** the Web Content Accessibility Guidelines, version 2.2, level AA, the accessibility standard the
  site meets.
- **`localStorage`:** the browser's per-site storage that lasts across visits.
- **CDN (content delivery network):** servers that hold copies of static files near users; locally, `serve-cdn`
  plays that part.
