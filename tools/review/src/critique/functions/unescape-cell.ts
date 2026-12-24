export function unescapeCell(text: string): string {
  return text.replace(/\\\|/g, '|');
}
