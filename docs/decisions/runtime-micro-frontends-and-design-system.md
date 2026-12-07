# Run-time micro-frontends and a run-time design system

Why the web front end is a host that loads separately released micro-frontends at run time, with a design system chosen
at run time and checked against WCAG 2.2 AA. For architects and senior engineers. Each item's status is in the register:
[2. Frontend](../competencies.md#2-frontend) and [5. Cloud, CI and CD](../competencies.md#5-cloud-ci-and-cd).

---

## Problem

- **Independent release.** Releasing or rolling back one app must not rebuild the host or any other app; that is the
  reason for micro-frontends (ADR 0018).
- **Shared libraries.** Without sharing, every micro-frontend downloads its own React and router; sharing needs version
  negotiation and a fallback when versions do not match (ADR 0017).
- **One accessible look.** Every micro-frontend needs accessible, consistent UI without per-app styling or
  accessibility work, and two micro-frontends on one page must never restyle each other (ADR 0016).
- **More than one look.** Every micro-frontend on the page has to follow the visitor's choice of design system,
  including one built with an older copy of it, and each option has to pass WCAG 2.2 AA contrast in light and dark
  before it is offered (ADR 0092).

---

## Chosen architecture

- **Host and contract.** The host (`host-app`) is built once and renders one micro-frontend at a time in a dedicated
  container, through `mount(container, props)` and `unmount(container)`. A load failure, a contract violation or a
  load over 10 seconds shows an accessible error view with "Try again" (ADR 0019, `host-app` README; the contract:
  [ADR 0015](../adrs/records/frontend-and-federation/0015-micro-frontend-contract.md)).
- **Module Federation.** Web apps are built as Module Federation remotes. An app's peer dependencies, React among
  them, are singletons the host provides, downloaded once per page (ADR 0017).
- **Static registry.** The registry is a static JSON document, deployed separately from the host and fetched when the
  host starts. Each entry maps a path below `/capstone` to an app and the version folder to load. It is validated, and
  an error names the entry (ADR 0018).
- **Immutable releases.** `publish` copies a build to `<cdn>/<app-id>/<version>/` and never overwrites a version
  (ADR 0018). On the demo, `publish-s3` uploads to a private S3 bucket behind one CloudFront distribution, with
  `Cache-Control: public, max-age=31536000, immutable` (ADR 0062, `tools-deploy` README).
- **Release and rollback by pointer.** `release` (on the demo, `release-s3`) validates a registry and makes it live.
  Rolling back is releasing a registry that points at the previous version: nothing is rebuilt. `release-s3` saves
  the live registry and host page first; `--restore` puts them back if the smoke test fails (`tools-deploy` README).
- **Design system.** `design-system` builds on React Aria Components for behavior and keyboard support and adds only
  the visual layer; every visual value is a design token. Each copy of the library scopes its CSS to its own
  container, so two micro-frontends never restyle each other (ADR 0016).
- **Options chosen at run time.** Each design-system option is one token folder, registered by one import line. The
  host sets `data-ds-system` on `<html>`; each micro-frontend's design-system root follows it live, or uses its
  default when it does not know the option (ADR 0092).
- **WCAG 2.2 AA.** `tools-design-tokens` checks each option's contrast pairs in light and dark, and a pair below the
  minimum stops the build (ADR 0092). The components pass axe with 0 violations in both themes (`design-system` README).

---

## Rejected alternatives

- **Import maps, or no sharing:** import maps have no fallback for incompatible versions and need a separate pipeline
  for vendor modules; with no sharing, each app downloads its frameworks again
  ([ADR 0017](../adrs/records/frontend-and-federation/0017-module-federation.md)).
- **Versions baked into the host build, or mutable "latest" folders:** the first rebuilds the host on every release;
  the second gives no rollback and stale caches. Both were added to the record after the decision
  ([ADR 0018](../adrs/records/frontend-and-federation/0018-registry-and-immutable-releases.md)).
- **Shadow DOM isolation:** rejected in favor of a dedicated container plus each app scoping its own styles, which the
  design system already does ([ADR 0019](../adrs/records/frontend-and-federation/0019-host-react-tanstack-router.md)).
- **Static `[data-ds]` selectors:** shared across bundles, so one app could restyle another
  ([ADR 0016](../adrs/records/frontend-and-federation/0016-design-system.md)).
- **A new mount prop for the design-system choice:** it changes the micro-frontend contract, needs a remount on every
  change, and older micro-frontends would need a new build to read it
  ([ADR 0092](../adrs/records/frontend-and-federation/0092-design-system-options-chosen-at-run-time.md)).
- **Terrazzo's contrast rule as configured lint:** it checks only the default theme, where the option taken from a
  Figma Community template passes and its dark theme fails
  ([ADR 0092](../adrs/records/frontend-and-federation/0092-design-system-options-chosen-at-run-time.md)).

---

## Evidence and ADRs

- **Topic entry file:** [Frontend and Federation Decisions](../adrs/frontend-and-federation-000.md).
- [ADR 0017](../adrs/records/frontend-and-federation/0017-module-federation.md): Module Federation sharing.
- [ADR 0018](../adrs/records/frontend-and-federation/0018-registry-and-immutable-releases.md): registry and releases.
- [ADR 0019](../adrs/records/frontend-and-federation/0019-host-react-tanstack-router.md): host routing and isolation.
- [ADR 0016](../adrs/records/frontend-and-federation/0016-design-system.md) and
  [ADR 0092](../adrs/records/frontend-and-federation/0092-design-system-options-chosen-at-run-time.md): the design
  system and its options. [ADR 0062](../adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md): S3 and CloudFront.
- **Architecture:** [Micro-frontend architecture](../architecture/micro-frontends.md).
- **Projects:** [host-app](../../apps/web/ui/host/app/README.md),
  [federation-core](../../libs/federation/core/README.md), [design-system](../../libs/design-system/README.md),
  [tools-deploy](../../tools/deploy/README.md), [tools-design-tokens](../../tools/design-tokens/README.md).

---

Shared repository concepts are defined in the [glossary](../glossary.md) and federation details in
[Micro-frontends architecture](../architecture/micro-frontends.md#terms).
