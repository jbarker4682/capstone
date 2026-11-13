---
audience: executive, reviewer
competencies: all
---

# Competency register

What the capstone demonstrates, where, and how far along it is. Each row names the project(s) that own it and
the architecture element it sits in (the containers in the overview diagram below). A project README lists its own
rows under "Competencies", split into Implemented and Planned, and links back here.

Status: **Built** (merged on `main`) · **12-1** (must be live in the demo by 2026-12-01) · **Later** (documented in
known limitations and roadmap, built after 12-1).

How these map to the signals Staff and Principal roles screen for: [industry-alignment.md](industry-alignment.md).

## Terms
- **C4 container level**: an architecture diagram style where each box is something deployed or run.
- **Walking skeleton**: the thinnest version of the whole system, deployed end to end early; features fill in after.
- **AWS**: Amazon's cloud. **S3**: its file storage. **CloudFront**: its CDN (servers worldwide that cache and serve
  files close to the user). **Lambda**: runs our code per request with no server to manage. **RDS**: AWS-managed
  PostgreSQL. **Cognito**: AWS's managed login. **Bedrock**: AWS's hosted AI models behind one API. **X-Ray /
  CloudWatch**: AWS's trace viewer / logs, metrics and alarms. **IAM**: AWS permissions. **AWS Budgets alarm**: an
  email when spending passes a set amount.
- **CDK** (AWS Cloud Development Kit): the cloud setup written in TypeScript and applied through CloudFormation
  (infrastructure as code). **OIDC**: GitHub Actions gets short-lived AWS credentials per run, so no key is stored.
- **OpenTelemetry (OTel)**: the open standard for traces (one request's path), spans (its steps) and their trace ID.
- **Core Web Vitals**: Google's page-experience measures (LCP load, INP responsiveness, CLS layout shift); field data
  from real browsers, lab data from Lighthouse.
- **Nx Cloud**: Nx's hosted remote cache (build and test results shared between machines).
- **Micro-frontends, module federation**: separately built and deployed web apps loaded into one host at runtime.
- **RLS** (row-level security): PostgreSQL rules limiting each user to their own rows.
- **MCP** (Model Context Protocol): the standard way a model calls tools. **A2UI**: the format in which the model
  describes UI for our page to render. **SSE**: the server streams a reply in pieces over one response.
- **SBOM** (software bill of materials): the list of every library an app ships, with versions and licenses.
- **Eval set**: questions with known answers, scored on every change. **Red-team suite**: automated attack prompts.
- **ADR**: architecture decision record, in `docs/adr/`.

## Architecture overview (C4 container level, draft)

Solid = built and, inside AWS, proven live (T030 and the first deploy runs, 2026-11-13); dashed = planned for 12-1. Each box drills down to
its project README; the AWS decisions are ADRs [0062](adr/0062-aws-demo-hosting.md) to
[0065](adr/0065-github-actions-ci-and-cd.md).

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/d2928fec-6b0d-4bee-9b7a-344057a18eb1/version/v0.1/edit)

```mermaid
flowchart LR
  user([Demo user, browser])
  subgraph web[Web front end]
    host[host-app<br/>shell, routing, registry]
    chatui[chat-app remote<br/>chat-page]
    ds[design-system]
  end
  subgraph aws[AWS us-east-1, defined in CDK by tools-infra]
    cdn[(CloudFront + S3 via OAC<br/>web bundles, registry.json)]
    cognito[Cognito<br/>demo users]
    ssm[(SSM Parameter Store<br/>database passwords)]
    oidcrole[GitHub OIDC deploy role<br/>stack policy, termination protection]
    chatapi[platform-chat-app on Lambda<br/>behind OAC: health, trace relay;<br/>later chat API, agent host, MCP tools]
    subgraph vpc[VPC, IPv6 egress only]
      migrate[platform-db-migrate-app<br/>on Lambda: install, migrate, seed]
      pg[(RDS PostgreSQL 17<br/>iam, fin, sys schemas<br/>roles + RLS)]
    end
    bedrock[Amazon Bedrock<br/>hosted model]
    xray[X-Ray and CloudWatch<br/>Transaction Search, logs]
  end
  ollama[Ollama<br/>local runs and e2e]
  audit[platform-audit-app<br/>audit export]
  subgraph delivery[Delivery]
    ci[GitHub Actions<br/>ci.yml verify; deploy.yml via OIDC]
    tools[tools/*<br/>build, lint, test, schema, deploy, infra]
  end
  devflow[AI dev workflow<br/>Spec Kit, critique, consult, Greptile]

  user --> cdn
  cdn --> host
  host --> chatui
  chatui --> ds
  host -.-> cognito
  chatui -->|same-origin /api/chat via CloudFront| chatapi
  chatapi -.-> bedrock
  chatapi -.-> ollama
  chatapi -.-> pg
  chatapi --> xray
  migrate -->|IPv6| ssm
  migrate --> pg
  migrate -->|logs, active tracing| xray
  audit --> pg
  ci --> tools
  ci -->|deploy.yml through OIDC| oidcrole
  oidcrole -->|CDK deploy, release| cdn
  devflow --> ci
```

