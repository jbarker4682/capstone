import type { AttemptSummary, Usage } from '../types.ts';

export type ClaudeAnswer<T> = { attempts: AttemptSummary[] } & ({ ok: true; model: string; result: T; usage: Usage } | { ok: false; problem: string });
