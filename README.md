# Capstone

Capstone is a working reference platform for agentic, LLM-driven products: a micro-frontend web shell, a chat agent
bounded to read-only MCP tools and validated UI plans, a database per tenant with row-level security and an audit
trail, and delivery to AWS with CDK from a tested Nx monorepo. Every engineering decision is recorded, linked to the
code that implements it, and marked Built, In Progress or Planned.

> **Live demo shown on request.** Contact:
> [Joshua Barker on LinkedIn](https://www.linkedin.com/in/joshua-barker-789b165).

---

## The system in 60 seconds

- **A web shell that loads micro-frontends.** The React host page loads independently built and released apps at run
  time through Module Federation, with a design system chosen at run time and checked against WCAG 2.2 AA. A release
  changes one registry entry; a rollback points it at the previous version ([decision](docs/decisions/runtime-micro-frontends-and-design-system.md)).

- **A bounded chat agent.** The model chooses read-only data tools, served over MCP, and a presentation plan. Every
  figure in an answer comes from a tool result, and data is written only when the user submits a form ([decision](docs/decisions/bounded-agent-and-mcp.md)).

- **Data per tenant.** One PostgreSQL database per tenant, one schema per domain, least-privilege logins, row-level
  security that limits each user to their own rows, and an audit trail on every row ([decision](docs/decisions/multi-tenant-data-and-rls.md)).

- **AWS delivery from code.** CDK defines the demo environment: CloudFront and S3 for the web apps, the chat and data
  services on Lambda in a VPC, RDS PostgreSQL, Cognito sign-in. GitHub Actions deploys it through OIDC on every push
  to `main`, and OpenTelemetry spans share one trace ID from the browser to each model call and SQL statement
  ([architecture overview](docs/architecture/README.md)).

- **One TypeScript codebase.** Strict TypeScript across the React web apps, the Node.js services and the CDK stacks,
  tested with Vitest and Playwright ([technologies](docs/architecture/README.md#technologies)).

- **An AI-assisted workflow with guardrails.** Features are specified with Spec Kit and implemented by AI coding
  agents under an operating contract ([AGENTS.md](AGENTS.md)): every edit follows an approved plan, and other models
  review each plan and pull request ([workflow](docs/ai-workflow/README.md)).

---

## Where to go

| If you are | Start with | Then |
|---|---|---|
| A first-time technical reviewer | [Start here](docs/start-here.md), a three-minute tour | [The three decisions](docs/decisions/README.md) |
| An architect | [The three decisions](docs/decisions/README.md) | [Architecture overview](docs/architecture/README.md)<br/>[decision records](docs/adrs/README.md) |
| An executive or engineering leader | [Capstone at a glance](docs/README.md) | [Competency register](docs/competencies.md) |
| A developer | [Developer setup](docs/walkthrough/developer-setup.md) | [Tooling projects](docs/tooling/README.md)<br/>[testing strategy](docs/testing/strategy.md) |
| Asking what is left out | [Limitations and roadmap](docs/limitations-and-roadmap.md) | |

---

## Architecture

[View in Mermaid Chart](https://mermaid.ai/d/4b7c8476-85f8-431e-8f8e-3cbdcbd1d262)

```mermaid
flowchart LR
  subgraph Build["Build (per app)"]
    SRC[app source] -->|tools-build: build web| DIST["dist/{projectRoot}/<br/>main.js, remoteEntry.js,<br/>chunks/, mf-manifest.json"]
  end
  subgraph Deploy["Deploy (tools-deploy)"]
    DIST -->|publish| VER["#lt;cdn#gt;/#lt;app-id#gt;/#lt;version#gt;/<br/>(immutable)"]
    REG[registry/*.json] -->|release: validate| LIVE["#lt;cdn#gt;/registry.json"]
  end
  subgraph Browser
    PAGE["/capstone page"] --> HOST[host-app]
    HOST -->|1. fetch + validate| LIVE
    HOST -->|2. resolve URL to entry| ENTRY[registry entry]
    HOST -->|3. load mf-manifest.json + ./mount| VER
    HOST -->|4. mount / unmount| MFE[micro-frontend<br/>in its container]
    HOST -. shared singletons:<br/>React, React DOM, TanStack Router .-> MFE
  end
```

A web app is built once, published to an immutable versioned folder and made live by one registry entry. The host
maps the URL to an entry, loads it and mounts it; an app that fails is replaced by an error view while the rest of
the page keeps working. Behind the web front end sit the chat service, the MCP data service, the migration job and
one PostgreSQL database per tenant.

- **How the parts fit together:** the [architecture overview](docs/architecture/README.md) and its topic docs.

- **The deployable parts:** [the register's diagram](docs/competencies.md#architecture-overview-c4-container-level),
  kept current with every change.

- **Why it is built this way:** [the three decisions](docs/decisions/README.md) and the [decision records](docs/adrs/README.md).

---

## Run it locally

The [developer setup](docs/walkthrough/developer-setup.md) lists the prerequisites and takes you from a clone to a
running site: install, the checks, credentials, the local database and services. The checks need no secrets: the
tests generate theirs in memory.

---

## License

All rights reserved: the repository is published for viewing only; see [LICENSE](LICENSE) ([ADR 0024](docs/adrs/records/workspace-and-boundaries/0024-repository-license.md)).

The packages under `packages/` are the exception, under the MIT license ([ADR 0027](docs/adrs/records/workspace-and-boundaries/0027-package-standards-and-license.md)).

Shared repository concepts and domain acronyms are defined in the [glossary](docs/glossary.md).
