# platform-shared-ai-providers

The model provider adapters (issue #272, [ADR 0088](../../../../docs/adr/0088-ai-library-providers-and-models.md)):
one folder per outside model service, each a `ProviderAdapter` from `runtime-agnostic-shared-model-contracts`. Each
adapter declares the models it serves, reads its own settings, and makes a `ModelClient` for one of its models: a
client that returns the reply's text and the tool calls the model asks for, with no SDK type in its interface. It
holds no prompt, catalog or plan logic. It is an adapter library (`scope:shared`, `type:adapters`, `runtime:node`).

It replaces three libraries: `ollama-lib` (`libs/ollama`), `platform-shared-bedrock`, and `platform-shared-anthropic`,
which was never committed. Their code moved into these folders:

- `src/ollama/`: `client.ts` (the client) and `ollama-provider.ts` (the adapter);
- `src/bedrock/`: `create-bedrock-model-client.ts` and `bedrock-provider.ts`;
- `src/claude-api/`: `create-anthropic-model-client.ts` and `claude-api-provider.ts`.

`src/index.ts` is the composition module: the one place that names the providers, in the `providers` registry. The
AI library, `platform-shared-ai`, picks one: `selectAi(env, providers)` reads `AI_PROVIDER`, then `AI_MODEL`,
checked against that provider's `models`, then the provider's own settings, and reports every error at once;
`createAi(choice, { secrets, timeoutMs })` hands the secret source and the timeout to the chosen provider's client.
The chat service (`platform-chat-app`, `src/cli.ts`) hands it this registry and names no provider or model.

What every adapter does, in short:

- one request per `chat` call, not streamed; the tool phase sends tools and gets tool calls back, the plan phase
  sends a JSON Schema and gets JSON text back;
- the model's thinking off;
- one `gen_ai` client span per call, made inside the adapter, with no user text (the owner's decision, ADR 0088
  item 4);
- four error classes for the caller to tell apart: a refused request, a timeout, the service's answer, no
  connection.

## How it fits together

```mermaid
flowchart LR
  chat["platform-chat-app<br/>(src/cli.ts)"] -->|"env, providers, secret source"| ai["platform-shared-ai<br/>selectAi / createAi"]
  ai -->|"AI_PROVIDER, then AI_MODEL"| registry["providers registry<br/>(src/index.ts)"]
  registry --> ollama["src/ollama/"]
  registry --> bedrock["src/bedrock/"]
  registry --> claude["src/claude-api/"]
  ollama --> ollamaSdk["ollama npm package"] --> ollamaService[("Ollama")]
  ollamaSdk -->|"e2e runs"| fakeOllama[("fake-ollama<br/>(tools-test-e2e)")]
  bedrock --> awsSdk["AWS SDK<br/>BedrockRuntimeClient"] --> converse[("Bedrock Converse API")]
  claude --> anthropicSdk["@anthropic-ai/sdk"] --> messagesApi[("Claude Messages API")]
  claude -.->|"key per request, by ANTHROPIC_API_KEY_SECRET"| secrets["SecretSource<br/>(handed in by createAi)"]
  subgraph models["model modules (runtime-agnostic-shared-ai-models)"]
    qwen["qwen-3-6"]
    fake["fake-model"]
    haiku["claude-haiku-5-5"]
  end
  ollama -.->|"serves"| qwen
  ollama -.->|"serves"| fake
  bedrock -.->|"serves"| haiku
  claude -.->|"serves"| haiku
  span["one gen_ai client span per call,<br/>made in the adapter; no prompt,<br/>tool argument or reply text"]
  span -.- ollama
  span -.- bedrock
  span -.- claude
```

## Exports

| Export | Purpose |
|---|---|
| `providers` | the registry: `ollama`, `bedrock` and `claude-api`, each a `ProviderAdapter`; a process hands it to `selectAi` |

Each `ProviderAdapter` has a `models` table, keyed by the `AI_MODEL` value that picks each model, holding the model
module (`spec`) and the provider's own id for it (`id`), and `configure(env)`, which reads the provider's settings and
returns `createClient(context)` or every settings error. `ModelClient`, its message, request, response and tool types,
`ProviderAdapter`, and the four `Model*Error` classes are in `runtime-agnostic-shared-model-contracts`; import them
from there.

```ts
import { createAi, selectAi } from 'platform-shared-ai';
import { providers } from 'platform-shared-ai-providers';

const selected = selectAi(env, providers); // e.g. AI_PROVIDER=claude-api, AI_MODEL=claude-haiku-5-5
if ('errors' in selected) throw new Error(selected.errors.join('; '));
const ai = createAi(selected.choice, { secrets, timeoutMs: 120_000 });

// Rejects with ModelConfigError, ModelTimeoutError, ModelResponseError, or ModelUnavailableError
const { content, toolCalls } = await ai.client.chat({ messages: [{ role: 'user', content: 'Hello' }] });
```

## Providers

Rules every adapter shares:

- `format` and `tools` in one request are refused with `ModelConfigError` (`setting` `format`): a turn's tool phase
  and its plan phase are separate calls ([ADR 0041](../../../../docs/adr/0041-mcp-tools-through-an-agent-host.md)).
- A tool call whose arguments are not a JSON object is refused (`setting` `messages`).
- The timeout (`timeoutMs`, from the caller; the clients default to 120000) and the caller's signal make one abort
  signal, which bounds the whole call, the SDK's own retries included.
- Each `chat` call is a `chat <model>` client span (through `platform-shared-tracing`), a child of the caller's span,
  with `gen_ai.operation.name: chat`, `gen_ai.provider.name` (below) and `gen_ai.request.model` (the provider's id
  for the model). No prompt, tool argument, tool result or reply text is recorded. A failure sets `ERROR` and
  `error.type` to the error's class.

### Ollama (`ollama`)

Ollama locally and in tests.

- **Setting:** `OLLAMA_HOST`, an `http:` or `https:` URL, required: without it `configure` refuses to start, naming
  it.
- **Models:** `qwen3.6:27b` (model module `qwen-3-6`) and `fake-model` (model module `fake-model`), each under the
  same id. `fake-model` is what `tools-test-e2e`'s fake Ollama server (`fake-ollama`) answers to, so end-to-end runs
  use this adapter with `AI_PROVIDER=ollama`, `AI_MODEL=fake-model` and no test double in the service.
- **Client:** `createModelClient({ host, model, timeoutMs })` wraps the official `ollama` package. The client's
  non-streamed `chat` takes no signal, so the timeout and the caller's signal ride on the `fetch` it is given.

Every request sends `stream: false`, `think: false` and `options: { temperature: 0 }`. Consecutive system messages
are joined into one, separated by a newline, before sending (`joinSystem` in `src/ollama/client.ts`): a model's chat
template may honor only the first, and the chat agent sends its rules, then today's date (#326).

| `ModelClient` side | Ollama side |
|---|---|
| `system` and `user` messages | `{ role, content }` |
| `assistant` message | `{ role: 'assistant', content }`, plus `tool_calls: [{ function: { name, arguments } }]` when it calls tools |
| `tool` message | `{ role: 'tool', tool_name, content }`; Ollama has no tool-call id, so a result is matched to its call by order and name |
| `ToolDefinition` `{ name, description, parameters }` | a function tool `{ type: 'function', function: { name, description, parameters } }` |
| `format` (a JSON Schema) | `format` |
| `ChatResponse.content` | the reply's `message.content` |
| `ChatResponse.toolCalls` | the reply's `message.tool_calls`, each given an id from `randomUUID()`, since Ollama sends none |

Refused before any request, with `ModelConfigError`: a `host` that is not a URL (`setting` `host`, at
construction); a tool whose `parameters` fall outside the JSON Schema shape Ollama declares (`tools`): `type` a
string, `required` a list of strings, and each property only `type`, `description` and `enum`.

**Errors:**

| Failure | Error the caller gets |
|---|---|
| the timeout passed, or the caller's signal aborted | `ModelTimeoutError` |
| Ollama answered with an HTTP error | `ModelResponseError` with the status |
| a reply without `message.content`, or with a tool call that has no name | `ModelResponseError` with status 200 |
| no connection (the `fetch` `TypeError`) | `ModelUnavailableError` |
| anything else | the error as thrown, unchanged |

**Tracing:** `gen_ai.provider.name: ollama`. The span carries only the three request attributes: this adapter sets
no token usage and no finish reason.

**Thinking:** always off (`think: false`), whatever the model; both models it lists declare thinking off.

### Amazon Bedrock (`bedrock`)

Amazon Bedrock's Converse API.

- **Setting:** `AWS_REGION`, required (Lambda sets it). Reading it in `configure` makes a missing Region a start-up
  error rather than a failure at the first call. The demo runs in `us-east-1`.
- **Credentials:** the AWS SDK's default credential chain: the Lambda role on AWS, `AWS_PROFILE` or the environment
  locally. The adapter reads no secret itself.
- **Model:** `claude-haiku-5-5` (model module `claude-haiku-5-5`) as the US cross-Region inference profile
  `us.anthropic.claude-haiku-5-5`.
- **Client:** `createBedrockModelClient({ model, timeoutMs, region, disableThinking })`, one `BedrockRuntimeClient`
  per client; it also takes `endpoint`, `maxTokens` (default 4096) and `maxAttempts`, which tests set.
- **Timeout:** the first request with a new output schema can take up to 90 seconds while Bedrock compiles the
  schema (Bedrock's structured-output guide, "Limits"); keep `timeoutMs` at 120000 or more.

Every request sends `inferenceConfig { maxTokens, temperature: 0 }`.

| `ModelClient` side | Converse side |
|---|---|
| `system` messages | `system: [{ text }]` |
| `user` message | `{ role: 'user', content: [{ text }] }` |
| `assistant` message | `[{ text }]` (left out when empty) plus one `{ toolUse: { toolUseId, name, input } }` per tool call |
| `tool` message | a `{ toolResult: { toolUseId, content: [{ text }] } }` block in a user message |
| `ToolDefinition` `{ name, description, parameters }` | `toolConfig.tools[].toolSpec { name, description, inputSchema: { json } }` |
| `format` (a JSON Schema) | `outputConfig.textFormat { type: 'json_schema', structure: { jsonSchema: { schema } } }`, the schema as a JSON string |
| thinking off | `additionalModelRequestFields: { thinking: { type: 'disabled' } }` |
| `ChatResponse.content` | the reply's text blocks, joined; other blocks (reasoning) are ignored |
| `ChatResponse.toolCalls` | the reply's `toolUse` blocks, keeping Bedrock's `toolUseId`, since the tool result must echo it |

Consecutive messages of one role are merged into one Converse message. The agent loop sends several tool results in
a row, and two user messages in a row in its plan phase; the Converse examples always alternate, so merging is the
safe mapping. Tool schemas and tool-call arguments are checked to be JSON before they become the SDK's document
type; nothing is cast.

Refused before any request, with `ModelConfigError`: at construction, a blank `model` (`setting` `model`), no Region
(`region`), an `endpoint` that is not a URL (`endpoint`); a tool name outside Bedrock's `[a-zA-Z0-9_-]{1,64}`
(`tools`), or a schema that is not JSON.

**Errors:**

| Failure | Error the caller gets |
|---|---|
| the timeout passed, or the caller's signal aborted | `ModelTimeoutError`, the SDK's error as `cause` |
| Bedrock answered with an error (throttling, validation, access denied) | `ModelResponseError` with the HTTP status |
| a reply with no `output.message` | `ModelResponseError` with status 200 |
| no connection (refused, DNS, reset: an error code starting with `E`) | `ModelUnavailableError`, the SDK's error as `cause` |
| anything else | the error as thrown, unchanged |

`ModelResponseError` keeps only the status, not Bedrock's message, and has no `cause`. The live check below records
full replies when the message is needed. The SDK's own retries stay on.

**Tracing:** `gen_ai.provider.name: aws.bedrock`, the value the OpenTelemetry Bedrock conventions require. After a
reply the span adds `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens` and `gen_ai.response.finish_reasons`
(Bedrock's `stopReason`), each when the reply has it.

**Thinking:** off when the model module says so (`disableThinking`, true for Claude Haiku 5.5):

- `ChatMessage` cannot carry a thinking block, so the agent loop's replayed assistant turn would lose it, and Claude
  refuses a replayed turn whose thinking block is missing or changed (HTTP 400).
- Thinking tokens are billed as output tokens.

It is the model module's rule rather than always on, because `thinking` is a Claude field and another model family
would refuse it.

### Claude API (`claude-api`)

The Claude API (Anthropic's Messages API) through `@anthropic-ai/sdk`: the demo's model provider while Bedrock's
quotas are zero (#272).

- **Setting:** `ANTHROPIC_API_KEY_SECRET`, a secret-name setting: the name of the secret that holds the API key,
  default `ANTHROPIC_API_KEY`, never the key ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)).
  Locally `bws run` sets `ANTHROPIC_API_KEY` in the environment; on AWS the setting names the Secrets Manager secret.
- **Key:** read through the injected `SecretSource` (from `createAi`) before each request: the SDK calls the
  adapter's `apiKey` function before every request, so a rotated key is used without a restart.
- **Model:** `claude-haiku-5-5` (model module `claude-haiku-5-5`) under the id `claude-haiku-5-5`.
- **Client:** `createAnthropicModelClient({ model, baseURL, timeoutMs, disableThinking, apiKey })`; it also takes
  `maxTokens` (default 4096) and `maxRetries` (the SDK's default, 2, when left out), which tests set. `baseURL` is
  required: the provider always passes `CLAUDE_API_URL` (`https://api.anthropic.com`), so `ANTHROPIC_BASE_URL` in
  the environment, which the SDK would otherwise use, never redirects the key or the prompts.

Every request sends `model` and `max_tokens`, and no `temperature`, `top_p` or `top_k`: API version 2026-10-21
refuses them on every model, and the SDK declares none.

| `ModelClient` side | Messages API side |
|---|---|
| `system` messages | `system: [{ type: 'text', text }]` (left out when there are none) |
| `user` message | `{ role: 'user', content: [{ type: 'text', text }] }` |
| `assistant` message | `[{ type: 'text', text }]` (left out when empty, which the API refuses) plus one `{ type: 'tool_use', id, name, input }` per tool call |
| `tool` message | a `{ type: 'tool_result', tool_use_id, content }` block in a user message |
| `ToolDefinition` `{ name, description, parameters }` | `tools[] { name, description, input_schema }`; `parameters` must be an object schema |
| `format` (a JSON Schema) | `output_config: { format: { type: 'json_schema', schema } }`, the schema as an object |
| thinking off | `thinking: { type: 'disabled' }` |
| `ChatResponse.content` | the reply's `text` blocks, joined; other blocks are ignored |
| `ChatResponse.toolCalls` | the reply's `tool_use` blocks, keeping Claude's `id`, since the tool result must echo it (`tool_use_id`) |

Consecutive messages of one role are merged into one message, as in the Bedrock adapter, so several tool results reach
the model as one user turn.

Refused before any request, with `ModelConfigError`: at construction, a blank `model` (`setting` `model`) or a
`baseURL` that is not a URL (`baseURL`); a tool whose `parameters` are not an object schema (`type: 'object'`,
`tools`).

**Errors:**

| Failure | Error the caller gets |
|---|---|
| the timeout passed, or the caller's signal aborted | `ModelTimeoutError`, the SDK's error as `cause` |
| no connection (the SDK's `APIConnectionError`, checked first, since it is an `APIError` without a status) | `ModelUnavailableError`, the SDK's error as `cause` |
| the API answered with an error status (`APIError` with a status, e.g. 400, 429, 529) | `ModelResponseError` with the HTTP status |
| anything else, e.g. the secret source failing to give the key | the error as thrown, unchanged |

`ModelResponseError` keeps only the status, not the API's message, and has no `cause`. The SDK retries 429s, 5xx
answers and connection errors itself (twice by default) inside the one abort signal.

**Tracing:** `gen_ai.provider.name: anthropic`. After a reply the span adds `gen_ai.usage.input_tokens` and
`gen_ai.usage.output_tokens`, and `gen_ai.response.finish_reasons` (Claude's `stop_reason`) when the reply has one.
The SDK's own spans and trace headers are off (`openTelemetry: { traces: false, propagation: false }`), so the
adapter's span is the only one.

**Thinking:** off when the model module says so (`disableThinking`, true for Claude Haiku 5.5), for the reasons in
the Bedrock section: `ChatMessage` cannot carry a thinking block, and Claude refuses a replayed tool turn whose
thinking block is missing.

## Tests

```bash
pnpm nx run platform-shared-ai-providers:lint
pnpm nx run platform-shared-ai-providers:typecheck
pnpm nx run platform-shared-ai-providers:typecheck-unit
pnpm nx run platform-shared-ai-providers:unit
```

Each client test points the adapter at a local server in the test that stands in for the service: no model, network
call or account is needed, and no SDK is mocked. The span tests register an in-memory provider from
`tools-observability` (`captureSpans`).

- `src/tests/providers.unit.ts`: the registry. It holds a case for every registered provider (and fails when one is
  added without a case); each provider, given its settings, makes a client for each model it lists; `ollama` refuses
  to start without `OLLAMA_HOST`, naming it; `claude-api` asks the secret source for the key by the name its
  `ANTHROPIC_API_KEY_SECRET` setting gives.
- `src/ollama/tests/client.unit.ts`: a `node:http` server. It covers the request, the tool mapping both ways, each
  refusal, each error, and the span.
- `src/ollama/tests/fake-ollama.unit.ts`: the client against `tools-test-e2e`'s `fake-ollama`, so the client and the
  fake server used in e2e runs agree on the wire format.
- `src/bedrock/tests/create-bedrock-model-client.unit.ts`: a `node:http2` server (the SDK's Bedrock runtime client
  speaks HTTP/2, so a `node:http` server would not do), with fake credentials and `AWS_PROFILE` unset, so a real login
  never signs a request (#288). It covers the request mapping both ways, each refusal, each error, and the span.
- `src/claude-api/tests/create-anthropic-model-client.unit.ts`: a `node:http` server at `/v1/messages`, with SDK
  retries off. It covers the system text, the token limit, no sampling fields and thinking off only when asked; the
  key the `apiKey` function returns; tools and `format`; Claude's tool-use ids and the merging of messages; each
  refusal; HTTP 400 and 529 as `ModelResponseError`; the timeout and the caller's abort; an unreachable server; and
  the span, with no user text.

### Live check (the owner runs it; it costs money)

```bash
AWS_PROFILE=<profile> pnpm nx run platform-shared-ai-providers:live-check
```

`live/converse-check.ts` checks the Bedrock adapter with three real calls to `us.anthropic.claude-haiku-5-5` in
`us-east-1` with thinking off: a tool call, the same turn replayed with the tool's result, and a `format` call whose
reply is checked against its schema. It writes one record per run to
`dist/reports/libs/platform/shared/ai-providers/live/`: each call's request, every HTTP/2 exchange (request headers,
status, response headers, raw body), timing, the result or the full error, and pass or fail. It exits 0 only if all
three pass. The `live-check` target is never cached and never runs in `affected` or CI; `typecheck-unit` covers the
script. Its first run also makes the one-time AWS Marketplace subscription for the model. It runs with the owner's
AWS credentials, never the chat service's role.

- **How the raw replies are recorded:** the adapter keeps only an error's HTTP status, so the script listens on
  Node's `node:diagnostics_channel` channels `http2.client.stream.created`, `.finish` and `.error`, which show every
  HTTP/2 request the SDK sends and every reply, without changing the adapter. Each SDK retry is its own exchange.
- **Redacted:** the `authorization` and `x-amz-security-token` request headers (the SigV4 signature and the session
  token) are written as `[redacted]`.
- **Status: not run yet.** It waits on AWS account verification: Bedrock answers this account with
  `AccessDeniedException` ("Your account is currently being verified") until AWS clears it. The owner runs it then.

There is no live check for the Claude API or Ollama adapters.

Contract: [`specs/012-agent-chat-mcp/contracts/ollama-lib.md`](../../../../specs/012-agent-chat-mcp/contracts/ollama-lib.md)
(the `ModelClient` contract every adapter follows); decisions:
[ADR 0076](../../../../docs/adr/0076-one-model-client-with-ollama-and-bedrock-adapters.md) (one model client),
[ADR 0088](../../../../docs/adr/0088-ai-library-providers-and-models.md) (providers and models),
[ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md) (the secret source),
[ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md) (tracing) and
[ADR 0079](../../../../docs/adr/0079-browser-web-vitals-and-gen-ai-spans.md) (`gen_ai` spans).

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: [How it fits together](#how-it-fits-together)
above and the architecture overview in that file; the chat service in the VPC with a Bedrock endpoint:
[ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md).

- Implemented:
  - One registry of three provider adapters, each declaring the models it serves, picked provider first and then
    model by `platform-shared-ai` (#272 commit 3). Diagram: [How it fits together](#how-it-fits-together) (the
    registry and the model modules). Row: "One AI library: provider adapters declare their models, chosen provider
    first; the Claude API as the demo's provider" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems)
    (12-1).
  - The `claude-api` adapter on the Messages API: tool calls, structured output through `output_config`, thinking
    off, typed errors (#272 commit 3). Diagram: [How it fits together](#how-it-fits-together) (`src/claude-api/`).
    Row: "One AI library: provider adapters declare their models, chosen provider first; the Claude API as the demo's
    provider" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - The `bedrock` adapter on the Converse API: tool calls, structured output through `outputConfig.textFormat`,
    thinking off, typed errors (spec 012 T029, Phase 7 #221; moved here in #272). Diagram:
    [How it fits together](#how-it-fits-together) (`src/bedrock/`). Row: "Amazon Bedrock as a second model provider
    behind ModelClient; Ollama stays for local runs" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - The `ollama` adapter, for local runs and, with `fake-model`, the e2e runs (moved here from `ollama-lib` in #272).
    Diagram: [How it fits together](#how-it-fits-together) (`src/ollama/`). Row: "Local model adapter" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems).
  - One `gen_ai` client span per model call, made in the adapter, with no user text; token usage and finish reason
    from Bedrock and the Claude API. Diagram: [How it fits together](#how-it-fits-together) (the span note). Row:
    "OpenTelemetry traces from browser to chat API to model and SQL, in X-Ray/CloudWatch" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (12-1).
  - The Claude API key read per request through the injected secret source, by the name `ANTHROPIC_API_KEY_SECRET`
    gives (#272 commit 3). Diagram: [How it fits together](#how-it-fits-together) (`SecretSource`). Row: "Secrets
    read through one injected secret source: Bitwarden locally, AWS Secrets Manager on AWS, generated in memory for
    tests" in [8. Security](../../../../docs/competencies.md#8-security) (12-1).
- Planned:
  - The chat Lambda on the Claude API (`AI_PROVIDER=claude-api`, `AI_MODEL=claude-haiku-5-5`, #272 commit 6), then
    its first live call: 12-1. Diagram: [How it fits together](#how-it-fits-together) (`src/claude-api/`). Row: "One
    AI library: provider adapters declare their models, chosen provider first; the Claude API as the demo's provider"
    in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - The first Bedrock live check (`live-check`): waits on AWS account verification, then the owner runs it with step
    2 of tools-infra's
    [Owner steps before spec 012 merges](../../../../tools/infra/README.md#owner-steps-before-spec-012-merges); the
    demo hardening with the model spend cap (#164). Diagram: [How it fits together](#how-it-fits-together)
    (`src/bedrock/`). Row: "Amazon Bedrock as a second model provider behind ModelClient; Ollama stays for local runs"
    in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - Bedrock calls from the deployed chat service: built in the stack but off until the model spend cap (demo
    hardening, #164) and the demo login (#93) land
    ([ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 6). Diagram:
    [How it fits together](#how-it-fits-together) (`src/bedrock/`). Row: "Amazon Bedrock as a second model provider
    behind ModelClient; Ollama stays for local runs" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).

## Terms

- **AI library, provider adapter, model module, strategy pattern, composition module, option registry, selection
  key, adapter, stand-in server, harness:** see [docs/glossary.md](../../../../docs/glossary.md#workspace-and-workflow)
  (Workspace and workflow).
- **Secret source, secret-name setting:** see the [glossary](../../../../docs/glossary.md#workspace-and-workflow)
  (Workspace and workflow) and [ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md).
- **Amazon Bedrock, Converse API, Ollama, fake-ollama, `ModelClient`, adaptive thinking, inference profile,
  structured output, JSON Schema, tool call:** see the [glossary](../../../../docs/glossary.md#chat-agent) (Chat
  agent).
- **Credential chain (AWS SDK default), SigV4:** see the
  [glossary](../../../../docs/glossary.md#aws-secrets-and-access) (AWS: secrets and access).
- **Span, span kind, semantic conventions, `gen_ai` attributes, OpenTelemetry, X-Ray, diagnostics channel
  (Node.js):** see the [glossary](../../../../docs/glossary.md#observability) (Observability).
- **Provider:** the outside service a model is reached through: the Claude API, Amazon Bedrock, Ollama.
- **Model:** a trained model and the rules that hold for it on every provider, such as Claude Haiku 5.5.
- **Claude API (Messages API):** Anthropic's own HTTP API for Claude; the Messages API is its one request shape for
  a chat (`POST /v1/messages`).
- **SDK (software development kit):** a vendor's own client package for its API: `ollama`,
  `@aws-sdk/client-bedrock-runtime`, `@anthropic-ai/sdk`.
- **`AI_PROVIDER`, `AI_MODEL`:** the two settings that pick a provider from the registry, then one of the models it
  lists.
- **Thinking:** a step in which the model reasons before it answers; its blocks come back with the reply and are
  billed as output tokens.
- **Finish reason (`stopReason`, `stop_reason`):** why the model stopped writing, e.g. it finished, hit the token
  limit, or asked for a tool.
- **Token:** the unit a model counts text in; usage and billing are per token.
- **Chat template:** a model's own rule, shipped with it, for turning a list of messages into the one text it reads;
  some take only the first system message as the system prompt.
- **System message:** a message that sets the model's rules for the conversation, sent before the user's messages.
- **HTTP/2:** the newer version of HTTP, which sends many requests over one connection; the AWS SDK uses it for
  Bedrock's runtime API.
- **Abort signal:** a standard JavaScript object that cancels a request when it fires, here on the timeout or the
  caller's cancel.
- **Redacted:** replaced with a placeholder before it is written, so the record never holds the value.
- **`AccessDeniedException`:** the error AWS returns when a caller may not do what it asked; here, until AWS
  verifies the account for Bedrock.
- **AWS account verification:** a check AWS runs on a new account before it allows some services, Bedrock among them.
- **Bitwarden (`bws run`), AWS Secrets Manager, Lambda:** where secrets are kept locally and on AWS, and AWS's
  function service; see [ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md) and the
  [glossary](../../../../docs/glossary.md).
- **ADR (Architecture Decision Record):** a short file in `docs/adr/` recording one decision; see the glossary.
- **CloudWatch:** AWS's logs, metrics and alarms.
