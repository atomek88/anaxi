---
anaxi: "@overseer"
depth: D4
risk: 2·2·1·1
about: [living-docs, agents, experimental]
uses: ["@core", "@upkeep", "@infer", "@decision-round", "@drift-both"]
focus: now
built: yes (2026-12-29)
code: [../../../tools/anaxi-overseer.mjs, ../../../tools/lib/overseer.mjs, ../../../tools/lib/ledger.mjs, ../../../tools/lib/pass.mjs, ../../../tools/lib/review.mjs, ../../../tools/lib/oversee-setup.mjs, ../../../tools/hooks/post-commit, ../../../skills/overseer/SKILL.md]
---
# The overseer (experimental): docs kept up after every commit

**Built** 2026-12-29, experimental: all five steps of the implementation plan and coverage jobs, tested with shell
scripts as the model and on a copy of the example with `claude -p` (haiku to triage, sonnet to write). Not run yet for
real: the CI workflow (`--pr`) and the login service.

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

A pass, from the latest commit, in its own worktree (outside `.git`, in `~/.cache/anaxi/overseer/<repo>-<hash>`: agent CLIs refuse to write under `.git`):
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

## Contracts

*Settings* (`anaxi.json`, every key optional; `--setup` writes them):
`"overseer": { "enabled": false, "agent": null, "triage": <agent>, "follow": <the default branch>, "apply": "approve" |
"commit" | "auto", "debounce": "10m", "maxJobs": 6, "maxRuns": 20, "words": 3000 }`. With `enabled` false or no
`agent`, the hook exits at once and a pass does only the mechanical part; `--dry` works either way.

