/** One server-sent event: its `event:` name (`message` when none was given) and its joined `data:` lines. */
export interface SseEvent {
  readonly name: string;
  readonly data: string;
}

export interface SseParser {
  /** Feeds decoded text; complete events go to `onEvent` as soon as their blank line arrives. */
  push(text: string): void;
}

/**
 * The event-stream format (HTML Living Standard, "Server-sent events"), for a body read through `fetch`, since
 * `EventSource` can only GET: lines end in LF, CR LF or CR; a blank line ends an event; a line starting with `:` is a
 * comment (the service's `: ping` heartbeat); one space after the colon is dropped. Only `event` and `data` are used.
 */
export function createSseParser(onEvent: (event: SseEvent) => void): SseParser {
  let buffer = '';
  let name = '';
  let data: string[] = [];
  const dispatch = () => {
    if (data.length > 0) {onEvent({ name: name === '' ? 'message' : name, data: data.join('\n') });}
    name = '';
    data = [];
  };
  const line = (text: string): void => {
    if (text === '') {
      dispatch();
      return;
    }
    if (text.startsWith(':')) {return;}
    const colon = text.indexOf(':');
    const field = colon === -1 ? text : text.slice(0, colon);
    const raw = colon === -1 ? '' : text.slice(colon + 1);
    const value = raw.startsWith(' ') ? raw.slice(1) : raw;
    if (field === 'event') {name = value;}
    else if (field === 'data') {data.push(value);}
  };
  return {
    push(text) {
      buffer += text;
      for (;;) {
        const end = buffer.search(/\r\n|\r|\n/);
        if (end === -1) {return;}
        // A CR at the very end may be the first half of CR LF; wait for the next chunk to know
        if (buffer[end] === '\r' && end === buffer.length - 1) {return;}
        const length = buffer.startsWith('\r\n', end) ? 2 : 1;
        line(buffer.slice(0, end));
        buffer = buffer.slice(end + length);
      }
    },
  };
}
