# 0019. Host on React and TanStack Router, isolated by container

- Status: Accepted
- Date: 2026-10-18
- Source: [spec 007](../../../../specs/007-shell-registry/spec.md) D4, Q2, FR-005 to FR-012

## Terms

- **Host (`host-app`), Micro-frontend, Registry, Design system:** see the [glossary](../../../glossary.md) (Host
  (`host-app`) is under Host app).
- **axe-core (axe), Micro-frontend contract, Shadow DOM, Spec (FR, SC, research R):** see the
  [ADR index](../../README.md#terms).
- **Remote, TanStack Router:** see the [Frontend and Federation terms](../../frontend-and-federation-000.md#terms).
- **Loader:** a function a route runs to fetch what it needs before its view is shown.
- **Intent-based preloading:** starting to load a route when the user shows they are about to go there, for example by
  hovering over its link.
- **Catch-all route:** a route that matches every path below a given prefix.

## Context

The host at `/capstone` decides which micro-frontend owns the current URL, loads it, mounts it, and
contains its failures, with accessible loading and error states.

## Decision

- The host (`host-app`) uses React and TanStack Router: typed routes, loaders for the registry and
  module loading, pending and error states, and intent-based preloading. One catch-all route per
  entry keeps an app mounted while the user moves within its paths.
- One micro-frontend at a time renders in a dedicated container in the main area. Isolation is the
  container plus each app scoping its own styles; no shadow roots.
- Load failures, contract violations, errors thrown by `mount` or `unmount`, `onError` reports, and
  loads over 10 seconds show an accessible error view with "Try again"; navigation keeps working.
- The host provides shared libraries but is not a remote itself.

## Consequences

- Host views use the design system and have zero axe violations, a title per view, and focus moved to
  the main area on view change.

## Alternatives considered

- Shadow DOM isolation: not chosen (spec 007 Q2). A dedicated container plus each app scoping its own
  styles, which the design system already does, was the chosen isolation; no further reason was
  recorded.
