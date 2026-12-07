# Quickstart & Pre-Public Owner Runbook: Docs by Audience (Spec 015)

**Branch:** `015-docs-by-audience` | **Date:** 2026-12-03  
**Purpose:** Step-by-step automated verification commands plus every owner-only setup and pre-public release checklist (environment coordinates, private governance repository, Mermaid Chart public sharing, and `git filter-repo` history rewrite).

---

## Terms

- **`.governance/` (`CAPSTONE_GOVERNANCE_DIR`):** local directory path for the private `capstone-governance-logs` checkout (defaults to gitignored `<capstone-root>/.governance/`, overridable via `CAPSTONE_GOVERNANCE_DIR`).
- **Excluded locally (`.git/info/exclude`):** ignored by the checkout's own untracked ignore list rather than the tracked `.gitignore`; `private/` is excluded this way, and a fresh clone needs the line added again.
- **`git filter-repo`:** the Git community-recommended history-rewriting tool ([git-filter-repo docs](https://github.com/newren/git-filter-repo)) used once by the owner before publishing the clean public repository to remove historical bloat and sensitive operational identifiers.
- **GitHub environment secret (`secrets.*`):** an encrypted value stored on the `demo` GitHub Actions environment; GitHub masks it in workflow logs, which a public repository shows to any signed-in GitHub user.
- **Public Mermaid URL (`https://mermaid.ai/d/<documentID>`):** the stable view URL that survives Mermaid Chart folder moves and renders for unauthenticated public visitors once public access is enabled on the diagram.
- **Ref pruning:** deleting from the rewritten mirror clone every Git ref that will not be published (every branch but `main`, every `refs/pull/*` ref; tags stay), so its size counts only what is pushed.
- **Repository redirect:** after a GitHub repository is renamed, GitHub sends its old URL to the renamed repository, but only until a new repository takes the old name; from then on the old URL points to the new repository.
- **SBOM (software bill of materials):** the list of packages the deploy job writes to `dist/reports/sbom.cdx.json`; it is the only file the deploy job uploads.
- **Scoped link check:** `tools-lint:check-links` run with path arguments, so it checks only those files and folders; with no arguments it checks the full set.
- **`size-pack`:** the size in KiB of the repository's packed history, printed by `git count-objects -v`; it counts every past version of every file.
- **`WARN` line:** a message §5 Step 4 prints when the rewritten history misses the 15 MB size target (`SC-005`); unlike a `FAIL` line, it does not stop the block, and you decide whether to publish.

---

## 1. Automated Verification Commands (CI & Local)

Run these commands from the `capstone` repository root before opening the Spec 015 pull request.

### 1.1 Affected Nx Targets, Dead-Code & Link Check

Runs every affected tool test suite (`tools-infra`, `tools-review`, `tools-lint`) without relying on Nx cache, `knip` dead-code validation, and the `tools-lint` relative Markdown link check across `README.md`, `AGENTS.md`, `docs/**`, `packages/README.md`, and all 49 Nx project `README.md` files ([Nx `affected` reference](https://nx.dev/reference/core-api/nx/documents/affected)):

```bash
pnpm nx affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache
CI=true pnpm nx run tools-lint:knip
# Full set (no paths): Phase 5 and T025, after T018–T022 fix links to the files Phase 2 removes
pnpm nx run tools-lint:check-links
```

`check-links` ([tools-lint reference](../../tools/lint/README.md)) takes optional paths and checks the full set above when given none. It verifies that each relative link resolves to a tracked (or would-be-tracked) file or directory and intentionally strips `#anchor` fragments without checking heading anchors (heading anchors across all tracked Markdown were verified separately in Phase 5 with 0 broken anchors; CI link and anchor enforcement is tracked in the `T024` `#111` Backlog issue). Phase 3 (`T013`) runs the scoped check below, because links to the files Phase 2 removes are fixed only in Phase 5:

```bash
pnpm nx run tools-lint:check-links -- docs/adrs AGENTS.md
```

### 1.2 Hook Regression Suite & Unset-Env `tools-infra` Check

Runs the `.agents/hooks/` shell regression suite (not an Nx target) and verifies `tools-infra:unit` passes with unset deployment coordinates:

```bash
bash .agents/hooks/tests/run.sh
AWS_DEMO_ACCOUNT_ID="" AWS_DEMO_ZONE_ID="" AWS_DEMO_ZONE_NAME="" pnpm nx run tools-infra:unit --skip-nx-cache
```

### 1.3 Public-Hygiene & Zero-Leak Scan

Split into **owner-run** live-identifier checks (agents never read live values from `.env` or shell profiles per Constitution §182) and **agent-run** public-hygiene checks ([GNU grep reference](https://www.gnu.org/software/grep/manual/grep.html)):

```bash
# 1) OWNER-RUN ONLY (with AWS_DEMO_* exported in your shell; aborts if any var is unset):
: "${AWS_DEMO_ACCOUNT_ID:?Export AWS_DEMO_ACCOUNT_ID first}"
: "${AWS_DEMO_ZONE_ID:?Export AWS_DEMO_ZONE_ID first}"
: "${AWS_DEMO_ZONE_NAME:?Export AWS_DEMO_ZONE_NAME first}"
# Each must return exit code 1 (zero matches across ALL tracked files, including Spec 015):
git grep -nF "$AWS_DEMO_ACCOUNT_ID"
git grep -nF "$AWS_DEMO_ZONE_ID"
git grep -nF "$AWS_DEMO_ZONE_NAME"

# 2) AGENT-RUN (each git grep must return exit code 1 / zero matches; the Node wikilink scan prints nothing and exits 0):
# Excludes specs/015-docs-by-audience/** where Spec 015 documents the removed filenames & old link format:
git grep -nE 'industry-alignment\.md|presentation-script\.md|using-the-demo\.md|due on 2026-12-01' -- . ':!specs/015-docs-by-audience/**'
git grep -nE 'mermaid\.ai/app/projects/' -- '*.md' ':!specs/015-docs-by-audience/**'
# Zero stale docs/adr/ paths in any tracked file (Markdown, source comments, specs/001..014);
# ADR 0001 is excluded: it is immutable and quotes the old docs/adr/NNNN-kebab-title.md pattern:
git grep -nF 'docs/adr/' -- . ':!specs/015-docs-by-audience/**' ':!docs/adrs/records/workspace-and-boundaries/0001-record-architecture-decisions.md'
# Status taxonomy check across every public Markdown doc (excluding Spec 015 and immutable docs/adrs/records/**):
git grep -nE '\b12-1\b|\| *Later *\|' -- '*.md' ':!specs/015-docs-by-audience/**' ':!docs/adrs/records/**'
# Zero Obsidian wikilinks across all tracked Markdown files (replaces raw git grep to skip fenced code blocks and inline code spans; exits 0 when clean):
node -e '
  const { execFileSync } = require("node:child_process"), { readFileSync } = require("node:fs");
  const files = execFileSync("git", ["ls-files", "*.md", ":!specs/015-docs-by-audience/**"], { encoding: "utf8" }).trim().split("\n").filter(Boolean);
  let hits = 0;
  for (const f of files) {
    let fence = false, n = 0;
    for (const l of readFileSync(f, "utf8").split("\n")) {
      n += 1;
      if (/^\s*(\x60\x60\x60|~~~)/.test(l)) { fence = !fence; continue; }
      if (!fence && /\[\[[^\]]+\]\]/.test(l.replace(/\x60[^\x60]*\x60/g, ""))) { console.log(f + ":" + n + ":" + l); hits += 1; }
    }
  }
  process.exit(hits ? 1 : 0);
'
```

### 1.4 Governance Archive Separation Check

Verifies zero AI working/governance files remain tracked in `capstone`:

```bash
# Should print nothing:
git ls-files 'docs/issues/**' 'consults/**' 'specs/*/critique-runs/**' 'specs/*/consults/**' 'specs/**/reviews/**' 'specs/*/checklists/**' 'specs/*/issues/**' 'specs/*/critique.md' 'specs/*/handoff.md' 'specs/*/resolution.md'
```

---

## 2. Owner Setup: Local & GitHub Deployment Coordinates

Because `tools/infra` and `.github/workflows/deploy.yml` no longer hardcode your AWS account ID, Route 53 hosted zone ID, or demo domain (`contracts/infra-env-coordinates.md`), set these once before running any local or GitHub AWS deploy.

### 2.1 Local Shell Profile (`~/.bashrc` or `~/.profile`)

Add the three AWS coordinate exports to your shell profile (no `CAPSTONE_GOVERNANCE_DIR` export is needed because `.governance/` inside `capstone` is the default):

```bash
export AWS_DEMO_ACCOUNT_ID="<your-12-digit-aws-account-id>"
export AWS_DEMO_ZONE_ID="<your-route53-hosted-zone-id>"
export AWS_DEMO_ZONE_NAME="<your-demo-root-domain>"
```

Reload your shell (`source ~/.bashrc`) and verify with:

```bash
pnpm nx run tools-infra:check-env
pnpm aws:check
```

### 2.2 GitHub `demo` Environment Secrets

In GitHub (**Settings → Environments → `demo` → Environment secrets**, [GitHub Environments docs](https://docs.github.com/en/actions/deployment/targeting-different-environments/using-environments-for-deployment)), add three environment secrets (`deploy.yml` reads them as `secrets.AWS_DEMO_*`):

- `AWS_DEMO_ACCOUNT_ID`
- `AWS_DEMO_ZONE_ID`
- `AWS_DEMO_ZONE_NAME`, stored **lowercase**: `cdk deploy` prints the `CloudFrontUrl` stack output, which is `https://<demo-domain>` built from the lowercased zone name (`research.md` §3), and GitHub masks it through this secret only when the stored value matches the printed one.

Why secrets: once the repository is public, its Actions logs are readable by any signed-in GitHub user ("You must be logged in to a GitHub account to view workflow run information, including for public repositories.", [workflow run logs](https://docs.github.com/en/actions/monitoring-and-troubleshooting-workflows/using-workflow-run-logs)), and GitHub masks secrets in those logs ("Mask all sensitive information that is not a GitHub secret by using `::add-mask::VALUE`.", [using secrets](https://docs.github.com/en/actions/security-guides/using-secrets-in-github-actions)). Uploaded artifacts are downloaded as written, so log masking never touches them, and they need only read access ("Read access to the repository is required to perform these steps.", [downloading artifacts](https://docs.github.com/en/actions/managing-workflow-runs/downloading-workflow-artifacts)), so the `deploy` job uploads only the SBOM, masks its stack outputs, and sets no `environment.url` (`contracts/infra-env-coordinates.md` §4).

---

## 3. Owner Setup: Private `capstone-governance-logs` Repository

Before Phase 1 starts (the `T003`–`T005a` changes read and write `.governance/`), create the companion private GitHub repository and clone it into the gitignored nested `.governance/` folder inside `capstone`:

```bash
# Create the private companion repository via GitHub CLI (https://cli.github.com/manual/gh_repo_create)
gh repo create capstone-governance-logs --private --description "Private AI governance logs, critique runs, consults, and exchange turns for capstone"

# Clone it to the default nested path inside capstone (gitignored by .gitignore)
git clone git@github.com:<owner>/capstone-governance-logs.git .governance
```

After Phase 2 migrates the tracked governance files (1,054 tracked files / 141.02 MiB at `ff579f2`; 1,153 tracked files / 152.36 MiB migrated in `T008` at `f7be87e`) into `.governance/`, push `.governance/` (`git -C .governance push`) before running the pre-public history rewrite on `capstone` so you have a verified remote backup of all historical records.

---

## 4. Owner Pre-Public Checklist: Mermaid Chart Public Access

`mermaid-mcp` can organize folders and update diagram code, but public sharing on `mermaid.ai` is enabled per diagram in the Mermaid.ai web UI. Because every public doc links `https://mermaid.ai/d/<documentID>`, enabling public access keeps every link working with zero URL changes.

> **One-diagram check before `T017`:** before the agent rewrites the 60 links, enable public access on one diagram from the list below and open its `https://mermaid.ai/d/<documentID>` URL in an incognito window. Continue with `T017` only if the diagram renders for the signed-out visitor; otherwise stop and report what the page showed.

> **Version-history check:** For the 6 diagrams whose source was edited to replace the live demo domain with `<demo-domain>` (`4f0e4c82`, `d2928fec`, `d95bb160`, `dabe5e13`, `a4cf7f7d`, `4dd61f9c`), spot-check one `https://mermaid.ai/d/<documentID>` link in an incognito browser to confirm public view does not expose prior versions (verified on `7a45f902` and the first 69 diagrams on 2026-12-05); if Mermaid.ai exposes prior versions publicly, recreate those 6 diagrams cleanly and update their 6 IDs before publishing.

Open each folder in Mermaid.ai, enable public view access on each unchecked diagram below (the 69 checked diagrams in §4.1–§4.9 and the first 9 of §4.10 were enabled and verified public signed-out on 2026-12-05; only the 15 chart copies added in Phase 4 Commit 2 remain unchecked), then spot-check `https://mermaid.ai/d/<documentID>` in a private/incognito browser window.

### 4.1 System Design (`00763775-6f08-46b7-957a-ab91f8617feb`)

- [x] `4f0e4c82-1d90-4058-bd4f-e1f2fd2bdd0b` — `docs/architecture/README.md` ([open](https://mermaid.ai/d/4f0e4c82-1d90-4058-bd4f-e1f2fd2bdd0b))
- [x] `d2928fec-6b0d-4bee-9b7a-344057a18eb1` — `docs/competencies.md` ([open](https://mermaid.ai/d/d2928fec-6b0d-4bee-9b7a-344057a18eb1))
- [x] `40819442-d238-414b-a523-0451bedde41a` — `docs/architecture/agent-chat.md` ([open](https://mermaid.ai/d/40819442-d238-414b-a523-0451bedde41a))
- [x] `2cf979be-5c58-47e1-9e72-849fdc9293dc` — `docs/architecture/agent-chat.md` ([open](https://mermaid.ai/d/2cf979be-5c58-47e1-9e72-849fdc9293dc))
- [x] `77236c21-c674-4dbe-8f9f-b0cce2009540` — `libs/web/shared/telemetry/README.md` ([open](https://mermaid.ai/d/77236c21-c674-4dbe-8f9f-b0cce2009540))

### 4.2 Databases (`019e3fa3-491a-446d-95a4-a2e6bb9aab67`)

- [x] `9c716bf9-6243-48fd-8725-4e985effee3c` — `apps/platform/audit/app/README.md` ([open](https://mermaid.ai/d/9c716bf9-6243-48fd-8725-4e985effee3c))
- [x] `cf577deb-168a-4c44-8219-fb4b93eceb89` — `apps/platform/db-migrate/app/README.md` ([open](https://mermaid.ai/d/cf577deb-168a-4c44-8219-fb4b93eceb89))
- [x] `98b1e39d-8fb1-46d1-977e-3bfb210c655e` — `docs/architecture/agent-chat.md` ([open](https://mermaid.ai/d/98b1e39d-8fb1-46d1-977e-3bfb210c655e))
- [x] `1fe0d7a5-03a7-4470-a2e4-e087ddfbc909` — `libs/platform/shared/chat-data/README.md` ([open](https://mermaid.ai/d/1fe0d7a5-03a7-4470-a2e4-e087ddfbc909))
- [x] `a2540933-592f-4ec9-a37d-cd2e4ac0d021` — `libs/platform/shared/chat-data/README.md` ([open](https://mermaid.ai/d/a2540933-592f-4ec9-a37d-cd2e4ac0d021))
- [x] `3b1d33c5-25ff-427d-88ea-e1e9b4939004` — `libs/platform/shared/fin-data/README.md` ([open](https://mermaid.ai/d/3b1d33c5-25ff-427d-88ea-e1e9b4939004))
- [x] `e2c203c7-218e-4745-a2d3-238b352e7141` — `libs/platform/shared/iam-data/README.md` ([open](https://mermaid.ai/d/e2c203c7-218e-4745-a2d3-238b352e7141))
- [x] `8abc378c-6acb-4248-a1a0-647993441329` — `libs/platform/shared/iam-data/README.md` ([open](https://mermaid.ai/d/8abc378c-6acb-4248-a1a0-647993441329))
- [x] `7abd41b9-04b1-4f03-b4d6-a058dc7981c3` — `libs/platform/shared/iam-data/README.md` ([open](https://mermaid.ai/d/7abd41b9-04b1-4f03-b4d6-a058dc7981c3))
- [x] `6eea3bc1-ec36-4a0a-a1d1-2168392f47d5` — `libs/platform/shared/postgres/README.md` ([open](https://mermaid.ai/d/6eea3bc1-ec36-4a0a-a1d1-2168392f47d5))
- [x] `97c4a3f3-7a9e-4278-879a-d89e0491cd83` — `libs/runtime-agnostic/shared/data-contracts/README.md` ([open](https://mermaid.ai/d/97c4a3f3-7a9e-4278-879a-d89e0491cd83))
- [x] `a5940f4a-6190-45f8-a292-5e9713e8a4c0` — `tools/schema/README.md` ([open](https://mermaid.ai/d/a5940f4a-6190-45f8-a292-5e9713e8a4c0))
- [x] `beadd92b-7b10-4989-bd01-b6e6946a20eb` — `tools/schema/README.md` ([open](https://mermaid.ai/d/beadd92b-7b10-4989-bd01-b6e6946a20eb))
- [x] `c125d2be-142f-4147-bef8-893c84133fdb` — `tools/schema/README.md` ([open](https://mermaid.ai/d/c125d2be-142f-4147-bef8-893c84133fdb))
- [x] `caa0948c-64ef-47cf-a244-d0b5765b7a31` — `tools/schema/README.md` ([open](https://mermaid.ai/d/caa0948c-64ef-47cf-a244-d0b5765b7a31))

### 4.3 Security (`a3740adb-cd94-4d9a-953e-2d5bd2273f89`)

- [x] `013a99bc-83b3-4abd-8b01-8bfe93dda1f3` — `docs/architecture/secrets.md` ([open](https://mermaid.ai/d/013a99bc-83b3-4abd-8b01-8bfe93dda1f3))
- [x] `d95bb160-e7b9-4c23-a142-af7c15668f55` — `docs/architecture/demo-sign-in.md` ([open](https://mermaid.ai/d/d95bb160-e7b9-4c23-a142-af7c15668f55))
- [x] `dabe5e13-081a-4188-b65c-e43b29c1639e` — `docs/architecture/demo-sign-in.md` ([open](https://mermaid.ai/d/dabe5e13-081a-4188-b65c-e43b29c1639e))
- [x] `ef45b32e-c6e4-4c94-975c-ba49259f5308` — `docs/architecture/demo-sign-in.md` ([open](https://mermaid.ai/d/ef45b32e-c6e4-4c94-975c-ba49259f5308))

### 4.4 Frontend (`12477b8d-7bf0-4e96-ab83-ebecb76e0444`)

- [x] `f8438494-509d-4086-a63f-ff61c34d1064` — `apps/web/ui/chat/app/README.md` ([open](https://mermaid.ai/d/f8438494-509d-4086-a63f-ff61c34d1064))
- [x] `c8ae8e47-ed27-42ee-a5bc-033908575691` — `apps/web/ui/host/app/README.md` ([open](https://mermaid.ai/d/c8ae8e47-ed27-42ee-a5bc-033908575691))
- [x] `54ada535-7a4c-47e9-a754-7f562ff7ce3d` — `apps/web/ui/host/app/README.md` ([open](https://mermaid.ai/d/54ada535-7a4c-47e9-a754-7f562ff7ce3d))
- [x] `7a45f902-1033-4e20-ac84-897a9e61afdc` — `docs/architecture/micro-frontends.md` ([open](https://mermaid.ai/d/7a45f902-1033-4e20-ac84-897a9e61afdc))
- [x] `53a29213-3cff-4d29-ad3a-b71213a961e4` — `libs/design-system/README.md` ([open](https://mermaid.ai/d/53a29213-3cff-4d29-ad3a-b71213a961e4))
- [x] `91eaced4-d5cf-41a4-8ed2-82947915ccb1` — `libs/federation/core/README.md` ([open](https://mermaid.ai/d/91eaced4-d5cf-41a4-8ed2-82947915ccb1))
- [x] `5d132a0b-ed6d-4792-9117-cd99f1c0c7af` — `libs/runtime-agnostic/shared/telemetry-contracts/README.md` ([open](https://mermaid.ai/d/5d132a0b-ed6d-4792-9117-cd99f1c0c7af))
- [x] `82bcdf41-c9bc-4682-a50f-b2315e58cb9a` — `libs/web/pages/chat/README.md` ([open](https://mermaid.ai/d/82bcdf41-c9bc-4682-a50f-b2315e58cb9a))

### 4.5 Backend (`ffa512e8-402c-428a-a06d-b5115cf1525b`)

- [x] `e1433038-f015-4e64-9fe4-800969551907` — `apps/platform/chat/app/README.md` ([open](https://mermaid.ai/d/e1433038-f015-4e64-9fe4-800969551907))
- [x] `4c39581a-9ebc-4e0f-9f44-f41f91560bb9` — `apps/platform/chat/app/README.md` ([open](https://mermaid.ai/d/4c39581a-9ebc-4e0f-9f44-f41f91560bb9))
- [x] `09275b2e-6b14-497f-b86b-d1fff2574686` — `apps/platform/chat/app/README.md` ([open](https://mermaid.ai/d/09275b2e-6b14-497f-b86b-d1fff2574686))
- [x] `9d0bcc66-b904-4aff-a751-8454ef1714bb` — `apps/platform/chat/app/README.md` ([open](https://mermaid.ai/d/9d0bcc66-b904-4aff-a751-8454ef1714bb))
- [x] `31dd83b7-8f1a-4d63-ab52-f342e9b17f48` — `apps/platform/chat/app/README.md` ([open](https://mermaid.ai/d/31dd83b7-8f1a-4d63-ab52-f342e9b17f48))
- [x] `ff33fd40-53ad-4865-93b8-a45da48d7f7c` — `apps/platform/chat/app/README.md` ([open](https://mermaid.ai/d/ff33fd40-53ad-4865-93b8-a45da48d7f7c))
- [x] `87d5871a-2dfe-4d2c-8a70-6b80b7df25c7` — `apps/platform/data-mcp/app/README.md` ([open](https://mermaid.ai/d/87d5871a-2dfe-4d2c-8a70-6b80b7df25c7))
- [x] `0336802a-68bd-40cd-aab9-2f9d0cd6ce9e` — `libs/platform/shared/parameters/README.md` ([open](https://mermaid.ai/d/0336802a-68bd-40cd-aab9-2f9d0cd6ce9e))
- [x] `296341d3-5679-4e66-ac97-8ec546984014` — `libs/platform/shared/telemetry/README.md` ([open](https://mermaid.ai/d/296341d3-5679-4e66-ac97-8ec546984014))
- [x] `c5b96966-94e3-4d1d-a898-e1b7be0f1473` — `libs/platform/shared/tracing/README.md` ([open](https://mermaid.ai/d/c5b96966-94e3-4d1d-a898-e1b7be0f1473))
- [x] `25f0e50f-d02b-423e-b5ca-e5520f63475c` — `libs/runtime-agnostic/chat/contracts/README.md` ([open](https://mermaid.ai/d/25f0e50f-d02b-423e-b5ca-e5520f63475c))

### 4.6 AI (`3e2e1641-d7a4-45da-9e20-85de4b2ee777`)

- [x] `01cc94ee-588f-40d4-939b-ada729c8d708` — `docs/ai-workflow/process.md` ([open](https://mermaid.ai/d/01cc94ee-588f-40d4-939b-ada729c8d708))
- [x] `b0e6f3d9-640c-47a9-a3df-a1a286113d82` — `docs/ai-workflow/process.md` ([open](https://mermaid.ai/d/b0e6f3d9-640c-47a9-a3df-a1a286113d82))
- [x] `4a5a3ff0-8c5c-4750-88bb-ae635ceb910c` — `libs/runtime-agnostic/shared/model-contracts/README.md` ([open](https://mermaid.ai/d/4a5a3ff0-8c5c-4750-88bb-ae635ceb910c))
- [x] `727eda87-cf08-40d5-a6ab-6fe7d0b6df92` — `tools/review/README.md` ([open](https://mermaid.ai/d/727eda87-cf08-40d5-a6ab-6fe7d0b6df92))
- [x] `6b08f4f6-c1df-4c5d-ad83-deebdf4a0d74` — `tools/review/README.md` ([open](https://mermaid.ai/d/6b08f4f6-c1df-4c5d-ad83-deebdf4a0d74))

### 4.7 CI/CD (`621f6f0c-5f3c-4c49-ad2a-10a22603c5f8`)

- [x] `4dd61f9c-c92b-483b-8f1c-e4508134441b` — `docs/architecture/demo-sign-in.md` ([open](https://mermaid.ai/d/4dd61f9c-c92b-483b-8f1c-e4508134441b))
- [x] `bfa67eab-a2ca-4a91-a122-78ca8a810a5b` — `tools/build/README.md` ([open](https://mermaid.ai/d/bfa67eab-a2ca-4a91-a122-78ca8a810a5b))
- [x] `acb7cbe5-e4dc-4207-b62f-2a07ad88fd95` — `tools/deploy/README.md` ([open](https://mermaid.ai/d/acb7cbe5-e4dc-4207-b62f-2a07ad88fd95))
- [x] `8a5122bf-2338-44fb-85c4-87c34e865335` — `tools/infra/README.md` ([open](https://mermaid.ai/d/8a5122bf-2338-44fb-85c4-87c34e865335))
- [x] `0f0681f2-249e-4eb8-bff4-024e42c59102` — `tools/infra/README.md` ([open](https://mermaid.ai/d/0f0681f2-249e-4eb8-bff4-024e42c59102))
- [x] `a4cf7f7d-7dce-4756-98f7-fc99b351af73` — `tools/infra/README.md` ([open](https://mermaid.ai/d/a4cf7f7d-7dce-4756-98f7-fc99b351af73))

### 4.8 Testing (`95ec5ebc-42b1-41ee-9a8d-039ccdc18578`)

- [x] `f860cdf0-46d0-4333-a86e-8f3c21e90ed3` — `apps/web/ui/chat/e2e/README.md` ([open](https://mermaid.ai/d/f860cdf0-46d0-4333-a86e-8f3c21e90ed3))
- [x] `2d20d2db-2150-4e94-8123-fa8227cf7207` — `tools/observability/README.md` ([open](https://mermaid.ai/d/2d20d2db-2150-4e94-8123-fa8227cf7207))
- [x] `fea8bdff-a7b3-43bf-8898-79ba6f76e4fa` — `tools/test/e2e/README.md` ([open](https://mermaid.ai/d/fea8bdff-a7b3-43bf-8898-79ba6f76e4fa))
- [x] `661f5894-f315-4719-9841-ce09617a8ffc` — `tools/test/isolated/README.md` ([open](https://mermaid.ai/d/661f5894-f315-4719-9841-ce09617a8ffc))

### 4.9 Archives (`b85ca2d7-57c8-4966-b784-1c807233647e`, linked under Superseded Design)

- [x] `f1db8426-7010-4365-9b9b-496009ae40fe` — `docs/architecture/agent-chat.md` ([open](https://mermaid.ai/d/f1db8426-7010-4365-9b9b-496009ae40fe))
- [x] `c9df6334-2723-43c0-a4a1-bc0997331e17` — `docs/architecture/agent-chat.md` ([open](https://mermaid.ai/d/c9df6334-2723-43c0-a4a1-bc0997331e17))

### 4.10 New Diagrams & Chart Copies Added in Phase 4 (24 Total: 9 New + 10 README Copies + 5 Doc Copies)

**9 new project README diagrams (`T015`–`T016`, verified public signed-out 2026-12-05):**

- [x] `e3a21539-a2e4-4411-aafa-1099a3076cf6` (`Testing`) — `apps/platform/chat/e2e/README.md` ([open](https://mermaid.ai/d/e3a21539-a2e4-4411-aafa-1099a3076cf6))
- [x] `ddfe3444-2f03-4f4a-be7e-c675a26310a3` (`Testing`) — `apps/platform/data-mcp/e2e/README.md` ([open](https://mermaid.ai/d/ddfe3444-2f03-4f4a-be7e-c675a26310a3))
- [x] `4bbce2eb-cab6-4b47-8a89-5be429fc465d` (`Testing`) — `apps/platform/db-migrate/e2e/README.md` ([open](https://mermaid.ai/d/4bbce2eb-cab6-4b47-8a89-5be429fc465d))
- [x] `9b804ef0-ebe4-44b6-9fac-23da1ad3ea7e` (`Testing`) — `apps/web/ui/host/e2e/README.md` ([open](https://mermaid.ai/d/9b804ef0-ebe4-44b6-9fac-23da1ad3ea7e))
- [x] `99cc9436-63c3-483c-afae-1793ce7c0ca8` (`Backend`) — `libs/platform/shared/logging/README.md` ([open](https://mermaid.ai/d/99cc9436-63c3-483c-afae-1793ce7c0ca8))
- [x] `d80140e9-c5a2-41ee-8543-d810c1478b6c` (`Frontend`) — `tools/design-tokens/README.md` ([open](https://mermaid.ai/d/d80140e9-c5a2-41ee-8543-d810c1478b6c))
- [x] `0cf81c3a-91f6-4bf6-ade1-f946e3fe69bf` (`CI/CD`) — `tools/lint/README.md` ([open](https://mermaid.ai/d/0cf81c3a-91f6-4bf6-ade1-f946e3fe69bf))
- [x] `385ea7e2-2b06-46f4-a2a6-26a03e2a4754` (`Testing`) — `tools/test/common/README.md` ([open](https://mermaid.ai/d/385ea7e2-2b06-46f4-a2a6-26a03e2a4754))
- [x] `5617e763-aacd-4941-b2d7-8daae4e08e25` (`CI/CD`) — `tools/workspace/generators/README.md` ([open](https://mermaid.ai/d/5617e763-aacd-4941-b2d7-8daae4e08e25))

**10 project README chart copies + 5 public-doc chart copies (`6cf82d0`, enable public view access before publication):**

- [x] `d160032d-c0a2-457a-9d2a-0c7c3f508f34` (`Frontend`) — `apps/web/ui/design-system-sample/app/README.md` ([open](https://mermaid.ai/d/d160032d-c0a2-457a-9d2a-0c7c3f508f34))
- [x] `40251515-0381-43ce-ad7e-b56bf41fb858` (`AI`) — `libs/platform/shared/ai-providers/README.md` ([open](https://mermaid.ai/d/40251515-0381-43ce-ad7e-b56bf41fb858))
- [x] `b2af2407-640b-4cb9-b8a8-0496f77ba194` (`AI`) — `libs/platform/shared/ai/README.md` ([open](https://mermaid.ai/d/b2af2407-640b-4cb9-b8a8-0496f77ba194))
- [x] `ae0b8dc1-22a7-42a3-acc5-0ecf219b8da6` (`Security`) — `libs/platform/shared/secrets/README.md` ([open](https://mermaid.ai/d/ae0b8dc1-22a7-42a3-acc5-0ecf219b8da6))
- [x] `692bf2d0-e091-4cba-9669-bde40578da91` (`AI`) — `libs/runtime-agnostic/shared/ai-models/README.md` ([open](https://mermaid.ai/d/692bf2d0-e091-4cba-9669-bde40578da91))
- [x] `805b06a9-5b6c-47bb-93ad-120d5e4fb201` (`Backend`) — `libs/runtime-agnostic/shared/config/README.md` ([open](https://mermaid.ai/d/805b06a9-5b6c-47bb-93ad-120d5e4fb201))
- [x] `ca209ea9-aca5-4626-b5f8-d28c7ab6e8c4` (`Security`) — `libs/runtime-agnostic/shared/secret-contracts/README.md` ([open](https://mermaid.ai/d/ca209ea9-aca5-4626-b5f8-d28c7ab6e8c4))
- [x] `54406f91-c801-4f4d-befa-387ff87289b3` (`CI/CD`) — `tools/dev/README.md` ([open](https://mermaid.ai/d/54406f91-c801-4f4d-befa-387ff87289b3))
- [x] `0ab3d82a-08dc-4764-9056-ebc1d21b97e0` (`CI/CD`) — `tools/login/README.md` ([open](https://mermaid.ai/d/0ab3d82a-08dc-4764-9056-ebc1d21b97e0))
- [x] `16056985-c91a-4a1f-9af3-5758472cacd4` (`Security`) — `tools/secrets/README.md` ([open](https://mermaid.ai/d/16056985-c91a-4a1f-9af3-5758472cacd4))
- [x] `4b7c8476-85f8-431e-8f8e-3cbdcbd1d262` (`Frontend`) — `README.md` ([open](https://mermaid.ai/d/4b7c8476-85f8-431e-8f8e-3cbdcbd1d262))
- [x] `4cbfb9e2-1bae-4953-b952-d453a69dade2` (`AI`) — `docs/ai-workflow/README.md` ([open](https://mermaid.ai/d/4cbfb9e2-1bae-4953-b952-d453a69dade2))
- [x] `23f40ae3-08bf-48ce-8648-5918284df270` (`AI`) — `docs/ai-workflow/agent-exchange.md` ([open](https://mermaid.ai/d/23f40ae3-08bf-48ce-8648-5918284df270))
- [x] `8b988a17-29ba-45d6-b7a6-f8b93b6bb835` (`Frontend`) — `docs/architecture/micro-frontends.md` ([open](https://mermaid.ai/d/8b988a17-29ba-45d6-b7a6-f8b93b6bb835))
- [x] `2b6616c8-5c72-469d-8f50-46231f792e97` (`Testing`) — `docs/testing/strategy.md` ([open](https://mermaid.ai/d/2b6616c8-5c72-469d-8f50-46231f792e97))

---

## 5. Owner-Only Pre-Public History Rewrite & Path A Publication (`git filter-repo`)

*Per Constitution §Development Workflow & Quality Gates, Git history rewrites are strictly human-only. Execute this runbook ONLY after Spec 015 merges to `main`, `.governance/` is committed and pushed to private `capstone-governance-logs`, and no open feature branches remain unmerged.*

> **Why Path A (Fresh Public Repository, owner decision, `spec.md` Clarifications):** Per GitHub's *"Removing sensitive data from a repository"* documentation ([GitHub Docs](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)), force-pushing rewritten history does not remove read-only `refs/pull/*`, cached views by commit hash, or pull requests referencing old commits, and GitHub Support may decline to purge non-credential items. Pushing the scrubbed history (`main` + tags) to a **new public repository** while keeping the historical repository **Private** (archived) guarantees zero lingering PR refs, cached diffs, or historical workflow logs.

### Step 1: Verify Live Env Vars & Create a Local Mirror Backup

```bash
: "${AWS_DEMO_ACCOUNT_ID:?Export AWS_DEMO_ACCOUNT_ID first}"
: "${AWS_DEMO_ZONE_ID:?Export AWS_DEMO_ZONE_ID first}"
: "${AWS_DEMO_ZONE_NAME:?Export AWS_DEMO_ZONE_NAME first}"

git clone --mirror git@github.com:<owner>/capstone.git /tmp/capstone-backup.git
git clone --mirror git@github.com:<owner>/capstone.git /tmp/capstone-rewrite.git
cd /tmp/capstone-rewrite.git
```

### Step 2: Single-Pass `git filter-repo` (Paths + Text + Commit Messages)

Builds `/tmp/replacements.txt` from your exported shell variables (never committed), runs **one single** `git filter-repo --sensitive-data-removal` invocation (requires `git-filter-repo` 2.47 or later, which added the flag; an older version rejects it and stops, [git-filter-repo docs](https://github.com/newren/git-filter-repo)), immediately deletes the temporary replacements file, and lists every binary file left in history for you to review, because `--replace-text` skips binary files:

```bash
cat > /tmp/replacements.txt <<EOF
${AWS_DEMO_ACCOUNT_ID}==><aws-account-id>
${AWS_DEMO_ZONE_ID}==><hosted-zone-id>
demo.${AWS_DEMO_ZONE_NAME}==><demo-domain>
${AWS_DEMO_ZONE_NAME}==><demo-root-domain>
EOF

git filter-repo \
  --sensitive-data-removal \
  --invert-paths \
  --path-glob 'specs/*/critique-runs/**' \
  --path-glob 'specs/*/consults/**' \
  --path-glob 'consults/**' \
  --path-glob 'specs/**/reviews/**' \
  --path-glob 'specs/*/checklists/**' \
  --path-glob 'specs/*/issues/**' \
  --path-glob 'specs/*/critique.md' \
  --path-glob 'specs/*/handoff.md' \
  --path-glob 'specs/*/resolution.md' \
  --path 'docs/issues/' \
  --path 'docs/industry-alignment.md' \
  --path 'docs/walkthrough/presentation-script.md' \
  --path 'docs/walkthrough/using-the-demo.md' \
  --replace-text /tmp/replacements.txt \
  --replace-message /tmp/replacements.txt

rm -f /tmp/replacements.txt

# --replace-text skips binary files: list every binary path left in history and open each one
# (images, PDFs, archives) to check it shows no live identifier before Step 4
git log --all --numstat --format= | awk -F '\t' '$1 == "-" { print $3 }' | sort -u
```

### Step 3: Preserve `commit-map` in Private `capstone-governance-logs`

Because `git filter-repo` rewrites commit SHAs referenced by historical governance records (`R1-C13`), archive `.git/filter-repo/commit-map` (old → new SHA mapping) into `capstone-governance-logs`. Export `CAPSTONE_DIR` as the path of your `capstone` checkout first; the block runs in a subshell under `set -euo pipefail`, so any failed command stops it with a non-zero exit. If it fails, stop here and do not publish:

```bash
(
  set -euo pipefail
  : "${CAPSTONE_DIR:?Export CAPSTONE_DIR (the path of your capstone checkout) first}"
  cp /tmp/capstone-rewrite.git/filter-repo/commit-map "$CAPSTONE_DIR/.governance/filter-repo-commit-map.txt"
  git -C "$CAPSTONE_DIR/.governance" add filter-repo-commit-map.txt
  git -C "$CAPSTONE_DIR/.governance" commit -m "chore(governance): archive filter-repo commit-map for public history"
  git -C "$CAPSTONE_DIR/.governance" push
)
```

### Step 4: Ref Pruning, Size Target & Fail-Closed History Verification (Must Pass Before Pushing)

Run in `/tmp/capstone-rewrite.git`. The block first prunes every ref Step 5 does not push (a mirror clone also carries `refs/pull/*` and branches), so the size and the history checks cover only `main` + tags. It runs in a subshell, so a `FAIL` line ends it with exit 1 without closing your terminal; on any `FAIL`, stop and do not publish. A `WARN` line does not stop it: it means the packed history missed the 15 MB target (`SC-005`), and you decide whether to publish:

```bash
(
  set -euo pipefail
  # 1) Prune every ref except refs/heads/main and refs/tags/*, then drop the objects only the pruned refs reached
  git for-each-ref --format='%(refname)' | while read -r ref; do
    case "$ref" in
      refs/heads/main|refs/tags/*) ;;
      *) git update-ref -d "$ref" ;;
    esac
  done
  git gc --prune=now

  # 2) Measure the packed history (size-pack, in KiB): over 15 MB prints a WARN for you to decide on, not a FAIL
  size_pack_kib=$(git count-objects -v | awk '$1 == "size-pack:" { print $2 }')
  if [ $((size_pack_kib * 1024)) -ge 15000000 ]; then
    echo "WARN: size-pack is ${size_pack_kib} KiB, over the 15 MB target; decide whether to publish" >&2
  fi

  # 3) Fail closed if ANY scrubbed identifier remains in any blob, commit message, author or committer field, or tag name
  for needle in "$AWS_DEMO_ACCOUNT_ID" "$AWS_DEMO_ZONE_ID" "$AWS_DEMO_ZONE_NAME"; do
    if [ -n "$(git log --all -S "$needle" --oneline)" ] || [ -n "$(git log --all --grep="$needle" --oneline)" ]; then
      echo "FAIL: found scrubbed identifier in history" >&2
      exit 1
    fi
    if [ -n "$(git log --all --format='%an %ae %cn %ce' | grep -iF "$needle")" ] || [ -n "$(git tag -l | grep -iF "$needle")" ]; then
      echo "FAIL: found scrubbed identifier in an author, committer or tag name" >&2
      exit 1
    fi
  done

  # 4) Fail closed if ANY governance archive path or removed private file remains anywhere in history
  if [ -n "$(git log --all --name-only --format= | grep -E '^(docs/issues/|consults/|specs/[^/]+/(critique-runs|consults|checklists|issues)/|specs/(.+/)?reviews/|specs/[^/]+/(critique|handoff|resolution)\.md$)')" ]; then
    echo "FAIL: governance archive path still in history" >&2
    exit 1
  fi
  for path in docs/industry-alignment.md docs/walkthrough/presentation-script.md docs/walkthrough/using-the-demo.md; do
    if [ -n "$(git log --all --oneline -- "$path")" ]; then
      echo "FAIL: removed private file still in history: $path" >&2
      exit 1
    fi
  done
  echo "PASS: rewritten history is clean"
)
```

### Step 5: Path A — Publish to a Fresh Public Repository & Re-Wire Integrations

1. **Archive the old private repository:** In GitHub Settings for the existing private `capstone` repo, rename it (for example `capstone-private-archive`) and keep visibility **Private** (archiving it read-only).

   Right after the rename and **before** step 2 creates the new `capstone`, repoint every old checkout's `origin` at the renamed repository. A new repository under the old name ends GitHub's repository redirect, so an old `origin` would then push pre-rewrite history to the public repository. The worktrees of `$CAPSTONE_DIR` share its remote setting, so one change covers them. Each `git remote -v` must show `capstone-private-archive` on both `origin` lines; repeat the change on any other machine's clone:
   ```bash
   (
     set -euo pipefail
     : "${CAPSTONE_DIR:?Export CAPSTONE_DIR (the path of your capstone checkout) first}"
     for repo in "$CAPSTONE_DIR" /tmp/capstone-backup.git; do
       git -C "$repo" remote set-url origin git@github.com:<owner>/capstone-private-archive.git
       git -C "$repo" remote -v
     done
   )
   ```
2. **Create the fresh public repository with Actions disabled** (step 5 enables them once the `demo` secrets and `DEPLOY_SUBJECT` are wired, so pushing `main` starts no deploy that cannot succeed; [Actions permissions API](https://docs.github.com/en/rest/actions/permissions)):
   ```bash
   gh repo create capstone --public --description "Enterprise micro-frontend, bounded MCP agent, and multi-tenant PostgreSQL platform on AWS"
   gh api -X PUT repos/<owner>/capstone/actions/permissions -F enabled=false
   ```
3. **Push ONLY `main` and tags** (never `refs/pull/*`):
   ```bash
   git remote add public git@github.com:<owner>/capstone.git
   git push public refs/heads/main:refs/heads/main
   git push public --tags
   ```
4. **Verify clean remote refs:**
   ```bash
   git ls-remote public 'refs/pull/*'   # must print nothing
   ```
5. **Re-wire repository-ID-bound integrations on the new public repository:**
   - Read the new repository's numeric GitHub ID (`gh api repos/<owner>/capstone --jq .id`), update `DEPLOY_SUBJECT` in `tools/infra/src/names.ts:156`, and run `pnpm nx run tools-infra:deploy-oidc` so the AWS OIDC deploy role trusts the new repository ID.
   - Recreate the `demo` GitHub Environment and add the three environment secrets `AWS_DEMO_ACCOUNT_ID`, `AWS_DEMO_ZONE_ID`, `AWS_DEMO_ZONE_NAME`, with `AWS_DEMO_ZONE_NAME` stored lowercase (§2.2; plus branch protection ruleset on `main`).
   - Only after the `demo` secrets and `DEPLOY_SUBJECT` are wired, enable Actions again: `gh api -X PUT repos/<owner>/capstone/actions/permissions -F enabled=true`.
   - Reconnect **SonarQube Cloud**, **Greptile**, and **Nx Cloud** to the new repository.
   - Issues and pull requests stay in the renamed private repository: `#NNN` references in ADRs, specs, and commit messages are archive IDs of that private repository, not links into the public one. `docs/limitations-and-roadmap.md` names post-v1 items by title and scope; open public Backlog issues on the new repository after publication if wanted.
6. **Fresh local checkout:**
   - Clone `git@github.com:<owner>/capstone.git` into a fresh local working copy, check `du -sh .git` against the 15 MB target (`SC-005`), clone `capstone-governance-logs` into `.governance/`, restore your local `private/` folder and exclude it locally again (a fresh clone's `.git/info/exclude` has no `private/` line: `echo 'private/' >> .git/info/exclude`, then `git check-ignore -v private/x.md` names `.git/info/exclude`), and discard any stale `.agents/approvals/` or pre-rewrite branches.
   - Remove `/tmp/capstone-rewrite.git` once verified (keep `/tmp/capstone-backup.git` offline until confident).
