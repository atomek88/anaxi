---
name: doctor
description: Check that Anaxi is set up right on this machine and in this project — Node, which copy of Anaxi runs and its version, the project's pin, the git hook, code roots, speed and disk — with the fix for each.
disable-model-invocation: true
allowed-tools: Bash(node *)
---

Run the Anaxi doctor from the project folder and show the result:

```bash
node "${CLAUDE_PLUGIN_ROOT}/tools/anaxi-check.mjs" doctor
```

Show the lines as printed. For each `!` or `✗`, offer to apply its fix (after `→`); run nothing that changes files
until the user says yes. A code roots fix: run `anaxi-check roots`, show the suggestion, and write it with
`--write` only when the user agrees.
