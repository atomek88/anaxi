---
anaxi: "@drift-both"
depth: D3
risk: 2·1·1·1
about: [living-docs]
uses: ["@built", "@engine", "@check", "@mcp"]
focus: next
built: no
code: [../../../tools/lib/git.mjs, ../../../tools/lib/engine.mjs, ../../../tools/anaxi-check.mjs, ../../../tools/hooks/pre-commit]
supersedes: ["@reverify"]
---
# Drift in both directions

**Built already (0.11, 2026-11-09).** The per-part fix: N23 counts only a part's own section of a shared file (and a
section item's own section), through `git log -L`, so an edit elsewhere in SPEC.md no longer flags every item with a
part there. **And (0.19, 2026-12-29), on by default:** the pre-commit warning when a built item's code is staged
without its design (`truth --staged`, `lib/keepup.mjs`). The rest of this item (N26, the counting, `drift`, `verify`)
stays opt-in and unbuilt.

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
The bundle is `git.mjs` (the diffs) plus `context` (the
contracts), cut to a word budget; chosen over handing agents raw `git log` (unbounded) and over re-reading the whole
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
*Nudges.*
- Design side only: N23, as today but measured from the baseline.
- Code side over the threshold: N26 (warn), `code moved since checked 2026-10-31: 12 commits, +340 −90 in
  src/recurring/ → check the design still holds, then anaxi-check verify @recurring; or update the design`. A
  contract change adds `, including its contract (src/recurring/rules.ts)`.
- Both sides: one N26, `design and code both changed since checked 2026-10-31 (…): reconcile them, then verify`.

*JSON.* Every built item gets `drift: { side: "none"|"design"|"code"|"both", since: { commit, day, by:
"person"|"agent" }, design: { commits }, code: { commits, added, removed, files, contract, skipped }, over }`.
`files` holds at most 10 entries; `skipped` lists the commits left out by the trailer. `status` shows `Δ12c` after
the built icon whenever the code side has commits, and `↯` when `over` is true.
*Commands.*
- `anaxi-check drift [@id | --all] [--json] [--fail]` prints that block per item. It exits 0, or 1 with `--fail`
  when any item is over the threshold.
- `anaxi-check verify @id [--by agent] [--dry-run] [--json]` rewrites only the `built:` mark, to today's local day,
  keeping the state. `--by agent` writes `, agent`; a verify without it drops `, agent`. It prints `built: yes
  (2026-10-31) → built: yes (2026-11-09)` and the drift it clears. It exits 0 when written, and 2 for an item with no
  `built:` or with `built: no`.
- `anaxi-check verify @id --bundle [--words N]` writes nothing and prints, as markdown a person or an agent reads in
  one go: the drift block; the code diff since the baseline, limited to the item's `code:` (the diff stat always, then
  hunks until the budget runs out, then `… N more hunks: git diff <baseline> -- <path>`); the design diff since then;
  the item's contracts and acceptance criteria, and the contracts of what it uses (always, never cut). Budget 3,000
  words, `--words` to change it. Then the checker: confirms they agree and runs `verify`; edits the design where the
  code is now the truth and it's a descriptive fact (names, paths, counts), marked `→ from code <day>`; or adds an
  unchecked question with `→ proposed:` where it's behaviour, a decision (@decided) or a broken contract.
  `anaxi_verify` (MCP, a write) takes `{ id, bundle: true }` for the same read. `> recheck.md` makes it a prompt file
  for tools without MCP.

The skill and `anaxi_verify` always pass `--by agent`. *Pre-commit* (on by default, built; `gate.design: "off"` turns it off; its lines and JSON: [tools/SPEC.md §1](../../../tools/SPEC.md#1-anaxi-checkmjs), `truth`). Staged code → items through the code map → built items whose
file and part files aren't staged: one line each, one per file for shared code (in more than three built items). The
trailer it suggests is the one the counting leaves out. It never fails the commit.
`anaxi_status` rows carry `drift`.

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
