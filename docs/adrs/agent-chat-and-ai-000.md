# Agent Chat and AI Decisions

Decisions about the chat agent: how the model reaches data through MCP tools, how Forms, the component catalog and the
turn's event stream work, and how model output is bounded, tested and capped. It also holds the pluggable-by-injection
rule and how AI providers and models are selected.

---

## Current Decisions

| Thread | Current Effective Rule | Original | Amendments / Supersessions |
|---|---|---|---|
| Model tools through MCP | `platform-chat-app` is the agent host, and `platform-data-mcp-app` is a stateless MCP server with three fixed read-only tools (`describe_datasets`, `query_dataset`, `aggregate_dataset`), a read-only login and no write code. A user command is a published action the model can only name in its plan, and the agent loop never offers tools and an output format in one request. | [0041](records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md) | None |
| Forms and turn events | A presentation plan `Form` names a published action, not a dataset; its fields are the action's columns, and `POST /actions` runs only the published actions handed in at the composition point. Interactive Forms are not stored in `chat.turns`: a submit writes the domain row and a `chat.turn_events` row in one unit of work on the orchestrator login, and history returns each Form the user acted on as view-only. | [0069](records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md) | Amended by [0070](records/data-governance-and-audit/0070-unit-of-work-orchestrator.md); amended by [0074](records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md) |
| Chat catalog and message text | Every chat layer reads one catalog registry (`chatCatalog`) keyed by component name, no layer branches on a component name, and `apps/platform/chat/app/src/cli.ts` is the only chat-service module that imports a domain. User-facing text travels as message descriptors, and agnostic layers are tested on generated data, with expense data only in fin-data's own tests and in composition tests. | [0074](records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md) | None |
| Chat turn event stream | `POST /turns` answers with a server-sent event stream that carries `progress` events, a `: ping` heartbeat every 15 s, and exactly one final `answer` or `error` event written after the turn's transaction. A client that leaves aborts the turn, which is still recorded as `aborted`, and the page reads the stream with `fetch` and its own parser. | [0075](records/agent-chat-and-ai/0075-chat-turns-stream-as-server-sent-events.md) | None |
| One model client interface | `ServiceProviderClient` and its request, reply and error types are in `platform-shared-service-providers`, and `chat(...)` returns one non-streamed reply. The service providers that implement it (`BaseServiceProvider` subclasses) are in the same library and are chosen by `AI_PROVIDER` then `AI_MODEL`, not by a branched `MODEL_PROVIDER` setting. | [0076](records/agent-chat-and-ai/0076-one-model-client-with-ollama-and-bedrock-adapters.md) | Amended by [0081](records/agent-chat-and-ai/0081-pluggable-by-injection.md) (item 4's branched `MODEL_PROVIDER` setting gives way to an injected configuration object per model path (#272)); amended by [0088](records/agent-chat-and-ai/0088-ai-library-providers-and-models.md) (the adapters move into `platform-shared-ai-providers`, chosen by `AI_PROVIDER` then `AI_MODEL`); amended by [0107](records/agent-chat-and-ai/0107-single-service-providers-library-and-registry.md) (`ModelClient` becomes `ServiceProviderClient`, in the one `platform-shared-service-providers` library) |
| Model safety and evals | The data tools give the model only a result's shape (`resultShape`) in `content`, never a row value, and a turn's tool phase makes at most `AGENT_MAX_STEPS` model calls while its plan phase has `PLAN_ATTEMPTS` = 2. Each service has a red-team functional suite, and a versioned eval set (`EVAL_CASES`) replays committed recordings in the functional run. | [0078](records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md) | None |
| Pluggable by injection | Every part meant to be pluggable is an interface with injected implementations: each option exports one complete configuration object, the layer's composition module registers it, and generic code never names an option (no branch on a kind, name or setting, and no closed list of option names outside the composition module). AI integrations are selected by two keys, a provider and then a model that provider declares, and the keys carry no SDK or API version. | [0081](records/agent-chat-and-ai/0081-pluggable-by-injection.md) | Amended by [0088](records/agent-chat-and-ai/0088-ai-library-providers-and-models.md) (item 5: provider, then a model it declares; no versions in keys) |
| AI providers and models | `platform-shared-service-providers` holds one folder per provider (`src/providers/`) and one module per language model (`src/language-models/`). `platform-chat-app` picks the factory from `SERVICE_PROVIDER_FACTORIES` by `AI_PROVIDER`; the factory checks `AI_MODEL` against its provider's supported-models table and builds the `ServiceProvider`, which the app registers in `ServiceProviderRegistry`; it names no provider or model. `chat.agent_steps.provider` (the provider's `id`) and `model` (its `ServiceProviderClient.providerModelKey`) are non-empty text with no closed list. | [0088](records/agent-chat-and-ai/0088-ai-library-providers-and-models.md) | Amended by [0107](records/agent-chat-and-ai/0107-single-service-providers-library-and-registry.md) (the four AI projects become `platform-shared-service-providers`; `selectAi`, `createAi` and the `providers` registry become `SERVICE_PROVIDER_FACTORIES` and `ServiceProviderRegistry`) |
| Daily model-call cap | `POST /turns` counts the signed-in user's `chat.agent_steps` rows since midnight in the service's `TIME_ZONE`, whatever each call's outcome, and once the count has reached `MODEL_CALLS_PER_DAY` (200 by default, a live setting) it answers `429` with `daily_limit_reached` and writes no turn. The demo data `reset` runs every night at 04:00 America/New_York from an EventBridge Scheduler schedule in the demo stack, and it does not reset anyone's cap. | [0093](records/agent-chat-and-ai/0093-daily-model-call-cap.md) | Amended in place 2026-11-29 (a turn whose rows are refused still counts, and a prompt the database cannot store is refused first); amended in place 2026-11-30 (the reset also runs every night at 04:00 New York time, on a schedule in the demo stack) |

