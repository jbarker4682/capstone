import type { Parsed } from '../../types.ts';
import { CONSULT_SCHEMA } from '../constants.ts';
import type { ConsultAnswer } from '../types.ts';
import { schemaProblem } from './schema-problem.ts';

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
