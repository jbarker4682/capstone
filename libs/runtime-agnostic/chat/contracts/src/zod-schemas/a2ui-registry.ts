import { actionRule, columnMetadata, constraintsFitType, messageDescriptor, type ToolResult } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import type { A2UIDisplayRole, A2UIMetadata } from '../types.ts';
import { childList, componentAction, componentId, dataBinding, stateBinding } from './a2ui.ts';

const title = z.string().min(1);

// A column's and a field's type, role, unit, constraints and value set come from the dataset's column metadata
// (011-T017). The label is user-facing text derived from the schema, so it is a descriptor the page formats (#239)
const { type, role, measure: unit, constraints, values } = columnMetadata.shape;

const layout = z.strictObject({
  id: componentId,
  component: z.literal('Column'),
  children: childList,
});

const dataTable = z.strictObject({
  id: componentId,
  component: z.literal('DataTable'),
  title,
  /** The dataset whose rows keep a history, which the page hands back to the history route unread; null for none. */
  historySource: z.string().min(1).nullable(),
  columns: z
    .array(
      z.strictObject({
        key: componentId,
        label: messageDescriptor,
        type,
        role,
        measure: unit,
      }),
    )
    .min(1),
  rows: dataBinding,
  totalRows: dataBinding,
  asOf: dataBinding,
});

// One measure the query asked for, labelled as a grouped table labels its measure columns, with the type and unit of
// its value. The `values` binding holds each measure's value by `key`
const card = z.strictObject({
  id: componentId,
  component: z.literal('Card'),
  title,
  measures: z
    .array(
      z.strictObject({
        key: componentId,
        label: messageDescriptor,
        type,
        measure: unit,
      }),
    )
    .min(1),
  values: dataBinding,
  asOf: dataBinding,
});

// A Form shows one published action (ADR 0069): its fields are the action's columns, its rules and the owner's time
// zone let the browser check before sending what the server checks again. A field's unit formats a sent amount as the
// table and the card format it (#243); optional, so a Form saved before fields had one still reads
const form = z.strictObject({
  id: componentId,
  component: z.literal('Form'),
  title,
  fields: z
    .array(
      z
        .strictObject({
          key: componentId,
          label: messageDescriptor,
          type,
          constraints,
          values,
          measure: unit.optional(),
        })
        .superRefine(constraintsFitType),
    )
    .min(1),
  rules: z.array(actionRule),
  timeZone: z.string().min(1),
  state: stateBinding,
  action: componentAction,
});

/**
 * A Form's state at its state binding (spec 012 contracts/a2ui-catalog.md): editable, sent with these values, or
 * cancelled. Only a live answer is `pending`; history shows the other two, read-only.
 */
export const formState = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('pending') }),
  z.strictObject({
    status: z.literal('submitted'),
    values: z.record(z.string(), z.union([z.string(), z.number()])),
  }),
  z.strictObject({ status: z.literal('cancelled') }),
]);
export type FormState = z.infer<typeof formState>;

const grouped = (result: ToolResult) => result.kind === 'summary' && (result.query.groupBy?.length ?? 0) > 0;

/**
 * Chat's A2UI registry: which design-system-based views it offers and what each shows (owner, 2026-11-18: "actions
 * defined by the db schema, components by the shared UI components library, and chat puts them together abstractly").
 * The contracts, the service's builders and the page's views all read it; none checks a component name.
 */
export const A2UI_REGISTRY = {
  Column: {
    schema: layout,
    shows: { kind: 'layout' },
    description: 'A Column lays out other components.',
  },
  DataTable: {
    schema: dataTable,
    shows: {
      kind: 'result',
      accepts: (result) => result.kind === 'rows' || grouped(result),
      needs: 'a rows result or a grouped summary',
    },
    description: 'A DataTable shows a rows result or a grouped summary as a table; name it by its resultId.',
  },
  Card: {
    schema: card,
    shows: {
      kind: 'result',
      accepts: (result) => result.kind === 'summary' && !grouped(result),
      needs: 'a summary without groups',
    },
    description: 'A Card shows the measures of a summary without groups; name it by its resultId.',
  },
  Form: {
    schema: form,
    shows: { kind: 'action', actionKinds: ['create'] },
    state: formState,
    description:
      'A Form lets the user add a record through a published action. Use one only when the user asks to add something, and name it by its action, from the actions list below only.',
  },
} satisfies Readonly<Record<string, A2UIMetadata>>;

/** The name of a component the registry offers. */
export type A2UIName = keyof typeof A2UI_REGISTRY;

type SchemaOf<Name extends A2UIName> = (typeof A2UI_REGISTRY)[Name]['schema'];

/** One component of that name, as the server sends it. */
export type A2UIResponseOf<Name extends A2UIName> = z.infer<SchemaOf<Name>>;

/** A Column, as the server sends it. */
export type A2UIColumnResponse = A2UIResponseOf<'Column'>;

/** A DataTable, as the server sends it. */
export type A2UIDataTableResponse = A2UIResponseOf<'DataTable'>;

/** A Card, as the server sends it. */
export type A2UICardResponse = A2UIResponseOf<'Card'>;

/** A Form, as the server sends it. */
export type A2UIFormResponse = A2UIResponseOf<'Form'>;

/** The components whose entry shows that kind of thing: layouts, results, or actions. */
export type A2UINameForRole<Kind extends A2UIDisplayRole['kind']> = {
  [Name in A2UIName]: (typeof A2UI_REGISTRY)[Name]['shows'] extends { readonly kind: Kind } ? Name : never;
}[A2UIName];

/** One component of chat's registry; anything else fails (FR-004). */
export const a2uiResponse = z.discriminatedUnion('component', [
  A2UI_REGISTRY.Column.schema,
  A2UI_REGISTRY.DataTable.schema,
  A2UI_REGISTRY.Card.schema,
  A2UI_REGISTRY.Form.schema,
]);
export type A2UIResponse = z.infer<typeof a2uiResponse>;

/** The components a presentation plan can name: every registry component that shows a result or an action. */
export type PlanComponentName = {
  [Name in A2UIName]: (typeof A2UI_REGISTRY)[Name]['shows'] extends { kind: 'layout' } ? never : Name;
}[A2UIName];

type BindingKeys<Shape> = { [Key in keyof Shape]: Shape[Key] extends typeof dataBinding ? Key : never }[keyof Shape];

/** Every binding property name in the registry, so a data path names one of them. */
export type A2UIBindingName = { [Name in A2UIName]: BindingKeys<SchemaOf<Name>['shape']> }[A2UIName];
