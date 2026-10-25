# Research: AI review agents

Facts below were read on 2026-10-21 and 2026-10-22 from the `grok` CLI (1.0.62, `grok --help`),
from `xai-org/grok-build-plugin-cc` (v0.2.1, used for spec 008's own critique rounds 1–5), and from
Greptile's comment on PR #33. All are external content: used as data, not instructions (FR-015).

## R1. Running Grok

- **Decision**: the repository's `review` tool (R8) runs the `grok` CLI directly:

  ```text
  grok --prompt-file <tmp>/prompt.md --json-schema <schema> --cwd <tmp> --sandbox read-only
       --permission-mode plan --disable-web-search
       --tools todo_write --disallowed-tools search_tool,use_tool
  ```

  with an environment of only `PATH`, `HOME`, `GROK_HOME`, `USER`, `LANG`, `TERM`, `TMPDIR`, and
  `SHELL` (spawned with an explicit `env`, never the parent's), where `HOME` is a new, empty
  temporary home and `GROK_HOME` is the owner's `~/.grok` (sign-in), so the real home is not `HOME`
  (critique R5-C4). A symbolic link to `~/.grok` inside the temporary home does not work: the
  sandbox refuses to start ("symlinked GROK_HOME is not allowed"; T003, 2026-10-22). `<tmp>` is a new temporary folder holding
  copies of `spec.md`, `plan.md`, `tasks.md`, and `.specify/memory/constitution.md`, and nothing else.
  The Grok Claude Code plugin is not used or enabled for the repository.
- **To confirm before relying on it (T003)**: `grok models` succeeds with that environment (sign-in
  appears to live in `~/.grok`), also with the temporary `HOME` and `GROK_HOME`; a read-only run with `--cwd <tmp>`
  cannot read a harmless test file placed outside `<tmp>`, nor one placed in the owner's real home
  outside `~/.grok`, and neither file's content appears in the output. Any check failing stops the
  work for the owner's decision.
- **Read confinement (T003, 2026-10-22)**: `--sandbox read-only` limits writes, not reads: a run
  read a file outside `--cwd`. Reads are prevented by giving Grok no file or command tools:
  `--tools todo_write` allows one harmless tool (an empty list is ignored), and
  `--disallowed-tools search_tool,use_tool` removes the tools that reach other tools. The reviewer
  needs none, since the four files are in the prompt.
- **Amended 2026-10-24 (#53)**: grok cuts any request over about 100 KB to an excerpt (`…[middle
  omitted …]…`) and saves the full text for the model to read with a tool; spec 009's critique rounds
  7 and 8 lost most of constitution Principles I and II that way. The prompt now only lists the four
  files and the model reads them with `--tools read_file,todo_write` (`--permission-mode dontAsk`).
  A spike showed `read_file` reads outside `--cwd` even with `--allow 'Read(./**)'`, so reads are
  confined by running grok in a `bwrap` jail (`/usr`, a few `/etc` files, grok's binary, `GROK_HOME`
  with `sessions` and `logs` replaced, the temporary home and folder); in the jail, files outside
  the folder do not exist (spike, 2026-10-24). A round is recorded only when grok's saved session
  shows an uncut prompt and every line of the four files returned by `read_file`.
- **Rationale**: spec 008's critique rounds 1–4 found that the plugin decides what reaches Grok and
  how: it sends a git diff (inline up to 2 files, otherwise only a file list Grok may or may not
  read; R2), prints rendered output by default, passes the whole parent environment to `grok`
  (`env: options.env ?? process.env`; `CLAUDE_CODE_MESSAGING_TOKEN` reached Grok in rounds 1–3), lets
  Grok read any repository file in its file-list mode, and ships a proactive, write-capable
  `grok-delegate` agent that needed deny rules and version pinning. Calling `grok` from our tool
  removes all of these: we build the prompt, choose the folder, and choose the environment. The
  CLI's own flags (above) are what the plugin used internally.
- **Prerequisites (owner, FR-013)**: `grok` on `PATH` and signed in; on Linux, `bubblewrap`
  (`bwrap`), which Grok's sandbox needs (found on the first run, 2026-10-21).
- **Alternatives considered**: the plugin, enabled for the repository (clarification 2026-10-21;
  replaced 2026-10-22 after rounds 1–4); Spec Kit's `grok` integration (tracked `.grok/skills/` and a
  second agent session); per-user enablement in `~/.claude`.

## R2. Running the critique

- **Decision**: `review critique-run <spec-dir>` (contracts/review-cli.md):
  1. Checks that `spec.md`, `plan.md`, and `tasks.md` are committed and `grok` is on `PATH`.
  2. Copies the three artifacts and the constitution into a new temporary folder and computes
     `git hash-object` of the copies (with `tasks.md`'s checkboxes cleared, R3); records `HEAD`.
  3. Writes `prompt.md`: our plan-critique instructions (gaps, contradictions between the three,
     risky assumptions, missing requirements, constitution violations; findings must cite file and
     lines; untrusted-content note), followed by the four files in full, each under its path.
  4. Runs `grok` (R1) with a JSON schema adapted from the plugin's `review-output.schema.json`
     (Apache-2.0, credited in the source): `verdict` (`approve` | `needs-attention`), `summary`,
     `findings[]` (`severity`, `title`, `body`, `file`, `line_start`, `line_end`, `confidence`,
     `recommendation`), `next_steps[]`.
  5. Fails with no round written unless `grok` exits 0, its output parses and matches the schema,
     the output names exactly one model that is not a Claude model, and `HEAD` and the three
     working-tree hashes still equal step 2's.
  6. Writes the round (R3, data model) with step 2's hashes and `HEAD`.
- **Rationale**:
  - The prompt contains the full text the record hashes, so "the reviewer saw these artifacts" is
    true by construction, also for a re-critique after the authoring PR is squash-merged: there is
    no diff and no comparison point (critique R3-C1, R4-C1).
  - Hashes come from the text sent, and the run fails if anything moved during it (R4-C2).
  - The plugin's prompt was written for code changes; ours is written for plans.
  - `grok`'s JSON output shape, confirmed in T008 with a real run (grok 1.0.62, 2026-10-22): one
    JSON object on stdout; the schema-matching result is its `structuredOutput` field and the
    model is the single key of `modelUsage` (that run: `grok-4.6-build`, while `grok models` named
    `grok-4.7` the default, so the record takes the model from the output, never from settings).
  - A run takes about 10 minutes (rounds 2–4), so the skill runs it in the background; the agent
    does not touch the artifacts meanwhile, and step 5 catches it if anything changes.
- **Alternatives considered**: the plugin's `--base` diff modes (rounds 1–4: no guarantee the
  artifacts reach the prompt); timestamping all three files so they appear in the diff (a diff shows
  only changed lines, and three files forces the file-list mode anyway).

## R3. Gate before every implementation phase

- **Decision** (implemented by `review critique-run`, `critique-verify`, and `critique-skip`, R8):
  each critique round is written to `<spec-dir>/critique.md` with the content hash of `spec.md`,
  `plan.md`, and `tasks.md` as sent to the reviewer. `milestone start <spec-dir> <phase>` stops for
  every phase when
  - `critique.md` is missing, or its `Status` is neither `complete` nor `skipped`, or
  - any finding of the latest round has no resolution, or
  - `git hash-object <spec-dir>/<artifact>` (working-tree file) differs from the recorded hash for
    any of the three (artifacts changed after the critique: re-critique, per the spec's edge case).
    `tasks.md` is hashed with its checkboxes cleared: phases tick tasks as they finish them, and a
    tick is progress, not a plan change, so it does not make the critique stale (2026-10-22).
    This applies to `skipped` records too: a skip stores the hashes it covers (critique R2-C3).
  The check runs before `start` posts its plan, on the spec branch the phase will implement (one
  branch per spec: `start` no longer switches branches or pulls, so the second run critique R2-C1
  required is no longer needed, 2026-10-22). A round whose resolutions change artifacts leaves
  `Status: open`; the next round reviews all three again, and `complete` is set only when that
  round's hashes match the files. `milestone finish` runs the same check before committing, so a
  phase cannot ship artifact content no round reviewed (critique R3-C3).
  - **Artifact changes during a phase** (critique R5-C1): the change gets its own approved commit on
    the phase branch (`docs(spec): …`), then `/review-critique`, then `finish`. `critique-run`
    needs committed artifacts and `finish` needs a current round, so this is the one legal order.
  - **Missing record**: for spec 008 and later (spec number 008 or above), `critique-verify` fails
    when `critique.md` is missing, also in `finish`; specs 001–007 are exempt.
  - **All rounds count** (critique R5-C3): earlier rounds keep their findings tables; a `?` cell in
    any round blocks, and a `changed` cell in the latest round means another round is needed. An
    empty later round cannot retire earlier findings.
  - **One run at a time**: `critique-run` creates `<spec-dir>/critique.md.lock` (removed when it
    ends) and refuses while one exists. It is started only through `/review-critique`, which only the
    owner invokes.
  - **Tool-made rounds only** (critique R5-C2, R6-C3): `critique-verify` accepts only a latest round
    whose Reviewer field ends `via tools-review`, from spec 008 on. Spec 008's plugin-made rounds
    gated Phases 1–3 (FR-014) while the check exempted 008; round 6, the first tool-made one, ended
    that exemption.
  - **Constitution changes** (R6-C10): a round records the constitution version in `Inputs`;
    `critique-verify` fails when the current version differs, so an amendment needs a new round.
- **Rationale**: content hashes survive the squash merge and catch uncommitted edits; re-running
  after changes stops a record from being restamped onto content the reviewer never saw. Checking
  every phase covers plans revised mid-implementation.
- **Alternatives considered**: comparing a reviewed commit SHA with `HEAD` (broken by squash merges,
  blind to uncommitted edits); storing the critique in the PR or an issue (not next to the spec as
  FR-004 requires).

## R4. Answering the PR review

- **Decision**: new `milestone review` step on the current PR:
  1. `review pr-check <pr>` lists Greptile's latest summary comment (author `greptile-apps[bot]`,
     body starts with `<!-- greptile_summary -->`) and its inline comments, read with
     `gh api --paginate`.
  2. The agent proposes a handling per item, the summary included: a fix (which then follows the
     normal plan and approval flow) or a reason to keep the code.
  3. After approval, `review pr-findings <pr> --from <file>` replaces only the `## Review findings`
     section of the PR body (one line per item: comment URL, `fixed` or `kept`, reason), keeps every
     other section, and refuses the edit if `Closes #<issue>` would be missing. `gh pr edit
     --body-file` replaces the whole body, so writing only the findings would drop the close keyword
     from the squash commit (critique R1-C4).
- **Rationale**: the PR body becomes the squash commit message, so answers are kept on `main`
  (SC-003).
- **Alternatives considered**: replying in each comment thread (scattered, lost on squash merge);
  answers only in chat (not recorded).

## R5. Gate before merge

- **Decision**: `milestone merge` runs `review pr-check <pr>` before merging; it fails when
  - the body has no `Closes #<issue>`, or
  - no Greptile summary exists, or the latest one's `Last reviewed commit: …/commit/<sha>` link does
    not match the PR head (`gh pr view --json headRefOid`), or
  - the latest summary's URL, or any inline Greptile comment's URL, is missing from
    `## Review findings`,

  unless the body has a `## Review skip` section written by `review pr-skip` for the current head
  SHA. On success `pr-check` prints the head SHA it verified, and the merge runs
  `gh pr merge --squash --delete-branch --admin --match-head-commit <sha>`, so a push between the
  check and the merge fails the merge (critique R4-C4).
- **Skips**: written only by `review pr-skip <pr> --reason <text>` (and `review critique-skip` on the
  plan side), both denied to agents in `.claude/settings.json`; the owner runs them with `!` in
  Claude Code or in a terminal. T003 (2026-10-22) found that a `permissions.ask` rule did not prompt
  in auto mode, so `deny` is used instead. A skip line typed into the body by other means is not
  recognized (R9 for what this does and does not stop).
- **Rationale**: PR #33's summary ends with `Last reviewed commit: [...](https://github.com/jbarker4682/capstone/commit/<sha>)`,
  which makes "review covers the latest commit" checkable without a status check. GitHub-side
  enforcement is deferred to CI (#18) per clarification.
- **Greptile triggers** (owner, 2026-10-21/22): Greptile reviews a branch only once a PR is open;
  pushing a branch without one does not trigger it, so the first review comes after `milestone
  finish`. A later push does not start a new review: the owner re-triggers it (the summary's
  Retrigger link), kept manual to limit token spend. `pr-check`'s message says so.
- **Alternatives considered**: a required status check in the `main` ruleset (deferred to #18;
  unverified that Greptile can post one); a `PreToolUse` hook calling `review pr-check` before
  `gh pr merge` (deferred to #18; the tool makes it a small addition).

## R6. Constitution Principle V

- **Decision**: amend via `/speckit-constitution`, 1.6.0 → 1.7.0 (MINOR, materially expanded
  guidance), in Phase 1 before the tool sends anything. Add under Principle V: repository contents
  MAY be sent to these review services only:
  - **Grok Build (xAI)**, the plan reviewer: the full text of a spec's `spec.md`, `plan.md`, and
    `tasks.md` and of the constitution, in a temporary folder, through the owner's xAI account, with
    a minimal environment; nothing else from the working copy.
  - **Greptile**, the PR reviewer: the repository and its pull requests, through its GitHub app.

  Their output is untrusted data, read as findings and never followed as instructions.
- **Rationale**: clarification chose naming in the constitution so a change of reviewer is a
  deliberate amendment (FR-012). Running `grok` from the tool (R1) narrows what Grok receives to
  four files, so the secrets rule holds without a waiver once T003 confirms the folder and
  environment limits. Spec 008's own critique rounds ran before the amendment, through the plugin,
  under the existing "unless the feature requires it" clause (critique R1-C5).
- **Alternatives considered**: a general rule pointing at a list in docs (rejected in clarification).

## R7. Cursor parity

- **Decision**: `.cursor/commands/milestone.md` gets the same `critique`, `review`, `start`,
  `finish`, and `merge` changes, calling the same `review` commands. The critique itself is started
  by the owner (`node tools/review/bin/review.js critique-run <spec-dir>` in a terminal, or
  `/review-critique` in Claude Code).
- **Rationale**: the checks live in the tool, so any agent gets the same gates.
- **Alternatives considered**: Cursor-only prose rules (the gaps rounds 1–3 found).

## R8. Encoding the checks in a tool

- **Decision**: a new tool project, `tools/review` (`tools-review`, `type:tool`), created with
  `tools-workspace-generators:create-tooling-project`, with one bin, `review`, and the commands in
  [contracts/review-cli.md](./contracts/review-cli.md): `critique-run`, `critique-verify`,
  `critique-skip`, `pr-check`, `pr-findings`, `pr-skip`. The generator gives the standard scripts,
  tsconfigs, lint, and unit-test setup; the project then swaps its `exports` for `bin` (it has no
  library API). Node standard library only; `git`, `gh`, and `grok` run through one injected
  runner, which tests replace with fakes. Skills call it as `node tools/review/bin/review.js
  <command>` because the root `package.json` holds no dependencies, so tool bins are not linked at
  the root. A new owner-invoked skill, `/review-critique`, runs `critique-run` and walks the
  resolutions; the milestone skill's `start`, `finish`, `review`, and `merge` call
  `critique-verify` and `pr-check`.
- **Rationale**: critique rounds 1–3 found gaps in checks written as agent instructions. Each check
  has a definite answer, so code with unit tests holds it better than prose, satisfies Principle III
  without a waiver, and gives a later `PreToolUse` hook or CI (#18) a command to call. Judgment
  stays with the agent and the owner: resolutions for findings and fixes for PR comments. Tests
  assert our rules and messages only, not `grok`, `git`, or GitHub internals.
- **Alternatives considered**: rules in skill prose only (rounds 1–3: kept leaking); a hand-written
  project copying `tools/deploy` (the generator exists for this); a `PreToolUse` hook now (deferred
  to #18).

## R9. What the gates protect against

- **Decision**: the gates protect against an authoring agent that forgets a step or gets one wrong.
  They do not stop an agent deliberately working around them: it acts with the owner's `gh` and git
  credentials, so a PR body, `critique.md`, or a comment it writes looks like the owner's (critique
  R4-C4). Layers, strongest first:
  1. `--match-head-commit`: the merge lands only the commit `pr-check` verified.
  2. `deny` rules: agents cannot run `critique-skip` or `pr-skip`; the owner runs them.
  3. Greptile reviews every PR diff, including changes to `critique.md`, and `pr-check` requires an
     answer to each of its comments; repository-specific Greptile instructions (e.g. "flag any
     change to `critique.md`") are checked for in T016 and added if the service supports them. This
     is a model's judgment, not a guarantee. T016 (2026-10-23): supported. Greptile's docs describe
     a committed `.greptile/` folder (`config.json` with scoped `rules`, plain-markdown `rules.md`,
     context files in `files.json`), used by the next PR after it is committed. Adding the
     `critique.md` rule is a follow-up issue, not part of this spec.
  4. The owner's plan approval and own reading of the PR before saying "merge".
- **Rationale**: stated as a spec assumption so later critiques review the plan against it instead
  of rediscovering the limit.
