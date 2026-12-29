---
anaxi: "@overseer"
depth: D2
risk: 2·2·1·1
about: [living-docs, agents, experimental]
uses: ["@core", "@upkeep", "@infer", "@decision-round", "@drift-both"]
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

**Shape.** One command, `anaxi overseer` (`tools/anaxi-overseer.mjs`, the loop and the service install) over
`tools/lib/overseer.mjs` (one pass). A pass, from the latest commit, in its own worktree (`.git/anaxi-overseer/`):
1. *Mechanical, no model:* `upkeep --write` (index, chat answers), `plan close` for a plan whose last box is ticked.
   Committed on the branch at once.
2. *Find the work:* @drift-both's measure on every built item (`drift`, whether or not the project turned it on),
   plus `coverage --since` for new uncovered code. Commits that carry `Anaxi: no-design-impact` are already left out.
3. *Cut it into jobs, one per item:* each job is that item's `verify @id --bundle` (its code diff, design diff and the
   contracts, bounded at 3,000 words), or `infer @id` for an item with open questions, or a coverage folder for new
   code. A large change is many small jobs, never one large diff: a 200-file commit that touches 6 items is 6 jobs, and
   a file shared by many items only counts for the items whose `contract:` names it, or once as a shared-code note.
4. *Order and cap:* jobs over the threshold first, then by how many items use the item (a contract others build on
   matters most), at most `maxJobs` a pass (default 6) and `maxRuns` a day (20); the rest wait for the next pass and
   `status` says how many.
5. *Two tiers of model:* `triage` (default: the same command as `agent`) reads each bundle and answers in one line,
   `holds`, `fact` or `behaviour`; `holds` runs `verify --by agent`, and only `fact` and `behaviour` go to `agent`,
   which edits the design (`→ from code <day>` for facts) or writes proposals. A cheap model can triage and a stronger
   one write, or one command can do both.
6. *Land it:* the branch `anaxi/upkeep`, one commit per job, each naming its item and why; the round shows "N changes
   waiting". Every model run is logged (`.git/anaxi-overseer.log`: the item, the tier, words in and out, the result).

Chosen over one model session per commit (a large commit would be one unbounded diff, and the model would choose what
to look at) and over running inside the coding agent's session (it slows the work, and only Claude Code has the
hooks). The risky part is trust: a model writing design text. That is why it writes only facts and proposals, never a
why, a what or an answer, and why its changes wait on a branch by default.

## Open questions

- [x] D1 · (decide: person) How is it turned on? → decided: Tomasz Michalik 2026-12-03 (in chat): `"overseer": { "enabled": true }` in `anaxi.json`, marked experimental, plus starting it: `anaxi overseer` in a terminal, or `anaxi overseer --install` for a login service (launchd on macOS); the plugin never starts it, and `doctor` says when it's enabled but not running; said: "A. Two switches: the project allows it (overseer.enabled in anaxi.json), and a machine runs it (anaxi overseer, or --install)"
- [x] D1 · (decide: person) How do its changes land? → decided: Tomasz Michalik 2026-12-03 (in chat): `"apply": "approve"` by default: it commits to a branch `anaxi/upkeep` and the round shows "N changes waiting: merge or drop"; `"commit"` commits to the current branch only when the tree is clean and no session is mid-edit; `"auto"` = `commit` for the mechanical part, `approve` for anything a model wrote; said: "A. approve by default: it commits to an anaxi/upkeep branch"
- [x] D1 · (decide: person) Which model, and how is it called? → decided: Tomasz Michalik 2026-12-03 (in chat): a command in `anaxi.json`, `"overseer": { "agent": "claude -p" }` (or `codex exec`, `opencode run`, any command that reads a prompt and edits files), so it uses whatever the machine is logged into; one session per batch of commits, given the bundle and the skill, with a word budget; said: "A. A command set in anaxi.json (claude -p, codex exec, opencode run) … no API keys stored in Anaxi"
- [x] D2 · How does it avoid colliding with the coding agent? → decided: Tomasz Michalik 2026-12-03 (in chat): it works in its own git worktree from the latest commit, never the working tree; mechanical runs after each commit, model runs debounced (default 10 minutes with no new commit, or when a plan slice is done); if the branch no longer merges cleanly, it starts again from the new commit; said: "A. It works in its own git worktree from the latest commit … model runs wait for 10 minutes with no new commit, or for a finished slice"
- [x] D2 · What does it cost, and who sees it? → decided: Tomasz Michalik 2026-12-03 (in chat): a model run only on triggers (a done slice, a finished plan, a commit touching an item's `code:`, new uncovered code), a cap per day (`"maxRuns": 20`), and a log at `.git/anaxi-overseer.log` that `status` summarises in one line; said: "A. Model runs only on triggers … a daily cap of 20 runs, and a log that status sums up in one line"
- [ ] D2 · (decide: person) Where does it run: a process on one machine (decided 2026-12-03), and also as a CI job after each push? → proposed: both, the same pass: `anaxi overseer --once` in CI (GitHub Actions, with the agent CLI and its key as a secret) opens or updates a pull request from `anaxi/upkeep`; locally `anaxi overseer` keeps doing it on the machine. CI is the easier start for a team, since nobody keeps a process running
- [ ] D2 · (decide: person) Two tiers of model, a cheap one to sort and a stronger one to write? → proposed: yes, `"overseer": { "triage": "claude -p --model haiku", "agent": "claude -p --model sonnet" }`; `triage` defaults to `agent`, so one command is enough
- [ ] D2 · (decide: person) How much per pass? → proposed: at most 6 jobs a pass and 20 model runs a day, each job one bundle of at most 3,000 words; the rest wait, and `status` says how many
- [x] D2 · How is a large commit handled? → decided: Claude (agent) 2026-12-29: by item, not by diff: one bounded job per drifted item (its `verify --bundle`), shared code counted only through `contract:` or once as a note; see Shape
- [x] D2 · What may the model write? → decided: Claude (agent) 2026-12-29: facts the code now shows, marked `→ from code <day>`, `verify --by agent` when the design holds, and proposals on unchecked questions; never a why, a what or an answer (as @drift-both and @decided already say)

## Decision log

- 2026-12-29 (in chat, Tomasz Michalik): designed to D2 now that @drift-both is built; it asked how it would work,
  "how /which model and how it could track large changes/commits". Said: "finish @drift-both and design overseer".
