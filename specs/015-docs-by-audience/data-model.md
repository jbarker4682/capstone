# Data Model: Docs by Audience (Spec 015)

**Branch:** `015-docs-by-audience`  
**Date:** 2026-12-03

This spec introduces no PostgreSQL tables or runtime database migrations. Its "data model" defines the structured documentation artifacts, ADR topic-hub schemas, governance-archive directory records, and infrastructure coordinate types enforced by code and tests.

---

## Terms

- **ADR Topic Entry (`docs/adrs/<topic>-000.md`):** the semantically named concept file at the root of `docs/adrs/` summarizing active decision threads and linking every original, amending, and superseding ADR file under `docs/adrs/records/<topic>/`.
- **Approval record (`.agents/approvals/<branch-key>.json`):** the local hook state file storing the approved plan path, SHA-256 digest, allowed file globs, and `HEAD` commit for the current commit gate (ADR 0072).
- **Governance root (`.governance/` or `CAPSTONE_GOVERNANCE_DIR`):** the local directory path holding the `capstone-governance-logs` checkout (default `<capstone-root>/.governance/`, gitignored).
- **Infra coordinates (`DemoCoordinates`):** the validated record of AWS account ID, Route 53 hosted zone ID, and demo root domain read from environment variables in `tools/infra/src/names.ts`.

---

## 1. Public Document Taxonomy & Status Model

Every tracked public document belongs to one structural tier and obeys a fixed status vocabulary.

```ts
export type PublicDocTier =
  | 'front-door'       // README.md, docs/start-here.md
  | 'decision-brief'   // docs/decisions/*.md (1-screen one-pagers)
  | 'executive-index'  // docs/README.md, docs/competencies.md, docs/limitations-and-roadmap.md
  | 'architecture'     // docs/architecture/*.md
  | 'adr-topic-hub'    // docs/adrs/README.md, docs/adrs/<topic>-000.md
  | 'adr-record'       // docs/adrs/records/<topic>/NNNN-*.md (immutable historical record)
  | 'developer-guide'  // docs/walkthrough/*, docs/tooling/*, docs/testing/*, docs/ai-workflow/*
  | 'project-readme'   // <projectRoot>/README.md (49 Nx projects)
  | 'spec-core';       // specs/<NNN>-*/{spec,plan,tasks,data-model,research,quickstart}.md, contracts/*.md

export type CapabilityStatus = 'Built' | 'In Progress' | 'Planned';
```

### Invariants

