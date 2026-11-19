# Contract: `ModelClient` (`runtime-agnostic-shared-model-contracts`, `ollama-lib`, and `platform-shared-bedrock`)

`ModelClient`, `ModelClientConfig`, `ToolDefinition`, `ToolCall`, `ChatMessage`, `ChatResponse`, and `Model*Error` live in `libs/runtime-agnostic/shared/model-contracts` (`runtime-agnostic-shared-model-contracts`, `scope:shared type:contracts runtime:agnostic`). Both `libs/ollama` (`ollama-lib`) and `libs/platform/shared/bedrock` (`platform-shared-bedrock`) implement `ModelClient` (`FR-024`), holding no prompt, catalog, or A2UI logic and leaking no provider SDK types (`ollama` or `@aws-sdk/client-bedrock-runtime`).

## Terms

- **Amazon Bedrock, Converse API, JSON Schema, tool call, span, span kind, semantic conventions (OpenTelemetry), A2UI:** see [docs/glossary.md](../../../docs/glossary.md).
- **Adapter:** a library that maps one provider's SDK (its client library) onto `ModelClient`.
- **Ollama:** a local server that runs open models.
- **`gen_ai` attributes:** OpenTelemetry's standard names for a model call: operation, provider, model, token counts, and why the reply ended (finish reasons).
- **`AbortSignal`:** the standard JavaScript signal that cancels a request.

```ts
export interface ModelClientConfig {
  model: string;
  timeoutMs?: number; // default 120000
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON Schema
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: unknown; // validated by agent host against tool schema before execution
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; toolName: string; content: string };

export interface ChatResponse {
  content: string;
  toolCalls: ToolCall[];
}

export interface ModelClient {
  chat(request: {
    messages: ChatMessage[];
    tools?: ToolDefinition[];
    format?: Record<string, unknown>; // JSON Schema for Phase 2 (never sent with tools)
    signal?: AbortSignal;
  }): Promise<ChatResponse>;
}
```

## Observability (`gen_ai` spans)

Both adapters wrap `chat()` in a `chat <model>` client span via `platform-shared-tracing` with:
- `gen_ai.operation.name = 'chat'`
- `gen_ai.provider.name = 'ollama' | 'aws.bedrock'` (`aws.bedrock` is the convention's value for Bedrock)
- `gen_ai.request.model = config.model`
- Bedrock only, from each reply when Bedrock reports them: `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, and `gen_ai.response.finish_reasons`
- No prompt, tool argument, or reply text on span attributes (`FR-041`, `ADR 0079`).

## Error classes

- `ModelConfigError` (invalid host/region/model at construction)
- `ModelUnavailableError` (connection refused, DNS failure, or Bedrock endpoint unreachable)
- `ModelResponseError` (non-2xx / malformed provider response)
- `ModelTimeoutError` (`timeoutMs` or caller `AbortSignal` triggered)
