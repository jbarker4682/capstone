import type { z } from 'zod';
import type { BROWSER_SPAN_ATTRIBUTES } from './constants.ts';
import type { browserSpan } from './zod-schemas/trace-payload.ts';

/**
 * One allowed attribute key on a browser span, derived from `BROWSER_SPAN_ATTRIBUTES`.
 * Keeps browser and server allowlists in lockstep without free-text keys.
 */
export type BrowserSpanAttribute = (typeof BROWSER_SPAN_ATTRIBUTES)[number];

/**
 * A browser span as the browser sends it to `POST /traces`.
 * Carries start and end timestamps as nanosecond decimal strings.
 */
export type BrowserSpanInput = z.input<typeof browserSpan>;

/**
 * A browser span as the chat service relay reads it after validation.
 * Carries start and end timestamps parsed into `bigint` nanoseconds.
 */
export type BrowserSpan = z.output<typeof browserSpan>;
