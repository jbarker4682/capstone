import type { ReactNode, Ref } from 'react';
import type { FormAction, Messages, ProgressEvent, TurnView } from 'runtime-agnostic-chat-contracts';
import type { TraceRelay } from 'web-shared-telemetry';
import type { ActionResult } from '../features/actions/action-client.ts';
import type { LoadHistory } from '../features/history/RowHistory.tsx';

/**
 * Props accepted by the `ChatPage` container.
 */
export interface ChatPageProps {
  /**
   * Where the chat API is reached, from the registry's `config.apiUrl`.
   * @example '/api/chat'
   */
  apiUrl: string;

  /**
   * The mount base path the host gives the app; the prefix for the page's own conversation URLs.
   * @example '/capstone/chat'
   */
  basePath: string;

  /**
   * The full path when the host mounted the app; `<basePath>/<conversation id>` opens that conversation (FR-008).
   * @example '/capstone/chat/conv-123'
   */
  path: string;

  /**
   * Custom fetch implementation for tests; defaults to the browser's global `fetch`.
   */
  fetch?: typeof fetch;

  /**
   * Message overrides keyed by i18n message ID; overrides the page's default `en-US` wording (#239).
   */
  messages?: Messages;

  /**
   * Starter questions offered on the welcome screen; supplied by the app so the page names no domain data of its own.
   * @example ['Show my recent invoices']
   */
  suggestions?: readonly string[];

  /**
   * Trace relay destination for browser spans; tests inject a fake, otherwise defaults to `<apiUrl>/traces`.
   */
  telemetry?: TraceRelay;

  /**
   * Called when a chat API call returns `401` so the host can end the session and sign out.
   */
  onUnauthorized?: () => void;
}

/**
 * A turn item displayed in the active conversation timeline.
 */
export type TurnEntry =
  | {
      readonly key: number;
      readonly phase: ProgressEvent['phase'] | undefined;
      readonly prompt: string;
      readonly state: 'pending';
    }
  | {
      readonly key: number;
      readonly prompt: string;
      readonly refresh?: 'pending' | 'failed';
      readonly state: 'answered';
      readonly turn: TurnView;
    }
  | {
      readonly createdAt?: string;
      readonly key: number;
      readonly message: string;
      readonly prompt: string;
      readonly state: 'failed';
    };

/**
 * Input for submitting an A2UI form action against a recorded turn.
 */
export interface TurnActionInput {
  /**
   * ID of the surface component that triggered the action.
   * @example 'expense-form'
   */
  componentId: string;

  /**
   * Action payload values submitted by the user.
   * @example { amount: 42 }
   */
  context: Record<string, unknown>;

  /**
   * Local timeline key identifying the turn entry in `ChatPage` state.
   * @example 0
   */
  key: number;

  /**
   * Form action kind (`create`, `update`, or `delete`).
   * @example 'create'
   */
  kind: FormAction['kind'];

  /**
   * Published action name handled by the chat service.
   * @example 'create_expense'
   */
  name: string;

  /**
   * Recorded turn whose surface owns the action.
   */
  turn: TurnView;
}

/**
 * Span attribute key recording the outcome of a turn or form action request.
 */
export type SpanOutcomeKey = 'chat.turn.outcome' | 'chat.action.outcome';

/**
 * Props for `AnswerBlock`.
 */
export interface AnswerBlockProps {
  /**
   * Rendered A2UI surface inside the answer block.
   */
  children: ReactNode;
}

/**
 * Props for `TurnTime`.
 */
export interface TurnTimeProps {
  /**
   * ISO-8601 timestamp when the turn was recorded; omitted when never recorded.
   * @example '2026-12-12T18:30:00.000Z'
   */
  at: string | undefined;
}

/**
 * Props for `TurnItem`.
 */
export interface TurnItemProps {
  /**
   * The turn timeline entry to render.
   */
  entry: TurnEntry;

  /**
   * Whether another turn submission is currently in flight (disables Resend while pending).
   */
  pending: boolean;

  /**
   * Loads row audit history for a table row.
   */
  loadHistory: LoadHistory;

  /**
   * Submits an A2UI form action for an answered turn.
   */
  onAction: (input: TurnActionInput) => Promise<ActionResult>;

  /**
   * Refreshes stale live data for an answered turn without re-invoking the model.
   */
  onRefresh: (key: number, turn: TurnView) => Promise<void>;

  /**
   * Resends a failed prompt.
   */
  onResend: (prompt: string) => Promise<void>;

  /**
   * Optional ref attached to the last rendered turn item so new questions scroll into view.
   */
  itemRef?: Ref<HTMLLIElement> | undefined;
}
