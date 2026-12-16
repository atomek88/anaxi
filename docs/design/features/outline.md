---
anaxi: "@outline"
depth: D2
risk: 1·0·1·0
about: [agents, ui]
uses: ["@engine", "@mcp", "@reader"]
built: yes (2026-12-16)
code: [../../../tools/lib/read.mjs, ../../../tools/anaxi-mcp.mjs, ../../../tools/anaxi-check.mjs, ../../../tools/watch/app.js]
---
# Outline with anchors (`anaxi_outline`)

**Why.** To answer a question from the design, people and agents read an item top to bottom, and often keep
reading past the answer, or open the next level just in case. The levels are already marked; what's missing is a
map of where each answer is, so a reader can go straight to it and stop.

**What.** For an item, up to a depth: every section and lead-in in order, each with its level, a label, a link
(file and heading anchor), its word count and its first sentence, plus the item's own questions with their answers
and where its parts live. `anaxi_outline(id, at?)` for agents, `anaxi-check outline @id [--at Dn]` in a terminal,
and an Outline list in the reader's side pane that unfolds and scrolls to the entry clicked. Done when an agent can
answer "how does @x handle retries?" by reading the outline and one section. Out of scope: judging which section
answers a question, which is the reader's call.

The same outline stands in for an item's uses when someone is getting to know it: `anaxi-check context @id --uses
outline` (`anaxi_context` with `uses: "outline"`) gives the item's text and each item it uses directly as its outline, at
the level needed, instead of their whole text, without their questions, and each of their parts as one line (its
sections and words counted); what those use in turn is named, one line each. The default stays whole: building needs the contracts.

**Shape.** Built on `blocks()` in `lib/read.mjs`, so the outline and the depth reader can't disagree: one entry per
heading and per lead-in, words counted up to the next entry, the first sentence cut at 160 characters. A lead-in has
no anchor of its own, so it links to the heading above it, with its line. Chosen over a generated outline file per
item, which would be one more thing to keep fresh. The risky part is long docs with few headings: an entry can hold
hundreds of words, and its first sentence is all the outline can say about it.

## Decision log
- 2026-12-15 · `context --uses outline` is an option, not the default. → decided: Tomasz Michalik 2026-12-15 (in chat): an option; said: "Have --uses outline be an option." Why: the onboarding check's agents got @onboard's context as 1,862 lines, most of it the full text of what it uses; with the option it is 384. Building still needs the whole contracts, so the default doesn't change.
- 2026-12-15 · Only direct uses are outlined; the rest are named. Why: the second onboarding check's agent got about 200 lines for @hard-gate, most of it the outlines of METHOD, NUDGES and SPEC reached through other items; now 74.
