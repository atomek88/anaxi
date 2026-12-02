---
anaxi: "@install"
depth: D1
risk: 1·0·0·0
about: [portability]
uses: ["@release", "@doctor"]
focus: now
built: yes (2026-12-01)
code: [../../../QUICKSTART.md, ../../../README.md, ../../../TOOLING.md, ../../../skills/doctor/]
---
# Installing Anaxi on every machine

**Why.** Anaxi is used on many projects across a laptop, a Mac mini and repos on a NAS. On the machine it's developed
on, the plugin points at the working copy, so every unfinished edit goes live in every project at once. Other
machines need a released copy that updates on purpose, and the setup has to take minutes.

**What.** QUICKSTART says, for each machine: install from the marketplace (`/plugin marketplace add atomek88/anaxi`,
`/plugin install anaxi@anaxi`), update with `/plugin marketplace update anaxi`; link the working copy only on the
machine Anaxi is developed on; keep working copies on local disk with the NAS as the git remote; pin the version in
CI (the `anaxi--vX.Y.Z` tag, or a vendored copy); then run `/anaxi:doctor` (or `anaxi-check doctor`).

Done when a new machine is set up from QUICKSTART alone and `doctor` is all ✓.
