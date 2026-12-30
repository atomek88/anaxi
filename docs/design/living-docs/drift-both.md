---
anaxi: "@drift-both"
depth: D3
risk: 2·1·1·1
about: [living-docs]
uses: ["@built", "@engine", "@check", "@mcp"]
focus: now
built: yes (2026-12-29, agent)
code: [../../../tools/lib/git.mjs, ../../../tools/lib/keepup.mjs, ../../../tools/lib/engine.mjs, ../../../tools/anaxi-check.mjs, ../../../tools/anaxi-mcp.mjs]
supersedes: ["@reverify"]
---
# Drift in both directions

**Built** in three steps: the per-part fix for N23 (0.11, 2026-11-09); the pre-commit warning, on by default
(0.18.1); and the rest (0.19, 2026-12-29): the counting and N26, opt-in, and `drift`, `verify`, `verify --bundle` and
`anaxi_verify`, which work whether or not it's on.

**Optional.** Decided 2026-11-09: two-way drift is an opt-in job, not core. A project turns it on with `"drift": true`
in `anaxi.json`, or runs `anaxi-check drift --fail` as a job in its own CI, if it has one. Off, Anaxi behaves as in
0.11: N23 one way, and no extra git reads on `status`, the reader or the pre-commit hook. Anaxi's own repo opts in
for its internal CI, which isn't shipped to other projects.

**Why.** Docs usually go stale because the code moves on and nobody touches the doc. Today N23 fires only when the
design changed after the code (`builtNudges` returns when `docT <= codeT`), so an item marked `built: yes` can take
40 commits of code and still show ✓. Living docs need to stay in step whichever side moved.

**What.** A built item has one baseline, the day it was last checked (`built: yes (2026-10-31)`). Everything that
changed after it is drift: the design changed (the code may need to follow, N23 as now), the code changed (the
design may need to follow, N26, new: "12 commits, +340 −90 in `src/recurring/` since checked"), or both (one
warning: reconcile). The same act settles any of them: someone checks the two still agree and writes the day
(`anaxi-check verify @id`), or edits the side that's behind. Before that, `verify @id --bundle` hands whoever
checks everything they need in one bounded read: what changed on each side since the baseline, and the contracts
it must still meet. The code side is
measured, not just flagged: commits and lines since the baseline always show; a warning only past a threshold; an
optional `contract:` subset of `code:` warns on any change; a commit trailer `Anaxi: no-design-impact` leaves a commit
out. When opted in, the engine computes it from git for every surface: status, the reader, MCP. The pre-commit
hook warns when a built item's code changes without its doc; it never fails the commit, and nothing runs on pull
requests (Anaxi stops at git, @gate-everywhere). Done when an item whose code moved past the threshold shows N26 in status, the
index, the reader and `anaxi_status`, and `verify` clears it; and an agent given only `verify @x --bundle` on a
drifted item either clears it or leaves proposals, with no other reads. Out of scope: judging whether a change matters; that's
the person or agent who checks.

