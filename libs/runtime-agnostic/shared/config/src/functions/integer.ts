import { DIGITS_ONLY } from '../constants.ts';

/** A whole number from `min` to `max`, written in digits only; a parser for `Setting.parse`. */
export function integer(raw: string, min: number, max: number): number | undefined {
  if (!DIGITS_ONLY.test(raw)) {
    return undefined;
  }
  const value = Number(raw);
  return value >= min && value <= max ? value : undefined;
}
