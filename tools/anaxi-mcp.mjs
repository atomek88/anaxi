#!/usr/bin/env node
// anaxi-mcp: the Anaxi engine as MCP tools for agents (ROADMAP step 4). Zero dependencies; JSON-RPC 2.0 over stdio.
//   node anaxi-mcp.mjs [--dir DIR]       the project: --dir, else $CLAUDE_PROJECT_DIR, else the current folder
// Every call re-reads the docs (≈0.1 s), so answers are always current. Read-only, except anaxi_index, which writes
// the generated index (and nothing else) so an agent never edits it by hand.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, LV } from './lib/config.mjs';
import { evaluate, gate, dependents, renderIndex, related, roleOf, fileReport, STAGES, underRoot, nearbyItems } from './lib/engine.mjs';
import { context, outline } from './lib/read.mjs';
import { tour, tourText } from './lib/tour.mjs';
import { where, whereText } from './lib/where.mjs';
import { why, whyText } from './lib/why.mjs';
import { findOther, otherOutline, NOTE as OTHER_NOTE } from './lib/others.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(HERE, '..', '.claude-plugin', 'plugin.json'), 'utf8')).version; } catch { return '0'; } })();
const argDir = (() => { const i = process.argv.indexOf('--dir'); return i > 0 ? process.argv[i + 1] : null; })();
const projectDir = (dir) => path.resolve(dir || argDir || process.env.CLAUDE_PROJECT_DIR || process.cwd());

