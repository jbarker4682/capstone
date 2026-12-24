import { randomSource } from 'tools-test-isolated/generate';
import { formatCell, formatDate, type ValueFormat } from '../format-value.ts';

// Generated dates and times; each expected text is built from the value's parts in UTC, apart from the code's own local
// construction, so a date that moved a day across time zones would not match
const SEEDS = [1, 2, 3, 4, 5, 6];
const pad = (value: number) => String(value).padStart(2, '0');
const utc = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' });
const columnOf = (type: ValueFormat['type']): ValueFormat => ({ type, measure: null });

// A zone west of UTC: there, a date read as UTC midnight shows the day before
const WEST = 'America/Los_Angeles';
let zone: string | undefined;
beforeAll(() => {
  zone = process.env['TZ'];
  process.env['TZ'] = WEST;
});
afterAll(() => {
  if (zone === undefined) {delete process.env['TZ'];}
  else {process.env['TZ'] = zone;}
});

describe.each(SEEDS)('date and time values (seed %i)', (seed) => {
  const random = randomSource(seed);
  const year = random.int(1990, 2060);
  const month = random.int(1, 12);
  const day = random.int(1, 28);

  it(`shows a full date as a medium date on its own day, in ${WEST} too`, () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(WEST);
    expect(formatDate(`${year}-${pad(month)}-${pad(day)}`)).toBe(utc({ dateStyle: 'medium' }).format(Date.UTC(year, month - 1, day)));
  });

  it('shows a year and month as the month and year, and a year alone as sent', () => {
    expect(formatDate(`${year}-${pad(month)}`)).toBe(utc({ month: 'long', year: 'numeric' }).format(Date.UTC(year, month - 1, 1)));
    expect(formatDate(String(year))).toBe(String(year));
  });

  it('shows what is not a calendar date as sent', () => {
    const word = random.word(3, 8);
    for (const value of [word, `${year}-13-01`, `${year}-02-30`, `${year}-${pad(month)}-${pad(day)}T00:00:00Z`]) {expect(formatDate(value)).toBe(value);}
  });

  it("shows a timestamp as the reader's local date and time, and a date column's value as a date", () => {
    const at = new Date(Date.UTC(year, month - 1, day, random.int(0, 23), random.int(0, 59)));
    expect(formatCell(columnOf('timestamp'), at.toISOString(), undefined)).toBe(
      new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: WEST }).format(at),
    );
    expect(formatCell(columnOf('date'), `${year}-${pad(month)}-${pad(day)}`, undefined)).toBe(utc({ dateStyle: 'medium' }).format(Date.UTC(year, month - 1, day)));
  });
});
