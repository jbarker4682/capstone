import type { Manifest } from '../../types.ts';
import type { Anchor } from '../types.ts';
import { nearbyLines } from './nearby-lines.ts';

// Why a citation does not hold, or undefined when it does: the file is in the bundle, the lines exist, and the
// quote appears on one of the cited lines or within LINE_TOLERANCE lines of them. Plain text comparison, no
// patterns (#130, #134).
export function anchorProblem(manifest: Manifest, anchor: Anchor): string | undefined {
  const lines = manifest.get(anchor.file);
  if (lines === undefined) {return `cites ${anchor.file}, which is not in the bundle`;}
  if (anchor.line_start < 1 || anchor.line_end < anchor.line_start || anchor.line_end > lines.length) {
    return `cites ${anchor.file}:${anchor.line_start}-${anchor.line_end}, but the file has ${lines.length} lines`;
  }
  const quote = anchor.quote.trim();
  if (quote === '') {return `cites ${anchor.file}:${anchor.line_start}-${anchor.line_end} with an empty quote`;}
  const cited = lines.slice(anchor.line_start - 1, anchor.line_end);
  if (cited.some((line) => line.includes(quote)) || nearbyLines(manifest, anchor).length > 0) {return undefined;}
  return `the quote is not on ${anchor.file}:${anchor.line_start}-${anchor.line_end}`;
}
