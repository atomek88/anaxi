# Anaxi quickstart

One page. Everything else is reference, for when you need it.

## The idea

Every design item (epic, story, feature, shared component) gets a mark saying **how deep it's been designed**
and **how deep it needs to go**. Tools and agents read the marks and tell you: go deeper, stop, or wait.

| Level | Done when |
|---|---|
| **D0 Why** | someone could argue for or against doing it |
| **D1 What** | QA could write the acceptance tests |
| **D2 Shape** | a lead could estimate it and find the risky part |
| **D3 Contract** | two people could build the two sides separately |
| **D4 Build** | an agent could build it without asking |

These levels, the risk rubric and the questions are **defaults**. Rename, drop or add levels, change the risk
factors, or skip scoring and write the target yourself: [METHOD.md §0](METHOD.md#0-defaults-not-rules).

## 1. Set up (once)

**With Claude Code (recommended):** install the plugin once per machine, then run `/anaxi:init` in any project.

```bash
claude plugin marketplace add atomek88/anaxi
claude plugin install anaxi@anaxi
```

These need the `claude` command. The Claude desktop app runs Claude Code but doesn't put `claude` on your PATH
(`zsh: command not found: claude`). Either install the command line too (`curl -fsSL https://claude.ai/install.sh |
bash`, or `npm i -g @anthropic-ai/claude-code`; it shares `~/.claude` with the app, so a plugin installed from it shows
up in the app after a restart), or type the same steps in a Claude Code session in the app: `/plugin marketplace add
atomek88/anaxi`, then `/plugin install anaxi@anaxi`.

In the project, `/anaxi:init` (or `/anaxi:init --profile service --stage shaping`) sets up one design folder,
`docs/design/`: `anaxi.json`, `anaxi-questions.md` (leave it nearly empty for now), `shared/stack.md`, and a
pre-commit hook in `tools/hooks/` that keeps `docs/design/INDEX.md` fresh and says when the docs stop describing the
code. The hook is versioned and shared through `core.hooksPath`: each other clone runs `git config core.hooksPath
tools/hooks` once (init prints it). Nothing else outside the design folder changes; the tools find it from the repo
root. Nothing is copied into the project: the plugin brings the skill, the
checker and the commands (`/anaxi:status`, `/anaxi:assess`, `/anaxi:gate`). Updating: [TOOLING.md §5](TOOLING.md#5-installing).

A project that already has Anaxi docs (an `anaxi.json` anywhere) keeps them: `/anaxi:init` only installs the hook,
never rewrites one you edited, and suggests `code.roots` from the code it finds, which it writes when you agree.

A project with its own docs (a README, API docs, ADRs, guides) keeps them as they are, and can stop at any step:
1. **Alongside.** After init, `anaxi tour`, `anaxi where "TEXT"` and `anaxi outline FILE` already read those docs,
   marked as not part of the design: Anaxi points to them and never edits or checks them.
2. **Mark in place.** Put a tag line (`> depth: D2 …`) under the headings that describe a part of the system; nothing
   moves.
3. **Map the code.** `/anaxi:adopt` shows the code no item covers and drafts items for it, as proposals.
4. **Link, don't copy.** Where a doc already is a contract (an API reference), make it the item's part (`parts:`)
   instead of writing it again; N44 points at contracts written twice. `anaxi cost` shows what each change costs.

**Every machine.** On each computer you work on (a laptop, a Mac mini, …), one line sets Anaxi up and checks the
projects in a folder; run it again to update the machine (`--pull` also fast-forwards projects with no local changes):

```bash
curl -fsSL https://raw.githubusercontent.com/atomek88/anaxi/main/tools/setup-machine.sh | bash -s -- ~/code --pull
```

It needs Node 18+ and git, installs the npm package and (where Claude Code is) the plugin, and prints one line per
Anaxi project: `✓ doctor ok`, `! … to fix`, `↓ 3 behind`. Repos without `anaxi.json` are counted and left alone:
only `anaxi init` in a folder makes it an Anaxi project. `--dry-run` changes nothing; `--dev` links a clone
of Anaxi instead, for the machine Anaxi is developed on. What it does, step by step:
1. Install the plugin with the two commands above. It's a released copy that changes only when you update it:
   `claude plugin marketplace update anaxi && claude plugin update anaxi@anaxi`, then restart Claude Code. Link your
   working copy of Anaxi instead ([TOOLING.md §5.1](TOOLING.md#51-the-claude-code-plugin-recommended)) only on the
   machine where you change Anaxi itself; anywhere else, every unfinished edit would go live in every project.
2. Keep each project's working copy on that machine's own disk. A NAS is a good git remote (`git remote add nas
   /Volumes/nas/git/project.git`, or `ssh://nas/…`), not a folder to work in: git over a network share is slow, and
   the hooks give up after 10 seconds.
3. In a project, run `/anaxi:doctor` (or `anaxi doctor` from a shell, with the npm package). It
   checks Node, which copy of Anaxi runs and its version, the version the project asks for (`"anaxi": ">=0.14"` in
   `anaxi.json`, which init writes), the hook, the code roots, the speed and the disk, and gives the fix for each.
4. CI has no plugin: check out `atomek88/anaxi` at the tag `anaxi--vX.Y.Z` and set `ANAXI_HOME` to it, or vendor a
   copy (below). Pinning a tag means CI changes only when you move it.

**A new Mac, step by step.**

1. Prerequisites: Node 18+ (`brew install node`) and git (`xcode-select --install`).
2. The machine, once: the curl line above, or by hand:
   ```bash
   npm i -g anaxi && anaxi --version                       # the core: CLI, MCP server, hooks
   claude plugin marketplace add atomek88/anaxi            # Claude Code only (see above if `claude` isn't found)
   claude plugin install anaxi@anaxi                       # then restart Claude Code or the Claude app
   ```
   Codex and OpenCode need nothing more per machine: their project files call the global `anaxi`.
3. Each project you want it in. Anaxi does nothing in a repo without an `anaxi.json`, even with the plugin installed,
   so turning it on for a folder means running init there:
   ```bash
   cd ~/code/my-project
   anaxi init . --agent codex,opencode                     # the agents you use there; in Claude Code: /anaxi:init
   anaxi doctor                                            # one line per check, with its fix
   ```
   | Agent | What init writes (commit it) |
   |---|---|
   | Claude Code | nothing when the plugin is installed; without it, `--agent claude` writes `.claude/settings.json` hooks and `.mcp.json` |
   | Codex | `.codex/hooks.json`, `.codex/config.toml` (MCP server), `.agents/skills/anaxi`, a section in `AGENTS.md`; then trust the project in Codex and approve the hooks with `/hooks` |
   | OpenCode | `.opencode/plugins/anaxi.js`, `opencode.json` (MCP server), `.agents/skills/anaxi`, `AGENTS.md` |
   | Others (Cursor, Windsurf, …) | no hooks; add the MCP server by hand (command `anaxi`, args `["mcp"]`); most read `AGENTS.md`; the pre-commit hook covers them |

   Running init again only adds what's missing. The pre-commit hook is the one check that sees every tool's edits;
   init prints the command that installs it. It warns; `"gate": { "commit": "block" }` in `anaxi.json` makes it stop
   the commit.
4. Updating: `npm i -g anaxi@latest`, and `claude plugin marketplace update anaxi && claude plugin update
   anaxi@anaxi`, then restart. Or run the curl line again. Nothing updates on its own: the plugin's marketplace
   isn't Anthropic's, so Claude Code doesn't auto-update it unless you turn that on for it in `/plugin`.
   Then, in each project, `anaxi upgrade` lists what each release since the project's pin asks of it (steps, old
   marks and where they are, what's optional); do them (or let the agent: the session brief says N43 when a project
   is behind), then `anaxi upgrade --done` writes the new pin. Commit both.

**Codex, OpenCode, or no agent:** install the npm package, then set up the project and the agents you use.

```bash
npm i -g anaxi
anaxi init my-project --agent codex,opencode     # --profile service --stage shaping, as above
```

Each agent gets the status at session start, the skill, the MCP server, and a warning before an edit that goes ahead
of the design: the same as Claude Code, and none of them refuses an edit
([TOOLING.md §5.2.1](TOOLING.md#521-other-agents-codex-opencode-adapters)). Commit the files it writes. Codex loads
the hooks once you trust the project and review them (`/hooks`).

Or, with no npm, one script copies the method into the project:

```bash
path/to/anaxi/tools/anaxi-init.sh my-project --profile service --stage shaping
```

A new folder or an existing repo; it never overwrites anything. It copies the method into `tools/anaxi/`,
writes the same files, links the agent skill and installs the hook. Docs elsewhere? Add `--docs path`.

Profiles: `default`, `service`, `mobile`, `data`, `integration`, `library`, `spike`, `regulated`.
Stages: `discovery`, `shaping`, `pre-build`, `building`, `change`.

## 2. Mark an item (a minute)

Start a new TDD by asking Claude ("start a TDD for my feature with anaxi") or with
`node tools/anaxi/tools/anaxi-check.mjs new my-feature --title "My feature"`. Or keep your usual TDD template and
add front matter:

```markdown
---
anaxi: "@recurring"
depth: D1
risk: 2·1·1·1
uses: ["@task-api"]
---
```

**Risk** is four scores, 0–2 each: blast radius · reversibility · novelty · certainty. The total sets the
target: 0–1 → D1, 2–3 → D2, 4–5 → D3, 6–8 → D4. Not sure? Score it anyway, then argue about it in review.
Or skip risk and write the target: `depth: D1 → D3`.

A section can be its own item: `> @task-api · depth: D3 🎯 · risk: 2·2·0·0` under its heading. TDD getting long?
Move deep detail to an `APPENDIX.md` section marked `> part-of: @recurring`; it still counts for the TDD.

## 3. Write until it says stop

```text
/anaxi:assess @recurring                                     # in Claude Code: what's missing, or "enough"
node tools/anaxi/tools/anaxi-check.mjs nudges @recurring     # the same structural part, from the script
node tools/anaxi/tools/anaxi-check.mjs questions @recurring  # the questions for each level
```

Answer the next level's questions in your own headings and prose; your template's headings already map to
levels. Raise `depth:` as you go. Questions you can't answer yet go in a checklist: `- [ ] D3 · …`. Sketches
and ideas go under `## Sketch` or `## Appendix`, where nothing counts or nags.

At the target, write `depth: D3 🎯` (or `D3 enough`) and stop.

Replaced later? Don't delete or rewrite history: `anaxi-check supersede @old --by @new --why "…"` (or `retire`,
`archive`). The old doc stays readable and stops counting ([FORMAT.md §10](FORMAT.md#10-superseded-retired-archived)).

## 4. Use it in your sprint

| When | Do |
|---|---|
| refinement | score risk, set the target |
| planning | read `docs/INDEX.md`: what's ready, blocked, or still a gap |
| before building | `/anaxi:gate @id` (or `anaxi-check gate @id`): ready only at the full target with nothing open (your Definition of Ready) |
| review | the reviewer checks the claimed depth against the "done when" above |

Tickets, estimates and "done" stay in your tracker.

**In CI** (optional, for teams that want the same check on every push): fetch full history, so drift is real, and
run the checks with a vendored copy (`tools/anaxi/`) or `ANAXI_HOME`:

```yaml
docs:
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
      with: { fetch-depth: 0 }
    - run: tools/anaxi/tools/anaxi-ci.sh
    - run: node tools/anaxi/tools/anaxi-check.mjs truth   # exits 1 only with "gate": { "truth": "block" }
```

**What Anaxi does by itself, and what it leaves to your agent.** Anaxi reads the docs and the code and says what's
out of step; it never edits a design doc, and never touches docs that aren't part of the design.
- *By itself:* regenerates `INDEX.md`; records answers given in the chat (`upkeep --write`); warns at commit when
  staged code belongs to a built item whose design isn't staged, when a planned `code:` path is missing, and when code
  belongs to no item; tells the agent, the first time it edits a code file in a session, which items it belongs to.
- *Left to the agent (and the skill says how):* updating an item's design when the code changes what it does, in the
  same change, or saying the design still holds (`Anaxi: no-design-impact @id` in the commit message); writing
  missing levels; proposing decisions for the person.
- *Left to the person:* decisions about why and what.
- *Opt-in, experimental, the overseer:* after a commit, a pass with your own model command (`claude -p`, `codex exec`,
  …) follows code the agent left behind: one bounded job per built item whose code changed without its design, a
  cheap model to sort and a stronger one to write facts and proposals, its changes on `anaxi/upkeep` for you to
  `anaxi overseer review`, `merge @id` or `drop @id`. `anaxi overseer --dry --replay 50` shows what it would have done
  here and what it would cost, with no model; `anaxi overseer --setup` turns it on (a post-commit hook, optionally a
  GitHub workflow that opens a pull request).

**New to a project?** `anaxi tour` (or **Start here** in the reader) walks through it in reading order: what it is,
how to read the marks, the parts with a line each (what others use first), how they work together, where the code is,
how to run it, and what not to rely on yet. `--area ui` narrows it to the part you're joining. All of it comes from
the design; nothing extra to write. Agents get the short version at session start, and the whole of it from
`anaxi_tour`.

**To read the design:** `/anaxi:watch` (or `node tools/anaxi/tools/anaxi-watch.mjs`) opens a local reader: Start
here, an overview, a page per item with D0–D4 buttons for how deep to read, and a map. **Agents** call `anaxi_context`
(MCP) or `anaxi-check context @id` for exactly what to read before building.

## Next

- An example project: [example/](example/)
- All the marks: [FORMAT.md](FORMAT.md) · nudges: [NUDGES.md](NUDGES.md) · questions: [QUESTIONS.md](QUESTIONS.md)
- Trying it with a team: [PILOT.md](PILOT.md)
