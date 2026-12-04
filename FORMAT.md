# Anaxi format: marking up ordinary markdown

Anaxi adds marks to markdown you already write. It doesn't impose a document structure. A doc that follows
a common TDD template works as-is once it has one tag; a loose page of notes works too. Everything here
reads fine on GitHub, in an IDE, and to an LLM, without being rendered.

**Rule of thumb:** use whichever form you like for each mark. The tools accept all of them, and so do agents.

## 1. Declaring an item

An item is anything with a depth: a whole TDD, one section of it, a story, a shared API. Declare it in any of
four ways:

| Form | Use for | Looks like |
|---|---|---|
| **Front matter** | a whole file is one item (a typical TDD) | YAML at the top of the file |
| **Tag line** | a section is an item | a `>` blockquote right under the heading |
| **Heading badge** | a small item that needs only an ID and a depth | inline code in the heading |
| **Comment** | marks that shouldn't show when the doc is read | an HTML comment under the heading |

```markdown
---
anaxi: "@recurring"
depth: D2 → D3
risk: 2·1·1·1
about: [data, async, ui]
uses: ["@task-api", "@scheduler"]
focus: now
later: custom recurrence rules (when 10% of active users use recurrence)
---
```

```markdown
## Task API
> @task-api · depth: D3 🎯 · risk: 2·2·0·0 · about: api · uses: @stack
```

```markdown
## Settings screen `@settings` `D1 🎯`
```

```markdown
## Offline sync
<!-- anaxi: @offline-sync · depth: D1 → D2 · risk: 1·1·1·1 -->
```

