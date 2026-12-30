---
anaxi: "@build-state"
depth: D3
risk: 2·1·1·1
about: [progress, living-docs, agents]
uses: ["@plan", "@built", "@engine", "@stages"]
focus: now
built: yes (2026-12-29, agent)
code: [../../../tools/lib/plan.mjs, ../../../tools/lib/engine.mjs, ../../../tools/anaxi-check.mjs, ../../../hooks/after-edit.mjs, ../../../hooks/stop.mjs, ../../../hooks/hooks.json, ../../../skills/plan/SKILL.md, ../../../skills/plan/PLAN.md]
---
# Build state from the plan

**Why.** In Carpe Diem (28 items, 7 plans, built by agents in two days, 2026-11-23), every one of the 21 built items
still said `built: no` at the end. Because of that, N25 (a built item's code path is gone) never fired for the 8 paths a
folder move broke: it only checks built items. The agents followed the plan skill exactly. It tells them to tick tasks
and to suggest `built: yes` when a whole plan is finished, which comes after the device gates, so too late. Nothing
asks them, when a slice lands, to check the code against the design. And `built: partly` is ambiguous (partly what?),
so nobody writes it.

**What.** For an item in a plan, **the plan is the build state**. It's derived, never typed: how many of the item's
slices are done, how many are verified, and whether its `code:` paths exist. Status, the board, the reader, MCP and
INDEX.md show it. Every slice ends with a verify task: the agent compares the code with the design, then ticks it, or
writes an as-built note where they differ (@as-built). When the last work task of a slice is ticked, the agent is told
once to verify. `plan close` writes `built: yes (<day>)` into each item whose slices are all verified with their gates
ticked, so the design doc reads true without the plan; the plan is done only when every item is and its Finish gates
are ticked. Nothing here blocks.

Without a plan, `built:` is written by hand, as now. An old `built: partly` reads as `yes` and raises N40 (split the item).

Done when, in a fixture plan with one item over two slices: ticking slice 1's work tasks makes the after-edit hook say
"verify @x" once; status shows `@x ▤ slices 1/2 done, 0 verified · tasks 4/9`; deleting a folder in @x's `code:` raises N25; ticking the
verify task clears N38; after slice 2, `plan close` writes `built: yes (<day>)` on @x and `status: done` on the plan.

**Shape.**
- **Derived state** (`plan.mjs`, beside `itemProgress`). Per item, from the plan that wins (the newest active one, else
  the newest done one): `{ plan, slices, done, verified, started }`. A slice is *done* when all its work tasks are
  ticked; work tasks are every task except `🛑` breakpoints and `✓ verify` tasks. `started` is true once any task of
  its slices is ticked.
- **Code checks follow the work.** A started item counts as built for N25 and N23, so a broken path or a design
  change after the code is flagged during the build, not after `plan close`. For N25 that means a path that existed
  when the plan was made (`made:`) and is gone now: a moved folder, not a file a later slice will create. The gate is
  unchanged: it reads `built:`.
- **The verify task.** `plan new` ends each item's slice with `- [ ] ✓ verify @id: the code matches the design, and
  code: is where the code is`, after its gate.
- **The slice-done reminder.** `after-edit.mjs` on a plan file: when a slice is now done and its verify task isn't
  ticked, it says so once per slice per session. Edits to plan files are already seen by the hook. It only adds context.
- **Nudges.**
  - N38 (warn): a slice is done, and its verify task isn't ticked.
  - N35 (info): a slice is done, and a `🛑 gate` in it isn't ticked, or `## Finish` once every slice is done. Anaxi
    doesn't run gates.
  - N30 changes its advice to `plan close <name>`.
  - N31 counts only commits that change the design. It ignores a commit whose change to the item's files only touches
    the `code:`, `built:` or `made:` lines, or an `## As built` section. Its message says how to clear it. It's `warn`
    while the item's slices have unticked work tasks, `info` otherwise.
- **`plan reread <name> [--note "…"]`.** It moves `made:` to HEAD and adds a dated line under `## Found on the way`,
  so clearing N31 takes one command instead of three hand edits.
- **The Stop hook** (`hooks/stop.mjs`, opt-in). At the end of a turn, if an active plan has a done slice that isn't
  verified, it shows the person one line (`systemMessage`). It never returns `decision: block`, so the agent is never
  made to continue. → from code 2026-12-29: the same hook also adds the upkeep line (@upkeep) when the agent's routine
  list grew this turn.
- **The plan skill.** §5 says: in the commit that lands a slice's last task, run the verify task; tick it, or write an
  as-built note; keep `code:` where the code is (a moved folder moves its `code:`). → from code 2026-12-29: it says to
  leave `built: no` until `plan close`, and a person's decision stays theirs: ask, record their chat answer with their
  words, then `anaxi-check decide --pending --accept`.
- **`plan close` leaves open what has an open gate.** → from code 2026-12-29: an item closes only when its slices are
  verified and every `🛑` gate in them is ticked (the report says "gate not ticked: …"). The plan gets `status: done`
  only when every item is closed (or already built) and every Finish gate is ticked; otherwise it stays active and says why.
- **`plan --open`, `plan <name>`.** → from code 2026-12-29: list each open task with its `file:line` (and what it holds
  back); `plan --json` carries them as `open` per plan. `/anaxi:plan resume` starts from it.

Chosen over writing `built: partly` at each slice (churn in the design docs, and still ambiguous) and over a separate
progress store (git and the plan file already hold it).

**Contract.**
*Plan syntax (adds to @plan's).* A task whose text starts with `✓ verify` is a verify task. Its item is the slice's
item. A slice without one (plans made before 0.13) counts as verified once it's done. `plan new` no longer writes a
`built: yes` task per item in `## Finish`; it points at `plan close`.

*Commands.*
- `anaxi-check plan close <name> [--dry-run]`: [tools/SPEC.md §1](../../../tools/SPEC.md#1-anaxi-checkmjs).
- `anaxi-check plan reread <name> [--note "…"]`: `made:` becomes the short HEAD sha; adds
  `- <today> · design re-read at <sha>: <note, or "open tasks still fit">` under `## Found on the way`. Exit 0, 1 for
  an unknown plan, 2 outside git.

*JSON.* [tools/SPEC.md §5](../../../tools/SPEC.md#5-json-output) (`build`, and `plans` with each slice's `work` and `verify`).

*Messages.*
- N38: as in [NUDGES.md](../../../NUDGES.md#readiness-and-change). The reminder is N38's advice, opened with `Anaxi:
  slice <n> of plan "<name>" is done. Next: verify @id. Read it (anaxi_context @id),` and closed with `on the item`.
- N35: `slice <n> of plan "<name>" is done, but its gate "<text>" isn't ticked: run it, and tick it when it passes`. → from code 2026-12-29: once every slice is done, a `## Finish` gate says `every slice of plan "<name>" is done, but its finish gate "<text>" isn't ticked: run it, and tick it when it passes`
- N31: `its design changed in <n> commit(s) since plan "<name>" was made (<sha>): re-read the plan's open tasks against
  it, then anaxi-check plan reread <name>`
- Stop: `Anaxi: slice <n> of "<name>" is done but not verified (@id).` → from code 2026-12-29: and `Anaxi <upkeep line>` when the agent's routine count grew.

*Config.* `hooks: { stop: true }` turns the Stop hook on (off by default). Nudge severities change as before
(`nudges.severity`).

## Open questions

- [x] D1 · (decide: person) Where does an item's build state live? → decided: Tomasz Michalik 2026-11-30 (in chat): derived from the plan and shown everywhere; `plan close` writes `built: yes (<day>)` into the design doc once, at the end; without a plan, `built:` is written by hand as now; `partly` is still read but never suggested; said: "Derived + close (Recommended)", after "it would be confusing to have built: partly as it is very ambiguous … the truth should be the plan that gets updated"
- [x] D1 · (decide: person) What does the Stop hook do? → decided: Tomasz Michalik 2026-11-30 (in chat): opt-in; shows the person one line, and never makes the agent continue; said: "Show you only (Recommended)"
- [x] D2 · What is a slice's work? → decided: Claude (agent) 2026-11-30: its tasks except `🛑` breakpoints and `✓ verify` tasks, so a slice is done before its gate and its verify task
- [x] D2 · Does a started item count as built for the gate? → decided: Claude (agent) 2026-11-30: no; it counts for the code checks (N25, N23) only. The gate keeps reading `built:`, so a plan never opens or closes the gate
- [x] D2 · An item in several plans? → decided: Claude (agent) 2026-11-30: the same rule as `itemProgress` today: the newest active plan wins, else the newest done one
- [x] D3 · The contract: verify syntax, `plan close`, `plan reread`, JSON, messages, config → decided: Claude (agent) 2026-11-30: written above

## As built
- 2026-12-01 · slice 1: N23 also fires for an item started from a plan, with its own advice (check the code, verify the slice again, or write an as-built note), and N23 no longer suggests `built: partly`. Why: the design only said started items count for N23; the wording had to follow "partly is never suggested"
