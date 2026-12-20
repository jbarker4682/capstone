import type { RecordFolder } from '../governance-root/types.ts';

// Format: specs/008-ai-review-agents/contracts/critique-record.md

// Keyed by path relative to the spec folder.
export type Hashes = Record<string, string>;

export type Finding = {
  id: string;
  // Which reviewer raised it; '' in rounds from before there were two reviewers (ADR 0047).
  reviewer: string;
  severity: string;
  title: string;
  location: string;
  resolution: string;
  reason: string;
};

export type Round = { number: number; text: string; findings: Finding[] };

export type ParsedRecord = {
  title: string;
  // Header fields in file order; 'Artifact hashes' holds '' and its values live in `hashes`.
  header: Array<[key: string, value: string]>;
  hashes: Hashes;
  preamble: string;
  rounds: Round[];
};

export type NewRound = {
  reviewer: string;
  model: string;
  date: string;
  reviewedCommit: string;
  inputs: string;
  hashes: Hashes;
  verdict: string;
  summary: string;
  findings: Array<{ reviewer: string; severity: string; title: string; location: string }>;
  // A seat's points below the triage bar (#56): written under ### Notes, never read back as findings.
  notes?: Array<{ reviewer: string; text: string }>;
};

export type Opened = { ok: true; place: RecordFolder } | { ok: false; problems: string[] };
