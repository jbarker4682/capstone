import { Alert, Button, CollapsiblePanel, ConfirmDialog, PlusIcon, ProgressIndicator, useStyles, vars } from 'design-system';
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
import { HISTORY_PANEL, HISTORY_TIERS } from './chat-layout.ts';
import { CHAT_CLASS, chatPageCss } from './chat-page-css.ts';
import { deleteConversation, getConversation, listConversations, refreshTurn } from './features/conversations/conversation-client.ts';
import { conversationMessages } from './features/conversations/conversation-messages.ts';
import { ConversationHeader, type OpenConversation } from './features/conversations/ConversationHeader.tsx';
import { conversationIdOf, conversationPath } from './features/conversations/conversation-path.ts';
import { HistoryButton } from './features/conversations/HistoryButton.tsx';
import { HistoryList } from './features/conversations/HistoryList.tsx';
import { getRowHistory } from './features/history/history-client.ts';
import { rowHistoryMessages } from './features/history/RowHistory.tsx';
import { useOverflow } from './features/layout/use-overflow.ts';
import { firstNameOf } from './features/me/me-client.ts';
import { sessionFetch } from './features/session/session-fetch.ts';
import { failureMessage } from './features/turns/failure-message.ts';
import { promptIssue } from './features/turns/prompt-issue.ts';
import { QuestionBox, questionBoxMessages } from './features/turns/QuestionBox.tsx';
import { TEXT_BLOCK, TextResponse } from './features/turns/TextResponse.tsx';
import { postTurn } from './features/turns/turn-client.ts';
import { greeting } from './features/welcome/greeting.ts';
import { SuggestedQuestions, Welcome } from './features/welcome/Welcome.tsx';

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

/**
 * Every message the page's views show, in `en-US`: the shared checks' and the catalog's, then each view's own: the
 * answers', the history's and the question box's.
 */
