import type { BrowserSpanInput } from 'runtime-agnostic-shared-telemetry-contracts';
import { bodyHash } from './body-hash.ts';

export async function postSpans(url: string, spans: readonly BrowserSpanInput[]): Promise<void> {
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
