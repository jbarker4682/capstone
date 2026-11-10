> **Draft carried from spec 011, 2026-10-30 (#90).** Unchanged from spec 011's contract; revised when spec 012 starts
> (research R14–R20 replace the answer plan with MCP tools and a presentation plan).

# Contract: answer plan (model output)

Defined with zod in `platform-chat-app` (it is a contract between the app and the model, not the browser), and sent
to Ollama as `format` through `z.toJSONSchema` ([research.md](../research.md) R3).

```ts
type Category = 'food' | 'transport' | 'housing' | 'utilities' | 'entertainment' | 'health' | 'other';
interface Filter { from?: string; to?: string; category?: Category } // ISO dates, from <= to

interface AnswerPlan {
  title: string; // 1–80 characters
  components: PlanComponent[]; // 1–4, in display order
}

type PlanComponent =
  | { type: 'DataTable'; source: { operation: 'listExpenses'; filter: Filter } }
  | { type: 'DataTable'; source: { operation: 'summarizeByCategory'; filter: Filter } }
  | { type: 'Card'; source: { operation: 'summarizeExpenses'; filter: Filter } }
  | { type: 'Form'; source: { operation: 'addExpense' } };
```

## Data operations (the only database access an answer has, FR-013)

| Operation | Kind | Result |
|---|---|---|
| `listExpenses(filter)` | read | Rows (date, description, category, amount), newest first, at most `TABLE_ROW_LIMIT`, plus the total count |
| `summarizeByCategory(filter)` | read | One row per category with count and total |
| `summarizeExpenses(filter)` | read | Count and total |
| `addExpense(values)` | write, only through a `Form` action | The saved expense; one change record in the same transaction |

## Validation and retry (FR-014)

1. Parse the reply as JSON, then with the zod schema (types, enums, lengths, `from <= to`).
2. On failure, ask again once with the previous reply and the validation errors added as messages.
3. A second failure makes the turn `failed`; both failures are logged with their reasons. The `MODEL_TIMEOUT_MS`
   limit covers both attempts; reaching it makes the turn `timed_out`.

## System prompt contents

Today's date (from the server clock), the category list, the operations and what each returns, the component types,
the rule to answer only with the schema, and one worked example for each sample prompt (list last month's expenses,
summarize spending by category, add an expense).
