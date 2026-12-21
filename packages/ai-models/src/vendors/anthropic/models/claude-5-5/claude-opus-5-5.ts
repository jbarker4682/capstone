import type { LanguageModel } from '../../../../types.ts';

/**
 * Claude Opus 5.5, the Claude seat's model in critique and consult runs. Thinking off for a chat loop, as for every
 * model the agent loop replays turns to. No effort list: the one cited today is the Claude Code CLI's `--effort`, a
 * harness setting that stays with the Claude harness in tools-review.
 */
export const CLAUDE_OPUS_5_5: LanguageModel = { name: 'claude-opus-5-5', disableThinking: true };
