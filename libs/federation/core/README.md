# federation-core

The runtime contract between the host and its micro-frontends, in one place (spec 007 FR-017). The
host and every micro-frontend import it; tools (e.g. `tools-deploy`'s `release`) use it to validate
registries. Pure TypeScript, no framework code; `zod` is its only dependency.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/12477b8d-7bf0-4e96-ab83-ebecb76e0444/diagrams/91eaced4-d5cf-41a4-8ed2-82947915ccb1/version/v0.1/edit)

```mermaid
flowchart LR
  doc[("registry document")] --> parseRegistry["parseRegistry<br/>(registry.ts)"]
  parseRegistry -->|"each entry"| parseConfig["parseConfig: optional config<br/>(registry.ts)"]
  search["?mfe-override= and stored overrides"] --> parseOverrides["parseOverrides<br/>(overrides.ts)"]
  parseRegistry --> applyOverrides["applyOverrides<br/>(overrides.ts)"]
  parseOverrides --> applyOverrides
  applyOverrides -->|"location replaced, config kept"| resolve["resolve<br/>(resolve.ts)"]
  resolve -->|"entry, basePath, path"| host(["host-app"])
  host -->|"mount(container, MountProps)<br/>(contract.ts)"| mfe(["micro-frontend"])
```

## Exports

| Export | Purpose |
|---|---|
| `MicroFrontendModule`, `MountProps` | what a micro-frontend exposes as `./mount`, and what `mount` receives (`basePath`, `path`, `navigate`, `onError`, `config`) |
| `parseRegistry`, `Registry`, `RegistryEntry`, `isLocation` | validate a registry document, including each entry's optional `config`; errors name the entry and the problem |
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

## Registry `config`

An entry may carry `config`: settings the host passes to that micro-frontend's `mount` as `props.config`, for
example an `apiUrl` (spec 011). The registry is public, so a value is never a secret.

- An object of text values, at most 20 keys; each key matches `[a-zA-Z][a-zA-Z0-9]*`.
- Anything else fails `parseRegistry` with an error naming the entry, e.g.
  `registry: entry 'chat': config.apiUrl must be text`.
- `MountProps.config` is an empty object when the entry has none.
- `applyOverrides` replaces only `location`, so an overridden entry keeps its `config`.

## Contracts

- Micro-frontend: [`specs/007-shell-registry/contracts/micro-frontend.md`](../../../specs/007-shell-registry/contracts/micro-frontend.md)
- Registry document and messages: [`specs/007-shell-registry/contracts/registry.md`](../../../specs/007-shell-registry/contracts/registry.md)
- Registry `config`: [`specs/012-agent-chat-mcp/contracts/federation-config.md`](../../../specs/012-agent-chat-mcp/contracts/federation-config.md)
  (built in spec 011; its `e2e-deploy` part is not built yet)

Unit tests sit next to each module (`src/*.unit.ts`): `pnpm nx run federation-core:unit`.
