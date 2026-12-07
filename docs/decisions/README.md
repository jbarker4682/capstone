# Decisions

The three design choices that shape the capstone, each on one page, for architects and senior engineers. Every other
decision is one of the [decision records](../adrs/README.md).

---

## The three decisions

| Decision | The question it answers | Covers |
|---|---|---|
| [A bounded agent on read-only MCP tools](bounded-agent-and-mcp.md) | How can a model answer questions about a user's data without being trusted with it? | Read-only MCP tools, validated A2UI plans, writes driven by user actions, the daily model-call cap |
| [Multi-tenant data with row-level security](multi-tenant-data-and-rls.md) | How are one tenant's and one user's rows kept apart, with every change traceable? | A database per tenant, schema as code, row-level security, the unit-of-work orchestrator, the audit trail |
| [Run-time micro-frontends and a selectable design system](runtime-micro-frontends-and-design-system.md) | How can web apps be released one at a time and restyled without a rebuild? | Module Federation, the static registry, immutable releases, design-system options checked against WCAG 2.2 AA |

Each page has the same parts: the problem, the chosen architecture, the alternatives that were rejected, and links
to the decision records and the projects that implement it.

---

## Every other decision

The [decision records](../adrs/README.md) are grouped by topic. Each topic has an entry page that lists its records,
and each record states its context, the decision, its consequences and the alternatives considered.

---

Shared repository concepts and domain acronyms are defined in the [glossary](../glossary.md).
