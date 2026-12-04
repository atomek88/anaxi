---
anaxi: "@chat-answers"
depth: D3
risk: 1·1·1·1
about: [decisions]
uses: ["@decided"]
focus: now
built: yes (2026-12-04)
code: [../../../tools/lib/decisions.mjs, ../../../tools/lib/engine.mjs, ../../../tools/anaxi-check.mjs, ../../../tools/lib/guard.mjs]
---
# Answers given in the chat

**Why.** A person usually answers an agent's questions in the chat. Only the person may record a person's decision
(@decided), so the agent prints one `decide` command per answer, and the person types each one. In Carpe Diem, 20
answers waited for that on 2026-11-24, and three from the day before were still unrecorded.

**What.** The agent writes the person's words onto the question, after its proposal: `→ answered in chat: <name>
<day>: "<their words>"`. Then **the agent records it** and commits: `decide --pending --accept` turns every such
question into `→ decided: <name> <day> (in chat): <answer>; said: "<words>"`, under the person's name, with their
words kept once. The decision is still the person's (the agent never decides D0–D1); what goes is the copying. The
person never runs a command for it, and every command Anaxi gives is one line that works in any shell. N37 says how
many are waiting. Who recorded what stays visible: `decisions --who` flags an answer
written in an agent's commit (`agent-recorded`).

Done when: an agent writes a chat answer and the hook allows it; `decisions --pending` lists it; the agent runs
`decide --pending --accept` and the hook allows it; N37 clears; `decide` on one question, or with `--as`, is
warned about (warned, never refused, since 2026-12-04: @hard-gate).

**Shape.** `chatAnswer()` in `decisions.mjs` reads the note; `answerLine()` turns it into `→ decided: <name> <day>
(in chat): <answer>; said: "<words>"`. Shipped early (2026-11-30, for Carpe Diem's 17): `decide --accept` on one
question. The hooks allow two things from an agent, both only with the person's words on the line: `decide --pending`
(without `--as`: the name is the repo's git user), and an edit that ticks a person's question as `(in chat): …;
said: "<words>"`. Single-question `decide` gets a warning: it carries no words. First built with the person signing
(0.13 before release); changed the same day when the person said it defeats the tool (see the question below).

**Contract.**
*Syntax.* `- [ ] Dn · (decide: person) question → proposed: <answer> → answered in chat: <name> <YYYY-MM-DD>:
"<words>"[ (to record)]`. Recorded: `- [x] … → decided: <name> <day> (in chat): <answer>; said: "<words>"`, where
`<day>` is the chat answer's day.
*Commands.*
- `anaxi-check decisions --pending [--json]`: the questions with a chat answer, each with its item, number, proposal
  and the words.
- `anaxi-check decide --pending (--accept | --dry-run) [--as NAME]`: records every one of them, taking the proposal
  as the answer; prints each line before and after. The agent runs it (not with `--as`: the name is the repo's
  git user).
*Nudge.* N37 (info): `<n> answer(s) given in the chat wait to be recorded: run anaxi-check decide --pending --accept
(the agent may), then commit`.

## Open questions

- [x] D1 · (decide: person) Who records a person's answer given in the chat? → decided: Tomasz Michalik 2026-12-01 (in chat): the agent, with the person's words kept verbatim (`(in chat): …; said: "…"`), and commits it; a project can require the person instead with `"decisions": { "chat": "person" }`. This replaces @decided's "(a): you always tick" for answers given in the chat; said: "the agent can update docs with the Person decision. This does not mean a person has to manually run a command like [a loop over decide] - this is a big negative. This needs to be allowed to be updated and committed to the docs by the agent or it defeats the purpose of this tool. We can add an option to do this"

- [x] D2 · An interactive walk-through (show, accept, edit, skip)? → decided: Claude (agent) 2026-11-30: no; a command typed after `!` in Claude Code can't take keyboard input. `--dry-run` shows them all; a person edits one in their editor, or records it with `decide @id N "answer"`
- [x] D3 · The contract: syntax, commands, N37 → decided: Claude (agent) 2026-11-30: written above
- [x] D1 · (decide: person) Should a project be able to require the person to record chat answers (`"decisions": { "chat": "person" }`)? → decided: Tomasz Michalik 2026-12-01 (in chat): no; the option is removed, the agent always records an answer given in the chat, with the person's words, and the person never runs a command for it; any command Anaxi gives works in bash, zsh and fish; said: "we can remove this - Opting out. A project that wants the old strict behaviour sets "decisions": { "chat": "person" } in anaxi.json. The agent can't turn that setting back. - we will never want this feature where human must run that script to update the docs with their answers. And we should be able to detect and undrstand if zsh or bash terminal commands need to be used behind the scenes to accomplis this"
