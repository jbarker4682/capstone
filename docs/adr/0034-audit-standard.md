# 0034. Adopt an audit standard as a project-wide target

- Status: Accepted
- Date: 2026-10-30
- Source: owner review of spec 011 Phase 3's plan; audit research spike, issue #90

## Context

Spec 011 (agent chat app) stores business data, conversations, and AI answers. Reviewing its Phase 3 plan, the owner
found designs that lose history: titles and prompts trimmed before storage, conversations hard-deleted with their
turns, failed answers stored without the model replies behind them, and stored rows with no link to their log
lines. The capstone shows enterprise practice, where any record must be traceable to who did what, when, and with
what result. No requirement in the repository said so, so each spec decided for itself.

## Decision

- [docs/architecture/audit-standard.md](../architecture/audit-standard.md) is the audit target. Level 1 is
  required of every project, as WCAG 2.2 AA is for UI; Level 2 items each need their own spec.
- The constitution gains Principle VI, Auditable by Default (version 2.2.0), so every plan's Constitution Check
  verifies it.
- Business facts and AI interactions are kept in append-only PostgreSQL tables; operational logs go through
  OpenTelemetry to a log store that can join PostgreSQL in SQL by W3C trace id; both are kept at least two years.

## Consequences

- Every table gets indexed `created_at` and `created_by` columns, soft delete, and change records; unsorted reads
  return rows by `created_at` ascending.
- Spec 011's data model, migrations, and tasks change before Phase 3 (issue #90).
- Tests grow: each spec proves its records, its append-only tables, and trail extraction.
- The telemetry decision (#50) must pick a backend that meets the join requirement.
- Storage grows, since nothing is removed; partitioning and retention policies come later (Level 2).

## Alternatives considered

- Leave audit to a later spec (spec 011's original clarification): rejected, because data recorded without the
  fields cannot be audited later.
- Pick one external standard as is (for example NIST SP 800-53 Moderate): too broad for this project; the target
  takes the record content and protection rules that apply from NIST, ISO/IEC 27001, SOC 2, PCI DSS, OWASP, and the
  EU AI Act.
- Store operational logs in PostgreSQL: rejected for volume and retention churn in the application database.