## 1. System design and architecture

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Micro-frontends with module federation, one contract | Built | host-app, federation-core, tools-build | Web | ADR 0015, 0017 |
| Immutable releases behind a registry pointer | Built | tools-deploy, host-app | CDN + registry | ADR 0018 |
| Database per tenant, one schema per domain, dependencies point to iam | Built | platform-shared-iam-data, platform-shared-fin-data | Tenant database | ADR 0036, 0037 |
| Enforced module boundaries and layers | Built | tools-lint, tools-workspace-generators | All | ADR 0025, 0026 |
| Decisions recorded as ADRs | Built | docs/adr | All | 66 ADRs (0001-0066) |
| Third-party frameworks behind one entry-point library each; tooling only through tools projects | Built | platform-shared-tracing, tools-observability | All | spec 013 phase 2 plan (04-claude.md) |
| Agent host with MCP tools over deterministic operations | 12-1 | platform-chat-app, platform-shared-fin-data | Platform | ADR 0041, spec 012 |
| Single architecture overview, drilling down per project | 12-1 | docs/architecture | All | this file, #111 |

## 2. Frontend

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| React host with TanStack Router, failure and loading states | Built | host-app | Web | ADR 0019, spec 007 |
| Design system with tokens (Terrazzo) | Built | design-system, tools-design-tokens | Web | ADR 0016 |
| Accessibility, WCAG 2.2 AA checked in tests (axe) | Built | design-system, tools-test-e2e | Web | ADR 0010 |
| Generic results rendering (presentational table) | Built | design-system, chat-page | Web | ADR 0042 |
| A2UI messages rendered in chat, streamed over SSE | 12-1 | chat-page, runtime-agnostic-chat-contracts | Web | spec 012 |
| Storybook | Later | design-system | Web | #11 |
| Content Security Policy | Later | host-app | Web | #115 stretch |

## 3. Backend and API

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Node HTTP service with health check and typed config | Built | platform-chat-app | Platform | README |
| Shared validated contracts (zod) across browser and server | Built | runtime-agnostic-chat-contracts, runtime-agnostic-shared-data-contracts | Platform, Web | spec 011 |
| Chat API with SSE streaming | 12-1 | platform-chat-app | Platform | spec 012 |
| Rate limiting (token bucket on the trace relay) | Built | platform-chat-app | Platform | spec 013 |
| Rate limiting for the chat routes | 12-1 | platform-chat-app | Platform | spec 012 |
| Idempotency keys, OpenAPI from zod | Later | platform-chat-app | Platform | #115 stretch |
| Request lifecycle | Later | platform-chat-app | Platform | #96 |

## 4. Data

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Schema as code, generated and fingerprinted migrations | Built | tools-schema, *-data libraries | Tenant database | ADR 0035, 0046, 0055 |
| Roles and row-level security per user | Built | platform-shared-iam-data, platform-shared-postgres | Tenant database | ADR 0038 |
| Audit trail, identity history, records updated in place | Built | platform-shared-iam-data, platform-audit-app | Tenant database | ADR 0034, 0039, 0056 |
| Migration job with run history | Built | platform-db-migrate-app | Platform | ADR 0040, 0057 |
| Metadata-driven reads and summaries (any column) | Built | platform-shared-fin-data | Tenant database | ADR 0048 |
| Swappable fuzzy matcher (pg_trgm) | Built | platform-shared-fin-data | Tenant database | ADR 0049 |
| PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS | Built | platform-db-migrate-app | Tenant database | spec 013 T030 (install and seed through the migration Lambda) |
| Repeatable demo seed and reset, soft-deleting only | Built | platform-db-migrate-app | Tenant database | spec 013 FR-015 |
| Tenant bootstrap and install without a superuser (the RDS master user); TLS settings from the URL | Built | platform-shared-postgres, platform-db-migrate-app | Tenant database | spec 013 FR-014 |
| Backup and restore, pooler, upgrade migrations after go-live | Later | | Tenant database | #92, #120, #121 |
| Retrieval over user text (pgvector) | Later | | Tenant database | #113 |

