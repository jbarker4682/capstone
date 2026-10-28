# 0024. Repository license: UNLICENSED

- Status: Accepted; partly superseded by [0027](0027-package-standards-and-license.md) (packages are MIT)
- Date: 2026-10-21
- Source: issue [#32](https://github.com/jbarker4682/capstone/issues/32), 1f5a8db

## Context

The repository is public for viewing, but was not meant to be reused.

## Decision

The root `LICENSE` reserves all rights (viewing only). The root `package.json`, every Nx project, and
the `create-tooling-project` template set `license: UNLICENSED`. `.github/CODEOWNERS` names the owner
as default owner of every path.

## Consequences

- Nothing in the repository may be published as a reusable package under this license. Spec 009
  revisits this for `packages/*`.

## Alternatives considered

None recorded in #32.
