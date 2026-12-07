# 0074. Chat's catalog registry, domain metadata handed in, message descriptors, and tests on generated data

- Status: Accepted (2026-11-19: built in #222, commit `af551f1`)
- Date: 2026-11-18
- Source: issue #222, Phase 4a plan `specs/012-agent-chat-mcp/reviews/phase-4a-plan/09-claude.md` (Target, Part B,
  Decided), `13-claude.md` (the generator) and `15-claude.md` (changes made while building), agreed by Gemini in
  `10-gemini.md`, `14-gemini.md` and `16-gemini.md`; the owner's decisions of 2026-11-18; amends
  [ADR 0069](0069-action-driven-forms-and-turn-events.md)

## Terms

- **A2UI, catalog (A2UI), surface (A2UI), action (A2UI), JSON Pointer, JSON Schema, presentation plan, eval set,
  unit of work, change table, tenant, MCP:** see the [glossary](../../../glossary.md).
- **`describe_datasets`:** the data service's MCP tool that lists the datasets, their columns and their actions.
- **Mapped type:** a TypeScript type that lists one property per member of a set of names, so the compiler refuses an
  object that leaves one out.
- **Catalog entry:** one component chat offers: its A2UI properties as a schema, what it shows (`shows`: other
  components, a tool result of a kind it accepts, or a published action), the schema of its state if it has one, and
  the English line the model is told about it.
- **Catalog registry (`chatCatalog`):** the lookup from a component name to its entry, in
  `libs/runtime-agnostic/chat/contracts/src/catalog.ts`. The service's builders and the page's views are lookups keyed
  by the same names.
- **Binding:** a component property whose value is `{ path }`, a JSON Pointer into the surface's data model.
- **Structural part:** a property that links a component to something else: a binding, its own state binding, its
  list of children, or the action it sends.
- **Schema identity:** finding a property by which shared schema object it uses (`dataBinding`, `stateBinding`,
  `childList`, `componentAction` in `src/a2ui.ts`), not by its name.
- **Published action:** an action a dataset declares for users (`DatasetMetadata.actions`, kind `create`), with the
  dataset it writes and its columns. A `system-create` action, such as `recordTurnEvent`, is never published
  ([ADR 0070](../data-governance-and-audit/0070-unit-of-work-orchestrator.md)).
- **Composition point:** the startup file that builds a service and plugs in its domains
  (`apps/platform/chat/app/src/cli.ts`).
- **Handed in:** passed to a module as a parameter, instead of imported by it.
- **Agnostic layer:** code meant to work for any dataset, action or component: the data and chat contracts, iam-data's
  helpers and unit of work, the chat service's surface builder, history and routes, and the chat page's views.
- **Concrete layer:** a domain's own library (`platform-shared-fin-data`), which declares that domain's tables and
  actions.
- **i18n (internationalization):** making user-facing text replaceable per language and locale (a language and
  region, such as `en-US`); issue #239.
- **Message descriptor:** user-facing text as data: its message key (`id`), the values it fills in (`values`), and,
  for labels made from a schema only, its `en-US` text (`defaultMessage`). The display layer turns it into words.
