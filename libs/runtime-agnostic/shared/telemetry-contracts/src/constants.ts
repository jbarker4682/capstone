/**
 * The only attribute keys a browser span may carry (spec 012 T031, #210, critique R3-C14): ids, outcomes, statuses and
 * the OpenTelemetry browser Web Vitals event's fields. None holds free text, so no prompt, tool argument or row value
 * can ride on a browser span.
 */
export const BROWSER_SPAN_ATTRIBUTES = [
  'session.id',
  'chat.turn.outcome',
  'chat.action.name',
  // An action's kind: submit or cancel
  'chat.action.kind',
  // An action's outcome, kept apart from a turn's
  'chat.action.outcome',
  'http.response.status_code',
  'browser.web_vital.name',
  'browser.web_vital.value',
  'browser.web_vital.delta',
  'browser.web_vital.id',
  'browser.web_vital.rating',
  'browser.web_vital.navigation_type',
] as const;

// OTLP times are unsigned 64-bit nanoseconds
export const MAX_UNIX_NANO = 2n ** 64n - 1n;

export const MAX_ATTRIBUTES = 64;

/** The most spans one `POST /traces` may carry; the browser relay sends larger batches in parts. */
export const MAX_TRACE_SPANS = 50;
