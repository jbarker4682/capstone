import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAttempt } from '../open-attempt.ts';

describe('openAttempt', () => {
  it('appends each chunk and each event as it comes, with the wall and monotonic time', () => {
    const seat = join(mkdtempSync(join(tmpdir(), 'attempt-')), 'raw/round-1/grok');
    const files = openAttempt(seat, 2);
    files.write('request.json', '{}');
    files.append('reply.sse', 'data: 1\n\n');
    files.event('data', { bytes: 10 });
    files.append('reply.sse', 'data: 2\n\n');
    files.event('end');
    expect(files.folder).toBe(join(seat, 'attempt-2'));
    expect(readFileSync(join(files.folder, 'reply.sse'), 'utf8')).toBe('data: 1\n\ndata: 2\n\n');
    const events = readFileSync(join(files.folder, 'events.jsonl'), 'utf8').trim().split('\n').map((line): unknown => JSON.parse(line));
    expect(events).toEqual([
      { type: 'data', wall: expect.any(String), monotonic_ms: expect.any(Number), bytes: 10 },
      { type: 'end', wall: expect.any(String), monotonic_ms: expect.any(Number) },
    ]);
  });
});
