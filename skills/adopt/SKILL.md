---
name: adopt
description: Map an existing codebase into Anaxi design items — find the code no item covers, attach files to the items they implement, draft new items from the code (source: code) with the decisions left as proposals, and end with one decision round for the person.
allowed-tools: Bash(node *)
---

# Adopt: map the project's code into its docs

```bash
CHECK="${CLAUDE_PLUGIN_ROOT}/tools/anaxi-check.mjs"   # or tools/anaxi/anaxi-check.mjs when vendored
node "$CHECK" coverage [--since REF]   # code no item covers, by folder, with the nearest item
node "$CHECK" infer @id                # what to draft an item's answers from
node "$CHECK" round                    # every proposal on one sheet, for the person
```

Use the anaxi skill's rules throughout: the why and the what are the person's; you propose them.

1. Run `coverage`. If it says the roots are suggested, show them and ask before `anaxi-check roots --write`. Work
   from the largest uncovered folder, or the one the user named (the argument).
2. **Files that belong to an existing item** (the nearest item fits, or its contract names them): add them to that
   item's `code:`. That's a descriptive fact, no question needed.
3. **A folder no item fits**: `anaxi-check new <name> --small --in <the docs folder for features>`, then from the
   code, tests and README write what the code does at D1–D3 (behaviour, shape, contracts), with `source: code`,
   `built: yes (<today>)`, `code:` and `depth:` set to what you wrote. The why, who and non-goals go on D0–D1
   questions as `→ proposed: …`, never stated as settled. Keep each item small; one per module a person would name.
4. Run `infer @id` on each item you touched and write a proposal on every open question.
5. Run `coverage` again: every source folder is covered, in `code.ignore`, or listed below as not placed.
6. Finish with one `round` for the person (the anaxi skill, 5.0), and report: covered before → after, the items
   drafted, files you couldn't place and why, and how many decisions wait.

Run it again later: coverage only shows what's still uncovered; `--since <last release>` narrows it to new files.
Regenerate the index when done (`anaxi-check upkeep --write`).