const DIR = { dir: { type: 'string', description: 'project folder (default: the session\'s project)' } };
const ID = { id: { type: 'string', description: 'the item: @id, a title, or a file path' } };
const TOOLS = [
  { name: 'anaxi_tour', description: 'New to this project? Start here: what it is, its parts in reading order with one line each, how they work together, where the code is, how to run it, and what not to rely on yet (drifting, being built, not built). Plain text, generated from the design. area narrows it to one topic.', inputSchema: { type: 'object', properties: { area: { type: 'string', description: 'one topic (an about: value), e.g. ui' }, json: { type: 'boolean', description: 'the data instead of the text' }, ...DIR } } },
  { name: 'anaxi_status', description: 'Every current design item with its depth, target, status (blocked, gap, enough…), open questions and dependencies, plus superseded/retired items and deleted ids. Call this to see what is designed and what is ready (new to the project: anaxi_tour first).', inputSchema: { type: 'object', properties: { ...DIR } } },
  { name: 'anaxi_nudges', description: 'What to do next: structural nudges for one item, or for all items when id is omitted. Only what asks for action; an item designed enough has none (with id, status says enough).', inputSchema: { type: 'object', properties: { ...ID, ...DIR } } },
  { name: 'anaxi_gate', description: 'Whether an item is designed enough to build (N09), and what blocks it. Check before implementing anything with a depth mark.', inputSchema: { type: 'object', properties: { ...ID, ...DIR }, required: ['id'] } },
  { name: 'anaxi_questions', description: 'The questions that apply to an item at each level (core, project and its own checklist), optionally for one level.', inputSchema: { type: 'object', properties: { ...ID, level: { type: 'string', description: 'e.g. D2' }, ...DIR }, required: ['id'] } },
  { name: 'anaxi_context', description: 'Exactly what to read before building or reviewing an item: its text up to a depth (default its target) plus each item it uses, transitively and once each, at the level needed, and the gate. Superseded items are replaced by their successor unless history is true. Use this instead of reading the design docs file by file.', inputSchema: { type: 'object', properties: { ...ID, at: { type: 'string', description: 'depth to read to, e.g. D2 (default: the item\'s target)' }, history: { type: 'boolean', description: 'read a superseded item itself, and decision logs' }, uses: { type: 'string', enum: ['full', 'outline'], description: 'outline: each used item as its outline (one line a section), to get to know an item; full (default) to build it' }, ...DIR }, required: ['id'] } },
  { name: 'anaxi_verify', description: 'Settle drift on a built item (@drift-both). With bundle: true (read-only), one bounded read with everything a check needs: what changed in its code and design since it was last checked, and the contracts it must still meet. Without it, it writes the day you checked into the item\'s built: mark, as an agent\'s check; do that only after confirming the code and design agree.', inputSchema: { type: 'object', properties: { ...ID, bundle: { type: 'boolean', description: 'read the bundle; write nothing' }, words: { type: 'number', description: 'the bundle\'s word budget (default 3000)' }, dry_run: { type: 'boolean', description: 'say what would be written' }, ...DIR }, required: ['id'] } },
  { name: 'anaxi_overseer', description: 'The overseer (@overseer, experimental), which keeps the design up after each commit with code the coding agent left behind. action dry (no model, writes nothing): the jobs a pass would run now and their size, and what it skips and why; with replay N, what it would have done over the last N commits. action review: the changes waiting on anaxi/upkeep, one per item; with ids, the code that moved it beside its design change. action merge / drop: only on the person\'s word, and pass their words as said (merge) or why (drop).', inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['dry', 'review', 'merge', 'drop'] }, ids: { type: 'array', items: { type: 'string' }, description: 'items, e.g. ["@engine"]; merge also takes ["--all"] or ["--holds"]' }, replay: { type: 'number', description: 'dry: replay the last N commits' }, said: { type: 'string', description: 'merge: the person\'s words' }, why: { type: 'string', description: 'drop: why, in the person\'s words' }, ...DIR }, required: ['action'] } },
  { name: 'anaxi_index', description: 'Regenerate the project\'s generated index (anaxi.json "index", e.g. INDEX.md) after changing any marks. Never edit that file by hand. check: true only reports whether it is stale.', inputSchema: { type: 'object', properties: { check: { type: 'boolean', description: 'report only, write nothing' }, ...DIR } } },
  { name: 'anaxi_related', description: 'Everything an item is connected to, both ways, with each other item\'s depth and status: uses and used-by (with the level needed and whether it blocks), mentions, changed-with (named in a decision log: past changes went together), supersedes, sub-items; and the item\'s role (feature, shared, foundation). Call before changing an item, to see what else the change touches.', inputSchema: { type: 'object', properties: { ...ID, ...DIR }, required: ['id'] } },
  { name: 'anaxi_outline', description: 'Where each answer is in an item (or, given a path, in one of the project\'s other markdown docs), without reading it: every section and lead-in in order with its level, label, link (file#anchor), word count and first sentence, plus its own questions and answers. Read this first, then only the section that answers your question.', inputSchema: { type: 'object', properties: { ...ID, at: { type: 'string', description: 'only up to this depth, e.g. D2' }, ...DIR }, required: ['id'] } },
  { name: 'anaxi_for_file', description: 'Which design items a code or config file belongs to (from each item\'s code: paths, folders and globs), with their depth, built state, whether the design changed after the code, and where their contract is. Call before changing a file\'s behaviour, then read those items.', inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'the file, absolute or relative to the project folder' }, ...DIR }, required: ['path'] } },
  { name: 'anaxi_board', description: 'The project at a glance: each item\'s lifecycle stage (idea, designing, ready, building, built, drifting, parked, superseded, retired), derived from its marks; counts per stage; the runway (ready, not built); and the call-outs: decisions waiting on a person (person), complex items, drift.', inputSchema: { type: 'object', properties: { ...DIR } } },
  { name: 'anaxi_uses', description: 'What an item uses, and who uses it (transitively): the blast radius of changing it.', inputSchema: { type: 'object', properties: { ...ID, ...DIR }, required: ['id'] } },
  { name: 'anaxi_where', description: 'Where a piece of text lives: the code files that contain it (with the items whose code: holds each, the one whose design describes it first) and the design sections that quote it. Use it to find which file holds a message, a setting or a name, and which design changes with it, without reading code.', inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'literal text, case-insensitive, e.g. Anaxi\'s gate:' }, json: { type: 'boolean', description: 'the data instead of the text' }, ...DIR }, required: ['text'] } },
  { name: 'anaxi_why', description: 'Why an item is the way it is, in one call: its own why (D0), every answered question with the answer, who answered it, when and the person\'s words, its decision log, what it replaces or was replaced by, what it leaves for later, and what is still open. Use it for "why did we choose X?" or "who decided Y?" about one item.', inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'the item, e.g. @hard-gate' }, json: { type: 'boolean', description: 'the data instead of the text' }, ...DIR }, required: ['id'] } },
  { name: 'anaxi_batch', description: 'Several read-only Anaxi tools in one call, the design read once: when you already know what you need (e.g. anaxi_tour, then anaxi_context and anaxi_uses for two items). Each result comes back under its own heading, errors included. Up to 10 calls; anaxi_index (it writes) and anaxi_batch itself are not allowed.', inputSchema: { type: 'object', properties: { calls: { type: 'array', maxItems: 10, items: { type: 'object', properties: { tool: { type: 'string', description: 'a tool name, e.g. anaxi_context' }, args: { type: 'object', description: 'that tool\'s arguments' } }, required: ['tool'] } }, ...DIR }, required: ['calls'] } },
];

