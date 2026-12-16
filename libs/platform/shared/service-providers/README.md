# platform-shared-service-providers

The one AI library ([ADR 0107](../../../../docs/adrs/records/agent-chat-and-ai/0107-single-service-providers-library-and-registry.md)):
the provider-neutral client contract, one service provider per outside model service (Amazon Bedrock, the Claude API,
Ollama), the language models each serves, and the factory map a process picks one from by `AI_PROVIDER`, then
`AI_MODEL` ([ADR 0088](../../../../docs/adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md)).

- **`ServiceProviderClient`:** a client that returns the reply's text and the invocation requests (tool calls) the
  model asks for, with no SDK type in its interface.
- **Scope:** It holds no prompt, catalog or plan logic.
- **Layer:** It is an adapter library (`scope:shared`, `type:adapters`, `runtime:node`).

It replaces four projects (#45): `platform-shared-ai-providers` (moved here with `git mv`), and
`runtime-agnostic-shared-model-contracts`, `runtime-agnostic-shared-ai-models` and `platform-shared-ai`, whose code
moved into it. `platform-shared-ai-providers` had itself replaced `ollama-lib` (`libs/ollama`),
`platform-shared-bedrock`, and `platform-shared-anthropic`, which was never committed (#272).

`src/index.ts` is the composition module: the one place that names the providers, in `SERVICE_PROVIDER_FACTORIES`,
whose keys are the allowed `AI_PROVIDER` values. The chat service (`platform-chat-app`, `src/cli.ts`) picks a factory
by `AI_PROVIDER` and names no provider or model.

What every service provider does, in short:

- one request per `chat` call, not streamed; the tool phase sends invocation types (tools) and gets invocation
  requests back, the plan phase sends a JSON Schema and gets JSON text back;
- the model's thinking off when its `LanguageModel` says so (every model listed today does);
- one `gen_ai` client span per call, made inside the provider's client, with no user text (the owner's decision,
  ADR 0088 item 4);
- four error classes for the caller to tell apart: a refused request, a timeout, the service's answer, no
  connection.

Shared repository terms (provider adapter, secret source, composition module) are defined in the
[glossary](../../../../docs/glossary.md).

---

## How it fits together

```mermaid
flowchart LR
  chat["platform-chat-app<br/>(src/cli.ts readSettings)"] -->|"AI_PROVIDER picks one"| factories["SERVICE_PROVIDER_FACTORIES<br/>(src/index.ts)"]
  factories -->|"factory(env): checks AI_MODEL<br/>and its own settings"| build["build({ secrets, timeoutInMs })"]
  build --> bedrock["BedrockServiceProvider<br/>(src/providers/bedrock/)"]
  build --> claude["ClaudeApiServiceProvider<br/>(src/providers/claude-api/)"]
  build --> ollama["OllamaServiceProvider<br/>(src/providers/ollama/)"]
  base["BaseServiceProvider<br/>(src/base-service-provider.ts)"] -.->|"extended by"| bedrock
  base -.->|"extended by"| claude
  base -.->|"extended by"| ollama
  chat -->|"serve: register(provider)"| registry["ServiceProviderRegistry<br/>(src/service-provider-registry.ts)"]
  bedrock -->|"lazy client"| bedrockClient["createBedrockClient<br/>AWS SDK BedrockRuntimeClient"] --> converse[("Bedrock Converse API")]
  claude -->|"lazy client"| claudeClient["createAnthropicClient<br/>@anthropic-ai/sdk"] --> messagesApi[("Claude Messages API")]
  ollama -->|"lazy client"| ollamaClient["createOllamaClient<br/>ollama npm package"] --> ollamaService[("Ollama")]
  ollamaClient -->|"e2e runs"| fakeOllama[("fake-ollama<br/>(tools-test-e2e)")]
  claudeClient -.->|"key per request, by ANTHROPIC_API_KEY_SECRET"| secrets["SecretSource<br/>(BaseClientOptions.secrets)"]
  subgraph models["LanguageModel modules (src/language-models/)"]
    haiku["CLAUDE_HAIKU_5_5"]
    qwen["QWEN_3_6"]
    fake["FAKE_MODEL"]
  end
  bedrockClient -.->|"serves"| haiku
  claudeClient -.->|"serves"| haiku
  ollamaClient -.->|"serves"| qwen
  ollamaClient -.->|"serves"| fake
  span["one gen_ai client span per call,<br/>made in the client; no prompt,<br/>tool argument or reply text"]
  span -.- bedrockClient
  span -.- claudeClient
  span -.- ollamaClient
```

- A factory needs nothing at run time, so `platform-chat-app` reports its errors together with its own settings' and
  the secret source's errors, all at once at start (spec 009 FR-012a).
- `BaseServiceProvider` creates its `client` on the first read of `provider.client` and keeps it, so the service
  starts (and answers `/health`) before any model is reachable.
- `ServiceProviderRegistry` is a static singleton: `register(provider)` keeps a provider by its `id`, replacing an
  earlier one with the same `id`, and `findById(id)` returns it or `undefined`. The chat service registers the one
  provider it built in `serve`.

---

## Exports and layout

The entry point, `src/index.ts`, exports only what a consumer uses; everything else is internal to the library, so a
provider is reached only through `SERVICE_PROVIDER_FACTORIES`.

| Path | Exported from `src/index.ts` | Purpose |
|---|---|---|
| `src/index.ts` | `SERVICE_PROVIDER_FACTORIES` | the composition module: `ollama`, `bedrock`, `claude-api`, each a `ServiceProviderFactory` |
| `src/types.ts` | `ServiceProvider`, `ServiceProviderClient`, `ServiceProviderFactory`, `BaseClientOptions`, `ClientRequest`, `ClientResponse`, `ClientMessage`, `AgentInvocationType`, `AgentInvocationRequest` (internal: `ServiceProviderBuildResult`, `BaseServiceProviderOptions`) | the provider-neutral contracts |
| `src/base-service-provider.ts` | `BaseServiceProvider` | the abstract base: `id`, the lazy cached `client`, and `createClient(options)` for each provider to implement |
| `src/service-provider-registry.ts` | `ServiceProviderRegistry` | `register(provider)`, `findById(id)` |
| `src/constants.ts` | `AI_PROVIDER`, `AI_MODEL` (internal: `DEFAULT_TIMEOUT_IN_MS`) | the two settings' names, and the 120000 ms default timeout |
| `src/errors/` | `ServiceProviderConfigError`, `ServiceProviderTimeoutError`, `ServiceProviderResponseError`, `ServiceProviderUnavailableError` | the only errors a caller sees; a provider's SDK errors stay inside it |
| `src/language-models/` | `FAKE_MODEL`, for test doubles (internal: `LanguageModel`, `CLAUDE_HAIKU_5_5`, `QWEN_3_6`) | a model's provider-agnostic traits: `name` and `isThinkingDisabled` |
| `src/functions/read-supported-model.ts` | none (internal) | checks `AI_MODEL` against one provider's supported-models table |
| `src/providers/<provider>/` | none (internal: the provider class, its factory, its `*_SUPPORTED_MODELS` table, its settings, its `create*Client` and its option types) | one folder per provider (below) |
| `src/providers/bedrock/live/` | none | the owner's Bedrock live check (below) |

Contract types:

| Type | Fields |
|---|---|
| `ServiceProviderClient` | `chat(request)`: one non-streamed reply; `languageModel`; `providerModelKey`, the provider's own wire id for the model, which `chat.agent_steps.model` stores |
| `ServiceProvider` | `id`, the `AI_PROVIDER` key, which `chat.agent_steps.provider` stores; `client` |
| `BaseClientOptions` | `secrets`, the injected secret source the provider reads its keys from ([ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)); `timeoutInMs`, default 120000 |
| `ClientRequest` | `messages`; `tools`, the invocation types the model may request; `format`, a JSON Schema that constrains the reply, never sent with `tools`; `signal`, to cancel |
| `ClientResponse` | `content`, the reply's text, and `toolCalls` (empty when there are none) |
| `ClientMessage` | `{ role: 'system' \| 'user', content }`; `{ role: 'assistant', content, toolCalls? }`; `{ role: 'tool', toolCallId, toolName, content }`, a tool's result sent back to the model |
| `AgentInvocationType` | `name`, `description`, and `parameters`, a JSON Schema for the arguments |
| `AgentInvocationRequest` | `id`, `name`, and `arguments` (`unknown`: the agent host checks them against the schema before the tool runs) |

| Error | When |
|---|---|
| `ServiceProviderConfigError` | an invalid setting or request, found before any call; `setting` names it |
| `ServiceProviderUnavailableError` | the service could not be reached (connection refused, DNS failure, reset) |
| `ServiceProviderResponseError` | a non-2xx answer (`status` is its HTTP status), or a body the client cannot read (`status` 200) |
| `ServiceProviderTimeoutError` | no reply within `timeoutInMs`, or the caller's `signal` aborted |

The chat service's agent loop stores a turn that fails on `ServiceProviderUnavailableError` with reason
`model_unavailable`, and on any other model error with `model_error`.

Usage, as `platform-chat-app`'s `src/cli.ts` does it:

```ts
import { readSetting, type Setting } from 'runtime-agnostic-shared-config';
import {
  AI_PROVIDER,
  SERVICE_PROVIDER_FACTORIES,
  ServiceProviderRegistry,
  type ServiceProviderFactory,
} from 'platform-shared-service-providers';

const FACTORIES: Readonly<Record<string, ServiceProviderFactory>> = SERVICE_PROVIDER_FACTORIES;
const SERVICE_PROVIDER: Setting<string> = {
  name: AI_PROVIDER,
  parse: (raw) => (Object.hasOwn(FACTORIES, raw) ? raw : undefined),
  expected: `one of the providers: ${Object.keys(FACTORIES).join(', ')}`,
};

const provider = readSetting(env, SERVICE_PROVIDER); // e.g. AI_PROVIDER=claude-api, AI_MODEL=claude-haiku-5-5
const factory = 'value' in provider ? FACTORIES[provider.value] : undefined;
const ai = factory?.(env); // { build } or { errors }: AI_MODEL and the provider's own settings
if (ai !== undefined && 'build' in ai) {
  const serviceProvider = ai.build({ secrets, timeoutInMs: 120_000 });
  ServiceProviderRegistry.register(serviceProvider);
  // Rejects with ServiceProviderConfigError, ServiceProviderTimeoutError, ServiceProviderResponseError or
  // ServiceProviderUnavailableError
  const { content, toolCalls } = await serviceProvider.client.chat({ messages: [{ role: 'user', content: 'Hello' }] });
}
```

---

## Settings

| Setting | Default | Valid values |
|---|---|---|
| `AI_PROVIDER` | required | a key of `SERVICE_PROVIDER_FACTORIES`: `ollama`, `bedrock`, `claude-api` (read by the process, `platform-chat-app`) |
| `AI_MODEL` | required | a key of that provider's `*_SUPPORTED_MODELS` table, e.g. `claude-haiku-5-5`, `qwen3.6:27b`, `fake-model` |

An unknown key is refused with the allowed keys listed. Each provider reads its own settings as well, listed below.

---

## Providers

Rules every provider shares:

- `format` and `tools` in one request are refused with `ServiceProviderConfigError` (`setting` `format`): a turn's
  tool phase and its plan phase are separate calls ([ADR 0041](../../../../docs/adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md)).
- An invocation request whose arguments are not a JSON object is refused (`setting` `messages`), and a blank
  `providerModelKey` is refused at construction (`setting` `providerModelKey`).
- The timeout (`timeoutInMs`, from the caller; the clients default to `DEFAULT_TIMEOUT_IN_MS`, 120000) and the
  caller's signal make one abort signal, which bounds the whole call, the SDK's own retries included.
- Each `chat` call is a `chat <providerModelKey>` client span (through `platform-shared-tracing`), a child of the
  caller's span, with `gen_ai.operation.name: chat`, `gen_ai.provider.name` (below) and `gen_ai.request.model` (the
  `providerModelKey`). No prompt, tool argument, tool result or reply text is recorded. A failure sets `ERROR` and
  `error.type` to the error's class.

