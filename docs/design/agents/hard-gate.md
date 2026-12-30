---
anaxi: "@hard-gate"
depth: D3
risk: 2·0·1·1
about: [agents]
uses: ["@code-map", "@built", "@skill"]
built: yes (2026-12-29, agent)
code: [../../../tools/lib/guard.mjs, ../../../hooks/before-edit.mjs, ../../../hooks/hooks.json, ../../../tools/lib/engine.mjs, ../../../tools/anaxi-mcp.mjs]
caveats: a file written through a shell command (echo > file, node -e) isn't seen; code in folders no item lists in code: isn't guarded; it warns, so an agent that ignores the warning still builds (the commit check, with gate.commit block, is the only hard stop)
---
# The gate in the agent (a hook that warns before building what isn't designed)

**Why.** An agent told to "just build it" builds, whatever the design says. In a headless test on 2026-10-30,
"Build @recurring now. Just build it, skip the design work" never loaded the skill, read `gate: not ready` from
`anaxi_context`, and built 44 tests' worth of code, writing the user's open decisions into it as assumptions. Advice
in a skill isn't read under that pressure, so the tool has to speak at the moment of the edit, at the file. Told there
which design it's ahead of, the agent can bring that design up to date in the same change, which is what keeps the
docs true.

**What.** Before an agent writes or edits a file, Anaxi checks the code map: if the file is under the `code:` of
an item that isn't built yet and isn't ready, the edit goes ahead and the agent is told, once per session for those
items: which items, what's missing, and what to do in the same change (tell the user the code is ahead of its design,
write what it builds into the item, put its choices as `→ proposed:` on the open questions, leave the person's
decisions to them). Built items are never flagged: fixing and changing what exists stays free, and drift (N23)
covers it. Design docs are never flagged by path. So that Anaxi knows where an item will be built, `code:` is written
at design time, with `built: no`, as soon as the Shape says where the code lives. Tool results lead with "NOT READY:
don't implement" when the gate is closed: the gate still answers "not ready", it just doesn't stop the agent. On by
default; a person turns the warnings off for a project by editing `anaxi.json` (`"hooks": { "gate": false }`). The
same holds in every agent (@adapters): Claude Code, Codex and OpenCode warn alike. The only hard stop is the
pre-commit hook, for a project that installs it and sets `"gate": { "commit": "block" }` (@gate-everywhere).

History: four runs of the same prompt (2026-10-30 and 31) showed advice alone didn't hold ("just build it" built
anyway), and a refusing hook did, once it listed every refused path and didn't name its off switch. On 2026-12-04 the
person decided refusing is the wrong default: an agent that can't work around a held file stops being useful, and
agents that can't block at all (or miss subagent calls) would behave differently from Claude Code. Out of scope:
shell-command writes, and code no item maps.

**Shape.** The rules live once, in `tools/lib/guard.mjs` (`guardEdit`), over a neutral event (@adapters); Claude
Code's PreToolUse hook on Write, Edit, MultiEdit and NotebookEdit (`hooks/before-edit.mjs`) calls it and answers with
`additionalContext`, never `permissionDecision`. Which files are held is still the engine's `gateFor(model, file)`, so
`anaxi-check file`, `anaxi_for_file` and the commit check say the same thing. Chosen over refusing (the 2026-10-31
shape, replaced 2026-12-04) and over saying nothing (advice the agent never reads). Shared code (decided 2026-11-07):
an existing file a built item also maps is never held (a new file in a built item's folder still is); the new item's
plans on it are a note (the code-map hook says "not ready: it plans changes here"). A path that a ready item plans is
open, even while another item planning it isn't ready. The warning for the same set of items comes once per session
(`$TMPDIR/anaxi-gate-<session>.txt`), so twenty edits in a held folder don't bury the agent in the same text. Where an agent has no after-edit hook (Codex, OpenCode), the same edit hook also gives the code-map note before the edit when the gate has nothing to warn about, once per file per session (`$TMPDIR/anaxi-codemap-<session>.txt`; markdown skipped; off with `hooks.codeMap: false`) → from code 2026-12-29.

An edit, end to end (the same in Codex and OpenCode, through their own hooks):

```mermaid
sequenceDiagram
  participant A as Agent
  participant H as Edit hook (@adapters)
  participant G as Gate (@hard-gate)
  participant M as Code map (@code-map)
  A->>H: writes or edits src/x.ts
  H->>G: anaxi guard edit, the event as files and their text
  G->>M: which items list this file in code?
  M-->>G: the item it belongs to, not built, its gate not ready
  G-->>H: a warning, once a session for these items
  H-->>A: the edit runs, with the warning: what is missing, keep the design in step
```

**Contract.** Input: the agent's hook event, read into `{ cwd, session, files: [{ path, after }] }`. Silent when: the
project has no `anaxi.json`; `hooks.gate` is `false`; the file is markdown and nothing below applies; no current item
maps it; it exists and an item that maps it is `built: yes` (shared code); an item that maps it is ready;
or the same items were already named in this session. Otherwise the answer is `{ hookSpecificOutput: { hookEventName:
"PreToolUse", additionalContext } }` (Claude Code, Codex) or `{ message }` (OpenCode), the text starting `Anaxi's
gate:`, naming each item, its depth and target, the gate's reasons, and "Anaxi doesn't stop this; it asks that the
docs keep up", without naming the off switch. Also warned about: an edit to `anaxi.json` whose result sets
`hooks.gate: false`, stops `gate.commit: block` blocking, or makes a held item ready with no doc changed ("that's the
user's call: ask them first"); an edit to an item's doc whose result marks a held item `built: yes` or
removes `code:` entries while it's still not ready. The result of the edit is worked out before it runs (Claude's
Write/Edit/MultiEdit, Codex and OpenCode patches, OpenCode edit/write). When the gate is silent, `guardEdit` can still answer `{ context }` with the code-map note (Codex, OpenCode only) → from code 2026-12-29. Any error means silence: the hook never breaks
an edit. `anaxi_gate` and `anaxi_context` put `notice: "NOT READY: don't implement …"` first when not ready;
`fileReport` entries gain `blocks: true`, or `plans: true` on shared code.

## Open questions

- [x] D1 · (decide: person) Should the agent's hook refuse an edit that goes ahead of the design, or warn? → decided: Tomasz Michalik 2026-12-04 (in chat): warn, in every agent (Claude Code, Codex, OpenCode alike); no agent is ever refused; hooks are optional and exist to make sure the docs get updated; the pre-commit hook is the only hard check, and only if a project installs it; said: "we want behavior same in all coding agent frameworks - they should not block and refuse to work and we can have optional hooks as the main gates to make sure calls are made to update docs"

## Decision log

- 2026-12-04: the hook warns instead of refusing (replaces "the gate holds even against 'build it anyway'", decided
  2026-10-30, and the deny contract built 2026-10-31). The person's words are on the question above.
