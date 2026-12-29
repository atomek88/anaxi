---
anaxi: "@as-built"
depth: D3
risk: 1·1·1·1
about: [living-docs, format]
uses: ["@build-state", "@format", "@decided"]
focus: now
built: yes (2026-12-29, agent)
code: [../../../tools/lib/parse.mjs, ../../../tools/lib/engine.mjs, ../../../skills/plan/SKILL.md, ../../../skills/anaxi/SKILL.md, ../../../FORMAT.md]
---
# As built: notes where the build left the design

**Why.** Code rarely lands exactly as designed. When it doesn't, an agent today has two bad choices: rewrite the
design to match (a silent change to what was decided), or leave the design saying something the code doesn't do. Either
way, the next reader can't tell the design from the record of how it was built.

**What.** A design item can have an `## As built` section: one dated line per place the build differs from the design,
with the commit and the reason. The agent writes it when the verify task (@build-state) finds a difference it keeps.
It's a record, not design: it doesn't count towards depth, it doesn't answer questions, and editing it isn't design
drift. When a note goes against something a person decided (D0–D1, or `(decide: person)`), the agent also adds an open
question for that person: keep it as built, or change the code. A note never overrides a person's decision. At
`plan close`, an item's notes are listed, so a person can fold them into the design or keep them as the record.

Done when: a note written under `## As built` leaves the item's depth and N31 unchanged; `status` shows `1 as built`
on the item; `plan close --dry-run` lists it.

**Shape.** The parser already treats some headings as history (`Decision log`, `History`, `Superseded`): `As built`
joins that list in `parse.mjs`. Lines in it are parsed as notes for the item (`asBuilt: [{ day, sha, where, text }]`).
The plan's `## Found on the way` points at a note with `↩ as built @id: <one line>`. Chosen over notes in the plan
only, which become history once the plan is done and aren't read with the design.

**Contract.**
*Syntax.*
```markdown
## As built
- 2026-11-30 · a1b2c3d · slice 2: tokens are kept in the Keychain, not in the settings file the design names. Why: the
  extension reads them too
```
A line is `- <YYYY-MM-DD> · <sha> · <where>: <what differs>[. Why: <reason>]`; `<sha>` and `<where>` are optional. A
line that doesn't match is kept and counted as a note without a day.

*Engine.* Items gain `asBuilt: [...]` in JSON and `N as built` in status and the reader. N31, N23 and @drift-both's
per-section check ignore the section.

*The skills.* The plan skill's verify step, and the anaxi skill's "after building": write a note when the code differs
and you keep it; a note that goes against a person's decision also gets a `(decide: person)` question, `→ proposed:
keep as built` or `change the code`.

## Open questions

- [x] D1 · (decide: person) Where do as-built notes live? → decided: Tomasz Michalik 2026-11-30 (in chat): in an `## As built` section on the design item, parsed as history; the plan's Found on the way points to them; said: "On the item (Recommended)", after "if we dont build against the plan we want to make addendums for how it was built"
- [x] D2 · A note that contradicts a person's decision? → decided: Claude (agent) 2026-11-30: the note stays, and an open `(decide: person)` question is added to the item, so the person decides whether the design or the code changes
- [x] D3 · The contract: the note syntax, the engine fields, the skill steps → decided: Claude (agent) 2026-11-30: written above
