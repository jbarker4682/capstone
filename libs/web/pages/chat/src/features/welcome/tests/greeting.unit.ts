import { randomSource } from 'tools-test-isolated/generate';
import { greeting } from '../greeting.ts';

// The parts of the day the welcome names, each from its first hour to its last (the Chat v2 design: morning from
// midnight, afternoon from noon, evening from 6 PM)
const PARTS = [
  { part: 'morning', first: 0, last: 11 },
  { part: 'afternoon', first: 12, last: 17 },
  { part: 'evening', first: 18, last: 23 },
];

const BOUNDARIES = PARTS.flatMap(({ part, first, last }) => [
  { part, hour: first },
  { part, hour: last },
]);

describe('greeting', () => {
  const name = randomSource(1).word(3, 10);

  it.each(BOUNDARIES)('greets $part at hour $hour, without a name', ({ part, hour }) => {
    expect(greeting(hour)).toBe(`Good ${part}`);
  });

  it.each(BOUNDARIES)('greets $part at hour $hour, with the first name after a comma', ({ part, hour }) => {
    expect(greeting(hour, name)).toBe(`Good ${part}, ${name}`);
  });

  it('names one part for every hour of the day', () => {
    const hours = Array.from({ length: 24 }, (_, hour) => hour);
    const named = hours.map((hour) => PARTS.filter(({ first, last }) => hour >= first && hour <= last).map(({ part }) => greeting(hour) === `Good ${part}`));
    expect(named).toEqual(hours.map(() => [true]));
  });
});
