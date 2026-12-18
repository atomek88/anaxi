---
anaxi: "@upgrade"
depth: D3
risk: 1·1·1·1
about: [cli, portability]
uses: ["@version-pin", "@upkeep", "@engine", "@release"]
focus: now
built: yes (2026-12-18)
code: [../../../tools/lib/upgrade.mjs, ../../../tools/lib/version.mjs, ../../../tools/release.sh, ../../../CHANGELOG.md]
---
# Upgrading a project to a newer Anaxi

**Why.** Old docs keep working with a newer Anaxi: it only reads them, and an old mark like `built: partly` still
parses. That is what makes an upgrade safe, but it also means nothing ever asks the project to move on, so old marks
and old setup stay for good. The changelog says what changed for the people who make Anaxi, not what a project that
uses it should do; Carpe Diem's 0.13 migration worked only because an agent pieced the steps together from it.

**What.** Each release in the changelog carries a short **For your project** list: what to do, what's optional, and
which old marks now mean something else. `anaxi upgrade` reads the project's pin (`"anaxi": ">=0.15"`, @version-pin)
as the version it was last brought up to, prints those lists for every release since, and checks each old mark
against the project: where it is, or that there's none. The agent does the tasks, then `anaxi upgrade --done` writes
the pin for the running version. When the running Anaxi is newer than the pin, N43 says so in the session brief,
`status` and the agent's upkeep list, so the next agent in the project starts the upgrade without being told. Done
when, in a fixture pinned to `>=0.15` with a `built: partly` item, `upgrade` lists the 0.16 steps with that item's
file and line, `--done` writes `>=<running>`, and N43 goes.

Out of scope: changing the docs itself (an old mark needs judgment, e.g. which part of a `partly` item is built: the
agent's work, as N40 already says), and versions before 0.14, the first with a pin.

**Shape.** `tools/lib/upgrade.mjs`: `releases(text)` parses CHANGELOG.md (shipped in the package) into releases with
their For your project lines; `upgrade(model, { from })` picks the releases after the pin up to the running version
and matches each `old:` line's nudge code to the project's nudges. The CLI prints it; `--done` rewrites only the
`anaxi` key of `anaxi.json`. The engine adds N43 next to N39. `release.sh` warns when the version's section has no
For your project list. Chosen over a separate UPGRADING.md (a second file to keep in step with the changelog) and over
a migration script per release (old marks need judgment, and a script that rewrites docs breaks "Anaxi only reads
them").

**Contract.**
*Changelog.* Under a release's `## X.Y · date` heading, optionally:
```
### For your project
- do: update the plugin; for Codex or OpenCode, `npm i -g anaxi`, then `anaxi init --agent codex,opencode`
- old: `built: partly` → split the item: the built part `built: yes`, the rest `built: no` (N40)
- optional: `"gate": { "commit": "block" }` for a hard stop at commit
```
Kinds: `do` (needed), `old` (a mark or setup that now means something else; ends with the nudge code that finds it,
if one does), `optional`. A release with no list has nothing for projects.

*`anaxi upgrade [--from X.Y] [--done] [--json]`.* From: the pin's `X.Y` (`>=X.Y[.Z]`), else `--from`; with neither,
the latest release only, and a line saying to pass `--from` with the version the project was set up with. Prints, per
release after From up to the running version, oldest first: `## 0.16` then each line as `do`, `old`, `optional`; an
`old:` line with a code is followed by `  found: @a (file:line), @b …` or `  ✓ none here`. Then `The setup (doctor):`, each
of doctor's lines that isn't ok, with its fix (an old pre-commit hook, a copy of Anaxi left behind). Ends with `When done: anaxi upgrade
--done`. Nothing since: `Up to date: pinned to >=0.16, this is 0.16. Nothing for the project since.`, and the setup lines if any. Exit 0. `--json`: `{ format, from, to,
releases: [{ version, lines: [{ kind, text, code, found: [{ item, file, line }] }] }], pending }`.

*`--done`.* Writes `"anaxi": ">=<major>.<minor>"` of the running version into `anaxi.json` (the only change), prints
`anaxi.json: "anaxi": ">=0.15" → ">=0.16"`, and lists any `old:` mark still found (`still old: N40 on @a: they stay
in nudges until fixed`). It never refuses. With no `anaxi.json`: exit 2.

*Nudge.* N43 `info`, project-level, when the pin is `>=X.Y` and the running version's `X.Y` is newer:
`this project is pinned to Anaxi >=0.15 and this is 0.16: anaxi upgrade lists what to do since, then anaxi upgrade
--done`. Shown at the head of `status` and the session brief, and in upkeep's agent list. No pin: no N43.

## Open questions

- [x] D1 · (decide: person) Breadcrumbs per release, and a command that walks a project through them? → decided: Tomasz Michalik 2026-12-18 (in chat): yes to both: a For your project list per release in the changelog, and `anaxi upgrade`, which compares the project's version with the installed one, prints the lists in between and the old marks it finds, as tasks, then updates the recorded version; said: "yes to 1. Each release in the changelog gets a short "For your project" list … & A command, anaxi upgrade, compares the project's recorded version with the installed one … Ok yes we do want this feature"
- [x] D1 · (decide: person) Should an upgrade move a project off old marks, or only keep them readable? → decided: Tomasz Michalik 2026-12-18 (in chat): move it off them: an upgrade lists each old mark where it is, as a task; said: "when migrating we want to change these and remove old features like built: partly"
- [x] D2 · Where is the project's version recorded? → decided: Claude (agent) 2026-12-18: the pin (`"anaxi": ">=X.Y"`): it already exists, init writes it, and after an upgrade the project does need that version; a second field would drift from it
- [x] D2 · Does `--done` refuse while old marks remain? → decided: Claude (agent) 2026-12-18: no: it writes the pin and lists what's still old; those keep their nudges, so nothing is hidden (Anaxi warns, never refuses)
- [x] D3 · The contract → decided: Claude (agent) 2026-12-18: written above
