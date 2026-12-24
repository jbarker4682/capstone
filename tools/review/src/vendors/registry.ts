import type { ApiReviewAdapter } from './types.ts';
import { GEMINI_INTERACTIONS } from './google/interactions-adapter.ts';
import { GROK_RESPONSES } from './x-ai/responses-adapter.ts';

// The composition module for the API review seats: the one place that names each adapter.
// consult/functions/seats-with.ts lists the API seats in this order, before the Claude seat.
export const API_REVIEW_ADAPTERS = {
  grok: GROK_RESPONSES,
  gemini: GEMINI_INTERACTIONS,
} satisfies Record<string, ApiReviewAdapter>;