- **formatjs, react-intl:** the JavaScript i18n libraries #239 may adopt. formatjs's `MessageDescriptor` has `id`,
  `defaultMessage` and `description`, and its `formatMessage(descriptor, values)` takes the values as a second
  argument (https://formatjs.github.io/docs/react-intl/api).
- **`formatMessage` stand-in:** the chat page's own formatter (`libs/web/pages/chat/src/features/a2ui/messages.ts`),
  shaped like react-intl's, used until #239 picks the library.
- **URN:** a name in the form `urn:<namespace>:<name>` that identifies something without being a web address.
- **Zod:** the schema library our contracts are written in. A **refinement** is a Zod check written as code
  (`.refine`), which JSON Schema cannot express.
- **uuid:** a 128-bit id written as 32 hex digits in five groups; the nil uuid is all zeros and the max uuid all `f`.
- **Standard Schema:** a published interface that schema libraries put on each schema as `~standard`: `validate`
  checks a value, and `jsonSchema` describes its shape as JSON Schema. Zod implements both.
- **Seed:** the number a seeded random source starts from; the same seed gives the same values.
- **Generated test data:** values a test draws from a contract's own schema with a seeded random source, in place of
  named sample records.
- **Composition test:** a test of the real parts wired together, such as the chat service's functional tests on a
  real fin tenant.
- **Contract gap:** data a contract accepts that breaks our code.
- **Unique violation (`23505`):** PostgreSQL's error code for an insert that breaks a unique key.

## Context

[ADR 0069](0069-action-driven-forms-and-turn-events.md) made Forms name actions instead of datasets. The first
attempt at building it (#222, Part B) put knowledge of one domain and of each component into code meant to be generic
(`09-claude.md`, F3):

- branching on component names: a `switch` in the page, `component === 'Form'` in the contracts and the service, and
  hand-kept lists of what each plan component needs and accepts;
- word tables in consumers that turned a rule kind or an error code into English (`FormView`, `POST /actions`);
- a table name matched by string (`turn_events_`) to detect a second submit;
- fin's datasets imported by the surface builder, the history code and the routes (`offered-actions.ts`);
- a history route and a flag fixed to one dataset (`/expenses/:ref/history`, `HISTORY_DATASET = 'expenses'`), and a
  catalog id naming expenses;
- tests of agnostic layers built on expense data.

The owner set the target on 2026-11-18: "actions s/b defined by the db schema, components by the shared UI components
library, and chat puts them together abstractly", with no branching on component names, no word tables in consumers,
no names matched by string, and no domain imported outside the composition point. On tests: "any test against an
abstract / agnostic component or system layer should never use real-world mocks or concrete details, but instead
prove they work given any data that fits the interface". On text: any user-facing wording defined in the repo is
replaceable text under a scoped key; prompts, model-facing refusal details and logs stay English.

A2UI describes the same split. A renderer's catalog "pairs each component schema with a native widget"
(https://a2ui.org/concepts/catalogs.md), and validators find structural links "by looking for these specific schema
references" (`specification/v0_9_1/docs/a2ui_protocol.md`).

## Decision

1. **One catalog registry, read by every layer.**
   - `chatCatalog` (`runtime-agnostic-chat-contracts`, `src/catalog.ts`) has one entry per component:
     - `Column` lays out other components through its children;
     - `DataTable` accepts a rows result or a grouped summary;
     - `Card` accepts a summary without groups;
     - `Form` shows a `create` action, and its state schema is `formState` (`pending`, `submitted` with its values, or
       `cancelled`).
   - The plan's rules come from the entries, not from hand lists:
     - `planComponentName` is every entry that is not a layout;
     - `planNeedOf` says what a plan component must name: a `resultId` for an entry that shows a result, an `action`
       for one that shows an action;
     - `checkPlanAccepts` checks each named result or action through the entry's `shows`;
     - `PLAN_PROMPT` gets one line per component from the entry's description.
   - `catalogComponent` is the union of the entries' schemas, and the surface check finds each component's children
     through its entry.
   - `catalogEntryParts(entry)` finds an entry's structural parts by schema identity: its bindings, its state binding,
     its children and its action.
   - The service's builders (`apps/platform/chat/app/src/a2ui/build-surface.ts`) and the page's views
     (`libs/web/pages/chat/src/features/a2ui/Surface.tsx`, `VIEWS`) are keyed by catalog name through mapped types, so
     an entry with no builder or no view fails to compile. No layer branches on a component name.
   - The catalog id is `urn:jrb-capstone:a2ui:catalog:chat:v1` (`CHAT_CATALOG_ID`), still one fixed catalog per
     surface.
   - `DataTable.historySource` replaces its `dataset`. It is an opaque id the service sets only for a rows result of
     a dataset whose metadata has `history: true`, and null otherwise. `history` comes from the schema: whether the
     table has a change table. The page hands the id back to `GET /datasets/{historySource}/rows/{ref}/history`
     without reading it.
   - `Card` shows `measures`, every measure the summary query asked for, and one `values` binding, in place of a fixed
     count and total.
2. **Domain metadata is handed in at the composition point.**
   - `apps/platform/chat/app/src/cli.ts` is the only chat-service module that imports a domain. It hands the routes:
     - `finDatasets`, the same object `describe_datasets` returns;
     - the published actions made from it (`publishedActions(datasets)`, a `Map` by action name,
       `src/published-actions.ts`);
     - fin's readers: `recordHistory` for a row's history and `changesSince` for staleness.
   - The plan check, the Form builder and `POST /actions` all read those published actions, so they agree with what
     the model was offered.
   - `POST /actions` runs only a published action, from a plan component whose entry shows that action's kind; a
     posted `recordTurnEvent` is refused `400`.
   - A second event for the same component is any unique violation (`23505`) in the unit of work, answered `409`. The
     only unique key such a unit writes today is the turn event's, and no table or constraint name is matched.
3. **User-facing text travels as message descriptors.**
   - `messageDescriptor` (`runtime-agnostic-shared-data-contracts`, `src/message-descriptor.ts`) is
     `{ id, values?, defaultMessage? }`.
   - Each refusal's descriptor comes from the one definition of its rule, with its `en-US` text beside its key:
     - `fieldSchema`: each column constraint, under `contracts.data.fields.*`;
     - `checkActionRules`: one definition per rule kind, such as `contracts.data.rules.maxDate.afterToday`.
   - Labels are text our schema defines:
     - a column's or a field's label is `{ id: 'data.<dataset>.<column>', defaultMessage }`, the default made from the
       column key, since no message file can list every schema's keys in advance;
     - a measure's label is `{ id: 'components.chat.a2ui.measure', values: { fn, column } }`;
     - only these labels made from a schema carry `defaultMessage`.
   - `errorBody.fieldErrors` holds one descriptor per refused field, by field key. A body that fails its schema gets
     `{ "error": "invalid_input" }` with no `fieldErrors`: it is a client defect, not a value a user entered.
   - The chat page formats descriptors through the `formatMessage` stand-in. `ChatPage` merges the views' `en-US`
     messages, and an app's `messages` prop overrides them by spread.
   - The shape is formatjs's. `id` and `defaultMessage` are fields of its `MessageDescriptor`, and `values` is what
     its `formatMessage` takes beside the descriptor. So #239 replaces the stand-in with no change to what the service
     sends.
   - Not descriptors:
     - titles the model writes, which stay plain strings in the prompt's language;
     - prompts, model-facing refusal details and logs, which stay English. `formatDefault` writes that English from
       the same descriptors.
4. **Agnostic layers are tested on generated data.**
   - `generate(schema, { seed, overrides? })` is in `tools-test-common`, and tests import it as
     `tools-test-isolated/generate`.
   - The test hands it the schema at run time. It reads only the schema's Standard Schema `validate` and `jsonSchema`,
     imports no project of ours, and adds no dependency.
   - Each drawn value goes through the schema's own `validate`, and a refused one is drawn again.
   - Tests run over a fixed list of seeds, with the seed in the test name, and compute expected values from the shared
     checks applied to the generated input.
   - Expense data stays only in fin-data's own tests and in composition tests: the chat service's functional tests on
     a real fin tenant and the eval set.
   - Where generated data a contract accepts broke our code, the contract was tightened, never hidden by a test
     override. For example, a value set lists each value once, none empty, and a column's summary options fit its type
     (`15-claude.md`).

## Consequences

- **Easier:**
  - A new component is one entry, one builder and one view, and the compiler names a missing one.
  - A new domain is plugged in at `cli.ts` alone.
  - #239 can replace the stand-in without touching the service or the wire.
  - A test shows a layer works for any data its interface accepts, and its seed reproduces a failure.
- **Harder:**
  - Every consumer formats labels and refusals from keys instead of showing a string.
  - A generated case is harder to read than a named sample, and a failure is read through its seed.
  - JSON Schema cannot state every rule (Zod refinements), so a test may need `overrides`.
  - Zod's uuid pattern also allows the nil and max uuids, so generated result ids can repeat; the chat service's
    tests draw each id until it is unused (`freshId`).
- **Changes to ADR 0069:** a Form's fields are the action's columns, with no per-field overrides; what a plan
  component names comes from its entry, not `PLAN_COMPONENT_NEEDS`; `POST /actions` runs the actions the composition
  point hands in; the history route takes the dataset from `historySource`.
- **Follow-up:** #239 (the i18n library and the user's locale), #240 (whether the A2UI views leave the chat page, and
  `@a2ui/react`), #241 (the remaining tests on expense data, the query engine out of fin-data, and the data service's
  datasets handed in), #243 (a sent Form shows an amount raw).

## Alternatives considered

- **A2UI's own form pattern** (the basic catalog's inputs and a Button whose action reads their paths): our contract
  does not support the basic catalog (FR-023), and one component per published action is what chat's catalog maps.