## 5. Cloud, CI and CD

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Nx monorepo on pnpm, no plugins, tools as projects | Built | tools/* | Delivery | ADR 0002-0005 |
| Only apps are built; outputs in one place | Built | tools-build | Delivery | ADR 0011, 0013, 0014 |
| PR gate: affected lint, typecheck, unit, functional, e2e and Lighthouse, started by hand, reported as a required `verify` commit status | Built | tools-infra, GitHub Actions | Delivery | spec 013 Phases 3-4 (#167, #173), proving run 43370705839 passed; required by the `Require CI on main` ruleset since spec 013's merge (ADR 0065) |
| Remote build cache in CI (Nx Cloud) | Built | nx.json | Delivery | ADR 0023, 0065: `ci.yml` reads it (read-only token), `deploy.yml` writes it; deploy run 43477875504 got 3 of 7 tasks from the remote cache |
| Publish web host and remotes to CloudFront + S3, same-origin API routing | Built | tools-deploy, host-app, chat-app | CDN + registry | ADR 0062; spec 013 Phases 4-5, T030 (versions A and B live) |
| Infrastructure as code: AWS CDK stacks in TypeScript, checked by synthesized-template assertions, synth with no AWS access | Built | tools-infra | Delivery | ADR 0062, 0064; spec 013 Phase 4, deployed in T030 |
| Deploy the CDK stacks from GitHub Actions through OIDC | Built | tools-infra, GitHub Actions | Delivery | ADR 0064, 0065; `deploy.yml` runs on every push to `main`: runs 43466627004 (attempt 3) and 43477875504 passed, smoke test included; the automatic restore has not had to run |
| CI base from the branch's last passing run, else the merge base with main | Built | tools-infra, GitHub Actions | Delivery | ADR 0065; spec 013 Phase 4 |
| Deploy the chat API on Lambda and the migration job to one AWS demo environment | Built | platform-chat-app, platform-db-migrate-app | Platform | ADR 0062; spec 013 T030 |
| Rollback by moving the registry pointer | Built | tools-deploy | CDN + registry | ADR 0018, spec 013 T030 (live in 1.19 s) |
| CalVer app releases | Later | | Delivery | #18 comment |
| Installer, tenant-by-tenant rollout, secret rotation | Later | | Platform | #92 |

## 6. Reliability (SRE)

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Health endpoint; host survives failing remotes | Built | platform-chat-app, host-app | Platform, Web | spec 007 |
| Retries and reports in CI | Built | tools-test-common | Delivery | isCI() |
| A flaky task retried once on CI and recorded (annotation, job summary, `verify` text, Vitest flaky list, browser traces) | Built | tools-infra, tools-test-isolated | Delivery | ADR 0065; spec 013 Phase 4, plan.md Complexity Tracking |
| Post-deploy smoke test against the live environment | Built | host-e2e | Delivery | spec 013 Phase 5 (`host-e2e:smoke`, 5/5 live) |
| SLOs, runbooks, load and failure tests | Later | | All | #112 |

## 7. Observability

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Structured logging linked to identity | Built | platform-shared-logging | Platform | ADR 0039 |
| Audit export | Built | platform-audit-app | Platform | spec 011 |
| Manual OpenTelemetry spans (HTTP server, SQL, model) and a SigV4-signed OTLP exporter for X-Ray, no collector | Built | platform-shared-tracing, platform-shared-telemetry, platform-shared-postgres, ollama-lib, platform-chat-app, platform-db-migrate-app | Platform | ADR 0063; spec 013 FR-017 |
| Browser spans relayed through the same-origin chat service (`POST /traces`) | Built | platform-chat-app, platform-shared-telemetry | Platform | ADR 0063; spec 013 contracts 4.3 |
| OpenTelemetry traces from browser to chat API to model and SQL, in X-Ray/CloudWatch | 12-1 | platform-chat-app, chat-page, platform-shared-telemetry | All | ADR 0063; spec 013 T030: health and browser spans in Transaction Search; model and SQL spans with spec 012 |
| Trace ID on every log line | Built | platform-shared-logging, platform-shared-tracing | Platform | spec 013 FR-016 |
| SLOs, dashboards, collector, sampling | Later | | All | #50, #112 |

## 8. Security

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Secrets injected as files, never committed | Built | platform-shared-postgres, apps | Platform | ADR 0043 |
| SSM SecureStrings materialized as password files at cold start | Built | platform-shared-postgres | Platform | ADR 0062; spec 013 FR-013 |
| Tenant and user isolation in the database | Built | platform-shared-iam-data | Tenant database | ADR 0038 |
| Secret scanning before commit (gitleaks, staged changes) with an allowlist for content digests | Built | .githooks, tools-infra | Delivery | spec 013 Phase 1 and 3 |
| Secret scanning in CI (the branch's commits); push protection | 12-1 | GitHub Actions | Delivery | #18 comment, spec 013 Phase 3 |
| Least-privilege CI token, pinned actions (asserted by tests) | Built | tools-infra, GitHub Actions | Delivery | ADR 0064, 0065; spec 013 Phase 3; in use since deploy run 43466627004 |
| Login as a predefined demo user (Amazon Cognito) | 12-1 | platform-shared-iam-data, platform-chat-app, host-app | Platform, Web | #93 reduced, #122 |
| Signed internal context; prompt-injection threat model | 12-1 | platform-chat-app | Platform | spec 012 |
| SBOM (software bill of materials) published with each build | Built | GitHub Actions | Delivery | ADR 0065: `deploy.yml` writes a CycloneDX SBOM and uploads it with each run's reports (run 43477875504); attested once the repository is public |
| Dependency vulnerability handling (Dependabot alerts) | 12-1 | | Delivery | #31 |
| Permissions and sharing; SCRAM verifier; CSP | Later | | Platform | #94, #146 |

## 9. Performance and cost

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Shared dependencies through federation; JavaScript-only output | Built | tools-build | Web | ADR 0014, 0017 |
| Task caching (Nx) | Built | nx.json | Delivery | ADR 0012, 0023 |
| Model cost cap for the public demo | 12-1 | platform-chat-app | Platform | spec 012 or 013 |
| AWS cost ceiling (about $20 a month) with a Budgets alarm | Built | tools-infra (`verify-guardrails`) | Delivery | spec 013 T030: $20 monthly budget and $5 anomaly alert checked by `verify-guardrails` |
| Lighthouse CI lab gate (accessibility 1.0, layout shift) on the host and chat pages | Built | host-e2e, tools-test-e2e | Web, Delivery | spec 013 Phase 3 |
| Core Web Vitals: field data through OTel, lab data from Lighthouse CI in the PR gate | 12-1 | host-app, chat-page, GitHub Actions | Web, Delivery | spec 013, spec 012 |
| Table paging and virtualization | Later | design-system | Web | #97 |

## 10. Testing

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Test tools by execution model (unit, functional, e2e) | Built | tools-test-* | Delivery | ADR 0009, 0029 |
| Real PostgreSQL in tests (Testcontainers) | Built | tools-test-isolated, tools-test-e2e | Delivery | ADR 0033 |
| Logging and tracing test tools (span capture, log lines) and an RDS-like admin, all in tools projects | Built | tools-observability, tools-test-isolated | Delivery | spec 013 |
| E2e through the deployed host | Built | host-e2e, chat-e2e | Delivery | ADR 0012 |
| Tests for the pre-commit hook (in a temporary git repo) and the CI workflows (parsed YAML) | Built | tools-infra | Delivery | spec 013 Phase 3 |
| Every test kind runs in CI | Built | GitHub Actions | Delivery | spec 013: `ci.yml` and `deploy.yml` run the gate from schema sync to e2e (run 43477875504) |
| Small AI eval set and prompt-injection red-team suite | 12-1 | platform-chat-app | Platform | spec 012 |

## 11. AI systems

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| AI-assisted engineering: spec-driven, multi-model critique and consult, AI PR review | Built | tools-review, .claude/skills | AI dev workflow | ADR 0006, 0022, 0047, 0051 |
| Local model adapter | Built | ollama-lib | Model | README |
| Model decides, deterministic operations run through MCP tools | 12-1 | platform-chat-app, platform-shared-fin-data | Platform | ADR 0041 |
| Amazon Bedrock as a second model provider behind ModelClient; Ollama stays for local runs | 12-1 | ollama-lib, a new Bedrock adapter | Model | spec 012 |
| Generated replies versioned under the audit standard | 12-1 | platform-chat-app, platform-shared-iam-data | Platform, Tenant database | spec 012 |
| Regenerate a reply from a reviewer's note (first to cut) | 12-1 | platform-chat-app, chat-page | Platform, Web | spec 012 |
| Retrieval (RAG) | Later | | Tenant database | #113 |

## 12. Leadership and process

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Milestones, one issue per change, squash PRs, reviewed merges | Built | tools-review | AI dev workflow | ADR 0021, 0045, 0054 |
| Agent operating contract | Built | AGENTS.md | AI dev workflow | |
| The same guards for every AI agent, tracked in git and tested in both agents' formats | Built | .agents/hooks | AI dev workflow | ADR 0058 |
| Two AI agents review each other through watched turn files; the owner is pushed only for judgment | Built | .agents/exchange | AI dev workflow | ADR 0059, #155 |
| One written spec workflow: Gemini authors specs, Claude Code plans and implements phases, every phase plan reviewed by the other agent | Built | AGENTS.md, docs/ai-workflow, .claude/skills | AI dev workflow | ADR 0060, #161 |
| Agents stop at open gates: a hook refuses edits while a critique round or an exchange waits, a rules card after every context reset, and a checked triage format | Built | .agents/hooks, tools-review, docs/ai-workflow | AI dev workflow | ADR 0066, #176 |
| Docs by competency, kept current per spec | 12-1 | docs, every README | All | #111, this file |
| Demo script, known limitations and roadmap | 12-1 | docs | All | #115 |
