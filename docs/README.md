# Capstone at a glance

What is built, what is in progress and what is planned, by competency, with the link to follow for each.
For an executive reader the table is the whole story; a technical reader follows the links down.

---

## Snapshot

| Competency | In one line | Built | In progress | Planned | Dig deeper |
|---|---|---|---|---|---|
| [1. System design and architecture](competencies.md#1-system-design-and-architecture) | A database per tenant, an agent that reaches data only through MCP tools, micro-frontends loaded from a registry | 11 | 0 | 1 | [Decisions](decisions/README.md) · [Architecture](architecture/README.md) |
| [2. Frontend](competencies.md#2-frontend) | A host and its micro-frontends, an accessible design system chosen at run time, chat answers drawn from validated plans | 10 | 1 | 4 | [Decision](decisions/runtime-micro-frontends-and-design-system.md) · [Micro-frontends](architecture/micro-frontends.md) |
| [3. Backend and API](competencies.md#3-backend-and-api) | A chat API streamed as server-sent events, rate limits per caller, settings changed without a deploy | 7 | 0 | 2 | [Agent chat](architecture/agent-chat.md) |
| [4. Data](competencies.md#4-data) | A database per tenant, schema as code, row-level security, an audit trail on every row | 16 | 0 | 2 | [Decision](decisions/multi-tenant-data-and-rls.md) · [Audit standard](architecture/audit-standard.md) |
| [5. Cloud, CI and CD](competencies.md#5-cloud-ci-and-cd) | AWS CDK stacks, deploys from GitHub Actions through OIDC, one required `verify` status on every pull request | 13 | 0 | 2 | [Decision records](adrs/cloud-and-delivery-000.md) |
| [6. Reliability (SRE)](competencies.md#6-reliability-sre) | A health endpoint, a host that survives a failing app, flaky tasks retried and recorded, a smoke test after each deploy | 4 | 0 | 1 | [Failure containment](architecture/micro-frontends.md#failure-containment) |
| [7. Observability](competencies.md#7-observability) | OpenTelemetry spans for each hop, one trace ID on spans, log lines and the rows a request writes | 6 | 0 | 1 | [Decision records](adrs/observability-000.md) |
| [8. Security](competencies.md#8-security) | Secrets read by name and never from files, a signed context between services, isolation in the database, Cognito sign-in | 12 | 1 | 2 | [Secrets](architecture/secrets.md) · [Demo sign-in](architecture/demo-sign-in.md) |
| [9. Performance and cost](competencies.md#9-performance-and-cost) | A daily model-call cap per user, an AWS cost ceiling with an alarm, Lighthouse checks on every pull request | 6 | 0 | 2 | [ADR 0093](adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md) |
| [10. Testing](competencies.md#10-testing) | Real PostgreSQL in tests, end-to-end journeys through the deployed host, an AI eval set and red-team suites | 10 | 0 | 0 | [Testing strategy](testing/strategy.md) |
| [11. AI systems](competencies.md#11-ai-systems) | One AI library that picks a provider and a model, MCP data tools, every reply and tool call stored for audit | 8 | 0 | 3 | [Decision](decisions/bounded-agent-and-mcp.md) · [Agent chat](architecture/agent-chat.md) |
| [12. Leadership and process](competencies.md#12-leadership-and-process) | A spec-driven workflow in which AI agents plan, implement and review each other under an operating contract | 11 | 0 | 0 | [AI workflow](ai-workflow/README.md) |
| **Total** | | **114** | **2** | **20** | |

The counts are of items in the [competency register](competencies.md), which holds each item's status and, for an
item that is not built, its target.

---

## Where to go next

| If you want | Read |
|---|---|
| The three decisions that shape the system | [Decisions](decisions/README.md) |
| How the parts fit together | [Architecture overview](architecture/README.md) |
| Every item, with why and its status | [Competency register](competencies.md) |
| What v1 leaves out | [Limitations and roadmap](limitations-and-roadmap.md) |
| To run it yourself | [Developer setup](walkthrough/developer-setup.md) |

---

Shared repository concepts and domain acronyms are defined in the [glossary](glossary.md).
