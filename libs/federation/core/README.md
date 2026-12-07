# federation-core

The runtime contract between the host and its micro-frontends, in one place (spec 007 FR-017). The
host and every micro-frontend import it; tools (e.g. `tools-deploy`'s `release`) use it to validate
registries.

- **Code:** Pure TypeScript, no framework code; `zod` is its only dependency.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/91eaced4-d5cf-41a4-8ed2-82947915ccb1)

```mermaid
flowchart LR
  doc[("registry document")] --> parseRegistry["parseRegistry<br/>(registry.ts)"]
  parseRegistry -->|"each entry"| parseConfig["parseConfig: optional config<br/>(registry.ts)"]
  parseRegistry -->|"the document's sign-in option"| parseAuth["parseAuth: optional auth,<br/>{ kind, settings } shape only<br/>(registry.ts)"]
  parseAuth -->|"settings unread"| hostOption(["host-app sign-in option"])
  search["?mfe-override= and stored overrides"] --> parseOverrides["parseOverrides<br/>(overrides.ts)"]
  parseRegistry --> applyOverrides["applyOverrides<br/>(overrides.ts)"]
  parseOverrides --> applyOverrides
  applyOverrides -->|"location replaced, config kept"| resolve["resolve<br/>(resolve.ts)"]
  resolve -->|"entry, basePath, path"| host(["host-app"])
  host -->|"mount(container, MountProps)<br/>(contract.ts)"| mfe(["micro-frontend"])
```

---

## Exports

| Export | Purpose |
|---|---|
| `MicroFrontendModule`, `MountProps` | what a micro-frontend exposes as `./mount`, and what `mount` receives (`basePath`, `path`, `navigate`, `onError`, `config`, and the optional `onUnauthorized`) |
| `parseRegistry`, `Registry`, `RegistryEntry`, `RegistryAuth`, `isLocation` | validate a registry document, including each entry's optional `config` and the document's optional `auth`; errors name the entry or field and the problem |
| `resolve`, `SITE_ROOT`, `Resolution` | which entry owns a URL path under `/capstone` (or home / not found) |
| `parseOverrides`, `applyOverrides`, `OVERRIDE_PARAM`, `OVERRIDE_STORAGE_KEY` | developer overrides (`?mfe-override=<id>=<location>`) |

---

## Use in a micro-frontend

```ts
import type { MicroFrontendModule } from 'federation-core';

export const mount: MicroFrontendModule['mount'] = (container, { basePath, navigate, onError }) => { /* … */ };
export const unmount: MicroFrontendModule['unmount'] = (container) => { /* … */ };
```

A missing or mistyped `mount`, `unmount`, or prop use is a type error. Types only: a micro-frontend
needs no runtime code from this library.

`onUnauthorized` (spec 014, contracts/auth-and-api.md section 2) is optional: a micro-frontend calls it when one of
its API calls answers `401`, meaning the session ended, and the host signs out. A host with no sign-in passes none, so
a micro-frontend calls it as `props.onUnauthorized?.()`, on `props`, since it is declared as a method.

---

## Registry `config`

An entry may carry `config`: settings the host passes to that micro-frontend's `mount` as `props.config`, for
example an `apiUrl` (spec 011). The registry is public, so a value is never a secret.

- An object of text values, at most 20 keys; each key matches `[a-zA-Z][a-zA-Z0-9]*`.
- Anything else fails `parseRegistry` with an error naming the entry, e.g.
  `registry: entry 'chat': config.apiUrl must be text`.
- `MountProps.config` is an empty object when the entry has none.
- `applyOverrides` replaces only `location`, so an overridden entry keeps its `config`.

---

## Registry `auth`

The document may carry `auth`: which sign-in option the host uses, and that option's settings (spec 014). It is
public, like the rest of the registry: the demo's app client is a PKCE client with no secret.

- `kind`: a key of the host's sign-in table (`apps/web/ui/host/app/src/sign-in/options.ts`), matching `[a-z0-9-]+`.
- `settings`: optional; whatever that option needs. `parseRegistry` never reads it: each option checks its own (the
  `cognito` option's are in the [host-app README](../../../apps/web/ui/host/app/README.md#sign-in)).
- No other field is allowed. Anything else fails `parseRegistry` with
  `registry: auth must be { kind, settings }, kind matching [a-z0-9-]+`.
- With no `auth`, the host uses its default option, `none`, and shows the workspace without sign-in, as local runs
  do. `tools-deploy`'s `release-s3` fills it in on the demo deploy from the stack output `HostAuth`.

---

## Contracts

- Micro-frontend: [`specs/007-shell-registry/contracts/micro-frontend.md`](../../../specs/007-shell-registry/contracts/micro-frontend.md)
- Registry document and messages: [`specs/007-shell-registry/contracts/registry.md`](../../../specs/007-shell-registry/contracts/registry.md)
- Registry `config`: [`specs/012-agent-chat-mcp/contracts/federation-config.md`](../../../specs/012-agent-chat-mcp/contracts/federation-config.md)
  (built in spec 011; its `e2e-deploy` part releases `chat-e2e`'s registry fixture with its `config`)
- Registry `auth`: [`specs/014-demo-login/contracts/auth-and-api.md`](../../../specs/014-demo-login/contracts/auth-and-api.md)
  section 1

Unit tests sit next to each module (`src/*.unit.ts`): `pnpm nx run federation-core:unit`.

---

## Competencies

What this project does for items of the [competency register](../../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: the one above and the architecture overview in docs/competencies.md.

- **Decisions:** [ADR 0015](../../../docs/adrs/records/frontend-and-federation/0015-micro-frontend-contract.md) (the
  contract) · [ADR 0017](../../../docs/adrs/records/frontend-and-federation/0017-module-federation.md) (module
  federation)

### Implemented

- **[Micro-frontends with module federation, one contract](../../../docs/competencies.md#micro-frontends-with-module-federation-one-contract):**
  the `mount` contract, `parseRegistry` with each entry's `config`, the developer overrides and `resolve`. Diagram:
  the one above.
- **[Login as a predefined demo user (Amazon Cognito)](../../../docs/competencies.md#login-as-a-predefined-demo-user-amazon-cognito):**
  - the registry's sign-in option (`auth`: `{ kind, settings }`), shape checked by `parseRegistry`, settings left to
    the option (spec 014, #270), made generic in #310. Diagram: `parseAuth` above.
  - the `401` signal in the mount contract (`MountProps.onUnauthorized`) (spec 014, #308); the host signs out on it
    (#310). Diagram: `mount(container, MountProps)` above.

### Planned

- **Unit tests in `src/tests/`:** the unit tests move from next to each module into `src/tests/`, #12
  ([ADR 0029](../../../docs/adrs/records/testing-and-quality/0029-unit-tests-in-tests-folder.md)). Diagram: none.

---

## Terms

- **Override:** a developer-supplied URL replacing one micro-frontend's registry entry during local testing.
- **`onUnauthorized` signal:** the host callback a micro-frontend invokes on HTTP 401 so the host clears the expired
  session.

Shared repository terms are defined in the [glossary](../../../docs/glossary.md),
[micro-frontends architecture](../../../docs/architecture/micro-frontends.md#terms), and
[demo sign-in architecture](../../../docs/architecture/demo-sign-in.md#terms).
