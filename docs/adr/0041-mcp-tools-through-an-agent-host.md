# 0041. The model chooses operations as read-only MCP tools through an agent host

- Status: Proposed (accepted with spec 012)
- Date: 2026-10-30
- Source: spec 011 amendment (#90); research R14, R15, R20

## Context

Spec 011 first had the model return an answer plan naming one of four hard-coded operations, which the app ran.
The capstone shows the whole AI stack: the model should decide which operation to call, deterministic tested code
should do the work, and the middle layer should be standard (MCP). Model output stays untrusted (Principle V).

## Decision

- `platform-chat-app` is the agent host: it offers tools to the model, runs the calls, and records every attempt.
- `platform-data-mcp-app` is an MCP server (SDK v2, Streamable HTTP, stateless) serving read-only tools generated
  from the schema metadata (`describe_datasets`, `query_dataset`, `aggregate_dataset`), through the same domain
  library as the user path, with a read-only login. It has no write code and no write login.
- User commands (add expense) run on the user path in `platform-chat-app` with a writer login; the model has no route
  to a write.
- The loop is two-phase: tools without an output format until the model stops calling tools (at most
  `AGENT_MAX_STEPS`), then one call with the presentation plan format and no tools (offering both at once made the
  model skip the tools and invent result ids, spike 2026-10-30).

## Consequences

- Adding a dataset adds tools with no new code; the model never writes SQL.
- One more service to run and test; owner and trace travel as headers, later a signed token.

## Alternatives considered

- Fixed operations chosen by an answer plan (the first design): every new question type needs code.
- Model-written SQL: no safe way to bound it.
- Write tools offered to the model with confirmation: puts a write path beside the model's tools.
