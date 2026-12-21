import { isRecord } from '../../functions/is-record.ts';

type Events =
  | {
      /**
       * The body is a stream.
       * @example true
       */
      readonly ok: true;
      /**
       * Each event's JSON object, in order.
       * @example [{ type: 'response.created' }]
       */
      readonly events: Record<string, unknown>[];
    }
  | {
      /**
       * The body is not a stream of JSON events.
       * @example false
       */
      readonly ok: false;
      /**
       * Why it could not be read.
       * @example 'the reply is not a stream'
       */
      readonly problem: string;
    };

// Server-sent events per WHATWG HTML §9.2.5: lines end at CRLF, LF or CR; blank lines dispatch an event; colon
// lines are comments; multiple `data` lines in one event join with LF before JSON.parse, without the closing
// `[DONE]`.
export function streamEvents(body: string): Events {
  const blocks: string[] = [];
  let dataLines: string[] = [];
  for (const line of body.split(/\r\n|\r|\n/)) {
    if (line === '') {
      if (dataLines.length > 0) {
        blocks.push(dataLines.join('\n').trim());
        dataLines = [];
      }
    } else if (line.startsWith(':')) {
      // Comment line; ignore.
    } else if (line === 'data' || line.startsWith('data:')) {
      const raw = line === 'data' ? '' : line.slice(5);
      dataLines.push(raw.startsWith(' ') ? raw.slice(1) : raw);
    }
  }
  if (dataLines.length > 0) {blocks.push(dataLines.join('\n').trim());}
  if (blocks.length === 0) {return { ok: false, problem: 'the reply is not a stream' };}
  const events: Record<string, unknown>[] = [];
  for (const block of blocks) {
    if (block === '[DONE]') {continue;}
    let event: unknown;
    try {
      event = JSON.parse(block);
    } catch {
      return { ok: false, problem: 'the stream has an event that is not JSON' };
    }
    if (isRecord(event)) {events.push(event);}
  }
  return { ok: true, events };
}
