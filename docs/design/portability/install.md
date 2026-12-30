---
anaxi: "@install"
depth: D1
risk: 1·0·0·0
about: [portability]
uses: ["@release", "@doctor"]
focus: now
built: yes (2026-12-29, agent)
code: [../../../QUICKSTART.md, ../../../README.md, ../../../TOOLING.md, ../../../skills/doctor/]
---
# Installing Anaxi on every machine

**Why.** Anaxi is used on many projects across a laptop, a Mac mini and repos on a NAS. On the machine it's developed
on, the plugin points at the working copy, so every unfinished edit goes live in every project at once. Other
machines need a released copy that updates on purpose, and the setup has to take minutes.

**What.** QUICKSTART says, for each machine: install from the marketplace (`/plugin marketplace add atomek88/anaxi`,
`/plugin install anaxi@anaxi`), update with `/plugin marketplace update anaxi`; link the working copy only on the
machine Anaxi is developed on; keep working copies on local disk with the NAS as the git remote; pin the version in
CI (the `anaxi--vX.Y.Z` tag, or a vendored copy); then run `/anaxi:doctor` (or `anaxi-check doctor`).

Done when a new machine is set up from QUICKSTART alone and `doctor` is all ✓.

## Open questions

- [ ] D1 · QUICKSTART now sets up a machine differently from this What: one curl line (`tools/setup-machine.sh <folder> [--pull|--dry-run|--dev]`) installs the npm package `anaxi` and the plugin and checks every project in a folder; the npm package gives a global `anaxi` CLI (`anaxi doctor`, `anaxi init --agent codex,opencode`, `anaxi upgrade`) that Codex and OpenCode use with no plugin; the plugin needs the `claude` command (the desktop app has none); updating also means `npm i -g anaxi@latest` and `anaxi upgrade` per project. Should the What say this, and should the Why and "Done when" cover non-Claude agents and the desktop app? → proposed: yes. Rewrite the What around three steps (machine once, each project with `anaxi init`, update with `anaxi upgrade`), name `setup-machine` and the npm package, and reword "Done when" to "a new machine is set up from QUICKSTART alone and `anaxi doctor` is all ✓ in each project".