*Commands* (`anaxi overseer …`, all with `--json`):
- `--dry [--replay N]`: no model, writes nothing. The jobs a pass would cut now, each with why, its tier sizes in words
  (exact: bundles are built the same way every time; a bundle is cut at `words` except the item's own text, which is never cut) and what was skipped and why; then totals against the caps.
  `--replay N` walks the last N commits on `follow`, grouping them into passes by the debounce, and totals passes,
  jobs, runs and words, using the items as they are now and the log's escalation rate (33% with no log); it says both.
- `--once`: one pass (below). `--pr` (CI): then push `anaxi/upkeep` and the ledger, and open or update a pull request
  whose body is `review` as markdown. Default (no flag): the watcher; `--install` / `--uninstall` the login service.
- `review [@id] [--code]`: the waiting jobs, one line each (item, verdict, what it changed, the commits that moved it);
  with `@id` the code change (commits, files, lines; `--code` the hunks) beside the design diff and the model's reason.
- `merge @id… | --all | --holds`: cherry-pick those job commits onto the current branch; `drop @id… [--why]`: remove
  them from `anaxi/upkeep` and record it so the same change isn't redone.
- `--setup [--agent CMD] [--triage CMD] [--ci github] [--no-hook] [--test]`: below.
- MCP `anaxi_overseer { action: dry | review | merge | drop, ids?, replay? }`: the same JSON.

*A job*, as `--dry --json` and `review --json` give it: `{ id, kind: item | shared | coverage, why: over | contract |
shared | uncovered, commits: [sha], code: { commits, added, removed, files }, words: { triage, agent }, verdict?, job?,
stale? }`. A shared job has `file` and `ids` (the items it may touch) instead of `id`.

*What makes an item a job*: built and current; code commits since its baseline (and since its last ledger verdict)
that are on `follow`, don't also change its file or part files, and don't carry `Anaxi: no-design-impact` (for it);
those commits' lines, outside `nudges.drift.ignore` and outside shared files (in more than 3 built items) not named by
its `contract:`, reach the threshold (5 commits or 200 lines) or touch a `contract:` path. A shared file changed in such
commits is one shared job. A design-only change is never a job.

*Triage*: one run a pass. Prompt on stdin: the skill's triage section, then each job's short bundle (the drift line,
the diff stat, the first hunks and the contract headings, cut at 600 words). Answer: one line per job,
`@id holds|fact|behaviour|unsure` (`shared:<file> @a @b` for a shared job, naming the items it changes). A line that
doesn't parse is `unsure`. *Agent*: one run per `fact`, `behaviour` or `unsure` job, in the worktree, with the full
`verify @id --bundle`; it edits files and exits.

*Checks before a job commits* (otherwise reverted and logged; nothing committed): only the item's file and part files
changed; `anaxi check` has no new error; no change to `depth`, `target`, `risk`, `code`, `uses` or a decided answer; a
fact line carries `→ from code <day>`; an answer it records quotes words found verbatim in the source it names
(commit messages on `follow`, other docs, the chat-answers file; PR and review comments in CI through `gh`).

*Where it lands*: every job, a `holds` included, is one commit on `anaxi/upkeep` (`anaxi overseer: @id <verdict>`, its
reason, the commits that moved it, and the source of any answer), made through the project's own hooks, never
`--no-verify`; a commit the hooks refuse is `rejected`. Nothing reaches `follow` until a person merges it, and a merge
of several jobs is one commit (one test round), through the hooks again. Only `"apply": "auto"` lands holds by
themselves (one commit, when `follow` is checked out and clean). *What it edits*: `"edit": "items"` (default), only the
item's own file; the project's own docs an item points at as parts are read, and a stale line there becomes a
proposed question; `"edit": "all"` lets it edit them too. Setup says which is on.

*The ledger*: `refs/anaxi/overseer`, a chain of empty commits, one per verdict, each with
`Anaxi-Overseer: @id <holds|fact|behaviour|rejected|merged|dropped> <sha>` (sha: the head it judged). An item's work
starts after its newest verdict; `dropped` holds until new code on the item. CI pushes and fetches it.

*Hooks*: `tools/hooks/post-commit`, a marked block as the pre-commit one is (@shared-hook). It exits at once unless
`overseer.enabled`, the branch is `follow`, the commit isn't on `anaxi/upkeep` and `ANAXI_OVERSEER` isn't set; then it
writes `.git/anaxi-overseer/stamp` and, if no pass holds the lock, starts `anaxi overseer --once --wait` detached. It
prints nothing.

*The log*: `.git/anaxi-overseer.log`, a JSON line per run `{ at, pass, id, tier, wordsIn, wordsOut, verdict, ok, error }`
and per pass `{ at, pass, head, jobs, held, ok, error }`.

*Surfaces*: `status` and the tour, when enabled: `overseer: 4 waiting · 3 of 20 runs today · last pass 14:02 ok · 2
held by the cap`. The brief: one line only when there is something to act on (a failed last pass and its reason, or
changes waiting). `doctor`: the checks below. `anaxi cost`: runs and words per week by tier, the escalation rate,
merged / dropped / rejected, and who kept the design in step (the coding agent, the overseer, nobody). `review`: after
two drops on one item with no merge between, a proposed settings change (an ignore glob, a narrower `contract:`).

*Setup* (`--setup`): finds `claude`, `codex`, `opencode` on PATH and, where the CLI can say, whether it's logged in;
fills a known CLI's non-interactive flags (`claude -p --permission-mode acceptEdits`, `codex exec --full-auto`,
`opencode run`); writes the `overseer` keys it was given; installs the post-commit block (unless `--no-hook`); with `--ci
github` writes `.github/workflows/anaxi-overseer.yml` and names the secret to add (never a key); with `--test` spends one
tiny run per command; ends with `--dry --replay 20`. Flags only, so it runs in any shell, in CI and from an agent; on a
terminal with no flags it asks two things: which CLI, and whether to add CI. Ways in: the last line of `anaxi init`, the
tour's "Keeping it up", doctor's suggestion, `/anaxi:overseer`.

## Failure modes

