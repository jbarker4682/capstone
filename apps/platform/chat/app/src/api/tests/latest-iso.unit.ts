import { randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { SEEDS } from '../../../tests/support/generated-data.ts';
import { latestIso } from '../latest-iso.ts';

const MINUTE_MS = 60_000;

/** An instant written in a time zone `offset` minutes from UTC, with `digits` fractional digits of its second. */
function written(ms: number, offset: number, digits: number, random: RandomSource): string {
  const local = new Date(ms + offset * MINUTE_MS).toISOString();
  const fraction = digits === 0 ? '' : `.${local.slice(20, 20 + digits)}`;
  const sign = offset < 0 ? '-' : '+';
  const minutes = Math.abs(offset);
  const zone = offset === 0 && random.bool() ? 'Z' : `${sign}${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return `${local.slice(0, 19)}${fraction}${zone}`;
}

describe('latestIso', () => {
  it('has no latest of no times', () => {
    expect(latestIso([])).toBeNull();
  });

  it.each<[string, readonly string[], string]>([
    // 23:30 at -05:00 is 04:30 UTC the next day, after 01:00 UTC, though its text sorts first
    ['an offset whose text reads earlier', ['2026-11-30T01:00:00Z', '2026-11-29T23:30:00-05:00'], '2026-11-29T23:30:00-05:00'],
    // A fraction of a second makes it later, though "." sorts before "Z"
    ['more fractional digits', ['2026-11-30T01:00:00Z', '2026-11-30T01:00:00.1Z'], '2026-11-30T01:00:00.1Z'],
    ['fewer fractional digits', ['2026-11-30T01:00:00.123456Z', '2026-11-30T01:00:00.5Z'], '2026-11-30T01:00:00.5Z'],
  ])('finds the latest instant with %s, as it was written', (_label, times, latest) => {
    expect(latestIso(times)).toBe(latest);
    expect(latestIso([...times].reverse())).toBe(latest);
  });
});

describe.each(SEEDS)('latestIso over generated times (seed %i)', (seed) => {
  it('finds the latest instant whatever the offsets and fractional digits it was written with', () => {
    const random = randomSource(seed);
    const base = Date.UTC(2026, 0, 1);
    // Distinct minutes, so the fractional digits a text drops never change which instant is latest
    const minutes = [...new Set(Array.from({ length: random.int(2, 8) }, () => random.int(0, 365 * 24 * 60)))];
    const times = minutes.map((minute) => ({ minute, text: written(base + minute * MINUTE_MS + random.int(0, 999), random.int(-48, 56) * 15, random.int(0, 3), random) }));
    const latest = times.reduce((best, item) => (item.minute > best.minute ? item : best));
    expect(latestIso(times.map(({ text }) => text))).toBe(latest.text);
  });
});
