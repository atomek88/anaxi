---
anaxi: "@adapters"
depth: D1
risk: 2·1·1·1
about: [portability, agents]
uses: ["@core", "@hard-gate", "@skill", "@mcp", "@shared-hook"]
focus: now
built: no
code: [../../../adapters/]
---
# Adapters: Anaxi in Codex and OpenCode, as in Claude Code

**Why.** Projects are built with more than one coding agent. Today only Claude Code gets the skill, the session-start
status, the hard gate and the decision rules, so the same project is guarded in one agent and wide open in another.
What an agent sees and may do should depend on the project, not on which agent is open.

**What.** Each agent gets a thin adapter over the core (@core): the same skill, the same MCP server, the same
decisions, in that agent's own format. The rules live in the core once: the hooks' logic ("is this edit allowed?",
"what to show at session start") becomes core functions that take a neutral event and return allow, refuse or a
message; an adapter only translates the agent's event in and the answer out. Claude Code's plugin is the first
adapter; Codex and OpenCode are the next two. Both can refuse a tool call before it runs (Codex: `PreToolUse` hooks;
OpenCode: throwing from `tool.execute.before`), so the gate holds in both. The shared pre-commit hook stays the
guarantee for any agent without one. Done when the same blocked edit is refused in Claude Code, Codex and OpenCode,
with the same message, on the example project.

## Open questions

- [ ] D1 · (decide: person) Which agents, in what order? → proposed: Codex, then OpenCode; others (Cursor, Gemini CLI) only when a project asks, with the pre-commit hook as their gate meanwhile
- [ ] D1 · (decide: person) How does a project turn an agent on? → proposed: `anaxi init --agent codex|opencode|claude` (several allowed) writes that agent's project files: Codex `AGENTS.md` lines, `.codex/config.toml` (MCP server, hooks) and `.agents/skills/anaxi` (a link or copy of the skill); OpenCode `AGENTS.md`, `opencode.json` (MCP) and `.opencode/plugin/anaxi.js`; committed, so every machine gets them with the repo
- [ ] D2 · Where does the shared rule logic go? → proposed: `tools/lib/guard.mjs` (`guardEdit(event)`, `guardBash(event)`, `sessionBrief(cwd)`), moved out of `hooks/`; `hooks/*.mjs` become Claude's adapter, `adapters/codex/` and `adapters/opencode/` the others
- [ ] D2 · What if an agent can't block a call (or misses subagents, as OpenCode's hook did)? → proposed: say so in `doctor` per agent ("gate: at commit only"), and rely on the pre-commit hook; never claim a gate the agent can't hold
