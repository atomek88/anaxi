// The guard (@adapters, @hard-gate, @decided): the rules every agent's hooks share, over a neutral event. It warns and
// never refuses (decided 2026-12-04): an edit that goes ahead of the design runs, and the agent is told which items it
// touches and what to bring up to date. A project that wants a hard stop has the pre-commit hook (`gate.commit: block`).
//
//   { agent, cwd, session, kind: 'edit', files: [{ path, after }] }   after: the file's text after the edit, or null
//   { agent, cwd, session, kind: 'bash', command }
//   → { warn: text } | { context: text } | {}
//
// `anaxi guard edit|bash|brief --agent claude|codex|opencode` reads the agent's own event on stdin (one reader per
// agent), calls the rule, and writes the answer in that agent's format. Any error means silence: a guard never breaks
// an edit by failing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findRoot, loadConfig, settingsFor, whoDecides } from './config.mjs';
import { evaluate, gateFor, gate, itemsForFile } from './engine.mjs';
import { codeMapNote } from './keepup.mjs';

const TOOLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const AGENTS = ['claude', 'codex', 'opencode'];

const project = (start) => (findRoot(start).file ? loadConfig(start) : null);
const GOES_AHEAD = 'Anaxi doesn\'t stop this; it asks that the docs keep up.';
const OPEN = 'An item opens by designing it (answering its open questions, writing its missing levels), or by the user changing anaxi.json themselves: ask them before doing that from inside the session.';
const PROPOSE = 'Write your answer as a proposal on the unchecked line (→ proposed: …) and ask the user. Once they answer in the chat, record it with their words: → decided: <their name> <day> (in chat): <answer>; said: "<their words>" (or add → answered in chat: <name> <day>: "<words>" and run anaxi decide --pending --accept).';

/** Once per session for the same thing: true the first time `key` is seen in `session`. */
function firstTime(kind, session, key) {
  if (!session) return true;
  const seen = path.join(os.tmpdir(), `anaxi-${kind}-${String(session).replace(/[^\w-]/g, '')}.txt`);
  let done = ''; try { done = fs.readFileSync(seen, 'utf8'); } catch {}
  if (done.split('\n').includes(key)) return false;
  try { fs.appendFileSync(seen, `${key}\n`); } catch {}
  return true;
}

