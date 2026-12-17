import { randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { compareDecimal } from '../../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 20 }, (_, index) => index + 1);

const digits = (random: RandomSource, length: number) => Array.from({ length }, () => String(random.int(0, 9))).join('');

for (const seed of SEEDS) {
  describe(`compareDecimal (seed ${seed})`, () => {
    it('orders short decimals as their numbers do', () => {
      // Up to 15 significant digits, a decimal string and its number keep the same order
      const random = randomSource(seed);
      const [a, b] = [random.decimal({ min: -1000, max: 1000, scale: 4 }), random.decimal({ min: -1000, max: 1000, scale: 4 })];
      const expected = Number(a) < Number(b) ? -1 : Number(a) > Number(b) ? 1 : 0;
      expect(compareDecimal(a, b)).toBe(expected);
      expect(compareDecimal(b, a)).toBe(-expected);
      expect(compareDecimal(a, a)).toBe(0);
    });

    it('ignores leading zeros, trailing zeros, and the sign of zero', () => {
      const random = randomSource(seed);
      const value = random.decimal({ min: 0, max: 1000, scale: 4 });
      const padded = `${'0'.repeat(random.int(1, 3))}${value}${value.includes('.') ? '' : '.'}${'0'.repeat(random.int(1, 3))}`;
      expect(compareDecimal(value, padded)).toBe(0);
      expect(compareDecimal(`-${value}`, `-${padded}`)).toBe(0);
      expect(compareDecimal(`-0.${'0'.repeat(random.int(0, 3))}`.replace(/\.$/, ''), '0')).toBe(0);
    });

    it('compares digit by digit beyond what a JavaScript number holds', () => {
      const random = randomSource(seed);
      const whole = `${random.int(1, 9)}${digits(random, random.int(16, 30))}`;
      const fraction = digits(random, random.int(16, 30));
      // A number rounds both to the same value; the strings still differ in their last digit
      expect(compareDecimal(`${whole}.${fraction}`, `${whole}.${fraction}1`)).toBe(-1);
      expect(compareDecimal(`-${whole}.${fraction}`, `-${whole}.${fraction}1`)).toBe(1);
      expect(compareDecimal(`${whole}0`, whole)).toBe(1);
    });

    it('refuses a value that is not a decimal string', () => {
      const random = randomSource(seed);
      expect(() => compareDecimal(random.word(1), '0')).toThrow(TypeError);
      expect(() => compareDecimal('0', `${random.int(1, 9)}e${random.int(1, 9)}`)).toThrow(TypeError);
    });
  });
}
