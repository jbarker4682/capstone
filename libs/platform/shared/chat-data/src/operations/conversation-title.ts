/** The longest title a conversation keeps (contracts/answer-plan.md: a plan's title is 1 to 80 characters). */
export const TITLE_MAX_LENGTH = 80;

/** A prompt as a conversation title, when no valid plan named one: trimmed and cut to the title length. */
export function conversationTitle(prompt: string): string {
  return [...prompt.trim()].slice(0, TITLE_MAX_LENGTH).join('').trim();
}
