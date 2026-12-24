# 0109. Three-agent consensus approves unprotected changes, phases run on, a ledger records them, and the hand-off pieces get distinct names

- Status: Accepted
- Date: 2026-12-18
- Source: Spec 016 (#46, #52), owner workflow decisions of 2026-12-18; amends
  [0054](0054-hand-off-per-branch.md), [0066](0066-agent-gates-and-rules-card.md),
  [0072](0072-owner-approval-records.md), [0087](0087-approve-lines-and-approval-queue.md) and
  [0108](0108-gemini-led-phase-plans-and-pre-pr-branch-review.md)

## Context

Under [0072](0072-owner-approval-records.md) and [0087](0087-approve-lines-and-approval-queue.md), every file edit
and every commit needs the owner's `approve <code>`. Under [0108](0108-gemini-led-phase-plans-and-pre-pr-branch-review.md),
each phase plan is reviewed in a three-agent ring (Gemini, Claude Code and the Grok CLI) before the owner approves
it. Two costs follow:
- The owner stops each phase twice, once for the plan the three agents already agreed on and once for each
  current-spec bug, lint or test fix found while carrying it out. The owner usually answers from a phone.
- After `milestone finish`, no phase starts until the owner says so, even when the next phase is already specified
  in `tasks.md`.

The ring check itself was weak. `gate-open.sh` sorted turn files by name, so `100-*.md` sorted before `99-*.md`. It
read only the newest turn's status, so a ring was not checked for three distinct agreeing members.

Two pieces of tooling were both called "handoff". `.agents/hooks/session-handoff.sh` loads a branch's hand-off when a
session starts, and the `handoff` skill writes one when a session ends. Agents and the owner confused the two.

## Decision

- **Consensus approval.** When no owner approval record covers a change, `.agents/hooks/approval.sh check` accepts it
  if a closed three-agent plan covers it. The plan must be in a folder directly under the branch's own
  `reviews/` folder (`$GOV_DIR/specs/<spec>/reviews/*/`, or the issue folder's), and that folder must meet all of
  these:
  - its `Ring:` line names `gemini`, `claude` and `grok`;
  - its newest turn does not say `your-turn` or `needs-owner`;
  - leaving out trailing `moved` turns and every `*-owner.md` turn, it holds at least R and at most 3R turns (at most
    three rounds, 9 turns for three members);
  - its last R turns say `Status: agreed`, come from R distinct ring members, and each carries
    `Escalation-Required: no`;
  - the newest of those R turns that holds a `files` block also carries `Base-Head: <sha>` and
    `Gov-Base-Head: <sha>`. The plan then covers a repository path or commit while `Base-Head` resolves to `HEAD`,
    and a `gov:` path or governance commit while `Gov-Base-Head` resolves to the governance root's `HEAD`.

  The plan covers the paths its `files` block lists, and commits in the repository it was stamped against.
  Consensus covers a phase's planned steps and tasks, its documentation, and bug, lint and test fixes to the
  current spec's own code.
- **What stays with the owner.** Consensus never covers:
  - a write the hook cannot name (`--unknown`);
  - a protected path, as listed by `is_protected_path()` in `approval.sh`:
    - `.specify/memory/constitution.md`, `docs/adrs/*`, `AGENTS.md`, `CLAUDE.md`,
      `docs/ai-workflow/standing-rules.md` and `docs/ai-workflow/owner-communication.md`;
    - `.agents/hooks/*`, `.agents/hooks.json`, `.agents/bin/*`, `.agents/skills/*`, `.agents/exchange/*` and
      `.agents/plugins/*`;
    - `.claude/settings.json`, `.grok/*`, `.greptile/*`, `.githooks/*`, `.cursor/rules/*` and `.mcp.json`;
    - `tools/review/*`, `tools/lint/*` and `ai.config.json`;
    - `*eslint-suppressions.json`, `*eslint-typed-suppressions.json`, `*/eslint.config.*` and
      `sonar-project.properties`;
    - `nx.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `package.json`, `*/package.json` and `*/project.json`;
    - `tsconfig.json`, `tsconfig.*.json`, `*/tsconfig*.json` and `.github/workflows/*`.

  An agent writes `Escalation-Required: yes` on a turn when the plan changes what an ADR, the constitution or a
  mandatory directive says, and the owner then approves the plan as before. The owner also decides when a ring
  needs more than three rounds, when a check fails on code the branch did not change, at `milestone pr`, and at
  `merge`. An owner `approve <code>` still works as before, and `approval.sh check` always tries it first.
- **Continuous phase progression.** After `milestone finish` on a phase that is not the spec's last, Gemini creates
  the next phase's issue and opens `reviews/phase-<N+1>-plan/01-gemini.md` without waiting for the owner. After the
  last phase, Gemini opens `reviews/pre-pr-review/01-gemini.md` instead.
- **Auto-approved changes ledger.** `$GOV_DIR/<branch folder>/reviews/auto-approved-ledger.md` records every change
  made under consensus. Each pre-PR review turn carries `Ledger-Reviewed: yes`. `.agents/hooks/gate-open.sh`
  refuses `gh pr create`, and any `gh api` POST to `repos/<owner>/<repo>/pulls`, in each of these cases:
  - the ledger is missing or empty;
  - any of the closing R turns of `reviews/pre-pr-review/` lacks `Ledger-Reviewed: yes`;
  - any of those turns lacks a `Reviewed-Head` that resolves to `HEAD`, as
    [0108](0108-gemini-led-phase-plans-and-pre-pr-branch-review.md) requires.

  `milestone pr` shows the owner the ledger in full.
- **Ring closure.** `gate-open.sh` sorts turns by number (`09` < `10` < `100`) and leaves out `00-*` files. A folder
  with a `Ring:` line closes only when its last R turns are agreed, come from R distinct members, and include no
  owner turn. A folder without a `Ring:` line closes on `agreed`. In either kind, a turn with no status, an unknown
  status or a malformed `Ring:` line keeps the gate open. A newest `moved` turn or owner turn closes it.
- **Hand-off names.** The session-start hook is renamed `.agents/hooks/session-start-handoff.sh`, and the session-end
  skill is renamed `.agents/skills/session-end-handoff/` (`/session-end-handoff`). The hand-off files themselves
  (`$GOV_DIR/specs/<spec>/handoff.md` and `issues/<N>-<slug>/handoff.md`) keep their paths.
- **Grok CLI hooks.** `.grok/hooks/capstone.json` runs the same hook scripts as `.claude/settings.json` for the Grok
  CLI's tools.

## Consequences

- A phase the three agents agree on runs from plan to `milestone finish` without an owner stop. The owner sees it
  again at the pull request, through the pre-PR review and the ledger.
- Every rule, hook, ADR, dependency, Nx project and CI change still needs the owner's `approve <code>`. Those paths
  are a fixed list in one shell function, so adding a new control file means adding it to that list.
- An agent that flags `Escalation-Required: yes` wrongly costs one owner round. A missing flag on a turn makes the
  plan fail the consensus check.
- A fix commit moves `HEAD`, and that ends the plan's cover for the repository: the next change needs a new agreed
  plan or an owner approval. The governance cover lasts until the governance root's `HEAD` moves.
- The ledger is a third record of each change, beside the turn files and the commits, and is read at the pull
  request.

## Alternatives considered

- **Owner approval for every plan, as before.** Not chosen: the owner approved plans the three agents had already
  agreed on, and phases waited on those approvals.
- **Consensus that covers every path.** Not chosen: the agents could then change the rules and hooks that check them.
- **A semantic review of each change instead of a path list.** Not chosen: a hook cannot decide it
  deterministically, so it is the agents' `Escalation-Required` judgment on top of the fixed list.
- **Keeping both names `handoff`.** Not chosen: the start hook and the end skill kept being confused.

## Terms

- **Consensus approval:** the cover `approval.sh` gives a change when the branch's own closed three-agent plan lists
  it, instead of an owner `approve <code>`.
- **Protected path:** a file that consensus never covers, listed by `is_protected_path()` in
  `.agents/hooks/approval.sh`.
- **Auto-approved changes ledger:** `reviews/auto-approved-ledger.md`, the record of every change made under
  consensus, which the pre-PR review checks and `milestone pr` shows.
- **`Base-Head` and `Gov-Base-Head`:** the lines in a plan turn naming the commits of this repository and of the
  governance root the plan was written against.

Shared terms (exchange, turn file, ring, gate, hand-off) are in the [glossary](../../../glossary.md) and the
[AI workflow terms](../../../ai-workflow/README.md#terms).
