# Contract: Topic-Grouped ADR Structure (`#295`)

**Spec:** `specs/015-docs-by-audience`  
**Owner Decision:** Option C (owner decision, 2026-12-03, refining `#295`: `docs/adrs/<topic>-000.md` + `docs/adrs/records/<topic>/<NNNN>-<slug>.md`)  
**Implementation:** `docs/adrs/**`, `tools/lint/src/docs/adr-topics.ts`, `tools/lint/src/docs/tests/adr-topics.unit.ts`

---

## Terms

- **Topic entry file (`docs/adrs/<topic>-000.md`):** the single semantically named concept file at the root of `docs/adrs/` summarizing every active decision thread in that topic and linking its original record and all amendments/supersessions under `records/<topic>/`.
- **Records folder (`docs/adrs/records/<topic>/`):** the concept subfolder holding every immutable numbered historical ADR (`NNNN-*.md`) belonging to that topic—both original records and amending/superseding records.
- **Decision thread:** an original ADR together with every later ADR that refines, amends, or supersedes it.
- **Effective rule:** the current active architectural rule resulting from a decision thread after all amendments and supersessions are applied.
- **Scoped link check:** `tools-lint:check-links` run with path arguments, so it checks only those files and folders; with no arguments it checks the full set.

---

## 1. Directory Layout (Settling All Three `#295` Plan Points)

The folder is renamed from `docs/adr/` to `docs/adrs/` so only semantically named topic entry files sit at the root alongside `README.md` and `0000-template.md`:

```text
docs/adrs/
├── README.md                                  # Topic directory first + chronological ADR index
├── 0000-template.md                           # Authoring template (only numbered root file allowed)
├── workspace-and-boundaries-000.md            # Topic entry file (12 records in records/)
├── tooling-and-build-000.md                   # Topic entry file (8 records)
├── frontend-and-federation-000.md             # Topic entry file (7 records)
├── testing-and-quality-000.md                 # Topic entry file (8 records)
├── data-platform-and-schema-000.md            # Topic entry file (15 records)
├── data-governance-and-audit-000.md           # Topic entry file (10 records)
├── agent-chat-and-ai-000.md                   # Topic entry file (9 records)
├── security-and-auth-000.md                   # Topic entry file (5 records)
├── cloud-and-delivery-000.md                  # Topic entry file (6 records)
├── observability-000.md                       # Topic entry file (2 records)
├── ai-assisted-workflow-000.md                # Topic entry file (21 records)
└── records/
    ├── workspace-and-boundaries/
    │   └── NNNN-*.md                          # Immutable numbered ADR records (12 files)
    ├── tooling-and-build/                     # 8 files
    ├── frontend-and-federation/               # 7 files
    ├── testing-and-quality/                   # 8 files
    ├── data-platform-and-schema/              # 15 files
    ├── data-governance-and-audit/             # 10 files
    ├── agent-chat-and-ai/                     # 9 files
    ├── security-and-auth/                     # 5 files
    ├── cloud-and-delivery/                    # 6 files
    ├── observability/                         # 2 files
    └── ai-assisted-workflow/                  # 21 files
```

### Resolution of `#295`'s Three Plan Questions

1. **What `000` in `<topic>-000.md` stands for:** `000` denotes the concept topic's canonical base entry file (not a single original ADR number, because each concept topic groups multiple original decision threads); `000` sorts cleanly ahead of numbered records `0001`–`0104`.
2. **Topic entry file section order:** Each `<topic>-000.md` opens with a 1–2 sentence scope lead, `---` + `## Current Decisions` (the current effective rule for every decision thread, linking its original record and every amendment/supersession — including relations recorded in separate header bullets or amending records outside `Status:`, such as `0072`, `0076`, and `0093`), `---` + `## Records in This Topic` (chronological table of every record in `records/<topic>/`), and `---` + bottom-placed `## Terms` (0–5 specialized topic terms, one-line links to `README.md#terms` and `../glossary.md`, and the historical-pointer note; the heading stays on all 11 files so `#terms` anchors from immutable records resolve).
3. **Where `README.md` and `0000-template.md` live:** Both remain at the root of `docs/adrs/` (`docs/adrs/README.md` and `docs/adrs/0000-template.md`). `0000-template.md` backticks its sample `Status:` link, places an optional `## Terms` section at the bottom per `AGENTS.md` §5, and keeps its relative links valid at root with an HTML comment listing the exact depths to update (`../../../glossary.md`, `../../README.md`, `../../<topic>-000.md`, `NNNN-title.md`, `../<topic>/NNNN-title.md`) when copying the template into `records/<topic>/`.
4. **Editorial `## Terms` backfill on historical ADRs (ADR 0001 note):** `docs/adrs/README.md` explicitly records the one-time Spec 015 addition of `## Terms` sections (and relative-link depth adjustments) on historical ADRs `0001`–`0056` as an approved editorial exception (owner decision, 2026-12-04, `spec.md` Clarifications, which also covers scrubbing the live identifiers in ADRs 0062 and 0091) that does not alter any historical decision text. Under `#395` (`AGENTS.md` §5), all 103 existing ADR decision records retain their `## Terms` sections as written without a second rewrite.

