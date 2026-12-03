---
anaxi: "@adopt"
depth: D3
risk: 1·1·1·1
about: [agents, progress, living-docs]
uses: ["@code-map", "@code-roots", "@decided", "@skill", "@infer"]
focus: now
built: yes (2026-12-02)
code: [../../../skills/adopt/, ../../../tools/lib/coverage.mjs, ../../../tools/anaxi-check.mjs, ../../../tools/lib/parse.mjs]
later: acceptance checks and issue links from the tracker, when @progress is built
---
# Adopt: an agent maps a project into its docs

**Why.** Docs fall behind the work. An existing project has no docs at all, and an active one has work that nothing
links to an item. Catching up by hand is the bookkeeping people skip. When the docs are behind, the fix should be
an instruction: "map the project in". It shouldn't be a chore.

**What.** `/anaxi:adopt` (a skill) and `anaxi-check coverage` (the map's other side) work together:
- `coverage` lists code no item's `code:` covers, by folder and size, and items whose `code:` matches nothing.
- The agent reads the code, tests, README, tracker and git log. For a folder no item covers, it drafts items at
  D1–D3 from the code, marked `source: code`, with `code:` filled in.
- For existing items, it proposes `code:` paths, acceptance `checks:` (@progress) and `Anaxi: @id` links to issues
  and commits.
- It marks what it inferred as `→ proposed:`, on unchecked questions, and leaves every why and what to a person
  (@decided).

Run again later, it only adds what's new since its last run, from git. It never blocks anything. It calls out what
it couldn't place and which decisions it left. Done when a run on an unmapped repo leaves every source folder
covered or listed, with no decision ticked.

**Shape.** Two parts, split by who can do them. `anaxi-check coverage` is mechanical and lives in
`tools/lib/coverage.mjs`: it reuses the code-roots file list (@code-roots) and the code map (@code-map). Reading code
and writing items is judgement, so it's the skill `/anaxi:adopt`, which drives `coverage`, `new`, `infer` and `round`.
Issue links and acceptance `checks:` wait for @progress (later:). Chosen over a generator that writes items from file
names (it would write plausible docs nobody checked) and over mapping only existing items (decided above).

**Contract.**
*`anaxi-check coverage [--since REF] [--json]`*, read-only, exit 0:
- Files: the code files git knows under `code.roots` (or the roots `anaxi-check roots` would suggest, said as such,
  when none are set), minus `code.ignore`. `--since REF` keeps only files added since REF.
- `covered: X of Y files (P%)`, then uncovered files grouped by folder (the folder two levels under its root),
  largest first, each with its file and line counts and the nearest item (the item whose `code:` shares the longest
  folder prefix, as N33's hint does), or `new item?` when none is near.
- Items whose `code:` matches no file (N25's list), so a stale path is fixed rather than a new item drafted.
- JSON: `{ format, roots, suggested, total, covered, folders: [{ folder, files: [...], lines, nearest }], stale:
  [{ item, path }] }`.

*`source: code`* is a known front-matter field (and a tag-line field): the item was drafted from the code, not
designed first. Status JSON carries it. It never changes a nudge; it goes when a person edits the item's D0
(the skill removes it then).

*The skill, `/anaxi:adopt [folder]`:*
1. Run `coverage`. Start from the largest uncovered folder, or the one asked for.
2. Files that belong to an existing item: add them to its `code:` (a descriptive fact; no question).
3. A folder no item fits: `anaxi-check new <name> --small`, then write D1–D3 from what the code does, with `source:
   code`, `built: yes (<day>)` and `code:`. The why, who and non-goals become proposals on D0–D1 questions,
   never stated as settled.
4. Run `infer @id` on each new item and write the remaining proposals (@infer).
5. End with one decision round (`round`) for the person instead of a question per item (@decision-round).
6. Report: covered before and after, items drafted, files it couldn't place, decisions left.

## Open questions

- [x] D1 · (decide: person) Should an agent ever draft items from code, or only map existing ones? → decided: Tomasz Michalik 2026-11-09 (in session: "easily rectified by instructions and having an agent consume more of your project and map it to anaxi docs", recorded by the agent): draft them too, marked `source: code`, with the decisions left open as proposals
- [x] D1 · (decide: person) Is this its own item, or part of @project-kinds? → decided: Tomasz Michalik 2026-11-09 (delegated in session, recorded by the agent): its own item, `next`, ahead of @project-kinds, since every kind of project falls behind its docs
- [x] D2 · How does a re-run know what's new? → decided: Claude (agent) 2026-12-02: coverage is computed fresh each time, so a re-run only sees what's still uncovered; `--since REF` narrows it to files added since a commit
- [x] D3 · The contract: coverage, `source: code`, the skill's steps → decided: Claude (agent) 2026-12-02: written above
