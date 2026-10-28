import { redact } from '../redact.ts';

describe('redact', () => {
  it('removes the password from a message that contains the full url', () => {
    const url = 'postgres://app:p%40ss%2Fword@localhost:5432/app';
    const result = redact(`could not connect to ${url}`, url);
    expect(result).not.toContain('p%40ss%2Fword');
    expect(result).toContain('postgres://app:***@localhost:5432/app');
  });

  it('removes the decoded form of the password', () => {
    const url = 'postgres://app:p%40ss%2Fword@localhost/app';
    expect(redact('password p@ss/word was rejected', url)).toBe('password *** was rejected');
  });

  it('leaves the text unchanged when the url has no password', () => {
    expect(redact('some message', 'postgres://app@localhost/app')).toBe('some message');
  });

  it('leaves the text unchanged when the url does not parse', () => {
    expect(redact('some message', 'not a url')).toBe('some message');
  });
});
