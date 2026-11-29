# chat-app

The chat micro-frontend: the host loads it at `/capstone/chat` and calls its `mount`, which renders
[`chat-page`](../../../../libs/web/pages/chat) inside `DesignSystemRoot fill`, so the page fills the area the host
gives it and its history panel and answers scroll on their own. The app holds no UI of its own, only the welcome's
three suggested questions, which name this app's data (the signed-in person's expenses) so the page never does.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/12477b8d-7bf0-4e96-ab83-ebecb76e0444/diagrams/f8438494-509d-4086-a63f-ff61c34d1064/version/v0.1/edit)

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
- [`web-shared-telemetry`](../../../../libs/web/shared/telemetry/README.md) is a peer dependency (spec 012 Phase 7
  Q2), like React: `tools-build`'s `federationOptions` shares every peer as a singleton, and `host-app` provides it in
  `HOST_SHARED`. So the chat page's turn and action spans and the host's Web Vitals use one module, with one
  `session.id` and one relay. The package also lists it as a dev dependency, for type checks and unit tests. Whether
  the bundle takes the host's copy at run time shows only in a run through the host (`host-e2e`).

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md) (section 2, Frontend; section 5, Cloud, CI and CD; section 7, Observability; section 8, Security; section 9, Performance and cost; section 11, AI systems);
diagrams: the one above, the browser-to-SQL trace in the
[web-shared-telemetry README](../../../../libs/web/shared/telemetry/README.md#how-it-fits-together), and the
architecture overview in docs/competencies.md; decisions:
[ADR 0018](../../../../docs/adr/0018-registry-and-immutable-releases.md) (immutable releases behind a registry pointer),
[ADR 0017](../../../../docs/adr/0017-module-federation.md) (Module Federation for shared libraries).

- Implemented:
  - Published to CloudFront + S3 with same-origin API routing: Built (spec 013). Diagram: the architecture overview.
    Row: "Publish web host and remotes to CloudFront + S3, same-origin API routing" in
    [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd).
  - The chat API address read from the registry entry's `config.apiUrl`: 12-1, spec 012 Phase 3 (#216), on the spec branch.
    Diagram: the one above (`apiUrlOf`). Row: "A2UI messages rendered in chat, streamed over SSE" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - The current path passed to the page, so a conversation opens from its URL: the app's part of "Conversation
    history", Built, spec 012 Phase 5 (#218). Diagram: the one above (`path`). Row: "Conversation history: reopen a
    conversation from its URL, ..." in [11. AI systems](../../../../docs/competencies.md#11-ai-systems).
  - Shared dependencies through federation: `web-shared-telemetry` taken from the host as a singleton peer, so the
    page's spans join the host's session (the app's part of "OpenTelemetry traces from browser to chat API to model and
    SQL"): 12-1, spec 012 Phase 7 (#221), on the spec branch. Diagrams: the one above (the dashed link) and the
    browser-to-SQL trace. Rows: "Shared dependencies through federation; JavaScript-only output" in
    [9. Performance and cost](../../../../docs/competencies.md#9-performance-and-cost); "OpenTelemetry traces from
    browser to chat API to model and SQL, in X-Ray/CloudWatch" in
    [7. Observability](../../../../docs/competencies.md#7-observability).
  - Mounted through the host and driven end to end on the real stack (`chat-e2e`: mount, the registry's
    `config.apiUrl`, unmount, and every chat journey): Built, spec 012 T033, Phase 8 (#246). Diagrams: the one above and
    `chat-e2e`'s [How the stack is built](../e2e/README.md#how-the-stack-is-built). Row: "A2UI messages rendered in
    chat, streamed over SSE" in [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - The host's `onUnauthorized` handed to the page, so a `401` reaches the host (the app's part of "Login as a
    predefined demo user (Amazon Cognito)"): Built, spec 014 Phase 3, T010 (#308), on the spec branch. Diagram: the
    one above (the dashed link back to the host). Row: the same name in
    [8. Security](../../../../docs/competencies.md#8-security).
  - The page filling the host's area (`DesignSystemRoot fill`) and the welcome's suggested questions (the app's part
    of the demo layout): 12-1, #325, on the issue branch. Diagram: the one above (`suggestions`, `fill`). Row: "Demo
    layout" in [2. Frontend](../../../../docs/competencies.md#2-frontend).
- Planned:
  - Login as a predefined demo user (Amazon Cognito), live: the host's sign-in and its sign-out on the `401` signal
    (spec 014 Phase 4), then the demo deploy: 12-1, #93. Diagram: the one above. Row: the same name in
    [8. Security](../../../../docs/competencies.md#8-security).
  - A2UI messages rendered in chat, streamed over SSE, live in the demo: 12-1, once the merge deploys spec 012.
    Diagram: the architecture overview. Row: "A2UI messages rendered in chat, streamed over SSE" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).

## Terms

- **Micro-frontend, registry, host:** see [docs/glossary.md](../../../../docs/glossary.md).
- **`MountProps`:** what the host passes to `mount`: the base path, the current path, navigation, an error
  callback, the registry entry's `config`, and, for a host with sign-in, `onUnauthorized`.
- **`401`:** HTTP's "not signed in" status. **The `401` signal (`onUnauthorized`):** the host's callback the page
  calls when a chat API call answers `401`, meaning the session ended, so the host can sign out.
- **Cognito (Amazon Cognito):** see [docs/glossary.md](../../../../docs/glossary.md).
- **A2UI, SSE, base path:** see the [chat-page README](../../../../libs/web/pages/chat/README.md#terms).
- **Peer dependency, Module Federation, span:** see [docs/glossary.md](../../../../docs/glossary.md).
- **CloudFront, S3, OpenTelemetry, X-Ray:** see [docs/glossary.md](../../../../docs/glossary.md).
- **E2e (end-to-end) test:** a test that drives the built apps from outside, as a user does.
- **`fill` (`DesignSystemRoot`), full-height layout:** the root fills the space the host gives the page, so its areas
  scroll on their own; see [docs/glossary.md](../../../../docs/glossary.md) ("Full-height layout").
- **Shared singleton, `session.id`, relay:** see the
  [web-shared-telemetry README](../../../../libs/web/shared/telemetry/README.md#terms).
