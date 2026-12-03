---
anaxi: "@core"
depth: D1
risk: 1·1·1·1
about: [portability, cli]
uses: ["@check", "@mcp", "@release", "@version-pin"]
focus: now
built: no
code: [../../../package.json]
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

## Open questions

- [ ] D1 · (decide: person) How is the core installed? → proposed: an npm package, `anaxi` (free on npm, ROADMAP step 1): `npm i -g anaxi` or `npx anaxi …`, pinned per project as a devDependency where there's a `package.json`; @setup-machine installs it on each machine; a vendored `tools/anaxi/` stays for repos that want no install
- [ ] D1 · (decide: person) Is the plugin built from the package, or the package from the repo? → proposed: both from this repo, one version: `release.sh` tags, publishes the package and the plugin together, so `doctor` can compare them
- [ ] D2 · What goes in the package? → proposed: `tools/` without `release.sh` and `selftest.mjs`, the method docs, `skills/`, `templates/`, `profiles/`; not `hooks/` (Claude Code's) and not the example; a `bin` entry `anaxi` that dispatches to the existing scripts, which keep their names
- [ ] D2 · Does the command name change? → proposed: `anaxi <command>` everywhere, with `anaxi-check` kept as an alias for a year, so docs, CI and hooks written today keep working
