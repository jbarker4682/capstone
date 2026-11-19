# platform-shared-bedrock

The Amazon Bedrock model adapter (spec 012 T029): a client for one model on Bedrock's Converse API that implements
`ModelClient` from `runtime-agnostic-shared-model-contracts`, the interface `ollama-lib` also implements, so
`platform-chat-app` calls either provider the same way (spec 012 research R1). It returns the reply's text and the
tool calls the model asks for, and no AWS SDK type appears in its interface. It holds no prompt, catalog or plan
logic (FR-012, FR-024). It is an adapter (`scope:shared`, `type:adapters`, `runtime:node`). `platform-chat-app` builds
it when `MODEL_PROVIDER=bedrock` (spec 012 T030, its `src/model.ts`).

What it does, in short:

- one Converse call per `chat` request; the tool phase sends tools and gets tool calls back, the plan phase sends a
  JSON Schema as `outputConfig.textFormat` and gets JSON text back (structured output);
- thinking off when the caller asks (`disableThinking`), as the chat service does for Claude;
- one `gen_ai` client span per call, with `gen_ai.provider.name: aws.bedrock`, token usage and the finish reason, and
  no user text;
- three error classes for the caller to tell apart: timeout, Bedrock's answer, no connection.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/3e2e1641-d7a4-45da-9e20-85de4b2ee777/diagrams/f9450883-4314-4085-adcf-a4017f7fea3b/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant Turn as runTurn (platform-chat-app)
  participant Adapter as createBedrockModelClient (platform-shared-bedrock)
  participant SDK as BedrockRuntimeClient (AWS SDK)
  participant Bedrock as bedrock-runtime (AWS)
  Turn->>Adapter: chat with messages and tools (tool phase), or messages and format (plan phase)
  Adapter->>Adapter: refuse format with tools, a bad tool name, non-object arguments (ModelConfigError, no request)
  Adapter->>SDK: ConverseCommand: system, merged messages, toolConfig or outputConfig.textFormat, maxTokens, temperature 0, thinking off when set
  SDK->>Bedrock: POST /model/{modelId}/converse over HTTP/2, signed with SigV4
  Bedrock-->>SDK: output.message, stopReason, usage
  SDK-->>Adapter: the reply, or a service error with its HTTP status
  Adapter-->>Turn: content and toolCalls with Bedrock's toolUseIds, or a Model*Error
  Note over Adapter: one client span per call: gen_ai attributes, token usage, finish reason, no prompt or reply text
```

## Exports

| Export | Purpose |
|---|---|
| `createBedrockModelClient(config)` | checks the settings and returns a `ModelClient`; one `BedrockRuntimeClient` per call of this function |
| `BedrockClientConfig` | the argument: `ModelClientConfig` (`model`, `timeoutMs?`, default 120000) plus `region?`, `endpoint?`, `maxTokens?` (default 4096), `maxAttempts?` and `disableThinking?` |

`ModelClient`, its message, request, response and tool types, and the four `Model*Error` classes are in
`runtime-agnostic-shared-model-contracts`; import them from there.

```ts
import { createBedrockModelClient } from 'platform-shared-bedrock';

const model = createBedrockModelClient({ model: 'us.anthropic.claude-haiku-5-5', disableThinking: true });

