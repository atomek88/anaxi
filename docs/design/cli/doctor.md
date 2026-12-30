---
anaxi: "@doctor"
depth: D3
risk: 1·1·1·1
about: [cli, portability]
uses: ["@check", "@version-pin", "@code-roots", "@shared-hook"]
focus: now
built: yes (2026-12-29, agent)
code: [../../../tools/lib/doctor.mjs, ../../../tools/anaxi-check.mjs]
---
# Doctor: is Anaxi set up right on this machine?

**Why.** Anaxi is going onto many projects, on a laptop, a Mac mini and repos kept on a NAS. On each new machine, the
same few things go wrong without saying so: Node is missing or old, the hook can't find Anaxi and skips itself, an
old copy answers instead of the new one, the code roots were never set, or the repo sits on a network share and the
hooks run past their 10-second limit. Each fails silently, and finding which one takes longer than fixing it.

**What.** One command, `anaxi-check doctor`, run in a project: a line per check, ✓, `!` (works, but worth fixing) or
✗ (broken), each `!` and ✗ with the fix in one line. It changes nothing.

Done when, in a fixture: with no hook and no `code.roots`, doctor shows `!` for both with the command that fixes
each; with a pin the running copy doesn't meet, ✗ and exit 1; with everything set, all ✓ and exit 0.

**Shape.** `tools/lib/doctor.mjs` exports `doctor(cfg, model) → [{ check, level: 'ok'|'warn'|'fail', text, fix }]`;
`anaxi-check doctor [--json]` prints it, with the overseer's checks (9) added after them. Checks, in order:
1. *node*: the version; ✗ below 18.
2. *anaxi*: the running copy, its path and version; and every other copy the hook or CI could find (`$ANAXI_HOME`,
   a vendored `tools/anaxi`, `~/.anaxi/home`, the global npm package), with versions; `!` when they differ.
   → from code 2026-12-29
3. *pin* (@version-pin): the project's `anaxi` range against the running version; ✗ when it isn't met, `!` when the
   project has none.
4. *settings*: where `anaxi.json` is, how many docs and items it finds.
5. *hook*: whether `pre-commit` (through `core.hooksPath`, or `.git/hooks`) has the Anaxi block, runs `truth`, is
   executable, and can find a copy of Anaxi on this machine; `!` for each that fails, and when not a git repo.
   Then one check per agent set up in the repo (`codex`, `opencode`, @adapters): `!` when it only warns at commit,
   and `!` when their hooks need `anaxi` on the PATH and it isn't. → from code 2026-12-29
6. *code roots*: `!` when `code.roots` is unset (fix: `anaxi-check roots`), or the N33 count when files are unowned.
7. *speed*: how long loading the project took; `!` over 5 s, since hooks give up at 10 s.
8. *disk*: `!` when the project is on a network share (`smbfs`, `afpfs`, `nfs`, `cifs`, `smb`, `webdav`, `davfs`, `sshfs`), with the fix:
   keep the working copy on local disk and use the share as the git remote. → from code 2026-12-29
9. *overseer* (@overseer; `overseerChecks` and `suggestion` in `tools/lib/oversee-setup.mjs`, added by the command
   after `doctor()`), only when the overseer is on: ✗ for no model command, a command off the PATH or logged out, or
   a failed last pass; `!` when nothing starts it or a pass left its lock; `info` for a reached daily cap or changes
   waiting over 7 days; ✓ otherwise. When it is off and under 70% of the last 50 code changes also changed the
   design, one `info` line suggests turning it on. → from code 2026-12-29

**Contract.**
*Output.* `✓ node 22.3.0`, `! hook  no Anaxi pre-commit hook → anaxi-init.sh . --plugin` (fix after `→`), then a
summary line `doctor: n ok, n to fix, n broken`. `--json`: `{ format: "anaxi/1", checks: [...] }`.
*Levels.* the overseer lines add a fourth, `info`, which the summary line doesn't count. → from code 2026-12-29
*Exit.* 1 when any check is ✗, 0 otherwise. Never writes.

## Open questions

- [x] D2 · Which checks, and which are broken vs worth fixing? → decided: Claude (agent) 2026-12-01: the eight above; ✗ only where Anaxi can't run or runs the wrong version (node, pin), everything else `!`
- [x] D3 · The output and exit → decided: Claude (agent) 2026-12-01: written above
