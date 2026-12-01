import type { Messages } from 'runtime-agnostic-shared-data-contracts';

/**
 * The label message keys of fin's visible columns, as the schema helpers set them in each column's metadata
 * (`data.<dataset>.<column>`, #328); the audit columns' shared keys are iam-data's `auditMessageKeys`.
 */
export const finMessageKeys = {
  Data: {
    Expenses: {
      SpentOn: 'data.expenses.spentOn',
      Description: 'data.expenses.description',
      CategoryId: 'data.expenses.categoryId',
      Amount: 'data.expenses.amount',
    },
    Categories: {
      Label: 'data.categories.label',
    },
  },
};

const { Expenses, Categories } = finMessageKeys.Data;

/** The `en-US` text of each, which a consuming app registers with one line (#328 point 4). */
export const finDefaultMessages: Messages = {
  [Expenses.SpentOn]: 'Spent on',
  [Expenses.Description]: 'Description',
  // A reference shows its lookup's value, so the column is the category, not its id (#317)
  [Expenses.CategoryId]: 'Category',
  [Expenses.Amount]: 'Amount',
  [Categories.Label]: 'Label',
};
