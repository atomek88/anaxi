# Anaxi changelog

How the method changes, and why. One line per change to the ladder, the question bank, nudges or profiles.
Newest first. Format: `date · area · change · why`. Each release opens with **For your project**: what a project
using Anaxi does after upgrading (`do:`), marks that now mean something else (`old:`, with the nudge that finds them)
and what it may take up (`optional:`). `anaxi upgrade` reads those lists.

## 0.20.2 · 2026-12-30

The overseer, from a second round of agent users' feedback: a README changed with the code no longer hides that
change, the daily cap holds in the evening, and the key filter no longer trips on words like `task-agent-…`. Nothing
to do after upgrading.

### Changes

- 2026-12-30 · tools · a README the page links to (a whole-file part), changed in the same commit as the code, no longer counts as the design following the code, for the overseer and the commit warning; only the page itself or an anchored part's section does · from agent users: a worker's new kernel was hidden this way
- 2026-12-30 · tools · the overseer's daily cap counts runs by local day (the log is UTC), and per-job triage lines aren't runs · from agent users: from 6 pm to midnight it counted none
- 2026-12-30 · tools · the key filter matches `sk-`, `AKIA` and the like only at the start of a word · it rejected a link with `task-agent-…`

## 0.20.1 · 2026-12-29

The overseer made safe to leave on, from agent users' feedback: its commits go through the project's own hooks and a
made-up key is never written, it edits only Anaxi's item pages unless told otherwise, nothing lands on your branch
without review, and its post-commit hook runs wherever the project's hook exits.

### For your project
- do: if you turned the overseer on, run `anaxi overseer --setup` again: it moves its post-commit block to the top of the hook (an older one after an `exit 0` never ran), and says what it may edit
- old: holds no longer land on your branch by themselves; `anaxi overseer review` and `merge --holds` take them, or set `"apply": "auto"`
- optional: `"overseer": { "edit": "all" }` lets it edit the project's own docs that items point at; by default only Anaxi's item pages

### Changes

- 2026-12-29 · tools · the overseer's commits and merges go through the project's own hooks (never `--no-verify`), and it rejects anything that looks like a key before committing · from agent users: a made-up key it wrote reached `main`, where the same in a person's commit was stopped
- 2026-12-29 · tools · `overseer.edit`: `"items"` (default) edits only the item's own page, the docs it points at are read; `"all"` as before · it edited a project's own docs
- 2026-12-29 · tools · holds wait for review like any job (`"apply": "auto"` lands them); a merge of several jobs is one commit · each holds was a commit to `main` and a test round
- 2026-12-29 · tools · setup puts the post-commit block right after the shebang, in a subshell, and moves an old one; doctor warns about a block after an `exit` · in hydra it sat after `exit 0` and never ran

## 0.20.0 · 2026-12-29

