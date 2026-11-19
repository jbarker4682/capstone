import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { ACTION_RULE_KINDS, actionRule, checkActionRules, formatDefault, ruleMessageKeys, ruleMessages, todayIn, type ActionRule } from '../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const AFTER_TODAY = { id: ruleMessageKeys.Contracts.Data.Rules.MaxDate.AfterToday };

/** A UTC midnight from 2000 to 2099. */
function midnight(random: RandomSource): number {
  return Date.parse(`${random.date()}T00:00:00Z`);
}

/** Rules for distinct generated fields. */
function rulesFor(seed: number): ActionRule[] {
  const random = randomSource(seed);
  const rules = Array.from({ length: random.int(1, 4) }, (_, index) => actionRule.parse(generate(actionRule, { seed: seed * 100 + index })));
  return [...new Map(rules.map((rule) => [rule.field, rule])).values()];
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

  describe(`checkActionRules (seed ${seed})`, () => {
    it('refuses each field whose date is after today with the rule refusal, and keeps today and earlier', () => {
      const random = randomSource(seed);
      const today = random.date();
      const rules = rulesFor(seed);
      const after = new Set(rules.filter(() => random.bool()).map((rule) => rule.field));
      const values = Object.fromEntries(
        rules.map(({ field }) => [field, isoDay(Date.parse(today) + (after.has(field) ? 1 : -1) * random.int(after.has(field) ? 1 : 0, 400) * DAY)]),
      );
      expect(checkActionRules(rules, values, { today })).toEqual(Object.fromEntries([...after].map((field) => [field, AFTER_TODAY])));
    });

    it("leaves a missing, null, or non-text value to the field's own check", () => {
      const random = randomSource(seed);
      const rules = rulesFor(seed);
      const today = random.date();
      const values = Object.fromEntries(rules.map(({ field }) => [field, random.pick([null, random.int(0, 99), undefined])]));
      expect(checkActionRules(rules, values, { today })).toEqual({});
      expect(checkActionRules(rules, {}, { today })).toEqual({});
    });

    it('accepts any value when the action has no rules', () => {
      const random = randomSource(seed);
      const today = random.date();
      expect(checkActionRules([], { [random.key()]: isoDay(Date.parse(today) + DAY) }, { today })).toEqual({});
    });
  });
}

describe('the rule refusals', () => {
  it('checks every rule kind the contract declares', () => {
    expect([...ACTION_RULE_KINDS].sort()).toEqual([...actionRule.shape.kind.values].sort());
  });

  it('has English for the refusal it gives', () => {
    expect(ruleMessages[AFTER_TODAY.id]).toBeDefined();
    expect(formatDefault(AFTER_TODAY, ruleMessages)).toBe(ruleMessages[AFTER_TODAY.id]);
  });
});
