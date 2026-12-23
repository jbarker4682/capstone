# Capstone Standing Engineering & Workflow Rules

This file is the one shared home for Capstone's engineering vocabulary, the 7-Rung Enforcement Ladder, the 10 Core
Pillars and the standing rules. Every agent and reviewer loads it: Antigravity (Gemini), Claude Code CLI, Grok CLI,
Cursor, Greptile and `tools-review`. It sits beside [AGENTS.md](../../AGENTS.md), the operating contract, and
[owner-communication.md](owner-communication.md), the reporting and terminal-layout contract.

**Read-write rule:** a new or amended standing engineering or workflow rule from the owner is proposed as a plan with
an `approve <code>` against this file (or `AGENTS.md` / `docs/ai-workflow/owner-communication.md`), never saved in a
tool-private local memory folder.

---

## 1. The 7-Rung Enforcement Ladder

Every engineering rule in Capstone declares the **lowest rung** capable of deciding it deterministically, written as `now -> target` so unbuilt gates are never claimed as current:

1. **Rung 1 — Structure & Type System:** Make invalid states unrepresentable (schema DSL triggers, `SecretSource` injection, `satisfies` registry typing).
2. **Rung 2 — Compiler (`tsc`):** `strict`, `erasableSyntaxOnly`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `noFallthroughCasesInSwitch`, `package.json` `exports`.
3. **Rung 3 — Static Lint & AST (`tools-lint`):** Three-dimension `@nx/enforce-module-boundaries`, `import-x/no-cycle`, runtime globals, complexity limits (`15` / `3` / `4` / `3`), the built-in AST and config rules (`noInlineConfig`, `curly`, `@typescript-eslint/switch-exhaustiveness-check`, `@typescript-eslint/consistent-type-assertions` with `no-restricted-syntax` refusing every assertion other than `as const`, `import-x/no-default-export`), and the seven `capstone/*` rules (`upper-case-constants`, `no-filler-suffixes`, `no-cross-project-reexport`, `no-refactor-alias`, `interface-hygiene`, `role-layout-and-filename`, `no-option-branching`).
4. **Rung 4 — Automated Fitness Function & Contract Tests:** Workspace entry-point symbol-collision checks (`entry-point-symbols.unit.ts`), deep-import boundary regression suites (`deep-imports.unit.ts`), the approved project-dependency edges (`project-edges.unit.ts`), the Wave 2 BOM recall suite (`wave-2-bom-recall.unit.ts`), `knip`, `check-links`, Sonar 3% CPD, design-system CSS token/a11y unit suites, `quote-check`, shared option contract tests, red-team & generated-data suites.
5. **Rung 5 — Agent Hooks (`.agents/hooks/`):** The approval gate (`gate-open.sh` with `approval.sh`: a write must be under a path in the `files` block of a plan the owner approved, ADR 0072, or of a closed three-agent plan with `Escalation-Required: no` that names no protected path, ADR 0109; the symbol-level BOM is checked at Rung 6), the exchange gate (a `Ring:` closes only on agreed turns from every member in a row), the pre-PR guard (`gh pr create` refused until `reviews/pre-pr-review/` has closed on the current `HEAD` with `Ledger-Reviewed: yes` and a written `reviews/auto-approved-ledger.md`, ADR 0108, ADR 0109), `graphify-first.sh`, `no-piped-filters.sh`, `deny-commands.sh`, `no-raw-runs.sh`, `login-check.sh`, `session-start-handoff.sh`.
6. **Rung 6 — Evidence-Based 3-Agent Adversarial Review:** Blind first pass + cross-examination (`Gemini` + `Claude` + `Grok`, `/review-critique`, Greptile) for semantic judgment rules that Rungs 1–5 cannot decide, citing `path:line` verbatim evidence and the four triage tests.
7. **Rung 7 — Explicit Owner Decision:** Scope changes, dependency additions, new Nx projects, injection-violation triage (`fix now` vs. `Backlog`), architecture trade-offs, and `approve <code>` gates for protected paths, plans marked `Escalation-Required: yes`, rings past three rounds, `milestone pr` and `merge` (ADR 0109).

The pre-PR guard and consensus approval are enforced at Rung 5 by `gate-open.sh` and `approval.sh` (spec 016 Phase 3,
`T010`, [ADR 0109](../adrs/records/ai-assisted-workflow/0109-consensus-auto-approval-and-handoff-disambiguation.md)), and tested in `.agents/hooks/tests/run.sh`.

---

## 2. Shared Engineering Dictionary & Controlling Interpretation Rule

