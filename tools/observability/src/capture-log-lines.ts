import { Writable } from 'node:stream';

export interface LogLineCapture {
  /** Hand this to the logger (or the job's stdout or stderr) as its stream. */
  readonly stream: Writable;
  /** Everything written, as one string. */
  text(): string;
  /** Each non-empty line written, parsed as JSON. */
  lines(): Record<string, unknown>[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseLine(line: string): Record<string, unknown> {
  const value: unknown = JSON.parse(line);
  if (!isRecord(value)) {throw new TypeError(`expected a JSON object per line, got: ${line}`);}
  return value;
}

/** A stream that keeps what is written to it, for tests that read JSON log lines back. */
export function captureLogLines(): LogLineCapture {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: unknown, _encoding, done) {
      chunks.push(String(chunk));
      done();
    },
  });
  const text = () => chunks.join('');
  return {
    stream,
    text,
    lines: () =>
      text()
        .split('\n')
        .filter((line) => line !== '')
        .map(parseLine),
  };
}
