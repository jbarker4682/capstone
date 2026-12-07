# 0081. Pluggable by injection: interfaces with injected options, one composition module per layer, AI paths as provider, harness and model

- Status: Accepted; item 5 amended by [0088](0088-ai-library-providers-and-models.md) (provider, then a model it
  declares; no versions in keys)
- Date: 2026-11-21
- Source: issue #275 (the owner's rule, 2026-11-21), found in #272; plan
  `.agents/plans/issue-275-pluggable-by-injection/rule-in-contract-and-constitution.md` (approved 2026-11-21);
  amends [ADR 0076](0076-one-model-client-with-ollama-and-bedrock-adapters.md) item 4

## Terms

- **Strategy pattern, injection, option, composition module, option registry, selection key, core plumbing,
  harness, injection rule:** see the [glossary](../../../glossary.md) (Workspace and workflow).
- **Composition point:** a service's composition module ([glossary](../../../glossary.md), Platform services;
  [ADR 0074](0074-chat-catalog-registry-and-message-descriptors.md)).
- **Adapter, port:** see the [glossary](../../../glossary.md).
- **Four triage tests:** concrete failure, normal path, uncaught, expensive later
  ([owner-communication.md](../../../ai-workflow/owner-communication.md), Finding triage rule).
- **SDK (software development kit):** a vendor's own client package for its API.
- **Raw HTTP:** calling an API with plain `fetch`, so every request and reply byte can be recorded.
- **`erasableSyntaxOnly`:** the TypeScript setting that allows only syntax Node can strip, so no `enum`.
- **Constitution Check:** the section of a Spec Kit plan that checks it against `.specify/memory/constitution.md`.

## Context

In #272, adding the Claude API as a model provider, the chat service chose its provider with
`if (provider === …)` branches and kept closed lists of provider names in a type, a `z.enum` and a database check.
The same shape is already on `main`, as ADR 0076 item 4 recorded it ("The provider is a setting"):

- `apps/platform/chat/app/src/model.ts` 18: `if (settings.provider === 'bedrock')` builds one client or the other;
- `apps/platform/chat/app/src/config.ts` 120-127 (`ModelProvider`, `MODEL_PROVIDERS`) and 301 (`modelOf` branches on
  the provider);
- `libs/platform/shared/chat-data/src/operations/turn-bundle.ts` 30 (`z.enum(['ollama', 'bedrock', 'fake'])`) and
  `src/schema/agent-steps.ts` 20 (a `oneOf` rule, so a database check).

Each new provider therefore edits generic start-up code and adds a migration. Two places already followed the
pattern this record makes the rule: the swappable fuzzy matcher ([ADR 0049](../data-platform-and-schema/0049-swappable-fuzzy-matcher.md)) and
the chat service's composition point, which hands domains to generic code that names none
([ADR 0074](0074-chat-catalog-registry-and-message-descriptors.md)). The owner made injection the first design rule
for the whole system, product and tooling.

## Decision

1. **The first rule.** Pluggable by injection is the first rule for every design, plan and change, of the product
   and of the tooling (`AGENTS.md` 0.0, constitution Principle VII, 2.8.0). It takes precedence over existing designs
   and code that do not follow it. Every Constitution Check checks it first.
2. **Interfaces with injected options.** Every part meant to be pluggable is an interface with injected
   implementations (strategy pattern), in every layer: for example the renderers a table picks from its column
   metadata, the catalog of components a model may choose from, a selectable model provider or agent harness, a
   request-signing method. Generic code depends only on the interface.
3. **Each option owns its logic.** Data shapes and conversions, API calls, process rules (such as thinking off), the
   settings it reads and its secrets live in the option's own feature folder or project, chosen by its size, scale
   and expected churn. It exports one complete configuration object.