// Rejects with ModelTimeoutError, ModelResponseError, or ModelUnavailableError
const { content, toolCalls } = await model.chat({ messages: [{ role: 'user', content: 'Hello' }] });
```

## Request and reply

Every request sends `inferenceConfig { maxTokens, temperature: 0 }`.

| `ModelClient` side | Converse side |
|---|---|
| `system` messages | `system: [{ text }]` |
| `user` message | `{ role: 'user', content: [{ text }] }` |
| `assistant` message | `[{ text }]` (left out when empty) plus one `{ toolUse: { toolUseId, name, input } }` per tool call |
| `tool` message | a `{ toolResult: { toolUseId, content: [{ text }] } }` block in a user message |
| `ToolDefinition` `{ name, description, parameters }` | `toolConfig.tools[].toolSpec { name, description, inputSchema: { json } }` |
| `format` (a JSON Schema) | `outputConfig.textFormat { type: 'json_schema', structure: { jsonSchema: { schema } } }`, the schema as a JSON string |
| `disableThinking: true` | `additionalModelRequestFields: { thinking: { type: 'disabled' } }` |
| `ChatResponse.content` | the reply's text blocks, joined; other blocks (reasoning) are ignored |
| `ChatResponse.toolCalls` | the reply's `toolUse` blocks, keeping Bedrock's `toolUseId`, since the tool result must echo it |

Consecutive messages of one role are merged into one Converse message. The agent loop sends several tool results in
a row, and two user messages in a row in its plan phase; the Converse examples always alternate, so merging is the
safe mapping.

Tool schemas and tool-call arguments are checked to be JSON before they become the SDK's document type; nothing is
cast.

Refused before any request, with `ModelConfigError`:

- at construction: a blank `model` (`setting` `model`), no Region (`region`), an `endpoint` that is not a URL
  (`endpoint`);
- `format` and `tools` in one request (`format`): a turn's tool phase and its plan phase are separate calls
  (ADR 0041);
- a tool name outside Bedrock's `[a-zA-Z0-9_-]{1,64}` (`tools`), or a schema that is not JSON;
- a tool call whose arguments are not a JSON object (`messages`).

## Errors

| Failure | Error the caller gets |
|---|---|
| the timeout passed, or the caller's signal aborted | `ModelTimeoutError`, the SDK's error as `cause` |
| Bedrock answered with an error (throttling, validation, access denied) | `ModelResponseError` with the HTTP status |
| a reply with no `output.message` | `ModelResponseError` with status 200 |
| no connection (refused, DNS, reset: an error code starting with `E`) | `ModelUnavailableError`, the SDK's error as `cause` |
| anything else | the error as thrown, unchanged |

`ModelResponseError` keeps only the status, not Bedrock's message, and has no `cause`. The live check below records
full replies when the message is needed.

The SDK's own retries stay on; the timeout covers them all, through one abort signal made from `timeoutMs` and the
caller's signal.

## Tracing

Each `chat` call is a `chat <model>` client span (through `platform-shared-tracing`), a child of the caller's span,
with the OpenTelemetry generative AI attributes `gen_ai.operation.name: chat`, `gen_ai.provider.name: aws.bedrock`
(the value the Bedrock conventions require) and `gen_ai.request.model`. After a reply it adds
`gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens` and `gen_ai.response.finish_reasons`. No prompt, tool
argument, tool result or reply text is recorded. A failure sets `ERROR` and `error.type` to the error's class.

## Thinking off

Callers in this repo set `disableThinking: true` for Claude models (`platform-chat-app`'s `createModel`, the live
check):

- `ChatMessage` cannot carry a thinking block, so the agent loop's replayed assistant turn would lose it, and Claude
  refuses a replayed turn whose thinking block is missing or changed (HTTP 400).
- Thinking tokens are billed as output tokens.
- It matches `ollama-lib`, which sends `think: false`.

It is a setting rather than always on, because `thinking` is a Claude field and another model family would refuse
it.

## Settings

- **Region:** `region`, else `AWS_REGION`, which Lambda sets. The demo runs in `us-east-1`.
- **Credentials:** the AWS SDK's default credential chain: the Lambda role in AWS, `AWS_PROFILE` or the environment
  locally. This library reads no secret itself.
- **Model:** an inference profile id such as `us.anthropic.claude-haiku-5-5`.
- **Timeout:** the first request with a new output schema can take up to 90 seconds while Bedrock compiles the
  schema (structured-output guide, "Limits"); keep `timeoutMs` at 120000 or more.

## Tests

```bash
pnpm nx run platform-shared-bedrock:lint
pnpm nx run platform-shared-bedrock:typecheck
pnpm nx run platform-shared-bedrock:typecheck-unit
pnpm nx run platform-shared-bedrock:unit
```

- `src/tests/create-bedrock-model-client.unit.ts` points the adapter at a `node:http2` server in the test, a stand-in
  for Bedrock (the SDK's Bedrock runtime client speaks HTTP/2, so a `node:http` server would not do), with fake
  credentials: no AWS call, and the SDK is not mocked. It covers the request mapping both ways, each refusal, each
  error, and the span (with an in-memory provider from `tools-observability`, `captureSpans`).

### Live check (the owner runs it; it costs money)

```bash
AWS_PROFILE=<profile> pnpm nx run platform-shared-bedrock:live-check
```

`live/converse-check.ts` makes three real calls to `us.anthropic.claude-haiku-5-5` in `us-east-1` with thinking off:
a tool call, the same turn replayed with the tool's result, and a `format` call whose reply is checked against its
schema. It writes one record per run to `dist/reports/libs/platform/shared/bedrock/live/`: each call's request, every
HTTP/2 exchange (request headers, status, response headers, raw body), timing, the result or the full error, and
pass or fail. It exits 0 only if all three pass. The `live-check` target is never cached and never runs in
`affected` or CI; `typecheck-unit` covers the script. Its first run also makes the one-time AWS Marketplace
subscription for the model. It runs with the owner's AWS credentials, never the chat service's role.

- **How the raw replies are recorded:** the adapter keeps only an error's HTTP status, so the script listens on
  Node's `node:diagnostics_channel` channels `http2.client.stream.created`, `.finish` and `.error`, which show every
  HTTP/2 request the SDK sends and every reply, without changing the adapter. Each SDK retry is its own exchange.
- **Redacted:** the `authorization` and `x-amz-security-token` request headers (the SigV4 signature and the session
  token) are written as `[redacted]`.
- **Status: not run yet.** It waits on AWS account verification: Bedrock answers this account with
  `AccessDeniedException` ("Your account is currently being verified") until AWS clears it. The owner runs it then.

Contract: [`specs/012-agent-chat-mcp/contracts/ollama-lib.md`](../../../../specs/012-agent-chat-mcp/contracts/ollama-lib.md)
(the `ModelClient` contract both adapters follow).

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: "How it fits together" above (the
Bedrock adapter) and the architecture overview in that file; tracing decision:
[ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md); the chat service in the VPC with a
Bedrock endpoint: [ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md).

- Implemented:
  - The Bedrock adapter behind `ModelClient`: tool calls, structured output through `outputConfig.textFormat`,
    thinking off on request, typed errors, and a `gen_ai` client span with token usage and finish reason (spec 012
    T029, Phase 7 #221, on the spec branch). Diagram: "How it fits together". Row: "Amazon Bedrock as a second model
    provider behind ModelClient; Ollama stays for local runs" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - Used by the chat service when `MODEL_PROVIDER=bedrock` (spec 012 T030, `platform-chat-app`'s `src/model.ts`).
    Diagram: "How it fits together" (`runTurn`). Row: "Amazon Bedrock as a second model provider behind ModelClient;
    Ollama stays for local runs" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - Model spans that carry no user text. Diagram: "How it fits together" (the note on the span). Row: "OpenTelemetry
    traces from browser to chat API to model and SQL, in X-Ray/CloudWatch" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (12-1).
- Planned:
  - The first live check run (`live-check`): waits on AWS account verification for Bedrock, then the owner runs it
    with step 2 of tools-infra's
    [Owner steps before spec 012 merges](../../../../tools/infra/README.md#owner-steps-before-spec-012-merges) (in
    "Chat in the VPC"): 12-1, #164. Diagram: "How it fits together". Row: "Amazon Bedrock as a second model provider
    behind ModelClient; Ollama stays for local runs" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - Bedrock calls from the deployed chat service: built in the stack but off until the spend cap (#164) and login
    (#93) land ([ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 6).
    Row: "Model cost cap for the public demo" in
    [9. Performance and cost](../../../../docs/competencies.md#9-performance-and-cost) (12-1). Diagram: the
    architecture overview in that file.

## Terms

- **Amazon Bedrock, Converse API, structured output, adaptive thinking, inference profile, credential chain:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **Span, span kind, semantic conventions, SigV4, diagnostics channel (Node.js), tool call, JSON Schema:** see the
  glossary.
- **`ModelClient`:** the provider-neutral model interface, in `runtime-agnostic-shared-model-contracts`.
- **Provider-neutral:** names nothing from Ollama or Bedrock.
- **Adapter:** a library that connects the app to something outside it, here a model service.
- **`gen_ai` attributes:** the OpenTelemetry names for facts about a model call (operation, provider, model, token
  counts, why the reply stopped).
- **Finish reason (`stopReason`):** why the model stopped writing, e.g. it finished, hit `maxTokens`, or asked for a
  tool.
- **HTTP/2:** the newer version of HTTP, which sends many requests over one connection; the AWS SDK uses it for
  Bedrock's runtime API.
- **Stand-in (test):** a small local server that answers like the real service, so a test needs no network or account.
- **Redacted:** replaced with a placeholder before it is written, so the record never holds the value.
- **`AccessDeniedException`:** the error AWS returns when a caller may not do what it asked; here, until AWS
  verifies the account for Bedrock.
- **AWS account verification:** a check AWS runs on a new account before it allows some services, Bedrock among them.
- **Ollama:** runs AI models on the developer's own machine; `ollama-lib` is its adapter.
- **OpenTelemetry, X-Ray:** see the glossary. **CloudWatch:** AWS's logs, metrics and alarms.
