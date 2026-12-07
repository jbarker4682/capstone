# Contract: Docs Topology, Scannable Formatting & Public Hygiene

**Spec:** `specs/015-docs-by-audience`  
**Owner Issues:** `#153`, `#154`, `#152`, `#14`, `#387`, `#371`, `#395`

---

## Terms

- **Public doc:** any tracked Markdown file in `capstone` outside test fixtures and generated `erd.md` outputs.
- **Mermaid public link:** `[View in Mermaid Chart](https://mermaid.ai/d/<documentID>)` placed directly above its fenced `mermaid` code block.
- **Excluded locally (`.git/info/exclude`):** ignored by the checkout's own untracked ignore list rather than the tracked `.gitignore`; `private/` is excluded this way.
- **Placeholder token:** a standardized angle-bracket placeholder (`<aws-account-id>`, `<hosted-zone-id>`, `<demo-domain>`) used in public architecture and infrastructure docs instead of live operational values.

---

## 1. Audience Entry Points & Responsibilities

| File | Audience | Required Sections | Constraints |
|---|---|---|---|
| `README.md` | First-time visitors (all roles) | Architecture-depth opening statement framing the platform (micro-frontend shell, bounded agentic LLM/MCP runtime, multi-tenant PostgreSQL/RLS, AWS CDK delivery—no job-search framing), *"Live demo shown on request"* callout, 60-second system snapshot, Audience routing table, High-level architecture summary, Quick local start link, one-sentence `docs/glossary.md` pointer | Zero clickable live demo URLs; zero `12-1` / `2026-12-01` dates; zero links to removed private guides; zero `#NNN` archive IDs; no embedded demo GIF/video. |
| `docs/start-here.md` | First-time technical reviewers | Lead summary, 3-minute guided tour table, links to the 3 flagship decision one-pagers, key engineering highlights, links to `docs/architecture/README.md`, `docs/competencies.md`, `docs/walkthrough/developer-setup.md`, and `docs/limitations-and-roadmap.md` (as `spec.md` US1 scenario 2), one-sentence `docs/glossary.md` pointer | Concise (under 150 lines); zero `#NNN` archive IDs; every link verified. |
| `docs/decisions/README.md` | Architects & senior engineers | Overview table of the 3 flagship decision one-pagers + link to `docs/adrs/README.md`, one-sentence `docs/glossary.md` pointer | Standard GFM only; zero `#NNN` archive IDs. |
| `docs/decisions/bounded-agent-and-mcp.md` | Architects & senior engineers | Problem, Chosen Architecture, Rejected Alternatives, Evidence & ADRs (links to `docs/adrs/agent-chat-and-ai-000.md` and implementing projects), one-sentence `docs/glossary.md` pointer | Concise one-pager: at most 100 lines; zero `#NNN` archive IDs. |
| `docs/decisions/multi-tenant-data-and-rls.md` | Architects & senior engineers | Same one-pager structure, linking `docs/adrs/data-platform-and-schema-000.md`, `docs/adrs/data-governance-and-audit-000.md`, and data projects, one-sentence `docs/glossary.md` pointer | Concise one-pager: at most 100 lines; zero `#NNN` archive IDs. |
| `docs/decisions/runtime-micro-frontends-and-design-system.md` | Architects & senior engineers | Same one-pager structure, linking `docs/adrs/frontend-and-federation-000.md` and web projects, one-sentence `docs/glossary.md` pointer | Concise one-pager: at most 100 lines; zero `#NNN` archive IDs. |
| `docs/README.md` | Executive & engineering reviewers | Lead, `## Snapshot` table (one row per competency with one-line summary, `Built` / `In progress` / `Planned` item counts matching `docs/competencies.md` exactly, and `Dig deeper` links — no duplicate executive-summary prose), `## Where to go next`, one-sentence `docs/glossary.md` pointer | Zero `12-1` or `Later` columns; zero live demo URL links; zero `#NNN` archive IDs. |
| `docs/competencies.md` | Technical reviewers | Lead + Status key (`Built` / `In Progress` / `Planned`, target estimates on open items, *"Not yet observed live"* note), `## Architecture overview (C4 container level)` (updated to `<demo-domain>` and `/d/<id>`), one-sentence `docs/glossary.md` pointer between `---` dividers, 12 `## N.` headings with 136 `###` item sections (`What`, `Why`, `Status`, `Read more`) | Single home for item statuses and target estimates; zero stale branch-in-progress prose for merged items; zero links to removed private guides; zero `12-1` labels; zero `#NNN` archive IDs. |
| `docs/limitations-and-roadmap.md` | Reviewers & maintainers | v1 scope summary (*"shown on request"*), Known Limitations grouped by area, Post-v1 Roadmap, one-sentence `docs/glossary.md` pointer | Zero `due on 2026-12-01` or `12-1` labels; plain unlinked `#NNN` archive IDs permitted. |
| `docs/walkthrough/README.md` | Developers | Points directly to `developer-setup.md`, `docs/architecture/README.md`, `docs/limitations-and-roadmap.md`, one-sentence `docs/glossary.md` pointer | Zero references to `presentation-script.md` or `using-the-demo.md`. |
| 49 Nx project `README.md` files | Developers | 1–2 sentence lead + bold lead-in metadata bullets, `[View in Mermaid Chart](https://mermaid.ai/d/<documentID>)` directly above fenced `mermaid` diagram, project sections, `## Competencies` (`### Implemented` and `### Planned`, each entry linking `docs/competencies.md#<item>` and naming its diagram), bottom-placed `## Terms` (0–5 local terms + one-sentence glossary/hub pointer) | Zero status words (`Built` / `In Progress` / `Planned`) or target dates inside `## Competencies`; plain unlinked `#NNN` archive IDs permitted. |

