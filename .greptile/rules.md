# Capstone Code Review Standards

The four baseline documents in `.greptile/files.json` (the constitution, `AGENTS.md`, ADR 0081 and `docs/ai-workflow/standing-rules.md`) hold every rule; this file only sets review priorities.

- **Enforce the baselines:** the architecture, boundary, naming, TypeScript and JSDoc, testing, security, secret-source (ADR 0089), WCAG 2.2 AA and `## Competencies` invariants they define.
- **Ignore local CLI session mechanics** that do not apply to a pull request: `approve <code>` lines, `wait-turn.sh`, `$GOV_DIR` commits, phone notifications and hand-off commands.
- **Prioritize Rung 6 judgment defects** that `tsc` and `tools-lint` cannot decide: pluggable-by-injection violations (`AGENTS.md` section 0.0, ADR 0081), minimalism violations (`AGENTS.md` section 0.0a: shallow wrappers, 1:1 cross-layer sub-type mirrors, speculative flags), semantic duplication, vacuous `*Item` names, domain-agnostic coupling, trust-boundary parsing bypasses, tautological tests or tests of vendor internals, and missing `## Competencies` or register updates.
- **Enforce ADR 0080 suppression discipline** on `**/eslint-suppressions.json` and `**/eslint-typed-suppressions.json`: flag any new or increased suppression entry unless the pull request itself introduces or tightens that lint rule across untouched legacy code with a linked cleanup issue; feature and fix pull requests may only keep or prune entries.
