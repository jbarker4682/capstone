import { stripVTControlCharacters } from 'node:util';

function messageOf(error: unknown): string {
  return stripVTControlCharacters(error instanceof Error ? error.message : String(error)).trimEnd();
}

// Rolldown wraps failures in one error with an `errors` list; each inner message is already the one to show
export function formatError(error: unknown): string {
  const errors = typeof error === 'object' && error !== null && 'errors' in error ? error.errors : undefined;
  return Array.isArray(errors) && errors.length > 0 ? errors.map(messageOf).join('\n') : messageOf(error);
}
