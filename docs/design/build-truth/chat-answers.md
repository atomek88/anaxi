---
anaxi: "@chat-answers"
depth: D3
risk: 1·1·1·1
about: [decisions]
uses: ["@decided"]
focus: now
built: yes (2026-12-01)
code: [../../../tools/lib/decisions.mjs, ../../../tools/lib/engine.mjs, ../../../tools/anaxi-check.mjs, ../../../hooks/before-edit.mjs]
---
# Answers given in the chat

**Why.** A person usually answers an agent's questions in the chat. Only the person may record a person's decision
(@decided), so the agent prints one `decide` command per answer, and the person types each one. In Carpe Diem, 20
answers waited for that on 2026-11-24, and three from the day before were still unrecorded.

**What.** The agent writes the person's words onto the question, after its proposal, and leaves the box unchecked:
`→ answered in chat: <name> <day>: "<their words>"`. The person then records all such answers with one command, run
as themselves. When recorded, the line keeps their words once and the day they said them. N37 says how many are
waiting. The principle stays: a person signs their decision; the copying goes.

Done when: an agent writes a chat answer and the hook allows it; `decisions --pending` lists it; `decide --pending
--accept` records it as the person; N37 clears.

**Shape.** `chatAnswer()` in `decisions.mjs` reads the note; `answerLine()` turns it into `→ decided: <name> <day>
(in chat): <answer>; said: "<words>"`. Shipped early (2026-11-30, for Carpe Diem's 17): `decide --accept` on one
question. Left to build: listing them, recording them all, and N37. Chosen over the agent recording the decision
itself, flagged (rejected in @decided: the person always ticks).

**Contract.**
*Syntax.* `- [ ] Dn · (decide: person) question → proposed: <answer> → answered in chat: <name> <YYYY-MM-DD>:
"<words>"[ (to record)]`. Recorded: `- [x] … → decided: <name> <day> (in chat): <answer>; said: "<words>"`, where
`<day>` is the chat answer's day.
*Commands.*
- `anaxi-check decisions --pending [--json]`: the questions with a chat answer, each with its item, number, proposal
  and the words.
- `anaxi-check decide --pending (--accept | --dry-run) [--as NAME]`: records every one of them, taking the proposal
  as the answer; prints each line before and after. The edit hook refuses it from an agent, as with `decide`.
*Nudge.* N37 (info): `<n> answer(s) given in the chat wait to be recorded: run ! anaxi-check decide --pending
--accept`.

## Open questions

- [x] D2 · An interactive walk-through (show, accept, edit, skip)? → decided: Claude (agent) 2026-11-30: no; a command typed after `!` in Claude Code can't take keyboard input. `--dry-run` shows them all; a person edits one in their editor, or records it with `decide @id N "answer"`
- [x] D3 · The contract: syntax, commands, N37 → decided: Claude (agent) 2026-11-30: written above