### Ollama (`ollama`)

Ollama locally and in tests. `OllamaServiceProvider`, `createOllamaServiceProviderFactory`, `OLLAMA_SUPPORTED_MODELS`.

- **Setting:** `OLLAMA_HOST`, an `http:` or `https:` URL, required: without it the factory refuses to start, naming
  it.
- **Models:** `qwen3.6:27b` (`QWEN_3_6`) and `fake-model` (`FAKE_MODEL`), each under the same `providerModelKey`.
  `fake-model` is what `tools-test-e2e`'s fake Ollama server (`fake-ollama`) answers to, so end-to-end runs use this
  provider with `AI_PROVIDER=ollama`, `AI_MODEL=fake-model` and no test double in the service.
- **Client:** `createOllamaClient({ host, languageModel, providerModelKey, timeoutInMs })` wraps the official `ollama`
  package. The package's non-streamed `chat` takes no signal, so the timeout and the caller's signal ride on the
  `fetch` it is given.

Every request sends `stream: false`, `think` (false when `isThinkingDisabled`) and `options: { temperature: 0 }`.
Consecutive system messages are joined into one, separated by a newline, before sending (`joinSystem` in
`create-ollama-client.ts`): a model's chat template may honor only the first, and the chat agent sends its rules,
then today's date (#326).

