# 0058. Repo-specific agent settings are tracked; one hook script per guard serves every agent

- Status: Accepted; amended by [0111](0111-self-fix-target-failures-narrow-stops-and-claude-stop-hook.md) (Claude Code-only `Stop` verification hook)
- Date: 2026-11-11
- Source: #156 (with #155 on branch `issue/155-agent-exchange`); owner decision of 2026-11-11

## Terms

- **Agent hook:** a script an agent runs before or after a tool call; it can refuse the call. See
  [glossary](../../../glossary.md).
- **Per-developer setting:** something each person sets up on their own machine (tools they install, personal
  services, secrets), as opposed to something only this repo needs.
- **Workspace plugin:** an Antigravity plugin folder inside the repo (`.agents/plugins/<name>/`); the only in-repo
  place Antigravity reads MCP servers from.
- **Worktree:** a second checkout of the repo in its own folder, on its own branch.
- **Customization root:** a folder Antigravity scans for skills, hooks and plugins (`.agents/` in a repo,
  `~/.gemini/config/` globally).

## Context

Two agents work in this repo: Claude Code and Antigravity (Gemini). On 2026-11-10 their set-ups were compared: the
guards AGENTS.md calls for (the deny list, no piped filters, graphify first, the hand-off at session start) lived in
places outside git: Claude Code's gitignored `.claude/settings.local.json` and a script in `~/.claude/hooks/`, and
Antigravity's global `~/.gemini/config/`. Antigravity had no deny list configured, so it could run the owner-only
`critique-skip` and `pr-skip`. The two graphify-first scripts had drifted: different command lists, and one let calls
through when it lacked a session id. When the #155 worktree was created, none of the local settings came with it.

## Decision

- Every agent setting that only makes sense in this repo is tracked in git:
  - Claude Code: `.claude/settings.json` (hooks, permissions, plugins) and `.mcp.json` (MCP servers).
  - Antigravity: `.agents/hooks.json`, `.agents/skills.json` (pointing at `.claude/skills`), and the workspace plugin
    `.agents/plugins/capstone/` for its MCP servers. Since #255, Sonar's MCP server has its own plugin,
    `.agents/plugins/capstone-sonar/`, since a plugin whose variables are not filled in stays off
    ([0080](../testing-and-quality/0080-code-analysis-next-to-greptile.md) item 9).
- One script per guard in `.agents/hooks/` serves both agents. A shared `lib.sh` reads either agent's input format
  and answers in the matching output format. `bash .agents/hooks/tests/run.sh` runs a table of sample cases in both
  formats.
- Claude Code keeps the deny list as `permissions.deny` (its native mechanism) and also runs `deny-commands.sh`, so
  the tested patterns cover both agents. Antigravity keeps a deny list only in each developer's global
  `~/.gemini/antigravity-cli/settings.json` (there is no workspace file for it), so the tracked guard is the script;
  a local deny list is an optional second layer.
- The guards fail closed: if `jq` is missing or the hook input cannot be read, the call is refused.
- Per-developer settings stay out of git: the AWS Agent Toolkit and `aws-mcp` (AGENTS.md section 8), `mermaid-mcp`,
  `notify`, Claude Code's memory folder and Antigravity's include of it, secrets, and approving `.mcp.json` servers
  (`.claude/settings.local.json`).

## Consequences

- Clones and worktrees get the same guards, skills and MCP servers as the main folder.
- A guard changes in one place, and the test table checks it for both agents.
- The duplicates in `~/.gemini/config/` and `.claude/settings.local.json` are removed once this lands on the branch
  the agents work on, so no guard runs twice and none is missing in between.
- The hook scripts need `jq` and a POSIX shell on every machine.
- The test table is not yet an Nx target, so CI does not run it.

## Alternatives considered

- **Keep settings local or global and copy them into each worktree.** Rejected by the owner: untracked settings
  vanish in worktrees and clones, and drift between agents.
- **A separate script per agent.** This is what existed; it drifted within days.
- **Put the hook scripts in a `tools/*` project.** Tool projects are Nx projects for build and test tooling; agent
  hooks belong to the agents' customization roots, and `.agents/` is the one both agents can reach.
