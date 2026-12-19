// The provider-neutral model interface every adapter implements (spec 012 contracts/ollama-lib.md, FR-024)

export interface ModelClientConfig {
  /** e.g. qwen3.6:27b */
  model: string;
  /** Default 120000. */
  timeoutMs?: number;
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** A JSON Schema for the tool's arguments. */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** Checked by the agent host against the tool's schema before the tool runs. */
  arguments: unknown;
}

export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; toolName: string; content: string };

export interface ChatRequest {
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  /** A JSON Schema that constrains the reply; never sent with `tools`. */
  format?: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface ChatResponse {
  content: string;
  toolCalls: ToolCall[];
}

export interface ModelClient {
  /** One non-streamed reply: its text and the tool calls it asks for. */
  chat(request: ChatRequest): Promise<ChatResponse>;
}
