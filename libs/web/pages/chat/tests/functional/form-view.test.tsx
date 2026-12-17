import { DesignSystemRoot } from 'design-system';
import {
  FIELD_MESSAGE_KEYS,
  fieldRefusal,
  fieldSchema,
  RULE_MESSAGE_KEYS,
  todayIn,
  type FormState,
  type MessageDescriptor,
  type Messages,
} from 'runtime-agnostic-chat-contracts';
import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { CHAT_PAGE_MESSAGES as chatPageMessages } from '../../src/container/constants.ts';
import { A2UIFormView, formMessageKeys, type SendAction } from '../../src/features/a2ui/components/views/A2UIFormView.tsx';
import { formatCell } from '../../src/features/a2ui/format-value.ts';
import { formatMessage, MessagesProvider } from '../../src/features/a2ui/messages.ts';
import type { ActionResult } from '../../src/features/actions/action-client.ts';
// Outside tests/functional: in browser mode every file there is run as a test (tools-test-isolated functional config)
import {
  fieldOf,
  fieldsOf,
  formOf,
  generated,
  labelOf,
  openConstraints,
  type FormComponent,
  type FormField,
  type Generated,
  type ValueType,
} from '../support/answer-fixture.ts';
import { enter, entryOf, pickerNamed, texts } from '../support/form-input.ts';

// The Form view on its own, in real Chromium, over generated Forms: any action's fields, checked before sending by the
// shared checks the service runs (ADR 0069), each refusal shown in the page's messages (#239)

const SEED = 1;
const KEYS = formMessageKeys.Components.Chat.A2ui.Form;
const FIELD_KEYS = FIELD_MESSAGE_KEYS.Contracts.Data.Fields;

const say = (descriptor: MessageDescriptor): string => formatMessage(chatPageMessages, descriptor);

interface Sent {
  readonly componentId: string;
  readonly name: string;
  readonly kind: string;
  readonly context: Readonly<Record<string, unknown>>;
}

interface ViewOptions {
  readonly state?: FormState;
  /** What each action gets, in order; the last repeats, and `ok` when none is given. */
  readonly replies?: readonly ActionResult[];
  /** Messages over the page's defaults, as an app gives them. */
  readonly messages?: Messages;
  readonly submitLabel?: MessageDescriptor;
  readonly cancelLabel?: MessageDescriptor;
  /** The surface's currency, as the surface hands it over. */
  readonly currency?: string;
}

/** The Form view in the design system and the page's messages; `sent` holds each action it sends. */
async function formView(form: FormComponent, options: ViewOptions = {}) {
  const sent: Sent[] = [];
  let index = 0;
  const onAction: SendAction = async (componentId, name, kind, context) => {
    sent.push({ componentId, name, kind, context });
    const replies = options.replies ?? [];
    return replies[Math.min(index++, replies.length - 1)] ?? { kind: 'ok', messages: [] };
  };
  const screen = await render(
    <DesignSystemRoot>
      <MessagesProvider value={{ ...chatPageMessages, ...options.messages }}>
        <A2UIFormView
          component={form}
          state={options.state ?? { status: 'pending' }}
          onAction={onAction}
          {...(options.submitLabel !== undefined && { submitLabel: options.submitLabel })}
          {...(options.cancelLabel !== undefined && { cancelLabel: options.cancelLabel })}
          {...(options.currency !== undefined && { currency: options.currency })}
        />
      </MessagesProvider>
    </DesignSystemRoot>,
  );
  const button = (descriptor: MessageDescriptor) => screen.getByRole('button', { name: say(descriptor), exact: true });
  return { screen, sent, submit: button({ id: KEYS.Submit }), cancel: button({ id: KEYS.Cancel }) };
}

// The refusal the shared field check gives what the Form would send; the page shows that one, formatted
function refusalOf(field: FormField, sent: unknown): MessageDescriptor {
  const [issue] = fieldSchema(field).safeParse(sent).error?.issues ?? [];
  const refusal = issue === undefined ? undefined : fieldRefusal(issue);
  if (refusal === undefined) throw new Error(`the shared check takes ${JSON.stringify(sent)} for this field`);
  return refusal;
}

