---
anaxi: "@upkeep"
depth: D3
risk: 1·1·1·1
about: [living-docs, agents]
uses: ["@decided", "@chat-answers", "@decision-round", "@infer"]
focus: now
built: yes (2026-12-02)
code: [../../../tools/lib/upkeep.mjs, ../../../tools/anaxi-check.mjs, ../../../tools/lib/guard.mjs, ../../../hooks/stop.mjs]
---
# Upkeep: the routine part, done without asking

**Why.** Anaxi already sees every change (the hooks, the pre-commit hook,
the reader), but it only reports, and the agent waits to be told. Most of what it reports needs no person: the index
is stale, an answer given in the chat waits to be recorded, a file belongs to no item, a slice is done but not
verified, code was built ahead of its design.

**What.** `anaxi-check upkeep` sorts every nudge into three: what the tool fixes
itself, what the agent does without asking, and what waits on the person. Done when, on a repo with a stale index, a
pending chat answer, an unmapped file and an open person's question, `upkeep --write` regenerates the index and
records the answer, lists the unmapped file for the agent, and names the question as the person's.

**Shape.** `tools/lib/upkeep.mjs` reads the nudges `evaluate` already makes and sorts them with a table of nudge code →
the agent's one-line task; the person's side comes from `round` (@decision-round). Writing goes through the existing
writers (`decide` for chat answers, `renderIndex` for the index), so upkeep adds no new way to change a doc. Chosen over
a hook that writes (changes behind the person's back mid-turn) and over a daemon (nothing to run or keep alive).

**Contract.**
*`anaxi-check upkeep [--write] [--json]`*, exit 0:
- **fixed** (only with `--write`; listed as "would fix" without): the index regenerated when stale; answers given in
  the chat recorded (N37, as `decide --pending --accept`).
- **for the agent** (routine; the skill does them without asking): N33 files to map (`/anaxi:adopt`), N25 `code:`
  paths that match nothing, N24 built ahead of its design (write the levels from the code, `→ from code <day>`), N23
  the design changed after the code (check the code against it, from `verify @id --bundle`; fix the code, or write the day on
  `built:`), N38 a done slice to verify, N30 a finished plan's item not marked built, N15 and N18–N21 references to
  fix, open anyone's questions (D2+) with no proposal (`infer`).
- **for the person**: the round (open questions with a proposal, @decision-round), with the held items it would
  free, and the person's questions with no proposal yet, counted.
- Each line: the code, the item, one line of what to do. JSON: `{ format, fixed: [...], agent: [...], person: [...] }`.
- When an agent's change touches behaviour or a decision, it stops being routine: it goes on the round as a
  proposal (the rule above: descriptive facts only).

*Hooks.* Session start adds one line when there's anything: `upkeep: 3 routine for the agent · 5 for you (anaxi-check
upkeep)`. The opt-in Stop hook adds the same line when the agent's list grew since it last said it; never a
`decision`, so the agent isn't made to continue.

*The skill.* After a change and before saying a task is done, the agent runs `upkeep --write` and does its list;
it brings the person one round, not a question at a time.

Split from @reverify on 2026-12-02: one item, one built mark. Upkeep was built; the re-verify bundle wasn't, and
`built: partly` hid which (decided 2026-11-30, @build-state: `partly` is never suggested). The bundle went into @drift-both's
`verify --bundle` on 2026-12-18, and @reverify is superseded.

## Open questions

- [x] D1 · (decide: person) Should routine upkeep happen without asking, with only behaviour and decisions brought to the person? → decided: Tomasz Michalik 2026-12-02 (in chat): yes, the watcher does the upkeep, not just reports it; asked only about drift that changes behaviour; said: "do this … as 0.15 first, test and verify the improvements dogfooding anaxi own repo"
- [x] D2 · May `upkeep --write` record chat answers? → decided: Claude (agent) 2026-12-02: yes; they carry the person's words, and the agent already records them (@chat-answers)
- [x] D2 · Should a hook write files? → decided: Claude (agent) 2026-12-02: no; hooks only say what's there, the agent runs `upkeep --write`, so nothing changes behind the person's back mid-turn
- [x] D3 · The upkeep contract → decided: Claude (agent) 2026-12-02: written above; the re-verify bundle's contract stays as its Shape says, built later (now @drift-both's `verify --bundle`)

## As built
- 2026-12-02 · `tools/lib/upkeep.mjs`, `anaxi-check upkeep`, the session-start and Stop lines; built in plan smarter (slice 2)
