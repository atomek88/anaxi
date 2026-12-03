---
anaxi: "@decision-round"
depth: D3
risk: 1·1·1·1
about: [decisions, agents]
uses: ["@decided", "@chat-answers", "@infer"]
focus: now
built: yes (2026-12-02)
code: [../../../tools/lib/round.mjs, ../../../tools/lib/infer.mjs, ../../../tools/anaxi-check.mjs, ../../../hooks/before-bash.mjs]
---
# Decision rounds: the big choices first, then the rest in one sheet

**Why.** Decisions arrive one at a time, from whichever item the agent is on, so the person answers twenty small
questions over a week and answers the same stack choice in several items. The choices that shape everything else
(the stack, the data store, auth, hosting, scope) get no more weight than a field name.

**What.** One sheet of every open question that has a proposal, numbered 1 to N across the project and grouped by
theme: **project** (the project's decision items, and anything proposed `per @stack`) first, then **stack**,
**scope**, **experience** and **other**. Each entry shows the agent's proposal and why. The person replies once,
"accept all except 3 and 7; 3: Postgres", and the agent records it. Questions with no proposal yet are listed apart:
the agent drafts them first (@infer). When project questions are open, the sheet says to settle them first, since
other answers lean on them; a question a project decision answers isn't asked again per item.

Done when: on a project with open proposals across items, `anaxi-check round` prints one numbered sheet, project
first, and `heard --round "all,-2" --said "…" --record` records every entry but 2 under the person's name, with
their words, even after lines in the docs have moved.

**Shape.** `tools/lib/round.mjs` builds the sheet from `openDecisions` (@decided) and saves its numbering in the git
folder (`anaxi-round.json`, beside `.git/index`, never committed), keyed by item and question text, so the numbers
the person answers stay the ones they saw. `heard --round` reads it back (@infer).

**Contract.**
*`anaxi-check round [--theme T] [--all] [--json]`*:
- Entries: open questions with a proposal, on current items; `--all` adds anyone's questions (D2+) even on built
  items. Each: `n`, theme, item, question number, level, who decides, the proposal, `unblocks`.
- Themes, first match wins: `project` (on a project decision item, or a proposal starting `per @`), `stack` (the
  question or proposal names a technology choice: language, framework, library, database, store, queue, cache, host,
  deploy, auth, API, protocol, format, platform, runtime), `scope` (D0, D1, or scope words: scope, non-goal, who,
  users, MVP, later, include), `experience` (screen, UI, copy, page, flow, button, notification, shows, sees),
  `other`. Inside a theme: person's first, then by how many items it unblocks.
- Then "needs a proposal first": open questions with none, by item.
- Footer: how to answer ("reply: accept all, or all except 3 and 7, with any changes"), and, when project entries
  are open, "settle 1–k first: the others lean on them".
- Saves `{ made, entries: [{ n, item, text }] }` to `$(git rev-parse --git-path anaxi-round.json)`; outside git,
  nothing is saved and `heard --round` is refused.
- Exit 0 always.

*`heard --round SEL --said "words" [--record] [--dry-run]`*: SEL as in @infer, over the saved numbers. An entry whose
question is gone or already answered is skipped and named. A correction ("3: Postgres") is the agent's edit to that
proposal before it runs `heard`.

*Upkeep.* The session-start hook adds, when entries are open: `⚑ round: N decisions ready to settle in one reply
(anaxi-check round)`.

## Open questions

- [x] D1 · (decide: person) Settle decisions in rounds, project-wide choices first, with the agent's recommendation on each? → decided: Tomasz Michalik 2026-12-02 (in chat): yes, stack first, then decisions in batches; said: "do this … as 0.15 first"
- [x] D2 · Where is the numbering kept between the sheet and the reply? → decided: Claude (agent) 2026-12-02: in the git folder, keyed by item and question text; line numbers move, the text rarely does
- [x] D2 · How are themes found? → decided: Claude (agent) 2026-12-02: by word lists, first match wins; a wrong theme only moves an entry on the sheet, so a simple rule is enough
- [x] D3 · The contract: `round`, the themes, `heard --round` → decided: Claude (agent) 2026-12-02: written above
