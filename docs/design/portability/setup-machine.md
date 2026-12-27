---
anaxi: "@setup-machine"
depth: D3
risk: 1·1·1·1
about: [portability, cli]
uses: ["@install", "@doctor", "@init-existing", "@core"]
focus: now
built: yes (2026-12-18)
code: [../../../tools/setup-machine.sh]
---
# Setting up a machine in one command

**Why.** QUICKSTART's "Every machine" is five manual steps per computer, and keeping projects current on a second
machine (a Mac mini working from repos on the NAS) means remembering to pull each one. Setting up a machine should be
one command, and running it again should bring the machine up to date.

**What.** One script sets up Anaxi on a machine and checks the projects on it: it installs the core (@core) and, where
Claude Code is installed, the plugin; it runs `doctor` on each Anaxi project under the folders given, and with `--pull`
brings those projects up to date from their remotes without ever touching local work. Running it again updates the
machine. Done when, on a machine with only Node and git, one line leaves `anaxi --version` working and a report of
every project found, and a second run changes nothing but what's new.

**Shape.** One bash script, `tools/setup-machine.sh`, the same whether piped from GitHub (it then clones nothing: it
installs the core from npm and the plugin from the marketplace) or run from a clone. Steps, each printing one line
with ✓, ! or ✗: Node ≥ 18 (else say `brew install node`, or nodejs.org, and stop); the core (`npm i -g anaxi`, or
with `--dev`, `npm link` from the clone this script is in); Claude Code (`claude` on the PATH: install or update the
plugin, or with `--dev` link `~/.claude/skills/anaxi` to the clone; not there: say the plugin step was skipped and
how to add it later); the projects. It installs no system software and never asks for sudo. Chosen over a Node
script (Node may be what's missing) and over `npx anaxi setup` (needs the core first; it can be added later as the
same steps).

**Contract.**
*`setup-machine.sh [FOLDER…] [--pull] [--dev] [--dry-run]`*: FOLDER defaults to the current folder; repos are the
git working trees up to 3 levels below each FOLDER (not inside `node_modules`). Per repo, one line:
`✓ path · anaxi 0.16 · doctor ok`, `! path · doctor: 2 to fix (anaxi doctor)`, plus `↓ 3 behind` (from `git fetch`;
a fetch that fails, e.g. the NAS is offline, says so and goes on). A repo without an `anaxi.json` in git isn't an Anaxi
project: it is never fetched, pulled or set up, only counted, in one line at the end (`· 4 other git repos without
anaxi.json, left alone (to use Anaxi in one: cd there, anaxi init)`). A folder becomes an Anaxi project only by
`anaxi init` in it. With `--pull`: an Anaxi project with a clean tree that is only behind gets `git pull --ff-only` (`↓ pulled 3`); dirty or diverged: `! not
pulled: local changes` or `! not pulled: diverged`, untouched. `--dry-run` says what it would do and changes nothing.
Exit 0 when everything is ✓ or ·, 1 when a project needs a fix, 2 on a missing prerequisite. Running twice in a row:
the second run installs nothing and pulls nothing. A dry run doesn't fetch (that would move the remote-tracking refs):
its "behind" is as of the last fetch. Doctor runs with `anaxi` on the PATH, else the clone the script is in, else it's
skipped (`· doctor skipped`). With `--dev`, an existing `~/.claude/skills/anaxi` that points elsewhere is left alone
(`!`, move it away); without `--dev`, a linked skill means a working copy is in use, so the plugin isn't installed as
well. A hidden `ANAXI_SETUP_NO_INSTALL=1` skips the install steps, for the self-test.

## Open questions

- [x] D1 · (decide: person) How is it run on a fresh machine? → decided: Tomasz Michalik 2026-12-03 (in chat): one line from GitHub, `curl -fsSL https://raw.githubusercontent.com/atomek88/anaxi/main/tools/setup-machine.sh | bash`, or `bash tools/setup-machine.sh` from a clone; the same script either way (from @install); said: "A. One curl … | bash line from GitHub, or bash tools/setup-machine.sh from a clone. Same script"
- [x] D1 · (decide: person) Which projects does it look at? → decided: Tomasz Michalik 2026-12-03 (in chat): every git repo under the folders you pass (none passed: the folder it's run from); repos with an `anaxi.json` get `doctor`, the rest are listed and never changed (from @init-existing); said: "A. Git repos under the folders you pass. Ones with anaxi.json get doctor; the rest are listed and never touched"
- [x] D1 · (decide: person) Should it pull project changes from their remote (the NAS)? → decided: Tomasz Michalik 2026-12-03 (in chat): yes, only with `--pull`: `git pull --ff-only` on repos with a clean tree; a dirty or diverged repo is listed, never touched; said: "A. Only with --pull: git pull --ff-only, and only on repos with no local changes … Without --pull, it still reports 3 repos behind"
- [x] D1 · (decide: person) Released plugin or the working copy of Anaxi? → decided: Tomasz Michalik 2026-12-03 (in chat): the released plugin by default; `--dev` clones `atomek88/anaxi` and links `~/.claude/skills/anaxi` to it, for the machine Anaxi is developed on (from @install); said: "A. The released plugin by default; --dev links a clone"
- [x] D2 · What if Node or the claude CLI is missing? → decided: Tomasz Michalik 2026-12-03 (in chat): no Node: say how to install it (`brew install node`) and stop; no claude CLI: install the core and skip the plugin step, with a note; it never installs system software itself; said: "A, refined: no Node → say how to install it, and stop. No Claude CLI → install the core and skip the plugin step, with a note"
- [x] D2 · How does it update a machine later? → decided: Tomasz Michalik 2026-12-03 (in chat): run it again: it's idempotent, updates the core and the plugin (`npm i -g anaxi`; `claude plugin marketplace update anaxi`, `claude plugin update anaxi@anaxi`), pulls with `--pull`, and runs doctor on each Anaxi project; said: "A. Run it again: it's safe to repeat, updates the core and the plugin, pulls with --pull, and runs doctor"

## Decision log

- 2026-12-18 (in chat, Tomasz Michalik): repos without `anaxi.json` are counted in one line and never fetched or
  pulled, `--pull` included (it used to pull any clean repo that was behind, against "the rest are … never touched").
  Said: "Make sure this doesnt just assign every directory/subdirectory anaxi. We should easily choose when to enable
  anaxi in a directory."
