import { renderToStaticMarkup } from 'react-dom/server';
import { A2UI_MESSAGE_KEYS, FIELD_MESSAGE_KEYS, RULE_MESSAGE_KEYS } from 'runtime-agnostic-chat-contracts';
import { surfaceMessageKeys } from '../../features/a2ui/components/Surface.tsx';
import { cardMessageKeys } from '../../features/a2ui/components/views/A2UICardView.tsx';
import { dataTableMessageKeys } from '../../features/a2ui/components/views/A2UIDataTableView.tsx';
import { formMessageKeys } from '../../features/a2ui/components/views/A2UIFormView.tsx';
import { conversationMessageKeys } from '../../features/conversations/conversation-messages.ts';
import { rowHistoryMessageKeys } from '../../features/history/RowHistory.tsx';
import { questionBoxMessageKeys } from '../../features/turns/components/QuestionBox.tsx';
import { greeting } from '../../features/welcome/greeting.ts';
import { ChatPage } from '../ChatPage.tsx';
import { CHAT_PAGE_MESSAGES } from '../constants.ts';

/** Every message key a keys object names, at any depth. */
function keysOf(keys: unknown): string[] {
  if (typeof keys === 'string') {
    return [keys];
  }

  if (typeof keys !== 'object' || keys === null) {
    return [];
  }

  return Object.values(keys).flatMap(keysOf);
}

// Each key from the export that owns it: every view's own, the shared checks' and the registry's
const KEYS = [
  formMessageKeys,
  dataTableMessageKeys,
  cardMessageKeys,
  surfaceMessageKeys,
  rowHistoryMessageKeys,
  conversationMessageKeys,
  questionBoxMessageKeys,
  A2UI_MESSAGE_KEYS,
  FIELD_MESSAGE_KEYS,
  RULE_MESSAGE_KEYS,
].flatMap(keysOf);

// A fixed local clock, so the greeting's part of the day is known
const NOW = new Date(2026, 10, 27, 15, 30);

describe('ChatPage', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
  afterEach(() => vi.useRealTimers());

  it("starts with the welcome's greeting as its heading, without a name before /me answers, and an empty question form", () => {
    const html = renderToStaticMarkup(<ChatPage basePath="/capstone/chat" path="/capstone/chat" apiUrl="/api/chat" />);
    expect(html).toContain(`>${greeting(NOW.getHours())}</h1>`);
    expect(html).toContain('Your question');
    expect(html).toContain('Ask');
  });

  it('has en-US text for every key its views and the shared checks name, and for no other', () => {
    for (const key of KEYS) {
      expect(CHAT_PAGE_MESSAGES[key], key).toEqual(expect.any(String));
    }

    const byName = (a: string, b: string) => a.localeCompare(b);
    expect(Object.keys(CHAT_PAGE_MESSAGES).sort(byName)).toEqual([...new Set(KEYS)].sort(byName));
  });

  it('gives each key to one owner only, so no text replaces another', () => {
    expect(new Set(KEYS).size).toBe(KEYS.length);
  });
});
