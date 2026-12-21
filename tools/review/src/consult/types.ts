import type { Prompt, Parsed, Io } from '../types.ts';
import type { ClaudeAnswer } from '../vendors/anthropic/types.ts';
import type { Answer, AnswerFormat, AttemptSummary, Usage } from '../vendors/types.ts';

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

export type Anchor = { file: string; line_start: number; line_end: number; quote: string };
export type Severity = 'critical' | 'high' | 'medium' | 'low';
type Stance = 'agree' | 'disagree' | 'tradeoff' | 'retract';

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

export type ConsultQuestion = { id: string; text: string };

type SeatPreflight = { ok: true; claudeVersion?: string | undefined } | { ok: false; problem: string };

type SeatAsk<T> = {
  prompt: Prompt;
  format: AnswerFormat;
  parse: (content: string) => Parsed<T>;
  folder: string;
  cacheKey?: string | undefined;
};

export type SeatAnswer<T> = Answer<T> | ClaudeAnswer<T>;

// The three participants in a consult or critique (#130, #134). Each seat carries its own preflight and handler
// (failure seam 36), so consult-run and critique-run call every seat the same way.
export type Seat = {
  name: string;
  label: string;
  model: string;
  effort: string | undefined;
  efforts: readonly string[];
  preflight: (io: Io) => Promise<SeatPreflight>;
  ask: <T>(io: Io, root: string, input: SeatAsk<T>) => Promise<SeatAnswer<T>>;
};

// A model per seat (by name) and one effort for all three; anything left out keeps the defaults.
export type SeatChoice = {
  models?: Readonly<Record<string, string | undefined>> | undefined;
  effort?: string | undefined;
};

export type Group = 'Open disagreement' | 'Tradeoff' | 'Consensus' | 'Single-model catch' | 'Retracted';

export type Standing = { group: Group; agree: string[]; disagree: string[]; tradeoff: string[] };

// `item` is the rejected item as the seat wrote it, `anchor` the citation that failed when one did, `cited` the
// text of the lines it cites when they exist, and `found_on` the 1-based lines in `anchor.file` where the quote
// actually appears when it is elsewhere in the file (#134, failure seam 25).
export type Rejection = {
  kind: 'finding' | 'position' | 'citation' | 'response';
  title: string;
  reason: string;
  item: ConsultFinding | ConsultPosition | ConsultResponse | Anchor;
  anchor?: Anchor;
  cited?: string[];
  found_on?: number[];
};

// A rule the answer broke that rejects nothing: a question it gave no position on, a changed_by id that names
// no item, or a verbatim quote accepted within LINE_TOLERANCE lines of its cited range (failure seams 26, 28; #134).
export type Note = {
  title: string;
  problem: string;
  anchor?: Anchor;
  cited?: string[];
  found_on?: number[];
};
