type Section = { heading: string; start: number; end: number };

export function sections(body: string): Section[] {
  const found = [...body.matchAll(/^## (.+)$/gm)].map((m) => ({ heading: m[1]?.trim() ?? '', start: m.index }));
  return found.map((s, i) => ({ ...s, end: found[i + 1]?.start ?? body.length }));
}
