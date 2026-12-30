# Anaxi profiles and settings

Two files adjust Anaxi for a project:

| File | Holds | Format |
|---|---|---|
| **`anaxi.json`** | settings: profile, stage, where docs live, rubric, targets, caps, nudges, heading names | JSON, read by the tools |
| **`anaxi-questions.md`** | the project's questions, and its changes to core questions | markdown ([QUESTIONS.md §5.1](QUESTIONS.md#51-project-questions)) |

Questions are kept in markdown so people and agents edit them like any other doc. Settings are kept in JSON
because only the tools need them.

The ladder (D0–D4), the rubric and the core questions are defaults; a project can change all of them
([METHOD.md §0](METHOD.md#0-defaults-not-rules)). Projects that share items with each other should keep the same
ladder, so `uses: @their-api (D3)` means the same thing on both sides. *How to choose* is in [QUESTIONS_REFERENCE.md](QUESTIONS_REFERENCE.md).

## 1. Where settings come from

Later layers override earlier ones:

```
method defaults      METHOD.md, QUESTIONS.md
  → profile          profiles/<name>.json
    → project        anaxi.json + anaxi-questions.md in the design folder (found upward, else in docs/design, docs,
                     design, doc or .anaxi under the repo root; paths in it are relative to its folder)
      → folder       anaxi.json in a sub-folder (optional; e.g. mobile/ and services/; not read by the scripts yet)
        → item       the tag: profile:, target:, skip:, focus:
```

## 2. `anaxi.json`

```json
{
  "profile": "service",
  "stage": "pre-build",
  "docs": ["docs/**/*.md"],
  "shared": "docs/shared",
  "questions": "docs/anaxi-questions.md",
  "index": "docs/INDEX.md",
  "out": "docs/_anaxi",

  "sections": { "D2": ["Shape of it"], "canvas": ["Scratchpad"] },

  "rubric": {
    "factors": { "add": [{ "id": "compliance", "label": "Compliance exposure", "scale": ["none", "internal policy", "regulated"] }] },
    "floors": { "novelty": 0 },
    "thresholds": { "D1": [0, 1], "D2": [2, 4], "D3": [5, 7], "D4": [8, 10] }
  },

  "targets": {
    "min": "D1",
    "max": "D4",
    "rules": [ { "about": "security", "min": "D3" }, { "about": "agent", "min": "D4" } ]
  },

  "caps": {
    "focus": { "now": null, "next": "D2", "later": "D1" },
    "stage": { "discovery": "D1", "shaping": "D2" }
  },

  "nudges": { "off": ["N13"], "severity": { "N07": "block" } }
}
```

Every key is optional. A project with no `anaxi.json` gets the defaults.

| Key | Effect |
|---|---|
| `profile` | the profile to start from (default `default`) |
| `stage` | `discovery` · `shaping` · `pre-build` · `building` · `change`; caps targets for now ([METHOD §3.1](METHOD.md#31-effective-target-what-is-needed-now)) |
| `docs` / `shared` | where tagged docs live, and where shared items usually live |
| `ignore` | globs to leave out, e.g. `["templates/**"]`. A folder with its own `anaxi.json` is always left out: it's a separate project |
| `questions` | path of the project questions file (default `anaxi-questions.md` at the docs root) |
| `index` / `out` | where the generated index goes, and where rendered documents go |
| `archive` | where archived docs go (default `archive`; `anaxi-init` sets `docs/archive`). Its `RETIRED.md` lists deleted ids ([FORMAT.md §10](FORMAT.md#10-superseded-retired-archived)) |
| `sections` | extra heading names that map to a level, or to the canvas ([FORMAT.md §4](FORMAT.md#4-what-level-a-piece-of-content-is-at)), to match your TDD template |
| `levels` | the ladder: `{ "D2": { "name": "Design", "done": "…" } }` renames or redefines a level, `"D4": null` drops it, `"D5": {…}` adds one. Levels run D0, D1, … with no gaps |
| `rubric.factors.base` | the risk factors (default blast · reversibility · novelty · certainty). Replace the list to use your own |
| `rubric.factors.add` | extra risk factors, scored 0–2. Widen `thresholds` to the new maximum |
| `rubric.floors` | `{ "factor": n }`: a factor never scores below n |
| `rubric.thresholds` | score range for each target level. A range for a dropped level gives the top level |
| `targets.min` / `max` / `rules` | a floor and ceiling for every item, or for items with a given `about:` topic |
| `caps.focus` / `caps.stage` | change the default caps; `null` means no cap |
| `nudges.off` / `severity` | switch nudges off, or change their severity. N09 (gate) can't be switched off |
| `nudges.levelWords` | words a level needs before it counts as written (default 10; `0` turns the gap check off). A floor against empty or skipped levels, not a measure of detail |
| `reader.diagrams` | the reader draws ` ```mermaid ` blocks as diagrams (default true); false shows them as code (@reader-visuals) |
| `drift` / `nudges.drift` | two-way drift (@drift-both): `true` makes status, the reader and MCP measure each built item's code since it was checked and raise N26 (default `false`; `anaxi drift` and `verify` work either way); thresholds `{ "commits": 5, "lines": 200, "ignore": [globs] }` |
| `gate.design` | the pre-commit hook: say when staged code belongs to a built item whose design isn't staged (@drift-both): `warn` (default) or `off`; never blocks |
| `overseer` | the overseer (@overseer, experimental): `{ "enabled": false, "agent": null, "triage": <agent>, "follow": <the default branch>, "apply": "approve", "edit": "items", "debounce": "10m", "maxJobs": 6, "maxRuns": 20, "words": 3000 }`. `apply`: `"approve"` (every change, holds included, waits for `anaxi overseer review`) or `"auto"` (holds land by themselves). `edit`: `"items"` (only the item's own page) or `"all"` (also the project's own docs an item points at). Its commits go through the project's hooks. `anaxi overseer --setup` writes it |
| `gate.commit` / `gate.truth` | the pre-commit hook: the gate for staged code (`warn`, the default, `block` or `off`); whether the docs still describe the code (N25, N33, N38): `warn` (default) or `block` (@shared-hook) |
| `code.roots` / `code.ignore` / `code.unmapped` | the source folders every file in which should belong to an item (paths from the project root, may start with `../`; default none, which turns the check off; `anaxi-check roots` suggests them); globs left out; N33's severity, `warn` (default) or `block` (@code-roots) |
| `project` | the project's decision items, default `["@stack"]`: `infer` shows their answers so items inherit them (`per @stack: …`), and a round puts their questions first (@infer, @decision-round) |
| `anaxi` | the Anaxi this project needs: `">=0.14"` or an exact `"0.14.0"`; an older copy says so first in every report (N39), and never blocks. `anaxi-init` writes `>=` its own major.minor (@version-pin) |
| `hooks.sessionStart` / `hooks.gate` / `hooks.codeMap` / `hooks.afterEdit` / `hooks.stop` | the agent hooks (Claude Code's plugin, and Codex and OpenCode through `anaxi init --agent`; `afterEdit` and `stop` are Claude Code's): the status table at session start (default on); the gate's warning on edits to an unready, unbuilt item's planned `code:` (default on); which items a code file belongs to, the first time the agent edits it in a session (default on; Claude Code hears it after the edit, Codex and OpenCode before it); the nudges after Claude edits a doc (default off); at the end of a turn, a line for the person about a plan's slice that is done but not verified (default off) |

## 3. Built-in profiles

A profile is a starting set of settings. Profiles also **suggest** sections of the
[question library](skills/anaxi/references/question-library.md). The skill offers them when setting up a project,
but they apply only if someone copies them into `anaxi-questions.md`.

| Profile | For | Settings | Suggests from the library |
|---|---|---|---|
| `default` | anything | none | — |
| `service` | backend services and APIs | `api` items at least D3 | APIs, queues, infrastructure, core extras |
| `mobile` | app features | — | mobile apps, UI, APIs |
| `data` | pipelines, analytics | `data` items at least D3 | data pipelines, data and storage |
| `integration` | third-party integrations | novelty never scores below 1 | integrations, queues |
| `library` | libraries, SDKs, frameworks | every item at least D3 | libraries and SDKs, APIs |
| `spike` | prototypes, investigations | maximum target D2; N07 and N08 `block` | spikes |
| `regulated` | PII, payments, health | `security` and `data` items at least D3 | security and privacy, data and storage |

The profile files are in [profiles/](profiles/), in the same format as `anaxi.json`, plus
`"core"` (changes to core questions, the same as "Changes to core" in the project file) and `"suggest"`
(library sections).

## 4. Per-item overrides

| Tag field | Use |
|---|---|
| `profile: spike` | one investigation inside a service project |
| `target: D3 (reason)` | the rubric is wrong for this item; the reason is required |
| `skip: ID (reason)` | one question doesn't apply to this item |
| `focus: next` | not in the current plan; caps the effective target |

If the same override keeps appearing, change the project settings instead. N16 points this out.
