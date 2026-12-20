import type { Usage } from '../types.ts';

function count(value: number | undefined): string {
  return value === undefined ? '?' : String(value);
}

export function tokens(usage: Usage): string {
  return `tokens ${count(usage.input)} in / ${count(usage.output)} out / ${count(usage.reasoning)} reasoning`;
}
