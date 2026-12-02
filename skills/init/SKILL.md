---
name: init
description: Add Anaxi to this project — anaxi.json, project questions, the @stack item, a git pre-commit hook and its code roots; on a project that has Anaxi already, only the hook and the roots. Never overwrites a file.
argument-hint: "[--profile default|service|mobile|data|integration|library|spike|regulated] [--stage discovery|shaping|pre-build|building|change] [--docs DIR]"
disable-model-invocation: true
allowed-tools: Bash(bash *), Bash(node *), Read
---

If the user gave no profile, look at the repo (what it builds) and suggest one from
`${CLAUDE_PLUGIN_ROOT}/PROFILES.md` in one line, then run:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/tools/anaxi-init.sh" . --plugin $ARGUMENTS
```

`--plugin` skips the vendored copy and the skill link: the plugin provides both. Show what it created, then the
next steps it prints. A project that already has `anaxi.json` keeps its docs: init only installs or updates the hook.

When it prints a code roots suggestion, show it to the user in one line and ask whether those folders hold the
project's source; adjust the list with them if not. On yes, run
`node "${CLAUDE_PLUGIN_ROOT}/tools/anaxi-check.mjs" roots --write` (or write their list into `anaxi.json` as `code`).
Then run `node "${CLAUDE_PLUGIN_ROOT}/tools/anaxi-check.mjs" doctor` and fix anything it marks. If the project has CI, mention that CI needs `ANAXI_HOME` or a vendored copy
(`${CLAUDE_PLUGIN_ROOT}/QUICKSTART.md`).
