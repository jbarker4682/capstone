import type { LanguageModel } from '../../../../types.ts';

/** Grok 4.7, the Grok seat's model in critique and consult runs. */
export const GROK_4_7: LanguageModel = {
  name: 'grok-4.7',
  disableThinking: false,
  // "`grok-4.7` | `reasoning.effort`: `"low"` / `"medium"` / `"high"` (default) / `"xhigh"`"
  // (https://docs.x.ai/developers/model-capabilities/text/reasoning.md, L145).
  efforts: ['low', 'medium', 'high', 'xhigh'],
};