| `ServiceProviderClient` side | Ollama side |
|---|---|
| `system` and `user` messages | `{ role, content }` |
| `assistant` message | `{ role: 'assistant', content }`, plus `tool_calls: [{ function: { name, arguments } }]` when it requests invocations |
| `tool` message | `{ role: 'tool', tool_name, content }`; Ollama has no tool-call id, so a result is matched to its call by order and name |
| `AgentInvocationType` `{ name, description, parameters }` | a function tool `{ type: 'function', function: { name, description, parameters } }` |
| `format` (a JSON Schema) | `format` |
| `ClientResponse.content` | the reply's `message.content` |
| `ClientResponse.toolCalls` | the reply's `message.tool_calls`, each given an id from `randomUUID()`, since Ollama sends none |

Refused before any request, with `ServiceProviderConfigError`: a `host` that is not a URL (`setting` `host`, at
construction); a tool whose `parameters` fall outside the JSON Schema shape Ollama declares (`tools`): `type` a
string, `required` a list of strings, and each property only `type`, `description` and `enum`.

**Errors:**

| Failure | Error the caller gets |
|---|---|
| the timeout passed, or the caller's signal aborted | `ServiceProviderTimeoutError` |
| Ollama answered with an HTTP error | `ServiceProviderResponseError` with the status |
| a reply without `message.content`, or with a tool call that has no name | `ServiceProviderResponseError` with status 200 |
| no connection (the `fetch` `TypeError`) | `ServiceProviderUnavailableError` |
| anything else | the error as thrown, unchanged |

