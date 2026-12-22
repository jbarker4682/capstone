import type { RecordFolder } from '../governance-root/types.ts';

// Format: specs/008-ai-review-agents/contracts/critique-record.md

// Keyed by path relative to the spec folder.
export type Hashes = Record<string, string>;

export type Finding = {
  readonly id: string;
  // Which reviewer raised it; '' in rounds from before there were two reviewers (ADR 0047).
  readonly reviewer: string;
  readonly severity: string;
  readonly title: string;
  readonly location: string;
  readonly resolution: string;
  readonly reason: string;
};

export type Round = { readonly number: number; readonly text: string; readonly findings: readonly Finding[] };

export type ParsedRecord = {
  readonly title: string;
  // Header fields in file order; 'Artifact hashes' holds '' and its values live in `hashes`.
  readonly header: Array<[key: string, value: string]>;
  readonly hashes: Hashes;
  readonly preamble: string;
  readonly rounds: readonly Round[];
};

export type NewRound = {
  readonly reviewer: string;
  readonly model: string;
  readonly date: string;
  readonly reviewedCommit: string;
  readonly inputs: string;
  readonly hashes: Hashes;
  readonly verdict: string;
  readonly summary: string;
  readonly findings: Array<{ reviewer: string; severity: string; title: string; location: string }>;
  // A seat's points below the triage bar (#56): written under ### Notes, never read back as findings.
  readonly notes?: Array<{ reviewer: string; text: string }>;
};

export type Opened = { ok: true; place: RecordFolder } | { ok: false; problems: string[] };
