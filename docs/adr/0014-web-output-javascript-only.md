# 0014. Web builds emit JavaScript only; styles come from tokens in code

- Status: Accepted
- Date: 2026-10-17
- Source: [spec 005](../../specs/005-finish-tools-build/spec.md) FR-006, FR-007;
  [spec 007](../../specs/007-shell-registry/spec.md) clarifications; constitution Principle II (1.6.0)

## Context

Micro-frontends are loaded at runtime into a page they do not own. CSS files, HTML, and static assets
would need their own loading and cleanup and would leak between apps.

## Decision

- A web build emits JavaScript plus the metadata needed to load it (the federation manifest), never
  HTML, CSS, or images. Small assets are inlined; an asset over the limit fails the build and must be
  hosted externally.
- There are no `.css` files in source or output. Styles are defined in code from design tokens, added
  to the page when a component renders, scoped to the micro-frontend's container, and removed on
  unmount.
- Output is location-independent: identical files work from any folder or CDN path.
- Files a CDN or environment needs (page HTML, headers, registry entries) are added at publish time,
  never by the build.

## Consequences

- A `.css` import fails the build with guidance.
- The design system owns the style lifecycle ([0016](0016-design-system.md)).

## Alternatives considered

- CSS files with a style plugin: rejected in spec 005 clarifications, which keep the build
  transform-only with no style plugin.
- Shadow DOM for isolation: not chosen, see [0019](0019-host-react-tanstack-router.md).
