import { SPAN_ID_BYTES } from '../constants.ts';
import { randomId } from './random-id.ts';

/** A new span id: 8 random bytes as 16 hex digits. */
export function newSpanId(): string {
  return randomId(SPAN_ID_BYTES);
}
