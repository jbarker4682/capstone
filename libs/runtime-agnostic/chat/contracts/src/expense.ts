import { z } from 'zod';

/** The category ids the `categories` table holds (spec 011 data-model.md). */
export const expenseCategory = z.enum(['food', 'transport', 'housing', 'utilities', 'entertainment', 'health', 'other']);
export type ExpenseCategory = z.infer<typeof expenseCategory>;

/** The column's numeric(12,2): up to 10 whole digits and 2 decimals, as a plain decimal string so no float rounds it. */
export const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
export const DESCRIPTION_MAX_LENGTH = 200;

/** Values of the add-expense form; "not after today" is the server's check, since it knows today (TIME_ZONE). */
export const addExpenseValues = z.strictObject({
  spentOn: z.iso.date(),
  description: z
    .string()
    .refine((value) => value.trim().length > 0, 'is required')
    .refine((value) => value.trim().length <= DESCRIPTION_MAX_LENGTH, `must be at most ${DESCRIPTION_MAX_LENGTH} characters`),
  category: expenseCategory,
  amount: z
    .string()
    .regex(AMOUNT_PATTERN, 'must be an amount with at most 2 decimals')
    .refine((value) => /[1-9]/.test(value), 'must be greater than zero'),
});
export type AddExpenseValues = z.infer<typeof addExpenseValues>;