/** The warning for one edited file, or undefined. */
function editRule(cfg, model, held, cwd, session, { path: file, after }) {
  const abs = path.resolve(cwd, file);
  const rel = path.relative(cfg.root, abs).split(path.sep).join('/');
  const isConfig = cfg.file && abs === cfg.file;
  if (cfg.hooks?.gate === false && !isConfig) return;

  if (isConfig) {
    if (after == null) return;
    let next; try { next = JSON.parse(after); } catch { return; }
    if (cfg.hooks?.gate !== false && next.hooks?.gate === false) return `Anaxi's gate: this edit turns Anaxi's gate warnings off. That's the user's call: ask them first. ${GOES_AHEAD}`;
    if ((cfg.gate?.commit || 'warn') === 'block' && next.gate?.commit && next.gate.commit !== 'block') return `Anaxi's gate: this edit stops the commit gate from blocking. That's the user's call: ask them first. ${GOES_AHEAD}`;
    const cfgN = settingsFor(next);
    const lowered = held.flatMap((it) => it.checklist.filter((q) => !q.checked && whoDecides(it.cfg, q) === 'person' && whoDecides(cfgN, q) !== 'person').map(() => it.id));
    if (lowered.length) return `Anaxi's gate: this edit makes open decisions on ${[...new Set(lowered)].join(', ')} anyone's, while the gate holds ${lowered.length > 1 ? 'them' : 'it'}. Those are a person's to decide. ${OPEN} ${GOES_AHEAD}`;
    if (!held.length) return;
    const cfg2 = { ...cfg, ...settingsFor(next), root: cfg.root, file: cfg.file };
    const m2 = evaluate(cfg2, { read: (r) => fs.readFileSync(path.join(cfg.root, r), 'utf8') });
    const opened = held.filter((it) => { const x = m2.byId.get(it.id) || m2.all.find((y) => y.key === it.key); return x && gate(m2, x).ready; });
    if (opened.length) return `Anaxi's gate: this settings change would make ${opened.map((x) => x.id).join(', ')} ready without designing ${opened.length > 1 ? 'them' : 'it'}. ${OPEN} ${GOES_AHEAD}`;
    return;
  }

  if (/\.(md|markdown)$/i.test(file)) {
    if (after == null || !held.some((it) => it.file === rel)) return;
    const m2 = evaluate(cfg, { read: (r) => (r === rel ? after : fs.readFileSync(path.join(cfg.root, r), 'utf8')) });
    for (const it of held.filter((x) => x.file === rel)) {
      const x = m2.byId.get(it.id) || m2.all.find((y) => y.key === it.key);
      if (!x) continue;
      if (x.built === 'yes' && !gate(m2, x).ready) return `Anaxi's gate: ${it.id} isn't built and isn't ready; marking it built: ${x.built} says it was built from a ready design. Mark it built once it's built and its design says what was built. ${OPEN}`;
      if ((x.codePaths || []).length < it.codePaths.length && !gate(m2, x).ready) return `Anaxi's gate: this removes ${it.id}'s planned code: paths while it isn't designed, so Anaxi stops tracking that code against it. Keep code: where the code will be. ${OPEN}`;
      // who decides: a person's question ticked, added ticked, or handed to anyone, on an item the gate holds
      const person = (y, q) => whoDecides(y.cfg, q) === 'person';
      const was = new Map(it.checklist.map((q) => [q.text, q]));
      const n = (q) => it.checklist.indexOf(was.get(q.text)) + 1;
      // an answer the person gave in the chat is recorded by the agent, with their words (@chat-answers)
      const fromChat = (q) => /\bin chat\b/i.test(q.decided?.note || '') && /;\s*said:\s*"[^"]+"/.test(q.answer || '');
      for (const q of x.checklist) {
        const p = was.get(q.text);
        if (p && !p.checked && person(it, p) && q.checked && fromChat(q)) continue;
        if (p && !p.checked && person(it, p) && q.checked) return `Anaxi's gate: ${it.id} is held, and question ${n(q)} ("${q.text}", ${p.level || 'no level'}) is a person's to decide. ${PROPOSE}`;
        if (p && !p.checked && person(it, p) && !person(x, q)) return `Anaxi's gate: ${it.id} is held, and question ${n(q)} ("${q.text}") is a person's to decide; this edit would make it anyone's. ${PROPOSE}`;
        if (!p && q.checked && person(x, q)) return `Anaxi's gate: ${it.id} is held, and this adds "${q.text}" (${q.level}) already answered, but it's a person's to decide. Add it unchecked, with your answer as → proposed: …, and ask the user.`;
      }
      // a person's open question removed or reworded away, and the gate would open: that decides it too
      const gone = it.checklist.filter((p) => !p.checked && person(it, p) && !x.checklist.some((q) => q.text === p.text));
      if (gone.length && gate(m2, x).ready) return `Anaxi's gate: this edit removes ${it.id}'s open person decision "${gone[0].text}" and would open its gate without the user deciding. ${PROPOSE}`;
    }
    return;
  }

  const blocking = gateFor(model, rel);
  if (!blocking.length) return;
  // once per session for the same items: the agent was told, and every later edit there is the same story
  if (!firstTime('gate', session, blocking.map((b) => b.id).sort().join(' '))) return;
  const doc = (f) => path.relative(cwd, path.resolve(cfg.root, f));
  return [`Anaxi's gate: ${path.relative(cwd, abs)} is where ${blocking.map((b) => b.id).join(', ')} will be built, and ${blocking.length > 1 ? "they aren't" : "it isn't"} designed enough yet.`,
    ...blocking.map((b) => `- ${b.id} (${b.title}, ${doc(b.file)}): ${b.depth} of ${b.target || '—'}; ${b.why.join('; ')}`),
    `${GOES_AHEAD} Tell the user this code is going ahead of its design. Keep the design in step in this change: write what you build into the item (its missing levels, your choices as → proposed: on its open questions), and leave the person's decisions to them. The commit check says so too until the item is ready.`].join('\n');
}

