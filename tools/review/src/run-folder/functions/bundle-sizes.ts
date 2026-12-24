import { lineCount } from '../../functions/line-count.ts';
import type { PromptFile } from '../../types.ts';

// Each bundle file's size and line endings, and the totals: whether a refusal was a context limit, and whether a
// quote failed on a CRLF line (failure seams 33-34).
export function bundleSizes(files: readonly PromptFile[]): { files: Record<string, unknown>[]; total: Record<string, number> } {
  const sizes = files.map((file) => ({ name: file.name, characters: file.text.length, bytes: Buffer.byteLength(file.text), lines: lineCount(file.text), crlf: file.text.includes('\r\n') }));
  const sum = (pick: (size: (typeof sizes)[number]) => number) => sizes.reduce((total, size) => total + pick(size), 0);
  return { files: sizes, total: { files: sizes.length, characters: sum((size) => size.characters), bytes: sum((size) => size.bytes), lines: sum((size) => size.lines) } };
}
