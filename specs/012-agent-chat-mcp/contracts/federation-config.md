> **Draft carried from spec 011, 2026-10-30 (#90).** Unchanged from spec 011's contract; revised when spec 012 starts
> (research R14–R20 replace the answer plan with MCP tools and a presentation plan).

# Contract: micro-frontend configuration through the registry

Changes `federation-core`, `host-app`, and `tools-test-e2e`'s `e2e-deploy` ([research.md](../research.md) R6, R8).
The API itself is reached on the same origin through a gateway route ([tool-changes.md](./tool-changes.md),
`serve-cdn` routes).
Existing registries and micro-frontends are unaffected: the field is optional.

## Registry entry

```json
{ "id": "chat", "name": "Chat", "path": "/capstone/chat", "location": "/chat-app/0.0.1/",
  "config": { "apiUrl": "/api/chat" } }
```

- `config` is optional: an object of string values, at most 20 keys, keys matching `^[a-zA-Z][a-zA-Z0-9]*$`.
  Anything else fails registry validation with a message naming the entry.
- Config values are not secrets: the registry is public.

## MountProps

```ts
interface MountProps {
  basePath: string;
  path: string;
  navigate(to: string): void;
  onError(error: unknown): void;
  /** The entry's `config` from the registry; an empty object when it has none. */
  config: Readonly<Record<string, string>>;
}
```

The host passes the entry's `config`; an override (`mfe-override`) keeps the entry's config. The chat app reads
`config.apiUrl` (a path starting with `/`, or an `http(s)` URL) and reports a missing or invalid value through
`onError`.

## e2e deploy

`e2e.deploy.json` accepts an optional `config` per app, written to the test CDN's registry entry.
