# Anaxi nudges

A **nudge** is a short message telling an author, reviewer or agent what to do next with an item. Nudges are
the point of the method: they are the "obvious moments" where a plan says explain more, stop, wait, or come
back later.

Every nudge has a stable code so the script, the skill and profiles can refer to it.

## 1. How to read this

| Column | Meaning |
|---|---|
| **Detected by** | `script`: from tags alone, no judgment needed · `agent`: needs reading the content · `both` |
| **Severity** | `block`: the item must not be implemented · `warn`: act before review · `info`: good to know |
| **Action** | what the person or agent should do |

Profiles can switch nudges off or change their severity ([PROFILES.md](PROFILES.md)), except N09 (gate).

**The canvas** ([FORMAT.md §6](FORMAT.md#6-canvas-unbound-space)) is exempt from every nudge except N17. Exploring is
never over-documented, over-engineered or out of focus.

## 2. Catalogue

### Depth: is it deep enough?

| Code | Name | Trigger | Detected by | Severity | Message | Action |
|---|---|---|---|---|---|---|
| **N01** | go-deeper | current depth < effective target ([METHOD §3.1](METHOD.md#31-effective-target-what-is-needed-now)) | both | warn | "**Recurring tasks** is at D2, target D3 (risk 2·2·1·0: one-way data change). Missing at D3: D3.contracts, D3.failure, plus its own checklist question on DST." | answer the missing questions of the *next* level only |
| **N02** | blocked-by-shared | a `uses: @x` item hasn't reached its own full target, or the depth asked for in `uses: @x (Dn)` ([METHOD §5](METHOD.md#5-shared-items)) | script | block (info when this item is `focus: later`) | "**Recurring tasks** uses @scheduler, which is at D2 of its target D3. Owner: scheduling team." | wait, or help deepen the shared item. The shared item also gets "2 items wait on you" |
| **N03** | open-question | `open:` has entries, or the item's question checklist has unchecked boxes at or below its effective target | script | warn | "**Recurring tasks** has 1 open question: DST handling for recurrences. It blocks *enough*." | answer it, or move it to `later:` with a trigger and a caveat |
| **N05** | claim-unsupported | the tag claims a level whose required questions aren't answered in the text, or whose "done when" plainly doesn't hold ([QUESTIONS.md §3](QUESTIONS.md#3-the-levels-aim-bounds-done)) | both. The script catches the structural part: a level up to the claim with nothing written (fewer than `nudges.levelWords` words, default 10, under its headings and lead-ins), and empty D0 sections; the item then counts at the level below the gap | warn | "**Task API** claims D3, but D3.failure isn't answered (no error responses listed)." / "**Settings screen** claims D4, but D2 and D3 have nothing written: it shows D1." | answer it, skip it with a reason, or lower the claim |

### Focus: is this the right work?

| Code | Name | Trigger | Detected by | Severity | Message | Action |
|---|---|---|---|---|---|---|
| **N06** | over-documented | current depth, or the deepest level with content, > effective target. Covers both too much depth for the risk, and depth on items the plan doesn't need yet (`focus: next/later`, or the project stage) | script | warn | "**Settings screen** is at D4 with risk 0·0·1·0 (target D1)." / "**Multi-calendar** is at D3, but `focus: later` caps it at D1 for now." | stop. For a risk mismatch, re-score. For a focus cap, keep D0–D1 and park the rest until the item is `focus: now` |
| **N07** | over-engineered | the content solves problems nobody asked for (signals in §3) | agent | warn | "**Recurring tasks** D2 designs a pluggable recurrence-rule engine; D1.behavior covers weekly and monthly only." | cut back to the scope, or put the extra in `later:` with a trigger |
| **N08** | out-of-focus | the content details something listed in this item's `later:`, its out-of-scope list, a D0 non-goal, or another item's territory. (Depth on items not in the plan is N06.) | agent | warn | "**Recurring tasks** D3 specifies custom RRULEs, which are in its `later:`." | move it to `later:` or to the item it belongs to |

### Readiness and change

| Code | Name | Trigger | Detected by | Severity | Message | Action |
|---|---|---|---|---|---|---|
| **N09** | gate | someone or something is about to implement an item. Uses the full target, never the capped one. The agent hooks warn on edits to an unbuilt item's planned `code:` (the gate; they never refuse), and the pre-commit hook can block (`gate.commit: block`) | both | block until clear | "**Recurring tasks** is not ready: D2 → D3, 1 open, blocked by @scheduler." / "**Task API** ready: D3 🎯, all uses deep enough." | implement only when ready. Agents deepen the item or ask; they don't guess |
| **N10** | revisit | a `later:` trigger that names an item and depth is now met | script | info | "@bulk-import reached D1: the batch part of **Task API** (`later:`) is due." | re-score the item; deepen if the target went up |
| **N11** | recheck-shared | a shared item's content changed after an item that uses it was marked enough (from git history) | script | info | "@scheduler changed on 2026-10-12, after **Recurring tasks** was marked D3 🎯. Recheck what you rely on." | read the change; keep it at enough, or lower its depth |
| **N23** | built-drift | `built: yes` (or started in an active plan, @build-state) with `code:`, and the design (the item's doc or its parts) last changed after both its code and the `built:` date (from git; an uncommitted edit counts as now) | script | warn | "**Task API** is built, but its design changed after the code (design 2026-11-02, code 2026-10-28)." | check the code still matches; then write the day you checked (`built: yes (2026-11-02)`), or change the code |
| **N24** | built-ahead | `built: yes`, and the depth is below the full target | script | warn | "**Recurring tasks** is built yes, but designed only to D2 of D3: built ahead of its design." | write the missing levels from what the code does, or lower the target with a reason |
| **N26** | code-moved | opt-in (`"drift": true`): a built item's code changed since it was last checked (the commit that last changed its `built:` line), past `nudges.drift` (5 commits or 200 changed lines, or any change to a `contract:` path); commits with `Anaxi: no-design-impact [@id]` are left out (@drift-both). Design and code both moved: this one, and no N23 | script | warn | "code moved since checked 2026-10-31: 12 commits, +340 −90 in src/recurring/ → check the design still holds (anaxi verify @recurring --bundle), then anaxi verify @recurring; or update the design" | read `verify @id --bundle`; then `verify`, a `→ from code` edit, or a proposal |
| **N25** | code-missing | an item marked `built: yes`, or started in an active plan (a ticked task in its slices), has a `code:` path that matches nothing (planned paths on an unstarted item needn't exist yet) | script | warn | "**Task API** code: src/tasks/api.ts doesn't exist." | point `code:` at where the code is now, or remove it |
| **N40** | partly | an item or sub-item says `built: partly`, a value Anaxi no longer has (read as yes). Built is yes or no; work in progress shows in the plan (@build-state), so `partly` means the item holds two things, one built and one not | script | warn | "**Re-verify** is built: partly: split it" | split it: the built part as its own item or sub-item (`built: yes`), the rest `built: no`, with what it waits on in `uses:` |
| **N41** | no-walkthrough | five or more current items have `code:` and no doc has a walk-through (a mermaid sequence or flow that names items, @system-view). One nudge for the project (@onboard) | script | info | "nothing shows how the parts work together: a mermaid flow in any doc that names the items (@a ->> @b: …) becomes a walk-through, in the tour and on the System page" |
| **N42** | no-develop | no shared item has a section headed (or a lead-in) Develop, Run, Test, Setup or Getting started with something written in it. One nudge for the project (@onboard) | script | info | "nothing in the design says how to run, test and release the project: a Develop section in a shared item (shared/stack.md) puts it in the tour" |
| **N43** | upgrade | the project's pin is `>=X.Y` and the running Anaxi's X.Y is newer: there may be steps for the project since (@upgrade) | script | info | "this project is pinned to Anaxi >=0.15 and this is 0.16: anaxi upgrade lists what to do since, then anaxi upgrade --done" |
| **N44** | one-place | an item's contract (D3 and deeper) says again what a reference doc the design owns (a part file) says: 30% or more of the content words shared, paragraph against paragraph (@one-place). Never the project's other docs | script | info | "its contract says again what tools/SPEC.md says (2 passages: 72 ↔ SPEC.md:120, …): keep it in one place, the reference doc, and point to it (parts: [tools/SPEC.md#…]), or cut it from one side" |
| **N33** | unmapped | `code.roots` is set, and files under a root (tracked or new, not git-ignored, not in `code.ignore`) belong to no item's `code:` (@code-roots). One nudge for the project, with the count | script | warn (`code.unmapped: "block"` makes it block) | "2 files under the code roots belong to no item: src/y/new.ts, src/y/other.ts; add them to the code: of the item they implement, or to code.ignore" (the first three, then …; `check --json` lists them all under `unmapped`) | add them to the `code:` of the item they implement, or to `code.ignore` |
| **N37** | chat-answers | open questions carry `→ answered in chat: <name> <day>: "<words>"`, written by an agent from what a person said (@chat-answers). One nudge for the project, with the count | script | info | "3 answers given in the chat wait to be recorded: run anaxi-check decide --pending --accept (the agent does), then commit" | the agent records them and commits |
| **N35** | gate-unticked | in an active plan, a done slice (every work task ticked) has an unticked `🛑` gate, or every slice is done and `## Finish` has one | script | info | "slice 2 of plan \"recurring\" is done, but its gate \"🛑 gate unit: `npm test`\" isn't ticked" | run the gate; tick it when it passes |
| **N38** | slice-unverified | in an active plan, a done slice's `✓ verify` task isn't ticked (@build-state) | script | warn | "slice 2 of plan \"recurring\" is done, but not verified: compare the code with the design, then tick \"✓ verify\", or write what differs under \"## As built\"" | compare the code with the design; tick `✓ verify`, or write what differs under `## As built` |
| **N39** | old-copy | `anaxi.json` has `"anaxi": "<range>"` and the running copy doesn't meet it, or the range can't be read (@version-pin). One nudge for the project, said first | script | warn | "this project expects Anaxi >=0.14, and this is 0.13.0: update it (/plugin marketplace update anaxi, then restart Claude Code; or replace tools/anaxi)"; an unreadable range: "anaxi.json's \"anaxi\": \"…\" isn't a version range Anaxi reads: use \">=X.Y\" or an exact \"X.Y.Z\"" | update the copy: `/plugin marketplace update anaxi` and restart Claude Code, or replace `tools/anaxi` |
| **N12** | rescore | open questions were answered or the scope changed, and the risk scores weren't updated | agent | info | "**Recurring tasks**: certainty was scored 2 (guessed), but the DST question is now answered. Re-score; the target may drop to D2." | re-score and update the target |

### Hygiene

| Code | Name | Trigger | Detected by | Severity | Message | Action |
|---|---|---|---|---|---|---|
| **N13** | untagged | a heading in a doc the profile covers has design content but no tag | script | info | "**Offline sync** has no tag. Add one: D0 answers, risk, target." | tag it |
| **N14** | no-target | the target can't be known: no `risk:`, no `target:`, and the depth has no `→` or `enough` | script | warn | "**Search** has no target. Score its risk." | score it |
| **N15** | dangling | `uses:`, `part-of:` or a `later:` trigger names an `@id` that doesn't exist | script | warn | "**Recurring tasks** uses @calendar-sync, which doesn't exist." | fix the reference, or create the shared item at D0 |
| **N16** | question-friction | the same question is skipped with the same reason on several items, or an agent couldn't interpret it | agent | info | "D3.app-versions skipped on 4 items as 'not called by the app'. Add `when: api` to it in anaxi-questions.md." | change `anaxi-questions.md`; for a core question, add a Challenged row ([QUESTIONS.md §6](QUESTIONS.md#6-a-living-set)) |
| **N18** | uses-superseded | a current item `uses:` a superseded, retired or archived one | script | warn | "**Recurring tasks** uses @polling-sync, which is superseded by @scheduler: point it at @scheduler." | point it at the successor; if there is none, find another dependency or retire this item too |
| **N19** | one-sided | `superseded-by:` without a matching `supersedes:` (or the reverse), or `superseded-by:` a deleted id | script | warn | "@polling-sync says superseded-by @scheduler, but @scheduler doesn't say supersedes: @polling-sync." | add the other side (`anaxi-check supersede` writes both) |
| **N22** | claims-less | the text has content at every level past the claimed depth, up to a deeper one | script | info | "**Recurring tasks** has content through D3 but claims D2: raise its depth if those questions are answered." | check the deeper questions are answered, then raise the claim; or leave it |
| **N20** | superseded-open | a superseded or retired item still has open questions | script | info | "@polling-sync is superseded by @scheduler but still has 1 open question: move it to @scheduler, or close it." | move the question to the successor, or tick it |
| **N21** | archive-hygiene | a doc in the archive says neither `superseded-by:` nor `retired:`, or an id listed in `RETIRED.md` is declared again | script | warn | "@polling-sync was deleted (RETIRED.md, 2026-10-23): pick a new id." | say why it was archived; pick a new id |
| **N17** | canvas-promote | a decision, answer or contract lives only in the canvas, while the item's levels (or another item) rely on it | agent | info | "**Recurring tasks** Proposed design relies on the 'materialize a week ahead' idea, which is only in the Sketch section." | move it into the level it belongs to; keep the sketch if it helps |

## 3. Over-engineered and out of focus: what to look for

N07 and N08 need judgment, so here is what the agent (and reviewers) look for. **Each signal is a reason to
ask, not proof.** Report the signal and the item text that triggered it.

**Over-engineered (N07)**

- Generality nobody asked for: plugin systems, strategy registries, configurable everything, "in case we
  need" abstraction layers, when D1.behavior names one or two cases.
- Scale beyond what D0.why or the stated quality needs support: sharding, multi-region or caching designed for 100× the
  stated load.
- More options than decisions: the doc compares five approaches where one decision with one rejected
  alternative would do.
- New technology where the item scored novelty 0, or a second way of doing something the project already does.
- Contract detail (D3) for an interface with exactly one consumer in the same module.
- Depth that exceeds the item's effective target is N06, not N07. N07 is about *breadth* of design at the right depth.

**Out of focus (N08)**

- Detail about anything listed in the item's own `later:`, `caveats:` or D1 out-of-scope list.
- Content that answers another item's questions: designing @scheduler internals inside Recurring tasks,
  instead of `uses: @scheduler` and a nudge to its owner.
- Work toward a D0.non-goal.

**What a good response looks like.** Don't delete the work. Move it: to `later:` with a trigger, to the
item it belongs to, or to a short "ideas" note. Keep the item at its target.

## 4. Order of nudges

When an item has several nudges, report them in this order, so the most useful action comes first:

1. N09 gate (when implementing)
2. N02 blocked-by-shared, N18 uses-superseded, N15 dangling, N19 one-sided, N21 archive-hygiene, N23 built-drift,
   N24 built-ahead, N25 code-missing
3. N03 open-question, N05 claim-unsupported
4. N01 go-deeper
5. N08 out-of-focus, N07 over-engineered, N06 over-documented
6. N14 no-target, N12 rescore
7. N10 revisit, N11 recheck-shared, N13 untagged, N16 question-friction, N17 canvas-promote, N20 superseded-open, N22 claims-less

An item with none of these is **enough**: that's its status (🎯 in `status`, the index and the reader), not a nudge. `nudges @id` says so in one line.

## 5. Adding a nudge

Same process as questions ([QUESTIONS.md §6](QUESTIONS.md#6-a-living-set)): propose it with the
trigger, who can detect it, the message and the action, and the failure it prevents. A new nudge takes the
next free code. Codes are never reused.
