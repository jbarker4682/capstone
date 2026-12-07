# Research & Baseline Inventory: Docs by Audience (Spec 015)

**Branch:** `015-docs-by-audience`  
**Date:** 2026-12-03  
**Scope:** Factual repo inventory and technical research backing `spec.md`, `plan.md`, `data-model.md`, `contracts/`, `quickstart.md`, and `tasks.md`.

---

## Terms

- **ADR (Architecture Decision Record):** a numbered markdown record under `docs/adrs/records/<topic>/` (formerly flat `docs/adr/`) documenting a binding architectural or workflow choice, alternatives considered, and consequences (ADR 0001).
- **Governance archive (`capstone-governance-logs`):** a separate, private GitHub repository holding AI working records (`critique-runs/`, `consults/`, `reviews/`, `checklists/`, `handoff.md`, `resolution.md`, `critique.md`, `docs/issues/`) so the public `capstone` repository stays small, readable, and free of multi-megabyte raw LLM payloads.
- **`CAPSTONE_GOVERNANCE_DIR`:** optional environment variable overriding the default nested governance checkout path (`<capstone-root>/.governance/`, gitignored) used by `tools-review` and `.agents/hooks/`.
- **Excluded locally (`.git/info/exclude`):** ignored by the checkout's own untracked ignore list rather than the tracked `.gitignore`; `private/` is excluded this way.
- **GitHub environment secret (`secrets.*`):** an encrypted value stored on a GitHub Actions environment (here `demo`); GitHub masks secret values in workflow logs, while GitHub's page on environment variables (`vars.*`) states no masking for them.
- **`size-pack`:** the size in KiB of the repository's packed history, printed by `git count-objects -v`; it counts every past version of every file, not only the current working tree.
- **Mermaid Chart (`mermaid.ai`):** the diagram hosting service backing the repository's inline Mermaid diagrams; workspace edit URLs use `/app/projects/<projectID>/diagrams/<documentID>/version/v0.1/edit`, while public view URLs use `https://mermaid.ai/d/<documentID>`.
- **Pre-public history rewrite (`git filter-repo`):** a one-time, owner-executed Git history rewrite run before flipping the repository public, removing historical governance payloads and sensitive operational identifiers from past commits.
- **Public hygiene:** removing private notes, live demo URLs, raw cloud account/DNS identifiers, and internal planning labels from every tracked public file.
- **Scannable Markdown:** documentation structured for fast comprehension—1–2 sentence lead summaries, short paragraphs (at most 4 lines), `---` horizontal rules before every `##` section, tables and bullet lists over dense prose, and bottom-placed terminology (`## Terms` only for 1–5 specialized local terms, else a one-sentence glossary/hub link).
- **Ref pruning:** deleting from the rewritten mirror clone every Git ref that will not be published (every branch but `main`, every `refs/pull/*` ref; tags stay), so its size counts only what is pushed.
- **`WARN` line:** a message `quickstart.md` §5 Step 4 prints when the rewritten history misses the 15 MB size target; unlike a `FAIL` line, it does not stop the runbook, and the owner decides whether to publish.

---

## 1. Documentation Surface & Audience Findings

### Current Pain Points Audited on `main` (`deb4652`)

1. **Fragmented entry points:** Root `README.md`, `docs/README.md`, `docs/architecture/README.md`, `docs/competencies.md`, and `docs/walkthrough/README.md` overlap without clear audience routing (first-time reviewer vs. architect vs. developer).
2. **Dense, dated prose:** `docs/competencies.md` (80 KB) mixes C4 diagrams, prose walls, stale `"12-1"` / `"due on 2026-12-01"` deadline status labels, and branch-in-progress notes (`"left: the Batch 0 merge"`).
3. **Private and demo-specific leaks in tracked files:**
   - Three owner-private operational/talk-track guides live in tracked paths: `docs/industry-alignment.md`, `docs/walkthrough/presentation-script.md`, and `docs/walkthrough/using-the-demo.md`.
   - Clickable live demo URLs, sign-in copy-paste snippets, and C4 edge labels appear across public docs (`README.md`, `docs/README.md`, `docs/competencies.md`, `docs/glossary.md`, `docs/architecture/README.md`, `docs/architecture/demo-sign-in.md`, `docs/adr/0091-demo-domain-and-cognito-sign-in.md`, `tools/infra/README.md`).
   - Raw AWS account ID, Route 53 hosted zone ID, and live demo root domain appear in both docs/specs and executable code (`tools/infra/src/names.ts`, `tools/infra/package.json`, `.github/workflows/deploy.yml`, and `tools/infra/src/tests/`).
   - Internal milestone labels (`12-1`, `due on 2026-12-01`) appear across `README.md`, `docs/README.md`, `docs/competencies.md`, `docs/limitations-and-roadmap.md`, `docs/glossary.md`, and `specs/014-demo-login/`.
