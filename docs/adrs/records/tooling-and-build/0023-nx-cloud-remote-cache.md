# 0023. Nx Cloud remote cache

- Status: Accepted; amended by [0065](../cloud-and-delivery/0065-github-actions-ci-and-cd.md) (who reads and who writes the cache in CI)
- Date: 2026-10-19
- Source: 9790dd4 (PR #1); `nx.json` `nxCloudId`

## Terms

- **Nx Cloud remote cache, CI, PR gate, Deploy workflow, GitHub Environment:** see the [glossary](../../../glossary.md).
- **Cache hit:** a task result reused from an earlier run instead of running the task again.
- **Read-only / read-write token:** Nx Cloud access tokens; a read-only one may reuse cached results but never adds
  any.

## Context

Task results computed on one machine (or later in CI) should be reusable elsewhere.

## Decision

The workspace is connected to Nx Cloud for remote caching. Verification for the definition of done
still runs with `--skip-nx-cache`, so evidence comes from fresh runs; cache hits are valid evidence only
when testing cache behavior itself.

## Consequences

- CI (#18) can reuse cached results and later distribute tasks.
- 2026-11-13, spec 013 ([0065](../cloud-and-delivery/0065-github-actions-ci-and-cd.md)): the PR gate (`ci.yml`) uses the read-only token,
  so a branch can never put results into the shared cache; only the deploy workflow, in the `demo` GitHub
  Environment on `main`, has the read-write token. A run can turn Nx Cloud off (`skip_nx_cloud`), and `.nx/cache` is
  never stored with `actions/cache`.

## Alternatives considered

Not recorded at the time; the usual options and why they do not fit:

- Local cache only: no sharing between machines or CI.
