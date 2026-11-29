import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { randomSource } from 'tools-test-isolated/generate';
import { SEEDS } from '../../../tests/support/generated-data.ts';
import { cookieValue } from '../cookie-value.ts';

function request(headers: Record<string, string>): IncomingMessage {
  const message = new IncomingMessage(new Socket());
  message.headers = headers;
  return message;
}

// Generated names and values: the reader works for any cookie an option names, never for one option's
describe.each(SEEDS)('cookieValue (seed %i)', (seed) => {
  const random = randomSource(seed);
  const name = random.key();
  const value = random.key();
  const longer = `${name}x`;

  it('reads the named cookie among others, trimmed', () => {
    expect(cookieValue(request({ cookie: `${longer}=1;  ${name}=${value} ; ${longer}y=2` }), name)).toBe(value);
  });

  it.each([
    ['no cookie header', {}],
    ['only a cookie whose name starts with it', { cookie: `${longer}=${value}` }],
    ['an empty cookie', { cookie: `${name}=` }],
    ['a pair without a value', { cookie: name }],
  ])('gives nothing for %s', (_case, headers) => {
    expect(cookieValue(request(headers), name)).toBeUndefined();
  });

  it('reads the first of two cookies with the name', () => {
    expect(cookieValue(request({ cookie: `${name}=${value}; ${name}=${random.misspell(value)}` }), name)).toBe(value);
  });
});
