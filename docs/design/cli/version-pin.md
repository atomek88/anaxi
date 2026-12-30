---
anaxi: "@version-pin"
depth: D3
risk: 1·1·1·1
about: [cli, portability, engine]
uses: ["@engine", "@init", "@release"]
focus: now
built: yes (2026-12-29, agent)
code: [../../../tools/lib/version.mjs, ../../../tools/lib/engine.mjs, ../../../tools/anaxi-init.sh, ../../../tools/anaxi-check.mjs]
---
# Version pin: a project says which Anaxi it needs

**Why.** With Anaxi installed on several machines, one of them will run an older copy than the project was set up
with. An older copy doesn't know newer marks (verify tasks, as-built notes), so it reports wrong nudges or misses
them, and nobody can tell from the output that the copy is the problem.

**What.** `anaxi.json` can say `"anaxi": ">=0.14"`. When the running copy doesn't meet it, every report says so first:
the status at session start, `check`, `nudges` and doctor. It warns; it never blocks, because an old copy that
refuses to run helps less than one that says it's old. `anaxi-init` writes the pin for the version that set the
project up.

Done when, in a fixture: `"anaxi": ">=99.0"` gives N39 in `check` and `nudges`, naming both versions and how to
update; `">=0.1"` gives nothing; a new project from `anaxi-init` has `"anaxi": ">=<major>.<minor>"`.

**Shape.** `tools/lib/version.mjs`: `VERSION` (from `.claude-plugin/plugin.json` beside the tools, which a vendored
copy carries too, else from `package.json`; null if neither → from code 2026-12-29) and `satisfies(version, range)`. Ranges: `>=X.Y[.Z]`, or an exact `X.Y.Z`. The engine adds N39
when the project's range isn't met; an unreadable range is N39 too, saying so. `version.mjs` also exports `pinned(range)` (the X.Y of a `>=X.Y` pin) and `pinFor()` (the pin a new project gets); when the pin is met but older than this copy's `pinFor()`, the engine adds the info nudge N43, which points to `anaxi upgrade` (@upgrade), and never N39 → from code 2026-12-29.

**Contract.**
*Setting.* `"anaxi": ">=0.14"` at the top of `anaxi.json`.
*Nudge.* N39, first in order; its condition and message are in [NUDGES.md](../../../NUDGES.md#readiness-and-change).
*Init.* Writes `"anaxi": ">=<major>.<minor>"` into a new `anaxi.json`; leaves an existing one alone.

## Open questions

- [x] D2 · Warn or block when the version is too old? → decided: Claude (agent) 2026-12-01: warn, first in every report; a copy that refuses to run hides the hook and the gate too
- [x] D2 · Which range forms? → decided: Claude (agent) 2026-12-01: `>=X.Y[.Z]` and exact `X.Y.Z`; nothing else until a project needs it
