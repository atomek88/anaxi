---
anaxi: "@stack"
depth: D2
risk: 1·1·0·0
about: [infra]
built: yes (2026-12-14)
---
# The stack: what Anaxi is made of, and how to work on it

**Why.** One place for the technology choices every part shares, so items only say what is new or different, and so
someone new can run, test and release Anaxi without asking.

**What.** A command-line tool, an MCP server, a local web reader and agent hooks, shipped as one npm package (`anaxi`)
and as a Claude Code plugin from the same repository.

**Shape.**

| Layer | Choice | Why | Rejected |
|---|---|---|---|
| Runtime | Node 18+, ES modules (`.mjs`), no dependencies | runs wherever an agent runs; nothing to install or audit | a bundler, TypeScript (a build step for every user) |
| Docs | plain markdown, read in place | the design stays in the project's own files | a database or a hosted service |
| Reader | a static page and a small `node:http` server; Mermaid vendored under `tools/watch/vendor` | works offline, nothing to build | a frontend framework |
| Agents | MCP over stdio; hooks per agent (`hooks/`, `adapters/`) over one rule set (`tools/lib/guard.mjs`) | the same answers in every agent | an agent-specific copy of the rules |
| Shell | bash scripts that work in any shell (`tools/*.sh`) | install and CI without Node-only tooling | zsh- or GNU-only syntax |

**Develop.** Everything runs from a clone, with nothing to install:
- Tests: `node tools/selftest.mjs` (prints `selftest ok`; no `npm test`). CI on a project: `bash tools/anaxi-ci.sh --dir example`, and `--dir .` for Anaxi's own design.
- Use the clone everywhere on this machine: `bash tools/setup-machine.sh --dev` (npm links the `anaxi` command and links the Claude Code skill to the clone).
- Try it: `node tools/anaxi.mjs tour`, `node tools/anaxi.mjs watch --dir example`.
- Release: `tools/release.sh X.Y.Z` (needs a CHANGELOG entry; runs the self-test, both CIs and the plugin validation, then commits and tags `anaxi--vX.Y.Z`), then `npm publish`.
