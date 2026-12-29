---
anaxi: "@code-map"
depth: D2
risk: 1·0·1·1
about: [agents, engine]
uses: ["@built", "@engine", "@mcp"]
built: yes (2026-12-29)
code: [../../../tools/lib/engine.mjs, ../../../tools/lib/where.mjs, ../../../tools/lib/coverage.mjs, ../../../tools/anaxi-mcp.mjs, ../../../tools/anaxi-check.mjs, ../../../hooks/after-edit.mjs]
---
# Code → design lookup (`code:` as the map)

**Why.** An agent editing `src/messaging/send.ts` isn't told that the file is part of @messaging, that @messaging's
contract says retries are idempotent, or that the design is still being decided. It changes code against a design it
never read, and the design and the code drift apart silently.

**What.** The map is the `code:` field items already have: each item lists the files, folders or globs it's built in
(`code: [../../src/messaging/**, ../../src/shared/queue.ts]`), so a file can belong to several items, which is how
cross-cutting code is described: an @auth or @logging item lists what it spans. Nothing is written in code or config
files. From the map: `anaxi_for_file(path)` and `anaxi-check file <path>` list the items a file belongs to, with
their depth, built state, drift and contract links; and when an agent edits a mapped file, it is told once per
file per session which items it touches and to check the change against them: Claude Code after the edit (its
after-edit hook), Codex and OpenCode before it (their edit hook, which is all they have; since 2026-12-29). Done when an agent editing a mapped file
names the item and reads its contract before changing behaviour. Out of scope: finding the mapping automatically.

The other way round, from a piece of text: `anaxi where "TEXT"` (`anaxi_where`) finds the code files under the roots
that contain it (a literal, case-insensitive match), grouped by file with their lines, each with the items whose
`code:` holds it, the item whose design quotes the text first; and the design sections that quote it, with their
level and `file:line`. So "which file holds this warning, and which design changes with it?" is one call, without
reading code. Exit 0, 1 when it's nowhere, 2 with no text; at most 20 files and 20 design hits.

**Shape.** One reverse index built from `code:` on every call, no stored map: an entry matches a file exactly, as a
folder prefix, or as a glob (`*`, `**`, `?`, the same globs as `docs`). Mapping lives on the items, not in a central
`anaxi.json` table, so each feature says where it is built next to its design, and a review of the design is a review
of the map. Chosen over markers in code (`// @anaxi: @messaging`), which every file and language would need. Drift
works for globs through git's `:(glob)` pathspecs. The hook is a PostToolUse note, once per file per session, so it
doesn't repeat on every edit; `hooks.codeMap: false` turns it off. The risky part is a stale map: N25 flags a path or
glob that matches nothing.

## Decision log
- 2026-12-16 · `anaxi where` added. → decided: Tomasz Michalik 2026-12-16 (in chat): build it; said: "yes go ahead with My recommendation: build anaxi where and anaxi_batch now, skip code mode for now". Why: in both onboarding checks every agent had to guess, from the design, which file holds the gate's warning; `anaxi file` goes from a file to its items, but nothing went from a text to its file.
