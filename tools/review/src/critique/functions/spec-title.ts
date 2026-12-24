import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function specTitle(dir: string): string {
  const heading = readFileSync(join(dir, 'spec.md'), 'utf8').split('\n')[0] ?? '';
  return heading.replace(/^# /, '').replace(/^Feature Specification: /, '');
}
