import type { AttemptSummary } from '../vendors/api-attempt.ts';
import type { ConsultFinding, ConsultPosition, ConsultResponse } from './schema.ts';
import type { Note, Rejection } from '../quote-check.ts';
import type { Usage } from '../vendors/api-adapter.ts';

// One round of a consult as round-<n>.json records it (#130): who answered, what passed the quote check, and
// what was rejected and why. Items carry the anonymous label of the seat that wrote them; `labels` maps each
// label back to the real seat.

export type LabeledFinding = ConsultFinding & { id: string; label: string; round: number };
export type LabeledPosition = ConsultPosition & { id: string; label: string; round: number };
export type LabeledResponse = ConsultResponse & { label: string; round: number };

// `model` is the model that answered (the requested one when none did); `attempts` lists every attempt with the
// folder that holds its data (#134).
export type SeatRecord = { label: string; seat: string; requested_model: string; model: string; effort: string; attempts: AttemptSummary[]; seconds: number } & ({ ok: true; usage: Usage } | { ok: false; problem: string });

export type RoundRecord = {
  consult: string;
  // A calibration asks only the seats named with --seats, round 1 only (#134).
  mode: 'consult' | 'calibration';
  round: number;
  commit: string;
  started: string;
  finished: string;
  // The SHA-256 of every file in the bundle, by path.
  files: Record<string, string>;
  labels: Record<string, string>;
  seats: SeatRecord[];
  summaries: { label: string; summary: string }[];
  findings: LabeledFinding[];
  positions: LabeledPosition[];
  responses: LabeledResponse[];
  missing_context: { label: string; what: string; why: string }[];
  needs_experiment: { label: string; claim: string; experiment: string }[];
  rejected: (Rejection & { label: string })[];
  notes: (Note & { label: string })[];
};