| What goes wrong | What it does |
|---|---|
| no `agent`, the CLI missing or logged out | the pass stops before triage and logs it; the brief says it once; doctor names the fix |
| triage output that doesn't parse | those jobs are `unsure` and go to `agent` |
| an agent run fails, times out (10 minutes) or breaks a check | that job is `rejected` in the ledger, reverted, logged; the others go on |
| a commit lands mid-pass | the pass finishes from its own head; the stamp starts the next |
| a pass dies | the lock (pid and start) is stale when the pid is gone or after 30 minutes; the next pass takes it |
| history rewritten (rebase, amend) | ledger shas that are gone are ignored; items are measured from their baseline |
| `anaxi/upkeep` deleted, or no longer applies on `follow` | rebuilt from the new head; its jobs are redone |
| a waiting job's item changed on `follow` after it was cut | `stale`: review shows it, `merge` refuses it, the next pass redoes it |
| a merge conflicts | the cherry-pick is aborted, the job is marked stale, the tree is as it was |
| the cap | the rest wait; status and `--dry` say how many |
| two machines and CI | the ledger is shared; a job whose item already has a newer verdict is skipped |
| a clone that didn't opt in | the hook exits at once |

*Doctor* (only when enabled): no way in (no hook, service or workflow): warn; `agent` or `triage` not on PATH: fail;
logged out: fail; login unknown: info, `doctor --test`; the last pass failed: fail, with its first error line; a stale
lock: warn; the day's cap reached with jobs waiting: info; changes waiting over 7 days: info. When not enabled and
code changes are in step with the design under 70% of the time (`anaxi cost`): one info line suggesting `anaxi overseer
--setup --dry`.

## Implementation plan

In this order; each step is usable alone:
1. *Finding the work, the dry run and the replay* (`tools/lib/overseer.mjs`: `findJobs`, `dry`, `replay`, `dryText`;
   `tools/lib/ledger.mjs`: `readLedger`). `drift` in `git.mjs` gains `code.byCommit` and `design.shas`, so a commit
   that changed both counts as followed through.
2. *The pass with a stub model* (`runPass`, `checkEdit`, the worktree in the user's cache, `appendLedger`,
   the log). Tests use a shell script as `agent` that edits a file, so no model is spent.
3. *Review, merge, drop* (`tools/lib/overseer.mjs`: `review`, `merge`, `drop`, `stale`).
4. *Setup, the post-commit hook, the watcher and doctor* (`tools/anaxi-overseer.mjs`, `tools/hooks/post-commit`,
   `anaxi-init.sh` writes both blocks, `doctor.mjs`).
5. *Surfaces*: the status line, the brief line, `cost`, the drop suggestion, MCP `anaxi_overseer`,
   `skills/overseer/SKILL.md`.

Tests in `tools/selftest.mjs`, in a temporary repo: a commit that changes code with its design is no job; the same
without the design and over the threshold is one; a trailer leaves it out; a shared file is one shared job; `--replay`
counts match; the stub agent's job lands on `anaxi/upkeep` and in the ledger; an edit to a second file is rejected;
`drop` stops a redo; `merge` lands it and the drift is gone; a holds waits for review (`merge --holds`); a merge goes through the project's hooks; a made-up key is rejected; doctor reports a missing command
and a failed pass; the hook exits at once when not enabled.

## As built

- 2026-12-29 · Step 1. Shared files are one shared job a pass, not one per file: on this repo the per-file form held
  16 shared jobs behind the cap. `drift` gained `code.byCommit` and `design.shas`, for telling followed-through commits
  apart. The replay uses the items as they are now and an escalation rate, and says so. On this repo, over the last 50
  commits: 22 triage runs and about 5 agent runs (≈49k tokens) in four weeks; 99 item-changes needed no model because
  the design changed in the same commit.
- 2026-12-29 · Step 2 (`tools/lib/pass.mjs`). The pass finds its jobs with the worktree detached at `follow`'s head,
  then switches to `anaxi/upkeep` to edit: on the branch, a waiting job's check sits after newer code and hides it.
  A `rejected` verdict counts as judged until new code, so a model that keeps failing on an item costs one run, not
  one a pass. State lives in the repo's common `.git` (`anaxi-overseer/`, `anaxi-overseer.log`), shared by worktrees.
  The check on the agent's edit is strict: each added line must be a fact (`→ from code <day>`), an unchecked proposal,
  an agent's answer to a question not marked for a person, or an answer quoting words found in a commit message or a
  markdown file. An agent that changes nothing means the design holds.