- **Pluggable option:** One complete, self-contained implementation of a swappable interface (port). Owns all of its data shapes, wire conversions, API calls, process rules, settings, and secrets inside its own folder or project, and exports one configuration object. *Violation test:* option-specific logic, settings, or wire details appear outside the option's own folder/project, or multiple exports stand where one configuration object is required. *(Rung 6 now; generic code importing an option's folder: Rung 3 `capstone/no-option-branching` now)*
- **Options bag (`*Options`):** A plain `readonly` named-parameter interface passed to a function, hook, or constructor (e.g., `SurfaceOptions`, `LintOptions`); distinct from a **Pluggable option**. *Violation test:* a function with more than 4 parameters, where a named options bag should be used (`max-params` 4, `tools/lint/src/configs/complexity-limits.ts:8`); or an options bag used to choose an implementation by name. *(Rung 3 now / Rung 6)*
- **Option registry:** The `UPPER_CASE` read-only object literal in a **Composition module** mapping each selection key to its **Pluggable option** (`satisfies Record<string, Interface>`). *Violation test:* a second list, union, `z.enum`, or DB check enumerating option keys anywhere else, or camelCase registry naming (live backlog on `main`: `secretSources` at `libs/platform/shared/secrets/src/index.ts:9`, `chatCatalog` at `libs/runtime-agnostic/chat/contracts/src/catalog.ts:103`, `providers` at `libs/platform/shared/ai-providers/src/index.ts:8`). *(camelCase registry naming: Rung 3 `capstone/upper-case-constants` now; a second list of option keys: Rung 6)*
- **Selection key:** The setting value selecting an active **Pluggable option**, typed as `keyof typeof <REGISTRY>`, carrying no SDK or API version. *Violation test:* hand-written string union of option names, TS `enum`, or version suffix in a selection key. *(Rung 2 `erasableSyntaxOnly` for `enum` now; union/version -> Rung 6)*
- **Composition module:** The single module in a layer (e.g., `cli.ts` or package composition `src/index.ts`) permitted to import concrete **Pluggable options**, assemble the **Option registry**, and inject the chosen option into **Generic code** (Capstone's per-layer form of Seemann's Composition Root). *Violation test:* any non-composition module importing a concrete option folder/project. *(Rung 3 `capstone/no-option-branching` now for a relative import into an option folder; importing an option's project: Rung 6)*
- **Generic code:** All code in a layer that is neither a **Pluggable option**, a **Composition module**, nor **Core plumbing**; depends solely on abstract interfaces/contracts. *Violation test:* `if`/`else`, `switch`, ternary, or lookup on an option kind, name, or setting to pick behavior, or a closed union/`z.enum`/DB check of option names. *(Rung 3 heuristic `capstone/no-option-branching` now: `===`, `!==` or `case` comparing a selector name with a string literal; other branching, lookups and closed unions: Rung 6)*
- **Core plumbing:** Fixed layer mechanics with a single implementation by design (HTTP server loop, settings reader, PostgreSQL pool), the only non-option code allowed to be concrete. *Violation test:* concrete infrastructure code where a second implementation exists or is planned. *(Rung 7)*
- **Data-conversion switch:** An exhaustive `switch` *inside* one **Pluggable option** translating variants of a fixed contract (e.g., message roles) into a vendor's wire shape — chooses data representation, never an implementation. *Violation test:* switching on an option/provider name, or a non-exhaustive `default` silently swallowing new contract variants. *(Rung 3 now: `@typescript-eslint/switch-exhaustiveness-check` for a non-exhaustive `switch`, `capstone/no-option-branching` for a `case` naming an option)*
- **Injection violation report:** When generic code is found naming, branching on, or listing a pluggable option, report it to the owner at once with `file:line`, what it picks, and the four triage tests. Never fix it silently and never leave it unreported; the owner decides `fix now` or `Backlog`. *(Rung 7)*
- **Reason to change (Cohesion / SRP):** The single domain concern, actor, or changeable design decision that causes a project, feature folder, or single-export file to be edited. *Violation test:* one file or project must change for two unrelated decisions (coincidental cohesion / god module), OR one cohesive decision is shattered across shallow pass-through files. *(Rung 3 `capstone/role-layout-and-filename` now for one value export per `functions/` file; cohesion: Rung 6)*
- **Deep module vs. Shallow wrapper:** A **Deep module** hides substantial implementation behind a small public contract; a **Shallow wrapper** repackages or forwards another type/function 1:1 without adding a domain invariant or hiding a secret. *Violation test:* deleting the wrapper type/function/file requires only renaming references at call sites. *(Rung 3 `capstone/role-layout-and-filename` `functions/` single-export now; the wrapper judgment: Rung 6)*
- **Information leakage:** Exposing an internal design secret (vendor SDK type, wire quirk, SQL driver type, internal sub-component shape) through a module's public contract. *Violation test:* callers import a vendor type (e.g., `pg` or vendor SDK types) or break when an option's internal representation changes. *(Rung 6 now -> Rung 3 / Rung 6)*
- **Home project & Entry point:** Every public symbol is declared in and exported from exactly one **Home project** through its `package.json` `exports` **Entry point** (`src/index.ts`, plus any explicitly declared `package.json` `exports` subpaths such as `tools-lint/boundaries` or `tools-test-isolated/postgres`). *Violation test:* **Deep import** into another project's undeclared internal `src/` paths (Rung 2 `package.json` `exports` refuses a bare `<project>/src/...` specifier and Rung 3 `@nx/enforce-module-boundaries` a relative path into another project, both locked by Rung 4 `deep-imports.unit.ts`, now) or **Cross-project re-export** (`export ... from '<other-workspace-project>'`, Rung 3 `capstone/no-cross-project-reexport` now).
- **Refactor alias:** A second name kept for an existing symbol instead of updating references. It takes any of these forms:
  - `type Y = X` where `X` is a bare type reference;
  - `import { X as Y }` or `export { X as Y }` where `X` is a workspace symbol;
  - a derived type (indexed access, `Pick`, `Omit`) whose name is a legacy name or collides with another workspace export.
  *Allowed:*
  - renaming a third-party import whose name collides with a local symbol (`Table as AriaTable`), or disambiguating `**/generated/**` option modules (`option as capstone`);
  - schema inference (`z.infer` / `z.input` / `z.output`);
  - registry keys (`keyof typeof REGISTRY`);
  - a derived type whose name is the concept's ubiquitous name and collides with no other workspace export.
  *Violation test:* any of the prohibited forms above. Live cases on `main`: `libs/design-system/src/index.ts:55,57`; paused Wave 2 BOM: `A1`–`A6`. *(Rung 3 `capstone/no-refactor-alias` for the syntactic forms and Rung 4 `entry-point-symbols.unit.ts` for collisions between entry points, now; a derived type's legacy name, or a collision from a module that is not an entry point: Rung 6)*
- **Three-dimension boundary (`Family / Group / Layer`):** Every Nx project declares exactly one `runtime:*` (`browser` | `node` | `agnostic`), one `scope:*` (bounded context; only `scope:shared` crosses scopes), and one `type:*` (architectural layer), with downward-only acyclic dependencies at both project and file levels. *Violation test:* illegal tag edge, missing tag, project cycle, file cycle, or `tools/*` imported in runtime source. *(Rung 3 now)*
- **Runtime-agnostic vs. Domain-agnostic:** **Runtime-agnostic** means code tagged `runtime:agnostic` running in both Node and browsers (zero host-specific globals). **Domain-agnostic** means generic code naming no concrete business domain (`fin`, `iam`) or option and tested exclusively on seeded generated data. *Violation test:* using bare `"agnostic"` ambiguously, using Node/DOM globals in `runtime:agnostic`, or using hardcoded domain data in domain-agnostic code/tests. *(Rung 3 for runtime globals now; Rung 6 -> Rung 3/6 for domain-agnostic imports and fixtures)*
- **Domain library:** A `libs/platform/shared/<domain>-data` project (tagged `type:adapters`) encapsulating one business domain's schema DSL, generated migrations, RLS grants, and typed database operations. *Violation test:* raw SQL or `pg` driver types leaking outside `platform-shared-postgres` / domain libraries. *(Rung 1 / Rung 3 now)*
- **Feature folder:** A domain/UI slice living as a folder inside its owning page or app until a **second** page/app genuinely requires it (ADR 0025/0026). *Violation test:* creating a single-consumer `type:feature` Nx project prematurely. *(Rung 6 / Rung 7 now)*
- **Semantic duplication vs. Incidental similarity:** **Semantic duplication** gives one fact, rule, option list, or contract two homes (always a defect: "one home per fact"). **Incidental similarity** is two distinct domain concepts sharing code shape today (kept separate rather than merged into a flag-driven **Wrong abstraction**). **Generated repetition** (e.g., `schema-sync` SQL migrations, ADR 0046 & ADR 0101) is tool output and never hand-edited. *Violation test:* two homes for one fact/rule, copied literal config in test assertions, or boolean mode flags branching per caller in a shared helper. *(Rung 4 CPD/schema-sync now; Rung 6 for semantic duplication & wrong abstraction)*
- **Full-scope parity:** Naming, `readonly` immutability, clarifying property JSDoc where the name and type do not explain the property, and control-flow rules apply identically to **exported** symbols and **private/internal** types, helpers, variables, error strings, and test support files. *Violation test:* public exports cleaned up while private symbols or touched interfaces retain legacy names or mutable fields. *(Rung 3 now for the `capstone/*` rules, which judge private, internal and test code as they judge exports; property JSDoc and the rest: Rung 6)*
- **Ubiquitous domain name & Role/Filler suffixes:** One domain-meaningful name per concept across layers and scopes, encoding direction (`Request`/`Payload` inbound vs. `Response`/`Result` outbound), `UPPER_CASE` read-only constants, uppercase acronyms (`A2UI`, `LLM`), and primary-export file names (`kebab-case.ts`; `PascalCase.tsx` for a React component and `<Name>Icon.tsx` per icon, per [ADR 0107](../adrs/records/workspace-and-boundaries/0107-react-component-and-icon-filenames.md) (amending ADR 0050)). Allowed **Role suffixes** name real architectural roles (`*Source`, `*Adapter`, `*Provider`, `*Client`, `*Registry`, `*Schema`, `*Props`, `*Options`, `*Config`, `*Error`, `*View`, `*Request`, `*Payload`, `*Response`, `*Result`). **Filler tokens** are judged on TypeScript identifiers only (types, interfaces, classes, functions, constants), in suffix position (`*Entry`, `*Data`, `*Info`, `*Helper`, `*Manager`, `*Util`, `*Spec`, `*Parts`, and `*Component` on non-React JSON outside external A2UI wire fields); `*Item` is allowed when naming a UI or collection list member (`MenuButtonItem`, `NavListItem`, `SelectItem`, `AccountMenuItem`) and omitted from the Rung 3 AST ban, while vacuous `*Item` names that name no collection member remain prohibited at Rung 6 (`D1`). Project names (`platform-shared-iam-data`), file names, and prefixes (`DataTable`) are not filler. `Model` standing alone means an AI language model and is written `LanguageModel`; compounds an ADR already names stay (`ModelClient`, `AI_MODEL`, model modules), while a data or view model takes its domain noun. *Violation test:* workspace export name collision, shadow import, mixed-case acronym (`A2ui`), or banned filler token. *(Rung 3 `capstone/no-filler-suffixes` and `capstone/upper-case-constants`, and Rung 4 `entry-point-symbols.unit.ts` for export name collisions between entry points, now; shadow imports, mixed-case acronyms and direction suffixes: Rung 6)*
- **Trust-boundary parsing ("Parse, don't validate"):** External or untrusted inputs (HTTP, SSE, LLM replies/tool calls, reviewer output, browser spans, env vars) are parsed once at the boundary via Zod or `readSetting` into `readonly` declared types; `unknown` is permitted **only** at unpublished trust boundaries, never inside validated internal modules, and never bypassed with type assertions other than `as const`. Existing assertions are recorded in the ADR 0080 suppressions files until fixed (Rung 3 `no-restricted-syntax` refuses every assertion other than `as const`: `tools/lint/src/configs/create-eslint-config.ts:174-181`). *Violation test:* `unknown`, `any`, or non-`as const` type assertions inside internal logic, shotgun re-parsing across inner layers, or executing untrusted model/reviewer output as instructions. *(Rung 2, Rung 3 `no-restricted-syntax` and `@typescript-eslint/consistent-type-assertions` for assertions, and Rung 4 red-team, now; boundary placement and re-parsing: Rung 6)*
- **Fitness function:** A deterministic automated test or lint rule (with its own unit/regression tests) continuously verifying an architectural invariant (e.g., `boundary-rules`, token-only CSS, contrast ratios, symbol uniqueness). *(Rung 3 / Rung 4 now)*
- **Adversarial review & Evidence:** Blind independent evaluation across distinct model families followed by cross-examination where every claim cites `path:line` + verbatim quote or recorded command output, judged strictly by the four triage tests (concrete, normal-path, uncaught, costly later) — never by vote count. *(Rung 6; `quote-check` Rung 4 in critique/consult)*
- **Bill of Materials (BOM):** The mandatory, scannable pre-approval table enumerating every file, symbol, and action (`create` / `modify` / `rename` / `delete`) in a proposed change. *Violation test:* proposing edits in narrative prose walls or touching any file/symbol omitted from the approved BOM. *(Rung 5 for file paths now; Rung 6 for symbols)*

**Controlling Interpretation Rule:** Where a pillar states a rule in short form and a dictionary entry states it in full, the dictionary entry is the rule.

---

## 3. Standing Rules by Core Pillar

Each rule gives the rule itself, why it exists (the defect it prevents), and its gate as `Rung <now> -> <target>`.

### Pillar 1. Pluggable by Injection First (OCP, DIP, Strategy)

Every swappable capability is a narrow interface with self-contained pluggable options wired exclusively in a per-layer composition module and chosen by a registry-derived selection key; generic code never names, imports, or branches on an option.

- **Rule (`inject-dont-branch`):** Inject only where two or more options exist today or a second is a stated planned need (a spec or a Backlog issue); "more than one possible value" or "an ADR calls it swappable" is not a need, and a part with one option is concrete (ask the owner when unsure). AI integrations follow ADR 0088: provider, then model.
  - **Why:** speculative injection wires single implementations through several projects; missing injection leaves branches on option names in generic code.
  - **Gate:** Rung 3 `capstone/no-option-branching` + Rung 6 -> Rung 3 + Rung 6
- **Rule (`metadata-driven-agnostic`):** Columns, operations and components come from metadata derived from one schema DSL, never from hand-maintained lists. Every column is readable, filterable and sortable by default (internal columns opt out explicitly), value sets are deducible from column metadata, ids are never shown (references show the referenced value), and no layer couples to another's specifics.
  - **Why:** hard-coded columns and per-operation code break the goal of answering any question over any data.
  - **Gate:** Rung 6 -> Rung 6

### Pillar 2. Deep Modules and Entry-Point Encapsulation (SRP, Parnas, Ousterhout)

Each project, feature folder, and single-export role file owns one cohesive reason to change and hides its changeable design secret behind a minimal entry-point contract: zero deep imports, zero cross-project re-exports, zero vendor type leakage; tooling is reached only through `tools/*` bins and exported interfaces (no Nx plugins or executors, no direct dependency on the underlying tool library) and never ships in runtime output.

- **Rule (`folder-layout-file-roles`):** Shared, abstract code sits nearest `src/`; containers live in `src/container/` or `src/containers/<Name>/`; two or more components move into `components/` (role sub-groups, per-component folders). Split roles into `types.ts`, `constants.ts`, `styles.ts`, `hooks/` and `functions/` (one function per file), one icon per file. Errors go in `src/errors/`, runtime zod schemas in `src/zod-schemas/`, never a generic `src/classes/`. Mock data lives in `mocks/` (`tests/mocks/` when only tests use it) as `*.mock.ts`, never `*.unit.ts`. Tests move with their files. Two or more files in one folder that share a prefix or suffix move into a sub-folder named after it and drop the shared part (`consult-run.ts`, `consult-prompt.ts` become `consult/run.ts`, `consult/prompt.ts`); this covers module files with several exports and domain folders, while a `functions/` file keeps the name of its one export (`functions/consult-run.ts` for `consultRun`, per `file-names-match-primary-export`). A helper, type or constant used inside one exported function's call tree stays private in that function's file; one used by two or more exported functions' call trees moves to `functions/`, `types.ts` or `constants.ts`. A composition module (`review-cli.ts`, `vendors/registry.ts`) and an option's configuration file keep their exports together instead of splitting them into `functions/`. A sub-folder that groups options is made only when two or more options exist; a single option stays in its parent folder with its role suffix (`vendors/x-ai/responses-adapter.ts`, not `vendors/x-ai/adapters/responses.ts`).
  - **Why:** grouping by language mechanism hides domain roles, and a mock named `*.unit.ts` runs as an empty test suite and fails; a part repeated across file names is a folder the layout is missing, and a folder around one option adds a level with nothing to group; a helper kept in its only caller's file adds no file that is imported once.
  - **Gate:** Rung 3 `capstone/role-layout-and-filename` (no `src/classes/`, no `*.unit.*` in `mocks/`, no index tests, one value export per `functions/` file) + Rung 6 -> Rung 3 + Rung 6
- **Rule (`no-added-layers`):** Add no mechanism (cap, step-down, retry, normalizer, wrapper) nobody asked for; every proposed mechanism names who asked for it or the doc line that requires it. A request to simplify starts with an inventory of the layers between us and the models or docs, and what removing each costs.
  - **Why:** unrequested layers change model and tool behavior in ways nobody can trace.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`prefer-native-tooling`):** Before writing a helper, use what Nx, `@nx/devkit`, Playwright or the tool in use already provides, following its conventions; a plan lists each custom piece beside the native option it replaces and why that option does not fit.
  - **Why:** hand-coded plumbing drifts from the ecosystem's norms.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`tooling-only-through-tools`):** Development, test, publish and deploy plumbing lives in `tools-*` projects and never ships in runtime output; `apps/*` and `libs/*` take tooling only as `devDependencies` on `tools/*` bins and type facades, never on the underlying SDK; `tools/*` never depend on `apps/*` or `libs/*` (tightening tracked in Batch G (#19)). A third-party runtime framework that two or more projects need is wrapped in one internal shared library that is its only entry point.
  - **Why:** direct tooling dependencies leak test SDKs into libraries and couple tools to runtime code.
  - **Gate:** Rung 3 `@nx/enforce-module-boundaries` + Rung 6 -> Rung 3

### Pillar 3. Acyclic Three-Dimension Boundaries and Narrow Contracts (ISP, Coupling)

Dependencies point strictly one way toward stable abstractions across `scope:*`, `type:*`, and `runtime:*` with zero project or file cycles; contracts stay narrow so callers never rebuild (`nx affected`) for unused members, and domain-agnostic layers never couple to concrete business domains.

- **Rule (`db-schema-names-short`):** PostgreSQL domain schema names are 3 to 4 characters (`fin`, `chat`), one schema per domain inside each tenant database; the tables inside carry full readable names.
  - **Why:** one consistent short prefix per domain keeps qualified names readable.
  - **Gate:** Rung 6 -> Rung 4 `schema-sync` + Rung 6
- **Rule (`no-overlapping-dimension-names`):** No value appears in two dimensions of one naming scheme (path segments, tags, families, groups, layers).
  - **Why:** one word with two meanings (`libs/shared/shared/...`) makes paths and tags ambiguous.
  - **Gate:** Rung 3 + Rung 6 -> Rung 3 + Rung 6
- **Rule (`ui-names-actions-not-backend`):** A UI component (and a model's presentation plan) names actions and carries only server-provided metadata; it never names tables, datasets or other back-end details, never maps a rule kind or code to words, and generic modules take metadata as parameters. Only the composition module binds a concrete domain.
  - **Why:** back-end names in generic UI couple every layer to one domain.
  - **Gate:** Rung 3 + Rung 6 -> Rung 3 + Rung 6

### Pillar 4. One Source of Truth per Fact (Zero Semantic Duplication)

Selection keys derive from registries, schemas and migrations from the schema DSL, expected test values from their source of truth, statuses from one register, and standing rules from one shared read-write home that every agent and reviewer loads; semantic duplication is always removed, while generator-emitted output is left to its generator.

- **Rule (`doc-todos-must-before-public`):** For documentation work before the repository goes public, the fourth triage test is whether the item is a must for going public or live, not whether it is cheap to fix later; documentation gaps are finished inside the current spec, never sent to Backlog.
  - **Why:** documentation is what the public audience reads first.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`docs-by-competency`):** `docs/README.md` holds one executive section per core competency, linking down to each project's `README.md` and `<projectRoot>/docs/`, cross-linked with the global architecture docs; specs stay frozen change records.
  - **Why:** reviewers need the executive view first and the reasoning one click away.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`docs-one-home-per-fact`):** Each fact, status or count lives in one doc; every other doc links to it and adds only what it alone knows. A derived view exists once and is checked against its source before a commit. Project READMEs follow the root `README.md` and `docs/*` formatting.
  - **Why:** facts repeated across docs drift apart.
  - **Gate:** Rung 4 `tools-lint:check-links` + Rung 6 -> Rung 4 + Rung 6
