import { chatCatalog, planComponentName } from 'runtime-agnostic-chat-contracts';
import { PLAN_PROMPT } from '../prompts.ts';

describe('PLAN_PROMPT', () => {
  it("describes every component a plan can name in its catalog entry's own words", () => {
    expect(planComponentName.options.length).toBeGreaterThan(0);
    for (const name of planComponentName.options) expect(PLAN_PROMPT).toContain(chatCatalog[name].description);
  });
});
