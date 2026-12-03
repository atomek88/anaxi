---
anaxi: "@infer"
depth: D3
risk: 1·1·1·1
about: [agents, decisions, questions]
uses: ["@decided", "@chat-answers"]
focus: now
built: yes (2026-12-02)
code: [../../../tools/lib/infer.mjs, ../../../tools/anaxi-check.mjs, ../../../skills/anaxi/SKILL.md]
---
# Infer: draft the answers, then ask once

**Why.** Anaxi asks question by question, but most answers are already somewhere: in the code, the tests, the
README, the project's stack, or something the person said in the chat. Asking each one from a blank line costs the
person a reply per question and makes them restate what the project already says.

**What.** Before asking anything about an item, the agent drafts an answer to each of its open questions as a
proposal, from the evidence, with where it came from. Then it shows the person one short **scenario**: a few
sentences of how the item behaves ("When X happens it does Y; if Z fails it does W") that carry the proposals. The
person confirms or corrects it in one reply. The agent writes the person's words onto every question the reply
settles and records them (@chat-answers), and writes the confirmed scenario into the item. Nothing is ticked on a
guess: a why or a what (D0–D1, or `(decide: person)`) stays a proposal until the person answers it.

Done when: on an item with open questions and code, `anaxi-check infer @id` gives one bundle with every open
question, the project's decisions and the evidence files; after the agent writes proposals and the person replies
"yes", one `heard` command records them all under the person's name, with their words, and the hook allows it.

**Shape.** `tools/lib/infer.mjs` builds the bundle; `anaxi-check infer @id [--json]` prints it and `heard` records a
reply. Chosen over the agent reading the repo on its own (unbounded, and it misses the project's decisions) and over
a model inside Anaxi (Anaxi stays without dependencies; the agent is the model).

**Contract.**
*`anaxi-check infer @id [--json]`*, read-only:
1. The item: id, title, file, depth and target.
2. Open questions, numbered as `decisions @id` numbers them: level, who decides, the proposal if any, a chat answer
   if any.
3. Project decisions: the decided answers on the project's decision items (`"project"` in `anaxi.json`, default
   `["@stack"]`; items that don't exist are skipped), each as `@stack #n: question → answer`. A question one of
   these answers is proposed as `per @stack: <answer>`; anyone's questions (D2+) the agent may answer the same way.
4. Evidence: the files of the item's `code:` that git knows, largest first (up to 20), each with its size in lines
   and its first comment line; test files beside them (`*.test.*`, `*_test.*`, `test(s)/`, `*Tests/`); and the
   README at the root.
5. What to do next, in three lines: write each proposal as `→ proposed: <answer> (from <path>)`; show the person
   the scenario; record their reply with `heard`.

*Proposals.* `- [ ] Dn · question → proposed: <answer> (from <path or @id>)`. The `(from …)` is kept when it's
recorded.

*The scenario.* Shown in the chat: one paragraph, at most six sentences, that a person can say yes or no to, plus
any proposal that doesn't fit in it as a numbered line. When confirmed, the agent writes it into the item under the
level it answers (usually D1 *What* or D2 *Shape*), as prose, with `(confirmed by <name> <day>)`.

*`anaxi-check heard @id SEL --said "words" [--record] [--dry-run]`* (and `heard --round SEL`, @decision-round):
- SEL: `all`, numbers and ranges (`1,3-5`), and exclusions (`all,-3`), over the item's open questions with a
  proposal.
- Writes `→ answered in chat: <git user> <today>: "<words>"` after each selected proposal (the @chat-answers
  form). Questions already carrying a chat answer are left as they are.
- `--record` then records exactly those, as `decide --pending --accept` does; without it they wait (N37).
- Refused (exit 2): no `--said`, empty words, or a selected question with no proposal ("propose first").
- The agent may run it: the words are the person's, as with `decide --pending`. The before-bash hook allows it.
- Prints each line before and after; `--dry-run` writes nothing.

## Open questions

- [x] D1 · (decide: person) Should the agent draft answers to every open question before asking, and ask once with a scenario? → decided: Tomasz Michalik 2026-12-02 (in chat): yes; inference never ticks a why or a what, those stay proposals until the person answers, but they answer in bulk from a drafted scenario; said: "do this … as 0.15 first, test and verify the improvements dogfooding anaxi own repo"
- [x] D2 · Where do project decisions come from? → decided: Claude (agent) 2026-12-02: `"project"` in `anaxi.json`, default `["@stack"]`, the item init already makes; a project can list more (`@platform`, `@auth`)
- [x] D2 · One command for the reply, or edits by hand? → decided: Claude (agent) 2026-12-02: `heard`, so twenty questions settled in one reply take one command, not twenty edits; it writes the same note the hook already allows
- [x] D3 · The contract: the bundle, proposals, the scenario, `heard` → decided: Claude (agent) 2026-12-02: written above
