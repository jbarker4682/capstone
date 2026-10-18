import { z } from 'zod';

const name = z.string().trim().min(1);

export function greet(input: unknown): string {
  return `Hello, ${name.parse(input)}`;
}
