import { userEvent } from 'tools-test-isolated/browser';
import type { render } from 'tools-test-isolated/react';
import { VALUES, type FormField, type Generated } from './answer-fixture.ts';

// How the functional tests fill a generated Form: the way a person would, finding each control by its label. Outside
// tests/functional, where the browser runner takes every file as a test

export type Screen = Awaited<ReturnType<typeof render>>;
export type Found = ReturnType<Screen['getByRole']>;

/** The text of each element found, in order. */
export const texts = (found: Found): string[] => found.elements().map((element) => element.textContent ?? '');

/** A value set's trigger: its accessible name holds the shown value and the label, so the label is matched as a word. */
export const pickerNamed = (label: string): RegExp => new RegExp(`(^| )${label}( |$)`);

/** What the user types or picks for a field, and what the Form then sends for it. */
export interface Entry {
  readonly field: FormField;
  readonly input: string;
  readonly sent: string | number;
}

/** An entry the field's own check takes: one of its listed values, or a value of its type. */
export function entryOf(source: Generated, field: FormField): Entry {
  if (field.values !== null) {
    const value = source.random.pick(field.values);
    return { field, input: value, sent: value };
  }
  const value = VALUES[field.type](source.random);
  // A number field holds a number: the Form sends a decimal as that number's text and an integer as the number
  if (field.type === 'decimal') {return { field, input: String(value), sent: String(Number(value)) };}
  if (field.type === 'integer') {return { field, input: String(value), sent: Number(value) };}
  return { field, input: String(value), sent: value };
}

/** Types or picks `input` in the control labelled `label`: a value set's list, or a text or number box. */
export async function enter(screen: Screen, label: string, field: FormField, input: string): Promise<void> {
  if (field.values !== null) {
    await screen.getByRole('button', { name: pickerNamed(label) }).click();
    await screen.getByRole('option', { name: input, exact: true }).click();
    return;
  }
  await userEvent.fill(screen.getByRole('textbox', { name: label, exact: true }).element(), input);
}
