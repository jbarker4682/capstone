import { MAX_TRACE_SPANS, type BrowserSpanInput } from 'runtime-agnostic-shared-telemetry-contracts';
import { DEBOUNCE_MS } from '../constants.ts';
import type { TraceRelay } from '../types.ts';
import { postSpans } from './post-spans.ts';

export function createRelay(url: string): TraceRelay {
  let buffer: BrowserSpanInput[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = async (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    const spans = buffer;
    buffer = [];
    const parts: BrowserSpanInput[][] = [];

    for (let i = 0; i < spans.length; i += MAX_TRACE_SPANS) {
      parts.push(spans.slice(i, i + MAX_TRACE_SPANS));
    }

    await Promise.all(parts.map((part) => postSpans(url, part)));
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        void flush();
      }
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
