import { Alert, Button, CollapsiblePanel, ConfirmDialog, NavList, PlusIcon, ProgressIndicator, TrashIcon, vars } from 'design-system';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ConversationSummary, FormAction, Messages, ProgressEvent, TurnView } from 'runtime-agnostic-chat-contracts';
import { sessionId, startSpan, traceRelay, type SpanAttributes, type TraceRelay } from 'web-shared-telemetry';
import { postAction, type ActionResult } from './features/actions/action-client.ts';
import { cardMessages } from './features/a2ui/CardView.tsx';
import { dataTableMessages } from './features/a2ui/DataTableView.tsx';
import { formatAsOf } from './features/a2ui/format-value.ts';
import { formMessages } from './features/a2ui/FormView.tsx';
import { MessagesProvider, sharedMessages } from './features/a2ui/messages.ts';
import { Surface, surfaceMessages } from './features/a2ui/Surface.tsx';
import { CHAT_COLUMN, HISTORY_PANEL } from './chat-layout.ts';
import { deleteConversation, getConversation, listConversations, refreshTurn } from './features/conversations/conversation-client.ts';
import { ConversationHeader, type ConversationHeaderProps } from './features/conversations/ConversationHeader.tsx';
import { conversationIdOf, conversationPath } from './features/conversations/conversation-path.ts';
import { getRowHistory } from './features/history/history-client.ts';
import { rowHistoryMessages } from './features/history/RowHistory.tsx';
import { useOverflow } from './features/layout/use-overflow.ts';
import { firstNameOf } from './features/me/me-client.ts';
import { sessionFetch } from './features/session/session-fetch.ts';
import { failureMessage } from './features/turns/failure-message.ts';
import { promptIssue } from './features/turns/prompt-issue.ts';
import { QuestionBox } from './features/turns/QuestionBox.tsx';
import { TEXT_BLOCK, TextResponse } from './features/turns/TextResponse.tsx';
import { postTurn } from './features/turns/turn-client.ts';
import { greeting } from './features/welcome/greeting.ts';
import { Welcome } from './features/welcome/Welcome.tsx';

export interface ChatPageProps {
  /** The path the host gives the app, e.g. "/capstone/chat"; the base for the page's own routes. */
  basePath: string;
  /** The full path when the host mounted the app; `<basePath>/<conversation id>` opens that conversation (FR-008). */
  path: string;
  /** Where the chat API is, from the registry's `config.apiUrl`, e.g. "/api/chat". */
  apiUrl: string;
  /** Tests pass their own; the browser's otherwise. */
  fetch?: typeof fetch;
  /** Where the page's spans go; tests pass their own, otherwise the relay at `<apiUrl>/traces`. */
  telemetry?: TraceRelay;
  /** Text by message key, over the views' defaults: an app replaces any wording it wants to (#239). */
  messages?: Messages;
  /** Called when a chat API call answers `401`: the session ended, and the host signs out. */
  onUnauthorized?: () => void;
  /** Questions the welcome offers to start with; the app's, so the page names no data of its own. */
  suggestions?: readonly string[];
}

/** Every message the answers' views show, in `en-US`: the shared checks' and the catalog's, then each view's own. */
export const chatPageMessages: Messages = {
  ...sharedMessages,
  ...surfaceMessages,
  ...dataTableMessages,
  ...cardMessages,
  ...formMessages,
  ...rowHistoryMessages,
};

/**
 * A finished request's span attributes: the outcome code under the span's own key, so a query for turn outcomes never
 * counts a Form action's, and the HTTP status when a response arrived.
 */
const outcomeAttributes = (key: 'chat.turn.outcome' | 'chat.action.outcome', outcome: string, status: number | undefined): SpanAttributes => {
  const attributes: SpanAttributes = status === undefined ? {} : { 'http.response.status_code': status };
  attributes[key] = outcome;
  return attributes;
};

type Entry =
  | { readonly key: number; readonly prompt: string; readonly state: 'pending'; readonly phase: ProgressEvent['phase'] | undefined }
  | { readonly key: number; readonly prompt: string; readonly state: 'answered'; readonly turn: TurnView; readonly refresh?: 'pending' | 'failed' }
  | { readonly key: number; readonly prompt: string; readonly state: 'failed'; readonly message: string };

