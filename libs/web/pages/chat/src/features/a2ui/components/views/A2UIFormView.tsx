import { Alert, Button, Card, ConfirmDialog, Form, NumberField, Select, TextField, vars } from 'design-system';
import { useState, type SyntheticEvent } from 'react';
import { todayIn, type FormAction, type FormState, type MessageDescriptor, type Messages } from 'runtime-agnostic-chat-contracts';
import type { ActionResult } from '../../../actions/action-client.ts';
import { actionContext, type FormComponent, type FormField, type FormValue } from '../../action-context.ts';
import { formErrors } from '../../form-errors.ts';
import { useFormatMessage } from '../../messages.ts';
import { renderValue } from '../../value-renderers.tsx';

/** Sends a component's submit or cancel for its answer; the result says what to show. */
export type SendAction = (componentId: string, name: string, kind: FormAction['kind'], context: Record<string, unknown>) => Promise<ActionResult>;

/** The keys of the Form's own text, scoped as the owner's i18n design has them (#239). */
export const formMessageKeys = {
  Components: {
    Chat: {
      A2ui: {
        Form: {
          Submit: 'components.chat.a2ui.form.submit',
          Cancel: 'components.chat.a2ui.form.cancel',
          Failed: 'components.chat.a2ui.form.failed',
          Conflict: 'components.chat.a2ui.form.conflict',
          Submitted: 'components.chat.a2ui.form.submitted',
          Cancelled: 'components.chat.a2ui.form.cancelled',
          DiscardTitle: 'components.chat.a2ui.form.discardTitle',
          DiscardMessage: 'components.chat.a2ui.form.discardMessage',
          Discard: 'components.chat.a2ui.form.discard',
          KeepEditing: 'components.chat.a2ui.form.keepEditing',
        },
      },
    },
  },
};

const KEYS = formMessageKeys.Components.Chat.A2ui.Form;

/** The Form's `en-US` text. */
export const formMessages: Messages = {
  [KEYS.Submit]: 'Submit',
  [KEYS.Cancel]: 'Cancel',
  [KEYS.Failed]: "Your changes weren't saved. Your entries are kept.",
  [KEYS.Conflict]: 'This form was already completed.',
  [KEYS.Submitted]: 'Submitted.',
  [KEYS.Cancelled]: 'Cancelled.',
  [KEYS.DiscardTitle]: 'Discard your entries?',
  [KEYS.DiscardMessage]: "What you typed in this form won't be saved.",
  [KEYS.Discard]: 'Discard',
  [KEYS.KeepEditing]: 'Keep editing',
};

export interface A2UIFormViewProps {
  component: FormComponent;
  /** The Form's state in the surface's data model: pending until the user sends or cancels it, then read-only. */
  state: FormState;
  onAction: SendAction;
  /** The submit button's text; the Form's Submit message unless given. */
  submitLabel?: MessageDescriptor;
  /** The cancel button's text; the Form's Cancel message unless given. */
  cancelLabel?: MessageDescriptor;
  /** The surface's currency, which a sent Form's amounts show in; a field's own unit otherwise. */
  currency?: string | undefined;
}

type Notice = 'none' | 'failed' | 'conflict';

const numeric = (field: FormField) => field.type === 'decimal' || field.type === 'integer';

function FieldControl({ field, value, onChange, isDisabled }: { field: FormField; value: FormValue | undefined; onChange: (value: FormValue) => void; isDisabled: boolean }) {
  const format = useFormatMessage();
  const common = { name: field.key, label: format(field.label), isRequired: field.constraints.required, isDisabled };
  // A value set's items are data values, shown as stored
  if (field.values !== null) {
    return (
      <Select
        {...common}
        items={field.values.map((item) => ({ id: item, label: item }))}
        value={typeof value === 'string' && value !== '' ? value : null}
        onChange={(key) => onChange(key === null ? '' : String(key))}
      />
    );
  }
  if (numeric(field)) {
    return <NumberField {...common} value={typeof value === 'number' ? value : Number.NaN} onChange={onChange} />;
  }
  return <TextField {...common} value={typeof value === 'string' ? value : ''} onChange={onChange} {...(field.constraints.maxLength !== null && { maxLength: field.constraints.maxLength })} />;
}

/**
 * A Form the user sent or cancelled, as history shows it: read-only, with the values as sent (ADR 0069), each shown by
 * its field's kind as the table and the card show it (#243).
 */