/** One value a user can enter that the field's own check refuses. */
interface Refused {
  /** What is refused, for the test's name. */
  readonly what: string;
  readonly field: FormField;
  /** What the user types; nothing for an empty field. */
  readonly input: string;
  /** What the Form sends for it. */
  readonly sent: string | number | undefined;
  /** The key of the refusal the shared check gives it. */
  readonly id: string;
}

type Constraint = keyof FormField['constraints'];

const textField = (source: Generated, constraints: Partial<FormField['constraints']>) =>
  fieldOf(source, { type: 'text', values: null, constraints: { ...openConstraints(false), ...constraints } });

// Each constraint, broken the way a user can break it; the mapped type fails to compile when a constraint has no entry
const CONSTRAINT_CASES: { readonly [Key in Constraint]: (source: Generated) => readonly Refused[] } = {
  required: (source) => [{ what: 'a required field left empty', field: textField(source, { required: true }), input: '', sent: undefined, id: FIELD_KEYS.Required }],
  minLength: (source) => {
    const count = source.random.int(3, 8);
    const input = source.random.word(1, count - 1);
    return [{ what: 'text shorter than its minLength', field: textField(source, { minLength: count }), input, sent: input, id: FIELD_KEYS.MinLength }];
  },
  // The text box itself holds no more than maxLength characters (tested below), so there is nothing longer to refuse
  maxLength: () => [],
  trim: (source) => {
    const count = source.random.int(3, 8);
    // Long enough as typed, too short once trimmed
    const input = `  ${source.random.word(count - 1, count - 1)}  `;
    return [{ what: 'text too short once trimmed', field: textField(source, { minLength: count, trim: true }), input, sent: input, id: FIELD_KEYS.MinLengthTrimmed }];
  },
  minValue: (source) => {
    const bound = source.random.int(10, 50);
    const field = (exclusive: boolean) =>
      fieldOf(source, { type: 'integer', values: null, constraints: { ...openConstraints(false), minValue: { value: String(bound), exclusive } } });
    const below = bound - source.random.int(1, 5);
    return [
      { what: 'a number below its minValue', field: field(false), input: String(below), sent: below, id: FIELD_KEYS.MinValue },
      { what: 'a number at its exclusive minValue', field: field(true), input: String(bound), sent: bound, id: FIELD_KEYS.MinValueExclusive },
    ];
  },
  maxValue: (source) => {
    const bound = source.random.int(10, 50);
    const field = (exclusive: boolean) =>
      fieldOf(source, { type: 'decimal', values: null, constraints: { ...openConstraints(false), maxValue: { value: `${bound}.50`, exclusive } } });
    return [
      { what: 'a decimal above its maxValue', field: field(false), input: String(bound + 1), sent: String(bound + 1), id: FIELD_KEYS.MaxValue },
      { what: 'a decimal at its exclusive maxValue', field: field(true), input: `${bound}.5`, sent: `${bound}.5`, id: FIELD_KEYS.MaxValueExclusive },
    ];
  },
  pattern: (source) => {
    const word = `${source.random.word()}${source.random.int(0, 9)}`;
    const whole = source.random.int(1, 99);
    return [
      { what: 'text off its pattern', field: textField(source, { pattern: '^[a-z]+$' }), input: word, sent: word, id: FIELD_KEYS.Pattern },
      // A decimal's pattern is its form, so a value off it is not that decimal at all
      {
        what: 'a decimal off its pattern',
        field: fieldOf(source, { type: 'decimal', values: null, constraints: { ...openConstraints(false), pattern: '^\\d+$' } }),
        input: `${whole}.5`,
        sent: `${whole}.5`,
        id: FIELD_KEYS.Decimal,
      },
    ];
  },
};

// Each column type, given what a user can type that is not of it; text takes any text, so it has none
const TYPE_CASES: { readonly [Type in ValueType]: (source: Generated) => readonly Refused[] } = {
  text: () => [],
  date: (source) => {
    const input = source.random.word();
    return [{ what: 'a date that is not one', field: fieldOf(source, { type: 'date', values: null }), input, sent: input, id: FIELD_KEYS.Date }];
  },
  timestamp: (source) => {
    const input = source.random.date();
    return [{ what: 'a time without its time of day', field: fieldOf(source, { type: 'timestamp', values: null }), input, sent: input, id: FIELD_KEYS.Timestamp }];
  },
  // Any number a number field holds is a decimal's digits unless its pattern says otherwise (above)
  decimal: () => [],
  integer: (source) => {
    const whole = source.random.int(1, 99);
    return [{ what: 'an integer with decimals', field: fieldOf(source, { type: 'integer', values: null }), input: `${whole}.5`, sent: whole + 0.5, id: FIELD_KEYS.Integer }];
  },
};

