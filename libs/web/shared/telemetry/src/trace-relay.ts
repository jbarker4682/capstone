import { MAX_TRACE_SPANS, type BrowserSpanInput } from 'runtime-agnostic-shared-telemetry-contracts';
import { bodyHash } from './body-hash.ts';

/** Sends finished browser spans to the chat service's `POST /traces` relay. */
export interface TraceRelay {
  /** Buffers a finished span; it goes out after a short pause, or when the page is hidden. */
  send(span: BrowserSpanInput): void;
  /** Sends every buffered span now. Never rejects. */
  flush(): Promise<void>;
}

// Spans that end close together share one request
const DEBOUNCE_MS = 1000;

const relays = new Map<string, TraceRelay>();

async function post(url: string, spans: readonly BrowserSpanInput[]): Promise<void> {
  const body = JSON.stringify({ spans });
  try {
    // keepalive lets a send started as the page is hidden outlive the page
    await fetch(url, {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json', 'x-amz-content-sha256': await bodyHash(body) },
      body,
    });
  } catch {
    // Telemetry never shows the user an error: a failed or refused (429) send is dropped
  }
}

function createRelay(url: string): TraceRelay {
  let buffer: BrowserSpanInput[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = async (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    const spans = buffer;
    buffer = [];
    const parts: BrowserSpanInput[][] = [];
    for (let i = 0; i < spans.length; i += MAX_TRACE_SPANS) parts.push(spans.slice(i, i + MAX_TRACE_SPANS));
    await Promise.all(parts.map((part) => post(url, part)));
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flush();
    });
  }

  return {
    send: (span) => {
      buffer.push(span);
      timer ??= setTimeout(() => void flush(), DEBOUNCE_MS);
    },
    flush,
  };
}

/**
 * The relay for one URL, made once per URL for the page's lifetime, so every caller of the same URL (the host's Web
 * Vitals, the chat page's turns) shares one buffer and one `visibilitychange` listener.
 */
export function traceRelay(url: string): TraceRelay {
  let relay = relays.get(url);
  if (relay === undefined) {
    relay = createRelay(url);
    relays.set(url, relay);
  }
  return relay;
}
