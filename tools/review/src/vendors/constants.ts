import type { Usage } from './types.ts';

// The problem every parser reports for an answer that ran into the output limit.
export const CUT_AT_LIMIT = 'the answer was cut at the output limit';

export const NO_USAGE: Usage = { input: undefined, output: undefined, reasoning: undefined };

// A failed attempt is sent again up to MAX_RETRIES times, as far as its outcome allows, after waits of
// BACKOFF_SECONDS plus up to a second of random jitter: Google's SDK (python-genai _api_client.py L670-686) and
// xAI's example (rate-limits.md L80-91: max_retries=5, wait = 2 ** attempt) (#134).
const MAX_RETRIES = 4;
export const ATTEMPTS = MAX_RETRIES + 1;

// What meta.json adds for an answer, and for a failure with its retry decision.
export const OK_FIELDS = { ok: true, outcome: 'ok', code: null, billed: 'yes', wait_ms: null };
