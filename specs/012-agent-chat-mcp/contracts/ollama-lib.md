> **Draft carried from spec 011, 2026-10-30 (#90).** Unchanged from spec 011's contract; revised when spec 012 starts
> (research R14–R20 replace the answer plan with MCP tools and a presentation plan).

# Contract: ollama-lib

`libs/ollama` (`ollama-lib`, `scope:shared type:adapters runtime:node`). A thin wrapper around the official
`ollama` client (0.6.4, from the catalog) for `chat` ([research.md](../research.md) R4). No prompt, catalog, or
A2UI logic (FR-024), and no `ollama` type in its interface. `src/smoke.ts` is removed.

```ts
interface ModelClientConfig {
  host: string;        // e.g. http://localhost:11434; checked with new URL()
  model: string;       // e.g. qwen3.6:27b
  timeoutMs?: number;  // default 120000
}

interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

interface ModelClient {
  /** One non-streamed reply; `format` is a JSON Schema that constrains the output. */
  chat(request: { messages: ChatMessage[]; format?: object; signal?: AbortSignal }): Promise<string>;
}

function createModelClient(config: ModelClientConfig): ModelClient;

class ModelConfigError extends Error { setting: string }
class ModelUnavailableError extends Error {}   // connection refused or DNS failure
class ModelResponseError extends Error { status: number } // non-2xx or a body without message.content
class ModelTimeoutError extends Error {}       // timeoutMs passed or the caller's signal aborted
```

Requests always send `stream: false`, `think: false`, and `options: { temperature: 0 }`. Unit tests point the
client at a local `node:http` server in the test (no Ollama needed, no mocking of the client).
