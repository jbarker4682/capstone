# 0111. Self-fix own-branch target failures, narrow ambiguity stops, relax property JSDoc, and add a Claude Code Stop hook

- Status: Accepted
- Date: 2026-12-22
- Source: Spec 016 (#46, #58), owner decisions of 2026-12-22; amends [0006](0006-spec-driven-workflow.md),
  [0058](0058-repo-agent-settings-tracked.md) and [0066](0066-agent-gates-and-rules-card.md)

## Context

Three workflow rules were causing avoidable stops and churn during implementation:

- `AGENTS.md` §0.2 stopped work or required a peer exchange round even for routine lint, typecheck, or unit failures
  caused by the active branch's own edits inside already-approved files.
- `stop-on-ambiguous-or-conflicting-prompt` stopped on low-risk, reversible ambiguities that neither touched a
  protected path nor changed a public contract or spec.
- Mandatory per-property JSDoc/`@example` tags and strict member ordering added boilerplate comments and mechanical
  reordering churn without catching real defects.
- Claude Code sessions could finish a turn with broken uncommitted TypeScript changes instead of automatically
  running affected lint and typecheck before stopping.

## Decision

- **Own-branch target failure self-fix (`AGENTS.md` §0.2):** When a check fails because of this branch's changes and
  the fix is inside the approved files, the agent fixes it and reruns, up to 3 attempts per check, with no peer or
  owner turn. Checks may never be made to pass by adding suppressions (except `T017` ADR 0080 baselines), skipping or
  weakening tests, or changing rule settings. The agent stops and reports only if the failure is pre-existing, needs a
  file outside the plan, or survives 3 attempts.
- **Narrowed ambiguity stops (`stop-on-ambiguous-or-conflicting-prompt`):** Stop and ask the owner only when the
  choice is hard to undo, touches a protected path, or changes a public contract or the spec. Otherwise take the safer
  reading, record the assumption in the report, and continue.
- **Relaxed property JSDoc and dropped member ordering (`AGENTS.md` §6, `docs/ai-workflow/standing-rules.md`):**
  Property JSDoc is needed only where the name and type do not explain the property. Member ordering is no longer a
  rule, and `capstone/interface-hygiene` checks `readonly` immutability only.
- **Claude Code-only `Stop` hook (`.agents/hooks/stop-verify.sh` in `.claude/settings.json`):** When Claude Code
  prepares to stop with uncommitted TypeScript changes (`.ts`, `.tsx`, `.mts`, `.cts`), the hook runs `lint`
  and `typecheck` on the projects those uncommitted changes affect (`--base=HEAD`, Nx cache on; the full uncached run
  stays in `AGENTS.md` §5). On failure it writes up to 40 error lines to `stderr` and exits `2` so Claude Code fixes
  them, allowing the stop after 3 blocked attempts in a row; a passing check resets the count. Non-Claude harnesses (`AGENT != claude`, including Grok CLI
  reading `.claude/settings.json`) exit `0` immediately.

## Consequences

- Agents resolve routine lint, type, and test regressions on their own branch changes locally without pulling in a
  peer or the owner, while pre-existing and off-plan failures still hard-stop.
- Claude Code gets deterministic end-of-turn verification on uncommitted TypeScript edits, bounded to 3 blocks in a
  row so it cannot loop indefinitely.
- Interface definitions stay `readonly` without boilerplate JSDoc comments or member-sorting diffs.

## Alternatives considered

- **Keep immediate stop on every target failure (status quo):** costs an extra owner or peer round for every minor
  typo or lint hit in new code.
- **Add the `Stop` hook to Antigravity and Grok CLI too:** not requested; Antigravity and Grok CLI have distinct turn
  lifecycles and are excluded so only Claude Code's implementation turns run `stop-verify.sh`.
