import { createSseParser, type SseEvent } from '../sse-parser.ts';

function parse(chunks: readonly string[]): SseEvent[] {
  const events: SseEvent[] = [];
  const parser = createSseParser((event) => events.push(event));
  for (const chunk of chunks) {parser.push(chunk);}
  return events;
}

describe('createSseParser', () => {
  it('reads named events and skips heartbeat comments', () => {
    expect(parse([': ping\n\n', 'event: progress\ndata: {"phase":"thinking"}\n\n'])).toEqual([
      { name: 'progress', data: '{"phase":"thinking"}' },
    ]);
  });

  it('joins an event split across chunks, including a CR LF split between them', () => {
    expect(parse(['event: ans', 'wer\r', '\ndata: {"a":', '1}\r\n\r\n'])).toEqual([{ name: 'answer', data: '{"a":1}' }]);
  });

  it('joins data lines with a newline and names an unnamed event message', () => {
    expect(parse(['data: one\ndata: two\n\n'])).toEqual([{ name: 'message', data: 'one\ntwo' }]);
  });

  it('keeps an event without its blank line back until the line arrives', () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));
    parser.push('event: error\ndata: {}\n');
    expect(events).toEqual([]);
    parser.push('\n');
    expect(events).toEqual([{ name: 'error', data: '{}' }]);
  });

  it('drops only one space after the colon', () => {
    expect(parse(['data:  two spaces\n\n'])).toEqual([{ name: 'message', data: ' two spaces' }]);
  });
});
