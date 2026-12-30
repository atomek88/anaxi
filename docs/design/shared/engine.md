---
anaxi: "@engine"
depth: D3
risk: 2·1·1·0
about: [engine]
uses: ["@format", "@method", "@questions"]
caveats: the word floor per level (nudges.levelWords, 10) is not calibrated on real docs yet
parts:
  - "../../../NUDGES.md (D3)"
  - "../../../tools/SPEC.md#3-parsing (D3)"
  - "../../../tools/SPEC.md#4-structural-rules (D3)"
  - "../../../tools/SPEC.md#5-json-output (D3)"
  - "../../../tools/SPEC.md#81-reading-an-item (D3)"
built: yes (2026-12-29, agent)
code: [../../../tools/lib/config.mjs, ../../../tools/lib/parse.mjs, ../../../tools/lib/engine.mjs, ../../../tools/lib/read.mjs, ../../../tools/lib/lifecycle.mjs]
---
# The engine

**Why.** The CLI, CI, the reader, the MCP server and the skill all have to give the same answer about an item:
its depth, its target, what blocks it. Five surfaces with their own logic would drift within a release.

**What.** Finds `anaxi.json` (upward, no further than the git repo's root, or outside a repo no higher than below the home folder; else in the repo's design folder: `docs/design`, `docs`, `design`, `doc`,
`.anaxi`) and its profile; finds the doc files, and the parts items list outside the folder; finds items in all four forms and their
sections, checklists, parts and uses; measures what the text shows at each level (words per level, and the
deepest level with nothing missing before it); works out targets and caps; raises the structural nudges; answers
the gate; applies lifecycle marks; and reads an item at a depth (blocks, and the bounded context for building).
Zero dependencies, Node 18+. Out of scope: the semantic checks (is a question answered, over-engineering, out of
focus), which are the skill's (@skill).

**Shape.** Pure functions over the files, recomputed on every call (≈0.1 s on the example): `lib/config.mjs`
(settings, profile, doc files) → `lib/parse.mjs` (items, sections, checklists) → `lib/engine.mjs` (`evaluate`:
links, evidence, targets, nudges, `gate`) → `lib/read.mjs` (`blocks`, `visible`, `context`). Chosen over a
cached index, which would hand agents stale answers. A claim counts only as far as the text backs it without a
gap, so status, targets and the gate use the lower of the claim and what is shown. The risky part is the
evidence heuristic: words per level say something was written, not that it answers anything; that stays the
skill's call. Tested by `tools/selftest.mjs`, including mutation checks on the depth rules.

How one change goes through it, from an edit to the reader (a walk-through in the reader's System page):

```mermaid
flowchart LR
  E[an agent edits a file] -->|@code-map: the items it belongs to| H[@hard-gate]
  H -->|not ready: the edit is warned about| E
  H -->|ready, or built| C[@gate-everywhere at commit]
  C -->|@shared-hook: do the docs still describe the code| B[@build-state]
  B -->|a slice is done: verify it, or write what differs| A[@as-built]
  A -->|plan close: built: yes| R[@reader]
```

Contracts: [NUDGES.md](../../../NUDGES.md) and [tools/SPEC.md](../../../tools/SPEC.md) §3–§5 and §8.1.

## Decision log

- 2026-12-29 (in chat, Tomasz Michalik): `code:` narrowed from all of `tools/lib` to the files the Shape names (and
  `lifecycle.mjs`, which no other item owns): every new lib counted as the engine's, so the overseer saw the engine
  as left behind by work on other items. Said: "yes do 1 and 2 … narrow @engine's code:".

- 2026-12-18 (in chat, Tomasz Michalik): the search for `anaxi.json` stops at the git repo's root, and outside a
  repo below the home folder, so a stray `anaxi.json` higher up can't make every folder under it an Anaxi project. A
  folder becomes one only by `anaxi init` in it. Said: "Make sure this doesnt just assign every
  directory/subdirectory anaxi. We should easily choose when to enable anaxi in a directory."
- 2026-12-27 (in chat, Tomasz Michalik): moving a design file isn't designing. The git clock reads a pure rename
  (R100, staged or committed) as no change, and follows a file's history across it, so the design folder can be laid
  out by topic without every moved item showing as drifting. Said: "yes review and confirm the best design choice for
  evolving" (the move to one folder per topic).
