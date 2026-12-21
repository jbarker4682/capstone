import type { LanguageModel } from '../../../../types.ts';

/** Gemini 4 Argon, the Gemini seat's model in critique and consult runs. */
export const GEMINI_4_ARGON: LanguageModel = {
  name: 'gemini-4-argon',
  disableThinking: false,
  // "gemini-4-argon | On (medium) | low, medium, high" (https://aistudio.google.com/docs/thinking.md, L644).
  efforts: ['low', 'medium', 'high'],
};
