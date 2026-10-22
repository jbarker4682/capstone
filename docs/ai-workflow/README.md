# AI-assisted workflow

The code in this repository is written by AI agents (Claude Code, Cursor) and directed, reviewed, and
approved by a human. The workflow below keeps that safe and reviewable.

## Operating contract: `AGENTS.md`

[`AGENTS.md`](../../AGENTS.md) applies to every agent (Claude Code reads it through `CLAUDE.md`, which
contains only `@AGENTS.md`). The hard rules come first and override everything else:

- **No edits without approval.** The agent posts a plan (files, exact change, why) and waits for an
  explicit "approved"; "fix it" is not approval.
- **Stop on any failing target.** No reruns, no filtering output, no workarounds: report the command,
  result, and assessment, and ask how to proceed.
- **Budget discipline.** The minimum work the request needs.

It also defines the repository shape, the commands, the definition of done, autonomy boundaries
(what needs asking first, what is never allowed), and the report format.

## Constitution

[`.specify/memory/constitution.md`](../../.specify/memory/constitution.md) holds the project's
non-negotiable principles (monorepo discipline, tooling through tool projects, test-backed changes,
strict TypeScript, accessible UI and bounded AI integration). Every Spec Kit plan is checked against
it; amendments are versioned and carry a Sync Impact Report.

## Spec Kit

Each feature is a folder `specs/NNN-<name>/` produced by Spec Kit commands:

| Command | Produces |
|---|---|
| `/speckit-specify` | `spec.md`: user stories, acceptance scenarios, requirements |
| `/speckit-clarify` | answers to the spec's open questions, written back into it |
| `/speckit-plan` | `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md` |
| `/speckit-tasks` | `tasks.md`: tasks grouped into phases, one phase per user story |
| `/speckit-analyze` | a consistency check across spec, plan, and tasks |
| `/speckit-implement` | implementation of one phase at a time |

## Milestone workflow (GitHub)

```mermaid
flowchart LR
  A["milestone start<br/>issue in the spec's milestone,<br/>branch NNN/pN-slug"] --> B["/speckit-implement<br/>plan → approval → edit"]
  B --> C["verify<br/>(--skip-nx-cache)"] --> D["milestone finish<br/>commit, push, PR<br/>Closes #issue"] --> E["merge<br/>only on an explicit 'merge'"]
```

- One GitHub issue per spec phase, in the spec's milestone; one branch and one squash-merged pull
  request per issue. Work outside specs uses `issue/<N>-<slug>` branches.
- A new spec starts in a new chat: `milestone handoff <spec-dir>` writes `specs/<NNN>-<name>/handoff.md`
  (state, decisions, open questions, files to read first), and the next chat starts by reading it.
- Every change to tracked files is tied to an issue. Future specs wait in the `Backlog` milestone.
- The skill is `.claude/skills/milestone/SKILL.md` (Cursor: `.cursor/commands/milestone.md`).

## Context tools

- **Nx MCP server**: project graph, targets, and Nx documentation for project-level questions.
- **graphify**: a knowledge graph of the code (`graphify-out/`) for code-level questions ("who calls
  X"), refreshed with `graphify update .` at the end of each spec.

## Where agent configuration lives

| Path | Holds |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | the shared operating contract |
| `.claude/skills/` | Claude Code skills: milestone and the Spec Kit commands |
| `.cursor/` | Cursor rules, commands, and agents |
| `.github/` | issue and pull request templates; Nx Cloud CI skills and prompts |
| `.specify/` | Spec Kit templates, scripts, and the constitution |