- **Rule (`docs-over-implementation`):** When official provider documentation conflicts with our code, our numbers or our assumptions, presume the documentation is right and our implementation wrong; read the raw page before taking a position, and treat a failed run of ours as evidence against our request first.
  - **Why:** dismissing documentation leads to defending wrong constants and wrong designs.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`document-workarounds`):** Every override or workaround is explained in two places: the feature's docs (for example the spec's `research.md`) and a comment where it is implemented.
  - **Why:** an unexplained accommodation cannot be traced to its cause or safely removed.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`mermaid-upload-and-local`):** Every Mermaid diagram is saved locally in its docs folder or README and uploaded to the owner's Mermaid Chart account through `mermaid-mcp`. New diagrams start in project `Drafts` as `[DRAFT: Domain - Subject] What it shows · spec-NNN`, move to their domain project when finished, and orphans move to `Archives` as `[ARCHIVED: ...]`. The local copy puts `[View in Mermaid Chart](https://mermaid.ai/d/<documentID>)` above the fence; placeholders inside labels are written `#lt;...#gt;`. Validate each new or changed diagram once.
  - **Why:** diagrams kept only in one place go stale or get lost.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`walkthrough-steps-explain-and-link`):** Every walkthrough or run-locally step says what its command does and why, contrasts it with similar nearby commands, and links the tool's reference section.
  - **Why:** readers cannot tell look-alike commands apart without the reason.
  - **Gate:** Rung 4 + Rung 6 -> Rung 4 + Rung 6