function CompletedForm({ component, state, currency }: { component: FormComponent; state: Exclude<FormState, { status: 'pending' }>; currency: string | undefined }) {
  const format = useFormatMessage();
  const values = state.status === 'submitted' ? state.values : {};
  const sent = component.fields.filter((field) => values[field.key] !== undefined);
  return (
    <Card title={component.title} level={2}>
      {sent.length > 0 && (
        <dl style={{ display: 'grid', gap: vars['space.2'], margin: 0 }}>
          {sent.map((field) => (
            <div key={field.key}>
              <dt>{format(field.label)}</dt>
              <dd style={{ margin: 0 }}>{renderValue(field, values[field.key], currency)}</dd>
            </div>
          ))}
        </dl>
      )}
      <p role="status" style={{ margin: 0 }}>
        {format({ id: state.status === 'submitted' ? KEYS.Submitted : KEYS.Cancelled })}
      </p>
    </Card>
  );
}

/**
 * A metadata-driven Form for any action the datasets publish (T042): one control per field, chosen by the field's
 * value set and type, and Submit and Cancel unless the props name others. Every field and the action's rules are
 * checked before sending, as the service checks them; the service's refusals show on their fields too, and on any
 * other failure the entered values stay, so nothing is typed twice. Cancelling a changed Form asks first. Once sent or
 * cancelled, it shows read-only.
 */
export function A2UIFormView({ component, state, onAction, submitLabel = { id: KEYS.Submit }, cancelLabel = { id: KEYS.Cancel }, currency }: A2UIFormViewProps) {
  const format = useFormatMessage();
  const [values, setValues] = useState<Readonly<Record<string, FormValue>>>({});
  const [errors, setErrors] = useState<Readonly<Record<string, MessageDescriptor>>>({});
  const [notice, setNotice] = useState<Notice>('none');
  const [sending, setSending] = useState(false);

  if (state.status !== 'pending') return <CompletedForm component={component} state={state} currency={currency} />;

  const context = actionContext(component.fields, values);
  const changed = Object.keys(context).length > 0;
  // Completed elsewhere, so any further submit or cancel would be refused the same way
  const closed = notice === 'conflict';
  const isDisabled = sending || closed;

  async function send(kind: FormAction['kind']): Promise<void> {
    setSending(true);
    try {
      // The reply's state message turns this Form read-only (ChatPage applies it to the surface)
      const result = await onAction(component.id, component.action.event.name, kind, kind === 'submit' ? context : {});
      if (result.kind === 'ok') {
        setErrors({});
        setNotice('none');
      } else if (result.kind === 'invalid') {
        setErrors(result.fieldErrors);
        setNotice('none');
      } else setNotice(result.kind === 'conflict' ? 'conflict' : 'failed');
    } finally {
      setSending(false);
    }
  }

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isDisabled) return;
    const refused = formErrors(component, context, todayIn(component.timeZone, new Date()));
    setErrors(refused);
    if (Object.keys(refused).length === 0) void send('submit');
  };

  const cancel = () => {
    if (!isDisabled) void send('cancel');
  };

  // Formatted only when shown, so a refusal reads in the page's messages wherever it came from
  const shownErrors = Object.fromEntries(Object.entries(errors).map(([key, refusal]) => [key, format(refusal)]));

  return (
    <Card title={component.title} level={2}>
      {/* The page checks the fields itself, with the service's rules: native validation would only repeat it less clearly */}
      <Form aria-label={component.title} onSubmit={onSubmit} validationErrors={shownErrors} validationBehavior="aria">
        {component.fields.map((field) => (
          <FieldControl
            key={field.key}
            field={field}
            value={values[field.key]}
            isDisabled={isDisabled}
            onChange={(value) => {
              setValues((current) => ({ ...current, [field.key]: value }));
              // A changed value is checked again on the next submit. Its old refusal goes now: left to clear on blur, it
              // would move Submit out from under the pointer pressing it, and that first press would do nothing
              setErrors(({ [field.key]: _cleared, ...others }) => others);
              setNotice((current) => (current === 'conflict' ? current : 'none'));
            }}
          />
        ))}
        {notice === 'failed' && <Alert tone="error">{format({ id: KEYS.Failed })}</Alert>}
        {notice === 'conflict' && <Alert tone="warning">{format({ id: KEYS.Conflict })}</Alert>}
        <div style={{ display: 'flex', gap: vars['space.2'] }}>
          <Button type="submit" isDisabled={isDisabled}>
            {format(submitLabel)}
          </Button>
          {changed ? (
            <ConfirmDialog
              title={format({ id: KEYS.DiscardTitle })}
              message={format({ id: KEYS.DiscardMessage })}
              confirmLabel={format({ id: KEYS.Discard })}
              cancelLabel={format({ id: KEYS.KeepEditing })}
              onConfirm={cancel}
            >
              <Button variant="secondary" isDisabled={isDisabled}>
                {format(cancelLabel)}
              </Button>
            </ConfirmDialog>
          ) : (
            <Button variant="secondary" isDisabled={isDisabled} onPress={cancel}>
              {format(cancelLabel)}
            </Button>
          )}
        </div>
      </Form>
    </Card>
  );
}
