import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AttemptFolder } from '../types.ts';
import { monotonic } from './monotonic.ts';
import { wall } from './wall.ts';

export function openAttempt(seatFolder: string, number: number): AttemptFolder {
  const folder = join(seatFolder, `attempt-${number}`);
  mkdirSync(folder, { recursive: true });
  return {
    folder,
    write: (name, content) => writeFileSync(join(folder, name), content),
    append: (name, chunk) => appendFileSync(join(folder, name), chunk),
    event: (type, fields = {}) => appendFileSync(join(folder, 'events.jsonl'), `${JSON.stringify({ type, wall: wall(), monotonic_ms: monotonic(), ...fields })}\n`),
  };
}
