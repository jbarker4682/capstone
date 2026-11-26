import { alreadySeededMessage, resetMessage, sampleExpenses, seededMessage } from '../seed.ts';
import { PERSONA_LOGINS, personaOf } from '../personas.ts';

// Spec 014 T007: each persona's sample set, from the persona registry
const TODAY = '2026-11-11';
const EARLIEST = '2026-08-13';

const sets = PERSONA_LOGINS.flatMap((login) => {
  const { samples } = personaOf(login);
  return samples === undefined ? [] : [{ login, samples }];
});

describe.each(sets)('sampleExpenses for $login', ({ samples }) => {
  const rows = sampleExpenses(TODAY, samples);

  it('is the set’s count of rows in the 90 days up to today, none in the future', () => {
    expect(rows).toHaveLength(samples.count);
    for (const row of rows) {
      expect(row.spentOn <= TODAY).toBe(true);
      expect(row.spentOn >= EARLIEST).toBe(true);
    }
  });

  it('keeps amounts in the set’s range, at two decimals', () => {
    for (const row of rows) {
      expect(row.amount).toMatch(/^\d+\.\d{2}$/);
      const cents = Math.round(Number(row.amount) * 100);
      expect(cents).toBeGreaterThanOrEqual(samples.minCents);
      expect(cents).toBeLessThan(samples.maxCents);
    }
  });

  it('uses the set’s items, each description with its category', () => {
    const pairs = new Set(samples.items.map((item) => `${item.description}/${item.category}`));
    expect(new Set(rows.map((row) => `${row.description}/${row.categoryId}`))).toEqual(pairs);
  });

  it('is the same rows for the same day', () => {
    expect(sampleExpenses(TODAY, samples)).toEqual(rows);
  });
});

describe('messages (spec 013 FR-015, spec 014 T007)', () => {
  it('says what each command did, for which persona', () => {
    const login = PERSONA_LOGINS[0] ?? '';
    expect(seededMessage(login, 60)).toBe(`${login}: seeded 60`);
    expect(alreadySeededMessage(login, 59)).toBe(`${login}: already seeded (59 live sample rows)`);
    expect(resetMessage(login, 60, 61)).toBe(`${login}: reset 60 (soft-deleted 61)`);
  });
});