### Pillar 5. Minimal Shape, Zero Speculative Generality (Ousterhout, Metz, YAGNI)

Build the fewest projects, files, types, and properties justified by current requirements without sacrificing cohesion (extend, then modify, then add; keep features as folders until a second consumer exists; reject shallow wrappers, flag-driven wrong abstractions, and unconsumed cross-layer sub-type mirrors).

- **Rule (`dependency-synopsis-first`):** Before proposing any new dependency, give per package: what it is and who maintains it, why we need it, how it was chosen, the top 3 open-source alternatives with pros and cons, and the case against writing our own.
  - **Why:** a dependency needs a justified choice, not just a listing.
  - **Gate:** Rung 7 -> Rung 7
- **Rule (`extend-modify-then-add`):** For a new requirement, first extend the existing design; if that fails and we are not live, modify it to fit; only then add something new. Every plan names what each new piece extends or modifies and why something new was unavoidable.
  - **Why:** one-off offshoots per use case do not scale and duplicate sources of truth.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`minimalism-justify-everything`):** `AGENTS.md` §0.0a: justify every project, file and line; use the fewest types, files and projects that solve the stated problem; never add an unrequested property, method, helper, option, module or behavior; a new Nx project starts as a question to the owner with the case against each existing project that could hold the code.
  - **Why:** unjustified shape adds indirection that every later change pays for.
  - **Gate:** Rung 3 `capstone/no-refactor-alias` & `capstone/no-cross-project-reexport` + Rung 6 + Rung 7 -> Rung 3 + Rung 6 + Rung 7