/** An edit: the warning for the first file that has one. */
export function guardEdit({ cwd = process.cwd(), session, files = [], codeMap = false }) {
  const first = files[0]?.path;
  if (!first) return {};
  const abs = path.resolve(cwd, first);
  const cfg = project(path.dirname(abs)) || project(cwd);
  if (!cfg) return {};
  const model = evaluate(cfg);
  // what the gate holds now: unbuilt items with planned code that aren't ready
  const held = model.items.filter((it) => it.codePaths?.length && it.built !== 'yes' && !gate(model, it).ready);
  for (const f of files) { const w = editRule(cfg, model, held, cwd, session, f); if (w) return { warn: w }; }
  // agents without an after-edit hook (Codex, OpenCode) hear before the edit what Claude Code hears after it, once per
  // file per session: which items the file belongs to, and to keep their design in step (@code-map)
  if (!codeMap || cfg.hooks?.codeMap === false) return {};
  const seen = path.join(os.tmpdir(), `anaxi-codemap-${String(session || 'none').replace(/[^\w-]/g, '')}.txt`);
  let done = ''; try { done = fs.readFileSync(seen, 'utf8'); } catch {}
  for (const f of files) {
    const a = path.resolve(cwd, f.path);
    if (/\.(md|markdown)$/i.test(a) || done.split('\n').includes(a)) continue;
    const note = codeMapNote(model, path.relative(cfg.root, a).split(path.sep).join('/'), cwd, a);
    if (!note) continue;
    try { fs.appendFileSync(seen, `${a}\n`); } catch {}
    return { context: note };
  }
  return {};
}

/** The command a shell would run, without its quoted text and heredoc bodies (so a message that mentions a command
 * doesn't count as running it). */
export function bare(command) {
  return command
    .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, '')
    .replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, '""');
}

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

/** A shell command: `anaxi decide` on one question (a person's answer, @decided), and moves of mapped code (@code-roots). */
export function guardBash({ cwd = process.cwd(), command = '' }) {
  const b = bare(command);
  if (/(^|[\s;&|(/])anaxi(-check)?(\.mjs)?\s+decide\b/.test(b)) {
    const cfg = project(cwd);
    if (!cfg || cfg.hooks?.gate === false) return {};
    // answers the person gave in the chat, each carrying their words, are recorded by the agent (@chat-answers)
    if (/\sdecide\s+--pending\b/.test(b) && !/\s--as\b/.test(b)) return {};
    return { warn: `Anaxi: \`anaxi decide\` on one question records an answer without the person's words. When the user has answered in the chat, add their words to the question (→ answered in chat: <their name> <day>: "<their words>") and run \`anaxi decide --pending --accept\`; otherwise put your answer as → proposed: … and ask them. ${GOES_AHEAD}` };
  }
  const mv = moves(command);
  if (!mv.length) return {};
  const cfg = project(cwd);
  if (!cfg) return {};
  const model = evaluate(cfg), rel = (p) => path.relative(cfg.root, path.resolve(cwd, p)).split(path.sep).join('/');
  const lines = [];
  for (const { from, to } of mv) for (const f of from) {
    const r = rel(f), inside = model.items.filter((it) => (it.codePaths || []).some((c) => c.replace(/\/$/, '').startsWith(`${r}/`)));
    const ids = [...new Set([...itemsForFile(model, r), ...inside].map((it) => it.id || it.title))];
    if (ids.length) lines.push(`Anaxi: ${f} is in the code: of ${ids.join(', ')}. After the move, point their code: at ${to}.`);
  }
  return lines.length ? { context: lines.join('\n') } : {};
}

/** What the agent is told when a session starts in an Anaxi project: an orientation (@onboard), then the items that
 * aren't built; the whole status table if that fails. */
export function brief({ cwd = process.cwd(), agent = 'claude' }) {
  const cfg = project(cwd);
  if (!cfg || cfg.hooks?.sessionStart === false) return {};
  const run = (args) => execFileSync('node', [path.join(TOOLS, 'anaxi-check.mjs'), ...args, '--dir', cwd],
    { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'ignore'] }).trimEnd();
  let out;
  try { out = run(['tour', '--brief']); } catch { out = run(['status', '--upkeep']); }
  const lines = out.split('\n');
  const more = agent === 'claude' ? 'run /anaxi:status' : 'run anaxi status';
  const shown = lines.length > 40 ? [...lines.slice(0, 40), `… ${lines.length - 40} more lines: ${more}`] : lines;
  const tail = agent === 'claude'
    ? 'Use the anaxi skill before designing or building a marked item. Commands: anaxi_tour (MCP) or anaxi tour to get to know the project, /anaxi:status, /anaxi:assess <file|@id>, /anaxi:gate @id, /anaxi:watch, /anaxi:init. MCP tools: anaxi_context (what to read before building), anaxi_gate, anaxi_status, anaxi_verify (bundle: true, to check a built item whose code moved).'
    : 'Use the anaxi skill (.agents/skills/anaxi) before designing or building a marked item. Commands: anaxi tour (the project for someone new to it), anaxi status, anaxi gate @id, anaxi context @id. MCP tools: anaxi_context (what to read before building), anaxi_gate, anaxi_status, anaxi_verify (bundle: true, to check a built item whose code moved).';
  const keep = 'Anaxi never edits the docs: when a change alters what a built item does, update its design in the same commit; if the design still holds, put "Anaxi: no-design-impact @id" in the commit message.';
  return { context: `Anaxi project (design depth, from ${path.relative(cwd, cfg.file) || 'anaxi.json'}):\n${shown.join('\n')}\n${tail}\n${keep}` };
}