// Friendly statuses only (FR-002): never a tool name or what the service is doing internally
const PHASE_LABELS: Readonly<Record<ProgressEvent['phase'], string>> = {
  thinking: 'Thinking',
  querying_data: 'Querying your data',
  validating_view: 'Checking the view',
};

const column: CSSProperties = { display: 'flex', flexDirection: 'column' };

// The panel and the chat area fill the page's height, each scrolling on its own; when the window is too small for a
// full-height page the open panel spans the row and the chat moves below it (WCAG 1.4.10, the panel's own CSS)
const pageRow: CSSProperties = { flex: 1, minHeight: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'stretch' };
// A row wraps by its items' minimum widths: on a small window the open panel spans the row, so the chat area's 20rem
// minimum moves it below; on a full-height window it takes the width the panel leaves. A wrapping row sizes its line
// to its tallest item's content (CSS Flexbox 9.4 step 8), so the chat area is capped at the row's height: on a
// full-height window that height is definite and the answers scroll above the docked box; stacked, 100% is `none`
const chatArea: CSSProperties = { flex: '1 1 0', minWidth: 'min(20rem, 100%)', minHeight: 0, maxHeight: '100%', ...column };

// A question: a raised block at the column's end, at most 70% of its width, with its line breaks kept and long words
// wrapped; its smaller bottom-end corner marks the asker's side
const questionBlock: CSSProperties = {
  alignSelf: 'flex-end',
  maxWidth: '70%',
  minWidth: 0,
  overflow: 'auto',
  margin: 0,
  padding: vars['space.3'],
  borderStartStartRadius: `calc(2 * ${vars['radius.md']})`,
  borderStartEndRadius: `calc(2 * ${vars['radius.md']})`,
  borderEndStartRadius: `calc(2 * ${vars['radius.md']})`,
  borderEndEndRadius: vars['radius.sm'],
  background: vars['theme.surface-raised'],
  textAlign: 'start',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  fontWeight: vars['font.weight.medium'],
};

// An answer's A2UI components: a raised block the column's full width; anything wider scrolls inside it
const answerBlock: CSSProperties = {
  alignSelf: 'stretch',
  minWidth: 0,
  overflow: 'auto',
  padding: vars['space.4'],
  borderRadius: vars['radius.md'],
  background: vars['theme.surface-raised'],
};

// A card holds no control, so while the block's content overflows the block takes a tab stop of its own for a keyboard
// to scroll it (axe scrollable-region-focusable), and none while it fits. A named group, not a region: a conversation
// shows many answers, and landmarks are the page's own areas, each named once
function AnswerBlock({ children }: { children: ReactNode }) {
  const [ref, overflows] = useOverflow();
  return (
    <div ref={ref} role="group" aria-label="Answer" {...(overflows && { tabIndex: 0 })} style={answerBlock}>
      {children}
    </div>
  );
}

/**
 * The conversation header's values: its h1 is the open conversation's title, New Chat for a first question still
 * running, and a placeholder while an opened one is not in the list yet; then how many questions it shows and when
 * its newest answer was recorded.
 */
function headerOf(entries: readonly Entry[], openTitle: string | undefined, openId: string | undefined): ConversationHeaderProps {
  let lastAnswer: string | undefined;
  for (const entry of entries) if (entry.state === 'answered') lastAnswer = entry.turn.createdAt;
  return { title: openTitle ?? (openId === undefined ? 'New Chat' : 'Conversation'), questions: entries.length, lastAnswer };
}

