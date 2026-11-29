import { Card, vars } from 'design-system';
import type { CatalogComponentOf, Messages } from 'runtime-agnostic-chat-contracts';
import { formatAsOf, formatCell, type CellValue } from './format-value.ts';
import { useFormatMessage } from './messages.ts';

/** The keys of the card's text, scoped as the owner's i18n design has them (#239). */
export const cardMessageKeys = { Components: { Chat: { A2ui: { Card: { AsOf: 'components.chat.a2ui.card.asOf' } } } } };

/** The card's `en-US` text; `{asOf}` is when the data was read. */
export const cardMessages: Messages = { [cardMessageKeys.Components.Chat.A2ui.Card.AsOf]: 'Data as of {asOf}' };

export interface CardViewProps {
  component: CatalogComponentOf<'Card'>;
  /** Its bound values, resolved by the surface: each measure's value by key, and when the data was read. */
  values: unknown;
  asOf: unknown;
  currency: string | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// A bound value that is not a wire value shows as missing, rather than as whatever the data model held
function cellValue(value: unknown): CellValue {
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

/** A summary card: each measure the query asked for, labelled and formatted by its type and unit, and when the data was read. */
export function CardView({ component, values, asOf, currency }: CardViewProps) {
  const format = useFormatMessage();
  const byKey = isRecord(values) ? values : {};
  return (
    <Card title={component.title} level={2} {...(typeof asOf === 'string' && { meta: format({ id: cardMessageKeys.Components.Chat.A2ui.Card.AsOf }, { asOf: formatAsOf(asOf) }) })}>
      <dl style={{ display: 'grid', gap: vars['space.2'], margin: 0 }}>
        {component.measures.map((measure) => (
          <div key={measure.key}>
            <dt>{format(measure.label)}</dt>
            <dd style={{ margin: 0 }}>{formatCell(measure, cellValue(Object.hasOwn(byKey, measure.key) ? byKey[measure.key] : null), currency)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
