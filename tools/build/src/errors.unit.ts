import { formatError } from './errors.ts';

describe('formatError', () => {
  it('prints a plain error message', () => {
    expect(formatError(new Error('usage: build <web|node>'))).toBe('usage: build <web|node>');
  });

  it('prints each wrapped bundler error without colour codes or stacks', () => {
    const wrapped = Object.assign(new Error('Build failed with 2 errors:\n\n[plugin x]\n    at stack'), {
      errors: [new Error('first message'), new Error('\u001b[31m[UNRESOLVED_IMPORT] \u001b[0mCould not resolve\n')],
    });
    expect(formatError(wrapped)).toBe('first message\n[UNRESOLVED_IMPORT] Could not resolve');
  });

  it('prints non-errors as text', () => {
    expect(formatError('boom')).toBe('boom');
  });
});
