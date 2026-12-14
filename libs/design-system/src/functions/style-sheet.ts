import type { StyleRules } from '../types.ts';
import { serializeRecord } from './serialize-record.ts';

/**
 * Serializes one or more typed `StyleRules` objects into CSS text suitable for `useStyles(id, css)`.
 * Supports standard `CSSProperties`, `--*` custom properties, and nested `@...` at-rules such as `@container`, `@media`, and `@keyframes`.
 * Passing multiple `StyleRules` arguments preserves duplicate `@...` blocks (such as composed `focusRing` and `preferences` helpers) without key collisions.
 * Numeric values serialize verbatim without appending `px`, keeping design tokens and `rem` lengths explicit.
 * @example styleSheet({ '[data-ds] .row': { display: 'flex', minHeight: 0 } })
 */
export function styleSheet(...sheets: readonly StyleRules[]): string {
  return sheets
    .map((sheet) => serializeRecord(sheet))
    .filter((block) => block.length > 0)
    .join('\n');
}
