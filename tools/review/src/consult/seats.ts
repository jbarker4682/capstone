import { tmpdir } from 'node:os';
import { CLAUDE_OPUS_5_5 } from '@jrb-capstone/ai-models';
import { askClaude, CLAUDE_EFFORTS, claudeEnv, type ClaudeAnswer } from '../vendors/anthropic/claude-harness.ts';
import { askReviewer, type Answer, type Parsed } from '../vendors/api-attempt.ts';
import type { Io } from '../types.ts';
import type { Prompt } from '../prompt-files.ts';
import { readApiKey, type AnswerFormat, type ApiReviewAdapter } from '../vendors/api-adapter.ts';
import { API_REVIEW_ADAPTERS } from '../vendors/registry.ts';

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

const CLAUDE_DEFAULT_EFFORT = 'high';

// The effort levels are the default model's documented ones; any other is refused before a request (#134, failure
// seam 32).
function apiSeat(adapter: ApiReviewAdapter, model: string, effort: string | undefined): Seat {
  return {
    name: adapter.name,
    label: adapter.label,
    model,
    effort,
    efforts: adapter.defaultModel.efforts ?? [],
    preflight: async (io) => {
      const read = await readApiKey(adapter, io);
      return read.ok ? { ok: true } : { ok: false, problem: `${adapter.name}: ${read.problem}` };
    },
    ask: (io, root, input) => askReviewer(io, root, { ...input, adapter, model, effort }),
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
  // Each API seat at its adapter's default model and effort (high, with each API's documented output cap; #134),
  // then the Claude seat.
  return [
    ...Object.values(API_REVIEW_ADAPTERS).map((adapter) =>
      apiSeat(adapter, choice.models?.[adapter.name] ?? adapter.defaultModel.name, choice.effort ?? adapter.defaultEffort),
    ),
    claudeSeat(choice.models?.['Claude'] ?? CLAUDE_OPUS_5_5.name, choice.effort ?? CLAUDE_DEFAULT_EFFORT),
  ];
}

export const CONSULT_SEATS: readonly Seat[] = seatsWith();
