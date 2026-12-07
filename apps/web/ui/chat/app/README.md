# chat-app

The chat micro-frontend: the host loads it at `/capstone/chat` and calls its `mount`, which renders
[`chat-page`](../../../../../libs/web/pages/chat) inside `DesignSystemRoot fill`, so the page fills the area the host
gives it and its history panel and answers scroll on their own. The app holds no UI of its own, only the welcome's
three suggested questions, which name this app's data (the signed-in person's expenses) so the page never does.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/f8438494-509d-4086-a63f-ff61c34d1064)

```mermaid
flowchart LR
  host(["host-app<br/>registry entry: config.apiUrl"]) -->|"mount(container, props)"| mount["mount<br/>(src/main.tsx)"]
  mount --> check["apiUrlOf(props.config)"]
  check -->|"missing or invalid"| error["props.onError: the host shows its error view"]
  check -->|"a path or an http(s) URL:<br/>basePath, path, apiUrl, onUnauthorized, suggestions"| page["ChatPage<br/>(chat-page, in DesignSystemRoot fill)"]
  page -.->|"a chat API call answered 401:<br/>props.onUnauthorized, the host signs out"| host
  host -->|"unmount(container)"| unmount["unmount<br/>(src/main.tsx)"]
  host -.->|"shared singletons (peerDependencies):<br/>react, react-dom, web-shared-telemetry"| page
```

- `config.apiUrl` comes from the app's registry entry (`MountProps.config`, spec 012
  contracts/federation-config.md). A same-origin path (`/api/chat`) or an `http(s)` URL is accepted; a `//` path
  names another host and is refused like anything else, through `onError`, so nothing renders.
- Mounting an already mounted container renders it again in place.
- `ChatPage` gets `basePath`, `path` (`MountProps.path`, the address the host mounted it at) and `apiUrl`, so a link
  to `<basePath>/<conversation id>` opens that conversation (spec 012 FR-008).
- `ChatPage` also gets an `onUnauthorized` that calls the host's `MountProps.onUnauthorized` (spec 014 Phase 3, T010):
  when a chat API call answers `401`, the page calls it, and the host signs out. It is called on `props`, as the
  method `MountProps` declares; a host with no sign-in passes none, and nothing happens.
- [`web-shared-telemetry`](../../../../../libs/web/shared/telemetry/README.md) is a peer dependency (spec 012 Phase 7
  Q2), like React: `tools-build`'s `federationOptions` shares every peer as a singleton, and `host-app` provides it in
  `HOST_SHARED`. So the chat page's turn and action spans and the host's Web Vitals use one module, with one
  `session.id` and one relay. The package also lists it as a dev dependency, for type checks and unit tests. Whether
  the bundle takes the host's copy at run time shows only in a run through the host (`host-e2e`).

---

## Competencies

What this project does for items of the [competency register](../../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: the one above, the browser-to-SQL trace in the
[web-shared-telemetry README](../../../../../libs/web/shared/telemetry/README.md#how-it-fits-together), and the
architecture overview in docs/competencies.md.

- **Decisions:**
  [ADR 0018](../../../../../docs/adrs/records/frontend-and-federation/0018-registry-and-immutable-releases.md)
  (immutable releases behind a registry pointer) ·
  [ADR 0017](../../../../../docs/adrs/records/frontend-and-federation/0017-module-federation.md) (Module Federation
  for shared libraries)

### Implemented

- **[Publish host and remotes to CloudFront + S3, same-origin API routing](../../../../../docs/competencies.md#publish-host-and-remotes-to-cloudfront--s3-same-origin-api-routing):**
  the app published to CloudFront + S3 with same-origin API routing (spec 013). Diagram: the architecture overview.
- **[A2UI messages rendered in chat, streamed over SSE](../../../../../docs/competencies.md#a2ui-messages-rendered-in-chat-streamed-over-sse):**
  - the chat API address read from the registry entry's `config.apiUrl` (spec 012, #216). Diagram: the one above
    (`apiUrlOf`).
  - mounted through the host and driven end to end on the real stack (`chat-e2e`: mount, the registry's
    `config.apiUrl`, unmount, and every chat journey; spec 012, #246). Diagrams: the one above and `chat-e2e`'s
    [How the stack is built](../e2e/README.md#how-the-stack-is-built).
  - the same chat in the demo, through the published host and app (spec 012). Diagram: the architecture overview.
- **[Conversation history: reopen, refresh stale data, delete, row history](../../../../../docs/competencies.md#conversation-history-reopen-refresh-stale-data-delete-row-history):**
  the current path passed to the page, so a conversation opens from its URL (spec 012, #218). Diagram: the one above
  (`path`).
- **[Shared dependencies through federation; JavaScript-only output](../../../../../docs/competencies.md#shared-dependencies-through-federation-javascript-only-output)**
  and
  **[OpenTelemetry traces from browser to chat API to model and SQL](../../../../../docs/competencies.md#opentelemetry-traces-from-browser-to-chat-api-to-model-and-sql):**
  `web-shared-telemetry` taken from the host as a singleton peer, so the page's spans join the host's session (spec
  012, #221). Diagrams: the one above (the dashed link) and the browser-to-SQL trace.
- **[Login as a predefined demo user (Amazon Cognito)](../../../../../docs/competencies.md#login-as-a-predefined-demo-user-amazon-cognito):**
  - the host's `onUnauthorized` handed to the page, so a `401` reaches the host (spec 014, #308). Diagram: the one
    above (the dashed link back to the host).
  - with the host's sign-in, which signs out on the `401` signal (spec 014, #93). Diagram: the one above.
- **[Demo layout: workspace tabs, name menu, full-height chat, showcase](../../../../../docs/competencies.md#demo-layout-workspace-tabs-name-menu-full-height-chat-showcase):**
  the page filling the host's area (`DesignSystemRoot fill`) and the welcome's suggested questions (#325). Diagram:
  the one above (`suggestions`, `fill`).

### Planned

Nothing open for this project.

---

## Terms

- **`MountProps`:** the contract passed by the host to `mount` (base path, current path, navigation, error callback,
  registry `config`, and `onUnauthorized`).
- **`onUnauthorized` signal:** the host callback invoked when a chat API call returns HTTP 401 so the host clears the
  expired session.

Shared repository terms are defined in the [glossary](../../../../../docs/glossary.md), the
[chat-page README](../../../../../libs/web/pages/chat/README.md#terms), and the
[web-shared-telemetry README](../../../../../libs/web/shared/telemetry/README.md#terms).
