import { renderToStaticMarkup } from 'react-dom/server';
import { catalogMessageKeys, fieldMessageKeys, ruleMessageKeys } from 'runtime-agnostic-chat-contracts';
import { ChatPage, chatPageMessages } from '../ChatPage.tsx';
import { cardMessageKeys } from '../features/a2ui/CardView.tsx';
import { dataTableMessageKeys } from '../features/a2ui/DataTableView.tsx';
import { formMessageKeys } from '../features/a2ui/FormView.tsx';
import { surfaceMessageKeys } from '../features/a2ui/Surface.tsx';
import { rowHistoryMessageKeys } from '../features/history/RowHistory.tsx';

/** Every message key a keys object names, at any depth. */
function keysOf(keys: unknown): string[] {
  if (typeof keys === 'string') return [keys];
  if (typeof keys !== 'object' || keys === null) return [];
  return Object.values(keys).flatMap(keysOf);
}

// Each key from the export that owns it: every view's own, the shared checks' and the catalog's
const KEYS = [formMessageKeys, dataTableMessageKeys, cardMessageKeys, surfaceMessageKeys, rowHistoryMessageKeys, catalogMessageKeys, fieldMessageKeys, ruleMessageKeys].flatMap(keysOf);

describe('ChatPage', () => {
  it('starts with its heading and an empty question form', () => {
    const html = renderToStaticMarkup(<ChatPage basePath="/capstone/chat" path="/capstone/chat" apiUrl="/api/chat" />);
    expect(html).toContain(renderToStaticMarkup(<h2>{'Chat'}</h2>));
    expect(html).toContain('Your question');
    expect(html).toContain('Ask');
  });

  it('has en-US text for every key its views and the shared checks name, and for no other', () => {
    for (const key of KEYS) expect(chatPageMessages[key], key).toEqual(expect.any(String));
    expect(Object.keys(chatPageMessages).sort()).toEqual([...new Set(KEYS)].sort());
  });

  it('gives each key to one owner only, so no text replaces another', () => {
    expect(new Set(KEYS).size).toBe(KEYS.length);
  });
});