- 2026-12-29 · Step 3 (`tools/lib/review.mjs`). A holds lands through the same `merge`, after the pass. A job already
  on the followed branch (`git cherry`), or merged or dropped since it was cut, isn't waiting. A merge with nothing
  left to change (the check was already written that day) is recorded as merged, with no commit. `--said "…"` puts the
  person's words in the merge commit, before its trailer. Found on the way: `verify` twice on one day rewrites the same
  text, so the second can't move @drift-both's baseline; the overseer's ledger covers it, a person's `verify` doesn't.
- 2026-12-29 · Step 4 (`tools/lib/oversee-setup.mjs`, `tools/hooks/post-commit`). `--setup` installs the post-commit
  block itself; `anaxi init` only names the overseer, so a project that never turns it on has no hook to run. Setup
  takes flags only and asks nothing, even on a terminal: an agent runs it for the person as often as they do. It
  rewrites `anaxi.json` as formatted JSON. Login status is known only for `codex` (`codex login status`); for the
  others doctor says nothing until a pass fails. Found by the tests: git exports `GIT_INDEX_FILE` and the like to
  hooks, so a pass started from the hook broke its worktree; both the kick and the pass now drop them. The watcher polls
  the followed branch every 30 seconds.
- 2026-12-29 · Step 5. MCP `anaxi_overseer` (dry, review, merge, drop; merge and drop not in a batch) and
  `skills/overseer/SKILL.md` (`/anaxi:overseer`); `anaxi init` ends with one line naming it. `anaxi cost` has the
  overseer's runs and words per week, the escalation rate and the agent's results; who kept the design in step (the
  agent, the overseer, nobody) isn't split out yet.