---

## 2. Scannable Markdown Formatting Standard

Every doc authored or refreshed in Spec 015 (`README.md`, `docs/**` outside immutable `docs/adrs/records/**` bodies, `packages/README.md`, and all 49 Nx project `README.md` files) MUST obey these formatting rules:

1. **Opening lead:** Start with a 1–2 sentence plain-language summary (at most 4 lines) directly beneath `# Title` stating what the document covers and who it is for, with any extra metadata or decision links in **bold lead-in** bullets beneath it.
2. **Terminology — Senior-Engineer Stranger Test (`AGENTS.md` §5, `#395`):** Define only repo-specific concepts and non-obvious cross-domain acronyms or standards (never universal tech terms, plain English, UI chrome, code identifiers, env vars, CLI flags, file names, CSS/ARIA/SQL literals, or review/task IDs). `docs/glossary.md` holds cross-cutting terms plus a `## Domain glossaries` table linking down to domain hubs (`docs/ai-workflow/README.md`, `docs/adrs/README.md`, `docs/architecture/*.md`). Add a bottom-placed `## Terms` section only when a doc introduces 1–5 specialized local terms (ADR hubs and project READMEs also retain bottom-placed `## Terms`), followed by a one-sentence link to the glossary or domain hub (no itemized pointer lists); docs with zero local terms carry the one-sentence link alone. Existing 103 ADR records retain their `## Terms` sections as written.
3. **Section dividers:** Place a `---` horizontal rule before **every** `##` heading, including the first, for clean visual rhythm on GitHub.
4. **Short paragraphs:** Keep narrative paragraphs to at most 4 lines; break multi-point explanations into bullet lists with **bold lead-ins** or Markdown tables.
5. **Structured items and one home per fact:** Use concise tables in `docs/README.md` and `docs/adrs/*-000.md`, and concise `###` item sections (`What` / `Why` / `Status` / `Read more`) in `docs/competencies.md` — moving long narratives into dedicated topic docs or ADRs and linking to them. Statuses (`Built`, `In Progress`, `Planned`) and target estimates live only in `docs/competencies.md` (and as summary counts in `docs/README.md`).
6. **Pure GitHub-Flavored Markdown & link checks (`#371`):** Use relative Markdown links (`[label](relative/path.md)`), standard GFM tables, and fenced ```` ```mermaid ```` blocks. Never use Obsidian wikilinks (`[[...]]`) outside fenced code blocks and inline code spans. `tools-lint:check-links` verifies tracked/would-be-tracked file and directory targets without checking `#anchor` fragments (heading anchors are verified separately, with CI enforcement deferred to `T024`).
7. **Archive IDs (`#NNN`):** Zero `#NNN` archive IDs on front-door pages and `docs/competencies.md`; plain unlinked `#NNN` archive IDs are permitted in topic docs, `docs/limitations-and-roadmap.md`, ADRs, specs, and project READMEs (zero `github.com/<owner>/<repo>/(issues|pull)/` links).

