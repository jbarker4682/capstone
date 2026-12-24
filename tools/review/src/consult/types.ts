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
  readonly consult: string;
  // A calibration asks only the seats named with --seats, round 1 only (#134).
  readonly mode: 'consult' | 'calibration';
  readonly round: number;
  readonly commit: string;
  readonly started: string;
  readonly finished: string;
  // The SHA-256 of every file in the bundle, by path.
  readonly files: Record<string, string>;
  readonly labels: Record<string, string>;
  readonly seats: readonly SeatRecord[];
  summaries: { label: string; summary: string }[];
  findings: LabeledFinding[];
  positions: LabeledPosition[];
  responses: LabeledResponse[];
  missing_context: { label: string; what: string; why: string }[];
  needs_experiment: { label: string; claim: string; experiment: string }[];
  rejected: (Rejection & { label: string })[];
  notes: (Note & { label: string })[];
};

export type Anchor = { readonly file: string; readonly line_start: number; readonly line_end: number; readonly quote: string };
export type Severity = 'critical' | 'high' | 'medium' | 'low';
type Stance = 'agree' | 'disagree' | 'tradeoff' | 'retract';

export type ConsultFinding = {
  readonly finding_kind: 'defect' | 'risk' | 'conflict' | 'missing_coverage';
  readonly severity: Severity;
  readonly title: string;
  readonly body: string;
  readonly file: string;
  readonly line_start: number;
  readonly line_end: number;
  readonly quote: string;
  readonly secondary_anchor: Anchor | null;
  readonly searched_files: readonly string[];
  readonly confidence: number;
  readonly recommendation: string;
};

export type ConsultPosition = { readonly question_id: string; readonly position: string; readonly reasons: string; readonly confidence: number; readonly citations: readonly Anchor[]; readonly changed_by: readonly string[] };

export type ConsultResponse = { readonly item_id: string; readonly stance: Stance; readonly reason: string; readonly anchor: Anchor | null };

export type ConsultAnswer = {
  readonly summary: string;
  readonly findings: readonly ConsultFinding[];
  readonly positions: readonly ConsultPosition[];
  readonly responses: readonly ConsultResponse[];
  readonly missing_context: readonly { what: string; why: string }[];
  readonly needs_experiment: readonly { claim: string; experiment: string }[];
};

export type ConsultQuestion = { readonly id: string; readonly text: string };

type SeatPreflight = { ok: true; claudeVersion?: string | undefined } | { ok: false; problem: string };

type SeatAsk<T> = {
  readonly prompt: Prompt;
  readonly format: AnswerFormat;
  readonly parse: (content: string) => Parsed<T>;
  readonly folder: string;
  readonly cacheKey?: string | undefined;
};

export type SeatAnswer<T> = Answer<T> | ClaudeAnswer<T>;

// The three participants in a consult or critique (#130, #134). Each seat carries its own preflight and handler
// (failure seam 36), so consult-run and critique-run call every seat the same way.
export type Seat = {
  readonly name: string;
  readonly label: string;
  readonly model: string;
  readonly effort: string | undefined;
  readonly efforts: readonly string[];
  readonly preflight: (io: Io) => Promise<SeatPreflight>;
  readonly ask: <T>(io: Io, root: string, input: SeatAsk<T>) => Promise<SeatAnswer<T>>;
};

// A model per seat (by name) and one effort for all three; anything left out keeps the defaults.
export type SeatChoice = {
  readonly models?: Readonly<Record<string, string | undefined>> | undefined;
  readonly effort?: string | undefined;
};

export type Group = 'Open disagreement' | 'Tradeoff' | 'Consensus' | 'Single-model catch' | 'Retracted';

export type Standing = { readonly group: Group; readonly agree: readonly string[]; readonly disagree: readonly string[]; readonly tradeoff: readonly string[] };

// `item` is the rejected item as the seat wrote it, `anchor` the citation that failed when one did, `cited` the
// text of the lines it cites when they exist, and `found_on` the 1-based lines in `anchor.file` where the quote
// actually appears when it is elsewhere in the file (#134, failure seam 25).
export type Rejection = {
  readonly kind: 'finding' | 'position' | 'citation' | 'response';
  readonly title: string;
  readonly reason: string;
  readonly item: ConsultFinding | ConsultPosition | ConsultResponse | Anchor;
  readonly anchor?: Anchor;
  readonly cited?: readonly string[];
  readonly found_on?: readonly number[];
};

// A rule the answer broke that rejects nothing: a question it gave no position on, a changed_by id that names
// no item, or a verbatim quote accepted within LINE_TOLERANCE lines of its cited range (failure seams 26, 28; #134).
export type Note = {
  readonly title: string;
  readonly problem: string;
  readonly anchor?: Anchor;
  readonly cited?: readonly string[];
  readonly found_on?: readonly number[];
};
