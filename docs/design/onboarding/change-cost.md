---
anaxi: "@change-cost"
depth: D3
risk: 1·1·1·1
about: [living-docs, progress]
uses: ["@engine", "@onboard"]
focus: now
built: yes (2026-12-27)
code: [../../../tools/lib/cost.mjs]
parts:
  - "../../../tools/SPEC.md#86-the-cost-of-a-change (D3)"
---
# The cost of a change

**Why.** Anaxi says it keeps docs alive, but nothing measured what that costs: how many files one change touches, how
much of it is the design, and whether code changes bring the design along. Without a number, nobody can tell whether
Anaxi saves upkeep or adds it, or whether a cleanup like @one-place helped.

**What.** `anaxi cost` reads the last changes from git and says, per change, the files and lines it touched (design,
other docs, code, other), how many code changes also changed the design, and the newer half against the older. The
tour carries it as one line. Done when, on this repo, it gives those numbers for the last 50 commits, with the
generated index left out.

**Shape.** `tools/lib/cost.mjs`: one `git log --numstat`, each path sorted by the model (an item's file or part, a
plan, settings: design; other markdown: other docs; code by extension). Read-only, and not in the session brief, so the
hooks don't pay for it. Chosen over counting commits (a typo fix and a rewrite look the same) and over a stored history
(git already is one).

**Contract.** [tools/SPEC.md §8.6](../../../tools/SPEC.md#86-the-cost-of-a-change).

## Open questions

- [x] D1 · (decide: person) Measure what an update costs? → decided: Tomasz Michalik 2026-12-27 (in chat): yes, files and lines per change from git, in upkeep or the tour; said: "A cost-per-change number: files touched per change and words of docs changed, from git, shown by upkeep or the tour … as well. build all of these"
- [x] D2 · Lines or words? → decided: Claude (agent) 2026-12-27: lines, from git's numstat: one git call; words would need every diff
