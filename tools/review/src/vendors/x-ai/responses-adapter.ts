import { GROK_4_7 } from '@jrb-capstone/ai-models';
import type { ApiReviewAdapter } from '../types.ts';
import { httpDecision } from './functions/http-decision.ts';
import { parseResponses } from './functions/parse-responses.ts';
import { responsesRequestBody } from './functions/responses-request-body.ts';

// xAI's Responses API, the Grok seat's API for critique-run and consult-run. It streams reasoning summaries while the
// model thinks; Grok's chat completions sent nothing for about 15 minutes, and a network hop dropped the quiet
// connection (#116).

export const GROK_RESPONSES: ApiReviewAdapter = {
  name: 'Grok',
  label: 'Grok (xAI API)',
  url: 'https://api.x.ai/v1/responses',
  keyName: 'XAI_API_KEY',
  // OpenAI-style APIs take the key as `Authorization: Bearer <key>`.
  keyHeader: 'Authorization',
  keyHeaderValue: (key) => `Bearer ${key}`,
  defaultModel: GROK_4_7,
  // "`grok-4.7` defaults to `"high"` … Set the effort explicitly on every request so a default never decides your
  // result" (https://docs.x.ai/developers/model-capabilities/text/best-practices.md L253; reasoning.md L28, L38; #134).
  defaultEffort: 'high',
  requestBody: responsesRequestBody,
  errorDecision: httpDecision,
  parseReply: parseResponses,
};
