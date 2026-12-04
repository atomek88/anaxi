---
anaxi: "@overseer"
depth: D1
risk: 2·2·1·1
about: [living-docs, agents, experimental]
uses: ["@core", "@upkeep", "@infer", "@decision-round", "@drift-both", "@reverify"]
focus: now
built: no
code: [../../../tools/anaxi-overseer.mjs, ../../../tools/lib/overseer.mjs]
---
# The overseer (experimental): docs kept up after every commit

**Why.** Upkeep (@upkeep) runs only when an agent session starts or stops, and only in Claude Code. A coding agent
that finishes a slice, ticks a plan or adds a folder leaves the docs behind until someone opens a session and the
agent gets round to it. The design should follow the code on its own, whichever agent wrote the code, while every
decision still reaches the person.

**What.** An opt-in, experimental way of running Anaxi: a separate process beside a project, never started by the
plugin and never the default. It watches git, not the agent. After each commit it runs upkeep's mechanical part with
no model (the index, chat answers, `plan close` when the last box is ticked, files no item covers); then, debounced,
it starts its own headless model session for the judgment part (re-verify a drifted item, draft proposals with
`infer`, draft items from new code as `/anaxi:adopt` does, write as-built notes). That session is separate from the
coding agent's: a different prompt (the bundle Anaxi already builds), the same or another model. It never ticks a why
or a what; decisions go on the round. What it changes lands as the person chose: a commit, a branch to merge, or a
list waiting for approval. Done when, on the example, a commit that ticks a plan's last task and adds an uncovered
file ends, with no session open, in the plan closed, the item marked built, and a drafted item on a branch.

## Open questions

- [x] D1 · (decide: person) How is it turned on? → decided: Tomasz Michalik 2026-12-03 (in chat): `"overseer": { "enabled": true }` in `anaxi.json`, marked experimental, plus starting it: `anaxi overseer` in a terminal, or `anaxi overseer --install` for a login service (launchd on macOS); the plugin never starts it, and `doctor` says when it's enabled but not running; said: "A. Two switches: the project allows it (overseer.enabled in anaxi.json), and a machine runs it (anaxi overseer, or --install)"
- [x] D1 · (decide: person) How do its changes land? → decided: Tomasz Michalik 2026-12-03 (in chat): `"apply": "approve"` by default: it commits to a branch `anaxi/upkeep` and the round shows "N changes waiting: merge or drop"; `"commit"` commits to the current branch only when the tree is clean and no session is mid-edit; `"auto"` = `commit` for the mechanical part, `approve` for anything a model wrote; said: "A. approve by default: it commits to an anaxi/upkeep branch"
- [x] D1 · (decide: person) Which model, and how is it called? → decided: Tomasz Michalik 2026-12-03 (in chat): a command in `anaxi.json`, `"overseer": { "agent": "claude -p" }` (or `codex exec`, `opencode run`, any command that reads a prompt and edits files), so it uses whatever the machine is logged into; one session per batch of commits, given the bundle and the skill, with a word budget; said: "A. A command set in anaxi.json (claude -p, codex exec, opencode run) … no API keys stored in Anaxi"
- [x] D2 · How does it avoid colliding with the coding agent? → decided: Tomasz Michalik 2026-12-03 (in chat): it works in its own git worktree from the latest commit, never the working tree; mechanical runs after each commit, model runs debounced (default 10 minutes with no new commit, or when a plan slice is done); if the branch no longer merges cleanly, it starts again from the new commit; said: "A. It works in its own git worktree from the latest commit … model runs wait for 10 minutes with no new commit, or for a finished slice"
- [x] D2 · What does it cost, and who sees it? → decided: Tomasz Michalik 2026-12-03 (in chat): a model run only on triggers (a done slice, a finished plan, a commit touching an item's `code:`, new uncovered code), a cap per day (`"maxRuns": 20`), and a log at `.git/anaxi-overseer.log` that `status` summarises in one line; said: "A. Model runs only on triggers … a daily cap of 20 runs, and a log that status sums up in one line"
