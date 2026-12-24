import { DEFAULT_PROMPT_MAX_LENGTH } from 'runtime-agnostic-chat-contracts';

/**
 * Why a prompt can't be sent, in words for the user, or undefined when it can. The service checks the same rules
 * and refuses with `400 invalid_prompt` (spec 012 FR-019).
 */
export function promptIssue(prompt: string, maxLength = DEFAULT_PROMPT_MAX_LENGTH): string | undefined {
  if (prompt.trim() === '') {return 'Type a question';}
  if (prompt.length > maxLength) {return `Questions can be at most ${maxLength} characters`;}
  return undefined;
}
