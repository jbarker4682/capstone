# Data model: AI review agents

No database: the entities are Markdown files and GitHub content. Formats are in
[contracts/critique-record.md](./contracts/critique-record.md).

## Critique record

One file per spec: `specs/<NNN>-<name>/critique.md`. The header describes the latest round; earlier
rounds stay in the file, newest first, each with its full findings table. While a run is in
progress, `critique.md.lock` exists next to it.

| Field | Source | Rule |
|---|---|---|
| Status | `complete`, `open`, or `skipped` | `complete` only when the latest round's findings are all resolved and its artifact hashes match the files; `open` while a round's changes await the next round; `skipped` needs an owner reason |
| Reviewer | `Grok Build (xAI), grok CLI <version>, via tools-review` | required |
| Model | the model named in `grok`'s JSON output (research R2) | required; exactly one; must not be a Claude model (FR-001) |
| Date | run date, `YYYY-MM-DD` | required |
| Reviewed commit | `git rev-parse HEAD` when the round ran | required; full SHA; information only (does not survive the squash merge) |
| Inputs | the files embedded in the prompt | always `spec.md`, `plan.md`, `tasks.md` (full text) and the constitution with its version |
| Artifact hashes | `git hash-object` of the copies sent to the reviewer, with `tasks.md`'s checkboxes cleared; `HEAD` and the working tree must still match when the run ends | required, also for `skipped`; `milestone start` and `milestone finish` compare them with the working-tree files |
| Verdict | output `verdict`: `approve` or `needs-attention` | required |
| Summary | output `summary` | required |
| Findings | table, one row per output finding; Resolution and Reason start as `?` | may be empty |

**Lifecycle**: round written by `review critique-run` (only when `grok` exits 0, its output matches
the schema and names one non-Claude model, and nothing changed during the run; anything else fails
with no round written) → agent proposes resolutions → owner approves → cells written → `review critique-verify
--update-status` sets `Status`. If any resolution
is `changed`, `Status: open` until a new round reviews all three artifacts again; when a round needs
no artifact change and its hashes match, `Status: complete`. A `complete` record becomes **stale**
when any artifact's hash differs from the recorded one; stale or `open` blocks `milestone start` and `milestone finish`.

## Finding

| Field | Source | Rule |
|---|---|---|
| ID | `R<round>-C<n>` (e.g. `R1-C2`) | unique within the record |
| Severity | finding `severity`: critical, high, medium, low | required |
| Title | finding `title` | required |
| Location | finding `file:line_start-line_end` | required |
| Resolution | `changed` or `kept` | required in every round before `milestone start` (SC-003) |
| Reason | what changed, or why kept | required |

Body, confidence, and recommendation are not stored: `critique-run` prints body and recommendation
as untrusted reviewer text for the agent proposing resolutions, and they are summarized into Reason
only when they explain the resolution; the raw output is not committed (it may restate repository
content verbatim). Cells escape `|` as `\|` and newlines as a space (contracts/critique-record.md).

## PR review

Lives on GitHub; the repository keeps only the answers.

| Part | Where | Rule |
|---|---|---|
| Summary | issue comment by `greptile-apps[bot]`, body starts `<!-- greptile_summary -->` | the latest one's `Last reviewed commit` SHA must equal the PR head SHA before merge; its URL must be answered |
| Inline comments | PR review comments by `greptile-apps[bot]`, read with `--paginate` | each URL listed under `## Review findings` before merge |
| Answers | `## Review findings` in the PR body | `Answered at <head sha>`, then one line per summary and inline item, `<URL> \| fixed\|kept \| <reason>` with a non-empty reason (incomplete lines do not count); written read-modify-write, the rest of the body (incl. `Closes #<issue>`) kept |

## Skip record

Allowed only on the owner's explicit decision (FR-010).

- Plan side: `critique.md` with `Status: skipped`, the reason, the date, and the artifact hashes
  the skip covers; no findings. Any later change to an artifact needs a new round or a new skip.
- Plan side, written only by `review critique-skip` (run by the owner only).
- PR side: a `## Review skip` section in the PR body, `Skipped by owner at <head sha>: <reason>`,
  written only by `review pr-skip` (run by the owner only); valid only while that SHA is the PR
  head. Skip lines anywhere else are ignored.
