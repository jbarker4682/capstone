import { tmpdir } from 'node:os';
import { askClaude, claudeEnv, type ClaudeAnswer } from '../vendors/anthropic/claude-harness.ts';
import { askReviewer, type Answer, type Parsed } from '../vendors/api-attempt.ts';
import type { Io } from '../review-cli.ts';
import type { Prompt } from '../critique/prompt.ts';
import { GEMINI_INTERACTIONS, GROK, readApiKey, type AnswerFormat, type Reviewer } from '../vendors/reviewers.ts';

export type SeatPreflight = { ok: true; claudeVersion?: string | undefined } | { ok: false; problem: string };

export type SeatAsk<T> = {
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

const CLAUDE_DEFAULT_MODEL = 'claude-opus-5-5';
const CLAUDE_DEFAULT_EFFORT = 'high';
// "Opus 5.5, Sonnet 5.5, Haiku 5.5, Opus 5, Sonnet 5, Opus 4.8, and Opus 4.7 | `low`, `medium`, `high`, `xhigh`,
// `max`" (https://code.claude.com/docs/en/model-config.md L607-612; --effort in cli-reference.md L88; C6-1).
const CLAUDE_EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];

function apiSeat(reviewer: Reviewer, model: string, effort: string | undefined): Seat {
  return {
    name: reviewer.name,
    label: reviewer.label,
    model,
    effort,
    efforts: reviewer.efforts,
    preflight: async (io) => {
      const read = await readApiKey(reviewer, io);
      return read.ok ? { ok: true } : { ok: false, problem: `${reviewer.name}: ${read.problem}` };
    },
    ask: (io, root, input) => askReviewer(io, root, { ...input, reviewer, model, effort }),
  };
}

function claudeSeat(model: string, effort: string): Seat {
  return {
    name: 'Claude',
    label: 'Claude (claude -p, subscription)',
    model,
    effort,
    efforts: CLAUDE_EFFORTS,
    preflight: async (io) => {
      const result = await io.run('claude', ['--version'], { cwd: tmpdir(), env: claudeEnv(io.env) });
      if (result.code === 0) {return { ok: true, claudeVersion: result.stdout.trim() };}
      const detail = result.spawnError === undefined ? `claude --version exited ${result.code}: ${result.stderr.trim()}` : `claude could not start: ${result.spawnError.message}`;
      return { ok: false, problem: `Claude: ${detail}` };
    },
    ask: (io, root, input) => askClaude(io, root, { prompt: input.prompt, format: input.format, parse: input.parse, folder: input.folder, model, effort }),
  };
}

export function seatsWith(choice: SeatChoice = {}): Seat[] {
  return [
    // Grok at effort high, with its documented 128,000-token output cap (#134).
    apiSeat(GROK, choice.models?.['Grok'] ?? GROK.defaultModel, choice.effort ?? GROK.defaultEffort),
    // Gemini at thinking level high, with its documented 65,536-token cap (#134).
    apiSeat(GEMINI_INTERACTIONS, choice.models?.['Gemini'] ?? GEMINI_INTERACTIONS.defaultModel, choice.effort ?? GEMINI_INTERACTIONS.defaultEffort),
    claudeSeat(choice.models?.['Claude'] ?? CLAUDE_DEFAULT_MODEL, choice.effort ?? CLAUDE_DEFAULT_EFFORT),
  ];
}

export const CONSULT_SEATS: readonly Seat[] = seatsWith();
