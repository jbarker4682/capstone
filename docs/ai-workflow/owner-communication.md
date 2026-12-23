# Owner communication: gates and reports

How the agents (Gemini in Antigravity, Claude Code and Grok CLI) wait while a gate is open, and how they write any
message that asks the owner to decide. It is for anyone who directs the agents or reads their reports.

Decisions:

- [ADR 0066](../adrs/records/ai-assisted-workflow/0066-agent-gates-and-rules-card.md): agent gates and the rules
  card.

The rules collect the owner's feedback from 2026-10-25 to 2026-11-12 in one tracked file, so they are in the repo
instead of in one agent's local memory. [AGENTS.md](../../AGENTS.md) sections 7 and 9 link here; the SessionStart
card repeats the short form.

---

## Gates: no work while one is open

- While a gate is open, wait. Do only read-only work the owner asked for, and write exchange turn files. An approved
  plan does not override a gate: it authorizes the work once its gates pass.
- `.agents/hooks/gate-open.sh` refuses edits while a gate is open, in this repository and under the governance root.
  The refusal names the gate and what clears it. Shell writes are matched by pattern, so a command the hook misses
  is still bound by this rule. What each gate still allows:
  - a running round: only exchange turn files;
  - an open critique: only files under `specs/`, here or under the governance root (`$GOV_DIR/specs/`);
  - an exchange waiting on a turn: only turn files.
- With no gate open, the same hook still refuses any edit or commit, here or under the governance root, that no
  approval record covers ([ADR 0072](../adrs/records/ai-assisted-workflow/0072-owner-approval-records.md)):
  - the plan file must be unchanged since the owner's `approve <code>`;
  - its `files` block must list the path, a governance record as a `gov:` path (`gov:<path relative to $GOV_DIR>`);
  - no commit may have followed: one approval covers one commit in either repository, so a commit here plus a
    records commit take two `approve <code>` lines
    ([ADR 0087](../adrs/records/ai-assisted-workflow/0087-approve-lines-and-approval-queue.md));
  - exchange turn files and `.agents/plans/` need no record to be written; committing turn files needs one.
- An owner question has no file the hook can read: the agent that asked waits for the answer.
- A context summary never names a next step that passes an open gate. After a reset, the SessionStart card lists
  the open gates.

---

## The reporting card

Every message that asks the owner to decide (a plan, a triage, a consult or review report, a question) has, in order:

1. **Terms:** every term, service name and acronym the message uses that the owner may not hold in mind, in plain
   words, even when defined earlier in the conversation.
2. **Where we are:** what just happened, what the phase or task covers, and why the decision is needed now.
3. **Each item recapped:** what is being decided, each position or what the feedback says, what a yes means in
   practice, and a recommendation with its reason. Codes (`Q2`, `R3-C5`, section numbers) only next to that
   explanation, never in place of it. Items still open from an earlier message are recapped again, not pointed to.
4. **Blocking findings in full**, each with the four triage tests shown.
5. **Notes, one line each**, naming the test that fails.
6. **Contention records** for every dispute, with proof.
7. **One push** whenever the agent stops to wait on the owner (a question, an approval, or the end of a process of
   more than a few minutes): what finished, whether it passed, and what the owner needs to do. None during a quick
   back-and-forth while the owner is at the terminal.

**Issue and PR numbers.** In every message to the owner (chat, plan, table, follow-up list, push), an issue or PR
number comes after a short plain description of what it covers, in parentheses: "the login check (#288)", never a
bare "#288" (owner, 2026-11-22). Commit messages, PR bodies and `Closes #N` lines keep their own format.

**Approval codes.** An agent writes an approval code only inside a sentence or in backticks within other text, never
as a line of its own that reads `approve <code>`: any message holding such a line records it, a pasted reply or an
agent's report included ([ADR 0087](../adrs/records/ai-assisted-workflow/0087-approve-lines-and-approval-queue.md)).

---

## Plans

- A plan opens with its Terms, then the goal in a few lines.
- Each item has its own heading, a **Purpose:** line first, then its steps.
- **Overview, at the top and again at the end:** after the Terms, a plain-language recap of each phase or part of the
  plan: what it is for, the goals it serves, and the competencies it shows or connects to. No technical or
  implementation detail (no file names, settings, commands or codes); a reader who knows nothing of the code should
  follow it (owner, 2026-11-15).
- Real paths and file names; no invented prefixes. Task IDs and finding codes only next to a few words saying what
  they are.
- A plan with moderately complex logic, tooling or workflow has a Mermaid diagram; every path in it names its
  project.

---

## Finding triage rule

