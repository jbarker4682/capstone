# Quickstart: validating the review pipeline

Run on spec 008 itself (FR-014). Formats: [contracts/](./contracts/), [data-model.md](./data-model.md).

## Prerequisites (owner, once per machine)

- `grok` on `PATH` and signed in: `grok models` lists models, also with the minimal environment the
  tool uses (research R1; confirmed in T003).
- Linux/WSL: `bubblewrap` installed (`bwrap --version`); Grok's read-only sandbox refuses to start
  without it.
- Greptile app connected to `jbarker4682/capstone`.
- No Grok Claude Code plugin is needed; the repository does not use it.

## Scenarios

0. **Tool checks** (FR-017)
   - `pnpm nx run tools-review:unit --skip-nx-cache` passes: every check and message in
     [contracts/review-cli.md](./contracts/review-cli.md) has a unit test.

1. **Critique before implementation** (US1, FR-001–FR-004, SC-005)
   - With spec, plan, tasks committed on the branch, run `/review-critique specs/008-ai-review-agents`.
   - Expect: a new round in `critique.md` names Grok Build, a Grok model, the date, the reviewed
     commit, the inputs (three artifacts in full, constitution version), and hashes equal to
     `git hash-object` of the current files; after resolutions, `critique-verify` exits 0 with
     `Status: complete`; the owner judges at least one finding useful.

2. **No critique, no implementation** (US1 scenario 3, FR-006)
   - After the `start` check is implemented, on a phase branch with a clean working tree: rename
     `critique.md` to `critique.md.bak` (uncommitted), run
     `milestone start specs/008-ai-review-agents <next phase>`, then rename it back. The rename is
     never staged or committed; `git status --short` is clean afterwards.
   - Expect: stop with "No critique for …"; no issue, branch, or file is created.

3. **Stale critique** (edge case: artifacts changed)
   - After the critique, edit `plan.md` (committed or not), then run `milestone start … <phase>`.
   - Expect: stop with "plan.md changed since the critique"; passes again after a new round.
   - Same phase, before a new round: `milestone finish` stops with the same message.
   - Legal path: commit the `plan.md` change on its own (`docs(spec): …`), run `/review-critique`,
     resolve the round; then `finish` passes.
   - `finish` with `critique.md` missing also stops (spec 008 and later).
   - After the authoring PR is squash-merged, a re-critique on the spec branch is just
     `/review-critique` again: all three files are sent in full, whatever changed.

4. **PR review answered** (US2, FR-007, FR-008)
   - Open the spec's PR with the last phase's `milestone finish` (Greptile starts only once the PR is open); wait for
     its review; run `milestone review`.
   - Expect: each summary and inline item listed with a proposal; after approval the PR body has
     `## Review findings` with one line per item and still has `Closes #<issue>`.

5. **No current review, no merge** (US2 scenario 3, FR-009)
   - Push a commit to a reviewed PR and re-trigger Greptile, then say "merge" before it finishes.
   - Expect: stop with "Greptile has not reviewed <sha>"; merges once it has and findings are
     answered, with `--match-head-commit` set to the SHA `pr-check` verified.

6. **Documented for every agent** (US3, FR-011, FR-012)
   - Read `AGENTS.md`, `.claude/skills/milestone/SKILL.md`, `.claude/skills/review-critique/SKILL.md`,
     `.cursor/commands/milestone.md`, `docs/ai-workflow/README.md`: each names both steps, their
     place, and finding handling; the README states what the gates protect against (research R9).
   - Constitution: version 1.7.0; Principle V names Grok Build and Greptile with what each receives.

## Definition of done

`pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache`
passes, and scenarios 0–6 hold.