let memo = null; // inside anaxi_batch: one model per project folder for the whole batch
function load(dir) {
  const key = projectDir(dir);
  if (memo?.has(key)) return memo.get(key);
  const m = loadModel(dir);
  memo?.set(key, m);
  return m;
}
function loadModel(dir) {
  const cfg = loadConfig(projectDir(dir));
  if (!cfg.file) throw new Error(`no anaxi.json in ${projectDir(dir)} or above: not an Anaxi project (run /anaxi:init)`);
  return evaluate(cfg);
}
function find(model, q) {
  if (!q) throw new Error('id is required');
  const it = model.byId.get(q.startsWith('@') ? q : `@${q}`) || model.all.find((x) => x.title.toLowerCase() === String(q).toLowerCase()) || model.all.find((x) => x.file === q && !x.parent);
  if (!it) throw new Error(`no item "${q}"`);
  return it;
}
const brief = (it) => ({ id: it.id, title: it.title, file: it.file, line: it.line, depth: it.depth, shown: LV(it.depthN), target: LV(it.targetN), effective: LV(it.effectiveN),
  status: it.status, ...(it.stage ? { stage: it.stage, highlights: it.highlights } : {}), ...(it.plan ? { plan: it.plan } : {}), ...(it.built ? { built: it.built } : {}), ...(it.builtParts ? { builtParts: it.builtParts } : {}), ...(it.code?.length ? { code: it.codePaths } : {}), ...(it.drift ? { drift: it.drift } : {}), open: it.openList?.map((q) => (q.level ? `${q.level} · ${q.text}` : q.text)) || [], uses: it.uses.map((u) => u.item?.id || u.raw),
  ...(it.lifecycle && it.lifecycle !== 'current' ? { lifecycle: it.lifecycle, successor: it.successor?.id || null } : {}) });

// a closed gate is the first thing an agent reads, not a field it can skim past (@hard-gate)
const notReady = (it, g) => (g.ready || it.built === 'yes' ? {} : { notice: `NOT READY: don't implement ${it.id || it.title}. ${g.why.join('; ')}. Draft the missing design as proposals or ask the user; if they say build anyway, build and keep the design in step in the same change.` });

