# 0005. Tool projects hold tooling only

- Status: Accepted
- Date: 2026-10-17
- Source: constitution 1.5.0 (dbbc92b); [spec 005](../../../../specs/005-finish-tools-build/spec.md) FR-014;
  [spec 007](../../../../specs/007-shell-registry/spec.md) FR-017

## Terms

- **Tool project, Micro-frontend, Host, Design system, Registry:** see the [glossary](../../../glossary.md) (Tool
  project is under Tools project; Host is under Host app).
- **`federation-core`, `tools-build`, Constitution, Micro-frontend contract, Package, Runtime output, Spec (FR, SC,
  research R):** see the [ADR index](../../README.md#terms).

## Context

While designing the build tool, the micro-frontend contract and its helpers could have lived in
`tools-build`, which would have put tool code into applications' runtime output.

## Decision

Nothing from `tools/*` may end up in an application's runtime output. Test helpers imported only by
test files count as tooling. Runtime code (UI, the design system, contract types, registry
validation) lives in `libs/*`, `packages/*`, or `apps/*`; for example the host and micro-frontend
contract is the runtime library `federation-core` (`libs/federation/core`), not part of a tool.

## Consequences

- Tool upgrades never change shipped bytes except through the build itself.
- Code shared by a tool and an app (such as a contract) lives in a library both depend on.

## Alternatives considered

- Contract types and helpers inside `tools-build`: simpler at first, but ships tooling and couples
  every app's runtime to the build tool's releases.
