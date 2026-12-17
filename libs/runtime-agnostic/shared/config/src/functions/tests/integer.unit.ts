import { integer } from '../../index.ts';

describe('integer', () => {
  it('accepts digits within the range, the bounds included', () => {
    expect([integer('3', 3, 9), integer('9', 3, 9), integer('5', 3, 9)]).toEqual([3, 9, 5]);
  });

  it('refuses a value outside the range', () => {
    expect([integer('2', 3, 9), integer('10', 3, 9)]).toEqual([undefined, undefined]);
  });

  it('refuses anything but plain digits', () => {
    expect(['-1', '1.5', '1e3', ' 4', '', 'x'].map((raw) => integer(raw, 0, 10_000))).toEqual(Array(6).fill(undefined));
  });
});
