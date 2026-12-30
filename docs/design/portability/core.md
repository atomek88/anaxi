---
anaxi: "@core"
depth: D3
risk: 1·1·1·1
about: [portability, cli]
uses: ["@check", "@mcp", "@release", "@version-pin"]
focus: now
built: yes (2026-12-29, agent)
code: [../../../package.json, ../../../tools/anaxi.mjs, ../../../tools/lib/version.mjs, ../../../tools/release.sh]
---
# The core: Anaxi without Claude Code

**Why.** Everything that decides anything (the engine, the checker, the MCP server, the reader, the shared pre-commit
hook) is plain Node with no dependencies, but the only way to install it is as a Claude Code plugin, or by copying
`tools/` into a repo. A project built with Codex or OpenCode, a CI job, or the overseer can't get it without one of
those. The core should install on its own, and every agent integration should be a thin layer on top of it.

**What.** One package, `anaxi`, holds the core: the `anaxi` command (today's `anaxi-check`, `anaxi-watch`,
`anaxi-mcp`, `anaxi-init`), the method docs and the skills as plain markdown. The Claude Code plugin keeps working
as it does, from the same files: it becomes the first adapter (@adapters), not a different copy. A machine without
Claude Code gets Anaxi from the package or from @setup-machine. Done when `npx anaxi check` works in a repo with no
plugin and no vendored copy, and the plugin and the package report the same version.

**Shape.** A `package.json` at the repo root, `"name": "anaxi"`, no dependencies, `"bin": { "anaxi": "tools/anaxi.mjs",
"anaxi-check": "tools/anaxi-check.mjs" }`, and a `files` list that is the package (below). `tools/anaxi.mjs` is a
dispatcher, not a new engine: `anaxi watch` runs `anaxi-watch.mjs`, `anaxi mcp` runs `anaxi-mcp.mjs`, `anaxi init` runs
`anaxi-init.sh`, `anaxi guard` and `anaxi overseer` run theirs (@adapters, @overseer), and every other command goes to
`anaxi-check.mjs` unchanged. The version lives in two files kept equal, `package.json` and
`.claude-plugin/plugin.json`: `release.sh` writes both, the self-test fails when they differ, and `version.mjs` reads
`package.json` when there's no plugin file (a package install). Hooks don't ship as Claude's `hooks/`: their rules
move into the core (`anaxi guard`, @adapters), and `anaxi init --agent claude|codex|opencode` writes each agent's own
hook config calling it, so the package carries every agent's hooks without carrying one agent's files. Chosen over a
second engine for the package and over the plugin calling `npx anaxi` (it would break offline).

**Contract.**
*`anaxi <command> [args]`*: the same commands, flags, output and exit codes as `anaxi-check <command>` (tools/SPEC.md),
plus `watch`, `mcp`, `init`, `guard`, `overseer`; `anaxi --version` prints the version; `anaxi --home` prints the method folder (for a skill copied into a project);
`anaxi help` lists commands, the common ones first (tour, status, outline, context, where, why, cost, upgrade, plan --open, uses, coverage, decisions, nudges, gate, overseer --dry …) → from code 2026-12-29.
`anaxi-check` stays an alias until 2027-12 (said in `help` and the CHANGELOG), then prints a one-line notice.
*The package* (`files`): `tools/` without `release.sh` and `selftest.mjs`; `adapters/`; `skills/`; `templates/`;
`profiles/`; the method docs (`METHOD.md`, `FORMAT.md`, `QUESTIONS*.md`, `NUDGES.md`, `PROFILES.md`, `TOOLING.md`,
`QUICKSTART.md`, `README.md`, `CHANGELOG.md`); `.claude-plugin/plugin.json` for the version. Not `hooks/`, `example/`,
`docs/`, `archive/`, `prototype/`. `npm pack --dry-run` lists exactly these; the self-test checks it.
*Finding the method* (the skill's rule, unchanged order): `$ANAXI_HOME`; `anaxi.json`'s `method`; a vendored
`tools/anaxi/`; the plugin root; then the package's own folder, so a package install needs no setting.
*Releasing*: `tools/release.sh X.Y.Z [--push]` sets both versions, runs the checks (and warns when the CHANGELOG entry has no `### For your project` list, which `anaxi upgrade` reads → from code 2026-12-29), commits, tags; with `--push` it
also runs `npm publish`, which needs the owner's npm login (the first publish reserves the name). Without `--push`,
nothing leaves the machine.
*`doctor`* adds one line when both a plugin and a package are installed: "plugin 0.16.0 · package 0.16.0 ✓", or which
is behind and the command to update it.

## Open questions

- [x] D1 · (decide: person) How is the core installed? → decided: Tomasz Michalik 2026-12-03 (in chat): an npm package, `anaxi` (free on npm, ROADMAP step 1): `npm i -g anaxi` or `npx anaxi …`, pinned per project as a devDependency where there's a `package.json`; @setup-machine installs it on each machine; a vendored `tools/anaxi/` stays for repos that want no install; said: "A. An npm package anaxi (npm i -g anaxi, npx anaxi)"
- [x] D1 · (decide: person) Is the plugin built from the package, or the package from the repo? → decided: Tomasz Michalik 2026-12-03 (in chat): both from this repo, one version: `release.sh` tags, publishes the package and the plugin together, so `doctor` can compare them; said: "A. Both built from this repo, released together under one version"
- [x] D2 · What goes in the package? → decided: Tomasz Michalik 2026-12-03 (in chat): `tools/` without `release.sh` and `selftest.mjs`, the method docs, `skills/`, `templates/`, `profiles/`; not `hooks/` (Claude Code's) and not the example; a `bin` entry `anaxi` that dispatches to the existing scripts, which keep their names; said: "A. tools/ (minus the release script and self-test), the method docs, the skills, templates and profiles. Not hooks/ (Claude's) and not the example. (but can we add instructions or ways to add hooks to claude/codex or others?)"
- [x] D2 · Does the command name change? → decided: Tomasz Michalik 2026-12-03 (in chat): `anaxi <command>` everywhere, with `anaxi-check` kept as an alias for a year, so docs, CI and hooks written today keep working; said: "A. anaxi <command>, with anaxi-check kept as an alias for a year"
