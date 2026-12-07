# 0102. A 5/5 Greptile summary counts as answered; each inline comment still needs an answer

- Status: Accepted
- Date: 2026-12-03
- Source: #189 (owner, 2026-11-13: answering a 5/5 summary with nothing to answer is unnecessary churn); Batch B
  (#195) unit 1, agreed with Gemini at
  `docs/issues/195-batch-b-review-workflow/reviews/batch-b-plan/07-claude.md` (private `capstone-governance-logs` archive) and approved by
  the owner (Q1b, 2026-12-03); amends [ADR 0065](../cloud-and-delivery/0065-github-actions-ci-and-cd.md) decision 7

## Terms

- **Greptile, Greptile confidence score (5/5 summary), milestone workflow:** see the [glossary](../../../glossary.md).
- **Summary comment:** Greptile's one comment per pull request that sums up its review; Greptile edits it in place on
  each review, and its footer names the commit it reviewed.
- **Inline comment:** a Greptile comment on one line of the diff.
- **`pr-check`:** the `tools-review` command that the milestone `review` and `merge` steps run; it prints
  `verified <sha>` only when Greptile has reviewed the head commit and every item has an answer line.
- **Answer line:** `<URL> | fixed|kept | <reason>`, under `Answered at <head sha>` in the pull request body's
  `## Review findings` section.

## Context

- `pr-check` asked for an answer to Greptile's summary on every review, even at 5/5 with nothing to answer: a pull
  request with one summary and no inline comments (#187) still needed a `kept` line for its summary. The owner called
  this unnecessary churn (#189).
- ADR 0065 rejected "a Greptile confidence score of 5/5 as the gate" because the score is not a list of open
  findings: one pull request scored 5/5 with two open inline findings (#181).
- The score is a hidden line in the summary comment, `<!-- greptile_confidence_score:5 -->` at 5/5, byte for byte the
  same in the unit tests' stored comments from an early pull request (#36) and on Batch E's pull request (#380).

## Decision

1. When the latest summary covers the head commit and carries `<!-- greptile_confidence_score:5 -->`, `pr-check`
   counts the summary as answered and prints `<url> summary 5/5, no answer needed`.
2. Each inline comment still needs its own answer line, whatever the summary's score.
3. A summary that scores below 5 needs an answer line, as before.
4. 5/5 is still not the merge gate: a merge still waits for `verify`, the `Greptile Review` check and `pr-check`
   (ADR 0065 decision 7). A summary of an older commit still fails `pr-check`'s head-commit check, whatever its score.

## Consequences

- A pull request whose summary is 5/5 and that has no inline comments verifies with no `## Review findings` section;
  the milestone `review` step writes no answers for it.
- Answers to inline comments, and to any summary below 5, stay on record in the pull request body as before.
- The rule is in spec 008's contract (`specs/008-ai-review-agents/contracts/review-cli.md`, `pr-check`), the
  [`tools-review` README](../../../../tools/review/README.md) and the milestone skill's `review` step.
- If Greptile changes how it writes the marker, `pr-check` no longer finds it and asks for the summary's answer again,
  as it did before this record.

## Alternatives considered

- **Keep answering every summary** (ADR 0065 as it stood): a 5/5 summary's answer is always "kept, nothing to
  answer", so the line records nothing.
- **5/5 waives every answer, inline comments included:** ADR 0065 already rejected it; a 5/5 review can still hold
  open inline findings (#181).
- **Rewrite ADR 0065's decision 7:** records are not rewritten to change a decision ([README](../../README.md)); an amending
  record keeps 0065's reasons readable.
- **Leave spec 008's contract as it was and list this rule among the `tools-review` README's exceptions** (Q1a): the
  owner chose to keep the contract current (Q1b, 2026-12-03).
