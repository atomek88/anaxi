---
name: overseer
description: The Anaxi overseer (experimental) - see what keeping the design up after each commit would do and cost, turn it on, and review its changes with the person.
argument-hint: "[dry | setup | review | merge @id | drop @id]"
disable-model-invocation: true
allowed-tools: Bash(node *)
---

The overseer follows code that the coding agent left behind: built items whose code changed in commits that didn't
change their design. It runs its own model command, one bounded job per item, and its changes wait on the
`anaxi/upkeep` branch for the person. Design work in this session stays yours; the overseer never replaces it.

```bash
O="node ${CLAUDE_PLUGIN_ROOT}/tools/anaxi-overseer.mjs"
```

- **`dry`** (or no argument): run `$O --dry` and `$O --dry --replay 50` and show both: what it would do now, and what
  it would have done over the last 50 commits, with runs and tokens. No model runs. Say in one line whether it looks
  worth turning on (few jobs, most changes followed through) or noisy (many shared-file jobs: suggest `contract:` or
  `nudges.drift.ignore` first).
- **`setup`**: only when the person asks for it. Ask which model CLI (offer what `$O --setup --json` would find, or
  `claude -p`) and whether to add CI, then run `$O --setup [--agent "…"] [--triage "…"] [--ci github]`. Show its
  lines and the replay it ends with, then `node ${CLAUDE_PLUGIN_ROOT}/tools/anaxi-check.mjs doctor`. Never write a key;
  name the secret to add.
- **`review`**: run `$O review` and show it. For an item the person asks about, `$O review @id` (the code that moved it
  beside the design change; `--code` for the hunks). Explain each change in a sentence.
- **`merge @id…` / `drop @id…`**: only on the person's word in this conversation. A merge of several is one commit,
  through the project's hooks; if a hook refuses it, nothing lands: tell the person what the hook said. Pass their words:
  `$O merge @id --said "<their words>"`, `$O drop @id --why "<their words>"`. A refused merge (stale, uncommitted
  files) says why: tell them, don't work around it.

- **`here @id`** (the break-fix, when the overseer is off, failed, or the person wants to do it together): run
  `$O prompt @id`, which prints the job the overseer would run. Do it yourself in this session: read what it shows, read
  more of the item or the code where you need to, bring the shape, contracts and build notes in line with what the code
  does, and put anything that is a choice to the person as a question. Never change the why or the what without them.
  Show the diff, then commit when they're happy (or `anaxi verify @id --by agent` if it holds). The goal is a design
  that describes the system closely and knowledgeably, not a perfect one.

When status or the session brief says `overseer: the last pass failed`, run `anaxi-check doctor` and give the person
the one fix it names.