**Tracing:** `gen_ai.provider.name: ollama`. The span carries only the three request attributes: this provider sets
no token usage and no finish reason.

### Amazon Bedrock (`bedrock`)

Amazon Bedrock's Converse API. `BedrockServiceProvider`, `createBedrockServiceProviderFactory`,
`BEDROCK_SUPPORTED_MODELS`.

- **Setting:** `AWS_REGION` (`BEDROCK_REGION`), required (Lambda sets it). Reading it in the factory makes a missing
  Region a start-up error rather than a failure at the first call. The demo runs in `us-east-1`.
- **Credentials:** the AWS SDK's default credential chain: the Lambda role on AWS, `AWS_PROFILE` or the environment
  locally. The provider reads no secret itself.
- **Model:** `claude-haiku-5-5` (`CLAUDE_HAIKU_5_5`) as the US cross-Region inference profile
  `us.anthropic.claude-haiku-5-5`.
- **Client:** `createBedrockClient({ languageModel, providerModelKey, region, timeoutInMs })`, one
  `BedrockRuntimeClient` per client; it also takes `endpoint`, `maxTokens` (default 4096) and `maxAttempts`, which
  tests set. Without `region` it falls back to `AWS_REGION`.
- **Timeout:** the first request with a new output schema can take up to 90 seconds while Bedrock compiles the
  schema (Bedrock's structured-output guide, "Limits"); keep `timeoutInMs` at 120000 or more.

Every request sends `inferenceConfig { maxTokens, temperature: 0 }`.

| `ServiceProviderClient` side | Converse side |
|---|---|
| `system` messages | `system: [{ text }]` |
| `user` message | `{ role: 'user', content: [{ text }] }` |
| `assistant` message | `[{ text }]` (left out when empty) plus one `{ toolUse: { toolUseId, name, input } }` per invocation request |
| `tool` message | a `{ toolResult: { toolUseId, content: [{ text }] } }` block in a user message |
| `AgentInvocationType` `{ name, description, parameters }` | `toolConfig.tools[].toolSpec { name, description, inputSchema: { json } }` |
| `format` (a JSON Schema) | `outputConfig.textFormat { type: 'json_schema', structure: { jsonSchema: { schema } } }`, the schema as a JSON string |
| thinking off | `additionalModelRequestFields: { thinking: { type: 'disabled' } }` |
| `ClientResponse.content` | the reply's text blocks, joined; other blocks (reasoning) are ignored |
| `ClientResponse.toolCalls` | the reply's `toolUse` blocks, keeping Bedrock's `toolUseId`, since the tool result must echo it |

Consecutive messages of one role are merged into one Converse message. The agent loop sends several tool results in
a row, and two user messages in a row in its plan phase; the Converse examples always alternate, so merging is the
safe mapping. Tool schemas and invocation arguments are checked to be JSON before they become the SDK's document
type; nothing is cast.

Refused before any request, with `ServiceProviderConfigError`: at construction, a blank `providerModelKey`, no
Region (`region`), an `endpoint` that is not a URL (`endpoint`); a tool name outside Bedrock's
`[a-zA-Z0-9_-]{1,64}` (`tools`), or a schema that is not JSON.

**Errors:**

| Failure | Error the caller gets |
|---|---|
| the timeout passed, or the caller's signal aborted | `ServiceProviderTimeoutError`, the SDK's error as `cause` |
| Bedrock answered with an error (throttling, validation, access denied) | `ServiceProviderResponseError` with the HTTP status |
| a reply with no `output.message` | `ServiceProviderResponseError` with status 200 |
| no connection (refused, DNS, reset: an error code starting with `E`) | `ServiceProviderUnavailableError`, the SDK's error as `cause` |
| anything else | the error as thrown, unchanged |

`ServiceProviderResponseError` keeps only the status, not Bedrock's message, and has no `cause`. The live check below
records full replies when the message is needed. The SDK's own retries stay on.

**Tracing:** `gen_ai.provider.name: aws.bedrock`, the value the OpenTelemetry Bedrock conventions require. After a
reply the span adds `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens` and `gen_ai.response.finish_reasons`
(Bedrock's `stopReason`), each when the reply has it.

**Thinking:** off when the language model says so (`isThinkingDisabled`, true for Claude Haiku 5.5):

- `ClientMessage` cannot carry a thinking block, so the agent loop's replayed assistant turn would lose it, and
  Claude refuses a replayed turn whose thinking block is missing or changed (HTTP 400).
- Thinking tokens are billed as output tokens.

It is the language model's rule rather than always on, because `thinking` is a Claude field and another model family
would refuse it.

### Claude API (`claude-api`)

The Claude API (Anthropic's Messages API) through `@anthropic-ai/sdk`: the demo's model provider while Bedrock's
quotas are zero (#272). `ClaudeApiServiceProvider`, `createClaudeApiServiceProviderFactory`,
`CLAUDE_API_SUPPORTED_MODELS`.

- **Setting:** `ANTHROPIC_API_KEY_SECRET`, a secret-name setting: the name of the secret that holds the API key,
  default `ANTHROPIC_API_KEY`, never the key ([ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).
  Locally `bws run` sets `ANTHROPIC_API_KEY` in the environment; on AWS the setting names the Secrets Manager secret.
- **Key:** read through the injected `SecretSource` (`BaseClientOptions.secrets`) before each request: the SDK calls
  the client's `apiKey` function before every request, so a rotated key is used without a restart.
- **Model:** `claude-haiku-5-5` (`CLAUDE_HAIKU_5_5`) under the `providerModelKey` `claude-haiku-5-5`.
- **Client:** `createAnthropicClient({ languageModel, providerModelKey, baseURL, timeoutInMs, apiKey })`; it also
  takes `maxTokens` (default 4096) and `maxRetries` (the SDK's default, 2, when left out), which tests set. `baseURL`
  is required: the provider passes `https://api.anthropic.com` unless its options name another, so
  `ANTHROPIC_BASE_URL` in the environment, which the SDK would otherwise use, never redirects the key or the prompts.

Every request sends `model` and `max_tokens`, and no `temperature`, `top_p` or `top_k`: API version 2026-10-21
refuses them on every model, and the SDK declares none.

| `ServiceProviderClient` side | Messages API side |
|---|---|
| `system` messages | `system: [{ type: 'text', text }]` (left out when there are none) |
| `user` message | `{ role: 'user', content: [{ type: 'text', text }] }` |
| `assistant` message | `[{ type: 'text', text }]` (left out when empty, which the API refuses) plus one `{ type: 'tool_use', id, name, input }` per invocation request |
| `tool` message | a `{ type: 'tool_result', tool_use_id, content }` block in a user message |
| `AgentInvocationType` `{ name, description, parameters }` | `tools[] { name, description, input_schema }`; `parameters` must be an object schema |
| `format` (a JSON Schema) | `output_config: { format: { type: 'json_schema', schema } }`, the schema as an object |
| thinking off | `thinking: { type: 'disabled' }` |
| `ClientResponse.content` | the reply's `text` blocks, joined; other blocks are ignored |
| `ClientResponse.toolCalls` | the reply's `tool_use` blocks, keeping Claude's `id`, since the tool result must echo it (`tool_use_id`) |

Consecutive messages of one role are merged into one message, as in the Bedrock provider, so several tool results
reach the model as one user turn.

Refused before any request, with `ServiceProviderConfigError`: at construction, a blank `providerModelKey` or a
`baseURL` that is not a URL (`baseURL`); a tool whose `parameters` are not an object schema (`type: 'object'`,
`tools`).

**Errors:**

| Failure | Error the caller gets |
|---|---|
| the timeout passed, or the caller's signal aborted | `ServiceProviderTimeoutError`, the SDK's error as `cause` |
| no connection (the SDK's `APIConnectionError`, checked first, since it is an `APIError` without a status) | `ServiceProviderUnavailableError`, the SDK's error as `cause` |
| the API answered with an error status (`APIError` with a status, e.g. 400, 429, 529) | `ServiceProviderResponseError` with the HTTP status |
| anything else, e.g. the secret source failing to give the key | the error as thrown, unchanged |

`ServiceProviderResponseError` keeps only the status, not the API's message, and has no `cause`. The SDK retries
429s, 5xx answers and connection errors itself (twice by default) inside the one abort signal.

**Tracing:** `gen_ai.provider.name: anthropic`. After a reply the span adds `gen_ai.usage.input_tokens` and
`gen_ai.usage.output_tokens`, and `gen_ai.response.finish_reasons` (Claude's `stop_reason`) when the reply has one.
The SDK's own spans and trace headers are off (`openTelemetry: { traces: false, propagation: false }`), so the
client's span is the only one.

**Thinking:** off when the language model says so (`isThinkingDisabled`, true for Claude Haiku 5.5), for the reasons
in the Bedrock section: `ClientMessage` cannot carry a thinking block, and Claude refuses a replayed tool turn whose
thinking block is missing.

---

## Commands

```bash
pnpm nx:local run platform-shared-service-providers:lint
pnpm nx:local run platform-shared-service-providers:typecheck
pnpm nx:local run platform-shared-service-providers:typecheck-unit
pnpm nx:local run platform-shared-service-providers:unit
```

Each client test points the client at a local server in the test that stands in for the service: no model, network
call or account is needed, and no SDK is mocked. The span tests register an in-memory provider from
`tools-observability` (`captureSpans`).

- `src/tests/base-service-provider.unit.ts`: the client is created on first read and cached.
- `src/tests/service-provider-registry.unit.ts`: `findById` before and after `register`, and a second registration
  under the same `id` replacing the first.
- `src/errors/tests/*.unit.ts`: each error's `name` and fields.
- `src/providers/<provider>/tests/<provider>-service-provider.unit.ts`: each provider, given its settings, builds a
  client for each model it lists; `ollama` refuses to start without `OLLAMA_HOST`, naming it; `bedrock` reports a
  missing `AWS_REGION` and an invalid `AI_MODEL` together; `claude-api` asks the secret source for the key by the
  name its `ANTHROPIC_API_KEY_SECRET` setting gives.
- `src/providers/ollama/tests/create-ollama-client.unit.ts`: a `node:http` server. It covers the request, the tool
  mapping both ways, the system-message join, each refusal, each error, and the span.
- `src/providers/ollama/tests/fake-ollama.unit.ts`: the client against `tools-test-e2e`'s `fake-ollama`, so the client
  and the fake server used in e2e runs agree on the wire format.
- `src/providers/bedrock/tests/create-bedrock-client.unit.ts`: a `node:http2` server (the SDK's Bedrock runtime
  client speaks HTTP/2, so a `node:http` server would not do), with fake credentials and `AWS_PROFILE` unset, so a
  real login never signs a request (#288). It covers the request mapping both ways, each refusal, each error, and the
  span.
- `src/providers/claude-api/tests/create-anthropic-client.unit.ts`: a `node:http` server standing in for the Messages
  API. It covers the system text, the token limit, no sampling fields and thinking off only when asked; the key the
  `apiKey` function returns; tools and `format`; Claude's tool-use ids and the merging of messages; the given URL over
  `ANTHROPIC_BASE_URL`; the timeout and the caller's abort; an unreachable server; and the span, with no user text.

### Live check (the owner runs it; it costs money)

```bash
AWS_PROFILE=<profile> pnpm nx:local run platform-shared-service-providers:live-check
```

`src/providers/bedrock/live/bedrock-converse-check.ts` checks the Bedrock client with three real calls to
`us.anthropic.claude-haiku-5-5` in `us-east-1` with thinking off: a tool call, the same turn replayed with the tool's
result, and a `format` call whose reply is checked against its schema.

It writes one record per run to `dist/reports/libs/platform/shared/service-providers/live/`: each call's request,
every HTTP/2 exchange (request headers, status, response headers, raw body), timing, the result or the full error,
and pass or fail. It exits 0 only if all three pass.

The `live-check` target is never cached and never runs in `affected` or CI; `typecheck-unit` covers the script
(`tsconfig.lib.json` leaves `src/**/live/**` out). Its first run also makes the one-time AWS Marketplace subscription
for the model. It runs with the owner's AWS credentials, never the chat service's role.

- **How the raw replies are recorded:** the client keeps only an error's HTTP status, so the script listens on
  Node's `node:diagnostics_channel` channels `http2.client.stream.created`, `.finish` and `.error`, which show every
  HTTP/2 request the SDK sends and every reply, without changing the client. Each SDK retry is its own exchange.
- **Redacted:** the `authorization` and `x-amz-security-token` request headers (the SigV4 signature and the session
  token) are written as `[redacted]`.
- **When it runs:** see the Bedrock item under [Planned](#planned).

There is no live check for the Claude API or Ollama providers.

- **Contract:** [`specs/012-agent-chat-mcp/contracts/ollama-lib.md`](../../../../specs/012-agent-chat-mcp/contracts/ollama-lib.md)
  (the client contract every provider follows, written for the former `ModelClient`).
- **Decisions:**
  [ADR 0076](../../../../docs/adrs/records/agent-chat-and-ai/0076-one-model-client-with-ollama-and-bedrock-adapters.md) (one model client),
  [ADR 0088](../../../../docs/adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md) (providers and models),
  [ADR 0107](../../../../docs/adrs/records/agent-chat-and-ai/0107-single-service-providers-library-and-registry.md) (this library, its base class and registry, and the type names),
  [ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md) (the secret source),
  [ADR 0063](../../../../docs/adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md) (tracing) and
  [ADR 0079](../../../../docs/adrs/records/observability/0079-browser-web-vitals-and-gen-ai-spans.md) (`gen_ai` spans).

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: [How it fits together](#how-it-fits-together) above and the
[architecture overview](../../../../docs/competencies.md#architecture-overview-c4-container-level).

- **Decisions:** [ADR 0068](../../../../docs/adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md)
  (the chat service in the VPC with a Bedrock endpoint)

### Implemented

- **[One AI library: providers declare their models; Claude API on the demo](../../../../docs/competencies.md#one-ai-library-providers-declare-their-models-claude-api-on-the-demo):**
  - one library: the client contract, three service providers each declaring the language models it serves, and
    `SERVICE_PROVIDER_FACTORIES`, picked provider first and then model, with every settings error at once (#272;
    one library since #45). Diagram: [How it fits together](#how-it-fits-together) (`SERVICE_PROVIDER_FACTORIES`
    and the `LanguageModel` modules).
  - `BaseServiceProvider` with its lazily created client, and `ServiceProviderRegistry`, in which the chat service
    registers its provider (#45). Diagram: [How it fits together](#how-it-fits-together) (`BaseServiceProvider`,
    `ServiceProviderRegistry`).
  - the `claude-api` provider on the Messages API: tool calls, structured output through `output_config`, thinking
    off, typed errors (#272). Diagram: [How it fits together](#how-it-fits-together) (`src/providers/claude-api/`).
  - the chat Lambda on the Claude API (`AI_PROVIDER=claude-api`, `AI_MODEL=claude-haiku-5-5`, #272), its key in AWS
    Secrets Manager, then its first live call from AWS: a chat turn on the demo answered by `claude-haiku-5-5`.
    Diagram: [How it fits together](#how-it-fits-together) (`src/providers/claude-api/`).
- **[Amazon Bedrock as a second service provider behind ServiceProviderClient](../../../../docs/competencies.md#amazon-bedrock-as-a-second-service-provider-behind-serviceproviderclient):**
  - the provider-neutral `ServiceProviderClient` with invocation requests (tool calls), which every provider
    implements (spec 012): the interface part of the item. Diagram: [How it fits together](#how-it-fits-together).
  - the `bedrock` provider on the Converse API: tool calls, structured output through `outputConfig.textFormat`,
    thinking off, typed errors, tested against a stand-in server (spec 012, #221; moved here in #272). Diagram:
    [How it fits together](#how-it-fits-together) (`src/providers/bedrock/`).
- **[Local model adapter](../../../../docs/competencies.md#local-model-adapter):** the `ollama` provider, for local
  runs and, with `fake-model`, the e2e runs (moved here from `ollama-lib` in #272). Diagram:
  [How it fits together](#how-it-fits-together) (`src/providers/ollama/`).
- **[OpenTelemetry traces from browser to chat API to model and SQL](../../../../docs/competencies.md#opentelemetry-traces-from-browser-to-chat-api-to-model-and-sql):**
  one `gen_ai` client span per model call, made in the client, with no user text; token usage and finish reason
  from Bedrock and the Claude API. Diagram: [How it fits together](#how-it-fits-together) (the span note).
- **[Secrets read through one injected secret source](../../../../docs/competencies.md#secrets-read-through-one-injected-secret-source):**
  the Claude API key read per request through the injected secret source, by the name `ANTHROPIC_API_KEY_SECRET`
  gives (#272). Diagram: [How it fits together](#how-it-fits-together) (`SecretSource`).

### Planned

- **[Amazon Bedrock as a second service provider behind ServiceProviderClient](../../../../docs/competencies.md#amazon-bedrock-as-a-second-service-provider-behind-serviceproviderclient):**
  - the first Bedrock live check (`live-check`): waits on AWS account verification (Bedrock answers this account with
    `AccessDeniedException`, "Your account is currently being verified", until AWS clears it), then the owner runs it
    with step 2 of tools-infra's
    [Owner steps before spec 012 merges](../../../../tools/infra/README.md#owner-steps-before-spec-012-merges).
    Diagram: [How it fits together](#how-it-fits-together) (`src/providers/bedrock/`).
  - Bedrock calls from the deployed chat service: built in the stack, off behind its deploy flag
    (`-c bedrockEnabled=true`). The model spend cap (demo hardening, #164) and the demo login (#93) it waited on are
    built, so it waits only on the AWS account's verification
    ([ADR 0068](../../../../docs/adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 6).
    Diagram: [How it fits together](#how-it-fits-together) (`src/providers/bedrock/`).
- **[Model token or cost cap (in place of calls)](../../../../docs/competencies.md#model-token-or-cost-cap-in-place-of-calls):**
  token counts in `ClientResponse` from each provider, a follow-up to #164
  ([ADR 0093](../../../../docs/adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md)); today the Bedrock and
  Claude API clients put them only on the `gen_ai` span. Diagram: [How it fits together](#how-it-fits-together).