export const chatPageMessages: Messages = {
  ...sharedMessages,
  ...surfaceMessages,
  ...dataTableMessages,
  ...cardMessages,
  ...formMessages,
  ...rowHistoryMessages,
  ...conversationMessages,
  ...questionBoxMessages,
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
  // A turn the service recorded before it failed carries when; one whose request failed before that has none
  | { readonly key: number; readonly prompt: string; readonly state: 'failed'; readonly message: string; readonly createdAt?: string };

/** When the service recorded the entry's turn; none while it runs, or when its request failed before it was recorded. */
function recordedAt(entry: Entry): string | undefined {
  if (entry.state === 'answered') return entry.turn.createdAt;
  return entry.state === 'failed' ? entry.createdAt : undefined;
}

// Friendly statuses only (FR-002): never a tool name or what the service is doing internally
const PHASE_LABELS: Readonly<Record<ProgressEvent['phase'], string>> = {
  thinking: 'Thinking',
  querying_data: 'Querying your data',
  validating_view: 'Checking the view',
};

const column: CSSProperties = { display: 'flex', flexDirection: 'column' };
// The chat column's own blocks, `space.4` apart
const stack: CSSProperties = { ...column, gap: vars['space.4'] };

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
// to scroll it (axe scrollable-region-focusable), and none while it fits; its ring shows on keyboard focus only. A
// named group, not a region: a conversation shows many answers, and landmarks are the page's own areas, each named once
function AnswerBlock({ children }: { children: ReactNode }) {
  const [ref, overflows] = useOverflow();
  return (
    <div ref={ref} role="group" aria-label="Answer" {...(overflows && { tabIndex: 0 })} className={CHAT_CLASS.focusable} style={answerBlock}>
      {children}
    </div>
  );
}

// A turn's time: muted and small, at the column's end under the turn, outside its A2UI block, so it never reads as an
// answer's own "Data as of" time
const turnTime: CSSProperties = { margin: 0, alignSelf: 'flex-end', fontSize: vars['font.size.sm'], color: vars['theme.text-muted'] };

/** When the service recorded the turn, in the reader's local date and time; nothing for a turn it never recorded. */
function TurnTime({ at }: { at: string | undefined }) {
  if (at === undefined) return null;
  return (
    <p style={turnTime}>
      <time dateTime={at}>{formatAsOf(at)}</time>
    </p>
  );
}

/**
 * The conversation header's values: its h1 is the open conversation's title, New Chat for a first question still
 * running, and a placeholder while an opened one is not in the list yet; then how many questions it shows and when
 * its newest answer was recorded.
 */
function headerOf(entries: readonly Entry[], openTitle: string | undefined, openId: string | undefined): OpenConversation {
  let lastAnswer: string | undefined;
  for (const entry of entries) if (entry.state === 'answered') lastAnswer = entry.turn.createdAt;
  return { title: openTitle ?? (openId === undefined ? 'New Chat' : 'Conversation'), questions: entries.length, lastAnswer };
}

export function ChatPage({ basePath, path, apiUrl, fetch: send, telemetry, messages, onUnauthorized, suggestions = [] }: ChatPageProps) {
  useStyles('chat-page', chatPageCss);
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
  // The history panel opened over the chat as a drawer, where the row has no room for it
  const [drawerOpen, setDrawerOpen] = useState(false);
  const lastEntry = useRef<HTMLLIElement>(null);
  // Holds the panel's New Chat button (the design system's Button takes no ref)
  const newChat = useRef<HTMLDivElement>(null);
  // The answers' region, and whether it takes focus once it shows: a pressed suggestion leaves with the welcome, and
  // focus would otherwise fall to the page
  const region = useRef<HTMLDivElement>(null);
  const focusRegion = useRef(false);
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

  // No conversation open and no question sent yet: the welcome, whose greeting is the page's one h1; otherwise the
  // conversation's header holds it
  const welcoming = openId === undefined && entries.length === 0;

  // A suggestion sent its question: its button left with the welcome, so the answers' region takes the focus
  useEffect(() => {
    if (welcoming || !focusRegion.current) return;
    focusRegion.current = false;
    region.current?.focus();
  }, [welcoming]);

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
            : { key, prompt: turn.prompt, state: 'failed', message: failureMessage(turn.status), createdAt: turn.createdAt };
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

  /** Sends a question; `fromSuggestion` when a welcome suggestion sent it, whose button leaves with the welcome. */
  async function submit(text: string, fromSuggestion = false): Promise<void> {
    // One turn at a time: a second submit while one runs is ignored, not queued (US1 scenario 2)
    if (pending) return;
    const found = promptIssue(text);
    if (found !== undefined) {
      // The length only: the prompt may hold personal data
      console.info('prompt not sent', { promptLength: text.length });
      setIssue(found);
      return;
    }
    focusRegion.current = fromSuggestion;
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
      } else update(key, { key, prompt: text, state: 'failed', message: failureMessage(result.event.turn.status), createdAt: result.event.turn.createdAt });
    } finally {
      relay.send(span.end(outcomeAttributes('chat.turn.outcome', seen.outcome, seen.status)));
      setPending(false);
    }
  }

  const open = conversations.find((conversation) => conversation.id === openId);
  const questionBox = <QuestionBox prompt={prompt} onChange={setPrompt} pending={pending} issue={issue} onSubmit={() => void submit(prompt)} />;
  const deleteAlert = deleteIssue !== undefined && <Alert tone="error">{deleteIssue}</Alert>;
  // Picking a conversation or New Chat in the history drawer also closes it; focus returns to the control that opened it
  const pick = (id: string | undefined) => {
    setDrawerOpen(false);
    go(id);
  };

  return (
    <MessagesProvider value={{ ...chatPageMessages, ...messages }}>
      {/* The history panel beside the chat pane, each the page's full height (micro-frontend contract: the host gives
          the page the whole area under its header, and the page pads its own sides). The row's width picks the tier:
          the panel, its rail, or neither (chatPageCss, and the panel's own tier rules) */}
      <div className={CHAT_CLASS.row}>
        <CollapsiblePanel
          label="Chat history"
          showLabel="Show chat history"
          hideLabel="Hide chat history"
          resizable={HISTORY_PANEL}
          tiers={HISTORY_TIERS}
          drawerOpen={drawerOpen}
          onDrawerOpenChange={setDrawerOpen}
          // In the panel's top bar after the toggle, filling the rest of its line; a column, so the button spans it
          action={
            <div ref={newChat} style={column}>
              <Button variant="secondary" onPress={() => pick(undefined)}>
                <PlusIcon />
                New Chat
              </Button>
            </div>
          }
          rail={
            <Button variant="secondary" iconOnly aria-label="New Chat" onPress={() => pick(undefined)}>
              <PlusIcon />
            </Button>
          }
        >
          {/* A trash button leaves the drawer open: its dialog returns focus to it, or after a delete to New Chat */}
          <HistoryList conversations={conversations} failed={listFailed} openId={openId} basePath={basePath} pending={pending} onOpen={pick} onDelete={setDeleting} />
        </CollapsiblePanel>
        {/* The pane's slots, in one column: the top row, the greeting or the answers, the question box, then the
            suggestions. The question box keeps its place in it across both views, so it stays one element */}
        <div className={CHAT_CLASS.pane}>
          <ConversationHeader leading={<HistoryButton open={drawerOpen} onOpen={() => setDrawerOpen(true)} />} conversation={welcoming ? undefined : headerOf(entries, open?.title, openId)} />
          {welcoming ? (
            <div key="welcome" className={`${CHAT_CLASS.lead} ${CHAT_CLASS.gutter}`}>
              <div className={CHAT_CLASS.column} style={stack}>
                <Welcome heading={greeting(new Date().getHours(), firstName)}>{deleteAlert}</Welcome>
              </div>
            </div>
          ) : (
            // The answers scroll on their own; focusable, so a keyboard can scroll them when they hold no control. They
            // start from their content's height, so stacked on a small window they keep it
            <div key="conversation" ref={region} role="region" aria-label="Conversation" tabIndex={0} className={`${CHAT_CLASS.thread} ${CHAT_CLASS.gutter} ${CHAT_CLASS.focusable}`}>
              <div className={CHAT_CLASS.column} style={stack}>
                {deleteAlert}
                {loading && <ProgressIndicator label="Loading the conversation" />}
                {loadIssue !== undefined && <Alert tone="error">{loadIssue}</Alert>}
                <ol aria-label="Conversation" style={{ listStyle: 'none', padding: 0, margin: 0, ...stack }}>
                  {entries.map((entry, index) => (
                    // A turn's blocks in order: the question, its text responses, its A2UI answer, then when it was asked
                    <li key={entry.key} ref={index === entries.length - 1 ? lastEntry : undefined} style={stack}>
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
                      <TurnTime at={recordedAt(entry)} />
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
          {/* Under the greeting, or docked under the answers, in the same column */}
          <div key="composer" className={`${CHAT_CLASS.composer} ${CHAT_CLASS.gutter}`}>
            <div className={CHAT_CLASS.column}>{questionBox}</div>
          </div>
          <div key="suggestions" className={`${CHAT_CLASS.suggestions} ${CHAT_CLASS.gutter}`} {...(welcoming && { 'data-open': '' })}>
            {welcoming && (
              <div className={CHAT_CLASS.column}>
                <SuggestedQuestions suggestions={suggestions} onAsk={(question) => void submit(question, true)} pending={pending} />
              </div>
            )}
          </div>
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