---

## 2. Canonical Topic Assignment (All 103 Existing ADRs)

Every existing ADR (`0001`–`0104`, with `0082` unused) maps to exactly one topic under `docs/adrs/records/<topic>/`:

| Topic Entry File (`docs/adrs/<topic>-000.md`) | Records in `docs/adrs/records/<topic>/` |
|---|---|
| `workspace-and-boundaries-000.md` | `0001`, `0002`, `0003`, `0007`, `0008`, `0020`, `0024`, `0025`, `0026`, `0027`, `0030`, `0050` |
| `tooling-and-build-000.md` | `0004`, `0005`, `0011`, `0013`, `0014`, `0023`, `0028`, `0083` |
| `frontend-and-federation-000.md` | `0015`, `0016`, `0017`, `0018`, `0019`, `0042`, `0092` |
| `testing-and-quality-000.md` | `0009`, `0010`, `0012`, `0029`, `0033`, `0080`, `0085`, `0101` |
| `data-platform-and-schema-000.md` | `0031`, `0032`, `0035`, `0036`, `0037`, `0040`, `0046`, `0048`, `0049`, `0055`, `0057`, `0096`, `0097`, `0099`, `0100` |
| `data-governance-and-audit-000.md` | `0034`, `0038`, `0039`, `0056`, `0067`, `0070`, `0073`, `0090`, `0095`, `0098` |
| `agent-chat-and-ai-000.md` | `0041`, `0069`, `0074`, `0075`, `0076`, `0078`, `0081`, `0088`, `0093` |
| `security-and-auth-000.md` | `0043`, `0077`, `0086`, `0089`, `0091` |
| `cloud-and-delivery-000.md` | `0062`, `0064`, `0065`, `0068`, `0084`, `0094` |
| `observability-000.md` | `0063`, `0079` |
| `ai-assisted-workflow-000.md` | `0006`, `0021`, `0022`, `0044`, `0045`, `0047`, `0051`, `0052`, `0053`, `0054`, `0058`, `0059`, `0060`, `0061`, `0066`, `0071`, `0072`, `0087`, `0102`, `0103`, `0104` |

---

## 3. Topic Entry File Template (`docs/adrs/<topic>-000.md`)

Each `docs/adrs/<topic>-000.md` MUST contain:

1. `# <Topic Title> Decisions` + 1–2 sentence scope lead.
2. `---` divider followed by `## Current Decisions`: a Markdown table with columns:
   `| Thread | Current Effective Rule | Original | Amendments / Supersessions |`
   so readers see the current rule first and can click straight to the original record or any amendment/supersession in `records/<topic>/` (including cross-topic links such as `records/security-and-auth/0089-secrets-off-the-file-system.md` and amendments noted outside a `Status:` line, such as `0072`, `0076`, and `0093`).
3. `---` divider followed by `## Records in This Topic`: a table listing every `NNNN-*.md` file in `records/<topic>/` with its status (`Accepted`, `Amended by NNNN`, `Superseded by NNNN`) and date.
4. `---` divider followed by bottom-placed `## Terms` (0–5 specialized topic terms, one-line links to `README.md#terms` and `../glossary.md`, and the historical-pointer note; the heading stays even when 0 local terms remain so `#terms` anchors from immutable records resolve).

---

## 4. Root `docs/adrs/README.md` Contract

`docs/adrs/README.md` MUST contain:

