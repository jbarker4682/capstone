// The prompt pieces the critique and the consult share: the files they send, numbered, and the prompt itself.

export type PromptFile = {
  /**
   * The file's path as the prompt names it, which a finding cites.
   * @example 'plan.md'
   */
  readonly name: string;
  /**
   * The file's full text.
   * @example '# Plan\n\nStep one.\n'
   */
  readonly text: string;
};

export type Prompt = {
  /**
   * The instructions, sent as the system prompt.
   * @example 'You are reviewing a feature plan before any code is written.'
   */
  readonly system: string;
  /**
   * The numbered files and any earlier rounds, sent as the user message.
   * @example '=== plan.md (3 lines) ===\n1→# Plan'
   */
  readonly user: string;
};

export function lineCount(text: string): number {
  const lines = text.split('\n');
  return text.endsWith('\n') ? lines.length - 1 : lines.length;
}

// Each file in full, every line numbered the way a read tool shows it, so findings cite real lines.
export function numberedFiles(files: PromptFile[]): string {
  const blocks = files.map((file) => {
    const total = lineCount(file.text);
    const lines = file.text.split('\n').slice(0, total).map((line, index) => `${index + 1}→${line}`);
    return [`=== ${file.name} (${total} lines) ===`, ...lines].join('\n');
  });
  return blocks.join('\n\n');
}
