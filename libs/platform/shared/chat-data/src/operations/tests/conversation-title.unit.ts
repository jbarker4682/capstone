import { conversationTitle, TITLE_MAX_LENGTH } from '../conversation-title.ts';

describe('conversationTitle', () => {
  it('keeps a short prompt, trimmed', () => {
    expect(conversationTitle('  Spending by month  ')).toBe('Spending by month');
  });

  it('cuts a long prompt to the title length, by characters, not UTF-16 units', () => {
    const prompt = '€'.repeat(TITLE_MAX_LENGTH + 5);
    expect([...conversationTitle(prompt)]).toHaveLength(TITLE_MAX_LENGTH);
  });
});