- **`@a2ui/react` now:** a new dependency, and its documented v0.9 React code is unverified (the main samples are
  v1.0). The registry mirrors its `Catalog` and `ComponentImplementation` split, so adopting it later is a swap
  (#240).
- **Component switches and hand lists** (`PLAN_COMPONENT_NEEDS`, `ACCEPTS`): each new component edits every layer,
  and a forgotten one fails only at run time.
- **Each generic module importing the domain** (`offered-actions.ts` with `finDatasets`): generic code knows one
  domain, and its tests need that domain's data.
- **History by dataset name** (`/expenses/:ref/history`, `HISTORY_DATASET`): ties the page and the service to one
  dataset; whether a dataset has history is already in its schema.
- **Card with a fixed count and total:** ties Card to one query shape.
- **`409` by matching the turn event's constraint name:** a table name matched by string. Any unique violation in the
  unit of work is a second write of one fact.
- **Labels as plain strings until #239:** the catalog shapes changed now anyway, and changing them again in #239 would
  redo the builders, the views and their tests (owner, yes to descriptors in #222).
- **Word tables in consumers** (rule kind or error code to English): two places write the same rule's words, and a
  new rule kind could be shown as another.
- **For a body that fails its schema:** descriptor ids made from English text, a code-to-key table in the consumer,
  or a wider `fieldErrors` type. Each is a workaround for what is a client defect (owner, 2026-11-18).
- **The generator in `tools-test-common`, depending on data-contracts** (`09-claude.md` step 1): a project cycle,
  since data-contracts' tests use `tools-test-isolated`, which uses `tools-test-common` (`11-claude.md`).
- **A new `tools-test-data` depending on data-contracts** (`11-claude.md` option 1): the owner's rule that "tools
  projects should never have hard dependencies on libs or apps projects".
- **The generator in data-contracts at a test-only export** (`11-claude.md` option 2): test tooling in a runtime
  library ([ADR 0005](../tooling-and-build/0005-tools-hold-tooling-only.md)).
- **A generator with its own copies of the contract shapes** (`11-claude.md` option 3): duplicated types that drift.
- **A third-party fake-data library:** a new dependency; the owner chose our own seeded generator.