A review finding (critique, Greptile, an exchange, the agent's own) blocks only if all four tests hold:

1. **Concrete failure:** it names a specific input or state and the wrong result, not "could" or "may be unclear".
2. **Normal path:** it happens when following the spec's own user stories or quickstart, not through deliberate
   misuse or a hypothetical later change.
3. **Uncaught:** no lint, typecheck, listed test, validation task or AGENTS.md section 0.2 stop would catch it.
4. **Expensive later:** fixing it after implementation changes a contract, data shape or public interface, not one
   function or test.

Otherwise it is a note. In `critique.md` a `kept` reason starts with `Note (rule N): ` (the failing test) or
`Contention (<record file>, <finding id>): `; `critique-verify` refuses a latest round whose `kept` reasons do not.
A proposal lists blocking findings in full and notes in one line each.

A violation of the injection rule found in code (AGENTS.md 0.0) is reported to the owner at once with `file:line`,
what it picks, and these four tests; the owner decides: fix now or a Backlog issue.

---

## Contention records

Every conflict between an agent and another model (Gemini, Grok, Claude, Greptile) is recorded at the point of
contention, including the points where the agent turns out to be wrong. One record file per model
(`$GOV_DIR/specs/<spec>/reviews/round-<N>-contentions-<model>.md`); each entry holds:

- the other model's claim, verbatim, with where it said it;
- the agent's position, verbatim, with where it said it;
- the proof: documentation quoted verbatim with its URL, the line numbers of the fetched page and the date; code with
  `path:lines`; run data with its record file;
- the status: resolved (who was right, by which proof) or open (what would settle it);
- what changes in the plan because of it.

A contention is never dropped silently: an agent that changes its mind says so in the entry, and why.

---

## Pushes

- Send the same short message through both channels: the `notify` MCP tool or the `notify` command, and (Claude Code)
  the `PushNotification` tool. A push that fails is reported in the agent's chat, and the exchange's `STATUS` file
  records it ([agent-exchange.md](agent-exchange.md)).
- One push every time the agent stops to wait on the owner (a question or an approval, not only after a long run),
  never per step; none during a quick back-and-forth while the owner is at the terminal.
- In an exchange, push only in the cases agent-exchange.md lists: an agreed plan that consensus approval does not
  cover, an owner-only question, an unresolvable contention, a design conflict with the rules or an approved spec,
  and the failure cases.
- Keep the `notify` title plain ASCII (no em dashes or other characters outside Latin-1): `ntfy` sends the title as
  an HTTP header, which is Latin-1 encoded.
- No secrets or repo content beyond a summary.

---

## Message layout and terminal rendering

The owner reads in three terminals and on the phone, and each renders Markdown differently. These rules apply to chat
replies, owner questions, exchange turn files and plan files, alongside the reporting card above.

### Shared (every agent)

- **File references:** plain-text relative `path:line`, with no `file://` (OSC 8) links and no bold around paths, so
  integrated editor and remote terminals open the file on click instead of failing on `file://` URI handlers.
- **Structure:** Terms first, then Where we are, then each decision recapped so it stands on its own; every code, file
  and phase named gets a plain-words explanation where it is first used; directions last.
- **Spacing:** a multi-part section such as Assessment or Proposed fix gets its own spaced paragraphs, never one
  cramped bullet.
- **Phone-scannable:** owner questions are short and self-contained enough to read on a phone. The owner can send an
  `approve <code>` line from the phone (Remote Control), but not a `!` shell command: hold any owner-run command until
  the owner is back at a terminal, and say so in one line.
- **Editors on WSL:** open the repository through a lowercase remote authority,
  `vscode-remote://wsl+<lowercase-distro>/<path>`; an uppercase distro name leaves extension webviews blank.

### Claude Code CLI

- Indented follow-up text starts two spaces past the parent item's first letter (column 4 under a bullet, column 5
  under a number), with a blank line before and after it.
- Hard wrap at 150 characters.
- Paths, commit hashes and approval codes go on their own indented follow-up line under the bullet that explains them.
- A command the owner should run is given as `! <command>`, pasted as one string: the `!` prefix runs it in the
  session's shell.

### Antigravity CLI

- Use `###` and `####` headings and separate paragraphs one blank line apart instead of `-` items longer than one line:
  the renderer joins the paragraphs inside a list item and drops the blank lines between items. Short one-line bullets
  are fine; `path:line` references, hashes and codes go in their own paragraph.
- No hard wrap: the terminal wraps to the window width.
- Wrap every `<...>` placeholder in backticks, or the Markdown parser strips it as an HTML tag.
- No Markdown tables: use a fenced Unicode box-drawing table at most 95 columns wide, with `├───┼───┤` borders between
  every row, or headings and paragraphs for narrative comparisons.
- Shell commands: in Antigravity's local terminal, press `!` by itself on an empty prompt box to switch to shell mode,
  then paste the command without the `!`. Pasting `! <command>` as one string, or sending it through Remote Control,
  submits it as chat text to the agent.

### Grok CLI

- Plain relative `path:line` references, backticked `<...>` placeholders, and headings and paragraphs spaced one blank
  line apart.
- Exchange turn files carry every header line and the status line explicitly ([agent-exchange.md](agent-exchange.md#turn-files)).

---

## Terms

- **Reporting card:** the fixed message structure used when asking the owner for a decision or approval.

Workflow terms are defined in [AI-assisted workflow](README.md#terms); shared repository terms are in the
[glossary](../glossary.md).