---

## Records in This Topic

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0041](records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md) | The model chooses operations as read-only MCP tools through an agent host | Accepted | 2026-10-30 |
| [0069](records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md) | Action-driven forms and append-only turn events | Accepted; amended by 0070 and 0074 | 2026-11-16 |
| [0074](records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md) | Chat's catalog registry, domain metadata handed in, message descriptors, and tests on generated data | Accepted | 2026-11-18 |
| [0075](records/agent-chat-and-ai/0075-chat-turns-stream-as-server-sent-events.md) | Chat turns stream as server-sent events: friendly progress, a heartbeat, and one final event | Accepted | 2026-11-13 |
| [0076](records/agent-chat-and-ai/0076-one-model-client-with-ollama-and-bedrock-adapters.md) | One model client interface, with an Ollama adapter and an Amazon Bedrock Converse adapter | Accepted; amended by 0081, 0088 and 0107 | 2026-11-13 |
| [0078](records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md) | Shape-only tool replies, bounded steps, a red-team suite per service, and a recorded eval set | Accepted | 2026-11-13 |
| [0081](records/agent-chat-and-ai/0081-pluggable-by-injection.md) | Pluggable by injection: interfaces with injected options, one composition module per layer, AI paths as provider, harness and model | Accepted; amended by 0088 | 2026-11-21 |
| [0088](records/agent-chat-and-ai/0088-ai-library-providers-and-models.md) | One AI library, provider adapters that declare their models, and provider-then-model selection | Accepted; amended by 0107 | 2026-11-23 |
| [0093](records/agent-chat-and-ai/0093-daily-model-call-cap.md) | A daily model-call cap per user, counted from the stored model calls | Accepted | 2026-11-26 |
| [0107](records/agent-chat-and-ai/0107-single-service-providers-library-and-registry.md) | One service-providers library, with a base service provider and a service provider registry | Accepted | 2026-12-16 |

---

## Terms

ADR-system terms are in the [ADR index](README.md#terms); shared repository terms are in the
[glossary](../glossary.md). Historical records' `## Terms` sections predate the current terminology rule
(`AGENTS.md` §5) and may point here or to `docs/glossary.md` for baseline terms that are no longer listed.
