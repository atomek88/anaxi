---
anaxi: "@code-roots"
depth: D3
risk: 1·1·1·1
about: [agents, engine, living-docs]
uses: ["@code-map", "@engine", "@hard-gate"]
focus: now
built: yes (2026-12-01)
code: [../../../tools/lib/engine.mjs, ../../../tools/lib/config.mjs, ../../../hooks/after-edit.mjs, ../../../hooks/before-bash.mjs, ../../../tools/anaxi-check.mjs, ../../../tools/anaxi-mcp.mjs]
---
# Code roots: every source file has an owner

**Why.** The code-map reminder only speaks for files that are already mapped. In Carpe Diem, a refactor moved every
feature into `CarpeCore/Features/<Name>/`. Eight items' `code:` paths then pointed at folders that were gone, and from
then on every edit in the new folders was silent: the failure switched off its own warning. Six folders, including
the app shell, never had an owner at all.

**What.** A project names its source roots. A file under a root that no item's `code:` covers is called out: by the
edit hook the first time Claude edits it, and by `check` as N33. A `git mv` or `mv` of a mapped path names the items
whose `code:` must follow. With no roots set, nothing changes. Nothing blocks unless the project asks (@shared-hook).

Done when, in a fixture with `code.roots: ["src/"]`: creating `src/y/new.ts` makes the edit hook say no item owns it
(once), `check` reports N33 for it, and `git mv src/x src/feature/x` names @x before it runs.

**Shape.**
- `code: { roots: [...], ignore: [...], unmapped: "warn" | "block" }` in `anaxi.json`, globs relative to the project
  root. Files are listed with `git ls-files` (tracked and new but not ignored), so build output stays out.
- The engine gains `unmapped(model)`: files under a root, minus `ignore`, that `itemsForFile` returns nothing for.
  Ownership is the existing map: exact file, folder prefix, glob.
- `after-edit.mjs`: when a non-markdown file has no owner and is under a root, it says so once per file per session,
  with the items that own its nearest mapped folder as candidates.
- `before-bash.mjs`: on `git mv A B` or `mv A B` where A is in some item's `code:`, it adds context naming those
  items. It never denies.

**Contract.**
*Nudge.* N33 (`warn`; `code.unmapped` changes it): `<n> file(s) under the code roots belong to no item: <first three>
…; add them to the code: of the item they implement, or to code.ignore`. One nudge per project, not per file. `check --json` lists them
all under `unmapped`.
*Hook messages.*
- Edit: `Anaxi: <file> belongs to no item. Add it to the code: of the item it implements (nearby: @a, @b), or to
  code.ignore.`
- Move: `Anaxi: <path> is in the code: of @a, @b. After the move, point their code: at <new path>.`
*Command.* `anaxi-check file <path>` says `no item (under a code root)` for an unmapped file.

## Open questions

- [x] D2 · Which files count? → decided: Claude (agent) 2026-11-30: files git knows (`git ls-files --cached --others --exclude-standard`) under a root, minus `code.ignore`; outside git, a walk that skips dot-folders and `node_modules`
- [x] D2 · One nudge per file, or one per project? → decided: Claude (agent) 2026-11-30: one per project with a count, so a big unmapped tree doesn't drown other nudges; the JSON lists every file
- [x] D3 · The contract: config, N33, the hook messages → decided: Claude (agent) 2026-11-30: written above
