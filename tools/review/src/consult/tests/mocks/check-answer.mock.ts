import { manifestOf } from '../../../functions/manifest-of.ts';
import type { ConsultFinding } from '../../types.ts';

export const manifest = manifestOf([
  { name: 'plan.md', text: '# Plan\nStep 1: store every reading.\nStep 2: delete old readings.\n' },
  { name: 'spec.md', text: '# Spec\nReadings are kept for a year.' },
  // A quote on line 5 only, so citations of lines 3 to 7 are within 2 lines of it and line 1 is not.
  { name: 'brief.md', text: 'Line 1\nLine 2\nLine 3\nLine 4\ntarget quote on line 5\nLine 6\nLine 7\n' },
]);

export const target = (line: number) => ({ file: 'brief.md', line_start: line, line_end: line, quote: 'target quote on line 5' });

export const anchor = (change: Partial<{ file: string; line_start: number; line_end: number; quote: string }> = {}) => ({ file: 'plan.md', line_start: 2, line_end: 3, quote: 'delete old readings', ...change });

export function consultFinding(change: Partial<ConsultFinding> = {}): ConsultFinding {
  return {
    finding_kind: 'conflict',
    severity: 'high',
    title: 'Deletion contradicts retention',
    body: 'The plan deletes what the spec keeps.',
    ...anchor(),
    secondary_anchor: null,
    searched_files: [],
    confidence: 0.8,
    recommendation: 'Keep readings for a year.',
    ...change,
  };
}
