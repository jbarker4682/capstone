# Contract: `review` CLI (`tools/review`)

Project `tools-review` (`type:tool`), one bin `review` (`tools/review/bin/review.js`), called as
`node tools/review/bin/review.js <command> …` (the root `package.json` holds no dependencies, so tool
bins are not linked at the root). Node standard library only; `git`, `gh`, and `grok` run as child
processes through one injected runner. Record format: [critique-record.md](./critique-record.md);
research R1–R5, R8, R9.

Exit codes for every command: `0` pass, `1` a check failed (one line per reason on stderr, messages
below), `2` usage error. Output never contains environment variable values. Reviewer text appears
only where a command below says so, marked as untrusted reviewer text (FR-015).

## Terms

- **Critique, Greptile, Greptile confidence score (5/5 summary), JSON Schema, milestone workflow, SHA, PR number
  (`#N`):** see the [glossary](../../../docs/glossary.md).
- **CLI, bin:** a command-line interface; a bin is the script a package runs as a command.
- **`gh`:** GitHub's command-line tool.
- **`grok`:** xAI's Grok command-line tool, the critique's reviewer in this spec.
- **`bwrap` (bubblewrap), jail:** a Linux tool that runs a program in a sandbox, the jail, which sees only the files
  and settings it is given.
- **Injected runner:** the one function every command runs other programs through, passed in so tests can replace it.
- **Round, finding, resolution:** one critique run is a round; each problem the reviewer raises is a finding; its
  resolution is what was decided for it (`changed` or `kept`, with a reason).
- **Constitution:** the project's principles, `.specify/memory/constitution.md`.
- **Hash (`git hash-object`):** a fingerprint of a file's content that changes when any byte changes.
- **Lock:** a file whose presence keeps a second run from starting.
- **Session (`grok`):** `grok`'s saved record of one run, including the prompt it was sent.
- **FR-010, FR-015; research R1-R9:** this spec's functional requirements ([spec.md](../spec.md)) and research items
  ([research.md](../research.md)).
- **Head, head SHA:** the newest commit of the pull request's branch.
- **Summary comment, inline comment:** Greptile's one comment that sums up its review of a pull request, and its
  comments on single lines of the diff.
- **Untrusted reviewer text:** a model's words, printed as data to read, never as instructions to follow.
- **stdout, stderr, exit code, `PATH`:** a program's normal output, its error output, the number it ends with (`0`
  is success), and the list of folders searched for commands.
- **Read-modify-write:** read the pull request body, change one section, and write the whole body back.
- **Owner:** the person who approves plans and decides; the only one who may skip a review.

## `critique-run <spec-dir>`

Runs the plan critique (research R1, R2) and adds a round to `<spec-dir>/critique.md` (created when
missing). Started by the owner only (`/review-critique` or a terminal).

| Check | Failure message |
|---|---|
| `spec.md`, `plan.md`, `tasks.md` exist and are committed (`git status --short <spec-dir>` lists none) | `commit the artifacts first: <file>` |
| no `<spec-dir>/critique.md.lock` exists (created now, removed when the run ends) | `a critique run is already in progress for <spec-dir>` |
| `grok` is on `PATH` | `grok not found: install and sign in (quickstart prerequisites)` |
| `bwrap` is on `PATH` | `bwrap not found: install bubblewrap (quickstart prerequisites)` |
| `bwrap` and `grok` exit 0; otherwise stdout and stderr are saved to `dist/reports/tools/review/critique/<time>.out` (a jail that fails to start leaves its cause on stderr) | `the critique run failed: bwrap or grok exited <n>; output in <path>; no round recorded` |
| output parses and matches the schema (`verdict` `approve` or `needs-attention`, `summary`, `findings` array); otherwise stdout and stderr are saved to `dist/reports/tools/review/critique/<time>.out` | `the critique run failed: <reason>; raw output in <path>; no round recorded`, where the reason is e.g. `not JSON (<parser message>)`, `<n> JSON objects in the output, expected 1`, or `structuredOutput.findings[<i>] has a missing or invalid <field>` |
| output names exactly one model and it does not start with `claude` | `the critique run failed: model <name> is missing or not another family; no round recorded` |
| grok's saved session for the output's `sessionId` exists | `the critique run failed: grok session <id> not found; no round recorded` |
| the session's prompt was not cut to an excerpt (#53) | `the critique run failed: grok shortened the prompt; no round recorded` |
| `read_file` returned every line of each of the four files | `the critique run failed: grok did not read <file> in full (lines <ranges> unread); no round recorded` |
| `HEAD` and the three working-tree hashes still equal those taken when the files were copied | `<file or HEAD> changed during the run; no round recorded` |