- `CapabilityStatus` replaces all occurrences of `12-1` and `Later` across `front-door`, `executive-index`, `architecture`, `developer-guide`, and `project-readme` tiers (`docs/competencies.md` is the single home for item statuses and target estimates; `docs/README.md` holds the per-competency counts).
- Under `AGENTS.md` §5 (`#395`), a hand-authored public document adds a bottom-placed `## Terms` heading when it defines 1–5 specialized repo-specific concepts or non-obvious cross-domain acronyms not already in `docs/glossary.md` or its domain hub (ADR hubs and the 49 project READMEs also retain bottom-placed `## Terms`), and otherwise ends with a one-sentence link to `docs/glossary.md` (and/or its domain hub); existing ADR records (`adr-record`) retain their `## Terms` as written.
- Every `project-readme` (all 49 Nx projects) MUST contain at least one fenced ```` ```mermaid ```` block preceded by `[View in Mermaid Chart](https://mermaid.ai/d/<documentID>)`.

---

## 2. ADR Topic Directory Model (`tools/lint/src/docs/adr-topics.ts`)

```ts
interface AdrFileEntry {
  readonly number: string;       // 4-digit zero-padded string, e.g. '0043'
  readonly topic: string;        // kebab-case concept name matching <topic>-000.md
  readonly fileName: string;     // e.g. '0043-secrets-injected-as-files.md'
  readonly relativePath: string; // e.g. 'records/security-and-auth/0043-secrets-injected-as-files.md'
}

export interface AdrValidationProblem {
  readonly code:
    | 'loose-adr-in-root'
    | 'missing-topic-entry'
    | 'orphan-topic-entry'
    | 'duplicate-adr-number'
    | 'adr-missing-from-topic-entry'
    | 'adr-missing-from-root-readme'
    | 'broken-adr-index-link';
  readonly path: string;
  readonly detail: string;
}
```

### Validation Rules

1. Root `docs/adrs/` contains ONLY `README.md`, `0000-template.md`, `records/`, and `<topic>-000.md` files (`^[a-z0-9-]+-000\.md$`). Any other entry in `docs/adrs/` or any numbered `NNNN-*.md` file directly in `docs/adrs/records/` produces `loose-adr-in-root`.
2. Every topic directory under `docs/adrs/records/` MUST have a matching `docs/adrs/<topic>-000.md` (`missing-topic-entry`), and every `<topic>-000.md` MUST have a non-empty `records/<topic>/` directory (`orphan-topic-entry`).
3. Every `NNNN-*.md` file across `records/*/` MUST have a globally unique 4-digit `number` (`duplicate-adr-number` if repeated).
4. Every `NNNN-*.md` file MUST be linked in its `<topic>-000.md` (`adr-missing-from-topic-entry`) AND in root `docs/adrs/README.md` (`adr-missing-from-root-readme`).
5. Every relative Markdown link in `docs/adrs/README.md` and each `<topic>-000.md` MUST resolve to an existing file on disk (`broken-adr-index-link`).

---

## 3. Governance Archive & Approval Record Model

### Governance Directory Mirror Layout

`CAPSTONE_GOVERNANCE_DIR` mirrors the exact relative paths previously stored inside `capstone`:

| Artifact | Path in `capstone` (Public) | Path in `CAPSTONE_GOVERNANCE_DIR` (Private) |
|---|---|---|
| Core spec docs | `specs/<NNN>-<slug>/{spec,plan,tasks,data-model,research,quickstart}.md`, `contracts/*.md` | *(not duplicated)* |
| Critique record & lock | *(removed)* | `specs/<NNN>-<slug>/critique.md`, `specs/<NNN>-<slug>/critique.md.lock` |
| Critique raw runs | *(removed)* | `specs/<NNN>-<slug>/critique-runs/<timestamp>/**` |
| Spec exchange turns | *(removed)* | `specs/<NNN>-<slug>/reviews/<slug>/NN-<agent>.md` |
| Spec hand-off & checklists | *(removed)* | `specs/<NNN>-<slug>/handoff.md` (plus `specs/015-docs-by-audience/handoff-at-b1fc4b7.md` archived in `T008`), `specs/<NNN>-<slug>/checklists/**` |
| Spec sub-issues | *(removed)* | `specs/<NNN>-<slug>/issues/<N>-<slug>/**` |
| Standalone issue folders | *(removed)* | `docs/issues/<N>-<slug>/{handoff.md,resolution.md,reviews/**}` |
| Design consults | *(removed)* | `consults/<slug>/**` or `specs/<NNN>-<slug>/consults/<slug>/**` |

### Extended Plan Path Reference in `.agents/approvals/<branch-key>.json`

To support approval records pointing to either a local `.agents/plans/<key>/*.md` file inside `capstone` OR an exchange turn file inside `CAPSTONE_GOVERNANCE_DIR`:

```json
{
  "plan": "gov:specs/015-docs-by-audience/reviews/phase-1-plan/02-claude.md",
  "sha256": "<64-hex-sha256>",
  "files": ["docs/**", "README.md"],
  "code": "<first-8-hex>",
  "approvedAt": "2026-12-03T22:00:00Z",
  "head": "<capstone-commit-sha>",
  "govHead": "<governance-commit-sha-or-empty>"
}
```

- A `plan` starting with `gov:` resolves against `$GOV_DIR/<rest>` when verifying SHA-256 integrity.
- A `plan` without `gov:` (e.g. `.agents/plans/<key>/plan.md`) resolves against `$REPO/<plan>` (during the Phase 1 → Phase 2 dual-read transition, legacy unprefixed review paths fall back to `$GOV_DIR/<plan>` if moved).
- `head` and `govHead` (`""` when `$GOV_DIR` has no commits yet) stamp both repositories at approval/promotion time so one `approve <code>` covers one commit in either repository; `gov:` targets match only `gov:` globs and unprefixed targets match only unprefixed globs.
- Allowed `files` globs inside the plan's ```` ```files ```` block name `capstone`-relative paths for public repo edits and `gov:<rel>` paths for gated governance edits (`gov:specs/*/critique.md`, `gov:**/handoff.md`).
- Every branch `handoff.md` carries a `Capstone-Commit: <sha>` header line so `session-handoff.sh` computes newer commits directly from `capstone` without relying on cross-repo timestamps.

---

## 4. Infrastructure Environment Coordinates (`tools/infra/src/names.ts`)

```ts
export interface DemoCoordinates {
  readonly account: string;       // 12-digit AWS account ID (AWS_DEMO_ACCOUNT_ID)
  readonly zoneId: string;        // Route 53 hosted zone ID (AWS_DEMO_ZONE_ID)
  readonly zoneName: string;      // Root DNS zone name (AWS_DEMO_ZONE_NAME)
  readonly hostName: string;      // Derived: `demo.${zoneName}`
  readonly demoUrl: string;       // Derived: `https://demo.${zoneName}`
  readonly cdnBucketName: string; // Derived: `capstone-demo-cdn-${account}-${REGION}`
}
```

### Validation Constraints

- `AWS_DEMO_ACCOUNT_ID`: trimmed; MUST match `/^\d{12}$/`.
- `AWS_DEMO_ZONE_ID`: trimmed; MUST match `/^Z[A-Z0-9]+$/`.
- `AWS_DEMO_ZONE_NAME`: trimmed and lowercased; MUST match a valid DNS domain name (`/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/`).
- Missing or malformed values throw a descriptive `Error` naming every missing/invalid variable before any CDK synthesis or AWS SDK call runs.
