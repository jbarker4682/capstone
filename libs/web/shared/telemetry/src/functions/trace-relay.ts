import { RELAYS_MAP } from '../constants.ts';
import type { TraceRelay } from '../types.ts';
import { createRelay } from './create-relay.ts';

/**
 * The relay for one URL, made once per URL for the page's lifetime, so every caller of the same URL (the host's Web
 * Vitals, the chat page's turns) shares one buffer and one `visibilitychange` listener.
 */
export function traceRelay(url: string): TraceRelay {
  let relay = RELAYS_MAP.get(url);

  if (relay === undefined) {
    relay = createRelay(url);
    RELAYS_MAP.set(url, relay);
  }

  return relay;
}