All four take the same fields ([METHOD §4](METHOD.md#4-the-tag-line)). Items nest the way headings nest: a
file-level item contains its section items.

## 2. Badges and icons

Badges are inline code (`` `D2 → D3` ``), which GitHub and most editors show as a small chip. Icons are
optional, and the tools treat each one exactly like the word next to it:

| Icon | Word | Meaning |
|---|---|---|
| 🎯 | `enough` | reached its target depth. It means "designed enough", not "done" |
| ⬇️ | `gap` | below its target: go deeper |
| ⛔ | `blocked` | waiting on something it uses, or on an open question |
| ❓ | `open` | an open question |
| ✂️ | `trim` | deeper than it needs to be now: over-documented |
| ⏸️ | `later` | deferred, with a trigger |
| ⚠️ | `caveat` | a known limit accepted at this depth |
| 🎨 | `canvas` | unbound exploration, not committed (§6) |

**What's built: one mark, nothing finer.** 🎯 means the design is deep enough for its risk, not that it's
built. Whether it's built is `built: no | yes`, on the item or on any sub-item, so the sections of a doc
can be checked off one by one. There's no in-between: work in progress shows in the build plan, and `built: partly`
(read in older docs) is a nudge to split the item (N40), and the host shows the roll-up (`2/3`). `code:` says where it's built: files, folders or
globs (`../../src/messaging/**`), relative to the item's file, like a link. Together they are the **code map**: a file
can be in several items' `code:` (cross-cutting code gets its own item, like @auth or @logging, listing what it
spans), and the tools read it backwards, so an agent editing a file is told which designs it belongs to. Nothing is
written in code or config files. Write `code:` as soon as the design says where the code will live, with `built: no`: planned paths
needn't exist yet, and an agent editing there before the item is ready is told so (the gate warns, it never refuses). Add the day the code
was last checked against the design,
`built: yes (2026-10-30)`; when the design changes after both the code and that day, the checker warns (N23).
Tasks, estimates and who's doing them stay in your tracker. The checkboxes in an item's question list (§5) mean
"answered", never "built".
An item drafted from existing code, rather than designed first, carries `source: code` (@adopt): its why and what
are proposals until a person answers them. It changes no nudge.

```markdown
---
anaxi: "@recurring"
depth: D3
built: no
code: [../../src/recurring/, ../../src/jobs/materialize.ts]
---

## Series editing `@recurring-edit` `D3 🎯`
> built: yes
```

Writing `D3 🎯` or `D3 enough` in a tag is the same thing. Generated output (the index, the status table) uses icons,
because they scan quickly in a long list.

## 3. References

| Form | Example | Counts as |
|---|---|---|
| `@id` | `@task-api` | a reference anywhere: tag, front matter or text |
| markdown link to a tagged item | `[Task API](../shared/task-api.md)` or `[Task API](../shared/task-api.md#task-api)` | a reference, when the target file or heading is tagged |
| both | `[@task-api](../shared/task-api.md)` | both; the recommended form, readable and clickable |

- References in **`uses:`** are dependencies: they drive the blocked nudge (N02) and the order things are
  rendered in.
- References in **body text** are mentions. They are used for navigation and "mentioned by", not for nudges.
- A link to an untagged doc is an ordinary link. Anaxi ignores it.

## 4. What level a piece of content is at

Inside an item, the tools work out which level each section belongs to, in this order:

1. **An explicit mark wins:** a heading that starts with `D0`–`D4` (`### D2 Shape`), a badge in the heading
   (``### Rollout `D4` ``), a bold lead-in (`**Shape.**`), or a comment (`<!-- D3 -->`) before a paragraph.
   A comment directly under a heading marks the whole section, like an invisible badge, so its subsections inherit it:
   the way to join a reference doc to an item as a part without changing how it reads.
2. **Otherwise the heading name:** common TDD section names map to levels (table below). Matching ignores
   case and ignores words like "the", "our", "proposed" or "detailed".
3. **Otherwise the section above:** an unmapped heading takes the level of the nearest mapped heading above
   it. If there isn't one, the section is *unclassified*: it is shown at every level and counts for nothing.

**The claim needs its levels written.** Levels are cumulative, so the script counts an item only up to the
first level, from D0, with nothing written under it (fewer than `nudges.levelWords` words, default 10).
`depth: D4` over a why, a what and a build paragraph counts as D1, and the status says "D1 (claims D4)" (N05).
Write the missing level or lower the claim. **A claim is never taken on trust:** an item with no text marked at
any level shows nothing (`— (D3?)`) until its text is marked, by headings, lead-ins, or your template's heading names
in `anaxi.json` `sections`. `nudges.levelWords: 0` turns the whole check off for a project that doesn't want it.

| Level | Heading names that map to it |
|---|---|
| D0 | Summary, Overview, TL;DR, Context, Background, Problem, Motivation, Goals, Non-goals, Success metrics, Why |
| D1 | Requirements, User stories, Use cases, Scope, Out of scope, Acceptance criteria, Behavior, User experience, User flow, Edge cases, Dependencies |
| D2 | Design, Architecture, High-level design, Approach, Solution, Alternatives considered, Tech stack, Decisions, Trade-offs, Risks, Cross-cutting concerns, Security, Privacy, Observability, Scalability, Cost |
| D3 | API, Interfaces, Contracts, Data model, Schema, Events, Messages, Error handling, Failure modes, State machine, Compatibility, Versioning, Limits |
| D4 | Implementation, Implementation plan, Tasks, Work breakdown, Milestones, Code, Examples, Testing, Test plan, Rollout, Migration plan, Deployment |
| canvas | Canvas, Sketch, Ideas, Brainstorm, Notes, Thoughts, Visuals, Mockups, Appendix |
| questions | Open questions, Questions, FAQ |

A project can add or change names in `anaxi.json` (`"sections": { "D2": ["Shape of it"] }`), for example to
match its own TDD template.

The mapping is what lets a standard TDD be read at one altitude ("show me D0–D1") without changing it. It is
a guide for readers and tools; it is **not** how depth is measured. Depth is still which questions are
answered, wherever the answers are.

## 5. Item questions

A checklist inside the item ([QUESTIONS.md §5.2](QUESTIONS.md#52-item-questions)):

```markdown
### Open questions
- [x] D1 · Editing a series: this one, or all future ones? → all future ones (see Behavior)
- [ ] D3 · What happens to an occurrence that falls in a DST gap?
```

Unchecked boxes count as open questions. Checked ones are answered.

**Who decides, and who did.** A question can say who decides it, and an answer can say who gave it and when:

```markdown
- [ ] D1 · (decide: person) Weekly on which day? → proposed: the day it was created
- [x] D2 · Store the rule or the dates? → decided: Sam Lee 2026-11-09: the rule, expanded a week ahead
```

Without a marker, `decideBy` in `anaxi.json` gives the default per level (`{ "D0": "person", "D1": "person" }`):
why and what are a person's, shape and contract anyone's. A name ending in `(agent)` is an agent's answer. An
agent proposes on a person's question (`→ proposed: …`, box unchecked), and the person records it, in their editor
or with `anaxi-check decide @id N "answer"` (`--accept` takes the proposal). On an item the gate holds, the agent's
hook warns an agent ticking a person's question; everywhere else an agent's answer to one is called out
(N29, `anaxi-check decisions --who`). Neither blocks. Old answers with no `decided:` stay valid.

When the person answers in the chat, the agent writes their words after the proposal and leaves the box unchecked:
`→ proposed: … → answered in chat: <name> <YYYY-MM-DD>: "<their words>"`. Recording it (`decide --pending --accept`)
keeps the words once and the day they were said: `→ decided: <name> <day> (in chat): answer; said: "<their words>"`.
The agent records such an answer itself, on any item, because it carries the person's own words; the person never
has to run a command for it.

## 6. Canvas: unbound space

Every item can have a **canvas**: a place for the shape of the idea, sketches, visualizations, diagrams,
mockups, half-formed thoughts, links, alternatives you're still playing with. Anything that doesn't fit a
question, or that you aren't ready to commit to.

Mark it with a canvas-named heading (`## Sketch`, `## Ideas`, `### Canvas`), a 🎨 in the heading, or
`<!-- canvas -->`.

| Rule | Why |
|---|---|
| **Anything goes.** No questions, no budget, any format (Mermaid, images, tables, lists, prose) | thinking needs room |
| **Doesn't count toward depth.** A canvas can't make an item D3 | depth means committed answers |
| **Exempt from** over-documented, over-engineered and out-of-focus nudges (N06, N07, N08) | exploring isn't over-engineering |
| **Not a source of truth.** Readers and agents may use it for context, but must not treat it as decided | commit or explore, and say which |
| **Promote what matters.** When a decision or answer relies on something in the canvas, move it into the level it belongs to | N17 points this out |

Rendered and indexed output shows the canvas, clearly labelled "🎨 exploration, not committed".

## 7. A standard TDD, marked up

Most TDD templates (Google-style design docs, RFCs, ADR-heavy docs) need only front matter and a checklist.
Their headings already map to levels:

```markdown
---
anaxi: "@recurring"
depth: D2 → D3
risk: 2·1·1·1
about: [data, async, ui]
uses: ["@task-api", "@scheduler", "@stack"]
---
# Recurring tasks

## Context and goals            ← D0
## Non-goals                    ← D0
## Requirements                 ← D1
## Proposed design              ← D2
## Alternatives considered      ← D2
## API                          ← D3
## Data model                   ← D3
## Implementation plan          ← D4
## Testing                      ← D4
## Rollout                      ← D4
## Open questions               ← checklist
## Appendix: sketches           ← canvas
```

Full template: [templates/TDD.md](templates/TDD.md). A smaller one for stories and small items:
[templates/item.md](templates/item.md).

## 8. Writing for LLMs

Agents work best with the same habits that help people:

- **Keep marks near what they describe.** A tag under its heading beats a separate status file.
- **Prefer `[@id](path)` links**, so an agent can follow a reference without searching.
- **Use real headings.** Agents (and the tools) find sections by heading. Bold text pretending to be a heading
  is harder to find.
- **Put the why first.** An agent that reads only the first screen of a file should still get D0.
- **Don't hide decisions in the canvas.** Agents are told not to treat it as decided.
- **Split long docs with parts** (§9), not with one 2,000-line file. An agent can open only the part it needs.

## 9. Parts: detail kept in another file

A TDD doesn't have to hold every level itself. Deep detail (contracts, data models, build steps) can live in an
`APPENDIX.md`, or in its own file next to the TDD, and still count as the item's content. Mark it `part-of:`:

```markdown
## Recurring tasks: series record `D3`
> part-of: @recurring
```

or, for a whole file, front matter `part-of: "@recurring"`. Then link to it from the TDD, so readers find it:
`The series record is in the [appendix](APPENDIX.md#recurring-tasks-series-record-d3).`

| Rule | Why |
|---|---|
| **A part counts as its host's own content.** Its sections, levels, checklist and `uses:` add to the host's | depth is about what's answered, not which file it's in |
| **A part has no depth, target or status of its own.** The host's `depth:` is the one claim | one item, one claim |
| **Section levels work as usual**: heading names, or a `` `D3` `` badge on the part's heading | nothing new to learn |
| **One appendix can hold parts of many items**, one heading each | a single place for detail, if the team prefers it |
| **`INDEX.md` lists each item's parts** | the super-TDD shows where everything is |
| **Move parts freely** as the docs grow: inline into the TDD, out to an appendix, into their own file | where content lives is a reading choice; only `part-of:` has to stay |

**Listed from the item's side.** When the detail is a file that shouldn't carry Anaxi marks (a spec, a README,
anything outside the design folder), list it on the item instead: `parts: ["../../tools/SPEC.md#3-parsing (D3)"]`
(front matter) or `parts: [Spec §3](../../tools/SPEC.md#3-parsing) (D3)` (tag line). The path is relative to the
item's file, like a link; the anchor picks a heading and everything under it, or leave it out for the whole file;
`(D3)` sets the level of all of it, subsections included (without it, heading names decide). Nothing is written in
the listed file; a part whose file or heading is gone is an error. This is how a design folder stays self-contained.

A part is committed content. Exploration still goes in a canvas: a heading named `Appendix` *inside* a TDD is
canvas (§6); a `part-of:` section in `APPENDIX.md` is not. When a part grows into something other items use
(an API, a store), make it a shared item with its own `@id` instead.

## 10. Superseded, retired, archived

Designs get replaced. The old one is still worth reading (it explains what was built from it, and why the new
one exists), but it must not read as current: agents read everything and can't tell. So the change is a mark,
never just a folder name or a deletion.

| State | Mark | What changes |
|---|---|---|
| **current** | (none) | counted, nudged and gated as usual |
| **superseded** | `superseded-by: @new (why)` on the old item, and `supersedes: @old` on the new one | stays where it is, so links still work; leaves the status table, targets and gates; `INDEX.md` lists it under "Superseded and retired" with its successor |
| **retired** | `retired: 2026-11-02 (why)`: dropped, nothing replaces it | the same, with no successor |
| **archived** | the file is in the archive folder (`archive` in `anaxi.json`, `docs/archive` by default), with `archived-from:` | still read for references, never for status |

```markdown
---
anaxi: "@polling-sync"
depth: D2
superseded-by: "@scheduler (an event-driven planner replaced the per-minute poll)"
---
```

The marks work in every declaration form: front matter, tag line, comment, heading badge. A section item inside
a superseded doc goes with it.

**Inside a living TDD**, a replaced decision or section is kept under a heading named `Decision log` (or
`History`, `Previous design`), or a heading with a `` `superseded` `` badge, or with a `> superseded-by: …` line
under it. Like the canvas, it's kept and labelled and never counted. An `@id` written there isn't an ordinary
mention: it says the change went with a change to that item, and shows as **changed with**, both ways.

**As built.** Where the code was built differently from the design and kept that way, the item says so under a heading
`As built`, one line per difference (@as-built):

```markdown
## As built
- 2026-11-30 · a1b2c3d · slice 2: tokens are kept in the Keychain, not the settings file. Why: the extension reads them
```

A line is `- <YYYY-MM-DD> · <sha> · <where>: <what differs>`; the sha and where are optional, and a line without a day
is kept as it is. Like the decision log, it's a record, not design: never counted, and editing it isn't design drift
(N23, N31). A note that goes against a person's decision also adds a `(decide: person)` question to the item.

**Deleting.** Once an archived doc is no longer read, it can be deleted: git keeps it. `archive/RETIRED.md`
keeps one row per deleted `@id` (date, why, successor, last commit), so the id is never reused by accident.

**Moving between states** is done by the checker, which edits the marks, moves the file and fixes the links:

```bash
anaxi-check supersede @old --by @new --why "…"   # both sides marked
anaxi-check retire    @id --why "…"              # dropped, no successor
anaxi-check archive   @id [--why "…"]            # a whole-file item moves to the archive; links are rewritten
anaxi-check restore   @id                        # back to current, and out of the archive
anaxi-check delete    @id                        # an archived, committed file is removed; RETIRED.md keeps the id
```

Each takes `--dry-run`. `restore` undoes `supersede`, `retire` and `archive` exactly. When to supersede rather
than edit: [METHOD.md §6.1](METHOD.md#61-superseding-retiring-archiving).
