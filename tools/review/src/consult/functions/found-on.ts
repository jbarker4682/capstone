import type { Manifest } from '../../types.ts';
import type { Anchor } from '../types.ts';

// Every 1-based line of `anchor.file` that holds `anchor.quote.trim()`.
export function foundOn(manifest: Manifest, anchor: Anchor): number[] {
  const lines = manifest.get(anchor.file);
  const quote = anchor.quote.trim();
  if (lines === undefined || quote === '') {return [];}
  return lines.flatMap((line, index) => (line.includes(quote) ? [index + 1] : []));
}