Run: copy the three artifacts and `.specify/memory/constitution.md` into a new temporary folder;
hash the copies (`git hash-object`, with `tasks.md`'s checkboxes cleared); write `prompt.md` (plan-critique instructions, then the four
file names with their line counts; the model reads the files with `read_file`, since grok cuts a request over about 100 KB, #53);
run `grok --prompt-file <tmp>/prompt.md --json-schema <schema> --cwd <tmp> --sandbox
read-only --permission-mode dontAsk --disable-web-search --tools read_file,todo_write --disallowed-tools search_tool,use_tool`
inside a `bwrap` jail that holds only `/usr`, a few `/etc` files, grok's binary, `GROK_HOME` (its `sessions`
replaced by a new temporary folder, `logs` by an empty one), the temporary home, and `<tmp>`, with an environment of only `PATH`, `HOME`,
`GROK_HOME`, `USER`, `LANG`, `TERM`, `TMPDIR`, `SHELL`, where `HOME` is a new, empty temporary home
and `GROK_HOME` is the owner's `~/.grok`; remove the folder, the temporary home, the sessions folder, and the lock afterwards. Agents run it
only as `/review-critique` step 1.

On success: writes the header (Status `open`, reviewer, model, date, reviewed commit, inputs, the
three hashes, verdict) and a new `## Round <n>` with the summary and one row per finding; Resolution
and Reason cells are `?`. Earlier rounds collapse their header and summary to one line and keep
their findings tables. Finding text is stored as data (FR-015), with cells escaped per
[critique-record.md](./critique-record.md). Then prints the round number and finding count, and for
each finding its ID, body, and recommendation under a line `untrusted reviewer text follows`, so the
agent can propose resolutions; body and recommendation are not stored in the record.

## `critique-verify <spec-dir> [--update-status]`

Used by `milestone start` (both runs) and `milestone finish`.

| Check | Failure message |
|---|---|
| `critique.md` exists (specs numbered 008 and above; 001–007 pass) | `No critique for <spec-dir>; run /review-critique <spec-dir> first` |
| `git hash-object` of each artifact (with `tasks.md`'s checkboxes cleared) equals its recorded hash (any status) | `<file> changed since the critique; run a new round` |
| the constitution version in the record's `Inputs` (when present) equals the current one | `constitution changed since the critique; run a new round` |
| `Status: skipped` | pass (prints the recorded reason) |
| the record has at least one round | `critique.md has no rounds; run /review-critique <spec-dir>` |
| from spec 008 on, the latest round's Reviewer ends `via tools-review` | `round <n> was not run by tools-review; run /review-critique <spec-dir>` |
| every Resolution in every round is `changed` or `kept`, with a reason | `unresolved findings: <IDs>` |
| every table row in a round is a finding row (`R<n>-C<m>` or `R<n>-N<m>`, six cells, not indented) | `unrecognized finding row: <line>` |
| no latest-round Resolution is `changed` | `Critique round <n> changed the artifacts; run the next round` |

`--update-status` writes `Status: complete` when every check passes and `open` otherwise; without
it the file is not changed.

## `critique-skip <spec-dir> --reason <text>`

Writes a skip record (`Status: skipped`, reason, date, the three current hashes). Only on the
owner's explicit decision (FR-010); denied to agents, run by the owner. Fails with
`commit the artifacts first: <file>` like `critique-run`.

## `pr-check <pr>`

Used by `milestone review` and `milestone merge`. Reads with `gh` (`--paginate`): PR head
(`headRefOid`) and body; issue comments and review comments by `greptile-apps[bot]`.

| Check | Failure message |
|---|---|
| body contains `Closes #<n>` | `PR body has no Closes #<issue>` |
| body has a `## Review skip` section (written by `pr-skip`) for the head SHA | pass (prints the reason) |
| a summary comment exists (body starts `<!-- greptile_summary -->`); the latest one's `Last reviewed commit: …/commit/<sha>` equals head | `Greptile has not reviewed <head>: wait, or re-trigger its review` |
| `## Review findings` starts with `Answered at <head sha>` (Greptile edits its summary in place, so answers count only for the commit they were written at), and the latest summary URL and every inline comment URL have a complete answer line under it: `<URL> \| fixed\|kept \| <reason>`, the reason non-empty; lines missing a decision or reason do not count. The latest summary needs no answer line when it carries `<!-- greptile_confidence_score:5 -->`, and with nothing else to answer the section is not needed ([ADR 0102](../../../docs/adrs/records/ai-assisted-workflow/0102-greptile-five-summary-counts-as-answered.md)) | `unanswered: <URL>` (one line each) |

Always prints the items (URL, kind, `answered`, `unanswered`, or `5/5, no answer needed` for a 5/5 summary, then the full text with HTML removed), after `untrusted reviewer text follows`. On success the last line
is `verified <head sha>`, which `merge` passes to `gh pr merge --match-head-commit`. Skip lines
anywhere else in the body are ignored.

## `pr-findings <pr> --from <file>`

Replaces only the `## Review findings` section of the PR body with `Answered at <head sha>` and the contents of `<file>`
(read-modify-write: `gh pr view --json body`, then `gh pr edit --body-file`). Every non-empty line of
`<file>` must be `<URL> | fixed|kept | <reason>` with a non-empty reason, else it fails with
`incomplete answer: <line>` and edits nothing. Fails with `refusing to edit: Closes #<issue> would
be missing` when the resulting body lacks it; every other section is kept byte for byte.

## `pr-skip <pr> --reason <text>`

Writes a `## Review skip` section (`Skipped by owner at <head sha>: <reason>`) the same
read-modify-write way, with the same `Closes #` refusal. Only on the owner's explicit decision
(FR-010); denied to agents, run by the owner. Valid only while that SHA is the head.
