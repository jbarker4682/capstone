# federation-core

The runtime contract between the host and its micro-frontends, in one place (spec 007 FR-017). The
host and every micro-frontend import it; tools (e.g. `tools-deploy`'s `release`) use it to validate
registries. Pure TypeScript, no framework code; `zod` is its only dependency.

## Exports

| Export | Purpose |
|---|---|
| `MicroFrontendModule`, `MountProps` | what a micro-frontend exposes as `./mount`, and what `mount` receives (`basePath`, `path`, `navigate`, `onError`) |
| `parseRegistry`, `Registry`, `RegistryEntry`, `isLocation` | validate a registry document; errors name the entry and the problem |
| `resolve`, `SITE_ROOT`, `Resolution` | which entry owns a URL path under `/capstone` (or home / not found) |
| `parseOverrides`, `applyOverrides`, `OVERRIDE_PARAM`, `OVERRIDE_STORAGE_KEY` | developer overrides (`?mfe-override=<id>=<location>`) |

## Use in a micro-frontend

```ts
import type { MicroFrontendModule } from 'federation-core';

export const mount: MicroFrontendModule['mount'] = (container, { basePath, navigate, onError }) => { /* … */ };
export const unmount: MicroFrontendModule['unmount'] = (container) => { /* … */ };
```

A missing or mistyped `mount`, `unmount`, or prop use is a type error. Types only: a micro-frontend
needs no runtime code from this library.

## Contracts

- Micro-frontend: [`specs/007-shell-registry/contracts/micro-frontend.md`](../../../specs/007-shell-registry/contracts/micro-frontend.md)
- Registry document and messages: [`specs/007-shell-registry/contracts/registry.md`](../../../specs/007-shell-registry/contracts/registry.md)

Unit tests sit next to each module (`src/*.unit.ts`): `pnpm nx run federation-core:unit`.
