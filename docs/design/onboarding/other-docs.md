---
anaxi: "@other-docs"
depth: D3
risk: 1·1·1·1
about: [agents, onboarding]
uses: ["@code-map", "@outline", "@onboard", "@engine"]
focus: now
built: yes (2026-12-27)
code: [../../../tools/lib/others.mjs, ../../../tools/lib/where.mjs, ../../../tools/lib/tour.mjs]
parts:
  - "../../../tools/SPEC.md#84-other-docs (D3)"
---
# The project's other docs

**Why.** Most projects already have docs: a README, API references, ADRs, guides. Before anyone marks anything, and
long after, those docs explain parts of the system too. `where`, `outline` and the tour read only the design, so
"where is this explained?" missed them, and a new agent or engineer never heard they exist.

**What.** Anaxi reads the project's other markdown so it can point there: `where "TEXT"` also lists the other docs
that contain it, `outline FILE` outlines one the way it outlines an item, and the tour lists them with their first
sentence. Anaxi is not in charge of them: it never writes, checks, counts or nudges them, a copy of a fact there is
fine, and every place they show says so in the same words. Done when, on this repo, `where "anaxi upgrade"` lists
CHANGELOG.md under other docs, `outline QUICKSTART.md` gives its sections, and the tour's `## Other docs` lists the
root docs, each marked as not part of the design.

Out of scope: marking them, checking them against the code, or warning that they're stale; a project that wants a
doc kept up makes it (or a section of it) an item's part, and then it is design.

**Shape.** `tools/lib/others.mjs`: `otherFiles(model)` (git's markdown files minus the design's), `otherOutline`
(headings, words, first sentence), `findOther` (a path from the working folder or the docs root), `otherSummary` for
the tour. `where`, the `outline` command, `anaxi_outline` and the tour call it. One git call per model, cached on it.
Chosen over a setting listing the docs (one more thing to keep up) and over marking them as items (that would make
Anaxi responsible for them).

**Contract.** [tools/SPEC.md §8.4](../../../tools/SPEC.md#84-other-docs).

## Open questions

- [x] D1 · (decide: person) Should Anaxi read the project's other docs at all? → decided: Tomasz Michalik 2026-12-27 (in chat): yes, to point to them, clearly as docs Anaxi doesn't maintain; said: "if not interfering or adding confusion. But it would be good to know x doc exists and also explains y even thouhh anaxi is not responsible for updating and maintence of these x docs nto part of its system and is clear about this. Yes to 2."
- [x] D1 · (decide: person) Does Anaxi warn when a fact is written both in the design and in another doc? → decided: Tomasz Michalik 2026-12-27 (in chat): no: other docs may repeat the design; said: "For facts written twice, that can be ok. anaxi is not in charge of updating non anaxi docs. They can learn from them or use them if needed (especially during onboarding anaxi) but it is ok if there are duplicaes here."
- [x] D2 · Which files are other docs? → decided: Claude (agent) 2026-12-27: every markdown file git knows in the repo that isn't design, minus node_modules, the archive and another project's folder; `"other": false` or `other.ignore` to change it
