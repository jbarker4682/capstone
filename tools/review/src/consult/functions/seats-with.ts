import { tmpdir } from 'node:os';
import { CLAUDE_OPUS_5_5 } from '@jrb-capstone/ai-models';
import { askClaude } from '../../vendors/anthropic/functions/ask-claude.ts';
import { claudeEnv } from '../../vendors/anthropic/functions/claude-env.ts';
import { CLAUDE_DEFAULT_EFFORT, CLAUDE_EFFORTS } from '../../vendors/anthropic/constants.ts';
import { askReviewer } from '../../vendors/functions/ask-reviewer.ts';
import type { ApiReviewAdapter } from '../../vendors/types.ts';
import { readApiKey } from '../../vendors/functions/read-api-key.ts';
import { API_REVIEW_ADAPTERS } from '../../vendors/registry.ts';
import type { Seat, SeatChoice } from '../types.ts';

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