4. **Repository bloat from AI governance logs:** 1,054 tracked AI working files total **141.02 MiB** (147.87 MB; plus 23 gitignored files on disk) — ~94% of the repository working tree, polluting search results, diffs, and clone size.
5. **Flat ADR directory:** 103 numbered ADRs (`0001`–`0104`, with `0082` unused) sit in one flat folder (`docs/adr/`), forcing readers to chase supersession/amendment chains manually across dozens of files.
6. **Remaining backfill gaps from Batch A (`#194`):**
   - 9 of 49 Nx project `README.md` files lack a Mermaid module/flow diagram (`#14`).
   - 48 hand-authored public docs/ADRs (44 ADRs, 3 docs under `docs/`, `packages/README.md`) lack `## Terms` (`#152`).
   - 16 Mermaid Chart diagrams remain in `Drafts` (all 16 linked in active docs) plus 2 unlinked stale drafts, and all 60 active links use workspace `/edit` URLs instead of stable public `/d/<documentID>` URLs.

---

## 2. AI Governance Archive Sizing & Code Touch Points

### Exact File & Byte Breakdown (Verified at `ff579f2`, 2026-12-03)

- **Tracked baseline (`git ls-files` at `ff579f2`):** **1,054 tracked files, 141.02 MiB** (147.87 MB). *(On-disk working tree adds 23 gitignored files / 0.78 MB, and grows with each Spec 015 Phase 0–1 exchange/critique file until Phase 2 migrates the full tracked set.)*
- **Actual Phase 2 migrated manifest (`T008` at `f7be87e`):** **1,153 tracked files, 152.36 MiB** — 1,152 copied at their identical relative path plus `specs/015-docs-by-audience/handoff.md` archived as `specs/015-docs-by-audience/handoff-at-b1fc4b7.md` beside the live stamped hand-off, 33 branch hand-offs stamped with `Capstone-Commit: <sha>` (excluding the consult planning doc `specs/011-agent-chat-app/consults/t059-schema-change-test/handoff.md`), and root `.ignore` (`specs/*/critique-runs/`) + `.gitignore` (`*.log`) added in `$GOV_DIR`.

| Category | Paths in `capstone` | On-Disk Files | On-Disk Size (MiB) | Destination |
|---|---|---:|---:|---|
| Raw critique runs | `specs/*/critique-runs/**` | 284 | 83.80 | `capstone-governance-logs` |
| Design consults | `specs/*/consults/**`, `consults/**` | 138 | 48.95 | `capstone-governance-logs` |
| Agent exchange turns | `specs/**/reviews/**`, `docs/issues/**/reviews/**` | 541 | 7.82 | `capstone-governance-logs` |
| Spec governance records | `specs/*/critique.md`, `specs/*/handoff.md`, `specs/*/resolution.md`, `specs/*/issues/**` | 72 | 1.04 | `capstone-governance-logs` |
| Standalone issue records | `docs/issues/**` (non-`reviews/` files) | 30 | 0.14 | `capstone-governance-logs` |
| Review checklists | `specs/*/checklists/**` | 13 | 0.02 | `capstone-governance-logs` |
| **Tracked total (`git ls-files` at `ff579f2`)** | **All tracked AI working / governance artifacts** | **1,054** | **141.02** | **Private `capstone-governance-logs`** |

**Clone-size target (`SC-005`):** the ~94% figure above is the governance share of the working tree. The under-15 MB target is measured after the rewrite, on the rewritten repository's pack (`size-pack`, pack history included, such as lockfile churn and binary files), counting only `main` + tags, the refs Path A publishes: `quickstart.md` §5 Step 4 first prunes every other ref (a mirror clone also carries `refs/pull/*` and branches), and prints a `WARN` line, not a `FAIL`, if the target is not met, so the owner decides whether to publish.