export function ChatPage({ basePath, path, apiUrl, fetch: send, telemetry, messages, onUnauthorized, suggestions = [] }: ChatPageProps) {
  // One relay per URL for the page's lifetime (web-shared-telemetry), so this is a lookup after the first render
  const relay = telemetry ?? traceRelay(`${apiUrl}/traces`);
  const [entries, setEntries] = useState<readonly Entry[]>([]);
  const [prompt, setPrompt] = useState('');
  const [issue, setIssue] = useState<string>();
  const [pending, setPending] = useState(false);
  const [openId, setOpenId] = useState(() => conversationIdOf(basePath, path));
  // A load runs only when the user opens a conversation (mount, a link, back or forward), never when the page itself
  // moves the URL to the conversation its first turn just started, whose turn is already shown
  const [loadRequest, setLoadRequest] = useState(() => ({ id: conversationIdOf(basePath, path), count: 0 }));
  const [loading, setLoading] = useState(() => conversationIdOf(basePath, path) !== undefined);
  const [loadIssue, setLoadIssue] = useState<string>();
  const [conversations, setConversations] = useState<readonly ConversationSummary[]>([]);
  const [listFailed, setListFailed] = useState(false);
  const [listVersion, setListVersion] = useState(0);
  const [deleteIssue, setDeleteIssue] = useState<string>();
  // The conversation whose trash button was pressed, while its dialog asks
  const [deleting, setDeleting] = useState<ConversationSummary>();
  const [firstName, setFirstName] = useState<string>();
  // Counts questions sent, so the answers scroll to each new one
  const [sent, setSent] = useState(0);
  const lastEntry = useRef<HTMLLIElement>(null);
  // Holds the panel's New Chat button (the design system's Button takes no ref)
  const newChat = useRef<HTMLDivElement>(null);
  const nextKey = useRef(0);
  // Counts the user's moves between conversations, so a turn or load that ends after one changes nothing on the screen
  // now shown
  const navigation = useRef(0);
  // Read through a ref, so a host that passes a new callback on each render never makes the page fetch again
  const unauthorized = useRef(onUnauthorized);
  useEffect(() => {
    unauthorized.current = onUnauthorized;
  }, [onUnauthorized]);

  // Every chat API call, but not the trace relay's posts to the public /traces route; the browser's fetch is looked up
  // at each call, as the clients do without one
  const api = useMemo(() => sessionFetch(send ?? ((input, init) => fetch(input, init)), () => unauthorized.current?.()), [send]);
  const options = { fetch: api };
  const update = (key: number, entry: Entry) => setEntries((current) => current.map((item) => (item.key === key ? entry : item)));

  /** Shows a conversation, or a new chat for none, and asks for its turns. */
  const show = useCallback((id: string | undefined) => {
    navigation.current += 1;
    setOpenId(id);
    setEntries([]);
    setLoadIssue(undefined);
    setDeleteIssue(undefined);
    setLoading(id !== undefined);
    // A new request even for a new chat, so a load still running for the conversation left behind is dropped
    setLoadRequest((current) => ({ id, count: current.count + 1 }));
  }, []);

  /** Moves the URL inside the page's own base path; the host keeps the app mounted (micro-frontends.md). */
  const go = (id: string | undefined) => {
    window.history.pushState(null, '', conversationPath(basePath, id));
    show(id);
  };

  // Back and forward reopen whatever the URL names
  useEffect(() => {
    const onPopState = () => show(conversationIdOf(basePath, window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [basePath, show]);

  useEffect(() => {
    let current = true;
    void listConversations(apiUrl, { fetch: api }).then((result) => {
      if (!current) return;
      setListFailed(result.kind === 'failed');
      if (result.kind === 'ok') setConversations(result.value.conversations);
    });
    return () => {
      current = false;
    };
  }, [apiUrl, api, listVersion]);

  // The welcome's name; without it the welcome greets without one
  useEffect(() => {
    let current = true;
    void firstNameOf(apiUrl, { fetch: api }).then((name) => {
      if (current) setFirstName(name);
    });
    return () => {
      current = false;
    };
  }, [apiUrl, api]);

  // The question box is docked under the answers, so a new question scrolls into view above it
  useEffect(() => {
    if (sent > 0) lastEntry.current?.scrollIntoView({ block: 'start' });
  }, [sent]);

  useEffect(() => {
    const { id } = loadRequest;
    if (id === undefined) return undefined;
    let current = true;
    void getConversation(apiUrl, id, { fetch: api }).then((result) => {
      if (!current) return;
      setLoading(false);
      if (result.kind === 'failed') {
        // In place of the conversation, in plain words (FR-009)
        setLoadIssue(failureMessage(result.failure));
        return;
      }
      setEntries(
        result.value.turns.map((turn): Entry => {
          const key = nextKey.current++;
          return turn.status === 'answered'
            ? { key, prompt: turn.prompt, state: 'answered', turn }
            : { key, prompt: turn.prompt, state: 'failed', message: failureMessage(turn.status) };
        }),
      );
    });
    return () => {
      current = false;
    };
  }, [apiUrl, api, loadRequest]);

  const loadHistory = useCallback((historySource: string, ref: string) => getRowHistory(apiUrl, historySource, ref, { fetch: api }), [apiUrl, api]);

  // Live sync (FR-005): the action's updateDataModel messages join the turn's, so the surface applies them in order:
  // the component shows its new state, and the turn's other components the new data, without a new turn
  async function act(key: number, turn: TurnView, componentId: string, name: string, kind: FormAction['kind'], context: Record<string, unknown>): Promise<ActionResult> {
    const action: FormAction = { name, kind, surfaceId: turn.id, sourceComponentId: componentId, timestamp: new Date().toISOString(), context };
    // The action's name and kind only: its values are what the user typed
    const span = startSpan('chat.action.submit', { 'session.id': sessionId(), 'chat.action.name': name, 'chat.action.kind': kind });
    const seen: { status?: number } = {};
    const result = await postAction(apiUrl, action, { ...options, traceparent: span.traceparent, onStatus: (status) => (seen.status = status) });
    relay.send(span.end(outcomeAttributes('chat.action.outcome', result.kind === 'failed' ? result.failure : result.kind, seen.status)));
    if (result.kind === 'ok') {
      setEntries((current) =>
        current.map((item) =>
          item.key === key && item.state === 'answered' ? { ...item, turn: { ...item.turn, messages: [...item.turn.messages, ...result.messages] } } : item,
        ),
      );
    }
    return result;
  }

  // Live data for a saved answer, read again without the model (FR-007a); a failure keeps the saved snapshot
  async function refresh(key: number, turn: TurnView): Promise<void> {
    const mark = (state: 'pending' | 'failed') =>
      setEntries((current) => current.map((item) => (item.key === key && item.state === 'answered' ? { ...item, refresh: state } : item)));
    mark('pending');
    const result = await refreshTurn(apiUrl, turn.id, options);
    if (result.kind === 'ok') update(key, { key, prompt: turn.prompt, state: 'answered', turn: result.value.turn });
    else mark('failed');
  }

  // Deletes stay soft (the chat service keeps the record for audit). Only deleting the open conversation leaves it
  async function remove(id: string): Promise<void> {
    setDeleteIssue(undefined);
    const result = await deleteConversation(apiUrl, id, options);
    if (result.kind === 'failed') {
      setDeleteIssue("The conversation couldn't be deleted. Try again.");
      return;
    }
    if (id === openId) go(undefined);
    setListVersion((version) => version + 1);
    // The deleted row's trash button goes with it, so focus would fall to the page; New Chat is the panel's next stop
    newChat.current?.querySelector('button')?.focus();
  }

  async function submit(text: string): Promise<void> {
    // One turn at a time: a second submit while one runs is ignored, not queued (US1 scenario 2)
    if (pending) return;
    const found = promptIssue(text);
    if (found !== undefined) {
      // The length only: the prompt may hold personal data
      console.info('prompt not sent', { promptLength: text.length });
      setIssue(found);
      return;
    }
    setIssue(undefined);
    setPending(true);
    const key = nextKey.current++;
    setEntries((current) => [...current, { key, prompt: text, state: 'pending', phase: undefined }]);
    setSent((count) => count + 1);
    // The turn's outcome and status only, never the prompt (#210); held in an object, since callbacks set it
    const span = startSpan('chat.turn.submit', { 'session.id': sessionId() });
    const seen: { status?: number; outcome: string } = { outcome: 'network' };
    const at = navigation.current;
    try {
      const result = await postTurn(
        apiUrl,
        { prompt: text, ...(openId !== undefined && { conversationId: openId }) },
        {
          onProgress: (event) => update(key, { key, prompt: text, state: 'pending', phase: event.phase }),
          traceparent: span.traceparent,
          onStatus: (status) => (seen.status = status),
          ...options,
        },
      );
      seen.outcome = result.kind === 'request-failed' ? result.failure : result.kind === 'answer' ? 'answered' : result.event.turn.status;
      // The user moved to another conversation meanwhile: the turn is recorded in its own, which the list shows; the
      // screen, the URL and the next question stay with the one now open
      if (navigation.current !== at) {
        if (result.kind !== 'request-failed') setListVersion((version) => version + 1);
        return;
      }
      if (result.kind === 'request-failed') {
        update(key, { key, prompt: text, state: 'failed', message: failureMessage(result.failure) });
        return;
      }
      // The turn is recorded in this conversation either way, so follow-ups join it; a new one gets its own URL
      const recorded = result.event.conversation.id;
      if (openId === undefined) {
        window.history.pushState(null, '', conversationPath(basePath, recorded));
        setOpenId(recorded);
      }
      setListVersion((version) => version + 1);
      if (result.kind === 'answer') {
        update(key, { key, prompt: text, state: 'answered', turn: result.event.turn });
        setPrompt('');
      } else update(key, { key, prompt: text, state: 'failed', message: failureMessage(result.event.turn.status) });
    } finally {
      relay.send(span.end(outcomeAttributes('chat.turn.outcome', seen.outcome, seen.status)));
      setPending(false);
    }
  }

  const open = conversations.find((conversation) => conversation.id === openId);
  // No conversation open and no question sent yet: the welcome, whose greeting is the page's one h1; otherwise the
  // conversation's header holds it
  const welcoming = openId === undefined && entries.length === 0;
  const questionBox = <QuestionBox prompt={prompt} onChange={setPrompt} pending={pending} issue={issue} onSubmit={() => void submit(prompt)} />;
  const deleteAlert = deleteIssue !== undefined && <Alert tone="error">{deleteIssue}</Alert>;

  return (
    <MessagesProvider value={{ ...chatPageMessages, ...messages }}>
      {/* The history panel beside the chat area, each the page's full height (micro-frontend contract: the host gives
          the page the whole area under its header, and the page pads its own sides) */}
      <div style={pageRow}>
        <CollapsiblePanel
          label="Chat history"
          showLabel="Show chat history"
          hideLabel="Hide chat history"
          resizable={HISTORY_PANEL}
          // In the panel's top bar after the toggle, filling the rest of its line; a column, so the button spans it
          action={
            <div ref={newChat} style={column}>
              <Button variant="secondary" onPress={() => go(undefined)}>
                <PlusIcon />
                New Chat
              </Button>
            </div>
          }
          rail={
            <Button variant="secondary" iconOnly aria-label="New Chat" onPress={() => go(undefined)}>
              <PlusIcon />
            </Button>
          }
        >
          <h2 style={{ margin: 0, paddingInline: vars['space.2'], fontSize: vars['font.size.md'], fontWeight: vars['font.weight.medium'], color: vars['theme.text'] }}>Recents</h2>
          {listFailed ? (
            <Alert tone="error">Your conversations couldn&apos;t be loaded.</Alert>
          ) : conversations.length === 0 ? (
            <p style={{ margin: 0, paddingInline: vars['space.2'], color: vars['theme.text-muted'] }}>No conversations yet.</p>
          ) : (
            <NavList
              label="Past conversations"
              items={conversations.map((conversation) => ({
                id: conversation.id,
                href: conversationPath(basePath, conversation.id),
                label: conversation.title,
                ...(conversation.id === openId && { current: true }),
                // The open conversation's turn would land in a deleted one, so its delete waits for the turn
                action: { label: 'Delete conversation', icon: <TrashIcon />, onPress: () => setDeleting(conversation), isDisabled: pending && conversation.id === openId },
              }))}
              onNavigate={(href) => go(conversationIdOf(basePath, href))}
            />
          )}
        </CollapsiblePanel>
        <div style={chatArea}>
          {welcoming ? (
            <Welcome heading={greeting(new Date().getHours(), firstName)} suggestions={suggestions} onAsk={(question) => void submit(question)} pending={pending}>
              {deleteAlert}
              {questionBox}
            </Welcome>
          ) : (
            <>
              <ConversationHeader {...headerOf(entries, open?.title, openId)} />
              {/* The answers scroll on their own; focusable, so a keyboard can scroll them when they hold no control. They
                  start from their content's height, so stacked on a small window they keep it */}
              <div role="region" aria-label="Conversation" tabIndex={0} style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: vars['space.4'] }}>
                <div style={{ ...CHAT_COLUMN, ...column, gap: vars['space.4'] }}>
                  {deleteAlert}
                  {loading && <ProgressIndicator label="Loading the conversation" />}
                  {loadIssue !== undefined && <Alert tone="error">{loadIssue}</Alert>}
                  <ol aria-label="Conversation" style={{ listStyle: 'none', padding: 0, margin: 0, ...column, gap: vars['space.4'] }}>
                    {entries.map((entry, index) => (
                      // A turn's blocks in order: the question, its text responses, then its A2UI answer
                      <li key={entry.key} ref={index === entries.length - 1 ? lastEntry : undefined} style={{ ...column, gap: vars['space.4'] }}>
                        <p style={questionBlock}>{entry.prompt}</p>
                        {entry.state === 'pending' && (
                          <TextResponse>
                            <div style={TEXT_BLOCK}>
                              <ProgressIndicator label={entry.phase === undefined ? 'Sending' : PHASE_LABELS[entry.phase]} />
                            </div>
                          </TextResponse>
                        )}
                        {entry.state === 'answered' && (
                          <>
                            {entry.turn.stale && (
                              // Said in words, not by colour alone (FR-007a)
                              <TextResponse>
                                <div style={{ ...TEXT_BLOCK, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: vars['space.2'] }}>
                                  <p style={{ margin: 0 }}>
                                    {entry.turn.asOf === null ? 'This data may have changed.' : `This data may have changed since ${formatAsOf(entry.turn.asOf)}.`}
                                  </p>
                                  <Button variant="secondary" isDisabled={entry.refresh === 'pending'} onPress={() => void refresh(entry.key, entry.turn)}>
                                    Refresh
                                  </Button>
                                </div>
                              </TextResponse>
                            )}
                            {entry.refresh === 'failed' && (
                              <TextResponse>
                                <Alert tone="error">The data couldn&apos;t be refreshed. Try again.</Alert>
                              </TextResponse>
                            )}
                            {/* A saved turn with nothing left to show, such as a Form never acted on, comes with no messages
                                and is its question alone (the chat service's historySurface); Surface reads no messages as invalid */}
                            {entry.turn.messages.length > 0 && (
                              <AnswerBlock>
                                <Surface
                                  messages={entry.turn.messages}
                                  asOf={entry.turn.asOf}
                                  onAction={(componentId, name, kind, context) => act(entry.key, entry.turn, componentId, name, kind, context)}
                                  loadHistory={loadHistory}
                                />
                              </AnswerBlock>
                            )}
                          </>
                        )}
                        {entry.state === 'failed' && (
                          <TextResponse>
                            <Alert tone="error" {...(!pending && { action: { label: 'Resend', onPress: () => void submit(entry.prompt) } })}>
                              {entry.message}
                            </Alert>
                          </TextResponse>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
              {/* Docked under the answers, in the same column */}
              <div style={{ flex: 'none', padding: `${vars['space.2']} ${vars['space.4']} ${vars['space.4']}` }}>
                <div style={CHAT_COLUMN}>{questionBox}</div>
              </div>
            </>
          )}
        </div>
      </div>
      {deleting !== undefined && (
        <ConfirmDialog
          isOpen
          onOpenChange={(isOpen) => {
            if (!isOpen) setDeleting(undefined);
          }}
          title="Delete this conversation?"
          message={`"${deleting.title}" and its answers will be removed from your history. You can't get it back, but a record of it is kept for audit.`}
          confirmLabel="Delete"
          cancelLabel="Keep it"
          onConfirm={() => void remove(deleting.id)}
        />
      )}
    </MessagesProvider>
  );
}
