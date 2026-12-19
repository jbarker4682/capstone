import { Alert, Card, vars } from 'design-system';
import type { CatalogComponentOf, Messages } from 'runtime-agnostic-chat-contracts';
import { formatAsOf, type CellValue } from '../../format-value.ts';
import { useFormatMessage } from '../../messages.ts';
import { renderValue } from '../../value-renderers.tsx';

/** The keys of the card's text, scoped as the owner's i18n design has them (#239). */
export const cardMessageKeys = {
  Components: {
    Chat: {
      A2ui: {
        Card: {
          AsOf: 'components.chat.a2ui.card.asOf',
          Unshowable: 'components.chat.a2ui.card.unshowable',
          Empty: 'components.chat.a2ui.card.empty',
        },
      },
    },
  },
};

const KEYS = cardMessageKeys.Components.Chat.A2ui.Card;

/** The card's `en-US` text; `{asOf}` is when the data was read. */
export const cardMessages: Messages = {
  [KEYS.AsOf]: 'Data as of {asOf}',
  [KEYS.Unshowable]: "This summary can't be shown.",
  [KEYS.Empty]: 'No rows matched your question.',
};

export interface CardViewProps {
  component: CatalogComponentOf<'Card'>;
  /** Its bound values, resolved by the surface: each measure's value by key, and when the data was read. */
  values: unknown;
  boundAsOf: unknown;
  currency: string | undefined;
  /** The answer's `asOf`, when the component's own binding holds none. */
  asOf: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// A bound value that is not a wire value shows as missing, rather than as whatever the data model held
function cellValue(value: unknown): CellValue {
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

/**
 * A summary card: each measure the query asked for, labelled and shown by its kind, and when the data was read. A
 * summary over no rows has a value for none of its measures (#348), so it says no rows matched, once, rather than a
 * row of no-value marks.
 */
export function CardView({ component, values, boundAsOf, currency, asOf }: CardViewProps) {
  const format = useFormatMessage();
  // Only the affected component shows the error, never the host or the other answers (FR-009)
  if (!isRecord(values)) {return <Alert tone="error">{format({ id: KEYS.Unshowable })}</Alert>;}
  const shownAsOf = typeof boundAsOf === 'string' ? boundAsOf : asOf;
  const measures = component.measures.map((measure) => ({ measure, value: cellValue(Object.hasOwn(values, measure.key) ? values[measure.key] : null) }));
  return (
    <Card title={component.title} level={2} {...(shownAsOf !== null && { meta: format({ id: KEYS.AsOf }, { asOf: formatAsOf(shownAsOf) }) })}>
      {measures.every(({ value }) => value === null) ? (
        <p style={{ margin: 0, color: vars['theme.text-muted'] }}>{format({ id: KEYS.Empty })}</p>
      ) : (
        <dl style={{ display: 'grid', gap: vars['space.2'], margin: 0 }}>
          {measures.map(({ measure, value }) => (
            <div key={measure.key}>
              <dt>{format(measure.label)}</dt>
              <dd style={{ margin: 0 }}>{renderValue(measure, value, currency)}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}
