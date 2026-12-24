import { STANDING_RULES } from '../../constants.ts';
import { buildPrompt } from '../build-prompt.ts';

describe('buildPrompt', () => {
  // critique-run sends the standing rules after the constitution (spec 016 FR-008), so the seats judge the plan against both
  it('names the standing rules as an input and asks for violations of them', () => {
    const lines = buildPrompt([]).system.split('\n');

    expect(lines.filter((line) => line.includes(STANDING_RULES))).toHaveLength(2);
    expect(lines.find((line) => line.startsWith('- violations of'))).toContain(STANDING_RULES);
  });
});
