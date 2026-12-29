<!-- >>> anaxi (written by anaxi init --agent; edit outside these lines) -->
## Design docs (Anaxi)

This project's design docs carry Anaxi depth marks (D0 Why → D4 Build). Before designing or building a marked item,
use the anaxi skill (`.agents/skills/anaxi`), and read what to build from with `anaxi context @id` (or the
`anaxi_context` MCP tool). `anaxi status` shows where things stand; `anaxi gate @id` says whether an item is ready.
Anaxi never stops your work: when an edit goes ahead of the design, it says which items it touches, and you bring
their design up to date in the same change. Anaxi never edits the docs itself: when your change alters what a built
item does, update its design in the same commit; when it doesn't, add `Anaxi: no-design-impact @id` to the commit
message (the pre-commit hook says which items). A person's decisions (D0–D1, or `(decide: person)`) stay theirs: write
your answer as `→ proposed: …` and ask.
<!-- <<< anaxi -->