4. **One composition module per layer.** It registers the options in its option registry; the calling process
   receives one, selected by a selection key whose allowed values are the registry's keys. The key's type is derived
   from the registry (`keyof` the registry object), never a TypeScript `enum` (`erasableSyntaxOnly`) and never a list
   written out a second time.
5. **AI paths: service provider -> harness -> model, one key per full path** (amended by
   [0088](0088-ai-library-providers-and-models.md): a provider, then a model that provider declares). For example Claude via Claude Code,
   Gemini via Ollama, Grok via Bedrock. A level carries its version (a version folder and a version in the key) where
   its API changes often or breakingly, and stays unversioned while stable. One key names the whole path, for example
   `anthropic/messages-api@2026-10-21/claude-haiku-5-5`, so the registry lists exactly the tested paths; separate
   settings per level could combine into a path no one tested.
6. **Only core plumbing is concrete:** a layer's fixed mechanics with one implementation by design (the HTTP server
   loop, the settings reader, the database pool).
7. **Generic code never names an option.** No `if`/`else`, `switch` or ternary on a kind, name or setting to pick
   behavior, and no closed list or union of option names (types, schema enums, database checks) outside the
   composition module.
8. **Conversion inside one option is allowed.** A `switch` over the variants of a fixed contract the option converts
   (for example `ChatMessage` roles to a vendor's wire blocks) is data conversion, not a choice of implementation:
   the contract's variants are not options anyone plugs in, and the compiler checks every variant is handled.
9. **Tooling keeps its own tree.** `tools/review`'s seats follow the same provider -> harness -> model shape inside
   `tools/review`, since a tool may not import a library and the tool and the chat service reach different harnesses
   (review APIs and the Claude Code CLI; the Messages API, Bedrock and Ollama). The tool keeps raw HTTP, because its
   records keep every request and raw reply byte for byte ([ADR 0053](../ai-assisted-workflow/0053-consult-and-critique-seats-follow-provider-docs.md));
   runtime adapters use the vendor's SDK where one is chosen (#272).
10. **Violations are reported, never fixed silently.** A violation found in existing code (while reading, planning
    or reviewing) is reported to the owner at once with `file:line`, what it picks and the four triage tests; the
    owner decides: fix now (folded into the current work) or a Backlog issue.

## Consequences

- Each new option is a new folder or project and one registry entry; generic code and stored data shapes do not
  change. More files per option, and one place to wire them.
- Generic code is tested on generated options, never on real ones (as ADR 0074 already requires for domains).
- Violations found so far:
  - the chat service's model choice and chat-data's provider lists (Context above): all four triage tests hold, so
    #272 rewrites them (path keys, each path owning its settings, the key stored as free text);
  - data service request signing (`apps/platform/chat/app/src/cli.ts` 151-152, `config.ts` 109-110): #276, Backlog;
  - `tools/review` branches on the API kind (`src/reviewers.ts` 30, 131, 274, 279) and the key header (18;
    `src/ask-reviewer.ts` 133): internal to the tool, so a Backlog issue.
- Spec 014's critique recorded constitution 2.7.0; once `main` is merged into `014-demo-login`, `critique-verify`
  refuses its next phase until the owner starts a new `/review-critique` round, which also checks 014 against this
  rule.
- The change-risk register (#277) records each versioned level's vendor policy.

## Alternatives considered

- **Keep branching settings (ADR 0076 item 4):** every new option edits generic code, and a stored name list needs a
  migration.
- **Separate settings per level (provider, harness, version, model):** fewer keys, but untested combinations are
  only caught at run time.
- **One shared package for the tool and the runtime adapters:** would put tooling in a runtime package and carry
  code each side never uses.
- **Vendor SDKs in `tools/review`:** they hide the raw request and reply bytes the review records keep.
- **A TypeScript `enum` for the keys:** not allowed under `erasableSyntaxOnly`, and a second list to keep in step.
- **Forbid conversion `switch`es too (one handler per message role in a map):** more code, and the compiler's check
  that no role is missed is lost.
