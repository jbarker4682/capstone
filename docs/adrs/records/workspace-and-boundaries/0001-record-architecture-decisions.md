# 0001. Record architecture decisions as ADRs

- Status: Accepted
- Date: 2026-10-23
- Source: issue [#48](https://github.com/jbarker4682/capstone/issues/48)

## Terms

- **ADR (Architecture Decision Record):** see the [glossary](../../../glossary.md).
- **`AGENTS.md`, Constitution, Spec (FR, SC, research R), Supersede:** see the [ADR index](../../README.md#terms).
- **MADR:** a widely used Markdown layout for decision records, with fixed headings such as context, decision and
  consequences.

## Context

Decisions so far are spread over eight specs, their research files, the constitution, `AGENTS.md`, and
commit messages. Finding why the repo is shaped the way it is means reading all of them, and a later
change to a decision leaves no trace next to the original.

## Decision

Record each significant architecture or workflow decision as an Architecture Decision Record in
`docs/adr/NNNN-kebab-title.md`, in the MADR style ([template](../../0000-template.md)): status, date, source,
context, decision, consequences, alternatives considered. One record per decision, not per spec.
Records are never rewritten to change a decision; a new record supersedes the old one, and the old
one's status links to it. [README](../../README.md) indexes them.

Decisions made before this record (specs 001 to 008 and the chores between them) are backfilled
with the date the decision was made and a link to where it was made.

## Consequences

- A spec that makes or changes a significant decision adds or supersedes an ADR.
- Specs, research, and the constitution stay the detailed source; an ADR is the short, linkable answer
  to "why".

## Alternatives considered

- One ADR per spec: mixes unrelated decisions, so one cannot be superseded alone.
- A single decisions log: entries cannot be superseded or linked cleanly.
- Relying on specs and research only: correct but scattered, and they record the decision at the time,
  not its current status.
