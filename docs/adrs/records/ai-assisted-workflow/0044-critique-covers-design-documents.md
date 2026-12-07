# 0044. The plan critique covers a spec's design documents

- Status: Accepted
- Date: 2026-10-31
- Source: issue #101; spec 011 critique rounds 4 and 5 (R4-C8, R5-C18); constitution Principle V (2.4.0)

## Terms

- **Critique, `/speckit-plan`, Finding triage rule, Greptile:** see the [glossary](../../../glossary.md)
  (`/speckit-plan` is under Spec Kit).
- **`critique-verify`, Constitution, Hash, Helper SQL, Pull request, Seed, backfill, Spec (FR, SC, research R):** see
  the [ADR index](../../README.md#terms).
- **`critique-run`, Design documents, Grok Build:** see the
  [AI-Assisted Workflow terms](../../ai-assisted-workflow-000.md#terms).

## Context

Grok Build's critique ([0022](0022-cross-family-ai-review.md)) read only `spec.md`, `plan.md`, and
`tasks.md`, and its record hashed only those three files. `/speckit-plan` also writes design
documents: `data-model.md`, `research.md`, `quickstart.md`, and `contracts/*.md`. In spec 011 the
contracts and the data model decide table, role, and schema shapes that become permanent once
migrations are applied, yet edits to them during a phase were never reviewed and did not make the
critique stale. Grok also raised findings about contracts it had never seen (R4-C8, R5-C18).

## Decision

- A critique covers, relative to the spec folder: `spec.md`, `plan.md`, `tasks.md` (required) and,
  when present, `data-model.md`, `research.md`, `quickstart.md`, and every `contracts/*.md` in name
  order. `checklists/`, `critique.md`, and `handoff.md` are not covered.
- `critique-run` refuses any covered file that is uncommitted, sends every covered file, counts the
  round only when each was read in full, and records a hash per file.
- `critique-verify` fails when a covered file changed, has no recorded hash ("not covered"), or was
  removed since the round. `tasks.md` is still hashed with its checkboxes cleared.
- The prompt names the design documents, asks for contradictions between the contracts or data model
  and the spec, plan, and tasks, and asks each finding to name its file by the listed path.
- The constitution (2.4.0) lists the design documents among what Grok Build may receive.

## Consequences

- Rounds take longer and read more lines; the finding triage rule still decides what blocks.
- A design-document edit during a phase needs its own commit and a new round before `finish`, like a
  spec, plan, or tasks edit.
- Records made before this change hold only three hashes, so specs with design documents report them
  as not covered, and the constitution version bump also makes them stale. Merged specs 008 to 010
  would report this too; nothing verifies merged specs, so they are left as they are. Spec 011 needs a
  new round.

## Alternatives considered

- A second reviewer for SQL only: the SQL generated in code (migrations, helper SQL, seeds) is tested
  against the installed database by spec 011's T052 and T054, run before each phase commit.
- Review design documents only in the pull request (Greptile): too late once migrations are applied.