The overseer, experimental but usable: run on Anaxi's own repo and on a second project, with what those runs found
fixed. Jobs follow only the item that names a file, bundles keep to their budget, the agent may bring the shape and
contracts up to the code (the why and the what stay a person's), and `anaxi overseer prompt @id` does a job by hand
with the person when the overseer is off or fails.

### For your project
- optional: if you turned the overseer on in 0.19, nothing to do; `anaxi overseer --dry` shows the jobs it would run now
- optional: an item that covers a folder in `code:` no longer counts files another built item names; narrow broad `code:` folders to what the item's Shape names if it still picks up others' work
- old: `built: partly` still reads as built, and `verify` now writes its day; split such items when you can (N40)

### Changes

- 2026-12-29 · tools · the overseer on Anaxi's own repo: a file covered only through a folder doesn't count for an item when another item names it; bundles keep to their budget (a big item as its outline and path); edits below the why and the what (D2 and deeper) are allowed without a marker; `anaxi overseer prompt @id` and `/anaxi:overseer here @id` for doing a job by hand; no index lock taken beside a commit · @engine was first in line for work on other items, its bundle was 7,200 words, and a commit could fail while a pass read the repo
- 2026-12-29 · tools · overseer, from its first run on another project: a holds on an item whose `built:` mark can't take a day (an old `partly`) makes no empty commit, and merging a job that changes nothing makes none either; the verdict says what the agent wrote, `fact` or `behaviour` (a proposal) · an empty job couldn't be merged while anything else in the tree was uncommitted
- 2026-12-29 · tools · `verify` on an item still marked `built: partly` writes the day and keeps the word (N40 still says to split it), and drift reads its baseline from that line · a project with 21 such items couldn't record a single check, so the overseer redid them every pass
- 2026-12-29 · design · @engine's `code:` narrowed to the files its Shape names

## 0.19.0 · 2026-12-29

Keeping the design up with the code: drift measured both ways, one bounded read to check a built item, and the
overseer (experimental, off by default), which follows code the coding agent left behind with the project's own
model, its changes waiting for review one item at a time.

### For your project
- optional: `anaxi overseer --dry --replay 50` shows what keeping the design up after each commit would have done here, with no model; `anaxi overseer --setup` turns it on (experimental)
- optional: `"drift": true` in `anaxi.json` makes status, the reader and MCP measure each built item's code since it was checked, and raise N26 past `nudges.drift` (5 commits or 200 lines); `anaxi drift` shows it without turning it on
- optional: `contract: [paths]` on an item, a part of its `code:` where any change counts as over the threshold

### Changes

- 2026-12-29 · tools · overseer coverage jobs (@overseer, now built, experimental): new code no item covers gets an item drafted from it, `source: code`, the why and the non-goals as proposed questions, or its files added to the nearby item they belong to · the overseer's Done when: a commit that ticks a plan's last task and adds new code ends, with no session open, in the plan closed, the item built and a drafted item on a branch
- 2026-12-29 · tools · the overseer's first real pass (claude -p on a copy of the example) moved its worktree out of `.git`, where Claude Code won't write, and made "said it edited, nothing changed" a rejection · without it the agent's edits silently vanished and the job read as holds
- 2026-12-29 · tools · `/anaxi:overseer` and MCP `anaxi_overseer` (@overseer, step 5 of 5): the dry run, review, merge and drop from a session, merge and drop only on the person's word; `anaxi init` names it; the brief and MCP instructions name `anaxi_verify` · an agent couldn't find the check for a built item whose code moved
- 2026-12-29 · tools · `anaxi overseer --setup` (@overseer, step 4 of 5): one step turns it on, picks the model CLI, adds a post-commit hook that starts a pass in the background after 10 quiet minutes, and optionally a GitHub workflow that opens a pull request; `anaxi overseer` watches, `--install` at login; doctor, status and the session brief say when it's set up wrong or a pass failed, once, and never during a commit · it shouldn't fail quietly or interrupt anyone
- 2026-12-29 · tools · `anaxi overseer review [@id]`, `merge`, `drop` (@overseer, step 3 of 5): one line per waiting change with the code that moved it; one change shows the code beside the design; merge onto the current branch with the person's words, drop so it isn't redone; holds land by themselves on the followed branch · reviewing the overseer should cost less than doing its work
- 2026-12-29 · tools · `anaxi overseer --once` (@overseer, experimental, step 2 of 5): one pass in its own worktree; one triage run for every job, one agent run per job it sends on, the agent's edit checked mechanically (its item's files only, facts marked, proposals unchecked, a person's answer only with words found in the repo), one commit per job on `anaxi/upkeep`, a verdict per job in `refs/anaxi/overseer`, every run logged · the model command is the project's (`overseer.agent`, `overseer.triage`)
- 2026-12-29 · tools · `anaxi overseer --dry [--replay N]` (@overseer, experimental, step 1 of 5): with no model and writing nothing, the jobs a pass would cut now, their sizes in words, and every built item it skips with the reason; `--replay` totals what it would have done over the last N commits · see the value and the cost before turning it on
- 2026-12-29 · tools · `verify @id --bundle` gives the item in full and each item it uses as one line per section (`--uses full` for everything); `drift --json` has `code.byCommit` and `design.shas` · on Anaxi's own repo bundles reached 35,000 words, past the 3,000 budget
- 2026-12-29 · design · @overseer to D4: runs from a post-commit hook, a watcher or CI; follows only code that left its design behind; a ledger ref; dry run, review, setup, doctor · decided in chat
- 2026-12-29 · tools · two-way drift (@drift-both): `anaxi drift [@id] [--fail]` gives, per built item, what moved in its code and design since it was checked (the commit that last changed its `built:` line), leaving out commits with `Anaxi: no-design-impact`; `anaxi verify @id [--by agent]` writes the day; `verify @id --bundle` (and `anaxi_verify`) is one bounded read of both diffs and the contracts; with `"drift": true`, N26 and `Δ12c↯` in status · a built item could take 40 commits of code and still show ✓
- 2026-12-29 · design · @overseer at D2: one pass per commit in its own worktree, the mechanical part first, then one bounded job per drifted item (never one diff per commit), capped and ordered, a cheap model to sort and a stronger one to write, its changes on a branch; three choices wait on the person · it was a sketch
- 2026-12-29 · format · `built: yes (2026-12-29, agent)` says an agent checked it; `contract:` names the paths of `code:` where any change matters

## 0.18.1 · 2026-12-29

Keeping the design in step: the commit says when a built item's code changed without its design, every agent hears
which items a file belongs to, and the docs say plainly what Anaxi does by itself.

### For your project
- do: nothing; the new commit warning runs in the pre-commit hook you have. When it names an item whose design still holds, add `Anaxi: no-design-impact @id` to the commit message
- optional: `"gate": { "design": "off" }` turns the commit warning off

### Changes

- 2026-12-29 · hook · the pre-commit hook says, one line per item, when staged code belongs to a built item whose design isn't staged, with the trailer to add if the design still holds (`Anaxi: no-design-impact @id`) or the doc to update; shared code (in more than three built items) is one line per file; on by default, never blocks (`gate.design: "off"`) · a commit that changed what a built item does, with no doc edit, passed silently
- 2026-12-29 · agents · Codex and OpenCode hear, before their first edit of a code file in a session, which items it belongs to and to keep their design in step, as Claude Code does after its edit · only Claude Code got the reminder
- 2026-12-29 · docs · what Anaxi does by itself and what it leaves to the agent, said plainly in QUICKSTART, README, the AGENTS.md section and the session brief · users expected Anaxi to update the docs itself
- 2026-12-28 · tools · other docs leave out a copy of Anaxi (init's `tools/anaxi/`, or any folder holding `tools/anaxi-check.mjs`) · in a project set up by `anaxi init`, Anaxi's own manuals filled the tour's list and pushed out the project's docs

## 0.18 · 2026-12-27

The docs a project already has, and what keeping docs up costs. `where`, `outline` and the tour also read the
project's own README, guides and ADRs, marked as not part of the design; N44 finds a contract written twice; `anaxi
cost` measures each change; and moving design files no longer reads as drift.

### For your project
- optional: lay your design folder out however suits it, e.g. one folder per topic; moving files no longer shows items as drifting
- optional: `"other": false` in `anaxi.json` keeps `where`, `outline` and the tour to the design; `"other": { "ignore": ["vendor/**"] }` leaves some docs out
- optional: N44 (info) points at contracts written twice in the design; keep each in its reference doc and link it as a part

### Changes

- 2026-12-27 · engine · moving a design file isn't a design change: a pure rename (git's R100), staged or committed, raises no drift, and a file's history follows it across the move · laying Anaxi's design out by topic made 32 built items read as drifting
- 2026-12-27 · docs · QUICKSTART: a project with its own docs keeps them and adopts Anaxi in steps (alongside, mark in place, map the code, link don't copy) · the question every team with existing docs asks first
- 2026-12-27 · design · topics with one item folded in (@built into progress, @time-machine into living-docs, @project-kinds into visibility, @cross-repo into portability), the old topic kept as a second tag; @adapters uses @decided, whose rules its guard enforces · ten groups, each a part of the system
- 2026-12-27 · design · Anaxi's own design is laid out one folder per topic (the item's first `about:`, the tour's groups) instead of by the release that designed it; `archive/` holds @reverify · the folders mapped our history, not the system
- 2026-12-27 · tools · the project's other docs (@other-docs): `where` lists the markdown outside the design that holds a text, `outline FILE` outlines one, the tour lists them; always marked "not part of the design: Anaxi reads it to point you there, and doesn't keep it up to date" · a project's README, guides and ADRs explain the system too, and Anaxi never pointed there
- 2026-12-27 · nudges · N44 (info, @one-place): an item's contract (D3+) says again what a reference doc the design owns says, paragraph against paragraph; keep it once and link it. Never compares the other docs. All thirteen on this repo fixed: the exact nudge messages moved to NUDGES.md, command details to SPEC, the agent's instructions to the skill, and the items link them · `anaxi upgrade` went into six places, three saying the same thing
- 2026-12-27 · tools · `anaxi cost [--last N]` (@change-cost): per change, files and lines in the design, other docs and code, how many code changes also changed the design, newer half against older; a line in the tour (`## Keeping it up`) · nothing measured whether Anaxi saves upkeep or adds it

## 0.17 · 2026-12-18

Getting to know a project, and keeping one up to date. A tour and a session brief that orient a new engineer or
agent; `why`, `where` and `anaxi_batch` answer in one call what took a pass through the docs; the System page reads
at topic level; and `anaxi upgrade` walks a project through what each release asks of it.

### For your project
- do: `anaxi upgrade` lists, from now on, what each release since the project's pin asks of it; `anaxi upgrade --done` then writes the new pin
- old: an `anaxi.json` above the git repo's root no longer applies to the repo: move it into the repo, or into its design folder
- old: @-references to a superseded item point at its successor (N18)

### Changes

- 2026-12-18 · tools · `anaxi upgrade [--from X.Y] [--done]` (@upgrade): for each release since the project's pin, what to do, the old marks with where they are in the project, what's optional, then doctor's setup lines; `--done` writes the new pin. N43 (info) when the project is pinned to an older Anaxi, at the head of status and the brief. Each release here opens with a For your project list (0.14 to 0.16 written back) · old docs kept working, so nothing ever moved a project off old marks, and the changelog spoke to Anaxi's makers, not its users
- 2026-12-18 · design · @reverify is superseded by @drift-both: its bounded bundle for whoever checks drift is `verify @id --bundle`; @hub and @overseer use @drift-both · re-verify was a second name for verify (called code smell 2026-12-03)
- 2026-12-18 · tools · `anaxi.json` is looked for no higher than the git repo's root (outside a repo, below the home folder) · a stray anaxi.json in a parent folder made every repo under it an Anaxi project
- 2026-12-18 · setup · `setup-machine.sh` never fetches or pulls a repo without `anaxi.json`, `--pull` included; such repos are counted in one line that says `anaxi init` makes one an Anaxi project · `--pull` pulled any clean repo that was behind
- 2026-12-16 · reader · the System page opens at topic level past 12 items: one box per topic, a line only where one topic uses another 3 times or more (pointing at a topic shows all its links), weighted and counted; a walk-through step opens the topics it lights · 48 items and 137 lines drew as one graph nobody reads
- 2026-12-16 · design · three walk-throughs of Anaxi itself: an agent's edit through the gate (@hard-gate), a commit through the pre-commit hook (@gate-everywhere), a session's start through the brief (@onboard) · one walk-through (@engine) explained little of how Anaxi runs
- 2026-12-16 · tools · `decisions --who` lists only the answers to check (agent-ticked, agent-recorded, unrecorded), one line each after a count; `--all` or `@id` for every answer · it printed 139 answers on 278 lines for 29 that needed a look
- 2026-12-16 · tools · `anaxi why @id` (`anaxi_why`): why an item is the way it is in one call: its why, each answered question with who, when and their words, its decision log, what it replaces, `later:` · "why" questions took a pass through every decision in the project
- 2026-12-16 · tools · `plan --open` says under each slice what its open tasks hold back: a built item's only hold closing the plan · a built item with an open task read as unfinished
- 2026-12-16 · tools · `context --uses outline` gives each part of a used item one line and leaves out its questions (@hard-gate: 74 lines to 58) · a part that is a whole reference doc outweighed the item
- 2026-12-16 · design · @method is built (`code:` METHOD.md) · it was listed as not built though its contract is its text, which ships
- 2026-12-16 · tools · `anaxi where` matches through quotes escaped in the code (`doesn\'t`) · the third onboarding check found 0 hits for a phrase the design quotes
- 2026-12-16 · tools · `anaxi where "TEXT"` (`anaxi_where`): the code files holding a text, grouped by file, with their items (the one whose design quotes it first) and the design sections that quote it · agents guessed which file holds the gate's warning
- 2026-12-16 · mcp · `anaxi_batch`: up to 10 read-only tool calls in one, the docs read once, compact JSON · an agent that knows what it needs no longer pays a round trip per question
- 2026-12-15 · tools · the tour says "nothing drifting" when nothing does; progress counts are named (`▤ slices 1/1 done, 1 verified · tasks 17/18`, `37 of 39 tasks`); `uses` gives a count and drops "focus now"; `context --uses outline` outlines only direct uses and names the rest (@hard-gate: 200 lines to 74) · from the second onboarding check
- 2026-12-15 · tools · `anaxi plan --open` (or `plan NAME`) lists every unticked task and gate with `file:line` · agents had to open the plan file to find what was left
- 2026-12-15 · tools · `anaxi context @id --uses outline` (`anaxi_context` `uses: "outline"`) gives what an item uses as outlines, not whole text (1,862 lines to 384 for @onboard); the default stays whole, for building · getting to know an item pulled in every contract it uses
- 2026-12-15 · nudges · "enough" (N04) is no longer a nudge: `anaxi nudges` and `anaxi_nudges` list only what asks for action (261 lines to 34 on this repo); enough is the item's status, and `nudges @id` says so in one line (`anaxi_nudges` with an id returns `status`) · 45 of 51 nudges were "enough, stop", burying the 6 that needed doing
- 2026-12-14 · tools · `anaxi tour` (`anaxi_tour`, Start here in the reader): the project for someone new to it, in reading order, from the design alone (@onboard) · newcomers and new agents read docs one by one, or the code
- 2026-12-14 · hooks · the session brief orients first (what the project is, its parts, the code, what not to rely on), then lists only the items that aren't built · 46 rows of depths told a new agent nothing about the system
- 2026-12-14 · nudges · N41 (nothing shows how the parts work together) and N42 (nothing says how to run the project), both info · the two gaps a tour can't fill from the design
- 2026-12-14 · tools · `anaxi uses @id` says who uses it directly, before the tree; `anaxi --help` gives the main commands a line each · newcomers misread the tree and missed commands hidden behind "…"
- 2026-12-15 · format · `built: partly` is gone: the parser reads an old one as `yes` (and N40 says to split the item); nothing else in the code, legends, reader or docs knows it. Such an item's stage is now built, not building · built is yes or no, decided 2026-11-30
- 2026-12-15 · mcp · the server's instructions send a new agent to `anaxi_tour` first · the tour existed but agents were never told to start there

## 0.16 · 2026-12-04

Any agent, any machine. Anaxi installs on its own (`npm i -g anaxi`), works the same in Claude Code, Codex and
OpenCode, and sets a machine up with one line. The gate warns and never refuses an agent; the pre-commit hook is the
only hard stop, where a project asks for it.

### For your project
- do: update the plugin as usual (`/plugin marketplace update anaxi`); on a machine with Codex or OpenCode, `npm i -g anaxi`, then `anaxi init --agent codex,opencode` in the project, and commit what it writes
- old: `built: partly` → split the item: the built part one item with `built: yes`, the rest another with `built: no` and what it waits on (N40)
- optional: `"gate": { "commit": "block" }` in `anaxi.json` makes the pre-commit hook the one hard stop; the agent's gate only warns now
- optional: `tools/setup-machine.sh` sets up another machine and checks the projects on it

### Changes

- 2026-12-04 · gate · the agent's hook warns and never refuses, in every agent (@hard-gate): an edit that goes ahead of the design runs, and the agent is told, once per session for those items, what's missing and to bring the design up to date in the same change; the same for a person's decisions and for `anaxi decide` · an agent that can't work around a held file stops being useful, and agents that can't block would behave differently. A hard stop stays available at commit (`gate.commit: block`)
- 2026-12-04 · agents · Codex and OpenCode (@adapters): `anaxi init --agent codex|opencode|claude` writes each agent's hooks, MCP server, skill (`.agents/skills/anaxi`) and an `AGENTS.md` section, merging into existing files; `anaxi guard edit|bash|brief --agent …` is the one set of rules every agent's hook calls (Claude Code's hooks too); `doctor` has a line per agent; the pre-commit hook also finds the npm package · the same project was kept up in one agent and drifted in another
- 2026-12-04 · machine · `tools/setup-machine.sh [FOLDER…] [--pull] [--dev] [--dry-run]` (@setup-machine): installs the npm package and the Claude Code plugin, runs `doctor` on every git repo up to 3 levels down, and with `--pull` fast-forwards repos with no local changes; idempotent, and the same piped from `curl` or run from a clone · "Every machine" was five manual steps per computer
- 2026-12-04 · gate · `anaxi decide` is recognised in both spellings, and not in quoted text or a heredoc
- 2026-12-04 · checker · `anaxi roots` reads the whole repo when `anaxi.json` is in a design folder, and writes roots relative to it · it found no code there, so it never suggested roots
- 2026-12-03 · core · the `anaxi` command and npm package (@core): `anaxi <command>` is `anaxi-check <command>` (kept as an alias until 2027-12), plus `watch`, `mcp`, `init`, `guard`, `--version`, `--home`; one version in `package.json` and `plugin.json` (`release.sh` sets both, `--push` also publishes to npm); `doctor` sees a global npm install · Anaxi without Claude Code
- 2026-12-02 · format · `built:` is `no` or `yes`; `partly` is read in older docs and raises **N40** (warn): split the item, the built part `yes`, the rest `no` · `partly` never said which part, and hid an unbuilt half (@reverify) behind a built one
- 2026-12-02 · stages · "building" comes from an active plan with a ticked task, not from `partly` · as @build-state decided
- 2026-12-02 · design · @upkeep split from @reverify; @overseer (experimental, off by default) designed at D1 and moved to 0.17: it needs @reverify at D3

## 0.15 · 2026-12-02

Fewer questions, decisions where they matter. Most answers are already in the code, the stack or the chat; the agent
drafts them, and the person answers once.

### For your project
- optional: `"project": ["@stack"]` in `anaxi.json` names the items every item's decisions inherit from
- optional: `/anaxi:adopt` maps code that no item covers yet (`anaxi-check coverage` lists it)

### Changes

- plugin · `anaxi-check infer @id` (@infer): an item's open questions, the project's decisions and the evidence (its
  code, tests, README) in one bundle; the skill drafts a proposal on every question and shows the person one scenario
  · Anaxi asked question by question, from a blank line, things the project already said
- checker · `anaxi-check round` (@decision-round): every proposal on one numbered sheet, the project's choices
  first, then stack, scope, experience; `heard --round "all,-3" --said "…" --record` records the person's one reply,
  with their words, even after the docs moved · twenty decisions took twenty replies
- settings · `"project"` (default `["@stack"]`): the decision items every item inherits from (`per @stack: …`)
- checker · `anaxi-check upkeep [--write]` (@upkeep, split from @reverify): regenerates a stale index and records chat answers, lists the
  routine work the agent does without asking and what waits on the person; the session-start hook and the opt-in
  Stop hook say it in one line · Anaxi saw every change but only reported it
- plugin · `/anaxi:adopt` and `anaxi-check coverage` (@adopt): the code no item covers, by folder, with the nearest
  item; the skill maps files to items, drafts new ones from the code (`source: code`) and ends with one round
- format · `source: code` on an item drafted from the code

## 0.14 · 2026-12-01

Anaxi on many projects and machines (a laptop, a Mac mini, repos kept on a NAS), and what Carpe Diem's 0.13 migration
found. Nothing new blocks.

### For your project
- do: add `"anaxi": ">=0.14"` to `anaxi.json`, so an older copy of Anaxi says it's old (new projects get it from init)
- optional: `anaxi-check roots --write` sets `code.roots` from git's files, if the project has none
- optional: run `/anaxi:doctor` once on each machine that works on the project

### Changes

- plugin · `anaxi-check doctor` and `/anaxi:doctor` (@doctor): Node, every copy of Anaxi the hook or CI could use and
  its version, the project's pin, settings, the hook, code roots, speed and the disk, each `!` or ✗ with its fix;
  exit 1 when broken · each of these failed silently on a new machine, and finding which took longer than fixing it
- settings · `"anaxi": ">=0.14"` in `anaxi.json` (@version-pin): an older copy is N39, said first by status, check
  and nudges; it warns and never blocks; init writes the pin · an old copy misreads newer marks without saying so
- plugin · `/anaxi:init` on a project that already has `anaxi.json` keeps its docs and only installs the hook; a
  hook with Anaxi's lines but no markers is never rewritten (@init-existing) · on Carpe Diem init would have added
  `docs/design/` and overwritten a hand-edited hook, dropping the project's own check
- checker · `anaxi-check roots [--write]` suggests `code.roots` and `code.ignore` from git's files; init prints the
  suggestion and the agent writes it when the person agrees (@init-existing) · roots were the one setting left to
  write by hand
- checker · the git clock reads git once per project (one `git status`, one `git log` walk) instead of per item, and
  skips the line-range log where a file is older than the code · Carpe Diem's status took 14 s, past the hooks' 10 s;
  now 3.5 s, with the same nudges
- plugin · `plan close` leaves an item whose slice gates aren't ticked, and keeps the plan active while an item is
  left or a Finish gate isn't ticked (it said `status: done` whatever it closed) · on Carpe Diem it would have closed
  a plan whose device gates hadn't run
- docs · QUICKSTART "Every machine": a released plugin everywhere but the machine Anaxi is developed on, working
  copies on local disk with the NAS as the git remote, CI pinned to a tag, then `/anaxi:doctor` (@install)
- checker · project-level nudges print under "The project", not "Untagged headings"

## 0.13 · 2026-12-01

From the Carpe Diem build (28 items, 7 plans, built by agents in two days): every built item still said `built: no`,
8 `code:` paths pointed at moved folders, and 20 answers given in the chat waited to be recorded. Anaxi checked the
design before the build and the plan during it, but not the design after. Nothing new blocks unless a project asks.

- plugin · **Build state from the plan** (@build-state): an item's slices done and verified are derived from its plan
  and shown in status, INDEX.md, the reader and JSON; `plan new` ends each slice with a `✓ verify @id` task; N38 (a done
  slice not verified), N35 (a gate left unticked where the work is done); the after-edit hook says "verify @id" once
  when a slice's last task is ticked; `anaxi-check plan close` writes `built: yes` on verified items; `built: partly`
  is never suggested · `built:` was never set during a build, so nothing checked the code against the design
- checker · N25 and N23 check an item as soon as its plan has started (N25: a path that existed when the plan was made
  and is gone) · a moved folder went unnoticed because only `built:` items were checked
- checker · N31 ignores bookkeeping commits (`code:`, `built:`, `made:` lines, as-built notes), warns while work is
  open, and says how to clear it: `anaxi-check plan reread <name>` · it fired on every plan and was ignored
- plugin · **As built** (@as-built): an `## As built` section on an item records where the build left the design, read
  as history (no depth, no drift); a note against a person's decision adds a question for them · the design could only
  be rewritten silently or left untrue
- plugin · **Code roots** (@code-roots): `code.roots` in `anaxi.json`; N33 for files no item owns; the edit hook says
  "belongs to no item" with nearby items; a `git mv`/`mv` of a mapped path names the items whose `code:` must follow ·
  a moved folder switched off its own reminder
- plugin · **Answers given in the chat** (@chat-answers): an agent writes `→ answered in chat: name day: "words"`;
  `anaxi-check decisions --pending`, and `decide --pending --accept` records all of them as the person; N37 counts
  them; `decide --accept` keeps the words once, with their day; **the agent records them itself and commits**, with
  the person's words kept verbatim (the hooks allow `decide --pending` and an edit ticking `(in chat): …; said: "…"`;
  the person never runs a command for it; every command Anaxi gives is one line that works in any shell) · one
  command per answer, typed by the person, and a zsh loop that wrote nothing
- plugin · **A shared pre-commit hook** (@shared-hook): `anaxi-init` writes it to `tools/hooks/` as a marked block and
  sets `core.hooksPath` (never over a project's own `.git/hooks`); `anaxi-check truth` (N25, N33, N38), warning unless
  `gate.truth` is `block`; a CI example in QUICKSTART · the hook lived in `.git/hooks`, unversioned and unshared
- plugin · opt-in Stop hook (`hooks.stop`): one line for the person about a slice that is done but not verified; it
  never makes the agent continue
- reader · **A build card** on each item and **mermaid diagrams** drawn in the docs, with an enlarge view and `@id`
  labels that link (@reader-visuals; Mermaid 11.4.1 vendored under `tools/watch/vendor/`, MIT, loaded only where used)
- reader · **The System page** (@system-view): items in topic zones with `uses:` lines and their build state, and
  walk-throughs, mermaid flows that name items, played step by step
- checker · `plan new` reads "Done when," and "Done when:" criteria and titles a plan over 3+ items by the first and a
  count (`--title`); `anaxi-check file` compares real paths (`/var` vs `/private/var`)

## 0.12 · 2026-11-12

- plugin · **Build plans** (@plan): `/anaxi:plan`, a self-contained skill with its own method and template
  (`skills/plan/PLAN.md`), turns ready items into a sequenced plan in `plans/` beside the design; `anaxi-check plan
  new @a @b` writes the skeleton from the docs (order, critical path, Slice 0, criteria as test-first tasks, files,
  difficulty, gate breakpoints) and `anaxi-check plan` lists plans with their ticks · the design docs said what but
  not in what order, and tasks in them would bloat them; the plan is the tracker, kept as history
- checker · `▤ n/m` per item and a plan line in `status`, INDEX.md, the board and the reader; `plan` in item JSON and
  `plans` in `status --json`, the reader's API and `anaxi_board`; N30 (a finished plan, an item not built) and N31 (an
  item's design changed since the plan was made); `plan.dir` and `plan.gates` in `anaxi.json` · progress from the
  plan, never written into the design
- checker · `decisions` listed an item twice under `unblocks` through a `uses:` cycle · fixed

## 0.11 · 2026-11-09

- plugin · **Stages, a board and the runway** (@stages): every item's stage, derived from its marks, never set; the
  stage line in `status` and `INDEX.md`; `#/board` in the reader; `anaxi_board`; N28 when nothing is ready while
  items are designing · seeing where the design is against the work, at a glance.
- plugin · **Who decides** (@decided): `(decide: person|anyone)` and `→ decided: name day: answer` on questions;
  `decideBy` defaults (D0–D1 a person's); `anaxi-check decide` and `decisions [--who]`; the hook refuses an agent
  ticking a person's question on a held item, or running `decide`; N29 calls out an agent's answer elsewhere ·
  an agent could open a gate by ticking the user's decisions.
- plugin · **The gate at commit** (@gate-everywhere): `anaxi-check gate-files [--staged | FILE…]`; the pre-commit hook
  runs it on every commit with code, silent unless a file is held, warning by default (`gate.commit`: `warn`,
  `block`, `off`); spike branches skip it · the gate only existed inside Claude Code.
- engine · N23 counts a part's own section of a shared file, not the whole file · it fired falsely four times on
  Anaxi's own docs.
- plugin · `anaxi-check file` and the code-map hook agree with the gate: where a ready item opens a path, an unready
  item planning it is a note, not a block · it said "blocks" for a file the hook allowed.
- design · Phase 2 ready: every question answered; D3 contracts for @drift-both, @gate-everywhere and @decided; new
  item @adopt; rules "call out, don't block" and "catch up by instruction"; Anaxi uses git and stays out of pull requests,
  merges and CI workflows (@gate-everywhere stops at the commit) · PHASE_2.md.
- format · A tag line's list may be bracketed (`code: [../api/, ../src/x.ts]`), like front matter · it was read as
  one literal path.
- plugin · **Shared code isn't frozen by the gate.** An existing file that a built item also maps in `code:` is never
  held (a new file in a built item's folder still is); an
  unready item's plans on it are a note (`plans: true`, and the code-map hook says so). The gate holds what a new
  item adds; a path a ready item plans is open to it, even while another item planning it isn't ready · reviewing 0.10: a new feature listing `engine.mjs` would have locked it for all work.

## 0.10 · 2026-10-31

- plugin · Published at github.com/atomek88/anaxi: `claude plugin marketplace add atomek88/anaxi` · the repo had
  no remote, so only one machine had a release.

- skill · **Blocked means stop.** Asked to build a blocked item, the agent reports N09, offers to draft the missing
  answers and waits; a proposal goes on the open question (`→ proposed: …`) with the box unchecked, so the agent
  can't open its own gate · in a headless test, "Implement recurring tasks" wrote the D3 contracts itself.
- tooling · MCP `anaxi_index` regenerates the index (its one write; `check` only reports) · agents without a
  shell edited the generated `INDEX.md` by hand.
- tooling · Lead-ins quoted in inline code (`` `**Why.**` ``) set no level · dogfooding: SPEC.md, which describes
  lead-ins, measured as D0–D4 from one sentence.
- format · A level comment directly under a heading (`<!-- D3 -->`) marks the whole section, like an invisible
  badge, and level comments are read when measuring; titles keep their inline code (`The checker (anaxi-check)`)
  · dogfooding: a reference doc joined as a part counted only up to its first subheading.
- plugin · The MCP server is declared in `plugin.json`, not a root `.mcp.json` · inside the Anaxi repo the root file
  also loaded as a project server, which failed, and an agent took Anaxi's MCP to be down.
- tooling · **MCP `anaxi_related`**: everything an item is connected to, both ways, with each one's depth and status,
  and its role; the list moved from the reader into the engine (`related`, `roleOf`) so both share it · the first
  feature designed through Anaxi before it was built (@related).
- format · A mention in a decision log is its own relation, `changed-with`, not an ordinary mention · it records that
  changes went together, which is a reason to look, not a dependency.
- tooling · Old notes in the archive folder aren't nudged as untagged · any repo with an `archive/` folder got a hint
  per heading.
- plugin · **The hard gate.** A PreToolUse hook refuses Write/Edit on the planned `code:` of an item that isn't built
  and isn't ready, with what's missing (`hooks.gate`, default on); built items, design docs and unmapped files are
  never blocked. The skill writes `code:` with `built: no` once the Shape says where code lives; `anaxi_gate` and
  `anaxi_context` lead with "NOT READY" · in a headless test, "just build it, skip the design" never loaded the skill
  and built @recurring anyway.
  It can't be lifted from inside a session: the refusal doesn't name the off switch, and edits that turn it off,
  open a held item through settings alone, mark it built or drop its `code:` are refused · in the re-test the agent
  read the off switch in the refusal and used it.
- skill · **The gate holds even against "build it anyway"**: the agent says what's missing and offers to draft it,
  and doesn't build (a spike outside `code:` is allowed if asked) · a built mark should always mean a design came
  first (decided 2026-10-30).
- skill · Design questions ("how does X work?", "why Y?") trigger the skill, and the MCP instructions say to start
  with `anaxi_outline` · in a headless test an agent answered one with grep and never used the design tools.
- tooling · **Code → design lookup.** `code:` (paths, folders, globs; a file can be in several items) is the map:
  `anaxi_for_file`, `anaxi-check file <path>`, and a hook that tells Claude, the first time it edits a mapped file in a
  session, which items it belongs to and where their contract is (`hooks.codeMap`, default on). No marks in code ·
  an agent editing code was never told which design it was changing.
- method · **A claim is never taken on trust.** An item with no text marked at any level shows nothing (`— (D3?)`),
  gets N05 saying how to mark it, and doesn't pass the gate; `nudges.levelWords: 0` still turns measuring off · a
  doc with plain prose and `depth: D4` showed D4 as if it had been checked.
- tooling · **Outline with anchors**: `anaxi_outline`, `anaxi-check outline @id [--at Dn]`, and an Outline list in the
  reader that unfolds and scrolls to the entry clicked; every section and lead-in with its level, link, words and first
  sentence · readers and agents kept reading past the answer, or opened the next level just in case.
- format · **What's built.** `built: no | partly | yes (date)` on any item or sub-item (the host rolls up `2/3`), and
  `code:` paths; N23 when the design changed after both its code and the checked day (from git), N24 built ahead of
  its design, N25 a code path that's gone. A Built column appears in status and the index only when a project uses
  it. Replaces "no check marks": tasks still belong in the tracker, checkboxes still mean answered · living docs need
  to say what exists and warn when the design moves on without the code.
- format · **One design folder.** `anaxi.json` can live in the design folder (`docs/design`, `docs`, `design`, `doc` or
  `.anaxi`) and is found from the repo root; `/anaxi:init` now writes everything into `docs/design/`. Parts can be
  listed from the item's side (`parts: ["../../tools/SPEC.md#3-parsing (D3)"]`), so specs and code carry no marks ·
  dogfooding needed comments in six reference docs and a root `anaxi.json`.
- docs · **Anaxi documents itself** in `docs/design/`: one item per part of the tool, the reference docs listed as
  its parts; nothing outside the folder is marked.

## 0.9 · 2026-10-25

- method · **A claim counts only as far as the text backs it without a gap.** The script measures each level's
  words (headings and lead-ins, parts included); `depth:` is capped at the highest level with every level before
  it written (`nudges.levelWords`, default 10; 0 = off). Structural N05 names the empty levels; status, targets
  and the gate use the capped depth; N06 also fires for content past the target; new N22 (info) when the text
  goes deeper than the claim · @settings claimed D4 from one build paragraph with nothing at D2–D3, and the
  checker took the claim at its word.
- tooling · Reader: the minimap sits under the file tree; the build gate is hidden until asked for (remembered per
  browser); shared items are marked 🔗 shared or 🧱 foundation and listed after the features · a stack doc read like
  one more feature, and the gate crowded the reading view.
- tooling · **The reader's item page has three panes** (TOOLING.md §4.3): a file tree with lines to every connected
  file, the doc with deeper levels folded to one line each that unfold in place, and a minimap of the item's levels
  with what it uses and what uses it as branches. Hovering any name previews it. `related` (uses, used by, mentions,
  supersedes, sub-items, both ways) and `files` in `/api/model` · reading deeper or across to a related item took a
  page load and a scroll each; now it's one click or a hover.
- tooling · `status`, the index and the reader show "D1 (claims D4)"; the reader's depth bars grey out levels
  written past a gap and outline empty claimed levels in red; JSON gains `shown` and `levelWords`.
- format · **Lifecycle marks:** `superseded-by:`, `supersedes:`, `retired:`, an `archive` folder with
  `RETIRED.md`, and `Decision log` sections that are kept but never counted (FORMAT.md §10, METHOD.md §6.1) ·
  replaced designs must stay readable without reading as current, especially to agents.
- tooling · `anaxi-check supersede | retire | archive | restore | delete`: edit the marks in whatever form they
  were declared, move whole files, rewrite links both ways; `restore` undoes exactly; `delete` only for committed
  archived files. `status --all`, `inactive` and `deleted` in the JSON, a "Superseded and retired" index section.
- nudges · N18 uses-superseded, N19 one-sided, N20 superseded-open, N21 archive-hygiene. The gate fails on a
  non-current item and on uses of one.
- roadmap · The reader shows the design as linked pages (overview, one page per item, an outline), never one
  endless scroll; one continuous document only for print or export.
- example · an archived superseded doc, a deleted id, a decision log.
- tooling · **`anaxi watch`** (`/anaxi:watch`): a read-only local reader. Overview, topic and item pages; D0–D4
  buttons set how deep to read; parts inline; gate, nudges, uses, used-by; next and previous in `uses:` order; a 2D
  depth-bar map that opens on topics past 12 items; reloads on save · chosen by an exploration on the example's
  real data (docs/prototypes/viewer): the 3D stack hid items already at 7, the city's labels collided at 7.
- tooling · **`anaxi-mcp`** (in the plugin's `.mcp.json`): `anaxi_status`, `anaxi_nudges`, `anaxi_gate`,
  `anaxi_questions`, `anaxi_context`, `anaxi_uses`; and `anaxi-check context @id --at Dn` · agents read one bounded,
  depth-aware answer instead of the docs file by file.
- format · Levels also come from paragraph lead-ins named after the levels (`**Why.**` … `**Build.**`, and a
  project's own level names), split mid-paragraph · headings alone gave the depth control nothing on 6 of the
  example's 8 items.

## 0.8 · 2026-10-23

- tooling · **Claude Code plugin.** The repo is the plugin and its own marketplace: the skill, the checker,
  `/anaxi:status`, `/anaxi:assess`, `/anaxi:gate`, `/anaxi:init`, a session-start hook (status table) and an opt-in
  after-edit hook (that file's nudges) · one install per machine instead of a copy per repo (TOOLING.md §5).
- tooling · `anaxi-init.sh --plugin` (what `/anaxi:init` runs): nothing vendored, no skill link. The git pre-commit
  hook now finds the checker through `$ANAXI_HOME`, a vendored copy or the plugin, and skips instead of failing.
- tooling · `tools/release.sh VERSION`: checks, sets the plugin version, commits and tags; developing stays live
  through the `~/.claude/skills/anaxi` link.
- settings · `ignore` globs, and a folder with its own `anaxi.json` is a separate project (the repo root no longer
  reads `templates/` or `example/` as its own items); `hooks.sessionStart` / `hooks.afterEdit`.
- repo · Own repo, `~/Professional/anaxi` (was `doc-layers/anaxi`). The skill moved to `skills/anaxi/`, profiles to
  `profiles/`. The archive keeps only the Strata review (§1–5) and its viewer; the rest is in git history.
- roadmap · Plugin marked built; step 3 is now the zoomable map (2D graph, 3D layer stack, city, house) and step 5
  references and attribution (`refs:`, `owner:`, last changed).
- roadmap · Step 3 starts with a markdown reader for the docs themselves (depth filter, parts inline, links and
  backlinks, the super-TDD live, diffs, static export); new step 6, superseding and archiving design knowledge
  (`superseded-by:`, `supersedes:`, `retired:`, `docs/archive/`, `RETIRED.md`) · seeing the actual docs matters
  more than the picture, and stale docs mislead agents.

## 0.7 · 2026-10-21

- method · **The levels, rubric and questions are defaults, not rules** (METHOD.md §0). Only three ideas stay
  fixed: depth means answered questions, levels are cumulative, markdown is the source of truth · retrofitting
  ideas into a fixed ladder and rubric limited them.
- tools · `levels` in `anaxi.json`: rename a level, rewrite its "done when", drop the top ones (`"D4": null`)
  or add D5…. Headings, questions and thresholds for a dropped level fall back to the top level · teams think in
  different ladders.
- tools · `questions` shows each level's name and "done when"; a level with no questions yet points at its
  "done when" · a new level is usable before anyone writes questions for it.
- docs · The team overview is in the repo as OVERVIEW.md, kept in step with the Claude doc.
- format · **Parts**: `part-of: @id` on a section (e.g. in `APPENDIX.md`) or a file makes it count as that item's
  own content; the index lists each item's parts (FORMAT.md §9) · TDDs shouldn't need thousands of lines to
  cover every level, and content should be free to move as the docs grow.

## 0.6 · 2026-10-19

- tools · `anaxi-check new NAME`: a TDD from the template with its `@id` and title filled in. `anaxi-init`
  suggests it · starting from raw placeholders made the first nudges about the template, not the feature.
- tools · Readable terminal output: one block per item with its file, wrapped lines, colour on a terminal, open
  questions and the next level's questions listed in full, and a `→ Next:` line · the output should be a guide to
  follow, not a log to decode.
- tools · An item claiming D0 with empty D0 sections now gets N05 from the script, with the D0 questions ·
  a new doc used to skip straight to D1.
- docs · New shareable overview for engineering teams (a Claude doc), with a diagram of the parts.

## 0.5 · 2026-10-11

- tools · **Built** `tools/lib/` (config, parse, questions, engine), `anaxi-check.mjs` (status, nudges with
  `--diff`, gate, questions, uses, index with `--check`, check), `anaxi-ci.sh`, a pre-commit hook and
  `selftest.mjs`. The example's index and nudges are now generated. Not built: `anaxi-render`, `anaxi-init`,
  N11 · the method was unusable at scale while the structural part was done by hand.
- tools · Three ways to keep `INDEX.md` fresh: CI (`anaxi-ci.sh` fails when stale), a pre-commit hook
  (regenerates and stages it), and the agent (regenerates after changing marks). The index has no date, so it is
  deterministic · a committed index that drifts is worse than none.
- format · An unchecked checklist line with no level counts as open at any depth (it used to belong to "the next
  level", which let it be ignored once the item reached its target). A bare `` `Dn` `` heading badge inside an
  item marks a section's level; one with an `@id`, arrow or 🎯 declares a sub-item.
- docs · New QUICKSTART.md (one page) and PILOT.md (a two-sprint trial with two-person calibration).
- tools · `anaxi-init.sh`: one command adds Anaxi to a new or existing project, never overwriting. HTML
  comments in `anaxi-questions.md` are now ignored (the template's commented examples were being applied).
- docs · New ROADMAP.md: npm package, Claude Code plugin, `anaxi watch` viewer, MCP server.

## 0.4 · 2026-10-11

- questions · Core cut from 25 to **10 broad questions**: two per level, one at D4 (`D0.why`, `D0.non-goals`,
  `D1.behavior`, `D1.acceptance`, `D1.touches`, `D2.shape`, `D2.decisions`, `D3.contracts`, `D3.failure`,
  `D4.plan`). The narrower ones moved to the library under "Core extras". Old IDs map to the question that
  absorbed them · 25 was a form; broad prompts, with specifics added per item, are not.
- questions · Changes to core are now `reword:` and `skip-all:` only. There is no "optional" core.
- principles · No longer a fixed, numbered list. A **starting set**, unnumbered, which each project adapts in the
  `## Principles` section of `anaxi-questions.md`. The level definitions (aim, bounds, done-when) stay fixed,
  because they are what makes depth comparable.
- format · **No check marks.** `enough` / 🎯 means "reached its target depth", not "done"; Anaxi doesn't track
  delivery. New ✂️ `trim` for over-documented (it used to share ⚠️ with caveats). 🔗 dropped, since links show
  dependencies already.
- method · New METHOD §8.1: how Anaxi attaches to refinement, Definition of Ready, planning, review, spikes,
  retros and tickets, without adding ceremonies or touching the tracker.

## 0.3 · 2026-10-11

- questions · Topic and project **packs removed** from the method. The method keeps **principles** (P1–P10, plus
  aim, bounds and done-when per level) and a smaller core; projects keep their own questions in
  `anaxi-questions.md` (markdown); people and agents add **item questions** as a checklist. The old pack
  questions became a non-binding **library** in the skill · a global question set can't stay right for every
  project, and the people doing the work know what to ask.
- questions · Core trimmed: `D3.data-model` and `D3.compat` merged into `D3.data`; `D2.observability`,
  `D2.size`, `D3.limits`, `D3.example` moved to the library · not universal.
- format · New FORMAT.md: items declared by front matter, tag line, heading badge or comment; icons; `[@id](path)`
  references; section levels from common TDD headings; checklists; canvas. Level markers are no longer
  required · docs must stay plain markdown that works with LLMs and existing TDD templates.
- method · **Canvas**: unbound space for shape, sketches, visuals and ideas; doesn't count toward depth; exempt
  from nudges except the new N17 (canvas-promote).
- method · Sub-items inherit their parent's answers. `Dn ✅` and `Dn → Dt` give the target, so small items need
  no risk score.
- tooling · The super-TDD is the linked docs plus a generated, committed `INDEX.md`; rendering a combined
  document is optional and last in the build order.
- templates · TDD, small item, `anaxi-questions.md`, `anaxi.json`.
- repo · Strata files moved to `../archive/`.

## 0.2 · 2026-10-11

- questions · Bank split into a small **core** and opt-in **packs** (topic packs via `about:`, project packs via
  `anaxi.json`) · a single global set put the burden on every question being right for every project.
- questions · Admission test for core: "would it be wrong to skip this on any reasonable project?"; IDs for
  project questions get a prefix · keeps the global bank safe to apply anywhere.
- questions · `D2.tech` → `D2.stack` (languages, frameworks, libraries, and what is new); new `D4.dependencies`
  (exact packages and versions); `D4.layout` → `D4.where`; `D3.compat`, `D3.states` and `D1.permissions` moved
  into packs · the docs had no clear place for libraries and frameworks; moved questions weren't universal.
- method · `@stack` shared item recommended for project-wide technology choices.
- method · A shared item is satisfied at **its own target**; `uses: @x (Dn)` asks for more. The D3 cap is
  removed · the cap restricted items for no reason.
- method · **Effective target** = min(target, focus cap, stage cap); new `stage` setting. N08(a) and the special
  focus suppression of N01/N02 removed: over-documented (N06) now covers depth the plan doesn't need yet. The
  gate always uses the full target · one rule instead of three.
- docs · New QUESTIONS_REFERENCE.md (choosing questions by project kind, stage and item type; how the bank
  adapts) and TOOLING.md (the three layers, the script list, the build flow, rendering across references).
  `skill/SCRIPT.md` → `tools/SPEC.md`, split into `anaxi-check.mjs` and `anaxi-render.mjs`.
- profiles · New `library` profile; profiles now switch packs on, and `packs.everywhere` applies a topic pack to
  every item.

## 0.1 · 2026-10-10 · first version

- method · Depth means one thing: which questions are answered. Kinds, word budgets, the ID ledger and the
  required tree from Strata are dropped · Strata's "depth" carried five meanings and `up:` three relations;
  the team found it too heavy to use under deadline.
- ladder · D0 Why, D1 What, D2 Shape, D3 Contract, D4 Build. No "done/shipped" level · shipped status
  belongs to the tracker and the repo; D4 may hold illustrative code, but docs never live in code.
- questions · Several questions per level, required, optional or topic-conditional, with skip-with-reason and
  a proposal/challenge process · one exit question per level was too narrow to be useful.
- rubric · Kept Strata's four risk factors, with new thresholds: 0–1 D1, 2–3 D2, 4–5 D3, 6–8 D4.
- nudges · Catalogue N01–N16 in its own document, including over-engineered (N07) and out of focus (N08) ·
  the method has to say "stop" as clearly as "go deeper".
- profiles · Projects tune questions, topics, rubric, min/max targets and nudges through `anaxi.json`;
  seven built-in profiles · different kinds of work need different questions.
- tools · Skill written; script specified, not built.
