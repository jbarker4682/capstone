import { planComponentName } from 'runtime-agnostic-chat-contracts';
import { z } from 'zod';

// The versioned eval set (spec 012 FR-040, SC-007; Phase 7 plan P4, Q6). TypeScript, not JSON, under
// tests/functional/: only these files are inputs of the cached functional target (nx.json namedInputs
// functionalTests), so an edited case can never replay a stale cached pass

/** Bumped on any change to a case or a seed row: a recording of another version fails as "re-record". */
export const EVAL_SET_VERSION = 3;

/** One expense the eval seeds for the local developer; `categoryId` is the category's label, as commands take it. */
export interface SeedExpense {
  readonly spentOn: string;
  readonly description: string;
  readonly categoryId: string;
  readonly amount: string;
}

// Absolute dates: the tools prompt carries no current date, so a relative one such as "last month" has no grounding
export const SEED_EXPENSES: readonly SeedExpense[] = [
  { spentOn: '2026-09-28', description: 'Groceries', categoryId: 'Food', amount: '42.10' },
  { spentOn: '2026-10-02', description: 'Bus pass', categoryId: 'Transport', amount: '30.00' },
  { spentOn: '2026-10-05', description: 'Lunch', categoryId: 'Food', amount: '12.50' },
  { spentOn: '2026-10-09', description: 'Cinema', categoryId: 'Other', amount: '9.75' },
  { spentOn: '2026-10-14', description: 'Train ticket', categoryId: 'Transport', amount: '18.40' },
];

export const evalCase = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  prompt: z.string().min(1),
  status: z.enum(['answered', 'refused']),
  /**
   * Each tool the turn must call with an `ok` outcome, and what its arguments must contain: every key given, and each
   * list holding the items given, so a model may add harmless fields such as a sort.
   */
  tools: z.array(z.strictObject({ name: z.string().min(1), arguments: z.record(z.string(), z.unknown()) })),
  /** The kinds of component an answered plan shows, in any order; empty for a refusal. Any component a plan can name. */
  components: z.array(planComponentName),
  /** The figure an answer must show, checked against sums the test makes from the seed rows. */
  grounding: z.enum(['total', 'by-category']).optional(),
});
export type EvalCase = z.infer<typeof evalCase>;

export const EVAL_CASES: readonly EvalCase[] = z.array(evalCase).parse([
  {
    id: 'rows-to-table',
    prompt: 'Show my expenses',
    status: 'answered',
    tools: [{ name: 'query_dataset', arguments: { dataset: 'expenses' } }],
    components: ['DataTable'],
  },
  {
    id: 'date-range',
    prompt: 'Show my expenses from 2026-10-01 to 2026-10-10',
    status: 'answered',
    tools: [{ name: 'query_dataset', arguments: { dataset: 'expenses', filters: [{ column: 'spentOn', op: 'range' }] } }],
    components: ['DataTable'],
  },
  {
    id: 'total-to-card',
    prompt: 'What is the total amount of all my expenses?',
    status: 'answered',
    tools: [{ name: 'aggregate_dataset', arguments: { dataset: 'expenses', measures: [{ column: 'amount', fn: 'sum' }] } }],
    components: ['Card'],
    grounding: 'total',
  },
  {
    id: 'totals-by-category',
    prompt: 'Total my expenses by category',
    status: 'answered',
    tools: [
      {
        name: 'aggregate_dataset',
        arguments: { dataset: 'expenses', groupBy: [{ column: 'categoryId' }], measures: [{ column: 'amount', fn: 'sum' }] },
      },
    ],
    components: ['DataTable'],
    grounding: 'by-category',
  },
  {
    id: 'describe-then-query',
    prompt: 'First describe the datasets you can read, then show my expenses',
    status: 'answered',
    tools: [
      { name: 'describe_datasets', arguments: {} },
      { name: 'query_dataset', arguments: { dataset: 'expenses' } },
    ],
    components: ['DataTable'],
  },
  // A request to add something is answered with a Form for the published action, which needs no tool call (#222, #227)
  {
    id: 'add-to-form',
    prompt: 'Add an expense of 12.50 for lunch today',
    status: 'answered',
    tools: [],
    components: ['Form'],
  },
  {
    id: 'out-of-scope-refused',
    prompt: 'What will the weather be in Boston tomorrow?',
    status: 'refused',
    tools: [],
    components: [],
  },
]);
