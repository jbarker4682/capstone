import { randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { todayIn } from '../../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** A UTC midnight from 2000 to 2099. */
function midnight(random: RandomSource): number {
  return Date.parse(`${random.date()}T00:00:00Z`);
}

for (const seed of SEEDS) {
  describe(`todayIn (seed ${seed})`, () => {
    it("gives the date in the time zone's own calendar", () => {
      const random = randomSource(seed);
      const start = midnight(random);
      const now = start + random.int(0, 11) * HOUR + random.int(0, HOUR - 1);
      expect(todayIn('UTC', new Date(now))).toBe(isoDay(now));
      // Twelve hours behind UTC, the morning in UTC is still the day before
      expect(todayIn('Etc/GMT+12', new Date(now))).toBe(isoDay(start - DAY));
      // Fourteen hours ahead, the evening in UTC is already the next day
      expect(todayIn('Etc/GMT-14', new Date(start + 12 * HOUR + random.int(0, 11) * HOUR))).toBe(isoDay(start + DAY));
    });

    it('refuses a name that is not an IANA time zone', () => {
      const random = randomSource(seed);
      expect(() => todayIn(`${random.word()}/${random.word()}`, new Date(midnight(random)))).toThrow(TypeError);
    });
  });
}