---

## 3. Public Hygiene & Sanitization Rules

### Removed from Git Tracking (`#387`)

- `docs/industry-alignment.md`
- `docs/walkthrough/presentation-script.md`
- `docs/walkthrough/using-the-demo.md`

*(Owner's local copies remain untouched in `private/`, excluded locally (`.git/info/exclude`).)*

### Forbidden Strings in All Tracked Public Files

| Forbidden Literal / Pattern | Allowed Replacement in Public Docs / Specs | Notes |
|---|---|---|
| Live demo hostname (`demo.$AWS_DEMO_ZONE_NAME`) | `<demo-domain>` (in architecture/CDK docs) or omit and state *"Live demo shown on request"* (in `README.md` / overview) | Includes Mermaid diagram node/edge labels in both Markdown and Mermaid Chart source. |
| Live root domain (`$AWS_DEMO_ZONE_NAME`) | `<demo-root-domain>` or `<demo-domain>` | Includes `tools/infra/README.md`, `docs/adrs/records/security-and-auth/0091-*.md`, `docs/architecture/demo-sign-in.md`. |
| Live 12-digit AWS account ID (`$AWS_DEMO_ACCOUNT_ID`) | `<aws-account-id>` | Includes `docs/adrs/records/cloud-and-delivery/0062-*.md`, `specs/013-ci-deploy/**`, `tools/infra/README.md`. |
| Live Route 53 hosted zone ID (`$AWS_DEMO_ZONE_ID`) | `<hosted-zone-id>` | Includes `tools/infra/README.md` and `specs/014-demo-login/**`. |
| `industry-alignment.md`, `presentation-script.md`, `using-the-demo.md` | Remove links/mentions completely | Zero references in tracked files outside `specs/015-docs-by-audience/**` (as `SC-002`), where Spec 015 names the removed paths. |
| `due on 2026-12-01`, `\b12-1\b` | `Built` / `In Progress` / `Planned` or *"v1"* | Applied across all public Markdown docs (excluding Spec 015 and immutable `docs/adrs/records/**`). |
| `[[...]]` (Obsidian wikilinks) | Standard `[label](path.md)` | Enforced repo-wide in tracked `.md` files outside fenced code blocks and inline code spans (`#371`). |

---

## 4. Mermaid Chart Link & Lifecycle Standard

1. **Link format in every tracked public doc:**
   ```markdown
   [View in Mermaid Chart](https://mermaid.ai/d/<documentID>)

   ```mermaid
   ...
   ```
   ```
2. **Domain folder placement:** Every active diagram MUST sit in one of the 8 domain folders (`Databases`, `System Design`, `Security`, `Frontend`, `AI`, `Testing`, `CI/CD`, `Backend`) with title `[Domain - Subject] What it shows · spec-NNN` (no `[DRAFT: ...]` prefix).
3. **Archiving:** Superseded or unlinked diagrams move to `Archives` with title `[ARCHIVED: Domain - Subject] ...`.
4. **Zero active drafts:** After Spec 015 completes, Mermaid Chart `Drafts` and `Personal` hold **0** active capstone diagrams.
5. **Public sharing verification:** Every linked `<documentID>` is listed in `specs/015-docs-by-audience/quickstart.md` so the owner toggles public access in Mermaid.ai before flipping the repository public.
