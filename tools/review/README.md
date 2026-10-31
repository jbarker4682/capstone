# tools-review

Review checks for the milestone workflow (spec 008): Grok Build's critique of a spec's plan, and
Greptile's review of a pull request. The skills call the bin; nothing imports it.

```bash
node tools/review/bin/review.js <command> [args]
```

## Commands

Every check and message is in
[`specs/008-ai-review-agents/contracts/review-cli.md`](../../specs/008-ai-review-agents/contracts/review-cli.md).
Exit codes: `0` pass, `1` a check failed (one line per reason on stderr), `2` usage error.

| Command | Does |
|---|---|
| `critique-run <spec-dir>` | sends spec, plan, tasks, design documents, and the constitution to Grok Build and records a round in `<spec-dir>/critique.md` |
| `critique-verify <spec-dir> [--update-status]` | checks the record is complete and its hashes match the files; `--update-status` writes `complete` or `open` |
| `critique-skip <spec-dir> --reason <text>` | owner only: records a skip bound to the current files |
| `pr-check <pr>` | checks Greptile's latest summary covers the head commit and every item is answered; prints `verified <sha>` |
| `pr-findings <pr> --from <file>` | writes the answers into the PR body's `## Review findings` section |
| `pr-skip <pr> --reason <text>` | owner only: records a skip bound to the head commit |

## How the skills call it

- `/review-critique <spec-dir>` (`.claude/skills/review-critique/SKILL.md`): `critique-run`, then
  resolutions, then `critique-verify --update-status`.
- `milestone` (`.claude/skills/milestone/SKILL.md`): `critique-verify` in `start` and `finish`;
  `pr-check` and `pr-findings` in `review`; `pr-check` in `merge`, whose SHA goes to
  `gh pr merge --match-head-commit`.
- `.claude/settings.json` denies agents both skip commands; the owner runs them with `!`.

## How grok is run

`critique-run` copies the three files and the constitution to a temporary folder and runs
`grok --prompt-file … --json-schema … --cwd <folder> --sandbox read-only --permission-mode dontAsk
--disable-web-search --tools read_file,todo_write --disallowed-tools search_tool,use_tool`
inside a `bwrap` jail (spec 008 research R1, #53):

- The prompt lists the four files and the model reads them with `read_file`. Inlining them does not
  work: grok cuts any request over about 100 KB to an excerpt.
- Neither grok's sandbox nor its permission rules stop `read_file` outside `--cwd`, so the jail holds
  only `/usr`, a few `/etc` files (DNS, TLS, `passwd`), grok's binary, `GROK_HOME` with its earlier
  sessions and logs hidden, the empty `HOME`, and the folder. Nothing else exists for the model to read.
- Environment: only `PATH`, `USER`, `LANG`, `TERM`, `TMPDIR`, `SHELL`, an empty temporary `HOME`,
  and `GROK_HOME` set to the owner's real `~/.grok` (for sign-in; the sandbox refuses a symlinked
  `GROK_HOME`).
- A round is recorded only when grok's saved session shows the prompt was not cut and every line of
  every file was returned by `read_file`.
- Output that does not parse or match the schema is saved to
  `dist/reports/tools/review/critique/<time>.out`, and the error names the reason.
- `<spec-dir>/critique.md.lock` keeps two runs apart; it and the folders are removed on every exit.
  A killed run can leave the lock: delete it by hand.
- `tasks.md` is hashed with its checkboxes cleared, so ticking finished tasks does not make a
  critique stale.

## Tests

```bash
pnpm nx run tools-review:unit --skip-nx-cache
```

Unit tests use a fake process runner. The PR tests run on PR #36's real Greptile comments
(`tests/unit/fixtures/pr-36-*.json`), so the parser follows Greptile's actual format.
