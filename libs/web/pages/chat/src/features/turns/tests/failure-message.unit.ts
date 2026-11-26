import { errorBody, turnStatus } from 'runtime-agnostic-chat-contracts';
import { failureMessage } from '../failure-message.ts';

// Every failure the contracts can report, read from them so a new code is covered the day it is added
const FAILURES = [...turnStatus.exclude(['answered']).options, ...errorBody.shape.error.options];

describe('failureMessage', () => {
  it.each(FAILURES)('tells the user about %s in plain words, never the code itself', (failure) => {
    const message = failureMessage(failure);
    expect(message.trim()).not.toBe('');
    expect(message).not.toContain(failure);
  });
});
