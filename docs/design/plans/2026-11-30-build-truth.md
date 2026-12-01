---
plan: "build-truth"
items: ["@build-state", "@code-roots", "@chat-answers", "@as-built", "@shared-hook", "@reader-visuals", "@system-view"]
status: done
made: a1c1b17
---
# Plan: Docs that stay true during the build (0.13)

**Outcome.** On a project built by agents from plans, the design docs still describe the code at the end: build state
comes from the plan, a moved or unowned file is called out the moment it happens, where the build left the design is
written down, answers given in the chat are recorded with one command, and the reader shows all of it, including how
the parts work together. Nothing blocks unless a project asks.

## Order

@build-state + @code-roots + @chat-answers → @as-built + @shared-hook → @reader-visuals → @system-view

Critical path: @build-state → @as-built → @reader-visuals → @system-view · parallel lanes: 3

Tests: every slice adds its checks to `tools/selftest.mjs` (a fixture project in a temp folder, as the existing
checks do). Unit gate for every slice: `node tools/selftest.mjs` prints `selftest ok`.

## Slice 0 · Foundation

Two fixes to `plan new` (@plan, built) found while cutting this plan; small, and the skeletons of every later plan
depend on them.
- [x] Write test: an item whose prose says "Done when, in a fixture …" or "Done when: …" yields that criterion in the skeleton
- [x] Fix `criteria()` to read "Done when" followed by `,` or `:` `tools/lib/plan.mjs:120-121`
- [x] Write test: a plan over more than two items gets a title naming the first item and the count, not every title
- [x] Fix the skeleton's title `tools/lib/plan.mjs` (`skeleton()`): one item: its title; two: both; more: `<first> and <n> more`, with `--title` to set it
- [x] 🛑 gate unit: `node tools/selftest.mjs`

## Slice 1 · @build-state Build state from the plan: state, verify, close · ③

> files: `tools/lib/plan.mjs`, `tools/lib/engine.mjs`, `tools/anaxi-check.mjs`, `skills/plan/SKILL.md`, `skills/plan/PLAN.md` · design: ../build-truth/build-state.md (D3)

- [x] Contain the blast radius: every new message is context or a nudge, never a denial; the Stop hook is off unless `hooks.stop: true`; nudges can be turned off per code (`nudges.off`)
- [x] Write test: a fixture plan, one item over two slices: ticking slice 1's work tasks gives `build: { slices: 2, done: 1, verified: 0, started: true }` and status `▤ 1/2 slices, 0 verified`
- [x] Write test: a started item whose `code:` folder is deleted raises N25 (today only `built:` items do)
- [x] Write test: a done slice with an unticked `✓ verify` raises N38; ticking it clears N38; an unticked `🛑` gate in a done slice raises N35
- [x] Write test: `plan close` writes `built: yes (<day>)` on verified items, leaves the others with why, sets `status: done`; `--dry-run` writes nothing
- [x] Count started items as built for N25 and N23 only `tools/lib/engine.mjs` (`builtNudges()`, ~line 349); leave `gateFor`/`isBuilt` alone
- [x] Parse verify tasks and work tasks per slice `tools/lib/plan.mjs` (`parsePlan()`, lines 17-50): `verify`, `work: { done, total }`
- [x] Derive per-item build state `tools/lib/plan.mjs` (beside `itemProgress()`), attach as `it.build` in `tools/lib/engine.mjs:203`
- [x] N38, N35 and N30's new advice `tools/lib/plan.mjs` (`planNudges()`, lines 79-95); codes in `ORDER` and icons `tools/lib/engine.mjs:13,647`
- [x] `plan close` `tools/anaxi-check.mjs` (`case 'plan'`, ~line 427), writing through a helper in `tools/lib/plan.mjs`
- [x] `plan new` ends each item's slice with `- [ ] ✓ verify @id: …` `tools/lib/plan.mjs` (`skeleton()`); same line in `skills/plan/PLAN.md`
- [x] Status, `plan --json` and INDEX.md show `▤ n/m slices, k verified` `tools/anaxi-check.mjs`, `tools/lib/engine.mjs`
- [x] Plan skill §5 and Resume: verify per slice, as-built notes, `code:` follows moves, `plan close`, `plan reread`; drop "suggest built: yes" `skills/plan/SKILL.md:82-100`
- [x] Update the contract docs: `tools/SPEC.md` (plan JSON), `NUDGES.md` (N35, N38, N30)
- [x] 🛑 gate unit: `node tools/selftest.mjs`

## Slice 2 · @build-state Build state from the plan: drift and reminders · ③

