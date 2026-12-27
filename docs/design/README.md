# Anaxi's own design

Anaxi documented with Anaxi, in one folder: nothing outside `docs/design/` carries a mark. One item per part of the
tool says what it is for, what it does and how it is shaped; its contract is the reference docs (METHOD, FORMAT,
QUESTIONS, NUDGES, tools/SPEC, the skill), listed on the item as `parts:` with the level they answer, so nothing is
written twice.

- `anaxi.json`: the settings, found from the repo root (docs/design is a conventional design folder)
- `shared/`: what the tool's features build on (the method, the markup, the questions, the engine)
- one folder per topic, the item's first `about:` (`agents/`, `cli/`, `ui/`, `living-docs/`, `decisions/`,
  `portability/`, …), the same groups as the tour: a map of the system as it is, not of when each part was designed.
  When an item's first topic changes, its file moves with it; a move alone isn't a design change
- `archive/`: items no longer current, kept for why (`anaxi archive @id`)
- `plans/`: the build plans, the record of each piece of work; finished ones stay as history
- [INDEX.md](INDEX.md): generated; `node tools/anaxi-check.mjs index`

Read it with `/anaxi:watch` from the repo root, or `node tools/anaxi-check.mjs status`.
