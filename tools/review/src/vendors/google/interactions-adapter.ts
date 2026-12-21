import { GEMINI_4_ARGON } from '@jrb-capstone/ai-models';
import type { ApiReviewAdapter } from '../types.ts';
import { geminiErrorDecision } from './functions/gemini-error-decision.ts';
import { parseInteractions } from './functions/parse-interactions.ts';
import { interactionsRequestBody } from './functions/interactions-request-body.ts';

// Google's Interactions API, the Gemini seat's API for critique-run and consult-run (#130, #134). It streams thought
// summaries every few seconds at high effort (#130: one spec 011 brief, 236 s of thinking, no gap over 5 s), where
// the chat endpoint sent nothing for 32 minutes and a network hop dropped the quiet connection (#116).

export const GEMINI_INTERACTIONS: ApiReviewAdapter = {
  name: 'Gemini',
  label: 'Gemini (Google Interactions API)',
  url: 'https://generativelanguage.googleapis.com/v1beta/interactions',
  keyName: 'GEMINI_API_KEY',
  // Google's own APIs take the key as `x-goog-api-key: <key>`.
  keyHeader: 'x-goog-api-key',
  keyHeaderValue: (key) => key,
  defaultModel: GEMINI_4_ARGON,
  // High: "Complex reasoning, hard math and science, and the most difficult code or agent tasks"
  // (https://aistudio.google.com/docs/latest-model.md, thinking levels; #134). The T059 run cut at high was
  // under a 32,768 cap, half the documented one (#132).
  defaultEffort: 'high',
  requestBody: interactionsRequestBody,
  errorDecision: geminiErrorDecision,
  parseReply: parseInteractions,
};
