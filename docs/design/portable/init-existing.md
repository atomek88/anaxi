---
anaxi: "@init-existing"
depth: D3
risk: 1·1·1·1
about: [cli, portability, living-docs]
uses: ["@init", "@code-roots", "@shared-hook", "@version-pin"]
focus: now
built: yes (2026-12-01)
code: [../../../tools/anaxi-init.sh, ../../../tools/lib/roots.mjs, ../../../tools/anaxi-check.mjs, ../../../skills/init/SKILL.md]
---
# Init on a project that already has docs, and code roots suggested

**Why.** On Carpe Diem, `anaxi-init` couldn't be used to install the 0.13 hook: the project's docs are in `specs/`
with `anaxi.json` at the root, and init would have added `docs/design/` with a questions file, a stack item and a
features folder nobody wanted. The hook was copied in by hand. And `code.roots`, which every check of code against
design depends on (@code-roots), is the one setting init leaves for a person to write.

**What.** Init on a project that already has `anaxi.json` changes no docs: it installs or updates the hook, links
the skill and suggests the code roots. A new command, `anaxi-check roots`, suggests `code.roots` and `code.ignore`
from the files git knows; `--write` puts them in `anaxi.json` when it has none. Under `/anaxi:init`, the agent shows
the suggestion to the person and writes it when they agree.

Done when, in a fixture with `anaxi.json` at the root and docs in `specs/`: init creates no `docs/` and installs the
hook; in a repo with `src/` and `app/` plus `src/__tests__/`, `roots` suggests `["app", "src"]` with the tests folder
in `ignore`, and `roots --write` puts them in `anaxi.json` once, never over existing roots.

**Shape.**
- Existing project: init finds settings the way the checker does (`anaxi.json` at the root or in `--docs`). Found,
  it skips step 2 (settings, questions, stack, features) and says `kept  your docs and settings (existing project)`,
  and its last line points at `doctor` instead of the new-project steps.
- A pre-commit hook that runs Anaxi's checks without the `# >>> anaxi` markers may have been edited by hand (Carpe
  Diem's runs its own checks too), so init never rewrites it: it keeps it, and says when it lacks `truth --staged`.
- `tools/lib/roots.mjs`: `suggestRoots(cfg) → { roots, ignore }`. Source files are git's files with a code extension
  (`ts js mjs py go rs swift kt java rb php cs c cpp h m dart vue svelte sql sh` and close kin), outside dot-folders, a vendored `tools/anaxi`, and folders
  that aren't the project's own source (`docs`, `archive`, `examples`, `explore`, `prototype`, `vendor`,
  `node_modules`, `build`, `dist`, and kin). Test folders (`test`, `tests`, `__tests__`, `spec`, `e2e`, `*Tests`,
  `*_test`) go into `ignore` as `**/<name>/**`, or `**/*Tests/**` and `**/*_test/**` for the patterns. From each top-level folder with source files, go down while a
  folder has no source files of its own and exactly one child with source files; where that stops is a root.
  So `ios/Packages/Carpe/Sources` and `ios/App` give `ios`; `packages/a/src` and `packages/b/src` give `packages`.
  Source files right at the top give `.`.
- `anaxi-check roots [--write] [--json]` prints the suggestion as the JSON to paste, and how many files each root
  holds; `--write` adds `code` to `anaxi.json` only when it has no `code.roots`.
- `/anaxi:init`: after the script, show the suggestion and ask the person; on yes, `roots --write`.

**Contract.**
*Command.* `anaxi-check roots`: `code.roots: ["app", "src"] (12, 40 files) · code.ignore: ["**/__tests__/**"]`, then
`anaxi-check roots --write puts them in anaxi.json`. With roots already set: `code.roots is set: <roots>; nothing
suggested`. Exit 0.
*Init.* Prints the suggestion in its last lines when `code.roots` isn't set (`roots --if-unset` prints nothing
when it is).

## Open questions

- [x] D2 · Write the roots without asking, or suggest? → decided: Claude (agent) 2026-12-01: suggest; the agent asks the person, then `--write`. A wrong root makes N33 noise that teaches people to ignore it
- [x] D2 · How deep do roots go? → decided: Claude (agent) 2026-12-01: down while there's one way down, so a root is a real boundary and not every folder
