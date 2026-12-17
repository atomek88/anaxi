---
anaxi: "@onboard"
depth: D3
risk: 2·0·1·1
about: [visibility, agents]
uses: ["@engine", "@system-view", "@reader", "@mcp", "@adapters", "@code-roots", "@build-state"]
built: yes (2026-12-16)
code: [../../../tools/lib/tour.mjs, ../../../tools/watch/tour.js, ../../../tools/watch/app.css, ../../../tools/watch/index.html, ../../../tools/anaxi-check.mjs, ../../../tools/anaxi-mcp.mjs, ../../../tools/anaxi-watch.mjs, ../../../tools/lib/guard.mjs, ../../../tools/lib/engine.mjs, ../../../tools/anaxi.mjs]
---
# Onboarding: a tour of the project for a new engineer or agent

**Why.** Someone new to a project, a person or an agent, needs to know what it is, what its parts are, how they work
together, where the code is and what not to trust yet, in that order. Anaxi already holds all of it, but every view
it has is sorted for the people maintaining the design: the status table and the index by what needs attention, in
depth marks (D3, N23, ▤) a newcomer can't read yet. An agent starting a session gets 46 rows of depths and targets and
learns nothing about what the system does. So newcomers read docs one by one, or grep the code, and miss what's
drifting or half built.

**What.** A **tour**: one reading path through the project, generated from the design, with nothing new for anyone
to write. The same tour is shown to people and to agents:
- `anaxi tour` in a terminal (`--area TOPIC` for the part someone is joining, `--json`);
- `anaxi_tour` for agents over MCP;
- a **Start here** page in the reader (`anaxi watch`), linked first in its menu;
- the session brief every agent gets at start: a short orientation first, then only the items that need attention.

The tour, in order:
1. **The project**: what it is, in the project's own words (the first paragraph of the design folder's README, else
   the repository's), its stage, and its size (items, built, in progress).
2. **How to read the marks**: five lines on depth, built, ready, the gate and `@id`, so the rest can be read.
3. **The parts**: the items grouped by topic, each with one line from its own D1 (or D0) and its state; groups and
   items in reading order, so what others use comes before what uses it. This list is also the glossary of the
   project's parts.
4. **How it works together**: the walk-throughs (@system-view), each with its items and where to play it.
5. **Where the code is**: the code roots, how much of the code some item describes, the folders no item covers, and
   each group's folders.
6. **How to run it**: the section of a shared item headed Develop, Run, Test, Setup or Getting started (the stack
   item, by default), quoted.
7. **Don't rely on yet**: what the design says that the code doesn't (yet): drifting items, items being built, items
   designed but not built, parked items, and decisions waiting on a person.
