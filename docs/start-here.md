# Start here

A three-minute tour of the capstone for a technical reviewer who is seeing it for the first time: what to open, in
what order, and what each page shows.

---

## Three minutes

| Step | Time | Open | What it shows |
|---|---|---|---|
| 1 | 30 seconds | [The system in 60 seconds](../README.md#the-system-in-60-seconds) | The five parts of the system, a few lines each |
| 2 | 60 seconds | One of [the three decisions](#the-three-decisions) | One design choice: the problem, what was chosen, what was rejected |
| 3 | 45 seconds | [System context](architecture/README.md#system-context-c4-level-1) | The system, its users and the outside services, in one diagram |
| 4 | 45 seconds | [Snapshot](README.md#snapshot) | What is built, in progress and planned, by competency |

---

## The three decisions

- [A bounded agent on read-only MCP tools](decisions/bounded-agent-and-mcp.md): how a model answers questions about
  a user's data without being trusted to write it or to format the answer freely.
- [Multi-tenant data with row-level security](decisions/multi-tenant-data-and-rls.md): how one tenant's and one
  user's rows are kept apart by the database itself, with every change traceable.
- [Run-time micro-frontends and a selectable design system](decisions/runtime-micro-frontends-and-design-system.md):
  how web apps are released one at a time and restyled without a rebuild.

The three side by side, and the way into every other decision record: [decisions](decisions/README.md).

---

## Engineering highlights

- **Releases without rebuilds.** Each web app is built once, published to an immutable versioned folder and made live
  by one registry entry; no other app is rebuilt, and a rollback is the previous entry
  ([Frontend](competencies.md#2-frontend)).
- **The model reads, the user writes.** The model chooses read-only data tools and a presentation plan; every figure
  in an answer comes from a tool result, and data changes only when the user submits a form
  ([AI systems](competencies.md#11-ai-systems)).
- **Isolation enforced by the database.** One PostgreSQL database per tenant, least-privilege logins and row-level
  security, so a query cannot return another user's rows ([Data](competencies.md#4-data),
  [Security](competencies.md#8-security)).
- **One trace from the browser to SQL.** Manual OpenTelemetry spans in the browser, the services, each model call and
  each SQL statement share one trace ID ([Observability](competencies.md#7-observability)).
- **Accessibility and tests as gates.** Components are built on React Aria, `jsx-a11y` lint rules run on all UI, and
  axe checks run in unit, functional and end-to-end tests ([Testing](competencies.md#10-testing)).
- **Replaceable parts by injection, tooling as projects.** A model provider, the secret source, a design-system
  option and a sign-in method are each an interface with injected implementations
  ([ADR 0081](adrs/records/agent-chat-and-ai/0081-pluggable-by-injection.md)); lint, build, test, design tokens and
  deploy are workspace projects with their own tests ([tooling](tooling/README.md)).

---

## Where next

| If you want | Read |
|---|---|
| How the parts fit together | [Architecture overview](architecture/README.md) |
| Every item, with why and its status | [Competency register](competencies.md) |
| To run it yourself | [Developer setup](walkthrough/developer-setup.md) |
| What v1 leaves out | [Limitations and roadmap](limitations-and-roadmap.md) |

---

Shared repository concepts and domain acronyms are defined in the [glossary](glossary.md).
