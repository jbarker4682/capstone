# 0041. The model chooses operations as read-only MCP tools through an agent host

- Status: Accepted (2026-11-19: built in spec 012)
- Date: 2026-10-30
- Source: spec 011 amendment (#90); research R14, R15, R20

## Terms

- **MCP (Model Context Protocol), Streamable HTTP, agent loop, presentation plan, published action, user path, unit
  of work, orchestrator, signed internal context:** see the [glossary](../../../glossary.md).
- **Agent host:** the program that offers tools to a model, runs the calls the model asks for, and records each one.
- **SDK (software development kit):** a vendor's client library, here `@modelcontextprotocol/sdk`.
- **Stateless (MCP server):** the server keeps no session between requests; each `POST` stands alone.
- **Login:** a PostgreSQL role a service connects as; a read-only login can only read.
- **Result id:** the id of one tool result (`resultId`), which a presentation plan names to show that result.
- **`AGENT_MAX_STEPS`:** the most model calls the tool phase may make in one turn (default 6).
- **Spike:** a short experiment that answers one design question and is then thrown away.
- **HMAC:** a keyed hash that only a holder of the key can make; it signs the internal context.

## Context

Spec 011 first had the model return an answer plan naming one of four hard-coded operations, which the app ran.
The capstone shows the whole AI stack: the model should decide which operation to call, deterministic tested code
should do the work, and the middle layer should be standard (MCP). Model output stays untrusted (Principle V).

## Decision

- `platform-chat-app` is the agent host: it offers tools to the model, runs the calls, and records every attempt.
- `platform-data-mcp-app` is an MCP server (`@modelcontextprotocol/sdk` 1.32.1, `pnpm-workspace.yaml` 31; Streamable
  HTTP, stateless) serving three fixed read-only tools: `describe_datasets` returns the schema metadata, and
  `query_dataset` and `aggregate_dataset` take a generic `DatasetQuery` or `SummaryQuery` that is checked against that
  metadata (`apps/platform/data-mcp/app/src/data-tools.ts` 64-88). They read through the same domain library as the
  user path, with a read-only login. It has no write code and no write login.
- A user command, such as adding an expense, is a published action the model can only name in its plan. The user's
  submit of the Form runs it on the user path in `platform-chat-app`, in one unit of work on the orchestrator login
  (`apps/platform/chat/app/src/api/actions.ts` 91, 114; [ADR 0069](0069-action-driven-forms-and-turn-events.md),
  [ADR 0070](../data-governance-and-audit/0070-unit-of-work-orchestrator.md)). The model has no route to a write.
- The loop is two-phase: tools without an output format until the model stops calling tools (at most
  `AGENT_MAX_STEPS`), then a call with the presentation plan format and no tools, retried once if the plan is invalid
  ([ADR 0078](0078-shape-only-replies-red-team-and-eval-set.md)). Offering both at once made the model skip the tools
  and invent result ids (spike 2026-10-30).

## Consequences

- A new dataset adds no tools: `describe_datasets` lists it, and the two query tools read it by name. The model never
  writes SQL.
- One more service to run and test; owner and trace travel in HMAC-signed headers
  ([ADR 0077](../security-and-auth/0077-signed-internal-context-between-services.md)).

## Alternatives considered

- Fixed operations chosen by an answer plan (the first design): every new question type needs code.
- Model-written SQL: no safe way to bound it.
- Write tools offered to the model with confirmation: puts a write path beside the model's tools.
