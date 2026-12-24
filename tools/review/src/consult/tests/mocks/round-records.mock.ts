import type { AttemptSummary } from '../../../vendors/types.ts';
import type { LabeledFinding, LabeledPosition, LabeledResponse, RoundRecord } from '../../types.ts';

export function labeledFinding(id: string, label: string, round: number, change: Partial<LabeledFinding> = {}): LabeledFinding {
  return {
    id,
    label,
    round,
    finding_kind: 'defect',
    severity: 'medium',
    title: `Finding ${id}`,
    body: `Body of ${id}.`,
    file: 'brief.md',
    line_start: 1,
    line_end: 1,
    quote: 'brief',
    secondary_anchor: null,
    searched_files: [],
    confidence: 0.5,
    recommendation: `Fix ${id}.`,
    ...change,
  };
}

export function position(label: string, round: number, text: string, changedBy: string[] = []): LabeledPosition {
  return { id: `${label}:Q1`, label, round, question_id: 'Q1', position: text, reasons: `Reasons for ${text}`, confidence: 0.6, citations: [], changed_by: changedBy };
}

export function response(label: string, round: number, itemId: string, stance: LabeledResponse['stance']): LabeledResponse {
  return { label, round, item_id: itemId, stance, reason: `${label} says ${stance}.`, anchor: stance === 'retract' ? { file: 'brief.md', line_start: 1, line_end: 1, quote: 'brief' } : null };
}

// One attempt that took `seconds`.
export function tried(seat: string, seconds: number): AttemptSummary[] {
  return [{ attempt: 1, folder: `raw/round-1/${seat}/attempt-1`, seconds }];
}

export function round(number: number, change: Partial<RoundRecord> = {}): RoundRecord {
  return {
    consult: 'Sample',
    mode: 'consult',
    round: number,
    commit: 'c'.repeat(40),
    started: `2026-11-06T0${number}:00:00.000Z`,
    finished: `2026-11-06T0${number}:10:00.000Z`,
    files: { 'brief.md': 'h' },
    labels: { A: 'Grok', B: 'Gemini', C: 'Claude' },
    seats: [
      { label: 'A', seat: 'Grok', requested_model: 'grok-4.7', model: 'grok-4.7', effort: 'high', attempts: tried('grok', 600), seconds: 600, ok: true, usage: { input: 1, output: 1, reasoning: 1 } },
      { label: 'B', seat: 'Gemini', requested_model: 'gemini-4-argon', model: 'gemini-4-argon', effort: 'high', attempts: tried('gemini', 300), seconds: 300, ok: true, usage: { input: 1, output: 1, reasoning: 1 } },
      { label: 'C', seat: 'Claude', requested_model: 'claude-opus-5-5', model: 'claude-opus-5-5', effort: 'high', attempts: tried('claude', 200), seconds: 200, ok: true, usage: { input: 1, output: 1, reasoning: 1 } },
    ],
    summaries: [],
    findings: [],
    positions: [],
    responses: [],
    missing_context: [],
    needs_experiment: [],
    rejected: [],
    notes: [],
    ...change,
  };
}
