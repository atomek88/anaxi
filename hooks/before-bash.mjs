#!/usr/bin/env node
// PreToolUse (Bash). Any error means allow.
// - `anaxi-check decide` records a person's answer (@decided), so an agent doesn't run it. The person runs it
//   themselves (typed after `!` in Claude Code, which no hook sees).
// - `git mv` or `mv` of a path that items list in `code:` (@code-roots): say which items' `code:` must follow the move.
//   Context only, never a denial.
import path from 'node:path';
import { PLUGIN_ROOT, input, project, quiet } from './lib.mjs';

/** The moves in a shell command: [{ from: [paths], to }] for each `git mv` or `mv` in it. */
function moves(command) {
  const out = [];
  for (const seg of command.split(/&&|\|\||;|\|/)) {
    const m = seg.trim().match(/^(?:git\s+mv|mv)\s+(.+)$/);
    if (!m) continue;
    const args = (m[1].match(/"[^"]*"|'[^']*'|\S+/g) || []).map((a) => a.replace(/^["']|["']$/g, '')).filter((a) => !a.startsWith('-'));
    if (args.length >= 2) out.push({ from: args.slice(0, -1), to: args[args.length - 1] });
  }
  return out;
}

quiet(async () => {
  const { cwd = process.cwd(), tool_input: t = {} } = await input();
  const command = t.command || '';
  if (/anaxi-check(\.mjs)?["']?\s+decide\b/.test(command)) {
    const cfg = await project(cwd);
    if (!cfg || cfg.hooks?.gate === false) return;
    // answers the person gave in the chat, each carrying their words, may be recorded by the agent (@chat-answers)
    const chat = cfg.decisions?.chat !== 'person';
    if (chat && /\sdecide\s+--pending\b/.test(command) && !/\s--as\b/.test(command)) return;
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: chat
      ? `Anaxi: \`anaxi-check decide\` on one question records an answer without the person's words. When the user has answered in the chat, add their words to the question (→ answered in chat: <their name> <day>: "<their words>") and run \`anaxi-check decide --pending --accept\`; otherwise put your answer as → proposed: … and ask them.`
      : `Anaxi: \`anaxi-check decide\` records a person's answer, so it's theirs to run (this project: "decisions": { "chat": "person" }). Put your answer on the question as → proposed: …, and ask the user; they can type the same command after ! to run it as themselves (${path.relative(cwd, cfg.file) || 'anaxi.json'}).` } }));
    return;
  }
  const mv = moves(command);
  if (!mv.length) return;
  const cfg = await project(cwd);
  if (!cfg) return;
  const { evaluate, itemsForFile } = await import(path.join(PLUGIN_ROOT, 'tools/lib/engine.mjs'));
  const model = evaluate(cfg), rel = (p) => path.relative(cfg.root, path.resolve(cwd, p)).split(path.sep).join('/');
  const lines = [];
  for (const { from, to } of mv) for (const f of from) {
    const r = rel(f), inside = model.items.filter((it) => (it.codePaths || []).some((c) => c.replace(/\/$/, '').startsWith(`${r}/`)));
    const ids = [...new Set([...itemsForFile(model, r), ...inside].map((it) => it.id || it.title))];
    if (ids.length) lines.push(`Anaxi: ${f} is in the code: of ${ids.join(', ')}. After the move, point their code: at ${to}.`);
  }
  if (lines.length) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: lines.join('\n') } }));
});
