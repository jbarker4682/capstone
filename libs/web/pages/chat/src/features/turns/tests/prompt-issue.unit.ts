import { DEFAULT_PROMPT_MAX_LENGTH } from 'runtime-agnostic-chat-contracts';
import { failureMessage } from '../failure-message.ts';
import { promptIssue } from '../prompt-issue.ts';

describe('promptIssue', () => {
  it.each(['', '   ', '\n\t'])('asks for a question when the prompt is %j', (prompt) => {
    expect(promptIssue(prompt)).toBe('Type a question');
  });

  it("allows a prompt at the service's default limit and names the limit just past it", () => {
    expect(promptIssue('a'.repeat(DEFAULT_PROMPT_MAX_LENGTH))).toBeUndefined();
    expect(promptIssue('a'.repeat(DEFAULT_PROMPT_MAX_LENGTH + 1))).toBe(`Questions can be at most ${DEFAULT_PROMPT_MAX_LENGTH} characters`);
  });
});

const FAILURES: Parameters<typeof failureMessage>[0][] = ['failed', 'timed_out', 'refused', 'aborted', 'not_found', 'rate_limit_exceeded', 'daily_limit_reached', 'network', 'invalid_response'];

describe('failureMessage', () => {
  it.each(FAILURES)(
    '%s gets plain words without its code',
    (failure) => {
      const message = failureMessage(failure);
      expect(message).not.toContain(failure);
      expect(message.length).toBeGreaterThan(0);
    },
  );
});
