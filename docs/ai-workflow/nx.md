# Nx agent guidance

The general guidance Nx writes for coding agents, kept here instead of in [AGENTS.md](../../AGENTS.md) so the
always-loaded contract holds only this repo's rules ([ADR 0066](../adr/0066-agent-gates-and-rules-card.md)). Nx 23
writes this block when `nx configure-ai-agents` runs, replacing the text between its start and end comments or
appending a new block when they are missing; nothing else rewrites it. That command is on both agents' deny list, so
the block does not come back into AGENTS.md.

Where this text and AGENTS.md differ, AGENTS.md wins. In particular: for code questions `graphify` comes first
(AGENTS.md sections 3 and 7), and the `nx-workspace` skill or `nx show` / `nx graph` answer project questions;
scaffolding uses the repo's own generators (AGENTS.md section 1).

## Terms

- **Nx:** the build system of this monorepo; it runs each project's tasks and caches their results.
- **Nx MCP server (`nx-mcp`):** a process that gives an agent Nx tools (project graph, docs, generators).
- **`nx-workspace`, `nx-generate` skills:** Nx's instruction folders for exploring the workspace and running
  generators.
- **`nx_docs`:** the Nx MCP tool that searches the Nx documentation.
- **Generator:** a command that creates or changes project files from a template.
- More terms: [glossary](../glossary.md).

## The text Nx wrote (Nx 23.2.1)

# General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, test, e2e, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Prefix nx commands with the workspace's package manager (e.g., `pnpm nx build`, `npm exec nx test`) - avoids using globally installed CLI
- You have access to the Nx MCP server and its tools, use them to help the user
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools

## When to use nx_docs

- USE for: advanced config options, unfamiliar flags, migration guides, plugin configuration, edge cases
- DON'T USE for: basic generator syntax (`nx g @nx/react:app`), standard commands, things you already know
- The `nx-generate` skill handles generator discovery internally - don't call nx_docs just to look up generator syntax