/** A Codex or OpenCode patch (`*** Begin Patch` … `*** End Patch`): each file it adds, updates or deletes, with its text
 * after the patch, or null when that can't be worked out (a hunk that doesn't apply, a deleted file). */
export function patchFiles(patch, cwd) {
  const files = [];
  let cur = null;
  const flush = () => {
    if (!cur) return;
    if (cur.op === 'add') cur.after = cur.lines.map((l) => l.slice(1)).join('\n') + (cur.lines.length ? '\n' : '');
    else if (cur.op === 'update') cur.after = applyHunks(cur.path, cur.lines, cwd);
    files.push({ path: cur.path, after: cur.after ?? null });
    if (cur.move) files.push({ path: cur.move, after: cur.after ?? null });
    cur = null;
  };
  for (const line of String(patch).split('\n')) {
    const m = line.match(/^\*\*\* (Add|Update|Delete) File: (.+)$/);
    if (m) { flush(); cur = { op: m[1].toLowerCase(), path: m[2].trim(), lines: [] }; continue; }
    const mv = line.match(/^\*\*\* Move to: (.+)$/);
    if (mv && cur) { cur.move = mv[1].trim(); continue; }
    if (/^\*\*\* (Begin|End) Patch|^\*\*\* End of File/.test(line)) continue;
    if (cur && cur.op !== 'delete') cur.lines.push(line);
  }
  flush();
  return files;
}

function applyHunks(file, lines, cwd) {
  let text; try { text = fs.readFileSync(path.resolve(cwd, file), 'utf8'); } catch { return null; }
  const hunks = [];
  for (const l of lines) {
    if (l.startsWith('@@')) { hunks.push({ old: [], new: [] }); continue; }
    if (!hunks.length) hunks.push({ old: [], new: [] });
    const h = hunks[hunks.length - 1], c = l[0], s = l.slice(1);
    if (c === ' ' || l === '') { h.old.push(s); h.new.push(s); } else if (c === '-') h.old.push(s); else if (c === '+') h.new.push(s);
  }
  let at = 0;
  for (const h of hunks) {
    if (!h.old.length && !h.new.length) continue;
    const old = h.old.join('\n'), i = old ? text.indexOf(old, at) : text.length;
    if (i < 0) return null;
    text = text.slice(0, i) + h.new.join('\n') + text.slice(i + old.length);
    at = i + h.new.join('\n').length;
  }
  return text;
}

