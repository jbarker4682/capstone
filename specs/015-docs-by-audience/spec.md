# Feature Specification: Docs by Audience (Spec 015)

**Feature Branch:** `015-docs-by-audience`  
**Created:** 2026-12-03  
**Status:** Draft  
**Spec Issue:** #385 (`015 Docs by audience`)  
**Consolidates:** Positioning (#153), Design-doc alignment (#154), `## Terms` backfill (#152), Missing project README Mermaid diagrams (#14, excluding JSDoc), ADRs grouped by topic (#295), Obsidian & graphify evaluation (#371), Private notes & public-readiness hygiene (#387), and Terms scope & glossary rework (#395).

---

## Terms

- **Archive ID:** an issue or pull request number (`#NNN`) from the private repository's history; under Path A it names a record in that private archive, not a page in the public repository.
- **Audience hub:** a top-level entry point in the documentation tree tailored to one reader persona (first-time technical reviewer, architect/staff engineer, or developer running the repo locally).
- **Competency register (`docs/competencies.md`):** the structured register with one `###` section per engineering capability (`What`, `Why`, `Status` — `Built`, `In Progress`, or `Planned`, with target estimates for open items — and `Read more` links to decisions, ADRs, and owning Nx projects).
- **Decision one-pager:** a concise architectural summary (at most 100 lines) explaining one major design choice, the trade-offs rejected, and links to the underlying ADRs and code.
- **Excluded locally (`.git/info/exclude`):** ignored by the checkout's own untracked ignore list rather than the tracked `.gitignore`, so the ignored name never appears in a public file; `private/` is excluded this way.
- **Functional target:** an Nx `functional` target (with its `typecheck-functional` partner), inferred from a project's `package.json` scripts; it runs project-level tests, such as running a `bin/*.js` wrapper as a child process or driving real Git fixtures (Constitution Principle III).
- **GitHub environment secret (`secrets.*`):** an encrypted value stored on a GitHub Actions environment (here `demo`); GitHub masks secret values in workflow logs, which on a public repository any signed-in GitHub user can read.
- **Governance archive (`capstone-governance-logs`):** the separate private GitHub repository storing AI review/working records (`critique-runs/`, `consults/`, `reviews/`, `checklists/`, `critique.md`, `handoff.md`, `resolution.md`, `docs/issues/`), checked out locally at gitignored `<capstone-root>/.governance/` (overridable via `CAPSTONE_GOVERNANCE_DIR`).
- **Governance writer cutover (`T005a`):** changing every instruction that creates or commits governance files (`AGENTS.md` and eight skills) so it writes them only under `$GOV_DIR`, never in `capstone`.
- **Mermaid Chart public URL:** `https://mermaid.ai/d/<documentID>`, the stable view URL that survives folder moves and works for public visitors once public sharing is enabled in Mermaid.ai.
- **Pre-commit refusal:** a check in the repository's `.githooks/pre-commit` hook that stops a commit staging any governance path inside `capstone`, whether or not an agent's own hooks are loaded.
- **SBOM (software bill of materials):** the list of packages the deploy job writes to `dist/reports/sbom.cdx.json`; it is the only file the deploy job uploads.
- **Scannable Markdown:** GitHub-Flavored Markdown written with 1–2 sentence lead summaries, short paragraphs (at most 4 lines), `---` horizontal rules before every `##` section, tables and lists over walls of prose, and bottom-placed terminology following `AGENTS.md` §5 (a `## Terms` section for 1–5 specialized local terms plus a one-sentence glossary/hub link, or that one-sentence link alone when a doc introduces zero local terms).
- **Status taxonomy:** the three public lifecycle states used across all docs: **Built** (merged on `main`), **In Progress** (actively under development), and **Planned** (scoped for future phases).
- **`WARN` line:** a message `quickstart.md` §5 Step 4 prints when the rewritten history misses the 15 MB size target; unlike a `FAIL` line, it does not stop the runbook, and the owner decides whether to publish.

---

## Visual Topology & Final-State Docs Map

Every reader enters through root `README.md` and branches by intent into one of four clean hubs. Private owner notes stay strictly local in `private/`, excluded locally (`.git/info/exclude`); AI working logs live in the separate private `capstone-governance-logs` repository.

```mermaid
flowchart TD
  root["README.md<br/>Front door: 60-second overview + audience routing"]
  start["docs/start-here.md<br/>First-time technical reviewer tour"]
  arch["docs/architecture/README.md<br/>System context (C4 L1/L2) + deep dives"]
  decisions["docs/decisions/README.md<br/>3 flagship decision one-pagers"]
  adrs["docs/adrs/README.md<br/>11 topic files + records/ (103 ADRs)"]
  comp["docs/competencies.md<br/>Built / In Progress / Planned register"]
  dev["docs/walkthrough/developer-setup.md<br/>Local setup, Bitwarden, verification"]
  wf["docs/ai-workflow/README.md<br/>Multi-agent spec & review process"]
  road["docs/limitations-and-roadmap.md<br/>Known limitations & post-v1 roadmap"]
  proj["49 Nx project READMEs<br/>Module flow Mermaid + Terms + commands"]
  specs["specs/001..015/<br/>Public core design docs only"]
  gov[("Private: capstone-governance-logs<br/>1,153 migrated AI runs, reviews, handoffs (152.36 MiB)")]
  priv[("Local only (.git/info/exclude): private/<br/>Owner-local notes (not tracked)")]

  root --> start
  root --> arch
  root --> dev
  root --> comp
  start --> decisions
  start --> road
  arch --> proj
  arch --> adrs
  decisions --> adrs
  comp --> proj
  comp --> specs
  dev --> wf
  wf -.->|".governance/ (CAPSTONE_GOVERNANCE_DIR)"| gov
  root -.->|"Live demo shown on request"| priv
```

### Final-State Public Documentation Map

| Path | Audience | Purpose | Action in Spec 015 |
|---|---|---|---|
| `README.md` | All first-time visitors | 60-second platform architecture overview, *"Live demo shown on request"*, audience routing table | Rewrite for scannability, architecture depth, and public hygiene |
| `docs/start-here.md` | First-time technical reviewers | 3-minute guided reading path linking overview, 3 flagship decision one-pagers, competency highlights, and walkthrough | Create (`#153`) |
| `docs/decisions/` (`README.md` + 3 one-pagers) | Architects & senior engineers | Flagship one-pagers: (1) Bounded Agent & Read-Only MCP Tools, (2) Multi-Tenant PostgreSQL + Schema-as-Code + RLS, (3) Runtime Module Federation + Accessible Design System | Create (`#153`) |
| `docs/README.md` | Executive & engineering reviewers | Competency snapshot table (`Built` / `In progress` / `Planned` item counts + one-line summaries and links; no duplicate prose) | Refresh, align counts, remove `12-1` and demo URL |
| `docs/architecture/` (`README.md` + 5 topic docs) | Architects & implementers | C4 L1/L2 diagrams, `agent-chat.md`, `micro-frontends.md`, `demo-sign-in.md`, `secrets.md`, `audit-standard.md` | Align with `Built` / `In Progress` / `Planned`, scrub demo URL, add `## Terms` to `audit-standard.md`, refresh Mermaid `/d/<id>` links |
| `docs/adrs/` (`README.md`, `0000-template.md`, 11 `<topic>-000.md`, `records/<topic>/`) | Architects & maintainers | 103 immutable ADRs under `records/<topic>/` surfaced through 11 semantically named `<topic>-000.md` entry files (`#295`) | Rename `docs/adr/` → `docs/adrs/`, restructure (`#295`), backfill `## Terms` on 44 ADRs (`#152`), scrub raw account/demo IDs in ADRs 0062 & 0091 |
| `docs/competencies.md` | Technical reviewers | Scannable competency register with one `###` section per item (`What`, `Why`, `Status` + target estimates, `Read more`) matching `main` | Rewrite status taxonomy, reshape into per-item sections, fix stale branch notes, remove demo URL & private doc links |
| `docs/limitations-and-roadmap.md` | Reviewers & maintainers | Explicit v1 boundaries and post-v1 roadmap without expired dates | Remove `2026-12-01` / `12-1`, align with `Built` / `In Progress` / `Planned` |
| `docs/walkthrough/` (`README.md`, `developer-setup.md`) | Developers | Local developer setup, Bitwarden credentials, verification commands, optional local Obsidian note (`#371`) | Remove `presentation-script.md` & `using-the-demo.md` (moved to `private/`, excluded locally (`.git/info/exclude`)), update `README.md` |
| `docs/ai-workflow/` (`README.md`, `process.md`, `agent-exchange.md`, `owner-communication.md`, `aws.md`, `nx.md`) | Engineering leaders & contributors | Public documentation of the multi-agent engineering workflow | Update governance log paths to `CAPSTONE_GOVERNANCE_DIR` (`capstone-governance-logs`), refresh Mermaid links |
| `docs/testing/strategy.md`, `docs/tooling/README.md`, `docs/tooling/developer-credentials.md`, `docs/glossary.md`, `packages/README.md` | Developers & reviewers | Testing pyramid, tooling map, credentials guide, glossary | Add `## Terms` where missing (`#152`), hand-curate `glossary.md` to cross-cutting repo-specific terms + `## Domain glossaries` (`#395`), scrub `12-1` and live demo domain, document optional local Obsidian setup (`#371`) |
| 49 Nx project `README.md` files | Developers | Per-project responsibilities, commands, item-linked `## Competencies`, bottom `## Terms`, Mermaid diagram | Add Mermaid diagrams to the 9 missing projects (`#14`) and chart copies to 10 more; switch all Mermaid links to `/d/<id>`; format all 49 READMEs, link `## Competencies` (`### Implemented` / `### Planned`) to register items, and trim `## Terms` (`#154`, `#395`); scrub raw account/domain values in `tools/infra/README.md` |
| `specs/001-*`..`specs/015-*` | Architects & contributors | Core design specs (`spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `research.md`, `quickstart.md`, `contracts/*.md`) | Keep public; sanitize raw AWS account ID, Route 53 zone ID, live demo domain, and `12-1` references; move all AI working files to `capstone-governance-logs` |
| `docs/industry-alignment.md`, `docs/walkthrough/presentation-script.md`, `docs/walkthrough/using-the-demo.md` | Owner only | Personal talk track, demo click-path, private notes | Remove from tracked `capstone` (retained in `private/`, excluded locally (`.git/info/exclude`)) |
| `docs/issues/`, `specs/*/{critique-runs,consults,reviews,checklists,issues}/`, `specs/*/{critique,handoff,resolution}.md` | Owner & agents | 1,054 baseline tracked AI governance/working files (141.02 MiB at `ff579f2`; 1,153 files / 152.36 MiB migrated at `f7be87e`) | Move to private `capstone-governance-logs`; scrub from `capstone` history pre-public |

---

## Clarifications

### Session 2026-12-03

- **Q: Should Spec 015 absorb `#111`'s three code-heavy post-v1 tooling follow-ups (`tools-lint` front-matter/link checker, `milestone finish` contract promotion, generated docs site) and include Mermaid Chart public visibility & cleanup?**
  **A:** Keep Spec 015 focused on docs, `#295` ADR restructuring (+ its lightweight verification test), scannable formatting, public hygiene, governance archive decoupling, Obsidian evaluation (`#371`), and Mermaid Chart cleanup/public-URL readiness (`https://mermaid.ai/d/<documentID>` + owner UI public-access checklist). Spin out the 3 post-v1 `#111` tooling items into a separate Backlog issue.
- **Q: Where should the AI working/governance files live, and how should historical clone bloat be handled?**
  **A:** Move all AI working files (`critique-runs/`, `consults/`, `reviews/`, `checklists/`, `handoff.md`, `resolution.md`, `critique.md`, `docs/issues/`) into a separate private `capstone-governance-logs` GitHub repository; update `tools/review` and `.agents/hooks/` to use `CAPSTONE_GOVERNANCE_DIR` so new runs never commit to `capstone`; include an owner-run `git filter-repo` pre-public history-rewrite runbook to shrink clone size.
- **Q: Which files under `specs/001`–`015` stay public in `capstone`?**
  **A:** Keep core Spec Kit design docs (`spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `research.md`, `quickstart.md`, `contracts/*.md`) public and sanitized; move every AI working/review file (`critique.md`, `critique-runs/`, `consults/`, `reviews/`, `checklists/`, `handoff.md`, `resolution.md`, `issues/`) to `capstone-governance-logs`.
- **Q: How should the live demo URL and embedded demo media be handled in public docs?**
  **A:** Remove every clickable link, *"try it at"* invitation, sign-in snippet, and C4 label naming the live demo domain across public docs (using `<demo-domain>` where architecture/CDK docs describe custom-domain routing); state *"Live demo shown on request"* in `README.md`; no recorded GIF/video in `README.md` for now.
- **Q: What status taxonomy and opening tone should public docs use?**
  **A:** Replace `Built` / `12-1` / `Later` with `Built` / `In Progress` / `Planned` across all public docs. Frame the root `README.md` opening around senior frontend & platform architecture for agentic, LLM-driven products—conveying architectural depth through system substance without personal job-search or interview wording.
- **Q: Should raw operational identifiers (AWS account ID, Route 53 hosted zone ID, and demo root domain) be scrubbed from docs only or also parameterized in `tools/infra` and `deploy.yml`?**
  **A:** Scrub them from all public docs/specs AND parameterize all three (`AWS_DEMO_ACCOUNT_ID`, `AWS_DEMO_ZONE_ID`, `AWS_DEMO_ZONE_NAME`) in `tools/infra/src/names.ts`, `tools/infra/package.json` (`bootstrap`), and `.github/workflows/deploy.yml` (owner explicitly approved these `tools/*` and workflow interface updates on 2026-12-03).
- **Q: Which directory layout governs `#295` (ADRs grouped by topic)?**
  **A:** Option C (owner decision, 2026-12-03, refining `#295`'s 2026-11-22 layout): rename `docs/adr/` → `docs/adrs/`, place 11 semantically named topic entry files at `docs/adrs/<topic>-000.md`, and place all 103 immutable numbered records (originals, amendments, and supersessions) in `docs/adrs/records/<topic>/<NNNN>-<slug>.md` so the folder name accurately describes its contents.
- **Q: How should the repository be published without exposing GitHub `refs/pull/*`, cached commit views, or historical Actions logs (`R1-C6`)?**
  **A:** Path A (owner decision, 2026-12-03): push the single-pass filtered history (`main` + tags) to a **fresh public GitHub repository** and keep the original repository private, then re-wire the new repository ID in `tools/infra` (`DEPLOY_SUBJECT` + `tools-infra:deploy-oidc`), recreate the `demo` environment's coordinates (as secrets since Session 2026-12-04), and reconnect SonarQube Cloud, Greptile, and Nx Cloud.
- **Q: Where should the local checkout of private `capstone-governance-logs` live by default (`R1-C7`)?**
  **A:** Nested gitignored `<capstone-root>/.governance/` (owner decision, 2026-12-03; `CAPSTONE_GOVERNANCE_DIR` stays as an optional override), keeping governance files inside every agent harness's workspace writable root with zero extra permission config.
- **Q: May Spec 015 add `pnpm nx run tools-lint:unit` to `.github/workflows/ci.yml` and a `tools-lint:check-links` helper (`R1-C11`, `R1-C10`)?**
  **A:** Yes (owner decision, 2026-12-03: "Path A, nested .governance/, yes to ci.yml / tools-lint check"). The `tools-infra:check-env` step and the `tools-review` governance paths are approved with the round 1 critique triage.

### Session 2026-12-04

- **Q: How does `deploy.yml` keep the live coordinates out of public Actions output once the repository is public (`R2-C4`)?**
  **A:** Owner decision, 2026-12-04: the `demo` GitHub environment holds `AWS_DEMO_ACCOUNT_ID`, `AWS_DEMO_ZONE_ID`, and `AWS_DEMO_ZONE_NAME` as secrets (`secrets.AWS_DEMO_*`), not variables; the `deploy` job sets no `environment.url` and no job-level `outputs:`, masks each stack output with `::add-mask::` in `Read the stack outputs`, and uploads only the SBOM (`dist/reports/sbom.cdx.json`), so the smoke reports and traces, which hold the live URL, stay on the runner. GitHub's docs: "Mask all sensitive information that is not a GitHub secret by using `::add-mask::VALUE`." ([using secrets](https://docs.github.com/en/actions/security-guides/using-secrets-in-github-actions)); "You must be logged in to a GitHub account to view workflow run information, including for public repositories." ([workflow run logs](https://docs.github.com/en/actions/monitoring-and-troubleshooting-workflows/using-workflow-run-logs)); "Read access to the repository is required to perform these steps." ([downloading artifacts](https://docs.github.com/en/actions/managing-workflow-runs/downloading-workflow-artifacts)); and "after you mask a value, you won't be able to set that value as an output" ([workflow commands](https://docs.github.com/en/actions/using-workflows/workflow-commands-for-github-actions)), which is why the job keeps no job-level outputs.
- **Q: What stops skills and `AGENTS.md` from writing governance files back into public `capstone` after the cutover (`R2-C1`, `R2-C5`)?**
  **A:** Owner decision, 2026-12-04: `T005a` moves every writer (`AGENTS.md` and the `handoff`, `milestone`, `review-critique`, `consult`, `speckit-specify`, `speckit-clarify`, `speckit-checklist`, and `speckit-implement` skills) to `$GOV_DIR`; after `T024a`, `gate-open.sh` refuses writes to governance paths inside `capstone` and `.githooks/pre-commit` refuses commits that stage them, for sessions whose agent hooks did not load. No `.gitignore` backstop: it would hide a misplaced file instead of refusing it. `session-handoff.sh` runs on `SessionStart`, which never blocks, so it warns loudly; `gate-open.sh` and `approval.sh` fail closed on every write and commit.
- **Q: May Spec 015 edit historical ADRs, which ADR 0001 keeps immutable?**
  **A:** Yes, once (owner decision, 2026-12-04): `T012` backfills `## Terms`, fixes relative links made deeper by the move to `records/<topic>/`, and scrubs the live identifiers from ADRs 0062 and 0091, without changing any decision text; `docs/adrs/README.md` records the exception.
- **Q: What happens to `#NNN` issue and pull request references under Path A?**
  **A:** Owner decision, 2026-12-04: `#NNN` references in ADRs, specs, and commit messages stay as archive IDs of the private repository; `docs/limitations-and-roadmap.md` names post-v1 items by title and scope without private tracker links; public Backlog issues can be opened on the new repository after publication.

---

## User Scenarios & Testing

### User Story 1 - First-Time Technical Reviewer Front Door & Positioning (Priority: P1)

A first-time technical reviewer opens the public repository on GitHub with no prior context and needs to understand within 60 seconds what the system does, why its engineering choices matter, and where to go next based on their role.

**Why this priority:** The root `README.md`, `docs/start-here.md`, and the three flagship decision one-pagers (`#153`) are the public face of the repository and define the navigation tree every other doc links into.

**Independent Test:** Open `README.md`, follow links into `docs/start-here.md`, `docs/decisions/README.md` (and its 3 one-pagers), `docs/README.md`, and `docs/limitations-and-roadmap.md` on a clean checkout; verify zero broken links, zero expired dates (`2026-12-01` / `12-1`), zero live demo URLs, and adherence to the scannable formatting standard.

**Acceptance Scenarios:**

1. **Given** a reader lands on `README.md`, **When** they read the opening section, **Then** the opening frames the platform cleanly around production frontend and platform engineering for agentic, LLM-driven products (without personal job-search language), states *"Live demo shown on request"*, and provides an audience-routed link table without walls of prose.
2. **Given** a reader opens `docs/start-here.md`, **When** they follow the 3-minute guided tour, **Then** every link resolves cleanly to `docs/decisions/`, `docs/architecture/README.md`, `docs/competencies.md`, `docs/walkthrough/developer-setup.md`, and `docs/limitations-and-roadmap.md`.
3. **Given** a reader opens `docs/decisions/`, **When** they inspect each of the three flagship decision one-pagers, **Then** each one-pager is at most 100 lines, states the problem, chosen design, rejected alternatives, and links directly to the topic-grouped ADRs and implementing Nx projects.
4. **Given** a reader checks status badges anywhere in `README.md`, `docs/README.md`, `docs/competencies.md`, or `docs/limitations-and-roadmap.md`, **When** they compare status labels, **Then** only `Built`, `In Progress`, and `Planned` appear—zero occurrences of `12-1`, `Later`, or `due on 2026-12-01`.

---

### User Story 2 - Public Hygiene, Parameterized Infra Coordinates & Mermaid Chart Readiness (Priority: P1)

Before flipping the repository public, the owner needs zero private notes, zero live demo URLs, zero raw AWS account or Route 53 zone identifiers in tracked docs or code, and every active Mermaid Chart diagram organized in its domain folder and linked via its stable public `/d/<documentID>` URL.

**Why this priority:** Public-readiness hygiene (`#387`), parameterized `tools-infra` coordinates, and Mermaid Chart link cleanup are hard blockers before the repository can safely go public.

**Independent Test:** Run the automated public-hygiene grep checks across the entire tracked tree (confirming zero matches for `$AWS_DEMO_ACCOUNT_ID`, `$AWS_DEMO_ZONE_ID`, `$AWS_DEMO_ZONE_NAME`, and removed private guide paths), run `pnpm nx run tools-infra:unit` and `tools-infra:typecheck` with placeholder env vars, and verify via `mermaid-mcp` that `Drafts` and `Personal` hold zero active diagrams and every tracked `mermaid.ai` link uses `https://mermaid.ai/d/<documentID>`.

**Acceptance Scenarios:**

1. **Given** the three owner-private files (`docs/industry-alignment.md`, `docs/walkthrough/presentation-script.md`, `docs/walkthrough/using-the-demo.md`), **When** Spec 015 executes, **Then** they are removed from Git tracking in `capstone` (retained in `private/`, excluded locally (`.git/info/exclude`)), and zero tracked files outside `specs/015-docs-by-audience/**` link to or mention them.
2. **Given** `tools/infra/src/names.ts`, `tools/infra/package.json`, `.github/workflows/deploy.yml`, and `tools/infra/src/tests/`, **When** `AWS_DEMO_ACCOUNT_ID`, `AWS_DEMO_ZONE_ID`, and `AWS_DEMO_ZONE_NAME` are parameterized, **Then** zero raw account/zone/domain literals remain in tracked code or workflows, unit tests pass using placeholder coordinates (`123456789012`, `Z00000000000000000000`, `example.test`), and AWS-touching commands fail fast with a clear error when any required coordinate env var is missing.
3. **Given** all tracked docs and core specs (`README.md`, `docs/**`, `specs/001-*`..`specs/015-*`, `tools/infra/README.md`), **When** audited for operational leaks, **Then** zero occurrences of the live AWS account ID, Route 53 hosted zone ID, or live demo domain remain (architecture/CDK docs use `<demo-domain>`, `<aws-account-id>`, and `<hosted-zone-id>`).
4. **Given** the owner's Mermaid Chart account, **When** Mermaid cleanup completes, **Then** all 16 active `Drafts` diagrams are moved to their domain folders without `[DRAFT: ...]`, the 2 unlinked stale drafts are moved to `Archives` with `[ARCHIVED: ...]`, diagrams containing the live demo domain in their source labels are updated to `<demo-domain>`, and every tracked public doc links `[View in Mermaid Chart](https://mermaid.ai/d/<documentID>)`.

---

### User Story 3 - Governance Archive Migration & Tooling Decoupling (Priority: P2)

The owner wants all tracked AI governance/working files (1,054 tracked files, 141.02 MiB at `ff579f2`, plus Spec 015 Phase 0–1 records: 1,153 files / 152.36 MiB migrated at `f7be87e`) moved out of the public `capstone` repository into a separate private `capstone-governance-logs` repository, with `tools-review` and `.agents/hooks/` reading and writing governance artifacts there via `CAPSTONE_GOVERNANCE_DIR` so future specs never bloat `capstone` again.

**Why this priority:** Separating ~141 MiB of raw LLM logs and exchange turns cuts clone size by ~94%, keeps public Git diffs focused on code and architecture, and preserves full auditability in a private companion repository.

**Independent Test:** Configure `CAPSTONE_GOVERNANCE_DIR` to a temporary sibling git repository, run `tools-review` unit/functional tests plus `.agents/hooks/` tests (`gate-open.sh`, `approval.sh`, `session-handoff.sh`), and verify: (a) `critique-run`, `critique-verify`, `critique-skip`, and `consult-run` read spec/code files from `capstone` while writing `critique.md`, locks, and run folders only inside `CAPSTONE_GOVERNANCE_DIR`; (b) hooks enforce gates and approvals from `CAPSTONE_GOVERNANCE_DIR`; (c) hooks degrade cleanly with zero errors when `CAPSTONE_GOVERNANCE_DIR` does not exist (external public clone).

**Acceptance Scenarios:**

1. **Given** the default nested `.governance/` checkout (or `CAPSTONE_GOVERNANCE_DIR` override), **When** `critique-run specs/<spec>` or `critique-verify specs/<spec>` runs, **Then** spec artifacts and `.specify/memory/constitution.md` are read from `capstone`, while `critique.md`, `critique.md.lock`, and `critique-runs/<timestamp>/` are read and written exclusively under `$GOV_DIR/specs/<spec>/`.
2. **Given** a consult folder inside `$GOV_DIR/consults/<name>/`, **When** `consult-run` executes, **Then** `scope` paths are resolved and verified committed against `capstone`, while `round-*.json`, `synthesis.md`, `raw/`, and lock files are written under `$GOV_DIR`.
3. **Given** `.agents/hooks/{gate-open.sh,approval.sh,session-handoff.sh}`, **When** run by an agent working with `.governance/` present, **Then** open critique locks, open `critique.md`, exchange turn gates, approval plans in exchange folders, approval checks on `gov:specs/*/critique.md` and `gov:**/handoff.md`, and branch `handoff.md` pointers (`Capstone-Commit: <sha>`) all resolve cleanly from `$GOV_DIR`.
4. **Given** an external contributor clones public `capstone` without `.governance/` (no `CAPSTONE_GOVERNANCE_DIR` set and no `.agents/approvals/*.json`), **When** hooks check for open gates or hand-offs, **Then** hooks report zero open gates without failing; when `CAPSTONE_GOVERNANCE_DIR` is explicitly set to a missing path or (from `T024a` on) `.agents/approvals/*.json` exists, `gate-open.sh` and `approval.sh` fail closed loudly and `session-handoff.sh` (a `SessionStart` hook, which never blocks) warns loudly; governance CLI commands (`critique-run`, `consult-run`) always fail fast naming the missing governance path.
5. **Given** all tracked governance files are migrated to `capstone-governance-logs` and removed from `capstone`'s working tree, **When** the owner executes the single-pass `git filter-repo` + Path A fresh-public-repo runbook in `quickstart.md` §5, **Then** the published public `capstone` clone size shrinks from ~150 MB to under 15 MB with zero governance logs, zero raw operational IDs, and zero historical PR refs or cached diffs.

---

### User Story 4 - Topic-Grouped ADRs with Effective-Rule Entry Files (Priority: P2)

An engineer looking up why the repository uses a specific pattern wants to open one semantically named topic file under `docs/adrs/<topic>-000.md` and immediately see the current effective decisions alongside links to the original record and every amendment or supersession under `docs/adrs/records/<topic>/` (`#295`).

**Why this priority:** Restructures 103 flat ADRs before the repo-wide doc alignment pass (User Story 5) so every cross-reference is updated once in its final location.

**Independent Test:** Run `pnpm nx run tools-lint:unit` executing `tools/lint/src/docs/tests/adr-topics.unit.ts` against `docs/adrs/`; verify all 103 ADRs (`0001`–`0104`, excluding unused `0082`) reside under `docs/adrs/records/<topic>/` across the 11 topics, every `<topic>-000.md` entry file lists its ADRs and active decision summaries, `docs/adrs/README.md` lists the 11 topics first plus every ADR number, and zero internal links to moved ADR paths are broken (including `AGENTS.md`).

**Acceptance Scenarios:**

1. **Given** the 103 existing ADRs (`0001`–`0104`, `0082` unused), **When** reorganized per `#295` and `contracts/adr-topic-structure.md`, **Then** `docs/adr/` is renamed to `docs/adrs/`, every ADR sits in exactly one `docs/adrs/records/<topic>/NNNN-*.md` path with its original decision record preserved (no silent rewrites of historical decisions), and 11 semantically named `docs/adrs/<topic>-000.md` entry files sit at the root of `docs/adrs/`.
2. **Given** any topic entry file `docs/adrs/<topic>-000.md`, **When** a reader opens it, **Then** it opens with a 1–2 sentence scope lead followed by `## Current Decisions` (each decision thread's **current effective rule**, clearly distinguishing active vs. superseded/amended records), `## Records in This Topic` (linking every ADR file in `records/<topic>/`), and a bottom-placed `## Terms` section.
3. **Given** `tools/lint/src/docs/adr-topics.ts` and its unit test `adr-topics.unit.ts`, **When** `pnpm nx run tools-lint:unit` runs, **Then** it fails if any numbered ADR file sits loose in `docs/adrs/` (other than `0000-template.md`) or directly in `records/`, any topic lacks a matching `<topic>-000.md` or `records/<topic>/`, any ADR number is duplicated, or any ADR/topic link is missing or broken in `<topic>-000.md` or `docs/adrs/README.md`.
4. **Given** any tracked file (`README.md`, `AGENTS.md`, `docs/**`, `apps/**`, `libs/**`, `tools/**`, `specs/001-*`..`specs/014-*`) that previously linked `docs/adr/NNNN-*.md`, **When** the link update runs, **Then** every link resolves cleanly to `docs/adrs/records/<topic>/NNNN-*.md` (or `docs/adrs/<topic>-000.md` where linking the topic hub).

---

### User Story 5 - Single-Pass Doc Alignment, `## Terms` Backfill & Missing README Diagrams (Priority: P3)

A developer browsing any architecture doc, ADR, or Nx project `README.md` expects consistent terminology (`## Terms`), accurate status matching `main`, scannable structure, and a visual Mermaid diagram on every one of the 49 Nx projects (`#154`, `#152`, `#14`).

**Why this priority:** Runs strictly after User Stories 1–4 so every doc is touched once in its final folder layout, avoiding rework.

**Independent Test:** Verify (a) all 49 Nx project `README.md` files contain a valid fenced `mermaid` diagram linked via `[View in Mermaid Chart](https://mermaid.ai/d/<id>)`; (b) all 48 target hand-authored docs/ADRs now include `## Terms`; (c) `docs/competencies.md`, `docs/README.md`, and `docs/architecture/*.md` agree on statuses (`Built` / `In Progress` / `Planned`) and link to the new `docs/adrs/` paths; and (d) a single Backlog issue is opened for the 3 deferred `#111` code-tooling items.

**Acceptance Scenarios:**

1. **Given** the exact 9 Nx project `README.md` files missing Mermaid diagrams (`apps/platform/{chat,data-mcp,db-migrate}/e2e`, `apps/web/ui/host/e2e`, `libs/platform/shared/logging`, `tools/{design-tokens,lint,test/common,workspace/generators}`), **When** diagrams are authored and uploaded via `mermaid-mcp` to their domain folders (plus Mermaid Chart copies uploaded for the 10 project READMEs that had an inline diagram without a chart link), **Then** all 49 Nx project `README.md` files include a valid Mermaid diagram and a `[View in Mermaid Chart](https://mermaid.ai/d/<id>)` link.
2. **Given** the 48 hand-authored public files missing `## Terms` (44 ADRs + `docs/architecture/audit-standard.md`, `docs/testing/strategy.md`, `docs/tooling/README.md`, `packages/README.md`), **When** backfilled and curated under `#395`, **Then** all 48 target files carry a concise `## Terms` section, `docs/glossary.md` and public docs follow the `AGENTS.md` §5 Senior-Engineer Stranger Test (optional bottom-placed `## Terms` for 1–5 specialized local terms, else a one-sentence glossary/hub link), and all 103 ADR records retain their `## Terms` as written.
3. **Given** `docs/competencies.md`, `docs/README.md`, and `docs/architecture/*.md`, **When** aligned against `main`, **Then** stale branch notes (such as `"left: the Batch 0 merge"`, `"on the Batch 1 branch"`, `"not yet deployed"` for merged features) are replaced with accurate `main` state and `Built` / `In Progress` / `Planned` counts match register item totals exactly.
4. **Given** `docs/competencies.md`, `docs/architecture/*.md`, `docs/ai-workflow/*.md`, `docs/limitations-and-roadmap.md`, and the 49 Nx project `README.md` files, **When** formatted to the scannable Markdown standard, **Then** every `##` section is preceded by `---`, paragraphs are at most 4 lines, and dense register cells become concise `###` item sections (`What` / `Why` / `Status` / `Read more`) without losing factual evidence.

---

### User Story 6 - Obsidian & Graphify Vault Evaluation (`#371`) (Priority: P3)

A developer or owner who wants graph-based local exploration of the documentation wants clear guidance on using Obsidian and `graphify` without breaking standard GitHub Markdown rendering for external visitors.

**Why this priority:** Delivers the `#371` decision cleanly without adding build dependencies or non-standard Markdown syntax.

**Independent Test:** Inspect `.gitignore` (confirming `.obsidian/` is ignored) and the new local-navigation note in `docs/tooling/README.md` (and `docs/walkthrough/developer-setup.md`), confirming zero Obsidian wikilinks (`[[...]]`) exist in tracked docs.

**Acceptance Scenarios:**

1. **Given** a contributor opens the repository on GitHub, **When** they browse any doc, **Then** 100% of links use standard GitHub-Flavored Markdown (`[label](relative/path.md)`) with zero Obsidian wikilinks (`[[...]]`) or `.obsidian/` files tracked.
2. **Given** a developer wants graph-based local navigation, **When** they read `docs/tooling/README.md`, **Then** they find a concise section explaining how to open the repository or `graphify-out/` in Obsidian locally while keeping `.obsidian/` gitignored, and why a static docs site is deferred to Backlog.

---

### Edge Cases

- **Missing `.governance/` on external clones vs. misconfigured owner clones:** Public visitors who clone only `capstone` have neither `CAPSTONE_GOVERNANCE_DIR` set nor `.agents/approvals/*.json`, so hooks degrade cleanly with 0 gates. If `CAPSTONE_GOVERNANCE_DIR` is explicitly set to a nonexistent path OR (from `T024a` on) `.agents/approvals/*.json` exists locally, `gate-open.sh` and `approval.sh` fail closed and `session-handoff.sh` warns loudly (`SessionStart` never blocks) so a misconfigured owner machine never silently drops gates; governance CLI commands (`critique-run`, `critique-verify`, `critique-skip`, `consult-run`) always fail fast.
- **Critique run & dual-read transition during Spec 015 itself:** Spec 015's own Phase 0 `/review-critique` runs before Phase 2 (`T008`) moves governance files to `capstone-governance-logs`. During Phase 1 → Phase 2, `.agents/hooks/` and `tools-review` support a dual-read fallback (checking `$GOV_DIR` first, then `$top` for pre-migration files and legacy unprefixed review approval paths) so active gates stay enforced across the cutover; in that window a missing `.governance/` with `CAPSTONE_GOVERNANCE_DIR` unset also falls back to `$top`. `T024a` removes the temporary `$top` fallback in Phase 6 once `T008` has moved every governance file out, and from then on refuses governance paths inside `capstone` (`gate-open.sh`, `.githooks/pre-commit`).
- **Symlinks & cross-repo `git status` in `consult-run`:** When `consult.json` and `brief.md` live inside `CAPSTONE_GOVERNANCE_DIR`, `consult-run` MUST check `scope` paths against `capstone`'s real root (rejecting path traversal or symlinks escaping `capstone`) and verify committed state in the respective repo (`capstone` for `scope` files, `CAPSTONE_GOVERNANCE_DIR` for `consult.json`/`brief.md`).
- **PR CI running `tools-infra:unit` vs. `deploy.yml` running `tools-infra:deploy`:** Unit tests (`tools-infra:unit`) MUST NOT depend on developer shell env vars and MUST pass cleanly in a clean environment using injected/placeholder coordinates; `deploy.yml` reads `secrets.AWS_DEMO_ACCOUNT_ID`, `secrets.AWS_DEMO_ZONE_ID`, and `secrets.AWS_DEMO_ZONE_NAME` from the `demo` GitHub environment, so GitHub masks them in the public Actions logs.
- **Generated `erd.md` files and test fixtures:** Auto-generated `erd.md` files (`libs/platform/shared/{iam,fin,chat}-data/erd.md`) and test fixtures are excluded from the `## Terms` backfill so `schema-sync` output stays deterministic.
- **Intentional archived Mermaid diagrams:** `docs/architecture/agent-chat.md` (`## Superseded design`) intentionally references two archived baseline diagrams (`f1db8426`, `c9df6334`); those keep their `Archives` folder in Mermaid Chart while switching their link format to `https://mermaid.ai/d/<documentID>`.
- **Pre-public Git history rewrite:** History rewriting (`git filter-repo`) is strictly human-only (Constitution §Development Workflow & Quality Gates) and runs as an explicit owner runbook step in `quickstart.md` after Spec 015 merges to `main`, never by an automated agent.

---

## Requirements

### Functional Requirements

- **FR-001 (Front Door & Positioning):** Root `README.md` MUST open with architecture-depth positioning for frontend and platform engineering on agentic, LLM-driven systems (conveying senior engineering depth through system substance with zero personal job-search framing), state *"Live demo shown on request"* (with zero clickable live demo URLs), and route visitors by audience to `docs/start-here.md`, `docs/architecture/README.md`, `docs/competencies.md`, and `docs/walkthrough/developer-setup.md`.
- **FR-002 (Start Here & Decision One-Pagers, `#153`):** The repository MUST provide `docs/start-here.md` and `docs/decisions/README.md` with three standalone decision one-pagers:
  1. `docs/decisions/bounded-agent-and-mcp.md` (read-only MCP tools, validated A2UI plans, action-driven writes, spend cap).
  2. `docs/decisions/multi-tenant-data-and-rls.md` (database-per-tenant, schema-as-code, PostgreSQL RLS, unit-of-work orchestrator, audit trail).
  3. `docs/decisions/runtime-micro-frontends-and-design-system.md` (Module Federation, static registry, immutable S3/CloudFront releases, runtime-selectable WCAG 2.2 AA design system).
- **FR-003 (Status Taxonomy):** Every public doc (`README.md`, `docs/README.md`, `docs/competencies.md`, `docs/limitations-and-roadmap.md`, `docs/glossary.md`, `docs/architecture/*.md`, `packages/README.md`, and all 49 project `README.md` files) MUST use only the status taxonomy **`Built` / `In Progress` / `Planned`** (with `docs/competencies.md` as the single home for item statuses and target estimates and `docs/README.md` for summary counts), with zero references to `12-1`, `Later`, or `due on 2026-12-01`.
- **FR-004 (Scannable Markdown Standard):** Every doc created or updated in Spec 015 MUST follow `contracts/docs-topology-and-formatting.md`: 1–2 sentence lead summary, `---` horizontal rules before every `##` section, short paragraphs (at most 4 lines), tables/lists over walls of prose, and bottom-placed terminology following `AGENTS.md` §5 (an optional `## Terms` section for 1–5 specialized local terms plus a one-sentence glossary/hub link, or that link alone when zero local terms are introduced).
- **FR-005 (Remove Private Files from Tracking, `#387`):** `docs/industry-alignment.md`, `docs/walkthrough/presentation-script.md`, and `docs/walkthrough/using-the-demo.md` MUST be removed from Git tracking in `capstone` (while preserving the owner's local copies in `private/`, excluded locally (`.git/info/exclude`)), and zero tracked files outside `specs/015-docs-by-audience/**` may link to or reference them (as `SC-002`).
- **FR-006 (Scrub Live Demo URL & Cloud Identifiers from Public Docs):** Every tracked public doc and core spec (`README.md`, `docs/**`, `specs/001-*`..`specs/015-*`, `tools/infra/README.md`) MUST have zero occurrences of the live demo domain (`$AWS_DEMO_ZONE_NAME`), live AWS account ID (`$AWS_DEMO_ACCOUNT_ID`), or Route 53 hosted zone ID (`$AWS_DEMO_ZONE_ID`), replaced by `<demo-domain>`, `<demo-root-domain>`, `<aws-account-id>`, and `<hosted-zone-id>` where architecture/CDK docs describe custom-domain or AWS resource layout.
- **FR-007 (Parameterize `tools-infra` Deployment Coordinates):** `tools/infra/src/names.ts`, `tools/infra/package.json` (`bootstrap`), and `.github/workflows/deploy.yml` MUST read the AWS account ID (`AWS_DEMO_ACCOUNT_ID`), Route 53 hosted zone ID (`AWS_DEMO_ZONE_ID`), and root domain (`AWS_DEMO_ZONE_NAME`) from environment variables / GitHub `demo` environment secrets (`secrets.AWS_DEMO_*`) per `contracts/infra-env-coordinates.md`, with fail-fast validation and placeholder test values in `tools/infra/src/tests/`; the `deploy` job MUST set no `environment.url` and no job-level `outputs:`, mask each stack output with `::add-mask::`, and upload only the SBOM.
- **FR-008 (Mermaid Chart Folder Hygiene & Public URL Format):** All 16 active diagrams in Mermaid Chart `Drafts` MUST be moved to their domain folders without `[DRAFT: ...]`, the 2 stale unlinked drafts (`3883f104`, `37731df8`) MUST be moved to `Archives` with `[ARCHIVED: ...]`, diagram sources containing the live demo domain MUST be updated to `<demo-domain>`, and every active public doc MUST link `[View in Mermaid Chart](https://mermaid.ai/d/<documentID>)`.
- **FR-009 (Mermaid Public Visibility Owner Checklist):** `quickstart.md` MUST include a grouped table of every linked Mermaid Chart `<documentID>` so the owner can grant public access in Mermaid.ai and verify each `https://mermaid.ai/d/<documentID>` link in an incognito browser before flipping the repository public.
- **FR-010 (Governance Archive Layout):** All tracked AI working/governance files matching the archive globs (`specs/*/critique-runs/**`, `specs/*/consults/**`, `consults/**`, `specs/**/reviews/**`, `specs/*/checklists/**`, `specs/*/issues/**`, `specs/*/{critique,handoff,resolution}.md`, `docs/issues/**`; 1,054 tracked files / 141.02 MiB at `ff579f2`; 1,153 files / 152.36 MiB migrated at `f7be87e`) MUST be migrated to the private `capstone-governance-logs` repository using the identical relative path layout (`contracts/governance-logs-layout.md`) and removed from `capstone`'s working tree.
- **FR-011 (`tools-review` Governance Root Support):** `tools/review` (`critique-run`, `critique-verify`, `critique-skip`, `consult-run`) MUST resolve governance outputs (`critique.md`, `critique.md.lock`, `critique-runs/`, consult folders) inside `<capstone-root>/.governance` (overridable via `CAPSTONE_GOVERNANCE_DIR`) while reading spec design docs, `constitution.md`, and consult `scope` files from `capstone`, requiring clean committed state in `$GOV_DIR` on `critique-verify --update-status` and `consult-run`.
- **FR-012 (`.agents/hooks/` Governance Root Support):** `.agents/hooks/gate-open.sh`, `.agents/hooks/approval.sh`, and `.agents/hooks/session-handoff.sh` MUST resolve critique locks, open `critique.md` gates, exchange turn gates/plans, and branch `handoff.md` (`Capstone-Commit: <sha>`) from `<capstone-root>/.governance` (or `CAPSTONE_GOVERNANCE_DIR`), map `$GOV_DIR` writes back to `capstone`'s `gov:<rel>` approval check (keeping `critique.md` and `handoff.md` gated while allowing exchange turn writes), support Phase 1 → Phase 2 dual-read transition (removed in Phase 6), fail closed on misconfigured owner environments, and degrade cleanly on external clones. Every writer of governance files (`AGENTS.md` and the eight skills in `T005a`) MUST create, update, and commit them only under `$GOV_DIR`; after `T024a`, `gate-open.sh` MUST refuse writes to governance paths inside `capstone` and `.githooks/pre-commit` MUST refuse commits that stage them.
- **FR-013 (Pre-Public History Rewrite & Path A Publication Runbook):** `quickstart.md` §5 MUST provide a human-only, single-invocation `git filter-repo` runbook (combining path removal + env-driven `--replace-text` / `--replace-message`, saving `.git/filter-repo/commit-map` into `capstone-governance-logs`, fail-closed verification across all commits, and Path A publication to a fresh public GitHub repository with OIDC/CI/environment re-wiring checklist).
- **FR-014 (Topic-Grouped ADRs, `#295`):** `docs/adr/` MUST be renamed to `docs/adrs/`; all 103 existing ADRs (`0001`–`0104`, `0082` unused) MUST be moved into `docs/adrs/records/<topic>/NNNN-*.md` across the 11 concept topics specified in `contracts/adr-topic-structure.md`, keeping original records immutable and creating 11 semantically named `docs/adrs/<topic>-000.md` entry files summarizing each decision thread's current effective rule and linking original + amending/superseding records.
- **FR-015 (ADR Topic Verification Test, Link Check & CI Enforcement, `#295`):** `tools/lint` MUST include `tools/lint/src/docs/adr-topics.ts` (`validateAdrTopics`, run via `tools-lint:unit` and wired explicitly into `.github/workflows/ci.yml` so docs-only PRs touching `docs/adrs/**` always verify it) plus `tools/lint/src/docs/markdown-links.ts` (`tools-lint:check-links`) verifying relative Markdown links across `README.md`, `AGENTS.md`, `docs/**`, `packages/README.md`, and all 49 project `README.md` files.
- **FR-016 (Update ADR Cross-References):** Every internal reference across `README.md`, `AGENTS.md`, `docs/**`, `apps/**`, `libs/**`, `tools/**`, `specs/001-*`..`specs/014-*`, and non-Markdown code comments pointing to `docs/adr/NNNN-*.md` MUST be updated to `docs/adrs/records/<topic>/NNNN-*.md` (or `docs/adrs/<topic>-000.md` where linking the topic hub).
- **FR-017 (Missing Project README Mermaid Diagrams, `#14`):** All 9 Nx project `README.md` files currently lacking a Mermaid diagram (`apps/platform/{chat,data-mcp,db-migrate}/e2e`, `apps/web/ui/host/e2e`, `libs/platform/shared/logging`, `tools/{design-tokens,lint,test/common,workspace/generators}`) MUST each receive an accurate module/flow Mermaid diagram uploaded to its Mermaid Chart domain folder and linked via `https://mermaid.ai/d/<documentID>`.
- **FR-018 (`## Terms` Backfill & Terminology Curation, `#152`, `#395`):** All 48 hand-authored public files missing `## Terms` (44 ADRs + `docs/architecture/audit-standard.md`, `docs/testing/strategy.md`, `docs/tooling/README.md`, `packages/README.md`) MUST each gain a concise `## Terms` section, while `AGENTS.md` §5, `docs/glossary.md` (curated to cross-cutting repo-specific terms + `## Domain glossaries`), domain hubs, front-door docs, and all 49 project READMEs follow the Senior-Engineer Stranger Test and all 103 ADR decision records retain their `## Terms` sections as written under the one-time ADR 0001 editorial exception.
- **FR-019 (Competency Register & Design Doc Alignment, `#154`):** `docs/competencies.md`, `docs/README.md`, `docs/architecture/*.md`, `docs/limitations-and-roadmap.md`, and the 49 project `README.md` files (`## Competencies` `### Implemented` / `### Planned` linked to register items) MUST be aligned with `main` so item counts, status summaries, and evidence notes match merged code accurately.
- **FR-020 (Obsidian & Graphify Local-Only Policy, `#371`):** `.gitignore` MUST ignore `.obsidian/`, tracked docs MUST contain zero Obsidian wikilinks (`[[...]]`), and `docs/tooling/README.md` MUST document optional local Obsidian + `graphify` usage.
- **FR-021 (Spin Out Post-v1 Tooling Follow-Ups):** One GitHub Backlog issue MUST be created capturing the 3 code-heavy post-v1 items deferred from `#111` (`tools-lint` front-matter/broken-link checker, `milestone finish` contract promotion, generated static docs site evaluation). Spec 015 builds the local `tools-lint:check-links` (run in `T013` and `T025`); wiring repo-wide link checking and front-matter linting into CI stays in that Backlog issue (`T024`).
- **FR-022 (Workflow Docs Alignment):** `docs/ai-workflow/{README,process,agent-exchange,owner-communication}.md` and `tools/review/README.md` MUST be updated to document `CAPSTONE_GOVERNANCE_DIR` and the split between public `capstone` design docs and private `capstone-governance-logs`.

### Non-Functional & Privacy Requirements

- **NFR-001 (Zero Private Notes or Job-Search Framing):** No tracked file in `capstone` (including Spec 015's own files) may reference personal job-search notes, interview talk tracks, private career context, or contents/filenames inside `private/` (Spec 015 may name the three tracked paths being removed from `docs/` under `#387`, without referencing any `private/` filename).
- **NFR-002 (Standard GitHub-Flavored Markdown):** Every tracked doc MUST render cleanly in GitHub's native web viewer with zero custom build plugins or proprietary syntax.
- **NFR-003 (Zero Broken Internal Links):** All relative Markdown links across `README.md`, `AGENTS.md`, `docs/**`, `packages/README.md`, and all 49 Nx project `README.md` files MUST resolve to existing tracked files (verified by `tools-lint:check-links`).

---

## Success Criteria

- **SC-001 (60-Second Front-Door Clarity):** `README.md`, `docs/start-here.md`, and `docs/decisions/` (3 one-pagers, each ≤ 100 lines) pass scannability review, use only `Built` / `In Progress` / `Planned`, state *"Live demo shown on request"*, and have 0 broken links.
- **SC-002 (Zero Operational & Private Leaks):** Automated grep in `quickstart.md` §1.3 returns **0 matches** across **all** tracked files (including Spec 015) for `$AWS_DEMO_ACCOUNT_ID`, `$AWS_DEMO_ZONE_ID`, and `$AWS_DEMO_ZONE_NAME` (owner-run), **0 matches** outside `specs/015-docs-by-audience/**` for the three removed `#387` filenames, `due on 2026-12-01`, and `mermaid.ai/app/projects/`, and **0 matches** across all tracked Markdown files outside `specs/015-docs-by-audience/**` and immutable `docs/adrs/records/**` for `\b12-1\b` or status column `| Later |`.
- **SC-003 (Parameterized Infra Passes CI Checks):** `pnpm nx run-many -p tools-infra -t lint typecheck typecheck-unit unit typecheck-functional functional` passes cleanly with unset AWS env vars, `deploy.yml` reads the coordinates as `demo` environment secrets (`secrets.AWS_DEMO_*`), runs `tools-infra:check-env` before `configure-aws-credentials`, sets no `environment.url`, masks its stack outputs, and uploads only the SBOM, and `tools-infra` fail-fast validation tests cover missing/invalid `AWS_DEMO_ACCOUNT_ID`, `AWS_DEMO_ZONE_ID`, and `AWS_DEMO_ZONE_NAME`.
- **SC-004 (Governance Decoupling Verified):** `pnpm nx run-many -p tools-review -t lint typecheck typecheck-unit unit typecheck-functional functional` and `.agents/hooks/` tests pass against a nested `.governance/` checkout, fail closed when misconfigured, degrade cleanly on external clones, gate `critique.md`/`handoff.md` writes inside `.governance/`, refuse governance paths inside `capstone` after `T024a` (`gate-open.sh` and `.githooks/pre-commit`), and leave 0 governance files tracked in `capstone`.
- **SC-005 (Clone Size & Publication Hygiene Target):** After the owner runs the `quickstart.md` §5 single-pass `git filter-repo` + Path A fresh-public-repo runbook, the rewritten history it publishes (`main` + tags only) targets under **15 MB** packed (down from ~150 MB), measured in §5 Step 4 after every other ref is pruned; over 15 MB, Step 4 prints a `WARN` line and the owner decides whether to publish, instead of the runbook stopping publication. The public `capstone` repository has 0 governance logs, 0 operational IDs, and 0 lingering `refs/pull/*`.
- **SC-006 (ADR Topic & Link Integrity):** `pnpm nx run tools-lint:unit` (wired in `ci.yml`) passes `adr-topics.unit.ts` confirming all 103 ADRs are mapped 1-to-1 under `docs/adrs/records/<topic>/` with 11 matching `docs/adrs/<topic>-000.md` entry files, and `pnpm nx run tools-lint:check-links` passes with 0 broken relative links across `README.md`, `AGENTS.md`, `docs/**`, `packages/README.md`, and all 49 project `README.md` files (file/folder target resolution; heading anchors verified separately with 0 broken anchors across all tracked Markdown, with CI enforcement deferred to `T024`), and `git grep -nF 'docs/adr/' -- . ':!specs/015-docs-by-audience/**' ':!docs/adrs/records/workspace-and-boundaries/0001-record-architecture-decisions.md'` finds 0 matches (ADR 0001 is immutable and quotes the old `docs/adr/NNNN-kebab-title.md` pattern).
- **SC-007 (100% Project README Diagrams & `## Terms` Coverage):** 49 of 49 Nx project `README.md` files have a Mermaid diagram + `https://mermaid.ai/d/<documentID>` link, and 48 of 48 target hand-authored docs/ADRs have a `## Terms` section, with `docs/glossary.md`, hubs, front-door docs, and all 49 project READMEs trimmed to the `AGENTS.md` §5 Senior-Engineer Stranger Test (`#395`).
- **SC-008 (Mermaid Chart Hygiene):** Mermaid Chart `Drafts` and `Personal` contain **0** active capstone diagrams, and 100% of `mermaid.ai` links in tracked public docs use `https://mermaid.ai/d/<documentID>`.
- **SC-009 (Obsidian Hygiene):** `.obsidian/` is in `.gitignore` and tracked docs contain **0** Obsidian wikilinks (`[[...]]`) outside fenced code blocks and inline code spans.
