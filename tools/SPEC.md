# Anaxi scripts: specification

> **Status:** `anaxi.mjs` (the `anaxi` command: `anaxi <command>` is `anaxi-check <command>`; `watch`, `mcp`, `init`,
> `--version`, `--home`), `anaxi-check.mjs`, `anaxi-ci.sh`, `anaxi-init.sh`, `release.sh`, `lib/` and the plugin hooks
> (`../hooks/`) are built (`node tools/selftest.mjs` checks the scripts). `anaxi-render.mjs` is not. Not implemented yet in `anaxi-check`: N11 (needs git history
> per item), folder-level `anaxi.json` files, and `uses --json`. [TOOLING.md](../TOOLING.md) explains what each
> script is for.

Zero-dependency Node (≥ 18) scripts. They handle what is **structural**, which needs only the marks and the
settings. They never judge content: the semantic checks (N05, N07, N08, N12, N16, N17) belong to the agent.

Every command finds `anaxi.json` by searching upward from the working directory, stopping at the git repo's root
(outside a repo, below the home folder), so a stray `anaxi.json` higher up never claims the folders under it (defaults
apply if there is none), then layers profile → `anaxi.json` → folder files → item marks ([PROFILES.md §1](../PROFILES.md#1-where-settings-come-from)).
The docs are the markdown files matching `docs`, minus `ignore`, the questions file, the index, the output
folder, `node_modules`, `.git`, `.claude`, and any folder holding its own `anaxi.json` (a separate project).

## 1. `anaxi-check.mjs`

```bash
node anaxi-check.mjs status    [--focus now|next|later] [--about T] [--json]   # status table
node anaxi-check.mjs nudges    [@id | --all] [--diff BASE] [--json]            # what asks for action, NUDGES.md §4 order (designed-enough items have none)
node anaxi-check.mjs gate      @id                                             # exit 0 ready · 1 blocked (N09)
node anaxi-check.mjs questions @id [--level Dn]                                # core + project + item questions for this item
node anaxi-check.mjs questions --repeated | --skips                            # inputs for promoting and relaxing questions
node anaxi-check.mjs uses      @id                                             # what it uses; who uses it directly (one line); how many in all; then the tree (each item once; focus shown only when not now)
node anaxi-check.mjs index     [--out docs/INDEX.md] [--check | --path]        # write the index (TOOLING.md §4.2)
node anaxi-check.mjs check                                                     # syntax, settings and references; for CI
node anaxi-check.mjs new       NAME [--title T] [--small] [--in DIR]          # a TDD (or small item) from the template, @id and title filled
node anaxi-check.mjs file      <path> [--json]                                 # the code map: which items a code or config file belongs to
node anaxi-check.mjs outline   @id [--at Dn] [--json]                          # where each answer is: sections, lead-ins, links, words, first sentences
node anaxi-check.mjs context   @id [--at Dn] [--uses full|outline] [--history] [--json] # the item to a depth + each use once, at the level needed (--uses outline: direct uses as outlines, their questions left out and each part one line, the rest named); the gate
node anaxi-check.mjs supersede @old --by @new [--why W]                       # FORMAT.md §10: marks both sides
node anaxi-check.mjs retire    @id --why W [--date YYYY-MM-DD]                # dropped, no successor
node anaxi-check.mjs archive   @id [--why W]                                  # whole-file items only; moves to `archive`, rewrites links both ways
node anaxi-check.mjs restore   @id                                            # removes the marks (both sides) and moves back to archived-from
node anaxi-check.mjs delete    @id [--force]                                  # archived and committed only; appends a row to <archive>/RETIRED.md
node anaxi-check.mjs gate-files [--staged | FILE…] [--json]                   # the gate for files: exit 1 when held (--staged: per gate.commit)
node anaxi-check.mjs truth     [--staged] [--json]                             # do the docs still describe the code: N25, N33, N38 (@shared-hook); exit 1 only with gate.truth block
node anaxi-check.mjs doctor    [--json]                                        # is Anaxi set up right here: node, copies and versions, the pin, settings, hook, code roots, speed, disk (@doctor); exit 1 when something is broken
node anaxi-check.mjs roots     [--write] [--if-unset] [--json]                 # suggest code.roots and code.ignore from git's files; --write adds them to anaxi.json when it has none (@init-existing)
node anaxi-check.mjs decisions [@id | --all] [--who] [--json]                 # open questions by who decides and what each unblocks; --who: the answers to check (agent-ticked, agent-recorded, unrecorded), one line each; with --all or @id, every answer
node anaxi-check.mjs decide    @id N ("answer" | --accept) [--as NAME] [--dry-run]  # record a person's answer: exit 1 none/answered · 2 no name
node anaxi-check.mjs why       @id [--json]                                   # why it's like this: its why (D0), each answered question with the answer, who, when and the person's words (git flags too), its decision log, what it replaces, later:, what's still open
node anaxi-check.mjs upgrade   [--from X.Y] [--done] [--json]                  # after updating Anaxi (@upgrade): CHANGELOG's For your project lists (do/old/optional) for each release after the pin (or --from), oldest first, each old: mark's nudge found in the project (item, file:line) or ✓ none here, then doctor's lines that aren't ok; --done writes "anaxi": ">=X.Y" of the running version, only that key, and lists what's still old. N43 (info) when the pin's X.Y is older than the running one
node anaxi-check.mjs decisions --pending [--json]                             # answers given in the chat that wait to be recorded (@chat-answers)
node anaxi-check.mjs decide    --pending (--accept | --dry-run) [--as NAME]     # record every one, as answered in the chat: exit 2 without --accept or no name
node anaxi-check.mjs infer     @id [--json]                                    # what to draft an item's answers from: open questions, the project's decisions, its code, tests and README (@infer)
node anaxi-check.mjs round     [--theme T] [--all] [--json]                    # every open question with a proposal on one numbered sheet, project choices first; the numbering is kept in the git folder (@decision-round)
node anaxi-check.mjs heard     (@id SEL | --round SEL) --said "words" [--record] [--dry-run]  # the person's reply onto each chosen question (SEL: all, 1,3-5, all,-3); --record records them: exit 2 no words or no proposal
node anaxi-check.mjs upkeep    [--write] [--json]                              # fixed (stale index, chat answers), for the agent, for the person (@upkeep); --write does the fixes
node anaxi-check.mjs coverage  [--since REF] [--json]                          # code files no item covers, by folder, with the nearest item; built items' code: that matches nothing (@adopt)
node anaxi-check.mjs tour      [--area TOPIC] [--json] [--brief]               # the project for someone new to it, in reading order (@onboard, §8.1): exit 2 unknown topic
node anaxi-check.mjs where     "TEXT" [--json]                                 # the code files holding a text (lines, owners, the describing item first) and the design that quotes it: exit 1 nowhere · 2 no text
node anaxi-check.mjs plan      [NAME] [--all] [--open] [--json]               # build plans (@plan) and their ticks; --open or NAME: each open task with file:line, and under each slice what it holds back (a built item: only closing the plan) (exit 1 unknown plan)
node anaxi-check.mjs plan new  @a [@b …] [--name NAME] [--title T] [--dry-run] # a plan's skeleton from the design: exit 1 unknown item or file exists · 2 can't write
node anaxi-check.mjs plan close NAME [--dry-run]                          # built: yes on every verified item with its gates ticked; the plan done when all are (@build-state): exit 1 unknown plan
node anaxi-check.mjs plan reread NAME [--note "…"]                         # made: moves to HEAD, a dated line under Found on the way: exit 1 unknown plan · 2 no git
```

Human output is coloured on a terminal and wrapped to its width; `NO_COLOR=1` or a pipe turns colour off. Each
item ends with a `→ Next:` line, the first one or two actions in nudge order. `--json` is unchanged.
- `nudges` lists only what asks for action; an item designed enough (status `enough`) has no nudges. `nudges @id` for
  such an item prints `@id Dn 🎯 enough[ for now (full target Dt)]: nothing to do, stop.` and its caveats; for the
  project with nothing to do, `No nudges: nothing to do.` `anaxi_nudges` with an `id` adds that item's `status`.

- Every command takes `--dir DIR` (default: the current folder).
- `--diff BASE` re-reads the docs as they were at a git ref and reports only nudges that are new or changed
  since then. It uses today's settings and questions for both.
- `status --all` also lists superseded, retired and archived items; `status --json` has them in `inactive`, and
  the ids in `RETIRED.md` in `deleted`. Every item has `lifecycle`, `supersededBy`, `supersedes`, `retired`, `successor`.
- The lifecycle commands take `--dry-run`, edit only the marks (in the form they were declared), and never touch
  a file's other text except relative links to a moved file.
- `index --check` exits 1 if the file on disk differs from what would be generated; `index --path` prints where
  the index goes (used by the pre-commit hook).
- `status` prints the stage line under the header (`2 designing · 4 ready · 1 parked · runway 4 · ⚑ 1 for a
  person · ◆ 1 complex`) and, when any open question is a person's, `⚑ N decisions wait on a person; first @id #n`.
- `gate-files` asks `gateFor` for each file (markdown and `anaxi.json` are left out) and prints held files with their
  items and reasons, and `note:` lines for shared code an unready item plans. `--staged` takes the staged files, reads
  the docs from the index, counts a staged new file as new, skips branches matching `gate.spikeBranches` (default
  `spike/*`), and follows `gate.commit`: `warn` (default) prints and exits 0, `block` exits 1, `off` says nothing.
  With explicit files it exits 1 when something is held; 2 for errors. JSON: `{ "format": "anaxi/1", "held": [{ file,
  items: [{ id, title, file, depth, target, why }] }], "notes": [{ file, items }], "skipped": null | "spike" }`.
- `doctor` (@doctor) checks, in order: node (✗ below 18); the running copy and every other one the hook or CI could find
  (`$ANAXI_HOME`, `tools/anaxi`, `~/.anaxi/home`), `!` when versions differ; the pin (✗ unmet, `!` none); settings;
  the pre-commit hook (`!` missing, not executable, or unable to find Anaxi); `code.roots` (`!` unset, or N33's count);
  how long reading the project takes (`!` over 5 s); and the disk (`!` on a network share). Each `!` and ✗ carries
  its fix after `→`. Read-only.
- `roots` (@init-existing) suggests `code.roots` from the code files git knows (by extension), leaving out dot-folders,
  `tools/anaxi`, and folders that aren't the project's own source (`docs`, `archive`, `examples`, `explore`,
  `vendor`, `build`, …); test folders go to `code.ignore`. From each top folder with code it goes down while a folder
  has no code of its own and one child with code. Code right at the top gives `.`. `--write` adds `code` to
  `anaxi.json` only when it has no roots; `--if-unset` prints nothing when they're set.
- `drift [@id | --all] [--json] [--fail]` (@drift-both): per built item, what moved since it was checked (the baseline: the
  commit that last changed its `built:` line, from `git blame`; uncommitted, the end of the day it names): the code
  side (commits, lines, the 10 files changed most, `contract:` paths changed, commits left out by an `Anaxi:
  no-design-impact [@id …]` trailer) and the design side (commits that changed the item's file or a part's own section,
  not ones that only moved it; uncommitted changes). Without an id, only items where something moved. JSON `{ items:
  [{ id, title, drift: { side, since: { commit, day, by }, design: { commits, uncommitted }, code: { commits, added,
  removed, files, contract, skipped }, over } }] }`. `--fail` exits 1 when an item's code is over the threshold. With
  `"drift": true`, items carry the block as `changes` (`drift` holds N23's times), `status` shows `Δ12c` (and `↯` when
  over), and N26 is raised.
- `verify @id [--by agent] [--dry-run] [--json]` rewrites the item's `built:` mark to `built: yes (<today>[, agent])`
  (an old `built: partly` keeps its word, only the day changes; N40 still asks for the split);
  exit 2 for an item that isn't built. `--bundle [--words N] [--uses full]` writes nothing and prints one markdown read: the drift
  block, the code diff since the baseline (the stat, then whole files while the budget lasts, default 3,000 words,
  then how to see the rest), the design diff, the contracts (the item in full, at its target, never cut; each item it uses
  directly as one line per section, or with `--uses full` everything it uses in full; an item over half the budget as
  its outline and path; the first code hunk and the design diff cut to what's left)
  and what to do next. `anaxi_verify` (MCP) is the same: `{ id, bundle: true }` reads, without `bundle` it verifies as
  the agent.
- `drift --json` per item also has `code.byCommit: [{ sha, added, removed, files: [{ file, lines }] }]`,
  `design.shas` and `design.ownShas` (only the page itself and anchored parts' sections, not whole-file parts), so a commit that changed the code and the design together can be told apart (@overseer).
- `anaxi overseer --dry [--replay N] [--json]` (`tools/anaxi-overseer.mjs`, experimental, @overseer) needs no model and
  writes nothing. `--dry`: the jobs a pass would cut now, in order (contract, then over the threshold, then by how many
  items use it), cut at `maxJobs` with the rest held, each with its words for triage and for the agent; the built items
  it skips and why (followed through, no-design-impact, under the threshold, already judged, design-only); runs used
  today. JSON: `{ head, branch, follow, jobs: [{ id, kind: item | shared, why, commits, code: { commits, lines, files },
  contract?, ids?, files?, words: { triage, agent } }], held, skipped: [{ id, why }], runs, words, escalation, settings }`.
  `--replay N`: the last N commits on `follow`, first parent, oldest first, grouped into passes by `debounce`, using
  the items as they are now: `{ commits, from, to, passes, withWork, jobs, sharedJobs, triageRuns, agentRuns, words,
  skipped: { followed, trailer, under }, cappedDays, escalation }`; agent runs use the log's escalation rate, or 33%.
- `anaxi overseer --once [--json]` runs one pass (@overseer): in a worktree in `~/.cache/anaxi/overseer/<repo>-<hash>` (`$XDG_CACHE_HOME`; never under `.git`, where agent CLIs won't write) on `anaxi/upkeep`, rebased on
  `follow` (rebuilt from the head when that fails, its jobs `rejected`); closes plans whose boxes are all ticked; finds
  the jobs at `follow`'s head; one `triage` run (prompt on stdin; one line per job back); `holds` runs `verify --by
  agent`; one `agent` run per other job, its edit checked (only the item's files; no new check error; no change to
  depth, target, risk, built, code or uses, or to a decided question; each added line a `→ from code <day>` fact, an
  unchecked `→ proposed:` question, or an answer: an agent's, or a person's quoting words found in a commit message or a
  markdown file, wherever it is; elsewhere, any line, except in the why and the what, D0 and D1) or reset; one commit per job (`Anaxi-Overseer: @id <verdict> <head>` trailer); a verdict per job on
  `refs/anaxi/overseer`; a JSON line per run and per pass in `.git/anaxi-overseer.log`. Commits run the project's hooks
  (never `--no-verify`); a refusal, or an added line that looks like a credential (`SECRET` in `pass.mjs`), rejects the
  job. With `"edit": "items"` (default) the agent may edit only the item's own file; its parts are given as read-only. With `code.roots`, files no item
  covers added since the last `coverage` verdict (else the last 20 commits) are one `coverage:<folder>` job each, sent
  to `agent` without triage: it fills a `new --small` skeleton beside the nearest item (`source: code`, `built: yes`,
  `code:`, the why as proposed questions) or adds the files to a nearby item's `code:`; checked (only those files, no
  new error, every file covered, no `→ decided:`) and recorded `drafted`. Exit 1 when the pass failed
  (no `agent`, triage failed, another pass holds the lock). JSON: `{ ok, pass, head, mechanical, jobs: [{ id, verdict,
  ok, reason }], held, error }`.
- `anaxi overseer prompt @id`: the job's prompt (the rules and `verify @id --bundle`), paths from the repo's top, for
  the session's agent to do with the person; ends by saying to commit, or `verify --by agent` when it holds.
- `anaxi overseer review [@id [--code]] [--json]`: the jobs waiting on `anaxi/upkeep` (not already on `follow`, not
  merged or dropped since), one line each: item, verdict (or `stale` when its files changed on `follow` after it was
  cut), what it changed, the commits that moved it, its reason; with `@id` the code's stat (`--code`: its hunks)
  beside the design diff. JSON: `{ jobs: [{ id, verdict, sha, reason, from, judged, files, lines, stale }], hints }`;
  `hints` names items dropped twice with no merge between. `merge @id… | --all | --holds [--said "…"]` cherry-picks
  onto the current branch, oldest first: refused for a stale job, staged changes, or uncommitted changes to its files;
  a conflict is aborted and the job marked `stale` (the next pass redoes it); the trailer becomes `merged`.
  `drop @id… [--why "…"]` rebuilds `anaxi/upkeep` without them and records `dropped` (not redone until new code).
  A merge of several jobs is one commit, through the project's hooks (a refusal leaves the tree as it was and the jobs
  waiting); each job's diff is applied without the generated index. Only with `"apply": "auto"` are holds merged
  after `--once` (the main tree on `follow`, nothing staged, never with `CI` set).
- `anaxi overseer --setup [--agent CMD] [--triage CMD] [--follow BRANCH] [--ci github] [--no-hook] [--test] [--json]`:
  finds `claude`, `codex`, `opencode` on PATH, picks the first that isn't logged out when `--agent` isn't given (its
  non-interactive flags filled in), writes `overseer` in `anaxi.json` with `enabled: true`, writes the marked
  `# >>> anaxi overseer` block into the post-commit hook (where `core.hooksPath` points, else `.git/hooks`),
  `--ci github` writes `.github/workflows/anaxi-overseer.yml` (never a key), `--test` sends each command one tiny
  prompt, then prints `--dry --replay 20`. `--kick` (what the hook runs): with the overseer on and the branch `follow`,
  writes `.git/anaxi-overseer/stamp` and, unless a live pass holds the lock, starts `--once --wait` detached; silent.
  `--once --wait` holds the lock until no stamp is newer than `debounce`. No flag: the watcher (polls `follow` every 30
  s, then the debounce, then a pass); `--install` / `--uninstall` a login service (launchd on macOS, systemd --user on
  Linux). `--once --pr`: after the pass, push `anaxi/upkeep` and `refs/anaxi/overseer`, then `gh pr create` or `gh pr
  edit` with `review` as the body; holds aren't landed. With the overseer on, `status` prints `overseer: N waiting · R of
  M runs today · last pass HH:MM ok|failed`, the brief one line only for a failed pass or changes waiting, and `doctor`
  its checks (@overseer).
- `truth` (@shared-hook) prints N25 (a missing `code:` path), N33 (files no item owns) and N38 (a done slice not
  verified). `--staged` keeps to items whose doc or code is staged, a staged plan's items, and staged unowned files.
  `gate.truth`: `warn` (default) exits 0, `block` exits 1 when there is one. `--staged` also says, one line each, when
  staged code belongs to a built item whose file and part files aren't staged (@drift-both): `anaxi: <file> (+n)
  changes @id (built, checked <day>) without its design: if the design still holds, add "Anaxi: no-design-impact @id"
  to the commit message; else update <doc>`; a file in more than three built items is one line, `anaxi: <file> is
  shared code of @a, @b, @c +n: if this changes what one of them does, update that item's design`. JSON: `behind: {
  items: [{ id, title, doc, checked, files }], shared: [{ file, ids }] }`. It never changes the exit code;
  `gate.design: "off"` turns it off. The pre-commit hook runs `truth --staged`
  on every commit; `anaxi-init` writes the hook to `tools/hooks/` as a marked block and sets `core.hooksPath`, unless
  `.git/hooks` holds the project's own hooks (which `core.hooksPath` would switch off): then the block goes there.
  Explicit files exit 1 when any is held. No `anaxi.json`: exit 0, silent.
- `decide @id <n> ("answer" | --accept) [--as NAME] [--dry-run]` rewrites one question line, `- [ ]` → `- [x]` and
  `→ proposed: …` → `→ decided: <name> <today>: <answer>`; `--accept` takes the proposal as the answer. A proposal
  followed by `→ answered in chat: <name> <day>: "<words>"` becomes `→ decided: <name> <day> (in chat): answer; said:
  "<words>"`: the words once, and the day they were said. The name is `--as`, else `git config user.name`. It prints
  the line before and after. Questions are numbered from 1 in the order the item writes them, as `decisions @id` lists
  them. Exit 0 when written; 1 when there's no such question, or it's already answered; 2 when there's no name.
- `plan` lists plans in `plan.dir` (default `plans`, under the docs root; never read as design): name, status, ticks
  per slice and gates. `plan new` writes `<dir>/<YYYY-MM-DD>-<name>.md` (name: `--name`, else the first item's id)
  and never overwrites. The skeleton: front matter (`plan`, `items`, `status: active`, `made`: the short HEAD, or
  empty without git); `## Order` (waves by `uses:` among the chosen items, the critical path, parallel lanes);
  `## Slice 0 · Foundation` holding chosen items in `shared`; then `## Slice N · @id Title · <difficulty>` per item in
  order, each with a `>` line (criteria ids, `code:` paths from the repo root, the design doc), `⏳ not ready: <why>`
  when the gate holds it, a step per risk factor scored 2, a contract-first step per chosen item it uses, a
  `Write test:` task per criterion, a `🛑` gate (`plan.gates.unit`, else the criteria's `checks:`, else a
  placeholder) and a `✓ verify @id` task; `## Finish` with the other configured gates (or a placeholder) and a line
  pointing at `plan close`;
  `## Found on the way`. Criteria: an item's D1 bullets that don't start with an item reference, and its
  `Acceptance:` and `Done when …` sentences; `{#id}` and `→ checks: <path>` are read from them. Difficulty: the risk
  sum 0–8 as ①①②②③③④⑤⑤.
- A plan file: a slice is a `## Slice …` heading and belongs to the first `@id` in it; a task is any `- [ ]`/`- [x]`
  line outside code fences, at any indent; a breakpoint is a task starting `🛑`; a verify task starts `✓ verify`. Work
  tasks are the others. A slice is done when its work tasks are all ticked, and verified when its verify task is (one
  without a verify task, from before 0.13, is verified once done). `status` adds `▤ N plan(s) active: name done of
  total tasks` under the stage line and `▤ slices d/n done, v verified · tasks t/T` on each item in one (each count named, 2026-12-15); INDEX.md's Built column shows
  `▤ d/n` for an item building from a plan, and the plan line with links.
- `plan close NAME` (@build-state) sets `built: yes (<today>)` on each item of the plan whose slices are all verified
  and whose slice gates are all ticked, and says why for the others. It sets the plan's `status: done` only when every
  item is then `built: yes` and every Finish gate is ticked; otherwise it says what keeps the plan open. It keeps
  `code:`, and lists each item's as-built notes since `made:`. `--dry-run` writes nothing. Exit 0, 1 for an unknown
  plan.

## 1.1 `anaxi-ci.sh`

```bash
anaxi-ci.sh [--fix] [--base REF] [--gate "@a @b"] [--dir DIR]
```

Runs `check` (exit 2 on errors), then `index --check` (exit 1 if stale), or with `--fix` regenerates the index
and `git add`s it. `--base` prints the new nudges (never fails on them). `--gate` fails unless every listed item
is ready.

## 2. `anaxi-render.mjs` (optional)

```bash
node anaxi-render.mjs @id | @a,@b | --file GLOB | --about T | --focus F | --super
                       [--at Dn] [--refs-at Dn] [--follow N] [--used-by] [--no-canvas]
                       [--md | --html | --json] [--out FILE]
```

Selection and output order: [TOOLING.md §4.4](../TOOLING.md#44-a-rendered-document-anaxi-render-optional-not-built-yet).

## 3. Parsing

### 3.1 Declaring an item ([FORMAT.md §1](../FORMAT.md#1-declaring-an-item))

| Form | Recognized as |
|---|---|
| front matter | YAML at the top of a file with a `anaxi:` or `depth:` key. The item is the whole file; its title is the first `#` heading or the file name |
| tag line | one or more `>` lines directly under a heading, containing `depth:` |
| heading badge | inline code in a heading matching `` `@id` `` and/or `` `Dn` ``, `` `Dn → Dt` ``, `` `Dn enough` ``, `` `Dn 🎯` `` |
| comment | `<!-- anaxi: … -->` directly under a heading, same fields as a tag line |

If one heading has several forms, the fields are merged, and a conflict is reported by `check`.

**Parts** ([FORMAT.md §9](../FORMAT.md#9-parts-detail-kept-in-another-file)): front matter or a tag line with
`part-of: @id` and no `depth:` declares a part, not an item. The engine removes parts from the item list and adds
their sections (with `file`), checklist, `open:`, `uses:` and mentions to the host, which gets
`parts: [{file, line, anchor, title}]` (also in JSON output and as links in `INDEX.md`). A part's own heading is
its first section; a `` `Dn` `` badge on it sets that section's level. A part whose host doesn't exist is an error
(N15).

A heading badge **inside** an item declares a sub-item only if it has an `@id`, an arrow or `enough`/🎯
(`` ### Upgrade policy `D2 🎯` ``). A bare `` `Dn` `` there marks the section's level instead
(`` ### Rollout `D4` ``). Outside any item, a bare `` `Dn` `` declares an item.

In front matter, keys that aren't Anaxi fields (`author:`, `status:` and so on) belong to the team's template
and are ignored. In tag lines and comments, unknown fields produce a warning.

### 3.2 Fields

```
fields   = [ "@" id SEP ] field { SEP field }
SEP      = " · " | " | "
field    = "depth:" level [ arrow level | done ]
         | "risk:" n { "·" n }                       ; one score per rubric factor, 0–2
         | "target:" level [ "(" reason ")" ]
         | "about:" word { "," word }                ; free-form topics
         | "uses:" ref { "," ref }
         | "open:" text { ";" text }
         | "skip:" qid "(" reason ")" { "," qid "(" reason ")" }
         | "caveats:" text | "later:" text           ; trigger: "when @id reaches Dn"
         | "focus:" ("now" | "next" | "later")
         | "profile:" name
         | "part-of:" "@" id
         | "parts:" part { "," part }                 ; detail listed from the item's side (FORMAT.md §9)
         | "built:" ("no" | "yes") [ "(" date ")" ]   ; is it built; the day the code was last checked
         | "code:" path { "," path }                 ; where it is built: files or folders, relative to the item's file
         | "superseded-by:" "@" id [ "(" reason ")" ] | "supersedes:" "@" id { "," "@" id }
         | "retired:" date [ "(" reason ")" ]          ; date YYYY-MM-DD; a date or a reason is required
         | "archived-from:" path                       ; written by `archive`, read by `restore`
ref      = ( "@" id | "[" text "](" path ")" ) [ "(" level ")" ]    ; a link counts if its target is a tagged item
part     = ( path | "[" text "](" path ")" ) [ "#" anchor ] [ "(" level ")" ]   ; path relative to the item's file
level    = "D0" | "D1" | "D2" | "D3" | "D4"
arrow    = "→" | "->"
done     = "enough" | "🎯"
```

In front matter, the same fields are YAML keys; lists may be YAML lists. Icons in [FORMAT.md §2](../FORMAT.md#2-badges-and-icons)
are read as the words they stand for. Unknown fields are kept and reported by `check` as warnings, so the method
can grow without breaking older scripts.

### 3.3 Inside an item

- **Sections:** each heading below the item gets a level by explicit mark, then heading name, then the
  section above ([FORMAT.md §4](../FORMAT.md#4-what-level-a-piece-of-content-is-at)), with `sections` from
  `anaxi.json` added to the name table.
- **Canvas:** sections mapped to `canvas`, headings with 🎨, or content after `<!-- canvas -->` until the next
  heading of the same or a higher level.
- **Checklist:** `- [ ]` and `- [x]` lines, anywhere in the item outside the canvas. An optional `Dn ·` prefix
  gives the level; text after `→` is the answer. A sub-item's lines belong to the sub-item.
- **Mentions:** `@id` and links to tagged items in body text.

### 3.4 Questions

`questions.mjs` reads the table under `### Core` in [QUESTIONS.md](../QUESTIONS.md) (columns: ID, Question, Why it
matters; the level is the ID's prefix), then the project file ([QUESTIONS.md §5.1](../QUESTIONS.md#51-project-questions)):
`## Added` lines (`[**ID**] · Dn · question [· when: topics] [· why: text] [· opt]`) and `## Changes to core`
lines (`reword:`, `skip-all:`), and `## Principles` (shown by the skill, not checked). Profile `"core"` changes are applied before the project's.

## 4. Structural rules

| Rule | Computed as |
|---|---|
| target | `target:` if present; else the sum of `risk:` through the thresholds (after `rubric.floors`); else `Dt` from `Dn → Dt`, or `Dn` from `Dn enough`. Then raised by `targets.min` and matching `rules`, lowered by `targets.max`, and raised to n if any item has `uses: @this (Dn)`. If `risk:` and the written `→ Dt` disagree, `check` warns |
| effective | min(target, focus cap, stage cap) ([METHOD §3.1](../METHOD.md#31-effective-target-what-is-needed-now)) |
| open | `open:` entries, plus unchecked checklist lines at a level ≤ effective. Lines with no level always count |
| current | the claimed `depth:`, capped at **shown**: the highest level n with every level 0…n written. A level is written when the item's blocks at that level (its headings' sections and `**Why.**`-style lead-ins, parts included, headings and marks not counted) hold at least `nudges.levelWords` words (default 10; 0 turns this off). A sub-item uses its parent's words for a level it doesn't write itself. An item with no levelled text at all is `unmarked`: every level counts as empty, so current is nothing and N05 says
how to mark it (a sub-item still leans on its parent). `nudges.levelWords: 0` turns measuring off: current = the claim. **deepest** is the deepest written level, gaps allowed |
| N01 | current < effective |
| N02 | for each `uses:` ref: required = the `(Dn)` given, else the target's full target; fires when current(target) < required. `block`, or `info` when this item is `focus: later`. The used item gets an info line listing who waits |
| N03 | open is not empty |
| N06 | max(current, deepest) > effective (canvas and history never count) |
| N22 | shown > claimed: info, content past the claim |
| who decides | a question's `(decide: person\|anyone)`, else `decideBy[level]` (default D0 and D1 person), else anyone; open entries carry `decideBy` |
| N28 | info, no item: the runway (items at stage ready) is 0 while any item is designing |
| N29 | info: a checked question a person decides, answered by a name ending in `(agent)` |
| N30 | info: a plan that isn't dropped is `status: done` or has every task ticked, and an item in it (front matter `items:` or a slice) isn't `built: yes`; the message points at `plan close` |
| N33 | `code.roots` set: the files under the roots (`git ls-files --cached --others --exclude-standard`, or a walk skipping dot-folders and `node_modules` outside git) minus `code.ignore` globs that no item's `code:` covers; one nudge with the count and the first three; `files` lists them all. warn, or `code.unmapped` |
| N35 | info: in an active plan, a done slice has an unticked `🛑` gate, or every slice is done and `## Finish` has one |
| N38 | warn: in an active plan, a done slice's `✓ verify` task isn't ticked |
| N39 | `anaxi` set in `anaxi.json` and the running version (`.claude-plugin/plugin.json`) doesn't meet it (`>=X.Y[.Z]` or an exact `X.Y.Z`), or it can't be read; first in every report: `status` prints it under the header, `check` as a warning. warn |
| N31 | an item in an active plan with `made:` has commits to its file or part files in `made..HEAD` (inside git only) that change more than bookkeeping: a commit whose changed lines are all `code:`, `built:` or `made:` lines, `## As built` or an as-built note (`- YYYY-MM-DD · …`), or blank, doesn't count. warn while a slice of the item has unticked work tasks, else info. `plan reread` clears it |
| plan | per item, from the newest active plan that has a slice for it (else the newest done one; dropped plans never count): `plan: { name, file, status, done, total }`, the ticks of its slices |
| stage | derived, never set: superseded or retired (not current); `built: yes` → drifting with N23, else built; started in an active plan → building; `focus: later` below the full target → parked; below D1 or unmarked → idea; gate ready → ready; else designing. `highlights`: `person` (open person questions), `complex` (risk sum ≥ 6, or the top level as target), `drift` |
| N23 | `built: yes`, `code:` set, inside git: the last change (uncommitted = now, else the last commit) to the item's file and part files (for a part with an anchor, or a section item, only its heading's lines, up to the next heading at its level or above, through `git log -L`) is newer than the last change to its code paths, and its local day is after the `built:` date if one is given. A pure rename (git's R100, staged or committed) isn't a change, and the commits before it count for the file where it is now |
| N24 | `built: yes`, and current < the full target |
| N25 | `built: yes`, and a `code:` entry (relative to the item's file) matches nothing: a path that doesn't exist, or a glob with no file |
| code map | a file belongs to an item when one of its `code:` entries equals it, is a folder above it, or is a glob (`*`, `**`, `?`) matching it; many items can cover one file. Drift for a glob uses git's `:(glob)` pathspec |
| N05 (structural part) | shown < claimed: the message names each level up to the claim with nothing written; or the item claims D0 and every D0-mapped section is empty (HTML comments don't count). The rest of N05 (is it *answered*, not just written) is the agent's |
| N09 | gate fails when current < the **full** target, anything is open (any level), a `uses:` item isn't deep enough or doesn't resolve, or there is any other `block` nudge |
| N10 | a `later:` trigger `when @x reaches Dn` where current(@x) ≥ Dn |
| N11 | git: the last commit touching @x's section is newer than the commit that set this item's `enough` |
| N13 | a heading inside `docs` with more than 80 words and no item above it (`nudges.untaggedWords` in `anaxi.json`) |
| N14 | no `risk:`, no `target:`, and `depth:` has no `→ Dt` or `enough` (`Dn enough` sets target = Dn) |
| N15 | an `@id` in `uses:` or `later:` that nothing declares, or a link in `uses:` to an untagged target |
| check | errors: unreadable depth, risk or target; duplicate `@id`; a `uses:` that doesn't resolve; `skip:` or `skip-all:` without a reason; a change to a core question that doesn't exist. Warnings: risk and the written target disagree; `enough` below the target; a heading badge and a tag that disagree; unknown fields; the wrong number of risk scores |
| lifecycle | archived if the file is under `archive`; else superseded if `superseded-by:`; else retired if `retired:`; else current. A section item inherits a non-current parent's state. Non-current items are left out of `items`, targets, caps, N01–N06 and the status table; they're in `inactive`. The successor follows `superseded-by:` until a current item |
| N18 | a current item's `uses:` resolves to a non-current item (instead of N02) |
| N19 | `superseded-by: @x` where @x doesn't say `supersedes:` this id, or names a deleted id; `supersedes: @x` where @x doesn't say `superseded-by:` this item |
| N20 | a non-current item with anything open |
| N21 | an archived item with neither `superseded-by:` nor `retired:`; a declared id that `RETIRED.md` lists |
| gate (lifecycle) | a non-current item is never ready (the reason names its successor); a `uses:` that resolves to a non-current item fails the gate |
| status | ⛔ blocked (an N02 block) · ⏸️ `focus: later` · ✂️ over-documented (N06) · ⬇️ go deeper (N01) · ❓ open, or no target · 🎯 enough, in that order |

## 5. JSON output

`status --json` and `nudges --json`:

```json
{
  "format": "anaxi/1",
  "settings": { "profile": "mobile", "stage": "pre-build" },
  "items": [
    { "id": "@recurring", "title": "Recurring tasks", "file": "features/recurring-tasks.md", "line": 1,
      "declared": "front-matter", "depth": "D2", "target": "D3", "effective": "D3", "risk": [2, 1, 1, 1],
      "about": ["data", "async", "ui"], "focus": "now",
      "uses": [{ "id": "@scheduler", "path": "shared/scheduler.md", "required": "D3", "actual": "D2" }],
      "open": [{ "text": "What happens to an occurrence in a DST gap?", "level": "D3", "source": "checklist" }],
      "sections": [{ "heading": "Proposed design", "level": "D2", "by": "name", "line": 24 },
                   { "heading": "Appendix: sketches", "level": "canvas", "by": "name", "line": 61 }],
      "caveats": "weekly and monthly only",
      "later": [{ "text": "custom recurrence rules", "trigger": null }] }
  ],
  "nudges": [
    { "code": "N02", "severity": "block", "item": "@recurring", "message": "uses @scheduler, which is at D2 of its target D3" }
  ]
}
```

Items also carry `stage` and `highlights`, and `status --json` has `stages: { counts, runway, debt, person, complex }`.
Items in a plan carry `plan: { name, done, total }` and `build: { plan, slices, done, verified, started }`; `status
--json` and `plan --json` have `plans: [{ name, file, status, made, items, slices: [{ title, item, done, total, gates:
{ done, total }, work: { done, total }, verify }], done, total, gates }]` (`verify`: true, false, or null without one).
The format is versioned. Add fields; don't rename them.

## 6. Exit codes

| Code | `anaxi-check` | `anaxi-render` |
|---|---|---|
| 0 | clean, or ready (`gate`) | rendered |
| 1 | blocked (`gate`), or `block` nudges (`nudges`) | — |
| 2 | syntax, settings or reference errors | unknown root, or a parse error |

## 7. Plugin hooks

`hooks/hooks.json` wires five Node scripts. They read Claude Code's hook JSON on stdin, import `tools/lib/`
directly, and exit 0 whatever happens: a hook never fails a session or an edit, and never refuses one (2026-12-04).
The session-start and PreToolUse scripts call `tools/lib/guard.mjs`, the rules every agent shares: `anaxi guard
edit|bash|brief --agent claude|codex|opencode` is the same, for Codex's hooks and OpenCode's plugin (@adapters).

| Hook | Script | Does |
|---|---|---|
| `SessionStart` | `hooks/session-start.mjs` | when `anaxi.json` is found upward from `cwd` and `hooks.sessionStart` isn't `false`: prints `tour --brief` (the orientation, then the status head and the items that aren't built; the whole status table if that fails; no colour, at most 40 lines) and the commands; stdout becomes session context. Also writes the plugin's folder to `~/.anaxi/home` for the git hook |
| `PreToolUse` (`Write\|Edit\|MultiEdit\|NotebookEdit`) | `hooks/before-edit.mjs` | **the hard gate** (`hooks.gate`, default on): a non-markdown file that a current item maps in `code:`, where the item isn't `built: yes` and its gate isn't ready (`gateFor` in `lib/engine.mjs`), and it isn't an existing file a built item also maps (shared code is never held), gets a warning, once per session for the same items (`$TMPDIR/anaxi-gate-<session>.txt`): `additionalContext` (never `permissionDecision`) with each item, its depth, target and gate reasons, and to bring the design up to date in the same change. On an item it holds, a doc edit that ticks a person's question, adds one already ticked, makes one anyone's, or removes one so the gate would open, warns and points to `→ proposed:`; so does an `anaxi.json` edit that turns the gate off, makes held person decisions anyone's, or stops `gate.commit: block` blocking (@decided). Finds the project from the file, else `cwd`. Any error says nothing |
| `PreToolUse` (`Bash`) | `hooks/before-bash.mjs` | warns on a command running `anaxi decide` or `anaxi-check decide` (a person's answer), read without its quoted text and heredoc bodies, in a project with the gate on, except `decide --pending` without `--as`, which records answers the person gave in the chat with their words (@chat-answers). The edit hook likewise says nothing when an agent ticks a person's question on a held item when the answer reads `(in chat): …; said: "<words>"`. Also, a `git mv` or `mv` whose source is, or holds, a path in an item's `code:`: `additionalContext` naming those items and the new path, never a denial (@code-roots) |
| `PostToolUse` (`Edit\|Write\|MultiEdit`) | `hooks/after-edit.mjs` | finds the project from the edited file, else from `cwd` (the design folder needn't be above the code). **A code or config file** that items cover in `code:` (`hooks.codeMap`, default on): once per file per session (`$TMPDIR/anaxi-codemap-<session>.txt`), the items it belongs to with depth, built state, drift, readiness, their doc and contract links (relative to `cwd`), and a request to check the change against them. **A code file under a code root that no item lists** (@code-roots): once per file per session, that it belongs to no item, with the items whose `code:` shares the longest folder prefix as candidates. **A markdown file** (`hooks.afterEdit: true`, default off): the errors for that file and the nudges of the items it holds or is a part of. **A build plan** (a file in `plan.dir`, always): once per slice per session (`$TMPDIR/anaxi-verify-<session>.txt`), each slice of that plan that is done and not verified, with what to do (@build-state). All as `additionalContext` |
| `Stop` | `hooks/stop.mjs` | `hooks.stop: true` only: done, unverified slices of active plans, once per slice per session (`$TMPDIR/anaxi-stop-<session>.txt`), as `systemMessage` for the person; never `decision` |

`anaxi-init.sh --plugin` (run by `/anaxi:init`) is `--no-vendor --no-skill` with plugin wording.
`release.sh VERSION [--push]` refuses a dirty tree or a version with no CHANGELOG entry, runs the self-test, the
example's CI and `claude plugin validate --strict`, writes the version to `.claude-plugin/plugin.json`, commits,
and runs `claude plugin tag`.

## 8. Reading, the reader and the MCP server

### 8.1 Reading an item

**Blocks** (`lib/read.mjs`). An item's lines are its whole file after the front matter, or its heading down to
the next heading of the same or a higher level, then each part's. They split into blocks (`heading`, `para`,
`list`, `table`, `code`, `mark`), each with a level: a heading's is its section level; a paragraph starting with a
level's name as a bold lead-in (`**Why.**`, `**What.**`, `**Shape.**`, `**Contract.**`, `**Build.**`, plus the
project's own level names) sets its own, and a paragraph with several is split at each; other blocks inherit.
A wrapped list line continues its item. At depth n a block shows when its level ≤ n, the canvas and history only
on request, and unlevelled text always; deeper never shows less, and nothing is lost (self-tested).

**Outline** (`outline @id [--at Dn]`, `anaxi_outline`). One entry per heading and per lead-in, from `blocks`, each with
`level`, `label`, `file`, `line`, `anchor` (the heading's; a lead-in takes the heading above it), `link`, `words` (up to the
next entry) and `first` (its first sentence, at most 160 characters); up to `--at`; parts included. A whole-file item's
own title is left out when nothing is under it. `anaxi_outline` adds the item's checklist with answers.

**Tour** (`tour`, `anaxi_tour`, the reader's Start here; `lib/tour.mjs`, @onboard). The project for someone new to it,
from the model: `project` (`about`: the first paragraph of the design folder's README.md, else the repository's; `from`;
`stage`; `counts` by state), `groups` (shared items first, then topic groups by their first `about:`; inside each, and
between groups, by `uses:` rank, the longest chain below an item; each item with `id`, `title`, `line` (the first
sentence of its D1, else D0, as the outline cuts it), `state` (built, building, ready, designing, parked, drifting),
`file`, `rank`), `walks` (title, file, line, steps, items), `code` (`roots`, `files`, `covered`, `uncovered` folders,
`outside`: top-level folders with code that no root holds, `byGroup`; empty when `code.roots` isn't set), `develop`
(a shared item's heading or lead-in matching Develop, Run, Test, Setup or Getting started, with up to 15 lines of its
text; an empty or `(placeholder)` one doesn't count), `caution` (drifting, building, unbuilt, parked, and decisions
waiting on a person), `missing` (`walks`, `develop`, `coverage`), `others` (§8.4) and `cost` (§8.6; not with
`--brief`). `about` is at most 600 characters and `line` 160. `--area` keeps the items about that topic; a topic no
item has exits 2, and the message lists the topics. The text has the same sections in order, a heading each; a section
with nothing to say is one line saying so.
`--brief` prints the session brief: the status head, then the orientation (the project line, a line per group, the
code, what not to rely on, where to run it), then the rows of items that aren't built.

**Context** (`context @id`, `anaxi_context`). The item at `--at` (default: its target), then each item it uses,
transitively and once each, at the `(Dn)` asked for or that item's target, then the gate. A superseded or retired
item is replaced by its successor, with a note, unless `--history`.

### 8.2 anaxi-watch

`GET /` the page · `GET /api/model` the model (`anaxi/1`: items and inactive items with their
blocks, gate, `shown` depth and `related` list, the doc `files`, deleted ids, nudges, errors, levels). `related` holds
`{ key, kind, level?, blocked? }` for each connection, both ways: `uses`/`used-by` (with the level needed and whether it
blocks), `mentions`/`mentioned-by` (an `@id` in the committed text that isn't already a use), `changed-with` (an `@id` in a
decision log: the changes went together; the same both ways), `supersedes`/`superseded-by`, and
`inside`/`contains` for sub-items; and `role`: `feature`, `shared` (in `anaxi.json` `shared`) or `foundation` (shared, using
nothing current). Items also carry (@reader-visuals) `build` (as in `status --json`, or null), `asBuilt` (the notes),
`codeExists: [{ path, exists }]` and `decisions: { open, decided, person, pending }`; `plans[].slices` carry `{ title,
item, work, verify, gates }`; `settings.diagrams` is false when `reader.diagrams` is. · `GET /diagrams.js`, `GET
/vendor/mermaid.min.js` (Mermaid 11.4.1, MIT, loaded only by a page with a mermaid block; cached) · `GET /events`
server-sent `change` after a save (`fs.watch`, debounced). Binds 127.0.0.1; GET only; never writes.

A ` ```mermaid ` block in a doc is drawn in place (`securityLevel: "strict"`), with an enlarge view (wheel zoom, drag
to pan, Esc); a label naming an item (`@id`) links to it and previews it. The item page's right pane starts with a
build card: the plan's slices (done, verified), each `code:` path (✓ exists, ✗ gone once the item is started or built,
○ planned before that), the as-built notes and the questions decided, open, for a person and from the chat.

`walks` (@system-view): `[{ item, file, line, title, kind, source, steps: [{ n, text, items }] }]`, one per ` ```mermaid `
block outside the canvas and decision log whose diagram is a `sequenceDiagram` (a step per message) or a
`flowchart`/`graph` (a step per edge, in the order written; `A --> B --> C` is two) and names at least one item
(`@id` in a participant alias, a node label or the step's text); `title` is the nearest heading above it.
`#/system` shows the items in zones by their first `about:` topic (folded past 40 items), `uses:` as lines, each
coloured built / building / ready / designing, with ⚑ and ✎; `#/system?walk=<file>:<line>` plays a walk-through: the
step's message or edge lights up in the drawn diagram (matched by index), its items in the zones, and a panel shows
each item's first D1 sentence and build state. ◀ ▶ and the arrow keys step; ▶ and space play every 1.5 s, except
under `prefers-reduced-motion`.

### 8.3 anaxi-mcp

MCP over stdio (JSON-RPC 2.0, one message per line): `initialize`, `tools/list`, `tools/call`,
`ping`. The project is `--dir`, else `$CLAUDE_PROJECT_DIR`, else the working folder, or a tool's `dir` argument.
`anaxi_board` includes the active plans, and an item's brief its `plan`. Tools: `anaxi_tour` (the tour as text, or `json: true`; `area`), `anaxi_status`, `anaxi_nudges`, `anaxi_gate`, `anaxi_questions`, `anaxi_context`, `anaxi_outline`, `anaxi_related`,
`anaxi_uses`, `anaxi_for_file`, `anaxi_where` (`text`, `json`), `anaxi_why` (`id`, `json`), `anaxi_batch` (`calls: [{ tool, args }]`, at most 10, read-only: `anaxi_index` and `anaxi_batch` refused in place; one heading per result, JSON compact; the docs read once), `anaxi_index`. Every call re-reads the docs, except within a batch. Errors (no `anaxi.json`, unknown id) come back as tool results with `isError`. `anaxi_related` returns the
same list as the reader (`related` in `lib/engine.mjs`), each entry with the other item's id, title, file, depth, shown
depth and status, sorted by kind, plus the item's `role`. Only
`anaxi_index` writes, and only the configured index file (`check: true` writes nothing; an unset `index` is an error).


### 8.4 Other docs

The project's other docs (@other-docs) are the markdown files git knows in the repo (tracked or untracked, not
ignored) that aren't an item's file or part, a plan, the index, the questions file or under the archive, outside
`node_modules` and outside any folder with its own `anaxi.json`. `"other": false` in `anaxi.json` turns them off;
`"other": { "ignore": ["vendor/**"] }` leaves some out (globs from the repo's root). They are read, never written,
never checked and never counted as design; everywhere they show, they carry the same words: "not part of the design:
Anaxi reads it to point you there, and doesn't keep it up to date".
- `where "TEXT"` (and `anaxi_where`): after the design, `In other docs (…):` with `file:line · section` and the
  snippet; JSON `other: [{ file, line, snippet, section }]`, `more.other`.
- `outline FILE` (and `anaxi_outline` with a path as `id`): the doc's headings, `#`-depth, words, line and first
  sentence; JSON `{ doc, other: true, note, outline: [{ label, depth, file, line, anchor, link, words, first }] }`.
  A path that is an item's file outlines the item, as before.
- `tour`: `## Other docs`, up to 15 as `- file: title. first sentence`, then `… N more`; JSON `others: [{ file,
  title, first, words }]` (paths from the repo's root). The session brief has one line: how many, and the first four.

### 8.5 One place per fact

N44 (`info`, per item and reference doc, @one-place). Reference docs are the files items list as parts, minus item
files. An item's units at D3 and deeper (paragraphs, each list item, each table row, each code block; in the item's
own file) with 15 or more content words (4+ letters, minus common words) are compared with the reference docs' units
of 8 or more; a pair counts when they share 30% of their content words or more (shared ÷ all of both). Message: `its
contract says again what <file> says (<n> passages: <line> ↔ <file>:<line>, …): keep it in one place, the reference
doc, and point to it (parts: [<file>#<section>]), or cut it from one side`. JSON adds `ref` and `passages: [{ line, at,
anchor, same }]`. The project's other docs are never compared. Off with `nudges.off: ["N44"]`.

### 8.6 The cost of a change

`anaxi cost [--last N] [--json]` (@change-cost): the last N commits (default 50, no merges) from `git log --numstat`
at the repo's root. Each file is design (an item's file or part, a plan, `anaxi.json`, the questions file), other
docs (any other markdown), code (a code extension, as `roots`) or other; the generated index isn't counted, and a
rename counts where it went. Prints files and lines a change per kind, design lines per 100 lines of code, how many
code changes also changed the design, and the newer half against the older (with 10 changes or more). JSON: `{ format,
last, all, newer, older, changes: [{ hash, day, subject, files, lines }] }`, each summary `{ changes, from, to, files:
{ design, docs, code, other, all }, lines, designPer100Code, codeChanges, inStep }`. The tour has it as one line
(`## Keeping it up`); the session brief doesn't run git for it. Outside git: `Not a git repo: nothing to measure.`
