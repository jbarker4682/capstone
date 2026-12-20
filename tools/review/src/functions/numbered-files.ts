import type { PromptFile } from '../types.ts';
import { lineCount } from './line-count.ts';

// Each file in full, every line numbered the way a read tool shows it, so findings cite real lines.
export function numberedFiles(files: PromptFile[]): string {
  const blocks = files.map((file) => {
    const total = lineCount(file.text);
    const lines = file.text.split('\n').slice(0, total).map((line, index) => `${index + 1}→${line}`);
    return [`=== ${file.name} (${total} lines) ===`, ...lines].join('\n');
  });
  return blocks.join('\n\n');
}
