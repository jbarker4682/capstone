import { BROWSER_SPAN_ATTRIBUTES } from 'runtime-agnostic-shared-telemetry-contracts';
import type { TraceRelay } from './types.ts';

export const ALLOWED_ATTRIBUTES: ReadonlySet<string> = new Set(BROWSER_SPAN_ATTRIBUTES);

// Spans that end close together share one request
export const DEBOUNCE_MS = 1000;

export const TRACE_ID_BYTES = 16;
export const SPAN_ID_BYTES = 8;
export const SESSION_ID_BYTES = 16;

export const RELAYS_MAP = new Map<string, TraceRelay>();

export const SESSION_STATE: { current: string | undefined } = { current: undefined };

export const WEB_VITALS_STATE: { started: boolean } = { started: false };