const CALLS = {
  anaxi_why: (a) => { const m = load(a.dir); const w = why(m, find(m, a.id)); return a.json ? w : whyText(w); },
  anaxi_where: (a) => { const m = load(a.dir); const w = where(m, a.text); return a.json ? w : whereText(w, (f) => path.relative(projectDir(a.dir), path.join(m.cfg.root, f)) || f); },
  anaxi_batch: (a) => {
    const calls = Array.isArray(a.calls) ? a.calls : [];
    if (!calls.length) throw new Error('calls is required: [{ tool, args }]');
    if (calls.length > 10) throw new Error(`at most 10 calls in a batch (got ${calls.length})`);
    memo = new Map();
    try {
      return calls.map((c, i) => {
        const args = { ...(a.dir && !c.args?.dir ? { dir: a.dir } : {}), ...(c.args || {}) };
        let body;
        if (c.tool === 'anaxi_batch' || c.tool === 'anaxi_index' || (c.tool === 'anaxi_verify' && !c.args?.bundle) || (c.tool === 'anaxi_overseer' && ['merge', 'drop'].includes(c.args?.action))) body = `anaxi: ${c.tool} can't run in a batch`;
        else if (!CALLS[c.tool]) body = `anaxi: unknown tool ${c.tool}`;
        else { try { const r = CALLS[c.tool](args); body = typeof r === 'string' ? r : JSON.stringify(r); } catch (e) { body = `anaxi: ${e.message}`; } }
        return `## ${i + 1}. ${c.tool}${Object.keys(c.args || {}).length ? ` ${JSON.stringify(c.args)}` : ''}\n\n${body}`;
      }).join('\n\n');
    } finally { memo = null; }
  },
  anaxi_tour: (a) => { const m = load(a.dir); const t = tour(m, { area: a.area || null, withCost: true }); return a.json ? t : tourText(t); },
  anaxi_status: (a) => { const m = load(a.dir); return { settings: { profile: m.cfg.profile, stage: m.cfg.stage }, items: m.items.map(brief), inactive: m.inactive.map(brief), deleted: [...m.retired.keys()], errors: m.errors }; },
  anaxi_nudges: (a) => { const m = load(a.dir); const it = a.id ? find(m, a.id) : null, key = it?.key; return { ...(it ? { status: it.status } : {}), nudges: m.nudges.filter((n) => !key || n.item === key).map(({ code, severity, item, message, details }) => ({ code, severity, item, message, ...(details ? { details } : {}) })) }; },
  anaxi_gate: (a) => { const m = load(a.dir); const it = find(m, a.id); const g = gate(m, it); return { ...notReady(it, g), item: it.id || it.title, ready: g.ready, why: g.why }; },
  anaxi_questions: (a) => { const m = load(a.dir); const it = find(m, a.id); return { item: it.id, depth: it.depth, target: LV(it.targetN),
    questions: it.questions.filter((q) => !a.level || q.level === a.level).map((q) => ({ id: q.id, level: q.level, text: q.text, ...(q.skipped ? { skipped: q.skipped } : {}) })),
    own: it.checklist.filter((q) => !a.level || q.level === a.level).map((q) => ({ level: q.level, text: q.text, answered: q.checked, answer: q.answer })) }; },
  anaxi_context: (a) => { const m = load(a.dir); const it = find(m, a.id); const c = context(m, it, { at: a.at, history: !!a.history, uses: a.uses === 'outline' ? 'outline' : 'full' });
    const x = it.successor && !a.history && it.lifecycle !== 'current' ? it.successor : it, g = gate(m, x); return { ...notReady(x, g), ...c, gate: { ready: g.ready, why: g.why } }; },
  anaxi_verify: (a) => { // the CLI is the one writer of built: marks; the server runs it
    const args = [path.join(HERE, 'anaxi-check.mjs'), 'verify', a.id, ...(a.bundle ? ['--bundle', ...(a.words ? ['--words', String(a.words)] : [])] : ['--by', 'agent', ...(a.dry_run ? ['--dry-run'] : [])]), '--dir', projectDir(a.dir)];
    try { return execFileSync('node', args, { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } }); } catch (e) { throw new Error((e.stderr || e.stdout || e.message).trim()); }
  },
  anaxi_overseer: (a) => { // the CLI does it; merge and drop write, the rest only read
    const ids = a.ids || [], act = a.action;
    if (!['dry', 'review', 'merge', 'drop'].includes(act)) throw new Error('action: dry, review, merge or drop');
    if ((act === 'merge' || act === 'drop') && !ids.length) throw new Error(`${act} needs ids`);
    const args = [path.join(HERE, 'anaxi-overseer.mjs'), ...(act === 'dry' ? ['--dry', ...(a.replay ? ['--replay', String(a.replay)] : [])] : [act, ...ids]),
      ...(act === 'merge' && a.said ? ['--said', a.said] : []), ...(act === 'drop' && a.why ? ['--why', a.why] : []), '--dir', projectDir(a.dir)];
    try { return execFileSync('node', args, { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } }); } catch (e) { throw new Error((e.stderr || e.stdout || e.message).trim()); }
  },
  anaxi_index: (a) => { const m = load(a.dir); const { cfg } = m;
    if (!cfg.index) throw new Error('this project has no generated index (anaxi.json "index" is not set)');
    const file = path.resolve(cfg.root, cfg.index), text = renderIndex(m, path.posix.normalize(cfg.index));
    const stale = (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '') !== text;
    if (!a.check && stale) fs.writeFileSync(file, text);
    return { index: cfg.index, stale, wrote: !a.check && stale, items: m.items.length }; },
  anaxi_related: (a) => { const m = load(a.dir); const it = find(m, a.id); const byKey = new Map(m.all.map((x) => [x.key, x]));
    const order = ['uses', 'used-by', 'changed-with', 'mentions', 'mentioned-by', 'supersedes', 'superseded-by', 'inside', 'contains'];
    return { item: it.id || it.title, role: roleOf(m.cfg, it), related: (related(m).get(it) || []).map((r) => { const o = byKey.get(r.key);
      return { kind: r.kind, id: o.id || o.title, title: o.title, file: o.file, depth: o.depth, shown: LV(o.depthN), status: o.status,
        ...(r.level ? { level: r.level } : {}), ...(r.blocked ? { blocked: true } : {}), ...(o.lifecycle !== 'current' ? { lifecycle: o.lifecycle } : {}) }; })
      .sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind)) }; },
  anaxi_outline: (a) => { const m = load(a.dir);
    const doc = !m.byId.has(a.id) && findOther(m, a.id, projectDir(a.dir)); // @other-docs
    if (doc) return { doc, other: true, note: OTHER_NOTE, outline: otherOutline(m, doc) };
    const it = find(m, a.id);
    return { item: it.id || it.title, file: it.file, depth: it.depth, shown: LV(it.depthN), target: LV(it.targetN), ...(it.built ? { built: it.built } : {}),
      outline: outline(m, it, { at: a.at }), questions: it.checklist.map((q) => ({ level: q.level, text: q.text, answered: q.checked, ...(q.answer ? { answer: q.answer } : {}), file: q.file || it.file, line: q.line })) }; },
  anaxi_for_file: (a) => { const m = load(a.dir); const abs = path.resolve(projectDir(a.dir), a.path), rel = path.relative(m.cfg.root, abs).split(path.sep).join('/');
    const items = fileReport(m, rel, projectDir(a.dir));
    const root = !items.length && underRoot(m.cfg, rel), near = root ? nearbyItems(m, rel).map((it) => it.id || it.title) : [];
    return { file: path.relative(projectDir(a.dir), abs) || a.path, items, ...(items.length ? {} : { note: root ? `no item (under a code root): add it to the code: of the item it implements${near.length ? ` (nearby: ${near.join(', ')})` : ''}, or to code.ignore` : 'no item lists this file in code:; if it belongs to a feature, add it there' }), ...(near.length ? { nearby: near } : {}) }; },
  anaxi_board: (a) => { const m = load(a.dir); return { ...m.stages, plans: m.plans.filter((p) => p.status === 'active').map(({ name, file, items, done, total, gates }) => ({ name, file, items, done, total, gates })), stages: Object.fromEntries(STAGES.map((s) => [s, m.items.filter((it) => it.stage === s).map((it) => ({ id: it.id || it.title, title: it.title, depth: LV(it.depthN), target: LV(it.targetN), highlights: it.highlights, ...(it.highlights.includes('person') ? { person: it.openList.filter((q) => q.decideBy === 'person').map((q) => `${q.level || ''} · ${q.text}`) } : {}) }))])) }; },
  anaxi_uses: (a) => { const m = load(a.dir); const it = find(m, a.id); return { item: it.id, uses: it.uses.map((u) => ({ id: u.item?.id || u.raw, depth: u.item?.depth || null })),
    usedBy: dependents(m, it).map((d) => ({ id: d.item.id || d.item.title, hop: d.hop, depth: d.item.depth })) }; },
};