> files: `tools/lib/plan.mjs`, `tools/anaxi-check.mjs`, `hooks/after-edit.mjs`, `hooks/stop.mjs`, `hooks/hooks.json`, `NUDGES.md` · design: ../build-truth/build-state.md (D3)

- [x] Contain the blast radius: every new message is context or a nudge, never a denial; the Stop hook is off unless `hooks.stop: true`; nudges can be turned off per code (`nudges.off`)
- [x] Write test: the after-edit hook on the plan file says "verify @x" once when slice 1 becomes done, and not again in the same session
- [x] Write test: a commit that only changes `code:`/`built:`/`made:` lines raises no N31; a commit to a section does, at `warn` while work tasks are open; `plan reread` clears it and writes the dated line
- [x] Write test: the Stop hook prints a `systemMessage` for a done, unverified slice when `hooks.stop` is true, nothing when it isn't, and never `decision`
- [x] N31: the bookkeeping filter and its severity `tools/lib/plan.mjs` (`planNudges()`); its message in `NUDGES.md`
  - [x] Bookkeeping filter: per commit since `made`, `git show -U0` of the item's files; skip it when every changed line is `code:`, `built:` or `made:` front matter, or inside `## As built`
- [x] `plan reread` `tools/anaxi-check.mjs` (`case 'plan'`), writing through a helper in `tools/lib/plan.mjs`
- [x] Slice-done reminder for plan files `hooks/after-edit.mjs` (before the `.md` early branch: plan files are markdown)
- [x] Stop hook `hooks/stop.mjs`, registered in `hooks/hooks.json`
- [x] 🛑 gate unit: `node tools/selftest.mjs`
- [x] ✓ verify @build-state: the code matches the design, and code: is where the code is

## Slice 3 · @code-roots Code roots: every source file has an owner · ③

> files: `tools/lib/engine.mjs`, `tools/lib/config.mjs`, `hooks/after-edit.mjs`, `hooks/before-bash.mjs`, `tools/anaxi-check.mjs`, `tools/anaxi-mcp.mjs` · design: ../build-truth/code-roots.md (D3)

- [x] Write test: with `code.roots: ["src/"]`, a new `src/y/new.ts` is listed by `unmapped()` and raises one N33 with the count; with no roots, nothing
- [x] Write test: `code.ignore` and git-ignored files are left out
- [x] Write test: the after-edit hook on `src/y/new.ts` says "belongs to no item" once, naming nearby items
- [x] Write test: the Bash hook on `git mv src/x src/feature/x` names @x in context and doesn't deny; `mv` too
- [x] `code` settings with defaults `tools/lib/config.mjs` (`DEFAULTS`, ~line 18); document in `PROFILES.md`
- [x] `unmapped(model)` and N33 `tools/lib/engine.mjs` (beside `itemsForFile()`, ~line 381), files from `git ls-files --cached --others --exclude-standard`, a walk outside git
- [x] Unowned-file message `hooks/after-edit.mjs` (where `items.length` is 0 today)
- [x] Move message `hooks/before-bash.mjs`: parse `git mv`/`mv` sources, match against `code:`, add context; keep the `decide` denial as it is
- [x] `anaxi-check file` says "no item (under a code root)"; `check --json` lists `unmapped` `tools/anaxi-check.mjs:248,293`; `anaxi_for_file` the same `tools/anaxi-mcp.mjs`
- [x] Update `NUDGES.md` (N33), `tools/SPEC.md` (config, JSON)
- [x] 🛑 gate unit: `node tools/selftest.mjs`
- [x] ✓ verify @code-roots: the code matches the design, and code: is where the code is

## Slice 4 · @chat-answers Answers given in the chat · ③

> files: `tools/lib/decisions.mjs`, `tools/lib/engine.mjs`, `tools/anaxi-check.mjs`, `hooks/before-edit.mjs` · design: ../build-truth/chat-answers.md (D3)

Already built (8ac33c7): `chatAnswer()`, `answerLine()` and `decide --accept` on one question.
- [x] Write test: the edit hook allows an agent adding `→ answered in chat: …` to a person's question on a held item, box unchecked
- [x] Write test: `decisions --pending` lists only questions with a chat answer; `--json` has the words
- [x] Write test: `decide --pending --accept --as Tess` records all of them; `--dry-run` writes nothing; the Bash hook refuses it from an agent
- [x] Write test: N37 counts the waiting answers and clears once they're recorded
- [x] `--pending` for `decisions` and `decide` `tools/anaxi-check.mjs:397-426`, the loop in `tools/lib/decisions.mjs`
- [x] N37 `tools/lib/engine.mjs` (beside N29, ~line 266); `NUDGES.md`
- [x] Check `hooks/before-edit.mjs` allows the chat note (it should: the box stays unchecked); fix only if the test fails
- [x] Skill text: when the person answers in the chat, write it as `→ answered in chat`, then tell them `! anaxi-check decide --pending --accept` `skills/anaxi/SKILL.md` (procedure 5, step 5)
- [x] 🛑 gate unit: `node tools/selftest.mjs`
- [x] ✓ verify @chat-answers: the code matches the design, and code: is where the code is

