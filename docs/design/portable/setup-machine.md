---
anaxi: "@setup-machine"
depth: D1
risk: 1·1·1·1
about: [portability, cli]
uses: ["@install", "@doctor", "@init-existing", "@core"]
focus: now
built: no
code: [../../../tools/setup-machine.sh]
---
# Setting up a machine in one command

**Why.** QUICKSTART's "Every machine" is five manual steps per computer, and keeping projects current on a second
machine (a Mac mini working from repos on the NAS) means remembering to pull each one. Setting up a machine should be
one command, and running it again should bring the machine up to date.

**What.** One script sets up Anaxi on a machine and checks the projects on it. What it covers, where it runs from and
what it may change are the questions below; the agent drafted proposals from @install, @doctor and @init-existing.

## Open questions

- [ ] D1 · (decide: person) How is it run on a fresh machine? → proposed: one line from GitHub, `curl -fsSL https://raw.githubusercontent.com/atomek88/anaxi/main/tools/setup-machine.sh | bash`, or `bash tools/setup-machine.sh` from a clone; the same script either way (from @install)
- [ ] D1 · (decide: person) Which projects does it look at? → proposed: every git repo under the folders you pass (default `~/Projects`); repos with an `anaxi.json` get `doctor`, the rest are listed and never changed (from @init-existing)
- [ ] D1 · (decide: person) Should it pull project changes from their remote (the NAS)? → proposed: yes, only with `--pull`: `git pull --ff-only` on repos with a clean tree; a dirty or diverged repo is listed, never touched
- [ ] D1 · (decide: person) Released plugin or the working copy of Anaxi? → proposed: the released plugin by default; `--dev` clones `atomek88/anaxi` and links `~/.claude/skills/anaxi` to it, for the machine Anaxi is developed on (from @install)
- [ ] D2 · What if Node or the claude CLI is missing? → proposed: say what to install (`brew install node`; the Claude Code install line) and stop; it never installs system software itself
- [ ] D2 · How does it update a machine later? → proposed: run it again: it's idempotent, updates the plugin (`claude plugin marketplace update anaxi`, `claude plugin update anaxi@anaxi`), pulls with `--pull`, and runs doctor on each Anaxi project
