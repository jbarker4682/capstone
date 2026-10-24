# 0023. Nx Cloud remote cache

- Status: Accepted
- Date: 2026-10-19
- Source: 9790dd4 (PR #1); `nx.json` `nxCloudId`

## Context

Task results computed on one machine (or later in CI) should be reusable elsewhere.

## Decision

The workspace is connected to Nx Cloud for remote caching. Verification for the definition of done
still runs with `--skip-nx-cache`, so evidence comes from fresh runs; cache hits are valid evidence only
when testing cache behavior itself.

## Consequences

- CI (#18) can reuse cached results and later distribute tasks.

## Alternatives considered

Not recorded at the time; the usual options and why they do not fit:

- Local cache only: no sharing between machines or CI.
