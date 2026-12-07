# Audit standard

The audit target every project in this repository MUST meet, in the same way WCAG 2.2 AA is the accessibility target:
it applies to every persistence store (database tables and logs) and every layer (web, platform apps, MCP servers,
model calls). It is for anyone who designs, builds or reviews a feature that stores data or writes logs.

Decisions:

- [Constitution](../../.specify/memory/constitution.md), Principle VI.
- [ADR 0034](../adrs/records/data-governance-and-audit/0034-audit-standard.md) (an audit standard as a project-wide
  target).

---

## Sources

| Source | What it contributes |
|---|---|
| [NIST SP 800-53 Rev. 5, AU family](https://csf.tools/reference/nist-sp-800-53/r5/au/) | The control set: which events (AU-2), record content (AU-3), time stamps (AU-8), protection (AU-9), retention (AU-11), generation (AU-12), review and reports (AU-6, AU-7), logging failures (AU-5) |
| [ISO/IEC 27001:2022 Annex A 8.15](https://www.isms.online/iso-27001/annex-a-2022/8-15-logging-2022/) (with 8.16, 8.17) | Logs of activities, exceptions, faults and events are produced, stored, protected, and analysed; one time source |
| [SOC 2 Trust Services Criteria](https://soc2auditors.org/insights/soc-2-logging-and-monitoring-controls/) (CC6, CC7, CC8.1) | Evidence of access, monitoring, and change management; logs that cannot be changed after the fact |
| [PCI DSS v4.0 Req. 10.2.2](https://withpci.pages.dev/requirements/10/10.2/10.2.2) | Per event: user, event type, date and time, success or failure, origin, affected resource |
| [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) | Which application events to log, when/where/who/what attributes, data to exclude, log protection |
| [EU AI Act Art. 12](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-12) | AI systems log events automatically over their lifetime, for traceability (not errors only) |
| [SOX §802](https://www.sec.gov/rules/final/33-8180.htm) / SEC 17a-4 | Destroying or altering records is the offence; WORM storage (write once, read many) or an audit-trail alternative where 17a-4 applies |
| GDPR Art. 17 ([crypto-shredding](https://dev.to/veritaschain/crypto-shredding-how-immutable-audit-logs-and-gdpr-coexist-2h7g)) | Right to erasure, reconciled with immutable records by encrypting personal data per person and destroying the key |

The ISO and PCI texts are paywalled and the NIST and SOC 2 texts were read through summaries, so the controls are
cited for their intent; exact wording was not checked. SOX itself does not require WORM storage (SEC 17a-4 does, for
broker-dealers), and sources disagree on when the EU AI Act's Article 12 applies.

---

## Level 1: MUST (every spec from 011 on)

### A. What is recorded

1. Every insert into any table records `created_at` (`timestamptz`, indexed) and the actor identity that created
   the row: the creating user or system account, application, version, and database role (ADR 0039). Reads with no
   requested sort return rows by `created_at` ascending, with the primary key as tiebreaker.
2. Nothing stored is trimmed, cut, or destroyed; shortening for display happens only in the UI. Removal is a soft
   delete (`deleted_at` and `deleted_by_*`). Record tables update data columns and `deleted_at` in place (setting
   `updated_*` or `deleted_*`), and every creation, update, or soft delete writes an append-only change record
   (`<record>_changes`) in the same transaction carrying the before and after values, the actor, the time, and the
   cause (ADR 0039, ADR 0056); append-only change/audit tables and migration history do not have their own change
   tables.
3. Every request outcome is recorded, success or not: accepted, refused (validation), failed, timed out, aborted.
4. Every AI interaction is recorded: model name and version, the messages sent, the raw reply, each tool call with
   its arguments and a reference to its result, the validation outcome and errors, and the duration. A failed or
   invalid attempt is recorded like a successful one.
5. Application events from OWASP's list that apply: input validation failures, application errors, start-up and
   shut-down, configuration in effect at start-up (without secrets), data import and export.

### B. What each audit record holds (NIST AU-3, PCI 10.2.2, OWASP)

| Question | Field |
|---|---|
| When | event time (UTC `timestamptz`, AU-8); record time if different |
| Where | application name and version, component (layer or MCP server), operation or route |
| Who | actor (the user or system account, application and version, and database role); owner of the data; origin (client or calling service) |
| What | event type, outcome (success, failure, refused, timed out, aborted), affected resource and its id, reason |
| Link | every log line and every audit or change record carries the request's W3C `trace_id` (below), and optional `span_id`; ids of the business records involved |

### C. Where it is kept, and how it links

6. Business facts and AI interactions: PostgreSQL tables. Record tables are updated in place on data columns and
   `deleted_at`; triggers refuse `DELETE` and `TRUNCATE`, and every change is recorded in `<record>_changes` in the
   same transaction (ADR 0056). Append-only change/audit tables and `sys.schema_migrations` refuse `UPDATE`,
   `DELETE`, and `TRUNCATE` by triggers, and application roles have no `UPDATE` or `DELETE` privilege on them.
7. Errors and operational events: structured logs emitted through OpenTelemetry (the vendor-neutral standard for
   logs, traces, and metrics), through `platform-shared-logging`. Operational logs do not go into the application
   database: their volume and retention differ from business data.
8. Every audit row and every log line carries the request's W3C Trace Context trace id (the id the `traceparent`
   header carries through every service a request touches); the app's request id is that trace id or is stored
   beside it.
9. The log store MUST support SQL queries that join PostgreSQL rows by trace id, so a full trail can be extracted
   from any id: a request, a conversation, a turn, a business record, or an actor. ClickHouse-based backends
   (SigNoz, ClickStack) do this through ClickHouse's `postgresql()` table function; the product is chosen in #50.
   An audit export (a query or command) that extracts a trail is part of Level 1.
   A trace id on a row is a pointer, not a guarantee: a database commit and the export of its log lines are not
   atomic, so a log line can be missing (a crash or a dropped batch after commit), or can exist for a transaction
   that rolled back. The database is the authoritative record. The audit export reports a trace with no log lines as
   missing; that is not an error in the row.

### D. Protection, retention, and failure

10. An audit write is in the same transaction as the change it records: if it fails, the change fails (fail
    closed, AU-5).
11. No secrets in any record: passwords, tokens, keys, connection strings (OWASP's exclude list). Personal data only
    where the feature needs it.
12. One clock: server time in UTC for every record (ISO/IEC 27001 A.8.17, AU-8).
13. Retention: every audit record, in every store, is kept at least two years (AU-11). Disposal after that happens
    only under a documented retention policy (Level 2), never as a side effect.

### E. Verification

14. Each spec's tests prove that its events are recorded with every field above, that its audit tables refuse
    update and delete, and that its trail can be extracted by trace id, in the same way `checkA11y` proves
    accessibility.

---

## Level 2: SHOULD (each needs its own spec)

- Tamper evidence: hash-chained audit rows (each row stores the hash of the previous one), checked by a command.
- Copies of audit records on WORM storage, with access to the logs itself logged.
- A retention policy per record type, with documented disposal only after it ends (OWASP; AU-11).
- Crypto-shredding of personal data once real users exist (GDPR erasure without breaking the trail).
- Alerting when logging stops or fails (AU-5; the backend health spec).
- Non-repudiation (AU-10) for the actions of signed-in users; sign-in itself exists ([demo sign-in](demo-sign-in.md)).

---

## Decisions (owner, 2026-10-30)

The owner set this standard on 2026-10-30 (#90), with these decisions:

1. Retention: at least two years (item 13).
2. Hash chaining: Level 2.
3. Operational logs: OpenTelemetry to a log store that joins PostgreSQL in SQL by trace id (items 7–9); the backend
   is chosen in #50.

---

## Terms

- **Append-only table:** a user-data table (`appendOnly: true`) protected by refusal triggers so `UPDATE`, `DELETE`,
  and `TRUNCATE` fail for every role ([ADR 0067](../adrs/records/data-governance-and-audit/0067-append-only-user-data-tables.md)).
- **Change table (`<record>_changes`):** the append-only history table recording `created`, `updated`, and
  `soft_deleted` snapshots with `trace_id` and `span_id` in the same transaction as each write.
- **Level 1 / Level 2 (audit standard):** Level 1 (`MUST`) applies to every spec from 011 onward; Level 2 (`SHOULD`)
  items require their own spec.
- **Request context (`ctx.*`):** transaction-local PostgreSQL session settings carrying acting user, app ID, app
  version, and trace ID for RLS and audit triggers.
- **Soft delete:** marking a record deleted via `deleted_at` and writing a `soft_deleted` change row rather than
  removing stored data.

Shared repository concepts are defined in the [glossary](../glossary.md).
