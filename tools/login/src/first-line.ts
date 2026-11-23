/** The first non-empty line of a command's or server's output, for a one-line problem */
export function firstLine(text: string, fallback = 'no output'): string {
  return (
    text
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line !== '') ?? fallback
  );
}
