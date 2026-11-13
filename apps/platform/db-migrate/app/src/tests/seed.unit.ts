import { alreadySeededMessage, resetMessage, SAMPLE_COUNT, sampleExpenses, seededMessage } from '../seed.ts';

describe('sampleExpenses', () => {
  const rows = sampleExpenses('2026-11-11');

  it('is 60 rows in the 90 days up to today, none in the future', () => {
    expect(rows).toHaveLength(SAMPLE_COUNT);
    for (const row of rows) {
      expect(row.spentOn <= '2026-11-11').toBe(true);
      expect(row.spentOn >= '2026-08-13').toBe(true);
    }
  });

  it('uses every category, with amounts from 1 to 200 at two decimals', () => {
    expect(new Set(rows.map((row) => row.categoryId))).toEqual(
      new Set(['Food', 'Transport', 'Housing', 'Utilities', 'Entertainment', 'Health', 'Other']),
    );
    for (const row of rows) {
      expect(row.amount).toMatch(/^\d+\.\d{2}$/);
      expect(Number(row.amount)).toBeGreaterThanOrEqual(1);
      expect(Number(row.amount)).toBeLessThanOrEqual(200);
    }
  });

  it('is the same rows for the same day', () => {
    expect(sampleExpenses('2026-11-11')).toEqual(rows);
  });
});

describe('messages (spec 013 FR-015)', () => {
  it('says what each command did', () => {
    expect(seededMessage(60)).toBe('seeded 60');
    expect(alreadySeededMessage(60)).toBe('already seeded (60 active rows)');
    expect(resetMessage(60, 61)).toBe('reset 60 (soft-deleted 61)');
  });
});
