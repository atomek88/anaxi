---
anaxi: "@adapters"
depth: D3
risk: 2·1·1·1
about: [portability, agents]
uses: ["@core", "@hard-gate", "@skill", "@mcp", "@shared-hook", "@decided"]
focus: now
built: no
code: [../../../adapters/, ../../../tools/lib/guard.mjs, ../../../tools/lib/agents.mjs, ../../../hooks/before-edit.mjs, ../../../hooks/before-bash.mjs, ../../../hooks/session-start.mjs, ../../../tools/anaxi.mjs]
---
# Adapters: Anaxi in Codex and OpenCode, as in Claude Code

**Why.** Projects are built with more than one coding agent. Today only Claude Code gets the skill, the session-start
status, the gate's warnings and the decision rules, so the docs keep up in one agent and drift in another.
What an agent sees and may do should depend on the project, not on which agent is open.

**What.** Each agent gets a thin adapter over the core (@core): the same skill, the same MCP server, the same
decisions, in that agent's own format. The rules live in the core once: the hooks' logic ("does this edit go ahead
of the design?", "what to show at session start") becomes core functions that take a neutral event and return a
warning or a message, never a refusal (decided 2026-12-04, @hard-gate); an adapter only translates the agent's event
in and the answer out. Claude Code's plugin is the first adapter; Codex and OpenCode are the next two. Every agent
behaves the same: the edit runs, and the agent is told which items it touches and what to update. The hooks are
optional; the shared pre-commit hook is the only place that can stop anything, and only where a project asks it to
(`gate.commit: block`). Done when the same held edit warns in Claude Code, Codex and OpenCode, with the same message,
on the example project, and none refuses it.

**Shape.** `tools/lib/guard.mjs` holds the rules that were in `hooks/before-edit.mjs`, `before-bash.mjs` and
`session-start.mjs`, as functions over a neutral event: `{ agent, cwd, session, kind: 'edit' | 'bash', files: [{ path,
after }], command }`, returning `{ warn: text } | { context: text } | {}`. `anaxi guard edit|bash|brief` reads the
agent's own event JSON on stdin, turns it into the neutral one (one small reader per agent), calls the rule, and
writes the answer in that agent's format. Claude Code and Codex share the answer format (`hookSpecificOutput` with
`additionalContext`, for PreToolUse and SessionStart); they differ in the event: Claude names the file
(`file_path`, with the new text), Codex sends `apply_patch` with the patch in `tool_input.command`, so its reader
takes the paths from the patch's `*** Add File:` / `*** Update File:` / `*** Delete File:` (and `*** Move to:`) lines
and builds the new text by applying the hunks (when a hunk doesn't apply, it judges the path alone, as Claude's
reader does when it can't build the text). OpenCode (2.x, checked on 2.2.6) names its tools `edit` (`path`,
`oldString`, `newString`, `replaceAll`), `write` (`path`, `content`), `patch` (`patchText`, the same patch format)
and `shell` (`command`); its plugin (`ctx.tool.hook("execute.before")`) asks `anaxi guard` before the tool runs, and
adds the answer to the tool's result in `execute.after` (`result.content`, which the model reads); the brief goes
into the system context through `ctx.session.hook("context")`. `hooks/*.mjs` shrink to calling `guard`. The
`anaxi decide` rule reads the command without its quoted text and heredoc bodies, so a message that mentions it isn't
taken as running it, and knows both spellings (`anaxi decide`, `anaxi-check decide`). Chosen over a copy of the rules
per agent.