**Shape.** History moves out of the engine into `tools/lib/git.mjs` (the clock, commit counts and line stats per
path set since a time, the commit that last changed a line), shared with @time-machine. The engine
keeps the rule: `builtNudges` compares both sides against the baseline and adds N26. `anaxi-check verify @id
[--by agent]` is the only writer: it rewrites the item's `built:` mark with today's day. The pre-commit hook gains
one step (staged files → items via the code map → a warning for built items whose doc isn't staged). Chosen over
counting only commits (a one-line rename and a rewrite look the same) and over per-commit review (too much noise).
The bundle is `git.mjs` (the diffs) plus `bundleContracts` (the contracts: the item in full, each item it uses
directly as its outline; `--uses full` gives whole texts), cut to a word budget → from code 2026-12-29; chosen over handing agents raw `git log` (unbounded) and over re-reading the whole
item set. The risky part is noise: per-file drift already fired falsely four times on Anaxi's own docs (an edit to SPEC.md
outside an item's section counted for it), so per-section drift for parts is part of this item.

**Contract.** *Marks.* `built: no | yes [(YYYY-MM-DD[, agent])]`; `, agent` means an agent checked it last.
`contract: [paths]` is optional, and each entry must equal or sit under a `code:` entry (`check` warns otherwise).
*Baseline.* The commit that last changed the item's `built:` line (`git blame --porcelain -L`). If that line isn't
committed, the baseline is the end of the day it names. With no day and no commit, there's no drift, only N23 as it is
today. *Design side.* Commits after the baseline that touch the item's file, plus uncommitted changes to it. A part
(`parts: [file#anchor]`) counts only when a change touches the lines from its heading to the next heading at the same
or a higher level: `git log -L <start>,<end>:<file>` for commits, `git diff -U0` hunks for uncommitted changes.
*Code side.* `git log --numstat <baseline>..HEAD` over the code paths, plus `git diff HEAD --numstat`. A commit with
an `Anaxi: no-design-impact` trailer is left out (`Anaxi: no-design-impact @a @b` leaves it out for those items
only). Test files count. Globs in `nudges.drift.ignore` are left out.
*Opt-in.* `drift` in `anaxi.json`, default `false`. When it's off, `drift` and `verify` still work on request, and nothing else reads git for drift. *Thresholds.* Settings: `nudges.drift: { commits: 5, lines: 200, ignore: [] }`. The code side is over the threshold
at `commits ≥ 5` or `added + removed ≥ 200`, or on any counted change to a `contract:` path.
*Nudges.* Design side only: N23, as before. Code side over the threshold, or both sides: N26, one warning
([NUDGES.md](../../../NUDGES.md#readiness-and-change)).
*Commands and JSON.* `drift`, `verify`, `verify --bundle`, `anaxi_verify`: [tools/SPEC.md §1](../../../tools/SPEC.md#1-anaxi-checkmjs).
What the checker does with a bundle (verify; a fact edited `→ from code <day>`; a proposal for behaviour or a
decision): the skill.

The skill and `anaxi_verify` always pass `--by agent`. *Pre-commit* (on by default, built; `gate.design: "off"` turns it off; its lines and JSON: [tools/SPEC.md §1](../../../tools/SPEC.md#1-anaxi-checkmjs), `truth`). Staged code → items through the code map → built items whose
file and part files aren't staged: one line each, one per file for shared code (in more than three built items). The
trailer it suggests is the one the counting leaves out. It never fails the commit.
`anaxi_status` rows carry `drift`.

## As built

- 2026-12-29 · The clock stays in the engine; `tools/lib/git.mjs` holds only the drift measure and the bundle. Moving
  the clock out would touch every surface for no change in behaviour.
- 2026-12-29 · The block is `changes` on items and in JSON (`drift` already holds N23's two times, and the stage
  reads it); `drift --json` names it `drift`.
- 2026-12-29 · On the design side, a commit that only added the file at its path (a move: the baseline, from blame, is
  older) doesn't count.
- 2026-12-29 · The bundle gives the item in full and each item it uses directly as one line per section; whole
  texts of everything it used reached 35,000 words on this repo, past the 3,000 budget. `--uses full` keeps them.
- 2026-12-29 · An item over half the budget comes in the bundle as its outline plus where to read it; a file's diff,
  and the design diff, are cut to what the budget leaves (at least 300 words) with the `git diff` to run for the
  rest. `anaxi_verify` has no `uses` argument, so agents get the outline form → from code 2026-12-29.
- 2026-12-29 · `verify` and the baseline also read an old `built: partly` line (the day changes, the word stays; N40
  still asks for the split): on carpe-diem every built item had one.
- 2026-12-30 · `design.ownShas`: the commits that changed the page itself or an anchored part's section. The commit
  warning and the overseer use it: a README the page links to (a whole-file part), staged or committed with the code,
  is a design change for N23 but doesn't say the page still holds.
- 2026-12-29 · On this repo, with drift on, 35 of 42 built items show moved code and 24 are over the threshold: most
  share `tools/anaxi-check.mjs` and `tools/lib/engine.mjs`. That is why it stays opt-in.

## Open questions

- [x] D0 · (decide: person) Core, or optional? → decided: Tomasz Michalik 2026-11-09 (in session: "this should be an optional ci job", recorded by the agent): optional; off by default, `"drift": true` or `anaxi-check drift --fail` in a project's own CI; `focus: next`

- [x] D1 · (decide: person) May an agent settle drift (run `verify`, write the `no-design-impact` trailer), or only a person? → decided: Tomasz Michalik 2026-11-07 (in session, recorded by the agent): an agent may, and it's recorded: an agent's `verify` writes `built: yes (2026-11-07, agent)`, status and the reader show agent-checked items apart, and a person's check replaces it. Anyone may write the trailer; `anaxi-check drift` lists those commits (`since` later, @time-machine)
- [x] D2 · (decide: person) Add the `contract:` mark, a subset of `code:` where any change warns? → decided: Tomasz Michalik 2026-11-07 (in session, recorded by the agent): yes, optional; the cheapest signal that the D3 text is wrong, and most items won't need it
- [x] D2 · The baseline is a day, so code changed later that same day is missed. → decided: Claude (agent) 2026-11-09: the commit that last changed the `built:` line is the exact baseline; the day is for people, and is used only while that line isn't committed
- [x] D2 · Default threshold, and do test files count? → decided: Claude (agent) 2026-11-09: 5 commits or 200 changed lines, whichever comes first; tests count; `nudges.drift.ignore` takes globs; counts always show, the warning waits for the threshold
- [x] D2 · Per-section drift for parts now, or later? → decided: Claude (agent) 2026-11-09: now, for parts only (heading range, `git log -L`); it fixes the four false N23s on Anaxi's own docs
- [x] D2 · The bundle's word budget? → decided: Claude (agent) 2026-11-09 (on @reverify, moved here 2026-12-18): 3,000 words by default, `--words` to change it
- [x] D2 · May an agent edit the design from the code? → decided: Claude (agent) 2026-11-09 (on @reverify, moved here 2026-12-18): for descriptive facts only (names, paths, counts), with `→ from code <day>`; anything about behaviour or a decision goes as a question
- [x] D3 · The contract: N26's message and JSON, `verify`'s output and exit codes, the pre-commit warning's text → decided: Claude (agent) 2026-11-09: written above

## Decision log

- 2026-12-18 (in chat, Tomasz Michalik): @reverify is superseded by this item; its one idea, a bounded bundle for
  whoever checks, is `verify @id --bundle` here. On 2026-12-03 re-verify was called code smell ("This should loop
  back to verify and reverify signifies that we need to review our design"); the routine part became @upkeep then,
  and the bundle stayed as @reverify until now. Said: "finish - mark @reverify as replaced by @drift-both, and move its
  one real idea (a bounded bundle of what changed, for whoever checks) into @drift-both's verify; point @hub and
  @overseer at @drift-both instead."
- 2026-12-29 (in chat, Tomasz Michalik): the pre-commit warning (a built item's code staged without its design) is on
  by default, warn only; the counting and N26 stay opt-in, as decided 2026-11-09. It runs inside `truth --staged`, so
  every installed hook has it without reinstalling. Said: "yes to 1. Warn at commit when a built item's code changes
  without its doc" and "on by default".
- 2026-12-29 (in chat, Tomasz Michalik): finish this item: the counting and N26 (still opt-in), `drift`, `verify`,
  `verify --bundle` and `anaxi_verify`. Said: "release 0.18.1 then finish @drift-both and design overseer".
