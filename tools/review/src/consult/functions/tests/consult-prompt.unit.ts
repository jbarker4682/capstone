import { consultPrompt } from '../consult-prompt.ts';

describe('consultPrompt', () => {
  it('sends the earlier rounds\' checked items as compact JSON', () => {
    const debate = { round: 2, label: 'A', findings: [], positions: [], responses: [] };
    const prompt = consultPrompt([{ name: 'brief.md', text: 'Brief.\n' }], [{ id: 'Q1', text: 'Keep?' }], debate);
    const items = JSON.stringify({ findings: [], positions: [], responses: [] });
    expect(prompt.user.split('\n')).toContain(items);
  });

  it('asks for only the JSON object, with no layout rule that fights the model', () => {
    const prompt = consultPrompt([{ name: 'brief.md', text: 'Brief.\n' }], [{ id: 'Q1', text: 'Keep?' }]);
    expect(prompt.system.endsWith('Answer once with only the JSON object the output schema describes.')).toBe(true);
    expect(prompt.system).not.toContain('compact on one line');
  });
});