## Slice 5 · @as-built As built: notes where the build left the design · ③

> files: `tools/lib/parse.mjs`, `tools/lib/engine.mjs`, `skills/plan/SKILL.md`, `skills/anaxi/SKILL.md`, `FORMAT.md` · design: ../build-truth/as-built.md (D3)

- [x] Build against @build-state's contract (D3), not its internals
- [x] Write test: a note under `## As built` leaves the item's depth, its questions and N31 unchanged
- [x] Write test: the note is parsed as `{ day, sha, where, text }`; a line that doesn't match is kept without a day; status shows `1 as built`
- [x] Write test: `plan close --dry-run` lists the item's notes since `made:`
- [x] `'as built'` in the history headings, and the note parser `tools/lib/parse.mjs:18`, ~line 350
- [x] `asBuilt` in the item JSON and status `tools/lib/engine.mjs`, `tools/anaxi-check.mjs`
- [x] Skills: write a note when the code differs and is kept; one that goes against a person's decision also gets a `(decide: person)` question `skills/plan/SKILL.md` §5, `skills/anaxi/SKILL.md` procedure 6
- [x] `FORMAT.md`: the section and the line syntax
- [x] 🛑 gate unit: `node tools/selftest.mjs`
- [x] ✓ verify @as-built: the code matches the design, and code: is where the code is

## Slice 6 · @shared-hook A pre-commit hook every clone shares · ③

> files: `tools/anaxi-init.sh`, `tools/hooks/pre-commit`, `tools/anaxi-check.mjs`, `tools/lib/config.mjs`, `QUICKSTART.md` · design: ../build-truth/shared-hook.md (D3)

- [x] Build against @code-roots's contract (D3), not its internals
- [x] Build against @build-state's contract (D3), not its internals
- [x] Write test: `anaxi-check truth` reports N25, N33 and N38; exit 0 by default, 1 with `gate.truth: "block"`; `--staged` keeps to staged items
- [x] Write test: `anaxi-init` in a fresh repo writes `tools/hooks/pre-commit`, sets `core.hooksPath`, and prints the line for other clones
- [x] Write test: with an existing hooks path and pre-commit, init appends a marked block and keeps the rest
- [x] Write test: a commit of a broken `code:` path is warned about, and refused with `gate.truth: "block"` (the existing commit tests, extended)
- [x] `truth` command `tools/anaxi-check.mjs`; `gate.truth` default `tools/lib/config.mjs`
- [x] The hook runs `truth --staged` `tools/hooks/pre-commit`
- [x] Init writes and shares the hook `tools/anaxi-init.sh`
- [x] QUICKSTART: the shared hook, and a CI example with full history `QUICKSTART.md`
- [x] 🛑 gate unit: `node tools/selftest.mjs`
- [x] ✓ verify @shared-hook: the code matches the design, and code: is where the code is

## Slice 7 · @reader-visuals The reader: a build card, and diagrams in the docs · ②

> files: `tools/watch/app.js`, `tools/watch/app.css`, `tools/watch/diagrams.js`, `tools/watch/vendor`, `tools/anaxi-watch.mjs` · design: ../build-truth/reader-visuals.md (D3)

- [x] Build against @build-state's contract (D3), not its internals
- [x] Build against @as-built's contract (D3), not its internals
- [x] Write test: `/api/model` items have `build`, `asBuilt`, `codeExists` and `decisions` (selftest starts the server, as for the existing reader checks)
- [x] Write test: an example doc with a mermaid flowchart naming `@id`s is served unchanged, and `check` doesn't count it
- [x] Model fields `tools/anaxi-watch.mjs:28-35`; `tools/SPEC.md` §8.2
- [x] Vendor Mermaid, one pinned version, with its licence `tools/watch/vendor/mermaid.min.js`; note the version in `CHANGELOG.md`
- [x] `tools/watch/diagrams.js`: find mermaid blocks after render, load Mermaid only then (`securityLevel: "strict"`), draw, link `@id` labels with their preview, the enlarge overlay (zoom, pan, Esc); `reader.diagrams: false` leaves code
- [x] The build card at the top of the item's rail `tools/watch/app.js` (`itemPage()`, ~line 266; `shell()` rail), styles in `tools/watch/app.css`
- [x] Add a mermaid flowchart to an example doc, so the reader and the tests have one `example/`
- [x] 🛑 gate e2e: open `/anaxi:watch` on the example with Playwright: the card shows slices and a red missing path; the diagram draws, enlarges, zooms, closes with Esc; an `@id` label opens its item
- [x] ✓ verify @reader-visuals: the code matches the design, and code: is where the code is

