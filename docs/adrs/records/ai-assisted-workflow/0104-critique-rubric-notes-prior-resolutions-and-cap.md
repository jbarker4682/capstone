# 0104. Critique seats apply the four-test triage rule, list notes, see earlier resolutions, and keep at most 5 critical or high findings each

- Status: Accepted
- Date: 2026-12-03
- Source: #56; Batch B (#195) unit 6, agreed with Gemini at
  `docs/issues/195-batch-b-review-workflow/reviews/batch-b-plan/49-claude.md` (private `capstone-governance-logs` archive) (turns 44 to
  49) and approved by the owner (2026-12-03, Option A); amends
  [ADR 0047](0047-two-plan-reviewers-through-their-apis.md),
  [ADR 0053](0053-consult-and-critique-seats-follow-provider-docs.md) and constitution Principle V (2.10.0)

## Terms

- **Critique, finding triage rule, gate, contention record:** see the [glossary](../../../glossary.md).
- **Seat:** one of the three reviewing models: Grok, Gemini, or a blind Claude.
- **Round, finding, resolution:** one critique run is a round; each problem a seat raises is a finding; its
  resolution is the decision recorded for it (`changed`, `kept` or `backlog`, with a reason).
- **Note:** a point a seat finds below the four-test bar, listed apart from its findings; recorded under `### Notes`
  in the round, it needs no resolution.
- **Severity rubric:** the four tests a seat applies before rating a finding `critical` or `high`; the same four as
  the finding triage rule.
- **Constitution, Principle V:** the project's principles (`.specify/memory/constitution.md`); Principle V lists what
  may be sent to the seats.
- **Review cycle:** the rounds run on one set of changes, at most three (ADR 0047).
- **`rejected.json`:** the file in a round's run folder that keeps the findings left out of the round.

## Context

- Spec 009 took 11 critique rounds in one day. Each `changed` resolution forced another round, the reviewer raised
  new minor findings on the new text, and four of round 11's 14 findings repeated ones resolved earlier (#56).
- The prompt asked for "edge cases" and gave no severity rubric and no limit (`tools/review/src/prompt.ts`). The four
  tests were already the owner's rule for resolving findings
  ([owner-communication.md](../../../ai-workflow/owner-communication.md), Finding triage rule), applied after the round,
  not by the seats.
- #56 was written when Grok was the only reviewer. Since ADR 0053 three seats answer blind and at the same time, a
  round is recorded only when all three give a valid answer, and an answer that fails the schema is never retried.
- Principle V's list of what the seats receive was closed: the spec's documents and the constitution, nothing else.

## Decision

1. **Rubric (#56 item 1).** The critique instructions give the four tests: a seat rates a finding `critical` or
   `high` only when it is a concrete failure, happens on the normal path of the spec's own stories, is caught by no
   lint, typecheck, listed test, validation task or verify step, and would change a contract, data shape or public
   interface if fixed after implementation. Such a finding's body names its failure scenario and the gate that
   misses it. The "edge cases" wording is gone.
2. **Notes (item 2).** The output schema (`OUTPUT_SCHEMA`) requires a `notes` list of strings. `critique-run` prints
   the notes after the findings and writes them under `### Notes` in the round; they are not table rows, so
   `critique-verify` never asks for their resolution.
3. **Earlier resolutions (item 4).** When `critique.md` already holds rounds with findings, `critique-run` sends
   their findings and resolutions after the files, under
   `=== Prior critique rounds (read-only context, not a file to cite) ===`, and tells the seats not to raise a `kept`
   or `backlog` finding again unless the files changed there in a way that makes a new concrete failure. They are
   not one of the files: a finding that cites `critique.md` is rejected, and the artifact hashes stay the spec
   files'. The round's `Inputs` line names the rounds sent (`prior resolutions (rounds …)`) before
   `constitution <version>`, which stays last for `critique-verify`; the run's `run.json` holds `prior_rounds`.
   Constitution Principle V allows it (2.9.1 to 2.10.0).
4. **Per-seat cap (item 5).** Each seat keeps at most `MAX_HIGH_FINDINGS_PER_SEAT` (5) `critical` or `high`
   findings: `critical` first, then `high`, each in the seat's order; `medium` and `low` are not capped. The rest go
   to `rejected.json` with the reason `exceeds per-seat cap of 5 critical/high findings` and are printed; the answer
   itself is kept.

Not taken from #56:

- **Item 3** (medium and low findings recorded as `noted` automatically): outside #195's scope line; items 1 and 2
  already move minor points into notes, which need no resolution; and every point a seat still puts in `findings`
  keeps needing a written resolution, so a seat cannot hide a real defect by rating it `medium` or `low`.
- **Items 6 and 8** (checkbox ticks and the hash; `critique-skip` refusing uncommitted ticks): settled by
  [ADR 0103](0103-finish-ticks-phase-tasks.md): ticks leave the hash unchanged, and `finish` commits them with the
  phase. No code change.
- **Item 7** (a constitution amendment made by the reviewed tasks leaves the round stale): Backlog issue #383.

## Consequences

- The seats triage before they write, by the owner's own rule, and minor points cost no resolution.
- A later round sees what earlier rounds settled; a settled finding is raised again only where the files changed.
- A round keeps at most 15 `critical` or `high` findings (5 per seat); a verbose seat is trimmed, never failed.
- `critique.md` rounds can end with a `### Notes` block. The record contract
  (`specs/008-ai-review-agents/contracts/critique-record.md`) is unchanged; `tools/review/README.md` lists the
  departure, as it does for ADRs 0047 and 0053.
- The constitution moved to 2.10.0, so a critique record reviewed against 2.9.1 asks for a new round at its next
  `critique-verify`; no spec branch was open.

## Alternatives considered

- **One cap per round, as #56 words it:** the seats answer blind and at once, so the code would have to rank findings
  across seats; a cap per seat keeps each seat's own ranking.
- **Fail the answer past the cap** (#56's "fail parsing"): a failed answer is never retried and loses the whole paid
  round (ADR 0053).
- **Send `critique.md` as one of the numbered files:** a seat could cite it as a finding's file, and every round's
  header and summary would go too, not only the findings and their resolutions.
- **Medium and low findings `noted` automatically** (item 3): see above.
