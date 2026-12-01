---
anaxi: "@reader-visuals"
depth: D3
risk: 1·0·1·1
target: D3 (it adds fields to /api/model, a versioned contract)
about: [ui]
uses: ["@reader", "@build-state", "@as-built", "@decided"]
focus: now
built: yes (2026-12-01)
code: [../../../tools/watch/app.js, ../../../tools/watch/app.css, ../../../tools/watch/diagrams.js, ../../../tools/watch/vendor/, ../../../tools/anaxi-watch.mjs]
---
# The reader: a build card, and diagrams in the docs

**Why.** In the reader, an item page shows its design, but not where its build is, and plans show only as a badge on
the overview. To learn whether `@login` is built, verified or waiting on a decision, a person runs three commands.
Diagrams written in a design doc (`mermaid` blocks) show as code, so people leave them out, and the docs are harder to
understand than they need to be.

**What.**
- **A build card** at the top of an item page's right pane, all derived (@build-state): the plan and its slices (done,
  verified), each `code:` path with whether it exists, the as-built notes, and the questions as decided/open (with ⚑
  for a person's, and chat answers waiting). A click on the plan opens the plan file; a click on a question jumps to it.
- **Diagrams in the docs.** A ` ```mermaid ` block in a design doc is drawn as a diagram where it stands. Each has an
  enlarge button: full screen, with zoom and pan, closed with Esc. A name in a diagram that is an item (`@login`) links
  to it and shows its preview on hover.

Done when, on the example: an item in an active plan shows its slices and verified marks in the card, a missing code
path shows red, and a mermaid flowchart in a doc is drawn, opens full screen, zooms, and its `@id` labels link to
their items.

**Shape.** `/api/model` already has plans, `built`, `code` and questions; it gains each item's `build`, `asBuilt`,
whether each code path exists, and chat answers waiting. The card is plain HTML in `app.js`, like the rest of the rail.
`tools/watch/diagrams.js` finds `mermaid` blocks after render, loads Mermaid only when a page has one, draws them, and
adds the enlarge overlay (CSS transform for zoom and pan, no library). Mermaid's own security level is `strict`: no
click handlers or HTML labels from docs. Chosen over a plan page and a rail of figure thumbnails (not chosen by the
person, 2026-11-30) and over drawing diagrams in our own SVG (mermaid is what people already write in markdown).

**Contract.**
*Model.* Items gain `build` (as @build-state's JSON), `asBuilt`, `codeExists: [{ path, exists }]`, and
`decisions: { open, decided, person, pending }`. The format stays `anaxi/1`; the fields are new, so old readers ignore
them.
*Docs.* A fence whose info string is `mermaid` is a diagram. Its text is unchanged in the markdown, read as a code
block by every other tool, and ignored by the depth check.
*Settings.* `reader: { diagrams: true }`; `false` shows mermaid blocks as code.

## Open questions

- [x] D1 · (decide: person) Which reader visuals? → decided: Tomasz Michalik 2026-11-30 (in chat): a build card in the item's right pane, and mermaid blocks drawn in place with an enlarge view; no plan page or rail of figure thumbnails for now; and a system view (@system-view); said: "Mermaid in docs, Build card, And general project understanding visualization, see how the system/project the docs are describing works together, could be short animation or static diagram/chart or other to help explain"; read back with enlarge kept, then "yes go ahead with this plan forward"
- [x] D2 · (decide: person) Mermaid is about 3 MB. Vendor it into the plugin, or load it from a CDN? → decided: Tomasz Michalik 2026-11-30: vendor one pinned version under `tools/watch/vendor/`, loaded only on pages with a diagram, so the reader keeps working offline and loads nothing from outside; the plugin grows from about 70 KB to about 3 MB
- [x] D2 · Untrusted diagram text? → decided: Claude (agent) 2026-11-30: Mermaid with `securityLevel: "strict"`; the reader is local and the docs are the project's own, but strict costs nothing
- [x] D3 · The contract: the model fields, the fence, the setting → decided: Claude (agent) 2026-11-30: written above

## As built
- 2026-12-01 · slice 7: the card names the plan, with its file as the hover title, rather than opening the plan file. Why: the reader serves the model, not plan files, and a plan page wasn't chosen; the plan opens in the editor
- 2026-12-01 · slice 7: before an item is started or built, a missing `code:` path shows as planned (○, grey), not as gone (✗, red). Why: the first browser check showed every planned path of an unstarted item in red
- 2026-12-01 · slice 7: Mermaid 11.4.1 is 2.5 MB, not about 3 MB; served with a day's cache, since it is pinned