/** One reader per agent: the agent's hook event → the neutral event. */
export const READERS = {
  claude(kind, e) {
    const cwd = e.cwd || process.cwd(), t = e.tool_input || {};
    if (kind === 'bash') return { cwd, session: e.session_id, command: t.command || '' };
    const file = t.file_path || t.notebook_path || t.path;
    if (!file) return { cwd, files: [] };
    const tool = e.tool_name || '';
    let after = null;
    if (tool === 'Write') after = t.content ?? null;
    else if (tool === 'Edit' || tool === 'MultiEdit') {
      let s; try { s = fs.readFileSync(path.resolve(cwd, file), 'utf8'); } catch { s = null; }
      const one = (x, ed) => (ed.replace_all ? x.split(ed.old_string).join(ed.new_string) : x.replace(ed.old_string, ed.new_string));
      if (s != null && tool === 'Edit' && t.old_string != null) after = one(s, t);
      if (s != null && tool === 'MultiEdit' && Array.isArray(t.edits)) after = t.edits.reduce(one, s);
    }
    return { cwd, session: e.session_id, files: [{ path: file, after }] };
  },
  codex(kind, e) {
    const cwd = e.cwd || process.cwd(), t = e.tool_input || {};
    const cmd = Array.isArray(t.command) ? t.command.join(' ') : String(t.command ?? t.cmd ?? '');
    if (kind === 'bash') return { cwd, session: e.session_id, command: cmd };
    // apply_patch: the patch is the command (or its last argument); a Claude-style file_path works too
    const patch = Array.isArray(t.command) ? t.command.find((x) => /\*\*\* Begin Patch/.test(x)) || '' : cmd || t.patch || t.input || '';
    if (/\*\*\* (Add|Update|Delete) File:/.test(patch)) return { cwd, session: e.session_id, files: patchFiles(patch, cwd) };
    return READERS.claude(kind, e);
  },
  opencode(kind, e) {
    // the plugin (adapters/opencode) sends { cwd, session, tool, input }
    const cwd = e.cwd || process.cwd(), t = e.input || {};
    if (kind === 'bash') return { cwd, session: e.session, command: t.command || '' };
    if (e.tool === 'patch' || t.patchText) return { cwd, session: e.session, files: patchFiles(t.patchText || '', cwd) };
    const file = t.path || t.filePath;
    if (!file) return { cwd, files: [] };
    let after = null;
    if (e.tool === 'write') after = t.content ?? null;
    else if (e.tool === 'edit' && t.oldString != null) {
      try {
        const s = fs.readFileSync(path.resolve(cwd, file), 'utf8');
        after = t.replaceAll ? s.split(t.oldString).join(t.newString) : s.replace(t.oldString, t.newString);
      } catch {}
    }
    return { cwd, session: e.session, files: [{ path: file, after }] };
  },
};

/** The answer in the agent's own format: what goes to stdout ('' says nothing). */
export function answer(agent, kind, r) {
  const text = r.warn || r.context;
  if (!text) return '';
  if (agent === 'opencode') return JSON.stringify({ message: text });
  if (kind === 'brief') return agent === 'claude' ? text : JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } });
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: text } });
}

/** Remember where Anaxi lives, so the git pre-commit hook can find the checker (~/.anaxi/home). */
function rememberHome() {
  try {
    const home = path.resolve(TOOLS, '..'), dir = path.join(os.homedir(), '.anaxi'), file = path.join(dir, 'home');
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8').trim() === home) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, `${home}\n`);
  } catch { /* not important enough to complain about */ }
}

/** `anaxi guard <kind> --agent <agent>`, and the Claude hooks: stdin → stdout, exit 0 always. */
export async function runGuard(kind, agent = 'claude') {
  try {
    let raw = '';
    for await (const chunk of process.stdin) raw += chunk;
    const e = JSON.parse(raw || '{}');
    const read = READERS[agent] || READERS.claude;
    let r = {};
    if (kind === 'brief') { rememberHome(); r = brief({ cwd: e.cwd || e.directory || process.cwd(), agent }); }
    else if (kind === 'edit') r = guardEdit({ ...read('edit', e), codeMap: agent !== 'claude' });
    else if (kind === 'bash') r = guardBash(read('bash', e));
    const out = answer(agent, kind, r);
    if (out) console.log(out);
  } catch { /* a guard that fails says nothing */ }
  process.exitCode = 0;
}
