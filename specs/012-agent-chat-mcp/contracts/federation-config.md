# Contract: micro-frontend configuration through the registry

Uses the registry entry's optional `config` and `MountProps.config`, which `federation-core` has carried since spec 011 (`libs/federation/core/src/registry.ts` 10, `contract.ts` 11-12); `T014` changed no code here: the chat app reads `config.apiUrl`, and each e2e project's registry fixture carries it. Existing registries and micro-frontends are unaffected because `config` is optional.

## Terms

- **Registry (`registry.json`), micro-frontend, host app:** see [docs/glossary.md](../../../docs/glossary.md).
- **`MountProps`:** what the host passes a micro-frontend when it mounts it.
- **Registry fixture:** an e2e project's own `fixtures/registry.json`, the registry its test run releases.
- **Test CDN:** the local folder and server `tools-test-e2e` publishes the apps into for one e2e (end-to-end) run.

## Registry entry

```json
{
  "id": "chat",
  "name": "Chat",
  "path": "/capstone/chat",
  "location": "/chat-app/0.0.1/",
  "config": { "apiUrl": "/api/chat" }
}
```

- `config` is optional: an object of string values, at most 20 keys, keys matching `^[a-zA-Z][a-zA-Z0-9]*$`.
- Config values are public (never secrets).

## MountProps

```ts
interface MountProps {
  basePath: string;
  path: string;
  navigate(to: string): void;
  onError(error: unknown): void;
  /** The entry's `config` from the registry; `{}` when absent. */
  config: Readonly<Record<string, string>>;
}
```

`chat-app` reads `config.apiUrl` (a path starting with `/`, or an `http(s)` URL) and reports missing/invalid values through `onError`.

## e2e deploy (`T014`)

An entry's optional `config` lives in the e2e project's registry fixture (`fixtures/registry.json`, which `e2e.deploy.json` names), and `tools-test-e2e`'s `e2e-deploy` releases that file into the test CDN as it is.