function handle(msg) {
  const { id, method, params = {} } = msg;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize': return ok({ protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'anaxi', version: VERSION },
      instructions: 'Anaxi design-depth tools for this project\'s design docs. New to the project, or asked what it is or how it fits together: call anaxi_tour first. To answer why an item is the way it is or who decided it, call anaxi_why. To answer a question about how something is designed, call anaxi_status to find the item, then anaxi_outline, and read only the section that answers it, before grepping docs or code. Before changing a code file, anaxi_for_file says which designs it belongs to; anaxi_where finds which file holds a text. Knowing several things you need, ask for them in one anaxi_batch. When a built item\'s code changed since it was checked, anaxi_verify with bundle: true is the one read to check it. Before implementing a design item, call anaxi_gate; to read what to build from, call anaxi_context instead of opening docs one by one. After changing marks, call anaxi_index; never edit the index by hand.' });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call': {
      const fn = CALLS[params.name];
      if (!fn) return { jsonrpc: '2.0', id, error: { code: -32602, message: `unknown tool ${params.name}` } };
      try { const r = fn(params.arguments || {}); return ok({ content: [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r, null, 2) }] }); }
      catch (e) { return ok({ content: [{ type: 'text', text: `anaxi: ${e.message}` }], isError: true }); }
    }
    default: return id === undefined ? null : { jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } };
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } })}\n`); continue; }
    const res = handle(msg);
    if (res) process.stdout.write(`${JSON.stringify(res)}\n`);
  }
});
