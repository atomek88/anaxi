---
name: anaxi
description: Track and steer how deep technical design docs go, using Anaxi depth marks (D0 Why → D4 Build) in ordinary markdown. Use when writing, reviewing or planning a TDD, epic, story, feature or shared component; when asked "is this designed enough?", "how deep do we need to go?", "what's left to document?", "is this ready to build?"; before implementing anything with a `depth:` mark (front matter, `>` tag line, heading badge or comment); when answering a question about how something in the project is designed, or why ("how does X work?", "why did we choose Y?"); before changing code that a design item lists in `code:`; and when building an index or a combined TDD from marked-up docs.
---

# Anaxi

Anaxi marks every design item with how deep it has been taken (D0–D4 by default; a project's `anaxi.json` can change the ladder), how deep it needs to go, and what it
uses. Your job is to read the marks, check them against the principles and questions, write the questions this
particular item needs, and **nudge**: say what to do next, including "this is enough, stop".

## Method files

Read only what the current procedure needs. Paths are relative to the method folder.

| File | Read for |
|---|---|
| `METHOD.md` | the ladder, rubric, targets and caps, shared items, composition (once per session) |
| `FORMAT.md` | every way an item, reference, level, checklist and canvas can be marked in markdown |
| `QUESTIONS.md` | principles (§2), level definitions (§3), the ten core questions (§4), project and item questions (§5) |
| `QUESTIONS_REFERENCE.md` | choosing and writing questions by project kind, stage and item type; the canvas |
| `NUDGES.md` | nudge codes, messages, the signals for N07 and N08, reporting order |
| `PROFILES.md` | `anaxi.json` settings and profiles |
| `skills/anaxi/references/question-library.md` | wording to borrow when writing questions; never applied automatically |
| `templates/` | starting files for a TDD, a small item, project questions, settings |
| `TOOLING.md`, `tools/SPEC.md` | the scripts, the index, rendering |

**Finding the method folder**, first match wins: `$ANAXI_HOME`; the `method` key in the project's
`anaxi.json`; a vendored `tools/anaxi/` in the project; when loaded from the Claude Code plugin,
`${CLAUDE_PLUGIN_ROOT}` (if that reads as a literal variable, you weren't loaded from the plugin); the npm package
(`anaxi --home` prints its folder); otherwise two folders above this skill (`skills/anaxi/` → the method root).
`anaxi <command>` and `anaxi-check <command>` are the same checker.

Then load the project's `anaxi.json` and `anaxi-questions.md`, if they exist, and apply them over the
profile (`PROFILES.md §1`). Item fields (`profile:`, `target:`, `skip:`, `focus:`) win over everything.

## The scripts

If they're installed (`node <method>/tools/anaxi-check.mjs`; see `tools/SPEC.md`), use them for everything
structural: finding items, targets and caps, gaps, blocked items, `later:` triggers, checklists,
the question set, the index. Do the semantic checks yourself (N05, N07, N08, N12, N16, N17). When something about the
setup looks wrong (the hook skips itself, an old version, N39, slow hooks), run `anaxi-check doctor` first: it says
what's wrong on this machine and the fix for each.

**Without the scripts**, find the items by hand. Items can be declared four ways (`FORMAT.md §1`), so search for
all of them:

```bash
grep -rln "^depth:\|^anaxi:" <docs>          # front matter (whole-file items)
grep -rn -A2 "^> .*depth:" <docs>             # tag lines
grep -rn "^#.*\`D[0-4]" <docs>                # heading badges
grep -rn "<!-- anaxi:" <docs>                # comments
grep -rn "@<id>\|<path-of-item>" <docs>       # who references an item
```

Then apply `METHOD.md §3–§6` and the triggers in `NUDGES.md §2`. Work out section levels with the heading
table in `FORMAT.md §4`.

## Procedures

### 1. Orient (start of any Anaxi task)

Read `INDEX.md` if the project has one; otherwise run `anaxi-check status`, or build the status table
yourself. Tell the user where things stand in at most five lines, then do the task. New to the project, or asked to
explain it to someone who is: `anaxi_tour` (or `anaxi tour [--area TOPIC]`) gives the whole of it in reading order,
from what it is to what not to rely on yet; read it before opening docs one by one.

### 2. Start an item

1. Make sure D0 is answered: problem, who, success, non-goals. If it isn't, ask the user. Never invent the *why*.
2. Score the risk (`METHOD.md §3`), one clause per score. Work out the target, then the effective target
   (`METHOD.md §3.1`).
3. Declare it in whichever form fits the doc (`FORMAT.md §1`): front matter for a whole TDD, a tag line for a
   section. For a new TDD, start from `templates/TDD.md`; for a small item, `templates/item.md`. Keep the
   team's own template if they have one: its headings map to levels already.
4. Add `uses:` for every dependency D1.touches names, as `[@id](path)`. If a shared item doesn't exist yet,
   create it at D0 and tell the user.
5. Report the target, and the questions for the next level (procedure 3).

### 3. Write the item's questions

For the item's next level, up to its effective target:

1. Collect what already applies: core questions (`QUESTIONS.md §4`) and project questions whose `when:`
   matches the item's `about:` (or that have no `when:`), with the project's changes to core.
2. Generate the item's own questions from the level's principles (`QUESTIONS_REFERENCE.md §7.1`). Take the
   "done when" and ask what, for *this* item, could stop it being true. Don't repeat questions that already
   apply. Borrow wording from the library when something fits.
3. Write them as a checklist in the item (`FORMAT.md §5`): zero to five per level, each with its level.
4. Point out to the user any question that would help the whole project; it could go in `anaxi-questions.md`.

### 4. Assess an item ("is this enough?", review)

1. List the questions that apply (procedure 3, steps 1–2, plus the existing checklist).
2. For each required one, decide: **answered** (quote the sentence), **skipped** (a `skip:` with a reason), or
   **missing**. Answers can be anywhere in the item, in any form. **Ignore the canvas** when deciding what is
   answered.
3. Check the level's "done when" (`QUESTIONS.md §3`) as a final test.
4. The *supported* depth is the highest level where nothing is missing at that level or any level before it
   (levels are cumulative). If it differs from the claimed depth, report N05 and propose the corrected mark. The
   script already reports levels with nothing written; you judge whether written levels are answered.
5. Check `uses:` (N02), open questions and unchecked boxes (N03), depth against the effective target (N01,
   N06), out of focus (N08), over-engineering (N07), and canvas content that something relies on (N17). For N07,
   N08 and N17, quote the text.
6. Report in the `NUDGES.md §4` order:

```
Recurring tasks — D2 → D3 (risk 2·1·1·1)     supported depth: D2
  N02 block  uses @scheduler, which is at D2 of its target D3 (owner: scheduling)
  N03 warn   2 open: DST handling (D3); paused series and the weekly cap (D2)
  N01 warn   missing at D3: D3.contracts, D3.failure
  N08 warn   "Rule grammar" designs RRULE parsing, which is in later:
Next: answer D3.contracts and D3.failure; leave RRULEs in later:.
```

### 5. Deepen an item

1. Assess first (procedure 4), and write the next level's questions (procedure 3).
2. Answer the **next level's** missing questions only. Don't jump levels, and don't go past the effective
   target.
3. Put the answers under the doc's own headings. Use the team's template if there is one, otherwise the
   headings in `FORMAT.md §4`. D0–D1 in domain words; technology from D2; D4 code is illustrative and stays in
   the doc. If the TDD is getting long, or the team keeps deep detail elsewhere, put it in a part instead
   (`part-of: @id` in `APPENDIX.md` or a file beside the TDD, linked from the TDD; `FORMAT.md §9`). When
   assessing, read an item's parts too: `anaxi-check status --json` lists them.
4. Exploration, options still in play and sketches go in the canvas. Out-of-scope design goes to `later:` with
   a trigger (N07, N08).
5. Decisions the user hasn't made become unchecked questions. Don't make them silently. Ask the user when a
   decision is theirs: anything costly or one-way, or anything touching product scope. **A proposal is not an
   answer:** write it on the open question (`- [ ] D3 · Retry policy? → proposed: 3 tries, then dead-letter`) and
   leave the box unchecked. Check a box, or write an answer as settled, only when the user gave or accepted it.
   Why and what (D0–D1, or a question marked `(decide: person)`) are the user's decisions: never decide them
   yourself. **When they answer in the chat**, you record it, with their words: update the proposal to what they
   said and add `→ answered in chat: <their name> <day>: "<their words, verbatim>"`, then run `anaxi-check decide
   --pending --accept` and commit (it writes `→ decided: <name> <day> (in chat): <answer>; said: "<words>"`). Quote
   them exactly; an answer you inferred, or one they didn't give, stays a proposal: ask. Tell them what you recorded.
   Never `decide` on a single question, and never ask the user to run anything for it. **Commands work in any shell**
   (bash, zsh, fish): one command, no loops, no unquoted variables to split; `decide --pending` covers any number of
   answers at once.
   On questions anyone decides (D2 and deeper, by default), you may answer, as `→ decided: <your name> (agent) <day>:
   …`. `anaxi-check decisions` lists what waits on whom; `decisions --who` shows the answers a person should check.
6. Update the marks: the new depth, `skip:`, `caveats:`, `later:`. Once the Shape says where the code will live,
   write it as `code:` (planned folders or globs) with `built: no`: that is what lets the gate warn an agent building there early. Re-score if certainty changed (N12). Then
   regenerate the index (`anaxi_index`, or `anaxi-check index`) if the project commits one. Never edit the index by
   hand.
7. When the effective target is reached with nothing open, say **enough** (its status; no nudge) and stop.

### 5.0 Draft first, ask once (@infer, @decision-round)

Don't ask a person question by question, and don't ask what the project already says.
1. `anaxi-check infer @id` gives the item's open questions, the project's decisions (`"project"`, default `@stack`)
   and the evidence: its code, tests, the README. Read what you need of it.
2. Write a proposal on **every** open question: `→ proposed: <answer> (from <path or @id>)`. Where a project
   decision answers it, say so: `per @stack: <answer>`. Anyone's questions (D2+) you may answer outright instead.
   Leave a question without a proposal only when nothing points to an answer, and say why.
3. Show the person **one scenario**: a short paragraph of how the item behaves that carries the proposals ("When X
   happens it does Y; if Z fails it does W"), plus a numbered line for any proposal that doesn't fit in it. Ask for
   yes, or corrections.
4. On their reply: change any proposal they corrected, then record it in one command, with their words verbatim:
   `anaxi-check heard @id all --said "<their words>" --record` (or a selection: `1,3-5`, `all,-3`). Write the
   confirmed scenario into the item, under the level it answers, with `(confirmed by <name> <day>)`. Tell them
   what you recorded.
5. **Across items, use a round**: `anaxi-check round` puts every proposal on one sheet, numbered, the project's
   choices first. Show it as printed; settle the project entries first when others lean on them. Record the reply
   with `anaxi-check heard --round "<numbers>" --said "<their words>" --record`; an answer they changed ("3:
   Postgres") is your edit to that proposal first.

The line it keeps: a proposal is never an answer. A why or a what is ticked only from the person's words.

### 5.1 Read before building

To answer a question about an item, start with `anaxi_outline` (or `anaxi-check outline @id`): every section with
its level, link, size and first sentence. Read only the section that answers it, and stop there. `where` and the
tour also show the project's **other docs** (README, guides, ADRs: markdown that isn't design), and `outline FILE`
outlines one. Learn from them, cite them, but they aren't the design: don't treat them as a contract, and don't update
them as part of design work unless asked. On N44 (an item's contract restates a reference doc), keep the text in the
reference doc and link it from the item (`parts:`). Before changing an
item, `anaxi_related` says what else the change touches. To build, read an item through `anaxi_context` (MCP) or
`anaxi-check context @id [--at Dn]`, not file by file: it returns the
item to the depth needed plus each thing it uses, once each, at the level needed, and the gate, and it follows a
superseded item to its successor. To get to know an item rather than build it, add `--uses outline` (`uses: "outline"`):
what it uses comes as outlines, not whole text. To find which file holds a message, setting or name, and which
design changes with it, `anaxi_where` (`anaxi where "TEXT"`). Asked why an item is the way it is, or who decided
something, `anaxi_why` (`anaxi why @id`) gives its why, each decision with who, when and their words, and its log. When you already know several things you need, ask for
them in one `anaxi_batch`. When the user wants to see the design, offer `/anaxi:watch`. For work of about a
week or more (several items, a `uses:` chain, a ◆ item), build from a plan: `/anaxi:plan` cuts one beside the design
and you tick it as the code lands; never write tasks into the items.

### 6. Gate (before implementing, always)

An item is **ready** when: it is at its **full** target (caps don't apply); nothing is open and every box is
checked; every `uses:` item is deep enough; and there are no `block` nudges. If it is ready, implement from the
item's levels and the contracts of what it uses. **Never from the canvas, and never from a guess at a missing
contract.** If it isn't ready, report N09 with the blockers before building, and don't open the gate yourself
(don't tick the person's questions or change settings to make it ready). Asked to build, you were not asked to design:
offer to draft the missing answers as proposals (procedure 5, step 5), list the decisions that are the user's, and
ask whether to build now or design first. Deepen without asking only when the
user asked you to design or deepen the item. If the user says "build it anyway", build: it's their call. Anaxi never stops an edit; when one goes ahead of the
design, the hook says so (`Anaxi's gate: …`, once per session for those items). Then say what's missing in one line,
and keep the design in step in the same change: write what you build into the item (its missing levels, your choices
as `→ proposed:` on its open questions), and leave the person's decisions to them. A throwaway spike to learn something is fine if asked for, outside `code:` and never marked built. Never deepen an item someone else owns (a `uses:` blocker) without
being asked; name it as the blocker.

After building, mark it: `built: yes (today)`, and `code:` with where it went (relative to the item's file; folders
and globs are fine, and a file can be in several items). Built from a plan, the plan holds the build state instead:
verify each slice, and `anaxi-check plan close` writes `built:` at the end (`/anaxi:plan`). Where the code differs from
the design and you keep it, write one line under `## As built` on the item (`- <day> · <sha> · <where>: what differs.
Why: …`); if it goes against a person's decision, also add a `(decide: person)` question: keep it, or change the code. Before changing a file's behaviour, ask
`anaxi_for_file` (the plugin also says it the first time you edit a mapped file): read those items' contracts, and
update their design in the same change when behaviour changes. On N26 (the code moved since the item was checked),
read `anaxi verify @id --bundle` (or `anaxi_verify` with `bundle: true`): if the code and design still agree, `verify
@id --by agent`; if a name, path or count is now different, fix it in the design marked `→ from code <day>`, then
verify; if behaviour or a decision changed, add the question with `→ proposed:` and leave it for the person. On N23 (the design changed after the code), read what changed in the design and check the code against it
before anything else; then fix the code, or write today's date on `built:` once it matches. On N24 (built ahead of its
design), write the missing levels from what the code actually does, and say which parts you inferred. Never set
`built: yes` on something you didn't build or check.

### 6.1 Superseded, retired, archived (FORMAT.md §10)

- **Never build from, cite or extend a superseded, retired or archived item** (`status --all`, or a
  `superseded-by:` / `retired:` mark, or a file under the archive). Follow `superseded-by:` to the current
  successor and use that; mention the old one only when asked why something is the way it is.
- When a change to an item isn't compatible and something was built from it, or other items depend on it,
  propose superseding rather than rewriting: `anaxi-check supersede @old --by @new --why "…"`. Dropped with no
  replacement: `retire`. Out of the way: `archive`; gone: `delete` (only committed files). `restore` undoes.
  These change files, so say what you'll run and why before running them.
- Act on N18 (point uses at the successor), N19 (add the missing side), N20 (move open questions to the
  successor) and N21 (say why it was archived; pick a new id).
- A replaced decision inside a living TDD goes under a `Decision log` heading, not deleted.

### 7. Index and compose

- **Index:** `anaxi_index` (MCP) or `anaxi-check index` after any change to marks. Only when neither is available,
  edit `INDEX.md` by hand in the shape of `TOOLING.md §4.2` and say it was edited by hand (CI will regenerate it if
  set up).
- **A combined document** (only if asked): the roots and their sub-items, then everything they `uses`,
  transitively (`anaxi-check uses` lists them), each once; the status table first; canvas labelled; superseded
  and retired items left out unless asked for history. Assemble it
  yourself (`anaxi-render` isn't built yet) and say so.
- Prefer pointing people (and yourself) at the docs and the index over generating a copy.

### 7.1 Upkeep (@upkeep)

After a change, and before saying a task is done, run `anaxi-check upkeep --write`. It regenerates a stale index and
records answers given in the chat, then lists the rest in two, each line saying what to do: **for the agent** and
**for the person** (decisions). Do the agent's list without asking; it's routine. A fix that changes behaviour or decides something isn't routine: it goes to the person as a
proposal. Bring the person's list as one round (5.0), not a question at a time. To map a project's code into items,
`/anaxi:adopt`.

### 7.2 After Anaxi is updated (@upgrade)

When the brief or status says N43 (the project is pinned to an older Anaxi), run `anaxi upgrade`. It lists, per
release since the pin, what to do (`do:`), old marks with where they are in this project (`old:`), and what's
optional; then the setup doctor finds. Do the `do:` and `old:` tasks as routine work (an old mark that needs judgment,
like which part of a `built: partly` item is built, goes to the person as a proposal); mention the `optional:` ones in
a line. Then `anaxi upgrade --done` writes the new pin; commit it with the changes. A project with no pin: ask which
version it was set up with and pass `--from X.Y`.

### 8. Improve the questions

- Item questions that keep recurring: suggest moving them to `anaxi-questions.md`. Edit it if the user agrees.
- Good project questions that would help others: suggest adding them to the library.
- A core question that didn't fit, or a principle that seems wrong: add a row to `QUESTIONS.md §7`, with the
  failure the change would prevent, and tell the user. Don't change core or the principles yourself.

## Rules

- The marks are a claim; the content is the evidence. When they disagree, say so and propose the fix.
- "Enough" is an outcome to report clearly, not a gap to fill.
- Shallow on purpose (`later:`, `caveats:`, canvas) is fine. Shallow by accident is the problem.
- Don't restructure people's docs to fit Anaxi. Mark them up where they are.
- Keep reports short. Point at the item and the question; don't restate the method.
- The levels, rubric and questions are defaults. Use the project's ladder (`anaxi.json` → `levels`) and its
  "done when" tests. When a default keeps getting in the way (people fight a score, skip the same question,
  or an idea doesn't fit a level), suggest the change to `anaxi.json` or `anaxi-questions.md` instead of
  bending the doc to fit.
