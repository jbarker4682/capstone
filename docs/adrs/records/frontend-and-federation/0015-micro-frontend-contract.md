# 0015. Micro-frontend contract: mount and unmount

- Status: Accepted
- Date: 2026-10-18
- Source: [spec 005](../../../../specs/005-finish-tools-build/spec.md) FR-006, FR-014;
  [spec 007](../../../../specs/007-shell-registry/spec.md) D3, FR-017

## Terms

- **Micro-frontend, Host:** see the [glossary](../../../glossary.md) (Host is under Host app).
- **`federation-core`, Micro-frontend contract, Spec (FR, SC, research R):** see the
  [ADR index](../../README.md#terms).
- **`mount`, `unmount`:** the two functions a micro-frontend exposes: `mount` starts it inside a container, `unmount`
  stops it and removes its elements and styles.
- **Mount props:** the values the host passes to `mount`: the base path, the current path, `navigate(to)` for links
  that leave the app, and `onError(error)` to report a fatal error.
- **Container:** the page element the host gives a micro-frontend to render in; the app owns everything inside it.
- **Inner routing:** a micro-frontend's own handling of the URLs below its base path.

## Context

The host and independently built micro-frontends need one framework-neutral agreement on how an app
starts, stops, and talks back.

## Decision

A micro-frontend exposes `mount(container, props)` and `unmount(container)`. Mount props are the base
path, the current path, `navigate(to)` for links that leave the app, and `onError(error)` to report a
fatal error. The app owns everything inside its container and its own inner routing below its base
path; `unmount` leaves no elements or styles behind. The contract types live once in the runtime
library `federation-core` and are used by the host and every app, so a mismatch is a type error.

## Consequences

- Apps can use any framework internally; the host only calls the contract.
- Contract changes are versioned changes to `federation-core`.

## Alternatives considered

None recorded. The contract follows from spec 005's decision that the host picks the entry and gives
it a container element, and spec 007 D3 added the props.
