---
anaxi: "@one-place"
depth: D3
risk: 1·1·1·1
about: [living-docs]
uses: ["@engine", "@format", "@upkeep"]
focus: now
built: yes (2026-12-27)
code: [../../../tools/lib/dupes.mjs, ../../../tools/lib/engine.mjs]
parts:
  - "../../../tools/SPEC.md#85-one-place-per-fact (D3)"
---
# One place per fact

**Why.** An item's contract and the reference doc it belongs with (SPEC, NUDGES, FORMAT, the skill) often say the
same thing twice. Then one change means editing both, and when only one is edited, they disagree and nothing notices:
`anaxi upgrade` went into six places, three of them describing the same behaviour.

**What.** N44 says when an item's contract (D3 and deeper) says again what a reference doc the design owns already
says, paragraph against paragraph, with the lines on both sides and the section to link: keep it once, in the
reference doc, and make that section the item's part. It is info, never a block, and it compares only the design's own
docs: the project's other docs (@other-docs) may repeat anything. Done when N44 lists this repo's restated contracts,
and an item whose contract is a part link (like this one) raises none.

**Shape.** `tools/lib/dupes.mjs`: the reference docs (every item's part files) cut into units (paragraphs, list items,
table rows, code blocks), indexed by content word; each D3+ unit of an item's own file is scored against them by
shared content words. About 30 ms on this repo, so it runs in the engine like every nudge. Chosen over exact matching
(8-word shingles found 6 short copies here, none long: restating is paraphrase, not copy-paste) and over comparing
whole items (a What paragraph that sums up a contract is fine).

**Contract.** [tools/SPEC.md §8.5](../../../tools/SPEC.md#85-one-place-per-fact).

## Open questions

- [x] D1 · (decide: person) Warn on a contract written twice? → decided: Tomasz Michalik 2026-12-27 (in chat): yes, for the design's own docs, then clean up our items with it; said: "Yes to 1. One place per fact: a new warning for long passages that appear both in an item and in a reference doc, suggesting the section become a parts: link instead; then clean up our own items with it"
- [x] D2 · How alike is "the same"? → decided: Claude (agent) 2026-12-27: 30% of content words shared over both paragraphs (Jaccard), D3 and deeper, 15+ content words; tried on this repo, it found the 13 restated contracts and no What paragraphs
