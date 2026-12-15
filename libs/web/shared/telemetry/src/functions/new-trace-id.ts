import { TRACE_ID_BYTES } from '../constants.ts';
import { randomId } from './random-id.ts';

/** A new trace id: 16 random bytes as 32 hex digits. */
export function newTraceId(): string {
  return randomId(TRACE_ID_BYTES);
}