## Slice 8 · @system-view The system view: how the parts work together · ③

> files: `tools/watch/system.js`, `tools/watch/app.js`, `tools/watch/app.css`, `tools/watch/index.html`, `tools/anaxi-watch.mjs` · design: ../build-truth/system-view.md (D3)

- [x] Spike first, time-boxed (an hour): light up the n-th message of a drawn Mermaid sequence diagram and the n-th edge of a flowchart from its index; if Mermaid's SVG can't be matched reliably, that's a finding for @system-view, before anything else here
- [x] Build against @reader-visuals's contract (D3), not its internals
- [x] Build against @build-state's contract (D3), not its internals
- [x] Write test: `/api/model` has `walks` for every mermaid sequence or flowchart block that names an item, with steps in order and the `@id`s each names
- [x] Write test: a block that names no item is not a walk-through
- [x] Walk-through parser on the server `tools/anaxi-watch.mjs` (or a small helper in `tools/lib/read.mjs`); `tools/SPEC.md` §8.2
- [x] `#/system` route and nav button `tools/watch/system.js`, `tools/watch/index.html`
- [x] The parts view: topic zones, item boxes coloured by build state, ⚑ and as-built marks, `uses:` lines, folding past 40 items `tools/watch/system.js`, `tools/watch/app.css`
- [x] Walk-throughs: list, play/pause/step, light the step and its items, the side panel with each item's first D1 sentence and build state; no timer under `prefers-reduced-motion`
- [x] Write a sign-up walk-through in the example, and one for Anaxi's own flow (edit → gate → commit → reader) in `docs/design/shared/engine.md`
- [x] 🛑 gate e2e: Playwright on the example: `#/system` shows zones and lines; the sign-up walk-through plays step by step and lights its items; `?walk=` opens it
- [x] ✓ verify @system-view: the code matches the design, and code: is where the code is

## Finish

- [x] 🛑 gate verify: on a copy of Carpe Diem (not the real repo), with `code.roots` set from `tools/docs-check.mjs`: N33 matches its E2, a done slice gives N38, `decisions --pending` lists its 17 chat answers, and the reader shows the build card and the system view
- [x] `anaxi-check plan close build-truth` writes `built: yes (<day>)` on every verified item (the first use of the command it ships)
- [x] `CHANGELOG.md` 0.13, `PHASE_2.md` "Built (0.13)", `ROADMAP.md`; the release with `tools/release.sh`

## Found on the way

- ↩ plan @plan: `plan new` titled this plan with all seven item titles, and found no criteria for five items whose "Done when" is followed by a comma or colon; fixed in Slice 0 (built code, small)
- ↩ as built @build-state: N31 told bookkeeping by its lines at first; Slice 5 made it read the `## As built` section from each version of the file, as designed, so no note was needed. One note written instead: N23's advice for started items
- 2026-11-30 · design re-read at 31e3605: @build-state's design changed while building it (N25 for started items, JSON and N38 wording); the open slices still fit
- 2026-11-30 · design re-read at a1c1b17: @code-roots' N33 message gained 'or to code.ignore'; the open slices still fit
- ↩ as built @shared-hook: core.hooksPath only when .git/hooks has nothing of the project's own; truth on stderr
- ↩ as built @reader-visuals: the plan is named, not opened; planned paths grey until started; Mermaid 2.5 MB
- ↩ as built @system-view: no walk-throughs from the canvas; the example's flow, not a sign-up; a redraw per step
- 2026-12-01 · finish gate on a copy of Carpe Diem: N33 matched docs-check E2 (and found `ios/App/project.yml`, which E2 skips, being Swift-only); a moved feature folder gave N25 + N33, as E1 + E2; a verify task on a done slice gave N38; `plan close --dry-run` closed the verified items; 0 answers wait in the real tree (the copy, at its last commit, has 18: the 17 recorded ones aren't committed yet); the reader drew the build card and the System page. `status` takes 5.2 s on Carpe (0.12: 4.9 s), mostly git
