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

**What.** An opt-in, experimental way of running Anaxi: a pass of its own, started by a commit (a post-commit hook),
a watcher or CI, never by the plugin and never the default. It follows git, not the agent. After each commit it runs upkeep's mechanical part with
no model (the index, chat answers, `plan close` when the last box is ticked, files no item covers); then, debounced,
it starts its own headless model session for the judgment part (re-verify a drifted item, draft proposals with
`infer`, draft items from new code as `/anaxi:adopt` does, write as-built notes). That session is separate from the
coding agent's: a different prompt (the bundle Anaxi already builds), the same or another model. It records a why, a what
or an answer only from a person's quoted words; the rest go on the round as proposals. What it changes lands as the person chose: a commit, a branch to merge, or a
list waiting for approval. Done when, on the example, a commit that ticks a plan's last task and adds an uncovered
file ends, with no session open, in the plan closed, the item marked built, and a drafted item on a branch.

**Shape.** One pass, `anaxi overseer --once` (`tools/lib/overseer.mjs`), and three ways to start it, all optional
and all running the same pass (`tools/anaxi-overseer.mjs`):
- *post-commit hook* (the local default): `anaxi init` adds it beside the pre-commit hook. It never runs a model in
  the commit: it writes a stamp and, if no pass is running (a lock in `.git/anaxi-overseer/`), starts one detached that
  waits for the debounce. Any agent that commits starts it, and nothing has to stay running. It does nothing for
  commits on `anaxi/upkeep` or with `ANAXI_OVERSEER=1` set (the pass's own commits share the hooks).
- *watch*: `anaxi overseer` (or `--install` as a login service) for a machine that wants it always on.
- *CI*: `anaxi overseer --once --pr` after each push, opening or updating a pull request from `anaxi/upkeep`; the agent
  CLI's key is a CI secret. For a team, where no one machine should own it.
The coding agent's own session keeps what it has, at no extra cost: the commit warning names `verify @id --bundle`,
and the Stop hook (Claude Code) runs upkeep. The overseer is for what that session leaves behind.

A pass, from the latest commit, in its own worktree (`.git/anaxi-overseer/wt`):
1. *Mechanical, no model:* chat answers, `plan close` for a plan whose last box is ticked. The index isn't committed
   on the branch: the pre-commit hook regenerates it where the branch is merged, so it never conflicts.
2. *Find the work: only code the design was left behind by.* Who writes what is split: design work (a person's prompt,
   deepening, a plan) is the coding agent's, in its session, for the person; the overseer only follows code changes
   that left the design behind. So an item is a job only when all hold: it's built; its code changed since its
   baseline in commits that didn't also change its file or part files (the author already followed through) and
   don't carry `Anaxi: no-design-impact`; the change is over @drift-both's threshold or touches a `contract:` path;
   and the ledger hasn't seen it. A design-only change (N23: the code must follow) is never a job: the overseer
   doesn't write code. Plus `coverage --since` for new code no item covers. No job, no model run: a pass after a design
   or plan commit, or after a commit that updated its own design, is mechanical only. *Ledger:* each job's commit on
   `anaxi/upkeep` carries a trailer (`Anaxi-Overseer: @id holds|fact|behaviour <sha>`), so an item judged at `<sha>`
   is measured from there next time even before the branch is merged, locally and in CI alike; merging writes the
   item's own baseline.
3. *Cut it into jobs, by item, not by diff:* one job per item found (its `verify @id --bundle`, with `infer @id` folded in
   when it has open questions the new code may answer), a coverage folder for new code. A 200-file commit touching 6 items is 6 jobs. A file
   shared by many items (more than 3) counts for an item only through its `contract:`; otherwise it becomes one
   *shared job*: the file's diff and each item's title and contract heading, and triage names the items it changes,
   which then get their own jobs. One cheap call instead of one per item, and nothing silently dropped.
4. *Order and cap:* over the threshold first, then by how many items use the item; at most `maxJobs` a pass (6) and
   `maxRuns` a day (20), each bundle at most `words` (3,000); the rest wait, and `status` says how many.
5. *Two tiers:* `triage` (default: the `agent` command) gets every job of the pass in one run, each as a short bundle
   (the diff stat, the top hunks, the contract headings: about 600 words), and answers one line each: `holds`, `fact`,
   `behaviour`, or `unsure` (treated as `behaviour`). `holds` runs `verify --by agent` with no further run. Only `fact`
   and `behaviour` go to `agent`, one run per job, with the full bundle.
6. *What `agent` may write:* facts the code now shows (`→ from code <day>`); proposals on unchecked questions; and a
   why, a what or a person's answer only when a person already gave it somewhere it can quote (a commit message, a PR
   or review comment, a chat answer, the project's other docs), recorded as `→ decided: <person> <day> (<where>,
   recorded by the overseer): "<their words>"`. With no such source it proposes and the question goes on the round.
   Questions anyone may decide (D2 and deeper) it decides as any agent does.
7. *Land it:* `anaxi/upkeep`, one commit per job, naming its item, the tier and the source of any answer it recorded;
   those commits always wait for approval, even with `"apply": "auto"`. The round shows "N changes waiting". Every run
   is logged (`.git/anaxi-overseer.log`: item, tier, words in and out, result).

Chosen over one model session per commit (a large commit would be one unbounded diff, and the model would choose
what to look at), over running only inside the coding agent's session (it slows the work, depends on the agent
following an instruction, and only Claude Code has the hooks), and over a daemon as the only local way (it has to be
kept running). The risky part is trust: a model writing design text. That is why it writes a why, a what or an
answer only from a person's own quoted words, and why its changes wait on a branch.

## Open questions

- [x] D1 · (decide: person) How is it turned on? → decided: Tomasz Michalik 2026-12-03 (in chat): `"overseer": { "enabled": true }` in `anaxi.json`, marked experimental, plus starting it: `anaxi overseer` in a terminal, or `anaxi overseer --install` for a login service (launchd on macOS); the plugin never starts it, and `doctor` says when it's enabled but not running; said: "A. Two switches: the project allows it (overseer.enabled in anaxi.json), and a machine runs it (anaxi overseer, or --install)"
- [x] D1 · (decide: person) How do its changes land? → decided: Tomasz Michalik 2026-12-03 (in chat): `"apply": "approve"` by default: it commits to a branch `anaxi/upkeep` and the round shows "N changes waiting: merge or drop"; `"commit"` commits to the current branch only when the tree is clean and no session is mid-edit; `"auto"` = `commit` for the mechanical part, `approve` for anything a model wrote; said: "A. approve by default: it commits to an anaxi/upkeep branch"
- [x] D1 · (decide: person) Which model, and how is it called? → decided: Tomasz Michalik 2026-12-03 (in chat): a command in `anaxi.json`, `"overseer": { "agent": "claude -p" }` (or `codex exec`, `opencode run`, any command that reads a prompt and edits files), so it uses whatever the machine is logged into; one session per batch of commits, given the bundle and the skill, with a word budget; said: "A. A command set in anaxi.json (claude -p, codex exec, opencode run) … no API keys stored in Anaxi"
- [x] D2 · How does it avoid colliding with the coding agent? → decided: Tomasz Michalik 2026-12-03 (in chat): it works in its own git worktree from the latest commit, never the working tree; mechanical runs after each commit, model runs debounced (default 10 minutes with no new commit, or when a plan slice is done); if the branch no longer merges cleanly, it starts again from the new commit; said: "A. It works in its own git worktree from the latest commit … model runs wait for 10 minutes with no new commit, or for a finished slice"
- [x] D2 · What does it cost, and who sees it? → decided: Tomasz Michalik 2026-12-03 (in chat): a model run only on triggers (a done slice, a finished plan, a commit touching an item's `code:`, new uncovered code), a cap per day (`"maxRuns": 20`), and a log at `.git/anaxi-overseer.log` that `status` summarises in one line; said: "A. Model runs only on triggers … a daily cap of 20 runs, and a log that status sums up in one line"
- [x] D2 · (decide: person) Where does it run? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): every way, one pass: a post-commit hook that starts it detached (the local default), `anaxi overseer` as a watcher, and `--once --pr` in CI; the coding agent's own session keeps the commit warning and upkeep; said: "can we have it as a sidecar, hook or instruction to review a commit and update the anaxi docs based on it if needed? OR does it need to be in CI to be easier? We could build both paths"
- [x] D2 · (decide: person) Two tiers of model? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): yes, `"triage": "claude -p --model haiku", "agent": "claude -p --model sonnet"`; `triage` defaults to `agent`; said: "Yes to 2"
- [x] D2 · (decide: person) How much per pass? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): 6 jobs a pass, 20 model runs a day, 3,000 words a job; said: "3. Limits per pass: 6 jobs, 20 runs a day, 3,000 words a job?" (accepted with 2)
- [x] D2 · (decide: person) May it write a why, a what or an answer? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): yes, when a person's answer is known and it can quote it; it doesn't decide those itself; said: "It should be able to write these … if the decision fact/answer is known, but it may not always decide itself"
- [x] D2 · (decide: person) Do `holds` verdicts wait for approval? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): no; a holds only rewrites the checked date, so it commits to the followed branch when that's checked out and the item's files are clean (else it waits, and `merge --holds` takes it; in CI it goes in the pull request); facts, proposals and recorded answers always wait; chose "No, commit directly"
- [x] D2 · (decide: person) Which branch does it follow? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): the default branch only; `follow` changes it; chose "Default branch only"
- [x] D2 · (decide: person) Hand a found job to the coding agent first? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): no wait; a job runs in the pass that finds it, and the brief still names items whose design is behind; chose "Run straight away"
- [x] D2 · (decide: person) May doctor suggest turning it on? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): yes, one info line in doctor when in-step is below 70%, never in the brief; chose "Yes, one info line"
- [x] D2 · (decide: person) What makes it easy to adopt? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): a dry run with replay, review one item at a time (the code change beside the design change; merge, drop), setup in one step with a way in, doctor checks that don't interrupt, the status line, its cost in `anaxi cost`, learning from drops; said: "yes to 1. A dry run … make sure it is well designed for us", "Review one change at a time … this would map the code/project diffs", "Yes to 3. Set up in one step … This needs a hook or way in", "4. Doctor checks … to work well and not interrupt the user. Yes design for having all these implmeented as well"
- [x] D2 · How is a large commit handled? → decided: Claude (agent) 2026-12-29: by item, not by diff: one bounded job per drifted item (its `verify --bundle`), shared code counted only through `contract:` or once as a note; see Shape
- [x] D2 · How does a pass not redo items still waiting on the branch? → decided: Claude (agent) 2026-12-29: a trailer per job commit on `anaxi/upkeep` is the ledger; it works in CI, where `.git` state doesn't survive
- [x] D2 · How is the shared-code note handled? → decided: Claude (agent) 2026-12-29: one shared job, triage names the affected items, and only those get jobs
- [x] D2 · (decide: person) Who follows what? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): design work in a session (prompts, deepening, plans) is the coding agent's, written for the person; the overseer only follows code changes that left the design behind, so a commit that changed an item's design with its code, a design-only commit, or drift under the threshold costs no model run; said: "if user prompts and docs are updated during design and creates plan, then primary model is responsible and writes for the user. If changes are written and updated due to code changes, then this should be the efficient follow through"
- [x] D2 · Triage cost? → decided: Claude (agent) 2026-12-29: one triage run per pass over short bundles (about 600 words each); `unsure` escalates

## Decision log

- 2026-12-29 (in chat, Tomasz Michalik): designed to D2 now that @drift-both is built; it asked how it would work,
  "how /which model and how it could track large changes/commits". Said: "finish @drift-both and design overseer".
