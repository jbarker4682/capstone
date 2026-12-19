import type { Parsed } from '../vendors/api-attempt.ts';

// The answer every consult seat gives, each round (issue #130). Citations are an anchor plus a verbatim quote,
// checked by quote-check.ts. No minLength or $schema: Gemini ignores the first and the APIs differ on the second,
// so the answer is checked again here against this same object.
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

export type Anchor = { file: string; line_start: number; line_end: number; quote: string };
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Stance = 'agree' | 'disagree' | 'tradeoff' | 'retract';

export type ConsultFinding = {
  finding_kind: 'defect' | 'risk' | 'conflict' | 'missing_coverage';
  severity: Severity;
  title: string;
  body: string;
  file: string;
  line_start: number;
  line_end: number;
  quote: string;
  secondary_anchor: Anchor | null;
  searched_files: string[];
  confidence: number;
  recommendation: string;
};

export type ConsultPosition = { question_id: string; position: string; reasons: string; confidence: number; citations: Anchor[]; changed_by: string[] };

export type ConsultResponse = { item_id: string; stance: Stance; reason: string; anchor: Anchor | null };

export type ConsultAnswer = {
  summary: string;
  findings: ConsultFinding[];
  positions: ConsultPosition[];
  responses: ConsultResponse[];
  missing_context: { what: string; why: string }[];
  needs_experiment: { claim: string; experiment: string }[];
};

type Schema = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSchema(value: unknown): value is Schema {
  return isRecord(value);
}

function numberProblem(value: unknown, schema: Schema, path: string, integer: boolean): string | undefined {
  if (typeof value !== 'number' || (integer && !Number.isInteger(value))) {return `${path} is not ${integer ? 'an integer' : 'a number'}`;}
  const minimum = schema['minimum'];
  const maximum = schema['maximum'];
  if (typeof minimum === 'number' && value < minimum) {return `${path} is below ${minimum}`;}
  if (typeof maximum === 'number' && value > maximum) {return `${path} is above ${maximum}`;}
  return undefined;
}

function objectProblem(value: unknown, schema: Schema, path: string): string | undefined {
  if (!isRecord(value)) {return `${path} is not an object`;}
  const properties = isRecord(schema['properties']) ? schema['properties'] : {};
  const required = Array.isArray(schema['required']) ? schema['required'] : [];
  const missing = required.find((name) => typeof name === 'string' && !(name in value));
  if (typeof missing === 'string') {return `${path}.${missing} is missing`;}
  if (schema['additionalProperties'] === false) {
    const extra = Object.keys(value).find((name) => !(name in properties));
    if (extra !== undefined) {return `${path}.${extra} is not allowed`;}
  }
  for (const [name, inner] of Object.entries(properties)) {
    if (!(name in value) || !isSchema(inner)) {continue;}
    const problem = schemaProblem(value[name], inner, `${path}.${name}`);
    if (problem !== undefined) {return problem;}
  }
  return undefined;
}

function arrayProblem(value: unknown, schema: Schema, path: string): string | undefined {
  if (!Array.isArray(value)) {return `${path} is not a list`;}
  const items = schema['items'];
  if (!isSchema(items)) {return undefined;}
  for (const [index, item] of value.entries()) {
    const problem = schemaProblem(item, items, `${path}[${index}]`);
    if (problem !== undefined) {return problem;}
  }
  return undefined;
}

// The first way `value` breaks `schema`, for the subset of JSON Schema this tool writes (type, enum, required,
// additionalProperties false, minimum, maximum, items, anyOf); undefined when it matches.
export function schemaProblem(value: unknown, schema: Schema, path: string): string | undefined {
  const anyOf = schema['anyOf'];
  if (Array.isArray(anyOf)) {
    return anyOf.some((option) => isSchema(option) && schemaProblem(value, option, path) === undefined) ? undefined : `${path} matches none of its allowed shapes`;
  }
  const allowed = schema['enum'];
  if (Array.isArray(allowed) && !allowed.includes(value)) {return `${path} is not one of ${allowed.join(', ')}`;}
  switch (schema['type']) {
    case 'null':
      return value === null ? undefined : `${path} is not null`;
    case 'string':
      return typeof value === 'string' ? undefined : `${path} is not a string`;
    case 'integer':
      return numberProblem(value, schema, path, true);
    case 'number':
      return numberProblem(value, schema, path, false);
    case 'array':
      return arrayProblem(value, schema, path);
    case 'object':
      return objectProblem(value, schema, path);
    default:
      return undefined;
  }
}

function isConsultAnswer(value: unknown): value is ConsultAnswer {
  return schemaProblem(value, CONSULT_SCHEMA, 'answer') === undefined;
}

// A seat's answer: one JSON object in CONSULT_SCHEMA's shape.
export function parseConsultAnswer(content: string): Parsed<ConsultAnswer> {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch (error) {
    return { ok: false, problem: `the answer is not JSON (${error instanceof Error ? error.message : String(error)})` };
  }
  if (isConsultAnswer(value)) {return { ok: true, result: value };}
  return { ok: false, problem: schemaProblem(value, CONSULT_SCHEMA, 'answer') ?? 'the answer does not match the schema' };
}
