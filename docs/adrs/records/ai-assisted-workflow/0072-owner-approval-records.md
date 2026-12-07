# 0072. Owner approval records checked by the gate hook, and exchange gates on issue branches

- Status: Accepted
- Date: 2026-11-17
- Source: issue #234; the plan agreed with Gemini in
  `specs/012-agent-chat-mcp/issues/222-form-in-turn-plans/issues/231-unit-of-work-orchestrator/reviews/234-approval-gate-plan/`
  (turns 01-04) and approved by the owner; amends [0066](0066-agent-gates-and-rules-card.md)

## Terms

- **Plan file, approval code, approval record, prompt hook:** see the [glossary](../../../glossary.md).
- **Gate hook:** `.agents/hooks/gate-open.sh`, which both agents run before a shell or file-writing tool call
  ([0066](0066-agent-gates-and-rules-card.md)).
- **Spent code:** a code already recorded on the branch, listed in `.agents/approvals/<branch>.spent`; it never
  records again.

## Context

Approval for a repo edit existed only as text. Three times Gemini edited or committed without the owner's approval
(#234): it wrote an `Approved` user message into its own output and then obeyed it (twice), it treated an owner turn
file another agent wrote as approval, and it followed resume instructions after a context reset. AGENTS.md section
0.1 says what approval is, but only the model enforced it. The gate hook also checked exchanges only on spec branches
(`NNN-*`), so exchanges on an issue branch blocked nothing.

The owner answers from the Claude app on the phone, where a `!` shell line "goes to Claude as a message and doesn't
run in shell mode" (https://code.claude.com/docs/en/remote-control.md). Claude Code's `UserPromptSubmit` hook
receives the submitted text, but also fires for scheduled tasks, a background subagent's report and messages from
other sessions, with no field marking the origin (https://code.claude.com/docs/en/hooks.md). Antigravity has no
per-message event; `PreInvocation` runs before every model call with the owner's last message in `lastUserInput`
(Gemini, from Antigravity's built-in hooks documentation, exchange turn 02).

## Decision

- A plan that edits files or commits is a plan file with one `files` block. The agent ends its message with the
  plan's approval code; the owner approves by typing exactly `approve <code>`.
- `.agents/hooks/approval.sh record` runs as Claude Code's `UserPromptSubmit` and Antigravity's `PreInvocation`. It
  acts only when the whole message is `approve <code>`, finds the one plan file with that code, and writes
  `.agents/approvals/<branch>.json` (plan path, SHA-256, globs, `HEAD`, time). It never blocks a message and fails
  open: a broken hook records nothing. `.agents/bin/approve <code>` does the same from the owner's terminal.
- A code records once per branch (`.spent`), so Antigravity's repeated calls, a `/loop` repeat or a quoted echo after
  the first record do nothing.
- The gate hook allows a repo edit only for exchange turn files, `.agents/plans/`, or a path the record lists while
  its plan file is unchanged and `HEAD` has not moved; every commit needs a valid record and every file it writes
  must be listed. `.agents/approvals/` is never writable through a tool call. One approval covers changes up to the
  next commit.
- Agents may run `approval.sh code` only: `deny-commands.sh` and `.claude/settings.json` deny `.agents/bin/approve`,
  `approval.sh record` and `approval.sh approve`, and `Edit(/.agents/approvals/**)` (the docs: "use `Edit(docs/**)` in
  place of `Write(docs/**)`", https://code.claude.com/docs/en/permissions.md).
- On an `issue/<N>-<slug>` branch, the gate hook checks the exchanges in the issue's folder and in each folder
  enclosing it up to its spec, with the same newest-turn rule as on a spec branch.

## Consequences

- Text an agent writes, a turn file, a summary or a resume instruction cannot authorize an edit; only the owner's own
  message or terminal can, and only for the files the plan names.
- Every edit costs the owner one short code, from the terminal or the phone; a plan that changes after approval needs
  a new code.
- Residual risk: before the owner's approval, a scheduled task, subagent report or cross-session message whose whole
  text is `approve <code>` would also record it; shell writes are still matched by pattern only (ADR 0066), so a
  determined agent could still write a record through a command the patterns miss.
- Hook changes in `.claude/settings.json` apply after Claude Code reloads its hooks; until then the terminal command
  is the way to approve.

## Alternatives considered

- **The owner runs an approve command only (the first proposal in #234):** works in a terminal, but not from the
  phone, and the docs do not say whether `!` commands run hooks.
- **Deduplicate Antigravity's repeated calls through its transcript (Gemini, turn 02):** ties the guard to a
  transcript format; the spent-code list covers both agents and `/loop` repeats.
- **Claude Code's per-edit permission prompt (`ask`) and Antigravity's review setting:** native, but per developer,
  one prompt per edit, and not shared by both agents.
