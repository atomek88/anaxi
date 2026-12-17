---
anaxi: "@system-view"
depth: D3
risk: 1·0·2·1
about: [ui, visibility]
uses: ["@reader", "@reader-visuals", "@engine", "@build-state"]
focus: now
built: yes (2026-12-16)
code: [../../../tools/watch/system.js, ../../../tools/watch/app.js, ../../../tools/watch/app.css, ../../../tools/watch/index.html, ../../../tools/anaxi-watch.mjs]
---
# The system view: how the parts work together

**Why.** The reader shows one item at a time, and the map shows depth and dependencies. Neither shows what the
project *is*: which parts exist, how they work together, and what happens when someone uses it (a sign-up, a request,
a build). A new person or agent reconstructs that from a dozen docs. The design already holds most of it: items, their
topics, what each uses, and the flows people draw.

**What.** A System page in the reader with two layers.
1. **The parts, generated.** Items grouped into zones by topic (`about:`), with `uses:` as connections. Past 12
   items it opens at topic level: one box per topic with its count, and one line per pair of topics that connect,
   labelled with how many `uses:` it stands for. A click opens a topic's items; their lines then run to the items, or
   to the box of a topic still shut. The whole item graph is never drawn at once. Each item is
   coloured by its build state, with ⚑ where a person's decision is open and a mark for as-built notes. Built from the
   model, so it can't go stale. A click opens the item.
2. **Walk-throughs, written.** A mermaid sequence or flow diagram in any design doc whose steps name items (`@login`,
   `@session`) is a walk-through. The page lists them. Played, it goes step by step: the step lights up in the diagram,
   its items light up in the parts view, and a panel shows each item's summary (its first D1 sentence) and build state.
   Pause, step back, step forward. Not played, it's a still diagram.
An item's own neighbours, one step out, are the item page's Connections diagram (@reader): what it uses on the left,
what uses it on the right, five a side and "+N more".

Done when, on the example: the System page shows its items in topic zones with `uses:` lines and build colours, and a
sign-up walk-through written in a doc plays across the parts view one step at a time.

**Shape.** `tools/watch/system.js` adds the `#/system` route. The parts view is our own SVG, like the map: zones laid
out as a grid by topic, items as boxes inside, lines for `uses:` (an item with several topics sits in its first). The
walk-throughs come from `/api/model`, which gains `walks: [{ item, file, line, title, kind, source, steps }]`: the
server reads each mermaid block that names an item, and splits it into steps (a sequence diagram's messages, a
flowchart's edges, in the order written), each with the `@id`s it names. The diagram is drawn by @reader-visuals'
Mermaid. A step lights up by matching its index to the drawn message or edge. Animation is CSS transitions on a timer,
1.5 s a step, respecting `prefers-reduced-motion` (no timer: step by hand).

Topic lines are drawn between the two boxes' centres, one path per pair with the count at its middle; an item in an
open zone stands for itself.

Chosen over a generated architecture diagram with inferred flows (Anaxi doesn't know the runtime order; a person or
agent writes it once, and it stays in the doc) and over video or GIF exports (they go stale).

**Contract.**
*Walk-through.* A ` ```mermaid ` block whose diagram is `sequenceDiagram` or `flowchart`/`graph`, and that names at
least one item as `@id` in a participant alias, a node label or a message. Its title is the nearest heading above it.
*Steps.* Sequence diagram: one per message line (`A->>B: text`), in order. Flowchart: one per edge, in order.
*Model.* `walks` as above; `steps: [{ n, text, items: ["@id"] }]`.
*Route.* `#/system`, and `#/system?walk=<file>:<line>` opens a walk-through.
*Topic level.* More than 12 top-level items: every zone starts shut, except one a lit walk-through step is in. A line
joins two endpoints (an open item, or a shut zone), once per pair, labelled with the count of `uses:` when above 1; a
pair inside one shut zone draws nothing. At topic level a line shows only when it stands for 3 or more `uses:`;
pointing at a topic or item shows all of its own and fades the rest.

## Open questions

- [x] D1 · (decide: person) What should the system view show? → decided: Tomasz Michalik 2026-11-30 (in chat): the parts, generated (items in topic zones, uses as connections, coloured by build state); and walk-throughs written as mermaid flows that name items, played step by step, or still; said: "general project understanding visualization, see how the system/project the docs are describing works together, could be short animation or static diagram/chart or other to help explain"; read back as the two layers above, then "yes go ahead with this plan forward"
- [x] D2 · Topic zones when an item has several topics? → decided: Claude (agent) 2026-11-30: its first `about:` topic places it; the others show as tags on hover
- [x] D2 · Past about 40 items? → decided: Claude (agent) 2026-11-30: zones fold to their name and a count, and open on click; not tested beyond 40, like the map (since 2026-12-16: past 12, with lines between topics; see the decision log)
- [x] D3 · The contract: what a walk-through is, its steps, the model and route → decided: Claude (agent) 2026-11-30: written above

## Decision log

- 2026-12-16 · Topic level first, with lines between topics, past 12 items (was: zones fold past 40, with no lines
  between shut zones); walk-throughs for Anaxi's own edit, commit and session-start
  flows. → decided: Tomasz Michalik 2026-12-16 (in chat): "i agree with these visualization improvements"; said:
  "Only simpler abstracted visualizations are good, we dont want 500 node graphs that no one looks at visualized, this
  can stay internal". Why: this repo's 48 items and 137 `uses:` drew as one graph nobody reads. An item's
  neighbours were proposed too, and found already built (the item page's Connections diagram).

## As built
- 2026-12-01 · slice 8: a mermaid block in the canvas or the decision log is not a walk-through. Why: the example's sketch showed up as one, and design is never read from a sketch
- 2026-12-01 · slice 8: the example's walk-through is its recurring-task flow (job → @task-api → @scheduler), not a sign-up. Why: the example has no sign-up items; Anaxi's own flow is the second one, in @engine
- 2026-12-01 · slice 8: each step redraws the diagram (the page re-renders), then lights the step. Why: simpler than patching the drawn page; at a step every 1.5 s it doesn't show
