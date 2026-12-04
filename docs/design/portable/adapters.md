---
anaxi: "@adapters"
depth: D3
risk: 2·1·1·1
about: [portability, agents]
uses: ["@core", "@hard-gate", "@skill", "@mcp", "@shared-hook"]
focus: now
built: no
code: [../../../adapters/, ../../../tools/lib/guard.mjs, ../../../hooks/, ../../../tools/anaxi-init.sh]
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

**Shape.** `tools/lib/guard.mjs` holds the rules now in `hooks/before-edit.mjs`, `before-bash.mjs` and
`session-start.mjs`, as functions over a neutral event: `{ agent, cwd, kind: 'edit' | 'bash' | 'brief', files: [{ path,
after }], command }`, returning `{ deny: reason } | { context: text } | {}`. `anaxi guard edit|bash|brief` reads the
agent's own event JSON on stdin, turns it into the neutral one (one small reader per agent), calls the rule, and
writes the answer in that agent's format. Claude Code and Codex share the answer format (`hookSpecificOutput` with
`permissionDecision: "deny"` for PreToolUse, `additionalContext` for SessionStart); they differ in the event:
Claude names the file (`file_path`, with the new text), Codex sends `apply_patch` with the patch in
`tool_input.command`, so its reader takes the paths from the patch's `*** Add File:` / `*** Update File:` /
`*** Delete File:` lines and builds the new text by applying the hunks (when a hunk doesn't apply, it judges the paths
alone, as Claude's reader does when it can't build the text). OpenCode's plugin calls the same command from
`tool.execute.before` and throws the reason. `hooks/*.mjs` shrink to one line each that calls `guard`; behaviour in
Claude Code doesn't change, which the existing self-tests prove. Chosen over a copy of the rules per agent.

**Contract.**
*`anaxi guard <edit|bash|brief> [--agent claude|codex|opencode]`* (agent default `claude`): stdin is the agent's hook
event; stdout is that agent's answer, or nothing to allow; exit 0 always (a guard that crashes allows, as the hooks do
now). Same rules, same messages as today's hooks (@hard-gate, @decided, @chat-answers, @code-roots).
*`anaxi init --agent codex|opencode|claude`* (repeatable; writes only files that aren't there, and merges into an
existing JSON or TOML file without changing other keys), committed with the project:
- **codex**: `.codex/hooks.json` (`PreToolUse` matcher `apply_patch|Bash` → `anaxi guard edit|bash --agent codex`;
  `SessionStart` → `anaxi guard brief --agent codex`), `.codex/config.toml` `[mcp_servers.anaxi] command = "anaxi",
  args = ["mcp"]`, `.agents/skills/anaxi/` (the skill), and an `AGENTS.md` section pointing at the skill and the
  status. Codex loads project hooks and config only once the project is trusted and the hooks are reviewed (`/hooks`);
  `init` says so.
- **opencode**: `.opencode/plugins/anaxi.js` (calls `anaxi guard` before `edit`/`write`/`bash`, throws the reason,
  and adds the brief at session start where OpenCode offers it), `opencode.jsonc` `"mcp": { "servers": { "anaxi": {
  "type": "local", "command": ["anaxi", "mcp"] } } }`, and the skill in `.agents/skills/anaxi/` (OpenCode reads it
  there too).
- **claude**: `.claude/settings.json` hooks calling `anaxi guard …`, for a project that wants Anaxi without the
  plugin; with the plugin installed it writes nothing and says so.
*`doctor`*, per agent configured in the repo: "codex: gate before edits ✓" or "opencode: gate at commit only (hook not
loaded)"; never a gate claimed that isn't there. The pre-commit hook (@shared-hook) runs for every agent regardless.
*Self-test*: the same held edit, as a Claude event, a Codex `apply_patch` event and an OpenCode call, is denied with
the same reason; an allowed one passes all three.

## Open questions

- [x] D1 · (decide: person) Which agents, in what order? → decided: Tomasz Michalik 2026-12-03 (in chat): Codex, then OpenCode; others (Cursor, Gemini CLI) only when a project asks, with the pre-commit hook as their gate meanwhile; said: "Codex is the cheapest port … both needed"
- [x] D1 · (decide: person) How does a project turn an agent on? → decided: Tomasz Michalik 2026-12-03 (in chat): `anaxi init --agent codex|opencode|claude` (several allowed) writes that agent's project files: Codex `AGENTS.md` lines, `.codex/config.toml` (MCP server, hooks) and `.agents/skills/anaxi` (a link or copy of the skill); OpenCode `AGENTS.md`, `opencode.json` (MCP) and `.opencode/plugin/anaxi.js`; committed, so every machine gets them with the repo; said: "A. anaxi init --agent codex|opencode|claude writes that agent's files into the repo, and they're committed"
- [x] D2 · Where does the shared rule logic go? → decided: Tomasz Michalik 2026-12-03 (in chat): `tools/lib/guard.mjs` (`guardEdit(event)`, `guardBash(event)`, `sessionBrief(cwd)`), moved out of `hooks/`, and a command `anaxi guard edit|bash|brief` that reads the agent's event as JSON on stdin; Claude's hooks, Codex's hooks and the OpenCode plugin all call it; said: "A, refined: tools/lib/guard.mjs, plus a command anaxi guard edit|bash|brief that reads the agent's event as JSON on stdin"
- [x] D2 · What if an agent can't block a call (or misses subagents, as OpenCode's hook did)? → decided: Tomasz Michalik 2026-12-03 (in chat): say so in `doctor` per agent ("gate: at commit only"), and rely on the pre-commit hook; never claim a gate the agent can't hold; said: "A. doctor says so for that agent (gate: at commit only), and the pre-commit hook guards it. we shoudnt block anyways"
