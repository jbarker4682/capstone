import type { MockRow, Pattern } from '../types.ts';

export function buildMockRows(words: readonly string[], patterns: readonly Pattern[]): MockRow[] {
  return words.flatMap((word, index) => {
    const base = patterns[index % patterns.length];

    if (!base) {
      return [];
    }

    const round = Math.floor(index / patterns.length);
    const [day, hour, minute] = base.created;

    return [
      {
        id: word,
        name: `Item ${word}`,
        owner: base.owner,
        status: base.status,
        due: new Date(2026, 11, base.dueDay + 28 * round),
        quantity: base.quantity,
        price: base.price,
        region: base.region,
        createdAt: new Date(2026, 10, day - 7 * round, hour, minute),
        createdBy: base.createdBy,
      },
    ];
  });
}