- **Rule (`no-unrequested-edge-cases`):** Plan for the current problem only: no edge cases, hypothetical scenarios or extension of a feature to data no requirement covers. Mention a risk in at most one line, and only if it blocks the current task.
  - **Why:** speculative cases add complexity that is not a current problem.
  - **Gate:** Rung 6 -> Rung 6

### Pillar 6. One Ubiquitous Domain Name Across Full Scope (Public and Internal)

Every exported and private or internal symbol uses one unambiguous domain name encoding data direction (`Request`/`Payload` vs. `Response`/`Result`), `UPPER_CASE` read-only constants, uppercase acronyms (`A2UI`, `LLM`), and primary-export file names, with zero workspace name collisions, zero filler suffixes (`*Entry`, `*Spec`, `*Parts`, `*Helper`, `*Manager`, `*Util`, bare `Model`), and zero refactor aliases. The dictionary entry is the full rule, including its full filler list, the `*Item` list-member clause, and the ADR 0050 file-name rule for React components and icons.

- **Rule (`file-names-match-primary-export`):** A file is named after its primary export: `PascalCase.tsx` for a React component (`CardView.tsx`), `<Name>Icon.tsx` for each icon, and lowercase-hyphenated names for every other file (`value-schema.ts`); tests follow the file they test ([ADR 0107](../adrs/records/workspace-and-boundaries/0107-react-component-and-icon-filenames.md)).
  - **Why:** a file's name should say what to import from it.
  - **Gate:** Rung 3 `capstone/role-layout-and-filename` (a file with one exported value is named after it) + Rung 6 -> Rung 3 + Rung 6
- **Rule (`issue-numbers-with-titles`):** In every message to the owner (reports, plans, questions, lists, pushes), an issue, PR, task, phase, step or decision number never stands alone: a short plain description comes first, the number in parentheses after it. Commit messages, PR bodies and `Closes #N` lines keep their own format.
  - **Why:** bare numbers mean nothing to the reader.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`name-the-project-and-its-role`):** The first mention of a part of the system in each message names its Nx project, its folder and one plain line on what it does, and says local run or live demo when it matters; never a bare "the host" or "the service".
  - **Why:** many parts share generic nouns, so a bare noun is ambiguous.
  - **Gate:** Rung 6 -> Rung 6

### Pillar 7. Strict, Erasable, Immutable TypeScript and Edge Parsing

Enforce `strict` and `erasableSyntaxOnly` TypeScript with zero `any`, type assertions other than `as const`, inline suppressions, or `enum` (findings that predate a rule live only in the ADR 0080 suppressions files); default interfaces and collections to `readonly`; and parse untrusted inputs once at trust boundaries into declared types (`unknown` restricted to unpublished boundaries).