const REFUSED = (() => {
  const source = generated(SEED);
  return [...Object.values(CONSTRAINT_CASES), ...Object.values(TYPE_CASES)].flatMap((cases) => cases(source)).map((refused) => ({ ...refused, form: formOf(source, [refused.field]) }));
})();

describe(`A2UIFormView (seed ${SEED})`, () => {
  test('shows a control per field, labelled by its label, a value set offering exactly its values, then Submit and Cancel', async () => {
    const source = generated(SEED);
    const fields = fieldsOf(source);
    const form = formOf(source, fields);
    const { screen, submit, cancel } = await formView(form);
    await expect.element(screen.getByRole('form', { name: form.title, exact: true })).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();

    for (const field of fields) {
      if (field.values === null) {
        await expect.element(screen.getByRole('textbox', { name: say(field.label), exact: true })).toBeVisible();
        continue;
      }
      await screen.getByRole('button', { name: pickerNamed(say(field.label)) }).click();
      await expect.poll(() => texts(screen.getByRole('option'))).toEqual(field.values);
      await userEvent.keyboard('{Escape}');
    }
    await expect.element(submit).toBeVisible();
    await expect.element(cancel).toBeVisible();
  });

  test("takes its buttons' text from its props", async () => {
    const source = generated(SEED);
    const submitLabel = labelOf(source);
    const cancelLabel = labelOf(source);
    const { screen } = await formView(formOf(source, [fieldOf(source)]), { submitLabel, cancelLabel });
    await expect.element(screen.getByRole('button', { name: say(submitLabel), exact: true })).toBeVisible();
    await expect.element(screen.getByRole('button', { name: say(cancelLabel), exact: true })).toBeVisible();
    await expect.element(screen.getByRole('button', { name: say({ id: KEYS.Submit }), exact: true })).not.toBeInTheDocument();
  });

  test("takes any of its text from an app's messages over the defaults: a button's, and a field's label by its key", async () => {
    const source = generated(SEED);
    const field = fieldOf(source, { values: null });
    const [submitText, labelText] = [source.fresh(), source.fresh()];
    const { screen } = await formView(formOf(source, [field]), { messages: { [KEYS.Submit]: submitText, [field.label.id]: labelText } });
    await expect.element(screen.getByRole('button', { name: submitText, exact: true })).toBeVisible();
    await expect.element(screen.getByRole('textbox', { name: labelText, exact: true })).toBeVisible();
  });

  test.each(REFUSED)('refuses $what before sending, showing the shared check’s refusal on the field', async ({ form, field, input, sent, id }) => {
    const refusal = refusalOf(field, sent);
    expect(refusal.id).toBe(id);
    const view = await formView(form);
    if (input !== '') await enter(view.screen, say(field.label), field, input);
    await view.submit.click();
    await expect.element(view.screen.getByText(say(refusal), { exact: true })).toBeVisible();
    expect(view.sent).toEqual([]);
    expect(await axe(view.screen.container)).toHaveNoViolations();
  });

  test('caps a text field at its maxLength, so nothing longer can be typed', async () => {
    const source = generated(SEED);
    const count = source.random.int(3, 8);
    const field = textField(source, { maxLength: count });
    const { screen } = await formView(formOf(source, [field]));
    await expect.element(screen.getByRole('textbox', { name: say(field.label), exact: true })).toHaveAttribute('maxlength', String(count));
  });

  test("refuses a date after today in the Form's time zone by the action's rule, and sends today", async () => {
    const source = generated(SEED);
    const field = fieldOf(source, { type: 'date', values: null, constraints: openConstraints(true) });
    const form = formOf(source, [field], [{ field: field.key, kind: 'maxDate', bound: 'today' }]);
    const today = todayIn(form.timeZone, new Date());
    const { screen, sent, submit } = await formView(form);

    await enter(screen, say(field.label), field, `${Number(today.slice(0, 4)) + 1}-01-01`);
    await submit.click();
    await expect.element(screen.getByText(say({ id: RULE_MESSAGE_KEYS.Contracts.Data.Rules.MaxDate.AfterToday }), { exact: true })).toBeVisible();
    expect(sent).toEqual([]);

    // Changing the value clears its refusal at once, so the first press of Submit sends
    await enter(screen, say(field.label), field, today);
    await expect.element(screen.getByText(say({ id: RULE_MESSAGE_KEYS.Contracts.Data.Rules.MaxDate.AfterToday }), { exact: true })).not.toBeInTheDocument();
    await submit.click();
    await vi.waitFor(() => expect(sent).toEqual([{ componentId: form.id, name: form.action.event.name, kind: 'submit', context: { [field.key]: today } }]));
  });

  test("sends what was entered under each field's key, a decimal as text and an integer as a number, leaving out a field left empty", async () => {
    const source = generated(SEED);
    const fields = fieldsOf(source);
    const empty = fieldOf(source, { values: null, constraints: openConstraints(false) });
    const form = formOf(source, [...fields, empty]);
    const entries = fields.map((field) => entryOf(source, field));
    const { screen, sent, submit } = await formView(form);
    for (const { field, input } of entries) await enter(screen, say(field.label), field, input);
    await submit.click();
    const context = Object.fromEntries(entries.map(({ field, sent: value }) => [field.key, value]));
    await vi.waitFor(() => expect(sent).toEqual([{ componentId: form.id, name: form.action.event.name, kind: 'submit', context }]));
  });

  test('cancels an unchanged Form at once, sending no values', async () => {
    const source = generated(SEED);
    const form = formOf(source, [fieldOf(source, { values: null })]);
    const { screen, sent, cancel } = await formView(form);
    await cancel.click();
    await vi.waitFor(() => expect(sent).toEqual([{ componentId: form.id, name: form.action.event.name, kind: 'cancel', context: {} }]));
    await expect.element(screen.getByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('asks before discarding a changed Form: keeping it sends nothing and keeps the entry, discarding cancels', async () => {
    const source = generated(SEED);
    const field = textField(source, {});
    const form = formOf(source, [field]);
    const typed = source.fresh();
    const { screen, sent, cancel } = await formView(form);
    await enter(screen, say(field.label), field, typed);

    await cancel.click();
    const dialog = screen.getByRole('alertdialog', { name: say({ id: KEYS.DiscardTitle }), exact: true });
    await expect.element(dialog).toMatchTextContent(say({ id: KEYS.DiscardMessage }));
    expect(await axe(document.body)).toHaveNoViolations();
    await screen.getByRole('button', { name: say({ id: KEYS.KeepEditing }), exact: true }).click();
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(screen.getByRole('textbox', { name: say(field.label), exact: true })).toHaveValue(typed);
    expect(sent).toEqual([]);

    await cancel.click();
    await screen.getByRole('button', { name: say({ id: KEYS.Discard }), exact: true }).click();
    await vi.waitFor(() => expect(sent).toEqual([{ componentId: form.id, name: form.action.event.name, kind: 'cancel', context: {} }]));
  });

  test("shows the service's refusals on their fields, in the page's messages", async () => {
    const source = generated(SEED);
    const [first, second] = [textField(source, {}), textField(source, {})];
    const form = formOf(source, [first, second]);
    const fieldErrors = { [first.key]: { id: FIELD_KEYS.Required }, [second.key]: labelOf(source) };
    const { screen, submit } = await formView(form, { replies: [{ kind: 'invalid', fieldErrors }] });
    for (const field of [first, second]) await enter(screen, say(field.label), field, source.fresh());
    await submit.click();
    for (const refusal of Object.values(fieldErrors)) await expect.element(screen.getByText(say(refusal), { exact: true })).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('keeps what was typed when sending fails, and says so', async () => {
    const source = generated(SEED);
    const field = textField(source, {});
    const typed = source.fresh();
    const { screen, submit } = await formView(formOf(source, [field]), { replies: [{ kind: 'failed', failure: 'internal' }] });
    await enter(screen, say(field.label), field, typed);
    await submit.click();
    // The whole alert text, as a screen reader announces it: the hidden "Error: " first
    await expect.element(screen.getByRole('alert')).toHaveTextContent(`Error: ${say({ id: KEYS.Failed })}`);
    await expect.element(screen.getByRole('textbox', { name: say(field.label), exact: true })).toHaveValue(typed);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('a Form completed elsewhere (409) says so and takes nothing more', async () => {
    const source = generated(SEED);
    const field = textField(source, {});
    const { screen, sent, submit, cancel } = await formView(formOf(source, [field]), { replies: [{ kind: 'conflict' }] });
    await enter(screen, say(field.label), field, source.fresh());
    await submit.click();
    // The whole alert text, as a screen reader announces it: the hidden "Warning: " first
    await expect.element(screen.getByRole('status')).toHaveTextContent(`Warning: ${say({ id: KEYS.Conflict })}`);
    await expect.element(submit).toBeDisabled();
    await expect.element(cancel).toBeDisabled();
    expect(sent).toHaveLength(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('shows a submitted Form read-only: each value sent under its label, shown by its kind, and that it was submitted', async () => {
    const source = generated(SEED);
    const fields = fieldsOf(source);
    // A field left empty was not sent, so it is not shown
    const [skipped, ...filled] = fields;
    const entries = filled.map((field) => entryOf(source, field));
    const values = Object.fromEntries(entries.map(({ field, sent }) => [field.key, sent]));
    const { screen } = await formView(formOf(source, fields), { state: { status: 'submitted', values } });

    await expect.element(screen.getByRole('status')).toHaveTextContent(say({ id: KEYS.Submitted }));
    expect(texts(screen.getByRole('term'))).toEqual(filled.map((field) => say(field.label)));
    // As the table and the card show a value of the same kind, the same text a table's filter matches (#243)
    expect(texts(screen.getByRole('definition'))).toEqual(entries.map(({ field, sent }) => formatCell(field, sent, undefined)));
    expect(texts(screen.getByRole('term'))).not.toContain(skipped === undefined ? '' : say(skipped.label));
    expect(screen.getByRole('textbox').elements()).toEqual([]);
    expect(screen.getByRole('button').elements()).toEqual([]);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test("shows a sent amount in the surface's currency, over its field's own unit (#243)", async () => {
    const source = generated(SEED);
    const currencyOf = () => source.random.word(3, 3).toUpperCase();
    const surfaceCurrency = currencyOf();
    let ownCurrency = currencyOf();
    while (ownCurrency === surfaceCurrency) ownCurrency = currencyOf();
    const field = fieldOf(source, { type: 'decimal', values: null, measure: { unit: 'currency', currency: ownCurrency } });
    const sent = source.random.decimal({ scale: 2 });
    const form = formOf(source, [field]);
    const state: FormState = { status: 'submitted', values: { [field.key]: sent } };
    const amount = (currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(sent));

    const inSurface = await formView(form, { state, currency: surfaceCurrency });
    const shown = inSurface.screen.getByRole('definition').element().querySelector('data');
    expect(shown?.textContent).toBe(amount(surfaceCurrency));
    // The amount as sent stays readable by machines
    expect(shown?.value).toBe(sent);
    expect(await axe(inSurface.screen.container)).toHaveNoViolations();
    await inSurface.screen.unmount();

    // A surface without a currency shows it in the field's own unit
    const alone = await formView(form, { state });
    // The text as Intl writes it, its non-breaking space kept, which toHaveTextContent would turn into a space
    expect(alone.screen.getByRole('definition').element().textContent).toBe(amount(ownCurrency));
  });

  test('shows a cancelled Form read-only, with no values', async () => {
    const source = generated(SEED);
    const { screen } = await formView(formOf(source, fieldsOf(source)), { state: { status: 'cancelled' } });
    await expect.element(screen.getByRole('status')).toHaveTextContent(say({ id: KEYS.Cancelled }));
    expect(screen.getByRole('term').elements()).toEqual([]);
    expect(screen.getByRole('textbox').elements()).toEqual([]);
    expect(screen.getByRole('button').elements()).toEqual([]);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