**Contract.**
*`anaxi guard <edit|bash|brief> [--agent claude|codex|opencode]`* (agent default `claude`): stdin is the agent's hook
event (OpenCode's plugin sends `{ cwd, session, tool, input }`); stdout is that agent's answer (`hookSpecificOutput.
additionalContext` for Claude Code and Codex, `{ "message" }` for OpenCode), or nothing; never a deny; exit 0 always
(a guard that crashes says nothing). The same rules and messages in every agent (@hard-gate, @decided,
@chat-answers, @code-roots).
*`anaxi init --agent codex|opencode|claude`* (repeatable; writes only files that aren't there, and merges into an
existing JSON or TOML file without changing other keys), committed with the project:
- **codex**: `.codex/hooks.json` (`PreToolUse` matcher `apply_patch|Edit|Write` → `anaxi guard edit --agent codex`,
  `Bash|shell|exec_command` → `anaxi guard bash --agent codex`; `SessionStart` → `anaxi guard brief --agent codex`), `.codex/config.toml` `[mcp_servers.anaxi] command = "anaxi",
  args = ["mcp"]`, `.agents/skills/anaxi/` (the skill), and an `AGENTS.md` section pointing at the skill and the
  status. Codex loads project hooks and config only once the project is trusted and the hooks are reviewed (`/hooks`);
  `init` says so.
- **opencode**: `.opencode/plugins/anaxi.js` (calls `anaxi guard` before `edit`/`write`/`patch`/`shell`, adds the
  warning to the tool's result, and the brief to the system context), `opencode.json` (or `opencode.jsonc` without
  comments; with comments, init prints the lines to add) `"mcp": { "servers": { "anaxi": { "type": "local",
  "command": ["anaxi", "mcp"] } } }`, and the skill in `.agents/skills/anaxi/` (OpenCode reads it there too).
- **both**: `.agents/skills/anaxi/` is a link to a vendored `tools/anaxi/skills/anaxi`, else a copy (the skill finds
  the method with `anaxi --home`); an `AGENTS.md` section between `<!-- >>> anaxi` markers. The hooks run `anaxi`,
  so init says when it isn't on the PATH.
- **claude**: `.claude/settings.json` hooks calling `anaxi guard …`, for a project that wants Anaxi without the
  plugin; with the plugin installed it writes nothing and says so.
*`doctor`*, per agent set up in the repo: "codex: warns before edits" or "opencode: at commit only (plugin not
loaded)", and a warning when the hooks' `anaxi` isn't on the PATH; never a warning claimed that isn't there. The
pre-commit hook (@shared-hook) runs for every agent regardless.
*Self-test*: the same held edit, as a Claude event, a Codex `apply_patch` event and an OpenCode call, warns with the
same text and none refuses; an edit nothing holds is silent in all three; the OpenCode plugin, with a stand-in for
OpenCode, adds the warning to the tool's result.

## Open questions

- [x] D1 · (decide: person) Which agents, in what order? → decided: Tomasz Michalik 2026-12-03 (in chat): Codex, then OpenCode; others (Cursor, Gemini CLI) only when a project asks, with the pre-commit hook as their gate meanwhile; said: "Codex is the cheapest port … both needed"
- [x] D1 · (decide: person) How does a project turn an agent on? → decided: Tomasz Michalik 2026-12-03 (in chat): `anaxi init --agent codex|opencode|claude` (several allowed) writes that agent's project files: Codex `AGENTS.md` lines, `.codex/config.toml` (MCP server, hooks) and `.agents/skills/anaxi` (a link or copy of the skill); OpenCode `AGENTS.md`, `opencode.json` (MCP) and `.opencode/plugin/anaxi.js`; committed, so every machine gets them with the repo; said: "A. anaxi init --agent codex|opencode|claude writes that agent's files into the repo, and they're committed"
- [x] D2 · Where does the shared rule logic go? → decided: Tomasz Michalik 2026-12-03 (in chat): `tools/lib/guard.mjs` (`guardEdit(event)`, `guardBash(event)`, `sessionBrief(cwd)`), moved out of `hooks/`, and a command `anaxi guard edit|bash|brief` that reads the agent's event as JSON on stdin; Claude's hooks, Codex's hooks and the OpenCode plugin all call it; said: "A, refined: tools/lib/guard.mjs, plus a command anaxi guard edit|bash|brief that reads the agent's event as JSON on stdin"
- [x] D2 · What if an agent can't block a call (or misses subagents, as OpenCode's hook did)? → decided: Tomasz Michalik 2026-12-03 (in chat): say so in `doctor` per agent ("gate: at commit only"), and rely on the pre-commit hook; never claim a gate the agent can't hold; said: "A. doctor says so for that agent (gate: at commit only), and the pre-commit hook guards it. we shoudnt block anyways"
- [x] D1 · (decide: person) Should an agent's hook refuse a held edit, or only warn? → decided: Tomasz Michalik 2026-12-04 (in chat): only warn, the same in every agent (Claude Code included); hooks are optional and exist to make the docs keep up; the pre-commit hook is the only hard check, where a project installs it (and asks it to block); said: "we want behavior same in all coding agent frameworks - they should not block and refuse to work and we can have optional hooks as the main gates to make sure calls are made to update docs"
