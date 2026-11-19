# Contract: Presentation plan (Phase 2 model output)

Replaces Spec 011's `AnswerPlan`. Defined with Zod in `runtime-agnostic-chat-contracts` / `platform-chat-app` and sent to `ModelClient` in **Phase 2** (with `format` JSON Schema and **no tools**, `ADR 0041`). What a plan may name comes from chat's catalog registry (`chatCatalog`, [a2ui-catalog.md](./a2ui-catalog.md), `ADR 0074`).

## Terms

- **Presentation plan, agent loop, tool call, JSON Schema, catalog (A2UI), eval set, MCP, indirect prompt injection:** see [docs/glossary.md](../../../docs/glossary.md).
- **Phase 1, Phase 2:** the agent loop's two steps: Phase 1 offers the read-only data tools until the model stops calling them; Phase 2 offers no tools and asks for a presentation plan.
- **Catalog entry, shows:** one component of chat's catalog, and what it displays: other components (`layout`), a tool result of a kind it accepts (`result`), or a published action of a kind it shows (`action`).
- **Published action:** an action a dataset declares for users (`DatasetMetadata.actions`, kind `create`); the chat service's composition point (`apps/platform/chat/app/src/cli.ts`) builds the list from the same datasets object `describe_datasets` returns.
- **Shape-only reply:** what the model reads of a data tool's result: its shape and counts, never a row value (`resultShape`).
- **Zod:** the schema library the plan is defined in.

```ts
type PresentationPlan =
  | {
      outcome: 'answered';
      title: string;                // 1–80 characters; used as conversation title on turn 1
      sectionTitle?: string;        // optional topic heading for follow-up turns
      components: PlanComponent[];  // 1–4 components, in display order
    }
  | {
      outcome: 'refused';
      title: string;                // 1–80 characters
      refusalReason: string;        // safe user-facing refusal reason
    };

interface PlanComponent {
  component: PlanComponentName; // every catalog entry that is not a layout: today 'DataTable' | 'Card' | 'Form'
  resultId?: string;            // required for an entry that shows a result; must exist in this turn's tool_calls
  action?: string;              // required for an entry that shows an action; a published action's name (e.g. 'addExpense')
  title?: string;               // 1–80 characters
}
```

## What a plan needs from the catalog

Each catalog entry says what a plan component of its kind must name and what it accepts (`planNeedOf`, `checkPlanAccepts`); no check names a component.

| Entry | Shows | The plan names | Accepted |
|---|---|---|---|
| `DataTable` | result | a `resultId` | a rows result, or a summary with groups |
| `Card` | result | a `resultId` | a summary without groups |
| `Form` | action | an `action` | a published action of kind `create` |

- `PLAN_PROMPT` has one line per plan component, taken from its entry's `description`, and tells the model to name a result only from the results list and an action only from the actions list.
- Phase 2 gets two lists beside the prompt: this turn's results (`resultId`, `kind`, `dataset`, whether it is grouped, column keys, `totalRows`), and the published actions (`name`, `kind`, and the fields it asks for, as labels).
- The actions list, the plan check, the `Form` builder and `POST /actions` all read the same published actions, so a plan can name only an action the model was offered.

## Phase 1 tool replies are shape-only

- The data service's tools answer each data call twice: `content`, which the model reads, holds the result's shape (`resultShape`: `resultId`, `kind`, `dataset`, column keys and types, `rowCount`, `totalRows`, `asOf`); `structuredContent` holds the full result, which the chat service renders from.
- The chat service forwards only `content` to `ModelClient`, never `structuredContent`, so no row value reaches a message the model is sent (`threat-model.md`, indirect prompt injection). The eval set's fake tools answer with the same shape.
- `TOOLS_PROMPT` (`apps/platform/chat/app/src/agent/prompts.ts`) says so: "You never see row values or totals. Each result tells you only its resultId, kind, columns and row count; the user sees the values in the components your plan names by resultId." It also says one query per thing to show is enough, and not to query again to see values, fetch more pages, or check a result.

## Validation and retry (`FR-014`)

1. Parse the Phase 2 reply as JSON, then validate against the Zod `PresentationPlan` schema; each component must name what its entry needs (`resultId` or `action`).
2. Verify catalog `accepts` rules (`ADR 0042`), through each entry's `shows`:
   - an entry that shows a result must reference a `resultId` produced in Phase 1 of the current turn, of a kind it accepts (so `Card` rejects grouped `summary` results, which take a `DataTable`);
   - an entry that shows an action must reference a published action of a kind it shows.
3. On failure, retry Phase 2 once (no tools) passing the previous reply and validation errors.
4. A second failure records `turns.status = 'failed'`; both attempts are recorded in `chat.agent_steps`. `MODEL_TIMEOUT_MS` covers Phase 1 + Phase 2 + retry.
