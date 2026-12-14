import { Alert, Button, CollapsiblePanel, ConfirmDialog, PlusIcon, ProgressIndicator, useStyles } from 'design-system';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConversationSummary, FormAction, TurnView } from 'runtime-agnostic-chat-contracts';
import { sessionId, startSpan, traceRelay } from 'web-shared-telemetry';
import { HISTORY_PANEL, HISTORY_TIERS } from '../chat-layout.ts';
import { CHAT_CLASS, chatPageCss } from '../chat-page-css.ts';
import { MessagesProvider } from '../features/a2ui/messages.ts';
import { postAction, type ActionResult } from '../features/actions/action-client.ts';
import { ConversationHeader } from '../features/conversations/components/ConversationHeader.tsx';
import { HistoryButton } from '../features/conversations/components/history/HistoryButton.tsx';
import { HistoryList } from '../features/conversations/components/history/HistoryList.tsx';
import { deleteConversation, getConversation, listConversations, refreshTurn } from '../features/conversations/conversation-client.ts';
import { conversationIdOf, conversationPath } from '../features/conversations/conversation-path.ts';
import { getRowHistory } from '../features/history/history-client.ts';
import { firstNameOf } from '../features/me/me-client.ts';
import { sessionFetch } from '../features/session/session-fetch.ts';
import { QuestionBox } from '../features/turns/components/QuestionBox.tsx';
import { failureMessage } from '../features/turns/failure-message.ts';
import { promptIssue } from '../features/turns/prompt-issue.ts';
import { postTurn } from '../features/turns/turn-client.ts';
import { SuggestedQuestions } from '../features/welcome/components/SuggestedQuestions.tsx';
import { Welcome } from '../features/welcome/components/Welcome.tsx';
import { greeting } from '../features/welcome/greeting.ts';
import { TurnItem } from './components/TurnItem.tsx';
import { CHAT_PAGE_MESSAGES } from './constants.ts';
import { headerOf } from './functions/header-of.ts';
import { outcomeAttributes } from './functions/outcome-attributes.ts';
import { COLUMN_STYLE, CONVERSATION_LIST_STYLE, STACK_STYLE } from './styles.ts';
import type { ChatPageProps, TurnActionInput, TurnEntry } from './types.ts';

/**
 * Stateful container for the chat application page.
 * Manages conversation routing, history sidebar, turn streaming, A2UI form actions, and browser telemetry spans.
 */