**Kept public in `capstone`:**
- Core Spec Kit design documents under `specs/001-*` through `specs/015-*`: `spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `research.md`, `quickstart.md`, and `contracts/*.md` (sanitized of raw account IDs, live demo URLs, and private references).
- `docs/ai-workflow/` (public documentation of the multi-agent engineering workflow itself, updated to reference `CAPSTONE_GOVERNANCE_DIR` / `capstone-governance-logs`).

### Exact Tooling & Hook Touch Points Audited

| File | Current Behavior | Required Update |
|---|---|---|
| `tools/review/src/critique.ts` | Reads/writes `critique.md`, `critique.md.lock`, and `critique-runs/<ts>/` inside `<specDir>` in `capstone` (`:298`, `:335`, `:347`, `:423`, `:495`, `:512`). | Keep reading/hashing spec artifacts + `.specify/memory/constitution.md` from `capstone`; read/write `critique.md`, `critique.md.lock`, and `critique-runs/` under `<CAPSTONE_GOVERNANCE_DIR>/specs/<spec>/`. |
| `tools/review/src/consult-run.ts` | Reads `consult.json`/`brief.md` and `scope` paths inside one `root`, checking `git status` against that same `root` (`:66-157`). | Accept a consult directory inside `CAPSTONE_GOVERNANCE_DIR`; resolve `scope` paths and `git status` for scope files against `capstone` root, while writing `round-*.json`, `synthesis.md`, `raw/`, and lock inside `CAPSTONE_GOVERNANCE_DIR`. |
| `.agents/hooks/gate-open.sh` | Scans `$top/specs/*/critique.md.lock`, `$top/specs/<spec>/critique.md`, `$top/specs/<spec>/reviews/*/`, and `$top/docs/issues/` (`:48-70`); maps target paths via `git -C "$d" rev-parse --show-toplevel` (`:282`) and skips approval check if no `approval.sh` exists (`:298`). | Resolve `GOV_DIR="${CAPSTONE_GOVERNANCE_DIR:-$top/.governance}"` via shared side-effect-free `.agents/hooks/gov.sh`; map writes under `$GOV_DIR` back to `capstone`'s `$top` as `gov:<rel>` before checking gates and `approval.sh`; keep `critique.md` and `handoff.md` gated (only exchange turn files, atomic `.[0-9][0-9]-*.md.tmp` turn temp files, & `.agents/plans/*` bypass); support Phase 1–2 dual-read (removed in `T024a`); fail closed if `CAPSTONE_GOVERNANCE_DIR` is explicitly set or `.agents/approvals/*.json` exists while `$GOV_DIR` is absent. |
| `.agents/hooks/approval.sh` | Discovers plan files in `$top/.agents/plans/<key>/*.md`, `$top/specs/**/reviews/*/[0-9][0-9]-*.md`, and `$top/docs/issues/**/reviews/*/[0-9][0-9]-*.md` (`:40-75`). | Discover exchange turn plan files inside `$GOV_DIR` alongside `$top/.agents/plans/<key>/*.md`; store canonical `gov:<rel>` paths and `govHead` dual-repository commit stamping alongside `head`, and verify SHA-256 against `$GOV_DIR/<rel>`; accept legacy unprefixed review plan paths with `$top` → `$GOV_DIR` fallback during Phase 1–2 dual-read (removed in `T024a`). |
| `.agents/hooks/session-handoff.sh` | Uses `git ls-files` in `$top` for `specs/<branch>/handoff.md` and `*/issues/<slug>/handoff.md` (`:25-33`). | Locate `handoff.md` inside `$GOV_DIR` (with `$top` dual-read fallback before `T024a`); read `Capstone-Commit: <sha>` header (stamped by `.claude/skills/{handoff,milestone}/SKILL.md` and `T008`), verify `git cat-file -e "$sha^{commit}"` before running `git log --oneline "$sha..HEAD"`, and degrade to the plain path if absent or rewritten. |
| `.agents/hooks/no-raw-runs.sh` | Blocks searches into `critique-runs`. | Keep active and extend `covers()` to guard `$GOV_DIR` and `$GOV_DIR/specs*` (paired with `.governance/.ignore` for ripgrep). |
| `.agents/exchange/wait-turn.sh` | Takes `<exchange folder>` argument directly. | Already path-agnostic; no code change required (update usage examples in `docs/ai-workflow/agent-exchange.md`). |

**Design Decision:** Default `GOV_DIR` to a gitignored nested checkout `<capstone-root>/.governance/` (keeping governance logs inside both Claude Code and Antigravity workspace writable roots with zero extra permissions), with `CAPSTONE_GOVERNANCE_DIR` as an optional override. Fail fast in `tools-review` when `GOV_DIR` is absent; in `.agents/hooks/`, fail closed when `CAPSTONE_GOVERNANCE_DIR` is explicitly set or `.agents/approvals/*.json` exists locally (the latter from `T024a` on; before it, a missing `.governance/` with `CAPSTONE_GOVERNANCE_DIR` unset falls back to `capstone`), and degrade cleanly to 0 gates only on true external public clones.

---

## 3. Infrastructure Deployment Coordinates Audit (`tools/infra` + `.github/workflows/deploy.yml`)

### Hardcoded Operational Identifiers Found

| Identifier | Current Source | Locations in Code / CI | Replacement |
|---|---|---|---|
| AWS account ID | Hardcoded 12-digit ID (`names.ts:4`) | `tools/infra/src/names.ts:4`, `tools/infra/package.json:31`, `.github/workflows/deploy.yml:340`, 4 unit tests in `tools/infra/src/tests/` (`github-oidc-stack.unit.ts`, `demo-stack.unit.ts`, `verify-guardrails.unit.ts`, `deploy-workflow.unit.ts`), plus `tools/infra/README.md`, `docs/adr/0062-*.md`, `specs/013-ci-deploy/*`. | Env var `AWS_DEMO_ACCOUNT_ID` (GitHub `demo` env secret `secrets.AWS_DEMO_ACCOUNT_ID`); placeholder `123456789012` in unit tests; `<aws-account-id>` in docs/specs. |
| Route 53 hosted zone ID | Hardcoded zone ID (`names.ts:25`) | `tools/infra/src/names.ts:25`, `tools/infra/src/tests/demo-stack.unit.ts`, `tools/infra/README.md`. | Env var `AWS_DEMO_ZONE_ID` (GitHub `demo` env secret `secrets.AWS_DEMO_ZONE_ID`); placeholder `Z00000000000000000000` in unit tests; `<hosted-zone-id>` in docs/specs. |
| Demo root domain | Hardcoded domain (`names.ts:26-29`) | `tools/infra/src/names.ts:26-29`, `tools/infra/src/demo-stack.ts:234` (JSDoc comment), `tools/infra/src/tests/demo-stack.unit.ts`, plus public docs (`README.md`, `docs/README.md`, `docs/competencies.md`, `docs/glossary.md`, `docs/architecture/{README,demo-sign-in}.md`, `docs/adr/0091-*.md`, `tools/infra/README.md`). | Env var `AWS_DEMO_ZONE_NAME` (GitHub `demo` env secret `secrets.AWS_DEMO_ZONE_NAME`, deriving `DEMO_HOST_NAME` and `DEMO_URL`); placeholder `example.test` in unit tests; `<demo-domain>` in architecture/infra docs; *"Live demo shown on request"* in `README.md`. |

**Exhaustive Non-Markdown Audit (Verified 2026-12-03 across `apps/`, `libs/`, `tools/`, `.github/`, `.agents/`, `.claude/`, `nx.json`, `package.json`):**
- Zero hits in `tools/deploy`, `apps/`, `libs/`, `nx.json`, `package.json`, or `.github/workflows/ci.yml`.
- Only the `deploy` job (`environment: demo`) in `.github/workflows/deploy.yml` executes `tools-infra` deploy/guardrail targets.
- Governance raw-run hits also exist in `specs/013-ci-deploy/critique-runs/*/raw/*/attempt-1/request.json` (+ one `reply.sse`) and `docs/issues/353-batch-1-chat-demo-polish/consults/plan-review/raw/*/*/attempt-1/request.json`; `T008` moves them out of `capstone` and the single-pass `git filter-repo` step strips them before publication.

**Validation rule:** Read via one small helper in `tools/infra/src/names.ts` (concrete settings reader; allowed under Constitution Principle VII). `bootstrap`, `verify-guardrails`, and `aws-check` call `readAccountId()` (requiring `AWS_DEMO_ACCOUNT_ID` matching `/^\d{12}$/`). `cdk-app.ts` (`synth`, `deploy`, `deploy-oidc`) and `check-env` (invoked in `.github/workflows/deploy.yml` before `aws-actions/configure-aws-credentials`) call `readDemoCoordinates()`, which trims `AWS_DEMO_ACCOUNT_ID` (`/^\d{12}$/`) and `AWS_DEMO_ZONE_ID` (`/^Z[A-Z0-9]+$/`), trims and lowercases `AWS_DEMO_ZONE_NAME` (valid DNS domain), and throws one combined `Error` listing every missing or invalid variable. `tools/infra/package.json`'s `bootstrap` script switches from a hardcoded URL to `node bin/bootstrap.js` (matching the existing `tools/infra/bin/*.js` ESM wrapper pattern).

**GitHub Actions source: `demo` environment secrets, not variables (owner decision, 2026-12-04, `R2-C4`):** once the repository is public, its Actions logs and uploaded artifacts are readable by any signed-in GitHub user, so `deploy.yml` reads the three coordinates as `secrets.AWS_DEMO_*`, which GitHub masks in logs. What GitHub's docs say:

- "Mask all sensitive information that is not a GitHub secret by using `::add-mask::VALUE`." ([Using secrets in GitHub Actions](https://docs.github.com/en/actions/security-guides/using-secrets-in-github-actions))
- "You must be logged in to a GitHub account to view workflow run information, including for public repositories." ([Using workflow run logs](https://docs.github.com/en/actions/monitoring-and-troubleshooting-workflows/using-workflow-run-logs))
- "Read access to the repository is required to perform these steps." ([Downloading workflow artifacts](https://docs.github.com/en/actions/managing-workflow-runs/downloading-workflow-artifacts))
- "after you mask a value, you won't be able to set that value as an output" ([Workflow commands for GitHub Actions](https://docs.github.com/en/actions/using-workflows/workflow-commands-for-github-actions))

So the `deploy` job also masks each value in `Read the stack outputs` (`::add-mask::`, then `$GITHUB_OUTPUT` for later steps in the same job), keeps no job-level `outputs:`, drops `environment.url` (which published the live URL on the Deployments page), and uploads only `dist/reports/sbom.cdx.json`, leaving the smoke test's reports and failure traces, which hold the live `CLOUDFRONT_URL`, on the runner.

### Publication Audit Facts (Critique Round 3, Verified 2026-12-04)

- **`cdk deploy` output:** the `CloudFrontUrl` stack output is `DEMO_URL`, not a `*.cloudfront.net` host: `new CfnOutput(this, 'CloudFrontUrl', { value: DEMO_URL });` (`tools/infra/src/demo-stack.ts:715`), with `DEMO_HOST_NAME = demo.${DEMO_ZONE_NAME}` and `DEMO_URL = https://${DEMO_HOST_NAME}` (`tools/infra/src/names.ts:28-29`). GitHub masks it through the `AWS_DEMO_ZONE_NAME` secret only when the stored secret matches the printed value, and `tools-infra` lowercases the zone name, so the secret must be stored lowercase (`quickstart.md` §2.2, `contracts/infra-env-coordinates.md` §1).
- **The three `#387` docs were never renamed:** each was added twice at the same path (`b910747` or `e5d383b`, then revert `ff579f2`), so the §5 Step 4 path check over their current paths covers their whole history.
- **No governance logs under older paths:** of the 3,266 paths ever in history, 1,115 match the `quickstart.md` §5 Step 4 governance globs; the 26 other paths whose names suggest review or exchange work are ADRs, spec 008's design documents, docs and settings, not logs. `.agents/plans/`, `.agents/approvals/` and `private/` were never tracked, and the one removed root note, `todos.md`, is a tooling to-do list.

---

## 4. Complete 103-ADR Topic Partition (`#295`)

Following the owner's 2026-12-03 Option C refinement of `#295`, `docs/adr/` is renamed to `docs/adrs/`. All 103 existing ADRs (`0001`–`0104`; `0082` is unused) partition into **11 non-overlapping concept topics**, with semantically named entry files at `docs/adrs/<topic>-000.md` and immutable numbered records under `docs/adrs/records/<topic>/NNNN-*.md`, verified programmatically (`103 total, 103 unique, 0 missing, 0 extra`). `docs/adrs/0000-template.md` and `docs/adrs/README.md` stay at the root of `docs/adrs/`.

| # | Topic Entry File (`docs/adrs/<topic>-000.md`) | Count | ADR Numbers in `records/<topic>/` |
|---|---|---:|---|
| 1 | `workspace-and-boundaries-000.md` | 12 | 0001, 0002, 0003, 0007, 0008, 0020, 0024, 0025, 0026, 0027, 0030, 0050 |
| 2 | `tooling-and-build-000.md` | 8 | 0004, 0005, 0011, 0013, 0014, 0023, 0028, 0083 |
| 3 | `frontend-and-federation-000.md` | 7 | 0015, 0016, 0017, 0018, 0019, 0042, 0092 |
| 4 | `testing-and-quality-000.md` | 8 | 0009, 0010, 0012, 0029, 0033, 0080, 0085, 0101 |
| 5 | `data-platform-and-schema-000.md` | 15 | 0031, 0032, 0035, 0036, 0037, 0040, 0046, 0048, 0049, 0055, 0057, 0096, 0097, 0099, 0100 |
| 6 | `data-governance-and-audit-000.md` | 10 | 0034, 0038, 0039, 0056, 0067, 0070, 0073, 0090, 0095, 0098 |
| 7 | `agent-chat-and-ai-000.md` | 9 | 0041, 0069, 0074, 0075, 0076, 0078, 0081, 0088, 0093 |
| 8 | `security-and-auth-000.md` | 5 | 0043, 0077, 0086, 0089, 0091 |
| 9 | `cloud-and-delivery-000.md` | 6 | 0062, 0064, 0065, 0068, 0084, 0094 |
| 10 | `observability-000.md` | 2 | 0063, 0079 |
| 11 | `ai-assisted-workflow-000.md` | 21 | 0006, 0021, 0022, 0044, 0045, 0047, 0051, 0052, 0053, 0054, 0058, 0059, 0060, 0061, 0066, 0071, 0072, 0087, 0102, 0103, 0104 |
| | **Total** | **103** | **0001–0104 (0082 unused)** |

**Why `docs/adrs/<topic>-000.md` + `docs/adrs/records/<topic>/NNNN-*.md`:**
- Only 11 semantically named topic files sit at the root of `docs/adrs/` alongside `README.md` and `0000-template.md`.
- Naming the subfolder `records/` (Option C, owner 2026-12-03) truthfully describes its contents—both original ADRs and amending/superseding records—rather than labeling original decisions as `overrides`.
- Original numbered records stay immutable under `records/<topic>/` (ADR 0001).
- Each `<topic>-000.md` groups every decision thread (original + all amendments/supersessions) and states the **current effective rule** at the top, so readers never accidentally follow a superseded record (such as ADR 0043 or ADR 0052).
- `docs/adrs/README.md` lists topics first, followed by a chronological lookup table by ADR number.
- A lightweight unit test in `tools/lint/src/docs/tests/adr-topics.unit.ts` verifies that every ADR file sits in exactly one `records/<topic>/` folder, matches a `<topic>-000.md` entry file, is listed in both `<topic>-000.md` and `docs/adrs/README.md`, and has no duplicate ADR numbers.

---

## 5. Mermaid Chart Audit & Public URL Strategy

### Project Folders on Mermaid Chart (`mermaid.ai`)

| Folder | Project ID | Role |
|---|---|---|
| `Drafts` | `e2e18107-db9e-4528-aeab-20b68ea8975f` | Work-in-progress diagrams (target: 0 active diagrams left here) |
| `Personal` | `1fff05a1-c7ec-46d2-961d-571b6e940f06` | Default account folder (target: 0 diagrams left here) |
| `Archives` | `b85ca2d7-57c8-4966-b784-1c807233647e` | Superseded and unlinked historical diagrams |
| `Databases` | `019e3fa3-491a-446d-95a4-a2e6bb9aab67` | Data domains, schema-sync, migrations, audit |
| `System Design` | `00763775-6f08-46b7-957a-ab91f8617feb` | C4 context/container, tracing, platform overview |
| `Security` | `a3740adb-cd94-4d9a-953e-2d5bd2273f89` | Secrets, sign-in, Cognito, auth flows |
| `Frontend` | `12477b8d-7bf0-4e96-ab83-ebecb76e0444` | Host, micro-frontends, design system, web telemetry |
| `AI` | `3e2e1641-d7a4-45da-9e20-85de4b2ee777` | Model contracts, AI providers, review/workflow tooling |
| `Testing` | `95ec5ebc-42b1-41ee-9a8d-039ccdc18578` | Test tools, e2e suites, observability checks |
| `CI/CD` | `621f6f0c-5f3c-4c49-ad2a-10a22603c5f8` | Build, deploy, infra, pipelines |
| `Backend` | `ffa512e8-402c-428a-a06d-b5115cf1525b` | Chat service, data-mcp, parameters, backend telemetry |

### Diagrams Requiring Move / Rename / Archive (18 Total)

| Action | Document ID | Current Location & Title | Target Folder & Title |
|---|---|---|---|
| Move | `8abc378c-6acb-4248-a1a0-647993441329` | `Drafts`: `[Data - Identity] iam baseline migration order · ADR 0100` | `Databases` (keep title) |
| Move + rename | `7abd41b9-04b1-4f03-b4d6-a058dc7981c3` | `Drafts`: `[DRAFT: Data - Identity] Roles declared in the schema DSL · spec-014` | `Databases`: `[Data - Identity] Roles declared in the schema DSL · spec-014` |
| Move + rename | `d2928fec-6b0d-4bee-9b7a-344057a18eb1` | `Drafts`: `[DRAFT: System Design - Overview] Capstone architecture · spec-012` | `System Design`: `[System Design - Overview] Capstone architecture · spec-015` |
| Move + rename | `4f0e4c82-1d90-4058-bd4f-e1f2fd2bdd0b` | `Drafts`: `[DRAFT: System Design - Overview] System context (C4 level 1) · #111` | `System Design`: `[System Design - Overview] System context (C4 level 1) · spec-015` |
| Move + rename | `013a99bc-83b3-4abd-8b01-8bfe93dda1f3` | `Drafts`: `[DRAFT: Security - Secrets] Each secret, token and key from creation to use · spec-014` | `Security`: `[Security - Secrets] Each secret, token and key from creation to use · spec-014` |
| Move + rename | `d95bb160-e7b9-4c23-a142-af7c15668f55` | `Drafts`: `[DRAFT: Cloud - Identity] Sign-in with the code flow and PKCE · spec-014` | `Security`: `[Security - Identity] Sign-in with the code flow and PKCE · spec-014` |
| Move + rename | `dabe5e13-081a-4188-b65c-e43b29c1639e` | `Drafts`: `[DRAFT: Cloud - Identity] Demo domain and certificate pieces · spec-014` | `Security`: `[Security - Identity] Demo domain and certificate pieces · spec-014` |
| Move + rename | `ef45b32e-c6e4-4c94-975c-ba49259f5308` | `Drafts`: `[DRAFT: Cloud - Identity] From sign-in to the data · spec-014` | `Security`: `[Security - Identity] From sign-in to the data · spec-014` |
| Move + rename | `4dd61f9c-c92b-483b-8f1c-e4508134441b` | `Drafts`: `[DRAFT: Cloud - Identity] One-time setup versus every deploy · spec-014` | `CI/CD`: `[CI/CD - Identity] One-time setup versus every deploy · spec-014` |
| Move + rename | `a4cf7f7d-7dce-4756-98f7-fc99b351af73` | `Drafts`: `[DRAFT: Cloud - Identity] Demo sign-in infrastructure · spec-014` | `CI/CD`: `[CI/CD - Identity] Demo sign-in infrastructure · spec-014` |
| Move + rename | `7a45f902-1033-4e20-ac84-897a9e61afdc` | `Drafts`: `[DRAFT: Frontend - Design system] Design-system choice flow · spec-014` | `Frontend`: `[Frontend - Design system] Design-system choice flow · spec-014` |
| Move + rename | `54ada535-7a4c-47e9-a754-7f562ff7ce3d` | `Drafts`: `[DRAFT: Web - Host] Sign-in, session check and sign-out · spec-014` | `Frontend`: `[Frontend - Host] Sign-in, session check and sign-out · spec-014` |
| Move + rename | `09275b2e-6b14-497f-b86b-d1fff2574686` | `Drafts`: `[DRAFT: Backend - Chat Service] Session and request auth · spec-014` | `Backend`: `[Backend - Chat Service] Session and request auth · spec-014` |
| Move + rename | `0336802a-68bd-40cd-aab9-2f9d0cd6ce9e` | `Drafts`: `[DRAFT: Backend - Parameters] Parameter sources and live settings · #164` | `Backend`: `[Backend - Parameters] Parameter sources and live settings · spec-014` |
| Move + rename | `01cc94ee-588f-40d4-939b-ada729c8d708` | `Drafts`: `[DRAFT: AI Workflow - Spec Process] Stages, reviews and hand-offs · spec-013` | `AI`: `[AI - Spec Process] Stages, reviews and hand-offs · spec-015` |
| Move + rename | `b0e6f3d9-640c-47a9-a3df-a1a286113d82` | `Drafts`: `[DRAFT: AI Workflow - Spec Process] One phase, step by step · spec-013` | `AI`: `[AI - Spec Process] One phase, step by step · spec-015` |
| Archive | `3883f104-22a8-48cc-835b-f600ad4cf5f4` | `Drafts`: `[DRAFT: Data - Schema] Sync to migrate with pre-commit hook · spec-011` | `Archives`: `[ARCHIVED: Data - Schema] Sync to migrate with pre-commit hook · spec-011` |
| Archive | `37731df8-48ed-4d03-a12c-f165c81083d5` | `Personal`: `[DRAFT: Security - Secrets] Workflow` | `Archives`: `[ARCHIVED: Security - Secrets] Workflow` |

### Public Visibility & Link Format

- **Public URL format:** `https://mermaid.ai/d/<documentID>` preserves the exact `<documentID>` across folder moves and works for unauthenticated public visitors once public access is granted in the Mermaid.ai UI.
- **Automated in Spec 015:** Move all 16 active `Drafts` diagrams to domain folders, strip `[DRAFT: ...]`, archive the 2 stale drafts, update Mermaid Chart diagram source where the live demo domain appears inside diagram labels (`4f0e4c82`, `d2928fec`, `d95bb160`, `dabe5e13`, `a4cf7f7d`, `4dd61f9c`), upload diagrams for the 9 READMEs currently missing Mermaid (`#14`), upload Mermaid Chart copies for the 10 project READMEs and 5 other public-doc blocks that had an inline diagram without a chart copy (84 linked public diagrams total), and rewrite all active public doc links from `[Edit in Mermaid Chart](https://mermaid.ai/app/projects/.../diagrams/<id>/version/.../edit)` to `[View in Mermaid Chart](https://mermaid.ai/d/<id>)`.
- **Intentional archive links preserved:** `docs/architecture/agent-chat.md:323, 347` sit under `## Superseded design` and link two archived baseline diagrams (`f1db8426`, `c9df6334`); rewrite those to `/d/<id>` too so readers can view them publicly.
- **Manual owner gate before repo goes public:** `mermaid-mcp` has no API parameter to toggle public sharing; `quickstart.md` provides a grouped checklist of every linked `<documentID>` so the owner can flip public access in Mermaid.ai once and spot-check in a private browser window.

---

## 6. Backfill Inventories (`#14` & `#152`)

### Exact 9 of 49 Nx Project `README.md` Files Missing a Mermaid Diagram (`#14`)

All 49 Nx projects already have a `README.md` with a `## Terms` section. Exactly 9 lack an inline Mermaid diagram:

1. `apps/platform/chat/e2e/README.md`
2. `apps/platform/data-mcp/e2e/README.md`
3. `apps/platform/db-migrate/e2e/README.md`
4. `apps/web/ui/host/e2e/README.md`
5. `libs/platform/shared/logging/README.md`
6. `tools/design-tokens/README.md`
7. `tools/lint/README.md`
8. `tools/test/common/README.md`
9. `tools/workspace/generators/README.md`

*(Also verify `tools/build/README.md` mentions Spec 007 shell/registry alignment cleanly—confirmed lines 95–100 already reference `specs/007-shell-registry/contracts/micro-frontend.md`; format and refresh as needed during the single doc alignment pass.)*

**Phase 4 chart-copy audit (`6cf82d0`):** Beyond the 9 READMEs lacking a diagram, **10 project `README.md` files** (`apps/web/ui/design-system-sample/app`, `libs/platform/shared/{ai,ai-providers,secrets}`, `libs/runtime-agnostic/shared/{ai-models,config,secret-contracts}`, `tools/{dev,login,secrets}`) and **5 other public-doc diagram blocks** (`README.md` — 2 blocks, one moved to `docs/ai-workflow/README.md` in Phase 5 — `docs/ai-workflow/agent-exchange.md`, `docs/architecture/micro-frontends.md` block 1, and `docs/testing/strategy.md`) had an inline `mermaid` block with no Mermaid Chart copy or link. All 15 were uploaded in Phase 4 (`quickstart.md` §4.10), bringing total public `https://mermaid.ai/d/<id>` links across tracked docs to **84** (`60 + 9 + 10 + 5`).

### Exact Hand-Authored Public Docs & ADRs Missing `## Terms` (`#152`)

- **3 top-level docs:** `docs/architecture/audit-standard.md`, `docs/testing/strategy.md`, `docs/tooling/README.md`.
- **1 folder README:** `packages/README.md`.
- **44 ADRs:** `0001`–`0005`, `0007`–`0020`, `0022`, `0024`–`0036`, `0039`–`0040`, `0044`–`0047`, `0050`–`0053`, `0056`.
- **Explicitly excluded from `## Terms` backfill:** `docs/glossary.md` (is the glossary), generated `erd.md` files (`libs/platform/shared/{chat-data,fin-data,iam-data}/erd.md`), test fixtures (`a2ui-v0.9.1/README.md`, `critique-008-round5.md`), frozen historical `specs/001`–`011` artifacts (left untouched unless sanitized for public hygiene), and `tools/review/docs/*` (archived or kept as internal benchmark notes).
- **Phase 5 Option B curation (`#395`, `5c3ddcc`, `aba18a7`, `d622419`):** All 48 target files keep `## Terms`, while `AGENTS.md` §5 was narrowed to the Senior-Engineer Stranger Test, `docs/glossary.md` was hand-curated from 503 to 72 cross-cutting entries + an 8-row `## Domain glossaries` table, front-door pages switched to a one-sentence glossary link, ADR hubs + all 49 project READMEs moved trimmed `## Terms` to the bottom, and all 103 ADR decision records kept their `## Terms` untouched.

---

## 7. Obsidian & Graphify Vault Evaluation (`#371`)

### Comparison of Documentation Navigation Tools

| Dimension | Native GitHub Markdown + Graphify (Recommended Primary) | Obsidian Vault over `docs/` + Graphify Export | QMD / Static Site Generator |
|---|---|---|---|
| **External reviewer experience (GitHub web UI)** | Works zero-setup in browser; renders Mermaid, tables, and relative `[text](path.md)` links natively. | Wikilinks (`[[page]]`) and Obsidian plugins break or render as raw text on GitHub. | Requires separate hosted site (GitHub Pages/CloudFront) and extra build pipeline. |
| **Local developer/owner browsing** | Fast via IDE/editor; graphify answers code-to-doc architecture queries directly. | High value for local personal graph exploration **only if** `.obsidian/` stays gitignored and docs stay 100% standard GitHub Markdown (no wikilinks, no proprietary callouts). | Useful only once docs exceed single-repo navigation needs. |
| **Maintenance cost** | Zero extra config or build targets. | Zero repo cost if kept strictly local (`private/`, excluded locally (`.git/info/exclude`), or a gitignored local `.obsidian/`). | Ongoing build/deploy maintenance (deferred to Backlog). |

**Recommendation for Spec 015 (`#371`):**
1. Keep **100% standard GitHub-Flavored Markdown** (relative `[label](path.md)` links, standard GFM tables/alerts, standard fenced `mermaid` blocks) across every tracked file—never commit Obsidian wikilinks (`[[...]]`) or `.obsidian/` settings.
2. Add an optional local-only setup note in `docs/tooling/` (or `docs/walkthrough/developer-setup.md`) explaining how a developer can open the repo or `graphify-out/` vault in Obsidian locally while keeping `.obsidian/` ignored in `.gitignore`.
3. Defer any generated documentation site (Docusaurus/Starlight/QMD) to a separate post-v1 Backlog issue alongside the remaining `#111` tooling follow-ups.

---

## 8. Out-of-Scope & Spun-Out Backlog Items

The following items from earlier issue `#111` / Batch A (`#194`) are explicitly separated so Spec 015 stays crisp, testable, and fast to ship:

| Item | Original Source | Destination |
|---|---|---|
| `tools-lint` front-matter & CI repo-wide broken-link checker | `#111` follow-ups | New Backlog issue (created in Phase 6, `T024`) |
| `milestone finish` contract promotion automation | `#111` follow-ups | New Backlog issue |
| Generated static docs site evaluation & deployment | `#111` follow-ups | New Backlog issue |
| JSDoc ESLint rule & workspace-wide JSDoc pass | `#14` | Remains in Batch A (`#194`) / separate code issue |
| Non-doc Batch A items (`#15`, `#109`, `#147`, `#378`, `#382`) | Batch A (`#194`) | Remain on paused Batch A (`#194`) |
