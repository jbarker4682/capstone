# 0087. Approve lines in a longer message, several in order through an approval queue

- Status: Accepted
- Date: 2026-11-22
- Source: issue #288 (the owner's request and four decisions, 2026-11-22); plan
  `.agents/plans/issue-288-login-check/approve-lines.md`, reviewed in
  `docs/issues/288-login-check/reviews/approve-lines/` (turns 01-04) and approved by the owner; amends
  [ADR 0072](0072-owner-approval-records.md)

## Terms

- **Approval code, approval record, approve line, approval queue:** see the [glossary](../../../glossary.md) (Agent
  tooling).
- **Spent code:** a code already recorded on the branch, listed in `.agents/approvals/<branch>.spent`; it never
  records twice.
- **Promotion:** the first queued approval becoming the approval record once a commit has used the one before it.
- **Prompt hook:** a hook on the owner's submitted message: Claude Code's `UserPromptSubmit`, Antigravity's
  `PreInvocation`.
- **flock:** a Linux command (util-linux) that holds a lock on a file while a command runs, so processes take turns.
- **Fast-forward:** moving a branch to a later commit that already contains it, as a `git pull` with no new local
  commits does.

## Context

ADR 0072 records an approval only when the owner's whole message is `approve <code>`. On 2026-11-22 the owner sent
four lines, two decisions and two approvals for two commits in order, and nothing was recorded. The owner asked
(verbatim): "let's update our `approve` logic so that it accepts any line in a multi-line prompt that starts with
`approv <hex-code>`".

Asked four questions, the owner chose:

- an exact `approve <code>` line anywhere in the message, not a line that only starts with it, and not any word
  starting `approv-`;
- several lines queue in order, one per commit;
- every line counts, pasted text included;
- the change goes on #288's branch.

The prompt hook has no field marking where a message came from: it also fires for a background agent's report, a
task notification and a message from another session (ADR 0072, Context).

## Decision

1. **Approve lines.** `.agents/hooks/approval.sh record` reads every line of the message. Each trimmed line that is
   exactly `approve <8 hex characters>` (any case) adds its code once, in message order. A code inside other text
   (`please approve …`, `- approve … for the fix`) never counts.
2. **Spent codes are skipped**, and named in the reply. If none is left, nothing changes, so Antigravity's repeated
   `PreInvocation` and a `/loop` repeat still do nothing.
3. **All or nothing.** If any remaining code has no single plan file with a `files` block, nothing is recorded and
   the reply names each failure. The queue therefore never skips a plan meant to come between two others.
4. **The first becomes the record; the rest queue.**
   - The first code is written as the approval record for the current `HEAD`, as before.
   - The rest go to `.agents/approvals/<branch>.queue.json`, in order. Each entry holds its plan path, the plan's
     SHA-256 at approval, its globs and its code.
   - Every code is marked spent.
   - A newer message with approve lines replaces both the record and the queue. With one code, any earlier queue is
     removed. The terminal's `approve <code>` does the same.
5. **Promotion in `check`.** `approval.sh check` runs before every edit and commit (`gate-open.sh`). When the record
   has been used, its `head` differs from `HEAD`, and `git merge-base --is-ancestor <record head> HEAD` succeeds,
   `check` takes the queue's first entry:
   - If that plan file still has the SHA-256 the owner approved, it becomes the record for `HEAD`.
   - Otherwise the queue is cleared and the refusal says which plan changed.

   The check is forward-only, so a `git reset --soft` or a checkout of an older commit never promotes.
6. **One lock** (#297). Writing the record and the queue, and promoting, run under `flock` on
   `.agents/approvals/<branch>.lock`. Under the lock, promotion reads both files again, so two checks at once promote
   one entry, not two.
   - When the lock is not free within 10 s, or `flock` (util-linux) is missing, `check` refuses.
   - In the same cases, the prompt hook records nothing and says why. The message itself still goes through.

## Consequences

- The owner can answer questions and approve in one message, and can approve a sequence of commits at once. Each
  queued approval still covers exactly one commit and only its plan's files.
- The residual risk in ADR 0072 widens, by the owner's choice ("count everything", 2026-11-22). Any message whose
  text holds an exact approve line now records, wherever the text came from:
  - a reply the owner pastes in;
  - a background agent's report;
  - a task notification;
  - a message from another session.

  The mitigation: agents never write an approve line on a line of its own. A code appears only inside a sentence or
  in backticks within other text (AGENTS.md 0.1, [owner-communication.md](../../../ai-workflow/owner-communication.md)).
- A forward move that is not a commit also promotes, such as a `git pull` or a fast-forward merge. The queued plan is
  still one the owner approved, unchanged, so only its timing moves.
- A change to this rule takes effect only once its own commit lands, so the approvals before it still have to be
  whole messages.

## Alternatives considered

- **Whole message only (ADR 0072):** the safest. But a message that also answers a question records nothing, and a
  sequence needs one message per commit.
- **A line that starts with `approve <code>`, text after it allowed:** easier to type, but quoted and pasted lines
  match more easily.
- **Any word starting `approv-` (`approved`, `approving`):** the loosest; ordinary prose would match.
- **Only the first code; or refuse a message with several:** one message per commit again.
- **Exclude pasted text:** narrows the risk, but the owner chose to count every line; it would also need the hook to
  tell pasted blocks apart, which neither agent's payload documents.
- **Promote on any `HEAD` change (no ancestor check):** a backward reset would promote early (Gemini, exchange turn
  02).
