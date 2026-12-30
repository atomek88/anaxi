---
anaxi: "@shared-hook"
depth: D3
risk: 1·1·1·1
about: [enforcement, cli]
uses: ["@gate-everywhere", "@init", "@code-roots", "@build-state"]
focus: now
built: yes (2026-12-29, agent)
code: [../../../tools/anaxi-init.sh, ../../../tools/hooks/pre-commit, ../../../tools/anaxi-check.mjs, ../../../tools/lib/config.mjs, ../../../QUICKSTART.md]
---
# A pre-commit hook every clone shares

**Why.** `anaxi-init` copies the pre-commit hook into `.git/hooks`, which isn't versioned. Other clones never get it,
and agents in worktrees don't run it. Carpe Diem wrote its own hook in `tools/hooks/` with `core.hooksPath` to work
around this. The hook also checks only syntax and the gate, not whether the docs still describe the code.

**What.** `anaxi-init` writes the hook into the project (`tools/hooks/pre-commit`, versioned) and sets
`core.hooksPath`; a new clone runs one printed command to share it. The hook also reports the truth nudges (N25 a
missing code path, N33 unmapped files, N38 a slice not verified). They warn by default; a project can make them block.
QUICKSTART gains an example CI job for teams that want the same check there.

Done when: a fresh clone, after the printed `git config core.hooksPath tools/hooks`, has its commit of a broken
`code:` path warned about; with `gate.truth: "block"`, refused.

**Shape.**
- `anaxi-init.sh`: if `core.hooksPath` is unset, write `tools/hooks/pre-commit` (or update one Anaxi wrote) and set it.
  If the project already has a hooks path, add the Anaxi lines to that hook, marked, and never overwrite the rest.
- The hook runs `anaxi-check truth --staged`, which prints the truth nudges for items touched by staged files and
  exits 1 only when `gate.truth` is `block`. With `--staged` it also lists built items whose code is staged but whose
  design is not (@drift-both); that list only warns, never blocks. → from code 2026-12-29
- The hook finds Anaxi at `$ANAXI_HOME`, a vendored `tools/anaxi`, `~/.anaxi/home`, then the npm package (`anaxi --home`);
  if none is found it says so and skips. → from code 2026-12-29
- `gate: { commit: …, truth: "warn" | "block" }`; `warn` is the default, following the rule "call out, don't block".

**Contract.**
*Command.* `anaxi-check truth [--staged] [--json]`: N25, N33 and N38 (with `--staged`, only for items whose files or
docs are staged). Exit 0, or 1 with `gate.truth: "block"` and a nudge. `--json` prints `{ format, mode: "warn" | "block", nudges, behind }`. → from code 2026-12-29
*Init.* Prints `Shared hook: tools/hooks/pre-commit. Other clones: git config core.hooksPath tools/hooks`.
*CI.* A QUICKSTART example: check out with full history, then run `anaxi-ci.sh` and `anaxi-check truth`.

## Open questions

- [x] D2 · Block by default? → decided: Claude (agent) 2026-11-30: no; warn by default (rule: call out, don't block); `gate.truth: "block"` is opt-in per project
- [x] D2 · A project that already has its own hooks folder? → decided: Claude (agent) 2026-11-30: append a marked Anaxi block to its pre-commit, never replace the file
- [x] D3 · The contract: `truth`, init output, config, the CI example → decided: Claude (agent) 2026-11-30: written above

## As built
- 2026-12-01 · slice 6: `anaxi-init` sets `core.hooksPath` only when `.git/hooks` holds nothing of the project's own (or only an Anaxi hook); otherwise the marked block goes into `.git/hooks/pre-commit`, and init says how to share it. Why: `core.hooksPath` switches off every hook in `.git/hooks`, so setting it there would silently drop the project's own hooks
- 2026-12-01 · slice 6: the hook prints `truth`'s output to stderr, with a line saying the docs no longer describe the code. Why: git shows a hook's stderr; the contract didn't say where it goes
- 2026-12-29 · `anaxi-init`: a hook that runs Anaxi's checks but lacks the markers (maybe edited by hand) is kept, never rewritten; init says so, and says to add the `truth --staged` line if it's missing. In a project that already has `anaxi.json`, init only installs the hook and suggests `code.roots`. → from code 2026-12-29
