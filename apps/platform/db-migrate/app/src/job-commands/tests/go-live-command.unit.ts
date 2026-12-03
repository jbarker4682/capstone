import { randomBytes } from 'node:crypto';
import { liveMessage } from '../go-live-command.ts';

describe('liveMessage', () => {
  const since = new Date().toISOString();
  const traceId = randomBytes(16).toString('hex');

  it('says the run marked the tenant live, and when', () => {
    expect(liveMessage('demo', { already: false, since, traceId })).toBe(`demo marked live at ${since}`);
  });

  it('says an earlier run marked it, and when', () => {
    expect(liveMessage('demo', { already: true, since, traceId })).toBe(`demo already live since ${since}`);
  });
});
