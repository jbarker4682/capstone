import { seatsWith } from './functions/seats-with.ts';
import type { Seat } from './types.ts';

// The answer every consult seat gives, each round (issue #130). Citations are an anchor plus a verbatim quote,
// checked by functions/check-answer.ts. No minLength or $schema: Gemini ignores the first and the APIs differ on the
// second, so functions/parse-consult-answer.ts checks the answer again against this same object.
const ANCHOR = {
  type: 'object',
  additionalProperties: false,
  required: ['file', 'line_start', 'line_end', 'quote'],
  properties: {
    file: { type: 'string' },
    line_start: { type: 'integer', minimum: 1 },
    line_end: { type: 'integer', minimum: 1 },
    quote: { type: 'string' },
  },
} as const;

const NULLABLE_ANCHOR = { anyOf: [ANCHOR, { type: 'null' }] } as const;

const CONFIDENCE = { type: 'number', minimum: 0, maximum: 1 } as const;

const TEXT = { type: 'string' } as const;

export const CONSULT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'findings', 'positions', 'responses', 'missing_context', 'needs_experiment'],
  properties: {
    summary: TEXT,
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['finding_kind', 'severity', 'title', 'body', 'file', 'line_start', 'line_end', 'quote', 'secondary_anchor', 'searched_files', 'confidence', 'recommendation'],
        properties: {
          finding_kind: { type: 'string', enum: ['defect', 'risk', 'conflict', 'missing_coverage'] },
          severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
          title: TEXT,
          body: TEXT,
          file: TEXT,
          line_start: { type: 'integer', minimum: 1 },
          line_end: { type: 'integer', minimum: 1 },
          quote: TEXT,
          secondary_anchor: NULLABLE_ANCHOR,
          searched_files: { type: 'array', items: TEXT },
          confidence: CONFIDENCE,
          recommendation: TEXT,
        },
      },
    },
    positions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['question_id', 'position', 'reasons', 'confidence', 'citations', 'changed_by'],
        properties: {
          question_id: TEXT,
          position: TEXT,
          reasons: TEXT,
          confidence: CONFIDENCE,
          citations: { type: 'array', items: ANCHOR },
          // The ids of the items that made this seat change its position since its last round; empty otherwise.
          changed_by: { type: 'array', items: TEXT },
        },
      },
    },
    responses: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['item_id', 'stance', 'reason', 'anchor'],
        properties: {
          item_id: TEXT,
          stance: { type: 'string', enum: ['agree', 'disagree', 'tradeoff', 'retract'] },
          reason: TEXT,
          anchor: NULLABLE_ANCHOR,
        },
      },
    },
    missing_context: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['what', 'why'], properties: { what: TEXT, why: TEXT } },
    },
    needs_experiment: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['claim', 'experiment'], properties: { claim: TEXT, experiment: TEXT } },
    },
  },
} as const;

export const CONSULT_SEATS: readonly Seat[] = seatsWith();

export const MAX_ROUNDS = [2, 3];