8. **Going deeper**: the commands and pages for one item (`outline`, `context --at D1`, the reader's System page).

What's missing shows as a line in the tour, not a gap: no walk-through, no Develop section, code no item covers. Two
nudges, both `info`, say the same where people already look: **N41** (nothing shows how the parts work together) and
**N42** (nothing says how to run the project).

Done when a fresh agent, told to use only the Anaxi CLI and the markdown, answers a fixed set of newcomer questions
about this repository better, in fewer calls, than it did before the tour (the onboarding check, run 2026-12-14,
results under *As built*).

Out of scope: a glossary of domain terms beyond the item names (Anaxi doesn't hold them); a written tour or reading
list a person curates; checking a person's understanding. The onboarding check is run by hand, not shipped
(`later:`, below).

**Shape.** `tools/lib/tour.mjs` builds the tour from the model in one pass: `tour(model, { area, read })` returns the
data; `tourText(t)` and `briefText(model, t)` render it as text. The checker's `tour` command prints it; the MCP
server adds `anaxi_tour`; the reader's `/api/model` carries `tour`, and `tools/watch/tour.js` draws the `#/tour` route.
`brief()` in `tools/lib/guard.mjs` runs `anaxi-check tour --brief` in place of `status --upkeep`. Nothing is stored:
it is worked out on each call, like everything else in the engine.

Reading order. An item's rank is the length of the longest `uses:` chain below it among the items shown (nothing
used: 0). Shared items (the `shared` folder, @engine's `roleOf`) come first as their own group; then topic groups by
the lowest rank in them, ties by size, then name; inside a group, by rank, then title. A cycle in `uses:` is cut at
the item read first. An item sits in its first `about:` topic, as on the System page; one with none goes under
"other". Sub-items, superseded, retired and archived items aren't shown.

The orientation in the brief, after the status head: the project line, the groups each on one line (`name: @a, @b`),
the code line, one "don't rely on yet" line, where to run it, and a line pointing at `anaxi tour` (before the table,
so the 40-line cut never drops it); then the rows for items that aren't built (stage other than built). It replaces the full table, which an agent gets from
`anaxi status`. At most 40 lines, as before.

Chosen over: a person-written tour or `ONBOARDING.md` (it goes stale, and the person decided the overview is only what
Anaxi already holds); a new reader landing page (the overview stays home for the people who use it daily; Start here
is one click and the first link); a third nudge for code no item covers (`anaxi coverage` and the tour already say it,
and @adopt fixes it).

A session, from its start (the same brief in every agent):

```mermaid
sequenceDiagram
  participant A as Agent
  participant S as Session-start hook (@adapters)
  participant B as The brief (@onboard)
  participant E as Engine (@engine)
  participant X as MCP server (@mcp)
  A->>S: a session starts in the project
  S->>B: anaxi tour --brief
  B->>E: evaluate the design
  E-->>B: items, stages, plans, the code map
  B-->>S: what it is, its parts, the code, what not to rely on, 40 lines at most
  S-->>A: the brief as context, with the commands to go further
  A->>X: anaxi_tour, the whole project in reading order
```

**Contract.**
*Command.* `anaxi tour [--area TOPIC] [--json] [--brief] [--dir DIR]`; exit 0, or 2 for a topic no item has (the
message lists the topics).
*Data* (`--json`, `anaxi_tour` with `json: true`, `tour` in the reader's `/api/model`):
`{ project: { name, about, from, stage, counts: { items, built, building, ready, designing, parked, drifting } },
groups: [{ topic, shared, items: [{ id, title, line, state, file, rank }] }],
walks: [{ title, file, line, steps, items }],
code: { roots, files, covered, uncovered: [folder], outside: [folder], byGroup: { topic: [folder] } },
develop: { item, heading, file, line, text } | null,
caution: [{ kind: drifting|building|unbuilt|parked|decision, id, text }],
missing: [walks|develop|coverage] }`.
`state` is one of built, building, ready, designing, parked, drifting. `line` is the first sentence of the item's D1
(else D0), at most 160 characters, as `anaxi outline` cuts it. `about` is at most 600 characters; `from` names its file.
*Text.* The sections above, in order, with a heading each; a section with nothing to say is one line saying so.
*Nudges.* N41 (info, once per project): five or more current items with `code:` and no walk-through. N42 (info, once
per project): no shared item has a section headed (or a lead-in) Develop, Run, Test(s|ing), Setup or Getting started
with something in it; an empty or `(placeholder)` one, as init writes, still counts as missing.
*Brief.* Silent as before when there is no `anaxi.json` or `hooks.sessionStart` is false; any error falls back to
the old status brief.

## Open questions

- [x] D0 · (decide: person) Who is it for? → decided: Tomasz Michalik 2026-12-14 (in chat): both engineers and agents; said: "This is for both engineers and agents."
- [x] D1 · (decide: person) Where does the project overview come from? → decided: Tomasz Michalik 2026-12-14 (in chat): only from information already present, nothing new to write; said: "Project overview should just be information that is already present from anaxi."
- [x] D1 · (decide: person) What's in scope? → decided: Tomasz Michalik 2026-12-14 (in chat): the gaps (reading order, an orientation for agents, an overview, walk-throughs, coverage, how to run, a check that it works), as a generated tour and orientation, then a check with a separate agent, scored; said: "Yes go ahead with the gaps, generated tour/orientation. Then run a check that onboarding works with a separate agent and score how well this was understood by that agent."
- [x] D2 · The project's own words: which file? → decided: Claude (agent) 2026-12-14: the first paragraph of the design folder's README.md, else the repository's README.md, quoted with its file; nothing when neither exists. Anaxi holds no description of its own, and a README is the project's existing overview
- [x] D2 · The reading order → decided: Claude (agent) 2026-12-14: shared first, then topic groups by `uses:` rank (written above)
- [x] D2 · The brief: orientation as well as the whole table, or in place of it? → decided: Claude (agent) 2026-12-14: in place of the rows for built items; same 40-line cap
- [x] D3 · The contract → decided: Claude (agent) 2026-12-14: written above

later:
- The onboarding check shipped as a command (generated questions from the model, graded by an agent): when a second project wants to measure its onboarding.
- What the check's agents still stumbled on, each small: `plan --open` and `context --uses outline` built 2026-12-15 (@plan, @outline; `context --uses outline` an option → decided: Tomasz Michalik 2026-12-15 (in chat); said: "Have --uses outline be an option."). `decisions --who @id` dropped → decided: Tomasz Michalik 2026-12-15 (in chat): the item's outline already shows its decided lines; said: "Yes drop this". When a newcomer's check next costs more than about 8 calls.

## As built
- 2026-12-14 · The onboarding check, on this repository, 12 newcomer questions, a fresh agent each time with only the CLI and the markdown (no code), at most 30 calls, graded blind against a key (2 points a question):
  | Run | Code | Score | Calls | Tokens | Time |
  |---|---|---|---|---|---|
  | before, 1 | 0.16.0 | 23/24 | 14 | 66k | 77 s |
  | before, 2 | 0.16.0 | 23/24 | 18 | 69k | 88 s |
  | after, no brief | this item | 24/24 | 7 | 55k | 54 s |
  | after, with the session brief | this item | 24/24 | 6 | 59k | 54 s |
  Understanding was already near the top before (this project's docs are thorough), so the tour's gain is the time to get there: about half the calls and a third less time, with `anaxi tour` the first or second call in both runs. Both runs said the tour alone answered over half the questions. Why: a project whose docs were thinner would show more in the score; this one shows it in the effort.
- 2026-12-16 · The check a third time, after `anaxi where`, named progress counts and "nothing drifting" (blind, same key, adjusted for the checkout):
  | Run | Score | Calls | Tokens | Time |
  |---|---|---|---|---|
  | no brief | 24/24 | 6 | 55k | 48 s |
  | with the session brief | 24/24 | 5 | 57k | 39 s |
  Both used `anaxi where` for Q4 and named the design to keep in step; both said nothing drifts. Calls are 5–6 now, not the 3–4 hoped for: after the tour, each agent made 4–5 targeted calls, several chaining two or three commands. Tokens hold at 55–57k: an agent's own prompt and reasoning are most of it, tool output about a fifth. `anaxi_batch` wasn't measured: the check uses the CLI, where agents already chain commands. Found: `where` missed text with an escaped quote in the code (`doesn\'t`), fixed the same day.
- 2026-12-15 · The check again, after `plan --open`, `context --uses outline` and nudges without "enough" (graded blind against the same key, adjusted for the checkout: nothing drifts at this commit):
  | Run | Score | Calls | Tokens | Time |
  |---|---|---|---|---|
  | no brief | 22/24 | 8 | 55k | 107 s |
  | with the session brief | 23/24 | 6 | 59k | 94 s |
  Both used `plan --open` (the open task and its line, in one call) and the brief run used `context --uses outline`. Both lost Q7's point for not saying whether anything drifts: the tour says nothing when nothing does. The no-brief run also lost a point on Q1. Calls hold at 6–8; the remaining friction is where a message's text lives (no command says), the `uses` tree's noise, and the progress units (plan tasks, slices, one slice's tasks) not being named.
- 2026-12-15 · From the second check: "Don't rely on yet" says "nothing drifting" when nothing does (both runs lost Q7's point on it); status and the brief name each progress count (`▤ slices 1/1 done, 1 verified · tasks 17/18`, `any-agent 37 of 39 tasks`); `uses` says how many in all and shows focus only when it isn't now. Why: agents couldn't tell silence from "not checked", mixed up the three counts, and found the tree noisy.
- 2026-12-14 · The project's own words come from a README, the design folder's first (`docs/design/README.md` here). Why: Anaxi holds no description of a project; a README is what's already there, as decided.
- 2026-12-14 · The Develop section is found in the doc's text (a heading or a bold lead-in), not through the outline. Why: the outline only knows the level words, so `**Develop.**` inside a Shape was invisible to it.
- 2026-12-14 · The code section also lists top-level folders with code that no root holds. Why: it showed `adapters/` was outside Anaxi's own roots (now added) while @adapters maps it.
- 2026-12-14 · "Being built" uses the item's task count in its plan (17 of 18), not its slices. Why: the check's agent caught "every slice done" while a gate in the slice was still open.
- 2026-12-14 · `anaxi uses @id` gains "used directly by", before the tree. Why: every run of the check misread the tree, which shows each item once under the first path to it, so @adapters' direct use of @hard-gate was hidden.
