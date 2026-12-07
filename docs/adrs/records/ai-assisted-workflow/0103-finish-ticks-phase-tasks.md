# 0103. `milestone finish` ticks a phase's tasks in the phase's commit; ticks in `tasks.md` need no skip

- Status: Accepted
- Date: 2026-12-03
- Source: #162; Batch B (#195) unit 4, agreed with Gemini at
  `docs/issues/195-batch-b-review-workflow/reviews/batch-b-plan/30-gemini.md` (private `capstone-governance-logs` archive) and approved
  by the owner (2026-12-03); amends [ADR 0060](0060-one-spec-workflow.md), which left this open ("Not decided here")

## Terms

- **Critique, housekeeping change:** see the [glossary](../../../glossary.md).
- **Checkbox tick:** changing a task line in a spec's `tasks.md` from `- [ ]` to `- [x]`.
- **Critique hash:** the fingerprint `critique-verify` compares to tell whether a spec file changed since its last
  critique round.
- **Housekeeping skip:** the owner's `critique-skip` record for a housekeeping change, in place of a new critique
  round.
- **`finish`:** the milestone skill's step that commits a phase, closes its issue and, after the last phase, opens the
  pull request.
- **Phase commit:** the one commit `finish` makes for a phase.

## Context

- ADR 0060 recorded "Ticking a `tasks.md` checkbox tripped `critique-verify`" and left the fix to #162: "Not decided
  here: `finish` ticking a phase's tasks and `critique-verify` ignoring checkbox-only changes".
- The critique hash has cleared `tasks.md` checkboxes since spec 008 (`tools/review/src/record.ts:75-79`, commit
  `d9dde23`; [ADR 0044](0044-critique-covers-design-documents.md)), and a unit test covers a tick-only change.
- Still, no workflow step ticked a phase's tasks, and the milestone skill, `docs/ai-workflow/process.md` and the
  glossary sent every checkbox change to the owner's housekeeping skip.

## Decision

1. For Phases 1 and up, `finish`'s approval plan lists the phase's task IDs to tick in `<spec-dir>/tasks.md`. After
   the owner's approval, `finish` ticks them, runs `critique-verify` again, and commits `tasks.md` with the phase's
   commit (one commit per phase).
2. A tick in `tasks.md` needs neither a new critique round nor a housekeeping skip. A tick together with a text change
   is still a change: `critique-verify` reports `tasks.md changed since the critique` (a unit test in
   `tools/review/src/critique.unit.ts`).
3. Other housekeeping changes, checkboxes outside `tasks.md` included, still use the owner's skip.

## Consequences

- Each finished phase's tasks show as ticked in `tasks.md`.
- No owner skip after a `finish`; the milestone skill, `docs/ai-workflow/process.md` and the glossary say so.
- Phase 0 and `issue/…` branches are unchanged: Phase 0 runs no tasks, and an issue branch has no `tasks.md`.

## Alternatives considered

- **Ticks in their own commit** (#162's first wording): a second commit and approval per phase, and `critique-verify`
  gains nothing, since the hash ignores ticks.
- **Keep the owner's skip for `tasks.md` ticks:** an owner action per phase for a change the hash already ignores.
