import { Alert, Button, ConfirmDialog, NavList, ProgressIndicator, Stack, TextField, vars } from 'design-system';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import type { ConversationSummary, FormAction, Messages, ProgressEvent, TurnView } from 'runtime-agnostic-chat-contracts';
import { sessionId, startSpan, traceRelay, type SpanAttributes, type TraceRelay } from 'web-shared-telemetry';
import { postAction, type ActionResult } from './features/actions/action-client.ts';
import { cardMessages } from './features/a2ui/CardView.tsx';
import { dataTableMessages } from './features/a2ui/DataTableView.tsx';
import { formatAsOf } from './features/a2ui/format-value.ts';
import { formMessages } from './features/a2ui/FormView.tsx';
import { MessagesProvider, sharedMessages } from './features/a2ui/messages.ts';
import { Surface, surfaceMessages } from './features/a2ui/Surface.tsx';
import { deleteConversation, getConversation, listConversations, refreshTurn } from './features/conversations/conversation-client.ts';
import { conversationIdOf, conversationPath } from './features/conversations/conversation-path.ts';
import { getRowHistory } from './features/history/history-client.ts';
import { rowHistoryMessages } from './features/history/RowHistory.tsx';
import { sessionFetch } from './features/session/session-fetch.ts';
import { failureMessage } from './features/turns/failure-message.ts';
import { promptIssue } from './features/turns/prompt-issue.ts';
import { postTurn } from './features/turns/turn-client.ts';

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

// The host already shows the app name as the page's h1, so the page starts at h2
export function ChatPage({ basePath, path, apiUrl, fetch: send, telemetry, messages, onUnauthorized }: ChatPageProps) {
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

  async function remove(id: string): Promise<void> {
    const result = await deleteConversation(apiUrl, id, options);
    if (result.kind === 'failed') {
      setDeleteIssue("The conversation couldn't be deleted. Try again.");
      return;
    }
    go(undefined);
    setListVersion((version) => version + 1);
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

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit(prompt);
  };

  const open = conversations.find((conversation) => conversation.id === openId);

  return (
    <MessagesProvider value={{ ...chatPageMessages, ...messages }}>
      {/* The host's page container pads the sides */}
      <Stack gap="space.4">
        <h2>{'Chat'}</h2>
        {/* The list beside the conversation; it moves above it when the two don't fit side by side (WCAG 1.4.10) */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: vars['space.4'] }}>
          <div style={{ flex: '0 1 16rem', minWidth: 0 }}>
            <Stack gap="space.2">
              <div>
                <Button variant="secondary" onPress={() => go(undefined)}>
                  New chat
                </Button>
              </div>
              {listFailed ? (
                <Alert tone="error">Your conversations couldn&apos;t be loaded.</Alert>
              ) : conversations.length === 0 ? (
                <p style={{ margin: 0, color: vars['theme.text-muted'] }}>No conversations yet.</p>
              ) : (
                <NavList
                  label="Conversations"
                  items={conversations.map((conversation) => ({
                    id: conversation.id,
                    href: conversationPath(basePath, conversation.id),
                    label: conversation.title,
                    ...(conversation.id === openId && { current: true }),
                  }))}
                  onNavigate={(href) => go(conversationIdOf(basePath, href))}
                />
              )}
            </Stack>
          </div>
          <div style={{ flex: '1 1 30rem', minWidth: 0 }}>
            <Stack gap="space.4">
              {open !== undefined && (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: vars['space.2'] }}>
                  <h3 style={{ margin: 0 }}>{open.title}</h3>
                  <ConfirmDialog
                    title="Delete this conversation?"
                    message="It will no longer be listed. Its record is kept for the audit trail."
                    confirmLabel="Delete"
                    onConfirm={() => void remove(open.id)}
                  >
                    <Button variant="secondary" isDisabled={pending}>
                      Delete conversation
                    </Button>
                  </ConfirmDialog>
                </div>
              )}
              {deleteIssue !== undefined && <Alert tone="error">{deleteIssue}</Alert>}
              {loading && <ProgressIndicator label="Loading the conversation" />}
              {loadIssue !== undefined && <Alert tone="error">{loadIssue}</Alert>}
              <ol aria-label="Conversation" style={{ listStyle: 'none', padding: 0, margin: 0, ...column, gap: vars['space.4'] }}>
                {entries.map((entry) => (
                  <li key={entry.key} style={{ ...column, gap: vars['space.2'] }}>
                    <p style={{ margin: 0, fontWeight: vars['font.weight.medium'] }}>{entry.prompt}</p>
                    {entry.state === 'pending' && <ProgressIndicator label={entry.phase === undefined ? 'Sending' : PHASE_LABELS[entry.phase]} />}
                    {entry.state === 'answered' && (
                      <>
                        {entry.turn.stale && (
                          // Said in words, not by colour alone (FR-007a)
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: vars['space.2'] }}>
                            <p style={{ margin: 0 }}>
                              {entry.turn.asOf === null ? 'This data may have changed.' : `This data may have changed since ${formatAsOf(entry.turn.asOf)}.`}
                            </p>
                            <Button variant="secondary" isDisabled={entry.refresh === 'pending'} onPress={() => void refresh(entry.key, entry.turn)}>
                              Refresh
                            </Button>
                          </div>
                        )}
                        {entry.refresh === 'failed' && <Alert tone="error">The data couldn&apos;t be refreshed. Try again.</Alert>}
                        {/* A saved turn with nothing left to show, such as a Form never acted on, comes with no messages and
                            is its prompt alone (the chat service's historySurface); Surface reads no messages as invalid */}
                        {entry.turn.messages.length > 0 && (
                          <Surface
                            messages={entry.turn.messages}
                            asOf={entry.turn.asOf}
                            onAction={(componentId, name, kind, context) => act(entry.key, entry.turn, componentId, name, kind, context)}
                            loadHistory={loadHistory}
                          />
                        )}
                      </>
                    )}
                    {entry.state === 'failed' && (
                      <Alert tone="error" {...(!pending && { action: { label: 'Resend', onPress: () => void submit(entry.prompt) } })}>
                        {entry.message}
                      </Alert>
                    )}
                  </li>
                ))}
              </ol>
              <form onSubmit={onSubmit} aria-busy={pending} style={{ ...column, gap: vars['space.2'] }}>
                <TextField
                  label="Your question"
                  value={prompt}
                  onChange={setPrompt}
                  isDisabled={pending}
                  isInvalid={issue !== undefined}
                  // Shown through ARIA only: native validation would mark the input invalid and the browser would then block
                  // every later submit, so a corrected prompt could never be sent
                  validationBehavior="aria"
                  {...(issue !== undefined && { errorMessage: issue })}
                />
                <div>
                  <Button type="submit" isDisabled={pending}>
                    Ask
                  </Button>
                </div>
              </form>
            </Stack>
          </div>
        </div>
      </Stack>
    </MessagesProvider>
  );
}
