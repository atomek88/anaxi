---
anaxi: "@reverify"
depth: D3
risk: 1·1·1·1
about: [living-docs, agents]
uses: ["@drift-both", "@mcp", "@engine"]
focus: now
built: partly (2026-12-02)
code: [../../../tools/lib/upkeep.mjs, ../../../tools/anaxi-mcp.mjs, ../../../tools/anaxi-check.mjs, ../../../hooks/session-start.mjs, ../../../hooks/stop.mjs]
---
# The re-verify loop

**Why.** Drift (@drift-both) says the design and the code may disagree; someone still has to check. That check is
where the docs improve themselves, and it should take an agent one bounded call, not a reading of the whole repo.

**What.** `anaxi_reverify @id` (MCP) and `anaxi-check reverify @id` hand whoever checks one bundle: the code diff
since the baseline, limited to the item's `code:`; the design diff since then; the item's contracts and acceptance
criteria, and the contracts of what it uses. The checker then confirms they agree (`verify` writes the day), edits the
design where the code is now the truth and nothing is a decision, or proposes, as unchecked questions, where it's a
decision (@decided) or where the code broke the contract. `--bundle > recheck.md` writes the same bundle as a prompt
file for tools without MCP. `reverify --all` lists drifting items, sorted by drift size times how many items use them;
the reader shows it as a heat map. Done when an agent, given only `anaxi_reverify @x` on a drifted item, either
clears it or leaves proposals, with no other reads.

**Shape.** `tools/lib/reverify.mjs` builds the bundle from `git.mjs` (diffs since the baseline) and `context`
(contracts), cut to a word budget: the diff stat always, hunks until the budget runs out, contracts always. MCP gains
its second write, `anaxi_verify`, after `anaxi_index`. Chosen over handing agents raw `git log` (unbounded) and over
re-reading the whole item set (the reason `anaxi_context` exists).

**Upkeep: the routine part, done without asking.** Anaxi already sees every change (the hooks, the pre-commit hook,
the reader), but it only reports, and the agent waits to be told. Most of what it reports needs no person: the index
is stale, an answer given in the chat waits to be recorded, a file belongs to no item, a slice is done but not
verified, code was built ahead of its design. `anaxi-check upkeep` sorts every nudge into three: what the tool fixes
itself, what the agent does without asking, and what waits on the person. Done when, on a repo with a stale index, a
pending chat answer, an unmapped file and an open person's question, `upkeep --write` regenerates the index and
records the answer, lists the unmapped file for the agent, and names the question as the person's.

**Contract.**
*`anaxi-check upkeep [--write] [--json]`*, exit 0:
- **fixed** (only with `--write`; listed as "would fix" without): the index regenerated when stale; answers given in
  the chat recorded (N37, as `decide --pending --accept`).
- **for the agent** (routine; the skill does them without asking): N33 files to map (`/anaxi:adopt`), N25 `code:`
  paths that match nothing, N24 built ahead of its design (write the levels from the code, `→ from code <day>`), N23
  the design changed after the code (`reverify`: check the code against it; fix the code, or write the day on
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

## Open questions

- [x] D1 · (decide: person) Does an agent's "verified" count like a person's? → decided: Tomasz Michalik 2026-11-07 (in session, recorded by the agent): yes, recorded as the agent's (`built: yes (<day>, agent)`), shown apart, and replaced by a person's check (decided with @drift-both)
- [x] D2 · The word budget? → decided: Claude (agent) 2026-11-09: 3,000 words by default, `--words` to change it
- [x] D2 · May an agent edit the design from the code? → decided: Claude (agent) 2026-11-09: for descriptive facts only (names, paths, counts), with `→ from code <day>`; anything about behaviour or a decision goes as a question
- [x] D1 · (decide: person) Should routine upkeep happen without asking, with only behaviour and decisions brought to the person? → decided: Tomasz Michalik 2026-12-02 (in chat): yes, the watcher does the upkeep, not just reports it; asked only about drift that changes behaviour; said: "do this … as 0.15 first, test and verify the improvements dogfooding anaxi own repo"
- [x] D2 · May `upkeep --write` record chat answers? → decided: Claude (agent) 2026-12-02: yes; they carry the person's words, and the agent already records them (@chat-answers)
- [x] D2 · Should a hook write files? → decided: Claude (agent) 2026-12-02: no; hooks only say what's there, the agent runs `upkeep --write`, so nothing changes behind the person's back mid-turn
- [x] D3 · The upkeep contract → decided: Claude (agent) 2026-12-02: written above; the re-verify bundle's contract stays as its Shape says, built later

## As built
- 2026-12-02 · upkeep: built (`tools/lib/upkeep.mjs`, `anaxi-check upkeep`, the session-start and Stop lines). The re-verify bundle (`reverify`, `anaxi_reverify`, `anaxi_verify`) waits for @drift-both's `git.mjs`, so the item is `built: partly`, and `reverify.mjs` joins `code:` when it is written
