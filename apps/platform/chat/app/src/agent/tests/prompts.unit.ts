import { A2UI_REGISTRY, planComponentName } from 'runtime-agnostic-chat-contracts';
import { randomSource } from 'tools-test-isolated/generate';
import { SEEDS } from '../../../tests/support/generated-data.ts';
import { dateMessage, PLAN_PROMPT } from '../prompts.ts';

describe('PLAN_PROMPT', () => {
  it("describes every component a plan can name in its catalog entry's own words", () => {
    expect(planComponentName.options.length).toBeGreaterThan(0);
    for (const name of planComponentName.options) expect(PLAN_PROMPT).toContain(A2UI_REGISTRY[name].description);
  });
});

describe.each(SEEDS)('dateMessage (seed %i)', (seed) => {
  it('holds the given day and time zone', () => {
    const random = randomSource(seed);
    const today = random.date();
    // Any text: the message carries the zone it is given, which the turn route reads from its settings
    const timeZone = random.key();
    const message = dateMessage(today, timeZone);
    expect(message).toContain(today);
    expect(message).toContain(timeZone);
  });
});
