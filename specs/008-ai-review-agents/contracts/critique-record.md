# Contract: critique record

Path: `specs/<NNN>-<name>/critique.md`. Fields are defined in [../data-model.md](../data-model.md).

```markdown
# Critique: <spec title>

- **Status**: complete
- **Reviewer**: Grok Build (xAI), grok CLI 1.0.62, via tools-review
- **Model**: grok-4.7-build
- **Date**: 2026-10-22
- **Reviewed commit**: <40-char SHA>
- **Inputs**: spec.md, plan.md, tasks.md (full text), constitution 1.7.0
- **Artifact hashes**:
  - spec.md: <git hash-object>
  - plan.md: <git hash-object>
  - tasks.md: <git hash-object>
- **Verdict**: needs-attention

## Round 2

<the reviewer's summary, one paragraph>

| ID | Severity | Title | Location | Resolution | Reason |
|---|---|---|---|---|---|
| R2-C1 | high | <title> | plan.md:40-52 | kept | <why> |

## Round 1

- **Model**: … **Date**: … **Reviewed commit**: … **Verdict**: …

<summary>

| ID | Severity | Title | Location | Resolution | Reason |
|---|---|---|---|---|---|
| R1-C1 | high | <title> | tasks.md:12-12 | changed | <what changed> |
```

Rules:

- The header (Model through Verdict) describes the latest round; each earlier round keeps a one-line
  header of its own and its full findings table, so its resolutions stay checked.
- No findings in a round: its table is replaced by `No findings.`
- Table cells: `|` is written as `\|` and newlines as a space; reading turns `\|` back into `|`, so
  a title such as `Handle A | B` keeps its text and the table keeps its six columns.
- Skipped: `Status: skipped`, then `- **Reason**: <owner's reason>`, `- **Date**`, and
  `- **Artifact hashes**` (the content the skip covers); no other fields.
- Every round sends all three artifacts and the constitution in full and records the hashes of the
  text sent.
- Rounds are written by `review critique-run` and statuses by `review critique-verify
  --update-status` ([review-cli.md](./review-cli.md)); a failed or malformed run adds no round.
- `review critique-verify` reads `Status`, `Artifact hashes`, the latest round's Reviewer, and
  every round's Resolution column; a cell other than `changed` or `kept` (including `?`) in any
  round counts as unresolved.
