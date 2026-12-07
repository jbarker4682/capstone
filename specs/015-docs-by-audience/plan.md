# Implementation Plan: Docs by Audience (Spec 015)

**Branch:** `015-docs-by-audience` | **Date:** 2026-12-03 | **Spec:** [spec.md](spec.md)  
**Input:** Feature specification from `specs/015-docs-by-audience/spec.md`, backed by [research.md](research.md), [data-model.md](data-model.md), and `contracts/*.md`.

---

## Terms

- **`cache: false`:** an Nx target setting (`nx.targets.<target>.cache` in a project's `package.json`) that makes Nx run the target every time instead of replaying an earlier cached result; `tools-infra:check-env` uses it.
- **Concrete core plumbing:** fixed infrastructure mechanics with one implementation by design (such as reading required environment variables or resolving a local checkout directory), explicitly permitted under Constitution Principle VII.
- **Functional target:** an Nx `functional` target (with its `typecheck-functional` partner), inferred from a project's `package.json` scripts; it runs project-level tests such as spawning a `bin/*.js` wrapper or driving real Git fixtures (Constitution Principle III).
- **GitHub environment secret (`secrets.*`):** an encrypted value stored on the `demo` GitHub Actions environment; GitHub masks it in workflow logs, which a public repository shows to any signed-in GitHub user.
- **Governance archive (`capstone-governance-logs`):** the separate private GitHub repository storing AI review logs, critique runs, consults, exchange turns, and branch hand-offs (`contracts/governance-logs-layout.md`).
- **Governance writer cutover (`T005a`):** changing `AGENTS.md` and the eight skills that create or commit governance files so they write them only under `$GOV_DIR` (the governance root), never in `capstone`.
- **One-pass alignment:** sequencing structural moves (governance archive extraction, ADR topic moves, Mermaid Chart moves) BEFORE rewriting public docs so every Markdown file is edited once in its final path.
- **Pre-commit refusal:** a check in the repository's `.githooks/pre-commit` hook that stops a commit staging any governance path inside `capstone`, whether or not an agent's own hooks are loaded.
- **SBOM (software bill of materials):** the list of packages the deploy job writes to `dist/reports/sbom.cdx.json`; it is the only file the deploy job uploads.

---

## Summary

Restructure the capstone repository's public documentation around clear reader audiences (`README.md`, `docs/start-here.md`, `docs/decisions/` 3 one-pagers, `docs/architecture/`, `docs/adrs/` 11 topic files + `records/`, `docs/competencies.md`, `docs/walkthrough/`), enforce public-readiness hygiene (remove 3 owner-private docs, scrub live demo URLs and AWS/DNS identifiers across docs and specs, parameterize `tools-infra` and `deploy.yml` via env vars, move Mermaid Chart drafts to domain folders and switch all links to `https://mermaid.ai/d/<documentID>`), decouple all tracked AI governance logs (1,054 tracked files / 141.02 MiB at `ff579f2`; 1,153 files / 152.36 MiB migrated at `f7be87e`) into the private `capstone-governance-logs` repository by updating `tools-review` and `.agents/hooks/`, and close the remaining Batch A documentation gaps (`#153`, `#154`, `#152`, `#14` without JSDoc, `#295`, `#371`, `#387`, `#395`).

---

## Phase Dependency & Execution Flow

```mermaid
flowchart LR
  P1["Phase 1: Foundational Code<br/>tools-infra env vars + deploy.yml<br/>tools-review & hooks gov root<br/>tools-lint ADR validator"]
  P2["Phase 2: Hygiene & Archive<br/>Remove 3 private docs (#387)<br/>Move tracked gov logs out<br/>Scrub specs/001..015"]
  P3["Phase 3: Topic ADRs (#295)<br/>Rename docs/adr to docs/adrs<br/>11 topic-000.md + records/<br/>Backfill 44 ADR Terms (#152)"]
  P4["Phase 4: Mermaid & READMEs (#14)<br/>Move 16 Drafts + archive 2<br/>Author 9 missing README charts<br/>Rewrite all links to /d/&lt;id&gt;"]
  P5["Phase 5: Front Door & Docs<br/>README + start-here + 3 briefs (#153)<br/>Align competencies & arch (#154)<br/>Backfill 4 doc Terms + #395 + Obsidian (#371)"]
  P6["Phase 6: Verify & Pre-Public<br/>Full nx affected + link audit<br/>Backlog issue for #111 tooling<br/>Owner manual checklist"]

  P1 --> P2 --> P3 --> P4 --> P5 --> P6
```

---

## Technical Context

- **Language / Runtime:** TypeScript 6 (strict, `erasableSyntaxOnly`, ESM), Node.js built-in test runner (`node --test` in `tools-lint`), Vitest (`tools-infra`, `tools-review`), Bash (`.agents/hooks/`).
- **Primary Dependencies:** Zero new third-party dependencies added. Existing `tools-infra`, `tools-review`, and `tools-lint` packages only.
- **Storage:** None (no PostgreSQL schema or migration changes). Companion private Git repository `capstone-governance-logs` for AI working records.
- **Testing:**
  - `tools-infra`: `lint`, `typecheck`, `typecheck-unit`, `unit` (Vitest), plus new `typecheck-functional` and `functional` targets (`T002`) — unit tests run with unset AWS env vars using explicit placeholder coordinates; functional tests run the `bin/bootstrap.js` and `bin/check-env.js` wrappers as child processes, with a stand-in for the `cdk` command and never a real AWS call.
  - `tools-review`: `lint`, `typecheck`, `typecheck-unit`, `unit`, `typecheck-functional`, `functional` — unit and functional tests run against temporary nested `.governance/` git repositories plus missing-directory and dual-read checks.
  - `tools-lint`: `typecheck`, `typecheck-unit`, `unit` (`node --test`, also wired explicitly into `.github/workflows/ci.yml` so docs-only PRs modifying `docs/adrs/**` run it) + `tools-lint:check-links` relative Markdown link validator.
  - `.agents/hooks/`: shell regression suite (`bash .agents/hooks/tests/run.sh`, documented in `quickstart.md` §1.2) exercising `gate-open.sh`, `approval.sh`, and `session-handoff.sh` with nested `.governance/`, `gov:` approval mapping (`critique.md` and `handoff.md` gated, turns allowed), legacy unprefixed approvals, dual-read fallback, `Capstone-Commit: <sha>` (including post-rewrite fallback), fail-closed misconfigured owner state, and clean external-clone degradation.
- **Target Platform:** GitHub web Markdown viewer (standard GFM), local Linux/WSL/macOS developer shells, GitHub Actions (`ci.yml`, `deploy.yml`).
- **Constraints:**
  - Zero personal or non-public owner notes in any tracked file.
  - Zero new npm dependencies.
  - History rewriting (`git filter-repo`) is human-only and lives exclusively in `quickstart.md`.

---

## Constitution Check

*Evaluated against Capstone Constitution v2.10.0. Principle VII is checked first, per Governance.*

| Principle | Status | Assessment |
|---|---|---|
| **VII. Pluggable by Injection** *(checked first)* | **PASS** | `tools/infra/src/names.ts` (`readAccountId`, `readDemoCoordinates`) is a concrete settings reader with one implementation by design; `tools/review/src/governance-root.ts` (`resolveGovernanceRoot`) is concrete local-path plumbing. Neither branches on swappable provider/option kinds. No existing Principle VII violations were found in touched modules. |
| **I. Monorepo Discipline** | **PASS** | No new projects, no Nx plugins, no deep imports across project boundaries, all tags (`scope:tooling`, `type:tool`, `runtime:node`) unchanged. |
| **II. Tooling Through Tool Projects** | **PASS** | ADR topic validation lives inside `tools-lint`; governance root resolution lives inside `tools-review`; infra coordinate reading lives inside `tools-infra`. No runtime app imports tooling code. |
| **III. Test-Backed Changes** | **PASS** | Every code change ships with unit/functional tests: `tools/infra/src/tests/names.unit.ts` (+ updated stack/workflow tests), `tools/review` governance-root unit/functional tests, `tools/lint/src/docs/tests/adr-topics.unit.ts`, and `.agents/hooks/` shell tests. |
| **IV. Strict, Minimal TypeScript** | **PASS** | Strict mode, ESM, named exports, `erasableSyntaxOnly` (no enums or parameter properties), relative internal imports, zero `any`/`eslint-disable`. |
| **V. Accessible UI & Bounded AI Integration** | **PASS** | No UI code changed. External service boundary respected: `mermaid-mcp` receives only Mermaid diagram source (explicitly permitted by Principle V); `private/` is never sent to review seats; `capstone-governance-logs` is the owner's private GitHub repo, not a new third-party service. |
| **VI. Auditable by Default** | **PASS** | Full AI review and decision auditability is preserved intact inside `capstone-governance-logs` rather than deleted; ADR historical records stay immutable (ADR 0001). |
| **Technology & Dependency Constraints** | **PASS (Owner-Approved)** | Zero dependency additions. Owner explicitly approved every `tools/*` interface and workflow change in [spec.md](spec.md#session-2026-12-03) (`## Clarifications`, Session 2026-12-03, and the round 1 critique triage): `tools-infra` coordinate env vars + `bin/bootstrap.js` + `bin/check-env.js`, `tools-review` `GOV_DIR` / `consult-run` path resolution, `tools-lint` `adr-topics` + `check-links` exports, `.github/workflows/deploy.yml` (`check-env` + `demo` environment secrets `secrets.AWS_DEMO_*`, no `environment.url`, masked stack outputs, SBOM-only upload; owner decision, Session 2026-12-04), `.github/workflows/ci.yml` (`tools-lint:unit` step), `AGENTS.md` and the eight governance-writing skills (`T005a`), and `.githooks/pre-commit` (governance-path refusal, `T024a`; Session 2026-12-04). Each follows standard per-phase approval gates during execution. |

---

## Project Structure

### Spec 015 Documentation Artifacts (This Spec)

```text
specs/015-docs-by-audience/
├── spec.md                                     # Requirements, visual topology, user stories, SCs
├── plan.md                                     # This file
├── research.md                                 # Audited inventories (103 ADRs, 60 edit links + 24 new charts, 1,054 baseline / 1,153 migrated gov files, 9+10 READMEs, 48 Terms)
├── data-model.md                               # Doc taxonomy, ADR validator types, governance mirror, DemoCoordinates
├── quickstart.md                               # Verification commands + owner pre-public checklists (Mermaid, gov repo, filter-repo)
├── tasks.md                                    # Phased implementation tasks
└── contracts/
    ├── docs-topology-and-formatting.md         # Audience map, scannable rules, hygiene rules, Mermaid /d/<id> standard
    ├── adr-topic-structure.md                  # docs/adrs/<topic>-000.md + records/<topic>/, 103-ADR partition, validator contract
    ├── governance-logs-layout.md               # CAPSTONE_GOVERNANCE_DIR contract for tools-review & .agents/hooks/
    └── infra-env-coordinates.md                # AWS_DEMO_ACCOUNT_ID / ZONE_ID / ZONE_NAME contract
```

### Repository Touch Points Across Execution Phases

```text
capstone/
├── README.md                                   # Rewritten front door (P1, #153)
├── AGENTS.md                                   # Update moved ADR link (§0.0); governance files written only under $GOV_DIR (T005a); narrowed §5 Terms rule (#395)
├── .gitignore                                  # Add .obsidian/ (#371) and .governance/ (R1-C7)
├── .githooks/pre-commit                        # Refuse staged governance paths inside capstone (T024a, R2-C5)
├── .governance/                                # Gitignored nested clone of private capstone-governance-logs
├── .github/workflows/
│   ├── ci.yml                                  # Add explicit pnpm nx run tools-lint:unit step (R1-C11)
│   └── deploy.yml                              # check-env preflight, secrets.AWS_DEMO_*, no environment.url, masked outputs, SBOM-only upload (R2-C4)
├── .claude/skills/                             # All governance writers moved to $GOV_DIR (T005a, R2-C1)
│   ├── handoff/SKILL.md                        # Hand-offs under $GOV_DIR, stamped Capstone-Commit: <sha> (R1-C3)
│   ├── milestone/SKILL.md                      # Phase plans, hand-offs, resolution.md, docs/issues/ under $GOV_DIR (R1-C3)
│   ├── review-critique/SKILL.md                # critique.md, lock, critique-runs/, contention turns under $GOV_DIR
│   ├── consult/SKILL.md                        # Consult folders under $GOV_DIR
│   └── speckit-{specify,clarify,checklist,implement}/SKILL.md # checklists/ under $GOV_DIR
├── .agents/hooks/
│   ├── gov.sh                                  # Shared side-effect-free gov_dir() & gov_head() helpers (default <repo>/.governance)
│   ├── lib.sh                                  # Sources gov.sh for hook stdin callers
│   ├── gate-open.sh                            # Map GOV_DIR writes to capstone gov:<rel>, enforce critique/handoff gates, fail closed
│   ├── approval.sh                             # Resolve gov: & legacy review plans + gov: files-block globs + govHead stamping
│   ├── session-handoff.sh                      # Read Capstone-Commit: <sha> with git cat-file -e fallback
│   └── no-raw-runs.sh                          # Extend covers() to guard $GOV_DIR and $GOV_DIR/specs*
├── docs/
│   ├── start-here.md                           # New 3-minute reviewer tour (#153)
│   ├── decisions/                              # New: README.md + 3 flagship one-pagers (#153)
│   ├── README.md                               # Aligned competency snapshot table (Built / In progress / Planned counts)
│   ├── competencies.md                         # Aligned register (136 ### item sections), /d/<id> Mermaid link
│   ├── limitations-and-roadmap.md              # Clean v1 boundaries & roadmap (zero 12-1 / 2026-12-01)
│   ├── glossary.md                             # Scrub live demo domain & 12-1; curate to cross-cutting repo-specific terms + Domain glossaries (#395)
│   ├── adrs/                                   # Renamed from docs/adr/: 11 <topic>-000.md + records/<topic>/ (#295) + 44 Terms (#152)
│   ├── architecture/                           # Aligned topic docs, scrubbed demo URL, audit-standard.md Terms, /d/<id> links
│   ├── walkthrough/                            # Remove presentation-script.md & using-the-demo.md (#387); update README.md
│   ├── ai-workflow/                            # Document CAPSTONE_GOVERNANCE_DIR & /d/<id> links
│   ├── testing/strategy.md                     # Add ## Terms (#152)
│   └── tooling/README.md                       # Add ## Terms (#152) + optional local Obsidian/graphify note (#371)
├── packages/README.md                          # Add ## Terms (#152)
├── tools/
│   ├── infra/                                  # Parameterize coordinates in src/names.ts, bin/{bootstrap,check-env}.js, demo-stack.ts:234, tests, README
│   │   └── package.json                        # typecheck-functional + functional scripts (T002); check-env target cache: false (T001)
│   ├── review/                                 # Governance root in src/governance-root.ts, critique.ts, consult-run.ts, tests, README
│   │   └── package.json                        # typecheck-functional + functional scripts (T004)
│   └── lint/                                   # ADR validator (src/docs/adr-topics.ts) + doc link check (src/docs/markdown-links.ts) + README diagram
├── apps/ & libs/ & tools/ (49 READMEs)         # Add 9 missing diagrams (#14) + 10 chart copies, rewrite/add 84 /d/<id> links, format & align Competencies + Terms (#154, #395)
└── specs/001-* .. 015-*/                       # Keep core design docs sanitized; move all AI working files to capstone-governance-logs
```

---

## Complexity Tracking

No Constitution violations require waiver. Every code touch point uses minimal concrete plumbing:

| Decision | Justification | Simpler Alternative Rejected |
|---|---|---|
| Nested gitignored `.governance/` checkout of private `capstone-governance-logs` | Removes ~141 MiB (94% of clone size) of raw LLM logs from public `capstone` without losing auditability (Principle VI) while staying inside both Claude Code and Antigravity workspace writable roots with zero extra permission config. | A sibling directory outside the repo requires extra per-agent writable-root configuration; deleting historical logs violates Principle VI. |
| Parameterize all 3 coordinates (`AWS_DEMO_ACCOUNT_ID`, `AWS_DEMO_ZONE_ID`, `AWS_DEMO_ZONE_NAME`) in `tools/infra` | Scrubbing docs while leaving hardcoded account/domain literals in `names.ts` and `deploy.yml` would leak them in the public repo and defeat pre-public history hygiene. | Scrubbing docs only would leave the live domain and account ID exposed in tracked TypeScript and workflow files. |
| Pure validator in `tools/lint/src/docs/adr-topics.ts` | Guarantees the `docs/adrs/<topic>-000.md` + `records/<topic>/` layout stays intact across future specs with zero external dependencies and deterministic unit tests. | Manual review alone risks loose ADRs or broken index links creeping back into `docs/adrs/`. |