1. Lead paragraph + `---` divider followed by `## When to write one` (ADR immutability per ADR 0001, how to add a new ADR, and the Spec 015 editorial-exception paragraph).
2. `---` divider followed by `## Topics` table (listed first, per `#295`) linking all 11 `<topic>-000.md` entry files with counts and 1-line summaries.
3. `---` divider followed by `## Chronological Index` table listing all ADRs `0001`–`0104` with clickable links `records/<topic>/NNNN-*.md`, topic name, status, and date.
4. `---` divider followed by bottom-placed `## Terms` (the 6 ADR-system terms: `Amend / refine`, `Decision thread`, `Effective rule`, `Supersede`, `Topic`, `Topic entry file`, plus a one-sentence link to `../glossary.md` and the historical-pointer note).

---

## 5. Automated Validator Contract (`tools/lint/src/docs/adr-topics.ts`)

### Public Function Signature

```ts
export function validateAdrTopics(adrsRootDir: string): AdrValidationProblem[];
```

### Verification Guarantees

- Returns `[]` when valid; returns structured `AdrValidationProblem` entries otherwise.
- Checks all 7 invariants:
  1. `loose-adr-in-root`: root `docs/adrs/` holds ONLY `README.md`, `0000-template.md`, `records/`, and `<topic>-000.md` files (no numbered `0001`–`9999` ADR files directly at root or directly under `records/`).
  2. `missing-topic-entry`: every `<topic>/` folder under `docs/adrs/records/` has a matching `docs/adrs/<topic>-000.md`.
  3. `orphan-topic-entry`: every `docs/adrs/<topic>-000.md` has a matching non-empty `docs/adrs/records/<topic>/` folder.
  4. `duplicate-adr-number`: every `NNNN-*.md` file across `records/*/` has a globally unique 4-digit number.
  5. `adr-missing-from-topic-entry`: every `NNNN-*.md` file under `records/<topic>/` is linked in `<topic>-000.md`.
  6. `adr-missing-from-root-readme`: every `NNNN-*.md` file and every `<topic>-000.md` file is linked in `docs/adrs/README.md`.
  7. `broken-adr-index-link`: every relative Markdown link inside `docs/adrs/README.md` and every `<topic>-000.md` resolves to an existing file on disk.
- Tested in `tools/lint/src/docs/tests/adr-topics.unit.ts` against BOTH generated temporary fixture directories (exercising all 7 error codes) AND the live workspace `docs/adrs/` directory (enabled in Phase 3 once the ADRs move).
- `tools/lint/package.json` adds `{workspaceRoot}/docs/adrs/**` to the `unit` target's `inputs` for cache invalidation. Because `nx affected` picks projects by project ownership (verified: `pnpm nx show projects --affected --files=docs/adr/README.md` returns `[]`), `.github/workflows/ci.yml` ALSO runs `pnpm nx run tools-lint:unit` explicitly on every PR (owner-approved, `spec.md` Clarifications; `deploy.yml`'s `run-many` coverage step is non-blocking, so `ci.yml`'s explicit PR step is the enforcing gate), ensuring docs-only PRs modifying `docs/adrs/**` always enforce `validateAdrTopics`.
- **Shared relative Markdown link check (`tools-lint:check-links`):** `tools/lint/src/docs/markdown-links.ts` + `tools/lint/bin/check-links.js` reuses the same relative-link resolver; it takes optional paths and defaults to the full set: `README.md`, `AGENTS.md`, `docs/**`, `packages/README.md`, and all 49 Nx project `README.md` files. It verifies that each relative target resolves to a tracked or would-be-tracked file/folder (`git ls-files --cached --others --exclude-standard`) and strips `#anchor` fragments without checking heading anchors (heading anchors were verified separately in Phase 5 with 0 broken anchors). `T013` runs it scoped (`pnpm nx run tools-lint:check-links -- docs/adrs AGENTS.md`), because links to the files Phase 2 removes are fixed only in Phase 5; `T025` runs the full set after `T018`–`T022` (wiring repo-wide link and anchor checking into CI stays in the deferred `#111` Backlog issue per `FR-021`).
- Every relative link inside moved ADR files, which sit two folders deeper (`../glossary.md` → `../../../glossary.md`, sibling/cross-topic ADR links, and links to `tools/`, `libs/`, `specs/`, `docs/architecture/` and every other target), is updated cleanly in Phase 3 (`T012`) without rewriting any historical decision body; links to migrated governance files become plain text naming the private `capstone-governance-logs` archive.