- 2026-12-29 · The first real pass, on a copy of the example with @task-api built and its backoff cap changed from 5
  to 10 minutes in two commits: haiku triaged it `fact`; sonnet judged it a behaviour change and wrote an unchecked
  question with a proposal instead of editing the Failure line; `review @task-api` showed both commits beside that
  question; `merge` landed it, and the next pass had nothing to redo. Three runs, about 1,300 words in, 30 seconds a
  pass. Two fixes came from it: the worktree moved out of `.git` (Claude Code won't write there, so the agent's edits
  silently didn't happen and the job read as `holds`), and a reply that says it changed something while no file changed
  is now `rejected`, not `holds`. The check also allows the `Open questions` heading an item's first question needs.
- 2026-12-29 · Coverage jobs. With `code.roots` set, files no item covers that were added since the last coverage pass
  (the first time: the last 20 commits) are one job a folder, straight to `agent` with no triage. The pass starts the
  item with `anaxi-check new <folder> --small` beside the nearest item (else in the first docs folder), and the agent
  fills it from the code: `source: code`, `built: yes`, `code:`, the depth it wrote, the why, who and non-goals as
  proposed questions. Or, if the files belong to a nearby item, it adds them to that item's `code:` and the skeleton is
  removed. Checked: only that file (or those `code:` marks) changed, no new check error, every file now covered, no
  `→ decided:`. Verdict `drafted`; a `coverage` verdict marks where the next pass starts counting. On the example,
  sonnet drafted @reminders from one 10-line file at D2: what, shape and a contract that caught the strict `>` at
  exactly 15 minutes, with four proposed questions.

- 2026-12-29 · Before turning it on in Anaxi's own repo. (1) A file an item covers only through a folder or glob
  doesn't count for that item when another built item names the file: broad `code:` folders made every new lib the
  engine's, so the dry run put @engine first for work on @overseer; @engine's `code:` was narrowed too. (2) Bundles
  keep to the budget: an item over half of it comes as its outline and its path (the agent runs where it can read the
  rest), and the first code hunk and the design diff are cut to what's left. @engine's had reached 7,200 words. (3)
  The check on an edit is looser where the code is the evidence: the shape, contracts, build and as-built notes (D2
  and deeper) may be edited, marked `→ from code` where it fits; the why and the what (D0, D1), marks, and decided
  questions stay strict. The aim is a design that describes the system closely, not perfectly. (4) Found by the
  tests: a pass running beside a commit took git's index lock just to read; every overseer git call now sets
  `GIT_OPTIONAL_LOCKS=0`, `--kick` reads only the settings, and holds aren't landed while git holds the index. (5)
  `anaxi overseer prompt @id` and `/anaxi:overseer here @id`: the same job, done by the session's agent with the
  person, when the overseer is off or failed.

- 2026-12-29 · First run on another project, carpe-diem (an iOS app, 261 commits, Anaxi 0.17): 6 jobs in 10 minutes
  (the agent reads code with its own tools, about 1–2 minutes a job), 5 edits and 1 holds. Spot-checked claims
  (`OffsetClock`, `foldedTo`, `MoreOptions`, the export's recorded replies, the Logbook's `VStack`) are all true in the
  code; the edits are marked `→ from code`, none touched a why or a what. Fixes from it: an item still marked `built:
  partly` (an older version's mark) can't take a check's day, so its holds is recorded with no empty commit, and `merge`
  of a job that changes nothing is recorded without one; the verdict names what the agent wrote (`behaviour` only
  when it proposed a question, else `fact`), not what triage guessed. Its hooks are in a tracked folder
  (`core.hooksPath`), so setup ran with `--no-hook` there. Then: all 21 of its built items still say `built: partly`,
  so no check could be recorded on any of them; `verify` now writes the day on such a mark and keeps the word.

- 2026-12-29 · From agent users' feedback (the first outside use). (1) Commits skipped the project's hooks
  (`--no-verify`), so a made-up key the model wrote into a page reached `main`, where the same key in a person's commit
  was stopped: every commit now goes through the hooks, a refusal rejects the job, and `secretIn` rejects anything
  that looks like a credential before any commit, and the prompt says never to write one. (2) It edited the project's
  own docs through parts: `edit` defaults to the item's own page. (3) Holds landed on `main` by themselves, each a
  commit and a test round: they wait now, and a merge is one commit. (4) In hydra, setup appended the block after the
  hook's `exit 0`, so it never ran: the block goes right after the shebang in a subshell, and doctor warns about one
  that can't be reached. Until a project has these, `/anaxi:overseer here @id` does one page with the person.

- 2026-12-30 · More from agent users. (1) A commit that changed the code and a README the page links to (a whole-file
  part) counted as followed through, so a worker's new kernel went unseen while `anaxi drift` still counted it:
  followed through now means the item's own page, or the section an anchored part points at (`design.ownShas`), in
  the overseer, the replay and the commit warning alike. (2) The daily cap compared the local day with the log's UTC
  time, so in the evening (west of UTC) it counted no runs: runs are counted by local day, and the per-job triage
  verdict lines no longer count as runs. (3) The key filter saw `sk-` inside `task-agent-…`: prefixes match only at
  the start of a word.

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
- [x] D2 · (decide: person) Do `holds` verdicts wait for approval? → replaced 2026-12-29 (in chat, Tomasz Michalik, from agent users' feedback, recorded by the agent): yes, they wait like any job; only `"apply": "auto"` lands them; said: "It commits to main by itself when a page is still correct, and each of those commits stars a test round"; it was: decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): no; a holds only rewrites the checked date, so it commits to the followed branch when that's checked out and the item's files are clean (else it waits, and `merge --holds` takes it; in CI it goes in the pull request); facts, proposals and recorded answers always wait; chose "No, commit directly"
- [x] D2 · (decide: person) Which branch does it follow? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): the default branch only; `follow` changes it; chose "Default branch only"
- [x] D2 · (decide: person) Hand a found job to the coding agent first? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): no wait; a job runs in the pass that finds it, and the brief still names items whose design is behind; chose "Run straight away"
- [x] D2 · (decide: person) May doctor suggest turning it on? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): yes, one info line in doctor when in-step is below 70%, never in the brief; chose "Yes, one info line"
- [x] D2 · (decide: person) What makes it easy to adopt? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): a dry run with replay, review one item at a time (the code change beside the design change; merge, drop), setup in one step with a way in, doctor checks that don't interrupt, the status line, its cost in `anaxi cost`, learning from drops; said: "yes to 1. A dry run … make sure it is well designed for us", "Review one change at a time … this would map the code/project diffs", "Yes to 3. Set up in one step … This needs a hook or way in", "4. Doctor checks … to work well and not interrupt the user. Yes design for having all these implmeented as well"
- [x] D3 · The contract and failure: settings, commands, the job, triage and agent prompts, checks, the ledger, hooks, log, surfaces, setup, doctor → decided: Claude (agent) 2026-12-29: written above, from the adoption design reviewed with the person
- [x] D2 · (decide: person) How strict is the check on what the agent writes? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): strict on the why, the what, marks and decided questions; free where the code is the evidence (D2 and deeper); said: "we want the docs to be close, probabilistic to the project and possible code. It does not have to be perfect, but knowledgeably documenting the system"
- [x] D2 · (decide: person) Can a person and the session's agent do a job by hand? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): yes, `anaxi overseer prompt @id` and `/anaxi:overseer here @id`; said: "Does anaxi also provide agent the tool and knowledge to update the anaxi docs manually with agent and human in the loop if needed? this would be a good break fix in case automatic fails"
- [x] D2 · (decide: person) Do the project's own checks run on what the overseer commits? → decided: Tomasz Michalik 2026-12-29 (in chat, from agent users' feedback, recorded by the agent): yes, every commit and merge goes through the project's hooks, and the overseer rejects anything that looks like a key first; said: "It skips key check, made up key written into a page reached main in the copy; normal commit with th same kind of key was stopped"
- [x] D2 · (decide: person) May it edit the project's own docs, not just Anaxi pages? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): only with `"edit": "all"`; by default the item's own page, and setup says so; said: "It can edit your existing docs, not just anaxi pages (maybe this is fine but should be on/off noted)"
- [x] D4 · The build order and tests → decided: Claude (agent) 2026-12-29: five steps, each usable alone, dry run first; see Build
- [x] D2 · How is a large commit handled? → decided: Claude (agent) 2026-12-29: by item, not by diff: one bounded job per drifted item (its `verify --bundle`), shared code counted only through `contract:` or once as a note; see Shape
- [x] D2 · How does a pass not redo items still waiting on the branch? → decided: Claude (agent) 2026-12-29: a trailer per job commit on `anaxi/upkeep` is the ledger; it works in CI, where `.git` state doesn't survive
- [x] D2 · How is the shared-code note handled? → decided: Claude (agent) 2026-12-29: one shared job, triage names the affected items, and only those get jobs
- [x] D2 · (decide: person) Who follows what? → decided: Tomasz Michalik 2026-12-29 (in chat, recorded by the agent): design work in a session (prompts, deepening, plans) is the coding agent's, written for the person; the overseer only follows code changes that left the design behind, so a commit that changed an item's design with its code, a design-only commit, or drift under the threshold costs no model run; said: "if user prompts and docs are updated during design and creates plan, then primary model is responsible and writes for the user. If changes are written and updated due to code changes, then this should be the efficient follow through"
- [x] D2 · Triage cost? → decided: Claude (agent) 2026-12-29: one triage run per pass over short bundles (about 600 words each); `unsure` escalates

## Decision log

- 2026-12-29 (in chat, Tomasz Michalik): designed to D2 now that @drift-both is built; it asked how it would work,
  "how /which model and how it could track large changes/commits". Said: "finish @drift-both and design overseer".