export function ChatPage({
  apiUrl,
  basePath,
  fetch: send,
  messages,
  onUnauthorized,
  path,
  suggestions = [],
  telemetry,
}: ChatPageProps) {
  useStyles('chat-page', chatPageCss);

  // One relay per URL for the page's lifetime (web-shared-telemetry), so this is a lookup after the first render
  const relay = telemetry ?? traceRelay(`${apiUrl}/traces`);

  const [entries, setEntries] = useState<readonly TurnEntry[]>([]);
  const [prompt, setPrompt] = useState('');
  const [issue, setIssue] = useState<string>();
  const [pending, setPending] = useState(false);
  const [openId, setOpenId] = useState(() => conversationIdOf(basePath, path));
  // A load runs only when the user opens a conversation (mount, a link, back or forward), never when the page itself
  // moves the URL to the conversation its first turn just started, whose turn is already shown
  const [loadRequest, setLoadRequest] = useState(() => ({
    count: 0,
    id: conversationIdOf(basePath, path),
  }));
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
  const api = useMemo(
    () => sessionFetch(send ?? ((input, init) => fetch(input, init)), () => unauthorized.current?.()),
    [send],
  );
  const options = { fetch: api };

  const update = (key: number, entry: TurnEntry) => {
    setEntries((current) => current.map((item) => (item.key === key ? entry : item)));
  };

  /** Shows a conversation, or a new chat for none, and asks for its turns. */
  const show = useCallback((id: string | undefined) => {
    navigation.current += 1;
    setOpenId(id);
    setEntries([]);
    setLoadIssue(undefined);
    setDeleteIssue(undefined);
    setLoading(id !== undefined);
    // A new request even for a new chat, so a load still running for the conversation left behind is dropped
    setLoadRequest((current) => ({
      count: current.count + 1,
      id,
    }));
  }, []);

  /** Moves the URL inside the page's own base path; the host keeps the app mounted (micro-frontends.md). */
  const go = (id: string | undefined) => {
    window.history.pushState(null, '', conversationPath(basePath, id));
    show(id);
  };

  // Back and forward reopen whatever the URL names
  useEffect(() => {
    const onPopState = () => {
      show(conversationIdOf(basePath, window.location.pathname));
    };

    window.addEventListener('popstate', onPopState);

    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [basePath, show]);

  useEffect(() => {
    let current = true;

    async function loadConversations(): Promise<void> {
      const result = await listConversations(apiUrl, { fetch: api });

      if (!current) {
        return;
      }

      setListFailed(result.kind === 'failed');

      if (result.kind === 'ok') {
        setConversations(result.value.conversations);
      }
    }

    void loadConversations();

    return () => {
      current = false;
    };
  }, [apiUrl, api, listVersion]);

  // The welcome's name; without it the welcome greets without one
  useEffect(() => {
    let current = true;

    async function loadFirstName(): Promise<void> {
      const name = await firstNameOf(apiUrl, { fetch: api });

      if (current) {
        setFirstName(name);
      }
    }

    void loadFirstName();

    return () => {
      current = false;
    };
  }, [apiUrl, api]);

  // The question box is docked under the answers, so a new question scrolls into view above it
  useEffect(() => {
    if (sent > 0) {
      lastEntry.current?.scrollIntoView({ block: 'start' });
    }
  }, [sent]);

  // No conversation open and no question sent yet: the welcome, whose greeting is the page's one h1; otherwise the
  // conversation's header holds it
  const welcoming = openId === undefined && entries.length === 0;

  // A suggestion sent its question: its button left with the welcome, so the answers' region takes the focus
  useEffect(() => {
    if (welcoming || !focusRegion.current) {
      return;
    }

    focusRegion.current = false;
    region.current?.focus();
  }, [welcoming]);

  useEffect(() => {
    const { id } = loadRequest;

    if (id === undefined) {
      return undefined;
    }

    let current = true;

    async function loadConversation(conversationId: string): Promise<void> {
      const result = await getConversation(apiUrl, conversationId, { fetch: api });

      if (!current) {
        return;
      }

      setLoading(false);

      if (result.kind === 'failed') {
        // In place of the conversation, in plain words (FR-009)
        setLoadIssue(failureMessage(result.failure));
        return;
      }

      setEntries(
        result.value.turns.map((turn): TurnEntry => {
          const key = nextKey.current++;

          if (turn.status === 'answered') {
            return {
              key,
              prompt: turn.prompt,
              state: 'answered',
              turn,
            };
          }

          return {
            createdAt: turn.createdAt,
            key,
            message: failureMessage(turn.status),
            prompt: turn.prompt,
            state: 'failed',
          };
        }),
      );
    }

    void loadConversation(id);

    return () => {
      current = false;
    };
  }, [apiUrl, api, loadRequest]);

  const loadHistory = useCallback(
    (historySource: string, ref: string) => getRowHistory(apiUrl, historySource, ref, { fetch: api }),
    [apiUrl, api],
  );

  // Live sync (FR-005): the action's updateDataModel messages join the turn's, so the surface applies them in order:
  // the component shows its new state, and the turn's other components the new data, without a new turn
  async function act({ componentId, context, key, kind, name, turn }: TurnActionInput): Promise<ActionResult> {
    const action: FormAction = {
      context,
      kind,
      name,
      sourceComponentId: componentId,
      surfaceId: turn.id,
      timestamp: new Date().toISOString(),
    };
    // The action's name and kind only: its values are what the user typed
    const span = startSpan('chat.action.submit', {
      'chat.action.kind': kind,
      'chat.action.name': name,
      'session.id': sessionId(),
    });
    const seen: { status?: number } = {};

    const result = await postAction(apiUrl, action, {
      ...options,
      onStatus: (status) => {
        seen.status = status;
      },
      traceparent: span.traceparent,
    });
    const outcome = result.kind === 'failed'
      ? result.failure
      : result.kind;

    relay.send(span.end(outcomeAttributes('chat.action.outcome', outcome, seen.status)));

    if (result.kind === 'ok') {
      setEntries((current) =>
        current.map((item) => {
          if (item.key !== key || item.state !== 'answered') {
            return item;
          }

          return {
            ...item,
            turn: {
              ...item.turn,
              messages: [...item.turn.messages, ...result.messages],
            },
          };
        }),
      );
    }

    return result;
  }

  // Live data for a saved answer, read again without the model (FR-007a); a failure keeps the saved snapshot
  async function refresh(key: number, turn: TurnView): Promise<void> {
    const mark = (state: 'pending' | 'failed') => {
      setEntries((current) =>
        current.map((item) =>
          item.key === key && item.state === 'answered'
            ? { ...item, refresh: state }
            : item,
        ),
      );
    };

    mark('pending');

    const result = await refreshTurn(apiUrl, turn.id, options);

    if (result.kind === 'ok') {
      update(key, {
        key,
        prompt: turn.prompt,
        state: 'answered',
        turn: result.value.turn,
      });
    } else {
      mark('failed');
    }
  }

  // Deletes stay soft (the chat service keeps the record for audit). Only deleting the open conversation leaves it
  async function remove(id: string): Promise<void> {
    setDeleteIssue(undefined);

    const result = await deleteConversation(apiUrl, id, options);

    if (result.kind === 'failed') {
      setDeleteIssue("The conversation couldn't be deleted. Try again.");
      return;
    }

    if (id === openId) {
      go(undefined);
    }

    setListVersion((version) => version + 1);
    // The deleted row's trash button goes with it, so focus would fall to the page; New Chat is the panel's next stop
    newChat.current?.querySelector('button')?.focus();
  }

  /** Sends a question; `fromSuggestion` when a welcome suggestion sent it, whose button leaves with the welcome. */
  async function submit(text: string, fromSuggestion = false): Promise<void> {
    // One turn at a time: a second submit while one runs is ignored, not queued (US1 scenario 2)
    if (pending) {
      return;
    }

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

    setEntries((current) => [
      ...current,
      {
        key,
        phase: undefined,
        prompt: text,
        state: 'pending',
      },
    ]);
    setSent((count) => count + 1);

    // The turn's outcome and status only, never the prompt (#210); held in an object, since callbacks set it
    const span = startSpan('chat.turn.submit', { 'session.id': sessionId() });
    const seen: { outcome: string; status?: number } = { outcome: 'network' };
    const at = navigation.current;

    try {
      const result = await postTurn(
        apiUrl,
        {
          ...(openId !== undefined && { conversationId: openId }),
          prompt: text,
        },
        {
          ...options,
          onProgress: (event) => {
            update(key, {
              key,
              phase: event.phase,
              prompt: text,
              state: 'pending',
            });
          },
          onStatus: (status) => {
            seen.status = status;
          },
          traceparent: span.traceparent,
        },
      );

      switch (result.kind) {
        case 'request-failed': {
          seen.outcome = result.failure;
          break;
        }

        case 'answer': {
          seen.outcome = 'answered';
          break;
        }

        case 'error': {
          seen.outcome = result.event.turn.status;
          break;
        }
      }

      // The user moved to another conversation meanwhile: the turn is recorded in its own, which the list shows; the
      // screen, the URL and the next question stay with the one now open
      if (navigation.current !== at) {
        if (result.kind !== 'request-failed') {
          setListVersion((version) => version + 1);
        }

        return;
      }

      if (result.kind === 'request-failed') {
        update(key, {
          key,
          message: failureMessage(result.failure),
          prompt: text,
          state: 'failed',
        });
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
        update(key, {
          key,
          prompt: text,
          state: 'answered',
          turn: result.event.turn,
        });
        setPrompt('');
      } else {
        update(key, {
          createdAt: result.event.turn.createdAt,
          key,
          message: failureMessage(result.event.turn.status),
          prompt: text,
          state: 'failed',
        });
      }
    } finally {
      relay.send(span.end(outcomeAttributes('chat.turn.outcome', seen.outcome, seen.status)));
      setPending(false);
    }
  }

  const open = conversations.find((conversation) => conversation.id === openId);
  const questionBox = (
    <QuestionBox
      prompt={prompt}
      onChange={setPrompt}
      pending={pending}
      issue={issue}
      onSubmit={() => void submit(prompt)}
    />
  );
  const deleteAlert = deleteIssue !== undefined && <Alert tone="error">{deleteIssue}</Alert>;

  // Picking a conversation or New Chat in the history drawer also closes it; focus returns to the control that opened it
  const pick = (id: string | undefined) => {
    setDrawerOpen(false);
    go(id);
  };

  return (
    <MessagesProvider value={{ ...CHAT_PAGE_MESSAGES, ...messages }}>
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
            <div ref={newChat} style={COLUMN_STYLE}>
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
          <HistoryList
            conversations={conversations}
            failed={listFailed}
            openId={openId}
            basePath={basePath}
            pending={pending}
            onOpen={pick}
            onDelete={setDeleting}
          />
        </CollapsiblePanel>
        {/* The pane's slots, in one column: the top row, the greeting or the answers, the question box, then the
            suggestions. The question box keeps its place in it across both views, so it stays one element */}
        <div className={CHAT_CLASS.pane}>
          <ConversationHeader
            leading={<HistoryButton open={drawerOpen} onOpen={() => setDrawerOpen(true)} />}
            conversation={welcoming ? undefined : headerOf(entries, open?.title, openId)}
          />
          {welcoming ? (
            <div key="welcome" className={`${CHAT_CLASS.lead} ${CHAT_CLASS.gutter}`}>
              <div className={CHAT_CLASS.column} style={STACK_STYLE}>
                <Welcome heading={greeting(new Date().getHours(), firstName)}>{deleteAlert}</Welcome>
              </div>
            </div>
          ) : (
            // The answers scroll on their own; focusable, so a keyboard can scroll them when they hold no control. They
            // start from their content's height, so stacked on a small window they keep it
            <div
              key="conversation"
              ref={region}
              role="region"
              aria-label="Conversation"
              tabIndex={0}
              className={`${CHAT_CLASS.thread} ${CHAT_CLASS.gutter} ${CHAT_CLASS.focusable}`}
            >
              <div className={CHAT_CLASS.column} style={STACK_STYLE}>
                {deleteAlert}
                {loading && <ProgressIndicator label="Loading the conversation" />}
                {loadIssue !== undefined && <Alert tone="error">{loadIssue}</Alert>}
                <ol aria-label="Conversation" style={CONVERSATION_LIST_STYLE}>
                  {entries.map((entry, index) => (
                    <TurnItem
                      key={entry.key}
                      entry={entry}
                      itemRef={index === entries.length - 1 ? lastEntry : undefined}
                      loadHistory={loadHistory}
                      onAction={act}
                      onRefresh={refresh}
                      onResend={(text) => submit(text)}
                      pending={pending}
                    />
                  ))}
                </ol>
              </div>
            </div>
          )}
          {/* Under the greeting, or docked under the answers, in the same column */}
          <div key="composer" className={`${CHAT_CLASS.composer} ${CHAT_CLASS.gutter}`}>
            <div className={CHAT_CLASS.column}>{questionBox}</div>
          </div>
          <div
            key="suggestions"
            className={`${CHAT_CLASS.suggestions} ${CHAT_CLASS.gutter}`}
            {...(welcoming && { 'data-open': '' })}
          >
            {welcoming && (
              <div className={CHAT_CLASS.column}>
                <SuggestedQuestions
                  suggestions={suggestions}
                  onAsk={(question) => void submit(question, true)}
                  pending={pending}
                />
              </div>
            )}
          </div>
        </div>
      </div>
      {deleting !== undefined && (
        <ConfirmDialog
          isOpen
          onOpenChange={(isOpen) => {
            if (!isOpen) {
              setDeleting(undefined);
            }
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
