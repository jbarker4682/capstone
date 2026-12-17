import { generate, randomSource } from 'tools-test-isolated/generate';
import { ACTION_RULE_KINDS, actionRule, checkActionRules, formatDefault, RULE_MESSAGE_KEYS, RULE_MESSAGES, type ActionRule } from '../../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);
const DAY = 24 * 60 * 60 * 1000;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const AFTER_TODAY = { id: RULE_MESSAGE_KEYS.Contracts.Data.Rules.MaxDate.AfterToday };

/** Rules for distinct generated fields. */
function rulesFor(seed: number): ActionRule[] {
  const random = randomSource(seed);
  const rules = Array.from({ length: random.int(1, 4) }, (_, index) => actionRule.parse(generate(actionRule, { seed: seed * 100 + index })));
  return [...new Map(rules.map((rule) => [rule.field, rule])).values()];
}

for (const seed of SEEDS) {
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
    expect(RULE_MESSAGES[AFTER_TODAY.id]).toBeDefined();
    expect(formatDefault(AFTER_TODAY, RULE_MESSAGES)).toBe(RULE_MESSAGES[AFTER_TODAY.id]);
  });
});