- **Rule (`ast-based-code-edits`):** Never edit code (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`) with `sed`, `awk`, `perl -i` or string find/replace. Use, in order: the reporting tool's own fixer (`eslint --fix`, `knip --fix`, the formatter), a language-service refactor, structural search/replace, and the Edit tool only for new logic; plans say which tool makes each change.
  - **Why:** text edits on code break syntax and miss references a parser would find.
  - **Gate:** Rung 5 + Rung 6 -> Rung 5 + Rung 6
- **Rule (`declared-types-over-workarounds`):** Fix a type error by annotating with the API's real declared type (`LintConfig[]`, `Linter.RuleEntry`), not casts, `as const` tricks or literal workarounds; a type guard is fine where a value is genuinely `unknown`.
  - **Why:** workarounds silence the compiler instead of letting it check the value.
  - **Gate:** Rung 2 `tsc` + Rung 3 `@typescript-eslint/consistent-type-assertions` and `no-restricted-syntax` -> Rung 2 + Rung 3
- **Rule (`no-regex-code-parsing`):** Never identify or check code (TS, CSS, JSON, SQL) with regex or plain-text scans; use a parser or linter rule. A unit test never reads source files: it imports the code and tests what the code produces.
  - **Why:** text scans break on comments and formatting and test text instead of behavior.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`typescript-jsdoc-readability`):** Property JSDoc is needed only where the name and type do not explain the property. Member ordering is no longer a rule. Read-only constants are `UPPER_CASE`; interfaces and collections default to `readonly`; shared shapes compose through base interfaces or `Pick`/`Omit`, with no `I*` prefixes. Every `if`/`else`/`for`/`while` has braces; 3 or more exclusive branches use `switch`; prefer `async`/`await`. Break calls with more than 3 arguments, object literals with more than 2 to 3 properties, chains and ternaries across lines (flat mock-data rows that fit one screen may stay on one line).
  - **Why:** consistent, immutable, readable types without boilerplate comments or arbitrary sorting churn.
  - **Gate:** Rung 2 + Rung 3 `curly`, `capstone/upper-case-constants`, `capstone/interface-hygiene` + Rung 6 -> Rung 2 + Rung 3 + Rung 6
- **Rule (`unknown-only-at-unpublished-boundaries`):** `unknown` belongs only at trust boundaries with no published schema; at a published boundary (provider SDK, OpenAPI or MCP schema, our contract packages) use the published types and still check data at run time. Everywhere else name the type, build small base interfaces and derive with `extends`.
  - **Why:** `unknown` where a real type exists hides the contract from the compiler.
  - **Gate:** Rung 2 + Rung 6 -> Rung 3 + Rung 6

### Pillar 8. Proven Behavior and Substitute Contract Fidelity (LSP, Testing)

Every new behavior and bug fix ships with unskipped tests at the right level asserting our own behavior (never vendor internals), deriving expected values from the source of truth, testing domain-agnostic code on seeded generated data, and holding every registered option to a shared behavioral contract.

- **Rule (`agnostic-tests-generated-data`):** Tests of an abstract or domain-agnostic layer use generated metadata (random keys, every column type, constraint and rule kind, any number of fields), never real-world fixtures such as `expenses`; expected values derive from the generated input. Concrete data belongs only in tests of the concrete layer and of the composition module that binds it.
  - **Why:** a concrete fixture lets coupling hide, because the test passes only for the one domain it names.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`ci-only-before-merge`):** Start a GitHub CI run (`milestone verify`) only on the commit planned for merge. Minor review findings that do not affect production code become Backlog issues instead of another fix-and-verify loop.
  - **Why:** CI runs per review round burn runner minutes on nits.
  - **Gate:** Rung 7 -> Rung 7
- **Rule (`derive-expected-from-source`):** A test computes its expected value from the source of truth (declared inputs, public exports, the package's own records) and asserts the relationship. Literals stay only for generic fixtures and published contracts; never build the expectation by calling the code under test, and never read source files to get it.
  - **Why:** pinned lists restate configuration and break when correct code changes.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`nx-local-verify-env-flags`):** Run local Nx verification through `pnpm nx:local` (or `pnpm nx:ci`, which adds `CI=true`) with `--skip-nx-cache --output-style=stream`; log the output to a scratch file and read it in full.
  - **Why:** without the wrapper's flags, local runs hit Nx's SQLite errors and TUI output, and inline variables break prefix-based auto-approval.
  - **Gate:** Rung 5 + Rung 6 -> Rung 5 + Rung 6
- **Rule (`run-ci-steps-locally-first`):** Before any GitHub Actions run, read `.github/workflows/ci.yml` and run every locally runnable step the way CI does (`CI=true` via `pnpm nx:ci`, plus `knip`, `gitleaks`, coverage and, after asking, e2e and `lhci`); report any step that cannot run locally and why.
  - **Why:** failures found on paid runners cost minutes that a local run would have saved.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`test-our-behavior-only`):** Tests assert our own behavior and intent, never vendor internals (plugin names, internal layouts, exact warning text, timing quirks) or incidental output, unless that exact text is our contract.
  - **Why:** tests of vendor internals break on vendor changes and prove nothing about our features.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`tests-change-with-code`):** A change updates every test covering the behavior it changes in the same commit, in any project, including e2e specs that select by changed text, labels or roles; plans list those tests, found by searching the specs for the old text.
  - **Why:** string selectors are invisible to typecheck, so stale tests fail only later.
  - **Gate:** Rung 6 -> Rung 6

### Pillar 9. System Invariants by Construction (Security, Secrets, Auditability, A11y)

Enforce platform guarantees structurally rather than by prompt or review hope: treat model and reviewer outputs as untrusted data, execute writes only via published actions and units of work under RLS with trace-linked append-only change records (no hard deletes), record every request outcome and AI interaction (each attempt, tool call, and raw reply; failures at least in logs) under its W3C trace id, send repository content only to the services Constitution Principle V lists, read secrets only through injected `SecretSource` (`*_SECRET`), and meet WCAG 2.2 AA with token-only styles.

- **Rule (`a11y-precedence`):** Every UI change meets WCAG 2.2 AA; when a design source conflicts, accessibility wins and the design value changes. Compute contrast (text 4.5:1, UI and focus 3:1), check focus visibility, 24x24 CSS px targets and non-colour cues; never eyeball.
  - **Why:** design sources regularly fail contrast and target-size criteria.
  - **Gate:** Rung 3 `jsx-a11y` + Rung 4 `a11y-css.unit.ts` / `checkA11y` -> Rung 3 + Rung 4
- **Rule (`audit-everything`):** Everything the system does is auditable: successes in the database, failures and non-answers (failed, timed out or invalid model replies) at least in logs, linked by ids so a full trail can be extracted. Never plan "don't store X" for an outcome; say where each event is recorded and which id links it.
  - **Why:** an outcome that is not recorded cannot be audited.
  - **Gate:** Rung 4 + Rung 6 -> Rung 4 + Rung 6
- **Rule (`capture-all-failure-data`):** No model run of any kind (calibration, consult, critique, side review) starts until the tool records every attempt in full: the exact request, every byte of the reply (partial streams too), headers, timing, status, errors, usage and every rejected item with its quote and cited lines.
  - **Why:** contentions with other models cannot be settled from data that was never kept.
  - **Gate:** Rung 4 + Rung 6 -> Rung 4 + Rung 6
- **Rule (`i18n-replaceable-text`):** All user-facing wording written in the repository (UI labels, schema and shared-check refusals, service refusals) is replaceable text under scoped message keys, shown through `formatMessage({ id })` with `en-US` defaults beside the defining code; it crosses layers as a message descriptor, never as finished English (#239). Model-facing text and logs stay English in code.
  - **Why:** finished strings passed between layers cannot be localized.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`no-committed-passwords`):** No password is ever committed, including local or "non-secret" development ones. Local and test credentials are generated at run time (in memory) or read through the injected secret source; never a committed file and never a `*_FILE` setting ([ADR 0089](../adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).
  - **Why:** a committed credential becomes a pattern that gets copied into real environments.
  - **Gate:** Rung 4 `gitleaks` + Rung 5 -> Rung 4 + Rung 5
- **Rule (`no-data-destruction`):** Once live, stored data is never trimmed, truncated or hard-deleted; store values exactly as given and shorten only in the UI at display time. Before go-live, schema changes may drop data and migrations may be regenerated.
  - **Why:** trimmed or deleted data breaks the audit trail.
  - **Gate:** Rung 1 + Rung 6 -> Rung 1 + Rung 6
- **Rule (`record-created-at-by`):** Every row records an indexed creation timestamp and the actor that added it (user, or system process or role, with the migration as actor for reference rows); reads with no explicit sort return rows by creation time ascending with a unique tiebreaker.
  - **Why:** creation time and actor are the base of every audit question.
  - **Gate:** Rung 1 + Rung 4 `schema-sync` -> Rung 1 + Rung 4
- **Rule (`stylesheet-helper-over-css-strings`):** Author `useStyles(id, css)` sheets with the typed `styleSheet(...)` helper (`libs/design-system/src/functions/style-sheet.ts`), never raw CSS template literals.
  - **Why:** typed CSS objects are checked by the compiler; template strings are not.
  - **Gate:** Rung 4 `source-rules.unit.ts` -> Rung 4

### Pillar 10. Lowest-Rung Deterministic Gates and Evidence-Backed Adversarial BOM Review

Enforce every statically decidable rule at the lowest rung of the Enforcement Ladder (`tools-lint`, `tsc`, fitness functions, hooks), each rule stating its current and target rung; require an exact scannable BOM before approval; and settle judgment questions via blind-first 3-agent adversarial review backed by `path:line` verbatim proof and the four triage tests, never by vote count.

- **Rule (`agent-exchange-owner-only-on-conflict`):** Agents trade turns through watched exchange folders and never relay through the owner. The owner is pulled in (with one phone push) only for approvals, owner-only questions, unresolvable contentions (after proof and one rebuttal), design conflicts with rules or the spec, target failures, the turn cap, non-recoverable exceptions and 30 minutes of peer silence. After an exchange closes, agents start `wait-turn.sh <folder> <next> 0` before writing any approval request, and the next exchange is handed over with a `Status: moved` turn.
  - **Why:** relaying turns by hand is slow and puts the owner in the loop for nothing.
  - **Gate:** Rung 5 `gate-open.sh` -> Rung 5
- **Rule (`batch-decisions-minimize-rounds`):** Put every pending decision for a commit into one plan and one message (fix, kept notes, next step), never a series of questions; write files that belong in a commit before it, not after.
  - **Why:** each extra round costs the owner a trip from the phone.
  - **Gate:** Rung 5 `approval.sh` + Rung 6 -> Rung 5 + Rung 6
- **Rule (`commit-message-characters`):** Commit messages contain no backticks or double quotes; write code names as plain words or in single quotes.
  - **Why:** those characters break `git commit` runs.
  - **Gate:** Rung 5 + Rung 6 -> Rung 5 + Rung 6
- **Rule (`delegate-routine-commits`):** Approved routine commit and push steps (including hand-off commits) run in a fast lower-tier sub-agent given the exact paths, full message and push target; the main agent then checks the result with `git log` and `git status`.
  - **Why:** commits on the main high-effort model take minutes.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`dev-stack-stays-down`):** Once the owner says the local dev stack is down, treat it as down until they say otherwise, across sessions; running containers are not a sign it is up. If an e2e run then fails on a port in use, report it under `AGENTS.md` §0.2 instead of asking first.
  - **Why:** repeating a settled pre-condition question wastes a round.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`diagrams-in-plans`):** Plans for moderately complex logic, tooling or workflow include Mermaid diagrams of the flow, and every file path in a plan names its project folder.
  - **Why:** prose-only flows and bare `src/...` paths are hard to follow and ambiguous.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`docker-stop-breaks-session`):** Never plan a step where an agent runs commands while the container runtime is stopped or restarting; container-runtime-missing behavior is checked by the owner in a separate terminal, and unit tests use a sample error as fixture.
  - **Why:** stopping the container runtime can change the host's mounts and leave the agent session unable to resolve repository paths.
  - **Gate:** Rung 7 -> Rung 7
- **Rule (`document-model-contentions`):** Record every conflict with another model or reviewer at the point of contention with verbatim proof (URL and lines, code, run data), in the format of [owner-communication.md](owner-communication.md) (Contention records). For every PR review comment resolved `kept` (P2 or lower included), post a justification reply directly on its GitHub review thread in addition to `pr-findings`.
  - **Why:** disputes without proof cannot be settled, and an unanswered thread reads as ignored.
  - **Gate:** Rung 4 `critique-verify` / `pr-check` + Rung 6 -> Rung 4 + Rung 6
- **Rule (`fill-information-gaps`):** When information is missing, look it up yourself (docs, code, run records) before writing "unverified", deferring or asking; hand back to the owner only what you cannot access, naming what you tried. Paid or credentialed calls still need asking first.
  - **Why:** hand-waving gaps pushes work back onto the owner.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`fix-broken-tool-first`):** When a tool or MCP server the task depends on fails, stop the task, diagnose read-only and post a fix plan; never route around it with a fallback. Resume only after it works or the owner says to proceed without it.
  - **Why:** fallbacks hide broken tooling and produce lower-quality results.
  - **Gate:** Rung 6 + Rung 7 -> Rung 6 + Rung 7
- **Rule (`gemini-plans-claude-executes`):** Under [ADR 0108](../adrs/records/ai-assisted-workflow/0108-gemini-led-phase-plans-and-pre-pr-branch-review.md), Gemini owns Phase 0 and leads every phase plan as `01-gemini.md` in the 3-agent `reviews/phase-<N>-plan/` ring. After the owner approves, or consensus approval covers the plan ([ADR 0109](../adrs/records/ai-assisted-workflow/0109-consensus-auto-approval-and-handoff-disambiguation.md)), Gemini delegates the approved steps one at a time to Claude Code in the 2-agent `reviews/phase-<N>-execution/` folder; Claude Code does only the assigned step, reports its exact changes, and waits, with both sides writing `Status: agreed` unless something off-plan needs the owner. After `milestone finish`, Gemini opens the next phase's plan without an owner stop (continuous phase progression), and after the last phase Gemini, Claude Code and Grok CLI review `git diff <base>...HEAD` and the branch's `reviews/auto-approved-ledger.md` in `reviews/pre-pr-review/` before `milestone pr`. A delegation turn assigns a step; it never approves an edit.
  - **Why:** one agent directs the sequence while the other edits, so neither takes over the whole plan.
  - **Gate:** Rung 5 `gate-open.sh` -> Rung 5
- **Rule (`gemini-prompts-goals-not-constraints`):** A prompt for Gemini states where things stand, the goals and where to look; it adds no limits on what Gemini may do or produce unless the owner asked for them in that request, and points to `AGENTS.md` instead of restating its rules.
  - **Why:** unrequested limits stop the other agent doing work the task needs.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`git-remote-ssh`):** The repository's `origin` remote uses SSH. When a push is refused for auth or scope, first read `git config --show-origin --get-regexp '^(remote\.|url\.|credential)'` and the history of the setting before proposing any credential change; never switch the remote to HTTPS without the owner.
  - **Why:** guessing at credentials wastes rounds, and HTTPS tokens may lack the `workflow` scope.
  - **Gate:** Rung 5 + Rung 6 -> Rung 5 + Rung 6
- **Rule (`handoff-copies-drafts`):** A hand-off or any note for a new session copies every draft, list or design it refers to in full, never "see conversation"; search past session transcripts before calling anything lost.
  - **Why:** after a context reset the next session cannot see the conversation.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`never-trust-context-summary`):** After a context reset or compaction, the summary is only a pointer: re-read files and re-run read-only `git` / `gh` queries before citing any identifier, line, quote or issue.
  - **Why:** summaries misstate contents, and plans built on them contradict the code.
  - **Gate:** Rung 5 `session-start-handoff.sh` + Rung 6 -> Rung 5 + Rung 6
- **Rule (`no-filtered-test-output`):** Never pipe any command's output through `grep`, `tail`, `head` or `cut`; write it to a scratch log and read it in full, in parts if long.
  - **Why:** filtered output hides the real failure.
  - **Gate:** Rung 5 `no-piped-filters.sh` -> Rung 5
- **Rule (`no-raw-owner-language-in-files`):** Never copy the owner's curses or angry wording into any file (turn files, plans, hand-offs, issues, commits, PR text); record the decision or lesson in neutral words. "Verbatim" applies to technical proof, never to tone.
  - **Why:** files outlive the moment and are read by others.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`no-search-critique-runs`):** Never search or read `critique-runs/` folders (megabytes of one-line raw reviewer JSON); exclude them from searches (`-- ':!**/critique-runs/**'`), say so in every sub-agent prompt, and open one named run file only when the task is about that run.
  - **Why:** one search over those folders prints megabytes and stalls the session.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`own-code-fixes-via-gemini-exchange`):** Under `AGENTS.md` §0.2 (ADR 0111), when a check fails because of this branch's changes and the fix is inside the approved files, fix it and rerun, up to 3 attempts per check, with no peer or owner turn. Never pass by adding suppressions (except owner-approved ADR 0080 baselines), skipping or weakening tests, or changing rule settings. Stop only if the failure is pre-existing, needs a file outside the plan, or survives 3 attempts.
  - **Why:** stopping the owner or a peer for fixes to our own new code costs rounds without adding judgment.
  - **Gate:** Rung 5 `stop-verify.sh` + Rung 6 -> Rung 5 + Rung 6
- **Rule (`plan-synopsis-and-plain-names`):** Plans open with Terms and a plain, non-technical overview of each part (goals, competencies), repeated at the end; each item is a heading with a Purpose line, then steps, with real paths. The format is in [owner-communication.md](owner-communication.md) (Plans).
  - **Why:** plans full of task numbers and prefixes cannot be followed.
  - **Gate:** Rung 5 `approval.sh` + Rung 6 -> Rung 5 + Rung 6
- **Rule (`prompt-request-means-prompt-only`):** When the owner asks for a hand-off or a prompt for another agent, write only that (status, goals, links); work items in the same request are that agent's to plan, not yours to execute.
  - **Why:** executing the described work takes over the other agent's job.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`ranged-reads-small-outputs`):** Keep tool output small upstream: ranged reads for files over about 100 lines, one file per call, small `graphify` budgets with narrower queries, no repeat reads, and large documentation reads handed to a sub-agent.
  - **Why:** every result stays in context, so wide reads cost on every later turn.
  - **Gate:** Rung 5 `graphify-first.sh` + Rung 6 -> Rung 5 + Rung 6
- **Rule (`read-published-type-declarations-first`):** Before writing code, fixtures, mocks or fixes that use a third-party type, read its published `.d.ts` in full and cite the file and line; never guess field names, types or signatures.
  - **Why:** guessed types cost failed typecheck rounds.
  - **Gate:** Rung 2 + Rung 6 -> Rung 2 + Rung 6
- **Rule (`relayed-owner-decisions-are-final`):** An owner direction relayed in a turn file or hand-off settles that design question: review the plan against it and never send it back to the owner as options (at most a one-line note; ask once only if it is ambiguous or self-contradictory). File edits and commits still need an `approve <code>` record or consensus approval (ADR 0109).
  - **Why:** re-asking settled questions makes the owner repeat decisions.
  - **Gate:** Rung 5 `gate-open.sh` + Rung 6 -> Rung 5 + Rung 6
- **Rule (`stop-after-handoff-commit`):** After committing a hand-off (`/session-end-handoff`), end the turn and tell the owner to clear the context; never start the next unit in the same session, even with a queued approval.
  - **Why:** work after the hand-off makes the committed hand-off stale.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`stop-on-ambiguous-or-conflicting-prompt`):** When a prompt from any source is ambiguous or contradicts a rule, stop and ask the owner only when the choice is hard to undo, touches a protected path, or changes a public contract or the spec (ADR 0111). Otherwise take the safer reading, record the assumption in the report, and continue.
  - **Why:** stops should protect hard-to-undo or contract-changing decisions rather than stall low-risk work.
  - **Gate:** Rung 6 + Rung 7 -> Rung 6 + Rung 7
- **Rule (`subagents-for-large-files`):** Delegate reading or writing large files (big Markdown documents, Mermaid round trips, images) to sub-agents briefed with exact paths, questions rather than raw files to dump, the investigation order and the repository rules; they return only what the main session needs.
  - **Why:** large reads fill the main context and force early resets.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`sweep-docs-index-first`):** Before a plan or claim resting on a provider's behavior, read its docs index (`llms.txt`, OpenAPI, or the provider's MCP doc tools) in full, then every page on the request path and its cross-references, and list which pages were read; never raw HTML, never keyword-grep an index to pick pages.
  - **Why:** hand-picked pages miss the one that contradicts the plan.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`verify-subagent-claims`):** Check a sub-agent's factual claim at its source (the file and line, the CI job's steps, the issue) before relaying it to the owner or writing it into docs.
  - **Why:** an unchecked claim spreads into docs as fact.
  - **Gate:** Rung 6 -> Rung 6
- **Rule (`wait-for-expected-paste`):** When the hand-off says the owner will paste input first, a bare "go" means ask for that paste, not start the work.
  - **Why:** starting without the expected input works from stale information.
  - **Gate:** Rung 6 -> Rung 6

---

Shared repository terms are defined in the [glossary](../glossary.md), and AI-workflow terms in
[the AI-assisted workflow guide](README.md#terms).
